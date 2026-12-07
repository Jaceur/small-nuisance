// Isometric projection, flat-shaded shapes and back-to-front sorting.

export const TW = 32; // half a tile across
export const TH = 16; // half a tile down
export const ZH = 39; // one unit up
export const R = 45.25; // one unit of radius, in pixels

export const px = (x, y) => (x - y) * TW;
export const py = (x, y, z = 0) => (x + y) * TH - z * ZH;

const cache = new Map();
/** k > 0 lightens, k < 0 darkens. */
export function shade(hex, k) {
  const key = hex + k;
  let out = cache.get(key);
  if (!out) {
    const n = parseInt(hex.slice(1), 16);
    const to = k > 0 ? [255, 250, 235] : [38, 26, 52];
    const a = Math.abs(k);
    const mix = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v, i) => Math.round(v + (to[i] - v) * a));
    out = `rgb(${mix.join(",")})`;
    cache.set(key, out);
  }
  return out;
}

/** A hex colour part way from a to b. */
export function blend(a, b, k) {
  const q = Math.round(k * 20) / 20;
  const key = a + b + q;
  let out = cache.get(key);
  if (!out) {
    const n = [parseInt(a.slice(1), 16), parseInt(b.slice(1), 16)];
    out = `#${[16, 8, 0].map((s) => Math.round(((n[0] >> s) & 255) * (1 - q) + ((n[1] >> s) & 255) * q).toString(16).padStart(2, "0")).join("")}`;
    cache.set(key, out);
  }
  return out;
}

export function poly(ctx, pts, fill) {
  ctx.beginPath();
  pts.forEach(([x, y, z], i) => (i ? ctx.lineTo(px(x, y), py(x, y, z)) : ctx.moveTo(px(x, y), py(x, y, z))));
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
}

export function disc(ctx, x, y, z, r, fill) {
  ctx.beginPath();
  ctx.ellipse(px(x, y), py(x, y, z), r * R, (r * R) / 2, 0, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
}

/** No lighting: every face keeps the shape's own colour. */
const plain = (face, c) => c;

function box(ctx, b, c, f = plain) {
  const { x0, y0, z0, x1, y1, z1 } = b;
  if (z1 - z0 > 0.004) {
    poly(ctx, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], shade(f("y", c, b), -0.02));
    poly(ctx, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], shade(f("x", c, b), -0.17));
  }
  poly(ctx, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], shade(f("top", c, b), 0.14));
}

function cylinder(ctx, p, c, f = plain) {
  const bounds = { x0: p.x - p.r, x1: p.x + p.r, y0: p.y - p.r, y1: p.y + p.r, z0: p.z0, z1: p.z1 };
  const cx = px(p.x, p.y);
  const b = py(p.x, p.y, p.z0);
  const t = py(p.x, p.y, p.z1);
  const rb = p.r * R;
  const rt = p.rt * R;
  const big = Math.max(rb, rt);
  const body = () => {
    ctx.beginPath();
    ctx.ellipse(cx, b, rb, rb / 2, 0, 0, Math.PI);
    ctx.lineTo(cx - rt, t);
    ctx.ellipse(cx, t, rt, rt / 2, 0, Math.PI, 0);
    ctx.closePath();
  };
  if (p.z1 - p.z0 > 0.004) {
    const g = ctx.createLinearGradient(cx - big, 0, cx + big, 0);
    g.addColorStop(0, shade(f("y", c, bounds), -0.02));
    g.addColorStop(0.58, shade(f("y", c, bounds), -0.02));
    g.addColorStop(0.6, shade(f("x", c, bounds), -0.17));
    g.addColorStop(1, shade(f("x", c, bounds), -0.17));
    body();
    ctx.fillStyle = g;
    ctx.fill();
  }
  if (rt > 1) {
    ctx.beginPath();
    ctx.ellipse(cx, t, rt, rt / 2, 0, 0, Math.PI * 2);
    ctx.fillStyle = shade(f("top", c, bounds), 0.14);
    ctx.fill();
  }
}

export function ball(ctx, x, y, z, r, c, f = plain) {
  const cx = px(x, y);
  const cy = py(x, y, z);
  const q = r * R;
  const bounds = { x0: x - r, x1: x + r, y0: y - r, y1: y + r, z0: z - r, z1: z + r };
  ctx.beginPath();
  ctx.arc(cx, cy, q, 0, Math.PI * 2);
  ctx.fillStyle = shade(f("x", c, bounds), -0.15);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  ctx.arc(cx - q * 0.22, cy - q * 0.24, q * 0.98, 0, Math.PI * 2);
  ctx.fillStyle = shade(f("top", c, bounds), 0.04);
  ctx.fill();
  ctx.restore();
}

