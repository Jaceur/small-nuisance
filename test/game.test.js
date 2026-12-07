import { test } from "node:test";
import assert from "node:assert/strict";
import { Rng, cleanSeed, randomSeed } from "../src/rng.js";
import { Run, MAX_HP } from "../src/run.js";
import { CHAOS, GRADES, GUST, Tally, gradeFor, roomMax, tierFor } from "../src/chaos.js";
import { PEOPLE } from "../src/people.js";
import { generateLevel, dist, coverFrom } from "../src/level.js";
import { TUTOR, Tutorial } from "../src/tutorial.js";
import { FURNITURE, PROPS } from "../src/furniture.js";
import { updateAnimal } from "../src/animal.js";
import { lightShapes, lightAt, tinter } from "../src/lighting.js";
import { MISS_RAGE } from "../src/chaos.js";
import { World } from "../src/world.js";
import { Dial } from "../src/dial.js";
import { skeleton } from "../src/body.js";
import { Cutscene } from "../src/cutscene.js";
import { playRoom } from "./bot.js";

const runAt = (seed, level) => Object.assign(new Run(seed), { level });

test("the same seed gives the same numbers, and seeds are tidied", () => {
  const a = new Rng("damp-ankle-42");
  const b = new Rng("damp-ankle-42");
  for (let i = 0; i < 100; i++) assert.equal(a.next(), b.next());
  assert.equal(cleanSeed("  Damp Ankle!! 42 "), "damp-ankle-42");
  assert.equal(cleanSeed(randomSeed()).length > 5, true);
});

test("the same seed builds the same room; a different seed does not", () => {
  const strip = (l) => JSON.stringify({ w: l.w, h: l.h, items: l.items, tasks: l.tasks, entry: l.entry, exit: l.exit });
  PEOPLE.forEach((p, i) => {
    assert.equal(strip(generateLevel("x", i, p)), strip(generateLevel("x", i, p)));
    assert.notEqual(strip(generateLevel("x", i, p)), strip(generateLevel("y", i, p)));
  });
});

test("every room on many seeds is sound", () => {
  for (let s = 0; s < 100; s++) {
    PEOPLE.forEach((p, i) => {
      const l = generateLevel(`seed-${s}`, i, p);
      assert.equal(l.tasks.length, 3, `${p.id} has three nuisances`);
      assert.ok(l.items.filter((it) => it.tall).length >= 3, `${p.id} has cover`);
      assert.ok(l.path(l.entry.x, l.entry.y, l.exit.x, l.exit.y, l.walls), `${p.id} can be left`);
      assert.ok(l.path(l.entry.x, l.entry.y, l.spawn.x, l.spawn.y, l.walls), `${p.id} can be reached`);
      assert.ok(l.props.filter((pr) => pr.clutter).length >= 5, `${p.id} has things to break`);
      for (const pr of l.props) assert.ok(l.path(l.entry.x, l.entry.y, pr.x, pr.y, l.walls));
    });
  }
});

test("the dial: hit, perfect, early and late", () => {
  const make = () => new Dial({ hits: 1, period: 2, zone: 50, perfect: 12, rng: new Rng("d") });
  const spinTo = (d, angle) => {
    while (d.phase !== "spin") d.update(0.01);
    while (d.angle < angle) d.update(0.001);
  };
  let d = make();
  spinTo(d, d.base + 30);
  assert.equal(d.press(), "hit");
  d.update(0.5);
  assert.equal(d.result, "success");

  d = make();
  spinTo(d, d.base + 5);
  assert.equal(d.press(), "perfect");

  d = make();
  spinTo(d, 40);
  assert.equal(d.press(), "miss");
  d.update(0.5);
  assert.equal(d.result, "fail");

  d = make();
  for (let i = 0; i < 400 && !d.result; i++) d.update(0.01);
  assert.equal(d.result, "fail", "never pressing is a miss");

  d = make();
  d.retry = true;
  spinTo(d, 40);
  assert.equal(d.press(), "miss");
  d.update(0.5);
  assert.equal(d.result, null, "with retry on, a miss goes round again");
  assert.equal(d.phase, "ready");
  assert.equal(d.misses, 1);

});

test("a missed bite stings and goes again; missing at full rage gets you swatted", () => {
  const w = new World(runAt("itchy-pond-7", 0));
  w.startBite(w.def.spots[0]);
  const none = { mx: 0, my: 0 };
  // Never press: each pass of the needle is a miss.
  let misses = 0;
  for (let i = 0; i < 60 * 40 && w.phase === "bite"; i++) {
    const before = w.dial.misses;
    w.update(1 / 60, none);
    if (w.dial.misses > before) misses++;
  }
  assert.equal(w.phase, "hurt");
  assert.equal(w.cause, "bite");
  assert.equal(misses, Math.ceil(100 / MISS_RAGE) + 1, "four stings, then the fifth is one too many");
  assert.equal(w.person.peakRage, 100);
});

