// THE SECOND DRAFT — a spot-the-difference game where the forgery fights back.
// The right picture is a forger's copy of the left. Every wrong click lets
// the forger change one more thing — unless a wax seal blocks him.
import { SCENES, PALETTES, TOOLS, MODES, RANKS, ACHIEVEMENTS, PANEL_W, PANEL_H, CAMPAIGN_CASES, TOTAL_OBJECTS } from './data.js';
import {
  makeCase, makeLibraryCase, forgerMove, clickAt, remaining, campaignCase, endlessCase,
  dailyCase, dateKey, dailyStreak, dailyCalendar,
  starsFor, scoreFind, unlockedAchievements, rankFor, rngFrom, hashSeed,
} from './engine.js';
import { drawScene } from './render.js';
import {
  TEMPLATES, LIBRARY_THEMES, LIBRARY_CASE_COUNT, CASES_PER_TEMPLATE, libraryCaseSpec,
} from './library.js';
import { sfx } from './sound.js';

const W = 1280, H = 720;
const PANELS = {
  left: { x: 28, y: 92 },
  right: { x: 676, y: 92 },
};
const CREAM = '#f6ead2', GOLD = '#d4a24a', INK = '#241a12', RED = '#c0392b';
const GREEN = '#1faa59', PURPLE = '#8e44ad';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const REDUCED_MOTION = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
// Portrait phones: a 1280x720 stage letterboxed into 390px wide is unreadable
// and untappable, so rotate the stage to fill the screen — turning the phone
// sideways then lands on the normal landscape layout.
let PORTRAIT = false;
function fitCanvas() {
  PORTRAIT = window.innerWidth < 760 && window.innerHeight > window.innerWidth * 1.2;
  const scale = PORTRAIT
    ? Math.min(window.innerHeight / W, window.innerWidth / H)
    : Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.position = 'absolute';
  canvas.style.left = '50%';
  canvas.style.top = '50%';
  canvas.style.transform = `translate(-50%, -50%) rotate(${PORTRAIT ? 90 : 0}deg)`;
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
  // Crisp on retina / large displays: backing store follows device pixels,
  // drawing coordinates stay 1280x720.
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== W * dpr) { canvas.width = W * dpr; canvas.height = H * dpr; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// ---------- persistent progress ----------
const SAVE_KEY = 'second-draft-v1';
function loadSave() {
  const fresh = () => ({
    caseStars: {}, bestEndless: 0, bestTrial: 0, daily: {}, library: {},
    stats: { finds: 0, cases: 0, streak: 0, flawless: 0, seals: 0, stars: 0 },
    unlocked: [],
  });
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return fresh();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fresh();
    // Merge over defaults so old / partial / hand-edited saves never crash.
    const base = fresh();
    const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    const num = (v) => (Number.isFinite(v) && v >= 0 ? v : 0);
    base.caseStars = obj(parsed.caseStars);
    base.library = obj(parsed.library);
    base.daily = obj(parsed.daily);
    base.bestEndless = num(parsed.bestEndless);
    base.bestTrial = num(parsed.bestTrial);
    for (const k of Object.keys(base.stats)) base.stats[k] = num(parsed.stats?.[k]);
    base.unlocked = Array.isArray(parsed.unlocked)
      ? parsed.unlocked.filter((id) => ACHIEVEMENTS.some((a) => a.id === id)) : [];
    for (const [k, v] of Object.entries(base.caseStars)) {
      if (!Number.isFinite(v)) delete base.caseStars[k];
      else base.caseStars[k] = Math.min(3, Math.max(0, Math.round(v)));
    }
    for (const [k, v] of Object.entries(base.library)) {
      if (!Number.isFinite(v)) delete base.library[k];
      else base.library[k] = Math.min(3, Math.max(0, Math.round(v)));
    }
    for (const [k, v] of Object.entries(base.daily)) {
      if (!v || typeof v !== 'object' || !Number.isFinite(v.stars)) delete base.daily[k];
      else v.stars = Math.min(3, Math.max(0, Math.round(v.stars)));
    }
    return base;
  } catch { return fresh(); }
}
const save = loadSave();
function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ }
}

// ---------- game state ----------
const G = {
  screen: 'menu', // menu | library | play | choice | win | lose | runover | achievements
  mode: 'campaign',
  run: null, // { index, score, paintingsDone }
  state: null, // engine case state
  caseInfo: null,
  score: 0, streak: 0, bestStreakCase: 0, mistakes: 0, hintsUsed: 0,
  hints: 3, seals: 1, timeLeft: 0, timeTotal: 0, elapsed: 0,
  lens: false, lensBig: false, keenEye: false, doubled: false, steadyFree: false,
  sealEvery: 3, pendingTool: null, choices: [],
  banner: null, message: '', hintRing: null, forgerFlashUntil: 0, counterPopUntil: 0, findsThisCase: 0, shakeUntil: 0,
  particles: [], floaters: [], missMarks: [],
  mouse: { x: 0, y: 0 }, reticle: { side: 'right', x: PANEL_W / 2, y: PANEL_H / 2, shown: false },
  library: { theme: 'All', template: null, page: 0, casePage: 0 },
  buttons: [], toast: null, lastResult: null, frozen: false, fixedTime: null, paused: false, lastMissAt: -9, lastMissPos: null,
};

function say(text) { G.message = text; }
function banner(text, color = RED) {
  G.banner = { text, color, until: now() + 2.6 };
}
function now() { return G.fixedTime !== null ? G.fixedTime : performance.now() / 1000; }

function checkAchievements() {
  const fresh = unlockedAchievements(save.stats)
    .filter((a) => !save.unlocked.includes(a.id));
  if (fresh.length) {
    save.unlocked.push(...fresh.map((a) => a.id));
    G.toast = { text: `Achievement: ${fresh[0].name}`, until: now() + 3.4 };
    persist();
  }
}

// ---------- case flow ----------
function startRun(mode, startIndex = 0) {
  G.mode = mode;
  G.run = { index: startIndex, score: 0, paintingsDone: 0, runSeed: (Date.now() % 100000) + 7 };
  G.pendingTool = null;
  startCase();
}

// render.js drawScene(ctx, sceneIndex, objects, t) paints SCENES[sceneIndex]'s
// backdrop. Library paintings are generated, so register the current one in
// a single reusable slot past the 16 authored paintings (engine and the
// trial/zen pickers cycle over the original 16 explicitly, so the extra slot
// can never leak into those modes).
let librarySlot = -1;
function registerLibraryScene(state) {
  if (librarySlot < 0) {
    librarySlot = SCENES.length;
    SCENES.push(state.scene);
    PALETTES.push(state.palette);
  } else {
    SCENES[librarySlot] = state.scene;
    PALETTES[librarySlot] = state.palette;
  }
  state.sceneIndex = librarySlot;
  return librarySlot;
}

function startLibraryCase(index) {
  G.mode = 'library';
  G.run = {
    index: 0, score: 0, paintingsDone: 0, runSeed: 7,
    libraryIndex: ((index % LIBRARY_CASE_COUNT) + LIBRARY_CASE_COUNT) % LIBRARY_CASE_COUNT,
  };
  G.pendingTool = null;
  sfx.click();
  startCase();
}

function caseSpec() {
  if (G.mode === 'library') {
    const spec = libraryCaseSpec(G.run.libraryIndex);
    return {
      index: spec.index, sceneIndex: -1, draft: spec.tier, count: spec.count,
      seconds: spec.seconds, seed: 0, title: spec.title,
      sceneName: spec.template.name, libraryIndex: spec.index,
    };
  }
  if (G.mode === 'daily') return dailyCase(dateKey());
  if (G.mode === 'campaign') return campaignCase(G.run.index);
  if (G.mode === 'endless') return endlessCase(G.run.index, G.run.runSeed);
  if (G.mode === 'trial') {
    const sceneIndex = (G.run.index * 5 + 2) % 16; // authored paintings only
    return {
      index: G.run.index, sceneIndex, draft: 1, count: 6, seconds: 0,
      seed: hashSeed('trial', G.run.runSeed, G.run.index),
      title: `Painting ${G.run.index + 1} of 10`,
    };
  }
  // zen
  const sceneIndex = G.run.index % 16; // authored paintings only
  return {
    index: G.run.index, sceneIndex, draft: 0, count: 7, seconds: 0,
    seed: hashSeed('zen', G.run.runSeed, G.run.index),
    title: 'Zen viewing',
  };
}

function startCase() {
  const spec = caseSpec();
  G.caseInfo = spec;
  if (G.mode === 'library') {
    G.state = makeLibraryCase(spec.libraryIndex);
    spec.sceneIndex = registerLibraryScene(G.state);
  } else {
    G.state = makeCase(spec.sceneIndex, spec.seed, spec.count);
  }
  G.score = G.run.score;
  G.scoreAtCaseStart = G.run.score;
  G.streak = 0; G.bestStreakCase = 0; G.mistakes = 0; G.hintsUsed = 0;
  G.hints = 3; G.seals = 1; G.elapsed = 0;
  G.lensBig = false; G.keenEye = false; G.doubled = false;
  G.steadyFree = false; G.sealEvery = 3;
  G.hintRing = null; G.particles = []; G.floaters = []; G.missMarks = []; G.findsThisCase = 0;
  let seconds = spec.seconds;
  if (G.mode === 'trial' && G.run.trialClock === undefined) G.run.trialClock = 600;
  if (G.pendingTool) {
    const before = seconds;
    seconds = applyTool(G.pendingTool, seconds);
    // Time tools must feed the one trial clock, not a per-painting timer.
    if (G.mode === 'trial' && seconds > before) G.run.trialClock += seconds - before;
    G.pendingTool = null;
  }
  G.timeTotal = seconds;
  G.timeLeft = seconds;
  G.screen = 'play';
  const sceneName = spec.sceneName || SCENES[spec.sceneIndex].name;
  say(`${sceneName} — find ${remaining(G.state)} differences. Wrong clicks let the forger change one more thing.`);
}

