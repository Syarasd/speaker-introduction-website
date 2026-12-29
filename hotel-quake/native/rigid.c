// Loose concrete: rigid pieces, the floors and columns they fall on, and the bars that still join them.
//
//  * every piece is a convex prism (a box is one with four corners); contacts by separating axes and face clipping;
//  * impulses are solved together, with friction, warm-started from the last step; nothing bounces;
//  * floors and columns of the standing building take part with their weight; what the pieces push on them with is
//    handed back to the building solver;
//  * bars are joints that hold until their strength is used up and bend with a constant moment;
//  * the bending moment and shear inside every long piece follow from the forces on it, so it can break where it is
//    overloaded, by a hit as well as by weight;
//  * a piece may come to rest only when the forces that carry it lead down to something firm. Who carries whom is
//    kept, and lets go at once when the carrier moves.
//
// SI units. y is up, the street is y = 0.
#define EXPORT(n) __attribute__((export_name(#n)))
typedef float f;
#define MB 65536
#define NV 16
#define NF 14
#define MSH 44000
#ifdef THREADS
#define MM 200000
#define TMAX 4
#else
#define MM 140000
#define TMAX 1
#endif
#define ZONES 8
#define NCHUNK 1024
#define MCELL 420000
#define PARTS 32
enum { PER = 3000 };
#define MJ 24000
#define MS 26000
#define NC 12
#define MK 14000
extern unsigned char __heap_base; static unsigned long heap_at;
static void *take(unsigned long n) { if (!heap_at) heap_at = ((unsigned long)&__heap_base + 63) & ~63ul; void *p = (void *)heap_at; heap_at += (n + 63) & ~63ul; const unsigned long have = __builtin_wasm_memory_size(0) << 16; if (heap_at > have) __builtin_wasm_memory_grow(0, (heap_at - have + 65535) >> 16); return p; }
static inline f sq(f x) { return __builtin_sqrtf(x); } static inline f ab(f x) { return __builtin_fabsf(x); } static inline f mn(f a, f b) { return a < b ? a : b; } static inline f mx(f a, f b) { return a > b ? a : b; } static inline f cl(f x, f a, f b) { return x < a ? a : x > b ? b : x; }
static inline f dot(const f *a, const f *b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
static inline void crs(const f *a, const f *b, f *o) { const f x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; o[2] = z; }

#ifdef PROF
__attribute__((import_module("env"), import_name("now"))) double now(void);
static double tp_[16], t0_;
#define TP(k) { const double t = now(); tp_[k] += t - t0_; t0_ = t; }
EXPORT(prof) double *prof(void) { return tp_; }
#else
#define TP(k)
#endif
enum { NONE = 0, DYN = 1, FROZEN = 2, KIN = 3 };
// ---- bodies --------------------------------------------------------------------------------------------------------------
static f (*P)[7], (*V)[3], (*W)[3], (*V0)[6], (*DP)[3];                   // pose, speeds, speeds before the step, position correction
// ---- several cores --------------------------------------------------------------------------------------------------------
// A stage is cut into pieces of work that do not touch each other; whoever is free takes the next one. What comes out is put
// together in the order of the pieces, so that the result is the same however many cores there are.
static int crew = 1, most_ = TMAX, job_, chunks_; static volatile int here_; static volatile int gen_, done_, next_; static void chunk(int job, int c, int who);
static void work(int who) { int c; while ((c = __atomic_fetch_add(&next_, 1, __ATOMIC_ACQ_REL)) < chunks_) chunk(job_, c, who); }
static int here_seen;
#ifdef THREADS
extern void frameChunk(int c);
/** The building solver (frame.c) lives in the same memory behind everything else; a new building starts there again. */
static unsigned long base_; void *takeMore(unsigned long n) { char *p = take(n); __builtin_memset(p, 0, n); return p; }
EXPORT(rewind) void rewindTo(void) { if (!base_) base_ = heap_at; heap_at = base_; }
#else
static
#endif
void share(int job, int n) {
#ifdef THREADS
  if (crew > 1 && n > 1) { job_ = job; chunks_ = n; __atomic_store_n(&next_, 0, __ATOMIC_RELAXED); __atomic_store_n(&done_, 0, __ATOMIC_RELAXED); __atomic_add_fetch(&gen_, 1, __ATOMIC_ACQ_REL); __builtin_wasm_memory_atomic_notify((int *)&gen_, 99); work(0); while (__atomic_load_n(&done_, __ATOMIC_ACQUIRE) < here_seen) { } return; }
#endif
  for (int c = 0; c < n; c++) chunk(job, c, 0);
}
EXPORT(threads) int threads(int n) { most_ = n < 1 ? 1 : n < TMAX ? n : TMAX; return crew; }
#ifdef THREADS
/** What a helper does until the page closes: waits for a stage, takes part in it, says when it is done. */
EXPORT(help) void help(void) { int seen = __atomic_load_n(&gen_, __ATOMIC_ACQUIRE); const int who = __atomic_add_fetch(&here_, 1, __ATOMIC_ACQ_REL); for (;;) { int g, spin = 0; while ((g = __atomic_load_n(&gen_, __ATOMIC_ACQUIRE)) == seen) if (++spin > 30000) { __builtin_wasm_memory_atomic_wait32((int *)&gen_, seen, -1); spin = 0; } seen = g; if (who < crew) work(who); __atomic_add_fetch(&done_, 1, __ATOMIC_ACQ_REL); } }
#endif
static f *IM, (*II)[3], (*IW)[6], *MU, *CRU, (*CO)[3], (*XF)[12], (*AB)[6], (*RF)[4], (*XL)[9], (*XB)[9], (*HS)[3], (*RQ)[4], *SA;
// outlines: corners and faces in the piece's own axes and in the world; only living bodies hold one
typedef struct { f x[NV], y[NV], z[NV], a[NF], b[NF], c[NF], o[NF], X[NV], Y[NV], Z[NV], A[NF], B[NF], C[NF], O[NF]; unsigned char n[NF], i[NF][8]; int nv, nf; } Shape;
static Shape *SHP; static int *SI, nsh, *freeSh, nfreeSh;
static unsigned char *STEP0, *STEP1;      /* how many links up from something firm a body is carried, 255: not carried. 0: last step, 1: this one */
static unsigned char *ST, *STILL, *FLAG; static int *SLOT, *HEAD, *ROOT, *GEN; static f *SUP, *HIT, (*HP)[3], *LOAD;   // FLAG 1: no collision, 2: column (loads go to its ends), 4: large
static int nb, *act, nact, *kin, nkin; static f (*KT)[7], (*KF)[12]; static int *KS;                                              // kinematic target, loads on its corners
// ---- stress slots --------------------------------------------------------------------------------------------------------
typedef struct { int body, n[2], ax[2]; f lo[2], hi[2], cut[2][NC], fac[2][NC], wear[2][NC], cap[2][3], L[2][NC + 1][6], peak[2][NC]; f avg[2][NC]; } Stress;
static Stress *SS; static int ns, *freeS, nfreeS;
// ---- contacts --------------------------------------------------------------------------------------------------------------
typedef struct { int a, b, np, ea, eb; f n[3], mu, cap, p[4][3], sep[4], jn[4], base[4], ft[3], tw, sum, la[4][3], lb[4][3], ln[3], rq[4]; int who, fi, age; } Man;      /* who, fi: whose face the contact lies on (2: an edge against an edge), age: steps since all directions were compared */
typedef f v4 __attribute__((vector_size(16))); typedef int __i32x4 __attribute__((vector_size(16)));
#ifdef __wasm_simd128__
#define allTrue(x) __builtin_wasm_all_true_i32x4(x)
#else
static inline int allTrue(__i32x4 x) { return x[0] && x[1] && x[2] && x[3]; }
#endif
typedef struct { v4 n, ja, jb, ia, ib; f m, bias, lam, pad; } Row;                // one direction in which two bodies act on each other
static Row *RW; static int *RS; static v4 *VV, *WW;
static Man *M, *MO; static int nm, nmo, *OR;                     // OR: the contacts in order, whoever found them
typedef struct { int a, b, on, over; f la[3], lb[3], cap, mp, turn, acc[3], at[3], K[6], ra[3], rb[3], bias[3], load, most, dir[3], full, slip; } Joint;
static Joint *J; static int nj;
static int *LN, *LB, *LG, nl;                                                                                                       // links carrier -> carried
// what was found out about each pair of neighbours in the last step, one short list per body. touch: number of the contact, or
// -1 when they were apart, along axis ax by at least by
static int *EP; static f (*E7)[7]; typedef struct { int b, ea, eb, touch, ax; f by; } Near; static Near *NP, *NO; static int (*NS)[2], (*NQ)[2], *NT, *ORD; static int npair, nord;
#define MN 700000
static f *EV, (*EVP)[8]; static int nev;                                                                                                       // events: kind, body, a, b, x, y, z, v
static f gx0, gz0; static int gw, gd, gh, *GC, *GI, *GT, nGI, capGI; typedef struct { f lo[3]; int key; f hi[4]; } Cell; static Cell *GB; static f CS = 1.25f; static int gH;
static f G[3], DT; static int tickNo, *GO, *JO, ZS[ZONES + 2], JZ[ZONES + 2]; static unsigned char *ZB; static int *EA, *EB, *IN; static f *EW, *SF; static int *FI;

static f *DRPc, *OCCc, *OCNc, *BEDc, *UNDc, bx0, bz0, bic, bedTop; static int bw, bd;
EXPORT(cells) void cells(f size) { CS = size; }
EXPORT(init) void init(f x0, f z0, int w, int d, int h) {
  if (!P) {
    STEP0 = take(MB + 1); STEP1 = take(MB + 1); P = take(MB * 28); V = take(MB * 12); W = take(MB * 12); V0 = take(MB * 24); DP = take(MB * 12); IM = take(MB * 4); II = take(MB * 12); IW = take(MB * 24); MU = take(MB * 4); CRU = take(MB * 4); HS = take(MB * 12); CO = take(MB * 12); SHP = take(MSH * sizeof(Shape)); SI = take(MB * 4); freeSh = take(MSH * 4); XF = take(MB * 48); AB = take(MB * 24); RF = take(MB * 16); XL = take(MB * 36); XB = take(MB * 36); RQ = take(MB * 16); SA = take(MB * 4); EP = take(MB * 4); E7 = take(MB * 28); 
    ST = take(MB); STILL = take(MB); FLAG = take(MB); SLOT = take(MB * 4); HEAD = take(MB * 4); ROOT = take(MB * 4); GEN = take(MB * 4); SUP = take(MB * 4); HIT = take(MB * 4); HP = take(MB * 12); LOAD = take(MB * 4); act = take(MB * 4); kin = take(MK * 4); KT = take(MB * 28); KF = take(MK * 48); KS = take(MB * 4);
    SS = take(MS * sizeof(Stress)); freeS = take(MS * 4); M = take(MM * sizeof(Man)); MO = take(MM * sizeof(Man)); NP = take(MN * sizeof(Near)); NO = take(MN * sizeof(Near)); NS = take(MB * 8); NQ = take(MB * 8); NT = take(MB * 4); ORD = take(MB * 4); J = take(MJ * sizeof(Joint)); LN = take(400000 * 4); LB = take(400000 * 4); LG = take(400000 * 4); EV = take(32768 * 32); capGI = 2000000; GI = take(capGI * 4); GB = take(capGI * sizeof(Cell)); GC = take(2400000 * 4); GT = take(2400000 * 4); EA = take(400000 * 4); EB = take(400000 * 4); EW = take(400000 * 4); IN = take(MB * 4); SF = take(MB * 4); FI = take(MM * 4); OR = take(MM * 4); GO = take(MM * 4); ZB = take(MB); JO = take(MJ * 4); EVP = take((PARTS + 1) * PER * 32); RW = take((unsigned long)MM * 6 * sizeof(Row)); RS = take((MM + 1) * 4); VV = take((MB + 1) * 16); WW = take((MB + 1) * 16);
  }
  gx0 = x0; gz0 = z0; gw = (int)(w * 2.0f / CS) + 1; gd = (int)(d * 2.0f / CS) + 1; gH = (int)(h * 2.0f / CS) + 1; if ((long)gw * gd * gH > 2390000) gH = 2390000 / (gw * gd); gh = gH;
  __builtin_memset(ST, 0, MB); __builtin_memset(STILL, 0, MB); __builtin_memset(FLAG, 0, MB); __builtin_memset(V, 0, MB * 12); __builtin_memset(W, 0, MB * 12); __builtin_memset(LOAD, 0, MB * 4); for (int i = 0; i < MB; i++) { SLOT[i] = HEAD[i] = SI[i] = -1; ROOT[i] = -1; GEN[i] = 0; KS[i] = -1; EP[i] = 0; } for (int i = 0; i < MB; i++) NT[i] = -9; if (BEDc) { __builtin_memset(BEDc, 0, MCELL * 4); __builtin_memset(OCCc, 0, MCELL * 4); __builtin_memset(DRPc, 0, MCELL * 4); } bedTop = 0; nb = nact = nkin = nm = nmo = nj = nl = nev = ns = nfreeS = nsh = nfreeSh = tickNo = 0;
}
EXPORT(ptr) void *ptr(int k) { void *a[] = { P, V, W, ST, SUP, KT, KF, KS, HS, SHP, CO, EV, SS, IM, II, MU, CRU, SI, 0, FLAG, SLOT, HIT, HP, J, STILL, LOAD, ROOT, AB, XL }; return a[k]; }
EXPORT(manifolds) Man *manifolds(void) { return M; }
EXPORT(count) int count(int k) { if (k == 10) return sizeof(Man); return k == 0 ? nact : k == 1 ? nkin : k == 2 ? nm : k == 3 ? nj : k == 4 ? nev : k == 5 ? sizeof(Stress) : k == 6 ? sizeof(Joint) : k == 7 ? ns - nfreeS : k == 8 ? sizeof(Shape) : k == 9 ? nsh - nfreeSh : nGI; }

static void frame(int b) {                      // world axes and outline of a shape from its pose
  const f *p = P[b], x = p[3], y = p[4], z = p[5], w = p[6]; f r[3][3] = { { 1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y) }, { 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x) }, { 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y) } };  // rows are the world directions of the local axes
  f *o = XF[b]; for (int k = 0; k < 3; k++) o[k] = p[k] + r[0][k] * CO[b][0] + r[1][k] * CO[b][1] + r[2][k] * CO[b][2]; const f *q9 = XL[b]; for (int m = 0; m < 3; m++) for (int k = 0; k < 3; k++) o[3 + m * 3 + k] = q9[m * 3] * r[0][k] + q9[m * 3 + 1] * r[1][k] + q9[m * 3 + 2] * r[2][k]; for (int m = 0; m < 3; m++) for (int k = 0; k < 3; k++) XB[b][m * 3 + k] = r[m][k];
  const f *i = II[b]; f *I = IW[b]; for (int m = 0, q = 0; m < 3; m++) for (int n = m; n < 3; n++) I[q++] = i[0] * r[0][m] * r[0][n] + i[1] * r[1][m] * r[1][n] + i[2] * r[2][m] * r[2][n];
  const int q = SI[b]; if (q < 0) return; Shape *g = &SHP[q]; const int nv = g->nv, nf = g->nf; f *A = AB[b];
  for (int i = 0; i < nv; i++) { g->X[i] = p[0] + r[0][0] * g->x[i] + r[1][0] * g->y[i] + r[2][0] * g->z[i]; g->Y[i] = p[1] + r[0][1] * g->x[i] + r[1][1] * g->y[i] + r[2][1] * g->z[i]; g->Z[i] = p[2] + r[0][2] * g->x[i] + r[1][2] * g->y[i] + r[2][2] * g->z[i]; }
  for (int i = 0; i < nf; i++) { g->A[i] = r[0][0] * g->a[i] + r[1][0] * g->b[i] + r[2][0] * g->c[i]; g->B[i] = r[0][1] * g->a[i] + r[1][1] * g->b[i] + r[2][1] * g->c[i]; g->C[i] = r[0][2] * g->a[i] + r[1][2] * g->b[i] + r[2][2] * g->c[i]; g->O[i] = g->o[i] + g->A[i] * p[0] + g->B[i] * p[1] + g->C[i] * p[2]; }
  f lo = 1e9f, hi = -1e9f; for (int i = 0; i < nv; i++) { lo = mn(lo, g->X[i]); hi = mx(hi, g->X[i]); } A[0] = lo; A[3] = hi; lo = 1e9f; hi = -1e9f; for (int i = 0; i < nv; i++) { lo = mn(lo, g->Y[i]); hi = mx(hi, g->Y[i]); } A[1] = lo; A[4] = hi; lo = 1e9f; hi = -1e9f; for (int i = 0; i < nv; i++) { lo = mn(lo, g->Z[i]); hi = mx(hi, g->Z[i]); } A[2] = lo; A[5] = hi;
}
/** Hands out room for the outline of body b. The page fills in corners (a multiple of four, repeat one to fill up) and faces with outward normals. */
EXPORT(outline) Shape *outline(int b, int nv, int nf) { int q = SI[b]; if (q < 0) { q = nfreeSh ? freeSh[--nfreeSh] : nsh < MSH ? nsh++ : -1; SI[b] = q; if (q < 0) return 0; } SHP[q].nv = nv; SHP[q].nf = nf; return &SHP[q]; }
static unsigned char DEEP[MB]; static int KNOWS[TMAX][MB]; static f WENT[MB], WP[MB][7];      /* the furthest any point of a body has moved since the last step began, and where it was then */
static void went(int b) { const f *p = P[b]; f *o = WP[b]; const f x = p[0] - o[0], y = p[1] - o[1], z = p[2] - o[2]; f d = x * x + y * y + z * z, q = 0, r = 0; const f s = p[3] * o[3] + p[4] * o[4] + p[5] * o[5] + p[6] * o[6] < 0 ? -1 : 1; for (int k = 3; k < 7; k++) { const f e = p[k] - s * o[k]; q += e * e; } if (d + q < 1e-14f) { WENT[b] = 0; return; } for (int k = 0; k < 3; k++) { const f e = ab(CO[b][k]) + HS[b][k] * 1.5f; r += e * e; } WENT[b] = sq(d) + 2.1f * sq(q * r); for (int k = 0; k < 7; k++) o[k] = p[k]; }
     /* where a neighbour stands in the list of the last step */
