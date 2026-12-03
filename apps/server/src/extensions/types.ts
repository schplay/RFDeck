import type { FastifyInstance } from 'fastify';
import type { Server } from 'socket.io';
import type { OutboundAlert } from '../notify/alert';
import type { Edition } from '../edition';

/**
 * Extension points: how an edition of RFDeck adds to the core without editing
 * it.
 *
 * The free build loads no extensions. A paid edition lives in its own
 * repository, pins this core at a release tag, and adds its features through
 * these interfaces and nothing else, so everything it can do here is visible
 * in the open. See the in-tree example in `example.ts`, which the core's own
 * tests load so these points cannot rot.
 */

/** Who a request or socket is acting as, when an extension has said. */
export interface Principal {
  /** The extension's own id for them. */
  id: string;
  name?: string | null;
  /** The extension's role name, for display and its own checks. */
  role?: string | null;
  /**
   * Read only: the socket's control handlers are never registered for them,
   * as for a Micboard display.
   */
  readOnly?: boolean;
}

/** What an authorizer sees of a request, whether it came over HTTP or the socket. */
export interface AuthRequest {
  transport: 'http' | 'socket';
  ip: string;
  /** From the computer RFDeck runs on (loopback), as the core's own gate judges it. */
  fromThisComputer: boolean;
  method: string;
  /** The path without the query string. `/socket.io` for a socket. */
  path: string;
  headers: Record<string, string | string[] | undefined>;
  query: Record<string, unknown>;
  /** A socket's handshake `auth` object; empty for HTTP. */
  auth: Record<string, unknown>;
}

/**
 * An authorizer's answer.
 *
 * Three ways rather than a boolean, so an edition can layer on top of the core
 * gate (answer `pass` for what it doesn't decide) or replace it (decide
 * everything).
 */
export type AuthDecision =
  | { result: 'allow'; principal?: Principal }
  | { result: 'deny'; status?: 401 | 403; code: string; message: string }
  | { result: 'pass' };

/** Somewhere alerts go, beside the core's browser push. */
export interface AlertTarget {
  name: string;
  deliver(alert: OutboundAlert): Promise<void>;
}

/** A device RFDeck tracks, as the core shows it to extensions. */
export interface CoreDevice {
  id: string;
  name: string;
  manufacturer: string;
  model: string;
  ip: string;
  port: number;
  active: boolean;
}

/** A channel, as the core shows it to extensions. */
export interface CoreChannel {
  /** The stable channel id (`ip:port:slot`). */
  id: string;
  name: string;
  deviceId: string;
  role: string | undefined;
}

/** A show, as the core shows it to extensions. */
export interface CoreShow {
  id: string;
  name: string;
  date: string | null;
  venue: string | null;
}

/**
 * The core's data, read only, by id and name. An extension keeps its own data
 * in its own database and refers to these by id; it never adds to the core's
 * schema.
 */
export interface CoreReadApi {
  devices(): Promise<CoreDevice[]>;
  channels(): CoreChannel[];
  shows(): Promise<CoreShow[]>;
}

/**
 * Meros, through the core's meros-client helper: the same issuer, product,
 * signing keys and state directory (so the same device identity) as the
 * core's own cloud calls. See meros-client's docs/cli.md for the commands.
 */
export interface MerosAccess {
  /**
   * Run a command. Input overrides the core's settings, `keys` included, and
   * may name its own `session`, `client_id` and `scopes`.
   */
  run<T = any>(command: string, input?: Record<string, unknown>, options?: MerosRunOptions): Promise<T>;
  /** Run a command as this instance's link to Meros (session `instance`). */
  runAsInstance<T = any>(command: string, input?: Record<string, unknown>, options?: MerosRunOptions): Promise<T>;
  /**
   * The OAuth client this install links to Meros with: RFDeck Desktop's on the
   * desktop app, RFDeck Server's on a server.
   */
  instanceClientId: string | null;
  /**
   * Run a command that keeps going and prints one JSON object per line, such
   * as `instance.channel`, handing each over as it arrives.
   */
  stream(
    command: string,
    input: Record<string, unknown>,
    onLine: (line: Record<string, unknown>) => void,
  ): { stop: () => void; done: Promise<number> };
}

/** Who a browser's own Meros sign-in is (the core's person sign-in, `x-rfdeck-person`). */
export interface PeopleAccess {
  /** The person a person token names, or null when it names nobody (any more). */
  resolve(token: string | undefined): Promise<{ sub: string; name: string | null; email: string | null } | null>;
}

/** For a call that waits on a person, such as a sign-in in the browser. */
export interface MerosRunOptions {
  /** Longer than the default 90 seconds. */
  timeoutMs?: number;
  /** Stops the helper. */
  signal?: AbortSignal;
  /** Each line the helper writes to stderr, such as the page a loopback sign-in opened. */
  onStderrLine?: (line: string) => void;
}

/**
 * The core's PIN, which stays an auth option of its own in every edition. An
 * edition that adds sign-in beside it reads the PIN through this rather than
 * deciding for itself what a PIN session is.
 */
export interface PinAccess {
  /** Whether an administrator has turned the PIN on. */
  enabled(): Promise<boolean>;
  /** The PIN token a request carries: its header, a GET's `token` query, or a socket's `auth.token`. */
  tokenOf(request: AuthRequest): string | undefined;
  /** Whether that token is a live PIN session. */
  tokenValid(token: string | undefined): boolean;
  /**
   * Whether the core lets this through without the PIN: how a client finds out
   * it must sign in, the Micboard's reads, the return from Meros's sign-in page.
   * An edition that requires sign-in leaves these open too.
   */
  isOpen(method: string, path: string): boolean;
}

/** What the core hands an extension: the things a feature needs, by interface. */
export interface ExtensionContext {
  core: CoreReadApi;
  edition: Edition;
  /** What shape this install runs in: the desktop app, or a server reached from browsers. */
  shape: 'desktop' | 'server';
  /**
   * The directory the core keeps its database in. An extension puts its own
   * database here, beside it.
   */
  dataDir: string;
  /** Seal and open secrets with this install's key, as the core does. */
  secrets: {
    seal(plain: string | null): string | null;
    open(sealed: string | null): string | null;
  };
  log: {
    debug(message: string): void;
    info(message: string): void;
    warn(message: string): void;
    error(message: string): void;
  };
  /**
   * Meros, or null when this install has no Meros configuration. Its errors
   * are the core's: `CloudOffline`, `CloudRefused` (with Meros's `code`) and
   * `CloudLocalState`, by name.
   */
  meros(): MerosAccess | null;
  /** People's Meros sign-ins, or null when people can't sign in here. */
  people(): PeopleAccess | null;
  pin: PinAccess;
  /** Device manager events, such as `alert`, to listen to. Listening only. */
  onCoreEvent(event: string, listener: (...args: any[]) => void): void;
}

export interface RfdeckExtension {
  name: string;
  version: string;
  /** Runs after the core's plugins and before its routes. May decorate, add hooks and register routes. */
  register?(app: FastifyInstance, ctx: ExtensionContext): Promise<void>;
  /**
   * Decide a request before the core's PIN gate does. The first extension that
   * doesn't answer `pass` decides; if every one passes, the PIN gate decides.
   */
  authorize?(request: AuthRequest, ctx: ExtensionContext): Promise<AuthDecision>;
  /** Extra places alerts go. */
  alertTargets?: AlertTarget[];
  /** Socket handlers, for events the extension names under its own prefix. */
  socket?(io: Server, ctx: ExtensionContext): void;
}
