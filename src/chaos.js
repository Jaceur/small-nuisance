// What chaos is worth, how angry it makes people, and how a room is graded.
//
// Points are counted per room and only kept if you get out. The person's rage multiplies
// the whole room, but an angrier person is also sharper and faster.

import { PROPS } from "./furniture.js";

/** pts: points. rage: how much it adds to the 0-100 rage meter. cap: most times it counts per room. */
export const CHAOS = {
  pet: { label: "The pet knocked over", pts: 100, rage: 8 },
  own: { label: "They smashed their own things", pts: 200, rage: 14, cap: 3 },
  barge: { label: "Knocked over in a temper", pts: 100, rage: 8 },
  wreck: { label: "Furniture wrecked", pts: 300, rage: 18, cap: 2 },
  nuisance: { label: "Nuisances", pts: 150, rage: 12 },
  flick: { label: "Switched it again", pts: 60, rage: 8, cap: 3 },
  list: { label: "Whole list", pts: 400, rage: 0 },
  chain: { label: "Chains", pts: 40, rage: 2, cap: 12 },
  dodge: { label: "Swats dodged", pts: 75, rage: 6, cap: 6 },
  outburst: { label: "Outbursts", pts: 200, rage: 18, cap: 3 },
  hit: { label: "Good bites", pts: 100, rage: 0 },
  perfect: { label: "Perfect bites", pts: 200, rage: 0 },
  cheek: { label: "Cheeky spot", pts: 150, rage: 5 },
  bitten: { label: "Got away with it", pts: 200, rage: 0 },
};

/** A missed bite stings: this much rage each time. Miss with the meter full and you are swatted off. */
export const MISS_RAGE = 25;
/** Rage drained per second once you have been out of their sight for HIDE_DELAY seconds. */
export const RAGE_COOL = 9;
export const HIDE_DELAY = 0.5;

/** Flying faster than this share of top speed is loud. Holding Shift keeps you under it. */
export const QUIET_PACE = 0.55;
/** Within this many tiles, loud flying bothers people whether or not they can see you. */
export const BUZZ_RANGE = 3.2;
export const BUZZ_RATE = 42;
/** At full rage they get up and chase you. Out of their sight this long, and they give up. */
export const LOSE_TIME = 1.5;

/**
 * Switching their things annoys them more each time: a base amount, more for every time that
 * same thing has been switched before, and more for every job already waiting on their list.
 */
export const SWITCH_RAGE = { base: 4, again: 6, backlog: 5, getUp: 6 };

/** Rage for each hard knock their furniture takes before it gives way. */
export const CHIP_RAGE = 3;

/** Seconds between one bit of chaos and the next that still count as a chain. */
export const CHAIN_TIME = 5;

/** The big gust. penalty: points lost if you have bitten. endsRun: what happens if you have not. */
export const GUST = { penalty: 250, endsRun: true, warnAt: 15 };

export const TIERS = [
  { at: 0, name: "Unbothered", mult: 1 },
  { at: 20, name: "Miffed", mult: 1.25 },
  { at: 40, name: "Cross", mult: 1.5 },
  { at: 65, name: "Fuming", mult: 2 },
  { at: 90, name: "Apoplectic", mult: 3 },
];

/** Share of the most a room could possibly be worth. */
export const GRADES = [
  { at: 0, letter: "E", name: "Barely a tickle" },
  { at: 0.08, letter: "D", name: "Mildly itchy" },
  { at: 0.18, letter: "C", name: "Properly annoying" },
  { at: 0.3, letter: "B", name: "Insufferable" },
  { at: 0.45, letter: "A", name: "Unbearable" },
  { at: 0.6, letter: "S", name: "A plague" },
  { at: 0.8, letter: "S+", name: "Biblical" },
];

export function tierFor(rage) {
  let i = 0;
  while (i + 1 < TIERS.length && rage >= TIERS[i + 1].at) i++;
  return { ...TIERS[i], index: i };
}

export function gradeFor(share) {
  let i = 0;
  while (i + 1 < GRADES.length && share >= GRADES[i + 1].at) i++;
  return { ...GRADES[i], index: i };
}

const round5 = (n) => Math.round(n / 5) * 5;

/** The most a room could ever be worth: everything broken, every cap reached, all bites perfect, top rage. */
export function roomMax(level, def) {
  // Each breakable thing goes over once: best of all when the person does it themselves (up to the cap),
  // otherwise by the pet or the person in a temper.
  const breakable = level.props.filter((p) => PROPS[p.kind].knock).length;
  const own = Math.min(CHAOS.own.cap, breakable);
  const wrecks = Math.min(CHAOS.wreck.cap, level.items.filter((i) => i.hp > 0).length);
  const points =
    wrecks * CHAOS.wreck.pts +
    own * CHAOS.own.pts +
    (breakable - own) * CHAOS.pet.pts +
    level.tasks.length * CHAOS.nuisance.pts +
    (level.props.some((p) => p.tv || p.kind === "lamp" || p.kind === "radio") ? CHAOS.flick.cap * CHAOS.flick.pts : 0) +
    CHAOS.list.pts +
    CHAOS.chain.cap * CHAOS.chain.pts +
    CHAOS.dodge.cap * CHAOS.dodge.pts +
    CHAOS.outburst.cap * CHAOS.outburst.pts +
    def.hits * CHAOS.perfect.pts +
    (def.spots.some((s) => s.cheeky) ? CHAOS.cheek.pts : 0) +
    CHAOS.bitten.pts;
  return round5(points * TIERS.at(-1).mult);
}

export class Tally {
  constructor() {
    this.points = 0;
    this.lines = {}; // kind -> { count, pts }
  }
  /** Returns the points and rage earned, or null if this kind has been milked dry. */
  add(kind) {
    const c = CHAOS[kind];
    const line = (this.lines[kind] ??= { count: 0, pts: 0 });
    if (c.cap && line.count >= c.cap) return null;
    line.count++;
    line.pts += c.pts;
    this.points += c.pts;
    return { pts: c.pts, rage: c.rage };
  }
  total(rage) {
    return round5(this.points * tierFor(rage).mult);
  }
}
