// The household animal: asleep until you wake it, then one more thing trying to catch you.
// Early on it is old and slow. By the last rooms it is young and quick.
import { ball, disc, px, py, R, shade } from "./iso.js";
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

const COATS = {
  cat: { old: "#a19ca8", adult: "#4b4753", young: "#e08c3c" },
  dog: { old: "#c2b096", adult: "#8a5a3c", young: "#d39a52" },
};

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

export function animalBounds(a) {
  return { x0: a.x - 0.4, x1: a.x + 0.4, y0: a.y - 0.4, y1: a.y + 0.4, z0: a.z, z1: a.z + 1 };
}

export function drawAnimal(ctx, a, time) {
  const dog = a.kind === "dog";
  const coat = COATS[a.kind][a.age];
  const s = dog ? 1.75 : 1.4; // well bigger than a mosquito, however it is drawn
  const fx = Math.cos(a.heading);
  const fy = Math.sin(a.heading);
  const at = (f, r, z) => ({ x: a.x + f * fx * s - r * fy * s, y: a.y + f * fy * s + r * fx * s, z: a.z + z * s });
  const dot = (q, r, c) => ball(ctx, q.x, q.y, q.z, r * s, c);
  const line = (p, q, w, c) => {
    ctx.beginPath();
    ctx.moveTo(px(p.x, p.y), py(p.x, p.y, p.z));
    ctx.lineTo(px(q.x, q.y), py(q.x, q.y, q.z));
    ctx.lineWidth = w * R * s;
    ctx.lineCap = "round";
    ctx.strokeStyle = c;
    ctx.stroke();
  };

  if (a.state === "asleep") {
    // Curled up, breathing.
    const b = 1 + Math.sin(time * 1.6) * 0.03;
    dot(at(-0.06, 0, 0.14 * b), 0.2, coat);
    dot(at(0.12, 0.05, 0.14), 0.19, coat);
    dot(at(0.22, 0.16, 0.15), 0.12, coat);
    line(at(-0.2, -0.1, 0.06), at(0.1, -0.25, 0.04), 0.07, shade(coat, -0.1));
    return;
  }
  const crouch = a.state === "crouch" ? 0.07 + Math.sin(a.t * 30) * 0.01 : 0;
  const walk = a.moving ? Math.sin(a.anim * a.speed * 6) * 0.12 : 0;
  const hips = 0.24 - crouch;
  // Legs, then body, then head.
  for (const [f, r, ph] of [[0.14, -0.08, 1], [0.14, 0.08, -1], [-0.14, -0.08, -1], [-0.14, 0.08, 1]]) {
    line(at(f, r, hips), at(f + walk * ph, r, 0.02), 0.06, shade(coat, -0.12));
  }
  const tail = a.state === "crouch" ? Math.sin(a.t * 18) * 0.12 : Math.sin(a.anim * 2) * 0.08;
  line(at(-0.22, 0, hips + 0.04), at(-0.36, tail, hips + (dog ? 0.14 : 0.3)), 0.05, coat);
  dot(at(-0.1, 0, hips + 0.02), 0.16, coat);
  dot(at(0.1, 0, hips + 0.04), 0.15, coat);
  const head = at(0.28, 0, hips + 0.16 - crouch);
  dot(head, 0.12, coat);
  if (dog) {
    dot(at(0.37, 0, hips + 0.12 - crouch), 0.07, shade(coat, 0.1));
    for (const r of [-0.09, 0.09]) dot(at(0.25, r, hips + 0.15 - crouch), 0.055, shade(coat, -0.25));
  } else {
    for (const r of [-0.07, 0.07]) dot(at(0.25, r, hips + 0.28 - crouch), 0.045, shade(coat, -0.1));
  }
  // Eyes, if it is looking our way. Old ones get grey brows.
  if (fx + fy > -0.3) {
    for (const r of [-0.05, 0.05]) {
      const e = at(0.37, r, hips + 0.2 - crouch);
      ctx.beginPath();
      ctx.arc(px(e.x, e.y), py(e.x, e.y, e.z), 1.6 * s, 0, Math.PI * 2);
      ctx.fillStyle = a.state === "crouch" || a.state === "stalk" ? "#f2c14e" : "#2a2530";
      ctx.fill();
    }
  }
  if (a.age === "old") {
    const b = at(0.36, 0, hips + 0.25 - crouch);
    disc(ctx, b.x, b.y, b.z, 0.05 * s, "#f1eee8");
  }
}
