// 3D reinforced-concrete frame solver: explicit time integration, 6 degrees of freedom per node.
//
//  * beam-column members: corotational (large displacement, so P-delta is built in), elastic
//    interior + lumped plastic hinges at both ends, axial force / biaxial moment interaction,
//    peak-oriented stiffness degradation, cyclic and in-cycle strength loss, shear slip,
//    axial crushing;
//  * axial members: slab diaphragm diagonals, partition-wall struts, core-wall panels;
//  * node-to-floor and node-to-ground contact with friction for floors that come down.
//
// Everything is SI (N, m, kg, s). The frame of reference moves with the ground, so the ground
// acceleration enters as an inertial load -m*ag on every node.
#define EXPORT(n) __attribute__((export_name(#n)))
typedef double d;
#define MAXAG 4096
extern unsigned char __heap_base;
static unsigned long heap_at;
/** Memory for one building: arrays are sized to it, so a small hotel stays small and a tall one fits. */
static void *take(unsigned long bytes) {
  if (!heap_at) heap_at = ((unsigned long)&__heap_base + 63) & ~63ul;
  void *p = (void *)heap_at; heap_at += (bytes + 63) & ~63ul;
  const unsigned long have = __builtin_wasm_memory_size(0) << 16;
  if (heap_at > have) __builtin_wasm_memory_grow(0, (heap_at - have + 65535) >> 16);
  return p;
}

static inline d dsqrt(d x) { return __builtin_sqrt(x); }
static inline d dabs(d x) { return __builtin_fabs(x); }
static inline d dmin(d a, d b) { return a < b ? a : b; }
static inline d dmax(d a, d b) { return a > b ? a : b; }
static inline d clampd(d x, d lo, d hi) { return x < lo ? lo : x > hi ? hi : x; }

// ---- nodes ------------------------------------------------------------------------------------
typedef d v3[3]; typedef d v4[4]; typedef d v9[9]; typedef int i6[6]; typedef int i4[4];
static v3 *restrict X, *restrict V, *restrict W, *restrict F, *restrict T; static v4 *restrict Q; static v9 *restrict R;
static v3 *FX, *TX;          // external load from debris, held over a batch of steps
static d *MASS, *INER;
static int *FIXED;                     // 0 free, 1 fixed to the ground, 2 removed
static int nn;

// ---- beam-column members ----------------------------------------------------------------------
typedef struct {
  // constants
  d L0, oi, oj, kA, kT;                     // 0  rest length, rigid end offsets, EA/L, GJ/L
  d fz11, fz12, fz22, fy11, fy12, fy22;     // 5  elastic end flexibilities
  d z01, z02;                               // 11 stress-free end rotations (gravity fixed-end moments)
  d Ms, h, Pm, P0, Nt;                      // 13 steel moment, depth, N-M balance load, squash load, tension yield
  d capP1, capN1, capP2, capN2, capL;       // 18 beam moment capacities by end and sign, lateral
  d tcap, tult, res, hard, tfrac, lam;      // 23 hinge backbone and cyclic energy capacity
  d Vc, Vs, ds, daLo, daHi, rs;             // 29 shear strength (concrete, ties), drift limits, residual
  d ec, rN;                                 // 35 crushing: shortening at which strength is gone, residual
  d bB, bA;                                 // 37 stiffness-proportional damping (bending, axial)
  d Vt;                                     // 39 shear carried by the ties
  // state
  d kz11, kz12, kz22, ky11, ky12, ky22;     // 40 current stiffness
  d up;                                     // 46 plastic axial deformation
  d p[4];                                   // 47 plastic hinge rotations z1 z2 y1 y2
  d gz, gy;                                 // 51 shear slip angles
  d hf[4];                                  // 53 hinge flexibility from stiffness degradation
  d pmx[4], pmn[4];                         // 57 extreme hinge rotations
  d Eh[2];                                  // 65 hinge energy per end
  d M[4], N, Tq;                            // 67 member forces z1 z2 y1 y2, axial, torsion
  d th[4], len, tw;                         // 73 previous deformations
  d dmax, dsi, sh, el;                      // 79 peak drift, drift at shear failure, crushing, stretching
  d fs, fn, f1, f2;                         // 83 remaining shear, axial and hinge strength (1 = intact)
  d Vn, Vd;                                 // 87 current shear strength and demand
  d Ep;                                     // 89 dissipated energy
  d Mc;                                     // 90 current moment capacity (columns)
  d drift, spare;                           // 91
} Elem;                                     // 93 doubles
static Elem *E;
static i6 *EN;                     // node i, node j, axis a, axis b, type (0 beam, 1 column), state (0 ok, 1 dead)
static int ne;

