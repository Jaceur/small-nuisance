// A patient robot mosquito. It proves every room can be finished, and gives a rough feel for difficulty.
import { World } from "../src/world.js";
import { skeleton } from "../src/body.js";
import { dist } from "../src/level.js";

const idle = () => ({ mx: 0, my: 0, slow: false, act: false });

/** Floor direction to the screen direction the controls use. */
function steer(input, dx, dy) {
  const d = Math.hypot(dx, dy) || 1;
  const wx = dx / d;
  const wy = dy / d;
  input.mx = (wx - wy) * Math.SQRT1_2;
  input.my = (wx + wy) * Math.SQRT1_2;
}

function goTo(w, input, goal) {
  const pl = w.player;
  const path = w.level.path(pl.x, pl.y, goal.x, goal.y, w.level.walls) ?? [];
  // Aim for the next tile centre, or straight there at the end.
  const next = path.length > 1 ? path[0] : goal;
  steer(input, next.x - pl.x, next.y - pl.y);
}

/** Plays one attempt at a room. Returns "done", or why it failed. */
export function playRoom(run, { maxTime = 150, error = 0, rng = null, onTick } = {}) {
  const w = new World(run);
  const dt = 1 / 60;
  let resting = false;
  let aimed = -1;
  let late = 0;
  while (w.time < maxTime) {
    const input = idle();
    const p = w.person;
    const pl = w.player;
    if (w.phase === "bite") {
      const d = w.dial;
      if (d.phase === "spin") {
        // Aim for the middle of the zone, early or late by a human sort of amount (seconds).
        if (aimed !== d.done) {
          aimed = d.done;
          late = error ? error * Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next()) : 0;
        }
        if (d.angle >= d.start + d.zone * 0.5 + (late * 360) / d.period) input.act = true;
      }
    } else if (w.phase === "escape") {
      goTo(w, input, w.level.exit);
      const sw = p.swat;
      if (sw.phase === "windup" && dist(pl.x, pl.y, sw.x, sw.y) < sw.r * 1.1 && sw.t > sw.length * 0.25) {
        steer(input, pl.x - p.x, pl.y - p.y);
      }
    } else if (w.phase === "play") {
      const breathing = w.hazards.some((h) => h.power && dist(h.x, h.y, pl.x, pl.y) < h.r * 1.2);
      if (p.state === "hunt") {
        goTo(w, input, w.level.entry);
        if (dist(pl.x, pl.y, w.level.entry.x, w.level.entry.y) < 0.6) Object.assign(input, idle());
        const sw = p.swat;
        if (sw.phase === "windup" && dist(pl.x, pl.y, sw.x, sw.y) < sw.r * 1.15) steer(input, pl.x - p.x, pl.y - p.y);
      } else if (breathing) {
        const h = w.hazards.find((z) => z.power && dist(z.x, z.y, pl.x, pl.y) < z.r * 1.2);
        steer(input, pl.x - h.x, pl.y - h.y);
      } else {
        if (p.susp > 45) resting = true;
        if (p.susp < 12) resting = false;
        const joints = skeleton(p);
        const spots = w.def.spots.filter((s) => !s.when || s.when(p));
        if (w.spotInReach() && p.state !== "hunt") input.act = true;
        else if (!resting && spots.length) {
          const t = spots
            .map((s) => joints[s.joint])
            .sort((a, b) => dist(a.x, a.y, pl.x, pl.y) - dist(b.x, b.y, pl.x, pl.y))[0];
          const net = w.level.net;
          let goal = t;
          if (net && !net.torn && dist(pl.x, pl.y, net.x, net.y) > net.r) {
            const a = net.holes[0];
            const here = Math.atan2(pl.y - net.y, pl.x - net.x);
            const off = Math.abs(Math.atan2(Math.sin(a - here), Math.cos(a - here)));
            if (off > 0.12) {
              const spot = { x: net.x + Math.cos(a) * (net.r + 0.5), y: net.y + Math.sin(a) * (net.r + 0.5) };
              // Circle round outside the net rather than through it.
              if (dist(pl.x, pl.y, net.x, net.y) < net.r + 1.2 && off > 0.4) {
                const dir = Math.sin(a - here) > 0 ? 1 : -1;
                const b = here + dir * 0.4;
                goal = { x: net.x + Math.cos(b) * (net.r + 0.7), y: net.y + Math.sin(b) * (net.r + 0.7) };
                steer(input, goal.x - pl.x, goal.y - pl.y);
                goal = null;
              } else goal = spot;
            } else goal = { x: net.x, y: net.y };
          }
          if (goal) goTo(w, input, goal);
          input.slow = dist(p.x, p.y, pl.x, pl.y) < 5;
        }
      }
    }
    w.update(dt, input);
    w.events.length = 0;
    onTick?.(w);
    if (w.phase === "blown") return { result: w.person.bitten ? "late" : "wind", time: w.time, world: w };
    if (w.phase === "done") return { result: "done", time: w.time, world: w };
    if (w.phase === "hurt") return { result: w.cause, time: w.time, world: w };
  }
  return { result: "timeout", time: w.time, world: w };
}
