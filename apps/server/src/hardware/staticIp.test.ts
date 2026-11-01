import { describe, it, expect, vi, beforeEach } from 'vitest';

// A device marked as having a static IP keeps its address. Offline, RFDeck
// waits for it there: it never starts a broadcast or a sweep, never widens one,
// and a device that answers somewhere else is not moved there.

const db = vi.hoisted(() => ({ rows: [] as any[], updates: [] as any[], settings: [] as any[] }));
vi.mock('../db', () => ({
  prisma: {
    settings: { updateMany: async (args: any) => { db.settings.push(args); return { count: 1 }; } },
    inventoryDevice: {
      findMany: async () => db.rows,
      findUnique: async ({ where }: any) => db.rows.find(r => r.id === where.id) ?? null,
      update: async (args: any) => { db.updates.push(args); return {}; },
    },
  },
}));
vi.mock('./sennheiser/McpBus', () => ({
  mcpBus: {
    getActiveInterfaces: () => [], getBroadcastAddresses: () => [],
    addHandler: vi.fn(), removeHandler: vi.fn(), addAnyHandler: vi.fn(), removeAnyHandler: vi.fn(),
    sendTo: vi.fn(), sendToMany: vi.fn(),
  },
}));

import { DeviceManagerService } from './sennheiser/DeviceManagerService';
import { Backoff } from './backoff';
import { parseConfigFile } from '../cloud/configFile';

/** The device manager with only what these paths touch. */
function manager(down: Array<{ key: string; staticIp: boolean }>) {
  const dm: any = Object.create(DeviceManagerService.prototype);
  Object.assign(dm, {
    clients: new Map(down.map(d => [d.key, { isConnected: false }])),
    staticIds: new Set(down.filter(d => d.staticIp).map(d => d.key)),
    deviceNames: new Map(),
    lastUnreachableSignature: '',
    broadcastBackoff: new Backoff(20_000, 300_000),
    nextBroadcastAt: 0,
    toldAboutStatic: new Set(),
    discovery: { broadcastMcpProbe: vi.fn(), setSearchHints: vi.fn(), scan: vi.fn(async () => {}) },
  });
  dm.maybeAutoScan = vi.fn();
  dm.emitAlert = vi.fn();
  dm.untrackDevice = vi.fn();
  return dm;
}

beforeEach(() => {
  db.rows = [];
  db.updates = [];
});

describe('a device with a static IP that is offline', () => {
  it('starts no broadcast and no sweep', () => {
    const dm = manager([{ key: '10.0.0.5:443', staticIp: true }]);
    dm.recoveryTick();
    expect(dm.discovery.broadcastMcpProbe).not.toHaveBeenCalled();
    expect(dm.maybeAutoScan).not.toHaveBeenCalled();
  });

  it('does not stop the search for a missing device whose address can change', () => {
    const dm = manager([
      { key: '10.0.0.5:443', staticIp: true },
      { key: '10.0.0.6:443', staticIp: false },
    ]);
    dm.recoveryTick();
    expect(dm.discovery.broadcastMcpProbe).toHaveBeenCalledTimes(1);
    expect(dm.maybeAutoScan).toHaveBeenCalledTimes(1);
  });

  it('does not widen a sweep to its subnet', async () => {
    db.rows = [
      { ip: '10.9.9.5', manufacturer: 'Sennheiser', model: 'EW-DX EM 2', staticIp: true },
      { ip: '10.8.8.6', manufacturer: 'Sennheiser', model: 'EW-DX EM 2', staticIp: false },
    ];
    const dm = manager([]);
    await dm.scanForMissingDevices();
    expect(dm.discovery.setSearchHints).toHaveBeenCalledWith(['10.8.8.6']);
  });
});

describe('a device with a static IP that answers somewhere else', () => {
  const device = { id: 'd1', name: 'Rack A', ip: '10.0.0.5', port: 443, staticIp: true };

  it('is not moved, and the operator is told once', async () => {
    db.rows = [device];
    const dm = manager([]);
    await dm.migrateDeviceIp(device, '10.0.0.77', 443);
    await dm.migrateDeviceIp(device, '10.0.0.77', 443);
    expect(db.updates).toEqual([]);
    expect(dm.untrackDevice).not.toHaveBeenCalled();
    expect(dm.emitAlert).toHaveBeenCalledTimes(1);
    expect(dm.emitAlert.mock.calls[0][0]).toMatchObject({ type: 'DEVICE_STATIC_IP_ELSEWHERE' });
  });

  it('is followed as before when its address can change', () => {
    const dm = manager([]);
    expect(dm.keepsItsAddress({ ...device, staticIp: false }, '10.0.0.77')).toBe(false);
    expect(dm.emitAlert).not.toHaveBeenCalled();
  });
});

describe('a configuration backup', () => {
  it('keeps the setting, and reads an older file as not static', () => {
    const base = {
      configFile: 1, settings: {}, performers: [], audioPatch: [],
      instance: { version: null, edition: null },
    };
    const device = { id: 'd1', name: 'A', manufacturer: 'Sennheiser', model: 'EW-DX', ip: '10.0.0.5', port: 443 };
    const withIt = parseConfigFile({ ...base, devices: [{ ...device, staticIp: true }] } as any);
    const without = parseConfigFile({ ...base, devices: [device] } as any);
    expect(withIt.devices[0].staticIp).toBe(true);
    expect(without.devices[0].staticIp).toBe(false);
  });
});

describe('the retired discovery exclusion list', () => {
  it('is cleared on start, so a later release can drop the column without a data-loss refusal', async () => {
    db.settings = [];
    await manager([]).clearRetiredExclusionList();
    expect(db.settings).toEqual([{ where: { discoveryIgnore: { not: null } }, data: { discoveryIgnore: null } }]);
  });
});
