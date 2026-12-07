// The opening story. Two mosquitoes, one rolled-up newspaper, and a list.
//
// Each shot is a draw function plus a set of timed beats. update(dt) runs the clock, so it can be
// skipped, replayed or stepped through in a test.
import { disc, drawPrim, poly, px, py } from "./iso.js";
import { drawMosquito, drawPerson } from "./characters.js";
import { skeleton } from "./body.js";
import { PROPS, placePrim, B, C, S } from "./furniture.js";
import { PEOPLE } from "./people.js";

const FONT = '"Red Hat Text", "Trebuchet MS", system-ui, sans-serif';
const INK = "#3a3340";
const CREAM = "#fff6e4";
const PLUM = "#2b1f38";
const HEARTS = ["#ff8d8d", "#e0553d", "#ffb3a6", "#fff6e4"];
const RED = ["#c8553d", "#e0803c", "#ff8d6b"];
const GOLD = ["#f2c14e", "#ffe39b", "#fff6e4", "#e0803c"];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (k) => 1 - (1 - clamp(k)) ** 3;
const lerp = (a, b, k) => a + (b - a) * k;
/** Arrives oversized and settles. */
const slam = (t, from = 3) => (t < 0 ? 0 : t < 0.12 ? lerp(from, 0.92, t / 0.12) : 1 + 0.09 * Math.exp(-(t - 0.12) * 9) * Math.cos((t - 0.12) * 28));

/** A person who is not in any room. */
const actor = (def, over) => ({
  def, x: 0, y: 0, angle: Math.PI / 4, gaze: Math.PI / 4, pose: "stand", seat: 0, anim: 0, rage: 0, state: "calm",
  nap: false, bitten: false, swat: { phase: "idle", t: 0 }, ...over,
});

const SWATTER = {
  id: "stranger", tool: "paper", spots: [],
  look: { skin: "#d9a482", top: "#5b5f97", legs: "#4d4a58", hair: "#3a2f2b", hairStyle: "short", shoes: "#33343b" },
};

export class Cutscene {
  constructor(renderer, fx, audio) {
    Object.assign(this, { renderer, fx, audio });
    this.running = false;
    this.shots = [
      { length: 6.4, draw: this.together, beats: this.togetherBeats() },
      { length: 3.6, draw: this.paper, beats: this.paperBeats() },
      { length: 4.8, draw: this.heart, beats: this.heartBeats() },
      { length: 5.6, draw: this.mourning, beats: this.mourningBeats() },
      { length: 6.4, draw: this.list, beats: this.listBeats() },
      { length: 6.6, draw: this.vow, beats: this.vowBeats() },
    ];
    for (const s of this.shots) s.beats.sort((a, b) => a[0] - b[0]);
  }
  get length() {
    return this.shots.reduce((a, s) => a + s.length, 0);
  }

  start(caption, onDone) {
    Object.assign(this, { caption, onDone, running: true, shot: 0, t: 0, beat: 0, time: 0, shake: 0, stop: 0, love: 0, loveAt: -9, words: [], pins: 0, pinAt: [], days: 0, dayAt: -9, heat: 0, hitAt: -9, crackAt: -9, titleAt: -9 });
    this.fx.clear();
    this.say("");
    this.audio.setTune?.("together");
  }
  finish() {
    if (!this.running) return;
    this.running = false;
    this.fx.clear();
    this.onDone();
  }
  say(text) {
    if (this.caption && this.caption.textContent !== text) this.caption.textContent = text;
  }
  thump(shake, flash = 0, color) {
    this.shake = Math.max(this.shake, shake);
    if (flash) this.fx.flash(flash, color);
  }

  update(dt) {
    if (!this.running) return;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    // Hit-stop: the story holds its breath on the big beats.
    if (this.stop > 0 && !this.fx.calm) {
      this.stop -= dt;
      dt *= 0.05;
    }
    this.time += dt;
    this.t += dt;
    const s = this.shots[this.shot];
    while (this.beat < s.beats.length && this.t >= s.beats[this.beat][0]) s.beats[this.beat++][1].call(this);
    if (this.t >= s.length) {
      this.shot++;
      this.t = 0;
      this.beat = 0;
      if (this.shot >= this.shots.length) this.finish();
    }
  }

