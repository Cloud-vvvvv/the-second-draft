// THE SECOND DRAFT — canvas painting. Every object is drawn from code;
// the same painter renders both panels, so only real mutations differ.
//
// Hand-drawn illustration pass: painters/backdrops draw through a thin
// proxy (`handDrawn`) that records each path as jittered polylines —
// wobbly ink edges, a faint offset second stroke (sketchy double line,
// uneven apparent width), watercolor blotches + cross-hatch shading
// clipped inside larger opaque fills. Paper grain + warm grading are
// layered over the finished panel in drawScene.
//
// DETERMINISM (the whole game rests on it): the jitter stream for an
// object is seeded ONLY from its stable identity (`id` + `kind`) plus
// the painter's call sequence. It never depends on panel side, wall
// clock, or mutated properties (colour / symbol / pattern / flip /
// size / position), and painter call order does not branch on those
// properties either. So an unmutated object produces byte-identical
// geometry on both panels; a recolour changes only fill colours, a
// symbol swap only the glyph. Shift/resize/flip move/scale/mirror the
// same wobble with the object — part of that intended difference.
// Backdrop / ambience / foreground use scene-index seeds, identical on
// both panels. Animation still comes from the shared `t` alone.
import { SCENES, PANEL_W, PANEL_H } from './data.js';

const INK = '#263238';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function rngFrom(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Wrap a 2d context so path construction is hand-drawn. `mode` is
// 'object' (watercolor/hatch inside fills, clip paths inset a hair so
// clipped stripes never spill past the wobbled outline) or 'scene'
// (backdrop/ambience/foreground: wobble + double stroke only, panel
// edges kept exact so no seams open at the frame).
function handDrawn(ctx, seedKey, mode) {
  const seed = hashStr(seedKey);
  // Per-object stroke character, from stable identity only: some objects
  // are drawn with a looser hand (more wobble), some drier (broken ink),
  // some wetter (colour bleeds further past the line).
  const charRng = rngFrom(seed ^ 0x51AB);
  const st = {
    seed, n: 0, subs: [], cur: null,
    wobble: 0.78 + charRng() * 0.62,
    dry: charRng(),
    bleed: 0.6 + charRng() * 1.1,
  };
  const nextRng = () => rngFrom((st.seed ^ Math.imul(++st.n, 0x9E3779B1)) >>> 0);
  const jit = (rng, amp) => (rng() * 2 - 1) * amp * st.wobble;
  // In scene space, a point authored on the panel boundary stays on it.
  const guard = (x0, y0, x, y) => {
    if (mode !== 'scene') return [x, y];
    if (x0 <= 0.5 || x0 >= PANEL_W - 0.5) x = x0;
    if (y0 <= 0.5 || y0 >= PANEL_H - 0.5) y = y0;
    return [x, y];
  };
  function newSub(x, y) {
    st.cur = { pts: [x, y], closed: false };
    st.subs.push(st.cur);
    return st.cur;
  }
  function addPt(x, y) {
    if (!st.cur) { newSub(x, y); return; }
    const p = st.cur.pts;
    if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) > 0.01) p.push(x, y);
  }
  const lastPt = () => {
    if (!st.cur || !st.cur.pts.length) return null;
    const p = st.cur.pts;
    return [p[p.length - 2], p[p.length - 1]];
  };
  // Replay the recorded jittered path onto the real context. Replaying
  // (rather than re-jittering) is what makes fill-then-outline stroke
  // the exact same wobble. `shrink` pulls points toward each subpath's
  // centroid (clip inset); dx/dy offsets the sketchy second stroke.
  function replay(dx = 0, dy = 0, shrink = 0) {
    ctx.beginPath();
    for (const sub of st.subs) {
      const p = sub.pts;
      if (p.length < 2) continue;
      let cx = 0, cy = 0;
      if (shrink) {
        for (let i = 0; i < p.length; i += 2) { cx += p[i]; cy += p[i + 1]; }
        cx /= p.length / 2; cy /= p.length / 2;
      }
      for (let i = 0; i < p.length; i += 2) {
        let x = p[i] + dx, y = p[i + 1] + dy;
        if (shrink) { x += (cx - p[i]) * shrink; y += (cy - p[i + 1]) * shrink; }
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      if (sub.closed) ctx.closePath();
    }
  }
  function bbox() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const sub of st.subs) {
      const p = sub.pts;
      for (let i = 0; i < p.length; i += 2) {
        if (p[i] < x0) x0 = p[i];
        if (p[i] > x1) x1 = p[i];
        if (p[i + 1] < y0) y0 = p[i + 1];
        if (p[i + 1] > y1) y1 = p[i + 1];
      }
    }
    return [x0, y0, x1, y1];
  }
  // Watercolor pooling + cross-hatch on the shaded (lower-right) side,
  // clipped inside the just-filled shape. Only for larger opaque fills
  // in object space: small details, glows, highlights and symbols stay
  // crisp, and hatch alpha is low enough to read as tone at thumbnail
  // size rather than noise.
  function watercolor() {
    if (mode !== 'object' || typeof ctx.fillStyle !== 'string') return;
    const fs = ctx.fillStyle;
    const m = fs.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/);
    if (m && parseFloat(m[1]) < 0.85) return;
    const [x0, y0, x1, y1] = bbox();
    const w = x1 - x0, h = y1 - y0;
    if (!(w >= 30 && h >= 24 && w * h >= 900)) return;
    const rng = nextRng();
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    ctx.save();
    replay(0, 0, 0.01);
    ctx.clip();
    const blotch = (bx, by, rx, ry, rot, color) => {
      ctx.beginPath();
      ctx.ellipse(bx, by, rx, ry, rot, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    };
    // pigment pooling: light where the brush lifted (top-left), warm
    // dark where it settled (bottom-right), one seeded mid pool.
    blotch(cx - w * 0.18 + jit(rng, w * 0.05), cy - h * 0.22 + jit(rng, h * 0.05),
      w * 0.42, h * 0.36, -0.4, 'rgba(255,246,220,0.13)');
    blotch(cx + w * 0.2 + jit(rng, w * 0.05), cy + h * 0.24 + jit(rng, h * 0.05),
      w * 0.45, h * 0.4, -0.4, 'rgba(74,44,20,0.10)');
    // pigment pooling at the rim: wet paint settles darker against the
    // ink edge; a few seeded dry speckles where the brush ran out
    replay(0, 0, 0.012);
    ctx.strokeStyle = 'rgba(62,36,16,0.20)';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,248,228,0.16)';
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.ellipse(x0 + rng() * w, y0 + rng() * h, 1.5 + rng() * 3, 1 + rng() * 1.6,
        rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // Hatch: lines parallel to the shade boundary (lower-right of the
    // diagonal), then a fainter cross set in the deepest corner only.
    // Segment clipping is analytic, so no hatch crosses the boundary.
    const spacing = clamp(Math.min(w, h) / 5, 7, 11);
    const dk = spacing * Math.hypot(1 / w, 1 / h);
    const seg = (ax, ay, bx, by, kMin) => {
      // keep the part of segment AB with (x-cx)/w + (y-cy)/h >= kMin
      const ka = (ax - cx) / w + (ay - cy) / h;
      const kb = (bx - cx) / w + (by - cy) / h;
      if (ka < kMin && kb < kMin) return;
      let t0 = 0, t1 = 1;
      if (ka < kMin) t0 = (kMin - ka) / (kb - ka);
      if (kb < kMin) t1 = (kMin - ka) / (kb - ka);
      ctx.moveTo(ax + (bx - ax) * t0, ay + (by - ay) * t0);
      ctx.lineTo(ax + (bx - ax) * t1, ay + (by - ay) * t1);
    };
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(52,34,20,0.105)';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    for (let k = 0.2; k < 1.05; k += dk) {
      // line (x-cx)/w + (y-cy)/h = k, spanned across the bbox
      seg(x0 - w * 0.1, cy + h * (k - (x0 - w * 0.1 - cx) / w),
        x1 + w * 0.1, cy + h * (k - (x1 + w * 0.1 - cx) / w), 0.16);
    }
    for (let mm = -1; mm < 1.05; mm += dk) {
      // cross lines (x-cx)/w - (y-cy)/h = mm, deepest corner only
      seg(x0 - w * 0.1, cy - h * (mm - (x0 - w * 0.1 - cx) / w),
        x1 + w * 0.1, cy - h * (mm - (x1 + w * 0.1 - cx) / w), 0.48);
    }
    ctx.stroke();
    ctx.restore();
  }
  // Jittered rectangle perimeter (shared by rect / fillRect).
  function quad(x, y, w, h, rng, amp) {
    const corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    st.subs = []; st.cur = null;
    for (let e = 0; e < 4; e++) {
      const [ax, ay] = corners[e];
      const [bx, by] = corners[(e + 1) % 4];
      const len = Math.hypot(bx - ax, by - ay);
      const steps = clamp(Math.round(len / 28), 1, 20);
      for (let i = e === 0 ? 0 : 1; i <= steps; i++) {
        const u = i / steps;
        const px = ax + (bx - ax) * u, py = ay + (by - ay) * u;
        const env = Math.sin(Math.PI * u);
        const [gx, gy] = guard(px, py,
          px + jit(rng, amp) * (0.35 + 0.65 * env),
          py + jit(rng, amp) * (0.35 + 0.65 * env));
        addPt(gx, gy);
      }
    }
    if (st.cur) st.cur.closed = true;
  }
  function arcLike(x, y, rx, ry, rot, start, end, ccw) {
    const rng = nextRng();
    let d = end - start;
    if (ccw) { while (d > 0) d -= Math.PI * 2; if (d === 0) d = -Math.PI * 2; }
    else { while (d < 0) d += Math.PI * 2; if (d === 0) d = Math.PI * 2; }
    const full = Math.abs(Math.abs(d) - Math.PI * 2) < 0.01;
    const steps = clamp(Math.round(Math.abs(d) * Math.max(rx, ry) / 14), 6, 28);
    const amp = clamp(Math.min(rx, ry) * 0.04, 0.2, 1.5);
    const cosR = Math.cos(rot), sinR = Math.sin(rot);
    for (let i = 0; i <= steps; i++) {
      if (full && i === steps) break;
      const u = i / steps;
      const a = start + d * u;
      const lx = Math.cos(a) * rx, ly = Math.sin(a) * ry;
      let px = x + lx * cosR - ly * sinR;
      let py = y + lx * sinR + ly * cosR;
      const rl = Math.hypot(px - x, py - y) || 1;
      const off = jit(rng, amp) * (full ? 1 : 0.4 + 0.6 * Math.sin(Math.PI * u));
      px += ((px - x) / rl) * off;
      py += ((py - y) / rl) * off;
      [px, py] = guard(px, py, px, py);
      if (i === 0) {
        const last = lastPt();
        if (!last || Math.hypot(px - last[0], py - last[1]) > 2.5) newSub(px, py);
        else addPt(px, py);
      } else addPt(px, py);
    }
    if (full && st.cur) st.cur.closed = true;
  }
  function curve(pts, x, y) {
    // Sample a quadratic/cubic Bézier; interior wobbles, endpoints stay
    // exact so joins with neighbouring edges remain clean.
    const rng = nextRng();
    const start = lastPt() || pts[0];
    const all = [start, ...pts, [x, y]];
    let len = 0;
    for (let i = 1; i < all.length; i++) len += Math.hypot(all[i][0] - all[i - 1][0], all[i][1] - all[i - 1][1]);
    const steps = clamp(Math.round(len / 18), 4, 14);
    const amp = clamp(len * 0.02, 0.3, 1.25);
    for (let i = 1; i <= steps; i++) {
      const u = i / steps, v = 1 - u;
      let px, py;
      if (pts.length === 1) {
        px = v * v * start[0] + 2 * v * u * pts[0][0] + u * u * x;
        py = v * v * start[1] + 2 * v * u * pts[0][1] + u * u * y;
      } else {
        px = v * v * v * start[0] + 3 * v * v * u * pts[0][0] + 3 * v * u * u * pts[1][0] + u * u * u * x;
        py = v * v * v * start[1] + 3 * v * v * u * pts[0][1] + 3 * v * u * u * pts[1][1] + u * u * u * y;
      }
      if (i < steps) {
        const env = Math.sin(Math.PI * u);
        px += jit(rng, amp) * env;
        py += jit(rng, amp) * env;
        [px, py] = guard(px, py, px, py);
      }
      addPt(px, py);
    }
  }

  const api = {
    // Re-seed for an independent phase (pattern overlay, ambience…)
    // so its wobble never depends on how many calls came before it.
    reseed(key) {
      st.seed = hashStr(key); st.n = 0; st.subs = []; st.cur = null;
      const r = rngFrom(st.seed ^ 0x51AB);
      st.wobble = 0.78 + r() * 0.62; st.dry = r(); st.bleed = 0.6 + r() * 1.1;
    },
    beginPath() { st.subs = []; st.cur = null; },
    moveTo(x, y) { newSub(x, y); },
    lineTo(x, y) {
      const rng = nextRng();
      const start = lastPt();
      if (!start) { newSub(x, y); return; }
      const dx = x - start[0], dy = y - start[1];
      const len = Math.hypot(dx, dy);
      if (len < 2) { addPt(x, y); return; }
      const steps = clamp(Math.round(len / 26), 1, 16);
      const amp = clamp(len * 0.018, 0.35, 1.25);
      const nx = -dy / len, ny = dx / len;
      for (let i = 1; i < steps; i++) {
        const u = i / steps;
        const off = jit(rng, amp) * Math.sin(Math.PI * u);
        const px = start[0] + dx * u + nx * off;
        const py = start[1] + dy * u + ny * off;
        const [gx, gy] = guard(px, py, px, py);
        addPt(gx, gy);
      }
      const vAmp = clamp(len * 0.02, 0.3, 1.0);
      const [gx, gy] = guard(x, y, x + jit(rng, vAmp), y + jit(rng, vAmp));
      addPt(gx, gy);
    },
    closePath() { if (st.cur) st.cur.closed = true; },
    quadraticCurveTo(cpx, cpy, x, y) { curve([[cpx, cpy]], x, y); },
    bezierCurveTo(c1x, c1y, c2x, c2y, x, y) { curve([[c1x, c1y], [c2x, c2y]], x, y); },
    arc(x, y, r, start, end, ccw) { arcLike(x, y, r, r, 0, start, end, ccw); },
    ellipse(x, y, rx, ry, rot, start, end, ccw) { arcLike(x, y, rx, ry, rot, start, end, ccw); },
    rect(x, y, w, h) {
      if (mode === 'scene' && x <= 0 && y <= 0 && x + w >= PANEL_W && y + h >= PANEL_H) {
        st.subs = []; st.cur = null;
        newSub(x, y); addPt(x + w, y); addPt(x + w, y + h); addPt(x, y + h);
        st.cur.closed = true;
        return;
      }
      quad(x, y, w, h, nextRng(), clamp(Math.min(Math.abs(w), Math.abs(h)) * 0.04, 0.25, 1.0));
    },
    roundRect(x, y, w, h, r) {
      const rng = nextRng();
      let rad = Array.isArray(r) ? r[0] : r;
      if (rad && typeof rad === 'object') rad = rad.x || 0;
      rad = clamp(rad || 0, 0, Math.min(Math.abs(w), Math.abs(h)) / 2);
      const amp = clamp(Math.min(Math.abs(w), Math.abs(h)) * 0.025, 0.3, 1.1);
      st.subs = []; st.cur = null;
      // walk the perimeter: edge, corner arc, edge, corner arc…
      const corners = [
        [x + w - rad, y + rad, -Math.PI / 2], [x + w - rad, y + h - rad, 0],
        [x + rad, y + h - rad, Math.PI / 2], [x + rad, y + rad, Math.PI],
      ];
      let px = x + rad, py = y;
      const push = (qx, qy) => {
        const [gx, gy] = guard(qx, qy, qx + jit(rng, amp), qy + jit(rng, amp));
        addPt(gx, gy);
      };
      push(px, py);
      for (const [ccx, ccy, a0] of corners) {
        const ex = ccx + Math.cos(a0) * rad, ey = ccy + Math.sin(a0) * rad;
        const edgeLen = Math.hypot(ex - px, ey - py);
        const eSteps = clamp(Math.round(edgeLen / 26), 1, 12);
        for (let i = 1; i <= eSteps; i++) {
          push(px + (ex - px) * (i / eSteps), py + (ey - py) * (i / eSteps));
        }
        const cSteps = 3;
        for (let i = 1; i <= cSteps; i++) {
          const a = a0 + (i / cSteps) * (Math.PI / 2);
          push(ccx + Math.cos(a) * rad, ccy + Math.sin(a) * rad);
        }
        px = ccx + Math.cos(a0 + Math.PI / 2) * rad;
        py = ccy + Math.sin(a0 + Math.PI / 2) * rad;
      }
      if (st.cur) st.cur.closed = true;
    },
    fillRect(x, y, w, h) {
      // Gradient washes (sky, spotlight, highlight) stay exact — a
      // wobbled edge there would only open seams.
      if (typeof ctx.fillStyle !== 'string') { ctx.fillRect(x, y, w, h); return; }
      const savedSubs = st.subs, savedCur = st.cur;
      const amp = clamp(Math.min(Math.abs(w), Math.abs(h)) * 0.04, 0.25, mode === 'scene' ? 1.6 : 1.0);
      quad(x, y, w, h, nextRng(), amp);
      replay();
      ctx.fill();
      st.subs = savedSubs; st.cur = savedCur;
    },
    fill(rule) {
      // Colour bleeding: wet pigment creeps a hair past the line before
      // the main wash lands. Object space, opaque fills only, seeded
      // direction from stroke character — identical on both panels.
      if (mode === 'object' && !rule && typeof ctx.fillStyle === 'string') {
        const m = ctx.fillStyle.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/);
        if (!(m && parseFloat(m[1]) < 0.85)) {
          const [x0, y0, x1, y1] = bbox();
          if (x1 - x0 >= 26 && y1 - y0 >= 20) {
            const ga = ctx.globalAlpha == null ? 1 : ctx.globalAlpha;
            ctx.globalAlpha = ga * 0.13;
            replay(st.bleed * 0.9, st.bleed * 0.65, -0.012);
            ctx.fill();
            ctx.globalAlpha = ga;
          }
        }
      }
      replay();
      if (rule) ctx.fill(rule); else ctx.fill();
      watercolor();
    },
    stroke() {
      const rng = nextRng();
      const w0 = ctx.lineWidth || 1;
      const width = w0 * (0.88 + rng() * 0.3); // uneven ink weight
      const sm0 = typeof ctx.strokeStyle === 'string' &&
        ctx.strokeStyle.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/);
      const inkStroke = width >= 1.5 && !(sm0 && parseFloat(sm0[1]) < 0.4);
      // Sketch underdrawing: the faint construction line the artist
      // drew first, still showing beside the inked edge.
      if (inkStroke && mode === 'object') {
        const ga = ctx.globalAlpha == null ? 1 : ctx.globalAlpha;
        ctx.globalAlpha = ga * 0.15;
        ctx.lineWidth = Math.max(0.8, width * 0.62);
        replay(jit(rng, 1.7), jit(rng, 1.7));
        ctx.stroke();
        ctx.globalAlpha = ga;
      }
      ctx.lineWidth = width;
      replay();
      ctx.stroke();
      // Dry brush: on dry-character objects the ink breaks into dashes
      // on a second pass, like a brush running out of paint.
      if (inkStroke && st.dry > 0.42 && typeof ctx.setLineDash === 'function') {
        const ga = ctx.globalAlpha == null ? 1 : ctx.globalAlpha;
        ctx.globalAlpha = ga * 0.38;
        ctx.lineWidth = width * 0.85;
        ctx.setLineDash([6 + st.dry * 7, 4 + st.dry * 5, 2, 6]);
        ctx.lineDashOffset = st.seed % 13;
        replay(jit(rng, 0.5), jit(rng, 0.5));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = ga;
      }
      // Sketchy second pass, faint and a hair offset — but only for
      // ink-weight strokes: hairline details (whiskers, strings, faint
      // construction lines) stay single and crisp.
      const sm = typeof ctx.strokeStyle === 'string' &&
        ctx.strokeStyle.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/);
      if (width >= 1.5 && !(sm && parseFloat(sm[1]) < 0.4)) {
        const ga = ctx.globalAlpha == null ? 1 : ctx.globalAlpha;
        ctx.globalAlpha = ga * 0.3;
        ctx.lineWidth = width * 0.8;
        replay(jit(rng, 0.85), jit(rng, 0.85));
        ctx.stroke();
        ctx.globalAlpha = ga;
      }
      ctx.lineWidth = w0;
    },
    clip(rule) {
      replay(0, 0, mode === 'object' ? 0.018 : 0);
      if (rule) ctx.clip(rule); else ctx.clip();
    },
  };
  return new Proxy(ctx, {
    get(target, prop) {
      if (prop in api) return api[prop];
      const v = target[prop];
      return typeof v === 'function' ? v.bind(target) : v;
    },
    set(target, prop, value) { target[prop] = value; return true; },
  });
}

