// Gibs: the bits of broken things, thrown about in the room's own space.
//
// Shards, splinters, soil, leaves, paper and splashes fly out, bounce off the floor and the tops
// of furniture, then settle and stay for the rest of the room. Drops land as puddles. This is
// all for show: nothing here changes the rules.
import { PROPS } from "./furniture.js";
import { px, py, R, shade } from "./iso.js";

const G = 22; // gravity, in height units a second, every second
const MAX_REST = 320; // settled bits kept; the oldest go first
const MAX_FLYING = 260;
const LIGHT = new Set(["paper", "leaf"]); // these flutter down

/** How each breakable thing comes apart. Colours not listed come from the thing itself. */
const RECIPES = {
  glass: { shards: 16, glassy: true, liquid: "#b98a5a", word: "CRASH!" },
  mug: { shards: 14, liquid: "#7a5238", word: "SMASH!" },
  jar: { shards: 14, glassy: true, liquid: "#e0a458", word: "SPLAT!" },
  can: { chunks: 5, liquid: "#8fd0d4", word: "CLANG!" },
  vase: { shards: 18, liquid: "#8fd0d4", leaves: ["#c8553d", "#e0a458"], word: "SMASH!" },
  pot: { shards: 14, soil: "#6b4b36", leaves: ["#7fa06a", "#9cb984"], word: "CRASH!" },
  cactus: { shards: 12, soil: "#6b4b36", leaves: ["#5f8257", "#7fa06a"], word: "CRUNCH!" },
  books: { paper: 16, chunks: 3, word: "THUD!" },
  frame: { shards: 12, glassy: true, splinters: 6, word: "CRACK!" },
  tower: { shards: 26, word: "CRASH!" },
  gnome: { shards: 16, chunks: 6, word: "BONK!" },
  cone: { chunks: 5, word: "BOINK!" },
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const unique = (list) => [...new Set(list.filter(Boolean))];

/** Top of whatever stands at (x, y): the floor, or a piece of furniture. */
function groundAt(level, x, y) {
  let top = 0;
  for (const it of level.items) {
    if (it.prims.length && it.h > top && x > it.x0 && x < it.x1 && y > it.y0 && y < it.y1) top = it.h;
  }
  return top;
}

export class Debris {
  constructor() {
    this.clear();
  }
  clear() {
    this.flying = [];
    this.rest = [];
    this.words = [];
    this.dust = [];
    this.time = 0;
  }

  /**
   * Throw `n` bits from a point. `tint` colours them for the light where they start.
   * shape: shard, chunk, splinter, paper, leaf, soil or drop.
   */
  throw(x, y, z, n, colors, { shape = "shard", speed = 3.4, up = 5.5, size = 0.1, spread = 0.12, tint = (c) => c } = {}) {
    for (let i = 0; i < n && this.flying.length < MAX_FLYING; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.flying.push({
        x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * spread, z: z + Math.random() * 0.15,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: up * (0.45 + Math.random() * 0.75),
        s: size * (0.6 + Math.random() * 0.8), c: tint(pick(colors)), shape,
        rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * 24, bounces: 0, seed: Math.random() * 9,
      });
    }
  }

  /** A pop of dust where something hit. */
  puff(x, y, z, r = 0.6, n = 6) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random();
      this.dust.push({ x, y, z, vx: Math.cos(a) * r * 2.2, vy: Math.sin(a) * r * 2.2, t: 0, life: 0.5 + Math.random() * 0.3, r: 0.12 + Math.random() * 0.1 });
    }
  }

  /** A cartoon word that pops up out of the wreckage. */
  word(text, x, y, z, { size = 1, color = "#fff6e4" } = {}) {
    this.words.push({ text, x, y, z, t: 0, size, color, tilt: (Math.random() - 0.5) * 0.4 });
  }

  /** A prop smashes: its recipe decides what flies out. `big` throws more (an own goal). */
  shatter(prop, { big = false, tint } = {}) {
    const r = RECIPES[prop.kind] ?? { shards: 10, word: "CRASH!" };
    const own = unique(PROPS[prop.kind].prims(false, 0).map((p) => p.c));
    const k = big ? 1.6 : 1;
    const x = prop.x;
    const y = prop.y;
    const z = prop.z + 0.15;
    const o = { tint };
    if (r.shards) this.throw(x, y, z, Math.round(r.shards * k), r.glassy ? [...own, "#eef6f6", "#d8eef0"] : own, { ...o, shape: "shard", size: 0.11 });
    if (r.chunks) this.throw(x, y, z, Math.round(r.chunks * k), own, { ...o, shape: "chunk", size: 0.13, speed: 2.6 });
    if (r.splinters) this.throw(x, y, z, Math.round(r.splinters * k), ["#8a5a3c", "#a8744e"], { ...o, shape: "splinter", size: 0.12 });
    if (r.paper) this.throw(x, y, z + 0.2, Math.round(r.paper * k), ["#f4efe4", "#e9d8a6", "#fffaf0", ...own], { ...o, shape: "paper", size: 0.14, up: 6.5, speed: 2.6 });
    if (r.soil) this.throw(x, y, z, Math.round(14 * k), [r.soil, shade(r.soil, -0.2)], { ...o, shape: "soil", size: 0.06, speed: 2.4 });
    if (r.leaves) this.throw(x, y, z + 0.2, Math.round(8 * k), r.leaves, { ...o, shape: "leaf", size: 0.12, up: 5 });
    if (r.liquid) this.throw(x, y, z, Math.round(12 * k), [r.liquid], { ...o, shape: "drop", size: 0.07, speed: 2.8, up: 4 });
    this.puff(x, y, prop.z, 0.5, big ? 10 : 6);
    this.word(r.word ?? "CRASH!", x, y, prop.z + 0.15, { size: big ? 1.35 : 1, color: big ? "#ffce73" : "#fff6e4" });
  }

  /** A hard knock takes a chip off furniture: a spray of splinters. */
  chip(item, x, y, z, tint) {
    const colors = unique(item.prims.filter((p) => !p.glow).map((p) => p.c)).slice(0, 4);
    this.throw(x, y, z, 10, colors, { shape: "splinter", size: 0.12, speed: 3, up: 5, tint });
    this.throw(x, y, z, 5, colors, { shape: "chunk", size: 0.08, speed: 2.4, up: 4, tint });
    this.puff(x, y, z, 0.4, 5);
    this.word(pick(["THWACK!", "WHACK!", "THUNK!"]), x, y, z + 0.1, { size: 0.85 });
  }

  /** Furniture gives way: bits of it everywhere. `colors` are its colours before it broke. */
  wreck(item, colors, top, tint) {
    const w = item.x1 - item.x0;
    const d = item.y1 - item.y0;
    const n = Math.round(14 * Math.min(3, w * d));
    for (let i = 0; i < n; i++) {
      const x = item.x0 + Math.random() * w;
      const y = item.y0 + Math.random() * d;
      this.throw(x, y, top * Math.random(), 1, colors, { shape: "splinter", size: 0.16, speed: 4.2, up: 7, tint });
      this.throw(x, y, top * Math.random(), 1, colors, { shape: "chunk", size: 0.14, speed: 3.4, up: 6, tint });
      if (i % 2) this.throw(x, y, top * 0.5, 1, colors, { shape: "shard", size: 0.1, speed: 4.6, up: 7.5, tint });
    }
    const cx = (item.x0 + item.x1) / 2;
    const cy = (item.y0 + item.y1) / 2;
    this.puff(cx, cy, 0, Math.max(w, d) * 0.6, 14);
    this.word(pick(["KER-RUNCH!", "KA-BLAM!", "CRUNCH!"]), cx, cy, top * 0.4, { size: 1.5, color: "#ffce73" });
  }

  update(level, dt) {
    this.time += dt;
    const keep = [];
    for (const b of this.flying) {
      const light = LIGHT.has(b.shape);
      const drag = light ? 2.4 : 0.35;
      b.vx *= 1 - Math.min(1, drag * dt);
      b.vy *= 1 - Math.min(1, drag * dt);
      b.vz -= (light ? G * 0.3 : G) * dt;
      if (light) {
        b.vz = Math.max(b.vz, -1.7);
        b.vx += Math.sin(this.time * 7 + b.seed) * 3 * dt; // a little side to side as it drifts
      }
      // Walls, and the sides of furniture taller than the bit is high.
      const nx = b.x + b.vx * dt;
      const ny = b.y + b.vy * dt;
      if (nx < 0.04 || nx > level.w - 0.04 || groundAt(level, nx, b.y) > b.z + 0.05) b.vx *= -0.45;
      else b.x = nx;
      if (ny < 0.04 || ny > level.h - 0.04 || groundAt(level, b.x, ny) > b.z + 0.05) b.vy *= -0.45;
      else b.y = ny;
      b.z += b.vz * dt;
      b.rot += b.spin * dt;
      const floor = groundAt(level, b.x, b.y);
      if (b.z <= floor) {
        b.z = floor;
        if (b.shape === "drop") {
          this.settleDrop(b);
          continue;
        }
        if (light || Math.abs(b.vz) < 1.8 || b.bounces >= 2) {
          this.settle(b);
          continue;
        }
        b.vz = -b.vz * 0.36;
        b.vx *= 0.55;
        b.vy *= 0.55;
        b.spin *= 0.5;
        b.bounces++;
      }
      keep.push(b);
    }
    this.flying = keep;
    for (const f of this.dust) {
      f.t += dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vx *= 1 - Math.min(1, 4 * dt);
      f.vy *= 1 - Math.min(1, 4 * dt);
    }
    this.dust = this.dust.filter((f) => f.t < f.life);
    for (const wd of this.words) wd.t += dt;
    this.words = this.words.filter((wd) => wd.t < 1.1);
    for (const s of this.rest) if (s.grow < 1) s.grow = Math.min(1, s.grow + dt * 3);
  }

  settle(b) {
    this.rest.push({ x: b.x, y: b.y, z: b.z, s: b.s, c: b.c, shape: b.shape, rot: b.rot, grow: 1 });
    if (this.rest.length > MAX_REST) this.rest.shift();
  }

  /** Drops pool: near enough to a puddle of the same colour, they make it bigger. */
  settleDrop(b) {
    const near = this.rest.find((s) => s.shape === "puddle" && s.c === b.c && Math.abs(s.z - b.z) < 0.05 && Math.hypot(s.x - b.x, s.y - b.y) < s.r + 0.08);
    if (near) {
      near.r = Math.min(0.5, near.r + 0.025);
      return;
    }
    this.rest.push({ x: b.x, y: b.y, z: b.z, r: 0.09, c: b.c, shape: "puddle", grow: 0 });
    if (this.rest.length > MAX_REST) this.rest.shift();
  }

  /** Everything flying, and anything settled on furniture: drawn in depth order with the room. */
  sorted() {
    const out = [];
    for (const b of this.flying) out.push(b);
    for (const s of this.rest) if (s.z > 0.02) out.push(s);
    return out;
  }
}

