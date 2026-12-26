// NFP-Sparrow v11.0: strip compression by overlap minimisation on exact no-fit polygons
// with lock-sharded build deduplication, 16x16 O(1) exterior reject grid, multi-pair resultant MTV,
// selvage-wall & NFP-kiss guided sampling, void-targeted cut lines, in-loop piece swap, and exact NFP left-compaction.
// Included by marker_solver.cpp after its geometry helpers (no external dependency).
#pragma once
#if defined(__AVX2__)
#include <immintrin.h>
#endif

namespace nfps {

// Boundary of A + (-B): B at offset p (= posB - posA) overlaps A iff p is strictly inside.
struct Nfp {
    int n = 0;                              // segment count padded to a multiple of 8
    int raw_n = 0;                          // unpadded segment count (for kiss-point sampling)
    vector<float> ax, ay, ux, uy, len;      // start, unit direction, length; outward normal = (uy, -ux)
    // 16x16 O(1) exterior reject grid over [-bw-2, aw+2] x [-bh-2, ah+2]
    float gminx = 0.0f, gminy = 0.0f, ginvx = 0.0f, ginvy = 0.0f;
    uint8_t safe_out[256] = {0};
};

struct NfpTable {
    const vector<PieceDef>* defs = nullptr;
    size_t D = 0;
    vector<atomic<Nfp*>> tab;               // [a][b][relative rotation], a <= b, A unrotated
    mutex build_mtx[64];                    // prevents 15-thread duplicate build stampede on identical slot

    NfpTable(const vector<PieceDef>& d) : defs(&d), D(d.size()), tab(d.size() * d.size() * 2) {
        for (auto& t : tab) t.store(nullptr, memory_order_relaxed);
    }
    ~NfpTable() { for (auto& t : tab) delete t.load(); }

    // Raw signed distance query on already-built Nfp segments (returns >0 when closer than `gap`)
    static double raw_depth_on_nfp(const Nfp& f, double px, double py, double gap, double& nx_out, double& ny_out) {
        if (f.n == 0) { nx_out = ny_out = 0.0; return 0.0; }
        const float qx = (float)px, qy = (float)py;
        float best = 1e30f, bestk = 1e30f; int bi = -1;
        alignas(32) float key[8], dd[8];
        for (int i = 0; i < f.n; i += 8) {
#if defined(__AVX2__)
            __m256 wx = _mm256_sub_ps(_mm256_set1_ps(qx), _mm256_loadu_ps(&f.ax[i]));
            __m256 wy = _mm256_sub_ps(_mm256_set1_ps(qy), _mm256_loadu_ps(&f.ay[i]));
            __m256 ux = _mm256_loadu_ps(&f.ux[i]), uy = _mm256_loadu_ps(&f.uy[i]);
            __m256 t = _mm256_add_ps(_mm256_mul_ps(wx, ux), _mm256_mul_ps(wy, uy));
            __m256 e = _mm256_sub_ps(t, _mm256_max_ps(_mm256_setzero_ps(), _mm256_min_ps(t, _mm256_loadu_ps(&f.len[i]))));
            __m256 h = _mm256_sub_ps(_mm256_mul_ps(wx, uy), _mm256_mul_ps(wy, ux));
            __m256 e2 = _mm256_mul_ps(e, e);
            __m256 d2 = _mm256_add_ps(e2, _mm256_mul_ps(h, h));
            if (_mm256_movemask_ps(_mm256_cmp_ps(d2, _mm256_set1_ps(best + 1e-5f + best * 1e-5f), _CMP_LE_OQ)) == 0) continue;
            _mm256_store_ps(dd, d2);
            _mm256_store_ps(key, e2);
#else
            for (int k = 0; k < 8; ++k) {
                float wx = qx - f.ax[i + k], wy = qy - f.ay[i + k];
                float t = wx * f.ux[i + k] + wy * f.uy[i + k];
                float e = t - max(0.0f, min(t, f.len[i + k]));
                float h = wx * f.uy[i + k] - wy * f.ux[i + k];
                key[k] = e * e; dd[k] = key[k] + h * h;
            }
#endif
            for (int k = 0; k < 8; ++k) {
                float tol = 1e-5f + best * 1e-5f;
                if (dd[k] < best - tol || (dd[k] <= best + tol && key[k] < bestk)) {
                    best = min(best, dd[k]); bestk = key[k]; bi = i + k;
                }
            }
        }
        if (bi < 0) { nx_out = ny_out = 0.0; return 0.0; }
        double wx = px - f.ax[bi], wy = py - f.ay[bi];
        double ux = f.ux[bi], uy = f.uy[bi];
        double h = wx * uy - wy * ux; // > 0: outside
        double t = max(0.0, min((double)f.len[bi], wx * ux + wy * uy));
        double cx = f.ax[bi] + ux * t, cy = f.ay[bi] + uy * t;
        double d = hypot(px - cx, py - cy);
        double pen = (h >= 0.0) ? gap - d : gap + d;
        if (pen <= 0.0) { nx_out = ny_out = 0.0; return 0.0; }
        if (d > 1e-3) { double s = (h >= 0.0 ? 1.0 : -1.0) / d; nx_out = (px - cx) * s; ny_out = (py - cy) * s; }
        else { nx_out = uy; ny_out = -ux; }
        return pen;
    }