// ---- axial members ----------------------------------------------------------------------------
typedef struct {
  d L0, k, Fc, Ft, ey, eu, res, beta;       // 0 rest length, stiffness, strengths, strains where decline starts/ends
  d up, N, smax, f, Ep, len, cum, spare;    // 8 state
} Truss;
static Truss *TR;
static i4 *TN;                     // node i, node j, type (0 slab, 1 partition, 2 core wall), state (0 ok, 1 dead)
static int nt;

// ---- contacts ---------------------------------------------------------------------------------
typedef struct { d w[4], clr, k, pmax, sx, sz, fn, cap, soft, fs, spare; } Contact;
static Contact *C;
static i6 *CN;                     // node, four floor nodes (or -1 for ground), active
static int nc;

static d AG[MAXAG][3];
static d alphaM = 0, grav = 9.81;
static d energy[12];
static d react[3];
static d mu = 0.65;

EXPORT(init) void init(int nodes, int elems, int trusses, int contacts) {
  X = take(nodes * sizeof(v3)); V = take(nodes * sizeof(v3)); W = take(nodes * sizeof(v3)); F = take(nodes * sizeof(v3)); T = take(nodes * sizeof(v3));
  FX = take(nodes * sizeof(v3)); TX = take(nodes * sizeof(v3)); Q = take(nodes * sizeof(v4)); R = take(nodes * sizeof(v9));
  MASS = take(nodes * sizeof(d)); INER = take(nodes * sizeof(d)); FIXED = take(nodes * sizeof(int));
  E = take(elems * sizeof(Elem)); EN = take(elems * sizeof(i6)); TR = take(trusses * sizeof(Truss)); TN = take(trusses * sizeof(i4));
  C = take(contacts * sizeof(Contact)); CN = take(contacts * sizeof(i6));
}
EXPORT(ptr) void *ptr(int k) {
  switch (k) {
    case 0: return X; case 1: return Q; case 2: return V; case 3: return W; case 4: return F; case 5: return T;
    case 6: return FX; case 7: return TX; case 8: return MASS; case 9: return INER; case 10: return FIXED;
    case 11: return E; case 12: return EN; case 13: return TR; case 14: return TN; case 15: return C; case 16: return CN;
    case 17: return AG; case 18: return energy; case 19: return react; case 20: return R;
  }
  return 0;
}
EXPORT(sizes) int sizes(int k) { return k == 0 ? sizeof(Elem) / 8 : k == 1 ? sizeof(Truss) / 8 : sizeof(Contact) / 8; }
EXPORT(counts) void counts(int a, int b, int c, int e) { nn = a; ne = b; nt = c; nc = e; }
EXPORT(params) void params(d alpha, d g) { alphaM = alpha; grav = g; }

static void rotmat(int n) {
  d w = Q[n][0], x = Q[n][1], y = Q[n][2], z = Q[n][3]; d *r = R[n];
  // columns of R are the node's body axes: r[a], r[a+3], r[a+6] -> axis a components stored row-major by axis
  r[0] = 1 - 2 * (y * y + z * z); r[1] = 2 * (x * y + w * z); r[2] = 2 * (x * z - w * y);
  r[3] = 2 * (x * y - w * z); r[4] = 1 - 2 * (x * x + z * z); r[5] = 2 * (y * z + w * x);
  r[6] = 2 * (x * z + w * y); r[7] = 2 * (y * z - w * x); r[8] = 1 - 2 * (x * x + y * y);
}
EXPORT(updateRot) void updateRot(void) { for (int i = 0; i < nn; i++) rotmat(i); }

static inline void stiff2(d f11, d f12, d f22, d h1, d h2, d *k11, d *k12, d *k22) {
  d a = f11 + h1, b = f22 + h2, det = 1.0 / (a * b - f12 * f12);
  *k11 = b * det; *k22 = a * det; *k12 = -f12 * det;
}
EXPORT(refreshStiffness) void refreshStiffness(int e) {
  Elem *m = &E[e];
  stiff2(m->fz11, m->fz12, m->fz22, m->hf[0], m->hf[1], &m->kz11, &m->kz12, &m->kz22);
  stiff2(m->fy11, m->fy12, m->fy22, m->hf[2], m->hf[3], &m->ky11, &m->ky12, &m->ky22);
}

