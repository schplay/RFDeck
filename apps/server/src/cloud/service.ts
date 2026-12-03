import { Server } from 'socket.io';
import { prisma } from '../db';
import { log } from '../logger';
import { CloudConfig, readCloudConfig } from './config';
import { MerosClient } from './merosClient';
import { CloudLink } from './link';
import { People } from './people';
import { SignIn } from './signIn';
import { Entitlements } from './entitlements';
import { Documents } from './documents';
import { ShowFiles } from './showFiles';
import { ConfigBackup } from './configBackup';
import { InventorySync } from './inventorySync';
import { Feeds } from './feeds';
import { FEATURES } from './features';
import { RegionalData, parseVenueLocation, OccupancyResult } from './regionalData';
import { Events, EmitInput } from './events';
import { CloudUserLogin } from './cloudUser';
import { PrismaCloudUserStore } from './cloudUserStore';
import { CloudStatus } from './types';

/**
 * Everything RFDeck does with Meros Cloud, in one object.
 *
 * Deliberately shaped so that "no cloud" is the resting state rather than a
 * degraded one: if nothing is configured, this exists, answers
 * `configured: false`, and does nothing else. The application has never needed
 * the cloud and still does not.
 */
export class CloudService {
  readonly configured: boolean;
  private readonly link: CloudLink | null;
  /** The meros-client helper, for extensions (see extensions/context.ts). Null when not configured. */
  meros: MerosClient | null = null;
  private readonly entitlements: Entitlements | null;
  /** Show files. Null when the cloud is not configured. */
  readonly showFiles: ShowFiles | null;
  /** The whole-install snapshot. Null when the cloud is not configured. */
  readonly configBackup: ConfigBackup | null;
  /** The online inventory listing. Null when the cloud is not configured. */
  readonly inventory: InventorySync | null;
  /** Regional TV occupancy. Null when the cloud is not configured. */
  readonly regional: RegionalData | null;
  /** The event stream. Always present, so callers never branch on the cloud. */
  readonly events: Events | null = null;
  /**
   * A cloud user signed in on this install from a console. Null when the cloud is
   * not configured; present but refusing when the Cloud User client is not.
   */
  readonly cloudUser: CloudUserLogin | null = null;
  /** People signed in to sync their preferences. */
  readonly people: People | null = null;
  /** Signing the instance or a person in with Meros. */
  readonly signIn: SignIn | null = null;
  private refreshTimer: NodeJS.Timeout | null = null;
  private regionalTimer: NodeJS.Timeout | null = null;

  constructor(private readonly io: Server, config: CloudConfig | null = readCloudConfig()) {
    this.configured = !!config;
    if (!config) {
      this.link = null;
      this.entitlements = null;
      this.showFiles = null;
      this.configBackup = null;
      this.inventory = null;
      this.regional = null;
      log.debug('[Cloud] Not configured (no MEROS_BASE_URL / MEROS_CLIENT_ID) — cloud features are off');
      return;
    }
    // Every call to Meros goes through the shared meros-client helper, except
    // the signed data feeds (see feeds.ts).
    const meros = new MerosClient(config);
    this.meros = meros;
    const announce = () => void this.announce();
    this.link = new CloudLink(config, meros, announce);
    this.entitlements = new Entitlements(this.link, announce);
    const documents = new Documents(this.link);
    this.showFiles = new ShowFiles(documents);
    this.configBackup = new ConfigBackup(documents);
    this.inventory = new InventorySync(this.link);
    const feeds = new Feeds(config, this.link);
    this.regional = new RegionalData(feeds);
    const desktop = process.env.RFDECK_EDITION === 'desktop';
    this.events = new Events(this.link, desktop ? 'desktop' : 'server');
    this.people = new People(config, meros);
    this.signIn = new SignIn(meros, this.link, this.people, desktop);
    this.cloudUser = new CloudUserLogin(config, meros, new PrismaCloudUserStore(), () => {
      void this.cloudUser?.session()
        .then(session => this.io.emit('cloud:user', session))
        .catch(() => { /* the next page load reads it anyway */ });
    });
    this.config = config;
    log.info(`[Cloud] Configured for ${config.baseUrl} as client ${config.clientId}`);
  }