    static Nfp* build(const PieceDef& da, const PieceDef& db, int rel) {
        const PolyGeom& A = da.geom[0];
        const PolyGeom& B = db.geom[rel];
        auto ccw = [](vector<Pt> v) {
            vector<Pt> r;
            for (const auto& p : v)
                if (r.empty() || hypot(p.x - r.back().x, p.y - r.back().y) > 1e-7) r.push_back(p);
            while (r.size() > 1 && hypot(r.front().x - r.back().x, r.front().y - r.back().y) <= 1e-7) r.pop_back();
            double s = 0;
            for (size_t i = 0; i < r.size(); ++i) {
                const Pt &a = r[i], &b = r[(i + 1) % r.size()];
                s += a.x * b.y - a.y * b.x;
            }
            if (s < 0) reverse(r.begin(), r.end());
            return r;
        };
        vector<Pt> P = ccw(A.verts), Q = B.verts;
        for (auto& q : Q) { q.x = -q.x; q.y = -q.y; }
        Q = ccw(Q);
        struct Seg { double x0, y0, x1, y1; };
        vector<Seg> S;
        auto conv = [&](const vector<Pt>& E, const vector<Pt>& V) {
            int ne = (int)E.size(), nv = (int)V.size();
            for (int j = 0; j < nv; ++j) {
                const Pt &v0 = V[(j + nv - 1) % nv], &v = V[j], &v2 = V[(j + 1) % nv];
                double d0x = v.x - v0.x, d0y = v.y - v0.y, d1x = v2.x - v.x, d1y = v2.y - v.y;
                double l0 = hypot(d0x, d0y), l1 = hypot(d1x, d1y);
                d0x /= l0; d0y /= l0; d1x /= l1; d1y /= l1;
                if (d0x * d1y - d0y * d1x < -1e-9) continue; // reflex vertex
                for (int i = 0; i < ne; ++i) {
                    const Pt &a = E[i], &b = E[(i + 1) % ne];
                    double ex = b.x - a.x, ey = b.y - a.y, l = hypot(ex, ey);
                    ex /= l; ey /= l;
                    if (d0x * ey - d0y * ex < -1e-9 || ex * d1y - ey * d1x < -1e-9) continue;
                    if (ex * (d0x + d1x) + ey * (d0y + d1y) <= 0) continue;
                    S.push_back({a.x + v.x, a.y + v.y, b.x + v.x, b.y + v.y});
                }
            }
        };
        conv(P, Q);
        conv(Q, P);

        const int K = (int)S.size();
        vector<Seg> keep;
        vector<double> ts;
        for (int i = 0; i < K; ++i) {
            const Seg& s = S[i];
            double dx = s.x1 - s.x0, dy = s.y1 - s.y0, L = hypot(dx, dy);
            if (L < 1e-7) continue;
            double ex = dx / L, ey = dy / L;
            double mnx = min(s.x0, s.x1) - 1e-6, mxx = max(s.x0, s.x1) + 1e-6;
            double mny = min(s.y0, s.y1) - 1e-6, mxy = max(s.y0, s.y1) + 1e-6;
            ts.clear();
            ts.push_back(0.0); ts.push_back(L);
            for (int j = 0; j < K; ++j) {
                if (j == i) continue;
                const Seg& o = S[j];
                if (max(o.x0, o.x1) < mnx || min(o.x0, o.x1) > mxx || max(o.y0, o.y1) < mny || min(o.y0, o.y1) > mxy) continue;
                double h0 = ex * (o.y0 - s.y0) - ey * (o.x0 - s.x0);
                double h1 = ex * (o.y1 - s.y0) - ey * (o.x1 - s.x0);
                double t0 = ex * (o.x0 - s.x0) + ey * (o.y0 - s.y0);
                double t1 = ex * (o.x1 - s.x0) + ey * (o.y1 - s.y0);
                if (fabs(h0) < 1e-6 && t0 > 0 && t0 < L) ts.push_back(t0);
                if (fabs(h1) < 1e-6 && t1 > 0 && t1 < L) ts.push_back(t1);
                if ((h0 < 0) != (h1 < 0)) {
                    double t = t0 + (t1 - t0) * (h0 / (h0 - h1));
                    if (t > 0 && t < L) ts.push_back(t);
                }
            }
            sort(ts.begin(), ts.end());
            double run0 = -1, run1 = -1;
            auto flush = [&]() {
                if (run0 >= 0) keep.push_back({s.x0 + ex * run0, s.y0 + ey * run0, s.x0 + ex * run1, s.y0 + ey * run1});
                run0 = -1;
            };
            for (size_t k = 0; k + 1 < ts.size(); ++k) {
                if (ts[k + 1] - ts[k] < 1e-6) continue;
                double tm = 0.5 * (ts[k] + ts[k + 1]);
                double px = s.x0 + ex * tm + ey * 0.0015, py = s.y0 + ey * tm - ex * 0.0015;
                if (!polys_too_close(A, 0, 0, B, px, py, 0.0)) {
                    if (run0 < 0) run0 = ts[k];
                    run1 = ts[k + 1];
                } else flush();
            }
            flush();
        }
        Nfp* r = new Nfp;
        int n = (int)keep.size();
        r->raw_n = n;
        r->n = (n + 7) / 8 * 8;
        for (auto* v : {&r->ax, &r->ay, &r->ux, &r->uy, &r->len}) v->assign(r->n, 0.0f);
        for (int i = 0; i < r->n; ++i) {
            if (i >= n) { r->ax[i] = r->ay[i] = 1e7f; r->ux[i] = 1.0f; continue; }
            const Seg& s = keep[i];
            double L = hypot(s.x1 - s.x0, s.y1 - s.y0);
            r->ax[i] = (float)s.x0; r->ay[i] = (float)s.y0;
            r->ux[i] = (float)((s.x1 - s.x0) / L); r->uy[i] = (float)((s.y1 - s.y0) / L);
            r->len[i] = (float)L;
        }

        // Build 16x16 O(1) exterior reject grid: if center is strictly outside by > half_diag + SAFE_GAP + 0.05mm,
        // triangle inequality guarantees EVERY point in that cell has pen <= 0!
        if (r->n > 0) {
            double x0 = -db.w - 2.0, x1 = da.w + 2.0;
            double y0 = -db.h - 2.0, y1 = da.h + 2.0;
            double cw = max(1e-3, (x1 - x0) / 16.0), ch = max(1e-3, (y1 - y0) / 16.0);
            double safe_rad = 0.5 * hypot(cw, ch) + SAFE_GAP + 0.06;
            r->gminx = (float)x0; r->gminy = (float)y0;
            r->ginvx = (float)(1.0 / cw); r->ginvy = (float)(1.0 / ch);
            for (int gy = 0; gy < 16; ++gy) {
                double cy = y0 + (gy + 0.5) * ch;
                for (int gx = 0; gx < 16; ++gx) {
                    double cx = x0 + (gx + 0.5) * cw;
                    double tnx = 0, tny = 0;
                    // Query with gap = safe_rad: returns <= 0 iff center is outside NFP AND distance to NFP >= safe_rad!
                    double pen_safe = raw_depth_on_nfp(*r, cx, cy, safe_rad, tnx, tny);
                    r->safe_out[gy * 16 + gx] = (pen_safe <= 0.0) ? 1 : 0;
                }
            }
        }
        return r;
    }

