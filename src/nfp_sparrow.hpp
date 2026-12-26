// NFP-Sparrow: strip compression by overlap minimisation on exact no-fit polygons.
// Included by marker_solver.cpp after its geometry helpers (no external dependency).
//
// Why: the SDF penalty (2 mm cells, ~48 perimeter samples) is flat for small overlaps, so the old
// separation got down to ~1 colliding piece and stayed there. Here the penalty of a pair is the exact
// translation distance needed to separate it, read from the pair's no-fit polygon boundary, and
// its gradient is the exact minimal translation vector.
#pragma once
#if defined(__AVX2__)
#include <immintrin.h>
#endif

namespace nfps {

// Boundary of A + (-B): B at offset p (= posB - posA) overlaps A iff p is strictly inside.
struct Nfp {
    int n = 0;                              // segment count padded to a multiple of 8
    vector<float> ax, ay, ux, uy, len;      // start, unit direction, length; outward normal = (uy, -ux)
};

struct NfpTable {
    const vector<PieceDef>* defs = nullptr;
    size_t D = 0;
    vector<atomic<Nfp*>> tab;               // [a][b][relative rotation], a <= b, A unrotated
    NfpTable(const vector<PieceDef>& d) : defs(&d), D(d.size()), tab(d.size() * d.size() * 2) {
        for (auto& t : tab) t.store(nullptr, memory_order_relaxed);
    }
    ~NfpTable() { for (auto& t : tab) delete t.load(); }

    static Nfp* build(const PolyGeom& A, const PolyGeom& B) {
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
        // Reduced convolution: an edge of one polygon swept over the convex vertices of the other
        // whose tangent cone contains the edge direction. The sum's boundary is a subset of these.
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
        return r;
    }

