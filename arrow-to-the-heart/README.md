# Arrow to the heart

An 80-second 8-bit film: what an arrow does to a heart, and how it is treated. Chiptune music, captions on screen. Everything is drawn and played by the scripts here; there are no image or sound files.

- Watch: open `index.html` (Start, Space to pause, arrow keys to skip, M mute, F full screen).
- Make a video file: `node render.mjs out.mp4` (needs ffmpeg; about a minute). It writes `out.srt` too.

| File | Holds |
| --- | --- |
| `timeline.js` | Timing, captions, heartbeats, pulse, blood pressure. Edit words here. |
| `scenes.js` | The scenes, in order |
| `people.js`, `art.js` | Characters, hands, the heart, the arrow |
| `music.js` | The score (one line per bar), the sound chip, effects |
| `engine.js` | 320 x 180 palette screen, shapes, lettering |
| `film.js` | Joins scenes, status bar and caption box |

The clock is musical: 144 beats a minute, 48 bars, exactly 80 seconds. `drawFilm(seconds, pixels)` draws any moment.

Lettering is Press Start 2P (SIL Open Font License 1.1), stored as bitmaps in `engine.js`. Medical sources are linked on the page.