// Hinge strength left after the largest rotation (in-cycle softening) and the dissipated energy.
static inline d backbone(const Elem *m, d pm, d Eh, d My) {
  d g;
  if (pm <= m->tcap) g = 1 + m->hard * pm / m->tcap;
  else g = dmax(m->res, (1 + m->hard) * (1 - (pm - m->tcap) / (m->tult - m->tcap)));
  d c = Eh / (m->lam * m->tcap * My + 1e-9);
  if (c > 0) { c = dmin(c, 1); g *= 1 - (1 - m->res) * c * dsqrt(c); }
  return dmax(g, m->res * 0.5);
}

static inline d member(int e, d dt, d idt) {
  Elem *m = &E[e];
  const int i = EN[e][0], j = EN[e][1], a = EN[e][2] * 3, b = EN[e][3] * 3, column = EN[e][4];
  const d *ti = &R[i][a], *tj = &R[j][a], *bi = &R[i][b], *bj = &R[j][b];
  d dx = X[j][0] - X[i][0] - m->oj * tj[0] - m->oi * ti[0];
  d dy = X[j][1] - X[i][1] - m->oj * tj[1] - m->oi * ti[1];
  d dz = X[j][2] - X[i][2] - m->oj * tj[2] - m->oi * ti[2];
  const d l = dsqrt(dx * dx + dy * dy + dz * dz + 1e-12), il = 1 / l;
  const d cx = dx * il, cy = dy * il, cz = dz * il;
  // local axes: y' is the mean of the two end sections, made square to the chord
  d yx = bi[0] + bj[0], yy = bi[1] + bj[1], yz = bi[2] + bj[2];
  d dot = yx * cx + yy * cy + yz * cz;
  yx -= dot * cx; yy -= dot * cy; yz -= dot * cz;
  d iy = 1 / dsqrt(yx * yx + yy * yy + yz * yz + 1e-18);
  yx *= iy; yy *= iy; yz *= iy;
  const d zx = cy * yz - cz * yy, zy = cz * yx - cx * yz, zz = cx * yy - cy * yx;
  // end rotations relative to the chord
  d th[4];
  th[0] = ti[0] * yx + ti[1] * yy + ti[2] * yz;
  th[1] = tj[0] * yx + tj[1] * yy + tj[2] * yz;
  th[2] = -(ti[0] * zx + ti[1] * zy + ti[2] * zz);
  th[3] = -(tj[0] * zx + tj[1] * zy + tj[2] * zz);
  const d tw = (bj[0] - bi[0]) * zx + (bj[1] - bi[1]) * zy + (bj[2] - bi[2]) * zz;

  d dEp = 0;
  // ---- axial: elastic, yields in tension, crushes in compression with loss of strength ----
  d N = m->kA * (l - m->L0 - m->up);
  const d d1 = th[0] * th[0] + th[2] * th[2], d2 = th[1] * th[1] + th[3] * th[3];
  const d dr = dsqrt(d1 > d2 ? d1 : d2);
  m->drift = dr;
  if (dr > m->dmax) m->dmax = dr;
  d fn = 1 - m->sh / (m->ec * m->L0);
  d fs = 1;
  if (column) {
    const d ax = clampd(-N / m->P0, 0, 0.6) / 0.6;
    const d da = m->daHi + (m->daLo - m->daHi) * ax;
    const d dsi = m->dsi, daE = dsi + dmax(da - m->ds, 0.3 * m->ds);
    if (m->dmax > dsi) fs = dmax(m->rs, 1 - (1 - m->rs) * (m->dmax - dsi) / (daE - dsi));
    if (m->dmax > daE) fn -= (m->dmax - daE) / (0.6 * daE);
  }
  if (fn < m->rN) fn = m->rN;
  if (fn > m->fn) fn = m->fn;               // strength never comes back
  if (fs > m->fs) fs = m->fs;
  const d Nc = m->P0 * fn, Nt = m->Nt * dmax(0.05, dmin(1, fn * 1.2));
  if (N < -Nc) { d u = (N + Nc) / m->kA; m->up += u; m->sh -= u; dEp += Nc * -u; N = -Nc; }
  else if (N > Nt) { d u = (N - Nt) / m->kA; m->up += u; m->el += u; dEp += Nt * u; N = Nt; }

  // ---- bending: elastic interior with plastic hinges ----
  d ez1 = th[0] - m->z01 - m->p[0] - m->gz, ez2 = th[1] - m->z02 - m->p[1] - m->gz;
  d ey1 = th[2] - m->p[2] - m->gy, ey2 = th[3] - m->p[3] - m->gy;
  d M[4] = { m->kz11 * ez1 + m->kz12 * ez2, m->kz12 * ez1 + m->kz22 * ez2,
             m->ky11 * ey1 + m->ky12 * ey2, m->ky12 * ey1 + m->ky22 * ey2 };

  // Loading again after passing through zero moment aims at the previous peak (Clough model):
  // the hinge gets softer the further it has rotated before.
  int soft = 0;
  for (int k = 0; k < 4; k++) if (M[k] * m->M[k] < 0 && (m->pmx[k] > 1e-6 || m->pmn[k] < -1e-6 || m->hf[k] > 0)) {
    d cap = column ? m->Mc : (k == 0 ? (M[k] > 0 ? m->capP1 : m->capN1) : k == 1 ? (M[k] > 0 ? m->capP2 : m->capN2) : m->capL);
    cap *= (k & 1) ? m->f2 : m->f1;
    d gap = M[k] > 0 ? m->pmx[k] - m->p[k] : m->p[k] - m->pmn[k];
    // stored spring energy at (almost) zero moment is negligible, so no energy jump here
    m->hf[k] = gap > 0 ? gap / (cap + 1) : 0;
    soft = 1;
  }
  if (soft) {
    refreshStiffness(e);
    M[0] = m->kz11 * ez1 + m->kz12 * ez2; M[1] = m->kz12 * ez1 + m->kz22 * ez2;
    M[2] = m->ky11 * ey1 + m->ky12 * ey2; M[3] = m->ky12 * ey1 + m->ky22 * ey2;
  }

  d Mc = 0;
  if (column) {
    if (N < 0) { const d r = dmin(1, -N / m->Pm); Mc = m->Ms * (1 - r * r) + 0.5 * -N * m->h * (1 - r); }
    else Mc = m->Ms * dmax(0.02, 1 - N / m->Nt);
    Mc *= fn * 0.98 + 0.02;
    m->Mc = Mc;
  }
  for (int sweep = 0; sweep < 2; sweep++) for (int s = 0; s < 2; s++) {
    const int kz = s, ky = s + 2, oz = 1 - s, oy = 3 - s;
    const d f = s ? m->f2 : m->f1;
    d cz_, cy_, r;
    if (column) {
      cz_ = cy_ = Mc * f + 1;
      r = dsqrt(M[kz] * M[kz] + M[ky] * M[ky]) / cz_;
      if (r <= 1) continue;
    } else {
      cz_ = (s == 0 ? (M[kz] > 0 ? m->capP1 : m->capN1) : (M[kz] > 0 ? m->capP2 : m->capN2)) * f + 1;
      cy_ = m->capL * f + 1;
      if (dabs(M[kz]) <= cz_ && dabs(M[ky]) <= cy_) continue;
      r = 0;
    }
    const d tz = column ? M[kz] / r : clampd(M[kz], -cz_, cz_);
    const d ty = column ? M[ky] / r : clampd(M[ky], -cy_, cy_);
    const d kzz = s ? m->kz22 : m->kz11, kyy = s ? m->ky22 : m->ky11;
    const d dpz = (M[kz] - tz) / kzz, dpy = (M[ky] - ty) / kyy;
    m->p[kz] += dpz; m->p[ky] += dpy;
    const d w = tz * dpz + ty * dpy;
    dEp += w; m->Eh[s] += w;
    M[kz] = tz; M[ky] = ty; M[oz] -= m->kz12 * dpz; M[oy] -= m->ky12 * dpy;
    // Reloading reached the old peak: the soft spring turns into plastic rotation.
    int merged = 0;
    if (m->hf[kz] > 0 && dpz * tz > 0) { m->p[kz] += m->hf[kz] * tz; dEp += 0.5 * m->hf[kz] * tz * tz; m->hf[kz] = 0; merged = 1; }
    if (m->hf[ky] > 0 && dpy * ty > 0) { m->p[ky] += m->hf[ky] * ty; dEp += 0.5 * m->hf[ky] * ty * ty; m->hf[ky] = 0; merged = 1; }
    if (merged) refreshStiffness(e);
    d pm = 0;
    for (int q = kz; q <= ky; q += 2) {
      if (m->p[q] > m->pmx[q]) m->pmx[q] = m->p[q];
      if (m->p[q] < m->pmn[q]) m->pmn[q] = m->p[q];
      const d big = dmax(m->pmx[q], -m->pmn[q]);
      if (big > pm) pm = big;
    }
    d g = backbone(m, pm, m->Eh[s], column ? Mc : 0.5 * (m->capP1 + m->capN1));
    d *slot = s ? &m->f2 : &m->f1;
    if (pm <= m->tcap || g < *slot) *slot = g;
  }

  // ---- shear ----
  d Vz = (M[0] + M[1]) * il, Vy = (M[2] + M[3]) * il;
  if (column) {
    const d P = N < 0 ? -N : 0;
    const d Vn = (m->Vc * dsqrt(1 + P / m->Vs) + m->Vt) * fs + 1;
    const d Vt = dsqrt(Vz * Vz + Vy * Vy);
    m->Vn = Vn; m->Vd = Vt;
    if (Vt > Vn) {
      const d f = 1 - Vn / Vt, sz = m->kz11 + 2 * m->kz12 + m->kz22, sy = m->ky11 + 2 * m->ky12 + m->ky22;
      const d dgz = f * Vz * l / sz, dgy = f * Vy * l / sy;
      m->gz += dgz; m->gy += dgy;
      M[0] -= (m->kz11 + m->kz12) * dgz; M[1] -= (m->kz12 + m->kz22) * dgz;
      M[2] -= (m->ky11 + m->ky12) * dgy; M[3] -= (m->ky12 + m->ky22) * dgy;
      dEp += (M[0] + M[1]) * dgz + (M[2] + M[3]) * dgy;
      if (dr < m->dsi && dr > 0.002) m->dsi = dr;  // brittle: from now on strength falls with drift
      Vz = (M[0] + M[1]) * il; Vy = (M[2] + M[3]) * il;
    }
  }
  m->fs = fs; m->fn = fn;

  d Tq = m->kT * tw;
  const d Tcap = 0.25 * (column ? Mc + 1e4 : m->capL);
  Tq = clampd(Tq, -Tcap, Tcap);

  // ---- internal work and damping (proportional to the rate of elastic force, so it vanishes at yield) ----
  const d lim = 0.12 * (column ? Mc + 1e4 : m->capP1 + m->capN1);
  d D[4]; d dW = 0, dD = 0;
  for (int k = 0; k < 4; k++) {
    const d dth = th[k] - m->th[k];
    D[k] = clampd(m->bB * (M[k] - m->M[k]) * idt, -lim, lim);
    if (D[k] * dth < 0) D[k] = 0;
    dW += 0.5 * (M[k] + m->M[k]) * dth; dD += D[k] * dth;
    m->M[k] = M[k]; m->th[k] = th[k];
  }
  d DN = clampd(m->bA * m->kA * (l - m->len) * idt, -0.1 * Nc, 0.1 * Nc);
  if (fn < 0.999 && DN > 0 && N < 0) DN = 0;
  dW += 0.5 * (N + m->N) * (l - m->len) + 0.5 * (Tq + m->Tq) * (tw - m->tw);
  dD += DN * (l - m->len);
  m->N = N; m->Tq = Tq; m->len = l; m->tw = tw;
  m->Ep += dEp;
  energy[1] += dW; energy[2] += dD; energy[3] += dEp;

  // ---- forces on the two nodes ----
  const d Mz1 = M[0] + D[0], Mz2 = M[1] + D[1], My1 = M[2] + D[2], My2 = M[3] + D[3];
  const d Na = N + DN;
  Vz = (Mz1 + Mz2) * il; Vy = (My1 + My2) * il;
  // force on node j
  const d fx = -Na * cx + Vz * yx - Vy * zx, fy = -Na * cy + Vz * yy - Vy * zy, fz = -Na * cz + Vz * yz - Vy * zz;
  F[j][0] += fx; F[j][1] += fy; F[j][2] += fz;
  F[i][0] -= fx; F[i][1] -= fy; F[i][2] -= fz;
  // moments, including the rigid end offsets
  const d ox = m->oi, oj = m->oj;
  T[i][0] += -Mz1 * zx - My1 * yx + Tq * cx - ox * (ti[1] * fz - ti[2] * fy);
  T[i][1] += -Mz1 * zy - My1 * yy + Tq * cy - ox * (ti[2] * fx - ti[0] * fz);
  T[i][2] += -Mz1 * zz - My1 * yz + Tq * cz - ox * (ti[0] * fy - ti[1] * fx);
  T[j][0] += -Mz2 * zx - My2 * yx - Tq * cx - oj * (tj[1] * fz - tj[2] * fy);
  T[j][1] += -Mz2 * zy - My2 * yy - Tq * cy - oj * (tj[2] * fx - tj[0] * fz);
  T[j][2] += -Mz2 * zz - My2 * yz - Tq * cz - oj * (tj[0] * fy - tj[1] * fx);
  return 0;
}

