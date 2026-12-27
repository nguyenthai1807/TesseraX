// 2D irregular strip packing core (TesseraX Sparrow-NFP v8).
//  * exact no-fit polygons (convex decomposition -> Minkowski sums -> union boundary)
//  * each NFP is baked in a grid: O(1) penetration depth + normal, exact near the boundary
//  * guided local search with exact NFP-gradient descent, anisotropic sampling, void/edge targeting
//  * geometry-safe hierarchical Skeleton-First packing + Pebble-Lift Compression (excludes long bars!)
//  * Tail-Collapse right-end breaker + bidirectional Left/Right polish + mass-weighted XPBD + gravity compaction
//  * elite-preserving island parallelism + fair size-weighted tournament race
#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <functional>
#include <immintrin.h>
#include <iostream>
#include <map>
#include <mutex>
#include <numeric>
#include <string>
#include <thread>
#include <vector>
using namespace std;
using Clock = chrono::steady_clock;
static Clock::time_point T0 = Clock::now();
static double now() { return chrono::duration<double>(Clock::now() - T0).count(); }
static double envd(const char* k, double d) { const char* v = getenv(k); return v ? atof(v) : d; }
static double HARD_DEADLINE = min(295.0, max(3.0, envd("NEST_HARD_LIMIT_S", 290.0)));
static inline bool hardStopped() { return now() >= HARD_DEADLINE; }

struct P { double x, y; };
static P operator+(P a, P b) { return {a.x + b.x, a.y + b.y}; }
static P operator-(P a, P b) { return {a.x - b.x, a.y - b.y}; }
static double cross(P a, P b) { return a.x * b.y - a.y * b.x; }
static double dot(P a, P b) { return a.x * b.x + a.y * b.y; }
static double len(P a) { return sqrt(dot(a, a)); }
using Poly = vector<P>;
static double sarea(const Poly& v) {
    double s = 0;
    for (size_t i = 0; i < v.size(); i++) s += cross(v[i], v[(i + 1) % v.size()]);
    return s / 2;
}

struct Rng {
    uint64_t s;
    explicit Rng(uint64_t seed) : s(seed * 0x9E3779B97F4A7C15ull + 0x1234567ull) { next(); next(); }
    uint64_t next() { s ^= s << 13; s ^= s >> 7; s ^= s << 17; return s; }
    double u() { return (next() >> 11) * (1.0 / 9007199254740992.0); }
    double u(double a, double b) { return a + (b - a) * u(); }
    int i(int n) { return int(next() % uint64_t(n)); }
    double gauss() { return sqrt(-2 * log(u() + 1e-300)) * cos(6.283185307 * u()); }
};

// ---------------------------------------------------------------- geometry
static double distSeg(P p, P a, P b) {
    P d = b - a; double l2 = dot(d, d);
    double t = l2 > 0 ? clamp(dot(p - a, d) / l2, 0.0, 1.0) : 0;
    return len(p - P{a.x + t * d.x, a.y + t * d.y});
}

static bool segCross(P a, P b, P c, P d) {
    double d1 = cross(b - a, c - a), d2 = cross(b - a, d - a), d3 = cross(d - c, a - c), d4 = cross(d - c, b - c);
    return ((d1 > 0) != (d2 > 0)) && ((d3 > 0) != (d4 > 0));
}
static bool isSimple(const Poly& v) {
    int n = (int)v.size();
    for (int i = 0; i < n; i++)
        for (int j = i + 2; j < n; j++) {
            if (i == 0 && j == n - 1) continue;
            if (segCross(v[i], v[(i + 1) % n], v[j], v[(j + 1) % n])) return false;
        }
    return true;
}
static Poly simplifyOut(Poly v, double tol) {
    for (size_t i = 0; i < v.size() && v.size() > 3;) {
        if (len(v[(i + 1) % v.size()] - v[i]) < 1e-6) v.erase(v.begin() + (i + 1) % v.size()); else i++;
    }
    const Poly orig = v;
    const size_t stride = max<size_t>(1, orig.size() / 96);
    const size_t minTarget = orig.size() > 260 ? 96 : 4;
    while (v.size() > minTarget && !hardStopped()) {
        int n = (int)v.size(); double best = tol; int bi = -1, bk = 0; P bp{};
        for (int i = 0; i < n; i++) {
            P a = v[(i + n - 1) % n], b = v[i], c = v[(i + 1) % n], d = v[(i + 2) % n];
            if (cross(b - a, c - b) <= 1e-9) {
                double e = distSeg(b, a, c);
                for (size_t qi = 0; qi < orig.size(); qi += stride) {
                    const auto& q = orig[qi];
                    double t = dot(q - a, c - a) / max(1e-12, dot(c - a, c - a));
                    if (t > 0 && t < 1) { double o = fabs(cross(c - a, q - a)) / len(c - a); if (o < 4 * tol) e = max(e, o); }
                }
                if (e < best) best = e, bi = i, bk = 1;
            } else if (cross(c - b, d - c) > 1e-9) {
                P u = b - a, w = c - d; double den = cross(u, w);
                if (fabs(den) < 1e-9) continue;
                double t = cross(c - b, w) / den;
                if (t <= 0) continue;
                P q{b.x + t * u.x, b.y + t * u.y};
                if (dot(q - c, w) < 0) continue;
                double e = distSeg(q, b, c);
                if (e < best) best = e, bi = i, bk = 2, bp = q;
            }
        }
        if (bi < 0) break;
        Poly t = v;
        if (bk == 1) t.erase(t.begin() + bi);
        else { t[bi] = bp; t.erase(t.begin() + (bi + 1) % n); }
        if (!isSimple(t)) break;
        v = t;
    }
    return v;
}

static bool inTri(P p, P a, P b, P c) {
    return cross(b - a, p - a) >= -1e-12 && cross(c - b, p - b) >= -1e-12 && cross(a - c, p - c) >= -1e-12;
}
static vector<Poly> convexParts(const Poly& v) {
    int n = (int)v.size(); vector<int> id(n); iota(id.begin(), id.end(), 0);
    vector<vector<int>> parts;
    while (id.size() > 3) {
        int m = (int)id.size(), pick = -1; double bq = -1;
        for (int i = 0; i < m; i++) {
            P a = v[id[(i + m - 1) % m]], b = v[id[i]], c = v[id[(i + 1) % m]];
            double cr = cross(b - a, c - b);
            if (cr <= 1e-9) continue;
            bool ok = true;
            for (int k = 0; k < m && ok; k++) {
                if (k == i || k == (i + 1) % m || k == (i + m - 1) % m) continue;
                P q = v[id[k]];
                if (len(q - a) < 1e-9 || len(q - b) < 1e-9 || len(q - c) < 1e-9) continue;
                if (inTri(q, a, b, c)) ok = false;
            }
            if (!ok) continue;
            double q = cr / (dot(b - a, b - a) + dot(c - b, c - b) + dot(a - c, a - c));
            if (q > bq) bq = q, pick = i;
        }
        if (pick < 0) {
            double b2 = 1e300;
            for (int i = 0; i < m; i++) {
                double cr = fabs(cross(v[id[i]] - v[id[(i + m - 1) % m]], v[id[(i + 1) % m]] - v[id[i]]));
                if (cr < b2) b2 = cr, pick = i;
            }
            id.erase(id.begin() + pick); continue;
        }
        parts.push_back({id[(pick + m - 1) % m], id[pick], id[(pick + 1) % m]});
        id.erase(id.begin() + pick);
    }
    if (id.size() == 3 && cross(v[id[1]] - v[id[0]], v[id[2]] - v[id[1]]) > 1e-9) parts.push_back(id);
    for (bool ch = true; ch && !hardStopped();) {
        ch = false;
        for (size_t a = 0; a < parts.size() && !ch; a++)
            for (size_t b = a + 1; b < parts.size() && !ch; b++) {
                auto &A = parts[a], &B = parts[b]; int na = (int)A.size(), nb = (int)B.size();
                for (int i = 0; i < na && !ch; i++)
                    for (int j = 0; j < nb && !ch; j++)
                        if (A[i] == B[(j + 1) % nb] && A[(i + 1) % na] == B[j]) {
                            vector<int> m;
                            for (int k = 0; k < na; k++) m.push_back(A[(i + 1 + k) % na]);
                            for (int k = 1; k < nb - 1; k++) m.push_back(B[(j + 1 + k) % nb]);
                            int nm = (int)m.size(); bool cv = true;
                            for (int k = 0; k < nm && cv; k++)
                                if (cross(v[m[(k + 1) % nm]] - v[m[k]], v[m[(k + 2) % nm]] - v[m[(k + 1) % nm]]) < 0) cv = false;
                            if (cv) { A = m; parts.erase(parts.begin() + b); ch = true; }
                        }
            }
    }
    vector<Poly> r;
    for (auto& p : parts) { Poly q; for (int i : p) q.push_back(v[i]); r.push_back(q); }
    return r;
}
static Poly minkowski(Poly a, Poly b) {
    auto rot = [](Poly& p) {
        size_t k = 0;
        for (size_t i = 1; i < p.size(); i++) if (p[i].y < p[k].y || (p[i].y == p[k].y && p[i].x < p[k].x)) k = i;
        rotate(p.begin(), p.begin() + k, p.end());
    };
    rot(a); rot(b);
    size_t i = 0, j = 0, n = a.size(), m = b.size(); Poly r;
    while (i < n || j < m) {
        r.push_back(a[i % n] + b[j % m]);
        double c = i >= n ? -1 : j >= m ? 1 : cross(a[(i + 1) % n] - a[i], b[(j + 1) % m] - b[j]);
        if (c >= 0 && i < n) i++;
        if (c <= 0 && j < m) j++;
    }
    return r;
}

// ---------------------------------------------------------------- shapes & NFP field
struct Shape { Poly v; vector<Poly> parts, neg; double hw, hh, area, cx, cy, minDim; };
static vector<Shape> S;
static double W;
static constexpr double CLEAR = 0.0021;
static constexpr double GAP = 0.003;
static constexpr double EDGE = 0.0025;
static double LMAX = 1e18;

struct Field {
    float ox = 0, oy = 0; int nx = 0, ny = 0;
    vector<uint32_t> cell;
    vector<float> pool;
};
static float H = getenv("HC") ? (float)atof(getenv("HC")) : 8.f, HI = 1.f / H;
static float COS[65536], SIN[65536];
static vector<Field> F;
static int NT;
static atomic<uint64_t> EV{0}, SEPOK{0}, SEPBAD{0}, RELOK{0}, REJ{0}, TAILOK{0}, TAILTRY{0}, PEBOK{0}, PEBTRY{0}, GRAVOK{0}, SWAPOK{0}, SKELOK{0};
static float LC = (float)envd("LC", 0.3), QP = (float)envd("QP", 0.25);
static int NC = (int)envd("NC", 60), NF = (int)envd("NF", 30), NOIMP = (int)envd("NOIMP", 80), STR = (int)envd("STR", 2);
static int KB = (int)envd("KB", 4), RLX = (int)envd("RLX", 1);
static constexpr float WCAP = 1e6f;
static float WUP = (float)envd("WUP", 2.0), WDN = (float)envd("WDN", 0.95);
static double DIS = envd("DIS", 1), STEP = envd("STEP", 0.001);
static double MNS = envd("MNS", 0.03);
static double ADOPT = envd("ADOPT", 0.0012);
static inline int fid(int a, int b, int rel) { return (b * (b + 1) / 2 + a) * 2 + rel; }