static void epoch(int b) { const f *p = P[b]; f *e = E7[b]; const f dx = p[0] - e[0], dy = p[1] - e[1], dz = p[2] - e[2], q = ab(p[3] * e[3] + p[4] * e[4] + p[5] * e[5] + p[6] * e[6]); if (EP[b] > 0 && dx * dx + dy * dy + dz * dz < 1.2e-5f && q > 0.999995f) return; for (int k = 0; k < 7; k++) e[k] = p[k]; EP[b]++; }
static int stillFor = 3; static void thaw(int b);
EXPORT(put) void put(int b, int state) { if (b >= nb) nb = b + 1; DEEP[b] = 0; ST[b] = state; STILL[b] = 0; HEAD[b] = -1; ROOT[b] = -1; GEN[b]++; SUP[b] = 0; SA[b] = 0; HIT[b] = 0; STEP0[b] = STEP1[b] = 255; RF[b][0] = 1e9f; if (state == KIN) { for (int k = 0; k < 7; k++) KT[b][k] = P[b][k]; KS[b] = nkin; kin[nkin++] = b; } frame(b); for (int k = 0; k < 7; k++) E7[b][k] = P[b][k]; EP[b]++; WP[b][0] = 1e9f; }
static void release(int b) { int l = HEAD[b]; HEAD[b] = -1; RF[b][0] = 1e9f; while (l >= 0) { const int c = LB[l], n = LN[l]; if (LG[l] == GEN[c] && ST[c] == FROZEN) thaw(c); l = n; } }
static void unroot(int b) { if (ROOT[b] >= 0) { LOAD[ROOT[b]] -= 1 / IM[b]; ROOT[b] = -1; } }
static int stack_[MB]; static void thaw(int b) { if (ST[b] != FROZEN) return; int n = 0; stack_[n++] = b; ST[b] = DYN; STILL[b] = 0; GEN[b]++; unroot(b); EV[nev * 8] = 5; EV[nev * 8 + 1] = b; if (nev < 32767) nev++; while (n) { const int c = stack_[--n]; int l = HEAD[c]; HEAD[c] = -1; while (l >= 0) { const int d = LB[l]; if (LG[l] == GEN[d] && ST[d] == FROZEN) { ST[d] = DYN; STILL[d] = stillFor > 1 ? stillFor - 1 : 0; /* it falls at once if its support has gone; if it has not moved by the next look and is still carried, it may rest again */ GEN[d]++; unroot(d); EV[nev * 8] = 5; EV[nev * 8 + 1] = d; if (nev < 32767) nev++; stack_[n++] = d; } l = LN[l]; } } }
EXPORT(free) void freeUp(int b) { thaw(b); }
EXPORT(drop) void drop(int b) { if (ST[b] == FROZEN) unroot(b); release(b); if (ST[b] == KIN) { const int s = KS[b]; kin[s] = kin[--nkin]; KS[kin[s]] = s; for (int k = 0; k < 12; k++) KF[s][k] = KF[nkin][k]; KS[b] = -1; } ST[b] = NONE; GEN[b]++; if (SI[b] >= 0) { freeSh[nfreeSh++] = SI[b]; SI[b] = -1; } if (SLOT[b] >= 0) { freeS[nfreeS++] = SLOT[b]; SS[SLOT[b]].body = -1; SLOT[b] = -1; } }
/** A piece that is held by a joint of the building follows it; let go, it keeps its speed. */
EXPORT(turn) void turn(int b, int state) { if (ST[b] == state) return; if (ST[b] == FROZEN) unroot(b); release(b); if (ST[b] == KIN) { const int s = KS[b]; kin[s] = kin[--nkin]; KS[kin[s]] = s; KS[b] = -1; } ST[b] = state; GEN[b]++; STILL[b] = 0; ROOT[b] = -1; RF[b][0] = 1e9f; if (state == KIN) { for (int k = 0; k < 7; k++) KT[b][k] = P[b][k]; KS[b] = nkin; kin[nkin++] = b; } }
EXPORT(slot) Stress *slot(int b) { int s = nfreeS ? freeS[--nfreeS] : ns < MS ? ns++ : -1; SLOT[b] = s; if (s < 0) return 0; __builtin_memset(&SS[s], 0, sizeof(Stress)); SS[s].body = b; return &SS[s]; }
EXPORT(firmer) void firmer(int b, int q, int k, f by) { if (SLOT[b] >= 0) SS[SLOT[b]].fac[q][k] *= by; }
EXPORT(peaks) f *peaks(int b) { return SLOT[b] < 0 ? 0 : &SS[SLOT[b]].peak[0][0]; }
EXPORT(join) int join(int a, int b, f ax, f ay, f az, f cap, f mp, f most, f full) {
  int k = -1; for (int i = 0; i < nj; i++) if (!J[i].on) { k = i; break; } if (k < 0) { if (nj >= MJ) return -1; k = nj++; } Joint *q = &J[k]; __builtin_memset(q, 0, sizeof(Joint)); q->a = a; q->b = b; q->on = 1; q->cap = cap; q->mp = mp; q->most = most; q->full = full; const f p[3] = { ax, ay, az };
  for (int s = 0; s < 2; s++) { const int c = s ? b : a; frame(c); f *l = s ? q->lb : q->la; const f d[3] = { p[0] - P[c][0], p[1] - P[c][1], p[2] - P[c][2] }, *x = P[c]; const f qx = -x[3], qy = -x[4], qz = -x[5], w = x[6], tx = 2 * (qy * d[2] - qz * d[1]), ty = 2 * (qz * d[0] - qx * d[2]), tz = 2 * (qx * d[1] - qy * d[0]); l[0] = d[0] + w * tx + qy * tz - qz * ty; l[1] = d[1] + w * ty + qz * tx - qx * tz; l[2] = d[2] + w * tz + qx * ty - qy * tx; } return k;
}
EXPORT(unjoin) void unjoin(int k) { if (!J[k].on) return; J[k].on = 0; if (ST[J[k].a] == FROZEN) thaw(J[k].a); if (ST[J[k].b] == FROZEN) thaw(J[k].b); }