function tent(ctx, b, c0, f = plain) {
  const { x0, y0, x1, y1, z1 } = b;
  const c = c0;
  const t = (face) => f(face, c, b);
  const xm = (x0 + x1) / 2;
  const ym = (y0 + y1) / 2;
  if (!b.swap) {
    poly(ctx, [[x0, y0, 0], [x1, y0, 0], [x1, ym, z1], [x0, ym, z1]], shade(t("top"), 0.18));
    poly(ctx, [[x0, y1, 0], [x1, y1, 0], [x1, ym, z1], [x0, ym, z1]], shade(t("y"), 0.04));
    poly(ctx, [[x1, y0, 0], [x1, y1, 0], [x1, ym, z1]], shade(t("x"), -0.22));
    poly(ctx, [[x1, ym - 0.3, 0], [x1, ym + 0.3, 0], [x1, ym, z1 * 0.8]], shade(c, -0.5));
  } else {
    poly(ctx, [[x0, y0, 0], [x0, y1, 0], [xm, y1, z1], [xm, y0, z1]], shade(t("top"), 0.18));
    poly(ctx, [[x1, y0, 0], [x1, y1, 0], [xm, y1, z1], [xm, y0, z1]], shade(t("x"), -0.16));
    poly(ctx, [[x0, y1, 0], [x1, y1, 0], [xm, y1, z1]], shade(t("y"), 0.02));
    poly(ctx, [[xm - 0.3, y1, 0], [xm + 0.3, y1, 0], [xm, y1, z1 * 0.8]], shade(c, -0.5));
  }
}

/** `faces`, if given, is (face, colour, bounds) => colour: how each face is lit. */
export function drawPrim(ctx, p, color = p.c, faces = plain) {
  if (p.t === "box") box(ctx, p, color, faces);
  else if (p.t === "cyl") cylinder(ctx, p, color, faces);
  else if (p.t === "ball") ball(ctx, p.x, p.y, p.z, p.r, color, faces);
  else tent(ctx, p, color, faces);
}

export function primBounds(p) {
  if (p.t === "box" || p.t === "tent") return p;
  if (p.t === "ball") return { x0: p.x - p.r * 0.7, x1: p.x + p.r * 0.7, y0: p.y - p.r * 0.7, y1: p.y + p.r * 0.7, z0: p.z - p.r * 0.7, z1: p.z + p.r * 0.7 };
  const r = Math.max(p.r, p.rt) * 0.75;
  return { x0: p.x - r, x1: p.x + r, y0: p.y - r, y1: p.y + r, z0: p.z0, z1: p.z1 };
}

const E = 0.001;
/** 1 if a must be drawn before b, -1 if after, 0 if it makes no difference. */
function order(a, b) {
  // Nowhere near each other on screen?
  if (a.x1 - a.y0 <= b.x0 - b.y1 || b.x1 - b.y0 <= a.x0 - a.y1) return 0;
  const before = a.x1 <= b.x0 + E || a.y1 <= b.y0 + E || a.z1 <= b.z0 + E;
  const after = b.x1 <= a.x0 + E || b.y1 <= a.y0 + E || b.z1 <= a.z0 + E;
  if (before && !after) return 1;
  if (after && !before) return -1;
  if (before && after) return 0;
  const d = a.x0 + a.x1 + a.y0 + a.y1 + a.z0 + a.z1 - (b.x0 + b.x1 + b.y0 + b.y1 + b.z0 + b.z1);
  return d < 0 ? 1 : -1;
}

/** Back-to-front order for things with x0..z1 bounds. */
export function sortIso(list, bounds = (o) => o) {
  const n = list.length;
  const b = list.map(bounds);
  const behind = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const o = order(b[i], b[j]);
      if (o === 1) behind[j].push(i);
      else if (o === -1) behind[i].push(j);
    }
  }
  const seen = new Uint8Array(n);
  const out = [];
  const visit = (i) => {
    if (seen[i]) return;
    seen[i] = 1;
    for (const k of behind[i]) visit(k);
    out.push(list[i]);
  };
  const start = [...b.keys()].sort((i, j) => b[i].x0 + b[i].y0 + b[i].z0 - (b[j].x0 + b[j].y0 + b[j].z0));
  for (const i of start) visit(i);
  return out;
}
