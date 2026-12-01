// The score show. Points tick into one bite, rage ticks into another, the two bites swell,
// then they crash together into the total and a grade is stamped on it.
//
// Everything is a list of timed steps, run by update(dt), so it can be skipped or tested.
import { CHAOS, GRADES, TIERS, gradeFor } from "./chaos.js";

const num = (n) => Math.round(n).toLocaleString("en-GB");
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const escape = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const TEAL = ["#2f9c93", "#6cc4b4", "#a6e8da"];
const RED = ["#c8553d", "#e0803c", "#ff8d6b"];
const GOLD = ["#f2c14e", "#ffe39b", "#fff6e4", "#e0803c"];

export class ScoreShow {
  constructor(root, fx, audio) {
    Object.assign(this, { root, fx, audio });
    this.running = false;
  }
  $(sel) {
    return this.root.querySelector(sel);
  }
  begin(html) {
    this.root.innerHTML = html;
    this.root.className = "stage";
    this.root.scrollTop = 0;
    this.box = this.$(".show");
    this.hint = document.createElement("p");
    this.hint.className = "skip";
    this.hint.textContent = "Press Space or tap to skip";
    this.box.append(this.hint);
    this.steps = [];
    this.clock = 0;
    this.shake = 0;
    this.heat = 0;
    this.springs = new Map();
    this.rolls = new Map();
    this.running = true;
    this.fx.clear();
  }
  /** Queue something `wait` seconds after the step before it. */
  step(wait, run) {
    this.steps.push({ wait, run });
  }
  spring(sel, kick, base) {
    let s = this.springs.get(sel);
    if (!s) this.springs.set(sel, (s = { el: this.$(sel), s: 1, v: 0, base: 1 }));
    s.v += kick;
    if (base !== undefined) s.base = base;
  }
  roll(sel, to, { speed = 14, format = num, snap = false } = {}) {
    let r = this.rolls.get(sel);
    if (!r) this.rolls.set(sel, (r = { el: this.$(sel), at: 0, format }));
    Object.assign(r, { to, speed, format });
    if (snap || this.instant) r.at = to;
    r.el.textContent = r.format(r.at);
  }
  centre(sel) {
    const r = this.$(sel).getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }
  setHeat(h) {
    this.heat = h;
    this.box.dataset.heat = h;
    this.fx.flames = [0, 0, 0.15, 0.5, 1][h];
  }
  thump(shake, flash = 0, color) {
    if (this.instant) return;
    this.shake = Math.max(this.shake, shake);
    if (flash) this.fx.flash(flash, color);
  }
  sound(fn) {
    if (!this.instant) fn(this.audio);
  }
  skip() {
    if (!this.running) return;
    this.instant = true;
    for (const s of this.steps.splice(0)) s.run();
    for (const r of this.rolls.values()) {
      r.at = r.to;
      r.el.textContent = r.format(r.at);
    }
    this.instant = false;
    this.running = false;
    this.hint.remove();
  }
  update(dt) {
    if (!this.box || !this.box.isConnected) return;
    if (this.running) {
      this.clock += dt;
      while (this.steps.length && this.clock >= this.steps[0].wait) {
        const s = this.steps.shift();
        this.clock -= s.wait;
        s.run();
      }
      if (!this.steps.length) {
        this.running = false;
        this.hint.remove();
      }
    }
    for (const r of this.rolls.values()) {
      if (r.at === r.to) continue;
      r.at += (r.to - r.at) * (1 - Math.exp(-r.speed * dt));
      if (Math.abs(r.to - r.at) < 0.6 && Math.abs(r.to - r.at) < Math.max(0.005, Math.abs(r.to) * 0.002)) r.at = r.to;
      r.el.textContent = r.format(r.at);
    }
    const h = Math.min(dt, 1 / 60);
    for (const s of this.springs.values()) {
      for (let n = 0; n < Math.max(1, Math.round(dt / h)); n++) {
        s.v += (s.base - s.s) * 420 * h;
        s.v *= Math.exp(-13 * h);
        s.s += s.v * h;
      }
      s.s = clamp(s.s, 0.3, 4);
      s.el.style.transform = `scale(${s.s.toFixed(3)})`;
    }
    this.shake = Math.max(0, this.shake - dt * 2.4);
    if (!this.fx.calm) {
      const k = this.shake * this.shake * 26;
      this.box.style.transform = k > 0.2 ? `translate(${(Math.random() - 0.5) * k}px,${(Math.random() - 0.5) * k}px) rotate(${(Math.random() - 0.5) * k * 0.06}deg)` : "";
    }
  }