test("failing a bite hurts and the room restarts exactly as it was", () => {
  const run = runAt("itchy-pond-7", 0);
  const first = new World(run);
  const j = skeleton(first.person).ankleL;
  first.time = 2;
  Object.assign(first.player, { x: j.x, y: j.y });
  const none = { mx: 0, my: 0 };
  first.update(1 / 60, { ...none, act: true });
  assert.equal(first.phase, "bite");
  first.person.rage = 100;
  for (let i = 0; i < 400 && first.phase === "bite"; i++) first.update(1 / 60, none);
  assert.equal(first.phase, "hurt");
  assert.equal(first.cause, "bite");
  run.attempt++;
  const again = new World(run);
  assert.equal(JSON.stringify(again.level.items), JSON.stringify(first.level.items));
  assert.deepEqual(again.level.tasks.map((t) => t.label), first.level.tasks.map((t) => t.label));
  assert.ok(again.level.tasks.every((t) => !t.done));
});

test("chaos scores, caps and multiplies with rage", () => {
  const t = new Tally();
  for (let i = 0; i < 5; i++) t.add("outburst");
  assert.equal(t.lines.outburst.count, CHAOS.outburst.cap, "outbursts cannot be farmed");
  assert.equal(t.points, CHAOS.outburst.pts * CHAOS.outburst.cap);
  assert.equal(t.total(0), t.points);
  assert.equal(t.total(95), t.points * 3);
  assert.equal(tierFor(19).name, "Unbothered");
  assert.equal(tierFor(65).name, "Fuming");
});

test("a mosquito can't push things over, but a pouncing pet can", () => {
  const w = new World(runAt("itchy-pond-7", 0));
  const pr = w.level.props.find((p) => p.clutter && w.level.props.every((q) => q === p || dist(p.x, p.y, q.x, q.y) > 2.2));
  w.time = 2;
  Object.assign(w.player, { x: pr.x, y: pr.y, safe: 99 });
  assert.equal(w.propInReach(), null, "nothing to press");
  assert.equal(w.prompt().kind, "hint", "it says to bring the pet");
  w.act();
  assert.equal(pr.done, false);
  // The cat leaps at the mosquito and lands on the mug.
  const a = w.animal;
  Object.assign(a, { state: "leap", t: 0.27, from: { x: a.x, y: a.y }, target: { x: pr.x, y: pr.y } });
  w.dt = 1 / 60;
  updateAnimal(a, w, 0.02);
  assert.equal(pr.done, true);
  assert.equal(pr.by, "pet");
  assert.equal(w.tally.lines.pet.count, 1);
  assert.ok(w.person.rage >= CHAOS.pet.rage, "it annoys them");
  w.update(1 / 60, { mx: 0, my: 0 });
  assert.equal(w.person.nap, false, "the crash wakes them");
});

test("a missed swat breaks what it lands on, and that is their fault", () => {
  const w = new World(runAt("itchy-pond-7", 0));
  const pr = w.level.props.find((p) => p.clutter && w.level.props.every((q) => q === p || dist(p.x, p.y, q.x, q.y) > 2.2));
  w.time = 3;
  Object.assign(w.person, { x: pr.x - 1, y: pr.y, bitten: true, rest: false, delay: 0 });
  w.phase = "escape";
  Object.assign(w.player, { x: pr.x + 5 > w.level.w ? 1 : pr.x + 5, y: pr.y, safe: 9 });
  Object.assign(w.person.swat, { phase: "windup", t: 0.99, length: 1, r: 0.8, x: pr.x, y: pr.y });
  for (let i = 0; i < 3; i++) {
    w.dt = 0.02;
    w.trySwat(false);
  }
  assert.equal(pr.done, true);
  assert.equal(w.tally.lines.own.count, 1);
  assert.equal(w.tally.lines.pet, undefined);
});

test("a room's score is only kept when you leave, and a finished list heals", () => {
  const run = runAt("bank", 0);
  run.hp = 1;
  const w = new World(run);
  for (const task of w.level.tasks) w.completeTask(task);
  assert.equal(run.score, 0);
  const room = run.bank(w);
  assert.equal(run.score, room.total);
  assert.ok(room.total >= 3 * CHAOS.nuisance.pts + CHAOS.list.pts);
  assert.equal(run.hp, 2);
  run.hp = MAX_HP;
  run.bank(w);
  assert.equal(run.hp, MAX_HP);
  const again = new World(run);
  assert.equal(again.tally.points, 0, "a restart forgets the chaos");
  assert.equal(again.person.rage, 0);
});

const none = { mx: 0, my: 0 };
const runDown = (w) => {
  for (let i = 0; i < 60 * 120 && w.phase !== "blown"; i++) w.update(1 / 60, none);
};