    const Nfp& get(int a, int b, int rel) {
        size_t idx = ((size_t)a * D + b) * 2 + rel;
        auto& slot = tab[idx];
        Nfp* p = slot.load(memory_order_acquire);
        if (p) return *p;
        lock_guard<mutex> lk(build_mtx[idx & 63]);
        p = slot.load(memory_order_relaxed);
        if (p) return *p;
        Nfp* fresh = build((*defs)[a], (*defs)[b], rel);
        slot.store(fresh, memory_order_release);
        return *fresh;
    }

    // Overlap depth of B at offset (px,py) from A; >0 when closer than `gap`.
    // (mx,my) = shortest translation of B that restores the gap.
    double depth(int a, int ra, int b, int rb, double px, double py, double gap, double& mx, double& my) {
        double sgn = 1.0;
        if (a > b) { swap(a, b); swap(ra, rb); px = -px; py = -py; sgn = -sgn; }
        const PieceDef &da = (*defs)[a], &db = (*defs)[b];
        if (ra == 1) {
            px = (da.w - db.w) - px; py = (da.h - db.h) - py; rb ^= 1; sgn = -sgn;
        }
        mx = my = 0.0;
        const Nfp& f = get(a, b, rb);
        if (f.n == 0) return 0.0;
        if (gap <= SAFE_GAP + 1e-6 && f.ginvx > 0.0f) {
            int gx = (int)((px - f.gminx) * f.ginvx);
            int gy = (int)((py - f.gminy) * f.ginvy);
            if ((unsigned)gx < 16u && (unsigned)gy < 16u && f.safe_out[(gy << 4) | gx]) return 0.0;
        }
        double nx = 0.0, ny = 0.0;
        double pen = raw_depth_on_nfp(f, px, py, gap, nx, ny);
        if (pen <= 0.0) return 0.0;
        mx = sgn * nx * (pen + 1e-4);
        my = sgn * ny * (pen + 1e-4);
        return pen;
    }

    // Sample an exact kiss-contact pose for B (at rot rb) touching A (at qa_x, qa_y, rot ra)
    bool sample_kiss_pose(int a, int ra, double qa_x, double qa_y, int b, int rb, mt19937& rng, double& out_bx, double& out_by) {
        bool swapped = false;
        int ca = a, cra = ra, cb = b, crb = rb;
        if (ca > cb) { swap(ca, cb); swap(cra, crb); swapped = true; }
        int rel = (cra == 1) ? (crb ^ 1) : crb;
        const Nfp& f = get(ca, cb, rel);
        if (f.raw_n <= 0) return false;
        int si = (int)(rng() % (unsigned)f.raw_n);
        uniform_real_distribution<double> u(0.05, 0.95);
        double t = u(rng) * f.len[si];
        // Point slightly outside NFP boundary by SAFE_GAP + 0.008mm along outward normal (uy, -ux)
        double px = f.ax[si] + f.ux[si] * t + f.uy[si] * (SAFE_GAP + 0.008);
        double py = f.ay[si] + f.uy[si] * t - f.ux[si] * (SAFE_GAP + 0.008);
        const PieceDef &dca = (*defs)[ca], &dcb = (*defs)[cb];
        if (cra == 1) {
            px = (dca.w - dcb.w) - px;
            py = (dca.h - dcb.h) - py;
        }
        if (swapped) { px = -px; py = -py; }
        out_bx = qa_x + px;
        out_by = qa_y + py;
        return true;
    }
};

using Clock = chrono::steady_clock;

struct Separator {
    const Job& job;
    const vector<Instance>& insts;
    NfpTable& nfp;
    mt19937& rng;
    vector<Placement> it;
    double L = 0.0;
    int m = 0, nx = 0, ny = 0;
    static constexpr double CELL = 160.0;
    static constexpr double GAP = SAFE_GAP;
    vector<vector<int>> grid;
    vector<int> seen; int stamp = 0;
    vector<vector<pair<int, float>>> wt;     // GLS weights > 1
    vector<float> wrow;                      // dense weight row of the piece being moved
    static constexpr int NBINS = 16;
    double void_cdf[NBINS] = {0};            // X-bin void sampling CDF
    double win_lo = 0.0, win_hi = 1e18;      // Active compression seam window on large super-markers
    bool has_win = false;
    bool strict_win = false;                 // True when left/right flanks outside [win_lo, win_hi] are frozen
    long long evals = 0;

    Separator(const Job& j, const vector<Instance>& in, NfpTable& t, mt19937& r) : job(j), insts(in), nfp(t), rng(r) {}

    void set_window(double lo, double hi, bool strict_flank = false) {
        win_lo = max(0.0, lo);
        win_hi = min(L, max(win_lo + 400.0, hi));
        has_win = (L > 6500.0) && ((win_hi - win_lo) < 0.88 * L);
        strict_win = has_win && strict_flank;
    }

