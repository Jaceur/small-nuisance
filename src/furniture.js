// Furniture and props, described as simple 3D shapes ("prims").
// Everything is built in local tiles (0,0 at the back corner), then moved into place.
import { blend } from "./iso.js";

export const B = (x0, y0, z0, x1, y1, z1, c, extra) => ({ t: "box", x0, y0, z0, x1, y1, z1, c, ...extra });
export const C = (x, y, r, z0, z1, c, rt = r, extra) => ({ t: "cyl", x, y, r, rt, z0, z1, c, ...extra });
export const S = (x, y, z, r, c, extra) => ({ t: "ball", x, y, z, r, c, ...extra });
export const TENT = (x0, y0, z0, x1, y1, z1, c, extra) => ({ t: "tent", x0, y0, z0, x1, y1, z1, c, ...extra });

const BOOKS = ["#c8553d", "#2f7f7a", "#e0a458", "#5b5f97", "#8a9a5b", "#b0707a", "#e9d8a6"];

/**
 * kind -> { w, d, h, make(rng, pal) }. `tall` things block flight and sight.
 * Placement rules: `wall` only stands against a back wall, `max` is the most per room,
 * `facesTv` is only placed in front of the TV, facing it.
 * `breaks`: how many hard knocks (a swat or a pouncing pet) it takes to wreck it.
 */