static void buildField(const Shape& A, const Shape& B, int rel, Field& f) {
    vector<Poly> pc; struct BB { double x0, y0, x1, y1; }; vector<BB> bb;
    for (auto& p : A.parts) for (auto& q : (rel ? B.parts : B.neg)) {
        pc.push_back(minkowski(p, q));
        BB b{1e18, 1e18, -1e18, -1e18};
        for (auto& c : pc.back()) b.x0 = min(b.x0, c.x), b.y0 = min(b.y0, c.y), b.x1 = max(b.x1, c.x), b.y1 = max(b.y1, c.y);
        bb.push_back(b);
    }
    { vector<int> o(pc.size()); iota(o.begin(), o.end(), 0); vector<double> ar; for (auto& q : pc) ar.push_back(sarea(q));
      sort(o.begin(), o.end(), [&](int a, int b) { return ar[a] > ar[b]; });
      vector<Poly> p2; vector<BB> b2; for (int i : o) p2.push_back(move(pc[i])), b2.push_back(bb[i]); pc.swap(p2); bb.swap(b2); }
    struct HP { double nx, ny, c; }; vector<vector<HP>> hp(pc.size());
    for (size_t j = 0; j < pc.size(); j++) for (size_t k = 0; k < pc[j].size(); k++) {
        P c = pc[j][k], w = pc[j][(k + 1) % pc[j].size()] - c; double l = len(w);
        if (l > 1e-9) hp[j].push_back({-w.y / l, w.x / l, (w.y * c.x - w.x * c.y) / l});
    }
    struct Seg { P a, u; double l; }; vector<Seg> sg; vector<pair<double, double>> iv;
    int K = (int)pc.size();
    for (int i = 0; i < K; i++) for (size_t e = 0; e < pc[i].size(); e++) {
        P a = pc[i][e], b = pc[i][(e + 1) % pc[i].size()], d = b - a; double L = len(d);
        if (L < 1e-9) continue;
        iv.clear(); bool full = false;
        double sx0 = min(a.x, b.x), sx1 = max(a.x, b.x), sy0 = min(a.y, b.y), sy1 = max(a.y, b.y);
        for (int j = 0; j < K && !full; j++) {
            if (j == i || bb[j].x0 > sx1 || bb[j].x1 < sx0 || bb[j].y0 > sy1 || bb[j].y1 < sy0) continue;
            double t0 = 0, t1 = 1; bool out = false;
            for (const HP& h : hp[j]) {
                double da = h.nx * a.x + h.ny * a.y + h.c - 1e-7, db = h.nx * b.x + h.ny * b.y + h.c - 1e-7;
                if (da > 0 && db > 0) continue;
                if (da <= 0 && db <= 0) { out = true; break; }
                if (da < 0) t0 = max(t0, da / (da - db)); else if (db < 0) t1 = min(t1, da / (da - db));
                if (t0 >= t1) { out = true; break; }
            }
            if (out) continue;
            if (t0 <= 0 && t1 >= 1) full = true; else iv.push_back({t0, t1});
        }
        if (full) continue;
        sort(iv.begin(), iv.end());
        double t = 0; P u{d.x / L, d.y / L};
        auto emit = [&](double s, double e2) {
            if ((e2 - s) * L > 1e-6) sg.push_back({{a.x + d.x * s, a.y + d.y * s}, u, (e2 - s) * L});
        };
        for (auto& r : iv) { if (r.first > t) emit(t, r.first); t = max(t, r.second); }
        if (t < 1) emit(t, 1);
    }
    double hx = A.hw + B.hw, hy = A.hh + B.hh;
    f.ox = float(-hx - 0.5 * H); f.oy = float(-hy - 0.5 * H);
    f.nx = int(2 * hx / H) + 3; f.ny = int(2 * hy / H) + 3;
    f.cell.assign(size_t(f.nx) * f.ny, 0); f.pool.push_back(0);
    size_t ns = sg.size(), n8 = (ns + 7) & ~size_t(7); vector<float> ds(n8), so(n8 * 5, 0.f);
    float *ax = &so[0], *ay = ax + n8, *ux = ay + n8, *uy = ux + n8, *sl = uy + n8;
    for (size_t k = 0; k < n8; k++) { ax[k] = 1e9f; if (k < ns) ax[k] = (float)sg[k].a.x, ay[k] = (float)sg[k].a.y, ux[k] = (float)sg[k].u.x, uy[k] = (float)sg[k].u.y, sl[k] = (float)sg[k].l; }
    const double r = H * 0.70711 + GAP;
    for (int iy = 0; iy < f.ny; iy++) for (int ix = 0; ix < f.nx; ix++) {
        P c{f.ox + (ix + 0.5) * H, f.oy + (iy + 0.5) * H};
        double bd = 1e18; int bi = -1;
        const __m256 CX = _mm256_set1_ps((float)c.x), CY = _mm256_set1_ps((float)c.y), Z = _mm256_setzero_ps(); __m256 mn = _mm256_set1_ps(1e30f);
        for (size_t k = 0; k < n8; k += 8) {
            __m256 qx = _mm256_sub_ps(CX, _mm256_loadu_ps(ax + k)), qy = _mm256_sub_ps(CY, _mm256_loadu_ps(ay + k)), U = _mm256_loadu_ps(ux + k), V = _mm256_loadu_ps(uy + k);
            __m256 t = _mm256_max_ps(Z, _mm256_min_ps(_mm256_loadu_ps(sl + k), _mm256_fmadd_ps(qx, U, _mm256_mul_ps(qy, V))));
            __m256 ex = _mm256_fnmadd_ps(t, U, qx), ey = _mm256_fnmadd_ps(t, V, qy), d = _mm256_fmadd_ps(ex, ex, _mm256_mul_ps(ey, ey));
            _mm256_storeu_ps(&ds[k], d); mn = _mm256_min_ps(mn, d);
        }
        alignas(32) float mm[8]; _mm256_store_ps(mm, mn); float m1 = *min_element(mm, mm + 8);
        for (size_t k = 0; k < ns; k++) if (ds[k] == m1) { bi = (int)k; break; }
        bd = m1;
        if (bi < 0) continue;
        bd = sqrt(bd); uint32_t& o = f.cell[size_t(iy) * f.nx + ix];
        if (bd <= r) {
            o = (2u << 30) | (uint32_t)f.pool.size();
            size_t head = f.pool.size(); f.pool.push_back(0); int cnt = 0; double lim = (bd + 2 * r) * (bd + 2 * r);
            for (size_t k = 0; k < sg.size(); k++) if (ds[k] <= lim) {
                cnt++;
                for (double z : {sg[k].a.x, sg[k].a.y, sg[k].u.x, sg[k].u.y, sg[k].l}) f.pool.push_back((float)z);
            }
            f.pool[head] = (float)cnt;
        } else {
            bool in = false;
            for (int j = 0; j < K && !in; j++) {
                if (c.x < bb[j].x0 || c.x > bb[j].x1 || c.y < bb[j].y0 || c.y > bb[j].y1) continue;
                in = true;
                for (const HP& h : hp[j]) if (h.nx * c.x + h.ny * c.y + h.c < 0) { in = false; break; }
            }
            if (!in) continue;
            P q = c - sg[bi].a; double t = clamp(dot(q, sg[bi].u), 0.0, sg[bi].l);
            P g{(t * sg[bi].u.x - q.x) / bd, (t * sg[bi].u.y - q.y) / bd};
            double an = atan2(g.y, g.x); if (an < 0) an += 6.283185307179586;
            uint32_t ai = uint32_t(an / 6.283185307179586 * 65536) & 65535;
            uint32_t di = min<uint32_t>(16383, uint32_t(bd * 16));
            o = (1u << 30) | (di << 16) | ai;
        }
    }
    f.pool.shrink_to_fit();
}

static inline float fieldDepth(const Field& f, float x, float y, float* gx = nullptr, float* gy = nullptr) {
    float fx = (x - f.ox) * HI, fy = (y - f.oy) * HI;
    if (fx < 0 || fy < 0) return 0;
    int ix = (int)fx, iy = (int)fy;
    if (ix >= f.nx || iy >= f.ny) return 0;
    uint32_t c = f.cell[size_t(iy) * f.nx + ix];
    if (!c) return 0;
    if ((c >> 30) == 1) {
        float ca = COS[c & 65535], sa = SIN[c & 65535];
        float dx = x - (f.ox + (ix + 0.5f) * H), dy = y - (f.oy + (iy + 0.5f) * H);
        if (gx) *gx = ca, *gy = sa;
        return max(0.05f, ((c >> 16) & 16383) * 0.0625f - (dx * ca + dy * sa));
    }
    const float* p = &f.pool[c & 0x3fffffff]; int n = (int)*p++;
    float bd = 1e30f, bs = 0, bex = 0, bey = 0, bux = 0, buy = 0, btol = 0;
    for (int k = 0; k < n; k++, p += 5) {
        float qx = x - p[0], qy = y - p[1], t = qx * p[2] + qy * p[3];
        t = t < 0 ? 0 : t > p[4] ? p[4] : t;
        float ex = qx - t * p[2], ey = qy - t * p[3], d = ex * ex + ey * ey;
        if (d > bd + btol) continue;
        float s = p[2] * qy - p[3] * qx;
        if (d < bd - btol || fabsf(s) > fabsf(bs)) {
            if (d < bd) { bd = d; btol = 6e-4f * sqrtf(bd) + 1e-6f; }
            bs = s; bex = ex; bey = ey; bux = p[2]; buy = p[3];
        }
    }
    float d = sqrtf(bd), dep = (bs >= 0 ? d : -d) + (float)GAP;
    if (dep <= 0) return 0;
    if (gx) {
        if (d > 1e-3f) { float sg = bs >= 0 ? -1.f / d : 1.f / d; *gx = bex * sg; *gy = bey * sg; }
        else { *gx = buy; *gy = -bux; }
    }
    return dep;
}
static inline float pairDepth(int ta, int ra, double ax, double ay, int tb, int rb, double bx, double by, float* gx = nullptr, float* gy = nullptr) {
    float dx = float(bx - ax), dy = float(by - ay); int rel = ra ^ rb; float d, s;
    if (ta <= tb) s = ra ? -1.f : 1.f;
    else { swap(ta, tb); s = rb ? 1.f : -1.f; }
    if (gx) { d = fieldDepth(F[fid(ta, tb, rel)], s * dx, s * dy, gx, gy); *gx *= s; *gy *= s; }
    else d = fieldDepth(F[fid(ta, tb, rel)], s * dx, s * dy);
    return d;
}

// ---------------------------------------------------------------- layout & search
struct Item {
    int type, set, rots = 3;
    bool fixed = false; double fx = 0, fy = 0;
    bool flip() const { return rots == 3 && !fixed; }
};
struct Sol { vector<double> x, y; vector<uint8_t> r; double L = 1e18; double loss = 1e18; };

struct Layout {
    static constexpr int NX_BIN = 32, NY_BIN = 16;
    const vector<Item>* items; int n, n8; Rng rng; double L = 0;
    vector<double> x, y, dw, dh, invM;
    vector<float> fx, fy, hw, hh, D, Wt, rowL;
    vector<uint8_t> r, act;
    vector<int> t; vector<float> q;
    vector<int> mov, actMov;
    float xFill[NX_BIN];
    float cellFill[NX_BIN * NY_BIN];
    vector<pair<int, int>> sparseCells;
    bool hasFixed = false;
    uint64_t evals = 0; double deadline = 1e18;

    Layout(const vector<Item>& it, uint64_t seed) : items(&it), n((int)it.size()), rng(seed) {
        n8 = (n + 7) & ~7;
        x.assign(n, 0); y.assign(n, 0); dw.resize(n); dh.resize(n); invM.resize(n);
        fx.assign(n8, 1e9f); fy.assign(n8, 1e9f); hw.assign(n8, 0); hh.assign(n8, 0);
        r.assign(n, 0); act.assign(n, 1); t.resize(n); q.resize(n); rowL.assign(n, 0.f);
        double am = 0; for (auto& i : it) am += S[i.type].area; am /= max(1, n);
        for (int i = 0; i < n; i++) {
            t[i] = it[i].type; dw[i] = S[t[i]].hw; dh[i] = S[t[i]].hh; hw[i] = (float)dw[i]; hh[i] = (float)dh[i];
            q[i] = (float)pow(S[t[i]].area / am, QP);
            invM[i] = pow(am / max(1.0, S[t[i]].area), 0.45);
            r[i] = it[i].rots == 2;
            if (it[i].fixed) { x[i] = it[i].fx, y[i] = it[i].fy; hasFixed = true; }
            else mov.push_back(i);
        }
        actMov = mov;
        D.assign(size_t(n) * n8, 0); Wt.assign(size_t(n) * n8, 1);
        memset(xFill, 0, sizeof(xFill)); memset(cellFill, 0, sizeof(cellFill));
    }

    void setActiveMask(const vector<uint8_t>& mask) {
        act = mask;
        actMov.clear();
        for (int i : mov) if (act[i]) actMov.push_back(i);
        for (int i = 0; i < n; i++) {
            if (!act[i]) { fx[i] = 1e9f; fy[i] = 1e9f; }
            else sync(i);
        }
    }
    void activateAll() {
        fill(act.begin(), act.end(), 1);
        actMov = mov;
        for (int i = 0; i < n; i++) sync(i);
    }

    const atomic<bool>* halt = nullptr;
    bool stop() const { return now() > deadline || hardStopped() || (halt && halt->load(memory_order_relaxed)); }
    bool placeSequentialSafe() {
        if (hasFixed || LMAX < 1e17) return false;
        vector<int> ord(mov);
        sort(ord.begin(), ord.end(), [&](int a, int b) { return dh[a] > dh[b]; });
        double curX = EDGE + 0.05, colW = 0.0, curY = EDGE + 0.05;
        for (int i : ord) {
            if (2.0 * dh[i] + 2.0 * EDGE + 0.02 > W) return false;
            if (curY + 2.0 * dh[i] + EDGE + 0.05 > W && colW > 0.0) {
                curX += colW + 0.1;
                curY = EDGE + 0.05;
                colW = 0.0;
            }
            x[i] = curX + dw[i];
            y[i] = min(W - dh[i] - EDGE, max(dh[i] + EDGE, curY + dh[i]));
            curY += 2.0 * dh[i] + 0.1;
            colW = max(colW, 2.0 * dw[i]);
        }
        L = extent();
        refreshAll();
        return verify();
    }
    void clampPos(int i, double& px, double& py) const {
        double lo = dw[i] + EDGE, hi = L - dw[i] - EDGE;
        px = hi < lo ? max(dw[i], hi) : px >= lo ? min(px, hi) : lo;
        lo = dh[i] + EDGE; hi = W - dh[i] - EDGE;
        py = hi < lo ? W * 0.5 : py >= lo ? min(py, hi) : lo;
    }
    bool fixed(int i) const { return (*items)[i].fixed; }
    bool inside(int i) const {
        if (fixed(i)) return x[i] + dw[i] <= L - EDGE + 1e-9;
        double mx = min(CLEAR, max(0.0, L - EDGE - 2 * dw[i])), my = min(CLEAR, max(0.0, W * 0.5 - dh[i]));
        return x[i] - dw[i] >= mx - 1e-9 && x[i] + dw[i] <= L - EDGE + 1e-9 && y[i] - dh[i] >= my - 1e-9 && y[i] + dh[i] <= W - my + 1e-9;
    }
    void sync(int i) { if (act[i]) { fx[i] = (float)x[i]; fy[i] = (float)y[i]; } else { fx[i] = 1e9f; fy[i] = 1e9f; } }