static inline void truss(int e, d idt) {
  Truss *t = &TR[e];
  const int i = TN[e][0], j = TN[e][1], type = TN[e][2];
  const d dx = X[j][0] - X[i][0], dy = X[j][1] - X[i][1], dz = X[j][2] - X[i][2];
  const d l = dsqrt(dx * dx + dy * dy + dz * dz), il = 1 / l;
  const d dl = l - t->len;
  d N, dEp = 0;
  if (type == 1) {
    // Partition wall: a compression strut that cracks, weakens and finally drops out.
    // The two diagonals of one wall share their damage.
    d s = t->L0 - t->up - l;
    N = s > 0 ? -t->k * s : 0;
    Truss *o = &TR[e ^ 1];
    const d strain = (t->L0 - l) / t->L0;
    if (strain > t->smax) t->smax = strain;
    const d sm = dmax(t->smax, o->smax);
    d f = sm <= t->ey ? 1 : dmax(t->res, 1 - (1 - t->res) * (sm - t->ey) / (t->eu - t->ey));
    if (f < t->f) t->f = f; else f = t->f;
    if (-N > t->Fc * f) { d u = (-N - t->Fc * f) / t->k; t->up += u; N = -t->Fc * f; dEp = -N * u; }
    if (sm > 1.6 * t->eu) { TN[e][3] = 1; energy[4] += 0.5 * N * N / t->k; N = 0; }
  } else {
    N = t->k * (l - t->L0 - t->up);
    const d strain = dabs(l - t->L0) / t->L0;
    if (strain > t->smax) t->smax = strain;
    d f = t->smax <= t->ey ? 1 : dmax(t->res, 1 - (1 - t->res) * (t->smax - t->ey) / (t->eu - t->ey));
    const d c = dmin(1, t->cum / (6 * t->eu * t->L0));
    f *= 1 - 0.6 * c;
    if (f < t->f) t->f = f; else f = t->f;
    const d cp = t->Ft * f, cn = t->Fc * f;
    if (N > cp) { d u = (N - cp) / t->k; t->up += u; N = cp; dEp = cp * u; t->cum += u; }
    else if (N < -cn) { d u = (N + cn) / t->k; t->up += u; N = -cn; dEp = -cn * u; t->cum -= u; }
    if (type == 0 && (l - t->L0) > 3 * t->eu * t->L0) { TN[e][3] = 1; energy[4] += 0.5 * N * N / t->k; N = 0; }
  }
  d D = clampd(t->beta * t->k * t->f * dl * idt, -0.1 * t->Fc, 0.1 * t->Fc);
  if (type == 1 && N == 0) D = 0;
  energy[1] += 0.5 * (N + t->N) * dl; energy[2] += D * dl; energy[3] += dEp;
  t->Ep += dEp; t->N = N; t->len = l;
  const d f = (N + D) * il;
  F[i][0] += f * dx; F[i][1] += f * dy; F[i][2] += f * dz;
  F[j][0] -= f * dx; F[j][1] -= f * dy; F[j][2] -= f * dz;
}

