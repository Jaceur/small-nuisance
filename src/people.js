// The eight people, in order. Rooms are random; these never are.
//
// build(set)   puts down their furniture and returns where they start
// tick(p,w,dt) runs their routine while they are calm, curious or hunting
//              (p.sight / p.hear are multipliers, p.look is where the head wants to face)
import { B, C, S } from "./furniture.js";

const TAU = Math.PI * 2;
const cycle = (p, length) => ((p.t % length) + length) % length;

const SPOTS = {
  // Smaller zones, but cheeky spots score extra.
  neck: { joint: "neck", label: "neck", zone: 0.9, cheeky: true },
  ear: { joint: "ear", label: "ear", zone: 0.82, cheeky: true },
  armL: { joint: "armL", label: "left arm", zone: 1 },
  armR: { joint: "armR", label: "right arm", zone: 1 },
  ankleL: { joint: "ankleL", label: "left ankle", zone: 1.12 },
  ankleR: { joint: "ankleR", label: "right ankle", zone: 1.12 },
  kneeL: { joint: "kneeL", label: "left knee", zone: 1.05 },
  kneeR: { joint: "kneeR", label: "right knee", zone: 1.05 },
  belly: { joint: "belly", label: "belly", zone: 0.95, cheeky: true },
  back: { joint: "back", label: "lower back", zone: 1.1 },
};

