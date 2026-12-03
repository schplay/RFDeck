import type { OutboundAlert } from '../notify/alert';
import type { RfdeckExtension } from './types';

/**
 * An example extension, in the core's tree so the core's tests can load it and
 * the extension points can't quietly break. It is never loaded by the free
 * build, and it does nothing a real edition would ship.
 *
 * It shows each point once:
 * - `register` adds a route under its own prefix;
 * - `authorize` admits a request carrying its header as a read-only principal,
 *   refuses one carrying its refusal header, and passes everything else to the
 *   PIN gate;
 * - `alertTargets` keeps the alerts it is given;
 * - `socket` answers its own event.
 */
export function createExampleExtension() {
  const delivered: OutboundAlert[] = [];

  const extension: RfdeckExtension = {
    name: 'example',
    version: '1.0.0',

    async register(app, ctx) {
      app.get('/api/ext/example/hello', async request => ({
        edition: ctx.edition.productName,
        principal: (request as any).principal ?? null,
        channels: ctx.core.channels().length,
      }));
    },

    async authorize(request) {
      if (request.headers['x-example-refuse']) {
        return { result: 'deny', status: 403, code: 'EXAMPLE_REFUSED', message: 'Refused by the example extension' };
      }
      const who = request.headers['x-example-user'] ?? request.auth.exampleUser;
      if (typeof who === 'string' && who) {
        return { result: 'allow', principal: { id: who, name: who, role: 'viewer', readOnly: true } };
      }
      return { result: 'pass' };
    },

    alertTargets: [{
      name: 'example',
      async deliver(alert) { delivered.push(alert); },
    }],

    socket(io) {
      io.on('connection', socket => {
        socket.on('example:ping', (reply: (answer: string) => void) => {
          if (typeof reply === 'function') reply('pong');
        });
      });
    },
  };

  return { extension, delivered };
}
