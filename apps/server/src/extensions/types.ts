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

/** What the core hands an extension: the things a feature needs, by interface. */
export interface ExtensionContext {
  core: CoreReadApi;
  edition: Edition;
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
