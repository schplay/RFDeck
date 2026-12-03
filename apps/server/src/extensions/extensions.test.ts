import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'events';
import fs from 'fs';
import os from 'os';
import path from 'path';
import Fastify from 'fastify';

// The extension points, exercised through the in-tree example extension so
// they can't break unnoticed while the free build loads none.

vi.mock('../db', () => ({
  prisma: {
    inventoryDevice: { findMany: async () => [{ id: 'd1', name: 'Rack A', manufacturer: 'Shure', model: 'AD4D', ip: '10.0.0.5', port: 2202, active: true }] },
    show: { findMany: async () => [{ id: 's1', name: 'Matinee', date: null, venue: null }] },
  },
}));

import { createExampleExtension } from './example';
import { makeExtensionContext } from './context';
import { gateByExtensions, authorizeByExtensions, socketAuthRequest } from './gate';
import { extensionSpecifiers, loadExtensions } from './load';
import { attachAlertTargets } from '../notify/dispatcher';
import { CORE_EDITION, readEdition } from '../edition';
import type { RfdeckExtension } from './types';
import { MerosClient, resolveMerosClientBinary } from '../cloud/merosClient';

// Cold imports of the server modules take a few seconds on the first test.
vi.setConfig({ testTimeout: 30_000 });

/** A device manager stand-in: channels and alert events. */
function devices() {
  const source = Object.assign(new EventEmitter(), {
    getChannelSnapshot: () => [{ id: '10.0.0.5:2202:1', name: 'Vocal 1', deviceId: '10.0.0.5:2202', role: 'mic' }],
  });
  return source;
}

async function app(extensions: RfdeckExtension[]) {
  const source = devices();
  const ctx = makeExtensionContext({ edition: CORE_EDITION, dataDir: os.tmpdir(), devices: () => source });
  const f = Fastify();
  f.decorateRequest('principal', null);
  // The core's gate, with a PIN gate that refuses everything it is asked about.
  f.addHook('onRequest', async (request, reply) => {
    if (await gateByExtensions(request, reply, extensions, ctx)) return;
    return reply.code(401).send({ code: 'PIN_REQUIRED' });
  });
  for (const e of extensions) await e.register?.(f, ctx);
  return { f, ctx, source };
}

describe('an extension', () => {
  it('adds its own routes, and sees the core through its context', async () => {
    const { extension } = createExampleExtension();
    const { f } = await app([extension]);
    const res = await f.inject({ method: 'GET', url: '/api/ext/example/hello', headers: { 'x-example-user': 'pat' } });
    expect(res.json()).toEqual({
      edition: 'RFDeck',
      principal: { id: 'pat', name: 'pat', role: 'viewer', readOnly: true },
      channels: 1,
    });
  });

  it('decides a request before the PIN gate, or passes it on', async () => {
    const { extension } = createExampleExtension();
    const { f } = await app([extension]);
    const refused = await f.inject({ method: 'GET', url: '/api/ext/example/hello', headers: { 'x-example-refuse': '1' } });
    expect(refused.statusCode).toBe(403);
    expect(refused.json().code).toBe('EXAMPLE_REFUSED');
    const passed = await f.inject({ method: 'GET', url: '/api/ext/example/hello' });
    expect(passed.json().code).toBe('PIN_REQUIRED');
  });

  it('decides a socket handshake the same way', async () => {
    const { extension } = createExampleExtension();
    const ctx = makeExtensionContext({ edition: CORE_EDITION, dataDir: os.tmpdir(), devices: () => undefined });
    const handshake = (auth: Record<string, unknown>) => socketAuthRequest({ address: '10.0.0.9', headers: {}, auth });
    expect(await authorizeByExtensions([extension], handshake({ exampleUser: 'sam' }), ctx))
      .toMatchObject({ result: 'allow', principal: { id: 'sam', readOnly: true } });
    expect(await authorizeByExtensions([extension], handshake({}), ctx)).toEqual({ result: 'pass' });
  });

  it('fails closed when its authorizer fails', async () => {
    const broken: RfdeckExtension = {
      name: 'broken', version: '0.0.0',
      async authorize() { throw new Error('database unavailable'); },
    };
    const { f } = await app([broken]);
    const res = await f.inject({ method: 'GET', url: '/api/anything' });
    expect(res.statusCode).toBe(503);
    expect(res.json().code).toBe('AUTHORIZATION_FAILED');
  });

  it('gets the alerts the core raises', async () => {
    const { extension, delivered } = createExampleExtension();
    const { source } = await app([extension]);
    attachAlertTargets(source, extension.alertTargets!);
    source.emit('alert', { id: 'a1', timestamp: 'now', severity: 'WARNING', type: 'RF_DROPOUT', message: 'Vocal 1 dropped out' });
    await new Promise(r => setImmediate(r));
    expect(delivered.map(a => a.id)).toEqual(['a1']);
  });

  it("reads the core's devices and shows by id and name", async () => {
    const { ctx } = await app([]);
    expect((await ctx.core.devices())[0]).toMatchObject({ id: 'd1', name: 'Rack A' });
    expect((await ctx.core.shows())[0]).toMatchObject({ id: 's1', name: 'Matinee' });
  });
});

