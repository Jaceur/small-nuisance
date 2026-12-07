// Cartoon lighting in the room's own space.
//
// Lights are traced across the floor from their source, so solid furniture leaves hard-edged
// shadows. Objects are not painted over: each one is coloured by whether it stands in the light.
import { blend } from "./iso.js";

const NIGHT = "#272b5c"; // what unlit things lean towards at night
const SUNSET = "#ff9a55"; // what everything leans towards at sunset
const STEP = 0.12; // tiles per ray step

const hex = (rgb) => `#${rgb.split(",").map((v) => Number(v).toString(16).padStart(2, "0")).join("")}`;

/** Things solid enough to throw a shadow. */
const blocks = (it, x, y) => it.prims.length && it.h >= 0.35 && x > it.x0 && x < it.x1 && y > it.y0 && y < it.y1;

/** Rays from (x, y) across the floor, stopping at walls and furniture. Returns how far each one gets. */
function trace(level, x, y, from, to, rays, max) {
  const out = [];
  const inside = level.items.filter((it) => blocks(it, x, y)); // never shadow yourself
  const solid = level.items.filter((it) => it.prims.length && it.h >= 0.35 && !inside.includes(it));
  for (let i = 0; i <= rays; i++) {
    const a = from + ((to - from) * i) / rays;
    const dx = Math.cos(a) * STEP;
    const dy = Math.sin(a) * STEP;
    let d = 0;
    let px = x;
    let py = y;
    while (d < max) {
      px += dx;
      py += dy;
      if (px < 0 || py < 0 || px > level.w || py > level.h) break;
      if (solid.some((it) => blocks(it, px, py))) break;
      d += STEP;
    }
    out.push({ a, d: Math.min(d, max) });
  }
  return out;
}

const ring = (x, y, rays, scale = 1) => rays.map(({ a, d }) => [x + Math.cos(a) * d * scale, y + Math.sin(a) * d * scale]);

/** The room's lights as floor polygons, worked out once per room (furniture never moves). */
export function lightShapes(world) {
  const L = world.level;
  const t = world.time;
  const cache = (L.lightCache ??= new Map());
  const traced = (key, make) => {
    if (!cache.has(key)) cache.set(key, make());
    return cache.get(key);
  };
  const out = [];
  const circle = (key, x, y, z, r, col) => {
    const rays = traced(key, () => trace(L, x, y, 0, Math.PI * 2, 96, r * 1.25));
    out.push({
      inner: ring(x, y, rays.map(({ a, d }) => ({ a, d: Math.min(d, r) }))),
      outer: ring(x, y, rays),
      col,
      src: { x, y, z },
    });
  };
  for (const pr of L.props) {
    if (pr.kind === "lamp" && !pr.done) circle(`lamp:${pr.x},${pr.y}`, pr.x, pr.y, 1.3, 2.6, "255,214,140");
    if (pr.kind === "tv" && pr.done) {
      // A fan of light from the front of the screen, flickering with the picture.
      const tv = pr.tv;
      const n = tv.wall === "n";
      const sx = n ? (tv.x0 + tv.x1) / 2 : tv.x1 + 0.05;
      const sy = n ? tv.y1 + 0.05 : (tv.y0 + tv.y1) / 2;
      const facing = n ? Math.PI / 2 : 0;
      const rays = traced(`tv:${sx},${sy}`, () => trace(L, sx, sy, facing - 1.05, facing + 1.05, 48, 4.2));
      const col = ["150,200,255", "205,230,255", "170,240,215", "255,215,175"][Math.floor(t * 2.5) % 4];
      out.push({
        inner: [[sx, sy], ...ring(sx, sy, rays.map(({ a, d }) => ({ a, d: Math.min(d, 3.4) })))],
        outer: [[sx, sy], ...ring(sx, sy, rays)],
        col,
        k: Math.sin(t * 7.3) * Math.sin(t * 2.9) > 0.6 ? 0.8 : 1,
        src: { x: sx, y: sy, z: 0.95 },
      });
    }
  }
  for (const it of L.items) {
    const screen = it.prims.find((p) => p.glow === "monitor");
    if (screen) circle(`monitor:${it.x0},${it.y0}`, (screen.x0 + screen.x1) / 2, (screen.y0 + screen.y1) / 2, 1.1, 1.9, "130,235,220");
  }
  if (L.fire) circle("fire", L.fire.x, L.fire.y, 0.5, 3, "255,170,90");
  if (!L.theme.outdoor) {
    // Moonlight through the windows: a slanted shaft on the floor.
    for (const o of [L.entry, L.exit]) {
      const warm = world.phase === "escape" && o === L.exit;
      const n = o.wall === "n";
      const shaft = [[o.at - 0.8, 0], [o.at + 0.8, 0], [o.at + 1.5, 2.4], [o.at - 0.1, 2.4]].map(([u, v]) => (n ? [u, v] : [v, u]));
      out.push({ inner: shaft, outer: shaft, col: warm ? "255,236,160" : "175,195,255", k: warm ? 1 : 0.8, src: { x: o.x, y: o.y, z: 1.7 } });
    }
  }
  return out;
}

