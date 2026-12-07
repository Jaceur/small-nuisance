// The bite skill check. Pure logic: drawing lives in render.js.
// The needle starts at the top and sweeps once. Press inside the zone, before it passes.
// With `retry` on, a miss goes round again instead of ending the bite.

export class Dial {
  constructor({ hits, period, zone, perfect, rng, wobble = 0, alternate = false }) {
    Object.assign(this, { hits, period, zone, perfect, rng, wobble, alternate });
    this.retry = false;
    this.misses = 0;
    this.done = 0;
    this.perfects = 0;
    this.result = null; // "success" or "fail" once finished
    this.last = null; // "hit", "perfect" or "miss"
    this.next();
  }
  next() {
    this.phase = "ready";
    this.t = 0;
    this.angle = 0;
    this.dir = this.alternate && this.done % 2 === 1 ? -1 : 1;
    this.base = this.rng.range(110 + this.wobble, 340 - this.zone - this.wobble);
  }
  /** Where the zone starts now, in degrees travelled by the needle. */
  get start() {
    return this.base + Math.sin(this.t * 3.4) * this.wobble;
  }
  update(dt) {
    if (this.result) return;
    this.t += dt;
    if (this.phase === "ready" && this.t >= 0.55) {
      this.phase = "spin";
      this.t = 0;
    } else if (this.phase === "spin") {
      this.angle += (360 / this.period) * dt;
      if (this.angle > this.start + this.zone + 2) this.miss();
    } else if (this.phase === "pause" && this.t >= 0.45) {
      if (this.last === "miss" && !this.retry) this.result = "fail";
      else if (this.done >= this.hits) this.result = "success";
      else this.next();
    }
  }
  /** The player pressed the button. Returns what happened, or null if it was too soon to count. */
  press() {
    if (this.phase !== "spin") return null;
    const into = this.angle - this.start;
    if (into < -1.5 || into > this.zone + 1.5) return this.miss();
    this.done++;
    this.last = into <= this.perfect + 1 ? "perfect" : "hit";
    if (this.last === "perfect") this.perfects++;
    this.hold();
    return this.last;
  }
  miss() {
    this.last = "miss";
    this.misses++;
    this.hold();
    return this.last;
  }
  hold() {
    this.frozen = this.start;
    this.phase = "pause";
    this.t = 0;
  }
}
