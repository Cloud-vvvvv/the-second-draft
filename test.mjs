// Engine tests for The Second Draft: node test.mjs
import assert from 'node:assert/strict';
import { SCENES, TOTAL_OBJECTS, ACHIEVEMENTS, TOOLS, MUTATIONS } from './game/src/data.js';
import {
  makeCase, forgerMove, clickAt, remaining, campaignCase, endlessCase,
  starsFor, scoreFind, unlockedAchievements, rankFor, hashSeed,
  dailyCase, dailyStreak, dailyCalendar, makeLibraryCase,
} from './game/src/engine.js';
import {
  TEMPLATES, LIBRARY_THEMES, LIBRARY_LAYOUTS, LIBRARY_PALETTES, LIBRARY_TIERS,
  LIBRARY_CASE_COUNT, CASES_PER_TEMPLATE, libraryCaseSpec,
} from './game/src/library.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

test('content depth is real and countable', () => {
  assert.equal(SCENES.length, 16);
  assert.equal(TOTAL_OBJECTS, 557);
  assert.equal(ACHIEVEMENTS.length, 48);
  assert.equal(TOOLS.length, 12);
  assert.equal(MUTATIONS.length, 8);
  for (const scene of SCENES) assert.ok(scene.objects.length >= 34, scene.name);
});

test('every campaign case builds with the promised difference count', () => {
  for (let i = 0; i < 48; i++) {
    const spec = campaignCase(i);
    const state = makeCase(spec.sceneIndex, spec.seed, spec.count);
    assert.equal(state.diffs.length, spec.count, `case ${i}`);
    assert.equal(remaining(state), spec.count);
    assert.ok(spec.count >= 5 && spec.count <= 10);
  }
});

test('differences are spaced so markers never overlap', () => {
  for (let scene = 0; scene < SCENES.length; scene++) {
    for (let seed = 1; seed <= 12; seed++) {
      const state = makeCase(scene, hashSeed('space', scene, seed), 10);
      for (let i = 0; i < state.diffs.length; i++) {
        for (let j = i + 1; j < state.diffs.length; j++) {
          const d = Math.hypot(
            state.diffs[i].lx - state.diffs[j].lx,
            state.diffs[i].ly - state.diffs[j].ly);
          assert.ok(d > 56, `scene ${scene} seed ${seed}: ${d}`);
          // shifted objects must not land on another difference either
          const rd = Math.hypot(
            state.diffs[i].rx - state.diffs[j].rx,
            state.diffs[i].ry - state.diffs[j].ry);
          assert.ok(rd > 44, `right scene ${scene} seed ${seed}: ${rd}`);
        }
      }
    }
  }
});

test('mutated objects actually differ between panels', () => {
  for (let scene = 0; scene < SCENES.length; scene++) {
    const state = makeCase(scene, hashSeed('diff', scene), 9);
    for (const d of state.diffs) {
      const l = state.left[d.id];
      const r = state.right[d.id];
      const differs = l.hidden !== r.hidden || l.color !== r.color ||
        l.flip !== r.flip || l.size !== r.size || l.pattern !== r.pattern ||
        l.symbol !== r.symbol || l.x !== r.x || l.y !== r.y;
      assert.ok(differs, `scene ${scene} diff ${d.id} (${d.type})`);
    }
    // untouched objects are identical
    for (const o of state.left) {
      if (!state.usedIds.has(o.id)) assert.deepEqual(state.right[o.id], o);
    }
  }
});

test('clicking a difference on either panel finds it exactly once', () => {
  const state = makeCase(0, 42, 7);
  const d = state.diffs[0];
  assert.equal(clickAt(state, d.lx, d.ly, 'left').result, 'found');
  assert.equal(clickAt(state, d.rx, d.ry, 'right').result, 'already');
  assert.equal(remaining(state), 6);
  assert.equal(clickAt(state, 4, 4, 'right').result, 'miss');
});