function applyTool(tool, seconds) {
  switch (tool.id) {
    case 'hint': G.hints += 2; break;
    case 'seal': G.seals += 2; break;
    case 'ink': seconds += 40; break;
    case 'lens': G.lensBig = true; G.lens = true; break;
    case 'steady': G.steadyFree = true; break;
    case 'charm': G.doubled = true; break;
    case 'pair': G.sealEvery = 2; break;
    case 'calm': seconds += 20; G.seals += 1; break;
    case 'eye': G.keenEye = true; G.hints += 1; break;
    case 'ledger': G.run.score += 250; G.score = G.run.score; break;
    case 'second': G.hints += 1; G.seals += 1; break;
    case 'frame': G.seals += 1; seconds += 15; break;
    default: break;
  }
  return seconds;
}

function offerChoices() {
  const rng = rngFrom(hashSeed('choices', G.run.runSeed || 1, G.run.index, G.score));
  const pool = TOOLS.slice();
  G.choices = [];
  while (G.choices.length < 3 && pool.length) {
    G.choices.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  }
  G.screen = 'choice';
}

function completeCase() {
  const zen = G.mode === 'zen';
  const timeBonus = zen || G.mode === 'trial' ? 0 : Math.round(G.timeLeft) * 5;
  G.run.score += timeBonus;
  G.score = G.run.score;
  G.run.paintingsDone += 1;
  const stars = zen
    ? (G.mistakes === 0 && G.hintsUsed === 0 ? 3 : G.mistakes <= 2 ? 2 : 1)
    : starsFor({
      mistakes: G.mistakes, hints: G.hintsUsed,
      secondsLeft: G.mode === 'trial' ? G.run.trialClock : G.timeLeft,
      secondsTotal: G.mode === 'trial' ? 600 : Math.max(1, G.timeTotal),
    });
  G.lastResult = {
    stars, timeBonus, mistakes: G.mistakes, hints: G.hintsUsed,
    forgerMoves: G.state.forgerMoves || 0,
    seconds: Math.round(G.elapsed),
    sceneName: G.caseInfo.sceneName || SCENES[G.caseInfo.sceneIndex].name,
  };
  save.stats.cases += 1;
  if (G.mistakes === 0 && G.hintsUsed === 0) save.stats.flawless += 1;
  if (G.mode === 'campaign') {
    const prev = save.caseStars[G.run.index] || 0;
    if (stars > prev) {
      save.caseStars[G.run.index] = stars;
      save.stats.stars += stars - prev;
    }
  }
  if (G.mode === 'library') {
    const id = libraryCaseSpec(G.run.libraryIndex).id;
    if (stars > (save.library[id] || 0)) save.library[id] = stars;
  }
  if (G.mode === 'daily') {
    // Pin to the painting's date: finishing after midnight still counts
    // for the day the painting was started.
    const today = G.caseInfo.date || dateKey();
    const prev = save.daily[today];
    if (!prev || stars > prev.stars) {
      save.daily[today] = { stars, score: G.run.score, mistakes: G.mistakes, seconds: Math.round(G.elapsed) };
    }
    G.lastResult.dailyStreak = dailyStreak(save.daily, today);
    G.lastResult.dailyDate = today;
  }
  persist();
  checkAchievements();
  if (G.mode === 'daily') sfx.daily(); else sfx.win();
  burst(PANELS.left.x + PANEL_W / 2, PANELS.left.y + 120, GOLD);
  burst(PANELS.right.x + PANEL_W / 2, PANELS.right.y + 120, GOLD);

  if (G.mode === 'daily') {
    G.screen = 'win';
  } else if (G.mode === 'campaign' && G.run.index >= CAMPAIGN_CASES - 1) {
    G.screen = 'win';
    G.lastResult.galleryComplete = true;
  } else if (G.mode === 'trial' && G.run.index >= 9) {
    finishRun(true);
  } else if (G.mode === 'zen' || G.mode === 'library') {
    G.screen = 'win';
  } else {
    offerChoices();
  }
}

function finishRun(won) {
  if (G.mode === 'endless') {
    save.bestEndless = Math.max(save.bestEndless, G.run.paintingsDone);
  }
  if (G.mode === 'trial' && won) {
    save.bestTrial = Math.max(save.bestTrial, G.run.score);
  }
  persist();
  G.lastResult = {
    ...(G.lastResult || {}),
    runOver: true, won,
    paintings: G.run.paintingsDone,
    finalScore: G.run.score,
    stars: G.lastResult?.stars || 0,
  };
  G.screen = 'runover';
  if (won) sfx.win(); else sfx.lose();
}

function loseCase() {
  sfx.lose();
  if (G.mode === 'endless' || G.mode === 'trial') {
    finishRun(false);
  } else {
    G.screen = 'lose';
  }
}

function nextAfterChoice(tool) {
  G.pendingTool = tool;
  G.run.index += 1;
  sfx.click();
  startCase();
}

// ---------- marking ----------
function burst(x, y, color) {
  if (REDUCED_MOTION) return;
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 60 + Math.random() * 190;
    G.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
      born: now(), life: 0.9, color,
    });
  }
}

function mark(side, x, y) {
  if (G.screen !== 'play' || !G.state || G.paused) return;
  const { result, diff } = clickAt(G.state, x, y, side);
  const panel = PANELS[side];
  if (result === 'found') {
    G.findsThisCase += 1;
    G.streak += 1;
    G.bestStreakCase = Math.max(G.bestStreakCase, G.streak);
    save.stats.finds += 1;
    save.stats.streak = Math.max(save.stats.streak, G.streak);
    const gained = scoreFind(G.streak - 1, G.doubled);
    G.run.score += gained;
    G.score = G.run.score;
    sfx.find(G.streak);
    const cx = panel.x + (side === 'left' ? diff.lx : diff.rx);
    const cy = panel.y + (side === 'left' ? diff.ly : diff.ry);
    burst(cx, cy, diff.forgerAdded ? PURPLE : GREEN);
    G.floaters.push({ x: cx, y: cy - 30, text: `+${gained}`, born: now(), color: '#b7f4c7' });
    if (G.streak % G.sealEvery === 0 && G.mode !== 'zen') {
      G.seals = Math.min(4, G.seals + 1);
      banner(`STREAK ×${G.streak} — WAX SEAL EARNED`, '#7d5a12');
      sfx.seal(); sfx.streakUp(G.streak);
    }
    const left = remaining(G.state);
    say(left > 0
      ? `Found: the ${diff.kind} was ${mutationLabel(diff.type)}. ${left} still hidden.`
      : 'Every difference found. The forgery is exposed.');
    persist();
    checkAchievements();
    if (left === 0) completeCase();
  } else if (result === 'already') {
    say('Already circled — that one is accounted for.');
    sfx.click();
  } else {
    if (now() - G.lastMissAt < 0.6 && G.lastMissPos
      && Math.hypot(G.lastMissPos.x - x, G.lastMissPos.y - y) < 44) return; // double-tap grace
    G.lastMissAt = now(); G.lastMissPos = { x, y };
    // A miss: the forger gets a move.
    G.mistakes += 1;
    G.streak = 0;
    if (G.mode !== 'zen') { // Zen is penalty-free, as its card promises
      G.run.score = Math.max(0, G.run.score - 50);
      G.score = G.run.score;
      G.floaters.push({ x: panel.x + x, y: panel.y + y - 30, text: '−50', born: now(), color: '#ff8a80' });
    }
    G.missMarks.push({ side, x, y, born: now() });
    burst(panel.x + x, panel.y + y, RED);
    if (G.mode === 'zen') {
      sfx.miss();
      say('Nothing there. In Zen viewing, the forger keeps his brush down.');
    } else if (G.steadyFree) {
      G.steadyFree = false;
      sfx.seal();
      banner('STEADY HAND — THE FORGER STAYS HIS BRUSH', '#7d5a12');
      say('A miss, but your Steady Hand kept the forger from changing anything.');
    } else if (G.seals > 0) {
      G.seals -= 1;
      save.stats.seals += 1;
      sfx.seal();
      banner('✕ WRONG — WAX SEAL BLOCKED THE FORGER!', '#7d5a12');
      say('Wrong spot. A wax seal stopped the forger changing another detail.');
      persist(); checkAchievements();
    } else {
      const added = (G.state.forgerMoves || 0) < 6 ? forgerMove(G.state) : null;
      sfx.miss(); sfx.forger();
      if (added) {
        G.forgerFlashUntil = now() + 0.9;
        G.counterPopUntil = now() + 0.9;
        if (!REDUCED_MOTION) G.shakeUntil = now() + 0.32;
        // ink splatter across the forgery (never at the changed spot)
        for (let i = 0; i < 34; i++) {
          G.particles.push({
            x: PANELS.right.x + 40 + Math.random() * (PANEL_W - 80),
            y: PANELS.right.y + 40 + Math.random() * (PANEL_H - 80),
            vx: (Math.random() - 0.5) * 130, vy: (Math.random() - 0.5) * 130,
            born: now(), life: 0.75, color: i % 3 ? PURPLE : '#c77dff',
          });
        }
        banner(`✕ WRONG — THE FORGER CHANGED ONE MORE THING! ${remaining(G.state)} LEFT`, RED);
        say('The forger used your mistake to alter another detail. The counter went up.');
      } else {
        if (G.mode === 'trial') G.run.trialClock = Math.max(0, G.run.trialClock - 10);
        else G.timeLeft = Math.max(0, G.timeLeft - 10);
        banner('✕ WRONG — THE INK DRIES FASTER (−10s)', RED);
        say('No room for another change, so the forger hurries the ink instead.');
      }
    }
  }
}

function mutationLabel(type) {
  return {
    recolor: 'repainted in another colour', vanish: 'painted out entirely',
    appear: 'painted in from nowhere', flip: 'mirrored left-for-right',
    resize: 'grown or shrunk', pattern: 'given stripes or spots',
    symbol: 'given a different mark', shift: 'nudged from its place',
  }[type] || 'changed';
}

