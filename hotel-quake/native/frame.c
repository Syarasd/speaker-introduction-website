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
#ifdef THREADS
#define EXPORT(n) __attribute__((export_name("f_" #n)))
#define init f_init
#define ptr f_ptr
#define step f_step
extern void share(int job, int n); extern void *takeMore(unsigned long bytes);
#else
#define EXPORT(n) __attribute__((export_name(#n)))
#endif
typedef double d;
#define MAXAG 4096
extern unsigned char __heap_base;
static unsigned long heap_at;
/** Memory for one building: arrays are sized to it, so a small hotel stays small and a tall one fits. */
static void *take(unsigned long bytes) {
#ifdef THREADS
  return takeMore(bytes);
#endif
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
static int stepNo = 0, detailMask = 0;
static d headStop = -1e9;
EXPORT(setHeadStop) void setHeadStop(d y) { headStop = y; }
static d energy[12];
// The building is worked out storey by storey. Members of one storey touch the joints at its foot and its head, so the even
// storeys share no joint with one another, nor do the odd ones: they can be worked out at the same time.
#define STRIPS 72
static int *EO, *TO, ES0[STRIPS + 1], TS0[STRIPS + 1], strips = 1, phase_; static d EG[STRIPS][8], stepDt;
#ifndef THREADS
static void strip(int k); static void share(int job, int n) { (void)job; for (int c = 0; c < n; c++) strip(c * 2 + phase_); }
#endif
static d react[3];
static d mu = 0.65;

EXPORT(init) void init(int nodes, int elems, int trusses, int contacts) {
  X = take(nodes * sizeof(v3)); V = take(nodes * sizeof(v3)); W = take(nodes * sizeof(v3)); F = take(nodes * sizeof(v3)); T = take(nodes * sizeof(v3));
  FX = take(nodes * sizeof(v3)); TX = take(nodes * sizeof(v3)); Q = take(nodes * sizeof(v4)); R = take(nodes * sizeof(v9));
  MASS = take(nodes * sizeof(d)); INER = take(nodes * sizeof(d)); FIXED = take(nodes * sizeof(int));
  E = take(elems * sizeof(Elem)); EN = take(elems * sizeof(i6)); TR = take(trusses * sizeof(Truss)); TN = take(trusses * sizeof(i4));
  C = take(contacts * sizeof(Contact)); CN = take(contacts * sizeof(i6)); EO = take(elems * sizeof(int)); TO = take(trusses * sizeof(int)); ne = elems; nt = trusses; strips = 1; ES0[0] = TS0[0] = 0; ES0[1] = elems; TS0[1] = trusses; for (int e = 0; e < elems; e++) EO[e] = e; for (int e = 0; e < trusses; e++) TO[e] = e;
}
static void initDetail(int sections, int details, int nodes, int elems);
EXPORT(initDetails) void initDetails(int sections, int details, int nodes, int elems) { initDetail(sections, details, nodes, elems); }
static void *ptrDetail(int k);
EXPORT(ptr) void *ptr(int k) {
  switch (k) {
    case 0: return X; case 1: return Q; case 2: return V; case 3: return W; case 4: return F; case 5: return T;
    case 6: return FX; case 7: return TX; case 8: return MASS; case 9: return INER; case 10: return FIXED;
    case 11: return E; case 12: return EN; case 13: return TR; case 14: return TN; case 15: return C; case 16: return CN;
    case 17: return AG; case 18: return energy; case 19: return react; case 20: return R;
  }
  return ptrDetail(k);
}
static int sizeDetail(int k);
EXPORT(sizes) int sizes(int k) { if (k > 2) return sizeDetail(k); return k == 0 ? sizeof(Elem) / 8 : k == 1 ? sizeof(Truss) / 8 : sizeof(Contact) / 8; }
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

#include "detail.h"

// Hinge strength left after the largest rotation (in-cycle softening) and the dissipated energy.
static inline d backbone(const Elem *m, d pm, d Eh, d My) {
  d g;
  if (pm <= m->tcap) g = 1 + m->hard * pm / m->tcap;
  else g = dmax(m->res, (1 + m->hard) * (1 - (pm - m->tcap) / (m->tult - m->tcap)));
  d c = Eh / (m->lam * m->tcap * My + 1e-9);
  if (c > 0) { c = dmin(c, 1); g *= 1 - (1 - m->res) * c * dsqrt(c); }
  return dmax(g, m->res * 0.5);
}

static inline d member(int e, d dt, d idt, d *energy) {
  Elem *m = &E[e];
  const int i = EN[e][0], j = EN[e][1], a = EN[e][2] * 3, b = EN[e][3] * 3, column = EN[e][4];
  const d *ti = &R[i][a], *tj = &R[j][a], *bi = &R[i][b], *bj = &R[j][b];
  d turned[12];                                              // beams see the joint block, twisted against the column
  if (!column && JP) {
    const Joint *p = &JP[i], *q = &JP[j];
    if (p->g[0] != 0 || p->g[1] != 0) { const d gx = p->g[0], gz = p->g[1]; for (int k = 0; k < 2; k++) { const d *v = k ? bi : ti; d *o = turned + 3 * k; o[0] = v[0] - gz * v[1]; o[1] = v[1] + gz * v[0] - gx * v[2]; o[2] = v[2] + gx * v[1]; } ti = turned; bi = turned + 3; }
    if (q->g[0] != 0 || q->g[1] != 0) { const d gx = q->g[0], gz = q->g[1]; for (int k = 0; k < 2; k++) { const d *v = k ? bj : tj; d *o = turned + 6 + 3 * k; o[0] = v[0] - gz * v[1]; o[1] = v[1] + gz * v[0] - gx * v[2]; o[2] = v[2] + gx * v[1]; } tj = turned + 6; bj = turned + 9; }
  }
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
    if (m->dmax > daE && !(DX && DX[e] >= 0 && DT[DX[e]].ckN < 0.5)) fn -= (m->dmax - daE) / (0.6 * daE);
  }
  // What is left once the core has crumbled and the bars have folded is a small part of it, and less the further it goes.
  d rest = m->rN; if (column && DX && DX[e] >= 0) { const Detail *q = &DT[DX[e]]; const d gone = dmax(0, -(q->e[0].u + q->e[1].u)) + q->ckDrop; rest *= 1 - 0.8 * clampd((gone / m->L0 - 0.04) / 0.08, 0, 1); }
  if (fn < rest) fn = rest;
  if (fn > m->fn) fn = m->fn;               // strength never comes back
  if (fs > m->fs) fs = m->fs;
  const d Nc = m->P0 * fn, Nt = m->Nt * dmax(0.05, dmin(1, fn * 1.2));
  const int squeezed = N < -Nc && Nc > 0.7 * m->P0;      // by the load alone, not because bending has worn it down
  if (N < -Nc) { d u = (N + Nc) / m->kA; m->up += u; m->sh -= u; dEp += Nc * -u; N = -Nc; }
  else if (N > Nt) { d u = (N - Nt) / m->kA; m->up += u; m->el += u; dEp += Nt * u; N = Nt; }
  if (column && JP) for (int s = 0; s < 2; s++) {          // a joint block that has lost its core sinks under the column
    Joint *q = &JP[s ? j : i]; if (q->K <= 0) continue; const d cap = m->P0 * q->ax; if (N >= -cap) continue;
    d *o = s ? &m->oj : &m->oi; const d u = dmin((-N - cap) / m->kA, 0.004), left = *o - 0.08; if (left <= 0) continue; const d v = dmin(u, left); *o -= v; q->sink += v; N += v * m->kA; dEp += cap * v;
  }

  // ---- bending: elastic interior with plastic hinges ----
  d ez1 = th[0] - m->z01 - m->p[0] - m->gz, ez2 = th[1] - m->z02 - m->p[1] - m->gz;
  d ey1 = th[2] - m->p[2] - m->gy, ey2 = th[3] - m->p[3] - m->gy;
  d M[4] = { m->kz11 * ez1 + m->kz12 * ez2, m->kz12 * ez1 + m->kz22 * ez2,
             m->ky11 * ey1 + m->ky12 * ey2, m->ky12 * ey1 + m->ky22 * ey2 };

  // Loading again after passing through zero moment aims at the previous peak (Clough model):
  // the hinge gets softer the further it has rotated before.
  int soft = 0;
  if (!(DX && DX[e] >= 0)) for (int k = 0; k < 4; k++) if (M[k] * m->M[k] < 0 && (m->pmx[k] > 1e-6 || m->pmn[k] < -1e-6 || m->hf[k] > 0)) {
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
  Detail *D = DX && DX[e] >= 0 ? &DT[DX[e]] : 0; const Section *S = D ? &SEC[(int)D->type] : 0;
  if (D) {
    if (((stepNo + DX[e]) & detailMask) == 0) {
      for (int s = 0; s < 2; s++) {
        End *q = &D->e[s]; const int oz = 1 - s, oy = 3 - s; const d kz = s ? m->kz22 : m->kz11, ky = s ? m->ky22 : m->ky11;
        const d az = th[s] - (s ? m->z02 : m->z01) - m->gz - q->off[0], ay = th[s + 2] - m->gy - q->off[1];
        const d bz = th[oz] - (s ? m->z01 : m->z02) - m->p[oz] - m->gz, by = th[oy] - m->p[oy] - m->gy;
        const d gz = 1 / (1 - kz * q->fe[0]), gy = 1 / (1 - ky * q->fe[1]);
        d Mz, My; const d u0 = q->u; hinge(S, q, &SEEN[DX[e] * 2 + s], s ? -1 : 1, gz * (kz * az + m->kz12 * bz), gy * (ky * ay + m->ky12 * by), gz * kz, gy * ky, m->kA, &N, &Mz, &My, &dEp);
        m->up += q->u - u0; if (q->u < u0 && N < 0) m->sh += 0.35 * (u0 - q->u);
        m->p[s] = q->phi[0] - q->fe[0] * Mz + q->off[0]; m->p[s + 2] = q->phi[1] - q->fe[1] * My + q->off[1];
        for (int k = s; k < 4; k += 2) { if (m->p[k] > m->pmx[k]) m->pmx[k] = m->p[k]; if (m->p[k] < m->pmn[k]) m->pmn[k] = m->p[k]; }
      }
      if (((stepNo + DX[e]) & 7) == 0) ties(S, D, m);
    }
    const d q1 = th[0] - m->z01 - m->p[0] - m->gz, q2 = th[1] - m->z02 - m->p[1] - m->gz, q3 = th[2] - m->p[2] - m->gy, q4 = th[3] - m->p[3] - m->gy;
    M[0] = m->kz11 * q1 + m->kz12 * q2; M[1] = m->kz12 * q1 + m->kz22 * q2; M[2] = m->ky11 * q3 + m->ky12 * q4; M[3] = m->ky12 * q3 + m->ky22 * q4;
  }
  if (!D) for (int sweep = 0; sweep < 2; sweep++) for (int s = 0; s < 2; s++) {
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
    d Vn = (m->Vc * dsqrt(1 + P / m->Vs) + m->Vt) * fs + 1;
    if (D) {
      // The concrete part of the shear strength shrinks as the ends bend plastically (Priestley, Verma and Xiao 1994);
      // the tie part goes with every tie that opens; along an existing crack only friction and interlock are left.
      d mu = 0, open = 0; for (int s = 0; s < 2; s++) { const End *q = &D->e[s]; mu = dmax(mu, dsqrt(q->phi[0] * q->phi[0] + q->phi[1] * q->phi[1]) / (S->Lp * 2.1 * S->fy / S->Es / m->h)); }
      if (mu > D->mu) D->mu = mu; for (int i = 0; i < (int)D->nt; i++) open += D->tie[i];
      const d g = clampd(1 - 0.72 * (D->mu - 1.2) / 2.2, 0.28, 1), cr = D->ckN > 0.5 ? dmax(0.12, 1 - D->ckTravel / 0.06) : 1;
      const d near = D->ckN > 0.5 ? clampd(1 - 3 * open / dmax(D->nt, 1), 0.05, 1) : 1;
      Vn = m->Vc * dsqrt(1 + P / m->Vs) * g * cr + m->Vt * near + 1;
    }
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
      if (D) {
        const d az = arc(Vy, Vz);
        if (D->ckN < 0.5) {   // the first diagonal crack: steep under heavy load, across the shaft where bending has weakened it
          const d ax = clampd(-N / m->P0, 0, 0.6), t = 1.35 + 1.1 * ax, half = 0.5 * m->h * t / l, w = dabs(M[0]) + dabs(M[2]) - dabs(M[1]) - dabs(M[3]);
          D->ckN = 1; D->sh0 = m->sh; D->ckAz = az; D->ckAng = t; const d lo = dmin(0.5, half + 0.05); D->ckAt = clampd(w > 0 ? lo + 0.22 * D->seed : 1 - lo - 0.22 * D->seed, lo, 1 - lo);      /* it starts from the end that is bent more */
        } else if (cosine(az - D->ckAz) < -0.3) D->ck2 = dmin(1, D->ck2 + f);
      }
      Vz = (M[0] + M[1]) * il; Vy = (M[2] + M[3]) * il;
    }
  }
  // pressed beyond its strength by what comes down on it: the concrete shears off along a steep plane next to the end that is bent more
  if (D && column && D->ckN < 0.5 && m->sh > 0.004 * m->L0 && squeezed) {
    const d t = 2.0, half = 0.5 * m->h * t / l, w = dabs(M[0]) + dabs(M[2]) - dabs(M[1]) - dabs(M[3]), v = dabs(M[0] + M[1]) + dabs(M[2] + M[3]), lo = dmin(0.5, half + 0.05); D->ckN = 1; D->sh0 = m->sh; D->ckAng = t; D->ckAz = v > 1e3 ? arc((M[2] + M[3]) * il, (M[0] + M[1]) * il) : 6.283 * D->seed; D->ckAt = w > 0 ? lo : 1 - lo;
  }
  m->fs = fs; m->fn = fn;
  if (D && D->ckN > 0.5) { { const d sl = (m->gz * cosine(D->ckAz) + m->gy * sine(D->ckAz)) * l; D->ckTravel += dabs(sl - D->ckSlip); D->ckSlip = sl; } D->ckDrop = dmax(0, m->sh - D->sh0); const d w = 0.25 * dabs(D->ckSlip) + 0.1 * D->ckDrop; if (w > D->ckW) D->ckW = w; }

  d Tq = m->kT * tw;
  const d Tcap = 0.25 * (column ? Mc + 1e4 : m->capL);
  Tq = clampd(Tq, -Tcap, Tcap);

  // ---- internal work and damping (proportional to the rate of elastic force, so it vanishes at yield) ----
  const d lim = 0.12 * (column ? Mc + 1e4 : m->capP1 + m->capN1);
  d Dm[4]; d dW = 0, dD = 0;
  for (int k = 0; k < 4; k++) {
    const d dth = th[k] - m->th[k];
    Dm[k] = clampd(m->bB * (M[k] - m->M[k]) * idt, -lim, lim);
    if (Dm[k] * dth < 0) Dm[k] = 0;
    dW += 0.5 * (M[k] + m->M[k]) * dth; dD += Dm[k] * dth;
    m->M[k] = M[k]; m->th[k] = th[k];
  }
  // Damping may not be stronger than the time step can follow for the lighter of the two joints (they lose mass as parts break off).
  const d light = dmin(FIXED[i] == 1 ? 1e12 : MASS[i], FIXED[j] == 1 ? 1e12 : MASS[j]);
  d DN = clampd(dmin(m->bA * m->kA, 0.15 * light * idt) * (l - m->len) * idt, -0.1 * Nc, 0.1 * Nc);
  if (fn < 0.999 && DN > 0 && N < 0) DN = 0;
  dW += 0.5 * (N + m->N) * (l - m->len) + 0.5 * (Tq + m->Tq) * (tw - m->tw);
  dD += DN * (l - m->len);
  m->N = N; m->Tq = Tq; m->len = l; m->tw = tw;
  m->Ep += dEp;
  energy[1] += dW; energy[2] += dD; energy[3] += dEp;

  // ---- forces on the two nodes ----
  const d Mz1 = M[0] + Dm[0], Mz2 = M[1] + Dm[1], My1 = M[2] + Dm[2], My2 = M[3] + Dm[3];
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
  if (!column && JP) {     // what the beam does to the joint blocks, without its damping
    const d sz = (M[0] + M[1]) * il, sy = (M[2] + M[3]) * il, gx = sz * yx - sy * zx, gy = sz * yy - sy * zy, gz = sz * yz - sy * zz;
    JP[i].M[0] += -M[0] * zx - M[2] * yx - ox * (ti[1] * gz - ti[2] * gy); JP[i].M[1] += -M[0] * zz - M[2] * yz - ox * (ti[0] * gy - ti[1] * gx);
    JP[j].M[0] += -M[1] * zx - M[3] * yx - oj * (tj[1] * gz - tj[2] * gy); JP[j].M[1] += -M[1] * zz - M[3] * yz - oj * (tj[0] * gy - tj[1] * gx);
  }
  return 0;
}