test('the forger adds one fair difference per move', () => {
  for (let scene = 0; scene < SCENES.length; scene++) {
    const state = makeCase(scene, hashSeed('forger', scene), 6);
    for (let move = 0; move < 4; move++) {
      const before = remaining(state);
      const added = forgerMove(state);
      assert.ok(added, `scene ${scene} move ${move}`);
      assert.equal(added.forgerAdded, true);
      assert.equal(remaining(state), before + 1);
      const l = state.left[added.id];
      const r = state.right[added.id];
      assert.ok(l.hidden !== r.hidden || l.color !== r.color || l.flip !== r.flip ||
        l.size !== r.size || l.pattern !== r.pattern || l.symbol !== r.symbol ||
        l.x !== r.x || l.y !== r.y);
      assert.ok(added.radius >= 36);
    }
  }
});

test('cases are deterministic for a seed', () => {
  const a = makeCase(3, 12345, 8);
  const b = makeCase(3, 12345, 8);
  assert.deepEqual(
    a.diffs.map((d) => [d.id, d.type]),
    b.diffs.map((d) => [d.id, d.type]));
});

test('endless cases escalate and stay in range', () => {
  for (let round = 0; round < 24; round++) {
    const spec = endlessCase(round, 99);
    assert.ok(spec.sceneIndex >= 0 && spec.sceneIndex < SCENES.length);
    assert.ok(spec.count >= 5 && spec.count <= 11);
    assert.ok(spec.seconds >= 75);
    const state = makeCase(spec.sceneIndex, spec.seed, spec.count);
    assert.equal(state.diffs.length, spec.count);
  }
});

test('stars, score, ranks and achievements', () => {
  assert.equal(starsFor({ mistakes: 0, hints: 0, secondsLeft: 90, secondsTotal: 170 }), 3);
  assert.equal(starsFor({ mistakes: 2, hints: 1, secondsLeft: 10, secondsTotal: 170 }), 2);
  assert.equal(starsFor({ mistakes: 5, hints: 2, secondsLeft: 10, secondsTotal: 170 }), 1);
  assert.equal(scoreFind(0, false), 100);
  assert.equal(scoreFind(4, false), 200);
  assert.equal(scoreFind(4, true), 400);
  assert.equal(rankFor(0), 0);
  assert.equal(rankFor(144), 6);
  const unlocked = unlockedAchievements(
    { finds: 1000, cases: 72, streak: 12, flawless: 24, seals: 40, stars: 144 });
  assert.equal(unlocked.length, 48);
  assert.equal(unlockedAchievements({}).length, 0);
});

test('a full case can always be completed by clicking each difference', () => {
  for (let i = 0; i < 48; i++) {
    const spec = campaignCase(i);
    const state = makeCase(spec.sceneIndex, spec.seed, spec.count);
    forgerMove(state);
    for (const d of state.diffs.slice()) {
      assert.equal(clickAt(state, d.rx, d.ry, 'right').result, 'found');
    }
    assert.equal(remaining(state), 0);
  }
});

test('daily draft is seeded by date and identical all day', () => {
  const a = dailyCase('2026-12-15');
  const b = dailyCase('2026-12-15');
  assert.deepEqual(a, b);
  const c = dailyCase('2026-12-16');
  assert.notEqual(a.seed, c.seed);
  const state = makeCase(a.sceneIndex, a.seed, a.count);
  assert.equal(state.diffs.length, a.count);
  assert.ok(a.count === 7 || a.count === 9);
  // a year of dailies always builds
  for (let i = 0; i < 365; i++) {
    const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    const spec = dailyCase(d);
    assert.equal(makeCase(spec.sceneIndex, spec.seed, spec.count).diffs.length, spec.count, d);
  }
});