    void computeDensity() {
        memset(xFill, 0, sizeof(xFill));
        memset(cellFill, 0, sizeof(cellFill));
        if (L <= 1e-3) return;
        double bw = L / NX_BIN, bh = W / NY_BIN;
        double invBinArea = 1.0 / (bw * bh), invXArea = 1.0 / (bw * W);
        for (int i = 0; i < n; i++) {
            if (!act[i]) continue;
            double x0 = max(0.0, x[i] - dw[i]), x1 = min(L, x[i] + dw[i]);
            double y0 = max(0.0, y[i] - dh[i]), y1 = min(W, y[i] + dh[i]);
            double bbArea = max(1.0, (x1 - x0) * (y1 - y0));
            double dens = S[t[i]].area / bbArea;
            int bx0 = clamp(int(x0 / bw), 0, NX_BIN - 1), bx1 = clamp(int(x1 / bw), 0, NX_BIN - 1);
            int by0 = clamp(int(y0 / bh), 0, NY_BIN - 1), by1 = clamp(int(y1 / bh), 0, NY_BIN - 1);
            for (int bx = bx0; bx <= bx1; bx++) {
                double lx = max(x0, bx * bw), rx = min(x1, (bx + 1) * bw);
                double dx = max(0.0, rx - lx);
                xFill[bx] += float(dx * (y1 - y0) * dens * invXArea);
                for (int by = by0; by <= by1; by++) {
                    double ly = max(y0, by * bh), ry = min(y1, (by + 1) * bh);
                    double dy = max(0.0, ry - ly);
                    cellFill[bx * NY_BIN + by] += float(dx * dy * dens * invBinArea);
                }
            }
        }
        sparseCells.clear();
        for (int bx = 0; bx < NX_BIN; bx++)
            for (int by = 0; by < NY_BIN; by++)
                if (cellFill[bx * NY_BIN + by] < 0.72f) sparseCells.push_back({bx, by});
    }

    float eval(int i, double px, double py, int rot, float bound) {
        evals++;
        __m256 X = _mm256_set1_ps((float)px), Y = _mm256_set1_ps((float)py), HW = _mm256_set1_ps(hw[i] + 0.01f), HH = _mm256_set1_ps(hh[i] + 0.01f);
        const __m256 AB = _mm256_castsi256_ps(_mm256_set1_epi32(0x7fffffff));
        float s = 0; const float* w = &Wt[size_t(i) * n8];
        for (int k = 0; k < n8; k += 8) {
            __m256 a = _mm256_and_ps(AB, _mm256_sub_ps(_mm256_loadu_ps(&fx[k]), X));
            __m256 b = _mm256_and_ps(AB, _mm256_sub_ps(_mm256_loadu_ps(&fy[k]), Y));
            int m = _mm256_movemask_ps(_mm256_and_ps(
                _mm256_cmp_ps(a, _mm256_add_ps(HW, _mm256_loadu_ps(&hw[k])), _CMP_LT_OQ),
                _mm256_cmp_ps(b, _mm256_add_ps(HH, _mm256_loadu_ps(&hh[k])), _CMP_LT_OQ)));
            while (m) {
                int j = k + (int)_tzcnt_u32(m); m &= m - 1;
                if (j == i) continue;
                float d = pairDepth(t[i], rot, px, py, t[j], r[j], x[j], y[j]);
                if (d > 0) { s += (d + LC) * w[j] * q[j]; if (s >= bound) return s; }
            }
        }
        return s;
    }

    float evalGrad(int i, double px, double py, int rot, float& gxOut, float& gyOut, float& maxD) {
        evals++;
        __m256 X = _mm256_set1_ps((float)px), Y = _mm256_set1_ps((float)py), HW = _mm256_set1_ps(hw[i] + 0.01f), HH = _mm256_set1_ps(hh[i] + 0.01f);
        const __m256 AB = _mm256_castsi256_ps(_mm256_set1_epi32(0x7fffffff));
        float s = 0, gx = 0, gy = 0; maxD = 0;
        const float* w = &Wt[size_t(i) * n8];
        for (int k = 0; k < n8; k += 8) {
            __m256 a = _mm256_and_ps(AB, _mm256_sub_ps(_mm256_loadu_ps(&fx[k]), X));
            __m256 b = _mm256_and_ps(AB, _mm256_sub_ps(_mm256_loadu_ps(&fy[k]), Y));
            int m = _mm256_movemask_ps(_mm256_and_ps(
                _mm256_cmp_ps(a, _mm256_add_ps(HW, _mm256_loadu_ps(&hw[k])), _CMP_LT_OQ),
                _mm256_cmp_ps(b, _mm256_add_ps(HH, _mm256_loadu_ps(&hh[k])), _CMP_LT_OQ)));
            while (m) {
                int j = k + (int)_tzcnt_u32(m); m &= m - 1;
                if (j == i) continue;
                float ux, uy;
                float d = pairDepth(t[j], r[j], x[j], y[j], t[i], rot, px, py, &ux, &uy);
                if (d > 0) {
                    float wt = w[j] * q[j];
                    s += (d + LC) * wt;
                    float gw = wt * (d + 0.5f * LC);
                    gx += ux * gw; gy += uy * gw;
                    if (d > maxD) maxD = d;
                }
            }
        }
        gxOut = gx; gyOut = gy;
        return s;
    }

    void refreshRow(int i) {
        float* row = &D[size_t(i) * n8];
        float sumI = 0.f;
        for (int j = 0; j < n; j++) {
            float old = row[j], d = 0.f;
            if (act[i] && act[j] && j != i && !(fixed(i) && fixed(j)) && fabs(x[i] - x[j]) < dw[i] + dw[j] + 0.01 && fabs(y[i] - y[j]) < dh[i] + dh[j] + 0.01)
                d = pairDepth(t[i], r[i], x[i], y[i], t[j], r[j], x[j], y[j]);
            row[j] = d;
            D[size_t(j) * n8 + i] = d;
            rowL[j] = max(0.f, rowL[j] + (d - old));
            sumI += d;
        }
        rowL[i] = sumI;
    }
    void refreshAll() {
        fill(D.begin(), D.end(), 0.f);
        fill(rowL.begin(), rowL.end(), 0.f);
        for (int i = 0; i < n; i++) sync(i);
        for (int i = 0; i < n; i++) {
            if (!act[i]) continue;
            for (int j = i + 1; j < n; j++) {
                if (!act[j] || (fixed(i) && fixed(j)) || fabs(x[i] - x[j]) >= dw[i] + dw[j] + 0.01 || fabs(y[i] - y[j]) >= dh[i] + dh[j] + 0.01) continue;
                float d = pairDepth(t[i], r[i], x[i], y[i], t[j], r[j], x[j], y[j]);
                if (d > 0.f) {
                    D[size_t(i) * n8 + j] = d;
                    D[size_t(j) * n8 + i] = d;
                    rowL[i] += d; rowL[j] += d;
                }
            }
        }
    }
    double total() const {
        double s = 0;
        for (int i = 0; i < n; i++) {
            if (!act[i] || rowL[i] <= 0.f) continue;
            const float* row = &D[size_t(i) * n8];
            for (int j = i + 1; j < n; j++) { float d = row[j]; if (d > 0) s += (d + 0.3) * q[i] * q[j]; }
        }
        return s;
    }
    float rowLoss(int i) const { return rowL[i]; }

    struct Cand { double x, y; float e; int r; };
    void descend(int i, Cand& c, float stx, float sty, float mn, int nGrad = 0) {
        if (nGrad > 0 && c.e > 0) {
            for (int gstep = 0; gstep < nGrad && c.e > 0; gstep++) {
                float gx, gy, md;
                float e0 = evalGrad(i, c.x, c.y, c.r, gx, gy, md);
                if (e0 < c.e) c.e = e0;
                float gn = sqrtf(gx * gx + gy * gy);
                if (gn < 1e-9f || md <= 0) break;
                gx /= gn; gy /= gn;
                float step = clamp(md * 1.1f, mn * 2.f, max(stx, sty) * 2.0f);
                bool imp = false;
                for (float mul : {1.0f, 0.45f}) {
                    double nx = c.x + gx * step * mul, ny = c.y + gy * step * mul;
                    clampPos(i, nx, ny);
                    float e1 = eval(i, nx, ny, c.r, c.e);
                    if (e1 < c.e) { c.x = nx; c.y = ny; c.e = e1; imp = true; break; }
                }
                if (!imp) break;
            }
        }
        float sx = stx, sy = sty;
        while ((sx > mn || sy > mn) && c.e > 0) {
            int ax = rng.i(4); float dx = 0, dy = 0;
            if (ax == 0) dx = sx; else if (ax == 1) dy = sy; else { dx = sx * 0.7071f; dy = (ax == 2 ? 1 : -1) * sy * 0.7071f; }
            double ax1 = c.x + dx, ay1 = c.y + dy;
            clampPos(i, ax1, ay1);
            float e1 = eval(i, ax1, ay1, c.r, c.e);
            bool ok = false;
            if (e1 < c.e) {
                c.x = ax1; c.y = ay1; c.e = e1; ok = true;
            } else {
                double ax2 = c.x - dx, ay2 = c.y - dy;
                clampPos(i, ax2, ay2);
                float e2 = eval(i, ax2, ay2, c.r, c.e);
                if (e2 < c.e) { c.x = ax2; c.y = ay2; c.e = e2; ok = true; }
            }
            float m = ok ? 1.1f : 0.5f;
            if (ax == 0) sx *= m; else if (ax == 1) sy *= m; else { m = ok ? 1.1f : 0.7071f; sx *= m; sy *= m; }
        }
    }

    int nCont = NC, nFoc = NF;
    bool moveItem(int i) {
        float cur = eval(i, x[i], y[i], r[i], 1e30f);
        if (cur <= 0) return false;
        const int K = KB; Cand best[16]; int nb = 0; const Shape& s = S[t[i]]; bool flip = (*items)[i].flip();
        double dedupX = max(5.0, 0.12 * dw[i]), dedupY = max(5.0, 0.12 * dh[i]);
        auto push = [&](Cand c) {
            for (int k = 0; k < nb; k++) if (best[k].r == c.r && fabs(best[k].x - c.x) < dedupX && fabs(best[k].y - c.y) < dedupY) {
                if (c.e < best[k].e) { best[k] = c; for (; k > 0 && best[k].e < best[k - 1].e; k--) swap(best[k], best[k - 1]); }
                return;
            }
            if (nb < K) best[nb++] = c; else if (c.e < best[K - 1].e) best[K - 1] = c; else return;
            for (int k = nb - 1; k > 0 && best[k].e < best[k - 1].e; k--) swap(best[k], best[k - 1]);
        };
        push({x[i], y[i], cur, r[i]});
        if (flip) {
            float ef = eval(i, x[i], y[i], 1 - r[i], cur);
            if (ef < cur) push({x[i], y[i], ef, 1 - r[i]});
        }
        auto bnd = [&] { return nb == K ? best[K - 1].e : 1e30f; };
        double lx = dw[i] + EDGE, hx = max(lx, L - dw[i] - EDGE);
        double ly = dh[i] + EDGE, hy = max(ly, W - dh[i] - EDGE);
        double bw = L / NX_BIN, bh = W / NY_BIN;
        int nVoid = sparseCells.empty() ? 0 : (nCont * 30) / 100;
        int nWall = (nCont * 15) / 100;
        int nUnif = nCont - nVoid - nWall;
        for (int k = 0; k < nVoid; k++) {
            auto [bx, by] = sparseCells[rng.i((int)sparseCells.size())];
            double px = (bx + rng.u()) * bw, py = (by + rng.u()) * bh;
            int rr = flip ? int(rng.next() >> 20 & 1) : r[i];
            clampPos(i, px, py); float e = eval(i, px, py, rr, bnd()); if (e < bnd()) push({px, py, e, rr});
        }
        for (int k = 0; k < nWall; k++) {
            int wall = k % 3;
            double px = wall == 2 ? lx : rng.u(lx, hx);
            double py = wall == 0 ? ly : wall == 1 ? hy : rng.u(ly, hy);
            int rr = flip ? int(rng.next() >> 20 & 1) : r[i];
            clampPos(i, px, py); float e = eval(i, px, py, rr, bnd()); if (e < bnd()) push({px, py, e, rr});
        }
        for (int k = 0; k < nUnif; k++) {
            double px = rng.u(lx, hx), py = rng.u(ly, hy);
            int rr = flip ? int(rng.next() >> 20 & 1) : r[i];
            clampPos(i, px, py); float e = eval(i, px, py, rr, bnd()); if (e < bnd()) push({px, py, e, rr});
        }
        double sxBase = max(s.minDim, dw[i] * 0.7), syBase = max(s.minDim, dh[i] * 0.7);
        for (int k = 0; k < nFoc; k++) {
            double sc = (k & 1) ? 0.12 : 0.50;
            double dx, dy;
            if ((k % 7) == 0) { dx = rng.gauss() * sxBase * 0.8; dy = rng.gauss() * s.minDim * 0.08; }
            else if ((k % 7) == 1) { dx = rng.gauss() * s.minDim * 0.08; dy = rng.gauss() * syBase * 0.8; }
            else { dx = rng.gauss() * sxBase * sc; dy = rng.gauss() * syBase * sc; }
            double px = x[i] + dx, py = y[i] + dy;
            int rr = flip && (k & 3) == 3 ? 1 - r[i] : r[i];
            clampPos(i, px, py); float e = eval(i, px, py, rr, bnd()); if (e < bnd()) push({px, py, e, rr});
        }
        float stx = (float)max(s.minDim * 0.25, dw[i] * 0.20);
        float sty = (float)max(s.minDim * 0.25, dh[i] * 0.20);
        for (int k = 0; k < nb; k++) descend(i, best[k], stx, sty, (float)s.minDim * 0.02f, k < 2 ? 1 : 0);
        Cand b = best[0];
        for (int k = 1; k < nb; k++) if (best[k].e < b.e) b = best[k];
        descend(i, b, (float)s.minDim * 0.015f, (float)s.minDim * 0.015f, (float)MNS, 3);
        if (!(b.e < cur)) return false;
        x[i] = b.x; y[i] = b.y; r[i] = (uint8_t)b.r; clampPos(i, x[i], y[i]); sync(i); refreshRow(i);
        return true;
    }

