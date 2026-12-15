# The Second Draft — Every Wrong Click Lets the Forger Change One More Thing: 16 Paintings, 557 Objects (495 Forgeable), 48 Cases + Daily Draft + a 1,536-Case Atlas, 8 Forgery Tricks, 48 Achievements

[![make.fun · best-spot-the-difference-game-20261215-0400](https://make.fun/badge/best-spot-the-difference-game-20261215-0400.svg)](https://make.fun/bounty/best-spot-the-difference-game-20261215-0400?utm_source=github&utm_medium=readme&utm_campaign=best-spot-the-difference-game-20261215-0400)
[![rank](https://make.fun/badge/best-spot-the-difference-game-20261215-0400/Cloud-vvvvv/the-second-draft/rank.svg)](https://make.fun/bounty/best-spot-the-difference-game-20261215-0400/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-spot-the-difference-game-20261215-0400)
[![reward](https://make.fun/badge/best-spot-the-difference-game-20261215-0400/Cloud-vvvvv/the-second-draft/reward.svg)](https://make.fun/bounty/best-spot-the-difference-game-20261215-0400?utm_source=github&utm_medium=readme&utm_campaign=best-spot-the-difference-game-20261215-0400)

A spot-the-difference game where the forgery fights back. The right picture
is a forger's copy of the left. **Every wrong click lets the forger change
one more thing** — the remaining counter goes *up* — unless a wax seal
blocks him. Streaks of correct finds earn seals, so careful looking is both
your offence and your defence.

## Depth

- **16 paintings** — Harbor at First Light, The Herbalist's Shelf, Clocktower
  Market, Greenhouse Noon, Night Train Platform, Coral Reef Window, Bakery
  Window, Observatory Roof, Festival Street, Library Corner, Rooftop Garden,
  Toy Workshop, Autumn Orchard, Winter Village, Music Hall, Desert Caravan —
  each with its own palette, layered backdrop (far/mid/foreground planes,
  illustrated light and shade) and authored layout
- **557 objects** across the paintings (34–36 per painting, 495 of them
  forgeable — the rest are tiny details or hero pieces like the ferris wheel),
  drawn by 70 code painters: lighthouses, cats, bottles, owls, robots, turtles,
  telescopes, ferris wheels, windmills, snowmen, violins, camels and more,
  all animated identically on both panels
- **8 forgery tricks** — repainted colour, painted out, painted in from
  nowhere, mirrored, grown/shrunk, stripes-or-spots, changed mark or label,
  nudged from its place; differences are spaced so markers never overlap — shifted objects
  are placed clear of other differences — and the forger's extra changes
  prefer large, fair objects
- **48 campaign cases** (16 paintings × 3 drafts, 5–10 differences each,
  stars and separate progress per case, lit cases replayable from the menu)
  plus **Daily Draft** (one painting seeded by the date — the same for
  everyone that day, harder at weekends, streak flame + 7-day calendar),
  **Endless Forgery** (seeded, escalating), **Time Trial** (10 paintings,
  one 10-minute clock) and **Zen Viewing** (no timer, no forger)
- **The Forger's Atlas — 1,536 library cases**, honestly counted: 32 authored
  scene templates (six themes — Coast & Water, Indoors, Sky & Night, Garden
  & Wild, Town & Festival, Far Places — each with its own backdrop, sky,
  palette, hero piece and three layout zones with their own object pools)
  × 4 layout variants (Gallery Rows, The Arc, Colonnade, Diagonal Bands —
  each composed organically: focal pull, horizon bow, a quiet negative-
  space corner, wide seeded jitter, depth-layer scaling (back rows
  smaller, front rows larger) and spacing relaxation, so no case reads
  as a 6×6 grid; a foreground occluder — arch, branch, drape or shelf
  edge — frames every Atlas painting)
  × 4 palette variants (True Colours, Rotated Palette, Dusk Wash, Inverted
  Ink) × 3 difficulty tiers (Gentle 5 / Classic 7 / Master 9 differences).
  That is 128 generated paintings (32 templates × 4 layouts, 36 objects
  each), recoloured four ways and re-forged at three difficulties — not
  1,536 hand-painted scenes. `node test.mjs` verifies all 1,536 generated
  cases are distinct by signature (template + layout + palette + tier +
  which objects differ and how) and by full generated content, and samples
  308 of them across every template/layout/palette/tier for the same
  fairness rules as the campaign (spacing, size ≥ 30, no invisible
  mirror/mark/pattern tricks, forger can always move). Browse templates by
  theme in the Atlas, page through a template's 48 cases, play any of them;
  stars are saved per case
- **Hand-drawn illustration rendering** — every shape is redrawn with
  seeded wobbly ink outlines, double-stroke uneven line widths, faint
  sketch underdrawing lines, dry-brush broken ink, colour bleeding past
  the line, watercolor pigment pooling at the rim, cross-hatch shading
  on the shadow side, paper grain and a warm amber grade. Each object
  has its own stroke character (looser/drier/wetter hand) seeded from
  its identity. Panels are sprite- and backdrop-cached, so the richer
  pass stays smooth. The jitter is seeded from each object's stable
  identity, so both panels wobble identically and the hand-drawn pass can
  never fake a difference (verified: pixel-diff of identical panels is 0)
- **12 tools** chosen between paintings — extra hints, wax seals, slow ink,
  bigger lens, steady hand, score charm, keen eye and more
- **48 achievements** in six families with an achievements wall (progress
  bars per tier, press A), 7 gallery ranks, wax-seal economy, streak
  scoring, a purple brush-stroke sweep, ink splatter, stage shake, counter pop and a
  low thump when the forger moves (you see that he struck, never where),
  three-beat first-case onboarding (compare → wrong clicks feed him →
  streaks earn seals), hint rings, a ×2.1 magnifier lens,
  keyboard reticle play, colourblind-safe markers (forger-added finds get a
  dashed ring, pen badge and diamond pip — shape, not just colour),
  reduced-motion support, portrait phones get a
  full-screen rotated stage, touch drags and pinches inspect with the lens
  and never count as wrong clicks, pause/mute buttons for touch, ambient life in every painting (fireflies, petals,
  reef plankton, greenhouse light), synthesized WebAudio sound with
  low-ink ticking, progress saved in localStorage

## How to play

Click either picture where it differs from its twin. Green rings mark finds
(purple for a difference the forger added after your mistake); the counter
at the top shows how many remain. A wrong click costs 50 points and gives
the forger a move: he changes one more detail and the counter rises — a wax
seal, if you hold one, blocks him instead. Every 3 finds in a row earns a
seal. Find everything before the ink dries. Keys: H hint, Z magnifier, P pause,
arrows/WASD + Enter to mark with the reticle, Tab switches picture, M mute,
Esc back to the gallery, A achievements and L the Atlas (from the gallery). On touch, tap to
mark; drag to inspect with the lens without marking.

## Run

Static files, no build step, no network:

```sh
node serve.ts        # http://localhost:8080
node test.mjs        # 20 engine tests
node capture.mjs     # re-shoot screenshots + headless playthrough
```

Or open `game/index.html` through any static HTTP server.

## Layout

- `game/src/data.js` — 16 paintings, 557 object slots, tools, achievements
- `game/src/library.js` — 32 Atlas templates and the combinatorial case
  system (32 × 4 layouts × 4 palettes × 3 tiers = 1,536 cases)
- `game/src/engine.js` — case generation (campaign + Atlas), the forger's
  move, click logic (pure, runs under node for tests)
- `game/src/render.js` — 70 object painters and 16 layered scene backdrops
- `game/src/main.js` / `sound.js` — UI, modes, input, synthesized sound

MIT licensed. All names, art, sounds and levels are original.