test('daily streak and calendar', () => {
  const results = {
    '2026-12-12': { stars: 2 }, '2026-12-13': { stars: 3 }, '2026-12-14': { stars: 1 },
  };
  assert.equal(dailyStreak(results, '2026-12-15'), 3); // today pending, streak alive
  results['2026-12-15'] = { stars: 3 };
  assert.equal(dailyStreak(results, '2026-12-15'), 4);
  assert.equal(dailyStreak(results, '2026-12-17'), 0); // gap breaks it
  assert.equal(dailyStreak({}, '2026-12-15'), 0);
  const cal = dailyCalendar(results, '2026-12-15');
  assert.equal(cal.length, 7);
  assert.equal(cal[6].date, '2026-12-15');
  assert.equal(cal[6].stars, 3);
  assert.equal(cal[0].done, false);
});

test('no invisible or unreadable mutations', () => {
  const SYMMETRIC = new Set(['gull', 'owl', 'butterfly', 'robot']);
  for (let scene = 0; scene < SCENES.length; scene++) {
    for (let seed = 1; seed <= 60; seed++) {
      const state = makeCase(scene, hashSeed('fair', scene, seed), 10);
      for (const d of state.diffs) {
        const size = state.left[d.id].size;
        if (d.type === 'flip') assert.ok(!SYMMETRIC.has(d.kind), `flip ${d.kind}`);
        if (d.type === 'pattern') assert.ok(size >= 42, `pattern size ${size}`);
        if (d.type === 'symbol') assert.ok(size >= 38, `symbol size ${size}`);
      }
      for (let move = 0; move < 3; move++) {
        const added = forgerMove(state);
        if (!added) break;
        if (added.type === 'flip') assert.ok(!SYMMETRIC.has(added.kind));
        if (added.type === 'pattern') assert.ok(state.left[added.id].size >= 42);
      }
    }
  }
});

test('difficulty curve has no cliffs', () => {
  const perDiff = [];
  for (let i = 0; i < 48; i++) {
    const spec = campaignCase(i);
    perDiff.push(spec.seconds / spec.count);
  }
  // draft averages step down gently, never by more than 40%
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const d0 = avg(perDiff.slice(0, 12)), d1 = avg(perDiff.slice(12, 24)), d2 = avg(perDiff.slice(24));
  assert.ok(d0 > d1 && d1 > d2, `${d0} ${d1} ${d2}`);
  assert.ok(d1 / d0 > 0.6 && d2 / d1 > 0.6, `${d0} ${d1} ${d2}`);
  // endless caps out fair; daily weekend is not a cliff
  for (let round = 0; round < 40; round++) {
    const spec = endlessCase(round, 7);
    assert.ok(spec.count <= 10 && spec.seconds >= 90);
    assert.ok(spec.seconds / spec.count >= 9);
  }
  const sat = dailyCase('2026-12-19'); // Saturday
  const mon = dailyCase('2026-12-21'); // Monday
  assert.ok(sat.seconds / sat.count > 0.7 * (mon.seconds / mon.count));
});

test('forger pool is deep enough in every painting', () => {
  for (let scene = 0; scene < SCENES.length; scene++) {
    const state = makeCase(scene, hashSeed('pool', scene), 8);
    let moves = 0;
    while (forgerMove(state)) moves += 1;
    assert.ok(moves >= 3, `scene ${scene}: ${moves} forger moves`);
  }
});

test('atlas templates are authored, themed and use real painters/backdrops', () => {
  assert.ok(TEMPLATES.length >= 24 && TEMPLATES.length <= 40, TEMPLATES.length);
  assert.ok(LIBRARY_THEMES.length >= 4);
  const painterKinds = new Set(SCENES.flatMap((sc) => sc.objects.map((o) => o[0])));
  const backdrops = new Set(SCENES.map((sc) => sc.backdrop));
  const ids = new Set();
  for (const tpl of TEMPLATES) {
    assert.ok(!ids.has(tpl.id), tpl.id); ids.add(tpl.id);
    assert.ok(backdrops.has(tpl.backdrop), `${tpl.id} backdrop ${tpl.backdrop}`);
    assert.equal(tpl.palette.length, 8, tpl.id);
    assert.equal(tpl.zones.length, 3, tpl.id);
    assert.ok(painterKinds.has(tpl.hero), `${tpl.id} hero ${tpl.hero}`);
    for (const zone of tpl.zones) {
      assert.ok(zone.pool.length >= 6, `${tpl.id} ${zone.name} pool`);
      for (const kind of zone.pool) {
        assert.ok(painterKinds.has(kind), `${tpl.id} pool kind ${kind}`);
      }
    }
  }
  assert.equal(LIBRARY_CASE_COUNT,
    TEMPLATES.length * LIBRARY_LAYOUTS.length * LIBRARY_PALETTES.length * LIBRARY_TIERS.length);
  assert.ok(LIBRARY_CASE_COUNT >= 1000, LIBRARY_CASE_COUNT);
});