static inline void contact(int c, d dt) {
  Contact *q = &C[c]; const int n = CN[c][0]; const int g = CN[c][1] < 0;
  d y = g ? q->w[0] : 0, vy = 0, vx = 0, vz = 0;   // w[0] carries the rubble height for ground contacts
  if (!g) for (int k = 0; k < 4; k++) {
    const int o = CN[c][1 + k]; const d w = q->w[k];
    y += w * X[o][1]; vy += w * V[o][1]; vx += w * V[o][0]; vz += w * V[o][2];
  }
  const d pen = y + q->clr - X[n][1];
  if (pen <= 0) { q->fn = 0; q->sx = q->sz = 0; return; }
  const d rate = vy - V[n][1];
  // A storey that has come down first compacts what fills it (walls, column rubble, finishes) over
  // a depth `soft`, then the floors bear on each other. Unloading is much steeper than loading.
  if (pen > q->pmax) q->pmax = pen;
  const d r = dmin(1, pen / q->soft);
  d fn = q->fs * r + (pen > q->soft ? q->k * (pen - q->soft) : 0);
  fn = rate > 0 ? fn * (1 + 0.15 * dmin(rate, 3)) : fn * dmax(0, 1 + 1.3 * rate);
  // viscous part, so that a heap comes to rest instead of ringing
  fn += rate * (r < 1 ? 0.8 * dsqrt(q->fs / q->soft * MASS[n]) : 0.25 * dsqrt(q->k * MASS[n]));
  fn = clampd(fn, 0, q->cap);
  const d rx = V[n][0] - vx, rz = V[n][2] - vz;
  q->sx += rx * dt; q->sz += rz * dt;
  const d kt = 0.3 * q->k; d tx = -kt * q->sx, tz = -kt * q->sz;
  const d t = dsqrt(tx * tx + tz * tz), lim = mu * fn;
  if (t > lim) { const d s = lim / (t + 1e-9); tx *= s; tz *= s; q->sx *= s; q->sz *= s; }
  const d ct = 0.05 * dsqrt(kt * MASS[n]); tx -= ct * rx; tz -= ct * rz;
  q->fn = fn;
  energy[5] += (fn * -rate * -1 - tx * rx - tz * rz) * dt;
  // Joints lying in rubble lose what motion they have left: rolling and rocking are resisted too.
  const d sp = V[n][0] * V[n][0] + V[n][1] * V[n][1] + V[n][2] * V[n][2], cj = 14 * INER[n], cm = sp < 1 ? 5 * (1 - sp) * MASS[n] : 0;
  T[n][0] -= cj * W[n][0]; T[n][1] -= cj * W[n][1]; T[n][2] -= cj * W[n][2];
  tx -= cm * V[n][0]; tz -= cm * V[n][2]; F[n][1] -= cm * V[n][1];
  F[n][0] += tx; F[n][1] += fn; F[n][2] += tz;
  if (!g) for (int k = 0; k < 4; k++) {
    const int o = CN[c][1 + k]; const d w = q->w[k];
    F[o][0] -= w * tx; F[o][1] -= w * fn; F[o][2] -= w * tz;
  }
}