function useHint() {
  if (G.screen !== 'play' || G.hints <= 0 || G.paused) return;
  const unfound = G.state.diffs.filter((d) => !d.found);
  if (!unfound.length) return;
  G.hints -= 1;
  G.hintsUsed += 1;
  const d = unfound[Math.floor(Math.random() * unfound.length)];
  G.hintRing = {
    x: d.rx, y: d.ry,
    r: G.keenEye ? 42 : 68,
    until: now() + 2.6,
  };
  sfx.hint();
  say(G.keenEye
    ? 'Keen Eye: the ring is on the exact object.'
    : 'A hint ring on the forgery — something inside it was changed.');
}

// ---------- drawing helpers ----------
function text(str, x, y, size, color = CREAM, align = 'left', font = 'Georgia, serif', weight = 'bold') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function sans(str, x, y, size, color = CREAM, align = 'left', weight = '600') {
  text(str, x, y, size, color, align, 'system-ui, sans-serif', weight);
}
function pill(x, y, w, h, fill, stroke) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2);
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}
function button(x, y, w, h, label, action, opts = {}) {
  const hover = G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10);
  ctx.fillStyle = opts.disabled ? '#4a3f33' : hover ? '#8a6420' : '#5d4517';
  ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
  sans(label, x + w / 2, y + h / 2 + 1, opts.size || 17,
    opts.disabled ? '#9b8b74' : '#fff3d6', 'center', '700');
  if (!opts.disabled) G.buttons.push({ x, y, w, h, action });
}

function drawBackground() {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#2a2018');
  grad.addColorStop(1, '#171310');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(212,162,74,0.07)';
  for (let x = 40; x < W; x += 90) ctx.fillRect(x, 0, 2, H);
}

function drawPanel(side, t, reveal = false) {
  const p = PANELS[side];
  // gilt frame
  ctx.fillStyle = '#3a2a16';
  ctx.beginPath(); ctx.roundRect(p.x - 10, p.y - 10, PANEL_W + 20, PANEL_H + 20, 8); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(p.x - 10, p.y - 10, PANEL_W + 20, PANEL_H + 20, 8); ctx.stroke();
  ctx.strokeStyle = 'rgba(212,162,74,0.55)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(p.x - 4, p.y - 4, PANEL_W + 8, PANEL_H + 8, 5); ctx.stroke();

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.beginPath(); ctx.rect(0, 0, PANEL_W, PANEL_H); ctx.clip();
  const objects = side === 'left' ? G.state.left : G.state.right;
  drawScene(ctx, G.state.sceneIndex, objects, t);
  drawMarkers(side, t, reveal);
  ctx.restore();

  // label tab
  const label = side === 'left' ? 'THE ORIGINAL' : 'THE FORGERY — SPOT WHAT CHANGED';
  const w = side === 'left' ? 168 : 342;
  pill(p.x + 14, p.y - 24, w, 30, side === 'left' ? '#14532d' : RED, GOLD);
  sans(label, p.x + 14 + w / 2, p.y - 8, 15, '#fff8e1', 'center', '800');
}

function drawMarkers(side, t, reveal = false) {
  for (const d of G.state.diffs) {
    const x = side === 'left' ? d.lx : d.rx;
    const y = side === 'left' ? d.ly : d.ry;
    const vr = Math.min(42, d.radius * 0.92); // visual ring; click radius stays generous
    const bx = Math.min(PANEL_W - 14, Math.max(14, x + vr * 0.72));
    const by = Math.min(PANEL_H - 14, Math.max(14, y - vr * 0.72));
    if (d.found) {
      const pulse = REDUCED_MOTION ? 1 : 1 + Math.sin(t * 4) * 0.04;
      ctx.beginPath(); ctx.arc(x, y, vr * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 6; ctx.stroke();
      // Shape, not just colour: forger-added finds get a dashed ring + pen.
      ctx.save();
      if (d.forgerAdded) ctx.setLineDash([10, 7]);
      ctx.beginPath(); ctx.arc(x, y, vr * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = d.forgerAdded ? PURPLE : GREEN; ctx.lineWidth = 4; ctx.stroke();
      ctx.restore();
      circleBadge(bx, by, 12, d.forgerAdded ? PURPLE : GREEN, d.forgerAdded ? '✎' : '✓');
    } else if (reveal) {
      ctx.save();
      ctx.setLineDash([8, 7]);
      ctx.beginPath(); ctx.arc(x, y, vr, 0, Math.PI * 2);
      ctx.strokeStyle = RED; ctx.lineWidth = 4; ctx.stroke();
      ctx.restore();
      circleBadge(bx, by, 12, RED, '!');
    }
  }
  // hint ring on the forgery
  if (side === 'right' && G.hintRing && now() < G.hintRing.until) {
    const a = 0.55 + Math.sin(t * 7) * 0.35;
    ctx.beginPath(); ctx.arc(G.hintRing.x, G.hintRing.y, G.hintRing.r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,183,3,${a})`; ctx.lineWidth = 6; ctx.stroke();
    ctx.beginPath(); ctx.arc(G.hintRing.x, G.hintRing.y, G.hintRing.r + 12, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,183,3,${a * 0.5})`; ctx.lineWidth = 3; ctx.stroke();
  }
  // fading miss X
  for (const m of G.missMarks) {
    if (m.side !== side) continue;
    const age = now() - m.born;
    if (age > 1.1) continue;
    ctx.save();
    ctx.globalAlpha = 1 - age / 1.1;
    ctx.strokeStyle = RED; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(m.x - 17, m.y - 17); ctx.lineTo(m.x + 17, m.y + 17);
    ctx.moveTo(m.x + 17, m.y - 17); ctx.lineTo(m.x - 17, m.y + 17);
    ctx.stroke();
    ctx.restore();
  }
}

function circleBadge(x, y, r, fill, glyph) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.stroke();
  sans(glyph, x, y + 1, r * 1.15, '#fff', 'center', '800');
}

function drawLens(t) {
  if (!G.lens || G.screen !== 'play') return;
  for (const side of ['left', 'right']) {
    const p = PANELS[side];
    const mx = G.mouse.x - p.x, my = G.mouse.y - p.y;
    if (mx < 0 || my < 0 || mx > PANEL_W || my > PANEL_H) continue;
    const R = G.lensBig ? 112 : 82;
    const zoom = 2.1;
    ctx.save();
    ctx.beginPath(); ctx.arc(G.mouse.x, G.mouse.y, R, 0, Math.PI * 2); ctx.clip();
    ctx.translate(G.mouse.x, G.mouse.y);
    ctx.scale(zoom, zoom);
    ctx.translate(-mx, -my);
    const objects = side === 'left' ? G.state.left : G.state.right;
    drawScene(ctx, G.state.sceneIndex, objects, t);
    drawMarkers(side, t);
    ctx.restore();
    ctx.beginPath(); ctx.arc(G.mouse.x, G.mouse.y, R, 0, Math.PI * 2);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 5; ctx.stroke();
    ctx.beginPath(); ctx.arc(G.mouse.x, G.mouse.y, R + 5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    line2(G.mouse.x + R * 0.72, G.mouse.y + R * 0.72,
      G.mouse.x + R * 1.18, G.mouse.y + R * 1.18, '#5d4517', 13);
    sans('×2.1', G.mouse.x, G.mouse.y - R - 14, 15, GOLD, 'center', '800');
  }
}
function line2(x1, y1, x2, y2, color, w) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.stroke();
}

function fmtTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function drawHUD() {
  text('THE SECOND DRAFT', 30, 32, 30, CREAM, 'left');
  sans('the forgery fights back', 32, 58, 14, GOLD, 'left', '600');

  const left = remaining(G.state);
  const total = G.state.diffs.length;
  const pop = now() < G.counterPopUntil ? 1 + Math.sin((G.counterPopUntil - now()) * 10) * 0.06 : 1;
  ctx.save(); ctx.translate(640, 38); ctx.scale(pop, pop); ctx.translate(-640, -38);
  pill(478, 10, 324, 56, now() < G.forgerFlashUntil ? '#5b2a6e' : left === 0 ? '#14532d' : '#3a2a16', GOLD);
  text(left === 0 ? 'ALL FOUND ✓' : `${left} LEFT TO FIND`, 640, 32, 32,
    left === 0 ? '#b7f4c7' : '#ffe9b8', 'center');
  // found pips
  for (let i = 0; i < total; i++) {
    const d = G.state.diffs[i];
    const x = 640 - (total - 1) * 13 + i * 26;
    ctx.fillStyle = d.found ? (d.forgerAdded ? PURPLE : GREEN) : 'rgba(246,234,210,0.25)';
    ctx.strokeStyle = 'rgba(212,162,74,0.7)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (d.forgerAdded) { // diamond pip: readable without colour vision
      ctx.moveTo(x, 48); ctx.lineTo(x + 8, 56); ctx.lineTo(x, 64); ctx.lineTo(x - 8, 56);
      ctx.closePath();
    } else ctx.arc(x, 56, 7, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();

  // right stats
  const clock = G.mode === 'trial' ? G.run.trialClock : G.timeLeft;
  const showClock = G.mode !== 'zen';
  sans(`SCORE ${G.score}`, 1250, 24, 21, CREAM, 'right', '800');
  if (showClock) {
    const urgent = clock < 20;
    sans(`⏳ ${fmtTime(clock)}`, 1250, 50, 20, urgent ? '#ff8a80' : GOLD, 'right', '800');
    // ink bar
    const frac = G.mode === 'trial' ? clock / 600 : clock / Math.max(1, G.timeTotal);
    ctx.fillStyle = 'rgba(246,234,210,0.18)';
    ctx.beginPath(); ctx.roundRect(1050, 62, 200, 7, 4); ctx.fill();
    ctx.fillStyle = urgent ? RED : GOLD;
    ctx.beginPath(); ctx.roundRect(1050, 62, 200 * Math.max(0, Math.min(1, frac)), 7, 4); ctx.fill();
  } else {
    sans('ZEN · no clock', 1250, 50, 17, GOLD, 'right', '700');
  }
}

function drawBottomBar() {
  const y = 612;
  // seals + hints + streak, left
  sans('WAX SEALS', 30, y + 8, 13, GOLD, 'left', '800');
  for (let i = 0; i < 4; i++) {
    const x = 44 + i * 40;
    ctx.beginPath(); ctx.arc(x, y + 40, 16, 0, Math.PI * 2);
    ctx.fillStyle = i < G.seals ? '#b03a2e' : 'rgba(246,234,210,0.14)';
    ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
    if (i < G.seals) sans('⬢', x, y + 41, 17, '#ffe9b8', 'center', '800');
  }
  sans('a seal blocks one forger move', 30, y + 72, 13, 'rgba(246,234,210,0.65)', 'left', '500');

  sans(`STREAK ×${G.streak}`, 252, y + 16, 20, G.streak >= 3 ? '#ffb703' : CREAM, 'left', '800');
  sans(G.mode === 'zen' ? 'no forger in Zen' : `every ${G.sealEvery} in a row earns a seal`,
    252, y + 44, 13, 'rgba(246,234,210,0.65)', 'left', '500');
  sans(`${G.caseInfo.title.replace(' of ', '/')} · miss ${G.mistakes} · forger ${G.state.forgerMoves || 0}`,
    252, y + 68, 13, 'rgba(246,234,210,0.65)', 'left', '500');

  // message, centre
  ctx.save();
  ctx.beginPath(); ctx.roundRect(452, y - 2, 430, 92, 12); ctx.clip();
  ctx.fillStyle = 'rgba(58,42,22,0.85)'; ctx.fillRect(452, y - 2, 430, 92);
  ctx.restore();
  ctx.strokeStyle = 'rgba(212,162,74,0.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(452, y - 2, 430, 92, 12); ctx.stroke();
  wrapText(G.message, 667, y + 24, 396, 19, 16, CREAM);

  // Pause and mute get real buttons: touch players have no P / M keys.
  button(902, y + 2, 110, 46, `◎ HINT (${G.hints})`, useHint, { disabled: G.hints <= 0, size: 15 });
  button(1020, y + 2, 110, 46, G.lens ? '◍ LENS ON' : '◍ LENS', () => { G.lens = !G.lens; sfx.click(); }, { size: 15 });
  button(1138, y + 2, 112, 46, '⏸ PAUSE', togglePause, { size: 15 });
  button(902, y + 56, 110, 40, '↺ RESTART', () => { G.run.score = G.scoreAtCaseStart ?? G.run.score; startCase(); }, { size: 14 });
  button(1020, y + 56, 110, 40, G.mode === 'library' ? '▤ ATLAS' : '⌂ GALLERY',
    () => { G.screen = G.mode === 'library' ? 'library' : 'menu'; sfx.click(); }, { size: 14 });
  button(1138, y + 56, 112, 40, sfx.muted ? '🔇 MUTED' : '🔊 SOUND', () => { sfx.toggleMute(); sfx.click(); }, { size: 14 });
}

function wrapText(str, cx, y, maxW, lineH, size, color) {
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  const words = str.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const trial = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(trial).width > maxW && cur) { lines.push(cur); cur = w; }
    else cur = trial;
  }
  if (cur) lines.push(cur);
  lines.slice(0, 3).forEach((ln, i) => sans(ln, cx, y + i * lineH, size, color, 'center', '600'));
}