    void box(const Placement& p, int& x0, int& x1, int& y0, int& y1) const {
        x0 = max(0, min(nx - 1, (int)((p.dx - GAP) / CELL))); x1 = max(0, min(nx - 1, (int)((p.dx + p.w + GAP) / CELL)));
        y0 = max(0, min(ny - 1, (int)((p.dy - GAP) / CELL))); y1 = max(0, min(ny - 1, (int)((p.dy + p.h + GAP) / CELL)));
    }
    void add(int i) {
        int a, b, c, d; box(it[i], a, b, c, d);
        for (int y = c; y <= d; ++y) for (int x = a; x <= b; ++x) grid[(size_t)y * nx + x].push_back(i);
    }
    void del(int i) {
        int a, b, c, d; box(it[i], a, b, c, d);
        for (int y = c; y <= d; ++y) for (int x = a; x <= b; ++x) {
            auto& v = grid[(size_t)y * nx + x];
            for (size_t k = 0; k < v.size(); ++k) if (v[k] == i) { v[k] = v.back(); v.pop_back(); break; }
        }
    }
    void update_void_bins() {
        double bw = max(1.0, L / NBINS);
        double cap = bw * job.W;
        double ar[NBINS] = {0};
        for (int i = 0; i < m; ++i) {
            int b0 = max(0, min(NBINS - 1, (int)(it[i].dx / bw)));
            int b1 = max(0, min(NBINS - 1, (int)((it[i].dx + it[i].w) / bw)));
            double pw = max(1.0, it[i].w);
            double pa = job.defs[it[i].def_idx].area;
            for (int b = b0; b <= b1; ++b) {
                double ov = min(it[i].dx + it[i].w, (b + 1) * bw) - max(it[i].dx, b * bw);
                if (ov > 0.0) ar[b] += pa * (ov / pw);
            }
        }
        double acc = 0.0;
        for (int b = 0; b < NBINS; ++b) {
            double empty_frac = max(0.015, 1.0 - ar[b] / max(1.0, cap));
            // Square empty_frac so 22% void troughs attract 4x more probes than 10% dense regions!
            acc += empty_frac * empty_frac;
            void_cdf[b] = acc;
        }
        if (acc > 0.0) {
            for (int b = 0; b < NBINS; ++b) void_cdf[b] /= acc;
        } else {
            for (int b = 0; b < NBINS; ++b) void_cdf[b] = (b + 1) / (double)NBINS;
        }
    }
    double sample_void_x(double max_x, uniform_real_distribution<double>& u) {
        if (max_x <= 1.0) return 0.0;
        double r = u(rng);
        int b = 0;
        while (b + 1 < NBINS && void_cdf[b] < r) ++b;
        double bw = L / NBINS;
        return max(0.0, min(max_x, (b + u(rng)) * bw - 0.3 * (L - max_x)));
    }
    void load(const vector<Placement>& pls, double width) {
        it = pls; L = width; m = (int)it.size();
        nx = (int)(L / CELL) + 2; ny = (int)(job.W / CELL) + 2;
        grid.assign((size_t)nx * ny, {});
        for (int i = 0; i < m; ++i) add(i);
        if ((int)seen.size() != m) { seen.assign(m, 0); stamp = 0; }
        if ((int)wrow.size() != m) wrow.assign(m, 1.0f);
        update_void_bins();
        has_win = false;
        strict_win = false;
    }
    void reset_weights() { wt.assign(m, {}); }

    // Visits every piece j whose bounding box comes within GAP of p. f returns false to stop.
    template <class F> void near(int i, const Placement& p, F f) {
        ++stamp;
        int a, b, c, d; box(p, a, b, c, d);
        for (int y = c; y <= d; ++y) for (int x = a; x <= b; ++x)
            for (int j : grid[(size_t)y * nx + x]) {
                if (j == i || seen[j] == stamp) continue;
                seen[j] = stamp;
                const Placement& q = it[j];
                if (p.dx + p.w + GAP <= q.dx || q.dx + q.w + GAP <= p.dx || p.dy + p.h + GAP <= q.dy || q.dy + q.h + GAP <= p.dy) continue;
                if (!f(j, q)) return;
            }
    }
    double pair_depth(const Placement& p, const Placement& q, double& mx, double& my) {
        ++evals;
        return nfp.depth(q.def_idx, q.rot, p.def_idx, p.rot, p.dx - q.dx, p.dy - q.dy, GAP, mx, my);
    }

    // Weighted overlap of piece i at pose p, abandoned once it exceeds `bound`.
    // v11.0 fix: combines multi-pair resultant separation vector so pieces wedged between 2+ neighbors glide out along the bisector!
    double cost(int i, const Placement& p, double bound, double& mx, double& my) {
        double s = 0.0, worst = 0.0, wmx = 0.0, wmy = 0.0;
        double sumx = 0.0, sumy = 0.0, max_d = 0.0;
        int hits = 0;
        near(i, p, [&](int j, const Placement& q) {
            double ax, ay, d = pair_depth(p, q, ax, ay);
            if (d > 0.0) {
                double w = wrow[j];
                double c = d * w; s += c;
                sumx += w * ax; sumy += w * ay;
                if (d > max_d) max_d = d;
                ++hits;
                if (c > worst) { worst = c; wmx = ax; wmy = ay; }
            }
            return s < bound;
        });
        if (hits <= 1) {
            mx = wmx; my = wmy;
        } else {
            double rl = hypot(sumx, sumy);
            if (rl > 1e-4) {
                double step_len = min(rl, max_d * 1.15 + 1e-4);
                mx = (sumx / rl) * step_len;
                my = (sumy / rl) * step_len;
            } else {
                mx = wmx; my = wmy;
            }
        }
        return s;
    }
    void clampp(Placement& p) const {
        p.dx = max(0.0, min(L - p.w, p.dx)); p.dy = max(0.0, min(job.W - p.h, p.dy));
    }