    void updateWeights() {
        float mx = 0; for (float d : D) mx = max(mx, d);
        if (mx <= 0) return;
        float a = (WUP - 1.2f) / mx, top = 0;
        for (size_t k = 0; k < D.size(); k++) {
            float d = D[k], w = Wt[k];
            Wt[k] = d > 0 ? w * (1.2f + a * d) : max(1.f, w * WDN);
            top = max(top, Wt[k]);
        }
        if (top > WCAP) { float f = 1e3f / top; for (float& w : Wt) w = max(1.f, w * f); }
    }

    vector<pair<int, int>> prs;
    bool relax(int sweeps, float maxD, bool useMass = true) {
        vector<double> x0(x), y0(y);
        int massCutoff = (sweeps * 6) / 10;
        for (int s = 0; s < sweeps; s++) {
            if (s % 20 == 0) {
                prs.clear();
                for (int i = 0; i < n; i++) if (act[i]) for (int j = i + 1; j < n; j++)
                    if (act[j] && !(fixed(i) && fixed(j)) && fabs(x[i] - x[j]) < dw[i] + dw[j] + 8 && fabs(y[i] - y[j]) < dh[i] + dh[j] + 8) prs.push_back({i, j});
            }
            float mx = 0;
            bool weighted = useMass && (s < massCutoff);
            for (size_t k = 0; k < prs.size(); k++) {
                auto [i, j] = prs[k]; float gx, gy;
                if (fabs(x[i] - x[j]) >= dw[i] + dw[j] + 0.01 || fabs(y[i] - y[j]) >= dh[i] + dh[j] + 0.01) continue;
                float d = pairDepth(t[i], r[i], x[i], y[i], t[j], r[j], x[j], y[j], &gx, &gy);
                if (d <= 0) continue;
                mx = max(mx, d);
                double corr = d * 1.25 + 0.0005;
                if (fixed(i) || fixed(j)) {
                    int k2 = fixed(i) ? j : i; double sg = fixed(i) ? 1.0 : -1.0;
                    x[k2] += sg * gx * corr; y[k2] += sg * gy * corr; clampPos(k2, x[k2], y[k2]); continue;
                }
                double wi = weighted ? invM[i] / (invM[i] + invM[j]) : 0.5;
                double wj = 1.0 - wi;
                x[i] -= gx * corr * wi; y[i] -= gy * corr * wi;
                x[j] += gx * corr * wj; y[j] += gy * corr * wj;
                double a = x[i], b = y[i]; clampPos(i, x[i], y[i]); double ex = a - x[i], ey = b - y[i];
                if (ex != 0 || ey != 0) { x[j] -= ex; y[j] -= ey; }
                a = x[j]; b = y[j]; clampPos(j, x[j], y[j]); ex = a - x[j]; ey = b - y[j];
                if (ex != 0 || ey != 0) { x[i] -= ex; y[i] -= ey; clampPos(i, x[i], y[i]); }
            }
            if (mx == 0) { refreshAll(); if (total() == 0) return true; }
            if (mx > maxD * 6 + 2.f) break;
        }
        x = x0; y = y0; return false;
    }

    bool softRelax(int sweeps) {
        vector<double> x0(x), y0(y);
        double t0 = total();
        prs.clear();
        for (int i = 0; i < n; i++) if (act[i]) for (int j = i + 1; j < n; j++)
            if (act[j] && !(fixed(i) && fixed(j)) && fabs(x[i] - x[j]) < dw[i] + dw[j] + 8 && fabs(y[i] - y[j]) < dh[i] + dh[j] + 8) prs.push_back({i, j});
        for (int s = 0; s < sweeps; s++) {
            float mx = 0;
            for (auto [i, j] : prs) {
                if (fabs(x[i] - x[j]) >= dw[i] + dw[j] + 0.01 || fabs(y[i] - y[j]) >= dh[i] + dh[j] + 0.01) continue;
                float gx, gy;
                float d = pairDepth(t[i], r[i], x[i], y[i], t[j], r[j], x[j], y[j], &gx, &gy);
                if (d <= 0) continue;
                mx = max(mx, d);
                double corr = d * 1.1 + 0.001;
                if (fixed(i) || fixed(j)) {
                    int k2 = fixed(i) ? j : i; double sg = fixed(i) ? 1.0 : -1.0;
                    x[k2] += sg * gx * corr; y[k2] += sg * gy * corr; clampPos(k2, x[k2], y[k2]); continue;
                }
                double wi = invM[i] / (invM[i] + invM[j]), wj = 1.0 - wi;
                x[i] -= gx * corr * wi; y[i] -= gy * corr * wi;
                x[j] += gx * corr * wj; y[j] += gy * corr * wj;
                clampPos(i, x[i], y[i]); clampPos(j, x[j], y[j]);
            }
            if (mx == 0) break;
        }
        refreshAll();
        double t1 = total();
        if (t1 < t0 * 0.995) return true;
        x = x0; y = y0; refreshAll(); return false;
    }

    bool verify() const {
        for (int i = 0; i < n; i++) if (!inside(i)) { REJ++; return false; }
        auto sep = [](const Poly& p, const Poly& q, P o) {
            double best = -1e18;
            for (size_t k = 0; k < p.size(); k++) {
                P e = p[(k + 1) % p.size()] - p[k]; double l = len(e), m = 1e18; if (l < 1e-9) continue;
                for (auto& c : q) m = min(m, -cross(e, c + o - p[k]) / l);
                best = max(best, m);
            }
            return best;
        };
        auto dist = [](const Poly& p, const Poly& q, P o) {
            double m = 1e18;
            for (size_t a = 0; a < p.size(); a++) for (size_t b = 0; b < q.size(); b++) {
                P a0 = p[a], a1 = p[(a + 1) % p.size()], b0 = q[b] + o, b1 = q[(b + 1) % q.size()] + o;
                m = min(m, min(distSeg(a0, b0, b1), distSeg(b0, a0, a1)));
            }
            return m;
        };
        for (int i = 0; i < n; i++) for (int j = i + 1; j < n; j++) {
            if (fixed(i) && fixed(j)) continue;
            if (fabs(x[i] - x[j]) >= dw[i] + dw[j] + CLEAR || fabs(y[i] - y[j]) >= dh[i] + dh[j] + CLEAR) continue;
            const auto &A = r[i] ? S[t[i]].neg : S[t[i]].parts, &B = r[j] ? S[t[j]].neg : S[t[j]].parts;
            P d{x[j] - x[i], y[j] - y[i]};
            for (auto& p : A) for (auto& q : B) {
                double g = sep(p, q, d); if (g >= CLEAR) continue;
                g = max(g, sep(q, p, P{-d.x, -d.y})); if (g >= CLEAR) continue;
                if (g <= 0 || dist(p, q, d) < CLEAR) { REJ++; return false; }
            }
        }
        return true;
    }

    void save(Sol& s) const { s.x = x; s.y = y; s.r = r; s.L = L; }
    void load(const Sol& s) { x = s.x; y = s.y; r = s.r; L = s.L; refreshAll(); }
    void resetW() { fill(Wt.begin(), Wt.end(), 1.f); }

    // Bidirectional deterministic polish: slides pieces left, and optionally slides right + shifts to 0 to eliminate left raggedness!
    void leftPolish(int passes = 2) {
        if (actMov.empty()) return;
        vector<int> ord(actMov);
        for (int pass = 0; pass < passes && !stop(); pass++) {
            sort(ord.begin(), ord.end(), [&](int a, int b) { return (x[a] - dw[a]) < (x[b] - dw[b]); });
            bool anyMoved = false;
            for (int i : ord) {
                double lo0 = dw[i] + EDGE;
                if (x[i] <= lo0 + 0.05) continue;
                double bestX = x[i], bestY = y[i]; int bestR = r[i];
                double yOffs[5] = {0.0, -3.0, 3.0, -10.0, 10.0};
                for (int yo = 0; yo < 5; yo++) {
                    double ty = y[i] + yOffs[yo];
                    double loY = dh[i] + EDGE, hiY = W - dh[i] - EDGE;
                    ty = clamp(ty, min(loY, hiY), max(loY, hiY));
                    double probe = max(lo0, bestX - 0.15);
                    if (eval(i, probe, ty, r[i], 1e-6f) > 0.f) continue;
                    double hi = probe, lo = lo0, step = 2.0;
                    while (hi - step > lo0 && eval(i, hi - step, ty, r[i], 1e-6f) == 0.f) {
                        hi -= step; step *= 2.0;
                    }
                    lo = max(lo0, hi - step);
                    if (eval(i, lo, ty, r[i], 1e-6f) == 0.f) hi = lo;
                    else {
                        for (int it = 0; it < 10; it++) {
                            double mid = 0.5 * (lo + hi);
                            if (eval(i, mid, ty, r[i], 1e-6f) == 0.f) hi = mid; else lo = mid;
                        }
                    }
                    if (hi < bestX - 0.05) { bestX = hi; bestY = ty; bestR = r[i]; }
                }
                if (bestX < x[i] - 0.05) {
                    x[i] = bestX; y[i] = bestY; r[i] = (uint8_t)bestR;
                    sync(i); anyMoved = true;
                }
            }
            if (!anyMoved) break;
        }
        refreshAll();
    }

    // Right-slide polish + shift back to x=0: eliminates left-end raggedness (only when no fixed pieces)
    void rightPolish() {
        if (actMov.empty() || hasFixed) return;
        vector<int> ord(actMov);
        sort(ord.begin(), ord.end(), [&](int a, int b) { return (x[a] + dw[a]) > (x[b] + dw[b]); });
        for (int i : ord) {
            double hi0 = L - dw[i] - EDGE;
            if (x[i] >= hi0 - 0.05) continue;
            double bestX = x[i], bestY = y[i];
            double yOffs[3] = {0.0, -4.0, 4.0};
            for (int yo = 0; yo < 3; yo++) {
                double ty = clamp(y[i] + yOffs[yo], dh[i] + EDGE, max(dh[i] + EDGE, W - dh[i] - EDGE));
                double probe = min(hi0, bestX + 0.15);
                if (eval(i, probe, ty, r[i], 1e-6f) > 0.f) continue;
                double lo = probe, hi = hi0, step = 2.0;
                while (lo + step < hi0 && eval(i, lo + step, ty, r[i], 1e-6f) == 0.f) {
                    lo += step; step *= 2.0;
                }
                hi = min(hi0, lo + step);
                if (eval(i, hi, ty, r[i], 1e-6f) == 0.f) lo = hi;
                else {
                    for (int it = 0; it < 9; it++) {
                        double mid = 0.5 * (lo + hi);
                        if (eval(i, mid, ty, r[i], 1e-6f) == 0.f) lo = mid; else hi = mid;
                    }
                }
                if (lo > bestX + 0.05) { bestX = lo; bestY = ty; }
            }
            if (bestX > x[i] + 0.05) { x[i] = bestX; y[i] = bestY; sync(i); }
        }
        // Shift entire layout flush to x = EDGE
        double minX = 1e18;
        for (int i : actMov) minX = min(minX, x[i] - dw[i]);
        double shift = max(0.0, minX - EDGE);
        if (shift > 0.05) {
            for (int i : actMov) { x[i] -= shift; sync(i); }
        }
        refreshAll();
    }

