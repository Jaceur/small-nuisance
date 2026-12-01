// A person's joints in world space, for each pose. Used for bite spots and for drawing.
// Local space: f = forwards, r = right, z = up.

const lerp = (a, b, k) => a + (b - a) * k;

/** Two-bone-ish elbow or knee: halfway, pushed out a little. */
const mid = (a, b, push = [0, 0, 0]) => [(a[0] + b[0]) / 2 + push[0], (a[1] + b[1]) / 2 + push[1], (a[2] + b[2]) / 2 + push[2]];

function standing(p, t, stride, pace) {
  const s = Math.sin(t * pace) * stride;
  const c = Math.cos(t * pace) * stride;
  const bob = Math.abs(Math.cos(t * pace)) * stride * 0.12;
  const z = bob;
  const j = {
    pelvis: [0, 0, 0.86 + z], chest: [0.02, 0, 1.28 + z], neck: [0.02, 0, 1.5 + z], head: [0.05, 0, 1.72 + z],
    hipL: [0, -0.11, 0.84 + z], hipR: [0, 0.11, 0.84 + z],
    footL: [s * 0.8, -0.12, 0.07 + Math.max(0, c) * 0.35], footR: [-s * 0.8, 0.12, 0.07 + Math.max(0, -c) * 0.35],
    shoulderL: [0.02, -0.25, 1.4 + z], shoulderR: [0.02, 0.25, 1.4 + z],
    handL: [-s * 0.6 + 0.08, -0.32, 0.85 + z + Math.abs(s) * 0.25], handR: [s * 0.6 + 0.08, 0.32, 0.85 + z + Math.abs(s) * 0.25],
  };
  j.kneeL = mid(j.hipL, j.footL, [0.1 + Math.max(0, c) * 0.25, 0, 0.02]);
  j.kneeR = mid(j.hipR, j.footR, [0.1 + Math.max(0, -c) * 0.25, 0, 0.02]);
  j.elbowL = mid(j.shoulderL, j.handL, [-0.08, -0.06, 0]);
  j.elbowR = mid(j.shoulderR, j.handR, [-0.08, 0.06, 0]);
  return j;
}

function seated(p, t, kind) {
  const b = Math.sin(t * 1.6) * 0.012;
  const doze = kind === "doze";
  const game = kind === "game";
  const droop = doze ? 0.14 + Math.sin(t * 1.1) * 0.03 : 0;
  const j = {
    pelvis: [-0.1, 0, 0.16], chest: [-0.14 + droop * 0.3, 0, 0.58 + b], neck: [-0.12 + droop * 0.6, 0, 0.8 + b], head: [-0.06 + droop, 0, 1.02 + b - droop * 0.5],
    hipL: [0, -0.13, 0.12], hipR: [0, 0.13, 0.12],
    kneeL: [0.52, -0.17, 0.1], kneeR: [0.52, 0.17, 0.1],
    footL: [0.6, -0.18, 0.06 - p.seat], footR: [0.6, 0.18, 0.06 - p.seat],
    shoulderL: [-0.12 + droop * 0.4, -0.27, 0.72 + b], shoulderR: [-0.12 + droop * 0.4, 0.27, 0.72 + b],
    handL: [0.4, -0.3, 0.3], handR: [0.4, 0.3, 0.3],
  };
  if (game) {
    const tap = Math.sin(t * 22) * 0.02;
    j.handL = [0.62, -0.18, 0.42 + tap];
    j.handR = [0.66, 0.16, 0.42 - tap];
    j.head = [0.06, 0, 1.0 + b];
    j.neck = [0, 0, 0.8 + b];
  }
  j.elbowL = mid(j.shoulderL, j.handL, [-0.06, -0.1, -0.08]);
  j.elbowR = mid(j.shoulderR, j.handR, [-0.06, 0.1, -0.08]);
  return j;
}

