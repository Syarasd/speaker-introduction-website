// Detailed member ends: fibre sections with concrete cells and individual reinforcing bars, ties that can
// open, a diagonal crack through the shaft, and shear panels in the beam-column joints.
// A member uses this only after it leaves the elastic range; until then the plain hinge model is exact enough.
#define NCF 44            // concrete cells per section
#define NBF 24            // bars per section
#define NTIE 56           // ties along a member
#define GPA 1e9

// One kind of section, shared by all members built alike. All strains positive in tension.
typedef struct {
  d nc, nb, y[NCF], z[NCF], A[NCF], cover[NCF], by[NBF], bz[NBF], bA[NBF], bd[NBF];
  d fc, ec0, esp, ecu, K, ecc, eccu;       // strength, strain at peak, spalling strain, bare-core limit; confinement gain and strains
  d Ec, Es, fy, H, fu, esu, efat;          // steel: yield, hardening, ultimate, rupture straight, rupture after buckling
  d Lp, s, grow, ebc, Lb, tieOpen;         // hinge length, tie spacing, tension growth that lets a bar buckle, crushing strain that does, buckling length, core swelling that opens a tie
  d pull, near[NBF], spare[3];                        // stress at which badly anchored bottom bars pull out of the joint (0: well anchored)
} Section;

typedef struct { d ep, sig, emax, eg, ref, D, flag, wmax, k; } Bar;     // plastic strain, stress, largest tension, strain taken up by bowing, reference for rupture, fatigue, 1 yielded | 2 buckled | 4 broken | 8 pulled out, largest bow, scatter
typedef struct { d cmax, dm; } Cell;                                    // largest compression seen, 0 sound .. 1 gone
typedef struct {
  d phi[2], u, fe[2], off[2], M[2], N, health, dil;                     // hinge rotations, stretch, elastic part, offset, moments, axial force, tie health 0..1, swelling of the core
  Cell c[NCF]; Bar b[NBF];
} End;
typedef struct {
  d type, elem;
  End e[2];
  d tie[NTIE], nt;                                                      // 0 closed .. 1 open or broken
  d ckN, ckAz, ckAng, ckAt, ckSlip, ckDrop, ckW, ck2, ckTravel, mu, sh0;              // cracks through the shaft: count, direction in the section, angle, height (0-1), slip across, drop, width, second (crossing) crack, total rubbing, largest curvature ductility, shortening before the crack
  d seed;
} Detail;

static Section *SEC; static Detail *DT; static int *DX; static int nd, maxd;
typedef struct { d g[2], M[2], cap[2], dm, start, K, fr, res, Ep, ax, sink; } Joint;  // panel twist about x and z, beam moments on it, strength, twist worked back and forth, twist where strength starts to fall, stiffness, strength left, residual, energy, share of the column load it can still pass on, how far it has sunk
static Joint *JP;

static inline d noise01(d s) { unsigned h = (unsigned)(long long)(s * 7919.13 + 131071.0); h ^= h >> 15; h *= 0x2c1b3c6du; h ^= h >> 12; h *= 0x297a2d39u; h ^= h >> 15; return (h & 0xffffff) / 16777216.0; }
// No maths library here: atan2 and cos by short series, good to about 1e-5.
static inline d arc(d y, d x) {
  const d ax = dabs(x), ay = dabs(y), a = dmin(ax, ay) / dmax(dmax(ax, ay), 1e-30), q = a * a;
  d r = ((((((-0.0040540580 * q + 0.0218612288) * q - 0.0559098861) * q + 0.0964200441) * q - 0.1390853351) * q + 0.1994653599) * q - 0.3332985605) * q * a + 0.9999993329 * a;
  if (ay > ax) r = 1.57079632679 - r; if (x < 0) r = 3.14159265359 - r; return y < 0 ? -r : r;
}
static inline d cosine(d t) { t *= 0.25; const d q = t * t; d c = 1 - q / 2 * (1 - q / 12 * (1 - q / 30 * (1 - q / 56 * (1 - q / 90)))); c = 2 * c * c - 1; return 2 * c * c - 1; }   // |t| up to 2 pi
static inline d sine(d t) { return cosine(t - 1.57079632679); }

