import type { EventEmitter } from 'events';
import { prisma } from '../db';
import { log } from '../logger';
import { encryptSecret, decryptSecret } from '../auth/secretBox';
import { getAuthState, isTokenValid } from '../auth/pinAuth';
import { needsNoPin } from '../auth/openPaths';
import type { Edition } from '../edition';
import type { CoreChannel, ExtensionContext, MerosAccess } from './types';
import type { MerosClient, MerosSession } from '../cloud/merosClient';

/** The parts of the cloud service an extension context reads. */
export interface CloudSource {
  meros: MerosClient | null;
  instanceSession: MerosSession | null;
  people?: { configured: boolean; resolve(token: string | undefined): Promise<{ sub: string; name: string | null; email: string | null } | null> } | null;
}

/** The parts of the device manager an extension context reads. */
export interface DeviceSource extends EventEmitter {
  getChannelSnapshot(): Array<{ id: string; name: string; deviceId: string; role?: string }>;
}

/**
 * Build what extensions are handed. `devices` is read when called, because
 * the device manager exists only once the socket plugin has registered.
 */
export function makeExtensionContext(opts: {
  edition: Edition;
  dataDir: string;
  devices: () => DeviceSource | undefined;
  cloud?: () => CloudSource | undefined;
  shape?: 'desktop' | 'server';
}): ExtensionContext {
  return {
    edition: opts.edition,
    shape: opts.shape ?? 'server',
    dataDir: opts.dataDir,
    core: {
      async devices() {
        const rows = await prisma.inventoryDevice.findMany({
          select: { id: true, name: true, manufacturer: true, model: true, ip: true, port: true, active: true },
          orderBy: { name: 'asc' },
        });
        return rows;
      },
      channels(): CoreChannel[] {
        return (opts.devices()?.getChannelSnapshot() ?? []).map(c => ({
          id: c.id, name: c.name, deviceId: c.deviceId, role: c.role,
        }));
      },
      async shows() {
        return prisma.show.findMany({
          select: { id: true, name: true, date: true, venue: true },
          orderBy: { name: 'asc' },
        });
      },
    },
    secrets: { seal: encryptSecret, open: decryptSecret },
    log: {
      debug: m => log.debug(`[Extension] ${m}`),
      info: m => log.info(`[Extension] ${m}`),
      warn: m => log.warn(`[Extension] ${m}`),
      error: m => log.error(`[Extension] ${m}`),
    },
    pin: {
      async enabled() {
        return (await getAuthState()).enabled;
      },
      tokenOf(request) {
        const header = request.headers['x-rfdeck-token'];
        if (typeof header === 'string' && header) return header;
        if (request.transport === 'socket' && typeof request.auth.token === 'string') return request.auth.token;
        // A plain navigation can't set headers, so a GET may carry it as a query.
        if (request.method === 'GET' && typeof request.query.token === 'string') return request.query.token;
        return undefined;
      },
      tokenValid: token => isTokenValid(token),
      isOpen: (method, path) => needsNoPin(method, path),
    },
    meros(): MerosAccess | null {
      const cloud = opts.cloud?.();
      const client = cloud?.meros;
      if (!cloud || !client) return null;
      return {
        run: (command, input = {}, options) => client.run(command, input, undefined, options),
        runAsInstance: (command, input = {}, options) => {
          if (!cloud.instanceSession) throw new Error('This install has no link to Meros');
          return client.run(command, input, cloud.instanceSession, options);
        },
        instanceClientId: cloud.instanceSession?.clientId ?? null,
        stream: (command, input, onLine) => client.stream(command, input, onLine),
      };
    },
    people() {
      const people = opts.cloud?.()?.people;
      if (!people || !people.configured) return null;
      return {
        async resolve(token) {
          const person = await people.resolve(token);
          return person ? { sub: person.sub, name: person.name, email: person.email } : null;
        },
      };
    },
    onCoreEvent(event, listener) {
      const source = opts.devices();
      if (!source) throw new Error('Core events are available once the server has started its device manager');
      source.on(event, listener);
    },
  };
}