  // -------------------------------------------------------------------------
  /** One room's points. `room` is World.result() after banking. */
  room(room, { score, note, button, onNext }) {
    this.begin(`
      <div class="show" data-heat="0">
        <div class="rays"></div>
        <header><p>${escape(room.name)}</p><h2>Left ${escape(room.tier.toLowerCase())}</h2></header>
        <div class="welts">
          <div class="welt trouble"><div class="blob"><b id="s-trouble">0</b></div><span>Trouble</span></div>
          <i class="times">×</i>
          <div class="welt rage"><div class="blob"><b id="s-rage">1</b></div><span>Rage</span></div>
        </div>
        <p class="line"><span id="s-line"></span> <em id="s-add"></em></p>
        <div class="grand"><b id="s-grand">0</b></div>
        ${this.gradeHtml(room.max)}
        <footer class="late"><p class="muted">${note}</p><p>Run so far <strong id="s-run">${num(score - room.total)}</strong></p><button class="btn" id="go">${button}</button></footer>
      </div>`);
    this.$("#go").addEventListener("click", onNext);

    // Points, one at a time, getting faster.
    const tokens = [];
    for (const [kind, c] of Object.entries(CHAOS)) {
      const line = room.lines[kind];
      for (let i = 0; i < (line?.count ?? 0); i++) tokens.push({ kind, label: c.label, pts: c.pts, i: i + 1, of: line.count, first: i === 0 });
    }
    let trouble = 0;
    this.step(0.55, () => {});
    tokens.forEach((t, n) => {
      const gap = Math.max(0.07, 0.24 * 0.955 ** n) + (t.first ? 0.14 : 0);
      this.step(gap, () => {
        trouble += t.pts;
        this.roll("#s-trouble", trouble, { speed: 26 });
        this.$("#s-line").textContent = t.of > 1 ? `${t.label} ${t.i} of ${t.of}` : t.label;
        this.$("#s-add").textContent = `+${t.pts}`;
        const size = 0.82 + 0.5 * Math.min(1, trouble / 2600);
        this.spring(".trouble .blob", 3 + t.pts / 28, size);
        this.spring("#s-add", 4 + t.pts / 40);
        this.thump(0.12 + t.pts / 700);
        if (!this.instant) {
          const [x, y] = this.centre(".trouble .blob");
          const [lx, ly] = this.centre("#s-add");
          this.fx.stream(lx, ly, x, y, Math.ceil(t.pts / 50), TEAL[n % 3]);
          if (t.pts >= 200) {
            this.fx.ring(x, y, TEAL[2], 190);
            this.fx.burst(x, y, 16, TEAL, { speed: 380 });
          }
        }
        this.sound((a) => a.tick(n, t.pts));
      });
    });

    // Rage climbs through its levels, each one heavier.
    const top = TIERS.findIndex((t) => t.mult === room.mult);
    this.step(0.45, () => {
      this.$("#s-line").textContent = top ? "Now multiply by their mood" : "They hardly noticed";
      this.$("#s-add").textContent = "";
    });
    this.step(0.25, () => {});
    for (let i = 1; i <= top; i++) {
      this.step(0.36 + i * 0.04, () => {
        this.setHeat(i);
        this.roll("#s-rage", TIERS[i].mult, { snap: true, format: (v) => `${v}` });
        this.$("#s-line").textContent = TIERS[i].name;
        this.$("#s-add").textContent = `×${TIERS[i].mult}`;
        this.spring(".rage .blob", 9 + i * 4, 0.85 + i * 0.13);
        this.spring("#s-add", 10);
        this.thump(0.3 + i * 0.14, 0.06 + i * 0.05, "224,110,70");
        if (!this.instant) {
          const [x, y] = this.centre(".rage .blob");
          this.fx.ring(x, y, RED[i % 3], 150 + i * 60, 8 + i * 3);
          this.fx.burst(x, y, 10 + i * 12, RED, { speed: 260 + i * 110, size: 5 + i });
        }
        this.sound((a) => a.rise(i));
      });
    }

    // Crash.
    const gross = room.total + room.penaltyTaken;
    this.step(0.55, () => {
      this.$("#s-line").textContent = "";
      this.$("#s-add").textContent = "";
      this.box.classList.add("pull");
      this.sound((a) => a.play("windup"));
    });
    this.step(0.3, () => this.box.classList.add("merge"));
    this.step(0.2, () => {
      this.box.classList.add("merged");
      const share = gross / room.max;
      this.roll("#s-grand", gross, { speed: 5 });
      this.spring(".grand b", 26 + share * 26, 1 + Math.min(0.75, share * 0.95));
      this.thump(0.7 + share * 0.5, 0.35 + top * 0.08);
      this.box.style.setProperty("--glow", `${12 + share * 60}px`);
      if (!this.instant) {
        const [x, y] = this.centre(".grand b");
        this.fx.ring(x, y, "#fff6e4", 320, 22);
        this.fx.ring(x, y, "#e0803c", 220, 14);
        this.fx.burst(x, y, 40 + top * 26, top >= 3 ? GOLD : [...TEAL, ...RED], { speed: 480 + top * 110, size: 7 + top, life: 1.1 });
      }
      this.sound((a) => a.crash(top));
    });
    // The count keeps thumping while it rolls.
    for (let i = 0; i < 6; i++) this.step(0.13, () => {
      this.spring(".grand b", 3);
      this.sound((a) => a.tick(i + 6, 60));
    });
    if (room.penaltyTaken > 0) {
      this.step(0.6, () => {
        this.$("#s-line").textContent = "Blown out by the wind";
        this.$("#s-add").textContent = `-${num(room.penaltyTaken)}`;
        this.$("#s-add").classList.add("bad");
        this.roll("#s-grand", room.total, { speed: 9 });
        this.spring(".grand b", -10);
        this.thump(0.4);
        this.sound((a) => a.play("gust"));
      });
    }
    this.gradeSteps(room.total, room.max);
    this.step(0.45, () => {
      this.$(".late").classList.add("on");
      this.fx.flames *= 0.3; // let the buttons be read
      this.roll("#s-run", score, { speed: 7 });
      if (this.rolls.get("#s-run").at === 0) this.rolls.get("#s-run").at = score - room.total;
      if (this.instant) this.rolls.get("#s-run").at = score;
      this.spring("#s-run", 6);
      this.$("#go").focus();
    });
  }

