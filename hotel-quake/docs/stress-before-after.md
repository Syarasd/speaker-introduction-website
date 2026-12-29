# Stress test before and after

Same scene, same machine (4 virtual processor cores at 2.1 GHz, no graphics card). 18-floor 1970s hotel, all lobby columns gone,
then the worst earthquake.

## Physics alone (time for one step of 8 ms)

| | Before | Game, 4 cores | Game, 1 core | Accurate, 4 cores |
| --- | --- | --- | --- | --- |
| Average step | 67.5 ms | 16.4 ms | 25.5 ms | 144 ms |
| Longest step | 240 ms | 75 ms | 78 ms | 373 ms |
| Slowest second | 17.4 times slower than real time | 3.9 | 6.7 | 27.2 |
| Average speed | 0.12 of real time | 0.49 | 0.31 | 0.06 |
| Large pieces at the end | 7,074 | 4,651 | 4,651 | 37,365 |

Accurate mode is slower than before because it breaks the hotel into five times as many pieces. It calculates first and plays
the collapse back at normal speed.

## In the page (software rendering, 640 x 400, medium quality)

| | Before | After |
| --- | --- | --- |
| Frames per second, average / lowest | 0.5 / 0.3 | 1.6 / 0.9 |
| Longest freeze | 4,503 ms | 1,404 ms |
| Most triangles | 18,777,870 | 980,320 |
| Most draw calls | 547 | 311 |
| Page work per frame, average / longest | 10 / 447 ms | 13.4 / 74 ms |
| Page memory | 441 MB | 670 MB |

Frames per second and freezes come from drawing without a graphics card. They say how the versions compare, not how fast the
page is on a real computer. For that, press Performance, Stress test, Copy results on the device itself.
