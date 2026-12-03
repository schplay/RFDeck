import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import prismaPlugin from './plugins/prisma';
import socketPlugin from './plugins/socket';
import frontendPlugin from './plugins/frontend';
import routes from './routes';
import { isRequestAuthorized } from './auth/pinAuth';
import { log } from './logger';
import { loadTlsConfig, defaultTlsDir } from './tls';
import { readEdition } from './edition';
import { loadExtensions } from './extensions/load';
import { makeExtensionContext } from './extensions/context';
import { gateByExtensions } from './extensions/gate';
import type { RfdeckExtension } from './extensions/types';
import { attachAlertTargets } from './notify/dispatcher';

// Which paths are open without the PIN lives in auth/openPaths.ts, so the
// extension context can tell an edition the same thing. Re-exported here for
// the callers and tests that read it from the app.
export { OPEN_PATHS, needsNoPin } from './auth/openPaths';
import { needsNoPin } from './auth/openPaths';

export interface BuildOptions {
  /**
   * The extensions to load. Omitted, they come from `RFDECK_EXTENSIONS` or
   * `extensions.json` beside the database (see extensions/load.ts); the core
   * build lists none.
   */
  extensions?: RfdeckExtension[];
}

export async function buildApp(opts: BuildOptions = {}): Promise<FastifyInstance> {
  const edition = readEdition();
  const dataDir = defaultTlsDir();
  const extensions = opts.extensions ?? loadExtensions(dataDir);

  // Always HTTPS. A certificate is generated and kept when none is configured,
  // so this is no longer a deployment choice - see tls.ts for why that changed.
  // Browsers also expose audio capture only to secure contexts, which is what
  // makes audio monitoring work for clients other than the one at the server.
  const tls = await loadTlsConfig();

  // Fastify logs every request by default. Telemetry-driven UIs poll steadily,
  // so on a long-running service that is pure journal noise — enable it only
  // when someone has asked for debug output.
  const app = Fastify({
    logger: log.isDebug ? true : false,
    https: { key: tls.key, cert: tls.cert },
  });

  // Always true now, and kept so every caller does not have to change. HTTPS is
  // a property of RFDeck rather than of whether somebody configured a
  // certificate: loadTlsConfig generates one when none is.
  app.decorate('isSecure', true);
  // The pin. A console compares this with what its TLS session presented, and the
  // operator confirms the short form of it at pairing.
  app.decorate('tlsFingerprint', tls.spki);

  const ctx = makeExtensionContext({
    edition, dataDir,
    devices: () => (app as any).deviceManager,
    cloud: () => (app as any).cloud,
    shape: process.env.RFDECK_EDITION === 'desktop' ? 'desktop' : 'server',
  });
  app.decorate('edition', edition);
  app.decorate('extensions', extensions);
  app.decorate('extensionContext', ctx);
  // Who the request acts as, when an extension's authorizer said.
  app.decorateRequest('principal', null);

  await app.register(cors, { origin: true });
  await app.register(prismaPlugin);
  await app.register(socketPlugin);

  for (const extension of extensions) {
    if (extension.alertTargets?.length) attachAlertTargets((app as any).deviceManager, extension.alertTargets);
  }

  // The gate. Extensions decide first; whatever they pass on, the PIN gate
  // decides. No-op on the default open configuration with no extensions.
  app.addHook('onRequest', async (request, reply) => {
    if (await gateByExtensions(request, reply, extensions, ctx)) return;

    const path = request.url.split('?')[0];
    if (needsNoPin(request.method, path)) return;

    // The header is how the app authenticates. A plain navigation — opening
    // the printable show report in a new tab — cannot set headers, so a GET
    // may carry the same token as a query parameter instead. GET only: a
    // token in a URL can end up in history, so it is not accepted for
    // anything that changes state.
    const query = request.query as Record<string, unknown> | undefined;
    const queryToken = request.method === 'GET' && typeof query?.token === 'string'
      ? query.token
      : undefined;
    const token = (request.headers['x-rfdeck-token'] as string | undefined) ?? queryToken;
    if (await isRequestAuthorized(request.ip, token)) return;

    return reply.code(401).send({ error: 'PIN required', code: 'PIN_REQUIRED' });
  });

  for (const extension of extensions) {
    if (extension.register) await extension.register(app, ctx);
    if (extension.socket) extension.socket((app as any).io, ctx);
  }

  await app.register(routes, { prefix: '/api' });

  // Registered after the API so its catch-all cannot shadow a real route.
  await app.register(frontendPlugin);

  app.get('/health', async () => {
    return {
      status: 'ok',
      timestamp: new Date(),
      edition: { id: edition.id, productName: edition.productName },
      extensions: extensions.map(e => ({ name: e.name, version: e.version })),
    };
  });

  return app;
}