  private config: CloudConfig | null = null;

  /**
   * Read entitlements now and then hourly.
   *
   * Hourly rather than on demand because the answer is cached and honoured
   * offline: the point of polling is to keep the cache fresh while there *is* a
   * network, so that there is something honest to fall back on when there is not.
   */
  async start() {
    if (!this.link || !this.entitlements) return;
    await new PrismaCloudUserStore().migrate()
      .catch(err => log.warn(`[Cloud] Could not update the stored sign-in method: ${(err as Error).message}`));
    if (!(await this.link.isLinked())) {
      log.debug('[Cloud] Configured but not linked');
      return;
    }
    await this.configureEvents();
    await this.entitlements.refresh();
    this.refreshTimer = setInterval(() => void this.entitlements!.refresh(), 60 * 60_000);
    void this.refreshRegional();
    // Meros republishes weekly, so daily is generous and costs one conditional
    // request per cell when nothing has changed.
    this.regionalTimer = setInterval(() => void this.refreshRegional(), 24 * 60 * 60_000);
  }

  stop() {
    this.events?.stop();
    void this.events?.flush();
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    if (this.regionalTimer) clearInterval(this.regionalTimer);
    this.signIn?.cancel();
  }

  // ── Linking, for the routes ───────────────────────────────────────────────

  /** The instance link's helper session, for extensions acting as this instance. */
  get instanceSession() {
    return this.link?.session ?? null;
  }

  async unlink(): Promise<{ unlinked: boolean }> {
    if (!this.link) return { unlinked: false };
    await this.link.unlink();
    this.entitlements?.clear();
    this.events?.setEnabled(false);
    if (this.refreshTimer) { clearInterval(this.refreshTimer); this.refreshTimer = null; }
    return { unlinked: true };
  }

  /** Called after a successful link to pick up the account and its entitlements. */
  async afterLink() {
    if (!this.entitlements) return;
    await this.configureEvents();
    await this.entitlements.refresh();
    if (!this.refreshTimer) {
      this.refreshTimer = setInterval(() => void this.entitlements!.refresh(), 60 * 60_000);
    }
  }

  // ── The single gate ───────────────────────────────────────────────────────

  /**
   * Is this feature available? The one question, asked in one place.
   *
   * Enforced since the tiers were finalized — see `entitlements.ts`. An
   * unconfigured install answers true, because a paywall on a rig that was never
   * meant to reach the cloud is not a paywall anyone asked for; a linked account
   * without the flag answers false.
   */
  async entitled(feature: string): Promise<boolean> {
    if (!this.entitlements) return true;
    return this.entitlements.entitled(feature);
  }

  /** What the account actually holds, regardless of whether gating is on. */
  async holds(feature: string): Promise<boolean> {
    return this.entitlements ? this.entitlements.holds(feature) : false;
  }

  // ── Events ────────────────────────────────────────────────────────────────

  /**
   * Send events to Meros Cloud when the operator has switched the stream on
   * and the instance is linked. The install's identity, the sequence and the
   * outbox are the helper's.
   */
  private async configureEvents(): Promise<void> {
    if (!this.events || !this.link) return;
    const settings = await prisma.settings.findFirst();
    this.events.setEnabled(!!settings?.eventToCloud && (await this.link.isLinked()));
  }

  /** Turn the cloud collector on or off. */
  async setEventsToCloud(enabled: boolean): Promise<void> {
    const settings = await prisma.settings.findFirst() ?? await prisma.settings.create({ data: {} });
    await prisma.settings.update({ where: { id: settings.id }, data: { eventToCloud: enabled } });
    await this.configureEvents();
    await this.announcePublic();
  }