static void forces(d dt) {
  const d idt = 1 / dt;
  __builtin_memcpy(F, FX, sizeof(d) * 3 * nn);
  __builtin_memcpy(T, TX, sizeof(d) * 3 * nn);
  for (int e = 0; e < ne; e++) if (!EN[e][5]) member(e, dt, idt);
  for (int e = 0; e < nt; e++) if (!TN[e][3]) truss(e, idt);
  for (int c = 0; c < nc; c++) if (CN[c][5]) contact(c, dt);
}

// Advances n steps. AG[k] is the ground acceleration at step k.
EXPORT(step) void step(int n, d dt) {
  for (int s = 0; s < n; s++) {
    forces(dt);
    const d ax = AG[s][0], ay = AG[s][1] + grav, az = AG[s][2];
    d rx = 0, ry = 0, rz = 0, wIn = 0, wG = 0, wD = 0, wX = 0;
    for (int i = 0; i < nn; i++) {
      if (FIXED[i] == 2) continue;
      const d m = MASS[i];
      if (FIXED[i] == 1) { rx -= F[i][0] - m * ax; ry -= F[i][1] - m * ay; rz -= F[i][2] - m * az; continue; }
      const d im = 1 / m;
      const d vx = V[i][0], vy = V[i][1], vz = V[i][2];
      const d nx = vx + dt * (F[i][0] * im - ax - alphaM * vx);
      const d ny = vy + dt * (F[i][1] * im - ay);
      const d nz = vz + dt * (F[i][2] * im - az - alphaM * vz);
      wIn -= m * (ax * (vx + nx) + (ay - grav) * (vy + ny) + az * (vz + nz)) * 0.5 * dt;
      wG -= m * grav * (vy + ny) * 0.5 * dt;
      wD += m * alphaM * (vx * (vx + nx) + vz * (vz + nz)) * 0.5 * dt;
      wX += (FX[i][0] * nx + FX[i][1] * ny + FX[i][2] * nz + TX[i][0] * W[i][0] + TX[i][1] * W[i][1] + TX[i][2] * W[i][2]) * dt;
      if (nx * nx + ny * ny + nz * nz > 1600) { V[i][0] *= 0.9; V[i][1] *= 0.9; V[i][2] *= 0.9; continue; }
      V[i][0] = nx; V[i][1] = ny; V[i][2] = nz;
      X[i][0] += dt * nx; X[i][1] += dt * ny; X[i][2] += dt * nz;
      const d ij = dt / INER[i];
      const d wx = (W[i][0] += ij * T[i][0]), wy = (W[i][1] += ij * T[i][1]), wz = (W[i][2] += ij * T[i][2]);
      if (wx * wx + wy * wy + wz * wz > 400) { W[i][0] *= 0.9; W[i][1] *= 0.9; W[i][2] *= 0.9; continue; }
      d *q = Q[i]; const d h = 0.5 * dt;
      d q0 = q[0] - h * (wx * q[1] + wy * q[2] + wz * q[3]);
      d q1 = q[1] + h * (wx * q[0] + wy * q[3] - wz * q[2]);
      d q2 = q[2] + h * (wy * q[0] + wz * q[1] - wx * q[3]);
      d q3 = q[3] + h * (wz * q[0] + wx * q[2] - wy * q[1]);
      const d iq = 1 / dsqrt(q0 * q0 + q1 * q1 + q2 * q2 + q3 * q3);
      q[0] = q0 * iq; q[1] = q1 * iq; q[2] = q2 * iq; q[3] = q3 * iq;
      rotmat(i);
    }
    react[0] = rx; react[1] = ry; react[2] = rz;
    energy[6] += wIn; energy[7] += wG; energy[8] += wD; energy[9] += wX;
  }
}