    bool gravityCompact(Sol& bestSol, double minL, int maxTries = 8) {
        bool improved = false;
        double deltaFrac = 0.0020;
        for (int tries = 0; tries < maxTries && !stop() && deltaFrac >= 0.00005; tries++) {
            double nl = max(minL, bestSol.L * (1.0 - deltaFrac));
            if (nl >= bestSol.L - 0.05) break;
            bool ok = false;
            for (int mode = 0; mode < 4 && !ok && !stop(); mode++) {
                load(bestSol);
                double d = L - nl;
                L = nl;
                if (mode == 0) {
                    for (int i : actMov) { x[i] -= d * (x[i] / max(1.0, bestSol.L)); clampPos(i, x[i], y[i]); }
                } else if (mode == 1) {
                    computeDensity();
                    double cum[NX_BIN + 1]; cum[0] = 0;
                    for (int b = 0; b < NX_BIN; b++) cum[b + 1] = cum[b] + max(0.04, 1.0 - (double)xFill[b]);
                    double totV = max(1e-6, cum[NX_BIN]);
                    for (int i : actMov) {
                        double fxPos = clamp(x[i] / max(1.0, bestSol.L) * NX_BIN, 0.0, (double)NX_BIN);
                        int b = min(NX_BIN - 1, (int)fxPos);
                        double frac = (cum[b] + (fxPos - b) * (cum[b + 1] - cum[b])) / totV;
                        x[i] -= d * frac; clampPos(i, x[i], y[i]);
                    }
                } else if (mode == 2) {
                    double sp = bestSol.L * 0.78;
                    for (int i : actMov) {
                        if (x[i] > sp) x[i] -= d * ((x[i] - sp) / max(1.0, bestSol.L - sp));
                        clampPos(i, x[i], y[i]);
                    }
                } else {
                    // Left-end squeeze: push pieces near left end rightwards by d, then shift all left by d
                    double sp = bestSol.L * 0.22;
                    for (int i : actMov) {
                        if (x[i] < sp) x[i] += d * ((sp - x[i]) / max(1.0, sp));
                        x[i] -= d;
                        clampPos(i, x[i], y[i]);
                    }
                }
                refreshAll();
                float mx = 0; for (float v : D) mx = max(mx, v);
                if (mx == 0 || relax(260, max(mx, 1.5f), true)) {
                    if (mode == 3) rightPolish();
                    leftPolish(1);
                    L = extent();
                    if (L < bestSol.L - 1e-4 && verify()) {
                        save(bestSol); improved = true; ok = true; GRAVOK++;
                    }
                }
            }
            if (ok) deltaFrac = min(0.0030, deltaFrac * 1.15);
            else deltaFrac *= 0.45;
        }
        load(bestSol);
        return improved;
    }

    // Targeted Tail-Collapse: specifically ejects protruding right-edge (or left-edge) bottleneck pieces into sparse interior!
    bool tailCollapse(Sol& s, double minL, double dropFrac, Sol& inf) {
        TAILTRY++;
        load(s);
        double oldL = s.L;
        double nl = max(minL, oldL * (1.0 - dropFrac));
        if (nl >= oldL - 0.5) return false;
        computeDensity();
        int idx[NX_BIN]; iota(idx, idx + NX_BIN, 0);
        sort(idx, idx + NX_BIN, [&](int a, int b) { return xFill[a] < xFill[b]; });
        bool doLeft = !hasFixed && (rng.i(3) == 0);
        double d = oldL - nl;
        L = nl;
        vector<int> edgePcs;
        if (!doLeft) {
            for (int i : actMov) if (x[i] + dw[i] >= oldL - max(18.0, 0.025 * oldL)) edgePcs.push_back(i);
            for (int i : actMov) { x[i] -= d * 0.5 * (x[i] / max(1.0, oldL)); clampPos(i, x[i], y[i]); }
        } else {
            for (int i : actMov) if (x[i] - dw[i] <= max(18.0, 0.025 * oldL)) edgePcs.push_back(i);
            for (int i : actMov) { x[i] -= d * (1.0 - 0.5 * (x[i] / max(1.0, oldL))); clampPos(i, x[i], y[i]); }
        }
        // Relocate 1-2 protruding edge pieces directly into the sparsest interior bins
        int kRel = min((int)edgePcs.size(), 1 + rng.i(2));
        for (int m = 0; m < kRel; m++) {
            int i = edgePcs[rng.i((int)edgePcs.size())];
            int targetBin = idx[rng.i(min(6, NX_BIN))];
            x[i] = (targetBin + rng.u()) * (L / NX_BIN);
            y[i] = rng.u(dh[i] + EDGE, max(dh[i] + EDGE, W - dh[i] - EDGE));
            if ((*items)[i].flip() && rng.i(2) == 0) r[i] ^= 1;
            clampPos(i, x[i], y[i]);
        }
        if (separate(3, 75, inf) && verify()) {
            if (doLeft) rightPolish();
            leftPolish(1);
            L = extent();
            if (verify() && L < s.L - 1e-4) {
                save(s); TAILOK++;
                return true;
            }
        }
        return false;
    }

    // Fast compatible-size pair-swap polish (e.g. swapping XL/WB at right edge with S/WB in interior)
    bool swapPolish(Sol& s, double minL, int trials = 16) {
        if ((int)actMov.size() < 2) return false;
        bool improved = false;
        for (int tr = 0; tr < trials && !stop(); tr++) {
            load(s);
            // Bias picking one piece near the right edge or random
            int a = actMov[rng.i((int)actMov.size())];
            if (tr < trials / 2) {
                vector<int> rp;
                for (int i : actMov) if (x[i] + dw[i] >= s.L - 0.08 * s.L) rp.push_back(i);
                if (!rp.empty()) a = rp[rng.i((int)rp.size())];
            }
            int b = a;
            for (int g = 0; g < 30; g++) {
                int c = actMov[rng.i((int)actMov.size())];
                if (c != a && t[c] != t[a]) {
                    double ar = S[t[c]].area / max(1.0, S[t[a]].area);
                    if (ar >= 0.55 && ar <= 1.80) { b = c; break; }
                }
            }
            if (b == a) continue;
            swap(x[a], x[b]); swap(y[a], y[b]);
            if ((*items)[a].flip() && rng.i(2) == 0) r[a] ^= 1;
            if ((*items)[b].flip() && rng.i(2) == 0) r[b] ^= 1;
            clampPos(a, x[a], y[a]); clampPos(b, x[b], y[b]);
            L = max(minL, s.L * 0.9985);
            for (int i : actMov) clampPos(i, x[i], y[i]);
            refreshAll();
            float mx = 0; for (float d : D) mx = max(mx, d);
            if ((mx == 0 || (mx < 18.f && relax(180, mx, true))) && verify()) {
                leftPolish(1);
                L = extent();
                if (verify() && L < s.L - 1e-4) {
                    save(s); improved = true; SWAPOK++;
                }
            }
        }
        load(s);
        return improved;
    }

    void initConstructive(int strategy, double targetL) {
        L = min(LMAX, targetL);
        vector<int> ord(actMov);
        vector<double> key(n, 0.0);
        for (int i : ord) {
            double j = 0.88 + 0.24 * rng.u();
            if (strategy == 0) key[i] = S[t[i]].area * j;
            else if (strategy == 1) key[i] = (dw[i] * 2.0 + sqrt(S[t[i]].area)) * j;
            else if (strategy == 2) key[i] = (dh[i] * 2.0 + 0.3 * sqrt(S[t[i]].area)) * j;
            else key[i] = (max(dw[i], dh[i]) * 2.0) * j;
        }
        sort(ord.begin(), ord.end(), [&](int a, int b) { return key[a] > key[b]; });
        for (int i : mov) { fx[i] = 1e9f; fy[i] = 1e9f; }
        for (int i = 0; i < n; i++) if (fixed(i) && act[i]) sync(i);
        resetW();

        double curRight = 0.0;
        for (int i : ord) {
            if (stop()) break;
            double lx = dw[i] + EDGE, hx = max(lx, L - dw[i] - EDGE);
            double ly = dh[i] + EDGE, hy = max(ly, W - dh[i] - EDGE);
            bool flip = (*items)[i].flip();
            int r0 = flip ? int(rng.next() >> 20 & 1) : r[i];
            int nR = flip ? 2 : 1;

            double xStep = max(14.0, min(dw[i] * 0.45, L / 42.0));
            double xLimit = min(hx, max(lx + xStep * 2, curRight + dw[i] * 2.2));
            int nY = (hy - ly) < 1.0 ? 1 : 18;
            bool bottomUp = (rng.next() >> 18) & 1;

            double bestX = lx, bestY = ly; int bestR = r0;
            float bestE = 1e30f; bool foundZero = false;

            for (double px = lx; px <= xLimit + 1e-6 && !foundZero; px += xStep) {
                double cx = min(px, hx);
                for (int yi = 0; yi < nY; yi++) {
                    double frac = nY == 1 ? 0.0 : double(bottomUp ? yi : (nY - 1 - yi)) / (nY - 1);
                    double cy = ly + frac * (hy - ly);
                    for (int rk = 0; rk < nR; rk++) {
                        int rr = (r0 + rk) & 1;
                        if (rr == 1 && !((*items)[i].rots & 2)) continue;
                        if (rr == 0 && !((*items)[i].rots & 1)) continue;
                        float e = eval(i, cx, cy, rr, foundZero ? 1e-6f : bestE);
                        if (e == 0.f) {
                            double lo = max(lx, cx - xStep), hi = cx;
                            if (eval(i, lo, cy, rr, 1e-6f) == 0.f) hi = lo;
                            else {
                                for (int it = 0; it < 7; it++) {
                                    double mid = 0.5 * (lo + hi);
                                    if (eval(i, mid, cy, rr, 1e-6f) == 0.f) hi = mid; else lo = mid;
                                }
                            }
                            if (!foundZero || hi < bestX) {
                                bestX = hi; bestY = cy; bestR = rr; bestE = 0.f; foundZero = true;
                            }
                        } else if (!foundZero && e < bestE) {
                            bestE = e; bestX = cx; bestY = cy; bestR = rr;
                        }
                    }
                }
            }
            if (!foundZero && xLimit < hx) {
                for (double px = xLimit + xStep; px <= hx + 1e-6 && !foundZero; px += xStep * 1.5) {
                    double cx = min(px, hx);
                    for (int yi = 0; yi < 10; yi++) {
                        double cy = ly + double(yi) / 9.0 * (hy - ly);
                        float e = eval(i, cx, cy, r0, bestE);
                        if (e < bestE) { bestE = e; bestX = cx; bestY = cy; bestR = r0; if (e == 0.f) { foundZero = true; break; } }
                    }
                }
            }
            x[i] = bestX; y[i] = bestY; r[i] = (uint8_t)bestR;
            clampPos(i, x[i], y[i]); sync(i);
            curRight = max(curRight, x[i] + dw[i]);
        }
        refreshAll();
    }

    bool injectFillers(const vector<int>& fillers, Sol& inf) {
        computeDensity();
        double bw = L / NX_BIN, bh = W / NY_BIN;
        resetW();
        for (int i : fillers) {
            act[i] = 1;
            double lx = dw[i] + EDGE, hx = max(lx, L - dw[i] - EDGE);
            double ly = dh[i] + EDGE, hy = max(ly, W - dh[i] - EDGE);
            bool flip = (*items)[i].flip();
            Cand best{lx, ly, 1e30f, r[i]};
            int nV = sparseCells.empty() ? 0 : 90;
            for (int k = 0; k < nV && best.e > 0.f; k++) {
                auto [bx, by] = sparseCells[rng.i((int)sparseCells.size())];
                double px = (bx + rng.u()) * bw, py = (by + rng.u()) * bh;
                int rr = flip ? int(rng.next() >> 20 & 1) : r[i];
                clampPos(i, px, py);
                float e = eval(i, px, py, rr, best.e);
                if (e < best.e) best = {px, py, e, rr};
            }
            for (int k = 0; k < 50 && best.e > 0.f; k++) {
                double px = rng.u(lx, hx), py = rng.u(ly, hy);
                int rr = flip ? int(rng.next() >> 20 & 1) : r[i];
                clampPos(i, px, py);
                float e = eval(i, px, py, rr, best.e);
                if (e < best.e) best = {px, py, e, rr};
            }
            if (best.e > 0.f) {
                const Shape& s = S[t[i]];
                descend(i, best, (float)max(s.minDim * 0.25, dw[i] * 0.2), (float)max(s.minDim * 0.25, dh[i] * 0.2), (float)MNS, 2);
            }
            x[i] = best.x; y[i] = best.y; r[i] = (uint8_t)best.r;
            clampPos(i, x[i], y[i]); sync(i);
        }
        activateAll();
        refreshAll();
        if (total() == 0) return verify();
        float mx = 0; for (float d : D) mx = max(mx, d);
        if (mx < 8.f && relax(200, mx, true) && verify()) return true;
        return separate(2, 50, inf) && verify();
    }

    bool separate(int maxStrikes, int maxNoImp, Sol& mn) {
        resetW(); refreshAll(); double cur = total(); save(mn); mn.loss = cur;
        if (cur == 0) return true;
        vector<int> ord(n); int strikes = 0; int passCnt = 0;
        while (strikes < maxStrikes) {
            int noimp = 0; double start = mn.loss;
            while (noimp < maxNoImp) {
                if ((passCnt++ & 3) == 0) computeDensity();
                ord.clear(); for (int i : actMov) if (rowLoss(i) > 0) ord.push_back(i);
                for (size_t k = ord.size(); k > 1; k--) swap(ord[k - 1], ord[rng.i((int)k)]);
                for (int i : ord) { if (stop()) break; if (rowLoss(i) > 0) moveItem(i); }
                cur = total();
                if (cur == 0) return true;
                if (stop()) return false;
                float mx = 0; for (float d : D) mx = max(mx, d);
                if (RLX && mx < 7.f && relax(mx < 1.5f ? 160 : 120, mx, true)) { RELOK++; return true; }
                if (RLX && noimp == 12 && mx < 25.f && softRelax(18)) {
                    cur = total();
                    if (cur == 0) { RELOK++; return true; }
                }
                if (cur < mn.loss) { if (cur < 0.98 * mn.loss) noimp = 0; else noimp++; save(mn); mn.loss = cur; }
                else noimp++;
                updateWeights();
                if (stop()) return false;
            }
            if (mn.loss < 0.98 * start) strikes = 0; else strikes++;
            Sol k = mn; load(k); updateWeights();
        }
        return false;
    }

