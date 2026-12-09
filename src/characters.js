// Draws the people and the mosquito.
import { R, ball, blend, px, py, shade } from "./iso.js";
import { skeleton } from "./body.js";

const INK = "#3a3340";

function limb(ctx, pts, width, color) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(px(p.x, p.y), py(p.x, p.y, p.z)) : ctx.moveTo(px(p.x, p.y), py(p.x, p.y, p.z))));
  ctx.lineWidth = width * R;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = color;
  ctx.stroke();
}

export function personBounds(p) {
  if (p.pose === "lieUp" || p.pose === "lieDown" || p.pose === "bed") {
    const c = Math.cos(p.angle);
    const s = Math.sin(p.angle);
    const [f0, f1] = p.pose === "bed" ? [-1, 0.8] : [-1.15, 1.15];
    const xs = [p.x + f0 * c, p.x + f1 * c];
    const ys = [p.y + f0 * s, p.y + f1 * s];
    const r = 0.3;
    return { x0: Math.min(...xs) - r * Math.abs(s), x1: Math.max(...xs) + r * Math.abs(s), y0: Math.min(...ys) - r * Math.abs(c), y1: Math.max(...ys) + r * Math.abs(c), z0: p.seat + 0.1, z1: p.seat + 1.3 };
  }
  return { x0: p.x - 0.3, x1: p.x + 0.3, y0: p.y - 0.3, y1: p.y + 0.3, z0: p.rest ? p.seat : 0, z1: p.seat + 1.95 };
}

export function drawPerson(ctx, p, time) {
  const look = p.def.look;
  const j = skeleton(p);
  const parts = [];
  const add = (d, fn) => parts.push([d, fn]);
  const depth = (...pts) => pts.reduce((a, q) => a + q.x + q.y + q.z * 0.7, 0) / pts.length;
  const fx = Math.cos(p.angle);
  const fy = Math.sin(p.angle);
  const off = (q, f, r, z) => ({ x: q.x + f * fx - r * fy, y: q.y + f * fy + r * fx, z: q.z + z });

  const bareArm = look.arms === "bare";
  const sleeve = bareArm ? look.skin : look.top;
  for (const side of ["L", "R"]) {
    const hip = j[`hip${side}`];
    const knee = j[`knee${side}`];
    const foot = j[`foot${side}`];
    const ankle = j[`ankle${side}`];
    add(depth(hip, knee), () => limb(ctx, [hip, knee], 0.2, shade(look.shorts ?? look.legs, side === "L" ? -0.06 : 0)));
    add(depth(knee, foot), () => {
      limb(ctx, [knee, ankle], 0.17, look.bareLegs ? look.skin : shade(look.legs, side === "L" ? -0.06 : 0));
      limb(ctx, [ankle, foot], 0.14, look.skin);
      const toe = p.pose === "lieUp" || p.pose === "lieDown" || p.pose === "bed" ? { ...foot, z: foot.z + 0.06 } : off(foot, 0.1, 0, 0);
      const lying = p.pose === "lieUp" || p.pose === "lieDown" || p.pose === "bed";
      if (!lying) limb(ctx, [{ ...foot, z: foot.z - 0.035 }, { ...toe, z: toe.z - 0.035 }], 0.1, shade(look.shoes, 0.45));
      limb(ctx, [foot, toe], 0.15, look.shoes);
    });
    const sh = j[`shoulder${side}`];
    const el = j[`elbow${side}`];
    const ha = j[`hand${side}`];
    add(depth(sh, el, ha) + 0.06, () => {
      limb(ctx, [sh, el], 0.16, shade(sleeve, -0.1));
      limb(ctx, [el, ha], 0.13, bareArm || look.rolled ? look.skin : shade(sleeve, -0.1));
      limb(ctx, [j[`arm${side}`], ha], 0.12, look.skin);
      ball(ctx, ha.x, ha.y, ha.z, 0.08, look.skin);
      if (look.watch && side === "L") {
        const wr = { x: el.x + (ha.x - el.x) * 0.8, y: el.y + (ha.y - el.y) * 0.8, z: el.z + (ha.z - el.z) * 0.8 };
        limb(ctx, [wr, { x: el.x + (ha.x - el.x) * 0.88, y: el.y + (ha.y - el.y) * 0.88, z: el.z + (ha.z - el.z) * 0.88 }], 0.15, "#33343b");
        ball(ctx, wr.x, wr.y, wr.z, 0.05, "#6cc4b4");
      }
      if (side === "R") drawTool(ctx, p, ha, off);
    });
  }

  add(depth(j.pelvis, j.chest), () => {
    if (look.tank && Math.cos(p.angle) + Math.sin(p.angle) > 0) tank(ctx, j, off);
    const wear = outfit(ctx, p, j, off);
    wear.behind();
    limb(ctx, [j.pelvis, j.pelvis], 0.44, look.shorts ?? look.legs);
    limb(ctx, [off(j.pelvis, 0, 0, 0.08), j.chest], 0.46, look.top);
    limb(ctx, [j.shoulderL, j.shoulderR], 0.2, look.top);
    wear.front();
    if (look.apron && Math.cos(p.angle) + Math.sin(p.angle) > -0.4) limb(ctx, [off(j.pelvis, 0.15, 0, -0.1), off(j.chest, 0.13, 0, -0.1)], 0.3, look.apron);
    if (look.tank && Math.cos(p.angle) + Math.sin(p.angle) <= 0) tank(ctx, j, off);
    wear.over();
  });
  add(depth(j.neck) - 0.05, () => limb(ctx, [j.chest, j.head], 0.15, shade(look.skin, -0.12)));
  add(depth(j.head) + 0.18, () => drawHead(ctx, p, j, time));

  parts.sort((a, b) => a[0] - b[0]);
  for (const [, fn] of parts) fn();
  if (look.netted && p.bitten) drapedNet(ctx, j);
}

