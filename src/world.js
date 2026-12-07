// One room being played. All the rules live here and nothing in this file touches the screen,
// so the tests can play the whole game without a browser.
import { Rng } from "./rng.js";
import { PEOPLE } from "./people.js";
import { PROPS, propLabel, wreckPrims } from "./furniture.js";
import { primBounds } from "./iso.js";
import { Dial } from "./dial.js";
import { skeleton } from "./body.js";
import { buildCourse, generateLevel, dist } from "./level.js";
import { makeAnimal, updateAnimal, wakeAnimal } from "./animal.js";
import { CHIP_RAGE, SWITCH_RAGE, BUZZ_RANGE, BUZZ_RATE, CHAIN_TIME, GUST, HIDE_DELAY, LOSE_TIME, MISS_RAGE, QUIET_PACE, RAGE_COOL, Tally, gradeFor, roomMax, tierFor } from "./chaos.js";

export const SPEED = 4.2;
const FLY_Z = 1.2;
const HEAR_RANGE = 5.5;
const BREATH = 2.2;
const SETTLE = 0.35; // seconds of holding still before you settle
const LAND = 0.75; // how close bare skin has to be
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class World {
  constructor(run) {
    this.run = run;
    this.index = run.level;
    this.def = run.def ?? PEOPLE[run.level];
    this.practice = !!run.practice; // the tutorial: no clock, no health to lose
    this.level = this.def.course ? buildCourse() : generateLevel(run.seed, run.level, this.def);
    this.rng = new Rng(`${run.seed}:${run.level}:${run.attempt}:play`);
    this.time = 0;
    this.dt = 0;
    this.phase = "play"; // play, bite, escape, blown, hurt, done
    this.phaseT = 0;
    this.events = [];
    this.hazards = [];
    this.puffs = [];
    this.popups = [];
    this.tally = new Tally();
    this.chain = { n: 0, t: 0 };
    this.hidden = false;
    this.hiddenFor = 0;
    this.hideSpots = [];
    this.scanT = 0;
    this.guide = null;
    this.max = roomMax(this.level, this.def);
    this.timeLeft = this.def.time;
    const e = this.level.entry;
    const inward = e.wall === "n" ? { x: 0, y: 1 } : { x: 1, y: 0 };
    const start = this.level.start ?? { x: e.x + inward.x * 0.5, y: e.y + inward.y * 0.5 };
    this.player = {
      x: start.x, y: start.y, z: FLY_Z, vx: inward.x, vy: inward.y,
      heading: Math.atan2(inward.y, inward.x), still: 0, perched: false, breath: 1, safe: 1.5,
      ear: 0, food: 0, belly: 0, noise: 0, choking: false,
    };
    const s = this.level.spawn;
    this.person = {
      def: this.def, x: s.x, y: s.y, angle: s.angle, gaze: s.angle, look: s.angle, pose: s.pose ?? "stand",
      seat: s.seat ?? 0, rest: !!s.rest, t: this.rng.range(0, 1), anim: 0, susp: 0, peak: 0, state: "calm",
      sight: 1, hear: 1, fov: this.def.fov, last: null, distract: null, bubble: null, bitten: false,
      swat: { phase: "idle", t: 0, cd: 0 }, way: 0, wait: 1, path: null, pathT: 0, nap: false, rage: 0, peakRage: 0, stirred: 0, chores: [],
    };
    this.animal = this.level.animal ? makeAnimal(this.level.animal, this.index) : null;
    // Where they go back to when they give up chasing.
    this.person.home = { x: s.x, y: s.y, angle: s.angle, seat: s.seat ?? 0, rest: !!s.rest, pose: s.pose ?? "stand" };
    if (this.level.net) this.level.net.holes = this.netHoles();
    this.def.tick(this.person, this, 0);
  }

  emit(type, data) {
    this.events.push({ type, ...data });
  }
  say(p, kind) {
    const lines = typeof kind === "string" ? this.def.lines[kind] : kind;
    const text = Array.isArray(lines) ? lines[Math.floor(this.rng.next() * lines.length)] : lines;
    if (text) p.bubble = { text, t: 2.4 };
  }
  /** Scores some chaos, winds the person up, and floats the points over the scene. */
  score(kind, x, y, z = 1.2) {
    const got = this.tally.add(kind);
    if (!got) return false;
    let pts = got.pts;
    this.addRage(got.rage);
    // Keep the chaos coming and it chains.
    if (kind !== "list") {
      this.chain.n = this.chain.t > 0 ? this.chain.n + 1 : 1;
      this.chain.t = CHAIN_TIME;
      if (this.chain.n >= 2) {
        const extra = this.tally.add("chain");
        if (extra) {
          pts += extra.pts;
          this.addRage(extra.rage);
        }
      }
    }
    this.popups.push({ x, y, z, text: `+${pts}`, pts, chain: this.chain.n, t: 0, stack: this.popups.filter((o) => o.t < 0.4).length });
    this.emit("score", { kind, pts, chain: this.chain.n, x, y, z });
    return true;
  }
  /** Rage is how angry they are now. The room is scored at the angriest they got (peakRage). */
  addRage(n) {
    const p = this.person;
    const before = tierFor(p.rage).index;
    const best = tierFor(p.peakRage).index;
    p.rage = clamp(p.rage + n, 0, 100);
    p.peakRage = Math.max(p.peakRage, p.rage);
    const tier = tierFor(p.rage);
    if (tier.index > before) this.emit("tier", { name: tier.name, mult: tier.mult, index: tier.index, best: tier.index > best });
    if (tier.index < before) this.emit("calmer", { name: tier.name, index: tier.index });
  }
  /** 0 when calm, 1 at the top of the rage meter. */
  get heat() {
    return this.person.rage / 100;
  }
  result() {
    const tier = tierFor(this.person.peakRage);
    const gross = this.tally.total(this.person.peakRage);
    const penaltyTaken = this.blown ? Math.min(gross, GUST.penalty) : 0;
    const total = gross - penaltyTaken;
    return {
      max: this.max, penaltyTaken, grade: gradeFor(total / this.max),
      name: this.def.name, points: this.tally.points, lines: this.tally.lines, tier: tier.name, mult: tier.mult,
      total, nuisances: this.level.tasks.filter((t) => t.done).length, allDone: this.allTasks,
    };
  }
  addHazard(h) {
    this.hazards.push({ ...h, t: 0 });
  }

  // -------------------------------------------------------------------------
  update(dt, input) {
    this.dt = dt;
    this.time += dt;
    this.phaseT += dt;
    const p = this.person;
    p.anim += dt;
    if (p.bubble && (p.bubble.t -= dt) <= 0) p.bubble = null;
    for (const f of this.puffs) f.t += dt;
    this.puffs = this.puffs.filter((f) => f.t < f.life);
    for (const f of this.popups) f.t += dt;
    this.popups = this.popups.filter((f) => f.t < 1.4);
    for (const pr of this.level.props) if (pr.done) pr.t += dt;
    for (const pr of this.level.props) if (pr.fall) this.falling(pr, dt);

    if (this.phase === "bite") return this.updateBite(dt, input);
    if (this.phase === "hurt" || this.phase === "done") return;
    if (this.phase === "blown") return this.tumble(dt);

    this.run.stats.time += dt;
    if (this.chain.t > 0 && (this.chain.t -= dt) <= 0) this.chain.n = 0;
    if (!this.practice) this.countDown(dt);
    if (this.phase === "blown") return;
    this.updateHazards(dt);
    this.updatePlayer(dt, input);
    if (this.phase === "hurt" || this.phase === "done") return;
    this.updatePerson(dt);
    if (this.animal) updateAnimal(this.animal, this, dt);
    if (this.phase === "hurt") return;
    this.updateHiding(dt);
    if (input.act) this.act();
    this.updateTasks(dt);
  }

  // -------------------------------------------------------------------------
  /** Out of their sight, rage drains. Also keeps a short list of nearby places to hide. */
  updateHiding(dt) {
    const p = this.person;
    const pl = this.player;
    this.hidden = !this.level.sees(p.x, p.y, pl.x, pl.y);
    this.hiddenFor = this.hidden ? this.hiddenFor + dt : 0;
    if (this.hiddenFor > HIDE_DELAY && p.rage > 0) this.addRage(-RAGE_COOL * dt);
    if ((this.scanT -= dt) <= 0) {
      this.scanT = 0.4;
      this.hideSpots = this.level.cover
        .filter((c) => dist(c.x, c.y, pl.x, pl.y) < 6 && !this.level.sees(p.x, p.y, c.x, c.y))
        .sort((a, b) => dist(a.x, a.y, pl.x, pl.y) - dist(b.x, b.y, pl.x, pl.y))
        .slice(0, 4);
    }
  }
  /** Whether to point out the hiding places. */
  get showHides() {
    return this.person.rage >= 20 || this.person.state === "hunt";
  }

  /** The weather is the clock. It waits while you are biting. */
  countDown(dt) {
    const before = this.timeLeft;
    this.timeLeft = Math.max(0, before - dt);
    if (before > GUST.warnAt && this.timeLeft <= GUST.warnAt) this.emit("windy");
    if (this.timeLeft < 10 && Math.ceil(before) !== Math.ceil(this.timeLeft) && this.timeLeft > 0) this.emit("second", { left: Math.ceil(this.timeLeft) });
    if (this.timeLeft <= 0) {
      this.phase = "blown";
      this.phaseT = 0;
      this.blown = true;
      const pl = this.player;
      Object.assign(pl, { perched: false, vx: 3, vy: -3, spin: 0 });
      this.say(this.person, ["Who left that open?"]);
      this.emit("blown", { fed: this.person.bitten });
    }
  }
  /** 0 until the warning, rising to 1 as the big gust lands. */
  get wind() {
    if (this.phase === "blown") return 1;
    return clamp(1 - this.timeLeft / GUST.warnAt, 0, 1) * 0.75;
  }
  tumble(dt) {
    const pl = this.player;
    const k = 1 + this.phaseT * 9;
    pl.x += pl.vx * k * dt;
    pl.y += pl.vy * k * dt;
    pl.z += 2.2 * dt;
    pl.spin += 14 * dt;
    pl.pace = 1.4;
  }

  updatePlayer(dt, input) {
    const pl = this.player;
    pl.safe = Math.max(0, pl.safe - dt);

    // Screen directions to floor directions.
    let wx = (input.mx + input.my) * Math.SQRT1_2;
    let wy = (input.my - input.mx) * Math.SQRT1_2;
    const mag = Math.hypot(wx, wy);
    if (mag > 1) {
      wx /= mag;
      wy /= mag;
    }
    const top = SPEED * (input.slow ? 0.42 : 1);

    const k = 1 - Math.exp(-9 * dt);
    pl.vx += (wx * top - pl.vx) * k;
    pl.vy += (wy * top - pl.vy) * k;
    const speed = Math.hypot(pl.vx, pl.vy);
    if (mag > 0.1) pl.heading += turn(pl.heading, Math.atan2(wy, wx)) * (1 - Math.exp(-12 * dt));

    pl.still = mag > 0.05 ? 0 : pl.still + dt;
    const wasPerched = pl.perched;
    pl.perched = pl.still > SETTLE && speed < 0.9;
    if (pl.perched && !wasPerched) this.emit("perch");
    if (pl.perched) pl.vx = pl.vy = 0;

    let px = 0;
    let py = 0;
    if (!pl.perched) {
      for (const h of this.hazards) {
        if (h.push && dist(h.x, h.y, pl.x, pl.y) < h.r) {
          px = h.push.x;
          py = h.push.y;
        }
      }
    }
    this.movePlayer((pl.vx + px) * dt, (pl.vy + py) * dt);

    const surface = this.level.surface(pl.x, pl.y);
    const goalZ = pl.perched ? surface + 0.1 : Math.max(FLY_Z, surface + 0.35);
    pl.z += (goalZ - pl.z) * (1 - Math.exp(-7 * dt));

    const pace = clamp(speed / SPEED, 0, 1.4);
    pl.noise = pl.perched ? 0 : Math.max(0.1, Math.pow(pace, 1.35));
    pl.pace = pace;

    // Breath.
    let power = 0;
    for (const h of this.hazards) {
      if (h.power && h.t > 0.35 && dist(h.x, h.y, pl.x, pl.y) < h.r * 0.95) power = Math.max(power, h.power);
    }
    pl.choking = power > 0;
    pl.breath = clamp(pl.breath + (power ? (-power * dt) / BREATH : dt * 0.5), 0, 1);
    if (pl.breath <= 0) return this.hurt("air");

    if (this.phase === "escape") {
      const e = this.level.exit;
      if (dist(pl.x, pl.y, e.x, e.y) < 0.85) {
        this.phase = "done";
        this.phaseT = 0;
        this.score("bitten", pl.x, pl.y);
        this.emit("escaped");
      }
    }
  }

  movePlayer(dx, dy) {
    const pl = this.player;
    const net = this.level.net && !this.level.net.torn ? this.level.net : null;
    const before = net ? dist(pl.x, pl.y, net.x, net.y) : 0;
    const ox = pl.x;
    const oy = pl.y;
    const r = 0.16;
    pl.x = clamp(pl.x + dx, r, this.level.w - r);
    for (const it of this.level.items) {
      if (it.tall && pl.x > it.x0 - r && pl.x < it.x1 + r && pl.y > it.y0 - r && pl.y < it.y1 + r) {
        pl.x = ox;
        pl.vx = 0;
        break;
      }
    }
    pl.y = clamp(pl.y + dy, r, this.level.h - r);
    for (const it of this.level.items) {
      if (it.tall && pl.x > it.x0 - r && pl.x < it.x1 + r && pl.y > it.y0 - r && pl.y < it.y1 + r) {
        pl.y = oy;
        pl.vy = 0;
        break;
      }
    }
    if (net) {
      const after = dist(pl.x, pl.y, net.x, net.y);
      if (before < net.r !== after < net.r) {
        const a = Math.atan2(pl.y - net.y, pl.x - net.x);
        if (!net.holes.some((h) => Math.abs(turn(h, a)) < 0.24)) {
          const keep = before < net.r ? net.r - 0.08 : net.r + 0.08;
          pl.x = net.x + Math.cos(a) * keep;
          pl.y = net.y + Math.sin(a) * keep;
          if ((net.twang ?? 0) < this.time) {
            net.twang = this.time + 0.6;
            net.hit = { a, t: this.time };
            this.person.susp = Math.min(99, this.person.susp + 10);
            this.person.last = { x: pl.x, y: pl.y };
            this.emit("twang");
          }
        }
      }
    }
  }

  netHoles() {
    const net = this.level.net;
    const holes = [];
    for (let i = 0; i < 200 && holes.length < 2; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const x = net.x + Math.cos(a) * (net.r + 0.6);
      const y = net.y + Math.sin(a) * (net.r + 0.6);
      const tx = Math.floor(x);
      const ty = Math.floor(y);
      if (!this.level.inside(tx, ty) || this.level.walls[ty * this.level.w + tx]) continue;
      if (holes.every((h) => Math.abs(turn(h, a)) > 1.4)) holes.push(a);
    }
    return holes;
  }

  updateHazards(dt) {
    for (const h of this.hazards) h.t += dt;
    this.hazards = this.hazards.filter((h) => h.t < h.life);
  }

  // -------------------------------------------------------------------------
  /** How quickly suspicion is rising, and why. */
  detect() {
    const p = this.person;
    const pl = this.player;
    if (this.time < 1.5) return { rate: 0, seen: 0, heard: 0 };
    const d = dist(p.x, p.y, pl.x, pl.y);
    const dark = this.level.effects?.dark ? 0.62 : 1;
    const loud = this.level.effects?.loud ? 0.5 : 1;
    if (this.def.inert) return { rate: 0, seen: 0, heard: 0 };
    const quiet = pl.perched || pl.pace <= QUIET_PACE;
    let heard = pl.noise * (quiet ? 0.3 : 1) * this.def.hear * p.hear * loud * (1 + 0.25 * this.heat) * Math.max(0, 1 - d / HEAR_RANGE) * 38;
    // Up close, a loud buzz bothers anyone, eyes open or not. Headphones only halve it.
    this.buzzing = !quiet && d < BUZZ_RANGE && this.phase === "play";
    if (this.buzzing) heard += BUZZ_RATE * (1 - (0.5 * d) / BUZZ_RANGE) * (p.hear < 0.5 ? 0.5 : 1);
    let seen = 0;
    if (p.sight > 0 && d < this.def.range) {
      const off = Math.abs(turn(p.gaze, Math.atan2(pl.y - p.y, pl.x - p.x)));
      if (off < (p.fov * Math.PI) / 360 && this.level.sees(p.x, p.y, pl.x, pl.y)) {
        const show = pl.perched ? (p.state === "hunt" ? 0.3 : 0.1) : 0.4 + 0.6 * Math.min(1, pl.pace);
        seen = show * this.def.see * (1 + 0.25 * this.heat) * p.sight * dark * (1 - (0.6 * d) / this.def.range) * 55;
      }
    }
    return { rate: heard + seen, seen, heard };
  }

  updatePerson(dt) {
    const p = this.person;
    const pl = this.player;
    p.t += dt;
    p.sight = 1;
    p.hear = 1;
    p.fov = this.def.fov;
    p.moving = false;
    p.swat.cd = Math.max(0, p.swat.cd - dt);
    p.stirred = Math.max(0, p.stirred - dt);
    if (p.distract && (p.distract.t -= dt) <= 0) p.distract = null;

    if (p.bitten) {
      this.chase(dt);
    } else if (p.rampage) {
      this.rampage(dt);
    } else {
      // Jobs to do: switch things back in the order they were switched, then go and sit down.
      // They keep noticing (and swatting at) you while they walk.
      while (p.chores.length && !p.chores[0].done) p.chores.shift();
      if (!p.fixing && p.chores.length) {
        p.fixing = { prop: p.chores[0], wait: p.returning || !p.rest ? 0.4 : 1.1 };
        p.returning = false;
        p.sitting = null;
        p.stand = null;
        p.nap = false;
        p.path = null;
      }
      const busy = p.fixing || p.returning;
      if (!busy) this.def.tick(p, this, dt);
      const { rate } = this.detect();
      p.rate = rate;
      if (p.state === "hunt") {
        p.sight = Math.max(p.sight, 1);
        p.fov = Math.max(p.fov, 150);
        if (p.pose === "doze" || p.pose === "game") p.pose = "sit";
        if (p.pose === "lieDown") p.pose = "lieUp";
        const found = this.detect().rate;
        if (found > 4) {
          p.susp = Math.min(100, p.susp + found * dt);
          p.last = { x: pl.x, y: pl.y };
        } else {
          p.susp -= 22 * dt;
        }
        if (p.last) p.look = Math.atan2(p.last.y - p.y, p.last.x - p.x);
        if (!busy && !p.rest && p.last && p.swat.phase === "idle" && dist(p.x, p.y, p.last.x, p.last.y) > this.def.reach * 0.6) this.walkTo(p, p.last, (this.def.walk ?? 1.5) * 1.45, dt);
        this.trySwat(found > 4);
        if (p.susp < 35) {
          p.state = "calm";
          p.path = null;
          this.say(p, "lost");
          this.emit("lost");
        }
      } else {
        if (p.distract && !p.nap) {
          p.look = Math.atan2(p.distract.y - p.y, p.distract.x - p.x);
          if (!p.rest && !busy) this.walkTo(p, p.distract, this.def.walk ?? 1.4, dt, 1.2);
        } else if (p.state === "curious" && p.last && !p.round) {
          p.look = Math.atan2(p.last.y - p.y, p.last.x - p.x);
        }
        p.susp = clamp(p.susp + (rate > 9 ? rate : rate > 5 ? rate - 4 : rate - 11) * dt, 0, 100);
        if (rate > 5) p.last = { x: pl.x, y: pl.y };
        const was = p.state;
        p.state = p.susp > 40 ? "curious" : p.susp < 25 ? "calm" : p.state;
        if (was === "calm" && p.state === "curious") {
          this.say(p, "curious");
          this.emit("curious");
        }
        if (p.susp >= 100) {
          p.state = "hunt";
          p.swat.cd = 0.35;
          p.path = null;
          this.say(p, "hunt");
          this.emit("hunt");
          this.score("outburst", p.x, p.y, 2.2);
        }
      }
      // The errand itself. Hunting you only stops them while they wind up a swat.
      if (p.swat.phase === "idle") {
        const hunting = p.state === "hunt" && p.last ? Math.atan2(p.last.y - p.y, p.last.x - p.x) : null;
        if (p.fixing) this.fixSwitch(dt);
        else if (p.returning) this.goHome(dt);
        if (hunting !== null && busy) p.look = hunting;
      }
      p.peak = Math.max(p.peak, p.susp);
      if (this.buzzing) p.stirred = Math.max(p.stirred, 2);
      if (p.rage >= 100 && this.phase === "play") this.startRampage();
    }

    const k = p.state === "hunt" || p.bitten ? 8 : 4;
    p.gaze += clamp(turn(p.gaze, p.look), -k * dt, k * dt);
    if (!p.rest && p.swat.phase === "idle") p.angle += clamp(turn(p.angle, p.moving ? p.heading : p.look), -6 * dt, 6 * dt);
    if ((p.rampage || p.bitten) && p.moving) {
      for (const pr of this.level.props) {
        if (!pr.done && PROPS[pr.kind].knock && pr.z < 1 && dist(pr.x, pr.y, p.x, p.y) < 0.55) this.useProp(pr, "person");
      }
    }
    if (!p.rest && !p.sitting) p.pose = p.moving ? (p.bitten || p.rampage ? "run" : "walk") : "stand";
  }

  walkRoute(p, dt, dwell) {
    if (p.state !== "calm" || p.distract) return;
    const goal = this.level.waypoints[p.way];
    if (dist(p.x, p.y, goal.x, goal.y) < 0.15) {
      p.look = (goal.look ?? p.angle) + Math.sin(p.t * 1.4) * 0.5;
      p.wait -= dt;
      if (p.wait <= 0) {
        p.wait = dwell;
        p.way = (p.way + 1) % this.level.waypoints.length;
        p.path = null;
      }
    } else {
      this.walkTo(p, goal, this.def.walk, dt, 0.1);
      if (p.moving) p.look = p.heading + Math.sin(p.t * 1.7) * 0.45;
    }
  }

  walkTo(p, goal, speed, dt, near = 0.4) {
    p.pathT -= dt;
    const key = `${Math.floor(goal.x)},${Math.floor(goal.y)}`;
    if (!p.path || p.pathKey !== key || (p.pathT <= 0 && !p.path.length)) {
      const L = this.level;
      let g = goal;
      const i = Math.floor(clamp(g.y, 0, L.h - 0.01)) * L.w + Math.floor(clamp(g.x, 0, L.w - 0.01));
      if (L.blocked[i]) g = L.nearestFree(g.x, g.y);
      p.path = L.path(p.x, p.y, g.x, g.y) ?? [];
      p.pathKey = key;
      p.pathT = 0.35;
      p.pathEnd = dist(g.x, g.y, goal.x, goal.y) < 0.3 ? goal : g;
    }
    if (dist(p.x, p.y, goal.x, goal.y) < near) return;
    const next = p.path.length > 1 ? p.path[0] : p.pathEnd;
    const d = dist(p.x, p.y, next.x, next.y);
    if (d < 0.12) {
      if (p.path.length > 1) p.path.shift();
      else p.path.length = 0;
      if (d < 0.02) return;
    }
    const step = Math.min(d, speed * dt);
    p.heading = Math.atan2(next.y - p.y, next.x - p.x);
    p.x += Math.cos(p.heading) * step;
    p.y += Math.sin(p.heading) * step;
    p.moving = step > speed * dt * 0.3;
  }

  /** Gets up from a chair, bed or lounger. Returns true once standing. */
  /** Where to stand when getting out of (or into) their seat: in front of it, else beside it. */
  frontOf(home) {
    const L = this.level;
    const lying = home.pose === "lieUp" || home.pose === "lieDown" || home.pose === "bed";
    const f = { x: Math.cos(home.angle), y: Math.sin(home.angle) };
    const r = { x: -f.y, y: f.x };
    const tries = lying
      ? [[0, 1], [0, -1], [0.5, 1], [0.5, -1], [1.6, 0], [2, 0]]
      : [[1, 0], [1.4, 0], [0.9, 0.8], [0.9, -0.8], [0, 1], [0, -1], [1.8, 0], [-1, 0]];
    for (const [a, b] of tries) {
      for (const s of [0.9, 1.15]) {
        const x = home.x + (f.x * a + r.x * b) * s;
        const y = home.y + (f.y * a + r.y * b) * s;
        const tx = Math.floor(x);
        const ty = Math.floor(y);
        if (L.inside(tx, ty) && !L.blocked[ty * L.w + tx]) return { x: tx + 0.5, y: ty + 0.5 };
      }
    }
    return L.nearestFree(home.x, home.y);
  }
  standUp(dt) {
    const p = this.person;
    if (!p.rest) return true;
    if (!p.rise) {
      // Every time they have to get up, it gets to them a little more.
      this.addRage(SWITCH_RAGE.getUp);
      p.rise = { t: 0, from: { x: p.x, y: p.y, seat: p.seat }, to: this.frontOf(p.home) };
    }
    p.rise.t += dt;
    const k = clamp(p.rise.t / 0.7, 0, 1);
    p.x = p.rise.from.x + (p.rise.to.x - p.rise.from.x) * k;
    p.y = p.rise.from.y + (p.rise.to.y - p.rise.from.y) * k;
    p.seat = p.rise.from.seat * (1 - k);
    p.pose = "stand";
    if (k >= 1) {
      p.rest = false;
      p.rise = null;
    }
    return false;
  }
  /** Walk over, switch it back, then the next job on the list, or back to what they were doing. */
  fixSwitch(dt) {
    const p = this.person;
    const f = p.fixing;
    const pr = f.prop;
    if (!pr.done) {
      // Already sorted somehow.
      p.fixing = null;
      p.chores = p.chores.filter((c) => c !== pr);
      if (!p.chores.length) p.returning = p.home.rest;
      return;
    }
    p.look = Math.atan2(pr.y - p.y, pr.x - p.x);
    if (f.wait > 0) {
      f.wait -= dt;
      return;
    }
    if (!this.standUp(dt)) return;
    f.spot ??= this.level.nearestFree(pr.x, pr.y);
    if (dist(p.x, p.y, f.spot.x, f.spot.y) > 0.15) {
      this.walkTo(p, f.spot, this.def.walk ?? 1.4, dt, 0.1);
      return;
    }
    f.t = (f.t ?? 0) + dt;
    if (f.t < 0.6) return;
    pr.done = false;
    pr.t = 0;
    this.updateEffects();
    this.emit("prop", { sound: "click" });
    pr.fixes = (pr.fixes ?? 0) + 1;
    p.chores = p.chores.filter((c) => c !== pr);
    if (p.chores.length) this.say(p, [`And the ${PROPS[p.chores[0].kind].noun ?? p.chores[0].kind}!`, "And THAT one.", "One at a time..."]);
    else this.say(p, pr.fixes > 1 ? ["Again?!", "Who keeps DOING that?", "I JUST did that!"] : PROPS[pr.kind].fixed ?? ["There."]);
    this.emit("fixed", { kind: pr.kind });
    p.fixing = null;
    p.path = null;
    p.returning = !p.chores.length && p.home.rest;
  }
  /** Lights out and noise on follow whatever is switched right now. */
  updateEffects() {
    const on = (kind) => this.level.props.some((pr) => pr.kind === kind && pr.done);
    this.level.effects = { dark: on("lamp"), loud: on("radio") || on("tv") };
  }

  /** Full rage: they get up and come for you. */
  startRampage() {
    const p = this.person;
    Object.assign(p, { fixing: null, rampage: true, state: "hunt", susp: 100, lostT: 0, rise: null, delay: 0.4, nap: false, round: false, distract: null, path: null });
    p.swat = { phase: "idle", t: 0, cd: 0.6 };
    this.say(p, ["THAT'S IT.", "RIGHT.", "Come here!"]);
    this.emit("rampage");
  }
  rampage(dt) {
    const p = this.person;
    const pl = this.player;
    const sees = this.level.sees(p.x, p.y, pl.x, pl.y);
    if (sees) p.last = { x: pl.x, y: pl.y };
    p.lostT = sees ? 0 : p.lostT + dt;
    this.chase(dt, sees ? pl : p.last ?? pl, sees);
    if (p.lostT > LOSE_TIME && p.swat.phase === "idle") this.giveUp();
  }
  /** Lost you. Back to whatever they were doing, calm again. */
  giveUp() {
    const p = this.person;
    Object.assign(p, { rampage: false, state: "calm", susp: 20, rise: null, path: null, last: null, lostT: 0 });
    p.returning = p.home.rest && dist(p.x, p.y, p.home.x, p.home.y) > 0.05;
    this.addRage(-p.rage);
    this.say(p, "lost");
    this.emit("gaveUp");
  }
  goHome(dt) {
    const p = this.person;
    const h = p.home;
    p.stand ??= this.frontOf(h);
    if (!p.sitting && dist(p.x, p.y, p.stand.x, p.stand.y) > 0.12) {
      this.walkTo(p, p.stand, this.def.walk ?? 1.5, dt, 0.1);
      p.look = p.heading ?? p.look;
      return;
    }
    // Sit back down.
    p.sitting ??= { t: 0, from: { x: p.x, y: p.y } };
    p.sitting.t += dt;
    const k = clamp(p.sitting.t / 0.7, 0, 1);
    p.x = p.sitting.from.x + (h.x - p.sitting.from.x) * k;
    p.y = p.sitting.from.y + (h.y - p.sitting.from.y) * k;
    p.seat = h.seat * k;
    p.pose = k < 1 ? "stand" : h.pose;
    if (k >= 1) {
      Object.assign(p, { angle: h.angle, look: h.angle, rest: true, returning: false, sitting: null, stand: null });
    }
  }

  chase(dt, target = this.player, aware = true) {
    const p = this.person;
    p.sight = 1;
    p.fov = 170;
    p.susp = 100;
    if (p.delay > 0) {
      p.delay -= dt;
      return;
    }
    if (p.rest) {
      // Get up.
      p.rise ??= { t: 0, from: { x: p.x, y: p.y, seat: p.seat }, to: this.frontOf(p.home) };
      p.rise.t += dt;
      const k = clamp(p.rise.t / 0.7, 0, 1);
      p.x = p.rise.from.x + (p.rise.to.x - p.rise.from.x) * k;
      p.y = p.rise.from.y + (p.rise.to.y - p.rise.from.y) * k;
      p.seat = p.rise.from.seat * (1 - k);
      p.pose = "stand";
      if (k >= 1) p.rest = false;
      return;
    }
    p.look = Math.atan2(target.y - p.y, target.x - p.x);
    if (p.swat.phase === "idle" && dist(p.x, p.y, target.x, target.y) > this.def.reach * 0.55) this.walkTo(p, target, this.def.speed * (1 + 0.15 * this.heat), dt);
    this.trySwat(aware);
  }

  trySwat(aware) {
    const p = this.person;
    const pl = this.player;
    const sw = p.swat;
    if (sw.phase === "idle") {
      if (aware && sw.cd <= 0 && dist(p.x, p.y, pl.x, pl.y) < this.def.reach) {
        const lead = 0.18;
        Object.assign(sw, {
          phase: "windup", t: 0, length: this.def.windup * (1 - 0.18 * this.heat), r: this.def.swatR,
          x: clamp(pl.x + pl.vx * lead, 0.2, this.level.w - 0.2), y: clamp(pl.y + pl.vy * lead, 0.2, this.level.h - 0.2),
        });
        p.look = Math.atan2(sw.y - p.y, sw.x - p.x);
        this.emit("windup");
      }
      return;
    }
    sw.t += this.dt;
    if (sw.phase === "windup" && sw.t >= sw.length) {
      sw.phase = "slam";
      sw.t = 0;
      this.puffs.push({ x: sw.x, y: sw.y, t: 0, life: 0.5, r: sw.r });
      this.emit("slam");
      const gap = dist(pl.x, pl.y, sw.x, sw.y);
      if (pl.safe <= 0 && gap < sw.r) return this.hurt("swat");
      // A miss. Anything breakable under it is their own fault.
      for (const pr of this.level.props) {
        if (!pr.done && PROPS[pr.kind].knock && dist(pr.x, pr.y, sw.x, sw.y) < sw.r + 0.2) this.useProp(pr, "person");
      }
      this.hitFurniture(sw.x, sw.y, "person");
      if (gap < sw.r * 2.4) this.score("dodge", pl.x, pl.y, pl.z);
    } else if (sw.phase === "slam" && sw.t > 0.22) {
      sw.phase = "idle";
      sw.cd = this.def.swatCd;
    }
  }

  // -------------------------------------------------------------------------
  /** The nearest patch of bare skin in reach, if any. */
  spotInReach() {
    if (this.phase !== "play") return null;
    const pl = this.player;
    const joints = skeleton(this.person);
    let best = null;
    let bestD = LAND;
    for (const spot of this.def.spots) {
      if (spot.when && !spot.when(this.person)) continue;
      const j = joints[spot.joint];
      const d = dist(j.x, j.y, pl.x, pl.y);
      if (d < bestD) {
        bestD = d;
        best = spot;
      }
    }
    return best;
  }
  propInReach() {
    const pl = this.player;
    let best = null;
    let bestD = 0.95;
    for (const pr of this.level.props) {
      const d = dist(pr.x, pr.y, pl.x, pl.y);
      if (!pr.done && PROPS[pr.kind].electric && d < bestD) {
        bestD = d;
        best = pr;
      }
    }
    return best;
  }
  /** What the button would do right now, for the prompt line. */
  prompt() {
    const p = this.person;
    if (this.phase !== "play" && this.phase !== "escape") return null;
    if (this.person.rampage) return { kind: "no", text: "They're after you! Get out of their sight" };
    const spot = this.spotInReach();
    if (spot) {
      if (p.state === "hunt") return { kind: "no", text: "Too jumpy to land on" };
      return { kind: "act", text: `Land on the ${spot.label}` };
    }
    const prop = this.propInReach();
    if (prop) return { kind: "act", text: propLabel(prop.kind, this.level.themeId) };
    const pet = this.animalInReach();
    if (pet) return { kind: "act", text: `Wake the ${pet.kind}` };
    const heavy = this.level.props.find((pr) => !pr.done && PROPS[pr.kind].knock && dist(pr.x, pr.y, this.player.x, this.player.y) < 0.9);
    if (heavy && this.phase === "play") {
      const a = this.animal;
      const text = !a ? "Too heavy for a mosquito" : a.state === "asleep" ? `Too heavy to push. Wake the ${a.kind} and lure it here` : `Too heavy to push. Get the ${a.kind} to pounce at you here`;
      return { kind: "hint", text };
    }
    const food = this.level.props.find((pr) => !pr.done && PROPS[pr.kind].settle && dist(pr.x, pr.y, this.player.x, this.player.y) < 0.7);
    if (food) return { kind: "hint", text: "Stop here to settle on it" };
    if (this.buzzing && !this.def.inert) return { kind: "no", text: "Too loud this close! Slow down" };
    if (this.phase === "escape") return { kind: "go", text: this.level.theme.outdoor ? "Leave by the gap, or stay and wreck it" : "Leave by the window, or stay and wreck it" };
    return null;
  }

  act() {
    const spot = this.spotInReach();
    if (spot) {
      if (this.person.state === "hunt") return this.emit("refuse");
      return this.startBite(spot);
    }
    const prop = this.propInReach();
    if (prop) return this.useProp(prop);
    if (this.animalInReach()) this.wake();
  }
  animalInReach() {
    const a = this.animal;
    return a && a.state === "asleep" && dist(a.x, a.y, this.player.x, this.player.y) < 1 ? a : null;
  }
  wake() {
    const a = this.animal;
    wakeAnimal(a);
    this.emit("woke", { kind: a.kind });
    this.completeTask(this.level.tasks.find((t) => t.type === "wake" && !t.done), a);
    if (!this.person.bitten) this.person.stirred = 4;
  }

  /** Something gets broken, tipped or set off. `own` means they did it themselves. */
  /** Something is switched, set off or knocked over. `by` is "you", "pet" or "person". */
  useProp(prop, by = "you") {
    const info = PROPS[prop.kind];
    const p = this.person;
    prop.done = true;
    prop.t = 0;
    prop.by = by;
    this.updateEffects();
    this.emit("prop", { sound: info.sound, by, prop });
    const z = prop.z + 0.9;
    if (by === "pet") this.score("pet", prop.x, prop.y, z);
    if (by === "person" && !this.score("own", prop.x, prop.y, z)) this.score("barge", prop.x, prop.y, z);
    const task = this.level.tasks.find((t) => t.prop === prop);
    if (info.toggle && by === "you") {
      prop.switches = (prop.switches ?? 0) + 1;
      if (!p.chores.includes(prop)) p.chores.push(prop);
      this.addRage(SWITCH_RAGE.base + SWITCH_RAGE.again * (prop.switches - 1) + SWITCH_RAGE.backlog * (p.chores.length - 1));
      if (prop.switches > 1 || !task) this.score("flick", prop.x, prop.y, z);
      else this.completeTask(task, prop);
      if (p.chores.length > 1 && p.state !== "hunt") this.say(p, ["Oh, now the " + (info.noun ?? prop.kind) + "?", "What is going ON?"]);
    } else if (task) this.completeTask(task, prop);
    p.stirred = 5; // a noise like that wakes people up
    if (!p.bitten && !info.toggle) {
      p.distract = { x: prop.x, y: prop.y, t: 5 };
      if (p.state !== "hunt") {
        p.susp = Math.min(60, Math.max(p.susp, p.susp + 8));
        this.say(p, [info.line]);
      }
    }
  }

  /**
   * A hard knock (a swat, a pet landing) on whatever breakable furniture is under (x, y).
   * Each knock takes a chip off it; the last one wrecks it. Returns the piece hit, if any.
   */
  hitFurniture(x, y, by) {
    const it = this.level.items.find((i) => i.hp > 0 && !i.tall && x > i.x0 - 0.15 && x < i.x1 + 0.15 && y > i.y0 - 0.15 && y < i.y1 + 0.15);
    if (!it) return null;
    it.hp--;
    it.hitT = this.time;
    this.emit("chip", { item: it, x: clamp(x, it.x0, it.x1), y: clamp(y, it.y0, it.y1), z: it.h, by, last: it.hp === 0 });
    if (it.hp > 0) {
      this.addRage(CHIP_RAGE);
      return it;
    }
    this.wreck(it, by);
    return it;
  }

  /** Furniture gives way: it drops into a heap, and whatever was on top falls off. */
  wreck(it, by) {
    const L = this.level;
    const top = it.h;
    const colors = [...new Set(it.prims.filter((p) => !p.glow).map((p) => p.c))].slice(0, 5);
    it.broken = true;
    it.prims = wreckPrims(it);
    it.sorted = null;
    it.h = Math.max(0.08, ...it.prims.map((p) => primBounds(p).z1));
    L.lightCache = null; // it no longer throws the same shadow
    for (const pr of L.props) {
      if (pr.fall || pr.z < 0.05 || pr.x < it.x0 || pr.x > it.x1 || pr.y < it.y0 || pr.y > it.y1) continue;
      pr.fall = { from: pr.z, to: it.h, t: 0, by };
    }
    const x = (it.x0 + it.x1) / 2;
    const y = (it.y0 + it.y1) / 2;
    this.emit("wreck", { item: it, x, y, z: top, by, colors });
    if (!this.score("wreck", x, y, top + 0.5)) this.addRage(CHIP_RAGE);
    const p = this.person;
    if (!p.bitten) this.say(p, by === "pet" ? ["Get OFF that!", "Bad! BAD!"] : ["My good table!", "Look what you made me do!", "That was an antique!"]);
    p.stirred = 5;
  }

  /** Something knocked off wrecked furniture: it drops, and breakable things smash on landing. */
  falling(pr, dt) {
    const f = pr.fall;
    f.t += dt;
    pr.z = Math.max(f.to, f.from - 0.5 * 20 * f.t * f.t);
    if (pr.z > f.to) return;
    pr.fall = null;
    if (!pr.done && PROPS[pr.kind].knock) this.useProp(pr, f.by === "pet" ? "pet" : "person");
    else this.emit("prop", { sound: "thud", by: f.by, prop: pr, landed: true });
  }

  completeTask(task, at = this.player) {
    if (!task || task.done) return;
    task.done = true;
    this.score("nuisance", at.x, at.y, (at.z ?? 1) + 0.9);
    this.emit("task", { label: task.label });
    if (this.allTasks) this.score("list", at.x, at.y, (at.z ?? 1) + 1.2);
  }
  get allTasks() {
    return this.level.tasks.every((t) => t.done);
  }

  updateTasks(dt) {
    const p = this.person;
    const pl = this.player;
    for (const task of this.level.tasks) {
      if (task.done) continue;
      if (task.type === "prop" && PROPS[task.prop.kind].settle) {
        if (pl.perched && dist(task.prop.x, task.prop.y, pl.x, pl.y) < 0.6) {
          pl.food += dt;
          if (pl.food > 0.9) this.useProp(task.prop);
        }
      } else if (task.type === "ear" && !p.bitten) {
        const h = skeleton(p).head;
        if (!pl.perched && dist(h.x, h.y, pl.x, pl.y) < 1.05) {
          pl.ear += dt;
          if (pl.ear > 0.9) {
            this.completeTask(task);
            this.emit("whine");
          }
        } else {
          pl.ear = Math.max(0, pl.ear - dt * 0.5);
        }
      } else if (task.type === "forgotten" && p.peak >= 50 && p.susp <= 3 && !p.bitten) {
        this.completeTask(task);
      }
    }
  }

  // -------------------------------------------------------------------------
  startBite(spot) {
    const p = this.person;
    const pl = this.player;
    const calm = 1 - 0.4 * (p.susp / 100);
    const zone = Math.min(120, this.def.zone * spot.zone * calm * (p.nap ? 1.1 : 1));
    this.spot = spot;
    this.dial = new Dial({
      hits: this.def.hits,
      period: this.def.period,
      zone,
      perfect: Math.min(zone * 0.5, this.def.perfect),
      wobble: this.def.wobble ?? 0,
      alternate: !!this.def.alternate,
      rng: new Rng(`${this.run.seed}:${this.index}:${this.run.attempt}:dial`),
    });
    this.dial.retry = true;
    pl.vx = pl.vy = 0;
    pl.perched = true;
    this.phase = "bite";
    this.phaseT = 0;
    this.emit("land");
  }

  updateBite(dt, input) {
    const d = this.dial;
    const pl = this.player;
    const j = skeleton(this.person)[this.spot.joint];
    const k = 1 - Math.exp(-14 * dt);
    pl.x += (j.x - pl.x) * k;
    pl.y += (j.y - pl.y) * k;
    pl.z += (j.z + 0.08 - pl.z) * k;
    const before = d.phase;
    const doneBefore = d.done;
    if (input.act) d.press();
    d.update(dt);
    if (before === "spin" && d.phase === "pause") {
      this.emit("dial", { result: d.last });
      if (d.last === "miss") {
        // It stings. Too many and they swat you off.
        const full = this.person.rage >= 100;
        this.addRage(MISS_RAGE);
        this.run.stats.misses++;
        this.say(this.person, ["Ow!", "Hey!", "What was that?"]);
        this.emit("ouch", { full: full && !this.practice });
        if (full && !this.practice) d.retry = false;
      }
    }
    if (d.done > doneBefore) {
      pl.belly = d.done / d.hits;
      this.score(d.last, pl.x, pl.y, pl.z + 0.6);
    }
    if (d.result === "fail") return this.hurt("bite");
    if (d.result === "success") {
      const p = this.person;
      this.run.stats.perfects += d.perfects;
      if (d.perfects > 0) this.completeTask(this.level.tasks.find((t) => t.type === "perfect"));
      if (this.spot.cheeky) this.score("cheek", pl.x, pl.y, pl.z + 0.9);
      this.addRage(20);
      this.phase = "escape";
      this.phaseT = 0;
      pl.belly = 1;
      pl.perched = false;
      pl.still = 0;
      pl.safe = 0.9;
      p.bitten = true;
      p.state = "hunt";
      p.susp = 100;
      p.nap = false;
      p.round = false;
      p.distract = null;
      p.path = null;
      p.delay = 0.35;
      p.swat = { phase: "idle", t: 0, cd: 0.5 };
      if (this.level.net) this.level.net.torn = true;
      this.say(p, "bitten");
      this.emit("bitten");
    }
  }

  hurt(cause) {
    if (this.phase === "hurt") return;
    if (this.practice) {
      // Practice costs nothing: a moment's safety and a note.
      this.player.safe = 1.5;
      this.player.breath = 1;
      this.emit("practiceHurt", { cause });
      return;
    }
    this.phase = "hurt";
    this.phaseT = 0;
    this.cause = cause;
    if (cause === "swat") this.run.stats.swats++;
    if (cause !== "air") this.say(this.person, "slap");
    this.emit("hurt", { cause });
  }
}
