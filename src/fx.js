// A layer of particles over everything: drops, sparks, flames, rings and flashes.

export class Fx {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.list = [];
    this.rings = [];
    this.flashA = 0;
    this.flashC = "255,246,228";
    this.flames = 0; // 0 to 1: how hard the bottom of the screen burns
    this.owed = 0;
    this.calm = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    this.resize();
  }
  resize() {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    this.w = innerWidth;
    this.h = innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  clear() {
    this.list.length = 0;
    this.rings.length = 0;
    this.flashA = 0;
    this.flames = 0;
  }
  flash(a, color = "255,246,228") {
    if (this.calm) return;
    this.flashA = Math.max(this.flashA, a);
    this.flashC = color;
  }
  ring(x, y, color, size = 160, width = 10) {
    this.rings.push({ x, y, color, size, width, t: 0, life: 0.5 });
  }
  /** Throws bits outwards from a point. */
  burst(x, y, n, colors, { speed = 320, size = 6, life = 0.8, up = 80, shape = "drop" } = {}) {
    const count = this.calm ? Math.ceil(n / 4) : n;
    for (let i = 0; i < count && this.list.length < 700; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.65);
      this.list.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, g: 620, t: 0,
        life: life * (0.6 + Math.random() * 0.6), size: size * (0.5 + Math.random()),
        color: colors[Math.floor(Math.random() * colors.length)], shape, spin: Math.random() * 6,
      });
    }
  }
  /** Bits that fly from one place and land on another. */
  stream(x, y, tx, ty, n, color) {
    for (let i = 0; i < n && this.list.length < 700; i++) {
      this.list.push({ x: x + (Math.random() - 0.5) * 30, y: y + (Math.random() - 0.5) * 20, tx, ty, t: -i * 0.02, life: 0.38, size: 7, color, shape: "homing", sx: x, sy: y });
    }
  }
  update(dt) {
    if (this.flames > 0 && !this.calm) {
      this.owed += dt * 130 * this.flames;
      while (this.owed > 1 && this.list.length < 700) {
        this.owed -= 1;
        this.list.push({
          x: Math.random() * this.w, y: this.h + 14, vx: (Math.random() - 0.5) * 40, vy: -120 - Math.random() * 260 * this.flames, g: -60, t: 0,
          life: 0.7 + Math.random() * 0.8, size: 16 + Math.random() * 26 * this.flames, color: ["#c8553d", "#e0803c", "#f2c14e", "#e0553d"][Math.floor(Math.random() * 4)], shape: "flame",
        });
      }
    }
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    this.flashA = Math.max(0, this.flashA - dt * 2.8);
    if (this.flashA > 0) {
      ctx.fillStyle = `rgba(${this.flashC},${this.flashA})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }
    for (const r of this.rings) {
      r.t += dt;
      const k = r.t / r.life;
      if (k >= 1) continue;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.size * (1 - (1 - k) ** 3), 0, Math.PI * 2);
      ctx.lineWidth = r.width * (1 - k);
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = r.color;
      ctx.stroke();
    }
    this.rings = this.rings.filter((r) => r.t < r.life);
    for (const p of this.list) {
      p.t += dt;
      if (p.t < 0) continue;
      const k = Math.min(1, p.t / p.life);
      if (p.shape === "homing") {
        const e = k * k;
        p.x = p.sx + (p.tx - p.sx) * e;
        p.y = p.sy + (p.ty - p.sy) * e - Math.sin(k * Math.PI) * 60;
      } else {
        p.vy += p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      ctx.fillStyle = p.color;
      ctx.globalAlpha = p.shape === "flame" ? 0.5 * (1 - k) : p.shape === "homing" ? 1 : 1 - k * k;
      ctx.beginPath();
      if (p.shape === "flame") {
        ctx.arc(p.x, p.y, p.size * (1 - k * 0.8), 0, Math.PI * 2);
      } else if (p.shape === "spark") {
        const l = 0.05;
        ctx.lineWidth = p.size * 0.5 * (1 - k);
        ctx.strokeStyle = p.color;
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * l, p.y - p.vy * l);
        ctx.stroke();
        continue;
      } else {
        // A drop, pointing the way it flies.
        const s = p.size * (1 - k * 0.5);
        const a = Math.atan2(p.vy ?? -1, p.vx ?? 0);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(a);
        ctx.ellipse(0, 0, s * 1.25, s * 0.75, 0, 0, Math.PI * 2);
        ctx.restore();
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    this.list = this.list.filter((p) => p.t < p.life);
  }
}