test("the gust ends the room, and hungry is worse than fed", () => {
  const hungry = new World(runAt("gust", 0));
  hungry.hurt = () => {};
  runDown(hungry);
  assert.equal(hungry.phase, "blown");
  assert.equal(hungry.person.bitten, false);
  assert.ok(Math.abs(hungry.time - hungry.def.time) < 0.1);

  const fed = new World(runAt("gust", 0));
  for (const task of fed.level.tasks) fed.completeTask(task);
  const gross = fed.tally.total(fed.person.rage);
  fed.person.bitten = true;
  fed.person.delay = 999;
  fed.phase = "escape";
  runDown(fed);
  assert.equal(fed.result().penaltyTaken, GUST.penalty);
  assert.equal(fed.result().total, gross - GUST.penalty);
  assert.equal(fed.tally.lines.bitten, undefined, "no getaway points");
});

test("the gust never takes a room below zero, and the clock waits while biting", () => {
  const w = new World(runAt("gust", 1));
  w.blown = true;
  assert.equal(w.result().total, 0);
  const b = new World(runAt("gust", 1));
  b.startBite(b.def.spots[0]);
  const before = b.timeLeft;
  for (let i = 0; i < 30; i++) b.update(1 / 60, none);
  assert.equal(b.timeLeft, before);
});

test("chaos close together chains, up to a cap", () => {
  const w = new World(runAt("chain", 0));
  w.score("pet", 1, 1);
  assert.equal(w.tally.points, CHAOS.pet.pts);
  w.score("pet", 1, 1);
  assert.equal(w.tally.points, 2 * CHAOS.pet.pts + CHAOS.chain.pts);
  for (let i = 0; i < 60; i++) w.score("pet", 1, 1);
  assert.equal(w.tally.lines.chain.count, CHAOS.chain.cap);
});

test("no room can beat its maximum, and doing everything reaches it", () => {
  PEOPLE.forEach((p, i) => {
    const w = new World(runAt("max", i));
    assert.equal(w.max, roomMax(w.level, p));
    // The best possible room: the person smashes listed things first, the pet gets the rest, you work the switches.
    const breakable = w.level.props.filter((x) => PROPS[x.kind].knock).sort((a, b) => a.clutter - b.clutter);
    for (const pr of breakable) w.useProp(pr, (w.tally.lines.own?.count ?? 0) < CHAOS.own.cap ? "person" : "pet");
    for (const it of w.level.items.filter((i) => i.hp > 0).slice(0, CHAOS.wreck.cap)) {
      while (it.hp > 0) w.hitFurniture((it.x0 + it.x1) / 2, (it.y0 + it.y1) / 2, "person");
    }
    for (const pr of w.level.props.filter((x) => PROPS[x.kind].electric)) w.useProp(pr);
    for (const task of w.level.tasks) w.completeTask(task);
    for (let k = 0; k < 9; k++) {
      w.score("outburst", 1, 1);
      w.score("dodge", 1, 1);
      w.score("flick", 1, 1);
    }
    for (let k = 0; k < p.hits; k++) w.score("perfect", 1, 1);
    if (p.spots.some((s) => s.cheeky)) w.score("cheek", 1, 1);
    w.score("bitten", 1, 1);
    w.addRage(100);
    const r = w.result();
    assert.equal(r.total, r.max, p.id);
    assert.equal(r.grade.letter, "S+");
  });
  assert.equal(gradeFor(0).letter, "E");
  assert.equal(gradeFor(0.45).letter, "A");
  assert.ok(GRADES.every((g, i) => !i || g.at > GRADES[i - 1].at));
});

test("nobody swats, hears or sees you in the opening moments", () => {
  PEOPLE.forEach((p, i) => {
    const w = new World(runAt("grace", i));
    for (let k = 0; k < 80; k++) w.update(1 / 60, { mx: 0, my: 1 });
    assert.equal(w.person.state, "calm", p.id);
  });
});

test("a robot can finish every person on several seeds", () => {
  const report = [];
  PEOPLE.forEach((p, i) => {
    let tries = 0;
    let wins = 0;
    const why = {};
    for (let s = 0; s < 6; s++) {
      let won = false;
      for (let a = 0; a < 12 && !won; a++) {
        const run = runAt(`bot-${s}`, i);
        run.attempt = a;
        const r = playRoom(run);
        tries++;
        why[r.result] = (why[r.result] ?? 0) + 1;
        won = r.result === "done";
      }
      if (won) wins++;
    }
    report.push(`${p.id}: ${wins}/6 in ${tries} tries ${JSON.stringify(why)}`);
    assert.ok(wins >= 4, `${p.id}: only ${wins}/6 seeds finished ${JSON.stringify(why)}`);
  });
  console.log(report.join("\n"));
});

