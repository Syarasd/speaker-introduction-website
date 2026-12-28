export const MAXB = 48000; // rigid-body slots, shared by the worker and the renderer
// Small rubble: grid of the granular layer (m), share of solid in loose rubble, natural slope, number of small pieces,
// and how much more numerous pieces of half the size are (2^2.46 = 5.5).
export const CELL = 0.5, SOLID = 0.62, TALUS = Math.tan((35 * Math.PI) / 180), MAXSMALL = 60000, FRACTAL = 2.46;