export const FURNITURE = {
  bookcase: {
    w: 2, d: 1, h: 2.2, tall: true, wall: true,
    make(rng, pal) {
      const out = [B(0.04, 0.15, 0, 1.96, 0.72, 2.2, pal.wood)];
      for (const z of [0.2, 0.85, 1.5]) {
        out.push(B(0.12, 0.72, z, 1.88, 0.74, z + 0.5, pal.woodDark));
        let x = 0.16;
        while (x < 1.72) {
          const w = rng.range(0.1, 0.2);
          if (rng.chance(0.85)) out.push(B(x, 0.74, z, x + w, 0.8, z + rng.range(0.28, 0.46), rng.pick(BOOKS)));
          x += w + 0.01;
        }
      }
      return out;
    },
  },
  wardrobe: {
    w: 2, d: 1, h: 2.3, tall: true, wall: true, max: 1,
    make: (rng, pal) => [
      B(0.04, 0.12, 0, 1.96, 0.85, 2.3, pal.wood),
      B(0.12, 0.85, 0.14, 0.97, 0.88, 2.16, pal.woodLight),
      B(1.03, 0.85, 0.14, 1.88, 0.88, 2.16, pal.woodLight),
      B(0.86, 0.88, 1.0, 0.92, 0.92, 1.3, pal.accent2),
      B(1.08, 0.88, 1.0, 1.14, 0.92, 1.3, pal.accent2),
    ],
  },
  dresser: {
    w: 2, d: 1, h: 1.05, wall: true, max: 2,
    make: (rng, pal) => [
      B(0.05, 0.2, 0, 1.95, 0.85, 1.05, pal.woodLight),
      ...[0.1, 0.42, 0.74].flatMap((z) => [
        B(0.15, 0.85, z, 0.96, 0.87, z + 0.24, pal.wood),
        B(1.04, 0.85, z, 1.85, 0.87, z + 0.24, pal.wood),
      ]),
    ],
  },
  fridge: {
    w: 1, d: 1, h: 2.1, tall: true, wall: true, max: 1,
    make: (rng, pal) => [
      B(0.06, 0.1, 0, 0.94, 0.85, 2.1, pal.white),
      B(0.1, 0.85, 1.35, 0.9, 0.88, 2.04, pal.accent2),
      B(0.1, 0.85, 0.1, 0.9, 0.88, 1.3, pal.accent2),
      B(0.16, 0.88, 1.42, 0.21, 0.92, 1.75, pal.metal),
      B(0.16, 0.88, 0.8, 0.21, 0.92, 1.2, pal.metal),
      B(0.45, 0.88, 1.55, 0.65, 0.89, 1.8, "#f3e3a2"),
    ],
  },
  larder: {
    w: 1, d: 1, h: 2.3, tall: true, wall: true, max: 1,
    make: (rng, pal) => [
      B(0.04, 0.08, 0, 0.96, 0.85, 2.3, pal.woodLight),
      B(0.1, 0.85, 0.1, 0.9, 0.87, 1.1, pal.wood),
      B(0.1, 0.85, 1.2, 0.9, 0.87, 2.2, pal.wood),
    ],
  },
  counter: {
    w: 2, d: 1, h: 0.95, wall: true, station: true,
    make: (rng, pal) => [
      B(0, 0.1, 0, 2, 0.85, 0.87, pal.woodLight),
      B(0.1, 0.85, 0.1, 0.95, 0.87, 0.75, pal.accent2),
      B(1.05, 0.85, 0.1, 1.9, 0.87, 0.75, pal.accent2),
      B(0, 0.06, 0.87, 2, 0.92, 0.95, pal.white),
      C(0.5, 0.5, 0.14, 0.95, 1.18, rng.pick(BOOKS)),
      C(0.85, 0.42, 0.1, 0.95, 1.1, rng.pick(BOOKS)),
      B(1.3, 0.3, 0.95, 1.75, 0.65, 0.99, pal.wood),
    ],
  },
  stove: {
    w: 1, d: 1, h: 0.95, wall: true, max: 1, station: true, stove: true,
    make: (rng, pal) => [
      B(0, 0.1, 0, 1, 0.88, 0.92, "#5c5f66"),
      B(0.12, 0.88, 0.12, 0.88, 0.9, 0.6, "#3c3e45"),
      B(0, 0.06, 0.92, 1, 0.92, 0.97, "#3c3e45"),
      C(0.5, 0.5, 0.26, 0.97, 1.28, pal.accent),
      C(0.5, 0.5, 0.22, 1.28, 1.29, "#e8d9a8"),
    ],
  },
  island: {
    w: 3, d: 1, h: 0.95, max: 1, station: true,
    make: (rng, pal) => [
      B(0.15, 0.1, 0, 2.85, 0.9, 0.87, pal.accent2),
      B(0, 0, 0.87, 3, 1, 0.95, pal.wood),
      C(0.6, 0.5, 0.22, 0.95, 1.05, pal.white, 0.3),
      S(0.55, 0.45, 1.12, 0.11, "#d9804a"),
      S(0.7, 0.55, 1.12, 0.1, "#b7bf5f"),
      B(1.6, 0.3, 0.95, 2.3, 0.7, 0.99, pal.woodLight),
      B(1.7, 0.45, 0.99, 2.0, 0.6, 1.08, "#8fa860"),
    ],
  },
  sofa: {
    w: 3, d: 1, h: 0.85, max: 1, facesTv: true,
    make: (rng, pal) => [
      B(0.05, 0.05, 0.1, 2.95, 0.4, 0.95, pal.soft),
      B(0.05, 0.4, 0.1, 2.95, 0.95, 0.42, pal.soft),
      B(0.05, 0.4, 0.42, 0.35, 0.95, 0.68, pal.softDark),
      B(2.65, 0.4, 0.42, 2.95, 0.95, 0.68, pal.softDark),
      B(0.4, 0.42, 0.42, 1.47, 0.98, 0.54, pal.softLight),
      B(1.53, 0.42, 0.42, 2.6, 0.98, 0.54, pal.softLight),
    ],
  },
  coffee: {
    w: 2, d: 1, h: 0.5, breaks: 3,
    make: (rng, pal) => [
      ...[[0.12, 0.15], [1.78, 0.15], [0.12, 0.75], [1.78, 0.75]].map(([x, y]) => B(x, y, 0, x + 0.1, y + 0.1, 0.4, pal.woodDark)),
      B(0.05, 0.08, 0.4, 1.95, 0.92, 0.5, pal.wood),
      B(0.4, 0.3, 0.5, 0.8, 0.62, 0.56, rng.pick(BOOKS)),
      B(0.45, 0.33, 0.56, 0.78, 0.6, 0.6, rng.pick(BOOKS)),
    ],
  },
  table: {
    w: 2, d: 2, h: 0.8, breaks: 3, max: 1,
    make: (rng, pal) => [
      C(1, 1, 0.45, 0, 0.08, pal.woodDark),
      C(1, 1, 0.1, 0.08, 0.7, pal.woodDark),
      C(1, 1, 0.92, 0.7, 0.8, pal.wood),
    ],
  },
  plant: {
    w: 1, d: 1, h: 1.9, tall: true,
    make: (rng, pal) => [
      C(0.5, 0.5, 0.24, 0, 0.5, pal.accent, 0.32),
      S(0.5, 0.5, 0.85, 0.36, pal.leafDark),
      S(0.36, 0.6, 1.2, 0.32, pal.leaf),
      S(0.62, 0.42, 1.35, 0.34, pal.leaf),
      S(0.5, 0.52, 1.65, 0.28, pal.leafLight),
    ],
  },
  screen: {
    w: 2, d: 1, h: 1.9, tall: true,
    make: (rng, pal) => [
      B(0.02, 0.3, 0, 0.66, 0.4, 1.9, pal.accent2),
      B(0.67, 0.42, 0, 1.32, 0.52, 1.9, pal.softLight),
      B(1.33, 0.3, 0, 1.98, 0.4, 1.9, pal.accent2),
    ],
  },
  curtainrail: {
    w: 2, d: 1, h: 2, tall: true,
    make: (rng, pal) => [
      C(0.1, 0.5, 0.05, 0, 2, pal.metal),
      C(1.9, 0.5, 0.05, 0, 2, pal.metal),
      ...[0, 1, 2, 3, 4].map((i) =>
        B(0.15 + i * 0.34, 0.42 + (i % 2) * 0.08, 0.12, 0.49 + i * 0.34, 0.52 + (i % 2) * 0.08, 1.92, i % 2 ? pal.soft : pal.softLight)),
      B(0.05, 0.46, 1.92, 1.95, 0.52, 1.98, pal.metal),
    ],
  },
  bush: {
    w: 1, d: 1, h: 1.5, tall: true,
    make: (rng, pal) => [
      S(0.4, 0.45, 0.45, 0.42, pal.leafDark),
      S(0.62, 0.6, 0.5, 0.42, pal.leaf),
      S(0.5, 0.5, 0.98, 0.42, pal.leaf),
      S(0.42, 0.58, 1.22, 0.26, pal.leafLight),
      S(0.75, 0.7, 0.72, 0.07, pal.accent),
      S(0.6, 0.85, 0.95, 0.07, pal.accent),
    ],
  },
  hedge: {
    w: 2, d: 1, h: 1.6, tall: true,
    make: (rng, pal) => [
      B(0.05, 0.15, 0, 1.95, 0.85, 1.6, pal.leaf),
      S(0.4, 0.5, 1.6, 0.26, pal.leafLight),
      S(1, 0.5, 1.62, 0.28, pal.leafLight),
      S(1.6, 0.5, 1.6, 0.26, pal.leafLight),
    ],
  },
  tree: {
    w: 1, d: 1, h: 3, tall: true,
    make: (rng, pal) => [
      C(0.5, 0.5, 0.17, 0, 1.4, pal.woodDark),
      S(0.5, 0.5, 1.75, 0.62, pal.leafDark),
      S(0.42, 0.6, 2.15, 0.55, pal.leaf),
      S(0.58, 0.45, 2.55, 0.42, pal.leafLight),
    ],
  },
  pine: {
    w: 1, d: 1, h: 3.2, tall: true,
    make: (rng, pal) => [
      C(0.5, 0.5, 0.13, 0, 0.6, pal.woodDark),
      C(0.5, 0.5, 0.62, 0.45, 1.5, pal.leafDark, 0.22),
      C(0.5, 0.5, 0.5, 1.2, 2.2, pal.leaf, 0.14),
      C(0.5, 0.5, 0.36, 1.95, 3.1, pal.leafLight, 0.02),
    ],
  },
  boulder: {
    w: 1, d: 1, h: 1.5, tall: true,
    make: (rng, pal) => [S(0.45, 0.5, 0.45, 0.48, pal.stone), S(0.6, 0.55, 0.85, 0.42, pal.stoneLight), S(0.45, 0.45, 1.15, 0.3, pal.stone)],
  },
  pool: {
    w: 2, d: 2, h: 0.3, max: 1,
    make: (rng, pal) => [C(1, 1, 0.95, 0, 0.28, pal.accent), C(1, 1, 0.82, 0.28, 0.3, "#8fd0d4"), S(0.8, 1.1, 0.42, 0.13, "#f2c14e")],
  },
  parasol: {
    w: 1, d: 1, h: 0.5, max: 1,
    make: (rng, pal) => [
      C(0.5, 0.5, 0.25, 0, 0.1, pal.stone),
      C(0.5, 0.5, 0.04, 0.1, 2.2, pal.white),
      C(0.5, 0.5, 1.0, 1.95, 2.45, pal.accent, 0.05),
      C(0.5, 0.5, 0.06, 2.45, 2.55, pal.white),
    ],
  },
  planter: {
    w: 2, d: 1, h: 0.7, breaks: 2,
    make: (rng, pal) => [
      B(0.08, 0.2, 0, 1.92, 0.8, 0.45, pal.wood),
      B(0.14, 0.26, 0.45, 1.86, 0.74, 0.48, "#6b4b36"),
      ...[0.35, 0.75, 1.15, 1.6].map((x, i) => S(x, 0.5, 0.66, 0.15, [pal.accent, "#f2c14e", "#e9e2d0", "#b0707a"][i])),
    ],
  },
  tent: {
    w: 3, d: 2, h: 1.7, tall: true, max: 1,
    make: (rng, pal) => [TENT(0.1, 0.1, 0, 2.9, 1.9, 1.7, pal.accent2)],
  },
  log: {
    w: 2, d: 1, h: 0.45,
    make: (rng, pal) => [B(0.1, 0.32, 0.02, 1.9, 0.72, 0.42, pal.woodDark), B(1.9, 0.34, 0.04, 1.93, 0.7, 0.4, pal.woodLight)],
  },
  coolbox: {
    w: 1, d: 1, h: 0.6, breaks: 2,
    make: (rng, pal) => [B(0.12, 0.22, 0, 0.88, 0.78, 0.46, pal.accent2), B(0.1, 0.2, 0.46, 0.9, 0.8, 0.6, pal.white)],
  },
  crate: {
    w: 1, d: 1, h: 0.85, breaks: 2,
    make: (rng, pal) => [
      B(0.08, 0.08, 0, 0.92, 0.92, 0.85, pal.woodLight),
      B(0.08, 0.92, 0.08, 0.92, 0.95, 0.18, pal.wood),
      B(0.08, 0.92, 0.66, 0.92, 0.95, 0.76, pal.wood),
    ],
  },
  crates: {
    w: 1, d: 1, h: 1.75, tall: true,
    make: (rng, pal) => [
      B(0.04, 0.04, 0, 0.96, 0.96, 0.9, pal.woodLight),
      B(0.1, 0.12, 0.9, 0.86, 0.88, 1.75, pal.wood),
      B(0.1, 0.88, 1.2, 0.86, 0.9, 1.32, pal.accent),
      B(0.04, 0.96, 0.3, 0.96, 0.98, 0.42, pal.wood),
    ],
  },
  shelving: {
    w: 2, d: 1, h: 2.2, tall: true, wall: true,
    make(rng, pal) {
      const out = [B(0.03, 0.15, 0, 1.97, 0.2, 2.2, pal.metal)];
      for (const z of [0.15, 0.85, 1.55]) {
        out.push(B(0.03, 0.2, z, 1.97, 0.85, z + 0.07, pal.metal));
        for (const x of [0.15, 0.75, 1.35]) {
          if (rng.chance(0.8)) out.push(B(x, 0.28, z + 0.07, x + 0.45, 0.78, z + rng.range(0.3, 0.55), rng.pick(BOOKS)));
        }
      }
      return out;
    },
  },
  barrel: {
    w: 1, d: 1, h: 1.0, breaks: 2,
    make: (rng, pal) => [C(0.5, 0.5, 0.36, 0, 1.0, pal.accent), C(0.5, 0.5, 0.375, 0.28, 0.36, pal.metal), C(0.5, 0.5, 0.375, 0.64, 0.72, pal.metal)],
  },
  locker: {
    w: 1, d: 1, h: 2, tall: true, wall: true,
    make: (rng, pal) => [
      B(0.06, 0.1, 0, 0.94, 0.85, 2, pal.accent2),
      B(0.12, 0.85, 0.1, 0.48, 0.87, 1.9, pal.metal),
      B(0.52, 0.85, 0.1, 0.88, 0.87, 1.9, pal.metal),
    ],
  },
  bag: {
    w: 1, d: 1, h: 2.1, tall: true, max: 2,
    make: (rng, pal) => [
      C(0.5, 0.5, 0.4, 0, 0.12, "#3c3e45"),
      C(0.5, 0.5, 0.27, 0.35, 1.85, pal.accent),
      C(0.5, 0.5, 0.28, 0.9, 1.0, pal.white),
      C(0.5, 0.5, 0.05, 1.85, 2.1, "#3c3e45"),
    ],
  },
  weights: {
    w: 2, d: 1, h: 0.85, wall: true, max: 2,
    make: (rng, pal) => [
      B(0.05, 0.25, 0, 0.15, 0.8, 0.8, "#4a4d55"),
      B(1.85, 0.25, 0, 1.95, 0.8, 0.8, "#4a4d55"),
      ...[0.25, 0.65].flatMap((z) => [
        B(0.15, 0.4, z, 1.85, 0.65, z + 0.05, "#6b6f79"),
        ...[0.3, 0.75, 1.2, 1.6].map((x) => B(x, 0.35, z + 0.05, x + 0.22, 0.7, z + 0.25, z > 0.5 ? pal.accent2 : "#3c3e45")),
      ]),
    ],
  },
  gymball: {
    w: 1, d: 1, h: 0.85, breaks: 1, max: 2,
    make: (rng, pal) => [S(0.5, 0.5, 0.42, 0.42, pal.accent2)],
  },
  tv: {
    w: 2, d: 1, h: 1.35, wall: true, max: 1,
    make: (rng, pal) => [
      B(0.1, 0.3, 0, 1.9, 0.85, 0.5, pal.wood),
      B(0.3, 0.5, 0.55, 1.7, 0.58, 1.35, "#33343b"),
      B(0.36, 0.58, 0.61, 1.64, 0.59, 1.29, "#2b2c33", { glow: "tv" }),
      B(0.9, 0.48, 0.5, 1.1, 0.62, 0.55, "#33343b"),
    ],
  },
  // The stands that nuisance props sit on.
  stand: {
    w: 1, d: 1, h: 0.62, breaks: 2,
    make: (rng, pal) => [C(0.5, 0.5, 0.22, 0, 0.06, pal.woodDark), C(0.5, 0.5, 0.07, 0.06, 0.55, pal.woodDark), C(0.5, 0.5, 0.36, 0.55, 0.62, pal.wood)],
  },
  stump: {
    w: 1, d: 1, h: 0.55,
    make: (rng, pal) => [C(0.5, 0.5, 0.34, 0, 0.5, pal.woodDark, 0.3), C(0.5, 0.5, 0.29, 0.5, 0.55, pal.woodLight)],
  },
  box: {
    w: 1, d: 1, h: 0.62, breaks: 2,
    make: (rng, pal) => [B(0.2, 0.2, 0, 0.8, 0.8, 0.62, pal.woodLight), B(0.2, 0.45, 0.62, 0.8, 0.55, 0.625, pal.accent2)],
  },
};

