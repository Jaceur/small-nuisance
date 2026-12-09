// The household animal: asleep until you wake it, then one more thing trying to catch you.
// Early on it is old and slow. By the last rooms it is young and quick.
import { ball, blend, px, py, R, shade } from "./iso.js";
import { dist } from "./level.js";
import { PROPS } from "./furniture.js";

/** How close to a landing a thing has to be to go over. */
const KNOCK = 0.7;

/** How the animal in room `index` (0 to 7) behaves. */
export function animalStats(index) {
  const k = index / 7;
  return {
    age: index < 3 ? "old" : index < 6 ? "adult" : "young",
    speed: 3.2, // every pet is quick: you fly at 4.2, or 1.8 creeping
    windup: 1.7 - k * 1.2, // what changes: a long, obvious wiggle early on, a snap by the end
    leap: 1.6, // how far it can leap
    sight: 5.5,
    reach: 0.55, // how close a landing has to be
    naps: index < 3 ? 11 : Infinity, // old animals doze off again after this long
  };
}

export function makeAnimal(spot, index) {
  return {
    ...spot, ...animalStats(index), state: "asleep", t: 0, awake: 0, heading: spot.heading ?? 0.6,
    path: null, pathT: 0, pathKey: null, moving: false, leapT: 0, z: 0, wander: null, anim: 0,
  };
}

/** One step of the animal's life. `w` is the World, for paths, sight and hurting the player. */
export function updateAnimal(a, w, dt) {
  const pl = w.player;
  a.anim += dt;
  a.t += dt;
  a.moving = false;
  if (a.state === "asleep") return;
  a.awake += dt;
  const d = dist(a.x, a.y, pl.x, pl.y);
  const sees = d < a.sight && w.level.sees(a.x, a.y, pl.x, pl.y);

  if (a.state === "waking") {
    // It knows who woke it, and comes straight for you for a while.
    if (a.t > 1) {
      setState(a, "stalk");
      a.grudge = 5;
    }
    return;
  }
  a.grudge = Math.max(0, (a.grudge ?? 0) - dt);
  if (a.state === "prowl") {
    if (a.awake > a.naps) return setState(a, "asleep");
    if (sees) return setState(a, "stalk");
    if (!a.wander || dist(a.x, a.y, a.wander.x, a.wander.y) < 0.3 || a.t > 6) {
      a.wander = w.level.nearestFree(a.x + w.rng.range(-3, 3), a.y + w.rng.range(-3, 3));
      a.t = 0;
    }
    w.walkTo(a, a.wander, a.speed * 0.5, dt, 0.2);
    if (a.moving) a.heading = a.headingTo ?? a.heading;
    return;
  }
  if (a.state === "stalk") {
    if (!sees && !a.grudge && a.t > 1.2) return setState(a, "prowl");
    if (sees || a.grudge) a.t = 0;
    a.heading = Math.atan2(pl.y - a.y, pl.x - a.x);
    if (d < a.leap && pl.safe <= 0 && (sees || d < 1)) {
      setState(a, "crouch");
      a.target = { x: pl.x + pl.vx * 0.2, y: pl.y + pl.vy * 0.2 };
      w.emit("crouch", { kind: a.kind });
      return;
    }
    w.walkTo(a, pl, a.speed, dt, a.leap * 0.7);
    return;
  }
  if (a.state === "crouch") {
    a.heading = Math.atan2(a.target.y - a.y, a.target.x - a.x);
    if (a.t > a.windup) {
      setState(a, "leap");
      a.from = { x: a.x, y: a.y };
      w.emit("pounce", { kind: a.kind });
    }
    return;
  }
  if (a.state === "leap") {
    const k = Math.min(1, a.t / 0.28);
    a.x = a.from.x + (a.target.x - a.from.x) * k;
    a.y = a.from.y + (a.target.y - a.from.y) * k;
    a.z = Math.sin(k * Math.PI) * 0.9;
    if (k >= 1) {
      a.z = 0;
      // Whatever it lands on goes flying.
      for (const pr of w.level.props) {
        if (!pr.done && PROPS[pr.kind].knock && dist(pr.x, pr.y, a.x, a.y) < KNOCK) w.useProp(pr, "pet");
      }
      w.hitFurniture(a.x, a.y, "pet"); // landing on a table is a hard knock
      const gap = dist(a.target.x, a.target.y, pl.x, pl.y);
      // Out of the room, or onto furniture: hop back down somewhere sensible.
      const tile = Math.floor(a.y) * w.level.w + Math.floor(a.x);
      if (!w.level.inside(Math.floor(a.x), Math.floor(a.y)) || w.level.blocked[tile]) Object.assign(a, w.level.nearestFree(a.x, a.y));
      setState(a, "recover");
      if (gap < a.reach && pl.safe <= 0 && pl.z < 2.2) w.hurt("pounce");
      else if (gap < a.reach * 3) w.score("dodge", pl.x, pl.y, pl.z);
    }
    return;
  }
  if (a.state === "recover" && a.t > 0.7) setState(a, "prowl");
}