EXPORT(kinetic) d kinetic(void) {
  d k = 0;
  for (int i = 0; i < nn; i++) if (!FIXED[i])
    k += 0.5 * MASS[i] * (V[i][0] * V[i][0] + V[i][1] * V[i][1] + V[i][2] * V[i][2]) + 0.5 * INER[i] * (W[i][0] * W[i][0] + W[i][1] * W[i][1] + W[i][2] * W[i][2]);
  return k;
}
// Energy stored elastically in the members right now (from forces and flexibilities).
EXPORT(elastic) d elastic(void) {
  d u = 0;
  for (int e = 0; e < ne; e++) if (!EN[e][5]) {
    const Elem *m = &E[e]; const d *M = m->M;
    u += 0.5 * m->N * m->N / m->kA + 0.5 * m->Tq * m->Tq / m->kT;
    u += 0.5 * ((m->fz11 + m->hf[0]) * M[0] * M[0] + (m->fz22 + m->hf[1]) * M[1] * M[1]) + m->fz12 * M[0] * M[1];
    u += 0.5 * ((m->fy11 + m->hf[2]) * M[2] * M[2] + (m->fy22 + m->hf[3]) * M[3] * M[3]) + m->fy12 * M[2] * M[3];
  }
  for (int e = 0; e < nt; e++) if (!TN[e][3]) u += 0.5 * TR[e].N * TR[e].N / TR[e].k;
  return u;
}