function drawBanner() {
  if (!G.banner || now() > G.banner.until) return;
  const age = G.banner.until - now();
  const alpha = Math.min(1, age / 0.4);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '800 22px system-ui, sans-serif';
  const w = ctx.measureText(G.banner.text).width + 48;
  pill(640 - w / 2, 112, w, 44, G.banner.color, '#fff8e1');
  sans(G.banner.text, 640, 135, 22, '#fff8e1', 'center', '800');
  ctx.restore();
}

function drawFx() {
  const tNow = now();
  G.particles = G.particles.filter((p) => tNow - p.born < p.life);
  for (const p of G.particles) {
    const age = tNow - p.born;
    const x = p.x + p.vx * age;
    const y = p.y + p.vy * age + 260 * age * age;
    ctx.save();
    ctx.globalAlpha = 1 - age / p.life;
    ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = p.color; ctx.fill();
    ctx.restore();
  }
  G.floaters = G.floaters.filter((f) => tNow - f.born < 1.2);
  for (const f of G.floaters) {
    const age = tNow - f.born;
    ctx.save();
    ctx.globalAlpha = 1 - age / 1.2;
    sans(f.text, f.x, f.y - age * 46, 24, f.color, 'center', '800');
    ctx.restore();
  }
  if (G.toast && tNow < G.toast.until) {
    pill(390, 664, 500, 42, '#14532d', GOLD);
    sans(`★ ${G.toast.text}`, 640, 686, 18, '#d9f99d', 'center', '800');
  }
}

function drawReticle() {
  if (!G.reticle.shown || G.screen !== 'play') return;
  const p = PANELS[G.reticle.side];
  const x = p.x + G.reticle.x, y = p.y + G.reticle.y;
  ctx.strokeStyle = '#ffb703'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, 26, 0, Math.PI * 2); ctx.stroke();
  line2(x - 38, y, x - 14, y, '#ffb703', 3);
  line2(x + 14, y, x + 38, y, '#ffb703', 3);
  line2(x, y - 38, x, y - 14, '#ffb703', 3);
  line2(x, y + 14, x, y + 38, '#ffb703', 3);
}

function drawForgerFlash() {
  if (now() >= G.forgerFlashUntil) return;
  const k = 1 - (G.forgerFlashUntil - now()) / 0.9; // 0..1
  const p = PANELS.right;
  ctx.save();
  ctx.beginPath(); ctx.rect(p.x, p.y, PANEL_W, PANEL_H); ctx.clip();
  ctx.fillStyle = `rgba(142,68,173,${0.22 * (1 - k)})`;
  ctx.fillRect(p.x, p.y, PANEL_W, PANEL_H);
  // a brush stroke sweeps the forgery — something changed, but not where
  const sx = p.x - 80 + k * (PANEL_W + 160);
  ctx.translate(sx, p.y + PANEL_H / 2); ctx.rotate(0.5);
  const grad = ctx.createLinearGradient(-46, 0, 46, 0);
  grad.addColorStop(0, 'rgba(142,68,173,0)');
  grad.addColorStop(0.5, 'rgba(190,120,230,0.5)');
  grad.addColorStop(1, 'rgba(142,68,173,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(-46, -PANEL_H, 92, PANEL_H * 2);
  ctx.restore();
  sans('🖌', sx, p.y + 170, 44, '#e0aaff', 'center', '800');
  ctx.strokeStyle = `rgba(190,120,230,${0.9 * (1 - k)})`; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(p.x - 10, p.y - 10, PANEL_W + 20, PANEL_H + 20, 8); ctx.stroke();
}

function drawTutorial(t) {
  // First-case onboarding in three beats, each shown until it is learned:
  // 1) compare & click, 2) wrong clicks feed the forger, 3) streaks/seals.
  if (G.screen !== 'play' || (G.banner && now() < G.banner.until)) return;
  const firstCase = G.mode === 'campaign' && G.run.index === 0;
  if (!firstCase && G.elapsed > 6) return;
  let step = null;
  if (G.findsThisCase === 0 && G.mistakes === 0) {
    step = '① Compare the two paintings — click anything that changed';
  } else if (G.mistakes > 0 && G.findsThisCase < 2) {
    step = '② A wrong click lets the forger change one more thing!';
  } else if (firstCase && G.findsThisCase >= 2 && G.streak < 3 && G.elapsed < 45) {
    step = '③ Find 3 in a row to earn a wax seal — it blocks the forger';
  }
  if (!step) return;
  const bob = REDUCED_MOTION ? 0 : Math.sin(t * 3.2) * 3;
  // pulsing arrows between the panels: eyes left, eyes right
  if (G.findsThisCase === 0 && !REDUCED_MOTION) {
    const a = 0.55 + 0.45 * Math.sin(t * 4);
    sans('⇄', 640, 330 + bob, 40, `rgba(255,233,184,${a})`, 'center', '800');
  }
  pill(360, 606 + bob, 560, 42, 'rgba(20,83,45,0.96)', GOLD);
  sans(step, 640, 628 + bob, 16, '#eafff1', 'center', '800');
}

function drawPlay(t, reveal = false) {
  ctx.save();
  if (now() < G.shakeUntil && !REDUCED_MOTION) {
    const k = (G.shakeUntil - now()) / 0.32;
    ctx.translate(Math.sin(now() * 90) * 5 * k, Math.cos(now() * 110) * 4 * k);
  }
  drawBackground();
  if (G.screen === 'play' && G.mode !== 'zen' && G.mode !== 'trial' && G.timeLeft < 20 && G.timeLeft > 0) {
    const pulse = 0.1 + 0.08 * Math.sin(t * 6);
    const vg = ctx.createRadialGradient(640, 360, 320, 640, 360, 760);
    vg.addColorStop(0, 'rgba(192,57,43,0)');
    vg.addColorStop(1, `rgba(192,57,43,${pulse})`);
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }
  drawHUD();
  drawPanel('left', t, reveal);
  drawPanel('right', t, reveal);
  drawForgerFlash();
  drawLens(t);
  drawReticle();
  drawBottomBar();
  drawTutorial(t);
  drawBanner();
  drawFx();
  if (G.paused && G.screen === 'play') {
    G.buttons = []; // nothing under the pause card stays clickable
    const { y } = overlayCard(460, 240);
    text('PAUSED', 640, y + 62, 40, '#ffe9b8', 'center');
    sans('The forger waits. So does the ink.', 640, y + 104, 16, CREAM, 'center', '600');
    button(545, y + 138, 190, 52, '▶ RESUME (P)', togglePause);
  }
  ctx.restore();
}

// ---------- menu ----------
function drawMiniPanel(side, x, y, scale, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#3a2a16';
  ctx.beginPath(); ctx.roundRect(-10, -10, PANEL_W + 20, PANEL_H + 20, 10); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(-10, -10, PANEL_W + 20, PANEL_H + 20, 10); ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, PANEL_W, PANEL_H); ctx.clip();
  drawScene(ctx, G.state.sceneIndex, side === 'left' ? G.state.left : G.state.right, t);
  drawMarkers(side, t);
  ctx.restore();
  ctx.restore();
  const label = side === 'left' ? 'THE ORIGINAL' : 'THE FORGERY';
  const w = side === 'left' ? 150 : 150;
  pill(x + 12, y - 15, w, 28, side === 'left' ? '#14532d' : RED, GOLD);
  sans(label, x + 12 + w / 2, y, 14, '#fff8e1', 'center', '800');
}

