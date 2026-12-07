// Keyboard and touch, boiled down to one small object per frame.

const MOVE = {
  ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
};

export class Input {
  constructor() {
    this.down = new Set();
    this.edge = { act: false };
    this.stick = { x: 0, y: 0 };
    this.touch = false;
    this.biting = false;
    this.active = false; // only swallow keys while playing
    addEventListener("keydown", (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (this.active && (e.code in MOVE || e.code === "Space")) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      if (!this.active) return;
      if (e.code === "Space" || e.code === "Enter") this.edge.act = true;
    });
    addEventListener("keyup", (e) => this.down.delete(e.code));
    addEventListener("blur", () => this.clear());
    this.bindTouch();
  }
  clear() {
    this.down.clear();
    this.stick = { x: 0, y: 0 };
    this.edge = { act: false };
  }
  bindTouch() {
    const zone = document.getElementById("stick");
    const knob = zone.firstElementChild;
    let id = null;
    let ox = 0;
    let oy = 0;
    zone.addEventListener("pointerdown", (e) => {
      if (this.biting) {
        this.edge.act = true; // the whole screen is the button mid-bite
        return;
      }
      if (id !== null) return;
      id = e.pointerId;
      try {
        zone.setPointerCapture(id);
      } catch { /* pointer already gone */ }
      ox = e.clientX;
      oy = e.clientY;
      knob.style.cssText = `display:block;left:${ox}px;top:${oy}px`;
    });
    zone.addEventListener("pointermove", (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - ox;
      const dy = e.clientY - oy;
      const d = Math.hypot(dx, dy) || 1;
      const m = Math.min(1, d / 48);
      this.stick = { x: (dx / d) * m, y: (dy / d) * m };
      knob.style.setProperty("--x", `${this.stick.x * 48}px`);
      knob.style.setProperty("--y", `${this.stick.y * 48}px`);
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      this.stick = { x: 0, y: 0 };
      knob.style.display = "none";
    };
    zone.addEventListener("pointerup", end);
    zone.addEventListener("pointercancel", end);
    document.getElementById("t-act").addEventListener("pointerdown", (e) => {
      e.preventDefault();
      this.edge.act = true;
    });
    addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") this.setTouch(true);
    }, true);
    // A mouse click on the room does what Space does.
    document.getElementById("game").addEventListener("pointerdown", (e) => {
      if (this.active && e.pointerType === "mouse" && e.button === 0) this.edge.act = true;
    });
  }
  setTouch(on) {
    this.touch = on;
    document.body.classList.toggle("touching", on);
  }
  read() {
    let mx = this.stick.x;
    let my = this.stick.y;
    for (const code of this.down) {
      const m = MOVE[code];
      if (m) {
        mx += m[0];
        my += m[1];
      }
    }
    const d = Math.hypot(mx, my);
    if (d > 1) {
      mx /= d;
      my /= d;
    }
    const out = { mx, my, slow: this.down.has("ShiftLeft") || this.down.has("ShiftRight"), ...this.edge };
    this.edge = { act: false };
    return out;
  }
}