static f stillBy = 0.00014f, stillTurn = 0.99993f;
/** For how many looks (one every twelve steps) and how little a piece must have moved before it is asked whether it is held up. */
static f sameBy = 1.5e-4f, sameTurn = 0.99997f; static int faceFor = 3; static f pressed = 1, deepAt = 0.09f;
EXPORT(tune2) void tune2(f down, f deep) { pressed = down; deepAt = deep; }
EXPORT(tune) void tune(int times, f by, f same, int face) { faceFor = face; stillFor = times; stillBy = by * by; stillTurn = 1 - 0.5f * by * by; sameBy = same * same; sameTurn = 1 - 0.2f * same * same; }
// ---- shapes against shapes ---------------------------------------------------------------------------------------------------
static inline f supp(const Shape *g, f x, f y, f z) { f m = -1e30f; const int n = g->nv; for (int i = 0; i < n; i++) { const f v = g->X[i] * x + g->Y[i] * y + g->Z[i] * z; m = v > m ? v : m; } return m; }
static inline void suppPt(const Shape *g, const f *d, f *o) { f m = -1e30f; int q = 0; for (int i = 0; i < g->nv; i++) { const f v = g->X[i] * d[0] + g->Y[i] * d[1] + g->Z[i] * d[2]; if (v > m) { m = v; q = i; } } o[0] = g->X[q]; o[1] = g->Y[q]; o[2] = g->Z[q]; }
static int clipPoly(f p[][3], int n, const f *m, f d, f o[][3]) { int c = 0; for (int i = 0; i < n; i++) { const f *a = p[i], *b = p[(i + 1) % n], da = dot(m, a) - d, db = dot(m, b) - d; if (da <= 0) { o[c][0] = a[0]; o[c][1] = a[1]; o[c][2] = a[2]; c++; } if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const f t = da / (da - db); for (int k = 0; k < 3; k++) o[c][k] = a[k] + (b[k] - a[k]) * t; c++; } if (c > 14) break; } return c; }
/** Keeps up to four points that span the contact, the deepest first. */
static void keep4(Man *m, f p[][3], f *s, int n) {
  int k[4], c = 0; if (n <= 4) { for (int i = 0; i < n; i++) k[c++] = i; } else {
    int a = 0; for (int i = 1; i < n; i++) if (s[i] < s[a]) a = i; k[c++] = a; f best = -1; int b = a; for (int i = 0; i < n; i++) { const f d[3] = { p[i][0] - p[a][0], p[i][1] - p[a][1], p[i][2] - p[a][2] }, l = dot(d, d); if (l > best) { best = l; b = i; } } k[c++] = b;
    f hi = 0, lo = 0; int x = -1, y = -1; const f e[3] = { p[b][0] - p[a][0], p[b][1] - p[a][1], p[b][2] - p[a][2] }; for (int i = 0; i < n; i++) { const f d[3] = { p[i][0] - p[a][0], p[i][1] - p[a][1], p[i][2] - p[a][2] }; f q[3]; crs(e, d, q); const f v = dot(q, m->n); if (v > hi) { hi = v; x = i; } if (v < lo) { lo = v; y = i; } } if (x >= 0) k[c++] = x; if (y >= 0) k[c++] = y;
  }
  m->np = c; for (int i = 0; i < c; i++) { for (int q = 0; q < 3; q++) m->p[i][q] = p[k[i]][q]; m->sep[i] = s[k[i]]; }
}
/** The axis on which a pair was last found apart, and by how much: tried first the next time. */
static inline f onAxis(const Shape *ga, const Shape *gb, const f *xa, const f *xb, int k, const f *D) {
  if (k < 16) return k < ga->nf ? -supp(gb, -ga->A[k], -ga->B[k], -ga->C[k]) - ga->O[k] : -1e9f; if (k < 32) { k -= 16; return k < gb->nf ? -supp(ga, -gb->A[k], -gb->B[k], -gb->C[k]) - gb->O[k] : -1e9f; }
  k -= 32; f c[3]; crs(xa + 3 + (k / 3) * 3, xb + 3 + (k % 3) * 3, c); const f l = dot(c, c); if (l < 0.01f) return -1e9f; const f il = (dot(D, c) < 0 ? -1 : 1) / sq(l); c[0] *= il; c[1] *= il; c[2] *= il; return -supp(gb, -c[0], -c[1], -c[2]) - supp(ga, c[0], c[1], c[2]);
}
/** Where two pieces touch, on one face of one of them. */
static int onFace(const Shape *ga, const Shape *gb, int who, int fi, f margin, Man *m) {
  const Shape *R = who ? gb : ga, *I = who ? ga : gb; const f n[3] = { R->A[fi], R->B[fi], R->C[fi] }; int fI = 0; f low = 1e9f; for (int i = 0; i < I->nf; i++) { const f v = n[0] * I->A[i] + n[1] * I->B[i] + n[2] * I->C[i]; if (v < low) { low = v; fI = i; } }
  f A[16][3], B[16][3]; int c = I->n[fI]; for (int i = 0; i < c; i++) { const int k = I->i[fI][i]; A[i][0] = I->X[k]; A[i][1] = I->Y[k]; A[i][2] = I->Z[k]; } f (*cur)[3] = A, (*nxt)[3] = B;
  const int rn = R->n[fi]; for (int i = 0; i < rn && c; i++) { const int p = R->i[fi][i], q = R->i[fi][(i + 1) % rn]; const f e[3] = { R->X[q] - R->X[p], R->Y[q] - R->Y[p], R->Z[q] - R->Z[p] }; f w[3]; crs(e, n, w); const f l = dot(w, w); if (l < 1e-10f) continue; const f il = 1 / sq(l); w[0] *= il; w[1] *= il; w[2] *= il; c = clipPoly(cur, c, w, w[0] * R->X[p] + w[1] * R->Y[p] + w[2] * R->Z[p] + 1e-4f, nxt); f (*t)[3] = cur; cur = nxt; nxt = t; }
  if (!c) { m->fi = -1; return 0; } const f d = R->O[fi]; f sp[16], out[16][3]; int k = 0; for (int i = 0; i < c; i++) { const f s = dot(n, cur[i]) - d; if (s <= margin) { for (int q = 0; q < 3; q++) out[k][q] = cur[i][q] - n[q] * s * 0.5f; sp[k++] = s; } } if (!k) { m->fi = -1; return 0; }
  for (int q = 0; q < 3; q++) m->n[q] = who ? -n[q] : n[q]; keep4(m, out, sp, k); return 1;
}
static int collide(int a, int b, f margin, Man *m) {
  const Shape *ga = &SHP[SI[a]], *gb = &SHP[SI[b]]; const f *xa = XF[a], *xb = XF[b], D[3] = { xb[0] - xa[0], xb[1] - xa[1], xb[2] - xa[2] }; f best = -1e9f; int who = 0, fi = 0;
  // the gap along a face normal is never more than the distance of the other centre from that face: most faces need no closer look
  for (int s = 0; s < 2; s++) {
    const Shape *A = s ? gb : ga, *B = s ? ga : gb; const f *c = s ? xa : xb; f far[NF]; const int nf = A->nf; int first = 0; f top = -1e9f; for (int i = 0; i < nf; i++) far[i] = A->A[i] * c[0] + A->B[i] * c[1] + A->C[i] * c[2] - A->O[i]; for (int i = 0; i < nf; i++) if (far[i] > top) { top = far[i]; first = i; }
    for (int z = -1; z < nf; z++) { const int i = z < 0 ? first : z; if (z == first || far[i] <= best) continue; const f e = -supp(B, -A->A[i], -A->B[i], -A->C[i]) - A->O[i]; if (e > margin) { m->fi = s * 16 + i; m->tw = e; return 0; } if (e > best + (s ? 0.002f : 0)) { best = e; who = s; fi = i; } }
  }
  f be = -1e9f, en[3] = { 0 }; int ea = 0, eb = 0; for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) { f c[3]; crs(xa + 3 + i * 3, xb + 3 + j * 3, c); const f l = dot(c, c); if (l < 0.01f) continue; const f il = 1 / sq(l), dc = dot(D, c) * il; if (ab(dc) <= mx(be, best + 0.006f)) continue; const f sg = dc < 0 ? -il : il; for (int k = 0; k < 3; k++) c[k] *= sg; const f e = -supp(gb, -c[0], -c[1], -c[2]) - supp(ga, c[0], c[1], c[2]); if (e > margin) { m->fi = 32 + i * 3 + j; m->tw = e; return 0; } if (e > be) { be = e; en[0] = c[0]; en[1] = c[1]; en[2] = c[2]; ea = i; eb = j; } }
  if (be > best + 0.006f && be > 0.9f * best) {
    f p[3], q[3]; const f mc[3] = { -en[0], -en[1], -en[2] }; suppPt(ga, en, p); suppPt(gb, mc, q); const f *u = xa + 3 + ea * 3, *v = xb + 3 + eb * 3, r[3] = { q[0] - p[0], q[1] - p[1], q[2] - p[2] }, uv = dot(u, v), ur = dot(u, r), vr = dot(v, r), dn = 1 - uv * uv; f s = dn > 1e-4f ? (ur - uv * vr) / dn : 0, t = dn > 1e-4f ? (uv * ur - vr) / dn : 0; const f la = 2 * HS[a][ea], lb = 2 * HS[b][eb]; s = cl(s, -la, la); t = cl(t, -lb, lb); f pt[1][3], sp[1] = { be }; for (int k = 0; k < 3; k++) pt[0][k] = 0.5f * (p[k] + u[k] * s + q[k] + v[k] * t); for (int k = 0; k < 3; k++) m->n[k] = en[k]; keep4(m, pt, sp, 1); m->who = 2; m->age = 0; return 1;
  }
  m->who = who; m->fi = fi; m->age = 0; return onFace(ga, gb, who, fi, margin, m);
}
// The finer broken material on the street is something to lie on: pieces that come down later land on it.
static inline f bedAt(f x, f z) { if (bedTop <= 0) return 0; const int i = (int)((x - bx0) * bic), j = (int)((z - bz0) * bic); return i < 0 || j < 0 || i >= bw || j >= bd ? 0 : BEDc[j * bw + i]; }
static int ground(int b, f margin, Man *m) { const Shape *g = &SHP[SI[b]]; f p[16][3], s[16]; int c = 0; for (int i = 0; i < g->nv; i++) { const f h = bedAt(g->X[i], g->Z[i]); if (g->Y[i] - h >= margin) continue; int dup = 0; for (int j = 0; j < c; j++) if (ab(p[j][0] - g->X[i]) + ab(p[j][2] - g->Z[i]) < 1e-4f) dup = 1; if (dup) continue; s[c] = g->Y[i] - h; p[c][0] = g->X[i]; p[c][1] = h; p[c][2] = g->Z[i]; c++; } if (!c) return 0; m->n[0] = 0; m->n[1] = 1; m->n[2] = 0; keep4(m, p, s, c); return 1; }

// ---- grid -----------------------------------------------------------------------------------------------------------------------
static inline int cx(f x) { const int i = (int)((x - gx0) / CS); return x < gx0 ? 0 : i >= gw ? gw - 1 : i; } static inline int cz(f z) { const int i = (int)((z - gz0) / CS); return z < gz0 ? 0 : i >= gd ? gd - 1 : i; } static inline int cy(f y) { const int i = (int)(y / CS); return y < 0 ? 0 : i >= gh ? gh - 1 : i; }
static void grid(void) {
  { f top = 4; for (int b = 0; b < nb; b++) if (ST[b] && SI[b] >= 0 && !(FLAG[b] & 1)) top = mx(top, AB[b][4]); const int k = (int)(top / CS) + 2; gh = k < gH ? k : gH; }
  const int n = gw * gd * gh; __builtin_memset(GC, 0, (n + 1) * 4);
  for (int b = 0; b < nb; b++) { if (!ST[b] || (FLAG[b] & 1) || SI[b] < 0) continue; const f *A = AB[b]; const int i0 = cx(A[0]), i1 = cx(A[3]), j0 = cz(A[2]), j1 = cz(A[5]), k0 = cy(A[1]), k1 = cy(A[4]); for (int k = k0; k <= k1; k++) for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) GC[(k * gd + j) * gw + i + 1]++; }
  int s = 0; for (int c = 0; c < n; c++) { s += GC[c + 1]; GC[c + 1] = s; GT[c] = GC[c]; } nGI = s; if (s > capGI) { nGI = 0; __builtin_memset(GC, 0, (n + 1) * 4); return; }
  for (int b = 0; b < nb; b++) { if (!ST[b] || (FLAG[b] & 1) || SI[b] < 0) continue; const f *A = AB[b]; const int i0 = cx(A[0]), i1 = cx(A[3]), j0 = cz(A[2]), j1 = cz(A[5]), k0 = cy(A[1]), k1 = cy(A[4]); for (int k = k0; k <= k1; k++) for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) { const int q = GT[(k * gd + j) * gw + i]++; GI[q] = b; Cell *e = &GB[q]; e->lo[0] = A[0]; e->lo[1] = A[1]; e->lo[2] = A[2]; e->key = ST[b] == DYN ? b : b | 1 << 24; e->hi[0] = A[3]; e->hi[1] = A[4]; e->hi[2] = A[5]; e->hi[3] = 1e9f; } }
}
static int joined(int a, int b);
/** Turns an arm from a body's own axes into the world, and a place in the world into the body's own axes. */
static inline void spin(const f *x, const f *l, f *o) { const f tx = 2 * (x[4] * l[2] - x[5] * l[1]), ty = 2 * (x[5] * l[0] - x[3] * l[2]), tz = 2 * (x[3] * l[1] - x[4] * l[0]); o[0] = l[0] + x[6] * tx + x[4] * tz - x[5] * ty; o[1] = l[1] + x[6] * ty + x[5] * tx - x[3] * tz; o[2] = l[2] + x[6] * tz + x[3] * ty - x[4] * tx; }
static inline void unspin(const f *x, const f *p, f *o) { const f d[3] = { p[0] - x[0], p[1] - x[1], p[2] - x[2] }, qx = -x[3], qy = -x[4], qz = -x[5], w = x[6], tx = 2 * (qy * d[2] - qz * d[1]), ty = 2 * (qz * d[0] - qx * d[2]), tz = 2 * (qx * d[1] - qy * d[0]); o[0] = d[0] + w * tx + qy * tz - qz * ty; o[1] = d[1] + w * ty + qz * tx - qx * tz; o[2] = d[2] + w * tz + qx * ty - qy * tx; }
/** How one body is turned as seen from another. */
static inline void relative(const f *a, const f *b, f *q) { const f x = -a[3], y = -a[4], z = -a[5], w = a[6]; q[0] = w * b[3] + x * b[6] + y * b[5] - z * b[4]; q[1] = w * b[4] - x * b[5] + y * b[6] + z * b[3]; q[2] = w * b[5] + x * b[4] - y * b[3] + z * b[6]; q[3] = w * b[6] - x * b[3] - y * b[4] - z * b[5]; }
/** After a hit, do not start the next step with the blow. */
static unsigned char STRUCK[MB];
static inline void calm(Man *m) { if (!STRUCK[m->b] && (m->a < 0 || !STRUCK[m->a])) return;      /* a light stone under a heavy load keeps its load */ const f ib = IM[m->b]; f most = 0; for (int k = 0; k < m->np; k++) { const f blow = m->jn[k] * ib; most = mx(most, blow); if (blow > 0.35f) m->jn[k] *= 0.07f / blow; } if (most > 0.35f) { const f u = 0.07f / most; m->ft[0] *= u; m->ft[1] *= u; m->ft[2] *= u; m->tw *= u; } }
/** Starts a contact from what the same two bodies did to each other in the last step. */
static void carry(Man *m, const Man *o) { m->ft[0] = m->ft[1] = m->ft[2] = m->tw = 0; for (int i = 0; i < m->np; i++) m->jn[i] = 0; if (!o) return; int hit = 0; for (int i = 0; i < m->np; i++) for (int j = 0; j < o->np; j++) { const f e[3] = { o->p[j][0] - m->p[i][0], o->p[j][1] - m->p[i][1], o->p[j][2] - m->p[i][2] }; if (dot(e, e) < 0.0025f) { m->jn[i] = o->jn[j]; hit = 1; break; } } if (hit) { const f u = dot(o->ft, m->n); for (int k = 0; k < 3; k++) m->ft[k] = o->ft[k] - u * m->n[k]; m->tw = o->tw; calm(m); } }
static inline f sum3(v4 x) { return x[0] + x[1] + x[2]; }
static inline v4 V3(const f *a) { return (v4){ a[0], a[1], a[2], 0 }; }
static inline v4 turn3(const f *I, const f *c) { return (v4){ I[0] * c[0] + I[1] * c[1] + I[2] * c[2], I[1] * c[0] + I[3] * c[1] + I[4] * c[2], I[2] * c[0] + I[4] * c[1] + I[5] * c[2], 0 }; }
/** One row: direction d at arms ra and rb (or a pure turn about d). */
static inline void row(Row *r, const Man *m, const f *d, const f *ra, const f *rb, int twist) {
  const int a = m->a, b = m->b; f c[3]; f K = 0; const f ia = a < 0 || ST[a] == FROZEN ? 0 : IM[a], ib = IM[b]; const v4 z = { 0, 0, 0, 0 }; r->ja = r->ia = z; r->n = z; if (!twist) { r->n = V3(d); K = ia + ib; }
  if (a >= 0 && ST[a] == DYN) { if (twist) { c[0] = d[0]; c[1] = d[1]; c[2] = d[2]; } else crs(ra, d, c); r->ja = V3(c); r->ia = turn3(IW[a], c); K += sum3(r->ja * r->ia); }
  if (twist) { c[0] = d[0]; c[1] = d[1]; c[2] = d[2]; } else crs(rb, d, c); r->jb = V3(c); r->ib = turn3(IW[b], c); K += sum3(r->jb * r->ib); r->m = K > 1e-12f ? 1 / K : 0; r->bias = 0;
}
static void tangents(const f *n, f *t, f *s) { if (ab(n[0]) > 0.7f) { const f l = 1 / sq(n[0] * n[0] + n[1] * n[1]); t[0] = -n[1] * l; t[1] = n[0] * l; t[2] = 0; } else { const f l = 1 / sq(n[1] * n[1] + n[2] * n[2]); t[0] = 0; t[1] = -n[2] * l; t[2] = n[1] * l; } crs(n, t, s); }
/** Rows of a contact: one per point that pushes, two for friction at the middle, one against turning on the spot. */
static void prep(Man *m, Row *r) {
  const int a = m->a, b = m->b, np = m->np; const f *n = m->n; f t[3], s[3], mid[3] = { 0, 0, 0 }, ra[3] = { 0, 0, 0 }, rb[3]; tangents(n, t, s); f w = 0, S = 0;
  for (int i = 0; i < np; i++) { for (int k = 0; k < 3; k++) { ra[k] = a < 0 ? 0 : m->p[i][k] - P[a][k]; rb[k] = m->p[i][k] - P[b][k]; } Row *q = r + 3 + i; row(q, m, n, ra, rb, 0); q->bias = m->sep[i] > 0 ? m->sep[i] / DT : 0; q->lam = m->jn[i]; const f g = m->jn[i] + 1e-3f; w += g; S += m->jn[i]; for (int k = 0; k < 3; k++) mid[k] += g * m->p[i][k]; }
  for (int k = 0; k < 3; k++) { mid[k] /= w; ra[k] = a < 0 ? 0 : mid[k] - P[a][k]; rb[k] = mid[k] - P[b][k]; } row(r, m, t, ra, rb, 0); row(r + 1, m, s, ra, rb, 0); row(r + 2, m, n, ra, rb, 1);
  f arm = 0; for (int i = 0; i < np; i++) { const f d[3] = { m->p[i][0] - mid[0], m->p[i][1] - mid[1], m->p[i][2] - mid[2] }; arm += sq(dot(d, d)); } r[2].bias = arm / np; r->lam = dot(m->ft, t); r[1].lam = dot(m->ft, s); r[2].lam = np > 1 ? m->tw : 0; m->sum = S;
}
static inline void push(int b, const f *j, const f *r, f sg) { const f im = IM[b] * sg; f *v = (f *)&VV[b]; v[0] += j[0] * im; v[1] += j[1] * im; v[2] += j[2] * im; if (ST[b] != DYN) return; const f *I = IW[b]; f c[3]; crs(r, j, c); f *w = (f *)&WW[b]; w[0] += sg * (I[0] * c[0] + I[1] * c[1] + I[2] * c[2]); w[1] += sg * (I[1] * c[0] + I[3] * c[1] + I[4] * c[2]); w[2] += sg * (I[2] * c[0] + I[4] * c[1] + I[5] * c[2]); }

