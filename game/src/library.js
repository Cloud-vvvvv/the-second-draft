// THE SECOND DRAFT — The Forger's Atlas: an authored scene-template library.
//
// 32 themed templates, each with its own backdrop, sky, palette, hero piece
// and three authored layout zones (top / middle / low rows, each with its own
// object pool drawn from the 70 existing painters). A library case is one
// combination of:
//
//   template (32) x layout variant (4) x palette variant (4) x tier (3)
//   = 1,536 distinct, seeded, playable cases.
//
// Nothing here is a claim of 1,536 hand-painted scenes: the templates are
// authored, the cases are combinatorially generated from them with a seeded
// RNG, and test.mjs verifies the distinct-case count and fairness invariants
// over generated signatures rather than trusting the arithmetic.

export const LIBRARY_LAYOUTS = [
  { id: 'rows', name: 'Gallery Rows', desc: 'even rows, gentle jitter' },
  { id: 'arc', name: 'The Arc', desc: 'rows bowed like a proscenium' },
  { id: 'columns', name: 'Colonnade', desc: 'staggered columns' },
  { id: 'bands', name: 'Diagonal Bands', desc: 'slots drift on the diagonal' },
];

export const LIBRARY_PALETTES = [
  { id: 'true', name: 'True Colours' },
  { id: 'rotated', name: 'Rotated Palette' },
  { id: 'dusk', name: 'Dusk Wash' },
  { id: 'inverted', name: 'Inverted Ink' },
];

export const LIBRARY_TIERS = [
  { id: 'gentle', name: 'Gentle', count: 5, seconds: 170 },
  { id: 'classic', name: 'Classic', count: 7, seconds: 160 },
  { id: 'master', name: 'Master', count: 9, seconds: 150 },
];

// A template: authored zones are the three row-bands (top rows 0-1, middle
// rows 2-3, low rows 4-5 of a 6x6 slot grid) plus a hero slot near the
// centre. Each zone names its size band and the pool of painter kinds that
// may sit there, so a fish never lands in a sky and a gull never sits in a
// pantry shelf.
function T(id, name, theme, backdrop, sky, ground, palette, hero, top, mid, low) {
  return {
    id, name, theme, backdrop, sky, ground, palette, hero,
    zones: [
      { name: 'top', rows: [0, 1], size: [34, 46], pool: top },
      { name: 'middle', rows: [2, 3], size: [40, 56], pool: mid },
      { name: 'low', rows: [4, 5], size: [42, 60], pool: low },
    ],
  };
}

