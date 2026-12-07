// How to play: two rooms in a test lab, no clock and no health to lose.
// Room one is a flight course. Room two has a crash test dummy to practise on.
import { PEOPLE } from "./people.js";
import { skeleton } from "./body.js";
import { dist } from "./level.js";
import { QUIET_PACE } from "./chaos.js";
import { PROPS } from "./furniture.js";

const napper = PEOPLE[0];

/** A crash test dummy: yellow, bald, and target marks on the head. */
const DUMMY_LOOK = { skin: "#f0c43a", top: "#e3b42a", legs: "#d6a525", hair: "#f0c43a", hairStyle: "none", shoes: "#33333b", decal: true };

/** Stands in the corner of the flight course, noticing nothing. */
export const COURSE_DUMMY = {
  ...napper, id: "course", name: "Flight course", course: true, inert: true, theme: "lab", time: Infinity,
  look: DUMMY_LOOK, spots: [], hits: 1,
  tick(p) {
    p.pose = "stand";
    p.sight = 0;
    p.look = p.angle + Math.sin(p.t * 0.4) * 0.3;
  },
};

/** Sits in an armchair, wide awake, not very observant, and never dozes off. */
export const TUTOR = {
  ...napper,
  id: "tutor", name: "The Dummy", time: Infinity, theme: "lab",
  intro: "Has kindly agreed to be bitten. For science.",
  hint: "",
  hits: 2, period: 2, zone: 72, perfect: 18,
  hear: 0.3, see: 0.4, fov: 110, range: 5, windup: 0.85,
  look: DUMMY_LOOK,
  lines: {
    ...napper.lines,
    curious: ["Hm?", "Was that you?"],
    hunt: ["Hey!", "Not so close!"],
    lost: ["Carry on.", "Where did it go?"],
    bitten: ["Ow. Fair enough.", "That's the bite, then."],
    slap: "Sorry! Reflex.",
  },
  tick(p) {
    p.nap = false;
    p.pose = "sit";
    p.look = p.angle + Math.sin(p.t * 0.5) * 0.7;
  },
};

const NAMES = { mug: "mug", frame: "photo", cactus: "cactus", tower: "stack of plates", jar: "jar", pot: "pot plant", cone: "cone", gnome: "gnome", can: "watering can" };

const keys = (...k) => k.map((x) => `<kbd>${x}</kbd>`).join("");
const KEY = { "1,0": ["D", "→"], "-1,0": ["A", "←"], "0,-1": ["W", "↑"], "0,1": ["S", "↓"] };
const WORD = { "1,0": "right", "-1,0": "left", "0,-1": "up", "0,1": "down" };

export class Tutorial {
  constructor(touch) {
    this.touch = touch;
    this.index = 0;
    this.ring = 0; // within a ring step
    this.t = 0;
    this.still = 0;
    this.nudge = "";
    this.needsRoom = false;
  }

  /** Which room the current step happens in, and the person in it. */
  get room() {
    return this.step?.room ?? "practice";
  }
  get def() {
    return this.room === "course" ? COURSE_DUMMY : TUTOR;
  }

  /** Called whenever a room is (re)built, to place this room's targets. */
  attach(world) {
    const L = world.level;
    if (L.course) {
      this.rings = L.course;
      return;
    }
    const sp = L.spawn;
    const open = [];
    for (let ty = 0; ty < L.h; ty++) {
      for (let tx = 0; tx < L.w; tx++) {
        if (!L.walls[ty * L.w + tx] && !L.blocked[ty * L.w + tx]) open.push({ x: tx + 0.5, y: ty + 0.5 });
      }
    }
    // A ring right beside the dummy, inside buzzing range, to creep into.
    this.near = open
      .filter((p) => L.sees(sp.x, sp.y, p.x, p.y))
      .sort((a, b) => Math.abs(dist(a.x, a.y, sp.x, sp.y) - 2) - Math.abs(dist(b.x, b.y, sp.x, sp.y) - 2))[0];
    this.toggle = L.props.find((p) => !p.clutter && PROPS[p.kind].toggle);
    // Something breakable the cat can easily get to.
    const cat = L.animal ?? L.entry;
    this.prop = L.props
      .filter((p) => p.clutter && PROPS[p.kind].knock)
      .sort((a, b) => dist(a.x, a.y, cat.x, cat.y) - dist(b.x, b.y, cat.x, cat.y))[0];
    this.propName = NAMES[this.prop.kind] ?? "thing";
  }

  ringStep(title, from) {
    const t = this.touch;
    return {
      room: "course", rings: [from, from + 4],
      text: () => {
        const r = this.rings[from + this.ring];
        const dir = `${r.mx},${r.my}`;
        let how;
        if (WORD[dir]) {
          how = t ? `Drag ${WORD[dir]}.` : `Hold ${keys(KEY[dir][0])} or ${keys(KEY[dir][1])}.`;
        } else {
          const a = `${r.mx},0`;
          const b = `0,${r.my}`;
          how = t ? `Drag ${WORD[b]} and ${WORD[a]} at once.` : `Hold ${keys(KEY[b][0])} and ${keys(KEY[a][0])} together.`;
        }
        return `${title}: ring ${this.ring + 1} of 4. Fly ${WORD[dir] ?? `${WORD[`0,${r.my}`]} and ${WORD[`${r.mx},0`]}`}. ${how}`;
      },
      target: () => ({ ...this.rings[from + this.ring], z: 1.2, ring: true, hoop: true }),
      done: (w) => {
        const r = this.rings[from + this.ring];
        if (dist(w.player.x, w.player.y, r.x, r.y) < 0.65) {
          this.ring++;
          this.pinged = true;
        }
        if (this.ring >= 4) {
          this.ring = 0;
          return true;
        }
        return false;
      },
    };
  }