// things that happen are noted per group and handed on in the order of the groups
static int nevP[PARTS + 1];
static void eventIn(int g, int kind, int body, f a, f b, const f *p, f v) { if (nevP[g] >= PER) return; f *e = EVP[g * PER + nevP[g]++]; e[0] = kind; e[1] = body; e[2] = a; e[3] = b; e[4] = p[0]; e[5] = p[1]; e[6] = p[2]; e[7] = v; }
static void gather(int n) { for (int g = 0; g < n; g++) { for (int i = 0; i < nevP[g] && nev < 32767; i++, nev++) for (int k = 0; k < 8; k++) EV[nev * 8 + k] = EVP[g * PER + i][k]; nevP[g] = 0; } }
static int jtNext[MJ * 2], jtHead[MB]; static int jtReady;
static int joined(int a, int b) { for (int q = jtHead[a]; q >= 0; q = jtNext[q]) { const Joint *k = &J[q >> 1]; if (k->on && (k->a == b || k->b == b)) return 1; } return 0; }
static void event(int kind, int body, f a, f b, const f *p, f v) { if (nev >= 32767) return; f *e = EV + nev++ * 8; e[0] = kind; e[1] = body; e[2] = a; e[3] = b; e[4] = p[0]; e[5] = p[1]; e[6] = p[2]; e[7] = v; }

// ---- one step ----------------------------------------------------------------------------------------------------------------------
static void joints0(int z) {
  for (int g = JZ[z]; g < JZ[z + 1]; g++) { Joint *q = &J[JO[g]]; if (!q->on) continue; const int a = q->a, b = q->b; if (ST[a] != DYN && ST[b] != DYN) continue; f A[3], B[3];
    for (int s = 0; s < 2; s++) { const int c = s ? b : a; const f *l = s ? q->lb : q->la, *x = P[c]; f *o = s ? q->rb : q->ra; const f tx = 2 * (x[4] * l[2] - x[5] * l[1]), ty = 2 * (x[5] * l[0] - x[3] * l[2]), tz = 2 * (x[3] * l[1] - x[4] * l[0]); o[0] = l[0] + x[6] * tx + x[4] * tz - x[5] * ty; o[1] = l[1] + x[6] * ty + x[5] * tx - x[3] * tz; o[2] = l[2] + x[6] * tz + x[3] * ty - x[4] * tx; f *w = s ? B : A; for (int k = 0; k < 3; k++) w[k] = x[k] + o[k]; }
    f K[3][3] = { { 0 } }; for (int s = 0; s < 2; s++) { const int c = s ? b : a; const f im = IM[c], *r = s ? q->rb : q->ra; for (int k = 0; k < 3; k++) K[k][k] += im; if (ST[c] != DYN) continue; const f *I = IW[c], S[3][3] = { { 0, -r[2], r[1] }, { r[2], 0, -r[0] }, { -r[1], r[0], 0 } }, Q[3][3] = { { I[0], I[1], I[2] }, { I[1], I[3], I[4] }, { I[2], I[4], I[5] } }; for (int m = 0; m < 3; m++) for (int n = 0; n < 3; n++) for (int u = 0; u < 3; u++) for (int v = 0; v < 3; v++) K[m][n] += S[m][u] * Q[u][v] * S[n][v]; }
    const f c0 = K[1][1] * K[2][2] - K[1][2] * K[1][2], c1 = K[0][2] * K[1][2] - K[0][1] * K[2][2], c2 = K[0][1] * K[1][2] - K[0][2] * K[1][1], det = K[0][0] * c0 + K[0][1] * c1 + K[0][2] * c2, id = det > 1e-24f ? 1 / det : 0; q->K[0] = c0 * id; q->K[1] = c1 * id; q->K[2] = c2 * id; q->K[3] = (K[0][0] * K[2][2] - K[0][2] * K[0][2]) * id; q->K[4] = (K[0][1] * K[0][2] - K[0][0] * K[1][2]) * id; q->K[5] = (K[0][0] * K[1][1] - K[0][1] * K[0][1]) * id;
    { const f l = sq(dot(q->rb, q->rb)) + 1e-6f; for (int k = 0; k < 3; k++) q->dir[k] = q->rb[k] / l; }
    f e2 = 0; for (int k = 0; k < 3; k++) { const f e = B[k] - A[k]; e2 += e * e; } { /* bars that are pulled apart yield: they give up to a hand's width, then they are out of the concrete */ const f l = sq(e2), u = l > 0.006f ? (l - 0.006f) / l : 0; f d[3]; for (int k = 0; k < 3; k++) { const f e = (B[k] - A[k]) * u; q->bias[k] = cl(0.1f * e / DT, -0.5f, 0.5f); d[k] = 0.04f * e; } if (u > 0) { const f *x = P[a], qx = -x[3], qy = -x[4], qz = -x[5], tx = 2 * (qy * d[2] - qz * d[1]), ty = 2 * (qz * d[0] - qx * d[2]), tz = 2 * (qx * d[1] - qy * d[0]); q->la[0] += d[0] + x[6] * tx + qy * tz - qz * ty; q->la[1] += d[1] + x[6] * ty + qz * tx - qx * tz; q->la[2] += d[2] + x[6] * tz + qx * ty - qy * tx; q->slip += sq(dot(d, d)); } } if (e2 > 0.12f || q->slip > 0.25f) q->over += 2;
    push(b, q->acc, q->rb, 1); push(a, q->acc, q->ra, -1); for (int k = 0; k < 3; k++) q->at[k] = 0; }
}
static void joints1(int z) {
  for (int g = JZ[z]; g < JZ[z + 1]; g++) { Joint *q = &J[JO[g]]; if (!q->on) continue; const int a = q->a, b = q->b; if (ST[a] != DYN && ST[b] != DYN) continue;
    // bent bars resist turning with a steady moment
    { f *wa = (f *)&WW[a], *wb = (f *)&WW[b], w[3] = { wb[0] - wa[0], wb[1] - wa[1], wb[2] - wa[2] }; const f l = sq(dot(w, w)); if (l > 1e-5f) { f k = 0; for (int s = 0; s < 2; s++) { const int c = s ? b : a; if (ST[c] != DYN) continue; const f *I = IW[c]; k += (I[0] * w[0] * w[0] + I[3] * w[1] * w[1] + I[5] * w[2] * w[2] + 2 * (I[1] * w[0] * w[1] + I[2] * w[0] * w[2] + I[4] * w[1] * w[2])) / (l * l); } if (k > 0) { f t[3], o[3] = { q->at[0], q->at[1], q->at[2] }; for (int c = 0; c < 3; c++) t[c] = o[c] - w[c] / l * (l / k); const f T = sq(dot(t, t)), cap = (q->mp + q->full * mx(0, 1 - q->turn * 4)) * DT, g = T > cap ? cap / T : 1; for (int c = 0; c < 3; c++) { t[c] *= g; q->at[c] = t[c]; t[c] -= o[c]; } for (int s = 0; s < 2; s++) { const int c = s ? b : a; if (ST[c] != DYN) continue; const f *I = IW[c], sg = s ? 1 : -1; f *v = (f *)&WW[c]; v[0] += sg * (I[0] * t[0] + I[1] * t[1] + I[2] * t[2]); v[1] += sg * (I[1] * t[0] + I[3] * t[1] + I[4] * t[2]); v[2] += sg * (I[2] * t[0] + I[4] * t[1] + I[5] * t[2]); } } } }
    const f *va = (f *)&VV[a], *wa = (f *)&WW[a], *vb = (f *)&VV[b], *wb = (f *)&WW[b], *ra = q->ra, *rb = q->rb; const f e[3] = { -(vb[0] + wb[1] * rb[2] - wb[2] * rb[1] - va[0] - wa[1] * ra[2] + wa[2] * ra[1] + q->bias[0]), -(vb[1] + wb[2] * rb[0] - wb[0] * rb[2] - va[1] - wa[2] * ra[0] + wa[0] * ra[2] + q->bias[1]), -(vb[2] + wb[0] * rb[1] - wb[1] * rb[0] - va[2] - wa[0] * ra[1] + wa[1] * ra[0] + q->bias[2]) }, *K = q->K;
    f t[3] = { q->acc[0] + K[0] * e[0] + K[1] * e[1] + K[2] * e[2], q->acc[1] + K[1] * e[0] + K[3] * e[1] + K[4] * e[2], q->acc[2] + K[2] * e[0] + K[4] * e[1] + K[5] * e[2] }; { const f c = dot(t, q->dir), low = -0.08f * q->cap * DT; if (c < low) for (int k = 0; k < 3; k++) t[k] += q->dir[k] * (low - c); }      /* bare bars pull with all their strength but fold when they are pushed */
    const f T = sq(dot(t, t)), cap = q->cap * DT, g = T > cap ? cap / T : 1; f d[3]; for (int c = 0; c < 3; c++) { t[c] *= g; d[c] = t[c] - q->acc[c]; q->acc[c] = t[c]; } push(b, d, q->rb, 1); push(a, d, q->ra, -1); }
}
static int down_;      /* contacts lie in order of height: every second pass goes from the top down, so that the weight above is felt below at once */
static void contacts1(int warm, int z) {
  const int first = ZS[z], last = ZS[z + 1] - 1; for (int q = first; q <= last; q++) { const int g = down_ ? last - (q - first) : q;
    const int i = GO[g]; Man *m = &M[OR[i]]; Row *r = &RW[RS[i]]; const int a = m->a < 0 ? MB : m->a, b = m->b, np = m->np; v4 va = VV[a], wa = WW[a], vb = VV[b], wb = WW[b]; const f ma = a == MB || ST[a] == FROZEN ? 0 : IM[a], mb = IM[b];
    if (warm) { for (int k = 0; k < 3 + np; k++) { const f l = r[k].lam; if (l == 0) continue; va -= r[k].n * (ma * l); wa -= r[k].ia * l; vb += r[k].n * (mb * l); wb += r[k].ib * l; } VV[a] = va; WW[a] = wa; VV[b] = vb; WW[b] = wb; continue; }
    f S = 0; for (int k = 3; k < 3 + np; k++) S += r[k].lam; const f lim = m->mu * S;
    { f d0 = sum3(r[0].n * (vb - va) + r[0].jb * wb - r[0].ja * wa) * r[0].m, d1 = sum3(r[1].n * (vb - va) + r[1].jb * wb - r[1].ja * wa) * r[1].m, x = r[0].lam - d0, y = r[1].lam - d1; const f l2 = x * x + y * y; if (l2 > lim * lim) { const f g = lim / sq(l2); x *= g; y *= g; } d0 = x - r[0].lam; d1 = y - r[1].lam; r[0].lam = x; r[1].lam = y; const v4 j = r[0].n * d0 + r[1].n * d1; va -= j * ma; vb += j * mb; wa -= r[0].ia * d0 + r[1].ia * d1; wb += r[0].ib * d0 + r[1].ib * d1; }
    if (np > 1) { const f tl = lim * r[2].bias; f x = cl(r[2].lam - sum3(r[2].jb * wb - r[2].ja * wa) * r[2].m, -tl, tl); const f d = x - r[2].lam; r[2].lam = x; wa -= r[2].ia * d; wb += r[2].ib * d; }
    for (int k = 3; k < 3 + np; k++) { Row *q = r + k; f l = q->lam - (sum3(q->n * (vb - va) + q->jb * wb - q->ja * wa) + q->bias) * q->m; l = l < 0 ? 0 : l > m->cap ? m->cap : l; const f d = l - q->lam; q->lam = l; va -= q->n * (ma * d); wa -= q->ia * d; vb += q->n * (mb * d); wb += q->ib * d; }
    VV[a] = va; WW[a] = wa; VV[b] = vb; WW[b] = wb;
  }
}
/**
 * Last pass, from the bottom up: what is truly held up, link by link from the ground, does not give way under what lands on
 * it. Without it a slab of ten tonnes sinks into the small lump it falls on, because each round passes on only a little of
 * the force through the light one.
 */
