// THE SECOND DRAFT — pure game logic. No DOM, no canvas: node tests import this.
import { SCENES, PALETTES, MUTATIONS, ACHIEVEMENTS, CAMPAIGN_CASES } from './data.js';
import { libraryCaseSpec, buildLibraryScene } from './library.js';

export { libraryCaseSpec } from './library.js';
export { TEMPLATES, LIBRARY_CASE_COUNT, CASES_PER_TEMPLATE } from './library.js';

// The 16 authored paintings. main.js may register one extra library scene
// into SCENES so render.js drawScene(ctx, sceneIndex, ...) can paint it;
// campaign/endless/daily must keep cycling over the original 16 only.
const PAINTING_COUNT = 16;

export function rngFrom(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(...parts) {
  let h = 2166136261;
  const s = parts.join(':');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function shuffle(rng, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Build the object list for one painting. `variant` re-colours and nudges a
// few objects so endless / trial replays of a painting are not identical.
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function buildObjects(sceneIndex, variant = 0) {
  const scene = SCENES[sceneIndex];
  const palette = PALETTES[sceneIndex];
  const rng = rngFrom(hashSeed('variant', sceneIndex, variant));
  return scene.objects.map((slot, i) => {
    const [kind, x, y, size, colour, symbol = 0] = slot;
    let c = colour;
    if (variant > 0 && rng() < 0.22) {
      // Never variant-paint an object near-white: on a pale sky it would
      // read as already-vanished on both panels.
      const usable = palette.map((hex, i) => i).filter((i) => luminance(palette[i]) < 0.82);
      c = usable[Math.floor(rng() * usable.length)];
    }
    return {
      id: i, kind, x, y, size, symbol,
      color: palette[c % palette.length],
      colorIndex: c % palette.length,
      flip: false, pattern: 0, hidden: false,
    };
  });
}

// Same object shape as buildObjects, from an arbitrary scene + palette
// (library paintings). Colour indices in the slots index into `palette`.
export function buildObjectsFromScene(scene, palette) {
  return scene.objects.map((slot, i) => {
    const [kind, x, y, size, colour, symbol = 0] = slot;
    return {
      id: i, kind, x, y, size, symbol,
      color: palette[colour % palette.length],
      colorIndex: colour % palette.length,
      flip: false, pattern: 0, hidden: false,
    };
  });
}

function mutate(obj, type, rng, palette, avoid = []) {
  const m = { ...obj };
  switch (type) {
    case 'recolor': {
      // Pick a visibly different colour (RGB distance), never a near-twin.
      const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const from = rgb(obj.color);
      let best = (obj.colorIndex + 3) % palette.length, bestD = -1;
      for (let i = 0; i < palette.length; i++) {
        if (i === obj.colorIndex) continue;
        if (luminance(palette[i]) > 0.88 && luminance(obj.color) < 0.7) continue;
        const c = rgb(palette[i]);
        const d = Math.hypot(c[0] - from[0], c[1] - from[1], c[2] - from[2])
          + rng() * 45; // jitter so replays vary, distance still dominates
        if (d > bestD) { bestD = d; best = i; }
      }
      m.colorIndex = best; m.color = palette[best];
      break;
    }
    case 'vanish': m.hidden = true; break;
    case 'appear': m.hidden = false; break; // left copy is hidden instead
    case 'flip': m.flip = !obj.flip; break;
    case 'resize': m.size = Math.round(obj.size * (rng() < 0.5 ? 0.7 : 1.38)); break;
    case 'pattern': m.pattern = obj.pattern === 1 ? 2 : 1; break;
    case 'symbol': m.symbol = (obj.symbol + 1 + Math.floor(rng() * 3)) % 4; break;
    case 'shift': {
      // Try several landing spots: a shifted object must not land on top of
      // another difference (markers would overlap and clicks turn ambiguous)
      // or on another object's centre (it would hide / be hidden by it).
      const d = Math.max(32, obj.size * 0.85);
      let best = null, bestScore = -1, fallback = null, fallbackDist = -1;
      for (let i = 0; i < 14; i++) {
        const ang = rng() * Math.PI * 2;
        const x = Math.min(540, Math.max(36, Math.round(obj.x + Math.cos(ang) * d)));
        const y = Math.min(464, Math.max(40, Math.round(obj.y + Math.sin(ang) * d * 0.7)));
        const moved = Math.hypot(x - obj.x, y - obj.y);
        if (moved > fallbackDist) { fallbackDist = moved; fallback = { x, y }; }
        if (moved < 28) continue; // clamped into a nudge too small to see
        const clear = avoid.length
          ? Math.min(...avoid.map((a) => Math.hypot(a.x - x, a.y - y))) : 999;
        if (clear > bestScore) { bestScore = clear; best = { x, y }; }
        if (clear > 74) break;
      }
      if (!best || bestScore <= 58) {
        // Corner object, or every random landing crowded another object:
        // sweep compass directions x distances for a clear, visible move.
        for (const dist of [d, d * 1.35, d * 0.75, d * 1.7]) {
          for (let i = 0; i < 24; i++) {
            const ang = (i / 24) * Math.PI * 2;
            const x = Math.min(540, Math.max(36, Math.round(obj.x + Math.cos(ang) * dist)));
            const y = Math.min(464, Math.max(40, Math.round(obj.y + Math.sin(ang) * dist * 0.7)));
            const moved = Math.hypot(x - obj.x, y - obj.y);
            if (moved > fallbackDist) { fallbackDist = moved; fallback = { x, y }; }
            if (moved < 28) continue;
            const clear = avoid.length
              ? Math.min(...avoid.map((a) => Math.hypot(a.x - x, a.y - y))) : 999;
            if (clear > bestScore) { bestScore = clear; best = { x, y }; }
          }
          if (bestScore > 58) break;
        }
      }
      const spot = best || fallback;
      if (spot) { m.x = spot.x; m.y = spot.y; }
      break;
    }
    default: break;
  }
  return m;
}

const SYMBOL_KINDS = new Set(['sign', 'book', 'clock', 'block', 'bottle', 'jar', 'vase']);
// Only kinds whose painter is visibly asymmetric: flipping a symmetric
// painter (gull, owl, butterfly, robot) would be an invisible difference.
const FLIP_KINDS = new Set(['boat', 'cat', 'fish', 'kite', 'umbrella', 'teapot',
  'turtle', 'train', 'rocket', 'bee', 'hat', 'key', 'violin', 'trumpet', 'camel', 'sled']);

function allowedTypes(obj) {
  const types = ['recolor', 'vanish', 'appear', 'resize', 'shift'];
  // Stripes/spots and label marks need enough pixels to read at a glance.
  // The pattern overlay is white, so never put it on a near-white object.
  if (obj.size >= 42 && luminance(obj.color) < 0.78) types.push('pattern');
  if (FLIP_KINDS.has(obj.kind) && obj.size >= 34) types.push('flip');
  if (SYMBOL_KINDS.has(obj.kind) && obj.size >= 38) types.push('symbol');
  return types;
}

// Pick `count` spaced-apart objects and mutate them on the forged copy.
// Returns { left, right, diffs } where diffs carry both positions so a click
// on either panel can find them.
export function makeCase(sceneIndex, seed, count) {
  const palette = PALETTES[sceneIndex];
  const base = buildObjects(sceneIndex, seed % 997);
  return makeCaseFromBase({ sceneIndex, seed, count, base, palette });
}

// One Atlas library case by index (0..LIBRARY_CASE_COUNT-1). Returns the same
// shape as makeCase plus { scene, palette, library } so the UI can register
// the generated scene for drawScene and the forger can repaint from the
// library palette. The painting itself is seeded by template+layout only:
// palette variants recolour the same painting, tiers re-forge it harder.
export function makeLibraryCase(index) {
  const spec = libraryCaseSpec(index);
  const sceneRng = rngFrom(hashSeed('library-scene', spec.templateIndex, spec.layout));
  const scene = buildLibraryScene(spec, sceneRng);
  const base = buildObjectsFromScene(scene, spec.palette);
  const state = makeCaseFromBase({
    sceneIndex: -1, // main.js registers `scene` and fills in a real index
    seed: hashSeed('library-case', spec.id),
    count: spec.count,
    base,
    palette: spec.palette,
  });
  return { ...state, scene, palette: spec.palette, library: spec };
}

function makeCaseFromBase({ sceneIndex, seed, count, base, palette }) {
  const rng = rngFrom(seed);
  const candidates = shuffle(rng, base.filter((o) => o.size >= 30 && o.size <= 120));
  const picked = [];
  for (const cand of candidates) {
    if (picked.length >= count) break;
    if (picked.every((p) => Math.hypot(p.x - cand.x, p.y - cand.y) > 92)) picked.push(cand);
  }
  // Relax spacing if the painting is crowded, but never overlap markers.
  for (const cand of candidates) {
    if (picked.length >= count) break;
    if (picked.includes(cand)) continue;
    if (picked.every((p) => Math.hypot(p.x - cand.x, p.y - cand.y) > 58)) picked.push(cand);
  }

  const left = base.map((o) => ({ ...o }));
  const right = base.map((o) => ({ ...o }));
  const typeBag = shuffle(rng, MUTATIONS.map((m) => m.id));
  const usedTypes = new Set();
  const diffs = picked.map((obj, i) => {
    const allowed = allowedTypes(obj);
    let type = typeBag[i % typeBag.length];
    if (!allowed.includes(type)) {
      // Prefer a special trick this object can show (mirror / mark / pattern)
      // over another plain recolour, so all 8 tricks actually appear in play.
      const special = allowed.filter((t) => ['flip', 'symbol', 'pattern'].includes(t)
        && !usedTypes.has(t));
      type = special.length
        ? special[Math.floor(rng() * special.length)]
        : allowed[Math.floor(rng() * allowed.length)];
    }
    usedTypes.add(type);
    if (type === 'appear') {
      left[obj.id] = { ...left[obj.id], hidden: true };
      right[obj.id] = { ...right[obj.id], hidden: false };
    } else {
      // Avoid every other object's place, including where earlier shifted
      // differences already landed on the forged copy.
      const avoid = [...base.filter((o) => o.id !== obj.id),
        ...picked.slice(0, i).map((p) => right[p.id])];
      right[obj.id] = mutate(right[obj.id], type, rng, palette, avoid);
    }
    return {
      id: obj.id, kind: obj.kind, type, found: false, forgerAdded: false,
      lx: left[obj.id].x, ly: left[obj.id].y,
      rx: right[obj.id].x, ry: right[obj.id].y,
      radius: Math.min(56, Math.max(38, obj.size * 0.95)),
    };
  });
  return { sceneIndex, seed, left, right, diffs, usedIds: new Set(picked.map((p) => p.id)) };
}

// The forger's move: mutate one more object on the forged copy.
// Prefers large, well-separated objects so the new difference is fair.
export function forgerMove(state) {
  const { sceneIndex, left, right, diffs, usedIds } = state;
  const rng = rngFrom(hashSeed('forger', state.seed, diffs.length, state.forgerMoves || 0));
  const palette = state.palette || PALETTES[sceneIndex];
  const pool = left
    .filter((o) => !usedIds.has(o.id) && o.size >= 38 && o.size <= 110 && !o.hidden)
    .filter((o) => diffs.every((d) => Math.hypot(d.lx - o.x, d.ly - o.y) > 70))
    .sort((a, b) => b.size - a.size);
  if (!pool.length) return null;
  const obj = pool[Math.floor(rng() * Math.min(6, pool.length))];
  const types = allowedTypes(obj).filter((t) => t !== 'appear');
  const type = types[Math.floor(rng() * types.length)];
  const avoid = left.filter((o) => o.id !== obj.id);
  right[obj.id] = mutate(right[obj.id], type, rng, palette, avoid);
  usedIds.add(obj.id);
  const diff = {
    id: obj.id, kind: obj.kind, type, found: false, forgerAdded: true,
    lx: left[obj.id].x, ly: left[obj.id].y,
    rx: right[obj.id].x, ry: right[obj.id].y,
    radius: Math.min(54, Math.max(36, obj.size * 0.95)),
  };
  diffs.push(diff);
  state.forgerMoves = (state.forgerMoves || 0) + 1;
  return diff;
}

// A click in panel coordinates. Returns { result, diff } where result is
// 'found' | 'already' | 'miss'.
export function clickAt(state, x, y, side) {
  let best = null;
  let bestDist = Infinity;
  for (const d of state.diffs) {
    const dx = (side === 'left' ? d.lx : d.rx) - x;
    const dy = (side === 'left' ? d.ly : d.ry) - y;
    const dist = Math.hypot(dx, dy);
    if (dist <= d.radius && dist < bestDist) { best = d; bestDist = dist; }
  }
  if (!best) return { result: 'miss', diff: null };
  if (best.found) return { result: 'already', diff: best };
  best.found = true;
  return { result: 'found', diff: best };
}

export function remaining(state) {
  return state.diffs.filter((d) => !d.found).length;
}

export function campaignCase(index) {
  const sceneIndex = index % PAINTING_COUNT;
  const draft = Math.floor(index / PAINTING_COUNT); // 0, 1, 2
  const count = Math.min(10, 5 + draft * 2 + (sceneIndex % 3 === 2 ? 1 : 0));
  const seconds = 165 - draft * 15; // gentler difficulty steps between drafts
  return {
    index, sceneIndex, draft, count, seconds,
    seed: hashSeed('campaign', index),
    title: `Case ${index + 1} of ${CAMPAIGN_CASES}`,
  };
}

export function endlessCase(round, runSeed) {
  const sceneIndex = Math.floor(rngFrom(hashSeed('endless', runSeed, round))() * PAINTING_COUNT);
  return {
    index: round, sceneIndex, draft: Math.min(2, Math.floor(round / 4)),
    count: Math.min(10, 5 + Math.floor(round / 3)),
    seconds: Math.max(90, 165 - round * 5),
    seed: hashSeed('endless-case', runSeed, round),
    title: `Endless painting ${round + 1}`,
  };
}

// Daily Draft: one painting per calendar day, identical for every player
// that day (seeded by the date string, e.g. '2026-12-15'). Weekends run a
// touch harder; the painting and differences never repeat two days running
// because the seed mixes the whole date.
export function dailyCase(dateStr) {
  const rng = rngFrom(hashSeed('daily', dateStr));
  const sceneIndex = Math.floor(rng() * PAINTING_COUNT);
  const day = new Date(`${dateStr}T12:00:00Z`).getUTCDay();
  const weekend = day === 0 || day === 6;
  return {
    index: 0, sceneIndex, draft: weekend ? 2 : 1,
    count: weekend ? 9 : 7,
    seconds: weekend ? 165 : 160,
    seed: hashSeed('daily-case', dateStr),
    date: dateStr,
    title: `Daily Draft · ${dateStr}`,
  };
}

export function dateKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function shiftDate(dateStr, days) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Consecutive completed days ending today (or yesterday, so an unfinished
// today does not break the streak before the player has had a chance).
export function dailyStreak(results, todayStr) {
  let cursor = results[todayStr] ? todayStr : shiftDate(todayStr, -1);
  let streak = 0;
  while (results[cursor]) {
    streak += 1;
    cursor = shiftDate(cursor, -1);
  }
  return streak;
}

// Last `n` days ending today: [{ date, done, stars }] oldest first.
export function dailyCalendar(results, todayStr, n = 7) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const date = shiftDate(todayStr, -i);
    out.push({ date, done: !!results[date], stars: results[date]?.stars || 0 });
  }
  return out;
}

export function starsFor({ mistakes, hints, secondsLeft, secondsTotal }) {
  let stars = 1;
  if (mistakes <= 2) stars += 1;
  if (mistakes === 0 && hints === 0 && secondsLeft > secondsTotal * 0.25) stars += 1;
  return stars;
}

export function scoreFind(streak, doubled) {
  return (100 + Math.min(streak, 8) * 25) * (doubled ? 2 : 1);
}

export function unlockedAchievements(stats) {
  return ACHIEVEMENTS.filter((a) => (stats[a.key] || 0) >= a.at);
}

export function rankFor(stars) {
  if (stars >= 120) return 6;
  if (stars >= 86) return 5;
  if (stars >= 56) return 4;
  if (stars >= 35) return 3;
  if (stars >= 19) return 2;
  if (stars >= 7) return 1;
  return 0;
}