// ---- banded Cholesky for the natural periods: A is stored by rows, backwards from the diagonal ----
EXPORT(alloc) void *alloc(int doubles) { return take(doubles * 8ul); }
EXPORT(cholesky) int cholesky(d *restrict L, int N, int BW) {
  for (int i = 0; i < N; i++) {
    d *Li = L + (long)i * BW; int lo = i - BW + 1; if (lo < 0) lo = 0; while (lo < i && Li[i - lo] == 0) lo++;   // skip the empty start of the row
    for (int j = lo; j <= i; j++) {
      const d *Lj = L + (long)j * BW; int l2 = j - BW + 1; if (l2 < lo) l2 = lo;
      d s = Li[i - j]; const d *a = Li + i, *b = Lj + j;
      d t = 0; for (int k = l2; k < j; k++) t += a[-k] * b[-k];
      s -= t;
      if (i == j) { if (s <= 0) return 0; Li[0] = dsqrt(s); } else Li[i - j] = s / Lj[0];
    }
  }
  return 1;
}
EXPORT(cholsolve) void cholsolve(const d *restrict L, int N, int BW, d *restrict b) {
  for (int i = 0; i < N; i++) { const d *Li = L + (long)i * BW; int lo = i - BW + 1; if (lo < 0) lo = 0; d s = b[i]; for (int k = lo; k < i; k++) s -= Li[i - k] * b[k]; b[i] = s / Li[0]; }
  for (int i = N - 1; i >= 0; i--) { const d *Li = L + (long)i * BW; int lo = i - BW + 1; if (lo < 0) lo = 0; const d v = b[i] / Li[0]; b[i] = v; for (int k = lo; k < i; k++) b[k] -= Li[i - k] * v; }
}
