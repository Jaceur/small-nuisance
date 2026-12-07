// Ties it together: screens, HUD and the frame loop.
import { Audio } from "./audio.js";
import { Cutscene } from "./cutscene.js";
import { Tutorial } from "./tutorial.js";
import { Input } from "./input.js";
import { PEOPLE } from "./people.js";
import { Renderer } from "./render.js";
import { THEMES } from "./themes.js";
import { cleanSeed, randomSeed } from "./rng.js";
import { Fx } from "./fx.js";
import { ScoreShow } from "./score-show.js";
import { CHAIN_TIME, GUST, TIERS, roomMax, tierFor } from "./chaos.js";
import { generateLevel } from "./level.js";
import { MAX_HP, Run } from "./run.js";
import { World } from "./world.js";
import { PROPS } from "./furniture.js";

const $ = (id) => document.getElementById(id);
const screen = $("screen");
const input = new Input();
const audio = new Audio();
const renderer = new Renderer($("game"));
const fx = new Fx($("fx"));
const tallyShow = new ScoreShow(screen, fx, audio);
const cutscene = new Cutscene(renderer, fx, audio);

const game = { mode: "title", run: null, world: null, pending: null };
const DROP = '<svg viewBox="0 0 20 26" aria-hidden="true"><path d="M10 1c5 8 9 11 9 16a9 8.5 0 0 1-18 0c0-5 4-8 9-16z" fill="#b8452f" stroke="#fff6e4" stroke-width="2"/></svg>';
const ICON = {
  on: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M17 9a4 4 0 0 1 0 6M19.5 6a8 8 0 0 1 0 12"/></svg>',
  off: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M17 9.5l5 5M22 9.5l-5 5"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="5" height="16" rx="1.5"/><rect x="14" y="4" width="5" height="16" rx="1.5"/></svg>',
};

const store = {
  get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(`small-nuisance:${key}`)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`small-nuisance:${key}`, JSON.stringify(value));
    } catch { /* storage may be blocked */ }
  },
};

const escape = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const num = (n) => n.toLocaleString("en-GB");
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// ---------------------------------------------------------------------------
// Screens

function show(html, { veil = false } = {}) {
  fx.clear();
  screen.innerHTML = html;
  screen.className = veil ? "veil" : "";
  screen.scrollTop = 0;
  input.active = false;
  input.clear();
  $("hud").hidden = true;
  $("pause").hidden = true;
  $("touch").hidden = true;
}

function title(seed = cleanSeed(new URLSearchParams(location.search).get("seed")) || randomSeed()) {
  game.mode = "title";
  game.run = null;
  const demo = new Run(seed);
  game.world = new World(demo);
  renderer.reset();
  const best = store.get("bestScore", 0);
  show(`
    <form class="card title-card" id="start">
      <h1>Small Nuisance</h1>
      <p class="lead">You are a mosquito. Eight people are having a perfectly nice time. Flick their switches, set the pet on their things, enrage them, bite them, get out.</p>
      ${input.touch ? `<p>Drag on the left to fly. A small drag is slow and quiet. Let go to settle. The button lands, bites, flicks switches and wakes pets.</p>` : `<dl class="keys">
        <dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dt><dd>Fly, or use the arrow keys. Stop to settle.</dd>
        <dt><kbd>Shift</kbd></dt><dd>Fly slowly and quietly</dd>
        <dt><kbd>Space</kbd></dt><dd>Land, bite, flick switches, wake pets</dd>
      </dl>`}
      <div class="seed">
        <label for="seed">Seed</label>
        <input id="seed" value="${escape(seed)}" maxlength="40" autocomplete="off" spellcheck="false" />
        <button class="btn alt" type="button" id="shuffle">Shuffle</button>
      </div>
      <div class="row"><button class="btn" type="submit">Start flying</button>
        <button class="btn alt" type="button" id="learn">How to play</button>
        <button class="btn alt" type="button" id="story">${store.get("story", false) ? "Watch the story again" : "Watch the story"}</button>
        ${best ? `<span class="muted">Best score: ${num(best)}</span>` : ""}
      </div>
    </form>`);
  $("start").addEventListener("submit", (e) => {
    e.preventDefault();
    audio.start();
    const chosen = cleanSeed($("seed").value) || randomSeed();
    // The first time anyone plays, they should know why.
    if (store.get("story", false)) begin(chosen);
    else story(() => begin(chosen));
  });
  $("learn").addEventListener("click", () => {
    audio.start();
    tutorial();
  });
  $("story").addEventListener("click", () => {
    audio.start();
    const chosen = cleanSeed($("seed").value) || seed;
    story(() => title(chosen));
  });
  $("shuffle").addEventListener("click", () => title(randomSeed()));
  if (!input.touch) screen.querySelector(".btn[type=submit]").focus({ preventScroll: true });
}