    const Nfp& get(int a, int b, int rel) {
        auto& slot = tab[((size_t)a * D + b) * 2 + rel];
        Nfp* p = slot.load(memory_order_acquire);
        if (p) return *p;
        Nfp* fresh = build((*defs)[a].geom[0], (*defs)[b].geom[rel]);
        if (slot.compare_exchange_strong(p, fresh, memory_order_acq_rel)) return *fresh;
        delete fresh;
        return *p;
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
        // Nearest segment. At a shared vertex the segment with the larger line distance decides the side.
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
        double wx = px - f.ax[bi], wy = py - f.ay[bi];
        double ux = f.ux[bi], uy = f.uy[bi];
        double h = wx * uy - wy * ux; // > 0: outside
        double t = max(0.0, min((double)f.len[bi], wx * ux + wy * uy));
        double cx = f.ax[bi] + ux * t, cy = f.ay[bi] + uy * t; // nearest boundary point
        double d = hypot(px - cx, py - cy);
        double pen = (h >= 0.0) ? gap - d : gap + d;
        if (pen <= 0.0) return 0.0;
        double nx, ny;
        if (d > 1e-3) { double s = (h >= 0.0 ? 1.0 : -1.0) / d; nx = (px - cx) * s; ny = (py - cy) * s; }
        else { nx = uy; ny = -ux; }
        mx = sgn * nx * (pen + 1e-4); my = sgn * ny * (pen + 1e-4);
        return pen;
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
    long long evals = 0;

    Separator(const Job& j, const vector<Instance>& in, NfpTable& t, mt19937& r) : job(j), insts(in), nfp(t), rng(r) {}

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
    void load(const vector<Placement>& pls, double width) {
        it = pls; L = width; m = (int)it.size();
        nx = (int)(L / CELL) + 2; ny = (int)(job.W / CELL) + 2;
        grid.assign((size_t)nx * ny, {});
        for (int i = 0; i < m; ++i) add(i);
        if ((int)seen.size() != m) { seen.assign(m, 0); stamp = 0; }
        if ((int)wrow.size() != m) wrow.assign(m, 1.0f);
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
        double d = nfp.depth(q.def_idx, q.rot, p.def_idx, p.rot, p.dx - q.dx, p.dy - q.dy, GAP, mx, my);
        return d;
    }
    // Weighted overlap of piece i at pose p, abandoned once it exceeds `bound`. (mx,my): translation out of the worst pair.
    double cost(int i, const Placement& p, double bound, double& mx, double& my) {
        double s = 0.0, worst = 0.0; mx = my = 0.0;
        near(i, p, [&](int j, const Placement& q) {
            double ax, ay, d = pair_depth(p, q, ax, ay);
            if (d > 0.0) {
                double c = d * wrow[j]; s += c;
                if (c > worst) { worst = c; mx = ax; my = ay; }
            }
            return s < bound;
        });
        return s;
    }
    void clampp(Placement& p) const {
        p.dx = max(0.0, min(L - p.w, p.dx)); p.dy = max(0.0, min(job.W - p.h, p.dy));
    }

    void refine(int i, Placement& p, double& c, double& mx, double& my, double step, double tol) {
        uniform_real_distribution<double> u(0.0, 1.0);
        // Exact push-out steps: solves the common "one or two shallow contacts" case directly.
        for (int k = 0; k < 6 && c > 0.0; ++k) {
            Placement q = p; q.dx += mx; q.dy += my; clampp(q);
            double ax, ay, d = cost(i, q, c, ax, ay);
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
        for (int k = 0; k < 4 && c > 0.0; ++k) {
            Placement q = p; q.dx += mx; q.dy += my; clampp(q);
            double ax, ay, d = cost(i, q, c, ax, ay);
            if (d < c) { p = q; c = d; mx = ax; my = ay; } else break;
        }
    }

    void move_piece(int i, int n_wide, int n_near) {
        for (const auto& kv : wt[i]) wrow[kv.first] = kv.second;
        Placement cur = it[i];
        double mx, my, c0 = cost(i, cur, 1e300, mx, my);
        if (c0 > 0.0) {
            const PieceDef& pd = job.defs[cur.def_idx];
            bool flip = job.rot_mode == 2 && insts[cur.inst_id].allowed_rot_mask == 3;
            uniform_real_distribution<double> u(0.0, 1.0);
            struct Cand { Placement p; double c, mx, my; };
            Cand top[3]; int nt = 0;
            auto offer = [&](const Placement& p) {
                double bound = nt < 3 ? 1e300 : top[2].c, ax, ay, c = cost(i, p, bound, ax, ay);
                if (nt == 3 && c >= bound) return;
                for (int k = 0; k < nt; ++k)
                    if (top[k].p.rot == p.rot && fabs(top[k].p.dx - p.dx) < 0.05 * pd.w && fabs(top[k].p.dy - p.dy) < 0.05 * pd.h) {
                        if (c >= top[k].c) return;
                        top[k] = {p, c, ax, ay};
                        for (int q = k; q > 0 && top[q].c < top[q - 1].c; --q) swap(top[q], top[q - 1]);
                        return;
                    }
                int k = nt < 3 ? nt++ : 2;
                top[k] = {p, c, ax, ay};
                for (; k > 0 && top[k].c < top[k - 1].c; --k) swap(top[k], top[k - 1]);
            };
            double Rx = max(0.0, L - cur.w), Ry = max(0.0, job.W - cur.h);
            for (int k = 0; k < n_near; ++k) {
                Placement p = cur;
                if (flip && (k & 1)) p.rot = 1 - p.rot;
                double r = 0.5 * u(rng);
                p.dx += (u(rng) - 0.5) * 2.0 * r * max(pd.w, 60.0); p.dy += (u(rng) - 0.5) * 2.0 * r * max(pd.h, 60.0);
                clampp(p); offer(p);
            }
            for (int k = 0; k < n_wide; ++k) {
                Placement p = cur;
                if (flip) p.rot = (int)(rng() & 1);
                p.dx = u(rng) * Rx; p.dy = u(rng) * Ry;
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
        }
        for (const auto& kv : wt[i]) wrow[kv.first] = 1.0f;
    }

    struct Edge { int a, b; double d; };
    double collisions(vector<Edge>& e, vector<int>& who) {
        e.clear(); who.clear();
        double tot = 0.0;
        vector<uint8_t> f(m, 0);
        for (int i = 0; i < m; ++i)
            near(i, it[i], [&](int j, const Placement& q) {
                if (j < i) return true;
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
            int idle = 0;
            while (idle < patience) {
                double tot = collisions(e, who);
                if (e.empty()) { if (left) *left = 0; return true; }
                if (tot < best_tot) {
                    if (tot < 0.98 * best_tot) idle = 0;
                    best_tot = tot; best = it;
                } else ++idle;
                bump(e);
                shuffle(who.begin(), who.end(), rng);
                for (int i : who) {
                    if (stop()) { load(best, L); if (left) *left = best_tot; return false; }
                    move_piece(i, 24, 16);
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

// One worker: shrink the strip a little, separate, repeat. `share` publishes a feasible layout,
// `adopt` replaces (layout, length) with the shared best when that one is shorter.
template <class Share, class Adopt>
void worker(const Job& job, const vector<Instance>& insts, NfpTable& tab, int tid, double ideal_L,
            Clock::time_point deadline, Stats& st, Share share, Adopt adopt) {
    mt19937 rng(424243 + tid * 7907);
    uniform_real_distribution<double> u(0.0, 1.0);
    Separator sep(job, insts, tab, rng);
    vector<Placement> cur; double cur_L = 1e18;
    const bool lock = has_any_locked(insts);
    double rate = (tid % 3 == 0) ? 0.0004 : ((tid % 3 == 1) ? 0.0012 : 0.003);
    int fails = 0;
    vector<Placement> stuck; double stuck_L = 0.0;
    auto stop = [&]() { return Clock::now() >= deadline; };
    while (!stop()) {
        if (adopt(cur, cur_L, cur.empty() || cur_L > 1e17 ? 0.0 : (fails >= 2 ? 0.0 : 0.002 * cur_L))) { fails = 0; stuck.clear(); }
        if (cur.empty()) return;
        double target = max(ideal_L * 1.0001, cur_L * (1.0 - rate));
        double delta = cur_L - target;
        if (delta < 0.02) return;
        vector<Placement> trial;
        if (!stuck.empty() && fails % 3 != 0) {
            // Continue from the least-overlap layout after swapping two large pieces.
            trial = stuck; target = stuck_L;
            vector<int> big;
            double amax = 0;
            for (const auto& p : trial) amax = max(amax, job.defs[p.def_idx].area);
            for (int i = 0; i < (int)trial.size(); ++i) if (!trial[i].locked && job.defs[trial[i].def_idx].area > 0.25 * amax) big.push_back(i);
            for (int t = 0; t < 20 && big.size() > 1; ++t) {
                int a = big[rng() % big.size()], b = big[rng() % big.size()];
                if (trial[a].def_idx == trial[b].def_idx) continue;
                double ax = trial[a].dx + trial[a].w / 2, ay = trial[a].dy + trial[a].h / 2;
                double bx = trial[b].dx + trial[b].w / 2, by = trial[b].dy + trial[b].h / 2;
                if (fabs(ax - bx) > 2500.0) continue;
                trial[a].dx = bx - trial[a].w / 2; trial[a].dy = by - trial[a].h / 2;
                trial[b].dx = ax - trial[b].w / 2; trial[b].dy = ay - trial[b].h / 2;
                break;
            }
        } else {
            trial = cur;
            double cut = lock ? 1e18 : u(rng) * cur_L;
            for (auto& p : trial) if (!p.locked && p.dx + 0.5 * p.w > cut) p.dx -= delta;
        }
        for (auto& p : trial) if (!p.locked) {
            p.dx = max(0.0, min(target - p.w, p.dx)); p.dy = max(0.0, min(job.W - p.h, p.dy));
        }
        bool fits = true;
        for (const auto& p : trial) if (p.w > target || (p.locked && p.dx + p.w > target)) fits = false;
        if (!fits) return;
        sep.load(trial, target);
        st.tries++;
        double left = 0;
        bool ok = sep.separate(40, 3, stop, &left);
        st.evals += sep.evals; sep.evals = 0;
        if (ok && !verify_layout(job.defs, sep.it, job.W, target, VERIFY_GAP)) { st.bad++; ok = false; sep.it.clear(); }
        if (ok) {
            st.ok++;
            cur = sep.it; cur_L = layout_max_x(cur);
            fails = 0; stuck.clear();
            rate = min(0.004, rate * 1.25);
            share(cur, cur_L);
        } else {
            ++fails;
            stuck = sep.it; stuck_L = target;
            if (fails % 3 == 0) { rate = max(0.00005, rate * 0.5); stuck.clear(); }
            if (fails >= 12) { fails = 0; rate = 0.0002 + 0.001 * u(rng); }
        }
    }
}

} // namespace nfps