    void shrinkSmart(double nl) {
        double oldL = L, d = L - nl;
        L = nl;
        int roll = rng.i(100);
        if (roll < 35) {
            computeDensity();
            int idx[NX_BIN]; iota(idx, idx + NX_BIN, 0);
            sort(idx, idx + NX_BIN, [&](int a, int b) { return xFill[a] < xFill[b]; });
            int pick = idx[rng.i(min(6, NX_BIN))];
            double sp = (pick + rng.u()) * (oldL / NX_BIN);
            for (int i : actMov) { if (x[i] > sp) x[i] -= d; clampPos(i, x[i], y[i]); }
        } else if (roll < 60) {
            computeDensity();
            double cum[NX_BIN + 1]; cum[0] = 0;
            for (int b = 0; b < NX_BIN; b++) cum[b + 1] = cum[b] + max(0.05, 1.0 - (double)xFill[b]);
            double totV = max(1e-6, cum[NX_BIN]);
            for (int i : actMov) {
                double fxPos = clamp(x[i] / max(1.0, oldL) * NX_BIN, 0.0, (double)NX_BIN);
                int b = min(NX_BIN - 1, (int)fxPos);
                double frac = (cum[b] + (fxPos - b) * (cum[b + 1] - cum[b])) / totV;
                x[i] -= d * frac; clampPos(i, x[i], y[i]);
            }
        } else if (roll < 80) {
            double sp = rng.u(oldL * 0.72, oldL * 0.96);
            for (int i : actMov) { if (x[i] > sp) x[i] -= d; clampPos(i, x[i], y[i]); }
        } else {
            double sp = rng.u(0, oldL);
            for (int i : actMov) { if (x[i] > sp) x[i] -= d; clampPos(i, x[i], y[i]); }
        }
    }

    void disruptSmart() {
        int nm = (int)actMov.size(); if (nm < 2) return;
        int roll = rng.i(100);
        if (roll < 35) {
            vector<int> id(actMov);
            sort(id.begin(), id.end(), [&](int a, int b) { return S[t[a]].area > S[t[b]].area; });
            double tot = 0, c = 0; for (int i : actMov) tot += S[t[i]].area;
            int k = 0; while (k < nm && c < 0.7 * tot) c += S[t[id[k++]]].area;
            k = max(k, 2);
            int a = id[rng.i(k)], b = a;
            for (int g = 0; g < 50; g++) { b = id[rng.i(k)]; if (b != a && (t[a] != t[b] || r[a] != r[b])) break; }
            if (a == b) return;
            double dx = x[b] - x[a], dy = y[b] - y[a];
            for (int j : actMov) {
                if (j == a || j == b || S[t[j]].area > 0.5 * min(S[t[a]].area, S[t[b]].area)) continue;
                bool ia = fabs(x[j] - x[a]) < hw[a] * 0.9f && fabs(y[j] - y[a]) < hh[a] * 0.9f;
                bool ib = fabs(x[j] - x[b]) < hw[b] * 0.9f && fabs(y[j] - y[b]) < hh[b] * 0.9f;
                if (ia && !ib) x[j] += dx, y[j] += dy; else if (ib && !ia) x[j] -= dx, y[j] -= dy;
                clampPos(j, x[j], y[j]);
            }
            swap(x[a], x[b]); swap(y[a], y[b]);
            if ((*items)[a].flip() && rng.i(2) == 0) r[a] ^= 1;
            if ((*items)[b].flip() && rng.i(2) == 0) r[b] ^= 1;
            clampPos(a, x[a], y[a]); clampPos(b, x[b], y[b]);
        } else if (roll < 55) {
            computeDensity();
            vector<int> rightPcs;
            for (int i : actMov) if (x[i] + dw[i] >= L - max(25.0, 0.04 * L)) rightPcs.push_back(i);
            if (rightPcs.empty()) return;
            int idx[NX_BIN]; iota(idx, idx + NX_BIN, 0);
            sort(idx, idx + NX_BIN, [&](int a, int b) { return xFill[a] < xFill[b]; });
            int kMove = min((int)rightPcs.size(), 1 + rng.i(2));
            for (int m = 0; m < kMove; m++) {
                int i = rightPcs[rng.i((int)rightPcs.size())];
                int targetBin = idx[rng.i(min(5, NX_BIN))];
                x[i] = (targetBin + rng.u()) * (L / NX_BIN);
                y[i] = rng.u(dh[i] + EDGE, max(dh[i] + EDGE, W - dh[i] - EDGE));
                if ((*items)[i].flip() && rng.i(2) == 0) r[i] ^= 1;
                clampPos(i, x[i], y[i]);
            }
        } else if (roll < 75) {
            computeDensity();
            int idx[NX_BIN]; iota(idx, idx + NX_BIN, 0);
            sort(idx, idx + NX_BIN, [&](int a, int b) { return xFill[a] < xFill[b]; });
            int pick = idx[rng.i(min(8, NX_BIN))];
            double cx = (pick + 0.5) * (L / NX_BIN), band = L * 0.14;
            vector<int> grp;
            for (int i : actMov) if (fabs(x[i] - cx) <= band) grp.push_back(i);
            if (grp.size() < 2) return;
            for (size_t k = grp.size(); k > 1; k--) swap(grp[k - 1], grp[rng.i((int)k)]);
            double curY = EDGE;
            for (int i : grp) {
                if ((*items)[i].flip() && rng.i(2) == 0) r[i] ^= 1;
                y[i] = curY + dh[i];
                curY += 2.0 * dh[i] * 0.82;
                if (curY > W) curY = rng.u(EDGE, max(EDGE, W - 2.0 * dh[i]));
                x[i] += rng.gauss() * min(40.0, dw[i] * 0.3);
                clampPos(i, x[i], y[i]);
            }
        } else if (roll < 90 && !hasFixed) {
            double cut = rng.u(L * 0.25, L * 0.75);
            double maxL = 0, minR = L;
            for (int i : actMov) {
                if (x[i] < cut) maxL = max(maxL, x[i] + dw[i]);
                else minR = min(minR, x[i] - dw[i]);
            }
            double shiftL = max(0.0, L - EDGE - maxL);
            double shiftR = max(0.0, minR - EDGE);
            for (int i : actMov) {
                if (x[i] < cut) x[i] += shiftL;
                else x[i] -= shiftR;
                clampPos(i, x[i], y[i]);
            }
        } else {
            int hot = actMov[0]; float bestL = -1.f;
            for (int i : actMov) if (rowL[i] > bestL) { bestL = rowL[i]; hot = i; }
            vector<pair<double, int>> near;
            for (int i : actMov) {
                double d2 = (x[i] - x[hot]) * (x[i] - x[hot]) + (y[i] - y[hot]) * (y[i] - y[hot]);
                near.push_back({d2, i});
            }
            sort(near.begin(), near.end());
            int cnt = min((int)near.size(), 3 + rng.i(4));
            for (int k = 0; k < cnt; k++) {
                int i = near[k].second;
                x[i] += rng.gauss() * max(25.0, dw[i] * 0.35);
                y[i] += rng.gauss() * max(25.0, dh[i] * 0.35);
                if ((*items)[i].flip() && rng.i(2) == 0) r[i] ^= 1;
                clampPos(i, x[i], y[i]);
            }
        }
    }
    ~Layout() { EV += evals; }
    double extent() const { double m = 0; for (int i = 0; i < n; i++) if (act[i]) m = max(m, x[i] + dw[i]); return m + EDGE; }
};

struct Marker {
    int id; double weight, budget; vector<Item> items; double area = 0, minL = 0;
    vector<int> fillers, fillersDeep;
    vector<uint8_t> skelMask, skelMaskDeep;
    double skelArea = 0, skelAreaDeep = 0;
    mutex mu; Sol best; int G = 0; vector<Sol> grp;
    bool firstOnly = false; atomic<bool> found{false};
    void offer(const Sol& s) { lock_guard<mutex> g(mu); if (s.L < best.L) best = s; found = true; }

    // Geometry-safe filler classifier: ONLY truly compact small pieces (NEVER long/tall bars like WB/LN/PS/PASS!)
    void buildMask(double maxFrac, double maxRatio, double maxDimCap, vector<int>& outF, vector<uint8_t>& outM, double& outA) {
        int n = (int)items.size();
        outM.assign(n, 1); outF.clear(); outA = area;
        vector<int> mov; double maxA = 0;
        for (int i = 0; i < n; i++) {
            maxA = max(maxA, S[items[i].type].area);
            if (!items[i].fixed) mov.push_back(i);
        }
        sort(mov.begin(), mov.end(), [&](int a, int b) { return S[items[a].type].area < S[items[b].type].area; });
        double fArea = 0;
        int maxFill = max(0, (int)mov.size() - max(10, n / 3));
        for (int i : mov) {
            const Shape& sh = S[items[i].type];
            double a = sh.area;
            double maxDim = 2.0 * max(sh.hw, sh.hh);
            if ((int)outF.size() >= maxFill) break;
            if (maxDim > maxDimCap) continue;       // CRITICAL: never treat long bars/strips as fillers!
            if (a > maxRatio * maxA) break;
            if (fArea + a > maxFrac * area) break;
            outF.push_back(i);
            outM[i] = 0;
            fArea += a;
        }
        reverse(outF.begin(), outF.end());
        outA = area - fArea;
        if (outF.size() < 5 || outF.size() * 6 < (size_t)n) {
            outF.clear();
            fill(outM.begin(), outM.end(), 1);
            outA = area;
        }
    }
    void initSkeleton() {
        // Light fillers: truly compact tiny pieces (<= 5.5% area, <= 16% W) -> high injection success rate
        buildMask(0.055, 0.12, 0.16 * W, fillers, skelMask, skelArea);
        // Deep fillers: slightly larger compact pieces (<= 11.5% area, <= 22% W)
        buildMask(0.115, 0.20, 0.22 * W, fillersDeep, skelMaskDeep, skelAreaDeep);
    }
};

static void exploreSkeleton(Marker& M, int g, int tid, uint64_t seed, double deadline, Sol& out) {
    bool useDeep = (g == 3 && !M.fillersDeep.empty() && M.fillersDeep.size() > M.fillers.size());
    const auto& fl = useDeep ? M.fillersDeep : M.fillers;
    const auto& sm = useDeep ? M.skelMaskDeep : M.skelMask;
    double sArea = useDeep ? M.skelAreaDeep : M.skelArea;
    auto publish = [&](const Sol& s) { M.offer(s); lock_guard<mutex> k(M.mu); if (s.L < M.grp[g].L) M.grp[g] = s; };
    Layout l(M.items, seed); l.deadline = deadline;
    for (int i : l.mov) if (M.items[i].flip()) l.r[i] = uint8_t(l.rng.next() >> 20 & 1);
    double skelDeadline = now() + (deadline - now()) * 0.56;
    l.deadline = skelDeadline;
    l.setActiveMask(sm);

    Sol skelBest, inf;
    double skelMinL = max(M.minL, M.area / W * 1.03);
    double dens = 0.80;
    for (int fails = 0; !l.stop(); fails++) {
        l.L = min(LMAX, max(skelMinL, sArea / W / dens));
        bool capped = l.L >= LMAX;
        if (fails == 0 && !capped && (tid & 1) == 0) {
            l.initConstructive((g + tid) % 4, min(LMAX, max(skelMinL, sArea / W / 0.65)));
            l.leftPolish(2);
            l.L = l.extent();
            if (l.total() == 0) break;
            if (l.separate(2, 45, inf)) break;
        } else {
            for (int i : l.actMov) { l.x[i] = l.rng.u(0, l.L); l.y[i] = l.rng.u(0, W); l.clampPos(i, l.x[i], l.y[i]); }
            if (l.separate(3, 55, inf)) break;
        }
        if (!capped) dens *= 0.93;
    }
    if (l.total() > 0) return;
    l.leftPolish(1);
    l.L = max(skelMinL, l.extent());
    l.save(skelBest);

    double step = 0.015;
    vector<Sol> pool;
    int skelImps = 0;
    double bestFullL = 1e18;
    while (!l.stop()) {
        double nl = max(skelMinL, skelBest.L * (1.0 - step));
        if (nl >= skelBest.L - 1e-3) break;
        l.shrinkSmart(nl); pool.clear();
        while (!l.stop()) {
            if (l.separate(2, 55, inf)) {
                l.leftPolish(1);
                l.L = max(skelMinL, l.extent());
                if (l.L < skelBest.L - 1e-3) {
                    l.save(skelBest);
                    skelImps++;
                    if (skelBest.L < M.area / W / 0.855 && (skelImps % 2 == 0 || skelBest.L < bestFullL)) {
                        Sol backup = skelBest;
                        double prevDL = l.deadline;
                        l.deadline = min(deadline, now() + 2.0);
                        bool okInj = l.injectFillers(fl, inf);
                        if (!okInj && !l.stop()) {
                            l.setActiveMask(sm); l.load(backup);
                            l.L = min(LMAX, backup.L * 1.004);
                            okInj = l.injectFillers(fl, inf);
                        }
                        if (okInj) {
                            l.leftPolish(1);
                            l.L = l.extent();
                            if (l.verify() && l.L < bestFullL) {
                                l.save(out); bestFullL = out.L; SKELOK++;
                                l.gravityCompact(out, M.minL, 3);
                                publish(out);
                            }
                        }
                        l.deadline = prevDL;
                        l.setActiveMask(sm);
                        l.load(backup);
                    }
                }
                step = min(0.015, step * 1.15);
                break;
            }
            if (l.stop()) break;
            if (step > 0.0015) {
                step *= 0.5; l.load(skelBest); l.shrinkSmart(max(skelMinL, skelBest.L * (1.0 - step)));
                pool.clear(); continue;
            }
            pool.push_back(inf);
            sort(pool.begin(), pool.end(), [](const Sol& a, const Sol& b) { return a.loss < b.loss; });
            if (pool.size() > 10) pool.pop_back();
            double gg = min(0.999, fabs(l.rng.gauss()) * 0.25);
            l.load(pool[int(gg * pool.size())]);
            l.disruptSmart();
        }
    }

    l.deadline = deadline;
    if (out.L >= 1e17) {
        for (double expand : {1.0, 1.006, 1.015, 1.03, 1.06}) {
            if (l.stop()) break;
            l.setActiveMask(sm);
            l.load(skelBest);
            l.L = min(LMAX, skelBest.L * expand);
            if (l.injectFillers(fl, inf)) {
                l.leftPolish(1); l.L = l.extent();
                if (l.verify()) { l.save(out); l.gravityCompact(out, M.minL, 4); publish(out); break; }
            }
        }
    }
    if (out.L >= 1e17) return;
    l.activateAll();
    l.load(out);
    step = 0.002;
    while (!l.stop()) {
        double nl = max(M.minL, out.L * (1.0 - step));
        if (nl >= out.L - 1e-3) break;
        l.shrinkSmart(nl); pool.clear();
        int pf = 0;
        while (!l.stop()) {
            if (l.separate(STR, NOIMP, inf) && l.verify()) {
                l.leftPolish(1); l.L = l.extent();
                if (l.verify() && l.L < out.L) {
                    l.save(out); l.gravityCompact(out, M.minL, 3); publish(out);
                }
                step = min(0.006, step * 1.15);
                break;
            }
            if (l.stop()) break;
            pf++;
            if (step > 0.0008 && pf >= 2) {
                step = max(0.0005, step * 0.55); l.load(out);
                l.shrinkSmart(max(M.minL, out.L * (1.0 - step))); pool.clear(); pf = 0; continue;
            }
            { lock_guard<mutex> k(M.mu); if (M.grp[g].L < out.L * (1.0 - ADOPT)) { out = M.grp[g]; l.load(out); break; } }
            pool.push_back(inf);
            sort(pool.begin(), pool.end(), [](const Sol& a, const Sol& b) { return a.loss < b.loss; });
            if (pool.size() > 12) pool.pop_back();
            double gg = min(0.999, fabs(l.rng.gauss()) * 0.25);
            l.load(pool[int(gg * pool.size())]);
            l.disruptSmart();
        }
    }
}