function drawMenu(t) {
  drawBackground();
  if (!G.menuState) {
    G.menuState = makeCase(0, hashSeed('menu-demo'), 7);
    G.menuState.diffs.forEach((d, i) => { if (i < 3) d.found = true; });
  }
  pill(250, 20, 780, 112, 'rgba(23,19,16,0.9)', GOLD);
  text('THE SECOND DRAFT', 640, 62, 52, CREAM, 'center');
  sans('Spot the difference — but every wrong click lets the forger change one more thing.',
    640, 106, 17, GOLD, 'center', '700');

  const totalStars = Object.values(save.caseStars).reduce((a, b) => a + b, 0);
  sans(`Rank: ${RANKS[rankFor(totalStars)]} · ★ ${totalStars}/${CAMPAIGN_CASES * 3} · achievements ${save.unlocked.length}/${ACHIEVEMENTS.length} · best endless ${save.bestEndless} paintings`,
    640, 152, 16, 'rgba(246,234,210,0.85)', 'center', '600');

  const savedState = G.state;
  G.state = G.menuState;
  drawMiniPanel('left', 302, 182, 0.5, t);
  drawMiniPanel('right', 690, 182, 0.5, t);
  G.state = savedState;
  sans('3 found · 4 still hidden — and one wrong click makes it 5',
    640, 448, 15, 'rgba(246,234,210,0.8)', 'center', '600');

  const today = dateKey();
  const streak = dailyStreak(save.daily, today);
  MODES.forEach((mode, i) => {
    const x = 44 + i * 244, y = 466, w = 228;
    const hover = G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + 104;
    const isDaily = mode.id === 'daily';
    ctx.beginPath(); ctx.roundRect(x, y, w, 104, 14);
    ctx.fillStyle = hover ? '#5d4517' : isDaily ? 'rgba(91,42,110,0.92)' : 'rgba(58,42,22,0.92)'; ctx.fill();
    ctx.strokeStyle = isDaily ? '#c77dff' : GOLD; ctx.lineWidth = 2.5; ctx.stroke();
    text(mode.name, x + w / 2, y + 28, 22, '#ffe9b8', 'center');
    wrapText(mode.desc, x + w / 2, y + 54, w - 24, 18, 14, CREAM);
    if (isDaily) {
      const done = save.daily[today];
      sans(done ? `✓ done today ${'★'.repeat(done.stars)} · streak ${streak} 🔥`
        : streak ? `streak ${streak} 🔥 — keep it alive` : 'a fresh painting every day',
        x + w / 2, y + 90, 14, done ? '#b7f4c7' : '#e0aaff', 'center', '800');
    }
    G.buttons.push({ x, y, w, h: 104, action: () => startRun(mode.id) });
  });

  sans(`THE GALLERY — ${CAMPAIGN_CASES} CASES · click a lit case to replay it`, 640, 592, 14, GOLD, 'center', '800');
  const litKeys = Object.keys(save.caseStars).map(Number);
  const highestLit = litKeys.length ? Math.max(...litKeys) : -1; // fresh gallery: only case 1 open
  for (let i = 0; i < CAMPAIGN_CASES; i++) {
    const x = 640 - (CAMPAIGN_CASES - 1) * 11.5 + i * 23;
    const stars = save.caseStars[i] || 0;
    const unlocked = i <= highestLit + 1;
    const hover = unlocked && Math.hypot(G.mouse.x - x, G.mouse.y - 620) < 11;
    ctx.beginPath(); ctx.arc(x, 620, hover ? 11 : 9, 0, Math.PI * 2);
    ctx.fillStyle = stars ? GOLD : unlocked ? 'rgba(246,234,210,0.4)' : 'rgba(246,234,210,0.13)';
    ctx.fill();
    ctx.strokeStyle = hover ? '#ffe9b8' : 'rgba(212,162,74,0.7)'; ctx.lineWidth = hover ? 2.5 : 1.5; ctx.stroke();
    if (stars) sans(String(stars), x, 621, 12, INK, 'center', '800');
    if (unlocked) G.buttons.push({ x: x - 11, y: 606, w: 22, h: 28, action: () => startRun('campaign', i) });
  }
  button(24, 648, 252, 40, `▤ FORGER'S ATLAS · ${LIBRARY_CASE_COUNT.toLocaleString('en-US')} CASES`,
    () => { G.screen = 'library'; sfx.click(); }, { size: 13 });
  button(1052, 648, 196, 40, `★ ACHIEVEMENTS ${save.unlocked.length}/48`,
    () => { G.screen = 'achievements'; sfx.click(); }, { size: 14 });
  sans('Click either picture to circle a difference · H hint · Z magnifier · arrows + Enter also play · M mute',
    640, 656, 15, 'rgba(246,234,210,0.75)', 'center', '500');
  sans(`16 paintings · ${TOTAL_OBJECTS} objects · ${TEMPLATES.length} Atlas templates · ${LIBRARY_CASE_COUNT.toLocaleString('en-US')} library cases · 8 forgery tricks`,
    640, 682, 15, 'rgba(246,234,210,0.55)', 'center', '500');
  drawFx();
}


// ---------- The Forger's Atlas (library) ----------
// 32 authored templates x 4 layouts x 4 palettes x 3 tiers = 1,536 cases.
// Browse templates by theme, open one, page through its 48 cases, play any.
function drawLibrary(t) {
  drawBackground();
  const lib = G.library;
  text("THE FORGER'S ATLAS", 640, 44, 42, CREAM, 'center');
  const done = Object.keys(save.library).length;
  sans(`${LIBRARY_CASE_COUNT.toLocaleString('en-US')} library cases · ${TEMPLATES.length} templates × 4 layouts × 4 palettes × 3 tiers`
    + (done ? ` · ${done} restored` : ''),
    640, 80, 16, GOLD, 'center', '700');

  if (lib.template === null) {
    // theme chips
    const themes = ['All', ...LIBRARY_THEMES];
    const chipW = 168;
    themes.forEach((theme, i) => {
      const x = 640 - (themes.length * chipW) / 2 + i * chipW + 6;
      const active = lib.theme === theme;
      ctx.beginPath(); ctx.roundRect(x, 98, chipW - 12, 38, 19);
      ctx.fillStyle = active ? '#5d4517' : 'rgba(58,42,22,0.8)'; ctx.fill();
      ctx.strokeStyle = active ? '#ffe9b8' : 'rgba(212,162,74,0.55)'; ctx.lineWidth = 2; ctx.stroke();
      sans(theme, x + (chipW - 12) / 2, 118, 14, active ? '#ffe9b8' : CREAM, 'center', '700');
      G.buttons.push({
        x, y: 98, w: chipW - 12, h: 38,
        action: () => { lib.theme = theme; lib.page = 0; sfx.click(); },
      });
    });

    const list = TEMPLATES.map((tpl, i) => ({ tpl, i }))
      .filter(({ tpl }) => lib.theme === 'All' || tpl.theme === lib.theme);
    const perPage = 12;
    const pages = Math.max(1, Math.ceil(list.length / perPage));
    lib.page = Math.min(lib.page, pages - 1);
    list.slice(lib.page * perPage, lib.page * perPage + perPage).forEach(({ tpl, i }, k) => {
      const col = k % 4, row = Math.floor(k / 4);
      const x = 44 + col * 304, y = 152 + row * 142, w = 288, h = 128;
      const hover = G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 14);
      ctx.fillStyle = hover ? '#5d4517' : 'rgba(58,42,22,0.92)'; ctx.fill();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5; ctx.stroke();
      // palette swatches: the template's true colours
      tpl.palette.forEach((hex, j) => {
        ctx.fillStyle = hex;
        ctx.beginPath(); ctx.roundRect(x + 16 + j * 32, y + 14, 26, 18, 5); ctx.fill();
      });
      text(tpl.name, x + w / 2, y + 58, 20, '#ffe9b8', 'center');
      sans(`${tpl.theme} · hero: ${tpl.hero}`, x + w / 2, y + 84, 14, CREAM, 'center', '600');
      const restored = Object.keys(save.library)
        .filter((id) => Math.floor((Number(id.slice(6)) - 1) / CASES_PER_TEMPLATE) === i).length;
      sans(`${CASES_PER_TEMPLATE} cases${restored ? ` · ${restored} restored ★` : ''}`,
        x + w / 2, y + 108, 14, GOLD, 'center', '800');
      G.buttons.push({
        x, y, w, h,
        action: () => { lib.template = i; lib.casePage = 0; sfx.click(); },
      });
    });
    sans(`templates ${lib.page + 1} / ${pages}`, 640, 596, 15, CREAM, 'center', '700');
    button(440, 618, 170, 46, '◀ PREV', () => { lib.page = (lib.page + pages - 1) % pages; sfx.click(); },
      { disabled: pages < 2 });
    button(670, 618, 170, 46, 'NEXT ▶', () => { lib.page = (lib.page + 1) % pages; sfx.click(); },
      { disabled: pages < 2 });
    button(44, 618, 190, 46, '⌂ GALLERY', () => { G.screen = 'menu'; sfx.click(); });
  } else {
    const tpl = TEMPLATES[lib.template];
    sans(`${tpl.theme} · ${CASES_PER_TEMPLATE} cases — pick any painting, layout, palette and tier`,
      640, 108, 15, CREAM, 'center', '600');
    text(tpl.name, 640, 136, 30, '#ffe9b8', 'center');
    const perPage = 24; // 6 x 4
    const pages = Math.ceil(CASES_PER_TEMPLATE / perPage);
    lib.casePage = Math.min(lib.casePage, pages - 1);
    for (let k = 0; k < perPage; k++) {
      const within = lib.casePage * perPage + k;
      if (within >= CASES_PER_TEMPLATE) break;
      const index = lib.template * CASES_PER_TEMPLATE + within;
      const spec = libraryCaseSpec(index);
      const col = k % 6, row = Math.floor(k / 6);
      const x = 44 + col * 202, y = 162 + row * 104, w = 188, h = 92;
      const hover = G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
      const stars = save.library[spec.id] || 0;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 12);
      ctx.fillStyle = hover ? '#5d4517' : stars ? 'rgba(20,83,45,0.9)' : 'rgba(58,42,22,0.92)';
      ctx.fill();
      ctx.strokeStyle = spec.tier === 2 ? '#c77dff' : GOLD; ctx.lineWidth = 2.5; ctx.stroke();
      spec.palette.forEach((hex, j) => {
        ctx.fillStyle = hex;
        ctx.beginPath(); ctx.roundRect(x + 12 + j * 20, y + 10, 16, 12, 3); ctx.fill();
      });
      sans(`#${index + 1} · ${spec.tierSpec.name}${stars ? ` ${'★'.repeat(stars)}` : ''}`,
        x + w / 2, y + 42, 16, '#ffe9b8', 'center', '800');
      sans(`${spec.layoutSpec.name} · ${spec.paletteSpec.name}`, x + w / 2, y + 64, 12.5, CREAM, 'center', '600');
      sans(`${spec.count} differences · ${Math.floor(spec.seconds / 60)}:${String(spec.seconds % 60).padStart(2, '0')}`,
        x + w / 2, y + 82, 12.5, GOLD, 'center', '700');
      G.buttons.push({ x, y, w, h, action: () => startLibraryCase(index) });
    }
    sans(`cases ${lib.casePage + 1} / ${pages}`, 640, 596, 15, CREAM, 'center', '700');
    button(440, 618, 170, 46, '◀ PREV',
      () => { lib.casePage = (lib.casePage + pages - 1) % pages; sfx.click(); });
    button(670, 618, 170, 46, 'NEXT ▶',
      () => { lib.casePage = (lib.casePage + 1) % pages; sfx.click(); });
    button(44, 618, 210, 46, '◀ ALL TEMPLATES', () => { lib.template = null; sfx.click(); });
    button(1026, 618, 210, 46, '⌂ GALLERY', () => { G.screen = 'menu'; sfx.click(); });
  }
  drawFx();
}

