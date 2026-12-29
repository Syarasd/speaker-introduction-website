export const MAXB = 48000; // rigid bodies the solver can hold at one time
export const MAXU = 262144; // rigid bodies there can have been in one run: the renderer and the recording keep them apart by this number
// Small rubble: grid of the granular layer (m), share of solid in loose rubble, natural slope, number of small pieces,
// and how much more numerous pieces of half the size are (2^2.46 = 5.5).
export const CELL = 0.5, SOLID = 0.62, TALUS = Math.tan((29 * Math.PI) / 180), MAXSMALL = 200000, FRACTAL = 1.8;