static void contacts2(int z) {
  for (int g = ZS[z]; g < ZS[z + 1]; g++) {
    const int i = GO[g]; const Man *m = &M[OR[i]]; Row *r = &RW[RS[i]]; if (m->a < 0) { const int b = m->b; v4 vb = VV[b], wb = WW[b]; const f mb = IM[b]; for (int k = 3; k < 3 + m->np; k++) { Row *q = r + k; f l = q->lam - (sum3(q->n * vb + q->jb * wb) + q->bias) * q->m; l = l < 0 ? 0 : l > m->cap ? m->cap : l; const f d = l - q->lam; q->lam = l; vb += q->n * (mb * d); wb += q->ib * d; } VV[b] = vb; WW[b] = wb; continue; }
    const int up = m->n[1] > 0.4f ? 1 : m->n[1] < -0.4f ? -1 : 0; if (!up) continue; const int lo = up > 0 ? m->a : m->b, hi = up > 0 ? m->b : m->a; if (ST[hi] != DYN || (ST[lo] == DYN && STEP0[lo] > 40)) continue;
    v4 vh = VV[hi], wh = WW[hi]; const v4 vl = VV[lo], wl = WW[lo]; const f mh = IM[hi], sg = up; for (int k = 3; k < 3 + m->np; k++) { Row *q = r + k; const v4 jh = up > 0 ? q->jb : q->ja, jl = up > 0 ? q->ja : q->jb, ih = up > 0 ? q->ib : q->ia; const f K = mh + sum3(jh * ih), e = sg * (sum3(q->n * (vh - vl) + jh * wh - jl * wl)) + q->bias; f l = q->lam - e / K; l = l < q->lam ? q->lam : l > m->cap ? m->cap : l; if (l <= q->lam) continue; const f d = (l - q->lam) * sg; q->lam = l; vh += q->n * (mh * d); wh += ih * d; }
    VV[hi] = vh; WW[hi] = wh;
  }
}
/** The impulse at one point of a contact, with its share of the friction. */
static inline void impulse(const Man *m, int k, f *j) { const f g = m->sum > 0 ? m->jn[k] / m->sum : 0; for (int c = 0; c < 3; c++) j[c] = m->n[c] * m->jn[k] + m->ft[c] * g; }
static void loadStress(int b, const f *p, const f *j) {
  Stress *s = &SS[SLOT[b]]; const f r[3] = { p[0] - P[b][0], p[1] - P[b][1], p[2] - P[b][2] }; f t[3]; crs(r, j, t); const f *ax[3] = { XB[b], XB[b] + 3, XB[b] + 6 };
  for (int q = 0; q < 2; q++) { if (!s->n[q]) continue; const f c = dot(r, ax[s->ax[q]]); int k = 0; while (k < s->n[q] && c > s->cut[q][k]) k++; f *L = s->L[q][k]; for (int e = 0; e < 3; e++) { L[e] += j[e]; L[3 + e] += t[e]; } }
}
/** Bending moment and shear along every long piece, from the forces on it and its own inertia. */
static void stress(int from, int to, int part) {
  const f id = 1 / DT; for (int i = from; i < to; i++) { Stress *s = &SS[i]; const int b = s->body; if (b < 0 || ST[b] != DYN) continue; const f *ax[3] = { XB[b], XB[b] + 3, XB[b] + 6 };
    f a[3], al[3]; for (int k = 0; k < 3; k++) { a[k] = (V[b][k] - V0[b][k]) * id; al[k] = (W[b][k] - V0[b][3 + k]) * id; } const f m = 1 / IM[b]; const f acc2 = dot(a, a); const int struck = acc2 > 3600; const f rate = struck ? 1.7f : 1;      /* concrete holds more for a moment than it does for long */
    for (int q = 0; q < 2; q++) { const int n = s->n[q]; if (!n) continue; const f *e = ax[s->ax[q]], *t1 = ax[(s->ax[q] + 1) % 3], *t2 = ax[(s->ax[q] + 2) % 3]; const f rho = m / (s->hi[q] - s->lo[q]); f F[3] = { 0 }, T[3] = { 0 }, at = s->lo[q], top = 0; int best = -1;
      for (int k = 0; k <= n; k++) { const f end = k < n ? s->cut[q][k] : s->hi[q], dm = rho * (end - at), mid = 0.5f * (at + end); f r[3], c[3], d[3], g[3]; for (int z = 0; z < 3; z++) r[z] = e[z] * mid; crs(al, r, c); crs(W[b], r, d); crs(W[b], d, d); for (int z = 0; z < 3; z++) g[z] = dm * (G[z] - a[z] - c[z] - d[z]); crs(r, g, c); f *L = s->L[q][k]; for (int z = 0; z < 3; z++) { F[z] += g[z] + L[z] * id; T[z] += c[z] + L[3 + z] * id; L[z] = L[3 + z] = 0; } at = end; if (k == n) break;
        for (int z = 0; z < 3; z++) r[z] = e[z] * end; crs(r, F, c); f Mx[3] = { T[0] - c[0], T[1] - c[1], T[2] - c[2] }; const f m1 = ab(dot(Mx, t1)) / s->cap[q][0], m2 = ab(dot(Mx, t2)) / s->cap[q][1], f1 = dot(F, t1), f2 = dot(F, t2), v = sq(f1 * f1 + f2 * f2) / s->cap[q][2], pull = mx(0, -dot(F, e)) / (s->cap[q][2] * 1.2f), R = (sq((m1 + m2) * (m1 + m2) + v * v) + pull) / (s->fac[q][k] * rate), E0 = R * (1 + s->wear[q][k]); s->avg[q][k] += 0.05f * (mn(E0, 2.5f) - s->avg[q][k]); const f E = struck ? E0 : mn(E0, s->avg[q][k] * 1.1f);      /* a steady load has to last a moment; only a blow cracks at once */
          s->peak[q][k] = E; if (struck && R > 0.3f) s->wear[q][k] += 0.05f * mn(R, 1.5f); if (E > top) { top = E; best = k; } }
      if (best >= 0 && top > 1) { f p[3]; for (int z = 0; z < 3; z++) p[z] = P[b][z] + e[z] * s->cut[q][best]; eventIn(part, 2, b, q, best, p, top); } } }
}
/** Who carries whom, from the vertical forces between them. Pieces that have been still and are carried by something firm, directly or through others, come to rest. */
static int firm(int x) { return x < 0 || ST[x] == FROZEN || (ST[x] == KIN && ab(V0[x][1]) < 0.25f && ab(V0[x][3]) + ab(V0[x][5]) < 0.08f); }
/** Links to pieces that have moved on since are thrown away; those of pieces still at rest stay. */
static void tidy(void) {
  int n = 0; for (int b = 0; b < nb; b++) { int l = HEAD[b], first = n; while (l >= 0) { const int c = LB[l]; if (LG[l] == GEN[c] && ST[c] == FROZEN && n < 399000) { EA[n] = c; EB[n++] = LG[l]; } l = LN[l]; } IN[b] = n - first; }
  nl = 0; int at = 0; for (int b = 0; b < nb; b++) { HEAD[b] = -1; for (int k = 0; k < IN[b]; k++, at++) { LB[nl] = EA[at]; LG[nl] = EB[at]; LN[nl] = HEAD[b]; HEAD[b] = nl++; } }
}
static void rest(void) {
  if (nl > 240000) tidy(); int ne = 0;
  for (int i = 0; i < nact; i++) { const int b = act[i]; IN[b] = STILL[b] >= stillFor && SA[b] > 0.7f * -G[1] * DT / IM[b] && SUP[b] > 0.2f * -G[1] * DT / IM[b]; SF[b] = 0; }
  for (int i = 0; i < nm && ne < 399000; i++) { const Man *m = &M[OR[i]]; const f y = m->n[1] * m->sum + m->ft[1]; if (y > 0 && ST[m->b] == DYN) { EA[ne] = m->a; EB[ne] = m->b; EW[ne++] = y; } else if (y < 0 && m->a >= 0 && ST[m->a] == DYN) { EA[ne] = m->b; EB[ne] = m->a; EW[ne++] = -y; } }
  for (int i = 0; i < nj && ne < 399000; i++) { const Joint *q = &J[i]; if (!q->on) continue; const f y = q->acc[1]; if (y > 0 && ST[q->b] == DYN) { EA[ne] = q->a; EB[ne] = q->b; EW[ne++] = y; } else if (y < 0 && ST[q->a] == DYN) { EA[ne] = q->b; EB[ne] = q->a; EW[ne++] = -y; } }
  // the largest group in which nearly all of what carries each piece is firm or in the group itself
  for (int go = 1, r = 0; go && r < 60; r++) { go = 0; for (int i = 0; i < nact; i++) SF[act[i]] = 0; for (int e = 0; e < ne; e++) if (IN[EB[e]] && (firm(EA[e]) || (ST[EA[e]] == DYN && IN[EA[e]]))) SF[EB[e]] += EW[e]; for (int i = 0; i < nact; i++) { const int b = act[i]; if (IN[b] && SF[b] < 0.8f * SUP[b]) { IN[b] = 0; go = 1; } } }
  // ... and whose load finds its way down
  for (int i = 0; i < nact; i++) SF[act[i]] = 0; for (int go = 1, r = 0; go && r < 80; r++) { go = 0; for (int e = 0; e < ne; e++) { const int b = EB[e], a = EA[e]; if (!IN[b] || SF[b] > 0 || EW[e] < 0.1f * SUP[b]) continue; if (firm(a) || (ST[a] == DYN && IN[a] && SF[a] > 0)) { SF[b] = 1; ROOT[b] = a < 0 ? -1 : ST[a] == KIN ? a : ROOT[a]; go = 1; } } }
  if (nl > 380000) { for (int b = 0; b < nb; b++) HEAD[b] = -1; for (int b = 0; b < nb; b++) if (ST[b] == FROZEN) { ST[b] = DYN; GEN[b]++; unroot(b); STILL[b] = 2; event(5, b, 0, 0, P[b], 0); } nl = 0; return; }
  for (int e = 0; e < ne; e++) { const int a = EA[e], b = EB[e]; if (a < 0 || !IN[b] || SF[b] <= 0 || EW[e] < 0.05f * SUP[b]) continue; if (!(firm(a) || (IN[a] && SF[a] > 0))) continue; if (ST[a] == KIN && RF[a][0] > 1e8f) { RF[a][0] = 0; for (int k = 0; k < 7; k++) KT[a][k] = P[a][k]; RF[a][1] = P[a][0]; RF[a][2] = P[a][1]; RF[a][3] = P[a][2]; HP[a][0] = P[a][3]; HP[a][1] = P[a][4]; HP[a][2] = P[a][5]; } LB[nl] = b; LG[nl] = GEN[b]; LN[nl] = HEAD[a]; HEAD[a] = nl++; }
  for (int i = 0; i < nact; i++) { const int b = act[i]; if (!IN[b] || SF[b] <= 0) { if (ST[b] == DYN) ROOT[b] = -1; continue; } ST[b] = FROZEN; for (int k = 0; k < 3; k++) V[b][k] = W[b][k] = 0; if (ROOT[b] >= 0) LOAD[ROOT[b]] += 1 / IM[b]; event(4, b, 0, 0, P[b], 0); }
}
static unsigned char NC_[MB]; static int chunksP, partS, nmT[TMAX], npT[TMAX], CHN[NCHUNK + 1][2];
static void begin(int b) { const f dt = DT; went(b); f *v = V[b], *w = W[b]; for (int k = 0; k < 3; k++) { V0[b][k] = v[k]; V0[b][3 + k] = w[k]; v[k] += G[k] * dt; w[k] *= 0.9985f; DP[b][k] = 0; } frame(b); epoch(b); f *A = AB[b]; for (int k = 0; k < 3; k++) { const f d = v[k] * dt; A[k] += mn(d, 0) - 0.01f; A[k + 3] += mx(d, 0) + 0.01f; } SUP[b] = 0; HIT[b] = 0; STEP0[b] = STEP1[b]; STEP1[b] = 255; }
static void pairsOf(int c0, int c1, int who) {
  int *KNOW = KNOWS[who], nm = nmT[who], npair = npT[who]; const int top = (who + 1) * (MM / crew), topN = (who + 1) * (MN / crew); const f dt = DT;
  for (int i = c0; i < c1; i++) {
    const int a = ORD[i]; const f *A = AB[a]; const Near *was = 0; int had = 0; if (NT[a] == tickNo - 1) { was = NO + NQ[a][0]; had = NQ[a][1]; } NT[a] = tickNo; const int first = npair; for (int q = 0; q < had; q++) if (was[q].b >= 0) KNOW[was[q].b] = q + 1;
    if (A[1] < 0.02f + bedTop && nm < top) { Man *m = &M[nm]; m->a = -1; m->b = a; m->ea = m->eb = -1; if (ground(a, 0.02f + mx(0, -V[a][1]) * dt * 1.5f, m)) { m->mu = MU[a]; m->cap = 1e9f;      /* the street does not give way: what is pressed too hard against it is ground up */ const Man *o = 0; for (int q = 0; q < had; q++) if (was[q].b == -1) o = &MO[was[q].touch]; carry(m, o); NP[npair++] = (Near){ -1, 0, 0, nm, 0, 0 }; nm++; } }
    const int i0 = cx(A[0]), i1 = cx(A[3]), j0 = cz(A[2]), j1 = cz(A[5]), k0 = cy(A[1]), k1 = cy(A[4]);
    // the boxes lie in the grid next to each other in memory: two comparisons of four numbers settle most pairs
    const v4 lo = { A[0], A[1], A[2], -1e9f }, hi = { A[3], A[4], A[5], 1e30f };
    for (int k = k0; k <= k1; k++) for (int j = j0; j <= j1; j++) for (int c = i0; c <= i1; c++) { const int g = (k * gd + j) * gw + c; for (const Cell *e = GB + GC[g], *end = GB + GC[g + 1]; e < end; e++) {
          if (e->key <= a) continue; if (!allTrue((__i32x4)((*(const v4 *)e->hi >= lo) & ((v4){ e->lo[0], e->lo[1], e->lo[2], 0 } <= hi)))) continue; const int b = e->key & 0xffffff; if (cx(mx(A[0], e->lo[0])) != c || cz(mx(A[2], e->lo[2])) != j || cy(mx(A[1], e->lo[1])) != k) continue; if (nm >= top || npair >= topN) continue; const f play = jtHead[a] >= 0 && joined(a, b) ? 0.025f : 0;      /* lumps on the same bars do not touch sharply: their crack is full of grit */
          const f dv[3] = { V[a][0] - V[b][0], V[a][1] - V[b][1], V[a][2] - V[b][2] }, rush = sq(dot(dv, dv)) * dt, margin = 0.005f + rush; const int free = !(e->key >> 24), x = free ? a : b, y = free ? b : a, slow = rush < 0.004f; const Near *z = KNOW[b] ? &was[KNOW[b] - 1] : 0;
          const int same = z && z->ea == EP[x] && z->eb == EP[y]; (void)same; if (z && z->touch < 0) { const f by = z->by - WENT[x] - WENT[y]; if (by > margin) { NP[npair++] = (Near){ b, EP[x], EP[y], -1, z->ax, by }; continue; } }      /* apart last time, and since then they cannot have come close enough */
          Man *m = &M[nm]; const Man *o = z && z->touch >= 0 ? &MO[z->touch] : 0;
          // two that have hardly moved against each other touch where they did, wherever they went together
          if (slow && o && o->a == x) { f rq[4]; relative(P[x], P[y], rq); if (ab(rq[0] * o->rq[0] + rq[1] * o->rq[1] + rq[2] * o->rq[2] + rq[3] * o->rq[3]) > sameTurn) { *m = *o; spin(P[x], m->ln, m->n); f most = 1e9f, far = 0; for (int c = 0; c < m->np; c++) { f u[3], v[3]; spin(P[x], m->la[c], u); spin(P[y], m->lb[c], v); f d = m->base[c], w = 0; for (int k = 0; k < 3; k++) { const f r = P[y][k] + v[k] - P[x][k] - u[k]; w += r * r; d += m->n[k] * r; m->p[c][k] = 0.5f * (P[y][k] + v[k] + P[x][k] + u[k]); } m->sep[c] = d; most = mn(most, d); far = mx(far, w); } if (far < sameBy) { if (most > margin + play) continue; { const f u = dot(m->ft, m->n); for (int k = 0; k < 3; k++) m->ft[k] -= u * m->n[k]; } calm(m); NP[npair++] = (Near){ b, EP[x], EP[y], nm, 0, 0 }; nm++; continue; } } }
          if (z && z->touch < 0) { const f D[3] = { XF[y][0] - XF[x][0], XF[y][1] - XF[x][1], XF[y][2] - XF[x][2] }, e = onAxis(&SHP[SI[x]], &SHP[SI[y]], XF[x], XF[y], z->ax, D); if (e > margin) { NP[npair++] = (Near){ b, EP[x], EP[y], -1, z->ax, e }; continue; } }
          m->a = x; m->b = y; m->ea = EP[x]; m->eb = EP[y]; int touch = 0; if (o && o->a == x && o->who < 2 && o->age < faceFor && WENT[x] + WENT[y] < 0.12f) { m->who = o->who; m->fi = o->fi; m->age = o->age + 1; touch = onFace(&SHP[SI[x]], &SHP[SI[y]], o->who, o->fi, margin, m); } if (!touch && !collide(x, y, margin, m)) { if (m->fi >= 0) NP[npair++] = (Near){ b, EP[x], EP[y], -1, m->fi, m->tw }; continue; } for (int c = 0; c < m->np; c++) { unspin(P[x], m->p[c], m->la[c]); unspin(P[y], m->p[c], m->lb[c]); m->base[c] = m->sep[c] += play; } { const f t[7] = { 0, 0, 0, P[x][3], P[x][4], P[x][5], P[x][6] }; unspin(t, m->n, m->ln); relative(P[x], P[y], m->rq); } carry(m, o); m->mu = sq(MU[x] * MU[y]); m->cap = mn(CRU[x], CRU[y]) * dt / m->np; NP[npair++] = (Near){ b, EP[x], EP[y], nm, 0, 0 }; nm++; } }
    NS[a][0] = first; NS[a][1] = npair - first; for (int q = 0; q < had; q++) if (was[q].b >= 0) KNOW[was[q].b] = 0;
  }
  nmT[who] = nm; npT[who] = npair;
}
static int firm(int x);
static void felt(int z) {
  const f dt = DT;
  for (int g = ZS[z]; g < ZS[z + 1]; g++) { Man *m = &M[OR[GO[g]]]; const int a = m->a, b = m->b; { const f w = m->sum * m->n[1]; if (w > 0) { const int k = a < 0 || firm(a) ? 0 : ST[a] == DYN ? STEP0[a] : 255; if (k < 200 && w * IM[b] > -0.12f * G[1] * dt && STEP1[b] > k + 1) STEP1[b] = k + 1; } else if (w < 0 && a >= 0) { const int k = firm(b) ? 0 : ST[b] == DYN ? STEP0[b] : 255; if (k < 200 && -w * IM[a] > -0.12f * G[1] * dt && STEP1[a] > k + 1) STEP1[a] = k + 1; } } if (m->sum > 0) { if (NC_[b] < 200) NC_[b]++; if (a >= 0 && NC_[a] < 200) NC_[a]++; } for (int k = 0; k < m->np; k++) { const f J0 = m->jn[k]; if (J0 <= 0) continue; f j[3], nj_[3]; impulse(m, k, j); for (int c = 0; c < 3; c++) nj_[c] = -j[c]; if (ST[b] == DYN) { SUP[b] += j[1]; if (SLOT[b] >= 0) loadStress(b, m->p[k], j); const f h = J0 * IM[b]; if (h > HIT[b]) { HIT[b] = h; for (int c = 0; c < 3; c++) HP[b][c] = m->p[k][c]; } if (J0 >= (a < 0 ? CRU[b] * DT / m->np : m->cap * 0.999f)) eventIn(z, 3, b, J0 / DT, a, m->p[k], 0); }
      if (a < 0) continue; if (ST[a] == DYN) { SUP[a] -= j[1]; if (SLOT[a] >= 0) loadStress(a, m->p[k], nj_); const f h = J0 * IM[a]; if (h > HIT[a]) { HIT[a] = h; for (int c = 0; c < 3; c++) HP[a][c] = m->p[k][c]; } } else if (ST[a] == FROZEN) { const f side = sq(j[0] * j[0] + j[2] * j[2]) + mx(0, -j[1]), down = mx(0, j[1]); LOAD[a] += mx(0, side + pressed * down + 3 * G[1] * dt / IM[b]); }      /* a load that presses it onto what holds it up does not move it */ else { f *F = KF[KS[a]]; const f *x = XF[a], r[3] = { m->p[k][0] - x[0], m->p[k][1] - x[1], m->p[k][2] - x[2] }; f w[4]; if (FLAG[a] & 2) { const f t = cl(0.5f + 0.5f * dot(r, x + 6) / HS[a][1], 0, 1); w[0] = 1 - t; w[1] = t; w[2] = w[3] = 0; } else { const f hu = HS[a][0], hw = HS[a][2], u = cl(0.5f + 0.5f * dot(r, x + 3) / hu, 0, 1), v = cl(0.5f + 0.5f * dot(r, x + 9) / hw, 0, 1); w[0] = (1 - u) * (1 - v); w[1] = u * (1 - v); w[2] = (1 - u) * v; w[3] = u * v; } for (int q = 0; q < 4; q++) for (int c = 0; c < 3; c++) F[q * 3 + c] += w[q] * nj_[c]; } } }
}
/**
 * Bodies are sorted into eight strips along the building, with as many moving pieces in each. A contact between two strips
 * next to each other belongs to the first of the two. The even groups share no body with one another, nor do the odd ones.
 */