export const TEMPLATES = [
  // ---- Coast & Water ----
  T('tidepool', 'Tidepool Morning', 'Coast & Water', 'reef',
    ['#caf0f8', '#48cae4'], '#0077b6',
    ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#073b4c', '#ff8fa3', '#fb8500', '#80ed99'],
    'turtle',
    ['fish', 'gull', 'sun', 'cloud', 'kite', 'star', 'bee'],
    ['fish', 'shell', 'coral', 'bottle', 'hat', 'umbrella', 'cat'],
    ['coral', 'shell', 'star', 'jar', 'mushroom', 'flower', 'sign']),
  T('keeper-yard', "Lighthouse Keeper's Yard", 'Coast & Water', 'harbor',
    ['#ffe8c2', '#ffb4a2'], '#2a7f9e',
    ['#e4572e', '#f2a03d', '#2a9d8f', '#264653', '#e9c46a', '#9b5de5', '#ef476f', '#118ab2'],
    'lighthouse',
    ['gull', 'cloud', 'sun', 'kite', 'flag', 'balloon', 'star'],
    ['house', 'lamp', 'tree', 'sign', 'umbrella', 'cat', 'hat'],
    ['boat', 'barrel', 'crate', 'flower', 'key', 'teapot', 'mushroom']),
  T('ferry', 'River Ferry Crossing', 'Coast & Water', 'harbor',
    ['#d8f3dc', '#95d5b2'], '#40916c',
    ['#1b4332', '#2d6a4f', '#74c69d', '#f4a261', '#e76f51', '#e9c46a', '#bc4749', '#264653'],
    'boat',
    ['gull', 'cloud', 'sun', 'balloon', 'kite', 'butterfly', 'bee'],
    ['house', 'tree', 'lamp', 'flag', 'sign', 'umbrella', 'cat'],
    ['boat', 'crate', 'barrel', 'basket', 'flower', 'hat', 'key']),
  T('aquarium', 'Aquarium After Hours', 'Coast & Water', 'reef',
    ['#03045e', '#0077b6'], '#023e8a',
    ['#90e0ef', '#00b4d8', '#ff8fa3', '#ffb703', '#fb8500', '#80ed99', '#c77dff', '#ffd60a'],
    'fish',
    ['fish', 'star', 'moon', 'key', 'butterfly', 'bee', 'kite'],
    ['fish', 'turtle', 'shell', 'bottle', 'jar', 'hat', 'umbrella'],
    ['coral', 'shell', 'star', 'sign', 'flower', 'mushroom', 'gear']),
  T('sailmaker', "Sailmaker's Dock", 'Coast & Water', 'harbor',
    ['#fefae0', '#faedcd'], '#606c38',
    ['#606c38', '#283618', '#dda15e', '#bc6c25', '#7f5539', '#b08968', '#9d4edd', '#2a9d8f'],
    'boat',
    ['gull', 'flag', 'cloud', 'kite', 'sun', 'balloon', 'hat'],
    ['house', 'stall', 'lamp', 'sign', 'cat', 'umbrella', 'tree'],
    ['barrel', 'crate', 'boat', 'basket', 'teapot', 'key', 'flower']),
  T('night-market', 'Harbour Night Market', 'Coast & Water', 'market',
    ['#3a0ca3', '#7209b7'], '#2b0a3d',
    ['#ffd60a', '#f72585', '#4cc9f0', '#ff8fa3', '#80ed99', '#fb8500', '#c77dff', '#ffe5ec'],
    'stall',
    ['lantern', 'moon', 'star', 'balloon', 'flag', 'kite', 'owl'],
    ['stall', 'lamp', 'sign', 'cat', 'hat', 'umbrella', 'lantern'],
    ['crate', 'barrel', 'cake', 'bread', 'teapot', 'flower', 'key']),

  // ---- Indoors ----
  T('apothecary', 'Apothecary Back Room', 'Indoors', 'shelf',
    ['#2d1b0e', '#4a2f1b'], '#1f130a',
    ['#7f5539', '#b08968', '#606c38', '#dda15e', '#bc6c25', '#9d4edd', '#fefae0', '#2a9d8f'],
    'bottle',
    ['bottle', 'jar', 'sign', 'moon', 'star', 'hat', 'owl'],
    ['bottle', 'jar', 'book', 'teapot', 'candle', 'cat', 'key'],
    ['plant', 'mushroom', 'cup', 'globe', 'flower', 'umbrella', 'gear']),
  T('clockmaker', "Clockmaker's Bench", 'Indoors', 'workshop',
    ['#fef9ef', '#ffcfd2'], '#8d6e63',
    ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93', '#ff9f1c', '#2ec4b6', '#bc4749'],
    'clock',
    ['clock', 'gear', 'sign', 'star', 'kite', 'hat', 'key'],
    ['gear', 'robot', 'book', 'lamp', 'cat', 'globe', 'block'],
    ['block', 'rocket', 'cup', 'teapot', 'flower', 'mushroom', 'umbrella']),
  T('pantry', "Grandmother's Pantry", 'Indoors', 'bakery',
    ['#ffe5d9', '#ffcdb2'], '#9c6644',
    ['#6f1d1b', '#bb9457', '#99582a', '#ffe6a7', '#432818', '#d00000', '#faa307', '#606c38'],
    'cake',
    ['sign', 'clock', 'sun', 'bottle', 'candle', 'bee', 'butterfly'],
    ['bread', 'cake', 'jar', 'teapot', 'cup', 'cat', 'book'],
    ['crate', 'barrel', 'hat', 'flower', 'key', 'umbrella', 'mushroom']),
  T('map-room', 'The Map Room', 'Indoors', 'library',
    ['#432818', '#6f1d1b'], '#370617',
    ['#5f0f40', '#9a031e', '#fb8b24', '#e36414', '#0f4c5c', '#c9ada7', '#81b29a', '#f2cc8f'],
    'globe',
    ['book', 'owl', 'clock', 'moon', 'star', 'sign', 'butterfly'],
    ['book', 'globe', 'candle', 'cat', 'bottle', 'jar', 'plant'],
    ['teapot', 'cup', 'key', 'hat', 'gear', 'lamp', 'flower']),
  T('doll-hospital', 'Doll Hospital', 'Indoors', 'workshop',
    ['#ffe5ec', '#ffc2d1'], '#a4133c',
    ['#ff8fa3', '#ffb3c6', '#ff477e', '#c9184a', '#590d22', '#ffd60a', '#4cc9f0', '#80ed99'],
    'robot',
    ['balloon', 'kite', 'sign', 'clock', 'star', 'hat', 'butterfly'],
    ['robot', 'block', 'book', 'cat', 'lamp', 'globe', 'gear'],
    ['block', 'rocket', 'cup', 'flower', 'mushroom', 'umbrella', 'teapot']),
  T('tea-house', 'Tea House Corner', 'Indoors', 'bakery',
    ['#f1fa8c', '#f8f4e3'], '#52796f',
    ['#2d6a4f', '#40916c', '#74c69d', '#f4a261', '#e76f51', '#e9c46a', '#bc4749', '#264653'],
    'teapot',
    ['lantern', 'sign', 'clock', 'bee', 'butterfly', 'star', 'hat'],
    ['teapot', 'cup', 'cake', 'jar', 'cat', 'book', 'vase'],
    ['flower', 'plant', 'crate', 'basket', 'key', 'umbrella', 'mushroom']),

  // ---- Sky & Night ----
  T('comet-watch', 'Comet Watch', 'Sky & Night', 'observatory',
    ['#10002b', '#3c096c'], '#240046',
    ['#10002b', '#7b2cbf', '#c77dff', '#e0aaff', '#ffd60a', '#4cc9f0', '#f72585', '#80ed99'],
    'telescope',
    ['moon', 'planet', 'star', 'kite', 'balloon', 'owl', 'rocket'],
    ['telescope', 'house', 'book', 'globe', 'sign', 'cat', 'gear'],
    ['lamp', 'candle', 'cup', 'teapot', 'flower', 'mushroom', 'key']),
  T('balloon-post', 'Balloon Post Office', 'Sky & Night', 'rooftop',
    ['#caf0f8', '#ffe5ec'], '#6d597a',
    ['#d00000', '#ffba08', '#3f88c5', '#032b43', '#136f63', '#f46036', '#5bba6f', '#8338ec'],
    'balloon',
    ['balloon', 'kite', 'cloud', 'sun', 'gull', 'flag', 'bee'],
    ['house', 'birdhouse', 'sign', 'cat', 'hat', 'umbrella', 'tree'],
    ['crate', 'basket', 'flower', 'plant', 'teapot', 'key', 'barrel']),
  T('owl-parliament', 'Owl Parliament', 'Sky & Night', 'library',
    ['#1b263b', '#415a77'], '#2b2d42',
    ['#22223b', '#4a4e69', '#9a8c98', '#c9ada7', '#f2e9e4', '#e07a5f', '#81b29a', '#f2cc8f'],
    'owl',
    ['owl', 'moon', 'star', 'clock', 'sign', 'butterfly', 'bee'],
    ['book', 'owl', 'candle', 'cat', 'globe', 'bottle', 'jar'],
    ['teapot', 'cup', 'key', 'hat', 'lamp', 'gear', 'flower']),
  T('midnight-platform', 'Midnight Platform', 'Sky & Night', 'platform',
    ['#0d1b2a', '#1b263b'], '#14213d',
    ['#fca311', '#e5e5e5', '#14213d', '#e07a5f', '#81b29a', '#f2cc8f', '#9d4edd', '#ef476f'],
    'train',
    ['moon', 'star', 'clock', 'sign', 'flag', 'owl', 'gull'],
    ['train', 'lamp', 'sign', 'book', 'cat', 'hat', 'candle'],
    ['suitcase', 'crate', 'barrel', 'umbrella', 'teapot', 'flower', 'key']),
  T('star-chart', 'Star Chart Studio', 'Sky & Night', 'observatory',
    ['#240046', '#5a189a'], '#10002b',
    ['#3c096c', '#7b2cbf', '#9d4edd', '#c77dff', '#ffd60a', '#4cc9f0', '#ff8fa3', '#f1fa8c'],
    'planet',
    ['planet', 'star', 'moon', 'rocket', 'kite', 'sign', 'owl'],
    ['globe', 'book', 'telescope', 'cat', 'gear', 'bottle', 'jar'],
    ['candle', 'cup', 'lamp', 'flower', 'key', 'hat', 'umbrella']),

  // ---- Garden & Wild ----
  T('beekeeper', "Beekeeper's Rows", 'Garden & Wild', 'greenhouse',
    ['#d8f3dc', '#b7e4c7'], '#52796f',
    ['#2d6a4f', '#40916c', '#74c69d', '#f4a261', '#e76f51', '#e9c46a', '#bc4749', '#ffd60a'],
    'tree',
    ['sun', 'cloud', 'bee', 'butterfly', 'kite', 'gull', 'star'],
    ['plant', 'flower', 'bee', 'cat', 'lamp', 'sign', 'hat'],
    ['jar', 'bottle', 'teapot', 'cup', 'mushroom', 'crate', 'flower']),
  T('mushroom-hollow', 'Mushroom Hollow', 'Garden & Wild', 'orchard',
    ['#ffe5c2', '#f4a261'], '#606c38',
    ['#bc4749', '#f2cc8f', '#606c38', '#283618', '#e07a5f', '#81b29a', '#9d4edd', '#faa307'],
    'mushroom',
    ['sun', 'cloud', 'butterfly', 'bee', 'kite', 'gull', 'balloon'],
    ['tree', 'mushroom', 'flower', 'cat', 'lamp', 'sign', 'hat'],
    ['mushroom', 'basket', 'pumpkin', 'teapot', 'cup', 'key', 'barrel']),
  T('pumpkin-patch', 'Pumpkin Patch', 'Garden & Wild', 'orchard',
    ['#ffecd2', '#fcb69f'], '#606c38',
    ['#e4572e', '#f2a03d', '#606c38', '#283618', '#e9c46a', '#bc4749', '#7f5539', '#264653'],
    'scarecrow',
    ['sun', 'cloud', 'flag', 'kite', 'gull', 'balloon', 'sign'],
    ['scarecrow', 'tree', 'lamp', 'cat', 'hat', 'flower', 'bee'],
    ['pumpkin', 'basket', 'crate', 'barrel', 'teapot', 'mushroom', 'key']),
  T('pinewood', 'Winter Pinewood', 'Garden & Wild', 'winter',
    ['#caf0f8', '#e0fbfc'], '#eaf6f6',
    ['#0077b6', '#03045e', '#ef476f', '#ffd166', '#2a9d8f', '#90e0ef', '#9d4edd', '#e4572e'],
    'pine',
    ['moon', 'star', 'balloon', 'kite', 'gull', 'flag', 'sign'],
    ['pine', 'house', 'owl', 'lamp', 'cat', 'hat', 'candle'],
    ['sled', 'igloo', 'snowman', 'mushroom', 'teapot', 'crate', 'barrel']),
  T('oasis', 'Desert Oasis', 'Garden & Wild', 'desert',
    ['#ffe8d6', '#f4a261'], '#ddbea9',
    ['#cb997e', '#ddbea9', '#b7b7a4', '#6b705c', '#d00000', '#faa307', '#264653', '#2a9d8f'],
    'camel',
    ['sun', 'gull', 'kite', 'balloon', 'flag', 'star', 'sign'],
    ['camel', 'cactus', 'tent', 'lantern', 'vase', 'cat', 'hat'],
    ['barrel', 'crate', 'teapot', 'cup', 'flower', 'mushroom', 'key']),
  T('apiary-roof', 'Rooftop Apiary', 'Garden & Wild', 'rooftop',
    ['#ffecd2', '#fcb69f'], '#606c38',
    ['#386641', '#6a994e', '#a7c957', '#f2e8cf', '#bc4749', '#f4a261', '#264653', '#ffd60a'],
    'birdhouse',
    ['sun', 'cloud', 'bee', 'butterfly', 'kite', 'gull', 'hat'],
    ['house', 'tree', 'birdhouse', 'flower', 'cat', 'sign', 'lamp'],
    ['plant', 'jar', 'teapot', 'crate', 'barrel', 'flower', 'key']),

  // ---- Town & Festival ----
  T('lantern-parade', 'Lantern Parade', 'Town & Festival', 'festival',
    ['#caf0f8', '#ffe5ec'], '#6d597a',
    ['#d00000', '#ffba08', '#3f88c5', '#032b43', '#136f63', '#f46036', '#5bba6f', '#8338ec'],
    'ferris',
    ['balloon', 'flag', 'kite', 'sun', 'cloud', 'lantern', 'star'],
    ['stall', 'house', 'lamp', 'flag', 'cat', 'sign', 'hat'],
    ['cake', 'crate', 'barrel', 'flower', 'teapot', 'bread', 'key']),
  T('bakery-dawn', 'Bakery Street at Dawn', 'Town & Festival', 'market',
    ['#bde0fe', '#ffc8dd'], '#8d6e63',
    ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#073b4c', '#f78c6b', '#8338ec', '#ffbe0b'],
    'stall',
    ['clock', 'sun', 'cloud', 'balloon', 'kite', 'gull', 'flag'],
    ['stall', 'house', 'lamp', 'sign', 'cat', 'umbrella', 'tree'],
    ['crate', 'barrel', 'cake', 'bread', 'flower', 'teapot', 'hat']),
  T('toy-fair', 'Toy Fair', 'Town & Festival', 'festival',
    ['#fef9ef', '#ffcfd2'], '#8d6e63',
    ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93', '#ff9f1c', '#2ec4b6', '#f72585'],
    'robot',
    ['balloon', 'kite', 'flag', 'sun', 'cloud', 'star', 'sign'],
    ['robot', 'stall', 'block', 'cat', 'hat', 'lamp', 'gear'],
    ['block', 'rocket', 'train', 'cake', 'flower', 'cup', 'key']),
  T('music-square', 'Music in the Square', 'Town & Festival', 'hall',
    ['#3a0ca3', '#7209b7'], '#2b0a3d',
    ['#5f0f40', '#9a031e', '#fb8b24', '#e36414', '#0f4c5c', '#ffd60a', '#f2e9e4', '#8338ec'],
    'mask',
    ['lantern', 'moon', 'star', 'balloon', 'kite', 'sign', 'butterfly'],
    ['violin', 'trumpet', 'drum', 'cat', 'book', 'hat', 'key'],
    ['drum', 'candle', 'flower', 'cup', 'teapot', 'gear', 'lamp']),
  T('small-hours', 'Market of Small Hours', 'Town & Festival', 'market',
    ['#22223b', '#4a4e69'], '#2b2d42',
    ['#f2cc8f', '#e07a5f', '#81b29a', '#9a8c98', '#c9ada7', '#ef476f', '#4cc9f0', '#ffd60a'],
    'clock',
    ['moon', 'star', 'clock', 'lantern', 'owl', 'balloon', 'flag'],
    ['stall', 'lamp', 'sign', 'cat', 'hat', 'umbrella', 'tree'],
    ['crate', 'barrel', 'bread', 'cake', 'flower', 'teapot', 'key']),

  // ---- Far Places ----
  T('caravan-rest', 'Caravan Rest Stop', 'Far Places', 'desert',
    ['#ffe8d6', '#ddbea9'], '#cb997e',
    ['#cb997e', '#b7b7a4', '#6b705c', '#d00000', '#faa307', '#264653', '#e4572e', '#2a9d8f'],
    'tent',
    ['sun', 'flag', 'gull', 'kite', 'balloon', 'star', 'sign'],
    ['camel', 'tent', 'lantern', 'vase', 'cat', 'hat', 'cactus'],
    ['barrel', 'crate', 'teapot', 'cup', 'flower', 'basket', 'key']),
  T('snowbound', 'Snowbound Station', 'Far Places', 'platform',
    ['#caf0f8', '#90e0ef'], '#eaf6f6',
    ['#0077b6', '#03045e', '#ef476f', '#ffd166', '#2a9d8f', '#c77dff', '#e4572e', '#264653'],
    'train',
    ['moon', 'star', 'clock', 'sign', 'flag', 'gull', 'balloon'],
    ['train', 'lamp', 'pine', 'cat', 'hat', 'candle', 'owl'],
    ['suitcase', 'sled', 'crate', 'barrel', 'umbrella', 'teapot', 'key']),
  T('pyramid-dig', 'Pyramid Excavation', 'Far Places', 'desert',
    ['#fefae0', '#faedcd'], '#dda15e',
    ['#dda15e', '#bc6c25', '#606c38', '#283618', '#d00000', '#264653', '#9d4edd', '#faa307'],
    'pyramid',
    ['sun', 'gull', 'kite', 'balloon', 'flag', 'star', 'sign'],
    ['pyramid', 'camel', 'tent', 'lantern', 'vase', 'cat', 'hat'],
    ['crate', 'barrel', 'basket', 'teapot', 'cup', 'flower', 'key']),
  T('frozen-lake', 'Frozen Lake Village', 'Far Places', 'winter',
    ['#e0fbfc', '#caf0f8'], '#ffffff',
    ['#90e0ef', '#0077b6', '#03045e', '#ef476f', '#ffd166', '#2a9d8f', '#9d4edd', '#e4572e'],
    'snowman',
    ['moon', 'star', 'balloon', 'kite', 'gull', 'flag', 'sign'],
    ['snowman', 'pine', 'house', 'lamp', 'owl', 'cat', 'hat'],
    ['igloo', 'sled', 'candle', 'mushroom', 'teapot', 'crate', 'barrel']),
];