function setState(a, state) {
  a.state = state;
  a.t = 0;
  a.path = null;
  if (state === "asleep") a.awake = 0;
}

export function wakeAnimal(a) {
  setState(a, "waking");
  a.awake = 0;
}

// --- Drawing --------------------------------------------------------------
//
// Built from shaded balls and strokes in the room's own space, then sorted back to front, so a
// pet looks right from every side. Cats: pointy ears, whiskers, slit eyes and a question-mark
// tail. Dogs: a snout, floppy ears, a collar with a tag, and a tail that never stops.

const INK = "#2a2530";

/** Coat, belly and face colours, by age. Old pets have gone grey round the face. */
const COATS = {
  cat: {
    old: { coat: "#a19ca8", belly: "#ebe7ee", muzzle: "#f4f1f5", ear: "#e8aab0", eye: "#a9d36b", brows: "#f4f1f5" },
    adult: { coat: "#3f3b47", belly: "#f4efe4", muzzle: "#f4efe4", ear: "#d98a95", eye: "#f2c14e", socks: "#f4efe4" },
    young: { coat: "#e08c3c", belly: "#f6d9b2", muzzle: "#fae8cf", ear: "#f0a3a0", eye: "#7fc46a", stripes: "#b5622a" },
  },
  dog: {
    old: { coat: "#c2b096", belly: "#ebe1cf", muzzle: "#f1ece4", ear: "#a48d70", collar: "#5b5f97", brows: "#f1ece4" },
    adult: { coat: "#8a5a3c", belly: "#f1e4cf", muzzle: "#d9b48a", ear: "#5a3a27", collar: "#c8553d", brows: "#e2bf92" },
    young: { coat: "#d39a52", belly: "#f6e3bd", muzzle: "#f3d9a8", ear: "#a3672f", collar: "#2f7f7a", spot: "#b77b3a" },
  },
};

export function animalBounds(a) {
  return { x0: a.x - 0.4, x1: a.x + 0.4, y0: a.y - 0.4, y1: a.y + 0.4, z0: a.z, z1: a.z + 1 };
}

