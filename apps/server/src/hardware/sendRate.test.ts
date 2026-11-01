import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// How much RFDeck sends on a network when its hardware isn't there.
//
// RFDeck took down other equipment on a network it shared: a server whose
// receivers were away kept knocking on their addresses and sweeping the
// subnets around them, at fixed rates, for as long as it ran. Every limit
// below is asserted as a number of packets or attempts over a period, so a
// change that brings back a fixed retry or an unpaced sweep fails here.

const sent = vi.hoisted(() => ({ times: [] as number[], ifaces: [] as Array<{ address: string; netmask: string }> }));
vi.mock('./sennheiser/McpBus', () => ({
  mcpBus: {
    getActiveInterfaces: () => sent.ifaces,
    getBroadcastAddresses: () => ['192.0.2.255'],
    addHandler: vi.fn(), removeHandler: vi.fn(),
    addAnyHandler: vi.fn(), removeAnyHandler: vi.fn(),
    sendTo: vi.fn(() => { sent.times.push(Date.now()); }),
    sendToMany: vi.fn(),
  },
}));
vi.mock('../db', () => ({ prisma: {} }));
// A device that announces itself but never answers the probe.
const announced = vi.hoisted(() => ({ probes: 0 }));
vi.mock('./sennheiser/digital6000/probe', () => ({
  probeSscUdp: vi.fn(async () => { announced.probes++; return null; }),
}));

import { Backoff, SendPacer, ProbeGate } from './backoff';
import { SSCClient } from './sennheiser/SSCClient';
import { ShureClient } from './shure/ShureClient';
import { Digital6000Client } from './sennheiser/digital6000/Digital6000Client';
import { DeviceManagerService } from './sennheiser/DeviceManagerService';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-01T12:00:00Z'));
  sent.times.length = 0;
  sent.ifaces.length = 0;
});
afterEach(() => { vi.useRealTimers(); });

describe('a backoff', () => {
  it('doubles to its ceiling, and starts again once something works', () => {
    const b = new Backoff(2_000, 60_000);
    expect([b.next(), b.next(), b.next(), b.next(), b.next(), b.next(), b.next()])
      .toEqual([2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000]);
    b.reset();
    expect(b.next()).toBe(2_000);
  });
});

describe('the discovery pacer', () => {
  it('never lets more than its rate out, however hard it is asked', async () => {
    const pacer = new SendPacer(100, 20);
    let taken = 0;
    // Far more than ten seconds' worth, asked for all at once.
    const all = Array.from({ length: 5_000 }, () => pacer.take(1).then(() => { taken++; }));
    await vi.advanceTimersByTimeAsync(10_000);
    // Ten seconds at 100 a second, plus the burst it starts with.
    expect(taken).toBeLessThanOrEqual(100 * 10 + 20);
    expect(taken).toBeGreaterThan(900);
    await vi.advanceTimersByTimeAsync(60_000);
    await Promise.all(all);
  });
});

describe('a sweep', () => {
  it('sends no more than the shared ceiling in any second', async () => {
    const { DiscoveryService, DISCOVERY_PACKETS_PER_SECOND } = await import('./sennheiser/DiscoveryService');
    // Two /24s; the rate doesn't depend on how many.
    for (let i = 0; i < 2; i++) sent.ifaces.push({ address: `10.2.${i}.10`, netmask: '255.255.255.0' });
    const service = new DiscoveryService(false);
    const done = (service as any).runUdpProbes();
    await vi.advanceTimersByTimeAsync(MINUTE);
    await done;

    expect(sent.times.length).toBe(2 * 254 * 2);
    const perSecond = new Map<number, number>();
    for (const t of sent.times) perSecond.set(Math.floor(t / 1000), (perSecond.get(Math.floor(t / 1000)) ?? 0) + 1);
    // The ceiling, plus the burst a second can start with.
    expect(Math.max(...perSecond.values())).toBeLessThanOrEqual(DISCOVERY_PACKETS_PER_SECOND + 20);
  }, 60_000);
});

describe('an EW-DX that is unreachable', () => {
  function offline() {
    const client = new SSCClient('192.0.2.50', 443, '');
    client.on('disconnected', () => {});
    const probe = vi.fn().mockRejectedValue(Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }));
    (client as any).probe = probe;
    return { client, probe };
  }

  it('is tried a handful of times in ten minutes, not 2,400', async () => {
    const { client, probe } = offline();
    // Polled every 250 ms, as the device manager does.
    for (let t = 0; t < 10 * MINUTE; t += 250) {
      await (client as any).poll();
      vi.advanceTimersByTime(250);
    }
    // 2, 4, 8, 16, 32 seconds, then once a minute: about fifteen.
    expect(probe.mock.calls.length).toBeLessThanOrEqual(16);
    expect(probe.mock.calls.length).toBeGreaterThan(5);
  });

  it('knocks once per attempt, not on all five paths', async () => {
    const client = new SSCClient('192.0.2.50', 443, '');
    const get = vi.fn().mockRejectedValue(Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }));
    (client as any).clientFor = () => ({ get });
    await expect((client as any).probe()).rejects.toThrow();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('is polled at full speed again as soon as it answers', async () => {
    const { client, probe } = offline();
    for (let i = 0; i < 6; i++) { await (client as any).poll(); vi.advanceTimersByTime(60_000); }
    probe.mockResolvedValue(undefined);
    (client as any).isSSCv2 = false;
    (client as any).pollOsc = vi.fn().mockResolvedValue({});
    vi.advanceTimersByTime(60_000);
    await (client as any).poll();
    expect((client as any).nextAttemptAt).toBe(0);
  });
});