/** The practice room. Optional, always available from the menu. */
function tutorial() {
  game.tutorial = new Tutorial(input.touch);
  tutorialRoom();
  audio.setTune("tutorial");
  play();
}

/** Builds whichever room the tutorial's current step happens in. */
function tutorialRoom() {
  const tut = game.tutorial;
  const run = new Run("tutorial");
  run.def = tut.def;
  run.practice = true;
  game.run = run;
  loadWorld();
  tut.attach(game.world);
  tut.entered(game.world);
  tut.needsRoom = false;
}

function tutorialDone() {
  game.mode = "practised";
  game.tutorial = null;
  store.set("tutorial", true);
  audio.play("escaped");
  const go = () => (store.get("story", false) ? begin(randomSeed()) : story(() => begin(randomSeed())));
  show(`
    <div class="card">
      <p class="place">Practice over</p>
      <h2>You're ready</h2>
      <p class="lead">Sneak, break things, hide when they get cross, bite, leave before the wind.</p>
      <p class="muted">In a real room the clock runs, misses can get you swatted when they're furious, and you have three health for eight people.</p>
      <div class="row"><button class="btn" id="go">Start a run</button><button class="btn alt" id="menu">Back to the menu</button></div>
    </div>`, { veil: true });
  $("go").addEventListener("click", go);
  $("menu").addEventListener("click", () => title());
  $("go").focus();
}

/** The opening cut scene, then whatever comes next. */
function story(next) {
  game.mode = "story";
  stage();
  fx.clear();
  screen.className = "story";
  screen.innerHTML = `<p class="caption" id="caption" aria-live="polite"></p><p class="skip">Press Space or tap to skip</p>`;
  cutscene.start($("caption"), () => {
    store.set("story", true);
    audio.setTune("title");
    screen.className = "";
    next();
  });
}

function begin(seed) {
  game.tutorial = null;
  game.run = new Run(seed);
  history.replaceState(null, "", `?seed=${encodeURIComponent(seed)}`);
  audio.play("pick");
  intro();
}

function loadWorld() {
  game.world = new World(game.run);
  renderer.reset();
}