static void explore(Marker& M, int g, int tid, uint64_t seed, double deadline, Sol& out) {
    bool resume;
    { lock_guard<mutex> k(M.mu); resume = M.grp[g].L < 1e17; if (resume) out = M.grp[g]; }
    // Fresh islands g=2,3 use Geometry-Safe Hierarchical Skeleton-First when compact fillers exist
    if (!resume && !M.firstOnly && !M.fillers.empty() && (g == 2 || g == 3) && M.minL <= LMAX) {
        exploreSkeleton(M, g, tid, seed, deadline, out);
        return;
    }
    auto publish = [&](const Sol& s) { M.offer(s); lock_guard<mutex> k(M.mu); if (s.L < M.grp[g].L) M.grp[g] = s; };
    Layout l(M.items, seed); l.deadline = deadline; if (M.firstOnly) l.halt = &M.found;
    for (int i : l.mov) if (M.items[i].flip()) l.r[i] = uint8_t(l.rng.next() >> 20 & 1);
    double dens = 0.82; Sol inf;
    if (resume) l.load(out);
    if (!resume && M.minL > LMAX) return;
    auto scatter = [&] { for (int i : l.mov) { l.x[i] = l.rng.u(0, l.L); l.y[i] = l.rng.u(0, W); l.clampPos(i, l.x[i], l.y[i]); } };
    bool useConstructive = !M.firstOnly && (g == 0 || (tid % 3 == 0));
    int looseTries = 0;
    bool initOk = resume;
    for (int fails = 0; !resume; fails++) {
        l.L = min(LMAX, max(M.minL, M.area / W / dens));
        bool capped = l.L >= LMAX;
        if (fails == 0 && useConstructive && !capped) {
            l.initConstructive((g + tid) % 4, min(LMAX, max(M.minL, M.area / W / 0.65)));
            l.leftPolish(2);
            l.L = l.extent();
            if (l.total() == 0 && l.verify()) { initOk = true; break; }
            if (l.separate(2, 45, inf) && l.verify()) { initOk = true; break; }
        } else {
            if (capped && fails % 4) { l.load(inf); l.disruptSmart(); } else scatter();
            if (l.separate(M.firstOnly && !capped ? 1 : 3, M.firstOnly && !capped ? 25 : 60, inf) && l.verify()) { initOk = true; break; }
        }
        if (!capped) dens *= M.firstOnly ? 0.9 : 0.94;
        if (l.stop()) {
            if (M.best.L < 1e17 || capped || LMAX < 1e17 || dens < 0.05 || M.firstOnly || looseTries++ >= 2 || now() >= HARD_DEADLINE - 0.5) break;
            dens *= 0.65; l.deadline = min(HARD_DEADLINE - 0.25, now() + 0.25);
        }
    }
    l.deadline = min(deadline, HARD_DEADLINE);
    if (!resume) {
        if (!initOk) {
            if (!M.firstOnly && M.best.L >= 1e17 && l.placeSequentialSafe()) {
                l.leftPolish(1);
                l.L = l.extent();
                if (l.verify()) { l.save(out); publish(out); } else return;
            } else return;
        } else {
            Sol validInit; l.save(validInit);
            l.leftPolish(1);
            l.L = l.extent();
            if (l.verify()) { l.save(out); publish(out); }
            else { l.load(validInit); l.L = l.extent(); if (l.verify()) { l.save(out); publish(out); } else return; }
        }
    }
    double step = resume ? STEP : 0.01;
    vector<Sol> pool;
    while (!l.stop()) {
        double nl = max(M.minL, out.L * (1.0 - step));
        if (nl >= out.L - 1e-3) break;
        l.shrinkSmart(nl); pool.clear();
        int poolFails = 0;
        while (!l.stop()) {
            if (l.separate(STR, step > 0.004 ? 55 : NOIMP, inf) && l.verify()) {
                l.leftPolish(1);
                l.L = l.extent();
                if (l.verify() && l.L < out.L) {
                    l.save(out);
                    if (!M.firstOnly && step <= 0.003) l.gravityCompact(out, M.minL, 3);
                    publish(out);
                }
                step = min(0.01, step * 1.15);
                break;
            }
            if (l.stop()) break;
            poolFails++;
            if (step > STEP * 1.8) {
                step *= 0.5;
                l.load(out);
                nl = max(M.minL, out.L * (1.0 - step));
                l.shrinkSmart(nl);
                pool.clear(); poolFails = 0;
                continue;
            }
            if (step > 0.0005 && poolFails >= 8) {
                step = 0.00045;
                l.load(out);
                nl = max(M.minL, out.L * (1.0 - step));
                l.shrinkSmart(nl);
                pool.clear(); poolFails = 0;
                continue;
            }
            { lock_guard<mutex> k(M.mu); if (M.grp[g].L < out.L * (1.0 - ADOPT)) { out = M.grp[g]; l.load(out); break; } }
            pool.push_back(inf);
            sort(pool.begin(), pool.end(), [](const Sol& a, const Sol& b) { return a.loss < b.loss; });
            if (pool.size() > 12) pool.pop_back();
            double gg = min(0.999, fabs(l.rng.gauss()) * 0.25);
            l.load(pool[int(gg * pool.size())]);
            for (int k = 0; k < (int)DIS; k++) l.disruptSmart();
        }
    }
}

static void compress(Marker& M, int tid, uint64_t seed, double t0, double deadline, Sol s, bool share) {
    Layout l(M.items, seed); l.deadline = deadline; Sol inf; int fails = 0;
    l.load(s);
    // Initial gravity + bidirectional polish pass (proven high hit rate!)
    if (tid % 4 == 0) {
        if (l.gravityCompact(s, M.minL, 12)) M.offer(s);
    }
    // 2 high-yield roles (reclaims 100% of previously wasted threads!):
    //  role 0 (70%): Precision Adaptive Compress + Mass-Weighted XPBD + Bidirectional Polish + Gravity
    //  role 1 (30%): Pool-Backed Guided Macro-Ratchet (chains disruptions across a persistent pool at nl!)
    bool macroPoolWorker = (tid % 10 >= 7);

    if (macroPoolWorker) {
        double step = 0.0022;
        vector<Sol> pool;
        while (!l.stop()) {
            if (share) { lock_guard<mutex> g(M.mu); if (M.best.L < s.L * (1.0 - 0.0002)) s = M.best; }
            double nl = max(M.minL, s.L * (1.0 - step));
            if (nl >= s.L - 1e-4) break;
            l.load(s); l.shrinkSmart(nl);
            pool.clear();
            bool hit = false;
            for (int tries = 0; tries < 8 && !l.stop(); tries++) {
                if (l.separate(3, 75, inf) && l.verify()) {
                    if (l.rng.i(3) == 0) l.rightPolish();
                    l.leftPolish(1);
                    l.L = l.extent();
                    if (l.verify() && l.L < s.L) {
                        l.save(s);
                        l.gravityCompact(s, M.minL, 4);
                        M.offer(s);
                        hit = true;
                        break;
                    }
                }
                if (l.stop()) break;
                if (share) { lock_guard<mutex> g(M.mu); if (M.best.L < s.L * (1.0 - 0.0003)) { s = M.best; break; } }
                pool.push_back(inf);
                sort(pool.begin(), pool.end(), [](const Sol& a, const Sol& b) { return a.loss < b.loss; });
                if (pool.size() > 8) pool.pop_back();
                double gg = min(0.999, fabs(l.rng.gauss()) * 0.25);
                l.load(pool[int(gg * pool.size())]);
                l.disruptSmart();
            }
            if (hit) step = min(0.0035, step * 1.2);
            else step = max(0.00035, step * 0.65);
        }
        return;
    }

    double step = 0.0012;
    while (!l.stop()) {
        double f = (now() - t0) / max(1e-9, deadline - t0);
        if (share) { lock_guard<mutex> g(M.mu); if (M.best.L < s.L * (1.0 - 0.00015)) s = M.best, fails = 0; }
        double minStep = 0.000015;
        double capStep = 0.0014 * pow(0.04, f);
        step = clamp(step, minStep, max(minStep, capStep * 2.2));
        double nl = max(M.minL, s.L * (1.0 - step));
        if (nl >= s.L - 1e-4) break;
        l.load(s);
        l.shrinkSmart(nl); l.refreshAll();
        float mx = 0; for (float d : l.D) mx = max(mx, d);
        bool ok = l.relax(450, max(mx, 1.5f), true) && l.verify();
        if (!ok) {
            l.load(s); l.shrinkSmart(nl);
            if (fails > 3 && l.rng.i(2) == 0) l.disruptSmart();
            ok = l.separate(3, 70, inf) && l.verify();
        }
        if (ok) {
            if (l.rng.i(3) == 0) l.rightPolish();
            l.leftPolish(1);
            l.L = l.extent();
            if (l.verify() && l.L < s.L) {
                l.save(s);
                l.gravityCompact(s, M.minL, 4);
                M.offer(s);
            }
            fails = 0;
            step = min(0.0018, step * 1.25);
        } else {
            fails++;
            if (fails >= 2) step = max(minStep, step * 0.65);
            if (fails >= 7) { fails = 0; step = max(minStep, capStep); }
        }
    }
}

template <class Fn> static void par(int th, Fn fn) {
    vector<thread> v; for (int i = 0; i < th; i++) v.emplace_back([=] { fn(i); });
    for (auto& t : v) t.join();
}

