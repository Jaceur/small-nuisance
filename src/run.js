// The state of one run: where you are, what is left of you, and how much trouble you have been.

export const MAX_HP = 3;

export class Run {
  constructor(seed) {
    this.seed = seed;
    this.level = 0;
    this.attempt = 0;
    this.hp = MAX_HP;
    this.score = 0;
    this.rooms = []; // one per person bitten
    this.stats = { time: 0, perfects: 0, nuisances: 0, misses: 0, swats: 0, broken: 0, outbursts: 0 };
  }
  heal(n) {
    const before = this.hp;
    this.hp = Math.min(MAX_HP, this.hp + n);
    return this.hp - before;
  }
  /** Keeps a finished room's score. Finishing the whole list also mends you a little. */
  bank(world) {
    const room = world.result();
    this.rooms.push(room);
    this.score += room.total;
    this.stats.nuisances += room.nuisances;
    for (const kind of ["pet", "own", "barge"]) this.stats.broken += room.lines[kind]?.count ?? 0;
    this.stats.outbursts += room.lines.outburst?.count ?? 0;
    room.healed = room.allDone ? this.heal(1) : 0;
    return room;
  }
}
