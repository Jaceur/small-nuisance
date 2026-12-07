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
      if (side === "R") drawTool(ctx, p, ha, off);
    });
  }

  add(depth(j.pelvis, j.chest), () => {
    if (look.tank && Math.cos(p.angle) + Math.sin(p.angle) > 0) tank(ctx, j, off);
    limb(ctx, [j.pelvis, j.pelvis], 0.44, look.shorts ?? look.legs);
    limb(ctx, [off(j.pelvis, 0, 0, 0.08), j.chest], 0.46, look.top);
    limb(ctx, [j.shoulderL, j.shoulderR], 0.2, look.top);
    if (look.apron && Math.cos(p.angle) + Math.sin(p.angle) > -0.4) limb(ctx, [off(j.pelvis, 0.15, 0, -0.1), off(j.chest, 0.13, 0, -0.1)], 0.3, look.apron);
    if (look.tank && Math.cos(p.angle) + Math.sin(p.angle) <= 0) tank(ctx, j, off);
  });
  add(depth(j.neck) - 0.05, () => limb(ctx, [j.chest, j.head], 0.15, shade(look.skin, -0.12)));
  add(depth(j.head) + 0.18, () => drawHead(ctx, p, j, time));

  parts.sort((a, b) => a[0] - b[0]);
  for (const [, fn] of parts) fn();
  if (look.netted && p.bitten) drapedNet(ctx, j);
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
    if (look.hairStyle === "bun") {
      const b = at(-0.28, 0, 0.14);
      ball(ctx, b.x, b.y, b.z, 0.12, look.hair);
    }
  };

  if (toCamera > -0.1) hair();
  ball(ctx, h.x, h.y, h.z, 0.25, skin);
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
      if (cross) {
        ctx.beginPath();
        ctx.moveTo(ex - 3.4, ey - 5 + (r > 0 ? 1.5 : -1));
        ctx.lineTo(ex + 3.4, ey - 5 + (r > 0 ? -1 : 1.5));
        ctx.stroke();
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

/** mood: "love", "shock", "sad" or "angry", for the story. flower: worn behind the antennae. */
export function drawMosquito(ctx, m, time, { scale = 1, ghost = false, mood = null, flower = false } = {}) {
  const cx = px(m.x, m.y);
  const bob = m.perched ? 0 : Math.sin(time * 7) * 2;
  const cy = py(m.x, m.y, m.z) + bob;
  const hx = (Math.cos(m.heading) - Math.sin(m.heading)) * 2;
  const hy = Math.cos(m.heading) + Math.sin(m.heading);
  const flip = hx < 0 ? -1 : 1;
  const tilt = Math.max(-0.55, Math.min(0.55, hy * 0.4)) + (m.perched ? -0.12 : Math.min(0.3, (m.pace ?? 0) * 0.25));

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(flip * scale, scale);
  ctx.rotate(tilt + (m.spin ?? 0));
  ctx.lineCap = "round";
  if (ghost) {
    ctx.globalAlpha = 0.4;
  }

  // Legs
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.3;
  const sway = m.perched ? 0 : Math.sin(time * 9) * 1.5;
  for (const [x, kx, ky, ex, ey] of [[2, 8, -3, 10, 9], [0, 4, -5, 5, 10], [-2, -4, -5, -6, 10], [-3, -9, -4, -13, 8]]) {
    ctx.beginPath();
    ctx.moveTo(x, 1);
    ctx.lineTo(kx, ky + 3);
    ctx.lineTo(ex + sway, ey + (m.perched ? -1 : 2));
    ctx.stroke();
  }

  // Abdomen, filling up with lunch
  const full = m.belly ?? 0;
  ctx.save();
  ctx.translate(-7, 1.5);
  ctx.rotate(0.22);
  ctx.beginPath();
  ctx.ellipse(-2 - full, 0, 8 + full * 2, 3.2 + full * 2.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = full > 0 ? "#b8433a" : "#6b6377";
  ctx.fill();
  ctx.strokeStyle = full > 0 ? "rgba(255,220,210,.55)" : "rgba(255,255,255,.35)";
  ctx.lineWidth = 1.2;
  for (const x of [-6, -2, 2]) {
    ctx.beginPath();
    ctx.moveTo(x - full, -2.6 - full * 1.6);
    ctx.lineTo(x - full, 2.6 + full * 1.6);
    ctx.stroke();
  }
  ctx.restore();

  // Thorax and head
  ctx.fillStyle = "#544c60";
  ctx.beginPath();
  ctx.ellipse(0, 0, 5.4, 4.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(6.4, 0.8, 3.5, 0, Math.PI * 2);
  ctx.fill();
  const wide = mood === "shock" ? 2.3 : 1.7;
  ctx.fillStyle = mood === "angry" ? "#ffd9a0" : "#fff6e4";
  ctx.beginPath();
  ctx.arc(7.4, 0, wide, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = mood === "angry" ? "#c8352d" : INK;
  ctx.beginPath();
  ctx.arc(7.9, mood === "sad" ? 0.6 : 0.1, mood === "shock" ? 0.6 : 0.85, 0, Math.PI * 2);
  ctx.fill();
  if (mood === "sad" || mood === "angry") {
    // A heavy lid does most of the acting.
    ctx.fillStyle = INK;
    ctx.beginPath();
    if (mood === "sad") {
      ctx.moveTo(5.2, 0.4);
      ctx.lineTo(9.4, -1.6);
      ctx.lineTo(9, -2.6);
      ctx.lineTo(5.4, -2.4);
    } else {
      ctx.moveTo(5.2, -1.7);
      ctx.lineTo(9.6, 0.2);
      ctx.lineTo(9.6, -2.6);
      ctx.lineTo(5.4, -2.8);
    }
    ctx.closePath();
    ctx.fill();
  }
  if (mood === "love") {
    ctx.fillStyle = "rgba(255,125,107,.8)";
    ctx.beginPath();
    ctx.arc(6, 2.4, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  if (flower) {
    ctx.fillStyle = "#ff8d8d";
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(4.2 + Math.cos(i * 1.257) * 1.5, -3.6 + Math.sin(i * 1.257) * 1.5, 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#f2c14e";
    ctx.beginPath();
    ctx.arc(4.2, -3.6, 1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Proboscis and antennae
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(9, 2.2);
  ctx.lineTo(18, 6.5);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(8.4, -1.5);
  ctx.quadraticCurveTo(12, -5, 15, -3.5);
  ctx.moveTo(7.6, -2);
  ctx.quadraticCurveTo(9, -7, 12.5, -7.5);
  ctx.stroke();

  // Wings
  const flap = m.perched ? 0.15 : Math.sin(time * 75) * 0.5;
  ctx.fillStyle = ghost ? "rgba(255,255,255,.5)" : "rgba(214,240,240,.72)";
  for (const s of [0, 1]) {
    ctx.save();
    ctx.translate(-1, -3.5);
    ctx.rotate(m.perched ? -2.75 + s * 0.28 : -1.95 + s * 0.55 + flap * (s ? -1 : 1));
    ctx.beginPath();
    ctx.ellipse(9, 0, 9.5, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