/** Drawing helpers in the animal's own frame: f forwards, r to its right, z up, all scaled by s. */
function kit(ctx, a, s) {
  const fx = Math.cos(a.heading);
  const fy = Math.sin(a.heading);
  const at = (f, r, z) => ({ x: a.x + (f * fx - r * fy) * s, y: a.y + (f * fy + r * fx) * s, z: a.z + z * s });
  const P = (q) => [px(q.x, q.y), py(q.x, q.y, q.z)];
  const parts = [];
  return {
    s, at, P,
    /** How much the face is turned towards us: 1 straight at us, -1 straight away. */
    toward: (fx + fy) / Math.SQRT2,
    /** Does a point on the surface, offset from `c`, face us? */
    shows: (q, c) => q.x - c.x + q.y - c.y > -0.004,
    add: (q, fn, bias = 0) => parts.push([q.x + q.y + q.z * 0.2 + bias, fn]),
    draw: () => {
      parts.sort((m, n) => m[0] - n[0]);
      for (const [, fn] of parts) fn();
    },
    blob: (q, r, c) => ball(ctx, q.x, q.y, q.z, r * s, c),
    seg: (pts, w, c, cap = "round") => {
      ctx.beginPath();
      pts.forEach((q, i) => (i ? ctx.lineTo(...P(q)) : ctx.moveTo(...P(q))));
      ctx.lineWidth = w * R * s;
      ctx.lineCap = cap;
      ctx.lineJoin = "round";
      ctx.strokeStyle = c;
      ctx.stroke();
    },
    /** A stroke that thins from w0 to w1 along its points. */
    taper: (pts, w0, w1, c) => {
      ctx.lineCap = "round";
      ctx.strokeStyle = c;
      for (let i = 1; i < pts.length; i++) {
        ctx.beginPath();
        ctx.moveTo(...P(pts[i - 1]));
        ctx.lineTo(...P(pts[i]));
        ctx.lineWidth = (w0 + (w1 - w0) * (i / (pts.length - 1))) * R * s;
        ctx.stroke();
      }
    },
    /** Several balls as one smooth shape: one shadow, one highlight, no seams between them. */
    lump: (balls, c) => {
      // Circles joined by a thick line through their centres, so the outline has no notches.
      const thin = Math.min(...balls.map(([, r]) => r)) * R * s;
      const shape = (dx, dy, k2, fill) => {
        ctx.beginPath();
        for (const [q, r] of balls) {
          const [x, y] = P(q);
          const rr = r * R * s;
          ctx.moveTo(x + rr * dx + rr * k2, y + rr * dy);
          ctx.arc(x + rr * dx, y + rr * dy, rr * k2, 0, Math.PI * 2);
        }
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.beginPath();
        balls.forEach(([q], i) => {
          const [x, y] = P(q);
          if (i) ctx.lineTo(x + thin * dx, y + thin * dy);
          else ctx.moveTo(x + thin * dx, y + thin * dy);
        });
        ctx.lineWidth = thin * 2 * k2 * 0.97;
        ctx.lineCap = "round";
        ctx.strokeStyle = fill;
        ctx.stroke();
      };
      ctx.save();
      shape(0, 0, 1, shade(c, -0.15));
      // Clip the highlight to the outline: circles plus the band between them.
      ctx.beginPath();
      for (const [q, r] of balls) {
        const [x, y] = P(q);
        ctx.moveTo(x + r * R * s, y);
        ctx.arc(x, y, r * R * s, 0, Math.PI * 2);
      }
      for (let i = 1; i < balls.length; i++) {
        const [ax, ay] = P(balls[i - 1][0]);
        const [bx, by] = P(balls[i][0]);
        const l = Math.hypot(bx - ax, by - ay) || 1;
        const nx = (-(by - ay) / l) * thin * 0.97;
        const ny = ((bx - ax) / l) * thin * 0.97;
        // Wind the same way as the circles, or the overlaps cancel out of the clip.
        let quad = [[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]];
        const area = quad.reduce((sum, [x, y], j) => sum + x * quad[(j + 1) % 4][1] - quad[(j + 1) % 4][0] * y, 0);
        if (area < 0) quad = quad.reverse();
        quad.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
      }
      ctx.clip("nonzero");
      shape(-0.22, -0.24, 0.98, shade(c, 0.04));
      ctx.restore();
    },
    tri: (pts, c) => {
      ctx.beginPath();
      pts.forEach((q, i) => (i ? ctx.lineTo(...P(q)) : ctx.moveTo(...P(q))));
      ctx.closePath();
      ctx.fillStyle = c;
      ctx.fill();
    },
  };
}