test("escaping means reaching the exit, after biting", () => {
  const w = new World(runAt("exit", 0));
  Object.assign(w.player, { x: w.level.exit.x, y: w.level.exit.y });
  w.update(1 / 60, { mx: 0, my: 0 });
  assert.equal(w.phase, "play", "no leaving hungry");
  assert.ok(dist(w.level.entry.x, w.level.entry.y, w.level.exit.x, w.level.exit.y) > 3);
});

test("the story plays through once, in order, and can be skipped", () => {
  const quiet = new Proxy({}, { get: () => () => {} });
  const fx = { calm: false, flames: 0, clear() {}, flash() {}, ring() {}, burst() {} };
  const said = [];
  const caption = { set textContent(v) { if (v) said.push(v); }, get textContent() { return said.at(-1) ?? ""; } };
  const c = new Cutscene({ ctx: null, w: 900, h: 600, dpr: 1 }, fx, quiet);
  Object.assign(c, { w: 900, h: 600, target: [450, 300] });
  let done = 0;
  c.start(caption, () => done++);
  let time = 0;
  while (c.running && time < 90) {
    c.update(1 / 60);
    time += 1 / 60;
  }
  assert.equal(done, 1);
  assert.ok(time > c.length && time < c.length + 5, `took ${time.toFixed(1)}s`);
  assert.equal(said[0], "Once, there were two.");
  assert.equal(c.pins, PEOPLE.length, "everyone is on the list");
  assert.equal(c.words.length, 4);
  c.start(caption, () => done++);
  c.update(1);
  c.finish();
  c.finish();
  assert.equal(done, 2, "skipping finishes once");
});

test("every room has places to hide from the person", () => {
  for (let s = 0; s < 60; s++) {
    PEOPLE.forEach((p, i) => {
      const l = generateLevel(`hide-${s}`, i, p);
      assert.ok(coverFrom(l, l.spawn).items.size >= 2, `${p.id} seed ${s}: two pieces of cover`);
      for (const wp of l.waypoints) assert.ok(coverFrom(l, wp).items.size >= 1, `${p.id} seed ${s}: cover from every stop`);
      // And you can actually get to them.
      const spots = coverFrom(l, l.spawn).spots;
      assert.ok(spots.some((c) => l.path(l.entry.x, l.entry.y, c.x, c.y, l.walls)), `${p.id} seed ${s}: reachable`);
    });
  }
});

test("hiding drains rage, but the room keeps its angriest multiplier", () => {
  const w = new World(runAt("hide-1", 0));
  w.time = 3;
  w.addRage(70);
  const spot = coverFrom(w.level, w.person).spots[0];
  Object.assign(w.player, { x: spot.x, y: spot.y, vx: 0, vy: 0 });
  w.score("pet", 1, 1);
  const before = w.tally.total(w.person.peakRage);
  for (let i = 0; i < 60 * 10; i++) w.update(1 / 60, { mx: 0, my: 0 });
  assert.ok(w.person.rage < 20, `rage drained to ${w.person.rage.toFixed(0)}`);
  assert.equal(w.person.peakRage, 70 + CHAOS.pet.rage);
  assert.equal(w.result().total, before);
  // In plain sight it does not drain.
  const v = new World(runAt("hide-1", 0));
  v.time = 3;
  v.addRage(70);
  Object.assign(v.player, { x: v.person.x + 1, y: v.person.y + 1 });
  for (let i = 0; i < 60; i++) v.update(1 / 60, { mx: 0, my: 0 });
  assert.ok(v.person.rage >= 70);
});