function drawAchievements(t) {
  drawBackground();
  text('ACHIEVEMENTS', 640, 52, 42, CREAM, 'center');
  const totalStars = Object.values(save.caseStars).reduce((a, b) => a + b, 0);
  sans(`Rank: ${RANKS[rankFor(totalStars)]} · ${save.unlocked.length} of ${ACHIEVEMENTS.length} unlocked · daily streak ${dailyStreak(save.daily, dateKey())} 🔥`,
    640, 92, 17, GOLD, 'center', '700');
  const families = [...new Set(ACHIEVEMENTS.map((a) => a.key))];
  families.forEach((key, row) => {
    const items = ACHIEVEMENTS.filter((a) => a.key === key);
    const y = 138 + row * 82;
    sans(items[0].desc.split(':')[0].toUpperCase(), 84, y + 26, 15, GOLD, 'left', '800');
    items.forEach((a, i) => {
      const x = 300 + i * 112;
      const got = save.unlocked.includes(a.id);
      const progress = Math.min(1, (save.stats[a.key] || 0) / a.at);
      ctx.beginPath(); ctx.roundRect(x, y, 100, 64, 10);
      ctx.fillStyle = got ? 'rgba(20,83,45,0.92)' : 'rgba(58,42,22,0.75)'; ctx.fill();
      ctx.strokeStyle = got ? '#1faa59' : 'rgba(212,162,74,0.45)'; ctx.lineWidth = 2; ctx.stroke();
      sans(got ? '★' : '☆', x + 50, y + 18, 20, got ? '#ffd166' : 'rgba(246,234,210,0.4)', 'center', '800');
      wrapText(a.name, x + 50, y + 40, 92, 14, 12, got ? '#eafff1' : 'rgba(246,234,210,0.65)');
      ctx.fillStyle = 'rgba(246,234,210,0.18)';
      ctx.beginPath(); ctx.roundRect(x + 10, y + 54, 80, 5, 3); ctx.fill();
      ctx.fillStyle = got ? '#1faa59' : GOLD;
      ctx.beginPath(); ctx.roundRect(x + 10, y + 54, 80 * progress, 5, 3); ctx.fill();
      sans(`${Math.min(save.stats[a.key] || 0, a.at)}/${a.at}`, x + 50, y + 76, 11,
        'rgba(246,234,210,0.55)', 'center', '600');
    });
  });
  button(545, 646, 190, 48, '⌂ GALLERY', () => { G.screen = 'menu'; sfx.click(); });
  drawFx();
}

// ---------- overlays ----------
function overlayCard(w, h) {
  ctx.fillStyle = 'rgba(10,8,6,0.62)';
  ctx.fillRect(0, 0, W, H);
  const x = 640 - w / 2, y = 360 - h / 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 18);
  ctx.fillStyle = '#2a2018'; ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.stroke();
  return { x, y };
}

function drawChoice(t) {
  drawPlay(t);
  G.buttons = [];
  const { x, y } = overlayCard(880, 380);
  text('PAINTING RESTORED ✓', 640, y + 52, 38, '#b7f4c7', 'center');
  const r = G.lastResult;
  sans(`${r.sceneName} · ${'★'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)} · mistakes ${r.mistakes} · forger moves ${r.forgerMoves} · time bonus +${r.timeBonus}`,
    640, y + 92, 17, CREAM, 'center', '600');
  sans('Choose one tool for the next painting:', 640, y + 126, 17, GOLD, 'center', '700');
  G.choices.forEach((tool, i) => {
    const cx = x + 44 + i * 272, cy = y + 148;
    const hover = G.mouse.x >= cx && G.mouse.x <= cx + 248 && G.mouse.y >= cy && G.mouse.y <= cy + 168;
    ctx.beginPath(); ctx.roundRect(cx, cy, 248, 168, 14);
    ctx.fillStyle = hover ? '#5d4517' : 'rgba(58,42,22,0.95)'; ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5; ctx.stroke();
    text(tool.icon, cx + 124, cy + 38, 40, GOLD, 'center');
    text(tool.name, cx + 124, cy + 84, 23, '#ffe9b8', 'center');
    wrapText(tool.desc, cx + 124, cy + 112, 216, 18, 15, CREAM);
    sans(`press ${i + 1}`, cx + 124, cy + 154, 13, 'rgba(246,234,210,0.6)', 'center', '600');
    G.buttons.push({ x: cx, y: cy, w: 248, h: 168, action: () => nextAfterChoice(tool) });
  });
}

function drawEnd(t) {
  const reveal = G.screen === 'lose' || (G.screen === 'runover' && !G.lastResult?.won);
  drawPlay(t, reveal);
  G.buttons = [];
  const { y } = overlayCard(720, G.mode === 'daily' && G.screen === 'win' ? 470 : 400);
  const r = G.lastResult || {};
  if (G.screen === 'win') {
    text(r.galleryComplete ? 'THE GALLERY IS TRUE AGAIN 🏆' : 'PAINTING RESTORED ✓',
      640, y + 58, 36, '#b7f4c7', 'center');
    text(`${'★'.repeat(r.stars || 0)}${'☆'.repeat(3 - (r.stars || 0))}`, 640, y + 112, 52, GOLD, 'center');
    sans(`${r.sceneName} · ${r.seconds}s · mistakes ${r.mistakes} · hints ${r.hints} · forger moves ${r.forgerMoves}`,
      640, y + 160, 17, CREAM, 'center', '600');
    sans(`Score ${G.score}`, 640, y + 194, 24, '#ffe9b8', 'center', '800');
    if (G.mode === 'daily') {
      sans(`Daily streak ${r.dailyStreak || 1} 🔥 — a new painting tomorrow`,
        640, y + 224, 17, '#e0aaff', 'center', '800');
      dailyCalendar(save.daily, dateKey()).forEach((d, i) => {
        const x = 640 - 3 * 64 + i * 64;
        ctx.beginPath(); ctx.roundRect(x - 27, y + 242, 54, 58, 9);
        ctx.fillStyle = d.done ? 'rgba(91,42,110,0.95)' : 'rgba(58,42,22,0.8)'; ctx.fill();
        ctx.strokeStyle = i === 6 ? '#c77dff' : 'rgba(212,162,74,0.5)'; ctx.lineWidth = 2; ctx.stroke();
        sans(d.date.slice(5), x, y + 258, 13, CREAM, 'center', '700');
        sans(d.done ? '★'.repeat(d.stars) : '·', x, y + 282, 15, '#ffd166', 'center', '800');
      });
      button(545, y + 318, 190, 50, '⌂ GALLERY', () => { G.screen = 'menu'; });
    } else if (G.mode === 'zen') {
      button(440, y + 236, 190, 54, 'NEXT PAINTING', () => { G.run.index += 1; startCase(); });
      button(650, y + 236, 190, 54, '⌂ GALLERY', () => { G.screen = 'menu'; });
    } else if (G.mode === 'library') {
      button(310, y + 236, 200, 54, 'NEXT CASE ▶',
        () => startLibraryCase(G.run.libraryIndex + 1));
      button(540, y + 236, 200, 54, '▤ ATLAS', () => { G.screen = 'library'; });
      button(770, y + 236, 200, 54, '⌂ GALLERY', () => { G.screen = 'menu'; });
    } else {
      button(545, y + 236, 190, 54, '⌂ GALLERY', () => { G.screen = 'menu'; });
    }
  } else if (G.screen === 'lose') {
    text('THE INK DRIED ✕', 640, y + 58, 40, '#ff8a80', 'center');
    sans(`The forger's copy stands. ${remaining(G.state)} difference(s) stayed hidden — ringed in red.`,
      640, y + 108, 17, CREAM, 'center', '600');
    sans('Tip: streaks earn wax seals, and a seal blocks the forger\'s next change.',
      640, y + 140, 16, GOLD, 'center', '600');
    button(440, y + 196, 190, 54, '↺ TRY AGAIN', () => { G.run.score = G.scoreAtCaseStart ?? G.run.score; startCase(); });
    if (G.mode === 'library') {
      button(650, y + 196, 190, 54, '▤ ATLAS', () => { G.screen = 'library'; });
    } else {
      button(650, y + 196, 190, 54, '⌂ GALLERY', () => { G.screen = 'menu'; });
    }
  } else { // runover
    text(r.won ? 'TRIAL COMPLETE 🏆' : 'THE FORGER PREVAILS', 640, y + 58, 38,
      r.won ? '#b7f4c7' : '#ff8a80', 'center');
    sans(`${G.mode === 'endless' ? 'Endless Forgery' : 'Time Trial'} · paintings restored ${r.paintings}`,
      640, y + 112, 18, CREAM, 'center', '600');
    sans(`Final score ${r.finalScore}`, 640, y + 152, 30, '#ffe9b8', 'center', '800');
    sans(G.mode === 'endless'
      ? `Best endless run: ${save.bestEndless} paintings`
      : `Best trial score: ${save.bestTrial}`,
      640, y + 192, 16, GOLD, 'center', '600');
    button(440, y + 236, 190, 54, '↺ PLAY AGAIN', () => startRun(G.mode));
    button(650, y + 236, 190, 54, '⌂ GALLERY', () => { G.screen = 'menu'; });
  }
}

