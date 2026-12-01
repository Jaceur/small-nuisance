// Prints how often a robot with human-like timing gets through each person in one attempt.
// Run with: node test/difficulty.js
import { PEOPLE } from "../src/people.js";
import { Rng } from "../src/rng.js";
import { Run } from "../src/run.js";
import { playRoom } from "./bot.js";

const rooms = 40;
for (const error of [0.035, 0.055]) {
  console.log(`Timing error ${error * 1000} ms`);
  PEOPLE.forEach((p, level) => {
    const why = {};
    let time = 0;
    for (let s = 0; s < rooms; s++) {
      const run = Object.assign(new Run(`d-${s}`), { level });
      const r = playRoom(run, { error, rng: new Rng(`${s}:${level}`) });
      why[r.result] = (why[r.result] ?? 0) + 1;
      time += r.time;
    }
    console.log(`  ${p.id.padEnd(13)} ${String(Math.round(((why.done ?? 0) / rooms) * 100)).padStart(3)}% ${(time / rooms).toFixed(0)}s ${JSON.stringify(why)}`);
  });
}