export const LIBRARY_THEMES = [...new Set(TEMPLATES.map((t) => t.theme))];
export const CASES_PER_TEMPLATE =
  LIBRARY_LAYOUTS.length * LIBRARY_PALETTES.length * LIBRARY_TIERS.length;
export const LIBRARY_CASE_COUNT = TEMPLATES.length * CASES_PER_TEMPLATE;

// Case index <-> (template, layout, palette, tier), tier fastest-varying so
// neighbouring cases in the Atlas are the same painting at three difficulties.
export function libraryCaseSpec(index) {
  const i = ((Math.floor(index) % LIBRARY_CASE_COUNT) + LIBRARY_CASE_COUNT) % LIBRARY_CASE_COUNT;
  const tier = i % LIBRARY_TIERS.length;
  const paletteVariant = Math.floor(i / LIBRARY_TIERS.length) % LIBRARY_PALETTES.length;
  const layout = Math.floor(i / (LIBRARY_TIERS.length * LIBRARY_PALETTES.length))
    % LIBRARY_LAYOUTS.length;
  const templateIndex = Math.floor(
    i / (LIBRARY_TIERS.length * LIBRARY_PALETTES.length * LIBRARY_LAYOUTS.length));
  const template = TEMPLATES[templateIndex];
  const tierSpec = LIBRARY_TIERS[tier];
  return {
    index: i,
    id: `atlas-${i + 1}`,
    templateIndex, template, layout, paletteVariant, tier,
    layoutSpec: LIBRARY_LAYOUTS[layout],
    paletteSpec: LIBRARY_PALETTES[paletteVariant],
    tierSpec,
    count: tierSpec.count,
    seconds: tierSpec.seconds,
    palette: paletteFor(template, paletteVariant),
    title: `Atlas #${i + 1}`,
  };
}