static void zones(void) {
  int H[256] = { 0 }; f lo = 1e9f, hi = -1e9f; for (int i = 0; i < nact; i++) { const f x = P[act[i]][0]; lo = mn(lo, x); hi = mx(hi, x); } const f k = 255.9f / mx(0.01f, hi - lo); for (int i = 0; i < nact; i++) H[(int)((P[act[i]][0] - lo) * k)]++;
  unsigned char at[256]; for (int i = 0, n = 0; i < 256; i++) { at[i] = n * ZONES / (nact + 1); n += H[i]; }
#define strip(b) { const int q = (int)(cl(P[b][0] - lo, 0, hi - lo) * k); ZB[b] = at[q]; }
  for (int i = 0; i < nact; i++) strip(act[i]) for (int i = 0; i < nkin; i++) strip(kin[i]) for (int b = 0; b < nb; b++) if (ST[b] == FROZEN) strip(b)
#define group(a, b) (a < 0 ? ZB[b] : ZB[a] == ZB[b] || ZB[a] + 1 == ZB[b] ? ZB[a] : ZB[b] + 1 == ZB[a] ? ZB[b] : ZONES)
  for (int z = 0; z < ZONES + 2; z++) ZS[z] = JZ[z] = 0; int n[ZONES + 1];
  for (int i = 0; i < nm; i++) { const Man *m = &M[OR[i]]; ZS[group(m->a, m->b) + 1]++; } for (int z = 0; z <= ZONES; z++) { ZS[z + 1] += ZS[z]; n[z] = ZS[z]; }
  for (int s = 0; s < 2; s++) for (int q = 0; q < nm; q++) { const int i = s ? nm - 1 - q : q; const Man *m = &M[OR[i]]; if ((m->a >= 0 && ST[m->a] == DYN) == s) continue; const int g = group(m->a, m->b); GO[n[g]++] = i; }
  for (int i = 0; i < nj; i++) if (J[i].on) JZ[group(J[i].a, J[i].b) + 1]++; for (int z = 0; z <= ZONES; z++) { JZ[z + 1] += JZ[z]; n[z] = JZ[z]; } for (int i = 0; i < nj; i++) if (J[i].on) JO[n[group(J[i].a, J[i].b)]++] = i;
}
static int stage_, odd_; static void inZone(int job, int z) { if (job == 9) contacts2(z); else if (job == 3) joints0(z); else if (job == 4) contacts1(1, z); else if (job == 5) joints1(z); else contacts1(0, z); }
static void byZone(int job) { stage_ = job; const int n = ZONES / 2; odd_ = 0; share(10, n); odd_ = 1; share(10, n); inZone(job, ZONES); }
static void chunk(int job, int c, int who) {
#ifdef THREADS
  if (job == 100) { frameChunk(c); return; }
#endif
  if (job == 0) { for (int i = c * 128; i < nact && i < c * 128 + 128; i++) begin(act[i]); }
  else if (job == 1) { const int from = c * chunksP, to = from + chunksP < nord ? from + chunksP : nord; CHN[c][0] = nmT[who]; pairsOf(from, to, who); CHN[c][1] = nmT[who] - CHN[c][0]; }
  else if (job == 2) { for (int i = c * 256; i < nm && i < c * 256 + 256; i++) prep(&M[OR[i]], &RW[RS[i]]); }
  else if (job == 6) felt(c * 2); else if (job == 7) felt(c * 2 + 1);
  else if (job == 9) stress(c * partS, (c + 1) * partS < ns ? (c + 1) * partS : ns, c);
  else inZone(stage_, c * 2 + odd_);
}
EXPORT(muster) void muster(void) { here_seen = __atomic_load_n(&here_, __ATOMIC_ACQUIRE); crew = here_seen + 1 < most_ ? here_seen + 1 : most_; }
EXPORT(step) int step(f dt, f ax, f ay, f az, int iters, int mayRest) {
#ifdef PROF
  t0_ = now();
#endif
  muster(); DT = dt; G[0] = ax; G[1] = ay; G[2] = az; nev = 0; tickNo++; if (!jtReady) { jtReady = 1; }
  while (nj && !J[nj - 1].on) nj--;
  for (int i = 0; i < nb; i++) jtHead[i] = -1; for (int i = 0; i < nj; i++) if (J[i].on) { jtNext[i * 2] = jtHead[J[i].a]; jtHead[J[i].a] = i * 2; jtNext[i * 2 + 1] = jtHead[J[i].b]; jtHead[J[i].b] = i * 2 + 1; }
  // floors and columns move on to where the building solver has them now; what lay on one that moved is loose
  for (int i = 0; i < nkin; i++) { const int b = kin[i]; const f *t = KT[b]; f *p = P[b]; for (int k = 0; k < 12; k++) KF[i][k] = 0; f q[4] = { t[3], t[4], t[5], t[6] }; if (q[0] * p[3] + q[1] * p[4] + q[2] * p[5] + q[3] * p[6] < 0) for (int k = 0; k < 4; k++) q[k] = -q[k]; for (int k = 0; k < 3; k++) V[b][k] = (t[k] - p[k]) / dt; W[b][0] = 2 / dt * (q[0] * p[6] - q[3] * p[3] - q[1] * p[5] + q[2] * p[4]); W[b][1] = 2 / dt * (q[1] * p[6] - q[3] * p[4] - q[2] * p[3] + q[0] * p[5]); W[b][2] = 2 / dt * (q[2] * p[6] - q[3] * p[5] - q[0] * p[4] + q[1] * p[3]); for (int k = 0; k < 3; k++) { V0[b][k] = V[b][k]; V0[b][3 + k] = W[b][k]; }
    if (HEAD[b] >= 0) { f d = ab(p[0] - RF[b][1]) + ab(p[1] - RF[b][2]) + ab(p[2] - RF[b][3]) + 7 * (ab(ab(p[3]) - ab(HP[b][0])) + ab(ab(p[4]) - ab(HP[b][1])) + ab(ab(p[5]) - ab(HP[b][2]))); if (d > 0.015f) release(b); } frame(b); epoch(b); for (int k = 0; k < 3; k++) { const f d = V[b][k] * dt; AB[b][k] += mn(d, 0) - 0.01f; AB[b][k + 3] += mx(d, 0) + 0.01f; } }
  nact = 0; for (int b = 0; b < nb; b++) if (ST[b]) { if (ST[b] == DYN) act[nact++] = b; else went(b); }
  share(0, (nact + 127) / 128);
  if (!nact) { for (int i = 0; i < nkin; i++) { const int b = kin[i]; for (int k = 0; k < 7; k++) P[b][k] = KT[b][k]; } return 0; }
  TP(0) grid(); TP(1)
  { Man *t = M; M = MO; MO = t; nmo = nm; nm = 0; Near *q = NP; NP = NO; NO = q; int (*r)[2] = NS; NS = NQ; NQ = r; npair = 0; }
  // one place after the other, so that neighbours are worked on together and their shapes are still at hand
  { int n = 0; const int cells = gw * gd * gh; for (int g = 0; g < cells; g++) for (const Cell *e = GB + GC[g], *end = GB + GC[g + 1]; e < end; e++) if (!(e->key >> 24) && (cy(e->lo[1]) * gd + cz(e->lo[2])) * gw + cx(e->lo[0]) == g) ORD[n++] = e->key; nord = n; }
  chunksP = (nord + NCHUNK - 1) / NCHUNK; if (chunksP < 48) chunksP = 48; for (int t = 0; t < TMAX; t++) { nmT[t] = t * (MM / crew); npT[t] = t * (MN / crew); } share(1, (nord + chunksP - 1) / chunksP);
  { const int n = (nord + chunksP - 1) / chunksP; nm = 0; for (int c = 0; c < n; c++) for (int k = 0; k < CHN[c][1]; k++) OR[nm++] = CHN[c][0] + k; }
  TP(2)
  // frozen pieces and floors: a frozen piece does not give way, a floor does, by its weight
  { int k = 0; for (int i = 0; i < nm; i++) { RS[i] = k; k += 3 + M[OR[i]].np; if (k > MM * 6 - 8) { nm = i + 1; break; } } } share(2, (nm + 255) / 256);
  for (int i = 0; i < nb; i++) if (ST[i] == FROZEN) { LOAD[i] = 0; }
  static f keepIM[MB]; const int own = nb < 48000 ? nb : 48000; /* what stands still, or is planted on the frame, does not give way by its own small weight */ for (int i = 0; i < own; i++) if (ST[i] == FROZEN || ST[i] == KIN) { keepIM[i] = IM[i]; IM[i] = 0; }
  TP(3)
  for (int i = 0; i < nact; i++) { const int b = act[i]; VV[b] = V3(V[b]); WW[b] = V3(W[b]); } for (int i = 0; i < nkin; i++) { const int b = kin[i]; VV[b] = V3(V[b]); WW[b] = V3(W[b]); } { const v4 z = { 0, 0, 0, 0 }; VV[MB] = WW[MB] = z; for (int i = 0; i < nb; i++) if (ST[i] == FROZEN) VV[i] = WW[i] = z; }
  zones();
  byZone(3); byZone(4);
  TP(4) for (int k = 0; k < iters; k++) { byZone(5); TP(5) down_ = k & 1; byZone(8); down_ = 0; TP(6) }
  byZone(9);
  for (int i = 0; i < nact; i++) { const int b = act[i]; for (int k = 0; k < 3; k++) { V[b][k] = VV[b][k]; W[b][k] = WW[b][k]; } }
  for (int i = 0; i < nm; i++) { Man *m = &M[OR[i]]; const Row *r = &RW[RS[i]]; f S = 0; for (int k = 0; k < m->np; k++) S += m->jn[k] = r[3 + k].lam; m->sum = S; for (int k = 0; k < 3; k++) m->ft[k] = r[0].n[k] * r[0].lam + r[1].n[k] * r[1].lam; m->tw = r[2].lam; }
  for (int i = 0; i < own; i++) if (ST[i] == FROZEN || ST[i] == KIN) IM[i] = keepIM[i];
  // rubble has no spring: nothing leaves a hit upward faster than a small part of the speed it came with
  for (int i = 0; i < nact; i++) { const int b = act[i]; const f most = mx(0.06f, mx(V0[b][1], 0.2f * sq(dot(V0[b], V0[b])))); if (V[b][1] > most) V[b][1] = most; }
  // what each piece felt
  for (int i = 0; i < nact; i++) NC_[act[i]] = 0;
  share(6, (ZONES + 1) / 2); share(7, ZONES / 2); felt(ZONES); gather(ZONES + 1);
  // joints: load, slip, snap
  for (int i = 0; i < nj; i++) { Joint *q = &J[i]; if (!q->on) continue; const int a = q->a, b = q->b; if (ST[a] != DYN && ST[b] != DYN) continue; const f T = sq(dot(q->acc, q->acc)); q->load = T / dt; if (ST[b] == DYN) SUP[b] += q->acc[1]; if (ST[a] == DYN) SUP[a] -= q->acc[1]; if (SLOT[a] >= 0 || SLOT[b] >= 0) { f p[3], ng[3] = { -q->acc[0], -q->acc[1], -q->acc[2] }; for (int k = 0; k < 3; k++) p[k] = P[b][k] + q->rb[k]; if (ST[b] == DYN && SLOT[b] >= 0) loadStress(b, p, q->acc); if (ST[a] == DYN && SLOT[a] >= 0) loadStress(a, p, ng); } if (ST[a] == KIN) { f *F = KF[KS[a]]; for (int c = 0; c < 3; c++) F[c] -= q->acc[c]; }
    const f w[3] = { W[b][0] - W[a][0], W[b][1] - W[a][1], W[b][2] - W[a][2] }; q->turn += sq(dot(w, w)) * dt; if (T > q->cap * dt * 0.995f || dot(q->acc, q->dir) < -0.0799f * q->cap * dt) q->over += T > q->cap * dt * 0.995f;  else if (q->over) q->over--; if (q->over > 5 || q->turn > q->most) { f p[3]; for (int k = 0; k < 3; k++) p[k] = P[b][k] + q->rb[k]; q->on = 0; event(1, i, a, b, p, q->over > 5 ? 1 : 2); if (ST[a] == FROZEN) thaw(a); if (ST[b] == FROZEN) thaw(b); } }
  TP(7) { const int n = (ns + PARTS - 1) / PARTS; partS = n < 32 ? 32 : n; share(9, (ns + partS - 1) / partS); gather(PARTS); } TP(8)
  // move
  for (int i = 0; i < nact; i++) { const int b = act[i]; f *p = P[b], *v = V[b], *w = W[b]; const f s2 = dot(v, v), up = SUP[b] > 0.4f * -G[1] * dt / IM[b]; /* what lies between at least three others and is carried by them is wedged: rough stones do not creep past each other. What only touches one side, or hangs, is not held by this */
    if (up && SA[b] > 0.5f * -G[1] * dt / IM[b] && NC_[b] >= 3 && s2 < 0.16f) { const f g = NC_[b] >= 5 ? 0.76f : NC_[b] == 4 ? 0.82f : 0.88f; for (int k = 0; k < 3; k++) { v[k] *= g; w[k] *= g; } } else if (up && s2 < 0.01f) { for (int k = 0; k < 3; k++) { v[k] *= 0.985f; w[k] *= 0.97f; } }      /* rolling resistance: too weak to hold anything on a slope */ const f ws = dot(w, w); if (ws > 400) { const f g = 20 / sq(ws); w[0] *= g; w[1] *= g; w[2] *= g; } for (int k = 0; k < 3; k++) p[k] += v[k] * dt; const f x = p[3], y = p[4], z = p[5], q = p[6], h = 0.5f * dt; p[3] += h * (w[0] * q + w[1] * z - w[2] * y); p[4] += h * (w[1] * q + w[2] * x - w[0] * z); p[5] += h * (w[2] * q + w[0] * y - w[1] * x); p[6] += h * (-w[0] * x - w[1] * y - w[2] * z); const f l = 1 / sq(p[3] * p[3] + p[4] * p[4] + p[5] * p[5] + p[6] * p[6]); p[3] *= l; p[4] *= l; p[5] *= l; p[6] *= l; }
  // two that have been driven into each other: the material in between has been crushed, and is reported so that it can be taken away
  if (tickNo % 10 == 0) for (int i = 0; i < nm; i++) { const Man *m = &M[OR[i]]; if (m->a < 0) continue; int k = 0; for (int q = 1; q < m->np; q++) if (m->sep[q] < m->sep[k]) k = q; if (m->sep[k] > -0.06f) continue; f v = 0; for (int q = 0; q < 3; q++) { const f d = V[m->b][q] - V[m->a][q]; v += d * d; } if (v > 1) continue; if (m->sep[k] < -deepAt) for (int q = 0; q < 2; q++) { const int b = q ? m->a : m->b; if (ST[b] == DYN && DEEP[b] < 30) { DEEP[b]++; STILL[b] = 0; } }      /* nothing comes to rest inside something else before that has been put right */ const int c = (int)((m->n[0] + 1) * 127.5f + 0.5f) * 65536 + (int)((m->n[1] + 1) * 127.5f + 0.5f) * 256 + (int)((m->n[2] + 1) * 127.5f + 0.5f); event(6, m->b, m->a, -m->sep[k], m->p[k], (f)c); }
  // overlaps are eased apart without giving any speed; upward hardly at all
  for (int i = 0; i < nm; i++) { Man *m = &M[OR[i]]; const int a = m->a, b = m->b; f deep = 0; for (int k = 0; k < m->np; k++) deep = mx(deep, -m->sep[k]); if (deep < 0.006f) continue; const f ia = a >= 0 && ST[a] == DYN ? IM[a] : 0, ib = ST[b] == DYN ? IM[b] : 0, c = 0.2f * (deep - 0.005f) / (ia + ib); for (int k = 0; k < 3; k++) { if (ib) DP[b][k] += m->n[k] * c * ib; if (ia) DP[a][k] -= m->n[k] * c * ia; } }
  for (int i = 0; i < nact; i++) { const int b = act[i]; f *d = DP[b]; const int low = AB[b][1] < -0.004f && P[b][1] < 3; if (low && d[1] < 0) d[1] = 0;      /* the street does not give way */ const f l = sq(dot(d, d)) + 1e-9f; const f g = l > 0.004f ? 0.004f / l : 1; for (int k = 0; k < 3; k++) P[b][k] += k == 1 ? mn(d[k] * g, 0.001f) : d[k] * g; if (AB[b][1] < -0.025f && low) { P[b][1] += mn(0.014f, 0.0025f + 0.2f * (-0.025f - AB[b][1])); STILL[b] = 0; } }
  for (int i = 0; i < nkin; i++) { const int b = kin[i]; for (int k = 0; k < 7; k++) P[b][k] = KT[b][k]; frame(b); }
  // a hit on a piece at rest sets it free
  for (int b = 0; b < nb; b++) if (ST[b] == FROZEN && LOAD[b] * IM[b] > 0.9f) thaw(b);
  for (int i = 0; i < nact; i++) { const int b = act[i]; if (ST[b] != DYN) continue; SA[b] += 0.25f * (SUP[b] - SA[b]); { const f e[3] = { V[b][0] - V0[b][0] - G[0] * dt, V[b][1] - V0[b][1] - G[1] * dt, V[b][2] - V0[b][2] - G[2] * dt }, l = sq(dot(e, e)); STRUCK[b] = l > 0.2f; if (l > 0.9f && HIT[b] > 0.1f) event(0, b, l, 0, HP[b], sq(dot(V0[b], V0[b]))); } if ((tickNo + b) % 12 == 0) { const f *p = P[b]; f *r = RF[b]; const f d[3] = { p[0] - r[1], p[1] - r[2], p[2] - r[3] }; f *q = RQ[b]; const f turn = ab(q[0] * p[3] + q[1] * p[4] + q[2] * p[5] + q[3] * p[6]); const int ok = r[0] < 1e8f && dot(d, d) < stillBy && turn > stillTurn; for (int k = 0; k < 4; k++) q[k] = p[3 + k]; r[0] = 0; r[1] = p[0]; r[2] = p[1]; r[3] = p[2]; STILL[b] = ok ? (STILL[b] < 200 ? STILL[b] + 1 : 200) : 0; } }
  TP(9) if (mayRest && tickNo % 12 == 0) rest(); TP(10)
  TP(11)      /* the shapes in their new places are worked out at the start of the next step */
  return nact;
}
/** Height of the first thing under a point, no further than far. Returns the body met: -1 the street, -2 nothing. The height goes to EV[0]. */
static f hitY; EXPORT(rayY) f rayY(void) { return hitY; }
EXPORT(ray) int ray(f x, f y, f z, f far, int skip) {
  f best = y - far; int who = -2; if (best <= 0) { best = 0; who = -1; } const int i = cx(x), j = cz(z); for (int k = cy(y); k >= cy(best); k--) { const int g = (k * gd + j) * gw + i; for (int q = GC[g]; q < GC[g + 1]; q++) { const int b = GI[q]; if (b == skip || !ST[b]) continue; const f *A = AB[b]; if (x < A[0] || x > A[3] || z < A[2] || z > A[5] || A[1] > y || A[4] < best) continue; const Shape *S = &SHP[SI[b]]; f t0 = 0, t1 = y - best; for (int c = 0; c < S->nf; c++) { const f s = S->A[c] * x + S->B[c] * y + S->C[c] * z - S->O[c], v = -S->B[c]; if (ab(v) < 1e-6f) { if (s > 0) { t1 = -1; break; } } else if (v < 0) t0 = mx(t0, -s / v); else t1 = mn(t1, -s / v); if (t0 > t1) break; } if (t0 <= t1 && y - t0 > best) { best = y - t0; who = b; } } } hitY = best; return who;
}
EXPORT(inside) int inside(f x, f y, f z, int skip) { const int g = (cy(y) * gd + cz(z)) * gw + cx(x); for (int q = GC[g]; q < GC[g + 1]; q++) { const int b = GI[q]; if (b == skip || !ST[b]) continue; const Shape *S = &SHP[SI[b]]; int in = 1; for (int c = 0; c < S->nf && in; c++) if (S->A[c] * x + S->B[c] * y + S->C[c] * z > S->O[c]) in = 0; if (in) return b; } return -1; }
/** How far a body could sink before it meets something, up to far. */
EXPORT(air) f air(int b, f far) {
  frame(b); Shape *g = &SHP[SI[b]]; const f A[6] = { AB[b][0], AB[b][1], AB[b][2], AB[b][3], AB[b][4], AB[b][5] }; f best = A[1] < far ? mx(0, A[1]) : far; Man m; const int i0 = cx(A[0]), i1 = cx(A[3]), j0 = cz(A[2]), j1 = cz(A[5]);
  for (int k = cy(A[4]); k >= cy(A[1] - best); k--) for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) { const int c = (k * gd + j) * gw + i; for (int q = GC[c]; q < GC[c + 1]; q++) {
        const int o = GI[q]; if (o == b || !ST[o]) continue; const f *B = AB[o]; if (A[0] > B[3] || B[0] > A[3] || A[2] > B[5] || B[2] > A[5] || B[1] > A[4] || B[4] < A[1] - best) continue;
        f s = mx(0, A[1] - B[4]); for (int n = 0; n < 24 && s < best; n++) { for (int v = 0; v < g->nv; v++) g->Y[v] -= s; for (int v = 0; v < g->nf; v++) g->O[v] -= g->B[v] * s; XF[b][1] -= s; const int hit = collide(o, b, 100, &m); for (int v = 0; v < g->nv; v++) g->Y[v] += s; for (int v = 0; v < g->nf; v++) g->O[v] += g->B[v] * s; XF[b][1] += s; if (!hit) { s = best; break; } f d = 1e9f; for (int e = 0; e < m.np; e++) d = mn(d, m.sep[e]); if (d < 0.003f) { if (m.n[1] < 0.3f) { s += 0.02f; continue; } break; } s += mx(0.002f, d / mx(0.2f, ab(m.n[1]))); }
        if (s < best) best = s;
      } }
  return best;
}