/**
 * The little things on a person's top: buttons, collars, pockets, stripes. Drawn on the surface of
 * the torso, so they turn with it. Returns what goes behind the torso, on its front, and over the
 * apron or tank.
 */
function outfit(ctx, p, j, off) {
  const look = p.def.look;
  const kind = look.outfit;
  const none = { behind() {}, front() {}, over() {} };
  if (!kind || p.pose === "bed" || p.pose === "lieDown") return none;
  const up = p.pose === "lieUp";
  const fx = Math.cos(p.angle);
  const fy = Math.sin(p.angle);
  // Which way the front of the torso faces, and which way is "to the right" across it.
  const n = up ? { x: 0, y: 0, z: 1 } : { x: fx, y: fy, z: 0 };
  const side = { x: -fy, y: fx };
  const a = off(j.pelvis, 0, 0, 0.08);
  const b = j.chest;
  const R0 = 0.23;
  /** A point on the torso's surface: u runs from the hips (0) to the chest (1), r across it. */
  const at = (u, r, back = false) => {
    const d = Math.sqrt(Math.max(0, R0 * R0 - r * r)) * (back ? -0.95 : 0.95);
    return { x: a.x + (b.x - a.x) * u + n.x * d + side.x * r, y: a.y + (b.y - a.y) * u + n.y * d + side.y * r, z: a.z + (b.z - a.z) * u + n.z * d };
  };
  const shows = up || fx + fy > 0.1;
  const across = (u, r0, r1, w, c, steps = 6) => limb(ctx, Array.from({ length: steps + 1 }, (_, i) => at(u, r0 + ((r1 - r0) * i) / steps)), w, c);
  const down = (r, u0, u1, w, c) => limb(ctx, [at(u0, r), at((u0 + u1) / 2, r), at(u1, r)], w, c);
  const dot = (u, r, rad, c) => {
    const q = at(u, r);
    ctx.beginPath();
    ctx.arc(px(q.x, q.y), py(q.x, q.y, q.z), rad * R, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.fill();
  };
  const dark = shade(look.top, -0.22);
  const neck = (c = dark) => limb(ctx, [at(1.12, -0.12), at(1.02, -0.05), at(0.98, 0), at(1.02, 0.05), at(1.12, 0.12)], 0.03, c);
  const belt = () => {
    if (look.shorts || up) return;
    across(-0.05, -0.22, 0.22, 0.05, shade(look.legs, -0.3));
    dot(-0.05, 0, 0.03, "#d9b45a");
  };
  return {
    behind() {
      if (kind === "hoodie" && !up) {
        const q = off(j.chest, -0.14, 0, 0.17);
        ball(ctx, q.x, q.y, q.z, 0.14, shade(look.top, -0.12));
      }
    },
    front() {
      if (!shows) return;
      if (kind === "cardigan") {
        limb(ctx, [at(1.12, -0.07), at(0.88, 0), at(1.12, 0.07)], 0.06, "#f4efe4"); // the shirt underneath
        down(0.012, 0.9, -0.05, 0.022, dark);
        for (const u of [0.72, 0.45, 0.18]) dot(u, 0.035, 0.022, "#f1eee8");
        across(0.18, 0.08, 0.17, 0.07, shade(look.top, -0.1), 3); // a pocket
        belt();
      } else if (kind === "chef") {
        neck("#d9d2c4");
        for (const r of [-0.07, 0.07]) for (const u of [0.95, 0.75]) dot(u, r, 0.02, "#b9b0a0");
      } else if (kind === "hoodie") {
        neck(shade(look.top, -0.3));
        for (const r of [-0.05, 0.05]) limb(ctx, [at(1.02, r), at(0.72, r * 1.2)], 0.018, "#f4efe4");
        across(0.25, -0.13, 0.13, 0.13, shade(look.top, -0.1));
        across(0.38, -0.13, 0.13, 0.02, shade(look.top, -0.25));
        dot(0.75, -0.08, 0.035, "#f2c14e");
      } else if (kind === "swim") {
        for (const u of [0.55, 0.78]) across(u, -0.22, 0.22, 0.035, "#f4efe4");
      } else if (kind === "vest") {
        across(0.55, -0.1, 0.1, 0.17, "#f4efe4", 3);
        const q = at(0.55, 0);
        ctx.fillStyle = "#3a3340";
        ctx.font = `900 ${Math.round(0.12 * R)}px "Red Hat Text", system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("7", px(q.x, q.y), py(q.x, q.y, q.z) + 0.5);
      } else if (kind === "flannel") {
        for (const u of [0.15, 0.45, 0.75, 1.02]) across(u, -0.22, 0.22, 0.03, dark);
        for (const r of [-0.15, -0.05, 0.05, 0.15]) down(r, -0.05, 1.08, 0.022, shade(look.top, 0.18));
        limb(ctx, [at(1.13, -0.1), at(0.98, -0.02)], 0.04, dark);
        limb(ctx, [at(1.13, 0.1), at(0.98, 0.02)], 0.04, dark);
        belt();
      } else if (kind === "overalls") {
        down(0, 1.05, -0.05, 0.02, "#8a7a3a");
        across(0.78, 0.05, 0.14, 0.09, shade(look.top, -0.14), 3);
        dot(0.85, -0.1, 0.035, "#c8553d");
        across(0.05, -0.2, 0.2, 0.04, shade(look.top, -0.18));
      } else if (kind === "pyjamas") {
        for (const r of [-0.16, -0.08, 0.08, 0.16]) down(r, -0.05, 1.1, 0.02, "rgba(255,255,255,.55)");
        neck("#f4efe4");
        for (const u of [0.8, 0.5, 0.2]) dot(u, 0.02, 0.022, "#f4efe4");
      }
    },
    over() {
      if (!shows) return;
      if (kind === "chef" && look.apron) {
        // Apron strings at the waist and a pocket.
        across(0.1, -0.22, 0.22, 0.03, shade(look.apron, -0.2));
        across(0.32, -0.08, 0.08, 0.09, shade(look.apron, -0.12), 3);
      }
    },
  };
}

function tank(ctx, j, off) {
  limb(ctx, [off(j.pelvis, -0.3, 0, 0.1), off(j.chest, -0.3, 0, 0.05)], 0.26, "#5c8a6c");
  limb(ctx, [off(j.chest, -0.3, 0, 0.16), off(j.chest, -0.3, 0, 0.2)], 0.1, INK);
}

function drawTool(ctx, p, hand, off) {
  const tool = p.def.tool;
  const armed = p.state === "hunt" || p.bitten || (p.swat.phase !== "idle");
  const always = tool === "pin" || tool === "zapper" || tool === "torch";
  if (!armed && !always) return;
  const tip = p.swat.phase === "slam" ? off(hand, 0.45, 0, -0.1) : off(hand, 0.28, 0.05, 0.4);
  const line = (a, b, w, c) => limb(ctx, [a, b], w, c);
  if (tool === "paper") {
    line(hand, tip, 0.13, "#efe9da");
    line(hand, off(hand, 0.02, 0, 0.04), 0.14, "#b9b3a5");
  } else if (tool === "flipflop") {
    line(hand, off(hand, 0.22, 0, 0.25), 0.18, "#c8553d");
  } else if (tool === "pin") {
    line(hand, tip, 0.05, "#8a5a3c");
    const a = off(hand, (tip.x - hand.x) * 0, 0, 0.08);
    line({ x: (a.x * 2 + tip.x) / 3, y: (a.y * 2 + tip.y) / 3, z: (a.z * 2 + tip.z) / 3 }, tip, 0.15, "#d8ab7d");
  } else if (tool === "pad") {
    line(off(hand, 0, -0.1, 0), off(hand, 0, 0.14, 0), 0.12, "#33343b");
  } else if (tool === "towel") {
    line(hand, tip, 0.16, "#f4efe4");
  } else if (tool === "torch") {
    const t = off(hand, 0.26, 0, 0.02);
    line(hand, t, 0.1, "#33343b");
    ball(ctx, t.x, t.y, t.z, 0.08, "#ffe9a6");
  } else if (tool === "zapper") {
    line(hand, tip, 0.05, "#33343b");
    ctx.beginPath();
    ctx.ellipse(px(tip.x, tip.y), py(tip.x, tip.y, tip.z) - 8, 10, 13, 0, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#d9a13a";
    ctx.stroke();
    ctx.lineWidth = 1;
    for (let i = -6; i <= 6; i += 4) {
      ctx.beginPath();
      ctx.moveTo(px(tip.x, tip.y) + i, py(tip.x, tip.y, tip.z) - 18);
      ctx.lineTo(px(tip.x, tip.y) + i, py(tip.x, tip.y, tip.z) + 2);
      ctx.stroke();
    }
  }
}

function drawHead(ctx, p, j, time) {
  const look = p.def.look;
  const h = j.head;
  const flat = p.pose === "lieUp" || p.pose === "lieDown";
  const down = p.pose === "lieDown";
  const gx = Math.cos(p.gaze);
  const gy = Math.sin(p.gaze);
  const at = (f, r, z) =>
    flat
      ? { x: h.x + f * 0.2 * gx - r * gy - 0, y: h.y + f * 0.2 * gy + r * gx, z: h.z + z * 0.4 + f * 0.85 }
      : { x: h.x + f * gx - r * gy, y: h.y + f * gy + r * gx, z: h.z + z };
  const facing = (gx + gy) / Math.SQRT2;
  const toCamera = flat ? (down ? -1 : 1) : facing;
  const skin = blend(look.skin, "#d4452f", Math.max(0, (p.rage ?? 0) - 15) / 85 * 0.6);
  const dot = (q, r, c) => {
    ctx.beginPath();
    ctx.arc(px(q.x, q.y), py(q.x, q.y, q.z), r * R, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.fill();
  };

  const hair = () => {
    if (look.hairStyle === "none") return;
    if (look.hairStyle === "ring") {
      for (const [f, r] of [[-0.16, 0.12], [-0.16, -0.12], [-0.06, 0.2], [-0.06, -0.2], [-0.2, 0]]) {
        const q = at(f, r, -0.02);
        dot(q, 0.1, look.hair);
      }
      return;
    }
    const q = at(-0.07, 0, look.hairStyle === "mop" ? 0.08 : 0.06);
    ball(ctx, q.x, q.y, q.z, look.hairStyle === "mop" ? 0.29 : 0.262, look.hair);
    if (!look.hat) {
      const sx = px(q.x, q.y);
      const sy = py(q.x, q.y, q.z);
      ctx.strokeStyle = "rgba(255,255,255,.28)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, 0.17 * R, -2.6, -1.7);
      ctx.stroke();
    }
    if (look.hairStyle === "bun") {
      const b = at(-0.28, 0, 0.14);
      ball(ctx, b.x, b.y, b.z, 0.12, look.hair);
    }
  };

  if (toCamera > -0.1) hair();
  ball(ctx, h.x, h.y, h.z, 0.25, skin);
  if (!down && !flat && facing > 0.15 && look.hairStyle !== "none" && look.hairStyle !== "ring" && !look.hat) {
    // A fringe over the forehead.
    for (const r of [-0.13, -0.05, 0.04, 0.12]) {
      const q = at(0.12, r, 0.16 - Math.abs(r) * 0.25);
      dot(q, 0.075, look.hair);
    }
  }
  if (look.decal) {
    // Crash test target marks, on the side of the head facing us.
    const side = at(-0.02, facing > 0 ? 0.24 : -0.24, 0.02);
    const sx = px(side.x, side.y);
    const sy = py(side.x, side.y, side.z);
    const r = 0.085 * R;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.arc(sx, sy, r, (i * Math.PI) / 2, ((i + 1) * Math.PI) / 2);
      ctx.closePath();
      ctx.fillStyle = i % 2 ? "#33333b" : "#fff6e4";
      ctx.fill();
    }
  }
  if (toCamera <= -0.1) hair();
  for (const r of [-0.23, 0.23]) {
    const q = at(-0.02, r, -0.02);
    if ((q.x - h.x + q.y - h.y) > -0.12) dot(q, 0.06, shade(skin, -0.1));
  }

  // Face
  const shut = p.nap || (Math.sin(time * 0.9 + 1) > 0.985);
  const cross = p.state === "hunt" || p.bitten;
  const wary = !cross && (p.susp ?? 0) > 40;
  if (!down && facing > -0.2) {
    // Rosy cheeks.
    for (const r of [-0.15, 0.15]) {
      const q = at(0.19, r, -0.07);
      if (flat || (q.x - h.x + q.y - h.y) / Math.SQRT2 > 0.02) dot(q, 0.05, "rgba(232,110,100,.28)");
    }
  }
  if (!down) {
    for (const r of [-0.1, 0.1]) {
      const q = at(0.21, r, 0.02);
      const seen = flat || (q.x - h.x + q.y - h.y) / Math.SQRT2 > 0.02;
      if (!seen) continue;
      const ex = px(q.x, q.y);
      const ey = py(q.x, q.y, q.z);
      if (look.shades) {
        dot(q, 0.085, INK);
        continue;
      }
      ctx.strokeStyle = ctx.fillStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.lineCap = "round";
      if (shut) {
        ctx.beginPath();
        ctx.arc(ex, ey - 1, 2.6, 0.2, Math.PI - 0.2);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(ex, ey, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!look.decal) {
        // Eyebrows: angry when hunting, raised and worried when they suspect something.
        const lift = look.glasses ? 1.4 : 0;
        const inner = r > 0 ? -1 : 1; // which end is nearer the nose, on screen
        const tilt = cross ? 1.6 : wary ? -1.3 : 0;
        const y0 = ey - 5 - lift - (wary ? 1 : 0);
        ctx.beginPath();
        ctx.moveTo(ex - 3 * inner, y0 + tilt);
        ctx.lineTo(ex + 3 * inner, y0 - tilt * 0.3);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = cross ? INK : look.brows ?? shade(look.hair, -0.15);
        ctx.stroke();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = INK;
      }
      if (look.glasses) {
        ctx.beginPath();
        ctx.arc(ex, ey, 4.2, 0, Math.PI * 2);
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }
    const nose = at(0.25, 0, -0.04);
    if (flat || (nose.x - h.x + nose.y - h.y) > 0.02) dot(nose, 0.04, shade(skin, -0.14));
    if (look.beard && facing > -0.2) {
      const q = at(0.12, 0, -0.14);
      dot(q, 0.16, look.hair);
    }
    if (look.mask && facing > -0.2) {
      const q = at(0.17, 0, -0.1);
      ball(ctx, q.x, q.y, q.z, 0.13, "#e8e4da");
    } else if ((p.state === "hunt" || p.bitten) && facing > 0) {
      const q = at(0.22, 0, -0.13);
      dot(q, 0.05, "#7a3b36");
    } else if (!look.decal && (flat || facing > 0.1)) {
      // A mouth: snoring, a straight line when wary, a small smile otherwise.
      const q = at(0.225, 0, -0.12);
      const mx = px(q.x, q.y);
      const my = py(q.x, q.y, q.z);
      ctx.strokeStyle = "#7a3b36";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      if (p.nap) {
        ctx.arc(mx, my, 1.6 + Math.max(0, Math.sin(time * 1.6)) * 0.8, 0, Math.PI * 2);
        ctx.fillStyle = "#7a3b36";
        ctx.fill();
      } else if (wary) {
        ctx.moveTo(mx - 2.4, my);
        ctx.lineTo(mx + 2.4, my);
        ctx.stroke();
      } else {
        ctx.arc(mx, my - 1.6, 2.4, 0.35, Math.PI - 0.35);
        ctx.stroke();
      }
    }
  }

  // Headgear
  const hx = px(h.x, h.y);
  const hy = py(h.x, h.y, h.z);
  if ((p.rage ?? 0) >= 65) {
    // Steam from the ears.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const k = (time * 1.3 + i / 3) % 1;
        ctx.beginPath();
        ctx.arc(hx + side * (12 + k * 16), hy - 2 - k * 16, 2.5 + k * 4.5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${0.75 * (1 - k)})`;
        ctx.fill();
      }
    }
  }
  if (look.hat === "chef") {
    ctx.fillStyle = "#f4efe4";
    ctx.beginPath();
    ctx.roundRect(hx - 9, hy - 22, 18, 14, 3);
    ctx.fill();
    for (const x of [-7, 0, 7]) {
      ctx.beginPath();
      ctx.arc(hx + x, hy - 24, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (look.hat === "beanie" || look.hat === "cap") {
    ctx.fillStyle = look.hatColor;
    ctx.beginPath();
    ctx.arc(hx, hy - 3, 11.8, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    if (look.hat === "beanie") {
      ctx.fillStyle = shade(look.hatColor, -0.15);
      ctx.beginPath();
      ctx.roundRect(hx - 12.4, hy - 6, 24.8, 5, 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(hx, hy - 16, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (facing > -0.5) {
      const q = at(0.34, 0, 0.09);
      ctx.strokeStyle = shade(look.hatColor, -0.2);
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(hx + (px(q.x, q.y) - hx) * 0.5, hy - 4 + (py(q.x, q.y, q.z) - hy + 4) * 0.5);
      ctx.lineTo(px(q.x, q.y), py(q.x, q.y, q.z));
      ctx.stroke();
    }
  }
  if (look.headphones) {
    ctx.strokeStyle = "#33343b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(hx, hy - 1, 13, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    for (const r of [-0.25, 0.25]) {
      const q = at(0, r, 0);
      ball(ctx, q.x, q.y, q.z, 0.1, "#4fa39d");
    }
  }
  if (look.band) {
    ctx.strokeStyle = look.band;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.ellipse(hx, hy - 4, 11, 4, 0, toCamera > -0.1 ? 0 : Math.PI, toCamera > -0.1 ? Math.PI : Math.PI * 2);
    ctx.stroke();
  }
}

function drapedNet(ctx, j) {
  const h = j.head;
  const x = px(h.x, h.y);
  const top = py(h.x, h.y, h.z) - 16;
  const bottom = py(j.pelvis.x, j.pelvis.y, 0.45);
  ctx.beginPath();
  ctx.moveTo(x - 6, top);
  ctx.quadraticCurveTo(x - 20, top + 10, x - 26, bottom);
  ctx.quadraticCurveTo(x, bottom + 12, x + 26, bottom);
  ctx.quadraticCurveTo(x + 20, top + 10, x + 6, top);
  ctx.closePath();
  ctx.fillStyle = "rgba(255,255,255,.28)";
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = "rgba(255,255,255,.4)";
  ctx.lineWidth = 0.7;
  for (let i = -60; i < 90; i += 6) {
    ctx.beginPath();
    ctx.moveTo(x - 30 + i, top);
    ctx.lineTo(x + 10 + i, bottom + 12);
    ctx.moveTo(x + 30 - i, top);
    ctx.lineTo(x - 10 - i, bottom + 12);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------

/**
 * The mosquito, drawn flat in screen space and facing right (flipped to face left).
 * A slim striped abdomen, a humped back, long spindly legs with white bands (the back pair held
 * up), narrow wings, feathery antennae and a fine proboscis. The big eye keeps it cute.
 * mood: "love", "shock", "sad" or "angry", for the story. flower: worn behind the antennae.
 */
export function drawMosquito(ctx, m, time, { scale = 1, ghost = false, mood = null, flower = false } = {}) {
  const cx = px(m.x, m.y);
  const bob = m.perched ? 0 : Math.sin(time * 7) * 2;
  const cy = py(m.x, m.y, m.z) + bob;
  const hx = (Math.cos(m.heading) - Math.sin(m.heading)) * 2;
  const hy = Math.cos(m.heading) + Math.sin(m.heading);
  const flip = hx < 0 ? -1 : 1;
  const tilt = Math.max(-0.55, Math.min(0.55, hy * 0.4)) + (m.perched ? -0.12 : Math.min(0.3, (m.pace ?? 0) * 0.25));
  const perched = !!m.perched;
  const full = m.belly ?? 0;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(flip * scale, scale);
  ctx.rotate(tilt + (m.spin ?? 0));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (ghost) ctx.globalAlpha = 0.4;

  // Legs: hip, knee, ankle, foot. Flying, they trail down and back; perched, they stand it up.
  const sway = perched ? 0 : Math.sin(time * 9) * 1.2;
  const LEGS = perched
    ? [
        [2.2, 1.5, 8, 2.5, 12, 8.5, 15, 10],
        [0.6, 2, 3, 5.5, 2.5, 9.5, 3.5, 10.5],
        [-1.2, 2, -6, -3, -12, -7.5, -16, -6],
      ]
    : [
        [2.2, 1.5, 6.5, 4.5, 8, 10, 7 + sway, 14],
        [0.6, 2, 1.5, 6.5, -1, 11, -2 + sway, 15],
        [-1.2, 2, -5, 2, -11, 4, -15 + sway, 8.5],
      ];
  const leg = (l, far) => {
    const d = far ? 1.4 : 0; // the far legs sit a little behind and above
    const pts = [[l[0] - d * 0.4, l[1] - d * 0.3], [l[2] - d, l[3] - d * 0.6], [l[4] - d, l[5] - d * 0.6], [l[6] - d, l[7] - d * 0.6]];
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = far ? "#6b6377" : INK;
    ctx.lineWidth = 0.95;
    ctx.stroke();
    // White bands at the joints, like the stripy ones.
    ctx.strokeStyle = far ? "rgba(255,255,255,.55)" : "rgba(255,255,255,.9)";
    ctx.lineWidth = 1.1;
    for (const k of [2]) {
      const [x0, y0] = pts[k];
      const [x1, y1] = pts[k + 1];
      ctx.beginPath();
      ctx.moveTo(x0 + (x1 - x0) * 0.12, y0 + (y1 - y0) * 0.12);
      ctx.lineTo(x0 + (x1 - x0) * 0.24, y0 + (y1 - y0) * 0.24);
      ctx.stroke();
    }
  };
  for (const l of LEGS) leg(l, true);

  // Wings: long and narrow, veined. Folded back over the body when it lands, a blur when it flies.
  const flap = perched ? 0 : Math.sin(time * 75) * 0.5;
  const wing = (angle, back) => {
    ctx.save();
    ctx.translate(-0.5, -3.2);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.ellipse(8.5, 0, 9.5, 2.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = ghost ? "rgba(255,255,255,.5)" : back ? "rgba(205,232,236,.55)" : "rgba(226,246,248,.72)";
    ctx.fill();
    ctx.strokeStyle = "rgba(90,100,125,.45)";
    ctx.lineWidth = 0.45;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(1, -0.4);
    ctx.quadraticCurveTo(9, -1.3, 17, -0.2);
    ctx.moveTo(1.5, 0.5);
    ctx.quadraticCurveTo(9, 0.9, 15.5, 0.9);
    ctx.stroke();
    ctx.restore();
  };
  if (perched) wing(-3.0, true);
  else wing(-1.95 + 0.55 + flap * -1, true);

  // Abdomen: slim and banded, swelling red with lunch.
  ctx.save();
  ctx.translate(-4.5, 1.6);
  ctx.rotate((perched ? 0.22 : 0.08) - full * 0.06);
  const len = 9.5 + full * 1.8;
  const girth = 2.5 + full * 2.6;
  ctx.beginPath();
  ctx.moveTo(1, -girth * 0.7);
  ctx.bezierCurveTo(-len * 0.6, -girth * 1.25, -len * 1.7, -girth * 0.6, -len * 2, 0.3);
  ctx.bezierCurveTo(-len * 1.7, girth * 0.9, -len * 0.6, girth * 1.3, 1, girth * 0.7);
  ctx.closePath();
  ctx.fillStyle = full > 0 ? blend("#4a4358", "#c0443b", Math.min(1, full * 1.4)) : "#4a4358";
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = full > 0 ? "rgba(255,214,200,.5)" : "rgba(255,255,255,.75)";
  for (let i = 1; i <= 6; i++) {
    const x = -i * len * 0.3;
    ctx.fillRect(x, -girth * 1.4, 1, girth * 2.8);
  }
  // A shine along the top, so it reads as round.
  ctx.fillStyle = "rgba(255,255,255,.18)";
  ctx.beginPath();
  ctx.ellipse(-len * 0.9, -girth * 0.55, len * 0.8, girth * 0.3, 0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.restore();

  // Thorax: a humped back with a pale stripe.
  ctx.fillStyle = "#544c60";
  ctx.beginPath();
  ctx.ellipse(0.4, -0.2, 4.6, 4.1, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(240,236,248,.8)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0.4, 0.6, 3.6, -2.6, -0.9);
  ctx.stroke();
  // The little balancing knob behind the wing.
  ctx.fillStyle = "#6b6377";
  ctx.beginPath();
  ctx.arc(-3.4, -2.6, 0.8, 0, Math.PI * 2);
  ctx.fill();

  // Proboscis and palps.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(8.6, 2.4);
  ctx.lineTo(19, 7.2);
  ctx.stroke();
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(8.4, 2.6);
  ctx.lineTo(11.6, 4.6);
  ctx.stroke();

  // Head and the big eye.
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(6.3, 0.8, 3.3, 0, Math.PI * 2);
  ctx.fill();
  const wide = mood === "shock" ? 2.4 : 2;
  ctx.fillStyle = mood === "angry" ? "#ffd9a0" : "#fff6e4";
  ctx.beginPath();
  ctx.arc(7.3, 0, wide, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = mood === "angry" ? "#c8352d" : INK;
  ctx.beginPath();
  ctx.arc(7.9, mood === "sad" ? 0.6 : 0.1, mood === "shock" ? 0.6 : 1.05, 0, Math.PI * 2);
  ctx.fill();
  if (mood !== "shock") {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(8.3, -0.4, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  if (mood === "sad" || mood === "angry") {
    // A heavy lid does most of the acting.
    ctx.fillStyle = INK;
    ctx.beginPath();
    if (mood === "sad") {
      ctx.moveTo(5.1, 0.4);
      ctx.lineTo(9.5, -1.6);
      ctx.lineTo(9.1, -2.8);
      ctx.lineTo(5.3, -2.6);
    } else {
      ctx.moveTo(5.1, -1.8);
      ctx.lineTo(9.7, 0.2);
      ctx.lineTo(9.7, -2.8);
      ctx.lineTo(5.3, -3);
    }
    ctx.closePath();
    ctx.fill();
  }
  if (mood === "love") {
    ctx.fillStyle = "rgba(255,125,107,.8)";
    ctx.beginPath();
    ctx.arc(5.8, 2.6, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Feathery antennae.
  const feeler = (x0, y0, cx1, cy1, x1, y1) => {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx1, cy1, x1, y1);
    ctx.stroke();
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = "rgba(58,51,64,.7)";
    for (let k = 0.3; k < 1; k += 0.17) {
      const u = 1 - k;
      const x = u * u * x0 + 2 * u * k * cx1 + k * k * x1;
      const y = u * u * y0 + 2 * u * k * cy1 + k * k * y1;
      ctx.beginPath();
      ctx.moveTo(x - 1, y - 0.9);
      ctx.lineTo(x + 1, y + 0.9);
      ctx.moveTo(x - 1, y + 0.9);
      ctx.lineTo(x + 1, y - 0.9);
      ctx.stroke();
    }
  };
  feeler(8.2, -1.6, 12, -4.6, 15, -3.4);
  feeler(7.4, -2.1, 9, -6.8, 12.6, -7.6);

  if (flower) {
    ctx.fillStyle = "#ff8d8d";
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(4 + Math.cos(i * 1.257) * 1.5, -3.6 + Math.sin(i * 1.257) * 1.5, 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#f2c14e";
    ctx.beginPath();
    ctx.arc(4, -3.6, 1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Near legs, then the near wing on top.
  for (const l of LEGS) leg(l, false);
  if (perched) wing(-2.78, false);
  else wing(-1.95 + flap, false);
  ctx.restore();
}