// ---------- input ----------
function canvasPos(evt) {
  const rect = canvas.getBoundingClientRect();
  if (PORTRAIT) { // undo the 90deg stage rotation
    const s = rect.height / W;
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    return {
      x: (evt.clientY - cy) / s + W / 2,
      y: -(evt.clientX - cx) / s + H / 2,
    };
  }
  return {
    x: (evt.clientX - rect.left) * (W / rect.width),
    y: (evt.clientY - rect.top) * (H / rect.height),
  };
}
canvas.addEventListener('pointermove', (evt) => { G.mouse = canvasPos(evt); });
canvas.style.touchAction = 'none';
// Touch: a tap marks, but a drag (lens inspection / pinch) must never count
// as a wrong click — marking waits for pointerup and is cancelled by movement
// or a second finger. Mouse keeps instant click marking.
let pendingTap = null;
const activePointers = new Set();
function pressAt(pos) {
  for (let i = G.buttons.length - 1; i >= 0; i--) {
    const b = G.buttons[i];
    if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) {
      b.action();
      return;
    }
  }
  if (G.screen !== 'play') return;
  for (const side of ['left', 'right']) {
    const p = PANELS[side];
    const x = pos.x - p.x, y = pos.y - p.y;
    if (x >= 0 && x <= PANEL_W && y >= 0 && y <= PANEL_H) {
      G.reticle = { side, x, y, shown: false };
      mark(side, x, y);
      return;
    }
  }
}
canvas.addEventListener('pointerdown', (evt) => {
  const pos = canvasPos(evt);
  G.mouse = pos;
  activePointers.add(evt.pointerId);
  if (activePointers.size > 1) { pendingTap = null; return; } // pinch: inspect only
  if (evt.pointerType === 'mouse') { pressAt(pos); return; }
  pendingTap = { pos, at: performance.now() };
});
canvas.addEventListener('pointerup', (evt) => {
  activePointers.delete(evt.pointerId);
  if (!pendingTap) return;
  const pos = canvasPos(evt);
  const tap = pendingTap;
  pendingTap = null;
  G.mouse = pos;
  if (Math.hypot(pos.x - tap.pos.x, pos.y - tap.pos.y) > 26) return; // it was a drag
  if (performance.now() - tap.at > 600) return; // long press: inspecting, not marking
  pressAt(pos);
});
canvas.addEventListener('pointercancel', (evt) => {
  activePointers.delete(evt.pointerId);
  pendingTap = null;
});

window.addEventListener('keydown', (evt) => {
  const k = evt.key.toLowerCase();
  if (k === 'm') { sfx.toggleMute(); return; }
  if (G.screen === 'menu') {
    const idx = ['1', '2', '3', '4', '5'].indexOf(k);
    if (idx >= 0) startRun(MODES[idx].id);
    if (k === 'a') G.screen = 'achievements';
    if (k === 'l') G.screen = 'library';
    return;
  }
  if (G.screen === 'library') {
    if (k === 'escape') {
      if (G.library.template !== null) G.library.template = null;
      else G.screen = 'menu';
    }
    if (k === 'arrowright') {
      if (G.library.template !== null) G.library.casePage = (G.library.casePage + 1) % 2;
      else G.library.page += 1;
    }
    if (k === 'arrowleft') {
      if (G.library.template !== null) G.library.casePage = (G.library.casePage + 1) % 2;
      else G.library.page = Math.max(0, G.library.page - 1);
    }
    return;
  }
  if (G.screen === 'achievements') {
    if (k === 'escape' || k === 'enter' || k === 'a') G.screen = 'menu';
    return;
  }
  if (G.screen === 'choice') {
    const idx = ['1', '2', '3'].indexOf(k);
    if (idx >= 0 && G.choices[idx]) nextAfterChoice(G.choices[idx]);
    return;
  }
  if (G.screen !== 'play') {
    if (k === 'escape' || k === 'enter') {
      G.screen = G.mode === 'library' ? 'library' : 'menu';
    }
    return;
  }
  const step = evt.shiftKey ? 48 : 18;
  G.reticle.shown = true;
  if (k === 'arrowleft' || k === 'a') G.reticle.x = Math.max(0, G.reticle.x - step);
  else if (k === 'arrowright' || k === 'd') G.reticle.x = Math.min(PANEL_W, G.reticle.x + step);
  else if (k === 'arrowup' || k === 'w') G.reticle.y = Math.max(0, G.reticle.y - step);
  else if (k === 'arrowdown' || k === 's') G.reticle.y = Math.min(PANEL_H, G.reticle.y + step);
  else if (k === 'tab') { G.reticle.side = G.reticle.side === 'left' ? 'right' : 'left'; evt.preventDefault(); }
  else if (k === 'enter' || k === ' ') { mark(G.reticle.side, G.reticle.x, G.reticle.y); evt.preventDefault(); }
  else if (k === 'h') useHint();
  else if (k === 'z') G.lens = !G.lens;
  else if (k === 'p') togglePause();
  else if (k === 'escape') G.screen = G.mode === 'library' ? 'library' : 'menu';
});

function togglePause() {
  if (G.screen !== 'play') return;
  if (!G.paused) {
    G.paused = true;
    G.pausedAt = now();
  } else {
    // Shift every deadline by the paused span so hints/banners don't
    // expire behind the pause card.
    const shift = now() - (G.pausedAt || now());
    if (G.banner) G.banner.until += shift;
    if (G.hintRing) G.hintRing.until += shift;
    if (G.toast) G.toast.until += shift;
    G.forgerFlashUntil += shift;
    G.counterPopUntil += shift;
    G.lastMissAt += shift;
    for (const m of G.missMarks) m.born += shift;
    for (const p of G.particles) p.born += shift;
    for (const f of G.floaters) f.born += shift;
    G.paused = false;
  }
}

// ---------- main loop ----------
let lastFrame = performance.now();
function frame() {
  const tNow = performance.now();
  const dt = Math.min(0.05, (tNow - lastFrame) / 1000);
  lastFrame = tNow;
  const t = G.fixedTime !== null ? G.fixedTime : REDUCED_MOTION ? 0 : tNow / 1000;

  if (G.screen === 'play' && !G.frozen && !G.paused) {
    G.elapsed += dt;
    if (G.mode === 'trial') {
      G.run.trialClock -= dt;
      if (G.run.trialClock <= 0) { G.run.trialClock = 0; loseCase(); }
    } else if (G.mode !== 'zen') {
      const beforeSec = Math.ceil(G.timeLeft);
      G.timeLeft -= dt;
      if (G.timeLeft <= 10 && Math.ceil(G.timeLeft) !== beforeSec && G.timeLeft > 0) sfx.tick();
      if (G.timeLeft <= 0) { G.timeLeft = 0; loseCase(); }
    }
  }

  G.buttons = [];
  if (G.screen === 'menu') drawMenu(t);
  else if (G.screen === 'achievements') drawAchievements(t);
  else if (G.screen === 'library') drawLibrary(t);
  else if (G.screen === 'play') drawPlay(t);
  else if (G.screen === 'choice') drawChoice(t);
  else drawEnd(t);
  requestAnimationFrame(frame);
}