  /** The whole run. */
  run({ heading, text, rooms, total, max, record, best, stats, seed, buttons }) {
    this.begin(`
      <div class="show final" data-heat="0">
        <div class="rays"></div>
        <header><p>${escape(text)}</p><h2>${escape(heading)}</h2></header>
        <ol class="rooms">${Array.from({ length: 8 }, (_, i) => `<li id="r${i}" class="${rooms[i] ? "" : "none"}"><b>${rooms[i] ? rooms[i].grade.letter : "–"}</b><span>${rooms[i] ? num(rooms[i].total) : ""}</span></li>`).join("")}</ol>
        <div class="grand"><b id="s-grand">0</b></div>
        ${this.gradeHtml(max)}
        <footer class="late">
          <p class="${record ? "record" : "muted"}">${record ? "Your best yet" : best ? `Your best is ${num(best)}` : "No points kept this time"}</p>
          <dl class="tiny">${stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
          <p class="muted">Seed ${escape(seed)}</p>
          <div class="row"><button class="btn" id="new">New run</button><button class="btn alt" id="same">Same seed</button><button class="btn alt" id="copy">Copy link</button></div>
        </footer>
      </div>`);
    for (const [id, fn] of Object.entries(buttons)) this.$(`#${id}`).addEventListener("click", fn);
    this.box.classList.add("merged");
    let sum = 0;
    this.step(0.6, () => {});
    rooms.forEach((r, i) => {
      this.step(Math.max(0.2, 0.42 - i * 0.03), () => {
        sum += r.total;
        this.$(`#r${i}`).classList.add("on");
        this.spring(`#r${i}`, 12 + r.grade.index * 2);
        this.roll("#s-grand", sum, { speed: 9 });
        this.spring(".grand b", 8 + r.grade.index * 3, 1 + Math.min(0.6, (sum / max) * 0.9));
        this.box.style.setProperty("--glow", `${8 + (sum / max) * 60}px`);
        this.setHeat(clamp(Math.floor((sum / max) * 7), 0, 4));
        this.thump(0.25 + r.grade.index * 0.07);
        if (!this.instant) {
          const [x, y] = this.centre(`#r${i}`);
          this.fx.burst(x, y, 8 + r.grade.index * 5, r.grade.index >= 4 ? GOLD : TEAL, { speed: 300 });
          const [gx, gy] = this.centre(".grand b");
          this.fx.stream(x, y, gx, gy, 4 + r.grade.index, "#ffe39b");
        }
        this.sound((a) => a.tick(i * 2, 150));
      });
    });
    this.step(0.5, () => {
      if (record && !this.instant) {
        const [x, y] = this.centre(".grand b");
        this.fx.ring(x, y, "#f2c14e", 300, 18);
        this.fx.burst(x, y, 60, GOLD, { speed: 560, life: 1.2 });
        this.thump(0.6, 0.25, "255,227,155");
        this.sound((a) => a.crash(3));
      }
    });
    this.gradeSteps(total, max);
    this.step(0.5, () => {
      this.$(".late").classList.add("on");
      this.fx.flames *= 0.3; // let the buttons be read
      this.$("#new").focus();
    });
  }