export function drawAnimal(ctx, a, time) {
  const dog = a.kind === "dog";
  const k = kit(ctx, a, dog ? 1.75 : 1.4); // well bigger than a mosquito, however it is drawn
  const c = COATS[a.kind][a.age];
  if (a.state === "asleep") (dog ? sleepingDog : sleepingCat)(ctx, k, c, time);
  else (dog ? awakeDog : awakeCat)(ctx, k, c, a, time);
  k.draw();
}

/** Four legs, stepping in diagonal pairs, stretched out mid-leap. */
function legs(k, a, c, { hips, spread, reach, w, paw, socks }) {
  const leap = a.state === "leap";
  const walk = a.moving ? Math.sin(a.anim * (a.speed ?? 3) * 6) : 0;
  for (const [f, r, ph] of [[reach, -spread, 1], [reach, spread, -1], [-reach, -spread, -1], [-reach, spread, 1]]) {
    const top = k.at(f, r, hips - 0.04);
    const step = walk * ph * 0.09;
    const foot = leap
      ? k.at(f + (f > 0 ? 0.16 : -0.16), r, hips - 0.1)
      : k.at(f + step, r * 1.05, Math.max(0, -walk * ph) * 0.05);
    const knee = k.at(f + (leap ? (f > 0 ? 0.1 : -0.1) : step * 0.5) + (f > 0 ? 0.015 : -0.025), r, (hips - 0.04) * 0.5 + (leap ? -0.03 : 0.01));
    k.add(top, () => {
      k.seg([top, knee, foot], w, shade(c.coat, -0.08));
      if (socks) k.seg([knee, foot], w * 0.95, socks);
      k.blob(foot, paw, socks ?? blend(c.coat, INK, 0.12));
    }, -0.01);
  }
}

