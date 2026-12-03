import type { FastifyReply, FastifyRequest } from 'fastify';
import { log } from '../logger';
import { isLoopback } from '../auth/pinAuth';
import type { AuthDecision, AuthRequest, ExtensionContext, RfdeckExtension } from './types';

/** An HTTP request, as authorizers see it. */
export function httpAuthRequest(request: FastifyRequest): AuthRequest {
  return {
    transport: 'http',
    ip: request.ip,
    fromThisComputer: isLoopback(request.ip),
    method: request.method,
    path: request.url.split('?')[0],
    headers: request.headers,
    query: (request.query as Record<string, unknown> | undefined) ?? {},
    auth: {},
  };
}

/** A socket handshake, as authorizers see it. */
export function socketAuthRequest(handshake: {
  address: string;
  headers: Record<string, string | string[] | undefined>;
  auth?: Record<string, unknown>;
}): AuthRequest {
  return {
    transport: 'socket',
    ip: handshake.address,
    fromThisComputer: isLoopback(handshake.address),
    method: 'GET',
    path: '/socket.io',
    headers: handshake.headers,
    query: {},
    auth: handshake.auth ?? {},
  };
}

/**
 * Ask each extension's authorizer in turn. The first that doesn't answer
 * `pass` decides; if they all pass (or none is loaded) the answer is `pass`
 * and the core's PIN gate decides.
 */
export async function authorizeByExtensions(
  extensions: RfdeckExtension[],
  request: AuthRequest,
  ctx: ExtensionContext,
): Promise<AuthDecision> {
  for (const extension of extensions) {
    if (!extension.authorize) continue;
    const decision = await extension.authorize(request, ctx);
    if (decision.result !== 'pass') return decision;
  }
  return { result: 'pass' };
}

/**
 * The extensions' half of the HTTP gate. Returns true when they decided (the
 * request is allowed, with its principal set, or has been refused), false
 * when they all passed and the PIN gate decides.
 */
export async function gateByExtensions(
  request: FastifyRequest,
  reply: FastifyReply,
  extensions: RfdeckExtension[],
  ctx: ExtensionContext,
): Promise<boolean> {
  if (extensions.length === 0) return false;
  let decision: AuthDecision;
  try {
    decision = await authorizeByExtensions(extensions, httpAuthRequest(request), ctx);
  } catch (err) {
    // Closed, unlike the PIN gate: an edition's access control that has
    // failed must not wave requests through.
    log.error(`[Extensions] An authorizer failed: ${(err as Error).message}`);
    await reply.code(503).send({ error: 'Access control is unavailable', code: 'AUTHORIZATION_FAILED' });
    return true;
  }
  if (decision.result === 'allow') {
    (request as any).principal = decision.principal ?? null;
    return true;
  }
  if (decision.result === 'deny') {
    await reply.code(decision.status ?? 401).send({ error: decision.message, code: decision.code });
    return true;
  }
  return false;
}
