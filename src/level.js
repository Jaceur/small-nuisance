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
  addFurniture(rng, kind, x, y, swap, flip = false) {
    const f = FURNITURE[kind];
    const [w, d] = swap ? [f.d, f.w] : [f.w, f.d];
    return this.add({
      kind, x0: x, y0: y, x1: x + w, y1: y + d, h: f.h, tall: !!f.tall, hp: f.breaks ?? 0, station: f.station, stove: f.stove, swap: !!swap, flip,
      prims: f.make(rng, this.theme.pal).map((p) => placePrim(p, x, y, swap, flip && { w: f.w, d: f.d })),
    });
  }
  /** Whether the room has space for another of these, by the furniture rules. */
  allows(kind) {
    const max = FURNITURE[kind].max ?? Infinity;
    return this.items.filter((i) => i.kind === kind).length < max;
  }
  /** Against a back wall, or right beside furniture: where bins and lamps belong. */
  beside(x, y) {
    if (x === 0 || y === 0) return true;
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const tx = x + dx;
      const ty = y + dy;
      return this.inside(tx, ty) && this.blocked[ty * this.w + tx] && this.items.some((i) => i.prims.length && tx >= i.x0 && tx < i.x1 && ty >= i.y0 && ty < i.y1);
    });
  }
  /** Whether a floor prop may stand on this tile. */
  suits(kind, x, y) {
    const spot = PROPS[kind].spot;
    if (spot === "side") return this.beside(x, y);
    if (spot === "garden") {
      return this.items.some((i) => ["bush", "hedge", "planter", "tree", "boulder", "pool"].includes(i.kind) && x >= i.x0 - 1 && x < i.x1 + 1 && y >= i.y0 - 1 && y < i.y1 + 1);
    }
    return true;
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

  // A living room has one TV, on a back wall.
  if (theme.tv) {
    for (let i = 0; i < 30 && level.allows("tv"); i++) {
      const wall = rng.pick(["n", "w"]);
      const at = rng.int(2, (wall === "n" ? level.w : level.h) - 4);
      const rect = wall === "n" ? [at, 0, at + 2, 1] : [0, at, 1, at + 2];
      if (level.free(...rect)) level.addFurniture(rng, "tv", rect[0], rect[1], wall === "w").wall = wall;
    }
    if (level.allows("tv")) return null;
  }

  // Furniture along the two back walls.
  let queue = rng.shuffle(theme.wallKinds);
  for (const wall of ["n", "w"]) {
    const length = wall === "n" ? level.w : level.h;
    let at = wall === "n" ? rng.int(0, 1) : rng.int(1, 2);
    let guard = 0;
    while (at < length - 1 && guard++ < 200) {
      const kind = queue.shift();
      if (!queue.length) queue = rng.shuffle(theme.wallKinds);
      if (!level.allows(kind)) continue;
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

  // A sofa faces the TV, a few steps back from it.
  const tv = level.items.find((i) => i.kind === "tv");
  if (tv) {
    const north = tv.wall === "n";
    const mid = Math.round((north ? tv.x0 + tv.x1 : tv.y0 + tv.y1) / 2 - 1.5);
    placing: for (const gap of rng.shuffle([2, 3, 4, 5])) {
      for (const shift of [0, -1, 1]) {
        const along = mid + shift;
        const [x, y] = north ? [along, tv.y1 + gap] : [tv.x1 + gap, along];
        const [w, d] = north ? [3, 1] : [1, 3];
        if (!level.free(x, y, x + w, y + d)) continue;
        level.addFurniture(rng, "sofa", x, y, !north, true).faces = tv;
        break placing;
      }
    }
    if (theme.tv && level.allows("sofa")) return null; // a sitting room needs its sofa
  }

  // Cover and clutter in the open. Wall-only and TV-facing pieces never stand loose.
  const scatter = (kinds, want) => {
    let placed = 0;
    const bag = [];
    for (let i = 0; i < 160 && placed < want; i++) {
      if (!bag.length) bag.push(...rng.shuffle(kinds));
      const kind = bag.pop();
      const f = FURNITURE[kind];
      if (f.wall || f.facesTv || !level.allows(kind)) continue;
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

  // Hiding places: from where the person sits (or each place they stand), there must be cover
  // to get behind. Two separate pieces from their starting spot, one from each other stop.
  const need = (eye, n) => coverFrom(level, eye).items.size >= n;
  const lacking = () => !need(spawn, 2) || !level.waypoints.every((p) => need(p, 1));
  for (let tries = 0; lacking() && tries < 8; tries++) {
    const kind = rng.pick(theme.tallKinds.filter((k) => FURNITURE[k].w === 1 && FURNITURE[k].d === 1 && level.allows(k))) ?? "plant";
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(2.4, 4.6);
    const x = Math.floor(spawn.x + Math.cos(a) * r);
    const y = Math.floor(spawn.y + Math.sin(a) * r);
    if (x < 1 || y < 1 || x > level.w - 2 || y > level.h - 2 || !level.free(x, y, x + 1, y + 1)) continue;
    if (dist(x + 0.5, y + 0.5, level.entry.x, level.entry.y) < 2 || dist(x + 0.5, y + 0.5, level.exit.x, level.exit.y) < 2) continue;
    level.addFurniture(rng, kind, x, y, false);
  }
  if (lacking()) return null;

  // Nuisances, always three. One is always a switch (a TV, light or radio), which the person will
  // get up to switch back. Most rooms also have an animal to wake. The rest is a prop or a feat.
  const placeProp = (kind) => {
    for (let i = 0; i < 60; i++) {
      const x = rng.int(1, level.w - 2);
      const y = rng.int(1, level.h - 2);
      if (!level.free(x, y, x + 1, y + 1)) continue;
      if (PROPS[kind].base === "floor" && !level.suits(kind, x, y)) continue;
      const cx = x + 0.5;
      const cy = y + 0.5;
      if (dist(cx, cy, spawn.x, spawn.y) < 2.6) continue;
      if (level.props.some((p) => dist(p.x, p.y, cx, cy) < 2.5)) continue;
      const floor = PROPS[kind].base === "floor";
      const stand = floor
        ? level.add({ kind: "propspot", x0: x, y0: y, x1: x + 1, y1: y + 1, h: 0.1, tall: false, prims: [] })
        : level.addFurniture(rng, theme.stand, x, y, false);
      return { kind, x: cx, y: cy, z: floor ? 0 : stand.h, done: false, t: 0 };
    }
    return null;
  };
  const addTask = (prop) => {
    level.props.push(prop);
    level.tasks.push({ type: "prop", prop, label: propLabel(prop.kind, level.themeId), done: false });
  };
  const tvSet = level.items.find((i) => i.kind === "tv");
  const switches = [...(tvSet ? ["tv"] : []), ...theme.props.filter((k) => PROPS[k].toggle)];
  const which = rng.pick(switches);
  let toggle;
  if (which === "tv") {
    const mid = tvSet.wall === "n" ? { x: (tvSet.x0 + tvSet.x1) / 2, y: tvSet.y1 + 0.2 } : { x: tvSet.x1 + 0.2, y: (tvSet.y0 + tvSet.y1) / 2 };
    toggle = { kind: "tv", ...mid, z: 0.75, done: false, t: 0, tv: tvSet };
  } else {
    toggle = placeProp(which);
  }
  if (!toggle) return null;
  addTask(toggle);
  // Every TV can be switched, and indoors (and at the campsite) there is always a lamp to see by.
  // Only the one above is on the list; the person puts any of them back.
  if (tvSet && which !== "tv") {
    const mid = tvSet.wall === "n" ? { x: (tvSet.x0 + tvSet.x1) / 2, y: tvSet.y1 + 0.2 } : { x: tvSet.x1 + 0.2, y: (tvSet.y0 + tvSet.y1) / 2 };
    level.props.push({ kind: "tv", ...mid, z: 0.75, done: false, t: 0, tv: tvSet });
  }
  if ((!theme.outdoor || theme.props.includes("lamp")) && !level.props.some((p) => p.kind === "lamp")) {
    const lamp = placeProp("lamp");
    if (lamp) level.props.push(lamp);
  }

  if (theme.animal) {
    let spot = null;
    for (let i = 0; i < 80 && !spot; i++) {
      const x = rng.int(1, level.w - 2) + 0.5;
      const y = rng.int(1, level.h - 2) + 0.5;
      if (level.blocked[Math.floor(y) * level.w + Math.floor(x)] || level.reserved[Math.floor(y) * level.w + Math.floor(x)]) continue;
      if (dist(x, y, spawn.x, spawn.y) < 3 || dist(x, y, level.entry.x, level.entry.y) < 3.5 || dist(x, y, level.exit.x, level.exit.y) < 2.5) continue;
      if (level.props.some((p) => dist(p.x, p.y, x, y) < 1.5)) continue;
      spot = { kind: theme.animal, x, y, heading: rng.range(0, Math.PI * 2) };
    }
    if (!spot) return null;
    level.animal = spot;
    level.tasks.push({ type: "wake", label: `Wake the ${spot.kind}`, done: false });
  }

  const feats = person.feats ?? ["ear", "forgotten", "perfect"];
  for (const kind of rng.shuffle(theme.props.filter((k) => !PROPS[k].toggle))) {
    if (level.tasks.length >= 3 || rng.chance(0.4)) break;
    const prop = placeProp(kind);
    if (prop) addTask(prop);
  }
  for (const feat of rng.shuffle(feats)) {
    if (level.tasks.length >= 3) break;
    level.tasks.push({ type: feat, label: FEATS[feat], done: false });
  }
  if (level.tasks.length !== 3) return null;

  // Clutter: seven to nine unlisted things to break. On top of furniture first, then the floor.
  const wantClutter = rng.int(7, 9);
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
  for (const s of rng.shuffle(slots).slice(0, 5)) {
    level.props.push({ kind: tops[count % tops.length], ...s, done: false, t: 0, clutter: true });
    count++;
  }
  for (let i = 0; i < 240 && count < wantClutter; i++) {
    const x = rng.int(0, level.w - 2);
    const y = rng.int(0, level.h - 2);
    const kind = floors[count % floors.length];
    if (!level.free(x, y, x + 1, y + 1) || !level.suits(kind, x, y) || level.waypoints.some((p) => dist(p.x, p.y, x + 0.5, y + 0.5) < 1)) continue;
    if (level.props.some((p) => dist(p.x, p.y, x + 0.5, y + 0.5) < 1.6)) continue;
    level.add({ kind: "propspot", x0: x, y0: y, x1: x + 1, y1: y + 1, h: 0.1, tall: false, prims: [] });
    level.props.push({ kind, x: x + 0.5, y: y + 0.5, z: 0, done: false, t: 0, clutter: true });
    count++;
  }
  if (count < 5) return null;

  // Everything must be reachable, on foot and by air.
  const start = [Math.floor(level.exit.x), Math.floor(level.exit.y)];
  const walk = level.flood(...start, level.blocked);
  const fly = level.flood(...start, level.walls);
  const ok = (seen, p) => seen[Math.floor(p.y) * level.w + Math.floor(p.x)];
  if (!ok(fly, level.entry) || !ok(fly, spawn) || !level.props.every((p) => ok(fly, p))) return null;
  if (level.animal && !ok(walk, level.animal)) return null;
  if (!level.waypoints.every((p) => ok(walk, p))) return null;
  const up = level.nearestFree(spawn.x, spawn.y);
  if (!ok(walk, up) || dist(up.x, up.y, spawn.x, spawn.y) > 2.6) return null;
  for (let i = 0; i < walk.length; i++) {
    if (!level.blocked[i] && !walk[i]) return null;
    if (!level.walls[i] && !fly[i]) return null;
  }

  // Tiles tucked in beside something tall: places a mosquito might hide.
  level.cover = [];
  for (let ty = 0; ty < level.h; ty++) {
    for (let tx = 0; tx < level.w; tx++) {
      if (level.walls[ty * level.w + tx]) continue;
      const c = { x: tx + 0.5, y: ty + 0.5 };
      if (level.items.some((it) => it.tall && nearRect(c, it, 1.3))) level.cover.push(c);
    }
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
  level.light = theme.outdoor ? "sunset" : themeIdOf(level) === "lab" ? "day" : "night";
  level.tufts = Array.from({ length: 40 }, () => ({ x: rng.range(0.3, level.w - 0.3), y: rng.range(0.3, level.h - 0.3), k: rng.next() }));
  return level;
}

/** Screen directions, as floor directions. */
const screenDir = (mx, my) => {
  const d = Math.hypot(mx, my);
  return { x: ((mx + my) * Math.SQRT1_2) / d, y: ((my - mx) * Math.SQRT1_2) / d };
};

/**
 * The tutorial's flight course: an empty test lab, rings to fly through, and a dummy watching.
 * First four straight moves (right, up, left, down), then four diagonals.
 */
export function buildCourse() {
  const rng = new Rng("course");
  const level = new Level(14, 12, "lab");
  level.entry = { wall: "w", at: 6, x: 0.35, y: 6 };
  level.exit = { wall: "n", at: 10, x: 10, y: 0.35 };
  for (const [kind, x, y, swap] of [["locker", 0, 1, true], ["locker", 0, 2, true], ["shelving", 0, 8, true], ["shelving", 2, 0, false], ["locker", 5, 0, false], ["locker", 6, 0, false]]) {
    level.addFurniture(rng, kind, x, y, swap).wall = swap ? "w" : "n";
  }
  const c = { x: 7, y: 6.5 };
  level.start = { ...c };
  const path = [];
  const walk = (from, mx, my, n) => {
    const d = screenDir(mx, my);
    const p = { x: from.x + d.x * n, y: from.y + d.y * n, mx, my };
    path.push(p);
    return p;
  };
  let at = c;
  for (const [mx, my] of [[1, 0], [0, -1], [-1, 0], [0, 1]]) at = walk(at, mx, my, 3);
  at = c;
  for (const [mx, my] of [[1, -1], [1, 1], [-1, 1], [-1, -1]]) at = walk(at, mx, my, 3);
  level.course = path;
  level.spawn = { x: 12.2, y: 9.6, angle: Math.atan2(c.y - 9.6, c.x - 12.2), pose: "stand", seat: 0, rest: true };
  Object.assign(level, { props: [], tasks: [], waypoints: [], hazardSpots: [], cover: [], seed: "course", index: 0 });
  level.decor = [{ wall: "n", at: 8.5, size: 0.4, hue: 0, tilt: 0 }, { wall: "w", at: 4, size: 0.35, hue: 1, tilt: 0 }];
  level.tufts = [];
  level.light = "day";
  return level;
}

const themeIdOf = (level) => level.themeId;

const nearRect = (p, it, r) => Math.max(it.x0 - p.x, 0, p.x - it.x1) ** 2 + Math.max(it.y0 - p.y, 0, p.y - it.y1) ** 2 < r * r;

/**
 * Where a mosquito could hide from someone standing at `eye`: open tiles tucked behind
 * something tall, not too close and not too far. Returns the tiles and the pieces of cover used.
 */
export function coverFrom(level, eye, near = 2, far = 7.5) {
  const spots = [];
  const items = new Set();
  for (let ty = 0; ty < level.h; ty++) {
    for (let tx = 0; tx < level.w; tx++) {
      if (level.walls[ty * level.w + tx]) continue;
      const c = { x: tx + 0.5, y: ty + 0.5 };
      const d = dist(c.x, c.y, eye.x, eye.y);
      if (d < near || d > far) continue;
      const by = level.items.find((it) => it.tall && nearRect(c, it, 1.6) && segmentHitsRect(eye.x, eye.y, c.x, c.y, it.x0 + 0.12, it.y0 + 0.12, it.x1 - 0.12, it.y1 - 0.12));
      if (by) {
        spots.push(c);
        items.add(by);
      }
    }
  }
  return { spots, items };
}

export const FEATS = {
  ear: "Whine in an ear",
  forgotten: "Be suspected, then forgotten",
  perfect: "Land a perfect bite",
};