// ---- small stones ------------------------------------------------------------------------------------------------------------
// Pieces too small to be worth a body of their own: they fly, bounce, roll down slopes and come to rest on what is there.
#define MG 200000
/* OCCc: room taken by large pieces below the surface of the finer material, m of height: the fines fill what is left between them */
static f *gP, *gV, *gS, *HEAPc, *TOPc, *STONEc, *HOPc; static unsigned char *gHop, *gFly; static int *gL, *gLay, nHop, nLay; static unsigned gSeed = 77;
#define layerOf(c, k) (HEAPc[c] > 1e-5f ? HEAPc[c] / (k) + OCCc[c] : 0)
static inline f rnd(void) { gSeed ^= gSeed << 13; gSeed ^= gSeed >> 17; gSeed ^= gSeed << 5; return (gSeed & 0xffffff) / 16777216.0f; }
EXPORT(gritPtr) void *gritPtr(int k) { if (!gP) { gP = take(MG * 12); gV = take(MG * 12); gS = take(MG * 4); gHop = take(MG); gFly = take(MG); gL = take(MG * 4); HEAPc = take(MCELL * 4); TOPc = take(MCELL * 4); STONEc = take(MCELL * 4); HOPc = take(MG * 36); gLay = take(MG * 8); BEDc = take(MCELL * 4); UNDc = take(MCELL * 4); OCCc = take(MCELL * 4); OCNc = take(MCELL * 4); DRPc = take(MCELL * 4); } void *a[] = { gP, gV, gS, gHop, gFly, gL, HEAPc, TOPc, STONEc, HOPc, gLay, OCCc }; return a[k]; }
EXPORT(gritCount) int gritCount(int k) { return k ? nLay : nHop; }
static inline void hopTo(int i, f rest) { f *h = HOPc + 9 * nHop++; const f *p = gP + 3 * i, *v = gV + 3 * i; h[0] = i; h[1] = rest; for (int k = 0; k < 3; k++) { h[2 + k] = p[k]; h[5 + k] = v[k]; } h[8] = gS[i]; }
/** Looks how high the finer material lies and how far up it can support something: never higher than the underside of what is there already. */
EXPORT(bed) void bed(f x0, f z0, int w, int d, f cell, f perCell, f share_) {
  const int n = w * d; bx0 = x0; bz0 = z0; bw = w; bd = d; bic = 1 / cell; f top = 0; int sunk = 0; for (int c = 0; c < n; c++) { UNDc[c] = 1e9f; OCNc[c] = 0; const f h = layerOf(c, perCell); top = mx(top, h); } if (top <= 0 && bedTop <= 0) return; const f high = top; top = mx(top, bedTop);
#define over(A, act) { const int i0 = mx(0, (A[0] - x0) * bic), i1 = mn(w - 1, (A[3] - x0) * bic), j0 = mx(0, (A[2] - z0) * bic), j1 = mn(d - 1, (A[5] - z0) * bic); for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) { const int c = j * w + i; act } }
  for (int b = 0; b < nb; b++) { if (!ST[b] || SI[b] < 0 || (FLAG[b] & 1)) continue; const f *A = AB[b]; if (A[1] > top) continue; const f lo = mx(0, A[1] - 0.005f); over(A, UNDc[c] = mn(UNDc[c], lo);)
    /* how much of it lies below the surface of the fines */ if (A[1] > high || dot(V[b], V[b]) > 0.4f) continue; const f vol = mn(1 / (IM[b] * 2400), 7.2f * HS[b][0] * HS[b][1] * HS[b][2]), ax_ = mx(cell, A[3] - A[0]), az_ = mx(cell, A[5] - A[2]), thick = vol / (ax_ * az_), tall = mx(0.03f, A[4] - A[1]); over(A, { const f in = cl((layerOf(c, perCell) - A[1]) / tall, 0, 1); OCNc[c] += thick * in; }) }
  for (int c = 0; c < n; c++) { const f lim = 1.6f * HEAPc[c] / perCell + 0.02f; f o = OCNc[c]; if (o > lim) o = lim; OCCc[c] += 0.5f * (o - OCCc[c]); if (OCCc[c] < 0.004f) OCCc[c] = 0; }
  bedTop = 0; for (int c = 0; c < n; c++) { f h = share_ * layerOf(c, perCell); const f old = BEDc[c]; if (h > UNDc[c]) h = mx(UNDc[c], mn(old, h)); if (h < 0.03f) h = 0; DRPc[c] = mx(0, DRPc[c] + old - h); /* many small steps count as well */ const int low = DRPc[c] > 0.02f; UNDc[c] = low; if (low) { sunk = 1; DRPc[c] = 0; } BEDc[c] = h; bedTop = mx(bedTop, h); }
  /* where it has slid away, what lay on it is loose */
  if (sunk) for (int b = 0; b < nb; b++) { if (ST[b] != FROZEN || AB[b][1] > top + 0.05f) continue; int hit = 0; over(AB[b], if (UNDc[c] > 0) hit = 1;) if (hit) thaw(b); }
}
/** Moves the n stones in the list for one step; returns how many still fly. x0, z0, w, d: the map; perCell: solid volume that fills a cell by 1 m. */
EXPORT(grit) int grit(int n, f dt, f x0, f z0, int w, int d, f cell, f perCell, f solid, f talus, f g0, int hops) {
  nHop = nLay = 0; int left = 0; const f ic = 1 / cell;
#define layerAt(c) layerOf(c, perCell)
#define highAt(c) (TOPc[c] + layerAt(c) + STONEc[c])
  for (int j = 0; j < n; j++) {
    const int i = gL[j]; f *p = gP + 3 * i, *v = gV + 3 * i; const f s = gS[i]; v[1] -= g0 * dt; for (int k = 0; k < 3; k++) p[k] += v[k] * dt;
    const f fx = (p[0] - x0) * ic, fz = (p[2] - z0) * ic; const int ix = fx > 0 ? (int)fx : -1, iz = fz > 0 ? (int)fz : -1, c = ix < 1 || iz < 1 || ix >= w - 1 || iz >= d - 1 ? -1 : iz * w + ix; f g = 0;
    if (c >= 0) { g = highAt(c); if (g > p[1] + 0.7f + s) g = p[1] > layerAt(c) + 0.4f ? -1 : layerAt(c); }          /* born under a floor that still stands: only the ground counts */
    if (g < 0 || p[1] > g + s * 0.36f) { if (p[1] < -1) { p[1] = s * 0.3f; v[0] = v[1] = v[2] = 0; gFly[i] = 0; hopTo(i, 1); continue; } gL[left++] = i; continue; }
    /* the map is coarse: ask what is really under it before it lands on something big */
    int on = -1; if (c >= 0) { const f bed = layerAt(c) + STONEc[c]; if (g > bed + 0.15f) { const int who = ray(p[0], p[1] + s, p[2], p[1] + s + 1, -1); const f real = hitY > bed ? hitY : bed; if (hitY > bed + 0.02f) on = who; if (p[1] - real > s * 0.36f + 0.12f) { gL[left++] = i; continue; } p[1] = real + s * 0.36f; } }
    f rest = s * 0.36f; if (c >= 0) { const f b = layerAt(c) + STONEc[c] + s * 0.36f; rest = p[1] > b ? p[1] : b; } p[1] = rest; f sx = 0, sz = 0; if (c >= 0) { sx = cl((highAt(c + 1) - highAt(c - 1)) * 0.5f * ic, -2, 2); sz = cl((highAt(c + w) - highAt(c - w)) * 0.5f * ic, -2, 2); }
    const f steep = sq(sx * sx + sz * sz), hard = -v[1];
    /* lands: bounces a little, rolls on down a slope steeper than loose rubble can hold, or stays */
    if (gHop[i] < 9 && (hard > 2.2f || steep > talus)) { gHop[i]++; const f up = mn(1.8f, hard * (0.12f + 0.12f * rnd())), q = steep > talus ? (0.9f + 0.8f * rnd()) / steep : 0; p[1] = rest + 0.01f; v[0] = v[0] * 0.5f - sx * q + (rnd() - 0.5f) * 0.7f; v[2] = v[2] * 0.5f - sz * q + (rnd() - 0.5f) * 0.7f; v[1] = up + (q > 0 ? 0.5f : 0); hopTo(i, 0); gL[left++] = i; continue; }
    /* no stone stays on top of a spike: it goes on down to the lowest place next to it, and on a slab or a beam it finds little to hold on to */
    if (c >= 0 && gHop[i] < hops) { int low = c; f y = highAt(c) - (on == -1 ? talus : 0.3f) * cell; const int o[8] = { -1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1 }; for (int k = 0; k < 8; k++) { const f h = highAt(c + o[k]); if (h < y) { y = h; low = c + o[k]; } } if (low != c) { gHop[i]++; const f tx = x0 + (low % w + 0.15f + 0.7f * rnd()) * cell, tz = z0 + (low / w + 0.15f + 0.7f * rnd()) * cell; p[1] = rest + 0.01f; v[0] = (tx - p[0]) / 0.28f; v[2] = (tz - p[2]) / 0.28f; v[1] = 0.7f; hopTo(i, 0); gL[left++] = i; continue; } }
    v[0] = v[1] = v[2] = 0; if (c >= 0) STONEc[c] += s * s * s * 0.52f / (cell * cell * solid); gFly[i] = 0; if (on != -1) { gLay[nLay * 2] = on; gLay[nLay * 2 + 1] = i; nLay++; } hopTo(i, 1);
  }
  return left;
}

/** Room for the stack of one more helper. */
EXPORT(room) void *room(int n) { return (char *)take(n) + n; }
