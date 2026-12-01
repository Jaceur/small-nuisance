// Seeded random numbers. The same text seed always gives the same run.

export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return h >>> 0;
}

export class Rng {
  constructor(seed) {
    this.s = hashString(String(seed));
  }
  /** 0 <= n < 1 (mulberry32) */
  next() {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) {
    return a + (b - a) * this.next();
  }
  /** Whole number from a to b, both included. */
  int(a, b) {
    return Math.floor(this.range(a, b + 1));
  }
  chance(p) {
    return this.next() < p;
  }
  pick(list) {
    return list[Math.floor(this.next() * list.length)];
  }
  shuffle(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
}

const FIRST = ["damp", "itchy", "humid", "sticky", "muggy", "smug", "petty", "sleepy", "warm", "swampy", "quiet", "rude"];
const SECOND = ["ankle", "elbow", "pond", "puddle", "earlobe", "curtain", "hammock", "lampshade", "biscuit", "kneecap", "teacup", "sandal"];

export function randomSeed() {
  const rng = new Rng(`${Date.now()}-${Math.random()}`);
  return `${rng.pick(FIRST)}-${rng.pick(SECOND)}-${rng.int(10, 99)}`;
}

export function cleanSeed(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}