/** Eyes on the side of the head facing us. Cats get slits (wide open when hunting), dogs round eyes. */
function eyes(ctx, k, head, pts, { cat, color, hunting, shut, size }) {
  for (const q of pts) {
    if (!k.shows(q, head) || k.toward < -0.35) continue;
    const [x, y] = k.P(q);
    const e = size * k.s;
    if (shut) {
      ctx.beginPath();
      ctx.arc(x, y - e * 0.4, e * 0.9, 0.25, Math.PI - 0.25);
      ctx.lineWidth = 0.7 * k.s;
      ctx.strokeStyle = INK;
      ctx.stroke();
      continue;
    }
    ctx.beginPath();
    ctx.ellipse(x, y, e * (cat ? 1.05 : 0.9), e * (cat ? 0.9 : 0.95), 0, 0, Math.PI * 2);
    ctx.fillStyle = cat ? color : INK;
    ctx.fill();
    if (cat) {
      ctx.beginPath();
      ctx.ellipse(x, y, hunting ? e * 0.6 : e * 0.22, e * 0.82, 0, 0, Math.PI * 2);
      ctx.fillStyle = INK;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(x - e * 0.3, y - e * 0.35, e * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  }
}

function awakeCat(ctx, k, c, a, time) {
  const crouch = a.state === "crouch";
  const low = crouch ? 0.06 : a.state === "stalk" ? 0.03 : 0;
  const hips = 0.21 - low;
  const wig = crouch ? Math.sin(a.t * 30) * 0.02 : 0; // the bottom wiggle before a pounce
  legs(k, a, c, { hips, spread: 0.06, reach: 0.12, w: 0.042, paw: 0.03, socks: c.socks });

  // A long, low body.
  const body = [[0.11, 0, hips + 0.02, 0.105], [-0.02, 0, hips + 0.01, 0.112], [-0.14, wig, hips + 0.02 + (crouch ? 0.03 : 0), 0.11]];
  k.add(k.at(-0.02, 0, hips), () => {
    k.lump(body.map(([f, r, z, rad]) => [k.at(f, r, z), rad]), c.coat);
    if (!c.stripes) return;
    // Tabby stripes over the back.
    for (const [f, r, z, rad] of body.slice(1)) {
      for (const d of [-0.035, 0.035]) k.seg([k.at(f + d, r - 0.085, z + 0.05), k.at(f + d - 0.01, r, z + rad * 0.98), k.at(f + d, r + 0.085, z + 0.05)], 0.022, c.stripes);
    }
  });
  const bib = k.at(0.17, 0, hips - 0.02);
  k.add(bib, () => k.blob(bib, 0.06, c.belly));

  // The tail: up in a question mark when it is about, low and twitching when it hunts.
  const sway = Math.sin(time * 2.2 + a.x) * 0.05;
  const flick = crouch || a.state === "stalk" ? Math.sin(time * 16) * 0.04 : 0;
  const base = k.at(-0.23, wig, hips + 0.04);
  const tail = crouch || a.state === "stalk"
    ? [base, k.at(-0.36, wig + flick * 0.3, hips + 0.03), k.at(-0.48, wig + flick, hips + 0.05), k.at(-0.56, wig + flick * 1.5, hips + 0.09)]
    : [base, k.at(-0.31, sway * 0.4, hips + 0.1), k.at(-0.35, sway, hips + 0.22), k.at(-0.32, sway * 1.4, hips + 0.31), k.at(-0.26, sway * 1.2, hips + 0.31)];
  k.add(base, () => {
    k.taper(tail, 0.05, 0.035, c.coat);
    if (c.stripes) k.seg([tail.at(-2), tail.at(-1)], 0.04, c.stripes);
  }, -0.02);

  // The head.
  const hz = hips + 0.15 - low * 0.6;
  const head = k.at(0.25, 0, hz);
  k.add(head, () => {
    k.blob(head, 0.105, c.coat);
    if (c.stripes) k.seg([k.at(0.23, -0.04, hz + 0.09), k.at(0.27, 0, hz + 0.1), k.at(0.23, 0.04, hz + 0.09)], 0.016, c.stripes);
    eyes(ctx, k, head, [k.at(0.33, -0.042, hz + 0.02), k.at(0.33, 0.042, hz + 0.02)], { cat: true, color: c.eye, hunting: crouch || a.state === "stalk", size: 1.35 });
    if (c.brows && k.toward > -0.3) for (const r of [-0.045, 0.045]) { const q = k.at(0.33, r, hz + 0.06); if (k.shows(q, head)) k.blob(q, 0.015, c.brows); }
  });
  // Pointy ears, pink inside when we can see in.
  for (const side of [-1, 1]) {
    const ear = [k.at(0.24, side * 0.025, hz + 0.08), k.at(0.25, side * 0.095, hz + 0.05), k.at(0.235, side * 0.075, hz + 0.18)];
    const inner = [k.at(0.245, side * 0.04, hz + 0.08), k.at(0.25, side * 0.08, hz + 0.065), k.at(0.24, side * 0.07, hz + 0.155)];
    k.add(ear[2], () => {
      k.tri(ear, shade(c.coat, -0.04));
      if (k.toward > -0.1) k.tri(inner, c.ear);
    }, 0.004);
  }
  // Muzzle, nose and whiskers.
  const nose = k.at(0.345, 0, hz - 0.02);
  k.add(nose, () => {
    for (const r of [-0.025, 0.025]) k.blob(k.at(0.33, r, hz - 0.04), 0.035, c.muzzle);
    k.blob(nose, 0.016, "#e58e9a");
    if (k.toward < -0.4) return;
    const [nx, ny] = k.P(k.at(0.335, 0, hz - 0.04));
    ctx.lineWidth = 0.35 * k.s;
    ctx.strokeStyle = "rgba(255,255,255,.85)";
    for (const side of [-1, 1]) {
      for (const d of [-1, 0, 1]) {
        const [ex, ey] = k.P(k.at(0.36 + d * 0.01, side * 0.17, hz - 0.035 + d * 0.025));
        ctx.beginPath();
        ctx.moveTo(nx + (ex - nx) * 0.15, ny + (ey - ny) * 0.15);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
    }
  }, 0.002);
}

function awakeDog(ctx, k, c, a, time) {
  const crouch = a.state === "crouch";
  const low = crouch ? 0.07 : 0;
  const hips = 0.25 - low;
  legs(k, a, c, { hips, spread: 0.075, reach: 0.13, w: 0.058, paw: 0.04 });

  // A deep chest and a solid back end.
  const body = [[0.11, 0, hips + 0.01, 0.135], [-0.03, 0, hips + 0.02, 0.13], [-0.15, 0, hips + 0.03, 0.125]];
  k.add(k.at(-0.02, 0, hips), () => k.lump(body.map(([f, r, z, rad]) => [k.at(f, r, z), rad]), c.coat));
  if (c.spot) {
    const q = k.at(-0.13, 0.05, hips + 0.1);
    k.add(q, () => k.blob(q, 0.07, c.spot), 0.02);
  }
  const chest = k.at(0.2, 0, hips - 0.01);
  k.add(chest, () => k.blob(chest, 0.075, c.belly));

  // The tail never stops, unless it is about to pounce.
  const wag = crouch ? Math.sin(time * 30) * 0.02 : Math.sin(time * (a.age === "old" ? 7 : 15)) * 0.09;
  const base = k.at(-0.25, 0, hips + 0.08);
  const tail = [base, k.at(-0.33, wag * 0.5, hips + 0.15), k.at(-0.38, wag, hips + 0.25), k.at(-0.37, wag * 1.3, hips + 0.31)];
  k.add(base, () => k.taper(tail, 0.06, 0.035, c.coat), -0.02);

  // Head, snout and collar.
  const hz = hips + 0.17 - low * 0.5;
  const head = k.at(0.25, 0, hz);
  const collar = [k.at(0.19, -0.085, hips + 0.1), k.at(0.235, 0, hips + 0.06), k.at(0.19, 0.085, hips + 0.1)];
  k.add(collar[1], () => {
    k.seg(collar, 0.032, c.collar);
    k.blob(k.at(0.25, 0, hips + 0.035), 0.022, "#f2c14e");
  }, -0.01);
  k.add(head, () => {
    k.blob(head, 0.12, c.coat);
    eyes(ctx, k, head, [k.at(0.34, -0.05, hz + 0.03), k.at(0.34, 0.05, hz + 0.03)], { cat: false, size: 1.2 });
    if (c.brows && k.toward > -0.3) for (const r of [-0.05, 0.05]) { const q = k.at(0.345, r, hz + 0.07); if (k.shows(q, head)) k.blob(q, 0.018, c.brows); }
  });
  const snout = k.at(0.38, 0, hz - 0.04);
  k.add(snout, () => {
    k.blob(k.at(0.34, 0, hz - 0.03), 0.07, c.muzzle);
    k.blob(snout, 0.058, c.muzzle);
    k.blob(k.at(0.43, 0, hz - 0.02), 0.03, INK);
    if (a.moving || a.state === "stalk" || a.state === "recover") {
      // Panting.
      const lap = Math.sin(time * 12) * 0.01;
      k.seg([k.at(0.39, 0, hz - 0.08), k.at(0.405, 0, hz - 0.12 - lap)], 0.034, "#e27a86");
    }
  }, 0.003);
  // Floppy ears that bounce as it moves.
  const flop = (a.moving ? Math.sin(a.anim * 12) : 0) * 0.02 + (crouch ? -0.03 : 0);
  for (const side of [-1, 1]) {
    const ear = [k.at(0.23, side * 0.075, hz + 0.09), k.at(0.24, side * 0.125, hz + 0.02 + flop), k.at(0.25, side * 0.125, hz - 0.07 + flop)];
    k.add(ear[1], () => k.taper(ear, 0.075, 0.065, c.ear), 0.004);
  }
}

function sleepingCat(ctx, k, c, time) {
  const b = 1 + Math.sin(time * 1.6) * 0.035; // breathing
  const body = k.at(0, 0, 0.12 * b);
  k.add(body, () => {
    k.blob(body, 0.19 * b, c.coat);
    if (c.stripes) for (const f of [-0.08, 0, 0.08]) k.seg([k.at(f, -0.12, 0.2), k.at(f - 0.02, 0, 0.29 * b), k.at(f, 0.12, 0.2)], 0.025, c.stripes);
  });
  // The tail wrapped round the front, like a scarf.
  const wrap = [];
  for (let i = 0; i <= 7; i++) {
    const t = -2.4 + i * 0.5;
    wrap.push(k.at(Math.cos(t) * 0.21, Math.sin(t) * 0.21, 0.035));
  }
  k.add(wrap[5], () => k.taper(wrap, 0.05, 0.04, shade(c.coat, -0.04)), 0.05);
  // Head tucked in, ears up, eyes shut.
  const head = k.at(0.16, 0.08, 0.13);
  k.add(head, () => {
    k.blob(head, 0.1, c.coat);
    for (const r of [0.04, 0.12]) k.blob(k.at(0.24, r, 0.09), 0.032, c.muzzle);
    k.blob(k.at(0.255, 0.08, 0.11), 0.014, "#e58e9a");
    eyes(ctx, k, head, [k.at(0.24, 0.04, 0.15), k.at(0.24, 0.12, 0.15)], { cat: true, shut: true, size: 1.2 });
  }, 0.08);
  for (const side of [-1, 1]) {
    const r = 0.08 + side * 0.055;
    const ear = [k.at(0.15, r - 0.035, 0.2), k.at(0.16, r + 0.035, 0.2), k.at(0.14, r + side * 0.01, 0.29)];
    k.add(ear[2], () => k.tri(ear, shade(c.coat, -0.04)), 0.06);
  }
}

function sleepingDog(ctx, k, c, time) {
  const b = 1 + Math.sin(time * 1.4) * 0.03;
  // Flat out, chin on its paws.
  for (const r of [-0.06, 0.06]) {
    const foot = k.at(0.34, r, 0.03);
    k.add(foot, () => {
      k.seg([k.at(0.12, r, 0.05), foot], 0.055, shade(c.coat, -0.08));
      k.blob(foot, 0.04, blend(c.coat, INK, 0.12));
    });
  }
  const back = k.at(-0.15, 0.02, 0.1 * b);
  const tail = [k.at(-0.27, 0.02, 0.06), k.at(-0.31, 0.12, 0.035), k.at(-0.2, 0.2, 0.03)];
  k.add(tail[1], () => k.taper(tail, 0.055, 0.04, c.coat), -0.02);
  const front = k.at(0.03, 0, 0.11 * b);
  k.add(k.at(-0.06, 0, 0.1), () => k.lump([[back, 0.14 * b], [front, 0.14 * b]], c.coat));
  if (c.spot) {
    const q = k.at(-0.15, 0.02, 0.22);
    k.add(q, () => k.blob(q, 0.06, c.spot), 0.01);
  }
  const head = k.at(0.26, 0, 0.12);
  k.add(head, () => {
    k.blob(head, 0.115, c.coat);
    k.blob(k.at(0.36, 0, 0.08), 0.06, c.muzzle);
    k.blob(k.at(0.41, 0, 0.085), 0.028, INK);
    eyes(ctx, k, head, [k.at(0.34, -0.05, 0.15), k.at(0.34, 0.05, 0.15)], { shut: true, size: 1.2 });
  }, 0.02);
  for (const side of [-1, 1]) {
    const ear = [k.at(0.24, side * 0.08, 0.19), k.at(0.22, side * 0.15, 0.12), k.at(0.2, side * 0.19, 0.04)];
    k.add(ear[1], () => k.taper(ear, 0.075, 0.065, c.ear), 0.025);
  }
}