/**
 * Moves a local prim by (dx, dy). `flip` ({ w, d }) turns it round to face the other way first;
 * `swap` then swaps x and y, for things standing against the left wall.
 */
export function placePrim(p, dx, dy, swap, flip) {
  let q = { ...p };
  if (flip) {
    const { w, d } = flip;
    q = q.t === "box" || q.t === "tent"
      ? { ...q, x0: w - p.x1, x1: w - p.x0, y0: d - p.y1, y1: d - p.y0 }
      : { ...q, x: w - p.x, y: d - p.y };
    p = q;
  }
  if (p.t === "box" || p.t === "tent") {
    const [x0, y0, x1, y1] = swap ? [p.y0, p.x0, p.y1, p.x1] : [p.x0, p.y0, p.x1, p.y1];
    Object.assign(q, { x0: x0 + dx, y0: y0 + dy, x1: x1 + dx, y1: y1 + dy, swap: !!swap });
  } else {
    const [x, y] = swap ? [p.y, p.x] : [p.x, p.y];
    Object.assign(q, { x: x + dx, y: y + dy });
  }
  return q;
}

/**
 * The same furniture, wrecked: every piece dropped to the floor, squashed, knocked a little out of
 * place and scuffed. A ball (the gym ball) just goes flat. Built from placed prims, so in room space.
 */
