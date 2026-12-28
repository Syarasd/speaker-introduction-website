# Hotel Paloma earthquake simulator

An 18-storey reinforced-concrete hotel that you can shake. Open `index.html` by double-clicking it. It is one
file, works offline and needs a browser with WebGL 2 (any current Chrome, Edge, Firefox or Safari).

It is a simulation for learning, not for engineering decisions.

## Using it

**Earthquake.** Pick a preset or set magnitude, distance, ground, direction and intensity, then Start earthquake.
"New earthquake" keeps the settings and draws a different record.

**Shake table.** Set amplitude and frequency while it runs, or drag the pad to shove the ground. The red mark on the
frequency slider is the hotel's own frequency. PS5 controller: left stick shoves, right stick sets amplitude and
frequency, cross starts and stops, circle pauses, triangle changes camera.

**Always there.** Stop, pause, reset, speed (1x to 0.05x), aftershock on the damaged hotel, and replay, which can be
scrubbed and watched from any camera. Keys: space pauses, 1-6 pick a camera. The quality setting changes only the picture.

## How it works

| Part | File |
| --- | --- |
| Ground motion (Boore's stochastic point-source method) | `src/physics/ground.js`, `motion.js` |
| Geometry, sections, strengths, masses of both hotels | `src/physics/model.js` |
| 3D frame solver in C, compiled to WebAssembly | `native/frame.c` |
| Natural periods from the stiffness and mass matrices | `src/physics/modal.js` |
| Damage, collapse, handover to rigid bodies, impact forces | `src/physics/sim.js` |
| Furniture in the 15th-floor room | `src/physics/interior.js` |
| Drawing, interface, sound | `src/view/`, `src/ui/` |

The solver has 1,512 beam-column members with 6 degrees of freedom per joint, 756 slab diagonals and about 1,000 wall
members. It steps explicitly at 0.5 ms in a Web Worker. If the computer cannot keep up, the simulation runs slower
than real time and says so; the step never grows.

## Building and checking

```
npm install
npm run wasm     # only after changing native/frame.c; needs clang and wasm-ld
npm run build    # writes index.html
npm test         # headless physics checks, about two minutes on four cores
node tests/ui.mjs    # clicks through the controls in a real browser (Playwright)
node tests/shot.mjs out '[{"shot":"start"}]'   # screenshots
node tests/scan.mjs 1970 7.4 12 soft 1 30 1       # era, magnitude, km, ground, intensity, direction, seed: how it fails
```

`assets/make_assets.py` rebuilds the textures from the original scans, which it expects in `.cache/`.

## Credits

three.js (MIT), Rapier (Apache-2.0), Barlow typeface (SIL OFL 1.1). Photo textures from ambientCG and the sky from
Poly Haven, both CC0.