  /**
   * Record that something happened.
   *
   * Safe to call from anywhere, including when the cloud is not configured — it
   * costs an object and a push, and with no collectors it does not even do that.
   */
  emit(input: EmitInput): void {
    this.events?.emit(input);
  }

  // ── Regional data ─────────────────────────────────────────────────────────

  /** The venue location as coordinates, or null when unset or unparseable. */
  private async venue() {
    const settings = await prisma.settings.findFirst();
    return parseVenueLocation(settings?.venueLocation ?? null);
  }

  /** Bring the venue's cells up to date. Soft-fails: an offline rig keeps its cache. */
  async refreshRegional(): Promise<void> {
    if (!this.regional) return;
    // Gated, so an account without the subscription does not poll a feed it
    // cannot read. With gating deferred this is granted, which is the point of
    // there being one gate.
    if (!(await this.entitled(FEATURES.SPECTRUM))) return;
    try {
      await this.regional.refresh(await this.venue());
    } catch (err) {
      log.debug(`[Cloud] Regional refresh failed: ${(err as Error).message}`);
    }
  }

  /**
   * TV occupancy at the venue, from cache alone.
   *
   * Never touches the network: this is asked while an operator is standing at a
   * rack about to tune a rig, and a show-time action must not wait on a venue's
   * uplink.
   */
  async occupancy(): Promise<OccupancyResult> {
    if (!this.regional) {
      return {
        exclusions: null, unmapped: [], source: 'none', oldestFetchedAt: null,
        cellsUsed: [], reason: 'Meros Cloud is not configured on this server.',
      };
    }
    if (!(await this.entitled(FEATURES.SPECTRUM))) {
      return {
        exclusions: null, unmapped: [], source: 'none', oldestFetchedAt: null,
        cellsUsed: [],
        reason: 'Regional data is part of the paid cloud tier.',
      };
    }
    return this.regional.occupancyAt(await this.venue());
  }

  /** The TV exclusions for the coordinator, in kHz pairs. Empty when unavailable. */
  async tvExclusionRanges(): Promise<Array<[number, number]>> {
    const result = await this.occupancy();
    if (!result.exclusions) return [];
    return result.exclusions.map(e => e.rangeKHz);
  }

  // ── Status ────────────────────────────────────────────────────────────────

  async status(): Promise<CloudStatus> {
    if (!this.config || !this.link || !this.entitlements) {
      return {
        configured: false, linked: false, accountId: null, linkedAt: null,
        lastRefreshAt: null, features: [], expiresAt: null, offline: false,
        needsRelink: null, peopleCanSignIn: false, baseUrl: null,
        eventsToCloud: false, eventsQueued: 0,
      };
    }
    const settings = await prisma.settings.findFirst();
    const snap = this.entitlements.snapshot();
    const linked = await this.link.isLinked();
    return {
      configured: true,
      linked,
      accountId: snap.accountId,
      linkedAt: settings?.cloudLinkedAt?.toISOString() ?? null,
      lastRefreshAt: snap.fetchedAt,
      features: snap.features,
      expiresAt: snap.expiresAt,
      // "Offline" means: we are working from a cached answer because the last
      // attempt to read a fresh one did not get through.
      offline: !!snap.lastError && linked,
      needsRelink: this.link.needsRelink,
      peopleCanSignIn: this.people?.configured ?? false,
      baseUrl: this.config.baseUrl,
      eventsToCloud: settings?.eventToCloud ?? false,
      eventsQueued: this.events?.queued ?? 0,
    };
  }

  /** Public wrapper, for callers outside this class. */
  async announcePublic() {
    await this.announce();
  }

  /** Tell every open client, so a link or an expiry lands everywhere at once. */
  private async announce() {
    try {
      this.io.emit('cloud:status', await this.status());
    } catch (err) {
      log.debug(`[Cloud] Could not announce status: ${(err as Error).message}`);
    }
  }
}