function lying(p, t, down) {
  const b = Math.sin(t * 1.4) * 0.015;
  const z = 0.12;
  const j = {
    pelvis: [0, 0, z], chest: [-0.5, 0, z + 0.06 + b], neck: [-0.72, 0, z + 0.06], head: [-0.95, 0, z + 0.1],
    hipL: [0.05, -0.12, z], hipR: [0.05, 0.12, z],
    kneeL: [0.55, -0.15, z + (down ? 0 : 0.2)], kneeR: [0.55, 0.15, z],
    footL: [1.02, -0.17, z], footR: [1.02, 0.17, z + (down ? 0.35 + Math.sin(t * 2) * 0.08 : 0)],
    shoulderL: [-0.62, -0.27, z + 0.04], shoulderR: [-0.62, 0.27, z + 0.04],
    handL: down ? [-1.0, -0.34, z] : [0.05, -0.4, z], handR: down ? [-1.0, 0.34, z] : [0.05, 0.4, z],
  };
  j.elbowL = mid(j.shoulderL, j.handL, [0, -0.1, 0]);
  j.elbowR = mid(j.shoulderR, j.handR, [0, 0.1, 0]);
  return j;
}

function inBed(p, t) {
  const b = Math.sin(t * 1.5) * 0.012;
  const j = {
    pelvis: [-0.7, 0, 0.16], chest: [-0.8, 0, 0.56 + b], neck: [-0.78, 0, 0.78 + b], head: [-0.72, 0, 1.0 + b],
    hipL: [-0.55, -0.13, 0.12], hipR: [-0.55, 0.13, 0.12],
    kneeL: [0.0, -0.16, 0.26], kneeR: [0.0, 0.16, 0.16],
    footL: [0.6, -0.17, 0.14], footR: [0.6, 0.17, 0.14],
    shoulderL: [-0.78, -0.27, 0.7 + b], shoulderR: [-0.78, 0.27, 0.7 + b],
    handL: [-0.32, -0.12, 0.5], handR: [-0.32, 0.12, 0.5],
  };
  j.elbowL = mid(j.shoulderL, j.handL, [0, -0.12, -0.1]);
  j.elbowR = mid(j.shoulderR, j.handR, [0, 0.12, -0.1]);
  return j;
}

export function skeleton(p) {
  const t = p.anim;
  let j;
  switch (p.pose) {
    case "doze": case "sit": case "game": j = seated(p, t, p.pose); break;
    case "lieUp": j = lying(p, t, false); break;
    case "lieDown": j = lying(p, t, true); break;
    case "bed": j = inBed(p, t); break;
    case "run": j = standing(p, t, 0.55, 9); break;
    case "walk": j = standing(p, t, 0.32, 6); break;
    default: j = standing(p, t * 0.4, 0.04, 4);
  }

  // Raise and drop the right arm for a swat.
  const sw = p.swat;
  if (sw && sw.phase !== "idle") {
    const up = [0.1, 0.35, j.shoulderR[2] + 0.62];
    const down = [0.85, 0.2, 0.35 - p.seat * 0.4];
    const k = sw.phase === "windup" ? Math.min(1, sw.t / (sw.length * 0.7)) : 1;
    j.handR = sw.phase === "windup" ? j.handR.map((v, i) => lerp(v, up[i], k)) : down;
    j.elbowR = mid(j.shoulderR, j.handR, [0, 0.1, 0]);
  }

  j.ear = [j.head[0] - 0.02, 0.2, j.head[2]];
  j.ankleL = mid(j.kneeL, j.footL).map((v, i) => lerp(v, j.footL[i], 0.55));
  j.ankleR = mid(j.kneeR, j.footR).map((v, i) => lerp(v, j.footR[i], 0.55));
  j.armL = mid(j.elbowL, j.handL);
  j.armR = mid(j.elbowR, j.handR);
  j.belly = mid(j.pelvis, j.chest, [0, 0, 0.16]);
  j.back = mid(j.pelvis, j.chest, [0, 0, 0.16]);

  const c = Math.cos(p.angle);
  const s = Math.sin(p.angle);
  const out = {};
  for (const [name, [f, r, z]] of Object.entries(j)) {
    out[name] = { x: p.x + f * c - r * s, y: p.y + f * s + r * c, z: z + p.seat };
  }
  return out;
}