export const PEOPLE = [
  {
    id: "napper", name: "The Napper", theme: "lounge",
    intro: "Retired. Resting their eyes.",
    hint: "A light sleeper. Move when they snore, settle when they stir, and know that noise wakes them.",
    time: 110, hits: 2, period: 1.48, zone: 39, perfect: 12,
    hear: 1.15, see: 1.15, fov: 125, range: 6.5, reach: 2.1, windup: 0.95, swatR: 0.8, swatCd: 1.4, speed: 1.9,
    tool: "paper",
    look: { skin: "#e8b99a", top: "#7d8f6a", legs: "#6d6a78", hair: "#f1eee8", hairStyle: "ring", shoes: "#8a5a3c", glasses: true, outfit: "cardigan", brows: "#d9d4cc" },
    spots: [SPOTS.ankleL, SPOTS.ankleR, SPOTS.armL, SPOTS.neck],
    lines: {
      curious: ["Hm?", "Is that the kettle?", "Who's there?"],
      hunt: ["Blasted thing!", "Where's my paper?"],
      lost: ["Must be the pipes.", "Where was I."],
      bitten: ["OW. My good ankle!", "Right. That's it."],
      slap: "Got you.",
    },
    build(set) {
      const f = set.place({ dirs: [0, 1], back: 0.8, front: 0.8, side: 0.95, margin: 1 });
      if (!f) return null;
      const pal = set.theme.pal;
      set.part(f, [-0.8, -0.9, -0.45, 0.9], 1.25, [B(-0.8, -0.9, 0.1, -0.45, 0.9, 1.25, pal.accent2), B(-0.5, -0.55, 1, -0.43, 0.55, 1.3, pal.white)]);
      set.part(f, [-0.45, -0.9, 0.6, -0.55], 0.75, [B(-0.45, -0.9, 0.1, 0.6, -0.55, 0.75, pal.accent2)]);
      set.part(f, [-0.45, 0.55, 0.6, 0.9], 0.75, [B(-0.45, 0.55, 0.1, 0.6, 0.9, 0.75, pal.accent2)]);
      set.part(f, [-0.45, -0.55, 0.6, 0.55], 0.5, [B(-0.45, -0.55, 0.1, 0.6, 0.55, 0.5, "#62a39d")]);
      return { ...f.at(0, 0), angle: f.angle, pose: "sit", seat: 0.5, rest: true };
    },
    tick(p, w) {
      // Naps of uneven length, so you cannot just count.
      p.napT = (p.napT ?? 3) - w.dt;
      if (p.napT <= 0) {
        p.dozing = !(p.dozing ?? true);
        p.napT = p.dozing ? w.rng.range(2, 4) : w.rng.range(3.5, 6);
      }
      p.nap = (p.dozing ?? true) && p.susp < 22 && p.stirred <= 0 && p.rage < 65;
      if (p.nap) {
        p.sight = 0;
        p.hear = 0.8;
        p.pose = "doze";
        p.look = p.angle;
      } else {
        p.pose = "sit";
        p.look = p.angle + Math.sin(p.t * 1.3) * 0.8;
      }
    },
  },
  {
    id: "sunbather", name: "The Sunbather", theme: "garden",
    intro: "Day off. Factor thirty. No plans to move.",
    hint: "They roll over. Face down they can't see, but a different set of skin is on show.",
    time: 115, hits: 3, period: 1.52, zone: 48, perfect: 13,
    hear: 1.15, see: 1.2, fov: 130, range: 6.5, reach: 2.1, windup: 0.86, swatR: 0.85, swatCd: 1.3, speed: 2.2,
    tool: "flipflop",
    look: { skin: "#d89a78", top: "#e0a458", legs: "#d89a78", shorts: "#4f918c", hair: "#5a3b2e", hairStyle: "bun", shoes: "#d89a78", shades: true, arms: "bare", outfit: "swim" },
    spots: [
      { ...SPOTS.belly, when: (p) => p.side === "up" },
      { ...SPOTS.kneeL, when: (p) => p.side === "up" },
      { ...SPOTS.back, when: (p) => p.side === "down" },
      { ...SPOTS.ankleR, when: (p) => p.side === "down" },
    ],
    lines: {
      curious: ["Is that a wasp?", "Not today."],
      hunt: ["Shoo!", "I can hear you!"],
      lost: ["Bliss.", "Gone. Good."],
      bitten: ["On my day OFF?", "Get BACK here."],
      slap: "Ha.",
    },
    build(set) {
      const f = set.place({ dirs: [0, 1], back: 1.35, front: 1.35, side: 0.55, margin: 1 });
      if (!f) return null;
      const pal = set.theme.pal;
      set.part(f, [-1.3, -0.5, 1.3, 0.5], 0.38, [
        B(-1.2, -0.45, 0, -1.1, -0.35, 0.26, pal.white), B(-1.2, 0.35, 0, -1.1, 0.45, 0.26, pal.white),
        B(1.1, -0.45, 0, 1.2, -0.35, 0.26, pal.white), B(1.1, 0.35, 0, 1.2, 0.45, 0.26, pal.white),
        B(-1.3, -0.5, 0.26, 1.3, 0.5, 0.38, pal.accent), B(-0.6, -0.5, 0.38, -0.3, 0.5, 0.39, pal.white), B(0.3, -0.5, 0.38, 0.6, 0.5, 0.39, pal.white),
      ]);
      return { ...f.at(0, 0), angle: f.angle, pose: "lieUp", seat: 0.4, rest: true };
    },
    tick(p, w) {
      const c = cycle(p, 15);
      const was = p.side;
      p.side = c < 7 ? "up" : c < 7.6 ? null : c < 14.4 ? "down" : null;
      p.pose = c < 7.3 || c >= 14.7 ? "lieUp" : "lieDown";
      if (was && !p.side) w.emit("rustle");
      if (p.side === "down") {
        p.sight = 0;
        p.hear = 1.4;
      } else if (!p.side) {
        p.sight = 0.4;
      }
      p.look = p.angle + Math.sin(p.t * 0.9) * 0.5;
    },
  },
  {
    id: "cook", name: "The Cook", theme: "kitchen",
    intro: "Guests at seven. It is ten to.",
    hint: "Always on the move. Steam takes your breath away, so wait for it to clear.",
    time: 120, hits: 3, period: 1.45, zone: 46, perfect: 12,
    hear: 0.9, see: 1, fov: 110, range: 6, reach: 1.8, windup: 0.78, swatR: 0.9, swatCd: 1.25, speed: 2.4, walk: 1.5,
    tool: "pin", walks: "stations", needs: ["stove"], mustHave: "island",
    look: { skin: "#a96f4e", top: "#f4efe4", legs: "#4d4a58", hair: "#2f2a2a", hairStyle: "short", shoes: "#33343b", apron: "#c8664a", hat: "chef", outfit: "chef" },
    spots: [SPOTS.neck, SPOTS.armL, SPOTS.armR, SPOTS.ankleL, SPOTS.ankleR],
    lines: {
      curious: ["Not in my kitchen.", "Is that the timer?"],
      hunt: ["OUT!", "Not near the sauce!"],
      lost: ["Back to the sauce.", "Focus."],
      bitten: ["My stirring arm!", "You are NOT on the menu!"],
      slap: "Chef's kiss.",
    },
    tick(p, w, dt) {
      w.walkRoute(p, dt, 3.2);
      p.puff = (p.puff ?? 2) - dt;
      if (p.puff <= 0) {
        p.puff = 5;
        for (const it of w.level.items.filter((i) => i.stove)) {
          const out = it.wall === "w" ? { x: it.x1 + 0.4, y: (it.y0 + it.y1) / 2 } : { x: (it.x0 + it.x1) / 2, y: it.y1 + 0.4 };
          w.addHazard({ kind: "steam", ...out, r: 1.25, life: 2.6, power: 1 });
        }
      }
    },
  },
  {
    id: "gamer", name: "The Gamer", theme: "bedroom",
    intro: "Ranked match. Headset on. Curtains shut.",
    hint: "Deaf and blind to the room mid-round. Between rounds they look around, fast.",
    time: 120, hits: 3, period: 1.36, zone: 44, perfect: 12,
    hear: 1.15, see: 1.35, fov: 60, range: 7, reach: 2, windup: 0.68, swatR: 0.85, swatCd: 1.15, speed: 2.5,
    tool: "pad",
    look: { skin: "#f0c9ab", top: "#5b5f97", legs: "#3d3b4c", hair: "#c8664a", hairStyle: "mop", shoes: "#f4efe4", headphones: true, outfit: "hoodie" },
    spots: [SPOTS.neck, SPOTS.armL, SPOTS.armR, SPOTS.ankleL, SPOTS.ankleR],
    lines: {
      curious: ["Did someone say something?", "Lag?"],
      hunt: ["Bug!", "Actual bug!"],
      lost: ["Whatever. Queueing.", "One more."],
      bitten: ["ARE YOU SERIOUS", "Reported."],
      slap: "Patched.",
      free: ["GG.", "Easy.", "Robbed.", "BRB."],
    },
    build(set) {
      const f = set.place({ dirs: [2, 3], back: 0.6, front: 1.4, side: 1.05, margin: 1 });
      if (!f) return null;
      const pal = set.theme.pal;
      set.part(f, [-0.35, -0.35, 0.35, 0.35], 0.5, [C(0, 0, 0.3, 0, 0.06, "#33343b"), C(0, 0, 0.06, 0.06, 0.4, "#33343b"), C(0, 0, 0.34, 0.4, 0.5, pal.accent)]);
      set.part(f, [0.65, -1.05, 1.4, 1.05], 0.78, [
        B(0.7, -1, 0, 1.35, -0.92, 0.7, pal.woodDark), B(0.7, 0.92, 0, 1.35, 1, 0.7, pal.woodDark),
        B(0.65, -1.05, 0.7, 1.4, 1.05, 0.78, pal.woodLight),
        B(1.12, -0.12, 0.78, 1.28, 0.12, 0.88, "#33343b"),
        B(1.18, -0.62, 0.86, 1.25, 0.62, 1.5, "#33343b"),
        B(1.15, -0.57, 0.91, 1.18, 0.57, 1.45, "#7fe0d2", { glow: "monitor" }),
        B(0.75, -0.35, 0.78, 0.95, 0.35, 0.82, "#4d4a58"),
        B(1.1, 0.72, 0.78, 1.3, 0.92, 1.1, pal.accent),
      ]);
      return { ...f.at(0, 0), angle: f.angle, pose: "game", seat: 0.5, rest: true };
    },
    tick(p, w) {
      const c = cycle(p, 12.5);
      const was = p.round;
      p.round = c < 7 && p.susp < 60 && p.rage < 65;
      if (was && !p.round && p.state === "calm") w.say(p, "free");
      if (p.round) {
        p.sight = 0.7;
        p.fov = 44;
        p.hear = 0.3;
        p.pose = "game";
        p.look = p.angle;
      } else {
        p.fov = 100;
        p.pose = "sit";
        p.look = p.angle + Math.sin((c - 7) * 1.7) * 2.7;
      }
    },
  },
  {
    id: "jogger", name: "The Jogger", theme: "gym",
    intro: "Ten kilometres. Going nowhere.",
    hint: "They never stop moving and the fan gusts. Pick a limb and time your landing.",
    time: 120, hits: 3, period: 1.36, zone: 43, perfect: 11, wobble: 14,
    hear: 0.9, see: 1.25, fov: 115, range: 6.5, reach: 1.9, windup: 0.6, swatR: 0.85, swatCd: 1.15, speed: 2.95,
    tool: "towel",
    look: { skin: "#7a4d36", top: "#c8664a", legs: "#33343b", shorts: "#33343b", bareLegs: true, hair: "#1f1b1d", hairStyle: "bun", shoes: "#e0a458", band: "#4f918c", arms: "bare", outfit: "vest", watch: true },
    spots: [SPOTS.neck, SPOTS.armL, SPOTS.armR, SPOTS.ankleL, SPOTS.ankleR, SPOTS.kneeL],
    lines: {
      curious: ["Just... a fly.", "Keep... going."],
      hunt: ["Get... off!", "Not... now!"],
      lost: ["Nine more... minutes.", "In through the nose."],
      bitten: ["STOP THE BELT", "I run FASTER than you!"],
      slap: "Personal best.",
    },
    build(set) {
      const f = set.place({ dirs: [0, 1], back: 1.15, front: 1.15, side: 0.6, margin: 1.2 });
      if (!f) return null;
      set.part(f, [-1.15, -0.55, 1, 0.55], 0.2, [B(-1.15, -0.55, 0, 1, 0.55, 0.16, "#4a4d55"), B(-1.1, -0.42, 0.16, 0.95, 0.42, 0.2, "#33343b", { glow: "belt" })]);
      set.part(f, [1, -0.55, 1.15, 0.55], 1.2, [
        B(1, -0.55, 0, 1.1, -0.45, 1.05, "#a9adb5"), B(1, 0.45, 0, 1.1, 0.55, 1.05, "#a9adb5"),
        B(0.98, -0.5, 1.05, 1.15, 0.5, 1.2, "#4a4d55"),
      ]);
      const side = f.dir === 0 ? -1 : 1; // the fan stands behind, on the far side from the camera
      const at = f.at(0, side * 1.5);
      set.part(f, [-0.35, side > 0 ? 1.2 : -1.8, 0.35, side > 0 ? 1.8 : -1.2], 0.9, [
        C(0, side * 1.5, 0.2, 0, 0.06, "#33343b"),
        C(0, side * 1.5, 0.04, 0.06, 0.6, "#33343b"),
        S(0, side * 1.5, 0.8, 0.28, "#a9adb5"),
        S(0, side * 1.42, 0.8, 0.12, "#4d8f95"),
      ]);
      set.level.fan = { ...at, angle: Math.atan2(f.y - at.y, f.x - at.x) };
      return { ...f.at(0, 0), angle: f.angle, pose: "run", seat: 0.2, rest: true };
    },
    tick(p, w, dt) {
      p.pose = "run";
      p.look = p.angle + Math.sin(p.t * 0.8) * 0.35;
      p.gust = (p.gust ?? 3) - dt;
      if (p.gust <= 0) {
        p.gust = 6;
        const a = w.level.fan.angle;
        for (let i = 0; i < 3; i++) {
          w.addHazard({ kind: "gust", x: w.level.fan.x + Math.cos(a) * i * 1.5, y: w.level.fan.y + Math.sin(a) * i * 1.5, r: 1.2, life: 2.4, power: 0, push: { x: Math.cos(a) * 3, y: Math.sin(a) * 3 } });
        }
        w.emit("gust");
      }
    },
  },
  {
    id: "camper", name: "The Camper", theme: "camp",
    intro: "One night in nature. Came prepared.",
    hint: "Citronella smoke comes and goes. The torch beam is narrow and sees a long way.",
    time: 125, hits: 3, period: 1.34, zone: 43, perfect: 11,
    hear: 1.05, see: 1.35, fov: 42, range: 9, reach: 2, windup: 0.55, swatR: 0.85, swatCd: 1.2, speed: 2.35,
    tool: "torch",
    look: { skin: "#e3b08c", top: "#8a5a3c", legs: "#5f6b57", hair: "#8a4b2e", hairStyle: "short", shoes: "#4a3b34", hat: "beanie", hatColor: "#c8664a", beard: true, outfit: "flannel" },
    spots: [SPOTS.neck, SPOTS.ankleL, SPOTS.ankleR, SPOTS.armL],
    lines: {
      curious: ["Is it a bear?", "Hello?"],
      hunt: ["I paid extra for citronella!", "I see you!"],
      lost: ["Just the trees.", "Nature."],
      bitten: ["I was PROMISED no bugs!", "Through the SOCK?"],
      slap: "Leave no trace.",
    },
    build(set) {
      const f = set.place({ dirs: [0, 1], back: 0.7, front: 2, side: 1, margin: 1 });
      if (!f) return null;
      const pal = set.theme.pal;
      set.part(f, [-0.3, -0.9, 0.3, 0.9], 0.45, [B(-0.25, -0.9, 0.02, 0.25, 0.9, 0.45, pal.woodDark)]);
      const fire = f.at(1.6, 0);
      set.level.fire = fire;
      set.part(f, [1.2, -0.4, 2, 0.4], 0.3, [
        ...Array.from({ length: 8 }, (_, i) => S(1.6 + Math.cos((i / 8) * TAU) * 0.4, Math.sin((i / 8) * TAU) * 0.4, 0.08, 0.12, i % 2 ? pal.stone : pal.stoneLight)),
        B(1.35, -0.06, 0.05, 1.85, 0.06, 0.16, pal.woodDark),
        B(1.54, -0.25, 0.1, 1.66, 0.25, 0.2, pal.wood),
        C(1.6, 0, 0.2, 0.15, 0.7, "#e58a3c", 0.02, { glow: "fire" }),
        C(1.62, 0.03, 0.11, 0.15, 0.5, "#f7cf63", 0.02, { glow: "fire" }),
      ]);
      const a = set.rng.range(0, TAU);
      for (let i = 0; i < 3; i++) {
        const t = a + (i / 3) * TAU;
        const x = f.x + Math.cos(t) * 2.5;
        const y = f.y + Math.sin(t) * 2.5;
        if (x < 0.5 || y < 0.5 || x > set.level.w - 0.5 || y > set.level.h - 0.5) continue;
        set.level.hazardSpots.push({ x, y, phase: i * 2.2 });
      }
      return { ...f.at(0, 0), angle: f.angle, pose: "sit", seat: 0.45, rest: true };
    },
    tick(p, w) {
      p.pose = "sit";
      p.look = p.angle + Math.sin(p.t * 0.55) * 2.5;
      for (const s of w.level.hazardSpots) {
        const on = (p.t + s.phase) % 6.6 < 3.8;
        if (on && !s.on) w.addHazard({ kind: "smoke", x: s.x, y: s.y, r: 1.2, life: 3.8, power: 0.8 });
        s.on = on;
      }
    },
  },
  {
    id: "exterminator", name: "The Exterminator", theme: "depot",
    intro: "Twenty years in pest control. Takes it personally.",
    hint: "Leaves clouds of spray on patrol. The electric swatter is very quick.",
    time: 130, hits: 4, period: 1.4, zone: 54, perfect: 11, alternate: true,
    hear: 0.95, see: 1.15, fov: 95, range: 6.5, reach: 1.7, windup: 0.5, swatR: 0.9, swatCd: 1.1, speed: 2.5, walk: 1.5,
    tool: "zapper", walks: "patrol",
    look: { skin: "#c98f6c", top: "#d9a13a", legs: "#d9a13a", hair: "#3a3340", hairStyle: "short", shoes: "#33343b", hat: "cap", hatColor: "#5c8a6c", tank: true, mask: true, outfit: "overalls" },
    spots: [SPOTS.neck, SPOTS.ear],
    lines: {
      curious: ["I know that sound.", "Culex? Anopheles?"],
      hunt: ["Contact!", "Come to the light!"],
      lost: ["It'll be back.", "They always come back."],
      bitten: ["TWENTY YEARS!", "This one's PERSONAL."],
      slap: "Another one.",
    },
    tick(p, w, dt) {
      w.walkRoute(p, dt, 1.2);
      p.spray = (p.spray ?? 3) - dt;
      if (p.spray <= 0 && p.state !== "hunt") {
        p.spray = 4.5;
        w.addHazard({ kind: "spray", x: p.x - Math.cos(p.angle) * 0.6, y: p.y - Math.sin(p.angle) * 0.6, r: 1.15, life: 5, power: 1.1 });
        w.emit("spray");
      }
    },
  },
  {
    id: "net", name: "The Net", theme: "attic",
    intro: "Knows about you. Has bought a net.",
    hint: "Find a hole in the net. They patch them, and new ones open.",
    time: 140, hits: 5, period: 1.28, zone: 44, perfect: 10, alternate: true, wobble: 6,
    hear: 0.9, see: 1.1, fov: 85, range: 6.5, reach: 1.7, windup: 0.48, swatR: 0.8, swatCd: 1.1, speed: 2.6,
    tool: "paper",
    look: { skin: "#e8b99a", top: "#7f78a8", legs: "#8f88b8", hair: "#5a3b2e", hairStyle: "mop", shoes: "#e8b99a", netted: true, outfit: "pyjamas" },
    spots: [SPOTS.neck, SPOTS.ear, SPOTS.ankleL, SPOTS.ankleR],
    feats: ["forgotten", "perfect"],
    lines: {
      curious: ["I hear you.", "The net holds."],
      hunt: ["I KNEW IT.", "Not tonight!"],
      lost: ["The net holds.", "Chapter nine."],
      bitten: ["THE NET WAS FORTY POUNDS!", "NOOOO."],
      slap: "Worth every penny.",
    },
    build(set) {
      const f = set.place({ dirs: [0, 1], back: 1.2, front: 1.2, side: 0.8, margin: 1.5 });
      if (!f) return null;
      const pal = set.theme.pal;
      set.part(f, [-1.25, -0.8, -1.1, 0.8], 1.15, [B(-1.25, -0.8, 0, -1.1, 0.8, 1.15, pal.wood)]);
      set.part(f, [-1.1, -0.8, 1.2, 0.8], 0.55, [
        B(-1.1, -0.8, 0, 1.2, 0.8, 0.3, pal.woodDark),
        B(-1.1, -0.78, 0.3, 1.2, 0.78, 0.5, pal.white),
        B(-0.1, -0.8, 0.5, 1.2, 0.8, 0.55, pal.accent2),
      ]);
      set.level.net = { x: f.x, y: f.y, r: 1.95, holes: [] };
      return { ...f.at(0, 0), angle: f.angle, pose: "bed", seat: 0.5, rest: true };
    },
    tick(p, w) {
      p.pose = "bed";
      p.look = p.angle + Math.sin(p.t * 0.7) * 1.7;
      const net = w.level.net;
      if (net && !net.torn) {
        net.next = (net.next ?? 0) - w.dt;
        if (net.next <= 0) {
          net.next = 9;
          net.holes = w.netHoles();
          if (p.t > 1) w.emit("rustle");
        }
      }
    },
  },
];