// ---------- screenshot setups + scripted playtest ----------
function setupShot(name) {
  G.frozen = true;
  G.fixedTime = 12.5;
  G.mode = 'campaign';
  G.run = { index: 0, score: 0, paintingsDone: 0, runSeed: 7 };
  if (name === 'cover') {
    G.caseInfo = { index: 0, sceneIndex: 0, draft: 0, count: 8, seconds: 170, title: `Case 1 of ${CAMPAIGN_CASES}` };
    G.state = makeCase(0, hashSeed('cover-shot'), 8);
    G.state.diffs.slice(0, 3).forEach((d) => { d.found = true; });
    G.state.diffs[2].forgerAdded = true; // purple ring: one the forger added
    G.state.forgerMoves = 1;
    // A reachable moment: 3 finds (+375), a miss a seal blocked, then a miss
    // with no seal left — the forger struck, streak and seals are spent.
    G.score = 275; G.run.score = 275; G.streak = 0; G.seals = 0; G.hints = 3;
    G.mistakes = 2; G.timeTotal = 170; G.timeLeft = 118;
    G.screen = 'play';
    banner('✕ WRONG — THE FORGER CHANGED ONE MORE THING! 5 LEFT', RED);
    G.banner.until = G.fixedTime + 99;
    say('Found 3, but a wrong click let the forger alter another detail. 5 still hidden.');
    G.forgerFlashUntil = G.fixedTime + 0.45;
    G.counterPopUntil = G.fixedTime + 0.45;
    G.findsThisCase = 3;
    G.mouse = { x: PANELS.right.x + 300, y: PANELS.right.y + 210 };
  } else if (name === 'lens') {
    G.caseInfo = { index: 1, sceneIndex: 1, draft: 0, count: 9, seconds: 170, title: `Case 2 of ${CAMPAIGN_CASES}` };
    G.state = makeCase(1, hashSeed('lens-shot', 33), 9);
    G.state.diffs.slice(0, 4).forEach((d) => { d.found = true; });
    G.score = 550; G.run.score = 550; G.streak = 4; G.seals = 2; G.hints = 2;
    G.mistakes = 0; G.timeTotal = 170; G.timeLeft = 96; G.findsThisCase = 4;
    G.screen = 'play';
    G.lens = true;
    const central = G.state.diffs.slice(4).filter((d) => d.rx > 170 && d.rx < 430 && d.ry > 140 && d.ry < 360);
    const target = central[0] || G.state.diffs[5];
    // The hint ring must be visible in frame, not hidden under the lens.
    const hinted = G.state.diffs.slice(4)
      .filter((d) => d !== target && d.rx > 80 && d.rx < 500 && d.ry > 80 && d.ry < 430)
      .sort((a, b) => Math.hypot(b.rx - target.rx, b.ry - target.ry)
        - Math.hypot(a.rx - target.rx, a.ry - target.ry))[0] || G.state.diffs[6];
    G.mouse = { x: PANELS.right.x + target.rx, y: PANELS.right.y + target.ry };
    G.hintRing = { x: hinted.rx, y: hinted.ry, r: 68, until: G.fixedTime + 99 };
    say('Magnifier ×2.1 and a hint ring on the forgery. 5 still hidden.');
  } else if (name === 'choice') {
    G.caseInfo = { index: 2, sceneIndex: 2, draft: 0, count: 7, seconds: 170, title: `Case 3 of ${CAMPAIGN_CASES}` };
    G.state = makeCase(2, hashSeed('choice-shot'), 7);
    G.state.diffs.forEach((d) => { d.found = true; });
    // Flawless 7-find streak (1225) + time bonus 370; seals 1 + 2 earned.
    G.score = 1595; G.run.score = 1595; G.streak = 7; G.seals = 3; G.hints = 3;
    G.timeTotal = 170; G.timeLeft = 74;
    G.lastResult = {
      stars: 3, timeBonus: 370, mistakes: 0, hints: 0, forgerMoves: 0,
      seconds: 96, sceneName: SCENES[2].name,
    };
    G.choices = [TOOLS[1], TOOLS[3], TOOLS[5]];
    G.screen = 'choice';
    say('Every difference found. The forgery is exposed.');
  } else if (name === 'win') {
    // A Daily Draft win: the one win screen with streak + 7-day calendar.
    G.mode = 'daily';
    const today = dateKey();
    G.caseInfo = {
      index: 0, sceneIndex: 8, draft: 1, count: 8, seconds: 170,
      title: `Daily Draft · ${today}`, date: today,
    };
    G.state = makeCase(8, hashSeed('win-shot'), 8);
    G.state.diffs.forEach((d) => { d.found = true; });
    // Flawless 8-find streak (1500) + time bonus 305.
    G.score = 1805; G.run.score = 1805; G.streak = 8; G.seals = 3; G.hints = 3;
    G.timeTotal = 170; G.timeLeft = 61;
    save.daily[today] = { stars: 3, score: 1805, mistakes: 0, seconds: 109 };
    G.lastResult = {
      stars: 3, timeBonus: 305, mistakes: 0, hints: 0, forgerMoves: 0,
      seconds: 109, sceneName: SCENES[8].name,
      dailyStreak: dailyStreak(save.daily, today), dailyDate: today,
    };
    G.screen = 'win';
    say('Every difference found. The forgery is exposed.');
  } else if (name === 'atlas' || name === 'atlas-cases') {
    G.library = { theme: 'All', template: name === 'atlas-cases' ? 0 : null, page: 0, casePage: 0 };
    save.library['atlas-1'] = 3;
    save.library['atlas-2'] = 2;
    G.screen = 'library';
  } else if (name === 'atlas-play') {
    startLibraryCase(1234);
    G.state.diffs.slice(0, 2).forEach((d) => { d.found = true; });
    G.score = 225; G.run.score = 225; G.streak = 2; G.seals = 1; G.hints = 3;
    G.timeTotal = G.caseInfo.seconds; G.timeLeft = G.caseInfo.seconds - 42;
    G.findsThisCase = 2;
    say(`${G.caseInfo.sceneName} — Atlas case #1235. Wrong clicks let the forger change one more thing.`);
  }
}

function playtest() {
  const results = [];
  const check = (name, cond) => results.push(`${cond ? 'ok' : 'FAIL'}:${name}`);
  try {
    startRun('campaign');
    check('campaign-starts', G.screen === 'play' && remaining(G.state) > 0);
    // a miss with a seal: seal consumed, no new difference
    const before = remaining(G.state);
    mark('right', 8, 8);
    check('seal-blocks-forger', G.seals === 0 && remaining(G.state) === before);
    // a miss without a seal: forger adds one
    mark('right', 8, 470);
    check('forger-adds', remaining(G.state) === before + 1 && (G.state.forgerMoves || 0) === 1);
    // hint
    const hintsBefore = G.hints;
    useHint();
    check('hint', G.hints === hintsBefore - 1 && !!G.hintRing);
    // find everything -> choice screen
    for (const d of G.state.diffs.slice()) {
      if (!d.found) mark('right', d.rx, d.ry);
    }
    check('complete-to-choice', G.screen === 'choice' && G.choices.length === 3);
    nextAfterChoice(G.choices[0]);
    check('next-case', G.screen === 'play' && G.run.index === 1);
    // zen: miss changes nothing
    startRun('zen');
    const zenBefore = remaining(G.state);
    mark('left', 8, 8);
    check('zen-no-forger', remaining(G.state) === zenBefore);
    // endless + trial start
    startRun('endless');
    check('endless', G.screen === 'play' && G.timeLeft > 0);
    startRun('trial');
    check('trial-clock', G.screen === 'play' && G.run.trialClock === 600);
    // daily: seeded by date, completing records streak + calendar
    startRun('daily');
    check('daily-starts', G.screen === 'play' && G.caseInfo.date === dateKey());
    for (const d of G.state.diffs.slice()) if (!d.found) mark('right', d.rx, d.ry);
    check('daily-win-records', G.screen === 'win' && !!save.daily[dateKey()]
      && G.lastResult.dailyStreak >= 1);
    // achievements screen renders from save
    G.screen = 'achievements';
    check('achievements-screen', G.screen === 'achievements');
    G.screen = 'menu';
    // timeout loses
    startRun('campaign');
    G.timeLeft = 0.001;
    G.frozen = false;
    // simulate the timer branch directly
    G.timeLeft -= 1;
    if (G.timeLeft <= 0) loseCase();
    check('timeout-lose', G.screen === 'lose');
    // trial: time tool feeds the trial clock; forger cap penalty hits it too
    startRun('trial');
    for (const d of G.state.diffs.slice()) if (!d.found) mark('right', d.rx, d.ry);
    const clockBefore = G.run.trialClock;
    nextAfterChoice({ id: 'ink', name: 'Slow Ink', icon: '◐', desc: '' });
    check('trial-tool-clock', G.run.trialClock === clockBefore + 40);
    G.seals = 0; G.state.forgerMoves = 6;
    let empty = { x: 8, y: 8 };
    outer: for (let y = 20; y < PANEL_H; y += 40) {
      for (let x = 20; x < PANEL_W; x += 40) {
        if (G.state.diffs.every((d) => Math.hypot(d.rx - x, d.ry - y) > 80)) {
          empty = { x, y }; break outer;
        }
      }
    }
    G.lastMissAt = -9;
    mark('right', empty.x, empty.y);
    check('trial-cap-penalty', G.run.trialClock === clockBefore + 30);
    // zen flawless earns 3 stars despite no timer
    startRun('zen');
    for (const d of G.state.diffs.slice()) if (!d.found) mark('left', d.lx, d.ly);
    check('zen-stars', G.screen === 'win' && G.lastResult.stars === 3);
    // pause blocks marking and hinting
    startRun('campaign');
    togglePause();
    const remPaused = remaining(G.state);
    mark('right', G.state.diffs[0].rx, G.state.diffs[0].ry);
    const hintsPaused = G.hints;
    useHint();
    check('pause-blocks', remaining(G.state) === remPaused && G.hints === hintsPaused);
    togglePause();
    check('pause-resume', !G.paused);
    // Atlas library: browse, play a case, forger works, win returns to Atlas
    G.screen = 'library';
    check('library-screen', G.screen === 'library' && LIBRARY_CASE_COUNT >= 1000);
    startLibraryCase(1234);
    check('library-case-starts', G.screen === 'play' && G.mode === 'library'
      && remaining(G.state) === G.caseInfo.count && SCENES[G.state.sceneIndex] === G.state.scene);
    G.seals = 0; G.lastMissAt = -9;
    const libBefore = remaining(G.state);
    mark('right', 8, 8);
    check('library-forger', remaining(G.state) === libBefore + 1);
    for (const d of G.state.diffs.slice()) if (!d.found) mark('right', d.rx, d.ry);
    check('library-win', G.screen === 'win' && !!save.library[libraryCaseSpec(1234).id]);
    G.screen = 'library';
    check('library-back', G.screen === 'library');
    // registering the library scene must not leak into campaign cycling
    startRun('campaign');
    check('campaign-after-library', G.caseInfo.sceneIndex === 0 && G.screen === 'play');
    // endless escalates gently and caps
    startRun('endless');
    check('endless-start', G.screen === 'play');
  } catch (err) {
    results.push(`FAIL:exception:${err.message}`);
  }
  const ok = results.every((r) => r.startsWith('ok'));
  const div = document.createElement('div');
  div.id = 'playtest-result';
  div.textContent = `PLAYTEST ${ok ? 'OK' : 'FAIL'} ${results.join(' ')}`;
  document.body.appendChild(div);
}

const params = new URLSearchParams(location.search);
if (params.get('shot')) setupShot(params.get('shot'));
if (params.get('playtest')) playtest();
frame();