    void refine(int i, Placement& p, double& c, double& mx, double& my, double step, double tol) {
        // Exact resultant MTV push-out steps (also tries 0.5x damped step when wedged)
        for (int k = 0; k < 7 && c > 0.0; ++k) {
            Placement q = p; q.dx += mx; q.dy += my; clampp(q);
            double ax, ay, d = cost(i, q, c, ax, ay);
            if (d < c) { p = q; c = d; mx = ax; my = ay; continue; }
            q = p; q.dx += 0.5 * mx; q.dy += 0.5 * my; clampp(q);
            d = cost(i, q, c, ax, ay);
            if (d < c) { p = q; c = d; mx = ax; my = ay; } else break;
        }
        while (c > 0.0 && step > tol) {
            int ax_ = (int)(rng() & 3);
            double vx = (ax_ == 1) ? 0.0 : (ax_ == 0 ? 1.0 : 0.7071), vy = (ax_ == 0) ? 0.0 : (ax_ == 3 ? -0.7071 : (ax_ == 1 ? 1.0 : 0.7071));
            bool ok = false;
            for (double s : {step, -step}) {
                Placement q = p; q.dx += vx * s; q.dy += vy * s; clampp(q);
                double ax, ay, d = cost(i, q, c, ax, ay);
                if (d < c) { p = q; c = d; mx = ax; my = ay; ok = true; break; }
            }
            step *= ok ? 1.15 : 0.6;
        }
        for (int k = 0; k < 5 && c > 0.0; ++k) {
            Placement q = p; q.dx += mx; q.dy += my; clampp(q);
            double ax, ay, d = cost(i, q, c, ax, ay);
            if (d < c) { p = q; c = d; mx = ax; my = ay; } else break;
        }
    }