  gradeHtml(max) {
    return `
      <div class="grade">
        <div class="track"><i id="s-fill"></i>${GRADES.slice(1).map((g, i) => `<s id="g${i + 1}" style="left:${g.at * 100}%"><u>${g.letter}</u></s>`).join("")}</div>
        <p class="of">most possible <strong>${num(max)}</strong></p>
        <div class="stamp" id="s-stamp"><b></b><span></span></div>
      </div>`;
  }
  gradeSteps(total, max) {
    const share = clamp(total / max, 0, 1);
    const grade = gradeFor(share);
    this.step(1.0, () => this.box.classList.add("grading"));
    for (let i = 1; i <= grade.index; i++) {
      this.step(i === 1 ? 0.35 : 0.24, () => {
        this.$("#s-fill").style.transform = `scaleX(${GRADES[i].at})`;
        this.$(`#g${i}`).classList.add("on");
        this.spring(`#g${i} u`, 14);
        this.thump(0.14 + i * 0.03);
        if (!this.instant) {
          const [x, y] = this.centre(`#g${i}`);
          this.fx.burst(x, y, 6 + i * 2, GOLD, { speed: 220, size: 4 });
        }
        this.sound((a) => a.tick(i * 2 + 4, 120));
      });
    }
    this.step(0.3, () => {
      this.$("#s-fill").style.transform = `scaleX(${share})`;
    });
    this.step(0.55, () => {
      const el = this.$("#s-stamp");
      el.querySelector("b").textContent = grade.letter;
      el.querySelector("span").textContent = grade.name;
      el.dataset.g = grade.index;
      el.classList.add("on");
      this.thump(0.6 + grade.index * 0.1, 0.12 + grade.index * 0.05, grade.index >= 5 ? "255,227,155" : undefined);
      if (grade.index >= 5) {
        this.setHeat(4);
        this.box.classList.add("gold");
      }
      if (!this.instant) {
        const [x, y] = this.centre("#s-stamp");
        this.fx.ring(x, y, grade.index >= 5 ? "#f2c14e" : "#fff6e4", 160 + grade.index * 40, 14);
        this.fx.burst(x, y, 14 + grade.index * 18, grade.index >= 4 ? GOLD : RED, { speed: 300 + grade.index * 70, life: 1 });
      }
      this.sound((a) => a.stamp(grade.index));
    });
    for (let k = 0; k < Math.max(0, grade.index - 3); k++) {
      this.step(0.22, () => {
        if (this.instant) return;
        this.fx.burst(this.fx.w * (0.15 + Math.random() * 0.7), this.fx.h * (0.15 + Math.random() * 0.4), 34, GOLD, { speed: 420, life: 1.2, shape: "spark", size: 8 });
        this.thump(0.25);
        this.sound((a) => a.tick(12 + k * 3, 200));
      });
    }
  }
}
