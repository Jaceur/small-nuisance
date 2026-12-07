// Draws one frame of a World onto a canvas.
import { R, ball, disc, drawPrim, poly, primBounds, px, py, shade, sortIso } from "./iso.js";
import { drawMosquito, drawPerson, personBounds } from "./characters.js";
import { animalBounds, drawAnimal } from "./animal.js";
import { skeleton } from "./body.js";
import { PROPS, placePrim } from "./furniture.js";
import { faceTinter, filterFor, lightShapes, sunShadow } from "./lighting.js";
import { Debris, bitBounds, drawBit, drawBitShadow } from "./debris.js";

const INK = "#3a3340";
const CREAM = "#fff6e4";
const TERRA = "#c8553d";
const TEAL = "#2f7f7a";
const FONT = '"Red Hat Text", "Trebuchet MS", system-ui, sans-serif';
const WALL = 2.5;
const PICTURES = ["#c8664a", "#4f918c", "#e0a458", "#5b5f97"];

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.cam = { x: 0, y: 0, scale: 1, ready: false };
    this.shake = 0;
    this.flash = 0;
    this.kick = 0; // a quick zoom when something big scores
    this.debris = new Debris(); // gibs from broken things, for the room on screen
    this.calm = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    this.resize();
  }
  resize() {
    this.dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    this.w = this.canvas.clientWidth || 960;
    this.h = this.canvas.clientHeight || 600;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.cam.ready = false;
  }
  reset() {
    this.cam.ready = false;
  }
  toScreen(x, y, z = 0) {
    const c = this.cam;
    return [(px(x, y) - c.x) * c.scale + this.w / 2, (py(x, y, z) - c.y) * c.scale + this.h / 2];
  }

  camera(world, dt) {
    const L = world.level;
    const top = -(WALL + 0.4) * 39;
    const bottom = (L.w + L.h) * 16 + 30;
    const wide = (L.w + L.h) * 32 + 40;
    const padX = this.w < 700 ? 8 : 40;
    const fit = Math.min((this.w - padX * 2) / wide, (this.h - 96) / (bottom - top));
    const small = fit < 0.8;
    let scale = Math.min(1.9, Math.max(0.8, fit));
    let x = px(L.w / 2, L.h / 2);
    let y = (top + bottom) / 2 - 6;
    if (small) {
      const halfW = this.w / 2 / scale;
      const halfH = this.h / 2 / scale;
      const fx = px(world.player.x, world.player.y);
      const fy = py(world.player.x, world.player.y, 1);
      const minX = -L.h * 32 - 30;
      const maxX = L.w * 32 + 30;
      x = wide < halfW * 2 ? x : Math.max(minX + halfW, Math.min(maxX - halfW, fx));
      y = bottom - top < halfH * 2 - 120 ? y : Math.max(top + halfH - 80, Math.min(bottom - halfH + 80, fy));
    }
    if (this.aside && this.w > 900) x -= 120 / scale; // make room for a card on the left
    if (world.phase === "bite") {
      // Close in, with the victim beside the dial (or above it on a phone).
      scale = Math.max(scale * 1.9, 2.2);
      const beside = this.w > 760;
      x = px(world.player.x, world.player.y) + (beside ? 170 / scale : 0);
      y = py(world.player.x, world.player.y, world.player.z) + (beside ? -20 : 150) / scale;
    }
    const c = this.cam;
    if (!c.ready) Object.assign(c, { x, y, scale, ready: true });
    const k = 1 - Math.exp(-5 * dt);
    c.x += (x - c.x) * k;
    c.y += (y - c.y) * k;
    c.scale += (scale - c.scale) * k;
  }

  draw(world, dt, { hud = true } = {}) {
    const ctx = this.ctx;
    const L = world.level;
    const th = L.theme;
    this.camera(world, dt);
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    this.kick = Math.max(0, this.kick - dt * 4);
    if (this.debrisFor !== world) {
      this.debris.clear();
      this.debrisFor = world;
    }
    this.debris.update(L, dt);
    const c = this.cam;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = th.bg;
    ctx.fillRect(0, 0, this.w, this.h);

    let sx = 0;
    let sy = 0;
    if (this.shake > 0 && !this.calm) {
      sx = Math.sin(world.time * 91) * this.shake * 9;
      sy = Math.cos(world.time * 77) * this.shake * 7;
    }
    ctx.translate(this.w / 2 + sx, this.h / 2 + sy);
    const zoom = c.scale * (1 + (this.calm ? 0 : this.kick * this.kick * 0.045));
    ctx.scale(zoom, zoom);
    ctx.translate(-c.x, -c.y);

    this.ground(world);
    this.walls(world);
    this.shapes = (L.light ?? "day") === "day" ? [] : lightShapes(world);
    this.floorLight(world);
    this.cone(world);
    this.floorMarks(world);
    this.floorBits(world);
    if (L.net && !L.net.torn) this.net(world, false);
    this.things(world);
    this.dust();
    if (L.net && !L.net.torn) this.net(world, true);
    this.clouds(world);
    this.overlays(world);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (world.wind > 0 && hud) this.windStreaks(world);
    this.words();
    if (hud) this.labels(world);
    if (world.phase === "bite") this.dial(world);
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(200,85,61,${this.flash * 0.45})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }
  }

  // --- The room -----------------------------------------------------------
  ground(world) {
    const ctx = this.ctx;
    const L = world.level;
    const th = L.theme;
    const { w, h } = L;
    const thick = 0.45;
    // Slab sides, so the room sits on the page like a model.
    poly(ctx, [[0, h, 0], [w, h, 0], [w, h, -thick], [0, h, -thick]], shade(th.floor, -0.22));
    poly(ctx, [[w, 0, 0], [w, h, 0], [w, h, -thick], [w, 0, -thick]], shade(th.floor, -0.34));
    poly(ctx, [[0, 0, 0], [w, 0, 0], [w, h, 0], [0, h, 0]], th.floor);

    const style = th.floorStyle;
    if (style === "lab") {
      // Plain white tiles, a grey grid, and a hazard border.
      ctx.strokeStyle = "rgba(60,60,70,.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 1; x < w; x++) {
        ctx.moveTo(px(x, 0), py(x, 0));
        ctx.lineTo(px(x, h), py(x, h));
      }
      for (let y = 1; y < h; y++) {
        ctx.moveTo(px(0, y), py(0, y));
        ctx.lineTo(px(w, y), py(w, y));
      }
      ctx.stroke();
      const band = 0.28;
      for (let a = 0; a < w; a += 0.5) {
        poly(ctx, [[a, h - band, 0], [Math.min(w, a + 0.25), h - band, 0], [Math.min(w, a + 0.25 + band), h, 0], [Math.min(w, a + band), h, 0]], "#33333b");
        poly(ctx, [[a + 0.25, h - band, 0], [Math.min(w, a + 0.5), h - band, 0], [Math.min(w, a + 0.5 + band), h, 0], [Math.min(w, a + 0.25 + band), h, 0]], "#f2c230");
      }
      for (let a = 0; a < h - band; a += 0.5) {
        poly(ctx, [[w - band, a, 0], [w - band, Math.min(h, a + 0.25), 0], [w, Math.min(h, a + 0.25 + band), 0], [w, Math.min(h, a + band), 0]], "#33333b");
        poly(ctx, [[w - band, a + 0.25, 0], [w - band, Math.min(h, a + 0.5), 0], [w, Math.min(h, a + 0.5 + band), 0], [w, Math.min(h, a + 0.25 + band), 0]], "#f2c230");
      }
      if (L.start) {
        const s = L.start;
        poly(ctx, [[s.x - 0.6, s.y - 0.6, 0.005], [s.x + 0.6, s.y - 0.6, 0.005], [s.x + 0.6, s.y + 0.6, 0.005], [s.x - 0.6, s.y + 0.6, 0.005]], "#f2c230");
        poly(ctx, [[s.x - 0.45, s.y - 0.45, 0.006], [s.x + 0.45, s.y - 0.45, 0.006], [s.x + 0.45, s.y + 0.45, 0.006], [s.x - 0.45, s.y + 0.45, 0.006]], "#f6f6f3");
      }
    } else if (style === "checker") {
      for (let y = 0; y < h; y++) for (let x = (y % 2); x < w; x += 2) poly(ctx, [[x, y, 0], [x + 1, y, 0], [x + 1, y + 1, 0], [x, y + 1, 0]], th.floorB);
    } else if (style === "planks") {
      for (let y = 0; y < h; y++) {
        if (y % 2) poly(ctx, [[0, y, 0], [w, y, 0], [w, y + 1, 0], [0, y + 1, 0]], th.floorB);
        for (let x = (y * 1.7) % 3; x < w; x += 3.4) poly(ctx, [[x, y, 0], [x + 0.03, y, 0], [x + 0.03, y + 1, 0], [x, y + 1, 0]], shade(th.floor, -0.12));
      }
    } else if (style === "rubber" || style === "concrete") {
      const n = style === "rubber" ? 2 : 4;
      for (let y = 0; y < h; y += n) for (let x = 0; x < w; x += n) {
        if ((x / n + y / n) % 2 === 0) poly(ctx, [[x, y, 0], [Math.min(w, x + n), y, 0], [Math.min(w, x + n), Math.min(h, y + n), 0], [x, Math.min(h, y + n), 0]], th.floorB);
      }
      if (style === "concrete") {
        for (let i = 0; i < w; i += 0.8) poly(ctx, [[i, h - 0.35, 0], [Math.min(w, i + 0.4), h - 0.35, 0], [Math.min(w, i + 0.4), h - 0.1, 0], [i, h - 0.1, 0]], th.trim);
      }
    } else if (style === "grass") {
      for (const t of L.tufts) {
        const x = px(t.x, t.y);
        const y = py(t.x, t.y);
        ctx.strokeStyle = shade(th.floor, t.k > 0.5 ? -0.14 : 0.16);
        ctx.lineWidth = 1.6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x - 3, y);
        ctx.lineTo(x - 5, y - 5);
        ctx.moveTo(x, y);
        ctx.lineTo(x, y - 7);
        ctx.moveTo(x + 3, y);
        ctx.lineTo(x + 5, y - 5);
        ctx.stroke();
      }
    } else {
      for (let y = 0.5; y < h; y++) for (let x = 0.5; x < w; x++) disc(ctx, x, y, 0, 0.06, th.floorB);
    }
    if (L.rugRect) {
      const r = L.rugRect;
      const x0 = Math.max(0.2, r.x0);
      const y0 = Math.max(0.2, r.y0);
      const x1 = Math.min(w - 0.2, r.x1);
      const y1 = Math.min(h - 0.2, r.y1);
      poly(ctx, [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], th.rug);
      const m = 0.18;
      poly(ctx, [[x0 + m, y0 + m, 0], [x1 - m, y0 + m, 0], [x1 - m, y1 - m, 0], [x0 + m, y1 - m, 0]], th.rugB);
      poly(ctx, [[x0 + m * 2, y0 + m * 2, 0], [x1 - m * 2, y0 + m * 2, 0], [x1 - m * 2, y1 - m * 2, 0], [x0 + m * 2, y1 - m * 2, 0]], th.rug);
    }
  }

  walls(world) {
    const ctx = this.ctx;
    const L = world.level;
    const th = L.theme;
    const { w, h } = L;
    const open = [L.entry, L.exit];
    const n = open.find((o) => o.wall === "n");
    const ww = open.find((o) => o.wall === "w");
    if (th.outdoor === "fence") {
      const plank = (a, wall, o) => {
        if (Math.abs(a + 0.2 - o.at) < 0.85) return;
        const tall = 1.15 + ((a * 7) % 3) * 0.03;
        if (wall === "n") drawPrim(ctx, { t: "box", x0: a, y0: -0.12, x1: a + 0.36, y1: -0.02, z0: 0, z1: tall, c: th.wall });
        else drawPrim(ctx, { t: "box", x0: -0.12, y0: a, x1: -0.02, y1: a + 0.36, z0: 0, z1: tall, c: th.wallB });
      };
      for (let a = 0; a < w - 0.3; a += 0.4) plank(a, "n", n);
      for (let a = 0; a < h - 0.3; a += 0.4) plank(a, "w", ww);
    } else if (th.outdoor === "pines") {
      const trees = [];
      for (let a = 0.2; a < w; a += 0.75) if (Math.abs(a - n.at) > 1) trees.push([a, -0.5 - ((a * 3.7) % 0.5)]);
      for (let a = 0.2; a < h; a += 0.75) if (Math.abs(a - ww.at) > 1) trees.push([-0.5 - ((a * 2.9) % 0.5), a]);
      trees.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
      for (const [x, y] of trees) {
        const s = 0.8 + (((x + 3) * 5.3 + (y + 3) * 2.7) % 1) * 0.5;
        drawPrim(ctx, { t: "cyl", x, y, r: 0.55 * s, rt: 0.2 * s, z0: 0.2, z1: 1.2 * s, c: th.wallB });
        drawPrim(ctx, { t: "cyl", x, y, r: 0.42 * s, rt: 0.02, z0: 1 * s, z1: 2.6 * s, c: th.wall });
      }
    } else {
      const t = 0.14;
      poly(ctx, [[0, 0, 0], [w, 0, 0], [w, 0, WALL], [0, 0, WALL]], th.wall);
      poly(ctx, [[0, 0, 0], [0, h, 0], [0, h, WALL], [0, 0, WALL]], th.wallB);
      poly(ctx, [[-t, -t, WALL], [w, -t, WALL], [w, 0, WALL], [0, 0, WALL], [0, h, WALL], [-t, h, WALL]], shade(th.wall, 0.35));
      poly(ctx, [[w, -t, 0], [w, 0, 0], [w, 0, WALL], [w, -t, WALL]], shade(th.wall, -0.25));
      poly(ctx, [[-t, h, 0], [0, h, 0], [0, h, WALL], [-t, h, WALL]], shade(th.wallB, -0.12));
      poly(ctx, [[0, 0, 0], [w, 0, 0], [w, 0, 0.16], [0, 0, 0.16]], th.trim);
      poly(ctx, [[0, 0, 0], [0, h, 0], [0, h, 0.16], [0, 0, 0.16]], shade(th.trim, -0.08));
      if (th.hazard) {
        // Black and yellow skirting.
        for (let a = 0; a < w; a += 0.4) poly(ctx, [[a, 0, 0], [Math.min(w, a + 0.2), 0, 0], [Math.min(w, a + 0.32), 0, 0.22], [Math.min(w, a + 0.12), 0, 0.22]], "#33333b");
        for (let a = 0; a < h; a += 0.4) poly(ctx, [[0, a, 0], [0, Math.min(h, a + 0.2), 0], [0, Math.min(h, a + 0.32), 0.22], [0, Math.min(h, a + 0.12), 0.22]], "#2b2b33");
      }
      for (const d of th.signs ? [] : L.decor) {
        const s = d.size;
        const q = (a, z) => (d.wall === "n" ? [a, 0, z + (a - d.at) * d.tilt] : [0, a, z + (a - d.at) * d.tilt]);
        poly(ctx, [q(d.at - s, 1.3), q(d.at + s, 1.3), q(d.at + s, 1.3 + s * 1.7), q(d.at - s, 1.3 + s * 1.7)], th.trim);
        const i = s * 0.75;
        poly(ctx, [q(d.at - i, 1.3 + s * 0.25), q(d.at + i, 1.3 + s * 0.25), q(d.at + i, 1.3 + s * 1.45), q(d.at - i, 1.3 + s * 1.45)], PICTURES[d.hue]);
        poly(ctx, [q(d.at - i, 1.3 + s * 0.25), q(d.at + i, 1.3 + s * 0.25), q(d.at + i * 0.1, 1.3 + s)], shade(PICTURES[d.hue], -0.25));
      }
    }
    if (th.signs) {
      // Warning signs instead of pictures.
      for (const d of L.decor) {
        const q = (a, z) => (d.wall === "n" ? [a, 0, z] : [0, a, z]);
        const s = d.size * 1.2;
        poly(ctx, [q(d.at - s, 1.3), q(d.at + s, 1.3), q(d.at, 1.3 + s * 1.9)], "#33333b");
        poly(ctx, [q(d.at - s * 0.8, 1.36), q(d.at + s * 0.8, 1.36), q(d.at, 1.3 + s * 1.62)], "#f2c230");
        poly(ctx, [q(d.at - 0.03, 1.62), q(d.at + 0.03, 1.62), q(d.at + 0.03, 1.3 + s * 1.2), q(d.at - 0.03, 1.3 + s * 1.2)], "#33333b");
        poly(ctx, [q(d.at - 0.03, 1.45), q(d.at + 0.03, 1.45), q(d.at + 0.03, 1.52), q(d.at - 0.03, 1.52)], "#33333b");
      }
    }
    for (const o of open) this.opening(world, o);
  }

  opening(world, o) {
    const ctx = this.ctx;
    const th = world.level.theme;
    const go = world.phase === "escape" && o === world.level.exit;
    const q = (a, z) => (o.wall === "n" ? [a, 0, z] : [0, a, z]);
    const { at } = o;
    const pulse = 0.5 + 0.5 * Math.sin(world.time * 5);
    if (th.outdoor) {
      for (const s of [-0.85, 0.85]) {
        const [x, y] = o.wall === "n" ? [at + s, -0.07] : [-0.07, at + s];
        drawPrim(ctx, { t: "cyl", x, y, r: 0.09, rt: 0.09, z0: 0, z1: 1.45, c: th.trim });
        ball(ctx, x, y, 1.5, 0.12, go ? "#f2c14e" : th.trim);
      }
      if (go) {
        poly(ctx, [q(at - 0.8, 0), q(at + 0.8, 0), q(at + 0.8, 1.4), q(at - 0.8, 1.4)], `rgba(255,240,180,${0.35 + pulse * 0.3})`);
      }
    } else {
      poly(ctx, [q(at - 0.95, 0.85), q(at + 0.95, 0.85), q(at + 0.95, 2.25), q(at - 0.95, 2.25)], th.trim);
      const night = th.night || world.level.light === "night";
      poly(ctx, [q(at - 0.82, 0.98), q(at + 0.82, 0.98), q(at + 0.82, 2.12), q(at - 0.82, 2.12)], go ? "#fff1b8" : night ? "#2a3560" : th.sky);
      if (!night) {
        poly(ctx, [q(at - 0.82, 0.98), q(at + 0.82, 0.98), q(at + 0.82, 1.25), q(at + 0.2, 1.4), q(at - 0.4, 1.2), q(at - 0.82, 1.3)], go ? "#e9d68c" : "#93b98c");
      } else {
        for (const [a, z] of [[-0.5, 1.8], [0.1, 1.5], [0.5, 1.95], [-0.2, 2]]) poly(ctx, [q(at + a, z), q(at + a + 0.05, z), q(at + a + 0.05, z + 0.05), q(at + a, z + 0.05)], "#e7e1ea");
      }
      // Open at the bottom: a raised sash.
      poly(ctx, [q(at - 0.82, 1.55), q(at + 0.82, 1.55), q(at + 0.82, 1.63), q(at - 0.82, 1.63)], th.trim);
      poly(ctx, [q(at - 0.03, 1.6), q(at + 0.03, 1.6), q(at + 0.03, 2.12), q(at - 0.03, 2.12)], th.trim);
      const sill = o.wall === "n" ? { x0: at - 1, y0: 0, x1: at + 1, y1: 0.16 } : { x0: 0, y0: at - 1, x1: 0.16, y1: at + 1 };
      drawPrim(ctx, { t: "box", ...sill, z0: 0.8, z1: 0.88, c: th.trim });
    }
    if (go) {
      for (let i = 0; i < 3; i++) {
        const d = 0.5 + i * 0.55;
        const [x, y] = o.wall === "n" ? [at, d] : [d, at];
        const a = (1 - ((world.time * 1.6 + i / 3) % 1)) * 0.8;
        disc(ctx, x, y, 0.01, 0.3 - i * 0.05, `rgba(255,236,160,${a})`);
      }
    }
  }

  cone(world, outline = false) {
    const p = world.person;
    if (p.sight <= 0 || p.bitten) return;
    const ctx = this.ctx;
    const L = world.level;
    const half = (p.fov * Math.PI) / 360;
    const n = Math.max(10, Math.round(p.fov / 4));
    const range = world.def.range;
    ctx.beginPath();
    ctx.moveTo(px(p.x, p.y), py(p.x, p.y));
    for (let i = 0; i <= n; i++) {
      const a = p.gaze - half + (i / n) * half * 2;
      const d = L.cast(p.x, p.y, a, range);
      const x = p.x + Math.cos(a) * d;
      const y = p.y + Math.sin(a) * d;
      ctx.lineTo(px(x, y), py(x, y));
    }
    ctx.closePath();
    const hot = p.susp / 100;
    const g = ctx.createRadialGradient(px(p.x, p.y), py(p.x, p.y), 10, px(p.x, p.y), py(p.x, p.y), range * R);
    const col = p.state === "hunt" ? "200,70,50" : hot > 0.4 ? "224,140,60" : L.theme.night || L.light === "night" ? "225,230,255" : "255,222,130";
    g.addColorStop(0, `rgba(${col},${0.72})`);
    g.addColorStop(0.75, `rgba(${col},0.3)`);
    g.addColorStop(1, `rgba(${col},0.16)`);
    if (outline) {
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = `rgba(${col},0.7)`;
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.lineJoin = "round";
    ctx.strokeStyle = `rgba(${col},${0.75})`;
    ctx.stroke();
  }

  floorMarks(world) {
    const ctx = this.ctx;
    const L = world.level;
    const p = world.person;
    const pl = world.player;
    // Soft contact shadows. In daylight they fall down and to the right; at night and at sunset
    // the lights and the sun throw the real shadows, so these just sit underneath.
    const lit = (L.light ?? "day") !== "day";
    for (const it of L.items) {
      if (!it.prims.length) continue;
      const m = 0.05;
      const o = lit ? -0.06 : 0.12;
      const s = lit ? 0.04 : 0.1;
      poly(ctx, [[it.x0 - (lit ? 0.06 : -m), it.y0 + (lit ? -0.06 : m + s), 0], [it.x1 + o, it.y0 + (lit ? -0.06 : m + s), 0], [it.x1 + o, it.y1 + o, 0], [it.x0 - (lit ? 0.06 : -m), it.y1 + o, 0]], "rgba(40,26,50,.10)");
    }
    if (!p.rest) disc(ctx, p.x, p.y, 0, 0.36, "rgba(40,26,50,.2)");

    for (const h of world.hazards) {
      if (h.kind === "gust") continue;
      disc(ctx, h.x, h.y, 0.01, h.r * 0.95, null);
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = h.kind === "spray" ? "rgba(120,160,40,.8)" : "rgba(255,255,255,.7)";
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // The animal, about to pounce.
    const a = world.animal;
    if (a && a.state === "crouch") {
      const k = a.t / a.windup;
      disc(ctx, a.target.x, a.target.y, 0.01, a.reach * 1.4, "rgba(224,140,60,.22)");
      disc(ctx, a.target.x, a.target.y, 0.01, a.reach * 1.4 * k, "rgba(224,140,60,.45)");
    }
    if (a && a.state !== "leap") disc(ctx, a.x, a.y, 0, 0.28, "rgba(40,26,50,.18)");
    const sw = p.swat;
    if (sw.phase === "windup") {
      const k = sw.t / sw.length;
      disc(ctx, sw.x, sw.y, 0.01, sw.r, "rgba(200,70,50,.22)");
      disc(ctx, sw.x, sw.y, 0.01, sw.r * k, "rgba(200,70,50,.42)");
      disc(ctx, sw.x, sw.y, 0.01, sw.r, null);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(170,50,35,.9)";
      ctx.stroke();
    }
    for (const f of world.puffs) {
      const k = f.t / f.life;
      disc(ctx, f.x, f.y, 0.01, f.r * (0.7 + k * 0.7), null);
      ctx.lineWidth = 5 * (1 - k);
      ctx.strokeStyle = `rgba(255,246,228,${1 - k})`;
      ctx.stroke();
    }
    // Places to hide, when it matters.
    if ((world.showHides || world.guideHides) && (world.phase === "play" || world.phase === "escape")) {
      for (const s of world.hideSpots) {
        const k = 0.5 + 0.5 * Math.sin(world.time * 3 + s.x);
        disc(ctx, s.x, s.y, 0.01, 0.34, `rgba(47,140,130,${0.22 + k * 0.12})`);
        disc(ctx, s.x, s.y, 0.01, 0.34, null);
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = "rgba(47,127,122,.85)";
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (world.guide?.ring && !world.guide.hoop) {
      const g = world.guide;
      const k = (world.time * 1.2) % 1;
      disc(ctx, g.x, g.y, 0.01, 0.55, "rgba(255,206,115,.35)");
      disc(ctx, g.x, g.y, 0.01, 0.3 + k * 0.5, null);
      ctx.lineWidth = 3;
      ctx.strokeStyle = `rgba(224,128,60,${1 - k})`;
      ctx.stroke();
    }
    // The mosquito's shadow falls on whatever is below.
    disc(ctx, pl.x, pl.y, 0.01, 0.17, "rgba(40,26,50,.32)");
  }

  things(world) {
    const ctx = this.ctx;
    const L = world.level;
    const list = [];
    for (const it of L.items) {
      if (!it.prims.length) continue;
      it.sorted ??= sortIso(it.prims, primBounds);
      const faces = this.faces(world, it);
      list.push({ x0: it.x0, y0: it.y0, x1: it.x1, y1: it.y1, z0: 0, z1: it.h, draw: () => {
          const shook = this.wobble(world, it);
          for (const p of it.sorted) {
            if (p.glow) drawPrim(ctx, p, this.glowColor(world, p));
            else drawPrim(ctx, p, p.c, faces);
          }
          if (it.cracks && !it.broken) this.cracks(it);
          if (shook) ctx.restore();
        },
      });
    }
    for (const pr of L.props) {
      const prims = PROPS[pr.kind].prims(pr.done, pr.t < 4 || pr.kind === "radio" ? pr.t : 0);
      const kick = pr.done ? Math.max(0, 0.25 - pr.t) * 1.2 : 0;
      list.push({
        x0: pr.x - 0.28, y0: pr.y - 0.28, x1: pr.x + 0.28, y1: pr.y + 0.28, z0: pr.z, z1: pr.z + (pr.kind === "lamp" ? 1.5 : 0.6),
        draw: () => {
          const glowing = pr.kind === "lamp" && !pr.done;
          const faces = this.faces(world, { x0: pr.x - 0.25, x1: pr.x + 0.25, y0: pr.y - 0.25, y1: pr.y + 0.25 });
          for (const p of sortIso(prims, primBounds)) {
            const q = placePrim(p, pr.x, pr.y, false);
            const lift = pr.z + kick;
            const at = p.t === "ball" ? { ...q, z: q.z + lift } : { ...q, z0: q.z0 + lift, z1: q.z1 + lift };
            if (glowing) drawPrim(ctx, at);
            else drawPrim(ctx, at, p.c, faces);
          }
        },
      });
    }
    const filtered = (x, y, fn) => () => {
      ctx.save();
      ctx.filter = filterFor(L.light ?? "day", this.shapes, x, y);
      fn();
      ctx.restore();
    };
    list.push({ ...personBounds(world.person), draw: filtered(world.person.x, world.person.y, () => drawPerson(ctx, world.person, world.time)) });
    if (world.animal) list.push({ ...animalBounds(world.animal), draw: filtered(world.animal.x, world.animal.y, () => drawAnimal(ctx, world.animal, world.time)) });
    const pl = world.player;
    const gone = world.phase === "done" || (world.phase === "hurt" && world.phaseT > 0.12);
    if (!gone) {
      const onSkin = world.phase === "bite";
      list.push({
        x0: pl.x - 0.1 + (onSkin ? 1 : 0), y0: pl.y - 0.1 + (onSkin ? 1 : 0), x1: pl.x + 0.1 + (onSkin ? 1 : 0), y1: pl.y + 0.1 + (onSkin ? 1 : 0), z0: pl.z - 0.05 + (onSkin ? 1 : 0), z1: pl.z + 0.15 + (onSkin ? 1 : 0),
        draw: () => drawMosquito(ctx, pl, world.time, { flower: true }),
      });
    }
    for (const b of this.debris.sorted()) list.push({ ...bitBounds(b), draw: () => drawBit(ctx, b) });
    for (const o of sortIso(list)) o.draw();
    if (world.phase === "hurt" && world.cause !== "air") this.splat(world);
  }

  // --- Breaking things ------------------------------------------------------
  /** Colours bits for the light where they start. */
  bitTint(world, x, y) {
    const rect = { x0: x - 0.1, x1: x + 0.1, y0: y - 0.1, y1: y + 0.1 };
    const f = this.faces(world, rect);
    return (c) => f("top", c, { ...rect, z0: 0, z1: 0 });
  }
  /** A prop smashes. `big` for an own goal: more of everything. */
  shatter(world, prop, big = false) {
    if (!PROPS[prop.kind].knock) return;
    this.debris.shatter(prop, { big, tint: this.bitTint(world, prop.x, prop.y) });
  }
  /** A hard knock on furniture: splinters, a wobble and a new crack in the top. */
  chip(world, e) {
    const it = e.item;
    this.debris.chip(it, e.x, e.y, e.z, this.bitTint(world, e.x, e.y));
    if (e.last) return;
    const cracks = (it.cracks ??= []);
    let x = e.x;
    let y = e.y;
    const line = [[x, y]];
    let a = Math.random() * Math.PI * 2;
    for (let i = 0; i < 4; i++) {
      a += (Math.random() - 0.5) * 1.4;
      x = Math.max(it.x0 + 0.05, Math.min(it.x1 - 0.05, x + Math.cos(a) * 0.22));
      y = Math.max(it.y0 + 0.05, Math.min(it.y1 - 0.05, y + Math.sin(a) * 0.22));
      line.push([x, y]);
    }
    cracks.push(line);
  }
  /** Furniture gives way. */
  wreck(world, e) {
    this.debris.wreck(e.item, e.colors, e.z, this.bitTint(world, e.x, e.y));
  }
  /** Squash and stretch for a moment after a knock. Returns true if the context needs restoring. */
  wobble(world, it) {
    if (it.hitT == null || this.calm) return false;
    const k = (world.time - it.hitT) / 0.45;
    if (k < 0 || k >= 1) return false;
    const a = Math.sin(k * 22) * (1 - k) * (it.broken ? 0.16 : 0.07);
    const bx = px((it.x0 + it.x1) / 2, (it.y0 + it.y1) / 2);
    const by = py((it.x0 + it.x1) / 2, (it.y0 + it.y1) / 2, 0);
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(1 + a, 1 - a);
    ctx.translate(-bx, -by);
    return true;
  }
  cracks(it) {
    const ctx = this.ctx;
    ctx.strokeStyle = "rgba(40,26,40,.6)";
    ctx.lineWidth = 1.4;
    ctx.lineJoin = "round";
    for (const line of it.cracks) {
      ctx.beginPath();
      line.forEach(([x, y], i) => (i ? ctx.lineTo(px(x, y), py(x, y, it.h)) : ctx.moveTo(px(x, y), py(x, y, it.h))));
      ctx.stroke();
    }
  }
  /** Bits settled on the floor, and the shadows of bits in the air. */
  floorBits(world) {
    const ctx = this.ctx;
    for (const s of this.debris.rest) if (s.z <= 0.02) drawBit(ctx, s);
    for (const b of this.debris.flying) drawBitShadow(ctx, world.level, b);
  }
  dust() {
    const ctx = this.ctx;
    for (const f of this.debris.dust) {
      const k = f.t / f.life;
      const r = f.r * R * (1 + k * 1.6);
      ctx.globalAlpha = 0.55 * (1 - k);
      ctx.beginPath();
      ctx.ellipse(px(f.x, f.y), py(f.x, f.y, f.z + k * 0.4), r, r * 0.7, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#efe4d2";
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  /** Cartoon words over the wreckage: they pop in big, settle, rise and fade. */
  words() {
    const ctx = this.ctx;
    for (const wd of this.debris.words) {
      const [x, y] = this.toScreen(wd.x, wd.y, wd.z);
      const k = wd.t / 1.1;
      const pop = k < 0.12 ? 0.4 + (k / 0.12) * 0.9 : 1.3 - Math.min(0.3, (k - 0.12) * 1.5);
      const size = Math.round(22 * wd.size * pop * Math.min(1.4, Math.max(0.8, this.cam.scale)));
      ctx.save();
      ctx.translate(x, y - k * 26);
      ctx.rotate(wd.tilt);
      ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      ctx.font = `900 ${size}px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(4, size * 0.22);
      ctx.strokeStyle = INK;
      ctx.strokeText(wd.text, 0, 0);
      ctx.fillStyle = wd.color;
      ctx.fillText(wd.text, 0, 0);
      ctx.restore();
    }
  }

  /** How to colour each face of something standing on `rect`, given the lights that reach it. */
  faces(world, rect) {
    return faceTinter(world.level.light ?? "day", this.shapes ?? [], rect);
  }

  glowColor(world, p) {
    if (!p.glow) return p.c;
    const t = world.time;
    if (p.glow === "monitor") {
      if (world.person.bitten) return "#c8553d";
      return world.person.round ? ["#7fe0d2", "#8fd4e8", "#a6e8c9"][Math.floor(t * 5) % 3] : "#e0a458";
    }
    if (p.glow === "tv") {
      const on = world.level.props.some((pr) => pr.kind === "tv" && pr.done);
      return on ? ["#8fd4e8", "#a6e8c9", "#f2c14e", "#e88f7a"][Math.floor(t * 3) % 4] : "#2b2c33";
    }
    if (p.glow === "belt") return Math.floor(t * 8) % 2 ? "#33343b" : "#3b3c44";
    if (p.glow === "fire") return Math.sin(t * 13 + p.x) > 0 ? p.c : "#f0a04b";
    return p.c;
  }

  splat(world) {
    const ctx = this.ctx;
    const pl = world.player;
    const x = px(pl.x, pl.y);
    const y = py(pl.x, pl.y, pl.z);
    const k = Math.min(1, world.phaseT * 6);
    ctx.fillStyle = CREAM;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const r = (i % 2 ? 16 : 32) * k;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  net(world, front) {
    const ctx = this.ctx;
    const net = world.level.net;
    const n = 40;
    const topR = 0.18;
    const topZ = 3;
    const wob = net.hit && world.time - net.hit.t < 0.5 ? Math.sin((world.time - net.hit.t) * 40) * 0.06 * (1 - (world.time - net.hit.t) * 2) : 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const b = ((i + 1) / n) * Math.PI * 2;
      const m = (a + b) / 2;
      if (Math.cos(m) + Math.sin(m) > 0 !== front) continue;
      const hole = net.holes.some((h) => Math.abs(Math.atan2(Math.sin(m - h), Math.cos(m - h))) < 0.24);
      const at = (t, z) => {
        const k = Math.pow(z / topZ, 1.4);
        const r = net.r * (1 - k) + topR * k + wob;
        return [net.x + Math.cos(t) * r, net.y + Math.sin(t) * r, z];
      };
      const z0 = hole ? 1.75 : 0;
      const steps = [z0, z0 + (topZ - z0) * 0.35, z0 + (topZ - z0) * 0.7, topZ];
      poly(ctx, [...steps.map((z) => at(a, z)), ...[...steps].reverse().map((z) => at(b, z))], i % 2 ? "rgba(255,255,255,.20)" : "rgba(255,255,255,.14)");
      ctx.strokeStyle = "rgba(255,255,255,.22)";
      ctx.lineWidth = 0.6;
      ctx.stroke();
      if (hole) {
        poly(ctx, [at(a, 0), at(b, 0), at(b, 1.75), at(a, 1.75)], `rgba(120,230,215,${0.16 + 0.08 * Math.sin(world.time * 4)})`);
        ctx.strokeStyle = "rgba(120,230,215,.9)";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        const g0 = at(a, 1.75);
        const g1 = at(b, 1.75);
        ctx.beginPath();
        ctx.moveTo(px(g0[0], g0[1]), py(...g0));
        ctx.lineTo(px(g1[0], g1[1]), py(...g1));
        const f0 = at(a, 0);
        const f1 = at(b, 0);
        ctx.moveTo(px(f0[0], f0[1]), py(...f0));
        ctx.lineTo(px(f1[0], f1[1]), py(...f1));
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  clouds(world) {
    const ctx = this.ctx;
    for (const h of world.hazards) {
      const k = Math.min(1, h.t / 0.5) * Math.min(1, (h.life - h.t) / 0.6);
      if (h.kind === "gust") {
        ctx.strokeStyle = `rgba(255,255,255,${0.65 * k})`;
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        for (let i = 0; i < 5; i++) {
          const s = ((world.time * 1.6 + i * 0.37) % 1) - 0.5;
          const side = ((i * 0.43) % 1) - 0.5;
          const len = Math.hypot(h.push.x, h.push.y);
          const ux = h.push.x / len;
          const uy = h.push.y / len;
          const x = h.x + ux * s * 2 - uy * side * 1.6;
          const y = h.y + uy * s * 2 + ux * side * 1.6;
          ctx.beginPath();
          ctx.moveTo(px(x, y), py(x, y, 0.9));
          ctx.lineTo(px(x + ux * 0.5, y + uy * 0.5), py(x + ux * 0.5, y + uy * 0.5, 0.9));
          ctx.stroke();
        }
        continue;
      }
      const col = h.kind === "spray" ? "176,196,74" : h.kind === "smoke" ? "206,204,190" : "255,255,255";
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4 + h.t * 0.35;
        const d = h.r * 0.72 * Math.sqrt((i + 0.5) / 9);
        const x = h.x + Math.cos(a) * d;
        const y = h.y + Math.sin(a) * d;
        const z = 0.35 + ((i * 0.37 + h.t * 0.22) % 1) * 1.1;
        ctx.beginPath();
        ctx.arc(px(x, y), py(x, y, z), (0.36 + (i % 3) * 0.09) * R * h.r * 0.75, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${col},${0.3 * k})`;
        ctx.fill();
      }
    }
  }

  /**
   * Night or sunset, on the floor and walls only: a tint of dark, with each light's traced pool
   * cut out of it (hard edges, one softer band), then long sun shadows at sunset.
   */
  floorLight(world) {
    const ctx = this.ctx;
    const L = world.level;
    const mode = L.light ?? "day";
    if (mode === "day") return;
    const dark = (this.darkCanvas ??= document.createElement("canvas"));
    if (dark.width !== this.canvas.width || dark.height !== this.canvas.height) {
      dark.width = this.canvas.width;
      dark.height = this.canvas.height;
    }
    const d = dark.getContext("2d");
    d.setTransform(1, 0, 0, 1, 0, 0);
    d.globalCompositeOperation = "source-over";
    d.clearRect(0, 0, dark.width, dark.height);
    d.fillStyle = mode === "night" ? `rgba(30,30,80,${L.effects?.dark ? 0.46 : 0.34})` : "rgb(255,168,120)";
    d.fillRect(0, 0, dark.width, dark.height);
    d.setTransform(ctx.getTransform());
    const path = (g, pts) => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(px(x, y), py(x, y)) : g.moveTo(px(x, y), py(x, y))));
      g.closePath();
    };
    d.globalCompositeOperation = "destination-out";
    for (const s of this.shapes) {
      const k = s.k ?? 1;
      d.fillStyle = `rgba(0,0,0,${0.55 * k})`;
      path(d, s.outer);
      d.fill();
      d.fillStyle = `rgba(0,0,0,${0.45 * k})`;
      path(d, s.inner);
      d.fill();
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (mode === "sunset") {
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = 0.55;
    }
    ctx.drawImage(dark, 0, 0);
    ctx.restore();
    for (const s of this.shapes) {
      ctx.fillStyle = `rgba(${s.col},${(mode === "sunset" ? 0.3 : 0.26) * (s.k ?? 1)})`;
      path(ctx, s.inner);
      ctx.fill();
    }
    if (mode === "sunset") {
      // A low sun: everything standing throws a long shadow.
      ctx.fillStyle = "rgba(90,40,60,.16)";
      for (const it of L.items) {
        if (!it.prims.length || it.h < 0.3) continue;
        path(ctx, sunShadow(it, it.h));
        ctx.fill();
      }
      const p = world.person;
      path(ctx, sunShadow({ x0: p.x - 0.2, y0: p.y - 0.2, x1: p.x + 0.2, y1: p.y + 0.2 }, p.rest ? 1 : 1.8));
      ctx.fill();
    }
  }

  overlays(world) {
    const ctx = this.ctx;
    const pl = world.player;
    const t = world.time;
    // Bare skin worth landing on.
    if (world.phase === "play") {
      const joints = skeleton(world.person);
      const reach = world.spotInReach();
      const d = Math.hypot(pl.x - world.person.x, pl.y - world.person.y);
      if (d < 4.5) {
        for (const s of world.def.spots) {
          if (s.when && !s.when(world.person)) continue;
          const j = joints[s.joint];
          const on = s === reach || (reach && s.joint === reach.joint);
          const r = (on ? 9 : 5) + Math.sin(t * 5) * 1.2;
          ctx.beginPath();
          ctx.arc(px(j.x, j.y), py(j.x, j.y, j.z), r, 0, Math.PI * 2);
          ctx.lineWidth = on ? 3 : 2;
          ctx.strokeStyle = on ? "#ff7d6b" : "rgba(255,125,107,.75)";
          ctx.stroke();
          if (on) {
            ctx.fillStyle = "rgba(255,125,107,.35)";
            ctx.fill();
          }
        }
      }
    }
    if (world.phase === "play" || world.phase === "escape") {
      const near = world.propInReach();
      // A sleeping animal, waiting to be woken.
      const a = world.animal;
      if (a && a.state === "asleep") {
        for (let i = 0; i < 3; i++) {
          const k = (t * 0.6 + i / 3) % 1;
          ctx.globalAlpha = Math.sin(k * Math.PI);
          ctx.font = `700 ${10 + k * 7}px ${FONT}`;
          ctx.fillStyle = INK;
          ctx.fillText("z", px(a.x, a.y) + 6 + k * 12, py(a.x, a.y, 0.5) - k * 24);
        }
        ctx.globalAlpha = 1;
      }
      for (const pr of world.level.props) {
        if (pr.done) continue;
        if (pr.clutter) {
          // Unlisted things only show themselves up close.
          const d = Math.hypot(pl.x - pr.x, pl.y - pr.y);
          if (d > 2.6) continue;
          ctx.beginPath();
          ctx.arc(px(pr.x, pr.y), py(pr.x, pr.y, pr.z + 0.75) + Math.sin(t * 4 + pr.x) * 1.5, pr === near ? 5.5 : 3.5, 0, Math.PI * 2);
          ctx.fillStyle = pr === near ? "#e0a458" : "rgba(224,164,88,.85)";
          ctx.strokeStyle = CREAM;
          ctx.lineWidth = 2;
          ctx.fill();
          ctx.stroke();
          continue;
        }
        const y = py(pr.x, pr.y, pr.z + (pr.kind === "lamp" ? 1.75 : 0.85)) + Math.sin(t * 3 + pr.x) * 2;
        const x = px(pr.x, pr.y);
        ctx.beginPath();
        ctx.moveTo(x, y + 5);
        ctx.lineTo(x - 4.5, y - 2);
        ctx.lineTo(x + 4.5, y - 2);
        ctx.closePath();
        ctx.fillStyle = TEAL;
        ctx.strokeStyle = CREAM;
        ctx.lineWidth = 2;
        ctx.lineJoin = "round";
        ctx.stroke();
        ctx.fill();
      }
    }
    // Rings to fly through, standing up at flying height.
    if (world.course) {
      const { rings, index } = world.course;
      rings.forEach((r, i) => {
        if (i < index || i > index + 1) return;
        const now = i === index;
        const x = px(r.x, r.y);
        const y = py(r.x, r.y, 1.2);
        const k = now ? 1 + Math.sin(t * 6) * 0.06 : 0.8;
        ctx.save();
        ctx.globalAlpha = now ? 1 : 0.35;
        ctx.beginPath();
        ctx.moveTo(x, py(r.x, r.y, 0));
        ctx.lineTo(x, y + 26 * k);
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#33333b";
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(x, y, 22 * k, 26 * k, 0, 0, Math.PI * 2);
        ctx.lineWidth = 9;
        ctx.strokeStyle = "#33333b";
        ctx.stroke();
        ctx.lineWidth = 5;
        ctx.setLineDash([9, 7]);
        ctx.strokeStyle = "#f2c230";
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = `700 14px ${FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#33333b";
        ctx.fillText(String((i % 4) + 1), x, y - 40 * k);
        ctx.restore();
      });
    }
    // Loud flying near someone: sound waves off the wings.
    if (world.buzzing && !world.def.inert) {
      const x = px(pl.x, pl.y);
      const y = py(pl.x, pl.y, pl.z);
      ctx.lineCap = "round";
      for (let i = 0; i < 3; i++) {
        const k = (t * 3 + i / 3) % 1;
        ctx.beginPath();
        ctx.arc(x, y, 12 + k * 26, -0.9, 0.9);
        ctx.moveTo(x - 12 - k * 26, y);
        ctx.arc(x, y, 12 + k * 26, Math.PI - 0.9, Math.PI + 0.9);
        ctx.lineWidth = 3;
        ctx.strokeStyle = `rgba(200,85,61,${1 - k})`;
        ctx.stroke();
      }
    }
    // See yourself through furniture.
    const hidden = world.phase === "play" || world.phase === "escape";
    if (hidden && this.covered(world)) drawMosquito(ctx, pl, t, { ghost: true, flower: true });
    if (pl.breath < 0.99 && hidden) {
      const x = px(pl.x, pl.y);
      const y = py(pl.x, pl.y, pl.z) - 4;
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(58,51,64,.35)";
      ctx.beginPath();
      ctx.arc(x, y, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = pl.breath < 0.35 ? TERRA : "#8fd0d4";
      ctx.beginPath();
      ctx.arc(x, y, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pl.breath);
      ctx.stroke();
    }
  }

  /** Streaks across the screen, thickening until the big gust. */
  windStreaks(world) {
    const ctx = this.ctx;
    const w = world.wind;
    const n = Math.round(6 + w * 46);
    ctx.lineCap = "round";
    for (let i = 0; i < n; i++) {
      const speed = 0.35 + w * 1.5 + ((i * 0.37) % 1) * 0.5;
      const k = (world.time * speed + i * 0.618) % 1;
      const y0 = ((i * 0.737) % 1) * this.h * 1.3;
      const x = k * (this.w + 400) - 200;
      const y = y0 - k * this.h * 0.35;
      const len = 40 + w * 170 * (0.5 + ((i * 0.31) % 1));
      ctx.strokeStyle = `rgba(255,255,255,${(0.18 + w * 0.4) * Math.sin(k * Math.PI)})`;
      ctx.lineWidth = 1.5 + w * 2.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x - len * 0.5, y + len * 0.08, x - len, y + len * 0.28);
      ctx.stroke();
      if (i % 5 === 0 && w > 0.3) {
        ctx.save();
        ctx.translate(x - 20, y + 30);
        ctx.rotate(world.time * 6 + i);
        ctx.fillStyle = `rgba(127,160,106,${w})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, 8, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  /** Is something standing between the camera and the mosquito? */
  covered(world) {
    const pl = world.player;
    const x = px(pl.x, pl.y);
    const y = py(pl.x, pl.y, pl.z);
    return world.level.items.some((it) => {
      if (it.x1 <= pl.x && it.y1 <= pl.y) return false;
      if (it.x0 + it.y0 < pl.x + pl.y - 0.8 && !(it.x0 > pl.x || it.y0 > pl.y)) return false;
      return x > px(it.x0, it.y1) - 8 && x < px(it.x1, it.y0) + 8 && y > py(it.x0, it.y0, it.h) - 8 && y < py(it.x1, it.y1) + 8;
    });
  }

  // --- Screen-space bits --------------------------------------------------
  labels(world) {
    const ctx = this.ctx;
    const p = world.person;
    const h = skeleton(p).head;
    const [x, y0] = this.toScreen(h.x, h.y, h.z + 0.45);
    let y = Math.max(96, y0);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    if (world.phase !== "bite" && !p.bitten) {
      if (p.susp > 2 || p.state !== "calm") {
        const r = 15;
        ctx.beginPath();
        ctx.arc(x, y - r, r, 0, Math.PI * 2);
        ctx.fillStyle = CREAM;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y - r, r - 3, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * p.susp) / 100);
        ctx.lineWidth = 5;
        ctx.lineCap = "butt";
        ctx.strokeStyle = p.state === "hunt" ? TERRA : p.susp > 40 ? "#e08c3c" : "#8bb0a8";
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.font = `700 15px ${FONT}`;
        ctx.fillText(p.state === "hunt" ? "!" : p.susp > 40 ? "?" : "·", x, y - r + 0.5);
        y -= r * 2 + 6;
      } else if (p.nap) {
        ctx.fillStyle = INK;
        for (let i = 0; i < 3; i++) {
          const k = (world.time * 0.5 + i / 3) % 1;
          ctx.globalAlpha = Math.sin(k * Math.PI);
          ctx.font = `700 ${11 + k * 9}px ${FONT}`;
          ctx.fillText("z", x + 8 + k * 16, y - k * 34);
        }
        ctx.globalAlpha = 1;
      }
    }
    if (p.bubble && world.phase !== "bite") {
      const k = Math.min(1, p.bubble.t * 4, (2.4 - p.bubble.t) * 8 + 0.1);
      ctx.globalAlpha = k;
      ctx.font = `600 15px ${FONT}`;
      const tw = ctx.measureText(p.bubble.text).width + 24;
      const bx = Math.max(tw / 2 + 8, Math.min(this.w - tw / 2 - 8, x));
      const by = Math.max(84, y - 18);
      ctx.fillStyle = CREAM;
      ctx.beginPath();
      ctx.roundRect(bx - tw / 2, by - 17, tw, 32, 14);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - 6, by + 13);
      ctx.lineTo(x + 6, by + 13);
      ctx.lineTo(x, by + 22);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.fillText(p.bubble.text, bx, by);
      ctx.globalAlpha = 1;
    }
    // Points: they slam in oversized, settle, then float away.
    for (const f of world.popups) {
      const k = f.t / 1.4;
      const [fx, fy] = this.toScreen(f.x, f.y, f.z);
      const pop = f.t < 0.09 ? 0.4 + (f.t / 0.09) * 1.5 : 1 + 0.9 * Math.exp(-(f.t - 0.09) * 11);
      const base = 18 + Math.min(20, f.pts / 14) + Math.min(10, f.chain * 1.4);
      const hot = f.pts >= 200;
      const ty = fy - 10 - Math.max(0, k - 0.15) * 46 - f.stack * 30;
      ctx.save();
      ctx.translate(Math.max(50, Math.min(this.w - 50, fx)), Math.max(110, ty));
      ctx.scale(this.calm ? 1 : pop, this.calm ? 1 : pop);
      ctx.rotate((this.calm ? 0 : 0.09) * Math.sin(f.t * 22 + f.x) * Math.exp(-f.t * 5));
      ctx.globalAlpha = Math.min(1, (1 - k) * 2.5);
      ctx.font = `700 ${base}px ${FONT}`;
      ctx.lineJoin = "round";
      if (hot) {
        ctx.shadowColor = "rgba(255,190,90,.95)";
        ctx.shadowBlur = 24;
      }
      ctx.lineWidth = 7;
      ctx.strokeStyle = CREAM;
      ctx.strokeText(f.text, 0, 0);
      ctx.shadowBlur = 0;
      ctx.fillStyle = hot ? TERRA : f.chain > 2 ? "#c47a1c" : TEAL;
      ctx.fillText(f.text, 0, 0);
      if (f.chain > 1) {
        ctx.font = `700 14px ${FONT}`;
        ctx.lineWidth = 5;
        ctx.strokeText(`chain ${f.chain}`, 0, base * 0.85);
        ctx.fillText(`chain ${f.chain}`, 0, base * 0.85);
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    // Where to go, if it is off screen.
    const goal = world.phase === "escape" ? { ...world.level.exit, z: 1.4 } : world.phase === "play" ? world.guide : null;
    if (goal) {
      const [ex, ey] = this.toScreen(goal.x, goal.y, goal.z ?? 1.4);
      const cx = Math.max(40, Math.min(this.w - 40, ex));
      const cy = Math.max(90, Math.min(this.h - 110, ey - 46));
      ctx.save();
      ctx.translate(cx, cy + Math.sin(world.time * 6) * 4);
      if (cx !== ex || cy !== ey - 46) ctx.rotate(Math.atan2(ey - cy, ex - cx) - Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, 16);
      ctx.lineTo(-14, -6);
      ctx.lineTo(14, -6);
      ctx.closePath();
      ctx.lineJoin = "round";
      ctx.lineWidth = 6;
      ctx.strokeStyle = CREAM;
      ctx.stroke();
      ctx.fillStyle = TERRA;
      ctx.fill();
      ctx.restore();
    }
  }

  dial(world) {
    const ctx = this.ctx;
    const d = world.dial;
    const beside = this.w > 760;
    const x = this.w / 2 + (beside ? 130 : 0);
    const y = this.h / 2 + (beside ? 0 : 60);
    const r = Math.min(120, this.h * 0.2, this.w * 0.3);
    const a0 = Math.min(1, world.phaseT * 4);
    ctx.fillStyle = `rgba(38,26,52,${0.3 * a0})`;
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.save();
    ctx.translate(x, y);
    const pop = 0.85 + 0.15 * a0;
    ctx.scale(pop, pop);

    const rad = (deg) => -Math.PI / 2 + (d.dir * deg * Math.PI) / 180;
    const arc = (from, to, width, color) => {
      ctx.beginPath();
      ctx.arc(0, 0, r, rad(from), rad(to), d.dir < 0);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.lineCap = "butt";
      ctx.stroke();
    };
    const start = d.phase === "pause" ? d.frozen : d.start;
    const good = d.phase === "pause" && (d.last === "hit" || d.last === "perfect");
    const bad = d.phase === "pause" && d.last === "miss";

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.lineWidth = 24;
    ctx.strokeStyle = CREAM;
    ctx.stroke();
    ctx.lineWidth = 14;
    ctx.strokeStyle = bad ? "#e8b7a8" : "#eadfca";
    ctx.stroke();
    arc(start, start + d.zone, 20, good ? "#6cc4b4" : TEAL);
    arc(start, start + d.perfect, 24, TERRA);

    // The needle is a proboscis.
    const na = rad(d.angle);
    const tip = r + 16;
    ctx.lineCap = "round";
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(Math.cos(na) * 34, Math.sin(na) * 34);
    ctx.lineTo(Math.cos(na) * tip, Math.sin(na) * tip);
    ctx.stroke();
    ctx.strokeStyle = bad ? TERRA : INK;
    ctx.lineWidth = 4;
    ctx.stroke();

    // Centre: how many more.
    ctx.beginPath();
    ctx.arc(0, 0, 40, 0, Math.PI * 2);
    ctx.fillStyle = CREAM;
    ctx.fill();
    ctx.fillStyle = bad ? TERRA : INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const word = good ? (d.last === "perfect" ? "Perfect" : "Yes") : bad ? "Missed" : d.phase === "ready" ? "Ready" : "Now";
    ctx.font = `700 ${word.length > 5 ? 17 : 19}px ${FONT}`;
    if (d.phase === "spin") {
      ctx.font = `700 13px ${FONT}`;
      ctx.fillText(this.touch ? "TAP" : "SPACE", 0, 1);
    } else ctx.fillText(word, 0, 1);

    for (let i = 0; i < d.hits; i++) {
      const bx = (i - (d.hits - 1) / 2) * 24;
      const by = r + 48;
      ctx.beginPath();
      ctx.moveTo(bx, by - 11);
      ctx.bezierCurveTo(bx + 9, by, bx + 8, by + 8, bx, by + 8);
      ctx.bezierCurveTo(bx - 8, by + 8, bx - 9, by, bx, by - 11);
      ctx.fillStyle = i < d.done ? TERRA : "rgba(255,246,228,.35)";
      ctx.fill();
    }
    ctx.font = `600 16px ${FONT}`;
    ctx.fillStyle = CREAM;
    ctx.lineJoin = "round";
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(38,26,52,.75)";
    ctx.strokeText(`Biting the ${world.spot.label}`, 0, -r - 42);
    ctx.fillText(`Biting the ${world.spot.label}`, 0, -r - 42);
    ctx.restore();
  }
}