// Concrete in compression: parabola to the peak, falling branch, softer unloading. Returns stress (negative), tangent in *Et.
static inline d concrete(const Section *S, Cell *q, d e, int cover, d health, d *Et) {
  *Et = 0; if (q->dm >= 1) return 0;
  const d fcc = cover ? S->fc : S->fc * (1 + (S->K - 1) * health), e0 = cover ? S->ec0 : S->ec0 + (S->ecc - S->ec0) * health, eu = cover ? S->esp : S->ecu + (S->eccu - S->ecu) * health;
  const d c = -e, peak = q->cmax > c ? q->cmax : c;
  d env = peak <= e0 ? fcc * (2 * peak / e0 - (peak / e0) * (peak / e0)) : fcc * dmax(cover ? 0 : 0.2, 1 - 0.8 * (peak - e0) / (eu - e0));
  const d dm = clampd((peak - e0) / (1.6 * eu - e0), 0, 1); if (dm > q->dm) q->dm = dm;
  if (cover && peak > eu) { q->dm = 1; q->cmax = peak; return 0; }      // the cover flakes off
  if (!cover && peak > 2.6 * eu) { q->dm = 1; q->cmax = peak; return 0; }
  if (c >= q->cmax) { q->cmax = c > q->cmax ? c : q->cmax; if (c <= 0) return 0; *Et = peak <= e0 ? fcc * 2 / e0 * (1 - peak / e0) : 0; return -env; }
  const d run = dmax(env / S->Ec, 1e-7) * 1.6, zero = peak - run;
  if (c <= zero) return 0;
  *Et = env / run; return -env * (c - zero) / run;
}

// One bar. e: strain of the section at the bar. Buckled bars take part of the shortening by bowing out.
static inline d steel(const Section *S, Bar *q, d e, d bd, d health, int coverGone, int loose, d *Et) {
  *Et = 0; const int fl = (int)q->flag; if (fl & 4) { q->sig = 0; return 0; }
  if (e > q->emax) q->emax = e;
  d el = e + q->eg, s = S->Es * (el - q->ep), al = S->H * q->ep;       // eg: strain hidden in the bow
  if (al > S->fu - S->fy) al = S->fu - S->fy; if (al < -(S->fu - S->fy)) al = -(S->fu - S->fy);
  *Et = S->Es;
  if (fl & 2) {
    // The bow carries what its plastic hinges allow: less, the further it is out.
    const d w = 0.6366 * dsqrt(S->Lb * dmax(q->eg, 0) * S->Lp), cr = dmin(S->fy, 0.85 * S->fy * bd / dmax(w, 1e-4)) ;
    if (s < -cr) { q->eg += (-cr - s) / S->Es; s = -cr; *Et = 0.02 * S->Es; }
    else if (s > -0.3 * cr && q->eg > 0) { const d give = dmin(q->eg, (s + 0.3 * cr) / S->Es); q->eg -= give; s -= give * S->Es; *Et = 0.05 * S->Es; }   // straightening
    if (q->eg > q->wmax) q->wmax = q->eg;
  }
  if (loose && s > S->pull * (1 - dmin(0.75, q->wmax * 12))) {   // too short an anchorage: the bar slides out of the joint and holds less and less
    const d cap = S->pull * (1 - dmin(0.75, q->wmax * 12)), dp = (s - cap) / S->Es; q->ep += dp; q->wmax += dp; s = cap; *Et = 0.01 * S->Es; q->flag = (int)q->flag | 8; q->sig = s; return s;
  }
  if (s > S->fy + al) { const d dp = (s - S->fy - al) / (S->Es + S->H); q->ep += dp; s -= dp * S->Es; q->flag = (int)q->flag | 1; *Et = S->Es * S->H / (S->Es + S->H); q->D += fl & 2 ? 2.2 * dp : dp; }
  else if (s < -S->fy + al && !(fl & 2)) { const d dp = (s + S->fy - al) / (S->Es + S->H); q->ep += dp; s -= dp * S->Es; q->flag = (int)q->flag | 1; *Et = S->Es * S->H / (S->Es + S->H); q->D -= dp; }
  // buckling: only once the cover next to the bar is off. After enough tension growth the bar has no straight way back; or the concrete that held it is gone
  if (!((int)q->flag & 2) && s < -0.3 * S->fy && coverGone && ((q->emax - e > 0 && q->emax > S->grow * q->k * (0.55 + 0.45 * health)) || (e < -S->ebc * (0.35 + 0.65 * health)))) { q->flag = (int)q->flag | 2; q->ref = e; q->eg = 1e-5; }
  // rupture: a straight bar stretches 10-15 %; one that was bent and is pulled again snaps at about 5 %
  const d lim = ((int)q->flag & 2) ? S->efat : S->esu, from = ((int)q->flag & 2) ? q->ref : 0;
  if (e < q->ref) q->ref = e;
  if (e - from > lim * q->k || q->D > 0.9 * q->k) { q->flag = (int)q->flag | 4; s = 0; *Et = 0; }
  q->sig = s; return s;
}