function inside(pts, x, y) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** The light falling on a point of floor: null in the dark, or the light's colour. */
export function lightAt(shapes, x, y) {
  for (const s of shapes) if (inside(s.inner, x, y)) return s;
  for (const s of shapes) if (inside(s.outer, x, y)) return { ...s, half: true };
  return null;
}

/**
 * Which light reaches a thing occupying `rect` (x0..x1, y0..y1). Solid things stop light at their
 * edge, so test the point on the thing nearest each light, nudged a little towards it.
 */
export function litBy(shapes, rect) {
  let half = null;
  for (const s of shapes) {
    const nx = Math.max(rect.x0, Math.min(rect.x1, s.src.x));
    const ny = Math.max(rect.y0, Math.min(rect.y1, s.src.y));
    const d = Math.hypot(s.src.x - nx, s.src.y - ny);
    if (d < 0.01) return { ...s, half: false }; // the light is right there
    const k = Math.min(0.2, d) / d;
    const x = nx + (s.src.x - nx) * k;
    const y = ny + (s.src.y - ny) * k;
    if (inside(s.inner, x, y)) return { ...s, half: false };
    if (!half && inside(s.outer, x, y)) half = { ...s, half: true };
  }
  return half;
}

/** Does this face of these bounds look towards a point? */
const faces = (face, b, src) => (face === "top" ? src.z > b.z1 - 0.05 : face === "x" ? src.x > b.x1 - 0.02 : src.y > b.y1 - 0.02);

const SUN = { x: -1e3, y: 600, z: 400 }; // low, off to the left of the screen

/**
 * How to colour each face of something occupying `rect`: (face, colour, bounds) => colour.
 * Faces turned towards a light take its colour; faces turned away, or out of reach, go dim.
 */
export function faceTinter(mode, shapes, rect) {
  if (mode === "day") return (face, c) => c;
  const light = litBy(shapes, rect);
  if (mode === "sunset") {
    return (face, c, b) => {
      if (light && faces(face, b, light.src)) return blend(c, hex(light.col), 0.14);
      return faces(face, b, SUN) ? blend(c, SUNSET, 0.14) : blend(c, "#6e3a5e", 0.2);
    };
  }
  if (!light) return (face, c) => blend(c, NIGHT, 0.36);
  const toward = hex(light.col);
  return (face, c, b) => {
    if (!faces(face, b, light.src)) return blend(c, NIGHT, light.half ? 0.3 : 0.22);
    return light.half ? blend(blend(c, NIGHT, 0.14), toward, 0.05) : blend(c, toward, 0.12);
  };
}

/** The colour of a flat top at (x, y), for tests and small things. */
export function tinter(mode, shapes, x, y) {
  const f = faceTinter(mode, shapes, { x0: x - 0.05, x1: x + 0.05, y0: y - 0.05, y1: y + 0.05 });
  return (c) => f("top", c, { x0: x, x1: x, y0: y, y1: y, z0: 0, z1: 0 });
}

/** The same idea for drawings that are not made of prims (people, pets): a canvas filter. */
export function filterFor(mode, shapes, x, y) {
  if (mode === "day") return "none";
  if (mode === "sunset") return "sepia(0.2) saturate(1.15)";
  const light = litBy(shapes, { x0: x - 0.25, x1: x + 0.25, y0: y - 0.25, y1: y + 0.25 });
  if (!light) return "brightness(0.7) saturate(0.85)";
  return light.half ? "brightness(0.86)" : "none";
}

/** A long shadow thrown by a low sun: the footprint, swept away from the light. */
export function sunShadow(it, h) {
  const len = Math.min(3.2, h * 1.3);
  const dx = 0.75 * len;
  const dy = -0.45 * len;
  const pts = [[it.x0, it.y0], [it.x1, it.y0], [it.x1, it.y1], [it.x0, it.y1]];
  return hull([...pts, ...pts.map(([x, y]) => [x + dx, y + dy])]);
}

function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