  get steps() {
    const t = this.touch;
    return [
      this.ringStep("Straight lines", 0),
      this.ringStep("Diagonals", 4),
      {
        room: "practice",
        text: t
          ? "Meet the dummy. Up close, flying fast is loud and bothers people. A small drag is slow and quiet: creep into the ring beside it."
          : `Meet the dummy. Up close, flying fast is loud and bothers people. Hold ${keys("Shift")} to fly slowly and quietly, and creep into the ring beside it.`,
        target: () => ({ ...this.near, ring: true }),
        done: (w) => {
          const there = dist(w.player.x, w.player.y, this.near.x, this.near.y) < 0.7;
          if (w.buzzing) this.nudge = "Too loud! Slow down near people.";
          else if (there) this.nudge = "";
          return there && w.player.pace <= QUIET_PACE;
        },
      },
      {
        room: "practice",
        text: "Now let go of everything. Keep still and you settle: silent, and very hard to spot.",
        done: (w) => (this.still = w.player.perched ? this.still + w.dt : 0) > 0.6,
      },
      {
        room: "practice",
        text: () => {
          const what = this.toggle.kind === "lamp" ? "light" : this.toggle.kind;
          return t
            ? `You're too small to push things, but you can work switches. Fly to the marked ${what} and tap Switch. Watch them get up to put it back.`
            : `You're too small to push things, but you can work switches. Fly to the marked ${what} and press ${keys("Space")}. Watch them get up to put it back.`;
        },
        target: () => ({ x: this.toggle.x, y: this.toggle.y, z: this.toggle.z + 0.8 }),
        done: () => this.toggle.done,
      },
      {
        room: "practice",
        text: "Switching things makes them cross. Rage is the bar at the bottom left. At full rage they get up and chase you. Get out of their sight, behind something tall, and let it drain.",
        enter: (w) => {
          w.addRage(Math.max(0, 60 - w.person.rage));
          w.say(w.person, ["Who did that?!"]);
          w.person.distract = { x: this.prop.x, y: this.prop.y, t: 4 };
        },
        hides: true,
        done: (w) => w.person.rage < 12 && !w.person.rampage,
      },
      {
        room: "practice",
        text: (w) => {
          const asleep = w.animal?.state === "asleep";
          return asleep
            ? `There's a sleeping cat. Fly to it and ${t ? "tap Wake" : `press ${keys("Space")}`}. When it pounces, it knocks over whatever it lands on.`
            : `Now hover right over the marked ${this.propName} and let the cat pounce at you. It lands on it, and over it goes. (It can't hurt you here.)`;
        },
        target: (w) => (w.animal?.state === "asleep" ? { x: w.animal.x, y: w.animal.y, z: 0.7 } : { x: this.prop.x, y: this.prop.y, z: this.prop.z + 0.6 }),
        done: () => this.prop.done,
      },
      {
        room: "practice",
        text: t ? "Bite time. Fly to a glowing spot on the dummy and tap Land." : `Bite time. Fly to a glowing spot on the dummy and press ${keys("Space")} to land.`,
        target: (w) => {
          const j = skeleton(w.person)[w.def.spots[0].joint];
          return { x: j.x, y: j.y, z: j.z };
        },
        done: (w) => w.phase === "bite",
      },
      {
        room: "practice",
        text: t
          ? "Tap as the needle crosses the teal. The red end is a perfect bite. Miss and it goes round again, but they get angrier."
          : `Press ${keys("Space")} as the needle crosses the teal. The red end is a perfect bite. Miss and it goes round again, but they get angrier.`,
        done: (w) => w.phase === "escape",
      },
      {
        room: "practice",
        text: "Got it. Now leave through the other window. In a real room the wind is coming, so don't hang about.",
        target: (w) => ({ ...w.level.exit, z: 1.4 }),
        done: (w) => w.phase === "done",
      },
    ];
  }
  get step() {
    return this.steps[this.index];
  }
  get count() {
    return this.steps.length;
  }
  get finished() {
    return this.index >= this.count;
  }
  text(w) {
    const s = this.step;
    return typeof s.text === "function" ? s.text(w) : s.text;
  }
  /** Moves on when a step is done. Returns true when the step changed. */
  update(w, dt) {
    if (this.finished) return false;
    this.t += dt;
    if (!this.step.done(w)) return false;
    const room = this.room;
    this.index++;
    this.t = 0;
    this.nudge = "";
    if (!this.finished && this.room !== room) this.needsRoom = true;
    else this.step?.enter?.(w);
    return true;
  }
  /** Runs the first step's setup once its room is ready. */
  entered(w) {
    this.step?.enter?.(w);
  }
  target(w) {
    return this.finished ? null : this.step.target?.(w) ?? null;
  }
}