int main() {
    istream& in = cin; string mode; int threads; uint64_t seed; double exploreFrac, simp, table;
    in >> W >> mode >> threads >> seed >> exploreFrac >> simp >> table >> NT;
    if (table > 0) LMAX = table + EDGE;
    for (int i = 0; i < 65536; i++) COS[i] = (float)cos((i + .5) * 6.283185307179586 / 65536), SIN[i] = (float)sin((i + .5) * 6.283185307179586 / 65536);
    S.resize(NT);
    int sIdx = 0;
    for (auto& s : S) {
        int n; in >> n; Poly v(n); double x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
        for (auto& p : v) { in >> p.x >> p.y; x0 = min(x0, p.x); x1 = max(x1, p.x); y0 = min(y0, p.y); y1 = max(y1, p.y); }
        s.cx = (x0 + x1) / 2; s.cy = (y0 + y1) / 2;
        for (auto& p : v) p.x -= s.cx, p.y -= s.cy;
        s.area = fabs(sarea(v)); if (sarea(v) < 0) reverse(v.begin(), v.end());
        if (v.size() <= 300 && !isSimple(v)) fprintf(stderr, "WARN self_intersecting_piece %d\n", sIdx);
        s.v = simplifyOut(v, simp); s.hw = 0; s.hh = 0;
        for (auto& p : s.v) s.hw = max(s.hw, fabs(p.x)), s.hh = max(s.hh, fabs(p.y));
        s.minDim = 2 * min(s.hw, s.hh); s.parts = convexParts(s.v);
        double a = 0; for (auto& p : s.parts) a += sarea(p);
        if (fabs(a - sarea(s.v)) > 1e-3 * s.area) fprintf(stderr, "WARN decomposition area mismatch %f vs %f\n", a, sarea(s.v));
        for (auto p : s.parts) { for (auto& c : p) c.x = -c.x, c.y = -c.y; s.neg.push_back(p); }
        sIdx++;
    }
    F.resize(size_t(NT) * (NT + 1)); vector<array<int, 3>> jobs;
    for (int b = 0; b < NT; b++) for (int a = 0; a <= b; a++)
        for (int r = 0; r < 2; r++) if (r == 0 || mode != "all_one_way") jobs.push_back({a, b, r});
    if (!getenv("HC")) {
        if (jobs.size() > 4500) { H = 16.f; HI = 1.f / H; }
        else if (jobs.size() > 1800) { H = 12.f; HI = 1.f / H; }
    }
    atomic<int> nj{0};
    par(threads, [&](int) { for (int j; !hardStopped() && (j = nj++) < (int)jobs.size();) buildField(S[jobs[j][0]], S[jobs[j][1]], jobs[j][2], F[fid(jobs[j][0], jobs[j][1], jobs[j][2])]); });
    if (hardStopped()) {
        fprintf(stderr, "TIMEOUT_NFP after %.2fs (%d/%zu fields)\n", now(), nj.load(), jobs.size());
        printf("TIMEOUT_NFP\n"); fflush(stdout);
        return 0;
    }
    size_t mem = 0; for (auto& f : F) mem += f.cell.size() * 4 + f.pool.size() * 4;
    size_t vs = 0, ps = 0; for (auto& s : S) vs += s.v.size(), ps += s.parts.size();
    fprintf(stderr, "nfp %.2fs, %zu fields, %.0f MB, avg verts %.1f parts %.1f\n", now(), jobs.size(), mem / 1e6, double(vs) / NT, double(ps) / NT);

    printf("READY\n"); fflush(stdout);
    map<int, Marker> ms;
    struct Plan { vector<pair<int, int>> mk; double fabric = 0; }; vector<Plan> plans;
    auto run = [&](Marker& M, double sec, bool final) {
        sec = max(0.0, min(sec, HARD_DEADLINE - now()));
        if (sec <= 0.01 || hardStopped()) return;
        double t0 = now(), tE = min(HARD_DEADLINE, t0 + sec * (final ? exploreFrac : 1));
        int Gmax = max(1, min(5, threads / 4));
        if (!M.G) { M.G = Gmax; M.grp.assign(Gmax, Sol()); if (M.best.L < 1e17) M.grp[0] = M.best; }
        int chunks = final ? max(1, min(5, int((tE - t0) / 13))) : 1;
        for (int c = 0; c < chunks && now() < tE && !hardStopped(); c++) {
            double cE = min(HARD_DEADLINE, c == chunks - 1 ? tE : now() + (tE - now()) / (chunks - c));
            vector<Sol> res(threads), before = M.grp;
            par(threads, [&](int i) { explore(M, i % M.G, i, seed * 1000003 + M.id * 1009 + i + int(now() * 1000) * 7ull, cE, res[i]); });
            if (!final || c >= chunks - 1) continue;
            // Elite-preserving + Converging-Island schedule:
            // Early chunks explore widely across 5 islands; late chunks funnel 16 threads onto M.best + macro-disrupted M.best!
            int bestG = 0;
            for (int g = 1; g < M.G; g++) if (M.grp[g].L < M.grp[bestG].L) bestG = g;
            bool late = (c >= chunks - 2) && (M.best.L < 1e17);
            for (int g = 0; g < M.G; g++) {
                if (g == bestG) { if (M.best.L < M.grp[g].L) M.grp[g] = M.best; continue; }
                if (late) {
                    // Funnel stale/lagging islands onto M.best (keep last island as wild explorer)
                    if (g != M.G - 1 && M.grp[g].L > M.best.L * 1.003) M.grp[g] = M.best;
                    else if (g == M.G - 1 && before[g].L < 1e17 && M.grp[g].L > before[g].L * (1.0 - 2e-4)) M.grp[g] = Sol();
                } else if (before[g].L < 1e17 && M.grp[g].L > before[g].L * (1.0 - 2e-4)) {
                    if (g == 1 && M.best.L < 1e17) M.grp[g] = M.best;
                    else M.grp[g] = Sol();
                }
            }
        }
        if (final && !hardStopped()) {
            double t1 = now(), tC = min(HARD_DEADLINE, t0 + sec);
            if (tC > t1 && M.best.L < 1e17) par(threads, [&](int i) { compress(M, i, seed * 104729 + M.id * 37 + i, t1, tC, M.best, true); });
        }
        fprintf(stderr, "  marker %d n=%zu (fill=%zu/%zu) +%.1fs -> %.3f%%\n", M.id, M.items.size(), M.fillers.size(), M.fillersDeep.size(), now() - t0, M.area / W / M.best.L * 100);
    };
    vector<int> alive;
    auto round = [&](double sec, int rIdx, bool final) {
        double sizeBonus = (rIdx == 0) ? 1.4e-4 : (rIdx == 1) ? 0.5e-4 : 0.0;
        auto score = [&](const Plan& p) {
            double f = 0, ar = 0;
            for (auto [m, c] : p.mk) ar += ms[m].area * c;
            for (auto [m, c] : p.mk) f += 1 / ar * ms[m].best.L * c * (1.0 - sizeBonus * min<double>(160, (double)ms[m].items.size()));
            return f;
        };
        map<int, double> need;
        for (int i : alive) {
            double tot = 0, sq = 0; for (auto [m, c] : plans[i].mk) tot += ms[m].area * c, sq += sqrt(ms[m].area * c);
            for (auto [m, c] : plans[i].mk) {
                double w = 0.8 * ms[m].area * c / tot + 0.2 * sqrt(ms[m].area * c) / sq;
                // In early rounds, give larger markers fair convergence time (~sqrt(n))
                if (!final) w *= sqrt(max(20.0, (double)ms[m].items.size()) / 40.0);
                need[m] = max(need[m], w);
            }
        }
        double sum = 0; for (auto& kv : need) sum += kv.second;
        for (auto& kv : need) run(ms[kv.first], sec * kv.second / sum, final);
        for (auto& p : plans) { p.fabric = 0; for (auto [m, c] : p.mk) p.fabric += ms[m].best.L * c; }
        sort(alive.begin(), alive.end(), [&](int a, int b) { return score(plans[a]) < score(plans[b]); });
        for (int i : alive) fprintf(stderr, " plan %d: %.3f m\n", i, plans[i].fabric / 1000);
    };
    auto race = [&](double total) {
        int np = (int)plans.size(); double start = now(); alive.resize(np); iota(alive.begin(), alive.end(), 0);
        double shares[3] = {0.20, 0.18, 0.62};
        if (np <= 2) shares[0] = 0, shares[1] = np == 2 ? 0.25 : 0, shares[2] = np == 2 ? 0.75 : 1;
        for (int k = 0; k < 3; k++) {
            if (shares[k] <= 0) continue;
            fprintf(stderr, "round %d (%zu plans)\n", k + 1, alive.size());
            round(k == 2 ? max(0.05, total - (now() - start)) : total * shares[k], k, k == 2);
            if (k == 0) alive.resize(max<size_t>(2, min<size_t>(3, alive.size())));
            if (k == 1) alive.resize(1);
        }
    };
    for (string cmd; in >> cmd && cmd != "QUIT";) {
        if (cmd == "MARK") {
            int id, k; in >> id >> k; Marker& M = ms[id]; M.id = id; M.items.resize(k); double wide = 0, lock = 0;
            for (auto& i : M.items) {
                int fx; in >> i.type >> i.set >> i.rots >> fx; const Shape& s = S[i.type];
                if (fx) {
                    int r; double tx, ty; in >> r >> tx >> ty; i.fixed = true; i.rots = r ? 2 : 1;
                    i.fx = r ? tx - s.cx : tx + s.cx; i.fy = r ? ty - s.cy : ty + s.cy; lock = max(lock, i.fx + s.hw + EDGE);
                }
                M.area += S[i.type].area; wide = max(wide, 2 * S[i.type].hw);
                if (2 * S[i.type].hh > W + 1e-6) wide = 1e17;
            }
            M.minL = max(M.area / W, wide + 0.01);
            if (wide + EDGE <= LMAX) M.minL = min(M.minL, max(M.area / W, LMAX));
            M.minL = max(M.minL, lock);
            M.initSkeleton();
        } else if (cmd == "INIT") {
            int id; in >> id; Marker& M = ms[id]; Layout l(M.items, seed); Sol s0;
            for (size_t i = 0; i < M.items.size(); i++) {
                int r; double tx, ty; in >> r >> tx >> ty; const Shape& s = S[M.items[i].type];
                if (!M.items[i].fixed) l.r[i] = (uint8_t)r, l.x[i] = r ? tx - s.cx : tx + s.cx, l.y[i] = r ? ty - s.cy : ty + s.cy;
            }
            l.L = l.extent(); l.refreshAll();
            if (l.L <= LMAX && l.verify()) { l.save(s0); M.offer(s0); }
            printf("%d %.6f\n", id, M.best.L < 1e17 ? M.best.L - EDGE : -1.0);
        } else if (cmd == "NEST") {
            double sec; int k; in >> sec >> k; vector<int> ids(k); for (int& i : ids) in >> i;
            sec = max(0.0, min(sec, HARD_DEADLINE - now()));
            for (int i : ids) if (!hardStopped()) run(ms[i], sec / max(1, k), false);
            for (int i : ids) printf("%d %.6f\n", i, ms[i].best.L < 1e17 ? ms[i].best.L - EDGE : -1.0);
        } else if (cmd == "FEAS") {
            double sec; int k; in >> sec >> k; vector<int> ids(k); for (int& i : ids) in >> i;
            double end = min(HARD_DEADLINE, now() + sec);
            vector<double> used(k, 0);
            for (int pass = 0; pass < 2 && !hardStopped(); pass++) {
                vector<int> open; for (int q = 0; q < k; q++) if (ms[ids[q]].best.L >= 1e17 && ms[ids[q]].minL <= LMAX) open.push_back(q);
                for (size_t o = 0; o < open.size() && !hardStopped() && (pass == 0 || now() < end); o++) {
                    Marker& M = ms[ids[open[o]]]; double t0 = now();
                    if (t0 >= end && pass == 0 && t0 >= HARD_DEADLINE - 0.1) break;
                    M.grp.assign(1, Sol()); M.firstOnly = true; M.found = false;
                    double dl = min(HARD_DEADLINE, t0 + max(0.04, end - t0) / double(open.size() - o)); vector<Sol> res(threads);
                    par(threads, [&](int i) { explore(M, 0, i, seed * 7717 + M.id * 1013 + i + int(now() * 1000) * 7ull, dl, res[i]); });
                    M.firstOnly = false; M.G = 0;
                    used[open[o]] += now() - t0;
                }
            }
            for (int q = 0; q < k; q++) printf("%d %.6f %.4f\n", ids[q], ms[ids[q]].best.L < 1e17 ? ms[ids[q]].best.L - EDGE : -1.0, used[q]);
        } else if (cmd == "RACE") {
            double sec; int np; in >> sec >> np; plans.assign(np, Plan());
            for (auto& p : plans) { int k; in >> k; p.mk.resize(k); for (auto& [m, c] : p.mk) in >> m >> c; }
            sec = max(0.0, min(sec, HARD_DEADLINE - now()));
            if (sec > 0.02 && !hardStopped()) race(sec);
            fprintf(stderr, "STATS evals=%.2fM rel=%llu grav=%llu skel=%llu peb=%llu/%llu tail=%llu/%llu swap=%llu rej=%llu\n",
                EV.load() / 1e6, (unsigned long long)RELOK.load(), (unsigned long long)GRAVOK.load(), (unsigned long long)SKELOK.load(),
                (unsigned long long)PEBOK.load(), (unsigned long long)PEBTRY.load(), (unsigned long long)TAILOK.load(), (unsigned long long)TAILTRY.load(),
                (unsigned long long)SWAPOK.load(), (unsigned long long)REJ.load());
            printf("OK\n");
        } else if (cmd == "GET") {
            int id; in >> id; Marker& M = ms[id]; bool ok = M.best.L < 1e17;
            printf("%d %.6f\n", ok ? (int)M.items.size() : 0, ok ? M.best.L - EDGE : -1.0);
            if (ok) for (size_t i = 0; i < M.items.size(); i++) {
                const Shape& s = S[M.items[i].type]; int r = M.best.r[i];
                printf("%d %d %d %.9f %.9f\n", M.items[i].type, M.items[i].set, r, r ? M.best.x[i] + s.cx : M.best.x[i] - s.cx, r ? M.best.y[i] + s.cy : M.best.y[i] - s.cy);
            }
        }
        fflush(stdout);
    }
    return 0;
}