function intro() {
  game.mode = "intro";
  loadWorld();
  audio.setTune(`${game.run.seed}:${game.run.level}`);
  const p = PEOPLE[game.run.level];
  show(`
    <div class="card title-card">
      <p class="place">${escape(THEMES[p.theme].place)}</p>
      <h2>${escape(p.name)}</h2>
      <p class="lead">${escape(p.intro)}</p>
      <p class="hint">${escape(p.hint)}</p>
      <p class="muted">Takes ${p.hits} good bites in a row. ${p.time} seconds until the wind gets up.</p>
      ${game.run.level === 0 ? `<p class="muted">You're too small to push things over, but the pet and the person aren't: wake the pet and let it pounce at you beside their things, or get swatted at near them. The angrier they get, the more the room is worth (up to ×${TIERS.at(-1).mult}), and the quicker they swat. Miss a bite or get swatted and you lose the room's points and one health. When the big gust comes you are blown out: hungry and the run is over, fed and it only costs you ${GUST.penalty} points.</p>` : ""}
      <div class="row"><button class="btn" id="go">Go in</button></div>
    </div>`);
  $("go").addEventListener("click", play);
  $("go").focus({ preventScroll: true });
}

function play() {
  audio.start();
  fx.clear();
  screen.innerHTML = "";
  screen.className = "";
  game.mode = "play";
  input.clear();
  input.active = true;
  document.activeElement?.blur();
  $("hud").hidden = false;
  $("hud").classList.toggle("practice", !!game.tutorial);
  $("hud").classList.toggle("course", !!game.world.def.course);
  $("coach").hidden = !game.tutorial;
  $("banner").classList.remove("go");
  $("hud").classList.toggle("dark", !!game.world.level.theme.night || game.world.level.light === "night");
  $("pause").hidden = false;
  $("touch").hidden = !input.touch;
  hud(true);
}

function pause() {
  if (game.mode !== "play") return;
  game.mode = "pause";
  show(`
    <div class="card">
      <h2>Holding still</h2>
      <p>${num(game.run.score)} points kept, ${num(game.world.tally.total(game.world.person.rage))} riding on this room.</p>
      <p class="muted">Seed ${escape(game.run.seed)}</p>
      <div class="row"><button class="btn" id="go">Carry on</button><button class="btn alt" id="quit">End this run</button></div>
    </div>`, { veil: true });
  $("go").addEventListener("click", play);
  $("quit").addEventListener("click", () => title(game.run.seed));
  $("go").focus();
}

function stage() {
  input.active = false;
  input.clear();
  $("hud").hidden = true;
  $("pause").hidden = true;
  $("touch").hidden = true;
}

/** The score show for the room just left. */
function bill() {
  const { run, world } = game;
  game.mode = "bill";
  const room = run.bank(world);
  const final = run.level >= PEOPLE.length - 1;
  stage();
  tallyShow.room(room, {
    score: run.score,
    note: room.healed ? "Whole list done. One health back." : room.allDone ? "Whole list done." : `${room.nuisances} of 3 nuisances. Finish the list for a bonus and one health back.`,
    button: final ? "See the damage" : "Next person",
    onNext: () => {
      audio.play("pick");
      if (final) return win();
      run.level++;
      run.attempt = 0;
      intro();
    },
  });
}

/** The most a whole run on this seed could be worth. */
function runMax(seed) {
  return PEOPLE.reduce((sum, p, i) => sum + roomMax(generateLevel(seed, i, p), p), 0);
}

function endScreen(heading, text) {
  const { run } = game;
  const s = run.stats;
  const best = store.get("bestScore", 0);
  const record = run.score > best;
  if (record) store.set("bestScore", run.score);
  stage();
  tallyShow.run({
    heading, text, rooms: run.rooms, total: run.score, max: runMax(run.seed), record, best, seed: run.seed,
    stats: [["Broken", s.broken], ["Outbursts", s.outbursts], ["Nuisances", s.nuisances], ["Perfect bites", s.perfects], ["Flying", clock(s.time)]],
    buttons: {
      new: () => begin(randomSeed()),
      same: () => begin(run.seed),
      copy: async (e) => {
        const link = `${location.origin}${location.pathname}?seed=${encodeURIComponent(run.seed)}`;
        try {
          await navigator.clipboard.writeText(link);
          e.target.textContent = "Copied";
        } catch {
          e.target.textContent = "Copy it from the address bar";
        }
      },
    },
  });
}

function over() {
  game.mode = "over";
  audio.play("over");
  const p = PEOPLE[game.run.level];
  const cause = { bite: "A missed bite", swat: "A well-aimed swat", air: "A lungful of something unpleasant", wind: "The wind, on an empty stomach,", pounce: `The ${game.world.animal?.kind ?? "animal"}` }[game.world.cause];
  endScreen(`${p.name} wins`, `${cause} did it. They will sleep well tonight.`);
}

function win() {
  game.mode = "win";
  audio.play("win");
  endScreen("A large nuisance", "Eight people bitten, one net ruined. Somewhere, a lot of calamine lotion is being applied.");
}

// ---------------------------------------------------------------------------
// HUD

let toastTimer = 0;
function toast(text, bad = false) {
  $("toast").textContent = text;
  $("toast").className = bad ? "on bad" : "on";
  toastTimer = 2.2;
}

let last = {};
let rolled = 0;
let hitStop = 0;
function bump(el) {
  const name = el.id === "coach" ? "next" : "bump";
  el.classList.remove(name);
  void el.offsetWidth;
  el.classList.add(name);
}
function banner(big, small = "") {
  const el = $("banner");
  el.firstElementChild.textContent = big;
  el.lastElementChild.textContent = small;
  el.classList.remove("go");
  void el.offsetWidth;
  el.classList.add("go");
}

function set(id, html) {
  if (last[id] !== html) {
    last[id] = html;
    $(id).innerHTML = html;
  }
}

function hud(fresh) {
  const { run, world: w } = game;
  if (fresh) last = {};
  set("count", `${run.level + 1} of ${PEOPLE.length}`);
  const tut = game.tutorial;
  if (tut && !tut.finished) {
    set("coach-step", `Step ${tut.index + 1} of ${tut.count}`);
    set("coach-text", tut.text(w));
    set("coach-nudge", tut.nudge);
  }
  set("who", escape(w.def.name));
  set("hp", Array.from({ length: MAX_HP }, (_, i) => `<i class="${i < run.hp ? "" : "gone"}">${DROP}</i>`).join(""));
  $("hp").setAttribute("aria-label", `${run.hp} of ${MAX_HP} health`);
  set("tasks", w.level.tasks.map((t) => `<li class="${t.done ? "done" : ""}">${escape(t.label)}</li>`).join(""));
  const prompt = w.prompt();
  const box = $("prompt");
  box.className = prompt ? `on ${prompt.kind}` : "";
  if (prompt) set("prompt", `${prompt.kind === "act" ? "<kbd>Space</kbd>" : ""}<span>${escape(prompt.text)}</span>`);
  const tier = tierFor(w.person.rage);
  const best = tierFor(w.person.peakRage);
  const riding = w.tally.total(w.person.peakRage);
  set("score", num(run.score));
  // The room's points roll up rather than jump.
  if (fresh || riding < rolled) rolled = riding;
  rolled += (riding - rolled) * 0.16;
  if (riding - rolled < 3) rolled = riding;
  set("room", riding ? `+${num(Math.round(rolled))}` : "");
  const left = Math.ceil(w.timeLeft);
  set("time", `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`);
  const low = left <= GUST.warnAt ? (left <= 5 ? "low last" : "low") : "";
  if (last.low !== low) $("timer").className = last.low = low;
  $("chain").className = w.chain.n > 1 ? "on" : "";
  if (w.chain.n > 1) {
    if (last.chain !== w.chain.n) {
      last.chain = w.chain.n;
      const b = $("chain").firstElementChild;
      b.textContent = `Chain ${w.chain.n}`;
      bump(b);
    }
    $("chain").lastElementChild.style.transform = `scaleX(${Math.max(0, w.chain.t / CHAIN_TIME).toFixed(2)})`;
  }
  if (last.edge !== tier.index) $("edge").dataset.tier = last.edge = tier.index;
  set("tier", tier.name);
  // The multiplier is the angriest they got; the bar is how angry they are now.
  set("mult", `×${best.mult}`);
  const fill = `scaleX(${(w.person.rage / 100).toFixed(3)})`;
  if (last.fill !== fill) $("rage-fill").style.transform = last.fill = fill;
  const peak = `${w.person.peakRage.toFixed(1)}%`;
  if (last.peak !== peak) $("rage-peak").style.left = last.peak = peak;
  const calming = w.hiddenFor > 0.5 && w.person.rage > 0 && (w.phase === "play" || w.phase === "escape");
  if (last.calming !== calming) $("rage").classList.toggle("hidden", (last.calming = calming));
  $("t-act").textContent = w.phase === "bite" ? "Bite" : w.animalInReach() ? "Wake" : w.propInReach() && !w.spotInReach() ? "Switch" : "Land";
  $("touch").hidden = !input.touch;
  input.biting = w.phase === "bite";
  document.body.classList.toggle("biting", input.biting);
}

const SOUNDS = new Set(["perch", "land", "bitten", "windup", "slam", "curious", "hunt", "lost", "refuse", "task", "escaped", "tier", "gust", "windy", "second", "blown", "spray", "rustle", "twang", "whine"]);
function handle(e) {
  const { run } = game;
  if (SOUNDS.has(e.type)) audio.play(e.type);
  if (e.type === "prop") {
    audio.play(e.sound);
    if (e.prop && !e.landed && PROPS[e.prop.kind].knock) {
      // Every break is a little event: gibs, a word, a shake and a beat of hit-stop.
      const own = e.by === "person";
      renderer.shatter(game.world, e.prop, own);
      audio.play("shatter");
      renderer.shake = Math.max(renderer.shake, own ? 0.55 : 0.35);
      hitStop = Math.max(hitStop, own ? 0.1 : 0.06);
      const [x, y] = renderer.toScreen(e.prop.x, e.prop.y, e.prop.z + 0.3);
      fx.ring(x, y, own ? "#ffce73" : "#fff6e4", own ? 130 : 80, own ? 12 : 8);
      if (own) fx.flash(0.08, "255,206,115");
    }
  }
  if (e.type === "chip") {
    renderer.chip(game.world, e);
    audio.play("chip");
    renderer.shake = Math.max(renderer.shake, 0.4);
  }
  if (e.type === "wreck") {
    renderer.wreck(game.world, e);
    audio.play("crunch");
    renderer.shake = Math.max(renderer.shake, 0.9);
    renderer.kick = 1.4;
    hitStop = Math.max(hitStop, 0.16);
    fx.flash(0.14, "255,206,115");
    const [x, y] = renderer.toScreen(e.x, e.y, e.z);
    fx.ring(x, y, "#ffce73", 220, 16);
    banner("Wrecked", e.by === "pet" ? "The pet did it" : "Their own fault");
  }
  if (e.type === "dial") {
    audio.play(e.result);
  }
  if (e.type === "score") {
    // Bigger points, bigger everything.
    const [x, y] = renderer.toScreen(e.x, e.y, e.z);
    const big = e.pts >= 200;
    fx.burst(x, y, Math.min(60, Math.round(e.pts / 9) + e.chain * 2), big ? ["#c8553d", "#f2c14e", "#e0803c", "#fff6e4"] : ["#2f9c93", "#6cc4b4", "#f2c14e"], { speed: 220 + Math.min(300, e.pts), size: big ? 7 : 5, life: 0.7 });
    if (big) fx.ring(x, y, "#ffce73", 110 + e.pts / 4, 10);
    renderer.kick = Math.min(1.4, renderer.kick + 0.25 + e.pts / 400);
    renderer.shake = Math.max(renderer.shake, Math.min(0.5, e.pts / 900));
    if (big) hitStop = Math.max(hitStop, 0.07);
    audio.tick(e.chain + (big ? 5 : 2), e.pts);
    bump($("room"));
    if (e.kind === "dodge") audio.play("dodge");
    if (e.kind === "own") banner("Own goal", `+${e.pts}`);
    else if (e.kind === "pet" && game.world.tally.lines.pet.count === 1) banner(game.world.animal?.kind === "dog" ? "Good boy" : "Good kitty", `+${e.pts}`);
    else if (e.kind === "list") banner("Whole list", `+${e.pts}`);
    else if (e.chain > 3 && e.chain % 3 === 1) banner(`Chain ${e.chain}`);
  }
  if (e.type === "woke") {
    audio.play(e.kind === "dog" ? "woof" : "meow");
    toast(`The ${e.kind} is awake. Watch out`, true);
  }
  if (e.type === "crouch") audio.play("windup");
  if (e.type === "pounce") audio.play(e.kind === "dog" ? "woof" : "hiss");
  if (e.type === "calmer") toast(`Calming down: ${e.name}`);
  if (e.type === "practiceHurt") toast({ swat: "Swatted! In a real room that costs a health.", air: "Out of breath! In a real room that costs a health." }[e.cause] ?? "That would cost a health in a real room.", true);
  if (e.type === "ouch") {
    renderer.shake = Math.max(renderer.shake, 0.45);
    fx.flash(0.12, "224,85,61");
    audio.play("refuse");
    toast(e.full ? "Missed while they were furious. Swatted!" : "Missed! It stings. Rage +25, go again.", true);
  }
  if (e.type === "tier" && !e.best) toast(`${e.name} again`, e.index >= 3);
  if (e.type === "tier" && e.best) {
    banner(e.name, `×${e.mult}`);
    hitStop = 0.14;
    renderer.kick = 1.4;
    renderer.shake = Math.max(renderer.shake, 0.3 + e.index * 0.12);
    fx.flash(0.08 + e.index * 0.05, "240,130,70");
    const h = renderer.toScreen(game.world.person.x, game.world.person.y, 1.4);
    fx.ring(...h, "#ff8d6b", 160 + e.index * 60, 14);
    fx.burst(...h, 14 + e.index * 14, ["#c8553d", "#e0803c", "#ffce73"], { speed: 300 + e.index * 80 });
  }
  if (e.type === "windy") toast("The wind is getting up", true);
  if (e.type === "blown") {
    banner(e.fed ? "Blown out" : "Blown away", e.fed ? `-${GUST.penalty}` : "Still hungry");
    renderer.shake = 1;
  }
  if (e.type === "task") toast(game.world.allTasks ? "All nuisances done" : `Done: ${e.label}`);
  if (e.type === "slam") renderer.shake = Math.max(renderer.shake, 0.35);
  if (e.type === "bitten") {
    renderer.shake = 0.5;
    toast("Bitten. Get out!", true);
  }
  if (e.type === "hurt") {
    audio.play("hurt");
    run.hp--;
    renderer.shake = 1;
    renderer.flash = 1;
  }
}

function afterWind() {
  const { run, world } = game;
  if (world.person.bitten) return bill();
  world.cause = "wind";
  if (GUST.endsRun) return over();
  run.hp--;
  afterHurt();
}

function afterHurt() {
  const { run, world } = game;
  if (run.hp <= 0) return over();
  run.attempt++;
  const cause = world.cause;
  loadWorld();
  input.clear();
  hud(true);
  const why = { pounce: `Pounced on by the ${world.animal?.kind ?? "animal"}`, bite: "Missed while they were furious", swat: "Swatted", air: "Out of breath", wind: "Blown away" }[cause];
  toast(`${why}. Room points lost, ${run.hp} health left.`, true);
}

// ---------------------------------------------------------------------------
// Frame loop

function wander(w, t) {
  // The title-screen mosquito minds its own business.
  w.timeLeft = 99;
  w.person.susp = 0;
  w.person.state = "calm";
  w.person.swat.phase = "idle";
  const cx = w.level.w / 2 - w.player.x;
  const cy = w.level.h / 2 - w.player.y;
  const a = t * 0.9;
  const x = Math.cos(a) + cx * 0.12;
  const y = Math.sin(a * 1.3) + cy * 0.12;
  return { mx: (x - y) * 0.45, my: (x + y) * 0.45, slow: true, act: false };
}

function tick(dt) {
  const w = game.world;
  if (game.mode === "title") {
    w.update(dt, wander(w, w.time));
    if (w.phase === "hurt") game.world = new World(new Run(w.run.seed));
    w.events.length = 0;
  } else if (game.mode === "play") {
    w.update(dt, input.read());
    const events = w.events.splice(0);
    for (const e of events) handle(e);
    const tut = game.tutorial;
    if (tut) {
      if (tut.update(w, dt)) {
        audio.play("task");
        bump($("coach"));
      }
      if (tut.pinged) {
        tut.pinged = false;
        audio.tick(tut.ring + tut.index * 4 + 2, 120);
        const [x, y] = renderer.toScreen(w.player.x, w.player.y, w.player.z);
        fx.burst(x, y, 18, ["#f2c230", "#33333b", "#fff6e4"], { speed: 260 });
      }
      if (tut.needsRoom) {
        tutorialRoom();
        play();
        toast("Room two: the real thing");
        return;
      }
      w.guide = tut.target(w);
      w.course = w.level.course && !tut.finished && tut.step.rings ? { rings: w.level.course, index: tut.step.rings[0] + tut.ring } : null;
      w.guideHides = !tut.finished && !!tut.step.hides;
      if (tut.finished && w.phase === "done" && w.phaseT > 0.6) return tutorialDone();
    }
    if (w.phase === "hurt" && w.phaseT > 1.35) afterHurt();
    else if (w.phase === "done" && w.phaseT > 0.9 && !game.tutorial) bill();
    else if (w.phase === "blown" && w.phaseT > 1.9) afterWind();
    if (game.mode === "play") hud();
  }
  if (toastTimer > 0 && (toastTimer -= dt) <= 0) $("toast").className = "";
  const p = game.world.person;
  const playing = game.mode === "play";
  const live = playing && (w.phase === "play" || w.phase === "escape");
  audio.buzz(w.player.pace ?? 0, live && !w.player.perched, w.player.choking);
  audio.music(dt, playing ? (w.phase === "escape" ? 1 : p.state === "hunt" ? 0.85 : (p.susp / 100) * 0.7) : 0, playing);
}

let before = performance.now();
function frame(now) {
  let dt = Math.min(0.05, (now - before) / 1000);
  before = now;
  // A hit-stop: the world almost freezes for a beat on big moments.
  const real = dt;
  if (hitStop > 0 && !fx.calm) {
    hitStop -= real;
    dt *= 0.08;
  }
  // Two half-steps keep quick swats and the dial smooth on slow screens.
  if (dt > 0.02) {
    tick(dt / 2);
    tick(dt / 2);
  } else tick(dt);
  renderer.touch = input.touch;
  renderer.aside = game.mode === "title" || game.mode === "intro";
  const staged = game.mode === "bill" || game.mode === "over" || game.mode === "win";
  if (game.mode === "story") {
    cutscene.update(real);
    // Finishing hands over to another screen mid-frame.
    if (game.mode === "story") cutscene.draw();
  } else if (staged) tallyShow.update(real);
  else renderer.draw(game.world, dt, { hud: game.mode === "play" });
  fx.update(real);
  requestAnimationFrame(frame);
}

addEventListener("resize", () => {
  renderer.resize();
  fx.resize();
});
screen.addEventListener("pointerdown", (e) => {
  if (game.mode === "story") cutscene.finish();
  else if (tallyShow.running && !e.target.closest("button")) tallyShow.skip();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
});
addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.code === "Escape" || e.code === "KeyP") {
    if (game.mode === "play") pause();
    else if (game.mode === "pause") play();
  }
  if (e.code === "KeyM") $("mute").click();
  if (game.mode === "story" && !e.repeat && ["Space", "Enter", "Escape"].includes(e.code)) {
    e.preventDefault();
    return cutscene.finish();
  }
  if ((e.code === "Space" || e.code === "Enter") && tallyShow.running && screen.className === "stage" && !e.repeat) {
    e.preventDefault();
    tallyShow.skip();
  }
});
$("pause").innerHTML = ICON.pause;
$("pause").addEventListener("click", pause);
const showMute = () => {
  $("mute").innerHTML = audio.muted ? ICON.off : ICON.on;
  $("mute").setAttribute("aria-label", audio.muted ? "Turn sound on" : "Turn sound off");
};
$("mute").addEventListener("click", () => {
  audio.start();
  audio.toggle();
  showMute();
  $("mute").blur();
});
showMute();

if (matchMedia("(pointer: coarse)").matches) input.setTouch(true);
title();
requestAnimationFrame(frame);

// For poking at the game from the browser console, on your own machine only.
if (["localhost", "127.0.0.1"].includes(location.hostname)) {
  globalThis.nuisance = { game, fx, cutscene, story, tutorial, tallyShow, handle, hud, renderer, tick, begin, intro, play, bill, title, win, over, World, Run };
}