test("the tutorial: a flight course, then a dummy, start to finish", () => {
  const none = { mx: 0, my: 0 };
  const tut = new Tutorial(false);
  const room = () => {
    const run = Object.assign(new Run("tutorial"), { def: tut.def, practice: true });
    const w = new World(run);
    tut.attach(w);
    tut.entered(w);
    tut.needsRoom = false;
    return w;
  };
  let w = room();
  assert.ok(w.level.course, "the first room is the flight course");
  assert.equal(w.level.course.length, 8);
  const step = (input = none, n = 1) => {
    for (let i = 0; i < n; i++) {
      w.update(1 / 60, input);
      tut.update(w, 1 / 60);
    }
  };
  // Fly the course for real: steer at each ring with the keys a player would press.
  for (let k = 0; k < 60 * 60 && tut.room === "course"; k++) {
    const r = w.level.course[tut.step.rings[0] + tut.ring];
    const dx = r.x - w.player.x;
    const dy = r.y - w.player.y;
    const mx = (dx - dy) * Math.SQRT1_2;
    const my = (dx + dy) * Math.SQRT1_2;
    const d = Math.hypot(mx, my) || 1;
    step({ mx: mx / d, my: my / d });
    if (tut.needsRoom) break;
  }
  assert.ok(tut.needsRoom, "the course is finished by flying");
  assert.ok(w.level.course.slice(0, 4).every((r, i) => (i % 2 ? r.mx === 0 : r.my === 0)), "straight moves first");
  assert.ok(w.level.course.slice(4).every((r) => r.mx !== 0 && r.my !== 0), "then diagonals");
  w = room();
  assert.equal(w.level.themeId, "lab");
  const go = (p) => Object.assign(w.player, { x: p.x, y: p.y, vx: 0, vy: 0, pace: 0 });
  go(tut.near);
  step();
  step(none, 60);
  assert.equal(tut.index, 4, "crept in quietly, then settled");
  go(tut.toggle);
  step({ ...none, act: true });
  assert.ok(tut.toggle.done || tut.index > 4, "switched it");
  assert.ok(w.person.rage >= 60, "they got cross");
  // Keep out of the dummy's sight while it walks about putting the switch back.
  for (let i = 0; i < 60 * 25 && tut.index === 5; i++) {
    if (w.level.sees(w.person.x, w.person.y, w.player.x, w.player.y)) {
      const spot = coverFrom(w.level, w.person).spots[0];
      if (spot) go(spot);
    }
    step();
  }
  assert.equal(tut.index, 6, "hid until calm");
  // Wake the cat, then hover over the mug until it pounces on it.
  go(w.animal);
  step({ ...none, act: true });
  assert.notEqual(w.animal.state, "asleep");
  for (let i = 0; i < 60 * 30 && tut.index === 6; i++) {
    if (w.animal.state !== "crouch" && w.animal.state !== "leap") go({ x: tut.prop.x, y: tut.prop.y });
    step();
  }
  assert.equal(tut.index, 7, "the cat knocked the mug over");
  assert.equal(tut.prop.by, "pet");
  w.time = 99;
  w.hurt("swat");
  assert.equal(w.phase, "play", "no harm done in practice");
  go(skeleton(w.person)[TUTOR.spots[0].joint]);
  step({ ...none, act: true });
  assert.equal(w.phase, "bite");
  for (let i = 0; i < 60 * 30 && w.phase === "bite"; i++) {
    const d = w.dial;
    step({ ...none, act: d.phase === "spin" && d.angle > d.start + d.zone / 2 });
  }
  go(w.level.exit);
  step(none, 2);
  assert.ok(tut.finished);
  assert.equal(w.timeLeft, Infinity);
});

test("flying fast near someone bothers them; creeping does not", () => {
  const near = (slow) => {
    const w = new World(runAt("buzz", 1));
    w.time = 3;
    const p = w.person;
    for (let i = 0; i < 150; i++) {
      // Circle them at close range.
      const a = i / 10;
      Object.assign(w.player, { x: p.x + Math.cos(a) * 1.8, y: p.y + Math.sin(a) * 1.8 });
      w.update(1 / 60, { mx: Math.cos(a), my: Math.sin(a), slow });
    }
    return w.person.susp;
  };
  const loud = near(false);
  const quiet = near(true);
  assert.ok(loud > 50, `loud: ${loud.toFixed(0)}`);
  assert.ok(quiet < loud / 3, `quiet: ${quiet.toFixed(0)}`);
});

test("at full rage they get up and chase; out of sight, they give up and sit back down", () => {
  const w = new World(runAt("rampage", 0));
  w.time = 3;
  const p = w.person;
  const home = { x: p.x, y: p.y };
  Object.assign(w.player, { x: p.x + 2, y: p.y + 2, safe: 99 });
  w.addRage(100);
  w.update(1 / 60, { mx: 0, my: 0 });
  assert.ok(p.rampage, "they are up");
  for (let i = 0; i < 60 * 2; i++) w.update(1 / 60, { mx: 0, my: 0 });
  assert.equal(p.rest, false, "standing");
  assert.ok(dist(p.x, p.y, home.x, home.y) > 0.5, "and coming for you");
  // Duck behind cover and stay there.
  const spot = coverFrom(w.level, p).spots.sort((a, b) => dist(b.x, b.y, p.x, p.y) - dist(a.x, a.y, p.x, p.y))[0];
  w.player.safe = 99;
  for (let i = 0; i < 60 * 12 && (p.rampage || p.returning); i++) {
    Object.assign(w.player, { x: spot.x, y: spot.y, vx: 0, vy: 0 });
    if (w.level.sees(p.x, p.y, spot.x, spot.y)) {
      // They walked round the cover: hop to the far side of them.
      const far = coverFrom(w.level, p).spots[0];
      if (far) Object.assign(spot, far);
    }
    w.update(1 / 60, { mx: 0, my: 0 });
  }
  assert.equal(p.rampage, false, "lost you");
  assert.equal(p.rage, 0, "calmed right down");
  assert.equal(p.peakRage, 100, "but the room keeps the fury");
  assert.equal(p.returning, false);
  assert.equal(p.rest, true, "back in the chair");
  assert.ok(dist(p.x, p.y, home.x, home.y) < 0.01);
});

