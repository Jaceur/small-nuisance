// Builds a room from a seed. The person is fixed per level; everything else is rolled.
import { Rng } from "./rng.js";
import { FURNITURE, PROPS, TOPS, placePrim, propLabel } from "./furniture.js";
import { THEMES } from "./themes.js";

export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

export function generateLevel(seed, index, person) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const level = build(new Rng(`${seed}:${index}:${attempt}`), person);
    if (level) return Object.assign(level, { seed, index });
  }
  throw new Error(`No room found for ${person.id} with seed ${seed}`);
}

export class Level {
  constructor(w, h, themeId) {
    this.w = w;
    this.h = h;
    this.themeId = themeId;
    this.theme = THEMES[themeId];
    this.items = [];
    this.props = [];
    this.tasks = [];
    this.waypoints = [];
    this.hazardSpots = [];
    this.blocked = new Uint8Array(w * h); // no walking
    this.walls = new Uint8Array(w * h); // no flying
    this.reserved = new Uint8Array(w * h); // no furniture
  }
  inside(tx, ty) {
    return tx >= 0 && ty >= 0 && tx < this.w && ty < this.h;
  }
  tiles(x0, y0, x1, y1, fn) {
    for (let ty = Math.floor(y0 + 0.02); ty < Math.ceil(y1 - 0.02); ty++) {
      for (let tx = Math.floor(x0 + 0.02); tx < Math.ceil(x1 - 0.02); tx++) {
        if (this.inside(tx, ty)) fn(ty * this.w + tx);
      }
    }
  }
  free(x0, y0, x1, y1) {
    if (x0 < 0 || y0 < 0 || x1 > this.w || y1 > this.h) return false;
    let ok = true;
    this.tiles(x0, y0, x1, y1, (i) => {
      if (this.blocked[i] || this.reserved[i]) ok = false;
    });
    return ok;
  }
  reserve(x0, y0, x1, y1) {
    this.tiles(x0, y0, x1, y1, (i) => { this.reserved[i] = 1; });
  }
  add(item) {
    this.items.push(item);
    if (item.solid !== false) {
      this.tiles(item.x0, item.y0, item.x1, item.y1, (i) => {
        this.blocked[i] = 1;
        if (item.tall) this.walls[i] = 1;
      });
    }
    return item;
  }
  addFurniture(rng, kind, x, y, swap) {
    const f = FURNITURE[kind];
    const [w, d] = swap ? [f.d, f.w] : [f.w, f.d];
    return this.add({
      kind, x0: x, y0: y, x1: x + w, y1: y + d, h: f.h, tall: !!f.tall, station: f.station, stove: f.stove, swap: !!swap,
      prims: f.make(rng, this.theme.pal).map((p) => placePrim(p, x, y, swap)),
    });
  }

  /** Straight line of sight, blocked by tall things. */
  sees(ax, ay, bx, by) {
    for (const it of this.items) {
      if (it.tall && segmentHitsRect(ax, ay, bx, by, it.x0 + 0.12, it.y0 + 0.12, it.x1 - 0.12, it.y1 - 0.12)) return false;
    }
    return true;
  }
  /** How far a ray travels before a wall or something tall stops it. */
  cast(x, y, angle, max) {
    const step = 0.2;
    const cx = Math.cos(angle) * step;
    const cy = Math.sin(angle) * step;
    let d = 0;
    while (d < max) {
      x += cx;
      y += cy;
      d += step;
      const tx = Math.floor(x);
      const ty = Math.floor(y);
      if (!this.inside(tx, ty)) return d;
      if (this.walls[ty * this.w + tx]) {
        for (const it of this.items) {
          if (it.tall && x > it.x0 + 0.1 && x < it.x1 - 0.1 && y > it.y0 + 0.1 && y < it.y1 - 0.1) return d;
        }
      }
    }
    return max;
  }
  /** Top of the highest low thing under a point. */
  surface(x, y) {
    let top = 0;
    for (const it of this.items) {
      if (!it.tall && it.h > top && x > it.x0 && x < it.x1 && y > it.y0 && y < it.y1) top = it.h;
    }
    return top;
  }
  nearestFree(x, y) {
    let best = null;
    let bestD = Infinity;
    for (let ty = 0; ty < this.h; ty++) {
      for (let tx = 0; tx < this.w; tx++) {
        if (this.blocked[ty * this.w + tx]) continue;
        const d = dist(x, y, tx + 0.5, ty + 0.5);
        if (d < bestD) {
          bestD = d;
          best = { x: tx + 0.5, y: ty + 0.5 };
        }
      }
    }
    return best;
  }
  /** A* over tiles. grid is `blocked` (walking) or `walls` (flying). Returns tile centres, or null. */
  path(ax, ay, bx, by, grid = this.blocked) {
    const W = this.w;
    const start = Math.floor(ay) * W + Math.floor(ax);
    const goal = Math.floor(by) * W + Math.floor(bx);
    if (!this.inside(Math.floor(ax), Math.floor(ay)) || !this.inside(Math.floor(bx), Math.floor(by))) return null;
    const g = new Map([[start, 0]]);
    const from = new Map();
    const open = new Map([[start, 0]]);
    const gx = goal % W;
    const gy = Math.floor(goal / W);
    while (open.size) {
      let cur = -1;
      let best = Infinity;
      for (const [k, f] of open) {
        if (f < best) {
          best = f;
          cur = k;
        }
      }
      if (cur === goal) {
        const out = [];
        for (let k = goal; k !== start; k = from.get(k)) out.push({ x: (k % W) + 0.5, y: Math.floor(k / W) + 0.5 });
        return out.reverse();
      }
      open.delete(cur);
      const cx = cur % W;
      const cy = Math.floor(cur / W);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (!this.inside(nx, ny)) continue;
          const n = ny * W + nx;
          if (grid[n] && n !== goal) continue;
          if (dx && dy && (grid[cy * W + nx] || grid[ny * W + cx])) continue;
          const cost = g.get(cur) + (dx && dy ? 1.414 : 1);
          if (cost < (g.get(n) ?? Infinity)) {
            g.set(n, cost);
            from.set(n, cur);
            open.set(n, cost + Math.hypot(nx - gx, ny - gy));
          }
        }
      }
    }
    return null;
  }
  flood(tx, ty, grid) {
    const seen = new Uint8Array(this.w * this.h);
    const stack = [[tx, ty]];
    while (stack.length) {
      const [x, y] = stack.pop();
      if (!this.inside(x, y)) continue;
      const i = y * this.w + x;
      if (seen[i] || grid[i]) continue;
      seen[i] = 1;
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    return seen;
  }
}