    void move_piece(int i, int n_wide, int n_near, bool allow_swap = false) {
        for (const auto& kv : wt[i]) wrow[kv.first] = kv.second;
        Placement cur = it[i];
        double mx, my, c0 = cost(i, cur, 1e300, mx, my);
        if (c0 > 0.0) {
            const PieceDef& pd = job.defs[cur.def_idx];
            bool flip = job.rot_mode == 2 && insts[cur.inst_id].allowed_rot_mask == 3;
            uniform_real_distribution<double> u(0.0, 1.0);
            struct Cand { Placement p; double c, mx, my; };
            Cand top[4]; int nt = 0;
            auto offer = [&](const Placement& p) {
                double bound = nt < 4 ? 1e300 : top[3].c, ax, ay, c = cost(i, p, bound, ax, ay);
                if (nt == 4 && c >= bound) return;
                for (int k = 0; k < nt; ++k)
                    if (top[k].p.rot == p.rot && fabs(top[k].p.dx - p.dx) < 0.05 * pd.w && fabs(top[k].p.dy - p.dy) < 0.05 * pd.h) {
                        if (c >= top[k].c) return;
                        top[k] = {p, c, ax, ay};
                        for (int q = k; q > 0 && top[q].c < top[q - 1].c; --q) swap(top[q], top[q - 1]);
                        return;
                    }
                int k = nt < 4 ? nt++ : 3;
                top[k] = {p, c, ax, ay};
                for (; k > 0 && top[k].c < top[k - 1].c; --k) swap(top[k], top[k - 1]);
            };

            double Rx = max(0.0, L - cur.w), Ry = max(0.0, job.W - cur.h);

            // 1. Explicit In-Place 180° Flip & Local Selvage-Wall Snaps (fills y=0 & y=W-h wedges!)
            if (flip) {
                Placement pf = cur; pf.rot = 1 - cur.rot;
                offer(pf);
            }
            for (int r_try = 0; r_try < (flip ? 2 : 1); ++r_try) {
                int rt = r_try ? (1 - cur.rot) : cur.rot;
                Placement pb = cur; pb.rot = rt; pb.dy = 0.0; offer(pb);
                Placement pt = cur; pt.rot = rt; pt.dy = Ry;  offer(pt);
            }

            // 2. Exact NFP-Boundary Kiss Probes around colliding neighbors (tucks into concave pockets!)
            int blockers[2] = {-1, -1}; int nb = 0;
            near(i, cur, [&](int j, const Placement& q) {
                double ax, ay;
                if (pair_depth(cur, q, ax, ay) > 0.0 && nb < 2) blockers[nb++] = j;
                return nb < 2;
            });
            for (int bi = 0; bi < nb; ++bi) {
                const Placement& q = it[blockers[bi]];
                for (int ks = 0; ks < 4; ++ks) {
                    Placement pk = cur;
                    if (flip && (ks & 1)) pk.rot = 1 - cur.rot;
                    double kx = 0, ky = 0;
                    if (nfp.sample_kiss_pose(q.def_idx, q.rot, q.dx, q.dy, pk.def_idx, pk.rot, rng, kx, ky)) {
                        pk.dx = kx; pk.dy = ky; clampp(pk);
                        offer(pk);
                    }
                }
            }

            // 3. Local neighborhood probes
            for (int k = 0; k < n_near; ++k) {
                Placement p = cur;
                if (flip && (k & 1)) p.rot = 1 - p.rot;
                double r = 0.5 * u(rng);
                p.dx += (u(rng) - 0.5) * 2.0 * r * max(pd.w, 60.0);
                p.dy += (u(rng) - 0.5) * 2.0 * r * max(pd.h, 60.0);
                clampp(p); offer(p);
            }

            // 4. Windowed / Void-Targeted & Selvage-Biased Wide Probes (focuses 60% around active seam on super-markers!)
            double w_hi = min(Rx, win_hi), w_lo = min(w_hi, win_lo);
            bool use_w = has_win && (w_hi > w_lo + 80.0);
            for (int k = 0; k < n_wide; ++k) {
                Placement p = cur;
                if (flip) p.rot = (int)(rng() & 1);
                if (use_w && (strict_win ? (k % 20 < 19) : (k % 10 < 6))) {
                    p.dx = w_lo + u(rng) * (w_hi - w_lo);
                } else {
                    p.dx = (k % 9 < 5) ? sample_void_x(Rx, u) : (u(rng) * Rx);
                }
                if (k % 3 == 0) {
                    // Prefer the rotation whose edge facing the wall is flatter (bot_fill vs top_fill)
                    bool top_wall = ((k / 3) & 1) != 0;
                    if (flip) {
                        double f0 = top_wall ? pd.top_fill[0] : pd.bot_fill[0];
                        double f1 = top_wall ? pd.top_fill[1] : pd.bot_fill[1];
                        if (fabs(f0 - f1) > 0.04) p.rot = (f1 > f0) ? 1 : 0;
                    }
                    p.dy = top_wall ? Ry : 0.0;
                } else {
                    p.dy = u(rng) * Ry;
                }
                offer(p);
            }

            double md = min(pd.w, pd.h);
            Cand best{cur, c0, mx, my};
            refine(i, best.p, best.c, best.mx, best.my, 0.05 * md, 0.02);
            for (int k = 0; k < nt && best.c > 0.0; ++k) {
                refine(i, top[k].p, top[k].c, top[k].mx, top[k].my, 0.15 * md, 0.01 * md);
                if (top[k].c < best.c) best = top[k];
            }
            if (best.c > 0.0) refine(i, best.p, best.c, best.mx, best.my, 0.01 * md, 0.004);
            del(i); it[i] = best.p; add(i);

            // 5. Compatible-Piece Exact Swap Rescue if piece i is still colliding
            if (allow_swap && best.c > 0.0 && m > 4) {
                for (const auto& kv : wt[i]) wrow[kv.first] = 1.0f;
                double ai = pd.area;
                Placement orig_i = it[i];
                for (int att = 0; att < 10; ++att) {
                    int j = (int)(rng() % m);
                    if (j == i || it[j].locked || it[j].def_idx == orig_i.def_idx) continue;
                    if (L > 7000.0 && att < 7 && fabs(it[j].dx - orig_i.dx) > 4200.0) continue;
                    double aj = job.defs[it[j].def_idx].area;
                    if (aj < 0.42 * ai || aj > 2.35 * ai) continue;
                    double jmx, jmy;
                    if (cost(j, it[j], 1e-6, jmx, jmy) > 0.0) continue; // only swap with clean non-colliding j

                    Placement orig_j = it[j];
                    Placement pi = orig_i, pj = orig_j;
                    double icx = orig_i.dx + 0.5 * orig_i.w, icy = orig_i.dy + 0.5 * orig_i.h;
                    double jcx = orig_j.dx + 0.5 * orig_j.w, jcy = orig_j.dy + 0.5 * orig_j.h;
                    pi.dx = jcx - 0.5 * pi.w;
                    pi.dy = (orig_j.dy < 3.0) ? 0.0 : ((orig_j.dy + orig_j.h > job.W - 3.0) ? (job.W - pi.h) : (jcy - 0.5 * pi.h));
                    pj.dx = icx - 0.5 * pj.w;
                    pj.dy = (orig_i.dy < 3.0) ? 0.0 : ((orig_i.dy + orig_i.h > job.W - 3.0) ? (job.W - pj.h) : (icy - 0.5 * pj.h));
                    clampp(pi); clampp(pj);

                    del(i); del(j);
                    it[i] = pi; it[j] = pj;
                    add(i); add(j);

                    for (const auto& kv : wt[i]) wrow[kv.first] = kv.second;
                    double imx, imy, ci = cost(i, it[i], best.c, imx, imy);
                    if (ci < best.c * 0.85) {
                        refine(i, pi, ci, imx, imy, 0.06 * md, 0.01);
                        del(i); it[i] = pi; add(i);
                    }
                    for (const auto& kv : wt[i]) wrow[kv.first] = 1.0f;

                    for (const auto& kv : wt[j]) wrow[kv.first] = kv.second;
                    double mdj = min(pj.w, pj.h);
                    double cj = cost(j, it[j], best.c, jmx, jmy);
                    if (ci + cj < best.c * 0.85 && cj > 0.0) {
                        refine(j, pj, cj, jmx, jmy, 0.06 * mdj, 0.01);
                        del(j); it[j] = pj; add(j);
                    }
                    for (const auto& kv : wt[j]) wrow[kv.first] = 1.0f;

                    for (const auto& kv : wt[i]) wrow[kv.first] = kv.second;
                    ci = cost(i, it[i], best.c, imx, imy);
                    for (const auto& kv : wt[i]) wrow[kv.first] = 1.0f;
                    for (const auto& kv : wt[j]) wrow[kv.first] = kv.second;
                    cj = cost(j, it[j], best.c, jmx, jmy);
                    for (const auto& kv : wt[j]) wrow[kv.first] = 1.0f;

                    if (ci + cj < best.c * 0.75) {
                        return; // Swap accepted!
                    }
                    del(i); del(j);
                    it[i] = orig_i; it[j] = orig_j;
                    add(i); add(j);
                }
                return;
            }
        }
        for (const auto& kv : wt[i]) wrow[kv.first] = 1.0f;
    }

    // Fast Exact-NFP Leftward + Selvage-Tuck Compaction right after a feasible separation!
    template <class Stop> void compact_left(Stop stop) {
        vector<int> ord(m);
        iota(ord.begin(), ord.end(), 0);
        sort(ord.begin(), ord.end(), [&](int a, int b) { return it[a].dx < it[b].dx; });
        double ax = 0, ay = 0;
        for (int i : ord) {
            if (it[i].locked) continue;
            if (stop()) return;
            Placement cur = it[i];
            if (cost(i, cur, 1e-9, ax, ay) > 0.0) continue; // keep strictly valid
            // Multi-scale leftward slide
            for (double stp : {64.0, 16.0, 4.0, 1.0, 0.25}) {
                while (cur.dx >= stp) {
                    Placement q = cur; q.dx -= stp;
                    if (cost(i, q, 1e-9, ax, ay) == 0.0) cur = q;
                    else break;
                }
            }
            // Snap close-to-selvage pieces flush onto y=0 or y=W-h if conflict-free
            if (cur.dy > 0.0 && cur.dy <= 26.0) {
                Placement q = cur; q.dy = 0.0;
                if (cost(i, q, 1e-9, ax, ay) == 0.0) cur = q;
            } else if (cur.dy + cur.h < job.W && (job.W - (cur.dy + cur.h)) <= 26.0) {
                Placement q = cur; q.dy = max(0.0, job.W - cur.h);
                if (cost(i, q, 1e-9, ax, ay) == 0.0) cur = q;
            }
            if (cur.dx != it[i].dx || cur.dy != it[i].dy) {
                del(i); it[i] = cur; add(i);
            }
        }
        L = layout_max_x(it);
    }