test("furniture follows the house rules", () => {
  for (let s = 0; s < 60; s++) {
    PEOPLE.forEach((p, i) => {
      const l = generateLevel(`rules-${s}`, i, p);
      const tvs = l.items.filter((it) => it.kind === "tv");
      assert.ok(tvs.length <= 1, "one TV at most");
      if (l.theme.tv) assert.equal(tvs.length, 1, "the sitting room has one");
      if (l.theme.tv) assert.equal(l.items.filter((it) => it.kind === "sofa").length, 1, "and a sofa facing it");
      for (const it of l.items) {
        const f = FURNITURE[it.kind];
        if (!f) continue;
        if (f.wall) assert.ok(it.x0 === 0 || it.y0 === 0, `${it.kind} stands against a wall`);
        if (f.max) assert.ok(l.items.filter((x) => x.kind === it.kind).length <= f.max, `${it.kind}: at most ${f.max}`);
        if (it.kind === "sofa") {
          const tv = it.faces;
          assert.ok(tv, "a sofa only comes with a TV");
          // It sits in front of the TV, facing back towards it.
          const ahead = tv.wall === "n" ? it.y0 >= tv.y1 && it.x0 < tv.x1 && it.x1 > tv.x0 : it.x0 >= tv.x1 && it.y0 < tv.y1 && it.y1 > tv.y0;
          assert.ok(ahead && it.flip && it.swap === (tv.wall === "w"));
        }
      }
      for (const pr of l.props) {
        if (["pot", "lamp"].includes(pr.kind)) assert.ok(l.beside(Math.floor(pr.x), Math.floor(pr.y)), `${pr.kind} by a wall or furniture`);
      }
    });
  }
});

test("every room has a switch to flick, and they get up to switch it back", () => {
  for (let s = 0; s < 40; s++) {
    PEOPLE.forEach((p, i) => {
      const l = generateLevel(`switch-${s}`, i, p);
      assert.equal(l.tasks.filter((t) => t.prop && PROPS[t.prop.kind].toggle).length, 1, `${p.id}: one switch on the list`);
      for (const tv of l.items.filter((it) => it.kind === "tv")) assert.ok(l.props.some((pr) => pr.tv === tv), "every TV can be switched");
      if (!l.theme.outdoor) assert.ok(l.props.some((pr) => pr.kind === "lamp"), `${p.id}: a lamp to see by`);
      assert.equal(l.light, l.theme.outdoor ? "sunset" : "night");
      assert.equal(l.tasks.length, 3);
      assert.ok(!l.props.some((pr) => pr.kind === "bin"), "no bins");
      if (l.theme.animal) assert.ok(l.animal && l.tasks.some((t) => t.type === "wake"), `${p.id}: an animal to wake`);
    });
  }
  const w = new World(runAt("switch-1", 0));
  w.time = 3;
  const sw = w.level.tasks.find((t) => t.prop && PROPS[t.prop.kind].toggle).prop;
  Object.assign(w.player, { x: sw.x, y: sw.y, vx: 0, vy: 0 });
  w.act();
  assert.ok(sw.done, "switched");
  assert.equal(w.tally.lines.nuisance.count, 1);
  const home = { x: w.person.x, y: w.person.y };
  // Get well out of the way and wait.
  Object.assign(w.player, { x: w.level.entry.x, y: w.level.entry.y });
  let stood = false;
  for (let i = 0; i < 60 * 25 && sw.done; i++) {
    w.update(1 / 60, { mx: 0, my: 0 });
    if (!w.person.rest) stood = true;
  }
  assert.ok(stood, "they got up");
  assert.equal(sw.done, false, "and switched it back");
  for (let i = 0; i < 60 * 15 && !w.person.rest; i++) w.update(1 / 60, { mx: 0, my: 0 });
  assert.ok(w.person.rest && dist(w.person.x, w.person.y, home.x, home.y) < 0.01, "then sat back down");
  // Switching it again scores, but less.
  Object.assign(w.player, { x: sw.x, y: sw.y });
  w.act();
  assert.equal(w.tally.lines.flick.count, 1);
});