/** Forces and stiffness of a section for hinge rotations phi and stretch u. side: +1 lower or left end, -1 the other. */
static void section(const Section *S, End *q, d side, const d x[3], d f[3], d T[6], int commit) {
  f[0] = f[1] = f[2] = 0; for (int k = 0; k < 6; k++) T[k] = 0;
  const d iL = 1 / S->Lp; const int nc = (int)S->nc, nb = (int)S->nb;
  for (int i = 0; i < nc; i++) {
    const d g1 = side * S->y[i], g2 = -side * S->z[i], e = (x[0] + g1 * x[1] + g2 * x[2]) * iL; d Et;
    Cell keep = q->c[i]; const d a = concrete(S, &q->c[i], e, S->cover[i] > 0.5, q->health, &Et) * S->A[i]; if (!commit) q->c[i] = keep;
    const d t = Et * S->A[i] * iL;
    f[0] += a; f[1] += a * g1; f[2] += a * g2; T[0] += t; T[1] += t * g1; T[2] += t * g2; T[3] += t * g1 * g1; T[4] += t * g1 * g2; T[5] += t * g2 * g2;
   
  }
  for (int i = 0; i < nb; i++) {
    const d g1 = side * S->by[i], g2 = -side * S->bz[i], e = (x[0] + g1 * x[1] + g2 * x[2]) * iL; d Et;
    // is the cover next to this bar still there?
const int bare = q->c[(int)S->near[i]].dm >= 1;
    Bar keep = q->b[i]; const d a = steel(S, &q->b[i], e, S->bd[i], q->health, bare, S->pull > 0 && S->by[i] < 0, &Et) * S->bA[i]; if (!commit) q->b[i] = keep;
    const d t = Et * S->bA[i] * iL;
    f[0] += a; f[1] += a * g1; f[2] += a * g2; T[0] += t; T[1] += t * g1; T[2] += t * g2; T[3] += t * g1 * g1; T[4] += t * g1 * g2; T[5] += t * g2 * g2;
  }
}
/** Solves (T + diag(a0, a1, a2)) x = r for the symmetric 3 x 3 system of one hinge. */
static inline void solve3(const d T[6], d a0, d a1, d a2, const d r[3], d x[3]) {
  const d a = T[0] + a0, b = T[1], c = T[2], e = T[3] + a1, f = T[4], g = T[5] + a2;
  const d A = e * g - f * f, B = c * f - b * g, C = b * f - c * e, det = a * A + b * B + c * C, id = 1 / (dabs(det) > 1e-30 ? det : 1e-30);
  const d E1 = a * g - c * c, F1 = b * c - a * f, G1 = a * e - b * b;
  x[0] = (A * r[0] + B * r[1] + C * r[2]) * id; x[1] = (B * r[0] + E1 * r[1] + F1 * r[2]) * id; x[2] = (C * r[0] + F1 * r[1] + G1 * r[2]) * id;
}

/** One solver step of a detailed hinge. want: moment the member would carry with no hinge rotation; Kz, Ky: member stiffness there. */
static void hinge(const Section *S, End *q, d side, d wantz, d wanty, d Kz, d Ky, d kA, d *N, d *Mz, d *My, d *work) {
  d x[3] = { q->u, q->phi[0], q->phi[1] }, f[3], T[6]; const d u0 = q->u, p0 = q->phi[0], p1 = q->phi[1], N0 = *N;
  for (int it = 0; it < 2; it++) {
    section(S, q, side, x, f, T, 0);
    const d r[3] = { N0 - kA * (x[0] - u0) - f[0], wantz - Kz * x[1] - f[1], wanty - Ky * x[2] - f[2] };
    d dx[3]; solve3(T, kA, Kz, Ky, r, dx);
    // softening cells can throw the estimate far; the hinge moves a little at a time
    const d big = dmax(dmax(dabs(dx[1]), dabs(dx[2])) / 0.004, dabs(dx[0]) / 0.0015); const d c = big > 1 ? 1 / big : 1;
    for (int k = 0; k < 3; k++) x[k] += c * dx[k];
  }
  section(S, q, side, x, f, T, 1);
  q->u = x[0]; q->phi[0] = x[1]; q->phi[1] = x[2]; q->N = N0 - kA * (x[0] - u0);
  *Mz = wantz - Kz * x[1]; *My = wanty - Ky * x[2]; *N = q->N;
  *work += *Mz * (x[1] - p0) + *My * (x[2] - p1) + q->N * (x[0] - u0);
  q->M[0] = *Mz; q->M[1] = *My;
}