    struct Edge { int a, b; double d; };
    double collisions(vector<Edge>& e, vector<int>& who) {
        e.clear(); who.clear();
        double tot = 0.0;
        vector<uint8_t> f(m, 0);
        for (int i = 0; i < m; ++i)
            near(i, it[i], [&](int j, const Placement& q) {
                if (j < i || (it[i].locked && q.locked)) return true;
                double ax, ay, d = pair_depth(it[i], q, ax, ay);
                if (d > 0.0) { e.push_back({i, j, d}); tot += d; f[i] = f[j] = 1; }
                return true;
            });
        for (int i = 0; i < m; ++i) if (f[i] && !it[i].locked) who.push_back(i);
        return tot;
    }
    void bump(const vector<Edge>& e) {
        double mxd = 1e-12;
        for (const auto& x : e) mxd = max(mxd, x.d);
        for (auto& row : wt) {
            size_t w = 0;
            for (auto& kv : row) { kv.second *= 0.95f; if (kv.second > 1.0f) row[w++] = kv; }
            row.resize(w);
        }
        auto up = [&](int a, int b, float f) {
            for (auto& kv : wt[a]) if (kv.first == b) { kv.second = min(1e12f, kv.second / 0.95f * f); return; }
            wt[a].push_back({b, f});
        };
        for (const auto& x : e) { float f = (float)(1.2 + 0.8 * x.d / mxd); up(x.a, x.b, f); up(x.b, x.a, f); }
    }