function segmentHitsRect(ax, ay, bx, by, x0, y0, x1, y1) {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/**
 * A little frame of reference for set pieces (armchair, treadmill, bed...).
 * f runs forwards from the person, r runs to their right.
 */
export class Frame {
  constructor(x, y, dir) {
    this.x = x;
    this.y = y;
    this.dir = dir; // quarter turns: 0 = +x, 1 = +y, 2 = -x, 3 = -y
    this.angle = (dir * Math.PI) / 2;
    this.c = Math.round(Math.cos(this.angle));
    this.s = Math.round(Math.sin(this.angle));
  }
  at(f, r) {
    return { x: this.x + f * this.c - r * this.s, y: this.y + f * this.s + r * this.c };
  }
  rect(f0, r0, f1, r1) {
    const a = this.at(f0, r0);
    const b = this.at(f1, r1);
    return { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
  }
  prim(p) {
    if (p.t === "box" || p.t === "tent") return { ...p, ...this.rect(p.x0, p.y0, p.x1, p.y1) };
    return { ...p, ...this.at(p.x, p.y) };
  }
}

function makeSetBuilder(level, rng) {
  return {
    level,
    rng,
    theme: level.theme,
    /** Finds somewhere for a set piece, keeping a clear ring around it. */
    place({ dirs, back, front, side, margin }) {
      for (let i = 0; i < 60; i++) {
        const dir = rng.pick(dirs);
        const f = new Frame(rng.int(3, level.w - 4) + 0.5, rng.int(3, level.h - 4) + 0.5, dir);
        const r = f.rect(-back - margin, -side - margin, front + margin, side + margin);
        if (r.x0 < 1 || r.y0 < 1 || r.x1 > level.w - 0.4 || r.y1 > level.h - 0.4) continue;
        if (!level.free(r.x0, r.y0, r.x1, r.y1)) continue;
        level.reserve(r.x0, r.y0, r.x1, r.y1);
        if (level.theme.rug) level.rugRect = f.rect(-back - 0.7, -side - 0.7, front + 0.9, side + 0.7);
        return f;
      }
      return null;
    },
    /** Adds part of a set piece. Rects and prims are in the frame's f/r/z space. */
    part(frame, [f0, r0, f1, r1], h, prims, extra = {}) {
      return level.add({ kind: "set", ...frame.rect(f0, r0, f1, r1), h, tall: false, prims: prims.map((p) => frame.prim(p)), ...extra });
    },
  };
}

function build(rng, person) {
  const level = new Level(rng.int(12, 14), rng.int(11, 12), person.theme);
  const theme = level.theme;

  // Two ways in and out, one per back wall.
  const north = { wall: "n", at: rng.int(4, level.w - 3) };
  const west = { wall: "w", at: rng.int(4, level.h - 3) };
  for (const o of [north, west]) {
    Object.assign(o, o.wall === "n" ? { x: o.at, y: 0.35 } : { x: 0.35, y: o.at });
    if (o.wall === "n") level.reserve(o.at - 1, 0, o.at + 1, 2);
    else level.reserve(0, o.at - 1, 2, o.at + 1);
  }
  [level.entry, level.exit] = rng.chance(0.5) ? [north, west] : [west, north];

  const set = makeSetBuilder(level, rng);
  const spawn = person.build ? person.build(set) : {};
  if (!spawn) return null;

  // Furniture along the two back walls.
  let queue = rng.shuffle(theme.wallKinds);
  for (const wall of ["n", "w"]) {
    const length = wall === "n" ? level.w : level.h;
    let at = wall === "n" ? rng.int(0, 1) : rng.int(1, 2);
    while (at < length - 1) {
      const kind = queue.shift();
      if (!queue.length) queue = rng.shuffle(theme.wallKinds);
      const f = FURNITURE[kind];
      const rect = wall === "n" ? [at, 0, at + f.w, f.d] : [0, at, f.d, at + f.w];
      if (level.free(...rect)) {
        const item = level.addFurniture(rng, kind, rect[0], rect[1], wall === "w");
        item.wall = wall;
        at += f.w + rng.pick([0, 0, 1, 1, 2]);
      } else {
        at += 1;
      }
    }
  }
  if (person.needs && !person.needs.every((kind) => level.items.some((i) => i.kind === kind))) return null;

  // Cover and clutter in the open.
  const scatter = (kinds, want) => {
    let placed = 0;
    const bag = [];
    for (let i = 0; i < 160 && placed < want; i++) {
      if (!bag.length) bag.push(...rng.shuffle(kinds));
      const kind = bag.pop();
      const f = FURNITURE[kind];
      const swap = rng.chance(0.5);
      const [w, d] = swap ? [f.d, f.w] : [f.w, f.d];
      const x = rng.int(1, level.w - w);
      const y = rng.int(1, level.h - d);
      if (!level.free(x, y, x + w, y + d)) continue;
      let clear = true;
      level.tiles(x - 1, y - 1, x + w + 1, y + d + 1, (n) => { if (level.blocked[n]) clear = false; });
      if (!clear) continue;
      level.addFurniture(rng, kind, x, y, swap);
      placed++;
    }
    return placed;
  };
  if (person.mustHave && scatter([person.mustHave], 1) < 1) return null;
  if (scatter(theme.tallKinds, rng.int(4, 5)) < 3) return null;
  scatter(theme.lowKinds, rng.int(1, 2));

  // Where the person goes. Walkers need somewhere to walk.
  if (person.walks) {
    const spots = [];
    if (person.walks === "stations") {
      for (const it of level.items.filter((i) => i.station)) {
        const mid = { x: (it.x0 + it.x1) / 2, y: (it.y0 + it.y1) / 2 };
        const p = it.wall === "n" || (!it.wall && !it.swap) ? { x: Math.floor(mid.x) + 0.5, y: it.y1 + 0.5 } : { x: it.x1 + 0.5, y: Math.floor(mid.y) + 0.5 };
        if (level.inside(Math.floor(p.x), Math.floor(p.y)) && !level.blocked[Math.floor(p.y) * level.w + Math.floor(p.x)]) {
          spots.push({ ...p, look: Math.atan2(mid.y - p.y, mid.x - p.x) });
        }
      }
    } else {
      for (let i = 0; i < 200 && spots.length < 6; i++) {
        const p = { x: rng.int(1, level.w - 2) + 0.5, y: rng.int(1, level.h - 2) + 0.5 };
        if (level.blocked[Math.floor(p.y) * level.w + Math.floor(p.x)]) continue;
        if (spots.every((s) => dist(s.x, s.y, p.x, p.y) > 3)) spots.push(p);
      }
    }
    level.waypoints = rng.shuffle(spots);
    if (level.waypoints.length < 3) return null;
    level.waypoints.sort((a, b) => dist(b.x, b.y, level.entry.x, level.entry.y) - dist(a.x, a.y, level.entry.x, level.entry.y));
    const [first, ...rest] = level.waypoints;
    level.waypoints = [first, ...rng.shuffle(rest)];
    Object.assign(spawn, { x: first.x, y: first.y, angle: first.look ?? 0 });
  }
  level.spawn = spawn;
  if (dist(spawn.x, spawn.y, level.entry.x, level.entry.y) < 4) return null;

  // Nuisances: two or three things to bother, sometimes plus a feat.
  const feats = person.feats ?? ["ear", "forgotten", "perfect"];
  const kinds = rng.shuffle(theme.props);
  const propCount = rng.chance(0.4) ? 3 : 2;
  for (const kind of kinds) {
    if (level.props.length >= propCount) break;
    for (let i = 0; i < 50; i++) {
      const x = rng.int(1, level.w - 2);
      const y = rng.int(1, level.h - 2);
      if (!level.free(x, y, x + 1, y + 1)) continue;
      const cx = x + 0.5;
      const cy = y + 0.5;
      if (dist(cx, cy, spawn.x, spawn.y) < 2.6) continue;
      if (level.props.some((p) => dist(p.x, p.y, cx, cy) < 2.5)) continue;
      const floor = PROPS[kind].base === "floor";
      const stand = floor
        ? level.add({ kind: "propspot", x0: x, y0: y, x1: x + 1, y1: y + 1, h: kind === "cat" ? 0.4 : 0.1, tall: false, prims: [] })
        : level.addFurniture(rng, theme.stand, x, y, false);
      const prop = { kind, x: cx, y: cy, z: floor ? 0 : stand.h, done: false, t: 0 };
      level.props.push(prop);
      level.tasks.push({ type: "prop", prop, label: propLabel(kind, level.themeId), done: false });
      break;
    }
  }
  if (level.props.length < propCount) return null;
  if (propCount === 2) {
    const feat = rng.pick(feats);
    level.tasks.push({ type: feat, label: FEATS[feat], done: false });
  }

  // Clutter: five or six unlisted things to break. On top of furniture first, then the floor.
  const wantClutter = rng.int(5, 6);
  const slots = [];
  for (const it of level.items) {
    for (const [sx, sy] of TOPS[it.kind] ?? []) {
      const [x, y] = it.swap ? [it.x0 + sy, it.y0 + sx] : [it.x0 + sx, it.y0 + sy];
      slots.push({ x, y, z: it.h });
    }
  }
  const tops = rng.shuffle(theme.clutter.top);
  const floors = rng.shuffle(theme.clutter.floor);
  let count = 0;
  for (const s of rng.shuffle(slots).slice(0, 4)) {
    level.props.push({ kind: tops[count % tops.length], ...s, done: false, t: 0, clutter: true });
    count++;
  }
  for (let i = 0; i < 120 && count < wantClutter; i++) {
    const x = rng.int(1, level.w - 2);
    const y = rng.int(1, level.h - 2);
    if (!level.free(x, y, x + 1, y + 1) || level.waypoints.some((p) => dist(p.x, p.y, x + 0.5, y + 0.5) < 1)) continue;
    if (level.props.some((p) => dist(p.x, p.y, x + 0.5, y + 0.5) < 1.6)) continue;
    level.add({ kind: "propspot", x0: x, y0: y, x1: x + 1, y1: y + 1, h: 0.1, tall: false, prims: [] });
    level.props.push({ kind: floors[count % floors.length], x: x + 0.5, y: y + 0.5, z: 0, done: false, t: 0, clutter: true });
    count++;
  }
  if (count < 5) return null;

  // Everything must be reachable, on foot and by air.
  const start = [Math.floor(level.exit.x), Math.floor(level.exit.y)];
  const walk = level.flood(...start, level.blocked);
  const fly = level.flood(...start, level.walls);
  const ok = (seen, p) => seen[Math.floor(p.y) * level.w + Math.floor(p.x)];
  if (!ok(fly, level.entry) || !ok(fly, spawn) || !level.props.every((p) => ok(fly, p))) return null;
  if (!level.waypoints.every((p) => ok(walk, p))) return null;
  const up = level.nearestFree(spawn.x, spawn.y);
  if (!ok(walk, up) || dist(up.x, up.y, spawn.x, spawn.y) > 2.6) return null;
  for (let i = 0; i < walk.length; i++) {
    if (!level.blocked[i] && !walk[i]) return null;
    if (!level.walls[i] && !fly[i]) return null;
  }

  // Pictures on indoor walls, where there is room.
  level.decor = [];
  if (!theme.outdoor) {
    for (const wall of ["n", "w"]) {
      const length = wall === "n" ? level.w : level.h;
      for (let at = 1; at < length - 1; at++) {
        const o = wall === "n" ? north : west;
        const behindTall = level.items.some((i) => i.wall === wall && i.h > 1.2 && (wall === "n" ? at > i.x0 - 0.8 && at < i.x1 + 0.8 : at > i.y0 - 0.8 && at < i.y1 + 0.8));
        if (Math.abs(at - o.at) < 2 || behindTall || !rng.chance(0.45)) continue;
        level.decor.push({ wall, at, size: rng.range(0.3, 0.45), hue: rng.int(0, 3), tilt: rng.range(-0.04, 0.04) });
        at += 1;
      }
    }
  }
  level.tufts = Array.from({ length: 40 }, () => ({ x: rng.range(0.3, level.w - 0.3), y: rng.range(0.3, level.h - 0.3), k: rng.next() }));
  return level;
}

export const FEATS = {
  ear: "Whine in an ear",
  forgotten: "Be suspected, then forgotten",
  perfect: "Land a perfect bite",
};