/** Switches a member to the detailed description, starting from the forces it carries now. */
EXPORT(activate) int activate(int e, int type) {
  if (DX[e] >= 0) return DX[e]; if (nd >= maxd) return -1;
  Elem *m = &E[e]; const Section *S = &SEC[type]; Detail *D = &DT[nd]; DX[e] = nd;
  __builtin_memset(D, 0, sizeof(Detail)); D->type = type; D->elem = e; D->seed = noise01(e * 0.7391 + 0.17);
  const d L = m->len, n = L / S->s; D->nt = n < NTIE ? (d)(int)n : NTIE;
  for (int s = 0; s < 2; s++) {
    End *q = &D->e[s]; const d side = s ? -1 : 1; q->health = 1;
    for (int i = 0; i < (int)S->nb; i++) q->b[i].k = 0.86 + 0.28 * noise01(e * 3.17 + i * 1.93 + s * 41.7);
    d x[3] = { 0, 0, 0 }, f[3], T[6]; const d N = m->N, Mz = m->M[s], My = m->M[s + 2];
// Load is applied in steps; if the section cannot carry all of it, the last step that it could carry counts.
    for (int k = 1; k <= 24; k++) {
      const d a = k / 24.0; d y[3] = { x[0], x[1], x[2] }, res = 1; 
      for (int it = 0; it < 12; it++) {
        section(S, q, side, y, f, T, 0); const d r[3] = { a * N - f[0], a * Mz - f[1], a * My - f[2] }; res = (dabs(r[1]) + dabs(r[2])) / m->h + dabs(r[0]); if (res < 2000) break;
        d dx[3]; solve3(T, 1e5, 1e4, 1e4, r, dx); const d big = dmax(dmax(dabs(dx[1]), dabs(dx[2])) / 0.0006, dabs(dx[0]) / 0.0004), c = big > 1 ? 1 / big : 1; for (int c2 = 0; c2 < 3; c2++) y[c2] += c * dx[c2];
      }
      if (res > 40000) break; for (int c2 = 0; c2 < 3; c2++) x[c2] = y[c2]; section(S, q, side, x, f, T, 1);
    }
    q->u = x[0]; q->phi[0] = x[1]; q->phi[1] = x[2]; q->M[0] = Mz; q->M[1] = My; q->N = N;
    // The plain member already contains the elastic bend of its ends; only what goes beyond that is added.
    const d kz = s ? m->kz22 : m->kz11, ky = s ? m->ky22 : m->ky11, iL = 1 / S->Lp;
    d tz = dmax(T[3] - T[1] * T[1] / dmax(T[0], 1), 0.3 * kz), ty = dmax(T[5] - T[2] * T[2] / dmax(T[0], 1), 0.3 * ky); (void)iL;
    // Both ends are coupled: taking away more than 1 / (k11 + k12) at each would leave the member with negative flexibility,
    // and it would feed energy into a hinge that cannot follow.
    q->fe[0] = dmin(1 / tz, 0.8 / (kz + dabs(m->kz12))); q->fe[1] = dmin(1 / ty, 0.8 / (ky + dabs(m->ky12)));
    q->off[0] = m->p[s] - (q->phi[0] - q->fe[0] * Mz); q->off[1] = m->p[s + 2] - (q->phi[1] - q->fe[1] * My);
  }
  return nd++;
}

/** Ties: they open when the core swells or bars push out; a 90-degree hook lets go early, a closed hoop late. */
static void ties(const Section *S, Detail *D, const Elem *m) {
  const int nt = (int)D->nt; const d h = m->h, L = m->len;
  for (int s = 0; s < 2; s++) {
    End *q = &D->e[s]; d sw = 0, w = 0; int n = 0;
    for (int i = 0; i < (int)S->nc; i++) if (S->cover[i] < 0.5) { sw += dmax(0, q->c[i].cmax - S->ec0); n++; }
    for (int i = 0; i < (int)S->nb; i++) w += q->b[i].eg;
    q->dil = 0.5 * sw / (n ? n : 1) + 0.55 * w / (S->nb > 0 ? S->nb : 1);
    d ok = 0; int c = 0; for (int i = 0; i < nt; i++) { const d y = (i + 0.5) * S->s, r = s ? L - y : y; if (r < 1.1 * h || (i == (s ? nt - 1 : 0))) { ok += 1 - D->tie[i]; c++; } }
    q->health = c ? ok / c : 1;
  }
  for (int i = 0; i < nt; i++) {
    const d y = (i + 0.5) * S->s, k = 0.8 + 0.4 * noise01(D->seed * 97 + i * 2.31);
    d open = 0; for (int s = 0; s < 2; s++) { const d r = s ? L - y : y; open += D->e[s].dil * dmax(0, 1 - r / (1.3 * h)); }
    if (D->ckN > 0.5) { const d reach = 0.5 * h * __builtin_fabs(D->ckAng), off = dabs(y - D->ckAt * L); if (off < reach + S->s * 0.5) open += (0.3 * dabs(D->ckSlip) + 0.8 * D->ckDrop) / h; }
    const d t = clampd((open / (S->tieOpen * k) - 0.6) / 0.6, 0, 1); if (t > D->tie[i]) D->tie[i] = t;
  }
}