export function wreckPrims(item) {
  let n = 0;
  const jig = (k) => Math.sin(item.x0 * 12.9898 + item.y0 * 78.233 + ++n * 37.719) * k;
  const scuff = (c) => blend(c, "#3a2c2a", 0.2);
  const keep = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const out = [];
  for (const p of item.prims) {
    if (p.glow) continue;
    const c = scuff(p.c);
    if (p.t === "ball") {
      out.push({ t: "cyl", x: p.x, y: p.y, r: p.r * 1.15, rt: p.r * 0.95, z0: 0, z1: 0.07, c });
    } else if (p.t === "cyl") {
      const z0 = p.z0 * 0.22;
      out.push({ ...p, x: keep(p.x + jig(0.12), item.x0 + p.r, item.x1 - p.r), y: keep(p.y + jig(0.12), item.y0 + p.r, item.y1 - p.r), z0, z1: z0 + Math.max(0.04, Math.min(0.22, (p.z1 - p.z0) * 0.35)), c });
    } else {
      const dx = jig(0.1);
      const dy = jig(0.1);
      const z0 = p.z0 * 0.22;
      const x0 = keep(p.x0 + dx, item.x0, item.x1 - 0.02);
      const y0 = keep(p.y0 + dy, item.y0, item.y1 - 0.02);
      out.push({ ...p, t: "box", x0, y0, x1: keep(p.x1 + dx, x0 + 0.02, item.x1), y1: keep(p.y1 + dy, y0 + 0.02, item.y1), z0, z1: z0 + Math.max(0.03, Math.min(0.16, (p.z1 - p.z0) * 0.35)), c });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Props: the things a nuisance list asks you to bother.
// prims(done, t) is centred on 0,0,0. `base: "floor"` props skip the stand.

export const PROPS = {
  glass: {
    knock: true, // only the pet or the person can knock this over
    labels: { default: "Get the tea spilled", garden: "Get the lemonade spilled", bedroom: "Get the energy drink spilled", gym: "Get the water bottle tipped", camp: "Get the cocoa spilled", depot: "Get the coffee spilled", lab: "Get the beaker spilled" },
    sound: "clink", line: "My drink!",
    prims: (done) => (done
      ? [C(0, 0.05, 0.26, 0, 0.015, "#b98a5a"), B(-0.2, -0.06, 0.01, 0.06, 0.1, 0.15, "#eef2ee")]
      : [C(0, 0, 0.1, 0, 0.26, "#eef2ee", 0.12), C(0, 0, 0.1, 0.26, 0.27, "#b98a5a")]),
  },
  vase: {
    knock: true, // only the pet or the person can knock this over
    labels: { default: "Get the vase smashed", garden: "Get the flower pot smashed", camp: "Get the wild flowers toppled", depot: "Get the office plant toppled" },
    sound: "smash", line: "What was that?",
    prims: (done) => (done
      ? [B(-0.25, -0.1, 0, -0.1, 0.05, 0.06, "#5f8fa8"), B(0.02, 0.08, 0, 0.18, 0.2, 0.05, "#5f8fa8"), B(0.1, -0.2, 0, 0.2, -0.08, 0.08, "#5f8fa8"), S(-0.05, 0.15, 0.07, 0.08, "#c8553d")]
      : [C(0, 0, 0.1, 0, 0.3, "#5f8fa8", 0.15), S(-0.07, 0, 0.45, 0.1, "#c8553d"), S(0.08, 0.04, 0.5, 0.09, "#e0a458"), S(0, -0.05, 0.56, 0.08, "#c8553d")]),
  },
  lamp: {
    electric: true, // a mosquito can work this
    labels: { default: "Turn the light off", camp: "Put the lantern out" }, noun: "lamp",
    toggle: true, fixed: ["Who turned that off?", "There. Light."],
    base: "floor", spot: "side", sound: "click", line: "Who turned that off?", effect: "dark",
    prims: (done) => [C(0, 0, 0.2, 0, 0.06, "#4d4a48"), C(0, 0, 0.03, 0.06, 1.15, "#4d4a48"), C(0, 0, 0.28, 1.1, 1.5, done ? "#8d8578" : "#ffe39b", 0.16)],
  },
  radio: {
    electric: true, // a mosquito can work this
    labels: { default: "Turn the radio on", gym: "Turn the music up" }, noun: "radio",
    toggle: true, fixed: ["Not in the mood.", "Peace and quiet."],
    sound: "radio", line: "I like this one.", effect: "loud",
    prims: (done, t) => [B(-0.24, -0.1, 0, 0.24, 0.1, 0.28 + (done ? Math.abs(Math.sin(t * 9)) * 0.03 : 0), "#c8553d"), B(-0.18, 0.1, 0.06, 0, 0.11, 0.22, "#33343b"), B(0.05, 0.1, 0.1, 0.18, 0.11, 0.18, "#f3e3a2"), B(0.18, -0.02, 0.28, 0.21, 0.01, 0.6, "#8c8f96")],
  },
  // The TV is furniture. This switch sits in front of its screen.
  tv: {
    electric: true, // a mosquito can work this
    labels: { default: "Turn the TV on" }, noun: "telly",
    base: "fixed", toggle: true, sound: "radio", line: "Did I sit on the remote?", effect: "loud", fixed: ["Nothing's on anyway.", "Off."],
    prims: () => [],
  },
  phone: {
    electric: true, // a mosquito can work this
    labels: { default: "Set the phone ringing" },
    sound: "ring", line: "Hello? ...Hello?",
    prims: (done, t) => [B(-0.16, -0.1, 0, 0.16, 0.1, 0.12, "#3f6d6b"), B(-0.2 + (done ? Math.sin(t * 40) * 0.02 : 0), -0.06, 0.14, 0.2, 0.06, 0.22, "#3f6d6b")],
  },
  clock: {
    electric: true, // a mosquito can work this
    labels: { default: "Set off the alarm clock", gym: "Set off the stopwatch" },
    sound: "ring", line: "Not now.",
    prims: (done, t) => [C(done ? Math.sin(t * 40) * 0.02 : 0, 0, 0.14, 0.04, 0.3, "#e0a458"), S(-0.1, 0, 0.34, 0.06, "#8c8f96"), S(0.1, 0, 0.34, 0.06, "#8c8f96")],
  },
  books: {
    knock: true, // only the pet or the person can knock this over
    labels: { default: "Get the books knocked off", depot: "Get the paperwork scattered", camp: "Get the maps scattered" },
    sound: "thud", line: "I had those in order.",
    prims: (done) => (done
      ? [B(-0.3, -0.1, 0, 0.0, 0.1, 0.06, "#c8553d"), B(0.05, 0.05, 0, 0.32, 0.25, 0.06, "#2f7f7a"), B(-0.1, -0.3, 0, 0.16, -0.12, 0.06, "#e0a458")]
      : [B(-0.18, -0.13, 0, 0.18, 0.13, 0.09, "#c8553d"), B(-0.16, -0.12, 0.09, 0.17, 0.12, 0.17, "#2f7f7a"), B(-0.15, -0.11, 0.17, 0.14, 0.12, 0.25, "#e0a458")]),
  },
  food: {
    labels: { default: "Settle on the sandwich", kitchen: "Settle on the cake", camp: "Settle on the marshmallows", bedroom: "Settle on the pizza", gym: "Settle on the banana bread", depot: "Settle on the doughnut" },
    sound: "squish", settle: true, line: "I was going to eat that.",
    prims: (done) => [
      C(0, 0, 0.26, 0, 0.04, "#f4efe4"), C(0, 0, 0.18, 0.04, 0.14, "#d9a45f"), C(0, 0, 0.17, 0.14, 0.2, "#f1dfb5"),
      ...(done ? [S(-0.07, 0.05, 0.21, 0.025, "#4b4038"), S(0.04, 0.0, 0.21, 0.025, "#4b4038"), S(0.09, 0.09, 0.21, 0.025, "#4b4038")] : []),
    ],
  },
};

// Unlisted things that are simply there to be broken.
Object.assign(PROPS, {
  mug: {
    knock: true, // only the pet or the person can knock this over
    labels: { default: "Knock over the mug" }, sound: "clink", line: "My mug!",
    prims: (done) => (done
      ? [C(0.02, 0.08, 0.2, 0, 0.012, "#7a5238"), B(-0.14, -0.08, 0.01, 0.06, 0.08, 0.15, "#c8664a")]
      : [C(0, 0, 0.09, 0, 0.2, "#c8664a"), C(0, 0, 0.075, 0.2, 0.205, "#7a5238")]),
  },
  frame: {
    knock: true, // only the pet or the person can knock this over
    labels: { default: "Tip the photo over" }, sound: "thud", line: "That was Mum.",
    prims: (done) => (done
      ? [B(-0.16, -0.13, 0, 0.16, 0.13, 0.04, "#8a5a3c")]
      : [B(-0.16, -0.03, 0, 0.16, 0.03, 0.36, "#8a5a3c"), B(-0.12, 0.03, 0.05, 0.12, 0.035, 0.31, "#bfe0e4")]),
  },
  cactus: {
    knock: true, // only the pet or the person can knock this over
    labels: { default: "Push the cactus off" }, sound: "smash", line: "Not the cactus!",
    prims: (done) => (done
      ? [C(0, 0.04, 0.24, 0, 0.03, "#6b4b36"), B(0.05, -0.2, 0, 0.2, -0.06, 0.09, "#c8664a"), S(-0.12, 0.02, 0.09, 0.09, "#5f8257")]
      : [C(0, 0, 0.09, 0, 0.16, "#c8664a", 0.12), S(0, 0, 0.26, 0.1, "#5f8257"), S(0, 0, 0.38, 0.08, "#7fa06a"), S(0.02, 0.02, 0.46, 0.035, "#e0a458")]),
  },
  tower: {
    knock: true, // only the pet or the person can knock this over
    labels: { default: "Topple the stack" }, sound: "smash", line: "I just washed those.",
    prims: (done) => (done
      ? [C(-0.18, 0.06, 0.12, 0, 0.03, "#f4efe4"), C(0.14, 0.12, 0.12, 0, 0.03, "#8fb0ab"), B(-0.02, -0.2, 0, 0.1, -0.1, 0.05, "#f4efe4"), B(0.16, -0.14, 0, 0.24, -0.04, 0.04, "#f4efe4")]
      : [0, 1, 2, 3, 4].map((i) => C(i % 2 ? 0.015 : -0.01, 0, 0.14, i * 0.07, i * 0.07 + 0.06, i % 2 ? "#8fb0ab" : "#f4efe4"))),
  },
  jar: {
    knock: true, // only the pet or the person can knock this over
    labels: { default: "Knock the jar over" }, sound: "clink", line: "Oh, come on.",
    prims: (done) => (done
      ? [B(-0.2, -0.08, 0, 0.06, 0.08, 0.16, "#e0a458"), C(0.14, 0.04, 0.08, 0, 0.04, "#8a5a3c"), C(0.1, 0.1, 0.14, 0, 0.012, "#e0a458")]
      : [C(0, 0, 0.1, 0, 0.28, "#e0a458"), C(0, 0, 0.105, 0.28, 0.34, "#8a5a3c")]),
  },
  pot: {
    knock: true, // only the pet or the person can knock this over
    labels: { default: "Knock over the pot plant" }, base: "floor", spot: "side", sound: "smash", line: "My fern!",
    prims: (done) => (done
      ? [B(-0.24, -0.06, 0, 0.0, 0.14, 0.18, "#c8664a"), C(0.12, 0.08, 0.2, 0, 0.02, "#6b4b36"), S(0.18, -0.12, 0.08, 0.13, "#7fa06a"), S(0.3, 0.0, 0.07, 0.1, "#9cb984")]
      : [C(0, 0, 0.13, 0, 0.28, "#c8664a", 0.17), C(0, 0, 0.16, 0.28, 0.3, "#6b4b36"), S(-0.05, 0, 0.45, 0.15, "#7fa06a"), S(0.08, 0.05, 0.55, 0.13, "#9cb984"), S(0, -0.06, 0.62, 0.11, "#7fa06a")]),
  },
  gnome: {
    knock: true, // only the pet or the person can knock this over
    labels: { default: "Fell the gnome" }, base: "floor", spot: "garden", sound: "smash", line: "Gerald!",
    prims: (done) => (done
      ? [B(-0.1, -0.1, 0, 0.15, 0.1, 0.2, "#4f918c"), S(-0.18, 0, 0.1, 0.1, "#e8b99a"), C(-0.32, 0.06, 0.1, 0, 0.16, "#c8553d", 0.02)]
      : [C(0, 0, 0.15, 0, 0.3, "#4f918c", 0.12), S(0, 0, 0.4, 0.12, "#e8b99a"), S(0.05, 0.05, 0.34, 0.09, "#f1eee8"), C(0, 0, 0.13, 0.46, 0.76, "#c8553d", 0.01)]),
  },
  can: {
    knock: true, // only the pet or the person can knock this over
    labels: { default: "Tip the watering can" }, base: "floor", spot: "garden", sound: "clink", line: "It was full!",
    prims: (done) => (done
      ? [C(0.1, 0.1, 0.32, 0, 0.012, "#8fd0d4"), B(-0.22, -0.14, 0, 0.14, 0.14, 0.26, "#8c8f96")]
      : [C(0, 0, 0.16, 0, 0.32, "#8c8f96"), C(0, 0, 0.14, 0.32, 0.325, "#8fd0d4"), B(0.14, -0.03, 0.14, 0.34, 0.03, 0.2, "#8c8f96")]),
  },
  cone: {
    knock: true, // only the pet or the person can knock this over
    labels: { default: "Bowl the cone over" }, base: "floor", sound: "thud", line: "Health and safety!",
    prims: (done) => (done
      ? [B(-0.28, -0.12, 0, 0.1, 0.12, 0.24, "#e0803c"), B(0.1, -0.17, 0, 0.14, 0.17, 0.32, "#e0803c")]
      : [B(-0.19, -0.19, 0, 0.19, 0.19, 0.04, "#e0803c"), C(0, 0, 0.14, 0.04, 0.5, "#e0803c", 0.04), C(0, 0, 0.11, 0.2, 0.3, "#f4efe4", 0.08)]),
  },
});

/** Clear spots on top of low furniture, in its own local tiles. */
export const TOPS = {
  coffee: [[1.45, 0.5]], table: [[0.65, 0.8], [1.3, 1.2]], dresser: [[0.45, 0.5], [1.45, 0.5]], counter: [[1.13, 0.5]],
  island: [[1.15, 0.5], [2.6, 0.5]], crate: [[0.5, 0.5]], barrel: [[0.5, 0.5]], coolbox: [[0.5, 0.5]], log: [[0.55, 0.52], [1.45, 0.52]],
};

export const propLabel = (kind, theme) => PROPS[kind].labels[theme] ?? PROPS[kind].labels.default;