// Static atmosphere layers are pre-rendered once into panel-sized
// canvases and blitted per frame (one drawImage each) instead of
// re-rasterising gradients / grain every frame: the watercolor wash
// under the objects (cached per scene) and the amber grade + paper
// grain + vignette over them (same for every scene). Both align to
// panel coordinates, identical on both panels, and the lens magnifies
// the paper along with the painting. Without a DOM (node tests) the
// same painters draw directly, with a cheaper grain.
function paintWash(g, sceneIndex) {
  const rng = rngFrom(hashStr(`scene:${sceneIndex}:wash`));
  for (let i = 0; i < 5; i++) {
    const x = rng() * PANEL_W, y = rng() * PANEL_H * 0.85;
    const r = 130 + rng() * 150;
    const warm = i % 2 === 0;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, warm ? 'rgba(255,214,150,0.11)' : 'rgba(90,110,160,0.08)');
    grad.addColorStop(1, warm ? 'rgba(255,214,150,0)' : 'rgba(90,110,160,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
function paintGrade(g, sceneIndex, fullGrain) {
  // amber grading wash: stronger toward the light (upper left),
  // settling into umber shade lower right; subtle enough that
  // recolour differences keep their full contrast
  const grade = g.createLinearGradient(0, 0, PANEL_W, PANEL_H);
  grade.addColorStop(0, 'rgba(255,176,92,0.08)');
  grade.addColorStop(0.55, 'rgba(255,176,92,0.03)');
  grade.addColorStop(1, 'rgba(120,64,24,0.07)');
  g.fillStyle = grade;
  g.fillRect(0, 0, PANEL_W, PANEL_H);
  // paper grain: seeded specks + fibres
  if (fullGrain) {
    const rng = rngFrom(hashStr('second-draft-paper'));
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = rng() < 0.62
        ? `rgba(74,52,30,${0.017 + rng() * 0.044})`
        : `rgba(255,248,228,${0.017 + rng() * 0.039})`;
      g.fillRect(rng() * PANEL_W, rng() * PANEL_H, rng() < 0.85 ? 1 : 2, 1);
    }
    g.strokeStyle = 'rgba(90,64,36,0.028)';
    g.lineWidth = 1;
    for (let i = 0; i < 520; i++) {
      const x = rng() * PANEL_W, y = rng() * PANEL_H, a = rng() * Math.PI;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * (4 + rng() * 7), y + Math.sin(a) * (4 + rng() * 7));
      g.stroke();
    }
  } else {
    g.fillStyle = 'rgba(60,40,20,0.05)';
    for (let i = 0; i < 110; i++) {
      const x = (i * 173 + sceneIndex * 41) % PANEL_W;
      const y = (i * 97 + sceneIndex * 67) % PANEL_H;
      g.fillRect(x, y, 2, 2);
    }
  }
  const vg = g.createRadialGradient(PANEL_W / 2, PANEL_H / 2, PANEL_H * 0.42,
    PANEL_W / 2, PANEL_H / 2, PANEL_W * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(40,24,8,0.20)');
  g.fillStyle = vg;
  g.fillRect(0, 0, PANEL_W, PANEL_H);
}
function makePanelCanvas() {
  if (typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas');
    c.width = PANEL_W; c.height = PANEL_H;
    return c;
  } catch (e) { return null; }
}
let washCache = { scene: -1, canvas: null };
function cachedWash(sceneIndex) {
  if (washCache.scene === sceneIndex) return washCache.canvas;
  const c = makePanelCanvas();
  if (c) paintWash(c.getContext('2d'), sceneIndex);
  washCache = { scene: sceneIndex, canvas: c };
  return c;
}
let overlayCanvas = null;
let overlayTried = false;
function cachedOverlay() {
  if (!overlayTried) {
    overlayTried = true;
    overlayCanvas = makePanelCanvas();
    if (overlayCanvas) paintGrade(overlayCanvas.getContext('2d'), 0, true);
  }
  return overlayCanvas;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function circle(ctx, x, y, r, fill) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
}
function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
}
function line(ctx, x1, y1, x2, y2, color, w) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.stroke();
}
function outline(ctx, w = 2.4) {
  // warm brown-black ink; the hand-drawn wrapper adds the uneven width
  // and faint offset second stroke that make it read as pen, not vector
  ctx.strokeStyle = 'rgba(43,32,24,0.58)'; ctx.lineWidth = w;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
}

// Pattern overlay (stripes / spots) clipped to the object's rough bounds.
function patternOverlay(ctx, o, s) {
  if (!o.pattern) return;
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, s * 0.52, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  if (o.pattern === 1) {
    for (let x = -s; x < s; x += s * 0.34) ctx.fillRect(x, -s, s * 0.16, s * 2);
  } else {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      circle(ctx, Math.cos(a) * s * 0.3, Math.sin(a) * s * 0.3, s * 0.09, 'rgba(255,255,255,0.65)');
    }
    circle(ctx, 0, 0, s * 0.1, 'rgba(255,255,255,0.65)');
  }
  ctx.restore();
}

const SYMBOLS = ['★', '☾', '✿', '♞'];