describe('the list of extensions to load', () => {
  let dir = '';
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfdeck-ext-')); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('is empty in the core build', () => {
    expect(extensionSpecifiers(dir, {})).toEqual([]);
    expect(loadExtensions(dir, {})).toEqual([]);
  });

  it('comes from extensions.json beside the database, or from the desktop shell', () => {
    fs.writeFileSync(path.join(dir, 'extensions.json'), '["@vendor/rfdeck-users"]');
    expect(extensionSpecifiers(dir, {})).toEqual(['@vendor/rfdeck-users']);
    expect(extensionSpecifiers(dir, { RFDECK_EXTENSIONS: '["./local.js"]' })).toEqual(['./local.js']);
  });

  it('refuses to start without a listed extension, rather than run without it', () => {
    fs.writeFileSync(path.join(dir, 'not-an-extension.js'), 'module.exports = { hello: 1 };');
    expect(() => loadExtensions(dir, { RFDECK_EXTENSIONS: '["./not-an-extension.js"]' })).toThrow(/does not export/);
    expect(() => extensionSpecifiers(dir, { RFDECK_EXTENSIONS: '{"a":1}' })).toThrow(/JSON array/);
  });
});

describe('the edition', () => {
  it('is RFDeck in the core', () => {
    expect(readEdition({}).productName).toBe('RFDeck');
  });

  it('comes from the file an edition points at', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfdeck-edition-'));
    try {
      const file = path.join(dir, 'edition.json');
      fs.writeFileSync(file, JSON.stringify({ id: 'paid', productName: 'Paid Edition', appId: 'com.example.paid', about: 'An edition.' }));
      expect(readEdition({ RFDECK_EDITION_FILE: file })).toMatchObject({ id: 'paid', productName: 'Paid Edition' });
      fs.writeFileSync(file, '{"id": "half"}');
      expect(readEdition({ RFDECK_EDITION_FILE: file })).toEqual(CORE_EDITION);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Meros, for an extension', () => {
  it('says which client this install links with, and what shape it runs in', () => {
    const ctx = makeExtensionContext({
      edition: CORE_EDITION, dataDir: os.tmpdir(), devices: () => undefined, shape: 'desktop',
      cloud: () => ({ meros: {} as any, instanceSession: { name: 'instance', clientId: 'rfdeck-desktop', scopes: [] } }),
    });
    expect(ctx.meros()!.instanceClientId).toBe('rfdeck-desktop');
    expect(ctx.shape).toBe('desktop');
    expect(makeExtensionContext({ edition: CORE_EDITION, dataDir: os.tmpdir(), devices: () => undefined }).shape).toBe('server');
  });

  it("tells a browser's own Meros sign-in from no sign-in", async () => {
    const people = { configured: true, resolve: async (t: string | undefined) => (t === 'p1' ? { sub: 'u1', name: 'Pat', email: null, session: 'person-x' } : null) };
    const ctx = makeExtensionContext({
      edition: CORE_EDITION, dataDir: os.tmpdir(), devices: () => undefined,
      cloud: () => ({ meros: null, instanceSession: null, people }),
    });
    expect(await ctx.people()!.resolve('p1')).toEqual({ sub: 'u1', name: 'Pat', email: null });
    expect(await ctx.people()!.resolve('other')).toBeNull();
    const none = makeExtensionContext({ edition: CORE_EDITION, dataDir: os.tmpdir(), devices: () => undefined, cloud: () => ({ meros: null, instanceSession: null, people: { ...people, configured: false } }) });
    expect(none.people()).toBeNull();
  });

  it('is absent on an install with no Meros configuration', () => {
    const ctx = makeExtensionContext({ edition: CORE_EDITION, dataDir: os.tmpdir(), devices: () => undefined, cloud: () => ({ meros: null, instanceSession: null }) });
    expect(ctx.meros()).toBeNull();
  });

  it("runs commands through the core's helper, with the core's state", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfdeck-ext-meros-'));
    try {
      const client = new MerosClient(
        { baseUrl: 'fake:', clientId: 'rfdeck-server', browserClientId: null, packKeys: new Map() },
        resolveMerosClientBinary(),
        { stateDir: path.join(dir, 'meros'), keyFile: path.join(dir, 'meros.key') },
      );
      const ctx = makeExtensionContext({
        edition: CORE_EDITION, dataDir: dir, devices: () => undefined,
        cloud: () => ({ meros: client, instanceSession: null }),
      });
      const keys = await ctx.meros()!.run<{ server: Record<string, string> }>('fake.keys');
      expect(Object.keys(keys.server).length).toBeGreaterThan(0);
      expect(await ctx.meros()!.run('server.status', { keys: keys.server })).toMatchObject({ active: false });
      // No link, so nothing can act as the instance.
      expect(() => ctx.meros()!.runAsInstance('signin.status')).toThrow(/no link/);

      // A command's lines, as they arrive.
      const lines: Record<string, unknown>[] = [];
      const run = ctx.meros()!.stream('fake.keys', {}, line => lines.push(line));
      expect(await run.done).toBe(0);
      expect(lines[0]).toMatchObject({ ok: true });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});

describe('the build date', () => {
  it('is read when the build stamps it, and ignored when malformed', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfdeck-edition-'));
    try {
      const file = path.join(dir, 'edition.json');
      const base = { id: 'paid', productName: 'Paid', appId: 'com.example.paid', about: 'An edition.' };
      fs.writeFileSync(file, JSON.stringify({ ...base, buildDate: '2026-12-03' }));
      expect(readEdition({ RFDECK_EDITION_FILE: file }).buildDate).toBe('2026-12-03');
      fs.writeFileSync(file, JSON.stringify({ ...base, buildDate: 'yesterday' }));
      expect(readEdition({ RFDECK_EDITION_FILE: file }).buildDate).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the PIN, for an extension', () => {
  it('finds the token a request carries, however it carries it', () => {
    const ctx = makeExtensionContext({ edition: CORE_EDITION, dataDir: os.tmpdir(), devices: () => undefined });
    const base = { ip: '10.0.0.9', fromThisComputer: false, path: '/api/x', auth: {}, query: {}, headers: {} };
    expect(ctx.pin.tokenOf({ ...base, transport: 'http', method: 'POST', headers: { 'x-rfdeck-token': 'h' } })).toBe('h');
    expect(ctx.pin.tokenOf({ ...base, transport: 'http', method: 'GET', query: { token: 'q' } })).toBe('q');
    // A token in a URL is accepted for reading only, as the core's gate does.
    expect(ctx.pin.tokenOf({ ...base, transport: 'http', method: 'POST', query: { token: 'q' } })).toBeUndefined();
    expect(ctx.pin.tokenOf({ ...base, transport: 'socket', method: 'GET', auth: { token: 's' } })).toBe('s');
    expect(ctx.pin.tokenValid('not-a-session')).toBe(false);
  });

  it("knows which paths the core opens without the PIN", () => {
    const ctx = makeExtensionContext({ edition: CORE_EDITION, dataDir: os.tmpdir(), devices: () => undefined });
    expect(ctx.pin.isOpen('GET', '/api/auth/status')).toBe(true);
    expect(ctx.pin.isOpen('GET', '/api/live')).toBe(true);
    expect(ctx.pin.isOpen('POST', '/api/live')).toBe(false);
    expect(ctx.pin.isOpen('GET', '/api/inventory')).toBe(false);
  });

  it('judges this computer the way the core does', () => {
    expect(socketAuthRequest({ address: '::ffff:127.0.0.1', headers: {} }).fromThisComputer).toBe(true);
    expect(socketAuthRequest({ address: '10.0.0.9', headers: {} }).fromThisComputer).toBe(false);
  });
});