test("the animal sleeps until woken, then hunts; later rooms pounce sooner", () => {
  const w = new World(runAt("pet-2", 0));
  const a = w.animal;
  assert.equal(a.state, "asleep");
  w.time = 3;
  Object.assign(w.player, { x: a.x + 0.5, y: a.y, vx: 0, vy: 0, safe: 0 });
  w.act();
  assert.notEqual(a.state, "asleep");
  assert.ok(w.level.tasks.find((t) => t.type === "wake").done);
  // Hover in front of it and let it come.
  let crouched = false;
  for (let i = 0; i < 60 * 8 && w.phase === "play"; i++) {
    // Hang about in front of it, then freeze once it crouches.
    if (!crouched) Object.assign(w.player, { x: a.x + 0.8, y: a.y + 0.2, vx: 0, vy: 0 });
    w.update(1 / 60, { mx: 0, my: 0 });
    if (a.state === "crouch") crouched = true;
  }
  assert.ok(crouched, "it lined up a pounce");
  assert.equal(w.phase, "hurt");
  assert.equal(w.cause, "pounce");
  const old = new World(runAt("pet-2", 0)).animal;
  const young = new World(runAt("pet-2", 7)).animal;
  assert.equal(old.age, "old");
  assert.equal(young.speed, old.speed, "every pet is quick");
  assert.ok(old.windup > young.windup * 3, "but early ones take far longer to pounce");
});

test("every TV can be switched on, wherever it is", () => {
  let checked = 0;
  for (let s = 0; s < 30; s++) {
    const w = new World(runAt(`tv-${s}`, 0));
    const pr = w.level.props.find((p) => p.kind === "tv");
    assert.ok(pr, "the sitting room's TV has a switch");
    w.time = 3;
    Object.assign(w.player, { x: pr.x, y: pr.y });
    assert.equal(w.propInReach(), pr);
    w.act();
    assert.ok(pr.done, `seed ${s}: the TV came on`);
    assert.ok(w.level.effects.loud);
    checked++;
  }
  assert.equal(checked, 30);
});

test("light is traced from lamps, and furniture throws shadows", () => {
  let shadowed = 0;
  for (let s = 0; s < 20; s++) {
    const w = new World(runAt(`light-${s}`, 0));
    const lamp = w.level.props.find((p) => p.kind === "lamp");
    const shapes = lightShapes(w);
    assert.ok(lightAt(shapes, lamp.x + 0.6, lamp.y + 0.6) || lightAt(shapes, lamp.x - 0.6, lamp.y - 0.6), "lit beside the lamp");
    assert.equal(lightAt(shapes, lamp.x + 9, lamp.y + 9), null, "dark far away");
    // Somewhere within reach of the lamp but behind something solid stays dark.
    for (const it of w.level.items.filter((i) => i.h >= 0.35 && i.prims.length)) {
      const cx = (it.x0 + it.x1) / 2;
      const cy = (it.y0 + it.y1) / 2;
      const d = Math.hypot(cx - lamp.x, cy - lamp.y);
      if (d < 0.8 || d > 1.8) continue;
      const bx = cx + ((cx - lamp.x) / d) * 1.1;
      const by = cy + ((cy - lamp.y) / d) * 1.1;
      if (bx < 0 || by < 0 || bx > w.level.w || by > w.level.h) continue;
      if (!lightAt(shapes, bx, by)) shadowed++;
    }
    // Lit and unlit things are coloured differently.
    assert.notEqual(tinter("night", shapes, lamp.x + 0.3, lamp.y)("#808080"), tinter("night", shapes, lamp.x + 9, lamp.y + 9)("#808080"));
  }
  assert.ok(shadowed > 0, "something cast a shadow");
});

const switchesIn = (w) => w.level.props.filter((pr) => PROPS[pr.kind].toggle);

test("switched things go on a list and are put right in order", () => {
  // A sitting room has at least a TV and a lamp.
  const w = new World(runAt("chores-1", 0));
  w.time = 3;
  const [first, second] = switchesIn(w);
  for (const pr of [first, second]) {
    Object.assign(w.player, { x: pr.x, y: pr.y });
    w.act();
  }
  assert.deepEqual(w.person.chores, [first, second]);
  Object.assign(w.player, { x: w.level.entry.x, y: w.level.entry.y });
  let order = [];
  for (let i = 0; i < 60 * 40 && w.person.chores.length + (w.person.returning ? 1 : 0); i++) {
    const before = [first.done, second.done];
    w.update(1 / 60, { mx: 0, my: 0 });
    if (before[0] && !first.done) order.push("first");
    if (before[1] && !second.done) order.push("second");
  }
  assert.deepEqual(order, ["first", "second"]);
});

test("each switch winds them up more than the last", () => {
  const w = new World(runAt("chores-2", 0));
  w.time = 3;
  const [sw] = switchesIn(w);
  const gains = [];
  for (let n = 0; n < 3; n++) {
    const before = w.person.rage;
    Object.assign(w.player, { x: sw.x, y: sw.y });
    w.act();
    gains.push(w.person.rage - before);
    // Let them put it back before the next go.
    Object.assign(w.player, { x: w.level.entry.x, y: w.level.entry.y });
    for (let i = 0; i < 60 * 30 && sw.done; i++) w.update(1 / 60, { mx: 0, my: 0 });
  }
  assert.ok(gains[1] > gains[0] && gains[2] > gains[1], `gains ${gains.join(", ")}`);
});

