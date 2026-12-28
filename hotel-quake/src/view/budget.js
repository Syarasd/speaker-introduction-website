// Work that can wait (carving, sorting, building shapes) is done in small portions. Each picture has a few milliseconds for
// all of it together; what does not fit is done in the next ones.
export const budget = { t0: 0, most: 7, begin() { this.t0 = performance.now(); }, over() { return performance.now() - this.t0 > this.most; } };