    // Moves pieces until nothing overlaps. On failure `it` holds the least-overlap layout seen.
    template <class Stop> bool separate(int patience, int strikes, Stop stop, double* left = nullptr) {
        reset_weights();
        vector<Edge> e; vector<int> who;
        vector<Placement> best = it; double best_tot = 1e300;
        for (int s = 0; s < strikes; ++s) {
            double start_tot = best_tot;
            if (s > 0) load(best, L);
            int idle = 0, sweep = 0;
            while (idle < patience) {
                ++sweep;
                if ((sweep & 15) == 0) update_void_bins();
                double tot = collisions(e, who);
                if (e.empty()) { if (left) *left = 0; return true; }
                if (tot < best_tot) {
                    if (tot < 0.98 * best_tot) idle = 0;
                    best_tot = tot; best = it;
                } else ++idle;
                bump(e);
                shuffle(who.begin(), who.end(), rng);
                bool try_swaps = (idle >= 6 && (sweep % 3 == 0)) || ((int)who.size() <= 4 && (sweep & 1) == 0);
                int w_probes = ((int)who.size() <= 4) ? 34 : 24;
                int n_probes = ((int)who.size() <= 4) ? 20 : 14;
                for (int i : who) {
                    if (stop()) { load(best, L); if (left) *left = best_tot; return false; }
                    move_piece(i, w_probes, n_probes, try_swaps);
                }
            }
            if (s > 0 && best_tot > 0.98 * start_tot) break;
        }
        load(best, L);
        if (left) *left = best_tot;
        return false;
    }
};

struct Stats { atomic<long long> tries{0}, ok{0}, bad{0}, evals{0}; };

// Find lowest-density interior X-cut position to collapse voids directly
static inline double pick_void_cut_x(const Job& job, const vector<Placement>& pls, double cur_L, mt19937& rng) {
    uniform_real_distribution<double> u(0.0, 1.0);
    int mode = (int)(rng() % 100);
    if (mode < 28 || cur_L < 1600.0) {
        // Tail-only boundary push
        return max(0.0, cur_L - min(1800.0, 0.16 * cur_L));
    }
    if (mode < 76) {
        // Target lowest-density X-trough (e.g. SEAM-COMPOSE scar or interior pocket trough)
        constexpr int NB = 12;
        double bw = cur_L / NB;
        double ar[NB] = {0};
        for (const auto& p : pls) {
            int b0 = max(0, min(NB - 1, (int)(p.dx / bw)));
            int b1 = max(0, min(NB - 1, (int)((p.dx + p.w) / bw)));
            double pw = max(1.0, p.w);
            double pa = job.defs[p.def_idx].area;
            for (int b = b0; b <= b1; ++b) {
                double ov = min(p.dx + p.w, (b + 1) * bw) - max(p.dx, b * bw);
                if (ov > 0.0) ar[b] += pa * (ov / pw);
            }
        }
        int best_b = 1;
        double best_sc = 1e300;
        for (int b = 1; b < NB - 1; ++b) {
            double sc = ar[b] * (0.93 + 0.14 * u(rng));
            if (sc < best_sc) { best_sc = sc; best_b = b; }
        }
        return (best_b + 0.2 + 0.6 * u(rng)) * bw;
    }
    return u(rng) * cur_L;
}

// One worker: shrink the strip a little, separate, compact_left, repeat.
template <class Share, class Adopt>
void worker(const Job& job, const vector<Instance>& insts, NfpTable& tab, int tid, double ideal_L,
            Clock::time_point deadline, Stats& st, Share share, Adopt adopt) {
    mt19937 rng(424243 + tid * 7907);
    uniform_real_distribution<double> u(0.0, 1.0);
    Separator sep(job, insts, tab, rng);
    vector<Placement> cur; double cur_L = 1e18;
    const bool lock = has_any_locked(insts);
    auto init_rate_for = [&](double L_now) {
        if (L_now > 1.30 * ideal_L) {
            return (tid % 4 == 0) ? 0.0008 : ((tid % 4 == 1) ? 0.0022 : ((tid % 4 == 2) ? 0.0050 : 0.0095));
        }
        double mm = (tid % 4 == 0) ? 1.5 : ((tid % 4 == 1) ? 4.0 : ((tid % 4 == 2) ? 9.5 : 20.0));
        return max(1e-6, min(0.0035, mm / max(1000.0, L_now)));
    };
    double rate = 0.0010;
    bool rate_seeded = false;
    int fails = 0;
    vector<Placement> stuck; double stuck_L = 0.0;
    double active_cut = 0.0, active_w0 = 0.0, active_w1 = 1e18;
    bool active_flank_freeze = false;
    auto stop = [&]() { return Clock::now() >= deadline; };
    while (!stop()) {
        if (adopt(cur, cur_L, cur.empty() || cur_L > 1e17 ? 0.0 : (fails >= 2 ? 0.0 : 0.002 * cur_L))) {
            fails = 0; stuck.clear(); active_flank_freeze = false;
            if (!rate_seeded || rate > 0.004) { rate = init_rate_for(cur_L); rate_seeded = true; }
        }
        if (cur.empty()) return;
        double min_rate = max(1e-6, 0.25 / max(1000.0, cur_L));
        rate = max(min_rate, rate);
        double target = max(ideal_L * 1.0001, cur_L * (1.0 - rate));
        double delta = cur_L - target;
        if (delta < 0.02) return;
        vector<Placement> trial;
        if (!stuck.empty() && fails % 3 != 0) {
            trial = stuck; target = stuck_L;
            vector<int> big;
            double amax = 0;
            for (const auto& p : trial) if (!p.locked) amax = max(amax, job.defs[p.def_idx].area);
            for (int i = 0; i < (int)trial.size(); ++i) if (!trial[i].locked && job.defs[trial[i].def_idx].area > 0.22 * amax) big.push_back(i);
            for (int t = 0; t < 24 && big.size() > 1; ++t) {
                int a = big[rng() % big.size()], b = big[rng() % big.size()];
                if (trial[a].def_idx == trial[b].def_idx) continue;
                double ax = trial[a].dx + trial[a].w / 2, ay = trial[a].dy + trial[a].h / 2;
                double bx = trial[b].dx + trial[b].w / 2, by = trial[b].dy + trial[b].h / 2;
                if (fabs(ax - bx) > 2800.0) continue;
                trial[a].dx = bx - trial[a].w / 2; trial[a].dy = by - trial[a].h / 2;
                trial[b].dx = ax - trial[b].w / 2; trial[b].dy = ay - trial[b].h / 2;
                active_cut = 0.5 * (ax + bx);
                break;
            }
        } else {
            trial = cur;
            double cut = lock ? 1e18 : pick_void_cut_x(job, cur, cur_L, rng);
            active_cut = lock ? max(0.0, cur_L - 1400.0) : cut;
            active_flank_freeze = (!lock && cur_L > 9500.0 && (tid % 4 != 0));
            if (active_flank_freeze) {
                const double HW = 3400.0;
                double w0, w1;
                if (cut > cur_L - 4000.0) {
                    w0 = max(0.0, cur_L - 6800.0); w1 = cur_L + 100.0;
                } else if (cut < 4000.0) {
                    w0 = -100.0; w1 = min(cur_L + 100.0, 6800.0);
                } else {
                    w0 = max(0.0, cut - HW); w1 = min(cur_L + 100.0, cut + HW);
                }
                for (auto& p : trial) {
                    if (p.dx + p.w < w0) {
                        p.locked = true;
                    } else if (p.dx > w1) {
                        p.dx -= delta;
                        p.locked = true;
                    } else {
                        if (p.dx + 0.5 * p.w > cut) p.dx -= delta;
                    }
                }
                active_w0 = max(0.0, w0 - 160.0);
                active_w1 = min(target, w1 - delta + 160.0);
            } else {
                for (auto& p : trial) if (!p.locked && p.dx + 0.5 * p.w > cut) p.dx -= delta;
            }
        }
        for (auto& p : trial) if (!p.locked) {
            p.dx = max(0.0, min(target - p.w, p.dx)); p.dy = max(0.0, min(job.W - p.h, p.dy));
        }
        bool fits = true;
        for (const auto& p : trial) if (p.w > target || (p.locked && p.dx + p.w > target)) fits = false;
        if (!fits) { stuck.clear(); active_flank_freeze = false; continue; }
        sep.load(trial, target);
        if (active_flank_freeze) {
            sep.set_window(active_w0, active_w1, true);
        } else if (target > 6500.0 && (tid % 3 != 0)) {
            sep.set_window(active_cut - 2000.0, active_cut + 2400.0, false);
        }
        st.tries++;
        double left = 0;
        bool ok = sep.separate(42, 3, stop, &left);
        if (ok && !lock) {
            for (auto& p : sep.it) p.locked = false;
            if (!stop()) sep.compact_left(stop);
        }
        st.evals += sep.evals; sep.evals = 0;
        double out_L = ok ? layout_max_x(sep.it) : target;
        if (ok && !verify_layout(job.defs, sep.it, job.W, max(target, out_L + 0.01), VERIFY_GAP)) { st.bad++; ok = false; sep.it.clear(); }
        if (ok && out_L < cur_L - 1e-4) {
            st.ok++;
            cur = sep.it; cur_L = out_L;
            fails = 0; stuck.clear();
            rate = min(0.005, rate * 1.28);
            share(cur, cur_L);
        } else {
            ++fails;
            if (!ok && !sep.it.empty()) { stuck = sep.it; stuck_L = target; }
            else { stuck.clear(); active_flank_freeze = false; }
            if (fails % 3 == 0) { rate = max(min_rate, rate * 0.5); stuck.clear(); active_flank_freeze = false; }
            if (fails >= 12) { fails = 0; rate = max(min_rate, init_rate_for(cur_L) * (0.55 + 0.90 * u(rng))); }
        }
    }
}

} // namespace nfps