function drawSymbol(ctx, o, s, color = '#fff8e1') {
  ctx.fillStyle = color;
  ctx.font = `bold ${Math.round(s * 0.52)}px Georgia, serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(SYMBOLS[o.symbol % 4], 0, s * 0.03);
}

// One painter per object kind. Drawn centred on (0,0), `s` = nominal size.
const PAINTERS = {
  sun(ctx, o, s, t) {
    ctx.save(); ctx.rotate(Math.sin(t * 0.3) * 0.06);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      line(ctx, Math.cos(a) * s * 0.42, Math.sin(a) * s * 0.42,
        Math.cos(a) * s * 0.62, Math.sin(a) * s * 0.62, o.color, s * 0.13);
    }
    circle(ctx, 0, 0, s * 0.4, o.color); outline(ctx);
    circle(ctx, -s * 0.13, -s * 0.05, s * 0.05, INK);
    circle(ctx, s * 0.13, -s * 0.05, s * 0.05, INK);
    ctx.beginPath(); ctx.arc(0, s * 0.05, s * 0.18, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.strokeStyle = INK; ctx.lineWidth = s * 0.06; ctx.stroke();
    ctx.restore();
  },
  moon(ctx, o, s) {
    ctx.beginPath(); ctx.arc(0, 0, s * 0.46, 0, Math.PI * 2);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    circle(ctx, s * 0.22, -s * 0.14, s * 0.38, 'rgba(20,24,60,0.28)');
    circle(ctx, -s * 0.18, s * 0.16, s * 0.07, 'rgba(38,50,56,0.25)');
    circle(ctx, -s * 0.05, -s * 0.28, s * 0.05, 'rgba(38,50,56,0.25)');
  },
  star(ctx, o, s, t) {
    const tw = 1 + Math.sin(t * 2.6 + o.x * 0.11 + o.y) * 0.09;
    ctx.save(); ctx.scale(tw, tw);
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
      const r = i % 2 ? s * 0.24 : s * 0.52;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    poly(ctx, pts, o.color); outline(ctx);
    ctx.restore();
  },
  cloud(ctx, o, s, t) {
    ctx.save(); ctx.translate(Math.sin(t * 0.35 + o.x * 0.02) * s * 0.09, 0);
    ctx.fillStyle = o.color;
    circle(ctx, -s * 0.3, s * 0.08, s * 0.3, o.color);
    circle(ctx, 0, -s * 0.12, s * 0.4, o.color);
    circle(ctx, s * 0.34, s * 0.1, s * 0.28, o.color);
    rr(ctx, -s * 0.55, s * 0.05, s * 1.1, s * 0.34, s * 0.17); ctx.fill();
    ctx.restore();
  },
  gull(ctx, o, s, t) {
    const flap = Math.sin(t * 3 + o.x) * s * 0.12;
    ctx.beginPath();
    ctx.moveTo(-s * 0.55, flap);
    ctx.quadraticCurveTo(-s * 0.2, -s * 0.34, 0, 0);
    ctx.quadraticCurveTo(s * 0.2, -s * 0.34, s * 0.55, flap);
    ctx.strokeStyle = o.color; ctx.lineWidth = s * 0.14; ctx.lineCap = 'round'; ctx.stroke();
    circle(ctx, 0, s * 0.04, s * 0.13, o.color);
  },
  house(ctx, o, s) {
    rr(ctx, -s * 0.42, -s * 0.08, s * 0.84, s * 0.58, 3);
    ctx.fillStyle = '#fff8e1'; ctx.fill(); outline(ctx);
    poly(ctx, [[-s * 0.54, -s * 0.06], [0, -s * 0.58], [s * 0.54, -s * 0.06]], o.color); outline(ctx);
    rr(ctx, -s * 0.13, s * 0.14, s * 0.26, s * 0.36, 3);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx, 2);
    circle(ctx, s * 0.05, s * 0.32, s * 0.035, '#fff');
    rr(ctx, -s * 0.36, s * 0.06, s * 0.2, s * 0.2, 2);
    ctx.fillStyle = '#ffe082'; ctx.fill(); outline(ctx, 2);
    rr(ctx, s * 0.17, s * 0.06, s * 0.2, s * 0.2, 2);
    ctx.fillStyle = '#ffe082'; ctx.fill(); outline(ctx, 2);
    rr(ctx, s * 0.24, -s * 0.52, s * 0.16, s * 0.3, 2);
    ctx.fillStyle = '#8d6e63'; ctx.fill();
  },
  lighthouse(ctx, o, s, t) {
    poly(ctx, [[-s * 0.3, s * 0.55], [-s * 0.2, -s * 0.34], [s * 0.2, -s * 0.34], [s * 0.3, s * 0.55]], '#fff8e1');
    outline(ctx);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-s * 0.3, s * 0.55); ctx.lineTo(-s * 0.2, -s * 0.34);
    ctx.lineTo(s * 0.2, -s * 0.34); ctx.lineTo(s * 0.3, s * 0.55); ctx.closePath(); ctx.clip();
    ctx.fillStyle = o.color;
    ctx.fillRect(-s * 0.32, -s * 0.1, s * 0.64, s * 0.24);
    ctx.fillRect(-s * 0.32, s * 0.3, s * 0.64, s * 0.25);
    ctx.restore();
    const glow = 0.5 + Math.sin(t * 2) * 0.18;
    poly(ctx, [[s * 0.14, -s * 0.44], [s * 1.15, -s * 0.62], [s * 1.15, -s * 0.2]],
      `rgba(255,224,130,${glow * 0.55})`);
    rr(ctx, -s * 0.2, -s * 0.58, s * 0.4, s * 0.26, 3);
    ctx.fillStyle = '#37474f'; ctx.fill(); outline(ctx, 2);
    circle(ctx, 0, -s * 0.45, s * 0.11, '#ffe082');
    poly(ctx, [[-s * 0.28, -s * 0.58], [0, -s * 0.82], [s * 0.28, -s * 0.58]], o.color); outline(ctx, 2);
  },
  boat(ctx, o, s, t) {
    const bob = Math.sin(t * 1.6 + o.x * 0.05) * s * 0.03;
    ctx.save(); ctx.translate(0, bob);
    line(ctx, 0, s * 0.16, 0, -s * 0.62, '#6d4c41', s * 0.07);
    poly(ctx, [[s * 0.05, -s * 0.6], [s * 0.05, s * 0.08], [s * 0.48, s * 0.08]], '#ffffff'); outline(ctx, 2);
    poly(ctx, [[-s * 0.05, -s * 0.5], [-s * 0.05, s * 0.08], [-s * 0.38, s * 0.08]], o.color); outline(ctx, 2);
    poly(ctx, [[-s * 0.58, s * 0.14], [s * 0.58, s * 0.14], [s * 0.4, s * 0.46], [-s * 0.4, s * 0.46]], o.color);
    outline(ctx);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(-s * 0.52, s * 0.2, s * 1.04, s * 0.08);
    ctx.restore();
  },
  lamp(ctx, o, s, t) {
    line(ctx, 0, s * 0.55, 0, -s * 0.28, '#37474f', s * 0.1);
    const glow = 0.35 + Math.sin(t * 2.4 + o.x) * 0.1;
    circle(ctx, 0, -s * 0.38, s * 0.34, `rgba(255,224,130,${glow})`);
    circle(ctx, 0, -s * 0.38, s * 0.2, o.color); outline(ctx, 2);
    poly(ctx, [[-s * 0.26, -s * 0.52], [0, -s * 0.74], [s * 0.26, -s * 0.52]], '#37474f');
    rr(ctx, -s * 0.2, s * 0.5, s * 0.4, s * 0.1, 3);
    ctx.fillStyle = '#37474f'; ctx.fill();
  },
  tree(ctx, o, s, t) {
    ctx.save(); ctx.rotate(Math.sin(t * 1.1 + o.x * 0.05) * 0.018);
    rr(ctx, -s * 0.08, s * 0.1, s * 0.16, s * 0.46, 3);
    ctx.fillStyle = '#6d4c41'; ctx.fill(); outline(ctx, 2);
    circle(ctx, 0, -s * 0.28, s * 0.42, o.color); outline(ctx);
    circle(ctx, -s * 0.34, s * 0.02, s * 0.3, o.color); outline(ctx, 2);
    circle(ctx, s * 0.34, s * 0.02, s * 0.3, o.color); outline(ctx, 2);
    for (const [dx, dy] of [[-0.2, -0.4], [0.22, -0.2], [0, -0.05], [-0.38, 0.05], [0.4, 0.08]]) {
      circle(ctx, dx * s, dy * s, s * 0.07, '#ef476f');
    }
    ctx.restore();
  },
  barrel(ctx, o, s) {
    rr(ctx, -s * 0.36, -s * 0.48, s * 0.72, s * 0.96, s * 0.18);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    ctx.fillStyle = 'rgba(38,50,56,0.45)';
    ctx.fillRect(-s * 0.37, -s * 0.3, s * 0.74, s * 0.1);
    ctx.fillRect(-s * 0.37, s * 0.2, s * 0.74, s * 0.1);
    line(ctx, 0, -s * 0.48, 0, s * 0.48, 'rgba(38,50,56,0.3)', s * 0.05);
  },
  crate(ctx, o, s) {
    rr(ctx, -s * 0.46, -s * 0.42, s * 0.92, s * 0.84, 4);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    line(ctx, -s * 0.46, -s * 0.42, s * 0.46, s * 0.42, 'rgba(38,50,56,0.4)', s * 0.08);
    line(ctx, s * 0.46, -s * 0.42, -s * 0.46, s * 0.42, 'rgba(38,50,56,0.4)', s * 0.08);
    rr(ctx, -s * 0.46, -s * 0.42, s * 0.92, s * 0.84, 4); outline(ctx, 2);
  },
  cat(ctx, o, s, t) {
    const wag = Math.sin(t * 2.6 + o.x) * 0.25;
    ctx.save(); ctx.rotate(wag * 0.2);
    ctx.beginPath(); ctx.arc(s * 0.42, s * 0.3, s * 0.3, Math.PI * 0.9, Math.PI * 1.9);
    ctx.strokeStyle = o.color; ctx.lineWidth = s * 0.13; ctx.lineCap = 'round'; ctx.stroke();
    ctx.restore();
    ctx.beginPath(); ctx.ellipse(0, s * 0.24, s * 0.4, s * 0.3, 0, 0, Math.PI * 2);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    circle(ctx, -s * 0.08, -s * 0.22, s * 0.3, o.color); outline(ctx);
    poly(ctx, [[-s * 0.34, -s * 0.4], [-s * 0.3, -s * 0.68], [-s * 0.1, -s * 0.48]], o.color); outline(ctx, 2);
    poly(ctx, [[s * 0.02, -s * 0.5], [s * 0.18, -s * 0.7], [s * 0.24, -s * 0.38]], o.color); outline(ctx, 2);
    circle(ctx, -s * 0.18, -s * 0.24, s * 0.045, INK);
    circle(ctx, s * 0.04, -s * 0.24, s * 0.045, INK);
    poly(ctx, [[-s * 0.11, -s * 0.14], [-s * 0.03, -s * 0.14], [-s * 0.07, -s * 0.07]], '#ef476f');
    line(ctx, -s * 0.3, -s * 0.1, -s * 0.48, -s * 0.14, INK, s * 0.03);
    line(ctx, s * 0.16, -s * 0.1, s * 0.34, -s * 0.14, INK, s * 0.03);
  },
  sign(ctx, o, s) {
    line(ctx, 0, s * 0.55, 0, s * 0.1, '#6d4c41', s * 0.11);
    rr(ctx, -s * 0.52, -s * 0.52, s * 1.04, s * 0.68, s * 0.12);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    ctx.save(); ctx.translate(0, -s * 0.18); drawSymbol(ctx, o, s, '#263238'); ctx.restore();
  },
  flag(ctx, o, s, t) {
    line(ctx, -s * 0.3, s * 0.55, -s * 0.3, -s * 0.55, '#6d4c41', s * 0.09);
    const wave = Math.sin(t * 4 + o.x) * s * 0.06;
    ctx.beginPath();
    ctx.moveTo(-s * 0.3, -s * 0.55);
    ctx.quadraticCurveTo(s * 0.1, -s * 0.62 + wave, s * 0.55, -s * 0.4 + wave);
    ctx.quadraticCurveTo(s * 0.1, -s * 0.22, -s * 0.3, -s * 0.18);
    ctx.closePath(); ctx.fillStyle = o.color; ctx.fill(); outline(ctx, 2);
  },
  umbrella(ctx, o, s) {
    ctx.beginPath(); ctx.arc(0, s * 0.05, s * 0.55, Math.PI, 0); ctx.closePath();
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.moveTo(0, -s * 0.5);
    ctx.quadraticCurveTo(s * 0.2, 0, s * 0.3, s * 0.05);
    ctx.lineTo(s * 0.12, s * 0.05);
    ctx.quadraticCurveTo(s * 0.05, -s * 0.2, 0, -s * 0.5); ctx.fill();
    line(ctx, 0, s * 0.05, 0, s * 0.42, '#37474f', s * 0.08);
    ctx.beginPath(); ctx.arc(s * 0.11, s * 0.42, s * 0.11, Math.PI, 0, true);
    ctx.strokeStyle = '#37474f'; ctx.lineWidth = s * 0.08; ctx.stroke();
  },
  teapot(ctx, o, s) {
    ctx.beginPath(); ctx.ellipse(0, s * 0.12, s * 0.42, s * 0.34, 0, 0, Math.PI * 2);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    poly(ctx, [[-s * 0.38, 0], [-s * 0.66, -s * 0.24], [-s * 0.3, s * 0.24]], o.color); outline(ctx, 2);
    ctx.beginPath(); ctx.arc(s * 0.46, s * 0.1, s * 0.2, -Math.PI * 0.55, Math.PI * 0.55);
    ctx.strokeStyle = o.color; ctx.lineWidth = s * 0.11; ctx.stroke();
    rr(ctx, -s * 0.2, -s * 0.3, s * 0.4, s * 0.12, s * 0.06);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx, 2);
    circle(ctx, 0, -s * 0.36, s * 0.09, '#37474f');
  },
  key(ctx, o, s) {
    circle(ctx, -s * 0.28, 0, s * 0.26, 'rgba(0,0,0,0)');
    ctx.beginPath(); ctx.arc(-s * 0.28, 0, s * 0.26, 0, Math.PI * 2);
    ctx.strokeStyle = o.color; ctx.lineWidth = s * 0.15; ctx.stroke();
    line(ctx, -s * 0.04, 0, s * 0.55, 0, o.color, s * 0.15);
    line(ctx, s * 0.34, 0, s * 0.34, s * 0.26, o.color, s * 0.13);
    line(ctx, s * 0.54, 0, s * 0.54, s * 0.34, o.color, s * 0.13);
  },
  hat(ctx, o, s) {
    ctx.beginPath(); ctx.ellipse(0, s * 0.3, s * 0.58, s * 0.16, 0, 0, Math.PI * 2);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    rr(ctx, -s * 0.32, -s * 0.42, s * 0.64, s * 0.72, s * 0.1);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    ctx.fillStyle = 'rgba(38,50,56,0.75)';
    ctx.fillRect(-s * 0.32, s * 0.1, s * 0.64, s * 0.16);
    circle(ctx, s * 0.32, s * 0.02, s * 0.11, '#ef476f');
  },
  flower(ctx, o, s, t) {
    ctx.save(); ctx.rotate(Math.sin(t * 1.7 + o.x * 0.07) * 0.045);
    line(ctx, 0, s * 0.55, 0, s * 0.05, '#2d6a4f', s * 0.09);
    ctx.beginPath(); ctx.ellipse(-s * 0.18, s * 0.3, s * 0.18, s * 0.09, -0.6, 0, Math.PI * 2);
    ctx.fillStyle = '#40916c'; ctx.fill();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      circle(ctx, Math.cos(a) * s * 0.26, -s * 0.22 + Math.sin(a) * s * 0.26, s * 0.2, o.color);
      outline(ctx, 1.6);
    }
    circle(ctx, 0, -s * 0.22, s * 0.17, '#ffd166'); outline(ctx, 2);
    ctx.restore();
  },
  mushroom(ctx, o, s) {
    rr(ctx, -s * 0.18, -s * 0.02, s * 0.36, s * 0.52, s * 0.12);
    ctx.fillStyle = '#fff3e0'; ctx.fill(); outline(ctx, 2);
    ctx.beginPath(); ctx.arc(0, 0, s * 0.55, Math.PI, 0); ctx.closePath();
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    circle(ctx, -s * 0.26, -s * 0.26, s * 0.1, '#ffffff');
    circle(ctx, s * 0.14, -s * 0.38, s * 0.08, '#ffffff');
    circle(ctx, s * 0.34, -s * 0.14, s * 0.07, '#ffffff');
  },
  balloon(ctx, o, s, t) {
    const sway = Math.sin(t * 1.8 + o.x) * s * 0.05;
    ctx.save(); ctx.translate(sway, 0);
    ctx.beginPath(); ctx.ellipse(0, -s * 0.22, s * 0.36, s * 0.44, 0, 0, Math.PI * 2);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    ctx.beginPath(); ctx.ellipse(-s * 0.14, -s * 0.38, s * 0.1, s * 0.18, -0.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill();
    poly(ctx, [[-s * 0.08, s * 0.22], [s * 0.08, s * 0.22], [0, s * 0.34]], o.color);
    ctx.beginPath(); ctx.moveTo(0, s * 0.34);
    ctx.quadraticCurveTo(s * 0.16, s * 0.5, 0, s * 0.68);
    ctx.strokeStyle = INK; ctx.lineWidth = s * 0.04; ctx.stroke();
    ctx.restore();
  },
  kite(ctx, o, s, t) {
    const sway = Math.sin(t * 2.2 + o.x) * 0.08;
    ctx.save(); ctx.rotate(sway);
    poly(ctx, [[0, -s * 0.58], [s * 0.42, 0], [0, s * 0.58], [-s * 0.42, 0]], o.color); outline(ctx);
    poly(ctx, [[0, -s * 0.58], [s * 0.42, 0], [0, 0]], 'rgba(255,255,255,0.55)');
    line(ctx, 0, -s * 0.58, 0, s * 0.58, 'rgba(38,50,56,0.4)', s * 0.04);
    ctx.beginPath(); ctx.moveTo(0, s * 0.58);
    ctx.quadraticCurveTo(s * 0.3, s * 0.8, s * 0.05, s * 1.0);
    ctx.strokeStyle = INK; ctx.lineWidth = s * 0.04; ctx.stroke();
    ctx.restore();
  },
  bottle(ctx, o, s) {
    rr(ctx, -s * 0.3, -s * 0.08, s * 0.6, s * 0.62, s * 0.14);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    poly(ctx, [[-s * 0.3, -s * 0.06], [-s * 0.13, -s * 0.34], [s * 0.13, -s * 0.34], [s * 0.3, -s * 0.06]], o.color);
    outline(ctx, 2);
    rr(ctx, -s * 0.13, -s * 0.56, s * 0.26, s * 0.24, 3);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx, 2);
    rr(ctx, -s * 0.15, -s * 0.66, s * 0.3, s * 0.12, 3);
    ctx.fillStyle = '#8d6e63'; ctx.fill(); outline(ctx, 2);
    rr(ctx, -s * 0.22, s * 0.08, s * 0.44, s * 0.34, 3);
    ctx.fillStyle = '#fff8e1'; ctx.fill();
    ctx.save(); ctx.translate(0, s * 0.25); drawSymbol(ctx, o, s * 0.62, INK); ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillRect(-s * 0.24, -s * 0.02, s * 0.1, s * 0.5);
  },
  jar(ctx, o, s) {
    rr(ctx, -s * 0.38, -s * 0.34, s * 0.76, s * 0.86, s * 0.18);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    rr(ctx, -s * 0.42, -s * 0.52, s * 0.84, s * 0.2, s * 0.08);
    ctx.fillStyle = '#6d4c41'; ctx.fill(); outline(ctx, 2);
    circle(ctx, -s * 0.16, s * 0.18, s * 0.13, 'rgba(255,255,255,0.55)');
    circle(ctx, s * 0.16, s * 0.3, s * 0.11, 'rgba(255,255,255,0.55)');
    circle(ctx, s * 0.05, -s * 0.05, s * 0.1, 'rgba(255,255,255,0.55)');
    ctx.save(); ctx.translate(0, s * 0.12); drawSymbol(ctx, o, s * 0.5, 'rgba(255,248,225,0.9)'); ctx.restore();
  },
  plant(ctx, o, s) {
    poly(ctx, [[-s * 0.34, s * 0.12], [s * 0.34, s * 0.12], [s * 0.26, s * 0.56], [-s * 0.26, s * 0.56]], '#bc6c25');
    outline(ctx);
    rr(ctx, -s * 0.4, s * 0.02, s * 0.8, s * 0.14, 3);
    ctx.fillStyle = '#9c6644'; ctx.fill(); outline(ctx, 2);
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i - 3) * 0.42;
      const len = s * (0.52 - Math.abs(i - 3) * 0.06);
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * len * 0.62, s * 0.02 + Math.sin(a) * len * 0.62,
        len * 0.42, s * 0.13, a, 0, Math.PI * 2);
      ctx.fillStyle = o.color; ctx.fill(); outline(ctx, 1.6);
    }
  },
  candle(ctx, o, s, t) {
    rr(ctx, -s * 0.2, -s * 0.14, s * 0.4, s * 0.68, s * 0.08);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(-s * 0.2, -s * 0.14, s * 0.12, s * 0.68);
    const flick = Math.sin(t * 9 + o.x) * s * 0.03;
    circle(ctx, flick, -s * 0.34, s * 0.3, 'rgba(255,183,3,0.3)');
    ctx.beginPath();
    ctx.ellipse(flick, -s * 0.34, s * 0.13, s * 0.24, flick * 0.4, 0, Math.PI * 2);
    ctx.fillStyle = '#ffb703'; ctx.fill();
    ctx.beginPath();
    ctx.ellipse(flick, -s * 0.28, s * 0.06, s * 0.12, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3b0'; ctx.fill();
    rr(ctx, -s * 0.34, s * 0.52, s * 0.68, s * 0.1, 3);
    ctx.fillStyle = '#6d4c41'; ctx.fill();
  },
  book(ctx, o, s) {
    rr(ctx, -s * 0.36, -s * 0.52, s * 0.72, s * 1.04, s * 0.08);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    ctx.fillStyle = '#fff8e1';
    ctx.fillRect(s * 0.2, -s * 0.46, s * 0.12, s * 0.92);
    ctx.fillStyle = 'rgba(255,248,225,0.85)';
    ctx.fillRect(-s * 0.36, -s * 0.36, s * 0.72, s * 0.09);
    ctx.fillRect(-s * 0.36, s * 0.28, s * 0.72, s * 0.09);
    ctx.save(); ctx.translate(-s * 0.04, -s * 0.02); drawSymbol(ctx, o, s * 0.72); ctx.restore();
  },
  cup(ctx, o, s) {
    poly(ctx, [[-s * 0.4, -s * 0.3], [s * 0.4, -s * 0.3], [s * 0.3, s * 0.42], [-s * 0.3, s * 0.42]], o.color);
    outline(ctx);
    ctx.beginPath(); ctx.ellipse(0, -s * 0.3, s * 0.4, s * 0.11, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#6f4e37'; ctx.fill(); outline(ctx, 2);
    ctx.beginPath(); ctx.arc(s * 0.48, s * 0.02, s * 0.2, -Math.PI * 0.55, Math.PI * 0.55);
    ctx.strokeStyle = o.color; ctx.lineWidth = s * 0.1; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, s * 0.52, s * 0.5, s * 0.1, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill(); outline(ctx, 2);
  },
  owl(ctx, o, s, t) {
    ctx.beginPath(); ctx.ellipse(0, s * 0.08, s * 0.42, s * 0.52, 0, 0, Math.PI * 2);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    poly(ctx, [[-s * 0.36, -s * 0.34], [-s * 0.42, -s * 0.62], [-s * 0.12, -s * 0.44]], o.color); outline(ctx, 2);
    poly(ctx, [[s * 0.36, -s * 0.34], [s * 0.42, -s * 0.62], [s * 0.12, -s * 0.44]], o.color); outline(ctx, 2);
    const blink = (Math.sin(t * 0.9 + o.x) > 0.96) ? 0.15 : 1;
    for (const dx of [-0.18, 0.18]) {
      circle(ctx, dx * s, -s * 0.18, s * 0.17, '#fff8e1'); outline(ctx, 2);
      ctx.beginPath(); ctx.ellipse(dx * s, -s * 0.18, s * 0.08, s * 0.08 * blink, 0, 0, Math.PI * 2);
      ctx.fillStyle = INK; ctx.fill();
    }
    poly(ctx, [[-s * 0.08, -s * 0.02], [s * 0.08, -s * 0.02], [0, s * 0.1]], '#ffb703');
    ctx.beginPath(); ctx.ellipse(0, s * 0.3, s * 0.26, s * 0.28, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,248,225,0.75)'; ctx.fill();
  },
  stall(ctx, o, s) {
    rr(ctx, -s * 0.46, -s * 0.05, s * 0.92, s * 0.6, 4);
    ctx.fillStyle = '#a98467'; ctx.fill(); outline(ctx);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#fff8e1' : o.color;
      const x = -s * 0.58 + i * s * 0.232;
      poly(ctx, [[x, -s * 0.08], [x + s * 0.06, -s * 0.48], [x + s * 0.29, -s * 0.48], [x + s * 0.232, -s * 0.08]],
        ctx.fillStyle);
    }
    outline(ctx, 2);
    for (let i = 0; i < 4; i++) {
      circle(ctx, -s * 0.3 + i * s * 0.2, s * 0.16, s * 0.09, ['#ef476f', '#ffd166', '#06d6a0', '#f78c6b'][i]);
    }
    rr(ctx, -s * 0.5, s * 0.3, s * 1.0, s * 0.12, 3);
    ctx.fillStyle = '#6d4c41'; ctx.fill();
  },
  clock(ctx, o, s) {
    circle(ctx, 0, 0, s * 0.52, o.color); outline(ctx, 3);
    circle(ctx, 0, 0, s * 0.42, '#fff8e1');
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      circle(ctx, Math.cos(a) * s * 0.34, Math.sin(a) * s * 0.34, s * 0.028, INK);
    }
    const hourA = -Math.PI / 2 + ((o.symbol % 4) * 3) * (Math.PI / 6);
    const minA = -Math.PI / 2 + ((o.symbol % 4) * 15) * (Math.PI / 30);
    line(ctx, 0, 0, Math.cos(hourA) * s * 0.24, Math.sin(hourA) * s * 0.24, INK, s * 0.07);
    line(ctx, 0, 0, Math.cos(minA) * s * 0.36, Math.sin(minA) * s * 0.36, INK, s * 0.05);
    circle(ctx, 0, 0, s * 0.05, '#d00000');
  },
  butterfly(ctx, o, s, t) {
    const flap = 0.55 + Math.abs(Math.sin(t * 6 + o.x)) * 0.45;
    for (const dir of [-1, 1]) {
      ctx.save(); ctx.scale(dir * flap, 1);
      ctx.beginPath(); ctx.ellipse(s * 0.3, -s * 0.2, s * 0.32, s * 0.24, -0.5, 0, Math.PI * 2);
      ctx.fillStyle = o.color; ctx.fill(); outline(ctx, 2);
      ctx.beginPath(); ctx.ellipse(s * 0.26, s * 0.22, s * 0.26, s * 0.2, 0.5, 0, Math.PI * 2);
      ctx.fillStyle = o.color; ctx.fill(); outline(ctx, 2);
      circle(ctx, s * 0.34, -s * 0.22, s * 0.08, '#fff');
      ctx.restore();
    }
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.09, s * 0.42, 0, 0, Math.PI * 2);
    ctx.fillStyle = INK; ctx.fill();
    line(ctx, 0, -s * 0.4, -s * 0.24, -s * 0.66, INK, s * 0.04);
    line(ctx, 0, -s * 0.4, s * 0.24, -s * 0.66, INK, s * 0.04);
  },
  bee(ctx, o, s, t) {
    const hover = Math.sin(t * 7 + o.x) * s * 0.05;
    ctx.save(); ctx.translate(0, hover);
    ctx.beginPath(); ctx.ellipse(-s * 0.1, -s * 0.34, s * 0.3, s * 0.16, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill(); outline(ctx, 1.6);
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.46, s * 0.36, 0, 0, Math.PI * 2);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    ctx.save();
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.46, s * 0.36, 0, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = INK;
    ctx.fillRect(-s * 0.16, -s * 0.4, s * 0.14, s * 0.8);
    ctx.fillRect(s * 0.14, -s * 0.4, s * 0.14, s * 0.8);
    ctx.restore();
    circle(ctx, -s * 0.34, -s * 0.08, s * 0.05, INK);
    ctx.restore();
  },
  train(ctx, o, s) {
    const w = s, h = s * 0.34;
    rr(ctx, -w * 0.5, -h * 0.7, w, h * 1.15, h * 0.22);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 6; i++) {
      rr(ctx, -w * 0.44 + i * w * 0.155, -h * 0.48, w * 0.11, h * 0.52, 4); ctx.fill(); outline(ctx, 1.6);
    }
    ctx.fillStyle = '#37474f';
    ctx.fillRect(-w * 0.5, h * 0.28, w, h * 0.17);
    for (const dx of [-0.38, -0.14, 0.14, 0.38]) {
      circle(ctx, dx * w, h * 0.62, h * 0.2, '#263238');
      circle(ctx, dx * w, h * 0.62, h * 0.09, '#90a4ae');
    }
    circle(ctx, w * 0.47, -h * 0.1, h * 0.14, '#ffe082'); outline(ctx, 2);
  },
  suitcase(ctx, o, s) {
    rr(ctx, -s * 0.52, -s * 0.3, s * 1.04, s * 0.78, s * 0.12);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    ctx.fillStyle = 'rgba(38,50,56,0.5)';
    ctx.fillRect(-s * 0.3, -s * 0.3, s * 0.11, s * 0.78);
    ctx.fillRect(s * 0.19, -s * 0.3, s * 0.11, s * 0.78);
    ctx.beginPath(); ctx.arc(0, -s * 0.3, s * 0.22, Math.PI, 0);
    ctx.strokeStyle = '#6d4c41'; ctx.lineWidth = s * 0.09; ctx.stroke();
    rr(ctx, -s * 0.1, s * 0.02, s * 0.2, s * 0.16, 3);
    ctx.fillStyle = '#ffd166'; ctx.fill(); outline(ctx, 2);
    circle(ctx, s * 0.36, s * 0.3, s * 0.09, '#fff');
  },
  fish(ctx, o, s, t) {
    const swim = Math.sin(t * 3 + o.x * 0.1) * 0.1;
    ctx.save(); ctx.rotate(swim);
    poly(ctx, [[-s * 0.34, 0], [-s * 0.68, -s * 0.34], [-s * 0.68, s * 0.34]], o.color); outline(ctx, 2);
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.48, s * 0.3, 0, 0, Math.PI * 2);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    poly(ctx, [[-s * 0.05, -s * 0.26], [s * 0.16, -s * 0.48], [s * 0.24, -s * 0.2]], o.color); outline(ctx, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath(); ctx.ellipse(s * 0.08, 0, s * 0.09, s * 0.26, 0, 0, Math.PI * 2); ctx.fill();
    circle(ctx, s * 0.3, -s * 0.08, s * 0.06, INK);
    ctx.beginPath(); ctx.arc(s * 0.42, s * 0.06, s * 0.09, 0.2, Math.PI * 0.8);
    ctx.strokeStyle = INK; ctx.lineWidth = s * 0.04; ctx.stroke();
    ctx.restore();
  },
  coral(ctx, o, s) {
    ctx.strokeStyle = o.color; ctx.lineCap = 'round';
    const branch = (x, y, ang, len, w, depth) => {
      const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
      line(ctx, x, y, x2, y2, o.color, w);
      circle(ctx, x2, y2, w * 0.62, o.color);
      if (depth <= 0) return;
      branch(x2, y2, ang - 0.55, len * 0.72, w * 0.72, depth - 1);
      branch(x2, y2, ang + 0.5, len * 0.78, w * 0.72, depth - 1);
    };
    branch(0, s * 0.52, -Math.PI / 2, s * 0.44, s * 0.17, 3);
    branch(-s * 0.3, s * 0.52, -Math.PI / 2 - 0.4, s * 0.32, s * 0.13, 2);
    branch(s * 0.3, s * 0.52, -Math.PI / 2 + 0.4, s * 0.32, s * 0.13, 2);
  },
  turtle(ctx, o, s, t) {
    const paddle = Math.sin(t * 2.4 + o.x) * 0.3;
    for (const [dx, dy, a] of [[-0.42, -0.3, -0.7], [0.42, -0.3, 0.7], [-0.42, 0.34, 0.7], [0.42, 0.34, -0.7]]) {
      ctx.save(); ctx.translate(dx * s, dy * s); ctx.rotate(a + paddle * Math.sign(dx));
      ctx.beginPath(); ctx.ellipse(s * 0.16, 0, s * 0.24, s * 0.11, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#74c69d'; ctx.fill(); outline(ctx, 2);
      ctx.restore();
    }
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.52, s * 0.42, 0, 0, Math.PI * 2);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx, 3);
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.34, s * 0.27, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,248,225,0.55)'; ctx.fill(); outline(ctx, 2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      circle(ctx, Math.cos(a) * s * 0.2, Math.sin(a) * s * 0.16, s * 0.07, 'rgba(38,50,56,0.35)');
    }
    circle(ctx, s * 0.62, -s * 0.06, s * 0.17, '#74c69d'); outline(ctx, 2);
    circle(ctx, s * 0.68, -s * 0.11, s * 0.04, INK);
  },
  shell(ctx, o, s) {
    ctx.beginPath(); ctx.arc(0, s * 0.3, s * 0.52, Math.PI, 0); ctx.closePath();
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    for (let i = -2; i <= 2; i++) {
      line(ctx, 0, s * 0.3, Math.sin(i * 0.5) * s * 0.52, s * 0.3 - Math.cos(i * 0.5) * s * 0.52,
        'rgba(38,50,56,0.35)', s * 0.05);
    }
    ctx.beginPath(); ctx.arc(0, s * 0.3, s * 0.3, Math.PI, 0);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = s * 0.07; ctx.stroke();
    rr(ctx, -s * 0.54, s * 0.26, s * 1.08, s * 0.14, s * 0.07);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx, 2);
  },
  bread(ctx, o, s) {
    ctx.beginPath(); ctx.ellipse(0, s * 0.05, s * 0.55, s * 0.38, 0, 0, Math.PI * 2);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    ctx.strokeStyle = 'rgba(255,248,225,0.85)'; ctx.lineWidth = s * 0.07; ctx.lineCap = 'round';
    for (const dx of [-0.28, 0, 0.28]) {
      ctx.beginPath();
      ctx.moveTo(dx * s - s * 0.1, -s * 0.22);
      ctx.quadraticCurveTo(dx * s, -s * 0.34, dx * s + s * 0.1, -s * 0.2);
      ctx.stroke();
    }
    ctx.beginPath(); ctx.ellipse(0, s * 0.34, s * 0.44, s * 0.12, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fill();
  },
  cake(ctx, o, s) {
    rr(ctx, -s * 0.5, s * 0.02, s * 1.0, s * 0.44, s * 0.08);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    rr(ctx, -s * 0.38, -s * 0.34, s * 0.76, s * 0.38, s * 0.08);
    ctx.fillStyle = '#fff8e1'; ctx.fill(); outline(ctx, 2);
    ctx.fillStyle = o.color;
    for (let i = 0; i < 5; i++) {
      circle(ctx, -s * 0.3 + i * s * 0.15, -s * 0.34, s * 0.075, o.color);
    }
    for (const dx of [-0.24, 0, 0.24]) {
      line(ctx, dx * s, -s * 0.4, dx * s, -s * 0.58, '#fff', s * 0.06);
      circle(ctx, dx * s, -s * 0.64, s * 0.07, '#ffb703');
    }
    circle(ctx, 0, s * 0.24, s * 0.1, '#d00000');
    ctx.beginPath(); ctx.ellipse(0, s * 0.52, s * 0.58, s * 0.09, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill(); outline(ctx, 2);
  },
  telescope(ctx, o, s) {
    ctx.save(); ctx.rotate(-0.62);
    rr(ctx, -s * 0.55, -s * 0.16, s * 1.1, s * 0.32, s * 0.1);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx, 3);
    rr(ctx, s * 0.34, -s * 0.2, s * 0.24, s * 0.4, s * 0.08);
    ctx.fillStyle = '#ffd60a'; ctx.fill(); outline(ctx, 2);
    rr(ctx, -s * 0.68, -s * 0.1, s * 0.16, s * 0.2, 3);
    ctx.fillStyle = '#37474f'; ctx.fill();
    ctx.restore();
    line(ctx, 0, s * 0.08, -s * 0.34, s * 0.62, '#6d4c41', s * 0.09);
    line(ctx, 0, s * 0.08, s * 0.34, s * 0.62, '#6d4c41', s * 0.09);
    line(ctx, 0, s * 0.08, 0, s * 0.62, '#6d4c41', s * 0.09);
    circle(ctx, 0, s * 0.08, s * 0.1, '#37474f');
  },
  planet(ctx, o, s) {
    circle(ctx, 0, 0, s * 0.4, o.color); outline(ctx, 3);
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, s * 0.4, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(-s * 0.42, -s * 0.24, s * 0.84, s * 0.14);
    ctx.fillRect(-s * 0.42, s * 0.08, s * 0.84, s * 0.12);
    circle(ctx, -s * 0.14, s * 0.24, s * 0.1, 'rgba(38,50,56,0.25)');
    ctx.restore();
    ctx.save(); ctx.rotate(-0.32);
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.68, s * 0.18, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = s * 0.11; ctx.stroke();
    ctx.restore();
  },
  rocket(ctx, o, s, t) {
    const bob = Math.sin(t * 2 + o.x) * s * 0.04;
    ctx.save(); ctx.translate(0, bob); ctx.rotate(0.5);
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.62);
    ctx.quadraticCurveTo(s * 0.34, -s * 0.2, s * 0.3, s * 0.34);
    ctx.lineTo(-s * 0.3, s * 0.34);
    ctx.quadraticCurveTo(-s * 0.34, -s * 0.2, 0, -s * 0.62);
    ctx.fillStyle = '#f1faee'; ctx.fill(); outline(ctx, 3);
    poly(ctx, [[-s * 0.3, s * 0.1], [-s * 0.56, s * 0.52], [-s * 0.28, s * 0.4]], o.color); outline(ctx, 2);
    poly(ctx, [[s * 0.3, s * 0.1], [s * 0.56, s * 0.52], [s * 0.28, s * 0.4]], o.color); outline(ctx, 2);
    circle(ctx, 0, -s * 0.14, s * 0.17, '#4cc9f0'); outline(ctx, 3);
    poly(ctx, [[-s * 0.16, s * 0.36], [0, s * 0.72], [s * 0.16, s * 0.36]], '#ffb703');
    ctx.restore();
  },
  ferris(ctx, o, s, t) {
    const R = s * 0.52;
    line(ctx, 0, 0, -s * 0.34, s * 0.62, '#37474f', s * 0.05);
    line(ctx, 0, 0, s * 0.34, s * 0.62, '#37474f', s * 0.05);
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.strokeStyle = o.color; ctx.lineWidth = s * 0.045; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, R * 0.68, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(55,71,79,0.5)'; ctx.lineWidth = s * 0.03; ctx.stroke();
    const cols = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#8338ec', '#f78c6b', '#ffbe0b', '#2ec4b6'];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + t * 0.12;
      const x = Math.cos(a) * R, y = Math.sin(a) * R;
      line(ctx, 0, 0, x, y, 'rgba(55,71,79,0.55)', s * 0.028);
      rr(ctx, x - s * 0.075, y - s * 0.02, s * 0.15, s * 0.14, s * 0.04);
      ctx.fillStyle = cols[i]; ctx.fill(); outline(ctx, 1.6);
    }
    circle(ctx, 0, 0, s * 0.07, '#ffd166'); outline(ctx, 2);
  },
  globe(ctx, o, s) {
    circle(ctx, 0, -s * 0.1, s * 0.44, o.color); outline(ctx, 3);
    ctx.save();
    ctx.beginPath(); ctx.arc(0, -s * 0.1, s * 0.44, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#80b918';
    ctx.beginPath(); ctx.ellipse(-s * 0.16, -s * 0.24, s * 0.2, s * 0.13, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(s * 0.2, s * 0.08, s * 0.17, s * 0.22, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-s * 0.24, s * 0.2, s * 0.12, s * 0.09, 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.arc(0, -s * 0.1, s * 0.5, Math.PI * 0.15, Math.PI * 0.85);
    ctx.strokeStyle = '#bc6c25'; ctx.lineWidth = s * 0.06; ctx.stroke();
    poly(ctx, [[-s * 0.2, s * 0.56], [s * 0.2, s * 0.56], [s * 0.08, s * 0.34], [-s * 0.08, s * 0.34]], '#6d4c41');
    outline(ctx, 2);
  },
  ladder(ctx, o, s) {
    ctx.save(); ctx.rotate(0.16);
    line(ctx, -s * 0.24, -s * 0.58, -s * 0.24, s * 0.58, o.color, s * 0.11);
    line(ctx, s * 0.24, -s * 0.58, s * 0.24, s * 0.58, o.color, s * 0.11);
    for (let i = 0; i < 6; i++) {
      const y = -s * 0.46 + i * s * 0.19;
      line(ctx, -s * 0.24, y, s * 0.24, y, o.color, s * 0.08);
    }
    ctx.restore();
  },
  birdhouse(ctx, o, s) {
    line(ctx, 0, s * 0.58, 0, s * 0.2, '#6d4c41', s * 0.1);
    rr(ctx, -s * 0.36, -s * 0.24, s * 0.72, s * 0.52, s * 0.08);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx);
    poly(ctx, [[-s * 0.48, -s * 0.22], [0, -s * 0.6], [s * 0.48, -s * 0.22]], '#6d4c41'); outline(ctx, 2);
    circle(ctx, 0, -s * 0.02, s * 0.15, '#263238');
    line(ctx, -s * 0.18, s * 0.16, s * 0.18, s * 0.16, '#6d4c41', s * 0.07);
    circle(ctx, s * 0.1, -s * 0.3, s * 0.09, '#ef476f');
  },
  robot(ctx, o, s, t) {
    const bob = Math.sin(t * 2.6 + o.x) * s * 0.02;
    ctx.save(); ctx.translate(0, bob);
    line(ctx, 0, -s * 0.52, 0, -s * 0.72, '#37474f', s * 0.06);
    circle(ctx, 0, -s * 0.76, s * 0.09, '#ef476f'); outline(ctx, 2);
    rr(ctx, -s * 0.36, -s * 0.52, s * 0.72, s * 0.52, s * 0.14);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx, 3);
    circle(ctx, -s * 0.16, -s * 0.3, s * 0.1, '#fff'); outline(ctx, 2);
    circle(ctx, s * 0.16, -s * 0.3, s * 0.1, '#fff'); outline(ctx, 2);
    circle(ctx, -s * 0.16, -s * 0.3, s * 0.045, INK);
    circle(ctx, s * 0.16, -s * 0.3, s * 0.045, INK);
    rr(ctx, -s * 0.16, -s * 0.12, s * 0.32, s * 0.09, s * 0.045);
    ctx.fillStyle = INK; ctx.fill();
    rr(ctx, -s * 0.3, s * 0.04, s * 0.6, s * 0.42, s * 0.1);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx, 3);
    circle(ctx, 0, s * 0.24, s * 0.12, '#ffd166'); outline(ctx, 2);
    line(ctx, -s * 0.3, s * 0.12, -s * 0.52, s * 0.36, o.color, s * 0.13);
    line(ctx, s * 0.3, s * 0.12, s * 0.52, s * 0.36, o.color, s * 0.13);
    rr(ctx, -s * 0.26, s * 0.46, s * 0.2, s * 0.16, 3);
    ctx.fillStyle = '#37474f'; ctx.fill();
    rr(ctx, s * 0.06, s * 0.46, s * 0.2, s * 0.16, 3);
    ctx.fillStyle = '#37474f'; ctx.fill();
    ctx.restore();
  },
  block(ctx, o, s) {
    rr(ctx, -s * 0.46, -s * 0.46, s * 0.92, s * 0.92, s * 0.12);
    ctx.fillStyle = o.color; ctx.fill(); outline(ctx, 3);
    rr(ctx, -s * 0.34, -s * 0.34, s * 0.68, s * 0.68, s * 0.08);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = s * 0.06; ctx.stroke();
    drawSymbol(ctx, o, s * 0.95);
  },
  gear(ctx, o, s, t) {
    ctx.save(); ctx.rotate(t * 0.25 + o.x * 0.01);
    ctx.fillStyle = o.color;
    for (let i = 0; i < 8; i++) {
      ctx.save(); ctx.rotate((i / 8) * Math.PI * 2);
      rr(ctx, -s * 0.11, -s * 0.56, s * 0.22, s * 0.26, s * 0.05); ctx.fill();
      ctx.restore();
    }
    circle(ctx, 0, 0, s * 0.42, o.color); outline(ctx, 3);
    circle(ctx, 0, 0, s * 0.18, 'rgba(255,248,225,0.92)'); outline(ctx, 2);
    ctx.restore();
  },
  windmill(ctx, o, s, t) {
    poly(ctx, [[-s*0.28,s*0.62],[-s*0.16,-s*0.28],[s*0.16,-s*0.28],[s*0.28,s*0.62]], '#fff3e0'); outline(ctx,3);
    ctx.fillStyle=o.color; ctx.fillRect(-s*0.22,s*0.05,s*0.44,s*0.16);
    rr(ctx,-s*0.11,s*0.34,s*0.22,s*0.28,4); ctx.fillStyle=o.color; ctx.fill(); outline(ctx,2);
    circle(ctx,0,-s*0.05,s*0.1,'#ffe082'); outline(ctx,2);
    ctx.save(); ctx.translate(0,-s*0.38); ctx.rotate(t*0.35+o.x*0.01);
    for(let i=0;i<4;i++){ctx.save();ctx.rotate(i*Math.PI/2);
      poly(ctx,[[-s*0.05,0],[s*0.16,-s*0.52],[s*0.3,-s*0.46],[s*0.07,0]], i%2?'#fff8e1':o.color); outline(ctx,2); ctx.restore();}
    ctx.restore(); circle(ctx,0,-s*0.38,s*0.09,'#37474f');
  },
  scarecrow(ctx,o,s,t){
    line(ctx,0,s*0.62,0,-s*0.2,'#6d4c41',s*0.09);
    line(ctx,-s*0.48,-s*0.05,s*0.48,-s*0.18,'#6d4c41',s*0.08);
    poly(ctx,[[-s*0.3,s*0.38],[0,-s*0.28],[s*0.3,s*0.38]],o.color); outline(ctx,2);
    ctx.strokeStyle='#e9c46a';ctx.lineWidth=s*0.05;
    for(const dx of[-0.48,0.48])for(let i=0;i<3;i++)line(ctx,dx*s,-s*0.12,(dx+(dx<0?-0.14:0.14))*s,(0.02+i*0.09)*s,'#e9c46a',s*0.045);
    circle(ctx,0,-s*0.42,s*0.24,'#f2cc8f'); outline(ctx,2);
    ctx.beginPath();ctx.ellipse(0,-s*0.6,s*0.42,s*0.1,0,0,Math.PI*2);ctx.fillStyle='#e9c46a';ctx.fill();outline(ctx,2);
    rr(ctx,-s*0.2,-s*0.86,s*0.4,s*0.28,4);ctx.fillStyle='#e9c46a';ctx.fill();outline(ctx,2);
    circle(ctx,-s*0.09,-s*0.44,s*0.035,INK);circle(ctx,s*0.09,-s*0.44,s*0.035,INK);
    ctx.beginPath();ctx.arc(0,-s*0.36,s*0.1,0.15*Math.PI,0.85*Math.PI);ctx.strokeStyle=INK;ctx.lineWidth=s*0.04;ctx.stroke();
  },
  pumpkin(ctx,o,s){
    ctx.beginPath();ctx.ellipse(0,s*0.08,s*0.52,s*0.42,0,0,Math.PI*2);ctx.fillStyle=o.color;ctx.fill();outline(ctx,3);
    ctx.strokeStyle='rgba(38,50,56,0.35)';ctx.lineWidth=s*0.05;
    for(const dx of[-0.3,-0.15,0.15,0.3]){ctx.beginPath();ctx.ellipse(dx*s,s*0.08,s*0.16,s*0.4,0,0,Math.PI*2);ctx.stroke();}
    rr(ctx,-s*0.07,-s*0.52,s*0.14,s*0.24,4);ctx.fillStyle='#606c38';ctx.fill();outline(ctx,2);
    poly(ctx,[[-s*0.28,-s*0.02],[-s*0.1,-s*0.02],[-s*0.19,s*0.14]],INK);
    poly(ctx,[[s*0.1,-s*0.02],[s*0.28,-s*0.02],[s*0.19,s*0.14]],INK);
    ctx.beginPath();ctx.arc(0,s*0.18,s*0.24,0.15*Math.PI,0.85*Math.PI);ctx.strokeStyle=INK;ctx.lineWidth=s*0.06;ctx.stroke();
  },
  basket(ctx,o,s){
    poly(ctx,[[-s*0.5,-s*0.08],[s*0.5,-s*0.08],[s*0.38,s*0.52],[-s*0.38,s*0.52]],o.color);outline(ctx,3);
    ctx.strokeStyle='rgba(38,50,56,0.4)';ctx.lineWidth=s*0.05;
    for(const y of[0.08,0.24,0.4])line(ctx,-s*0.46,y*s,s*0.46,y*s,'rgba(38,50,56,0.4)',s*0.05);
    ctx.beginPath();ctx.arc(0,-s*0.08,s*0.42,Math.PI,0);ctx.strokeStyle=o.color;ctx.lineWidth=s*0.09;ctx.stroke();
    for(const[dx,c]of[[-0.26,'#d00000'],[0,'#e07a5f'],[0.26,'#bc4749']]){circle(ctx,dx*s,-s*0.2,s*0.17,c);outline(ctx,2);line(ctx,dx*s,-s*0.34,dx*s+s*0.06,-s*0.46,'#606c38',s*0.05);}
  },
  snowman(ctx,o,s){
    circle(ctx,0,s*0.34,s*0.42,'#ffffff');outline(ctx,3);
    circle(ctx,0,-s*0.2,s*0.3,'#ffffff');outline(ctx,3);
    line(ctx,-s*0.28,s*0.2,-s*0.62,-s*0.08,'#6d4c41',s*0.07);
    line(ctx,s*0.28,s*0.2,s*0.62,-s*0.16,'#6d4c41',s*0.07);
    circle(ctx,-s*0.11,-s*0.28,s*0.04,INK);circle(ctx,s*0.11,-s*0.28,s*0.04,INK);
    poly(ctx,[[0,-s*0.2],[s*0.42,-s*0.12],[0,-s*0.06]],'#f46036');outline(ctx,2);
    rr(ctx,-s*0.3,-s*0.66,s*0.6,s*0.14,4);ctx.fillStyle=o.color;ctx.fill();outline(ctx,2);
    rr(ctx,-s*0.2,-s*0.98,s*0.4,s*0.34,4);ctx.fillStyle=o.color;ctx.fill();outline(ctx,2);
    ctx.fillStyle='#ef476f';ctx.fillRect(-s*0.24,s*0.02,s*0.48,s*0.14);
    for(const y of[0.28,0.44,0.6])circle(ctx,0,y*s,s*0.05,INK);
  },
  pine(ctx,o,s){
    rr(ctx,-s*0.08,s*0.34,s*0.16,s*0.3,3);ctx.fillStyle='#6d4c41';ctx.fill();outline(ctx,2);
    for(let i=0;i<3;i++){const w=s*(0.56-i*0.13),y=s*(0.42-i*0.34);
      poly(ctx,[[-w,y],[0,y-s*0.52],[w,y]],o.color);outline(ctx,2);
      ctx.fillStyle='rgba(255,255,255,0.85)';
      poly(ctx,[[-w*0.55,y-s*0.28],[0,y-s*0.52],[w*0.55,y-s*0.28],[w*0.3,y-s*0.2],[0,y-s*0.3],[-w*0.3,y-s*0.2]],'rgba(255,255,255,0.85)');}
    circle(ctx,0,-s*0.82,s*0.07,'#ffd166');outline(ctx,2);
  },
  igloo(ctx,o,s){
    ctx.beginPath();ctx.arc(0,s*0.42,s*0.58,Math.PI,0);ctx.closePath();ctx.fillStyle=o.color;ctx.fill();outline(ctx,3);
    ctx.strokeStyle='rgba(0,119,182,0.45)';ctx.lineWidth=s*0.045;
    for(const r of[0.2,0.36,0.5]){ctx.beginPath();ctx.arc(0,s*0.42,s*r,Math.PI,0);ctx.stroke();}
    for(const a of[-0.9,-0.45,0,0.45,0.9])line(ctx,Math.sin(a)*s*0.2,s*0.42-Math.cos(a)*s*0.2,Math.sin(a)*s*0.56,s*0.42-Math.cos(a)*s*0.56,'rgba(0,119,182,0.45)',s*0.04);
    ctx.beginPath();ctx.arc(0,s*0.42,s*0.2,Math.PI,0);ctx.closePath();ctx.fillStyle='#264653';ctx.fill();outline(ctx,2);
  },
  sled(ctx,o,s){
    ctx.strokeStyle=o.color;ctx.lineWidth=s*0.09;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(-s*0.58,s*0.42);ctx.lineTo(s*0.42,s*0.42);ctx.quadraticCurveTo(s*0.66,s*0.42,s*0.62,s*0.12);ctx.stroke();
    for(let i=0;i<4;i++){rr(ctx,-s*0.5+i*s*0.27,-s*0.02,s*0.2,s*0.12,3);ctx.fillStyle=i%2?'#a98467':o.color;ctx.fill();outline(ctx,2);}
    line(ctx,-s*0.42,s*0.1,-s*0.42,s*0.4,'#6d4c41',s*0.07);line(ctx,s*0.3,s*0.1,s*0.3,s*0.4,'#6d4c41',s*0.07);
    rr(ctx,-s*0.52,-s*0.34,s*0.16,s*0.36,4);ctx.fillStyle=o.color;ctx.fill();outline(ctx,2);
  },
  violin(ctx,o,s){
    ctx.save();ctx.rotate(-0.5);
    ctx.beginPath();ctx.ellipse(0,s*0.18,s*0.34,s*0.42,0,0,Math.PI*2);ctx.fillStyle=o.color;ctx.fill();outline(ctx,3);
    ctx.beginPath();ctx.ellipse(0,-s*0.18,s*0.27,s*0.3,0,0,Math.PI*2);ctx.fillStyle=o.color;ctx.fill();outline(ctx,3);
    circle(ctx,0,s*0.05,s*0.12,'#370617');
    rr(ctx,-s*0.06,-s*0.92,s*0.12,s*0.55,3);ctx.fillStyle='#370617';ctx.fill();
    circle(ctx,0,-s*0.96,s*0.1,'#370617');
    line(ctx,0,-s*0.9,0,s*0.5,'rgba(255,248,225,0.8)',s*0.025);
    ctx.restore();
    line(ctx,-s*0.42,s*0.48,s*0.38,-s*0.34,'#6d4c41',s*0.04);
  },
  drum(ctx,o,s){
    ctx.beginPath();ctx.ellipse(0,-s*0.34,s*0.52,s*0.18,0,0,Math.PI*2);ctx.fillStyle='#fff8e1';ctx.fill();outline(ctx,3);
    poly(ctx,[[-s*0.52,-s*0.34],[s*0.52,-s*0.34],[s*0.46,s*0.42],[-s*0.46,s*0.42]],o.color);outline(ctx,3);
    ctx.strokeStyle='rgba(255,248,225,0.85)';ctx.lineWidth=s*0.05;
    for(let i=0;i<4;i++){line(ctx,-s*0.42+i*s*0.28,-s*0.3,-s*0.28+i*s*0.28,s*0.38,'rgba(255,248,225,0.85)',s*0.045);
      line(ctx,-s*0.28+i*s*0.28,-s*0.3,-s*0.42+i*s*0.28,s*0.38,'rgba(255,248,225,0.85)',s*0.045);}
    line(ctx,-s*0.5,-s*0.72,-s*0.08,-s*0.4,'#bc6c25',s*0.07);circle(ctx,-s*0.54,-s*0.76,s*0.09,'#bc6c25');
    line(ctx,s*0.5,-s*0.72,s*0.1,-s*0.4,'#bc6c25',s*0.07);circle(ctx,s*0.54,-s*0.76,s*0.09,'#bc6c25');
  },
  trumpet(ctx,o,s){
    ctx.save();ctx.rotate(-0.18);
    rr(ctx,-s*0.62,-s*0.09,s*0.95,s*0.18,6);ctx.fillStyle=o.color;ctx.fill();outline(ctx,2);
    poly(ctx,[[s*0.3,-s*0.12],[s*0.72,-s*0.42],[s*0.72,s*0.42],[s*0.3,s*0.12]],o.color);outline(ctx,3);
    ctx.beginPath();ctx.ellipse(s*0.72,0,s*0.1,s*0.42,0,0,Math.PI*2);ctx.fillStyle='#ffe082';ctx.fill();outline(ctx,2);
    for(const dx of[-0.3,-0.08,0.14]){rr(ctx,dx*s,-s*0.34,s*0.13,s*0.3,3);ctx.fillStyle=o.color;ctx.fill();outline(ctx,2);circle(ctx,dx*s+s*0.065,-s*0.4,s*0.08,'#fff8e1');outline(ctx,2);}
    ctx.restore();
  },
  mask(ctx,o,s){
    ctx.beginPath();ctx.ellipse(0,0,s*0.52,s*0.4,0,0,Math.PI*2);ctx.fillStyle=o.color;ctx.fill();outline(ctx,3);
    ctx.beginPath();ctx.ellipse(-s*0.2,-s*0.08,s*0.13,s*0.09,-0.3,0,Math.PI*2);ctx.fillStyle='#241a12';ctx.fill();
    ctx.beginPath();ctx.ellipse(s*0.2,-s*0.08,s*0.13,s*0.09,0.3,0,Math.PI*2);ctx.fillStyle='#241a12';ctx.fill();
    ctx.beginPath();ctx.arc(0,s*0.12,s*0.22,0.2*Math.PI,0.8*Math.PI);ctx.strokeStyle='#241a12';ctx.lineWidth=s*0.06;ctx.stroke();
    for(let i=0;i<5;i++){const a=Math.PI*(0.15+i*0.175);circle(ctx,Math.cos(a)*s*0.44,-Math.sin(a)*s*0.34,s*0.055,'#ffd60a');}
    poly(ctx,[[0,-s*0.4],[-s*0.14,-s*0.72],[s*0.05,-s*0.56],[s*0.18,-s*0.78],[s*0.16,-s*0.4]],'#9a031e');outline(ctx,2);
  },
  lantern(ctx,o,s,t){
    const glow=0.3+Math.sin(t*2.6+o.x)*0.09;
    circle(ctx,0,0,s*0.58,`rgba(255,183,3,${glow})`);
    ctx.beginPath();ctx.ellipse(0,0,s*0.4,s*0.5,0,0,Math.PI*2);ctx.fillStyle=o.color;ctx.fill();outline(ctx,3);
    ctx.strokeStyle='rgba(38,50,56,0.45)';ctx.lineWidth=s*0.04;
    for(const dx of[-0.24,0,0.24]){ctx.beginPath();ctx.ellipse(dx*s,0,s*0.14,s*0.48,0,0,Math.PI*2);ctx.stroke();}
    rr(ctx,-s*0.2,-s*0.62,s*0.4,s*0.14,3);ctx.fillStyle='#6d4c41';ctx.fill();outline(ctx,2);
    rr(ctx,-s*0.2,s*0.48,s*0.4,s*0.14,3);ctx.fillStyle='#6d4c41';ctx.fill();outline(ctx,2);
    line(ctx,0,s*0.62,0,s*0.82,'#d00000',s*0.06);circle(ctx,0,s*0.86,s*0.07,'#d00000');
  },
  camel(ctx,o,s,t){
    const bob=Math.sin(t*1.8+o.x*0.02)*s*0.012;
    ctx.save();ctx.translate(0,bob);
    for(const dx of[-0.36,-0.18,0.2,0.38]){
      line(ctx,dx*s,s*0.16,dx*s,s*0.58,'#9c6644',s*0.085);
      line(ctx,dx*s,s*0.58,(dx+0.09)*s,s*0.58,'#6d4c41',s*0.07);}
    ctx.beginPath();ctx.ellipse(-s*0.05,0,s*0.5,s*0.27,0,0,Math.PI*2);
    ctx.fillStyle=o.color;ctx.fill();outline(ctx,3);
    ctx.beginPath();ctx.arc(-s*0.2,-s*0.26,s*0.2,Math.PI,0);ctx.fillStyle=o.color;ctx.fill();outline(ctx,2);
    ctx.beginPath();ctx.arc(s*0.12,-s*0.26,s*0.18,Math.PI,0);ctx.fillStyle=o.color;ctx.fill();outline(ctx,2);
    rr(ctx,-s*0.18,-s*0.5,s*0.34,s*0.22,5);ctx.fillStyle='#d00000';ctx.fill();outline(ctx,2);
    ctx.fillStyle='#ffd60a';ctx.fillRect(-s*0.18,-s*0.36,s*0.34,s*0.06);
    // long neck rising from the shoulder, head held high
    ctx.strokeStyle=o.color;ctx.lineWidth=s*0.17;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(s*0.38,-s*0.08);
    ctx.quadraticCurveTo(s*0.56,-s*0.3,s*0.54,-s*0.56);ctx.stroke();
    ctx.beginPath();ctx.ellipse(s*0.66,-s*0.6,s*0.2,s*0.12,-0.25,0,Math.PI*2);
    ctx.fillStyle=o.color;ctx.fill();outline(ctx,2);
    circle(ctx,s*0.6,-s*0.64,s*0.035,INK);
    poly(ctx,[[s*0.48,-s*0.68],[s*0.52,-s*0.82],[s*0.6,-s*0.68]],o.color);outline(ctx,2);
    line(ctx,-s*0.54,-s*0.05,-s*0.68,s*0.3,'#9c6644',s*0.06);circle(ctx,-s*0.69,s*0.34,s*0.07,'#6d4c41');
    ctx.restore();
  },
  cactus(ctx,o,s){
    rr(ctx,-s*0.16,-s*0.62,s*0.32,s*1.24,16);ctx.fillStyle=o.color;ctx.fill();outline(ctx,3);
    ctx.strokeStyle=o.color;ctx.lineWidth=s*0.2;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(-s*0.14,-s*0.1);ctx.quadraticCurveTo(-s*0.5,-s*0.1,-s*0.46,-s*0.44);ctx.stroke();
    ctx.beginPath();ctx.moveTo(s*0.14,s*0.08);ctx.quadraticCurveTo(s*0.5,s*0.08,s*0.46,-s*0.3);ctx.stroke();
    ctx.strokeStyle='rgba(255,255,255,0.5)';ctx.lineWidth=s*0.035;
    for(const dx of[-0.07,0.07])line(ctx,dx*s,-s*0.55,dx*s,s*0.55,'rgba(255,255,255,0.5)',s*0.035);
    circle(ctx,0,-s*0.7,s*0.11,'#ef476f');outline(ctx,2);
  },
  pyramid(ctx,o,s){
    poly(ctx,[[-s*0.62,s*0.52],[0,-s*0.58],[s*0.62,s*0.52]],o.color);outline(ctx,3);
    poly(ctx,[[0,-s*0.58],[s*0.62,s*0.52],[s*0.08,s*0.52]],'rgba(38,50,56,0.28)');
    ctx.strokeStyle='rgba(38,50,56,0.35)';ctx.lineWidth=s*0.035;
    for(let i=1;i<5;i++){const y=s*(-0.58+i*0.22),w=s*0.62*(i/5);line(ctx,-w,y,w,y,'rgba(38,50,56,0.35)',s*0.035);}
    poly(ctx,[[-s*0.1,s*0.52],[0,s*0.18],[s*0.1,s*0.52]],'#6d4c41');
  },
  tent(ctx,o,s){
    poly(ctx,[[-s*0.62,s*0.52],[0,-s*0.56],[s*0.62,s*0.52]],o.color);outline(ctx,3);
    poly(ctx,[[-s*0.24,s*0.52],[0,-s*0.2],[s*0.24,s*0.52]],'#370617');outline(ctx,2);
    line(ctx,0,-s*0.56,0,-s*0.82,'#6d4c41',s*0.06);
    poly(ctx,[[0,-s*0.82],[s*0.34,-s*0.7],[0,-s*0.56]],'#ffd60a');outline(ctx,2);
    ctx.strokeStyle='rgba(255,248,225,0.8)';ctx.lineWidth=s*0.05;
    line(ctx,-s*0.44,s*0.24,s*0.44,s*0.24,'rgba(255,248,225,0.8)',s*0.05);
  },
  vase(ctx,o,s){
    ctx.beginPath();ctx.moveTo(-s*0.18,-s*0.56);ctx.quadraticCurveTo(-s*0.46,-s*0.1,-s*0.4,s*0.24);
    ctx.quadraticCurveTo(-s*0.34,s*0.56,0,s*0.56);ctx.quadraticCurveTo(s*0.34,s*0.56,s*0.4,s*0.24);
    ctx.quadraticCurveTo(s*0.46,-s*0.1,s*0.18,-s*0.56);ctx.closePath();
    ctx.fillStyle=o.color;ctx.fill();outline(ctx,3);
    rr(ctx,-s*0.24,-s*0.66,s*0.48,s*0.14,4);ctx.fillStyle=o.color;ctx.fill();outline(ctx,2);
    ctx.save();ctx.translate(0,s*0.08);drawSymbol(ctx,o,s*0.8);ctx.restore();
    ctx.fillStyle='rgba(255,255,255,0.4)';ctx.fillRect(-s*0.3,-s*0.3,s*0.1,s*0.7);
  },

};

function drawObjectDirect(ctx, o, t) {
  if (o.hidden) return;
  const painter = PAINTERS[o.kind];
  if (!painter) return;
  // Seed from stable identity only (id + kind): never side, colour,
  // symbol, pattern, flip, size or position — see header note.
  const hd = handDrawn(ctx, `obj:${o.id}:${o.kind}`, 'object');
  // soft ground shadow so objects sit in the scene instead of floating;
  // two wobbled washes give it a hand-painted, uneven edge
  hd.reseed(`obj:${o.id}:${o.kind}:shadow`);
  ctx.save();
  hd.beginPath();
  hd.ellipse(o.x, o.y + o.size * 0.52, o.size * 0.46, o.size * 0.13, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(30,20,10,0.16)';
  hd.fill();
  hd.beginPath();
  hd.ellipse(o.x + o.size * 0.06, o.y + o.size * 0.54, o.size * 0.36, o.size * 0.1, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(30,20,10,0.12)';
  hd.fill();
  ctx.restore();
  hd.reseed(`obj:${o.id}:${o.kind}`);
  ctx.save();
  ctx.translate(o.x, o.y);
  if (o.flip) ctx.scale(-1, 1);
  painter(hd, o, o.size, t);
  // pattern phase re-seeded: stripes/spots wobble on their own stream,
  // independent of how many calls the painter made
  hd.reseed(`obj:${o.id}:${o.kind}:pattern`);
  patternOverlay(hd, o, o.size);
  // Illustration light: soft top-left highlight + lower shade, clipped to
  // the object's disc. Same on both panels, so it can never fake a diff.
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, o.size * 0.62, 0, Math.PI * 2); ctx.clip();
  const lg = ctx.createRadialGradient(-o.size * 0.3, -o.size * 0.42, o.size * 0.08,
    0, o.size * 0.1, o.size * 0.95);
  lg.addColorStop(0, 'rgba(255,250,230,0.20)');
  lg.addColorStop(0.55, 'rgba(255,250,230,0)');
  lg.addColorStop(1, 'rgba(30,18,8,0.16)');
  ctx.fillStyle = lg;
  ctx.fillRect(-o.size * 0.65, -o.size * 0.65, o.size * 1.3, o.size * 1.3);
  ctx.restore();
  ctx.restore();
}

// --- Object sprite cache (performance) ---
// A panel is ~36 objects x ~200 hand-drawn path ops; repainting both
// panels + lens at 60fps is the frame cost. Each object is rendered
// once to an offscreen sprite (2x for DPR/lens crispness) and blitted.
// Static painters cache forever; animated painters quantize t to
// 1/12s buckets (motion stays smooth, repaint cost drops ~5x).
// The key carries every mutated property, so a forged object never
// reuses the original's sprite. LRU-capped; no DOM (node tests) =
// direct painting, identical output.
const ANIMATED_KINDS = new Set(['sun', 'star', 'cloud', 'gull', 'lighthouse',
  'boat', 'lamp', 'tree', 'cat', 'flag', 'flower', 'balloon', 'kite',
  'candle', 'owl', 'butterfly', 'bee', 'fish', 'turtle', 'rocket',
  'ferris', 'robot', 'gear', 'windmill']);
const spriteCache = new Map();
const SPRITE_CAP = 260;
export const renderStats = { spriteHits: 0, spriteMisses: 0, backdropHits: 0, backdropMisses: 0 };

export function drawObject(ctx, o, t) {
  if (o.hidden || typeof document === 'undefined' || typeof ctx.drawImage !== 'function') {
    drawObjectDirect(ctx, o, t);
    return;
  }
  const tBucket = ANIMATED_KINDS.has(o.kind) ? Math.round(t * 8) : 0;
  const key = [o.id, o.kind, o.size, o.color, o.symbol, o.pattern,
    o.flip ? 1 : 0, tBucket].join('|');
  let sprite = spriteCache.get(key);
  if (sprite) {
    renderStats.spriteHits++;
    spriteCache.delete(key);
    spriteCache.set(key, sprite); // LRU touch
  } else {
    renderStats.spriteMisses++;
    const pad = Math.ceil(o.size * 1.5) + 6;
    const c = document.createElement('canvas');
    c.width = pad * 3; c.height = pad * 3; // 1.5x supersample
    const g = c.getContext('2d');
    g.scale(1.5, 1.5);
    g.translate(pad - o.x, pad - o.y);
    drawObjectDirect(g, o, ANIMATED_KINDS.has(o.kind) ? tBucket / 8 : t);
    sprite = { canvas: c, pad };
    spriteCache.set(key, sprite);
    if (spriteCache.size > SPRITE_CAP) {
      spriteCache.delete(spriteCache.keys().next().value);
    }
  }
  ctx.drawImage(sprite.canvas, o.x - sprite.pad, o.y - sprite.pad,
    sprite.pad * 2, sprite.pad * 2);
}

// --- Scene backdrops (identical on both panels; never mutated) ---

function backdrop(ctx, scene, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, PANEL_H);
  grad.addColorStop(0, scene.sky[0]);
  grad.addColorStop(1, scene.sky[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, PANEL_W, PANEL_H);

  const kind = scene.backdrop;
  if (kind === 'harbor' || kind === 'reef') {
    ctx.fillStyle = scene.ground;
    ctx.fillRect(0, 396, PANEL_W, PANEL_H - 396);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const y = 414 + i * 11;
      const off = Math.sin(t * 1.4 + i) * 8;
      ctx.beginPath();
      ctx.moveTo(20 + (i % 3) * 60 + off, y);
      ctx.quadraticCurveTo(70 + (i % 3) * 60 + off, y - 6, 120 + (i % 3) * 60 + off, y);
      ctx.moveTo(320 + (i % 2) * 70 - off, y);
      ctx.quadraticCurveTo(370 + (i % 2) * 70 - off, y - 6, 420 + (i % 2) * 70 - off, y);
      ctx.stroke();
    }
    if (kind === 'harbor') {
      ctx.fillStyle = 'rgba(42,127,158,0.35)';
      ctx.beginPath(); ctx.ellipse(90, 372, 210, 74, 0, Math.PI, 0); ctx.fill();
      ctx.beginPath(); ctx.ellipse(500, 372, 230, 92, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      for (const [cx, cy, r] of [[70, 150, 26], [240, 180, 20], [520, 210, 24], [360, 150, 17]]) {
        circle(ctx, cx, cy, r, 'rgba(255,255,255,0.45)');
        circle(ctx, cx + r, cy + 4, r * 0.72, 'rgba(255,255,255,0.45)');
      }
      ctx.fillStyle = '#a98467'; ctx.fillRect(0, 368, PANEL_W, 30);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      for (let x = 0; x < PANEL_W; x += 48) ctx.fillRect(x, 368, 3, 30);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (let i = 0; i < 26; i++) {
        const x = (i * 67) % PANEL_W;
        const y = (i * 91 + Math.floor(t * 14)) % PANEL_H;
        circle(ctx, x, PANEL_H - y, 3 + (i % 3) * 2, 'rgba(255,255,255,0.35)');
      }
    }
  } else if (kind === 'shelf' || kind === 'library' || kind === 'bakery' || kind === 'workshop') {
    ctx.fillStyle = scene.ground;
    ctx.fillRect(0, PANEL_H - 44, PANEL_W, 44);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (const y of [196, 318, 440]) ctx.fillRect(14, y, PANEL_W - 28, 12);
    ctx.fillStyle = 'rgba(255,224,130,0.14)';
    ctx.beginPath(); ctx.ellipse(PANEL_W / 2, 210, 300, 230, 0, 0, Math.PI * 2); ctx.fill();
    if (kind === 'library') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      for (let x = 20; x < PANEL_W - 20; x += 26) ctx.fillRect(x, 92, 18, 100);
    }
  } else if (kind === 'greenhouse') {
    ctx.strokeStyle = 'rgba(45,106,79,0.5)'; ctx.lineWidth = 5;
    for (let x = 0; x <= PANEL_W; x += 96) line(ctx, x, 0, x, PANEL_H, 'rgba(45,106,79,0.4)', 5);
    for (let y = 0; y <= PANEL_H; y += 100) line(ctx, 0, y, PANEL_W, y, 'rgba(45,106,79,0.35)', 4);
    ctx.beginPath(); ctx.arc(PANEL_W / 2, PANEL_H, 360, Math.PI, 0);
    ctx.strokeStyle = 'rgba(45,106,79,0.55)'; ctx.lineWidth = 7; ctx.stroke();
    ctx.fillStyle = scene.ground; ctx.fillRect(0, PANEL_H - 58, PANEL_W, 58);
  } else if (kind === 'platform') {
    ctx.fillStyle = '#0d1b2a'; ctx.fillRect(0, 250, PANEL_W, 130);
    ctx.fillStyle = 'rgba(255,224,130,0.16)';
    for (let x = 30; x < PANEL_W; x += 74) ctx.fillRect(x, 268, 44, 60);
    ctx.fillStyle = scene.ground; ctx.fillRect(0, 380, PANEL_W, PANEL_H - 380);
    ctx.fillStyle = '#e0e1dd'; ctx.fillRect(0, 386, PANEL_W, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let x = 8; x < PANEL_W; x += 44) ctx.fillRect(x, 404, 26, 5);
  } else if (kind === 'observatory') {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 70; i++) {
      const x = (i * 83) % PANEL_W, y = (i * 47) % 340;
      const tw = 0.5 + Math.abs(Math.sin(t * 2 + i)) * 0.5;
      circle(ctx, x, y, 1.8 * tw + 0.6, 'rgba(255,255,255,0.85)');
    }
    ctx.fillStyle = scene.ground;
    ctx.beginPath(); ctx.ellipse(PANEL_W / 2, PANEL_H + 130, 420, 210, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#3c096c';
    ctx.beginPath(); ctx.arc(PANEL_W / 2, 470, 92, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#10002b'; ctx.fillRect(PANEL_W / 2 - 16, 372, 32, 66);
  } else if (kind === 'orchard' || kind === 'winter' || kind === 'desert') {
    // layered hills (far / mid / ground) for illustrated depth
    const hill = (base, amp, color, seed) => {
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, PANEL_H);
      for (let x = 0; x <= PANEL_W; x += 24) {
        ctx.lineTo(x, base + Math.sin(x * 0.012 + seed) * amp + Math.sin(x * 0.031 + seed * 2) * amp * 0.4);
      }
      ctx.lineTo(PANEL_W, PANEL_H); ctx.closePath(); ctx.fill();
    };
    if (kind === 'orchard') {
      hill(300, 26, 'rgba(96,108,56,0.45)', 1.3);
      hill(360, 20, 'rgba(96,108,56,0.7)', 4.1);
      ctx.fillStyle = scene.ground; ctx.fillRect(0, 420, PANEL_W, PANEL_H - 420);
      ctx.strokeStyle = 'rgba(40,54,24,0.5)'; ctx.lineWidth = 3;
      for (let x = 10; x < PANEL_W; x += 46) line(ctx, x, 486, x + 8, 462, 'rgba(40,54,24,0.5)', 3);
      // fence midground
      ctx.fillStyle = 'rgba(109,76,65,0.85)';
      ctx.fillRect(0, 398, PANEL_W, 7); ctx.fillRect(0, 416, PANEL_W, 7);
      for (let x = 16; x < PANEL_W; x += 58) ctx.fillRect(x, 386, 9, 48);
    } else if (kind === 'winter') {
      hill(320, 30, 'rgba(144,224,239,0.55)', 2.2);
      hill(384, 22, 'rgba(202,240,248,0.85)', 5.0);
      ctx.fillStyle = scene.ground; ctx.fillRect(0, 432, PANEL_W, PANEL_H - 432);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (let i = 0; i < 60; i++) {
        const x = (i * 61 + Math.floor(t * 22 * (1 + (i % 3) * 0.4))) % PANEL_W;
        const y = (i * 83 + Math.floor(t * 34)) % PANEL_H;
        circle(ctx, x, y, 2 + (i % 3), 'rgba(255,255,255,0.9)');
      }
    } else {
      hill(330, 34, 'rgba(203,153,126,0.55)', 0.7);
      hill(392, 24, 'rgba(221,190,169,0.85)', 3.4);
      ctx.fillStyle = scene.ground; ctx.fillRect(0, 438, PANEL_W, PANEL_H - 438);
      ctx.strokeStyle = 'rgba(150,104,72,0.55)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      for (let i = 0; i < 7; i++) {
        const y = 452 + i * 7, off = Math.sin(t * 0.8 + i) * 10;
        ctx.beginPath(); ctx.moveTo(30 + (i % 3) * 90 + off, y);
        ctx.quadraticCurveTo(90 + (i % 3) * 90 + off, y - 7, 150 + (i % 3) * 90 + off, y); ctx.stroke();
      }
    }
  } else if (kind === 'hall') {
    // stage: curtains, arch, footlights, floorboards
    ctx.fillStyle = '#1d0533'; ctx.fillRect(0, 0, PANEL_W, PANEL_H);
    const spot = ctx.createRadialGradient(PANEL_W / 2, 210, 40, PANEL_W / 2, 260, 380);
    spot.addColorStop(0, 'rgba(255,224,130,0.34)'); spot.addColorStop(1, 'rgba(255,224,130,0)');
    ctx.fillStyle = spot; ctx.fillRect(0, 0, PANEL_W, PANEL_H);
    ctx.fillStyle = scene.ground; ctx.fillRect(0, 430, PANEL_W, PANEL_H - 430);
    ctx.strokeStyle = 'rgba(255,214,10,0.35)'; ctx.lineWidth = 3;
    for (let x = 0; x < PANEL_W; x += 64) line(ctx, x, 430, x - 26, PANEL_H, 'rgba(255,214,10,0.3)', 3);
    for (const side of [0, 1]) {
      const x0 = side ? PANEL_W : 0, dir = side ? -1 : 1;
      ctx.fillStyle = '#6a040f';
      ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x0 + dir * 92, 0);
      ctx.quadraticCurveTo(x0 + dir * 40, 240, x0 + dir * 78, PANEL_H);
      ctx.lineTo(x0, PANEL_H); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,214,10,0.6)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x0 + dir * 92, 0);
      ctx.quadraticCurveTo(x0 + dir * 40, 240, x0 + dir * 78, PANEL_H); ctx.stroke();
    }
    ctx.fillStyle = '#6a040f'; ctx.fillRect(0, 0, PANEL_W, 44);
    for (let x = 20; x < PANEL_W; x += 52) {
      const tw = 0.6 + 0.4 * Math.sin(t * 3 + x);
      circle(ctx, x, 458, 7, `rgba(255,214,10,${0.55 * tw + 0.3})`);
      circle(ctx, x, 458, 3.4, '#ffe082');
    }
  } else {
    // market / festival / rooftop: distant skyline + ground
    ctx.fillStyle = 'rgba(38,50,56,0.2)';
    const heights = [150, 210, 170, 240, 190, 225, 160, 205];
    heights.forEach((h, i) => {
      ctx.fillRect(i * 74 - 6, 392 - h, 66, h);
    });
    ctx.fillStyle = 'rgba(255,224,130,0.75)';
    for (let i = 0; i < 40; i++) {
      ctx.fillRect((i * 53) % PANEL_W, 240 + ((i * 37) % 130), 9, 12);
    }
    if (kind === 'festival') {
      for (let row = 0; row < 2; row++) {
        const y0 = 30 + row * 44;
        ctx.beginPath(); ctx.moveTo(0, y0);
        ctx.quadraticCurveTo(PANEL_W / 2, y0 + 56, PANEL_W, y0);
        ctx.strokeStyle = 'rgba(38,50,56,0.6)'; ctx.lineWidth = 2.5; ctx.stroke();
        const cols = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#8338ec'];
        for (let i = 0; i < 12; i++) {
          const u = (i + 0.5) / 12;
          const x = u * PANEL_W;
          const y = y0 + Math.sin(u * Math.PI) * 28;
          poly(ctx, [[x - 13, y], [x + 13, y], [x, y + 26]], cols[i % 5]);
        }
      }
    }
    ctx.fillStyle = scene.ground;
    ctx.fillRect(0, 392, PANEL_W, PANEL_H - 392);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    for (let x = 0; x < PANEL_W; x += 72) ctx.fillRect(x, 392, 3, PANEL_H - 392);
  }
}

// Backdrop + wash cache: the painted backdrop (sky, hills, shelves,
// skyline…) plus watercolor wash, rendered once per scene per 0.25s
// animation bucket at 2x and blitted. Both panels share it. Key
// includes scene identity fields because the Atlas registers generated
// scenes into a reused slot.
let backdropCache = { key: '', canvas: null };
function cachedBackdrop(sceneIndex, scene, t) {
  if (typeof document === 'undefined') return null;
  const bucket = Math.round(t * 4);
  const key = [sceneIndex, scene.name, scene.backdrop, scene.sky.join(','),
    scene.ground, bucket].join('|');
  if (backdropCache.key === key && backdropCache.canvas) {
    renderStats.backdropHits++;
    return backdropCache.canvas;
  }
  renderStats.backdropMisses++;
  const c = document.createElement('canvas');
  c.width = PANEL_W * 1.5; c.height = PANEL_H * 1.5;
  const g = c.getContext('2d');
  g.scale(1.5, 1.5);
  const hd = handDrawn(g, `scene:${sceneIndex}:${scene.backdrop}`, 'scene');
  backdrop(hd, scene, bucket / 4);
  paintWash(g, sceneIndex);
  backdropCache = { key, canvas: c };
  return c;
}

export function drawScene(ctx, sceneIndex, objects, t) {
  const scene = SCENES[sceneIndex];
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, PANEL_W, PANEL_H); ctx.clip();
  // backdrop / ambience / foreground wobble on scene-index seeds:
  // identical on both panels, never a difference
  const hd = handDrawn(ctx, `scene:${sceneIndex}:${scene.backdrop}`, 'scene');
  const bd = typeof ctx.drawImage === 'function'
    ? cachedBackdrop(sceneIndex, scene, t) : null;
  if (bd) ctx.drawImage(bd, 0, 0, PANEL_W, PANEL_H);
  else {
    backdrop(hd, scene, t);
    const wash = typeof ctx.drawImage === 'function' ? cachedWash(sceneIndex) : null;
    if (wash) ctx.drawImage(wash, 0, 0); else paintWash(ctx, sceneIndex);
  }
  const sorted = objects.slice().sort((a, b) => a.y - b.y);
  for (const o of sorted) drawObject(ctx, o, t);
  hd.reseed(`scene:${sceneIndex}:ambience`);
  ambience(hd, scene, t);
  hd.reseed(`scene:${sceneIndex}:foreground`);
  foreground(hd, scene, t);
  // amber grade + paper grain + vignette over everything
  const overlay = typeof ctx.drawImage === 'function' ? cachedOverlay() : null;
  if (overlay) ctx.drawImage(overlay, 0, 0); else paintGrade(ctx, sceneIndex, false);
  ctx.restore();
}

// Foreground framing: soft dark foliage / drape corners so paintings read
// as composed illustrations with front/middle/back planes. Deterministic
// and identical on both panels — atmosphere only, never a difference.
function foreground(ctx, scene, t) {
  const sway = Math.sin(t * 0.9) * 3;
  // Atlas foreground occluders: edge-only silhouettes (arch / branch /
  // drape / shelf edge) that frame the painting like a composed
  // illustration. Identical on both panels, never over the centre.
  if (scene.occluder) {
    const night = ['observatory', 'platform', 'hall'].includes(scene.backdrop);
    const ink = night ? 'rgba(14,8,22,0.55)' : 'rgba(43,32,20,0.42)';
    ctx.fillStyle = ink;
    if (scene.occluder === 'arch') {
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(PANEL_W, 0); ctx.lineTo(PANEL_W, 54);
      ctx.quadraticCurveTo(PANEL_W / 2, -38, 0, 54);
      ctx.closePath(); ctx.fill();
      ctx.fillRect(0, 0, 26, PANEL_H); ctx.fillRect(PANEL_W - 26, 0, 26, PANEL_H);
    } else if (scene.occluder === 'branch') {
      ctx.strokeStyle = ink; ctx.lineCap = 'round';
      for (const [x0, dir] of [[-10, 1], [PANEL_W + 10, -1]]) {
        ctx.lineWidth = 13;
        ctx.beginPath(); ctx.moveTo(x0, -8);
        ctx.quadraticCurveTo(x0 + dir * 120, 26 + sway, x0 + dir * 215, 8);
        ctx.stroke();
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(x0 + dir * 70, 14);
        ctx.quadraticCurveTo(x0 + dir * 130, 52, x0 + dir * 180, 44);
        ctx.stroke();
      }
    } else if (scene.occluder === 'drape') {
      for (const side of [0, 1]) {
        const x0 = side ? PANEL_W : 0, dir = side ? -1 : 1;
        ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x0 + dir * 74, 0);
        ctx.quadraticCurveTo(x0 + dir * 26, PANEL_H * 0.45, x0 + dir * 58, PANEL_H);
        ctx.lineTo(x0, PANEL_H); ctx.closePath(); ctx.fill();
      }
      ctx.fillRect(0, 0, PANEL_W, 30);
    } else { // shelf-edge: dark shelf boards top and bottom
      ctx.fillRect(0, 0, PANEL_W, 34);
      ctx.fillRect(0, PANEL_H - 30, PANEL_W, 30);
      ctx.fillStyle = 'rgba(255,224,130,0.20)';
      ctx.fillRect(0, 34, PANEL_W, 4);
      ctx.fillRect(0, PANEL_H - 34, PANEL_W, 4);
    }
  }
  const leaf = (x, y, r, a, color) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill(); ctx.restore();
  };
  const night = ['observatory', 'platform', 'hall'].includes(scene.backdrop);
  const col = night ? 'rgba(16,10,26,0.38)' : 'rgba(38,54,28,0.30)';
  for (let i = 0; i < 7; i++) {
    leaf(-8 + i * 26 + sway, -6 + (i % 3) * 12, 30 - i * 2, 0.7 + i * 0.22, col);
    leaf(PANEL_W + 8 - i * 26 - sway, -6 + ((i + 1) % 3) * 12, 30 - i * 2, 2.4 - i * 0.22, col);
    leaf(-10 + (i % 3) * 14, PANEL_H - 30 - i * 34, 26 - i * 1.6, -0.6 + i * 0.18, col);
    leaf(PANEL_W + 10 - (i % 3) * 14, PANEL_H - 30 - i * 34, 26 - i * 1.6, 3.7 - i * 0.18, col);
  }
  // warm light wash from upper left, cool shade lower right
  const wash = ctx.createLinearGradient(0, 0, PANEL_W, PANEL_H);
  wash.addColorStop(0, 'rgba(255,236,190,0.10)');
  wash.addColorStop(0.5, 'rgba(255,236,190,0)');
  wash.addColorStop(1, 'rgba(24,16,40,0.12)');
  ctx.fillStyle = wash; ctx.fillRect(0, 0, PANEL_W, PANEL_H);
}

// Ambient life, identical on both panels (same t, same seeds): drifting
// motes indoors, fireflies at night, petals/pollen outdoors, plankton glow
// on the reef. Pure atmosphere — never a difference.
function ambience(ctx, scene, t) {
  const night = ['observatory', 'platform'].includes(scene.backdrop);
  const reef = scene.backdrop === 'reef';
  const indoor = ['shelf', 'library', 'bakery', 'workshop'].includes(scene.backdrop);
  for (let i = 0; i < 30; i++) {
    const seed = i * 137.5;
    const drift = indoor ? 6 : 16;
    const x = ((seed * 7.3 + t * drift * (0.5 + (i % 5) * 0.16)) % (PANEL_W + 40)) - 20;
    const y = ((seed * 3.1) % PANEL_H) + Math.sin(t * 0.9 + i * 1.7) * 14;
    const a = 0.1 + 0.14 * (0.5 + 0.5 * Math.sin(t * 1.8 + i * 2.3));
    if (night) {
      circle(ctx, x, y, 7, `rgba(255,224,130,${a * 0.35})`);
      circle(ctx, x, y, 2.2, `rgba(255,236,170,${a + 0.25})`);
    } else if (reef) {
      circle(ctx, x, PANEL_H - ((y + t * 9) % PANEL_H), 2.6, `rgba(190,242,255,${a + 0.15})`);
    } else if (indoor) {
      circle(ctx, x, y, 1.8, `rgba(255,240,200,${a})`);
    } else {
      ctx.save(); ctx.translate(x, y); ctx.rotate(t * 0.8 + i);
      ctx.beginPath(); ctx.ellipse(0, 0, 5, 2.6, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,214,224,${a + 0.12})`; ctx.fill(); ctx.restore();
    }
  }
  if (scene.backdrop === 'greenhouse') {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const x = 90 + i * 190 + Math.sin(t * 0.4 + i) * 12;
      const grad = ctx.createLinearGradient(x, 0, x + 90, PANEL_H);
      grad.addColorStop(0, 'rgba(255,246,190,0.16)');
      grad.addColorStop(1, 'rgba(255,246,190,0)');
      ctx.fillStyle = grad;
      poly(ctx, [[x, 0], [x + 64, 0], [x + 170, PANEL_H], [x + 60, PANEL_H]], grad);
    }
    ctx.restore();
  }
  if (scene.backdrop === 'observatory') {
    ctx.save(); ctx.rotate(-0.42);
    const grad = ctx.createLinearGradient(-200, 90, 700, 90);
    grad.addColorStop(0, 'rgba(199,125,255,0)');
    grad.addColorStop(0.5, 'rgba(199,125,255,0.14)');
    grad.addColorStop(1, 'rgba(199,125,255,0)');
    ctx.fillStyle = grad; ctx.fillRect(-220, 40, 1020, 110);
    ctx.restore();
  }
}