describe('an EW-DX that refuses its live stream', () => {
  it('is asked for one a handful of times in ten minutes, not 2,400', async () => {
    const client: any = new SSCClient('192.0.2.52', 443, '');
    client.baseUrl = 'https://192.0.2.52:443';
    const get = vi.fn().mockRejectedValue(Object.assign(new Error('busy'), { response: { status: 503 } }));
    client.httpsClient = { get };
    // Asked on every 250 ms poll, as the client does.
    for (let t = 0; t < 10 * MINUTE; t += 250) {
      client.startSSCv2Subscription();
      await vi.advanceTimersByTimeAsync(250);
    }
    expect(get.mock.calls.length).toBeLessThanOrEqual(16);
  });
});

describe('mDNS answers from a receiver', () => {
  it('cost it one identity request per ten minutes, however many arrive', async () => {
    const { DiscoveryService } = await import('./sennheiser/DiscoveryService');
    const service: any = new DiscoveryService(true);
    // The request itself is replaced; what is counted is whether one is made.
    let requests = 0;
    const gate = service.registerSerial.bind(service);
    vi.spyOn(service.serialAskedAt, 'set').mockImplementation(function (this: Map<string, number>, k: string, v: number) {
      requests++;
      return Map.prototype.set.call(this, k, v);
    });
    for (let t = 0; t < 30 * MINUTE; t += 1_000) {
      // One answer a second, as a busy network's browsers produce. Not awaited:
      // the decision is made before the request is sent.
      void gate('192.0.2.53').catch(() => {});
      vi.advanceTimersByTime(1_000);
    }
    expect(requests).toBeLessThanOrEqual(3);
  });
});

describe('reconnecting to a Shure or Digital 6000 that is not there', () => {
  for (const [name, make, connect] of [
    ['Shure', () => new ShureClient('192.0.2.60'), 'connect'],
    ['Digital 6000', () => new Digital6000Client('192.0.2.61'), 'open'],
  ] as const) {
    it(`${name}: backs off from five seconds to a minute`, () => {
      const client: any = make();
      let attempts = 0;
      // Each attempt fails straight away and asks to be rescheduled.
      client.stopped = false;
      client[connect] = () => { attempts++; client.scheduleReconnect(); };
      client.scheduleReconnect();
      vi.advanceTimersByTime(HOUR);
      // A fixed five seconds was 720 an hour. 5, 10, 20, 40, then once a minute.
      expect(attempts).toBeLessThanOrEqual(64);
      expect(attempts).toBeGreaterThan(50);
      client.stopped = true;
    });
  }
});

describe('automatic sweeps while devices are missing', () => {
  function manager() {
    const dm: any = Object.create(DeviceManagerService.prototype);
    Object.assign(dm, {
      lastAutoScanAt: 0,
      AUTO_SCAN_COOLDOWN_MS: 20_000,
      autoScanGapMs: 20_000,
      AUTO_SCAN_GAP_MAX_MS: 30 * MINUTE,
      autoScanTimes: [],
      broadcastBackoff: new Backoff(20_000, 5 * MINUTE),
      nextBroadcastAt: 0,
    });
    dm.scanForMissingDevices = vi.fn(async () => {});
    return dm;
  }

  it('slow to a few an hour while nothing changes', () => {
    const dm = manager();
    // The recovery timer asks every twenty seconds, for a day.
    for (let t = 0; t < 24 * HOUR; t += 20_000) {
      dm.maybeAutoScan();
      vi.advanceTimersByTime(20_000);
    }
    // 20 s, 40 s, … doubling to half an hour: about fifty in a day, not 720.
    expect(dm.scanForMissingDevices.mock.calls.length).toBeLessThanOrEqual(60);
  });

  it('never exceed six an hour, even when a flapping device keeps resetting the backoff', () => {
    const dm = manager();
    for (let t = 0; t < 3 * HOUR; t += 20_000) {
      dm.resetAutoScanGap();
      dm.maybeAutoScan();
      vi.advanceTimersByTime(20_000);
    }
    expect(dm.scanForMissingDevices.mock.calls.length).toBeLessThanOrEqual(3 * DeviceManagerService.AUTO_SCANS_PER_HOUR);
  });
});

describe('a device that announces itself and never answers', () => {
  it('is probed a handful of times in an hour, not on every announcement', async () => {
    const { DiscoveryService } = await import('./sennheiser/DiscoveryService');
    const service: any = new DiscoveryService(true);
    announced.probes = 0;
    // An `_ssc._udp` announcement every five seconds for an hour.
    for (let t = 0; t < HOUR; t += 5_000) {
      service.onSscUdpAnnouncement('192.0.2.70', 45, 'Something');
      await vi.advanceTimersByTimeAsync(5_000);
    }
    // 30 s, 1, 2, 4, 8, 16, then 30 minutes apart: about eight, not 720.
    expect(announced.probes).toBeLessThanOrEqual(9);
    expect(announced.probes).toBeGreaterThan(3);
  });

  it('is probed again at once after it has answered', () => {
    const gate = new ProbeGate(30_000, 30 * MINUTE);
    gate.failed('a');
    expect(gate.mayProbe('a')).toBe(false);
    gate.succeeded('a');
    expect(gate.mayProbe('a')).toBe(true);
  });
});
