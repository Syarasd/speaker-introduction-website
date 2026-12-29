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

**First person.** The button beside the cameras puts you on the street. Walk through the whole hotel, up the stairs to the
roof, and take it apart with a bazooka, a rocket launcher and C4, with or without an earthquake.

| | Keyboard and mouse | PS5 controller | Touch |
| --- | --- | --- | --- |
| Move, look | WASD, mouse | left stick, right stick | thumb stick, drag |
| Run, jump, crouch, fly | Shift, Space, Ctrl, F | push the stick, cross, circle, right stick click | push the stick, Jump, Fly |
| Fire or plant, aim | left, right button | R2, L2 | Fire |
| Weapon, pick up, set off | 1-3, E, R | triangle, square, L1 | Weapon, Pick up, Detonate |
| Free the mouse, leave | M, Esc | options | Leave |

If the view ever moves by itself, press "Controller on" in the panel to turn the controller off.

C4 sticks to what you aim at and moves with it. The small plan shows every column on the floor, its charges and its damage.
Charges go off all at once, one by one, or in order with 0 to 2 seconds between them. Power runs from 1 to 10 on a simple
game scale; it says nothing about real explosives.

**Game and Accurate.** Both use the same building solver and the same time step. Accurate works out every lump of concrete;
a collapse then takes longer than it lasts, the page says so ("Calculating, 1/15 speed") and plays it back at normal speed
when it is done. Game has fewer loose pieces, so that a collapse stays close to real time.

**Performance.** Shows the frame rate and runs a stress test: C4 on all lobby columns of the standard 1970s hotel, then the
worst earthquake. "Copy results" gives you the numbers as text.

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
| Solver for loose concrete in C: contacts, friction, bars, what is held up | `native/rigid.c`, `src/physics/rigid.js`, `support.js` |
| Several processor cores with the same result as one | `src/physics/crew.js` |
| Grain, cracks by weight and by blows, lumps on their bars | `src/physics/breaking.js` |
| Blasts and charges | `src/physics/blast.js` |
| Walking, weapons, the inside of the hotel near you | `src/player/` |
| Carved concrete, bent members, bars | `src/view/rcfield.js`, `rcmember.js`, `members.js`, `pieces.js` |
| Rubble, settled dust, loose objects | `src/view/rubbleview.js`, `dust.js`, `things.js` |
| Test bench | `src/bench/`, `src/physics/bench.js` |

**Members.** A column or beam starts as an elastic line with hinges. Once it leaves the elastic range, each end becomes a
section of cover, core and individual bars, each with its own stress and history. Bars yield, harden, bow outward when
the cover next to them has gone, and snap. Ties open as the core swells. A column that is too weak in shear gets a
diagonal crack and slides along it. Joint blocks shear, crack in an X, crumble and can sink under the column.

**Breaking.** Concrete is a solid from which the solver's damage carves material. When a member breaks, that shape is cut
along its crack, and the parts stay tied by the bars that still hold. Pieces break again by the energy of each impact.

**Resting.** A piece may only rest when the forces that carry it lead down to something firm: the ground, a floor that stands
still, or pieces that are themselves held up. When a support goes, everything on it falls at once.

**Blasts.** A pulse of pressure goes outward, fades with distance and is mostly stopped by walls and floors. It acts as a push on
members, joints, floors, walls, windows and loose things; the damage model decides what breaks. Close by, concrete is
crushed and thrown out along its grain, and the bars stay.

**Rubble.** Large pieces are rigid bodies. Pieces of 10 to 45 cm fly on curves that are sent once, so tens of thousands
are cheap and a replay is exact. Finer material is a layer that fills the
room between the pieces, carries what falls on it, and slides at 29 degrees. A ledger
follows every kilogram. A floor comes down until the concrete that really lies under it holds it: each piece carries no
more than what makes it punch through the slab, and the landing speed has to be used up first. Pieces at rest are frozen and wake when something disturbs them.

The solver steps explicitly in a Web Worker, with a time step taken from the stiffest part of the building (0.5 ms for
the two standard hotels). If the computer cannot keep up, the simulation runs slower than real time and says so; the
step never grows. How to put the page on a website, and
the two headers that let several cores work on it, is in `docs/upload.md`.

## Building and checking

```
npm install
npm run wasm     # only after changing native/frame.c; needs clang and wasm-ld
npm run build    # writes index.html and bench.html
npm test         # headless checks, about half an hour on four cores; `node tests/run-all.mjs bench,field` runs a part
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