function shade(hex, f) {
  const c = [1, 3, 5].map((i) => Math.min(255, Math.max(0,
    Math.round(parseInt(hex.slice(i, i + 2), 16) * f))));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Palette variants are real recolours, not relabels: rotation remaps every
// object's colour, dusk darkens the whole set, inverted reverses and lifts it.
export function paletteFor(template, variant) {
  const p = template.palette;
  switch (variant % LIBRARY_PALETTES.length) {
    case 1: return p.map((_, i) => p[(i + 3) % p.length]);
    case 2: return p.map((hex, i) => shade(hex, i % 2 ? 0.72 : 0.85));
    case 3: return p.slice().reverse().map((hex) => shade(hex, 1.18));
    default: return p.slice();
  }
}

function skyFor(template, variant) {
  const [a, b] = template.sky;
  switch (variant % LIBRARY_PALETTES.length) {
    case 1: return [b, a];
    case 2: return [shade(a, 0.78), shade(b, 0.82)];
    case 3: return [shade(b, 1.1), shade(a, 1.06)];
    default: return [a, b];
  }
}

const SYMBOL_KINDS = new Set(['sign', 'book', 'clock', 'block', 'bottle', 'jar', 'vase']);
const COLS = [62, 152, 242, 332, 422, 512];
const ROWS = [64, 140, 216, 292, 368, 444];

// Composition rules per backdrop family: where the eye is led (focal
// pull), how the horizon bows, and which corner stays quiet (negative
// space). This is what stops the Atlas reading as a 6x6 spreadsheet:
// slots start on the grid only as a fairness scaffold, then composition
// + organic jitter + relaxation move them into an authored-feeling
// arrangement, still seeded and still spacing-verified by test.mjs.
const COMPOSITION = {
  harbor:     { focal: [0.62, 0.42], bow: 18, quiet: 'tl', drift: 10 },
  reef:       { focal: [0.4, 0.55],  bow: -14, quiet: 'tr', drift: 14 },
  shelf:      { focal: [0.5, 0.45],  bow: 0,  quiet: null, drift: 5 },
  library:    { focal: [0.44, 0.4],  bow: 0,  quiet: 'tl', drift: 5 },
  bakery:     { focal: [0.56, 0.5],  bow: 6,  quiet: null, drift: 7 },
  workshop:   { focal: [0.48, 0.46], bow: 0,  quiet: 'tr', drift: 6 },
  greenhouse: { focal: [0.5, 0.38],  bow: -20, quiet: null, drift: 9 },
  platform:   { focal: [0.66, 0.52], bow: 4,  quiet: 'tl', drift: 12 },
  observatory:{ focal: [0.42, 0.34], bow: -16, quiet: 'br', drift: 8 },
  orchard:    { focal: [0.38, 0.48], bow: 22, quiet: 'tr', drift: 11 },
  winter:     { focal: [0.58, 0.44], bow: 16, quiet: 'tl', drift: 10 },
  desert:     { focal: [0.64, 0.5],  bow: 24, quiet: 'tl', drift: 13 },
  hall:       { focal: [0.5, 0.42],  bow: -12, quiet: null, drift: 6 },
  market:     { focal: [0.46, 0.52], bow: 8,  quiet: 'tr', drift: 10 },
  festival:   { focal: [0.5, 0.36],  bow: -18, quiet: null, drift: 10 },
  rooftop:    { focal: [0.4, 0.44],  bow: 12, quiet: 'br', drift: 11 },
};
const QUIET_CORNERS = { tl: [70, 60], tr: [506, 60], br: [506, 440], bl: [70, 440] };

function slotPos(layout, col, row, rng, comp) {
  let x = COLS[col];
  let y = ROWS[row];
  if (layout === 1) { // arc: centre columns rise, edges sink
    y += Math.round((Math.abs(col - 2.5) - 1.25) * 16);
    x += row % 2 ? 18 : -18;
  } else if (layout === 2) { // colonnade: columns stagger vertically
    y += (col % 2 ? 21 : -21);
    x += (col - 2.5) * 7;
  } else if (layout === 3) { // diagonal bands
    x += (row - 2.5) * 14;
    y += (col - 2.5) * 8;
  }
  // horizon bow: rows curve like a painted hill / proscenium
  const u = col / 5;
  y += Math.round(comp.bow * (1 - Math.pow(2 * u - 1, 2)) * (0.4 + row / 8));
  // focal pull: slots lean a few px toward the composition's focal point
  x += (comp.focal[0] * 576 - x) * 0.045;
  y += (comp.focal[1] * 500 - y) * 0.04;
  // organic jitter — wide enough to break the grid, bounded so the
  // relaxation below can always restore fair spacing
  x += (rng() - 0.5) * 52;
  y += (rng() - 0.5) * 40;
  // seeded drift clusters: neighbours share a sway so groups form
  x += Math.sin(row * 1.7 + col * 0.6) * comp.drift * 0.5;
  y += Math.cos(col * 1.3 + row * 0.5) * comp.drift * 0.35;
  // negative space: ease slots out of the quiet corner
  if (comp.quiet) {
    const [qx, qy] = QUIET_CORNERS[comp.quiet];
    const d = Math.hypot(x - qx, y - qy);
    if (d < 150) {
      const push = (150 - d) * 0.32;
      x += ((x - qx) / (d || 1)) * push;
      y += ((y - qy) / (d || 1)) * push;
    }
  }
  return [
    Math.min(538, Math.max(38, x)),
    Math.min(460, Math.max(42, y)),
  ];
}

// Relaxation: push apart any pair closer than MIN_GAP so organic jitter
// never hides one object behind another or makes clicks ambiguous.
// Deterministic (fixed iteration count, no rng), hero excluded by size.
const MIN_GAP = 56;
function relax(objects, fixed = -1, gap = MIN_GAP) {
  for (let iter = 0; iter < 90; iter++) {
    let moved = false;
    for (let i = 0; i < objects.length; i++) {
      for (let j = i + 1; j < objects.length; j++) {
        const a = objects[i], b = objects[j];
        const need = (i === fixed || j === fixed) ? Math.max(gap, 74) : gap;
        let dx = b[1] - a[1], dy = b[2] - a[2];
        let d = Math.hypot(dx, dy);
        if (d >= need) continue;
        if (d < 0.01) { dx = (j - i) || 1; dy = 1; d = Math.hypot(dx, dy); }
        const total = need - d + 0.6;
        // fixed object (the hero) does not move; the other takes it all
        const wa = i === fixed ? 0 : j === fixed ? 1 : 0.5;
        const wb = j === fixed ? 0 : i === fixed ? 1 : 0.5;
        a[1] -= (dx / d) * total * wa; a[2] -= (dy / d) * total * wa;
        b[1] += (dx / d) * total * wb; b[2] += (dy / d) * total * wb;
        moved = true;
      }
    }
    for (const o of objects) {
      o[1] = Math.min(538, Math.max(38, o[1]));
      o[2] = Math.min(460, Math.max(42, o[2]));
    }
    if (!moved) break;
  }
  for (const o of objects) { o[1] = Math.round(o[1]); o[2] = Math.round(o[2]); }
}

// Build one library painting (scene object in the same shape as data.js
// SCENES entries) for a case spec. `rng` is supplied by the engine so this
// module stays free of engine imports. Object slots use the authored zone
// pools, cycled through a seeded shuffle so every pool kind actually appears
// and no row repeats a kind back-to-back.
export function buildLibraryScene(spec, rng) {
  const { template, layout, paletteVariant } = spec;
  const palette = spec.palette;
  // Near-white palette entries are never assigned to an object: on a pale sky
  // the object would read as already-vanished on both panels.
  const usableColours = palette.map((_, i) => i)
    .filter((i) => luminance(palette[i]) < 0.86);
  const colourPool = usableColours.length ? usableColours : palette.map((_, i) => i);

  const zoneQueues = template.zones.map((zone) => {
    const queue = [];
    return () => {
      if (!queue.length) {
        queue.push(...zone.pool);
        for (let i = queue.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [queue[i], queue[j]] = [queue[j], queue[i]];
        }
      }
      return queue.pop();
    };
  });

  const comp = COMPOSITION[template.backdrop] || COMPOSITION.market;
  const objects = [];
  for (let row = 0; row < ROWS.length; row++) {
    const zoneIndex = row < 2 ? 0 : row < 4 ? 1 : 2;
    const zone = template.zones[zoneIndex];
    for (let col = 0; col < COLS.length; col++) {
      const kind = zoneQueues[zoneIndex]();
      const [x, y] = slotPos(layout, col, row, rng, comp);
      // Depth layers: back rows smaller, front rows larger, plus a wide
      // per-object scale spread so no two neighbours match — painted
      // scenes vary scale, spreadsheets don't. Clamped >= 30 so every
      // object stays forgeable/fair.
      const depth = 0.8 + (row / 5) * 0.42;
      const spread = 0.82 + rng() * 0.4;
      const base = zone.size[0] + rng() * (zone.size[1] - zone.size[0]);
      const size = Math.round(Math.min(68, Math.max(30, base * depth * spread)));
      const colour = colourPool[Math.floor(rng() * colourPool.length)];
      const symbol = SYMBOL_KINDS.has(kind) ? Math.floor(rng() * 4) : 0;
      objects.push([kind, x, y, size, colour, symbol]);
    }
  }
  relax(objects);

  // Hero piece: one centre slot becomes the template's signature object,
  // large enough to anchor the painting (and still forgeable, <= 120).
  // It sits at the composition focal point (nudged), not dead centre.
  const heroSlot = [14, 15, 20, 21][Math.floor(rng() * 4)];
  const hero = objects[heroSlot];
  hero[0] = template.hero;
  hero[1] = Math.round(Math.min(500, Math.max(76,
    hero[1] * 0.55 + comp.focal[0] * 576 * 0.45)));
  hero[2] = Math.round(Math.min(420, Math.max(84,
    hero[2] * 0.55 + comp.focal[1] * 500 * 0.45)));
  hero[3] = 86 + Math.floor(rng() * 15); // 86..100
  hero[5] = SYMBOL_KINDS.has(template.hero) ? Math.floor(rng() * 4) : 0;
  // Re-relax around the (larger, moved) hero, hero fixed, wider berth.
  relax(objects, heroSlot);

  return {
    name: template.name,
    sub: `Atlas · ${template.theme} · ${spec.layoutSpec.name} · ${spec.paletteSpec.name}`,
    sky: skyFor(template, paletteVariant),
    ground: template.ground,
    backdrop: template.backdrop,
    // Foreground occluders (edge-only, identical both panels): an arch /
    // branch / drape silhouette that frames the painting. Seeded by
    // template+layout in render.js; never covers the playfield centre.
    occluder: ['arch', 'branch', 'drape', 'shelf-edge'][(layout + template.id.length) % 4],
    objects,
  };
}