test('atlas has >=1000 distinct cases by generated signature, not just ids', () => {
  const ids = new Set();
  const signatures = new Set();
  const contents = new Set();
  for (let i = 0; i < LIBRARY_CASE_COUNT; i++) {
    const state = makeLibraryCase(i);
    const spec = state.library;
    ids.add(spec.id);
    // template x layout x palette x tier + which objects differ and how
    signatures.add([spec.templateIndex, spec.layout, spec.paletteVariant, spec.tier,
      state.diffs.map((d) => `${d.id}:${d.type}`).join(',')].join('|'));
    // and the actual generated painting + forgery, so a relabelled duplicate
    // (same objects, same colours, same diffs) would be caught here
    contents.add(JSON.stringify([state.scene.backdrop, state.scene.sky,
      state.left.map((o) => [o.kind, o.x, o.y, o.size, o.color, o.symbol]),
      state.diffs.map((d) => [d.id, d.type])]));
  }
  assert.equal(ids.size, LIBRARY_CASE_COUNT);
  assert.ok(signatures.size >= 1000, `signatures ${signatures.size}`);
  assert.ok(contents.size >= 1000, `contents ${contents.size}`);
  assert.equal(signatures.size, LIBRARY_CASE_COUNT);
  assert.equal(contents.size, LIBRARY_CASE_COUNT);
});

test('atlas cases are fair: sampled across every template/layout/palette/tier', () => {
  const SYMMETRIC = new Set(['gull', 'owl', 'butterfly', 'robot']);
  let sampled = 0;
  // stride 5 is coprime with the case count: 308 cases spread over all
  // templates, layouts, palettes and tiers
  for (let i = 0; i < LIBRARY_CASE_COUNT; i += 5) {
    sampled += 1;
    const state = makeLibraryCase(i);
    const spec = state.library;
    assert.equal(state.diffs.length, spec.count, spec.id);
    assert.equal(state.left.length, 36, spec.id);
    assert.ok(state.left.every((o) => o.size >= 30), `${spec.id} object under 30px`);
    for (const d of state.diffs) {
      const size = state.left[d.id].size;
      assert.ok(size >= 30, `${spec.id} diff size ${size}`);
      if (d.type === 'flip') assert.ok(!SYMMETRIC.has(d.kind), `${spec.id} flip ${d.kind}`);
      if (d.type === 'pattern') assert.ok(size >= 42, `${spec.id} pattern size ${size}`);
      if (d.type === 'symbol') assert.ok(size >= 38, `${spec.id} symbol size ${size}`);
      const l = state.left[d.id];
      const r = state.right[d.id];
      assert.ok(l.hidden !== r.hidden || l.color !== r.color || l.flip !== r.flip ||
        l.size !== r.size || l.pattern !== r.pattern || l.symbol !== r.symbol ||
        l.x !== r.x || l.y !== r.y, `${spec.id} invisible ${d.type}`);
    }
    for (let a = 0; a < state.diffs.length; a++) {
      for (let b = a + 1; b < state.diffs.length; b++) {
        const dl = Math.hypot(state.diffs[a].lx - state.diffs[b].lx,
          state.diffs[a].ly - state.diffs[b].ly);
        const dr = Math.hypot(state.diffs[a].rx - state.diffs[b].rx,
          state.diffs[a].ry - state.diffs[b].ry);
        assert.ok(dl > 56, `${spec.id} left spacing ${dl}`);
        assert.ok(dr > 44, `${spec.id} right spacing ${dr}`);
      }
    }
    // untouched objects identical; forger can always move fairly, twice
    for (const o of state.left) {
      if (!state.usedIds.has(o.id)) assert.deepEqual(state.right[o.id], o);
    }
    for (let move = 0; move < 2; move++) {
      const added = forgerMove(state);
      assert.ok(added, `${spec.id} forger move ${move}`);
      if (added.type === 'flip') assert.ok(!SYMMETRIC.has(added.kind));
      if (added.type === 'pattern') assert.ok(state.left[added.id].size >= 42);
    }
    for (const d of state.diffs.slice()) {
      if (!d.found) assert.equal(clickAt(state, d.rx, d.ry, 'right').result, 'found');
    }
    assert.equal(remaining(state), 0, spec.id);
  }
  assert.ok(sampled >= 200, `sampled ${sampled}`);
});