/** Bounds for sorting a bit among the furniture. */
export const bitBounds = (b) => {
  const s = b.r ?? b.s;
  return { x0: b.x - s, x1: b.x + s, y0: b.y - s, y1: b.y + s, z0: b.z, z1: b.z + s };
};

/** Draw one bit, flying or settled. The context is in room space. */
export function drawBit(ctx, b) {
  const x = px(b.x, b.y);
  const y = py(b.x, b.y, b.z);
  if (b.shape === "puddle") {
    const r = b.r * R * (0.4 + 0.6 * b.grow);
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r / 2, 0, 0, Math.PI * 2);
    ctx.fillStyle = b.c;
    ctx.fill();
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.ellipse(x - r * 0.25, y - r * 0.12, r * 0.35, r * 0.12, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.globalAlpha = 1;
    return;
  }
  const s = b.s * R;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(b.rot);
  ctx.fillStyle = b.c;
  ctx.beginPath();
  switch (b.shape) {
    case "shard":
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.8, s * 0.6);
      ctx.lineTo(-s * 0.6, s * 0.4);
      break;
    case "chunk":
      ctx.rect(-s / 2, -s / 2, s, s);
      break;
    case "splinter":
      ctx.rect(-s * 1.2, -s * 0.22, s * 2.4, s * 0.44);
      break;
    case "paper":
      ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(b.rot * 0.7)));
      ctx.rect(-s * 0.8, -s * 0.55, s * 1.6, s * 1.1);
      break;
    case "leaf":
      ctx.ellipse(0, 0, s, s * 0.45, 0, 0, Math.PI * 2);
      break;
    default: // soil and drops
      ctx.arc(0, 0, s * 0.6, 0, Math.PI * 2);
  }
  ctx.fill();
  const flying = b.vz !== undefined;
  if (flying && (b.shape === "shard" || b.shape === "chunk")) {
    // A light edge while it tumbles, so it glints as it turns.
    ctx.strokeStyle = `rgba(255,255,255,${0.25 + 0.3 * Math.abs(Math.sin(b.rot * 2))})`;
    ctx.lineWidth = Math.max(0.8, s * 0.14);
    ctx.stroke();
  } else if (b.shape !== "soil" && b.shape !== "drop" && b.shape !== "leaf") {
    ctx.strokeStyle = "rgba(40,26,50,.35)";
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  ctx.restore();
}

/** A soft shadow on whatever is under a flying bit. */
export function drawBitShadow(ctx, level, b) {
  const g = groundAt(level, b.x, b.y);
  const h = b.z - g;
  if (h < 0.05) return;
  const r = b.s * R * 0.6 * Math.max(0.4, 1 - h / 3);
  ctx.beginPath();
  ctx.ellipse(px(b.x, b.y), py(b.x, b.y, g), r, r / 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(40,26,50,.18)";
  ctx.fill();
}
