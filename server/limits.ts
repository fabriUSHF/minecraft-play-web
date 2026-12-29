/** Cubo de fichas: `rate` por segundo con ráfagas de hasta `burst`. */
export class Bucket {
  private tokens: number; private at: number;
  readonly rate: number; readonly burst: number;
  constructor(rate: number, burst: number, now = Date.now()) { this.rate = rate; this.burst = burst; this.tokens = burst; this.at = now; }
  take(n = 1, now = Date.now()): boolean {
    this.tokens = Math.min(this.burst, this.tokens + Math.max(0, now - this.at) / 1000 * this.rate);
    this.at = now;
    if (this.tokens < n) return false;
    this.tokens -= n;
    return true;
  }
  full(now = Date.now()) { return this.tokens + (now - this.at) / 1000 * this.rate >= this.burst; }
}
/** Un cubo por clave (IP, usuario). Los cubos llenos se olvidan. */
export class KeyedLimiter {
  private map = new Map<string, Bucket>();
  readonly rate: number; readonly burst: number;
  constructor(rate: number, burst: number) { this.rate = rate; this.burst = burst; }
  take(key: string): boolean {
    if (this.map.size > 5000) for (const [k, b] of this.map) if (b.full()) this.map.delete(k);
    let b = this.map.get(key);
    if (!b) this.map.set(key, (b = new Bucket(this.rate, this.burst)));
    return b.take();
  }
}
