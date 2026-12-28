// Reinforcement: which bars and ties a member has, and the fibre section the solver uses for its ends.
// Bars follow from the steel ratio and tie spacing on the sliders. For the 0.85 m lobby column that gives
// 12 bars of 29 mm in the 1970s hotel and 20 bars of 32 mm in the modern one.
export const COVER = 0.05;
export const NCF = 44, NBF = 24, NTIE = 56;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Stress at which a bar with only 15 cm in the joint slides out: bond of about 1.0 x sqrt(concrete strength) on its surface. */
export const pullOut = (props, d) => Math.min(props.fy, (4 * Math.sqrt(props.fc / 1e6) * 1e6 * 0.15) / d);
/** Bars around the edge of a b x b column. */
export function columnBars(b, rho, tieBar) {
  const As = rho * b * b, n = clamp(4 * Math.round(As / 4 / 0.00073), 8, NBF), d = Math.sqrt((4 * As) / (Math.PI * n)), r = b / 2 - COVER - tieBar - d / 2, side = n / 4, bars = [];
  for (let s = 0; s < 4; s++) for (let i = 0; i < side; i++) { const t = -1 + (2 * i) / side, [u, v] = s === 0 ? [t, -1] : s === 1 ? [1, t] : s === 2 ? [-t, 1] : [-1, -t]; bars.push({ y: u * r, z: v * r, d, corner: i === 0 }); }
  return bars;
}
/** Top and bottom bars of a beam web b x h (y up, 0 at mid-depth). */
export function beamBars(b, h, top, bottom, tieBar) {
  const row = (As, y) => { const n = clamp(Math.round(As / 0.00055), 2, 8), d = Math.sqrt((4 * As) / (Math.PI * n)), r = b / 2 - COVER - tieBar - d / 2; return Array.from({ length: n }, (_, i) => ({ y: y > 0 ? h / 2 - COVER - tieBar - d / 2 : -h / 2 + COVER + tieBar + d / 2, z: n === 1 ? 0 : -r + (2 * r * i) / (n - 1), d, corner: i === 0 || i === n - 1 })); };
  return [...row(top, 1), ...row(bottom, -1)];
}

export const SECTION_FIELDS = (() => { const f = {}; let o = 0; const add = (n, k = 1) => { f[n] = o; o += k; };
  add('nc'); add('nb'); add('y', NCF); add('z', NCF); add('A', NCF); add('cover', NCF); add('by', NBF); add('bz', NBF); add('bA', NBF); add('bd', NBF);
  for (const n of ['fc', 'ec0', 'esp', 'ecu', 'K', 'ecc', 'eccu', 'Ec', 'Es', 'fy', 'H', 'fu', 'esu', 'efat', 'Lp', 's', 'grow', 'ebc', 'Lb', 'tieOpen', 'pull']) add(n); add('near', NBF); add('spare', 3); f.size = o; return f; })();

/** Fills one Section struct. q: { b, h, bars, props, L, ax } with props from model.properties(). */
export function writeSection(o, { b, h, bars, props, L, ax = 0.3, flange = 0, pull = 0 }) {
  const F = SECTION_FIELDS, c = COVER + 0.008, ey = [-h / 2, -h / 2 + c, -h / 4 + c / 2, 0, h / 4 - c / 2, h / 2 - c, h / 2], ez = [-b / 2, -b / 2 + c, -b / 4 + c / 2, 0, b / 4 - c / 2, b / 2 - c, b / 2];
  let n = 0; o.fill(0); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { o[F.y + n] = (ey[i] + ey[i + 1]) / 2; o[F.z + n] = (ez[j] + ez[j + 1]) / 2; o[F.A + n] = (ey[i + 1] - ey[i]) * (ez[j + 1] - ez[j]); o[F.cover + n] = i === 0 || i === 5 || j === 0 || j === 5 ? 1 : 0; n++; }
  if (flange) for (const s of [-1, 1]) { o[F.y + n] = h / 2 - 0.02; o[F.z + n] = s * (b / 2 + flange / 4); o[F.A + n] = (flange / 2) * 0.16; o[F.cover + n] = 0; n++; }
  o[F.nc] = n; o[F.nb] = bars.length; bars.forEach((q, i) => { o[F.by + i] = q.y; o[F.bz + i] = q.z; o[F.bd + i] = q.d; o[F.bA + i] = (Math.PI * q.d * q.d) / 4; });
  bars.forEach((q, i) => { let best = 1e9; for (let c = 0; c < n; c++) if (o[F.cover + c] > 0.5) { const r = (o[F.y + c] - q.y) ** 2 + (o[F.z + c] - q.z) ** 2; if (r < best) { best = r; o[F.near + i] = c; } } });
  const { fc, fy, tieArea, tieSpacing: s } = props, bc = b - 2 * COVER, d = bars[0].d, close = s <= 0.16;
  // Confinement after Mander: ties work through the bars they hold; without crossties only the corners are held.
  const rx = tieArea / (s * bc), gap = close ? bars.length * Math.pow((4 * bc) / bars.length, 2) : 4 * bc * bc, ke = clamp((1 - s / (2 * bc)) ** 2 * (1 - gap / (6 * bc * bc)), 0.05, 0.9), fl = ke * rx * fy;
  const K = clamp(-1.254 + 2.254 * Math.sqrt(1 + (7.94 * fl) / fc) - (2 * fl) / fc, 1, 1.8);
  const set = { fc, ec0: 0.002, esp: 0.0055, ecu: 0.005, K, ecc: 0.002 * (1 + 5 * (K - 1)), eccu: 0.004 + (1.5 * 1.4 * 2 * rx * fy * 0.12) / (fc * K) /* Mander's limit is about a third too cautious for columns */, Ec: 4700e6 * Math.sqrt(fc / 1e6), Es: 200e9, fy, fu: 1.5 * fy, H: (0.5 * fy) / 0.1, esu: 0.125, efat: 0.05,
    Lp: Math.max(0.45 * h, 0.08 * (L / 2) + 0.022 * (fy / 1e6) * d), s,
    // tension growth after which a bar buckles when it is pressed back (Feng, Kowalsky & Nau 2015)
    grow: Math.max(0.003, 0.03 + (700 * 2 * rx * fy) / 200e9 - 0.1 * ax), ebc: clamp(0.003 * Math.pow(10.3 / (s / d), 2), 0.0025, 0.05), Lb: s > 0.2 ? 2 * s : Math.max(3.4 * s, 10 * d), tieOpen: close ? 0.012 : clamp(0.007 * (0.3 / s), 0.005, 0.03), pull };
  for (const k in set) o[F[k]] = set[k]; set.near = bars.map((_, i) => o[F.near + i]); return set;
}
/** Views into one Detail struct of the solver. */
export const END_SIZE = 12 + NCF * 2 + NBF * 9;
export const DETAIL = { type: 0, elem: 1, end: (s) => 2 + s * END_SIZE, phi: 0, u: 2, fe: 3, off: 5, M: 7, N: 9, health: 10, dil: 11, cells: 12, bars: 12 + NCF * 2 };