static inline void truss(int e, d idt, d *energy) {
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

/** Shear panels: a joint block yields when the beams twist it harder than its concrete and ties can hold. */
static void joints(void) {
  for (int n = 0; n < nn; n++) {
    Joint *p = &JP[n]; if (p->K <= 0) continue;
    for (int a = 0; a < 2; a++) {
      const d M = p->M[a], cap = p->cap[a] * p->fr; if (dabs(M) > cap) { const d dg = (M > 0 ? M - cap : M + cap) / p->K; p->g[a] += dg; energy[3] += dabs(cap * dg); p->Ep += dabs(cap * dg); p->dm += dabs(dg); }
      p->M[a] = 0;
    }
    const d g = dsqrt(p->g[0] * p->g[0] + p->g[1] * p->g[1]), x = dmax(g, 0.12 * p->dm), k = x / p->start;        // twist now, and how much it has worked back and forth
    const d f = k < 1 ? 1 : dmax(p->res, 1 - (1 - p->res) * (k - 1) / 2.6), ax = k < 2.6 ? 1 : dmax(0.2, 1 - (k - 2.6) / 4); if (f < p->fr) p->fr = f; if (ax < p->ax) p->ax = ax;
  }
}
static void strip(int k) { const d idt = 1 / stepDt; for (int q = ES0[k]; q < ES0[k + 1]; q++) { const int e = EO[q]; if (!EN[e][5]) member(e, stepDt, idt, EG[k]); } for (int q = TS0[k]; q < TS0[k + 1]; q++) { const int e = TO[q]; if (!TN[e][3]) truss(e, idt, EG[k]); } }
#ifdef THREADS
void frameChunk(int c) { strip(c * 2 + phase_); }
#endif
/** Sorts members, walls and slabs by storey. per: joints on one level. */
EXPORT(storeys) void storeys(int per) {
  int top = 0; for (int e = 0; e < ne; e++) for (int k = 0; k < 2; k++) if (EN[e][k] / per > top) top = EN[e][k] / per; const int by = (top + STRIPS) / STRIPS; strips = top / by + 1;
  int n[STRIPS + 1]; for (int k = 0; k <= STRIPS; k++) ES0[k] = TS0[k] = 0;
#define low(a, b) ((a < b ? a : b) / per / by)
  for (int e = 0; e < ne; e++) ES0[low(EN[e][0], EN[e][1]) + 1]++; for (int e = 0; e < nt; e++) TS0[low(TN[e][0], TN[e][1]) + 1]++; for (int k = 0; k < STRIPS; k++) { ES0[k + 1] += ES0[k]; TS0[k + 1] += TS0[k]; }
  for (int k = 0; k < STRIPS; k++) n[k] = ES0[k]; for (int e = 0; e < ne; e++) EO[n[low(EN[e][0], EN[e][1])]++] = e; for (int k = 0; k < STRIPS; k++) n[k] = TS0[k]; for (int e = 0; e < nt; e++) TO[n[low(TN[e][0], TN[e][1])]++] = e;
}
static void forces(d dt) {
  const d idt = 1 / dt;
  __builtin_memcpy(F, FX, sizeof(d) * 3 * nn);
  __builtin_memcpy(T, TX, sizeof(d) * 3 * nn);
  stepDt = dt; phase_ = 0; share(100, (strips + 1) / 2); phase_ = 1; share(100, strips / 2);
  if (JP) joints();
  stepNo++;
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
      if (FIXED[i] > 2) {   // test bench: 3 loading head (pushed sideways by its set speed, free to sink, can turn), 4 pinned, 5 at the height of the head and 6 at a fixed height, both free to slide along the beam
        const int k = FIXED[i]; if (k == 3) { V[i][1] += dt * (F[i][1] / m - ay - 6 * V[i][1]); if (X[i][1] < headStop && V[i][1] < 0) V[i][1] = 0; X[i][0] += dt * V[i][0]; X[i][1] += dt * V[i][1]; }
        if (k >= 5) { V[i][0] += dt * (F[i][0] / m - 20 * (V[i][0] - (k == 5 ? V[1][0] : 0))); V[i][1] = k == 5 ? V[1][1] : 0; X[i][0] += dt * V[i][0]; X[i][1] += dt * V[i][1]; }
      }
      const d im = FIXED[i] > 2 ? 0 : 1 / m;
      const d vx = V[i][0], vy = V[i][1], vz = V[i][2];
      const d nx = vx + dt * (F[i][0] * im - ax - alphaM * vx);
      const d ny = vy + dt * (F[i][1] * im - ay);
      const d nz = vz + dt * (F[i][2] * im - az - alphaM * vz);
      wIn -= m * (ax * (vx + nx) + (ay - grav) * (vy + ny) + az * (vz + nz)) * 0.5 * dt;
      wG -= m * grav * (vy + ny) * 0.5 * dt;
      wD += m * alphaM * (vx * (vx + nx) + vz * (vz + nz)) * 0.5 * dt;
      wX += (FX[i][0] * nx + FX[i][1] * ny + FX[i][2] * nz + TX[i][0] * W[i][0] + TX[i][1] * W[i][1] + TX[i][2] * W[i][2]) * dt;
      if (nx * nx + ny * ny + nz * nz > 1600) { V[i][0] *= 0.9; V[i][1] *= 0.9; V[i][2] *= 0.9; continue; }
      if (FIXED[i] <= 2) { V[i][0] = nx; V[i][1] = ny; V[i][2] = nz; X[i][0] += dt * nx; X[i][1] += dt * ny; X[i][2] += dt * nz; }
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
  for (int k = 0; k < strips; k++) for (int q = 1; q < 5; q++) { energy[q] += EG[k][q]; EG[k][q] = 0; }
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

// ---- memory and settings of the detailed members ----
static void initDetail(int sections, int details, int nodes, int elems) {
  SEC = take(sections * sizeof(Section)); DT = take(details * sizeof(Detail)); SEEN = take(details * 2 * sizeof(Seen)); DX = take(elems * sizeof(int)); JP = take(nodes * sizeof(Joint));
  for (int i = 0; i < elems; i++) DX[i] = -1; for (int i = 0; i < nodes; i++) JP[i].fr = 1; nd = 0; maxd = details;
}
static void *ptrDetail(int k) { switch (k) { case 21: return SEC; case 22: return DT; case 23: return DX; case 24: return JP; } return 0; }
static int sizeDetail(int k) { switch (k) { case 3: return sizeof(Section) / 8; case 4: return sizeof(Detail) / 8; case 5: return sizeof(Joint) / 8; case 6: return sizeof(End) / 8; case 7: return NCF; case 8: return NBF; case 9: return NTIE; } return 0; }
EXPORT(details) int details(int mask) { if (mask >= 0) detailMask = mask; return nd; }