  draw() {
    if (!this.running) return;
    const { renderer: r, fx } = this;
    const ctx = (this.ctx = r.ctx);
    const w = (this.w = r.w);
    const h = (this.h = r.h);
    this.u = Math.min(w / 900, h / 620); // one unit of everything
    ctx.setTransform(r.dpr, 0, 0, r.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = PLUM;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    if (!fx.calm && this.shake > 0) {
      const k = this.shake * this.shake * 22;
      ctx.translate((Math.random() - 0.5) * k, (Math.random() - 0.5) * k);
    }
    this.shots[this.shot].draw.call(this, ctx, w, h, this.t);
    ctx.restore();
    // Cinema bars.
    const bar = Math.max(44, h * 0.1);
    ctx.fillStyle = "#1d1427";
    ctx.fillRect(0, 0, w, bar * 0.62);
    ctx.fillRect(0, h - bar, w, bar);
    // Cut between shots with a quick wipe.
    const out = this.t - (this.shots[this.shot].length - 0.18);
    const k = out > 0 && this.shot < this.shots.length - 1 ? out / 0.18 : this.t < 0.18 && this.shot > 0 ? 1 - this.t / 0.18 : 0;
    if (k > 0) {
      ctx.fillStyle = "#1d1427";
      ctx.fillRect(0, 0, w, (h / 2) * k);
      ctx.fillRect(0, h - (h / 2) * k, w, (h / 2) * k);
    }
  }

  // --- Helpers -----------------------------------------------------------
  rays(ctx, x, y, a, b, spin, alpha = 1) {
    const r = Math.hypot(this.w, this.h);
    ctx.fillStyle = b;
    ctx.fillRect(-60, -60, this.w + 120, this.h + 120);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = a;
    for (let i = 0; i < 20; i++) {
      const t = (i / 20) * Math.PI * 2 + spin;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, r, t, t + Math.PI / 20);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  word(ctx, text, x, y, size, { fill = CREAM, glow = 0, rot = 0, scale = 1, stroke = INK } = {}) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    ctx.font = `700 ${size}px ${FONT}`;
    // Never wider than the screen.
    const fit = Math.min(1, (this.w * 0.92) / ctx.measureText(text).width);
    ctx.scale(fit, fit);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    if (glow) {
      ctx.shadowColor = "#ffb04d";
      ctx.shadowBlur = glow;
    }
    ctx.lineWidth = size * 0.16;
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, 0, 0);
    ctx.shadowBlur = 0;
    ctx.fillStyle = fill;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
  heartPath(ctx, s) {
    ctx.beginPath();
    ctx.moveTo(0, s * 0.9);
    ctx.bezierCurveTo(-s * 1.5, -s * 0.1, -s * 0.85, -s * 1.15, 0, -s * 0.45);
    ctx.bezierCurveTo(s * 0.85, -s * 1.15, s * 1.5, -s * 0.1, 0, s * 0.9);
    ctx.closePath();
  }
  bug(ctx, x, y, scale, over = {}, opts = {}) {
    ctx.save();
    ctx.translate(x, y);
    drawMosquito(ctx, { x: 0, y: 0, z: 0, heading: 0, perched: false, pace: 0.2, belly: 0, ...over }, this.time, { scale, ...opts });
    ctx.restore();
  }
  /** The love counter: the one number in the game that goes down. */
  counter(ctx, text, x, y, t, color) {
    this.word(ctx, text, x, y, 46 * this.u + 8, { fill: color, scale: slam(t, 2.4), rot: -0.04, glow: 18 });
  }

  /** The back garden at dusk, with lemonade for two. */
  stage(ctx, zoom, cx, cy) {
    ctx.fillStyle = "#4b4470";
    ctx.fillRect(-60, -60, this.w + 120, this.h + 120);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(255,246,228,${0.25 + 0.35 * Math.abs(Math.sin(this.time + i))})`;
      ctx.fillRect(((i * 0.618) % 1) * this.w, ((i * 0.381) % 1) * this.h * 0.6, 2, 2);
    }
    ctx.beginPath();
    ctx.arc(this.w * 0.8, this.h * 0.24, 46 * this.u, 0, Math.PI * 2);
    ctx.fillStyle = "#ffe9b8";
    ctx.fill();
    ctx.save();
    ctx.translate(this.w / 2, this.h / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-cx, -cy);
    poly(ctx, [[-4, 4, 0], [4, 4, 0], [4, 4, -0.5], [-4, 4, -0.5]], "#54697a");
    poly(ctx, [[4, -4, 0], [4, 4, 0], [4, 4, -0.5], [4, -4, -0.5]], "#465a6c");
    poly(ctx, [[-4, -4, 0], [4, -4, 0], [4, 4, 0], [-4, 4, 0]], "#7f9c8c");
    for (let a = -4; a < 3.8; a += 0.4) {
      drawPrim(ctx, B(a, -4.1, 0, a + 0.36, -4, 1.1, "#8d7f93"));
    }
    for (let a = -4; a < 3.8; a += 0.4) drawPrim(ctx, B(-4.1, a, 0, -4, a + 0.36, 1.1, "#7d7188"));
    for (const [x, y] of [[-3.2, -3], [2.9, -3.2], [-3.3, 2.6]]) {
      drawPrim(ctx, S(x, y, 0.4, 0.42, "#567a6e"));
      drawPrim(ctx, S(x + 0.2, y + 0.15, 0.75, 0.36, "#658b7c"));
    }
    // Blanket and picnic.
    poly(ctx, [[-1.7, -1.3, 0.01], [1.7, -1.3, 0.01], [1.7, 1.5, 0.01], [-1.7, 1.5, 0.01]], "#c8664a");
    for (let i = -1.7; i < 1.7; i += 0.68) poly(ctx, [[i, -1.3, 0.012], [i + 0.34, -1.3, 0.012], [i + 0.34, 1.5, 0.012], [i, 1.5, 0.012]], "#e3b39c");
    drawPrim(ctx, C(0, 0, 0.3, 0, 0.75, "#f1e7c9", 0.36));
    drawPrim(ctx, C(0, 0, 0.34, 0.72, 0.75, "#f2d567"));
    drawPrim(ctx, B(0.1, -0.03, 0.6, 0.15, 0.02, 1.15, "#e0553d"));
    for (const p of PROPS.food.prims(false)) drawPrim(ctx, placePrim(p, 0.95, 0.75, false));
  }

  // --- 1. Once there were two --------------------------------------------
  togetherBeats() {
    const tickLove = (n) => function () {
      this.love = n;
      this.loveAt = this.time;
      this.thump(0.1 + n * 0.02);
      this.audio.tick(n * 2 + 2, 80 + n * 30);
      const [x, y] = this.pairAt ?? [this.w / 2, this.h / 2];
      this.fx.burst(x, y, 8 + n * 5, HEARTS, { speed: 160 + n * 45, size: 6, life: 0.9 });
      this.fx.ring(x, y, "#ffb3a6", 60 + n * 24, 6);
    };
    return [
      [0.2, function () { this.say("Once, there were two."); }],
      ...[1.0, 1.6, 2.1, 2.5, 2.85, 3.15].map((t, i) => [t, tickLove(i + 2)]),
      [3.4, function () { this.say("For a mosquito, it was all quite romantic."); }],
    ];
  }
  together(ctx, w, h, t) {
    const zoom = this.u * lerp(1.75, 2.3, ease(t / 6));
    this.stage(ctx, zoom, 0, py(0, 0, 0.7));
    ctx.restore();
    // They fly a heart, then settle on the lemonade.
    const at = (k) => {
      const a = k * Math.PI * 2 - Math.PI / 2;
      const s = 9.5 * this.u;
      return [w / 2 + 16 * Math.sin(a + Math.PI / 2) ** 3 * s * 0.9, h * 0.4 - (13 * Math.cos(a + Math.PI / 2) - 5 * Math.cos(2 * (a + Math.PI / 2)) - 2 * Math.cos(3 * (a + Math.PI / 2))) * s * 0.75];
    };
    const k = clamp((t - 0.3) / 3.1);
    const land = ease((t - 3.5) / 1.2);
    const rim = h / 2 + (py(0, 0, 0.8) - py(0, 0, 0.7)) * zoom;
    // The trail.
    ctx.lineWidth = 4 * this.u + 1;
    ctx.setLineDash([2, 12]);
    ctx.lineCap = "round";
    ctx.strokeStyle = `rgba(255,141,141,${0.9 * (1 - land)})`;
    for (const dir of [1, -1]) {
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const q = at(((i / 40) * k * dir) / 2 + (dir < 0 ? 1 : 0));
        if (i) ctx.lineTo(...q);
        else ctx.moveTo(...q);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    const a = at(k / 2);
    const b = at(1 - k / 2);
    const gap = 37 * this.u;
    const pa = [lerp(a[0], w / 2 + gap, land), lerp(a[1], rim, land)];
    const pb = [lerp(b[0], w / 2 - gap, land), lerp(b[1], rim, land)];
    this.pairAt = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2 - 20 * this.u];
    const size = 2 * this.u + 0.4;
    const settled = land > 0.95;
    this.bug(ctx, ...pb, size, { heading: settled ? -Math.PI / 4 : k < 0.5 ? Math.PI * 0.75 : -Math.PI / 4, perched: settled }, { mood: "love", flower: true });
    this.bug(ctx, ...pa, size, { heading: settled ? Math.PI * 0.75 : k < 0.5 ? -Math.PI / 4 : Math.PI * 0.75, perched: settled }, { mood: "love" });
    if (settled) {
      const beat = 1 + 0.16 * Math.abs(Math.sin(t * 5));
      ctx.save();
      ctx.translate(w / 2, rim - 58 * this.u);
      ctx.scale(beat, beat);
      this.heartPath(ctx, 17 * this.u);
      ctx.fillStyle = "#ff6f61";
      ctx.fill();
      ctx.restore();
    }
    if (this.love) this.counter(ctx, `Love ×${this.love}`, w * 0.5, h * 0.17, this.time - this.loveAt, "#ffb3a6");
  }

  // --- 2. Then came the newspaper ----------------------------------------
  paperBeats() {
    return [
      [0.1, function () {
        this.say("Then came the newspaper.");
        this.audio.play("curious");
      }],
      [0.8, function () { this.audio.play("windup"); }],
      [1.35, function () { this.audio.play("windup"); }],
      [1.6, function () {
        this.hitAt = this.time;
        this.stop = 0.42;
        this.thump(1.5, 0.85);
        this.audio.play("slam");
        this.audio.crash(1);
        const [x, y] = this.target;
        this.fx.ring(x, y, CREAM, 420, 30);
        this.fx.ring(x, y, "#e0553d", 280, 18);
        this.fx.burst(x, y, 70, [CREAM, "#f2d567", "#e0553d", "#e9d8a6"], { speed: 720, size: 9, life: 1.1 });
      }],
      [2.1, function () {
        this.say("");
        this.love = 0;
        this.loveAt = this.time;
        this.thump(0.5);
        this.audio.play("miss");
      }],
    ];
  }
  paper(ctx, w, h, t) {
    const hit = this.hitAt > 0 && this.time >= this.hitAt;
    const since = this.time - this.hitAt;
    const zoom = this.u * (hit ? 2.75 : lerp(2.3, 2.6, ease(t / 1.6)));
    this.stage(ctx, zoom, 0, py(0, 0, 0.7));
    const p = actor(SWATTER, {
      x: -1.05, y: -0.95, anim: this.time, rage: 45, state: "hunt",
      swat: hit ? { phase: since < 0.9 ? "slam" : "idle", t: 0.1, length: 1 } : { phase: "windup", t: Math.max(0.02, t - 0.35), length: 1.2 },
    });
    // The shadow arrives before they do.
    disc(ctx, 0, 0, 0.02, 1.15 * ease(t / 1.5), `rgba(40,20,50,${0.34 * ease(t / 1.2)})`);
    if (t > 0.3) {
      ctx.globalAlpha = ease((t - 0.3) / 0.3);
      drawPerson(ctx, p, this.time);
      ctx.globalAlpha = 1;
    }
    if (!hit) {
      const k = clamp((t - 0.5) / 1.1);
      disc(ctx, 0.12, 0.12, 0.78, 0.75, "rgba(224,85,61,.25)");
      disc(ctx, 0.12, 0.12, 0.78, 0.75 * k, "rgba(224,85,61,.5)");
    } else {
      // The lemonade did not make it either.
      disc(ctx, 0.5, 0.6, 0.02, 0.9 * ease(since / 0.5), "#f2d567");
    }
    ctx.restore();
    const gap = 37 * this.u;
    const rim = h / 2 + (py(0, 0, 0.8) - py(0, 0, 0.7)) * zoom;
    this.target = [w / 2 + gap, rim];
    const size = 2 * this.u + 0.4;
    if (!hit) {
      this.bug(ctx, w / 2 - gap, rim, size, { heading: -Math.PI / 4, perched: true }, { mood: t > 0.9 ? "shock" : "love", flower: true });
      this.bug(ctx, w / 2 + gap, rim, size, { heading: Math.PI * 0.75, perched: true }, { mood: t > 0.9 ? "shock" : "love" });
      return;
    }
    // Flung clear, and looking back.
    const f = ease(since / 0.5);
    const x = lerp(w / 2 - gap, w * 0.2, f);
    const y = lerp(rim, h * 0.36, f) + (since > 0.5 ? Math.sin(since * 3) * 3 : 0);
    this.bug(ctx, x, y, size, { heading: -Math.PI / 4, spin: since < 0.5 ? (1 - f) * 9 : 0 }, { mood: "shock", flower: true });
    // Splat, and one petal.
    ctx.save();
    ctx.translate(w / 2 + gap, rim);
    const s = slam(since, 3.2) * (1 - clamp((since - 1.1) / 0.5));
    ctx.scale(s, s);
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + 0.1;
      const r = (i % 2 ? 60 : 118 + ((i * 37) % 30)) * this.u;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.82);
    }
    ctx.closePath();
    ctx.fillStyle = CREAM;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6 * this.u;
    ctx.stroke();
    ctx.fill();
    ctx.restore();
    if (since < 1.3) this.word(ctx, "THWACK", w / 2 + gap, rim, 76 * this.u + 10, { fill: "#e0553d", stroke: CREAM, scale: slam(since - 0.02, 4), rot: -0.1 });
    const k = since / 1.6;
    ctx.save();
    ctx.translate(w / 2 + gap + Math.sin(since * 5) * 26 * this.u, rim - 30 * this.u + k * 130 * this.u);
    ctx.rotate(since * 3);
    ctx.beginPath();
    ctx.ellipse(0, 0, 9 * this.u, 5 * this.u, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(214,240,240,.85)";
    ctx.fill();
    ctx.restore();
    const gone = this.love === 0;
    this.counter(ctx, gone ? "Love ×0" : `Love ×${this.love}`, w * 0.77, h * 0.2 + (gone ? Math.min(30, since * 12) : 0), gone ? this.time - this.loveAt : 9, gone ? "#a79bb0" : "#ffb3a6");
  }

  // --- 3. Something small broke ------------------------------------------
  heartBeats() {
    const thud = (power) => function () {
      this.thump(power);
      this.audio.tone(70, 0.2, { vol: 0.4, to: 45 });
      this.audio.tone(60, 0.2, { vol: 0.3, to: 40, at: 0.16 });
    };
    return [
      [0.3, thud(0.12)],
      [1.0, thud(0.16)],
      [1.6, thud(0.2)],
      [1.95, function () {
        this.crackAt = this.time;
        this.stop = 0.3;
        this.thump(1.1, 0.4, "255,141,141");
        this.audio.play("smash");
        this.audio.tone(330, 1.6, { type: "sine", vol: 0.16, to: 98 });
        const [x, y] = this.heartAt ?? [this.w / 2, this.h / 2];
        this.fx.ring(x, y, "#ff8d8d", 340, 20);
        this.fx.burst(x, y, 70, HEARTS, { speed: 560, size: 9, life: 1.3 });
      }],
      [2.5, function () { this.say("Something very small broke, completely."); }],
      ...[2.9, 3.3, 3.7, 4.1].map((t) => [t, function () { this.audio.tone(1200, 0.18, { type: "sine", vol: 0.05, to: 700 }); }]),
    ];
  }
  heart(ctx, w, h, t) {
    const cracked = this.crackAt > 0 && this.time >= this.crackAt;
    const since = this.time - this.crackAt;
    ctx.fillStyle = cracked ? "#1f1630" : "#3b2846";
    ctx.fillRect(-60, -60, w + 120, h + 120);
    const bx = w * 0.4;
    const by = h * 0.62;
    const size = (9 + t * 0.5) * this.u;
    // A spotlight.
    const g = ctx.createRadialGradient(bx, by, 20, bx, by, 420 * this.u);
    g.addColorStop(0, "rgba(255,200,170,.28)");
    g.addColorStop(1, "rgba(255,200,170,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    this.bug(ctx, bx, by, size, { heading: -Math.PI / 4, perched: cracked }, { mood: cracked ? "sad" : "shock", flower: true });
    const hx = w * 0.68;
    const hy = h * 0.36;
    this.heartAt = [hx, hy];
    const s = 92 * this.u;
    if (!cracked) {
      const beats = [0.3, 1.0, 1.6];
      const last = beats.filter((b) => t >= b).at(-1);
      const pump = last === undefined ? 1 : 1 + 0.3 * Math.exp(-(t - last) * 6);
      const tremble = t > 1.6 ? Math.sin(t * 90) * 5 * this.u : 0;
      ctx.save();
      ctx.translate(hx + tremble, hy);
      ctx.scale(pump, pump);
      ctx.shadowColor = "#ff6f61";
      ctx.shadowBlur = 40;
      this.heartPath(ctx, s);
      ctx.fillStyle = "#ff6f61";
      ctx.fill();
      ctx.restore();
    } else {
      for (const side of [-1, 1]) {
        const fall = Math.max(0, since - 0.35);
        ctx.save();
        ctx.translate(hx + side * (14 + since * 34) * this.u, hy + fall * fall * 240 * this.u);
        ctx.rotate(side * (0.12 + fall * 0.5));
        ctx.globalAlpha = clamp(1.6 - fall);
        // Half a heart, along a jagged edge.
        ctx.beginPath();
        ctx.moveTo(0, -s * 1.6);
        for (let i = 0; i <= 6; i++) ctx.lineTo((i % 2 ? 1 : -1) * s * 0.12, -s * 0.7 + (i / 6) * s * 1.7);
        ctx.lineTo(side * s * 2, s * 1.4);
        ctx.lineTo(side * s * 2, -s * 1.6);
        ctx.closePath();
        ctx.clip();
        this.heartPath(ctx, s);
        ctx.fillStyle = "#b8433a";
        ctx.fill();
        ctx.restore();
      }
      // Tears, one at a time.
      const eye = [bx + 7.6 * size, by + 0.6 * size];
      for (let i = 0; i < 4; i++) {
        const k = since - 0.75 - i * 0.4;
        if (k < 0 || k > 1.1) continue;
        const y = eye[1] + k * k * 330 * this.u;
        ctx.beginPath();
        ctx.ellipse(eye[0] + 4, y, 6 * this.u, 10 * this.u, 0, 0, Math.PI * 2);
        ctx.fillStyle = "#8fd0d4";
        ctx.fill();
      }
    }
  }

  // --- 4. Three days -----------------------------------------------------
  mourningBeats() {
    return [
      [0.2, function () {
        this.say("It mourned for three days.");
        this.audio.noise(5, { vol: 0.08, freq: 900 });
      }],
      ...[0.9, 1.9, 2.9].map((t, i) => [t, function () {
        this.days = i + 1;
        this.dayAt = this.time;
        this.thump(0.35);
        this.audio.stamp(0);
      }]),
      [3.4, function () { this.say("For a mosquito, that is most of a life."); }],
      [5.0, function () {
        this.audio.play("windup");
        this.audio.tone(98, 0.9, { type: "sawtooth", vol: 0.08, to: 196 });
      }],
    ];
  }
  mourning(ctx, w, h, t) {
    ctx.fillStyle = "#31405a";
    ctx.fillRect(-60, -60, w + 120, h + 120);
    ctx.save();
    ctx.translate(w / 2, h * 0.56);
    const z = this.u * lerp(2.5, 2.9, t / 5.6);
    ctx.scale(z, z);
    disc(ctx, 0, 0, 0, 3.4, "#3f5963");
    disc(ctx, 0, 0, 0.01, 2.6, "#4a6670");
    // A very small grave: a pebble, a matchstick, a petal.
    drawPrim(ctx, S(0.35, -0.35, 0.02, 0.42, "#6b5648"));
    drawPrim(ctx, B(-0.12, -0.62, 0, -0.02, -0.56, 0.95, "#d8ab7d"));
    drawPrim(ctx, B(-0.3, -0.62, 0.55, 0.16, -0.56, 0.64, "#d8ab7d"));
    drawPrim(ctx, S(-0.07, -0.59, 1.0, 0.07, "#c8553d"));
    drawPrim(ctx, S(0.5, 0.0, 0.1, 0.07, "#ff8d8d"));
    drawPrim(ctx, S(0.62, 0.04, 0.1, 0.07, "#ff8d8d"));
    drawPrim(ctx, S(0.55, -0.06, 0.12, 0.07, "#ffb3a6"));
    drawPrim(ctx, S(0.56, 0.0, 0.16, 0.045, "#f2c14e"));
    disc(ctx, -0.9, 0.75, 0.01, 0.3, "rgba(30,20,40,.35)");
    ctx.restore();
    const mx = w / 2 + px(-0.9, 0.75) * z;
    const my = h * 0.56 + py(-0.9, 0.75, 0.22) * z;
    this.bug(ctx, mx, my, 1.9 * z * 0.62, { heading: -Math.PI / 4, perched: true }, { mood: t > 5 ? "angry" : "sad", flower: true });
    // A leaf for an umbrella.
    ctx.save();
    ctx.translate(mx + 2 * z, my - 27 * z);
    ctx.rotate(-0.12 + Math.sin(t * 2) * 0.03);
    ctx.beginPath();
    ctx.ellipse(0, 0, 34 * z, 11 * z, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#6f9a72";
    ctx.fill();
    ctx.strokeStyle = "#517a57";
    ctx.lineWidth = 2 * z;
    ctx.beginPath();
    ctx.moveTo(-32 * z, 0);
    ctx.lineTo(32 * z, 0);
    ctx.stroke();
    ctx.restore();
    // Rain.
    ctx.strokeStyle = "rgba(200,224,236,.5)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < (this.fx.calm ? 24 : 110); i++) {
      const k = (t * (1.1 + ((i * 0.37) % 1) * 0.6) + i * 0.618) % 1;
      const x = ((i * 0.737) % 1) * (w + 120) - k * 60;
      const y = k * (h + 60) - 30;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 6, y + 22);
    }
    ctx.stroke();
    if (this.days) this.word(ctx, `Day ${this.days}`, w / 2, h * 0.2, 62 * this.u + 10, { fill: "#c3d6e0", scale: slam(this.time - this.dayAt, 3.2), rot: -0.03 });
    if (t > 5) {
      ctx.fillStyle = `rgba(200,60,45,${0.5 * clamp((t - 5) / 0.6)})`;
      ctx.fillRect(-60, -60, w + 120, h + 120);
    }
  }

  // --- 5. Then it made a list --------------------------------------------
  listBeats() {
    const at = (i) => 0.85 + i * 0.46 - i * i * 0.012;
    return [
      [0.2, function () { this.say("Then it made a list."); }],
      ...PEOPLE.map((p, i) => [at(i), function () {
        this.pins = i + 1;
        this.pinAt[i] = this.time;
        this.thump(0.22 + i * 0.05, i === 7 ? 0.25 : 0, "224,85,61");
        this.audio.tick(i * 2 + 2, 120 + i * 20);
        this.audio.play("thud");
        const c = this.cards?.[i];
        if (c) {
          this.fx.burst(c.x, c.y, 12 + i * 3, RED, { speed: 260 + i * 25, size: 5 });
          this.fx.ring(c.x, c.y, "#ff8d6b", 110, 8);
        }
      }]),
      [5.0, function () {
        this.say("Not one of them held the newspaper. It was past caring.");
        this.thump(0.4);
        this.audio.rise(2);
      }],
    ];
  }
  list(ctx, w, h, t) {
    ctx.fillStyle = "#6e4f3c";
    ctx.fillRect(-60, -60, w + 120, h + 120);
    ctx.fillStyle = "#b08358";
    const top = h * 0.1;
    const bottom = h * 0.86;
    ctx.fillRect(w * 0.03, top, w * 0.94, bottom - top);
    ctx.fillStyle = "rgba(80,50,30,.18)";
    for (let i = 0; i < 160; i++) ctx.fillRect(w * 0.03 + ((i * 0.618) % 1) * w * 0.94, top + ((i * 0.381) % 1) * (bottom - top), 3, 3);
    const cols = w > h * 0.9 ? 4 : 2;
    const rows = 8 / cols;
    const cw = Math.min((w * 0.9) / cols, ((bottom - top) / rows) * 0.86);
    const ch = (bottom - top - 14) / rows;
    this.cards = PEOPLE.map((p, i) => ({
      x: w / 2 + ((i % cols) - (cols - 1) / 2) * Math.min((w * 0.9) / cols, cw * 1.3),
      y: top + 7 + ch * (Math.floor(i / cols) + 0.5),
      rot: [-0.06, 0.04, -0.02, 0.07, 0.05, -0.04, 0.03, -0.07][i],
    }));
    const size = Math.min(cw * 0.82, ch * 0.78);
    PEOPLE.forEach((def, i) => {
      if (i >= this.pins) return;
      const c = this.cards[i];
      const since = this.time - this.pinAt[i];
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      const s = slam(since, 2.6);
      ctx.scale(s, s);
      ctx.fillStyle = "rgba(40,20,10,.3)";
      ctx.fillRect(-size / 2 + 5, -size / 2 + 6, size, size * 1.08);
      ctx.fillStyle = CREAM;
      ctx.fillRect(-size / 2, -size / 2, size, size * 1.08);
      const m = size * 0.07;
      ctx.beginPath();
      ctx.rect(-size / 2 + m, -size / 2 + m, size - m * 2, size * 0.74);
      ctx.fillStyle = ["#c9d2b8", "#a9c48a", "#e5c9a8", "#8f9bb3", "#d8c9b4", "#3d5a52", "#b7c0ad", "#5d6488"][i];
      ctx.fill();
      ctx.save();
      ctx.clip();
      const z = size / 74;
      ctx.translate(0, size * 0.1);
      ctx.scale(z, z);
      const who = actor(def, { anim: this.time + i });
      ctx.translate(0, -py(0, 0, skeleton(who).head.z) - 10);
      drawPerson(ctx, who, 1);
      ctx.restore();
      ctx.fillStyle = INK;
      ctx.font = `700 ${Math.max(10, size * 0.105)}px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(def.name, 0, size * 0.44);
      ctx.restore();
    });
    // Red string between them.
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#c8352d";
    ctx.beginPath();
    for (let i = 0; i < this.pins; i++) {
      const c = this.cards[i];
      const y = c.y - size * 0.46;
      if (i) ctx.lineTo(c.x, y);
      else ctx.moveTo(c.x, y);
    }
    ctx.stroke();
    for (let i = 0; i < this.pins; i++) {
      const c = this.cards[i];
      ctx.beginPath();
      ctx.arc(c.x, c.y - size * 0.46, 7, 0, Math.PI * 2);
      ctx.fillStyle = "#e0553d";
      ctx.fill();
    }
    // The author, admiring the work.
    const k = ease((t - 4.7) / 0.5);
    if (k > 0) this.bug(ctx, lerp(-80, w * 0.5, k), h * 0.49, 3.2 * this.u + 0.6, { heading: -Math.PI / 4 }, { mood: "angry", flower: true });
  }

  // --- 6. The vow --------------------------------------------------------
  vowBeats() {
    const words = ["Annoy them.", "Enrage them.", "Bite them.", "Next."];
    return [
      [0.05, function () { this.say(""); }],
      ...words.map((text, i) => [0.35 + i * 0.72 - i * i * 0.035, function () {
        this.words.push({ text, at: this.time });
        this.heat = i + 1;
        this.stop = 0.06 + i * 0.02;
        this.thump(0.5 + i * 0.15, 0.1 + i * 0.05, "240,120,70");
        this.audio.rise(i + 1);
        this.fx.flames = [0, 0.1, 0.3, 0.6, 1][i + 1];
        this.fx.ring(this.w / 2, this.h * 0.4, RED[i % 3], 200 + i * 70, 14);
        this.fx.burst(this.w / 2, this.h * 0.4, 24 + i * 14, RED, { speed: 420 + i * 90, size: 7 });
      }]),
      [3.5, function () {
        this.titleAt = this.time;
        this.heat = 5;
        this.fx.flames = 0.35; // leave room for the last caption
        this.stop = 0.25;
        this.thump(1.4, 0.6, "255,227,155");
        this.audio.crash(4);
        this.audio.stamp(6);
        this.fx.ring(this.w / 2, this.h * 0.42, CREAM, 460, 28);
        this.fx.ring(this.w / 2, this.h * 0.42, "#f2c14e", 320, 18);
        this.fx.burst(this.w / 2, this.h * 0.42, 130, GOLD, { speed: 760, size: 9, life: 1.4 });
      }],
      ...[4.1, 4.5, 4.9].map((t, i) => [t, function () {
        this.fx.burst(this.w * (0.2 + i * 0.3), this.h * 0.26, 34, GOLD, { speed: 420, size: 8, life: 1.1, shape: "spark" });
        this.audio.tick(14 + i * 3, 200);
      }]),
      [4.2, function () { this.say("This time, it's personal."); }],
    ];
  }
  vow(ctx, w, h, t) {
    const heat = Math.min(5, this.heat);
    const A = ["#33264a", "#4d2f48", "#6e3340", "#8a3a36", "#943c33", "#a8662b"][heat];
    const B2 = ["#2b1f38", "#2b1f38", "#321f38", "#3a2138", "#47253f", "#5c2f3a"][heat];
    this.rays(ctx, w / 2, h * 0.45, A, B2, this.time * (0.1 + heat * 0.12));
    const titled = this.titleAt > 0 && this.time >= this.titleAt;
    const since = this.time - this.titleAt;
    const pulse = 1 + Math.sin(t * 9) * 0.02 * heat;
    const size = (8.5 + heat * 0.7) * this.u * pulse;
    this.bug(ctx, w / 2 - 20 * this.u, titled ? h * 0.7 : h * 0.66, titled ? size * 0.8 : size, { heading: -Math.PI / 4, pace: 0.2 }, { mood: "angry", flower: true });
    if (!titled) {
      const cur = this.words.at(-1);
      if (cur) this.word(ctx, cur.text, w / 2, h * 0.34, (74 + this.words.length * 12) * this.u + 10, { scale: slam(this.time - cur.at, 3.6), rot: this.words.length % 2 ? -0.05 : 0.05, glow: 10 + heat * 8, fill: cur.text === "Next." ? "#ffce73" : CREAM });
      return;
    }
    this.word(ctx, "Small Nuisance", w / 2, h * 0.38, 118 * this.u + 8, { scale: slam(since, 4.5) * (1 + Math.sin(since * 3) * 0.012), rot: -0.035, glow: 50 });
  }
}
