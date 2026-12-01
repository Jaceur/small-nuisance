import { test } from "node:test";
import assert from "node:assert/strict";
import { Rng, cleanSeed, randomSeed } from "../src/rng.js";
import { Run, MAX_HP } from "../src/run.js";
import { CHAOS, GRADES, GUST, Tally, gradeFor, roomMax, tierFor } from "../src/chaos.js";
import { PEOPLE } from "../src/people.js";
import { generateLevel, dist } from "../src/level.js";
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

test("knocking things over scores, enrages and wakes people", () => {
  const w = new World(runAt("itchy-pond-7", 0));
  const pr = w.level.props.find((p) => p.clutter);
  w.time = 2;
  Object.assign(w.player, { x: pr.x, y: pr.y });
  assert.equal(w.propInReach(), pr);
  w.act();
  assert.equal(pr.done, true);
  assert.equal(w.tally.points, CHAOS.breakage.pts);
  assert.equal(w.person.rage, CHAOS.breakage.rage);
  w.update(1 / 60, { mx: 0, my: 0 });
  assert.equal(w.person.nap, false);
  w.act();
  assert.equal(w.tally.points, CHAOS.breakage.pts, "only once");
});

test("a missed swat breaks what it lands on, and that is their fault", () => {
  const w = new World(runAt("itchy-pond-7", 0));
  const pr = w.level.props.find((p) => p.clutter);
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
  assert.equal(w.tally.lines.breakage, undefined);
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
  w.score("breakage", 1, 1);
  assert.equal(w.tally.points, CHAOS.breakage.pts);
  w.score("breakage", 1, 1);
  assert.equal(w.tally.points, 2 * CHAOS.breakage.pts + CHAOS.chain.pts);
  for (let i = 0; i < 60; i++) w.score("breakage", 1, 1);
  assert.equal(w.tally.lines.chain.count, CHAOS.chain.cap);
});

test("no room can beat its maximum, and doing everything reaches it", () => {
  PEOPLE.forEach((p, i) => {
    const w = new World(runAt("max", i));
    assert.equal(w.max, roomMax(w.level, p));
    // The best possible room: they smash listed things first, then you break the rest.
    const listed = w.level.props.filter((x) => !x.clutter);
    const clutter = w.level.props.filter((x) => x.clutter);
    for (const pr of [...listed, ...clutter]) w.useProp(pr, (w.tally.lines.own?.count ?? 0) < CHAOS.own.cap);
    for (const task of w.level.tasks) w.completeTask(task);
    for (let k = 0; k < 9; k++) {
      w.score("outburst", 1, 1);
      w.score("dodge", 1, 1);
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