test('atlas variants really change the painting; tiers only re-forge it', () => {
  const base = makeLibraryCase(0); // template 0, layout 0, palette 0, gentle
  const layout = makeLibraryCase(CASES_PER_TEMPLATE / LIBRARY_LAYOUTS.length);
  assert.equal(layout.library.layout, 1);
  assert.notDeepEqual(
    layout.left.map((o) => [o.x, o.y]), base.left.map((o) => [o.x, o.y]));
  const palette = makeLibraryCase(LIBRARY_TIERS.length);
  assert.equal(palette.library.paletteVariant, 1);
  assert.deepEqual(palette.left.map((o) => [o.kind, o.x, o.y]),
    base.left.map((o) => [o.kind, o.x, o.y])); // same painting...
  assert.notDeepEqual(palette.left.map((o) => o.color),
    base.left.map((o) => o.color)); // ...recoloured
  const master = makeLibraryCase(2);
  assert.equal(master.library.tier, 2);
  assert.deepEqual(master.scene.objects, base.scene.objects); // same painting, harder forgery
  assert.ok(master.diffs.length > base.diffs.length);
  // deterministic, and spec round-trips
  assert.deepEqual(makeLibraryCase(777).diffs.map((d) => [d.id, d.type]),
    makeLibraryCase(777).diffs.map((d) => [d.id, d.type]));
  assert.equal(libraryCaseSpec(LIBRARY_CASE_COUNT + 5).index, 5);
});

test('atlas layouts are organic, not a grid, yet spacing stays fair', () => {
  let minGap = Infinity;
  const xs = new Set(); const sizes = new Set(); const ys = new Set();
  for (let i = 0; i < LIBRARY_CASE_COUNT; i += 7) { // every layout/palette/tier mix
    const state = makeLibraryCase(i);
    for (const o of state.left) { xs.add(o.x); ys.add(o.y); sizes.add(o.size); }
    for (let a = 0; a < state.left.length; a++) {
      for (let b = a + 1; b < state.left.length; b++) {
        const d = Math.hypot(state.left[a].x - state.left[b].x,
          state.left[a].y - state.left[b].y);
        if (d < minGap) minGap = d;
      }
    }
    // depth layers: front (low y is back) — bottom half objects are
    // on average larger than top half
    const top = state.left.filter((o) => o.y < 250);
    const low = state.left.filter((o) => o.y >= 250);
    const avg = (arr) => arr.reduce((s, o) => s + o.size, 0) / arr.length;
    assert.ok(avg(low) > avg(top), `case ${i} depth scale`);
    assert.ok(state.scene.occluder, `case ${i} occluder`);
  }
  assert.ok(minGap >= 52, `min object gap ${minGap}`);
  assert.ok(xs.size > 400 && ys.size > 300, `organic positions ${xs.size}/${ys.size}`);
  assert.ok(sizes.size > 35, `scale spread ${sizes.size}`);
});

console.log(`\n${passed} tests passed`);
