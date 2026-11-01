/**
 * How long to wait before trying something again that just failed: doubling
 * from `minMs` up to `maxMs`, and back to `minMs` once it works.
 *
 * Every retry RFDeck makes on the network goes through one of these. A fixed
 * retry interval is a permanent load on whatever sits at the address: a
 * receiver switched off for the weekend, or worse, an address DHCP has since
 * given to some other device, which then takes RFDeck's requests for as long
 * as RFDeck runs.
 */
export class Backoff {
  private current = 0;

  constructor(readonly minMs: number, readonly maxMs: number) {}

  /** The wait before the next attempt, after a failure. */
  next(): number {
    this.current = this.current === 0 ? this.minMs : Math.min(this.current * 2, this.maxMs);
    return this.current;
  }

  /** It worked: the next failure starts from the shortest wait again. */
  reset(): void {
    this.current = 0;
  }

  /** The wait most recently handed out, or 0 before any failure. */
  get delayMs(): number {
    return this.current;
  }
}

/**
 * A ceiling on how fast discovery puts packets on the wire, across everything
 * it sends: UDP probes and TCP connects alike.
 *
 * A token bucket: `perSecond` tokens a second, at most `burst` saved up. A
 * sweep takes one token per packet before sending it, so however many
 * addresses there are and however the sends are spread across workers, the
 * rate is bounded by this one number.
 *
 * Every packet to an address where nothing lives also makes the router send
 * an ARP broadcast to every port, so this is a ceiling on broadcasts too.
 */
export class SendPacer {
  private tokens: number;
  private last: number;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    readonly perSecond: number,
    readonly burst: number = perSecond,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.tokens = burst;
    this.last = now();
  }

  /** Wait until `count` packets may be sent. Callers are served in order. */
  take(count = 1): Promise<void> {
    const turn = this.queue.then(() => this.wait(count));
    this.queue = turn.catch(() => {});
    return turn;
  }

  private async wait(count: number): Promise<void> {
    for (;;) {
      const now = this.now();
      // Never negative: a clock set back must not drain the bucket and stall
      // discovery until it catches up.
      const elapsedMs = Math.max(0, now - this.last);
      this.tokens = Math.min(this.burst, this.tokens + (elapsedMs / 1000) * this.perSecond);
      this.last = now;
      if (this.tokens >= count) {
        this.tokens -= count;
        return;
      }
      const shortMs = ((count - this.tokens) / this.perSecond) * 1000;
      await new Promise<void>(resolve => setTimeout(resolve, Math.max(1, Math.ceil(shortMs))));
    }
  }
}

/**
 * Per address: whether it may be probed again yet.
 *
 * For devices that announce themselves (Shure over SLP, Digital 6000 over
 * mDNS) and then don't answer the probe the announcement prompts. Announcements
 * repeat every few seconds, so without this a device on those channels that
 * isn't one RFDeck can talk to was asked again on every one, forever.
 */
export class ProbeGate {
  private waits = new Map<string, { backoff: Backoff; until: number }>();

  constructor(
    private readonly minMs = 30_000,
    private readonly maxMs = 30 * 60_000,
    private readonly now: () => number = () => Date.now(),
  ) {}

  mayProbe(key: string): boolean {
    const wait = this.waits.get(key);
    return !wait || this.now() >= wait.until;
  }

  /** The probe got no useful answer: wait longer before the next one. */
  failed(key: string): void {
    const wait = this.waits.get(key) ?? { backoff: new Backoff(this.minMs, this.maxMs), until: 0 };
    wait.until = this.now() + wait.backoff.next();
    this.waits.set(key, wait);
  }

  succeeded(key: string): void {
    this.waits.delete(key);
  }
}
