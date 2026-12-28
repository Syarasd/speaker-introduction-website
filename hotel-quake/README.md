# Hotel Paloma earthquake simulator

A reinforced-concrete hotel that you can design, shake and bring down. Open `index.html` by double-clicking it. It is
one file, works offline and needs a browser with WebGL 2 (any current Chrome, Edge, Firefox or Safari).
`bench.html` is a second page: one column and its joints on a laboratory test bench.

It is a simulation for learning, not for engineering decisions.

## Using it

**Earthquake.** Pick a preset or set magnitude, distance, ground, direction and intensity, then Start earthquake.
"New earthquake" keeps the settings and draws a different record.

**Building.** Sliders set the size (3 to 40 floors, 3 to 12 bays), the structure (column and beam size, concrete, steel,
ties, lobby, core walls) and the shape (rectangle, L or U). While you drag you see a quick preview; when you let go the
solver is rebuilt and shows height, weight, sway period and expected speed. "1970s concrete" and "Modern code" set the
sliders. A random building can be drawn again from its seed.

**Shake table.** Set amplitude and frequency while it runs, or drag the pad to shove the ground. The red mark on the
frequency slider is the hotel's own frequency. PS5 controller: left stick shoves, right stick sets amplitude and
frequency, cross starts and stops, circle pauses, triangle changes camera.

**Always there.** Stop, pause, reset, speed (1x to 0.05x), aftershock on the damaged hotel, and replay, which can be
scrubbed and watched from any camera. Keys: space pauses, 1-6 pick a camera. The quality setting changes only the picture.

## How it works

| Part | File |
| --- | --- |
| The building description that everything else reads | `src/physics/building.js` |
| Ground motion (Boore's stochastic point-source method) | `src/physics/ground.js`, `motion.js` |
| Strengths, stiffnesses, masses | `src/physics/model.js` |
| 3D frame solver in C, compiled to WebAssembly | `native/frame.c` |
| Sections with cover, core and every bar; ties, diagonal cracks, joint blocks | `native/detail.h`, `src/physics/rebar.js`, `detailing.js` |
| Damage, collapse, floors landing on floors | `src/physics/sim.js` |
| Cutting broken parts, bars that hold them, breaking by impact | `src/physics/fragments.js`, `poly.js` |
| Small pieces, granular layer, room contents, weight ledger | `src/physics/rubble.js` |
| Carved concrete, bent members, bars | `src/view/rcfield.js`, `rcmember.js`, `members.js`, `pieces.js` |
| Rubble, settled dust, loose objects | `src/view/rubbleview.js`, `dust.js`, `things.js` |
| Test bench | `src/bench/`, `src/physics/bench.js` |

**Members.** A column or beam starts as an elastic line with hinges. Once it leaves the elastic range, each end becomes a
section of cover, core and individual bars, each with its own stress and history. Bars yield, harden, bow outward when
the cover next to them has gone, and snap. Ties open as the core swells. A column that is too weak in shear gets a
diagonal crack and slides along it. Joint blocks shear, crack in an X, crumble and can sink under the column.

**Breaking.** Concrete is a solid from which the solver's damage carves material. When a member breaks, that shape is cut
along its crack, and the parts stay tied by the bars that still hold. Pieces break again by the energy of each impact.

**Rubble.** Large pieces are rigid bodies. Pieces of 8 to 45 cm fly on curves that are sent once, so tens of thousands
are cheap and a replay is exact. Finer material is a layer that keeps its volume and slides at 35 degrees. A ledger
follows every kilogram. A floor comes down until the concrete that really lies under it holds it: each piece carries no
more than what makes it punch through the slab, and the landing speed has to be used up first. Pieces at rest are frozen and wake when something disturbs them.

The solver steps explicitly in a Web Worker, with a time step taken from the stiffest part of the building (0.5 ms for
the two standard hotels). If the computer cannot keep up, the simulation runs slower than real time and says so; the
step never grows. A full collapse is the heaviest moment and can run ten or more times slower than real time.

## Building and checking

```
npm install
npm run wasm     # only after changing native/frame.c; needs clang and wasm-ld
npm run build    # writes index.html and bench.html
npm test         # headless checks, about fifteen minutes on four cores; `node tests/run-all.mjs bench,field` runs a part
node tests/ui.mjs    # clicks through the controls in a real browser (Playwright)
node tests/shot.mjs out '[{"shot":"start"}]'   # screenshots
node tests/record.mjs run.json 1970 7.4 12 soft 1 30 2 "+0.5,+3,+30"   # a collapse without a browser ...
node tests/play.mjs run.json out '[{"frame":3,"shot":"a"}]'               # ... and pictures of its moments
node tests/rubble.mjs 1970 7.4 12 soft 1 30 2                        # one whole collapse: weight, volume, sizes, rest
node tests/replay.mjs run.json                                       # replay shows exactly the same rubble
node tests/scan.mjs 1970 7.4 12 soft 1 30 1       # era, magnitude, km, ground, intensity, direction, seed: how it fails
```

`assets/make_assets.py` rebuilds the textures from the original scans, which it expects in `.cache/`.

## Credits

three.js (MIT), Rapier (Apache-2.0), Barlow typeface (SIL OFL 1.1). Photo textures from ambientCG and the sky from
Poly Haven, both CC0.
