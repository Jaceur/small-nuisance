// All sound is made here with the Web Audio API. There are no audio files.
import { Rng } from "./rng.js";

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19];

export class Audio {
  constructor() {
    this.muted = false;
    try {
      this.muted = localStorage.getItem("small-nuisance:muted") === "1";
    } catch { /* storage may be blocked */ }
  }
  /** Browsers only allow sound after a key press or click. */
  start() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.out = ctx.createGain();
    this.out.gain.value = this.muted ? 0 : 0.8;
    this.out.connect(ctx.destination);

    // The buzz: two detuned saws through a filter.
    this.buzzGain = ctx.createGain();
    this.buzzGain.gain.value = 0;
    this.buzzFilter = ctx.createBiquadFilter();
    this.buzzFilter.type = "bandpass";
    this.buzzFilter.frequency.value = 900;
    this.buzzFilter.Q.value = 1.2;
    this.buzzA = ctx.createOscillator();
    this.buzzB = ctx.createOscillator();
    this.buzzA.type = this.buzzB.type = "sawtooth";
    this.buzzA.connect(this.buzzFilter);
    this.buzzB.connect(this.buzzFilter);
    this.buzzFilter.connect(this.buzzGain).connect(this.out);
    this.buzzA.start();
    this.buzzB.start();
    this.setTune("title");
  }
  toggle() {
    this.muted = !this.muted;
    if (this.out) this.out.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.02);
    try {
      localStorage.setItem("small-nuisance:muted", this.muted ? "1" : "0");
    } catch { /* storage may be blocked */ }
    return this.muted;
  }

  buzz(pace, on, choking) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 330 + pace * 190 + Math.sin(t * 9) * 9 - (choking ? 80 : 0);
    this.buzzA.frequency.setTargetAtTime(f, t, 0.04);
    this.buzzB.frequency.setTargetAtTime(f * 1.012, t, 0.04);
    this.buzzGain.gain.setTargetAtTime(on ? 0.012 + pace * 0.035 : 0, t, 0.05);
  }

  tone(freq, len, { type = "triangle", vol = 0.2, to = freq, at = 0, attack = 0.005 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + len + 0.02);
  }
  noise(len, { vol = 0.25, freq = 1200, type = "lowpass", at = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const n = Math.ceil(this.ctx.sampleRate * len);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    s.connect(f).connect(g).connect(this.out);
    s.start(t);
  }

  /** A rising note for each thing counted. */
  tick(n, pts = 80) {
    const steps = [0, 2, 4, 7, 9];
    const m = Math.min(n, 24);
    const f = 294 * Math.pow(2, (steps[m % 5] + 12 * Math.floor(m / 5)) / 12 / 1.4);
    this.tone(f, 0.16, { vol: 0.12 + Math.min(0.1, pts / 2000) });
    this.tone(f * 2, 0.08, { type: "sine", vol: 0.07 });
    if (pts >= 200) this.tone(f / 2, 0.3, { type: "square", vol: 0.04 });
  }
  /** Each rage level, heavier than the last. */
  rise(i) {
    const f = [0, 196, 233, 277, 330][i] ?? 330;
    this.tone(f, 0.4, { type: "sawtooth", vol: 0.07 + i * 0.015, to: f * 1.5 });
    this.tone(f / 2, 0.5, { vol: 0.28, to: f / 3 });
    this.noise(0.2, { vol: 0.12 + i * 0.05, freq: 900 });
  }
  crash(i) {
    this.noise(0.7, { vol: 0.4, freq: 2600 });
    this.tone(90, 0.7, { vol: 0.5, to: 40 });
    [262, 330, 392, 523, 659].slice(0, 2 + i).forEach((f, k) => this.tone(f, 0.9, { type: "sawtooth", vol: 0.045, at: k * 0.03 }));
  }
  stamp(g) {
    this.tone(110, 0.35, { vol: 0.5, to: 50 });
    this.noise(0.16, { vol: 0.4, freq: 1500 });
    const chord = g >= 5 ? [523, 659, 784, 1047, 1319, 1568] : g >= 3 ? [392, 494, 587, 784] : g >= 1 ? [294, 370, 440] : [220, 208];
    chord.forEach((f, k) => this.tone(f, 0.6, { vol: 0.13, at: 0.06 + k * 0.07 }));
  }

  play(name) {
    if (!this.ctx) return;
    switch (name) {
      case "perch": this.tone(900, 0.05, { vol: 0.05, to: 600 }); break;
      case "land": this.tone(240, 0.12, { vol: 0.2, to: 160 }); this.tone(520, 0.1, { vol: 0.08, at: 0.05 }); break;
      case "hit": this.tone(660, 0.18, { vol: 0.22 }); this.tone(880, 0.16, { vol: 0.12, at: 0.05 }); break;
      case "perfect": [660, 880, 1320].forEach((f, i) => this.tone(f, 0.28, { vol: 0.18, at: i * 0.06 })); break;
      case "miss": this.tone(220, 0.35, { type: "square", vol: 0.1, to: 110 }); break;
      case "bitten": this.tone(180, 0.4, { type: "sawtooth", vol: 0.1, to: 520 }); this.noise(0.15, { vol: 0.15 }); break;
      case "windup": this.noise(0.22, { vol: 0.07, freq: 900, type: "bandpass" }); break;
      case "slam": this.noise(0.18, { vol: 0.4, freq: 1600 }); this.tone(120, 0.15, { vol: 0.3, to: 60 }); break;
      case "hurt": this.noise(0.3, { vol: 0.5, freq: 900 }); this.tone(300, 0.6, { type: "square", vol: 0.1, to: 70, at: 0.1 }); break;
      case "curious": this.tone(392, 0.16, { vol: 0.14 }); this.tone(466, 0.22, { vol: 0.14, at: 0.13 }); break;
      case "hunt": [466, 466, 622].forEach((f, i) => this.tone(f, 0.13, { type: "square", vol: 0.09, at: i * 0.09 })); break;
      case "lost": this.tone(440, 0.2, { vol: 0.12 }); this.tone(330, 0.3, { vol: 0.12, at: 0.15 }); break;
      case "refuse": this.tone(180, 0.12, { type: "square", vol: 0.06 }); break;
      case "task": [523, 659, 784].forEach((f, i) => this.tone(f, 0.22, { vol: 0.14, at: 0.15 + i * 0.08 })); break;
      case "escaped": [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.4, { vol: 0.16, at: i * 0.1 })); break;
      case "pick": this.tone(587, 0.12, { vol: 0.15 }); this.tone(880, 0.25, { vol: 0.15, at: 0.08 }); break;
      case "over": [392, 349, 311, 262].forEach((f, i) => this.tone(f, 0.45, { vol: 0.15, at: i * 0.2 })); break;
      case "win": [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.45, { vol: 0.16, at: i * 0.13 })); break;
      case "heal": this.tone(700, 0.3, { vol: 0.15, to: 1100 }); break;
      case "tier": [220, 262, 311, 392].forEach((f, i) => this.tone(f, 0.16, { type: "sawtooth", vol: 0.05, at: i * 0.06 })); break;
      case "dodge": this.tone(700, 0.12, { vol: 0.1, to: 1000 }); break;
      case "windy": this.noise(2.2, { vol: 0.16, freq: 500 }); this.tone(300, 1.4, { type: "sine", vol: 0.05, to: 520, attack: 0.6 }); break;
      case "second": this.tone(980, 0.07, { type: "square", vol: 0.05 }); break;
      case "blown": this.noise(2, { vol: 0.5, freq: 1400 }); this.tone(220, 1.6, { type: "sawtooth", vol: 0.07, to: 900, attack: 0.3 }); break;
      case "gust": this.noise(1.4, { vol: 0.12, freq: 600 }); break;
      case "spray": this.noise(0.6, { vol: 0.12, freq: 3500, type: "highpass" }); break;
      case "rustle": this.noise(0.4, { vol: 0.1, freq: 2000, type: "bandpass" }); break;
      case "twang": this.tone(140, 0.4, { vol: 0.2, to: 120 }); this.tone(283, 0.3, { vol: 0.1, to: 240 }); break;
      case "whine": this.tone(900, 0.5, { type: "sawtooth", vol: 0.04, to: 1150 }); break;
      case "clink": this.tone(1900, 0.2, { vol: 0.12 }); this.tone(2500, 0.15, { vol: 0.1, at: 0.05 }); this.noise(0.3, { vol: 0.08, at: 0.1 }); break;
      case "shatter": for (let i = 0; i < 5; i++) this.tone(2200 + Math.random() * 2400, 0.12, { vol: 0.05, at: 0.04 + i * 0.045 + Math.random() * 0.03 }); break;
      case "chip": this.tone(190, 0.12, { vol: 0.32, to: 90 }); this.noise(0.12, { vol: 0.22, freq: 1800, type: "bandpass" }); break;
      case "crunch": this.noise(0.7, { vol: 0.5, freq: 700 }); this.tone(110, 0.5, { type: "sawtooth", vol: 0.16, to: 40 }); this.tone(80, 0.35, { vol: 0.4, to: 40, at: 0.12 }); this.noise(0.3, { vol: 0.25, freq: 3500, type: "highpass", at: 0.15 }); break;
      case "smash": this.noise(0.4, { vol: 0.3, freq: 4000, type: "highpass" }); this.tone(2100, 0.2, { vol: 0.1 }); break;
      case "thud": this.tone(130, 0.2, { vol: 0.35, to: 70 }); this.tone(110, 0.2, { vol: 0.25, to: 60, at: 0.16 }); break;
      case "click": this.noise(0.04, { vol: 0.35, freq: 3000 }); break;
      case "squish": this.noise(0.2, { vol: 0.18, freq: 500 }); this.tone(300, 0.2, { vol: 0.1, to: 180 }); break;
      case "ring": for (let i = 0; i < 6; i++) this.tone(i % 2 ? 1180 : 980, 0.09, { type: "square", vol: 0.045, at: i * 0.09 }); break;
      case "radio": [440, 554, 659, 554, 440].forEach((f, i) => this.tone(f, 0.2, { type: "square", vol: 0.03, at: i * 0.16 })); break;
      case "woof": this.tone(220, 0.12, { type: "sawtooth", vol: 0.12, to: 150 }); this.tone(200, 0.14, { type: "sawtooth", vol: 0.12, to: 140, at: 0.18 }); break;
      case "hiss": this.noise(0.4, { vol: 0.2, freq: 5000, type: "highpass" }); break;
      case "meow": this.tone(500, 0.5, { type: "sawtooth", vol: 0.06, to: 820, attack: 0.1 }); this.tone(820, 0.3, { type: "sawtooth", vol: 0.05, to: 500, at: 0.4 }); break;
      default:
    }
  }

  // --- A wandering little tune, plucked. It gets busier as people get cross. ---
  setTune(seed) {
    this.tune = new Rng(`tune:${seed}`);
    this.root = [196, 220, 174.6, 207.7][this.tune.int(0, 3)];
    this.motif = Array.from({ length: 8 }, () => (this.tune.chance(0.62) ? this.tune.int(0, 6) : null));
    this.motif[0] ??= 2;
    this.step = 0;
    this.nextNote = 0;
  }
  music(dt, tension, playing) {
    if (!this.ctx || !this.tune) return;
    this.nextNote -= dt;
    if (this.nextNote > 0) return;
    const beat = 0.34 - 0.15 * tension;
    this.nextNote = beat;
    const i = this.step++ % 8;
    const bar = Math.floor(this.step / 8);
    if (!playing && bar % 2) return;
    const vol = 0.05 + tension * 0.05;
    const pluck = (deg, oct, v) => {
      const f = this.root * Math.pow(2, SCALE[deg % SCALE.length] / 12 + oct);
      this.tone(f, 0.32, { vol: v });
      this.tone(f * 2, 0.12, { type: "sine", vol: v * 0.4 });
    };
    const note = this.motif[i];
    if (note !== null && (tension > 0.3 || bar % 4 !== 3)) pluck((note + (bar % 3 === 2 ? 1 : 0)), 1, vol);
    if (i === 0 || (tension > 0.45 && i === 4) || (tension > 0.8 && i % 2 === 0)) pluck(i === 4 ? 3 : 0, -1, vol * 1.5);
    if (tension > 0.6 && i % 2 === 1) this.noise(0.04, { vol: 0.03, freq: 5000, type: "highpass" });
    if (i === 7 && this.tune.chance(0.3)) this.motif[this.tune.int(1, 7)] = this.tune.chance(0.7) ? this.tune.int(0, 6) : null;
  }
}