test("they get up and sit down from the front of the seat", () => {
  for (let s = 0; s < 10; s++) {
    const w = new World(runAt(`front-${s}`, 0));
    const h = w.person.home;
    const spot = w.frontOf(h);
    const ahead = (spot.x - h.x) * Math.cos(h.angle) + (spot.y - h.y) * Math.sin(h.angle);
    assert.ok(ahead > 0.4, `seed ${s}: in front of the chair (${ahead.toFixed(2)})`);
  }
});

test("pestering them on an errand never leaves them frozen", () => {
  for (const level of [0, 2, 4, 7]) {
    for (let s = 0; s < 5; s++) {
      const w = new World(runAt(`errand-${s}`, level));
      w.time = 3;
      w.hurt = () => {};
      const sw = switchesIn(w)[0];
      Object.assign(w.player, { x: sw.x, y: sw.y });
      w.act();
      let still = 0;
      let worst = 0;
      let last = { x: w.person.x, y: w.person.y };
      for (let i = 0; i < 60 * 30; i++) {
        const p = w.person;
        const a = i / 120;
        Object.assign(w.player, { x: Math.max(0.5, Math.min(w.level.w - 0.5, p.x + Math.cos(a) * 2.5)), y: Math.max(0.5, Math.min(w.level.h - 0.5, p.y + Math.sin(a) * 2.5)), vx: 0, vy: 0 });
        w.update(1 / 60, { mx: Math.cos(a) * 0.3, my: Math.sin(a) * 0.3, slow: true });
        const moved = dist(p.x, p.y, last.x, last.y) > 0.002;
        last = { x: p.x, y: p.y };
        const pausing = p.fixing && (p.fixing.wait > 0 || (p.fixing.t ?? 0) > 0);
        if ((p.fixing || p.returning) && !moved && !pausing && !p.rise && !p.sitting && p.swat.phase === "idle") worst = Math.max(worst, (still += 1 / 60));
        else still = 0;
      }
      assert.ok(worst < 0.6, `${PEOPLE[level].id} seed ${s}: stood frozen for ${worst.toFixed(1)}s`);
    }
  }
});

test("swats start slow and get quicker room by room", () => {
  for (let i = 1; i < PEOPLE.length; i++) assert.ok(PEOPLE[i].windup < PEOPLE[i - 1].windup, PEOPLE[i].id);
  assert.ok(PEOPLE[0].windup >= 0.9);
});

test("furniture takes knocks, then gives way, and what was on it falls and smashes", () => {
  let tried = 0;
  for (let s = 0; s < 30 && tried < 6; s++) {
    const w = new World(runAt(`wreck-${s}`, s % PEOPLE.length));
    const it = w.level.items.find((i) => i.hp > 1 && w.level.props.some((p) => p.z > 0.05 && PROPS[p.kind].knock && p.x > i.x0 && p.x < i.x1 && p.y > i.y0 && p.y < i.y1));
    if (!it) continue;
    tried++;
    const on = w.level.props.filter((p) => p.z > 0.05 && p.x > it.x0 && p.x < it.x1 && p.y > it.y0 && p.y < it.y1);
    const knocks = it.hp;
    const h = it.h;
    const x = (it.x0 + it.x1) / 2;
    const y = (it.y0 + it.y1) / 2;
    w.hitFurniture(x, y, "person");
    assert.equal(it.broken, undefined, "one knock only chips it");
    assert.ok(w.events.some((e) => e.type === "chip"));
    for (let k = 1; k < knocks; k++) w.hitFurniture(x, y, "person");
    assert.equal(it.broken, true);
    assert.ok(it.h < h, "a wreck is lower");
    assert.equal(w.tally.lines.wreck.count, 1);
    assert.ok(on.every((p) => p.fall), "things on top fall");
    for (let t = 0; t < 40; t++) w.update(0.02, { x: 0, y: 0 });
    for (const p of on) {
      assert.equal(p.fall, null);
      if (PROPS[p.kind].knock) assert.equal(p.done, true, p.kind);
    }
    assert.equal(w.hitFurniture(x, y, "person")?.broken ? "again" : null, null, "a wreck takes no more knocks");
  }
  assert.ok(tried >= 3, "found furniture with things on it");
});

test("a pet landing on a table knocks it about", () => {
  const w = new World(runAt("pet-table", 1));
  const it = w.level.items.find((i) => i.hp > 0);
  assert.ok(it);
  const before = it.hp;
  const a = w.animal ?? {};
  Object.assign(a, { state: "leap", t: 1, from: { x: it.x0 - 1, y: it.y0 }, target: { x: (it.x0 + it.x1) / 2, y: (it.y0 + it.y1) / 2 }, x: it.x0, y: it.y0, z: 0 });
  if (w.animal) {
    w.player.safe = 9;
    updateAnimal(w.animal, w, 0.02);
    assert.equal(it.hp, before - 1);
  }
});
