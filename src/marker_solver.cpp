#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <limits>
#include <map>
#include <mutex>
#include <numeric>
#include <random>
#include <set>
#include <sstream>
#include <string>
#include <thread>
#include <unordered_map>
#include <utility>
#include <vector>

using namespace std;

static constexpr double SAFE_GAP = 0.004;
static constexpr double VERIFY_GAP = 0.0005;
static constexpr double RASTER_SAFE = 0.05;
static constexpr double LOCK_TOL = 0.02;

struct Pt {
    double x = 0.0, y = 0.0;
};

struct EdgeChunk {
    int start = 0, end = 0;
    double minx = 0, miny = 0, maxx = 0, maxy = 0;
};

struct PolyGeom {
    vector<Pt> verts;
    vector<EdgeChunk> chunks;
    vector<Pt> witness;
    vector<Pt> perim_pts;
    double minx = 0, miny = 0, maxx = 0, maxy = 0;

    void build() {
        int n = (int)verts.size();
        minx = 1e18; miny = 1e18; maxx = -1e18; maxy = -1e18;
        double cx = 0.0, cy = 0.0;
        for (const auto& p : verts) {
            minx = min(minx, p.x); maxx = max(maxx, p.x);
            miny = min(miny, p.y); maxy = max(maxy, p.y);
            cx += p.x; cy += p.y;
        }
        if (n > 0) { cx /= n; cy /= n; }
        chunks.clear();
        const int CS = 8;
        for (int i = 0; i < n; i += CS) {
            EdgeChunk ch;
            ch.start = i;
            ch.end = min(n, i + CS);
            ch.minx = 1e18; ch.miny = 1e18; ch.maxx = -1e18; ch.maxy = -1e18;
            for (int k = ch.start; k < ch.end; ++k) {
                const Pt& a = verts[k];
                const Pt& b = verts[(k + 1 == n) ? 0 : (k + 1)];
                ch.minx = min({ch.minx, a.x, b.x});
                ch.maxx = max({ch.maxx, a.x, b.x});
                ch.miny = min({ch.miny, a.y, b.y});
                ch.maxy = max({ch.maxy, a.y, b.y});
            }
            chunks.push_back(ch);
        }
        witness.clear();
        if (n > 0) {
            int step_v = max(1, n / 8);
            for (int i = 0; i < n && (int)witness.size() < 8; i += step_v) {
                witness.push_back(verts[i]);
            }
            size_t lim = witness.size();
            for (size_t k = 0; k < lim; ++k) {
                witness.push_back({0.65 * witness[k].x + 0.35 * cx, 0.65 * witness[k].y + 0.35 * cy});
            }
            witness.push_back({cx, cy});
        }
        // Build evenly spaced perimeter points (~48 along boundary + 8 interior points) for SDF MTV
        perim_pts.clear();
        if (n > 0) {
            double total_len = 0.0;
            for (int i = 0; i < n; ++i) {
                const Pt& a = verts[i];
                const Pt& b = verts[(i + 1 == n) ? 0 : (i + 1)];
                total_len += hypot(b.x - a.x, b.y - a.y);
            }
            double target_step = max(18.0, total_len / 48.0);
            double acc = 0.0;
            for (int i = 0; i < n && (int)perim_pts.size() < 48; ++i) {
                const Pt& a = verts[i];
                const Pt& b = verts[(i + 1 == n) ? 0 : (i + 1)];
                double el = hypot(b.x - a.x, b.y - a.y);
                if (i == 0 || acc >= target_step) {
                    perim_pts.push_back(a);
                    acc = 0.0;
                }
                if (el > target_step * 1.1) {
                    int nsub = (int)floor(el / target_step);
                    for (int s = 1; s < nsub && (int)perim_pts.size() < 48; ++s) {
                        double t = (double)s / (double)nsub;
                        perim_pts.push_back({a.x + t * (b.x - a.x), a.y + t * (b.y - a.y)});
                    }
                    acc = 0.0;
                } else {
                    acc += el;
                }
            }
            int lim_i = min(8, (int)perim_pts.size());
            int step_i = max(1, (int)perim_pts.size() / max(1, lim_i));
            for (int k = 0; k < (int)perim_pts.size() && (int)perim_pts.size() < 56; k += step_i) {
                perim_pts.push_back({0.65 * perim_pts[k].x + 0.35 * cx, 0.65 * perim_pts[k].y + 0.35 * cy});
            }
        }
    }
};

struct PieceSDF {
    int sw = 0, sh = 0;
    double cell = 2.0;
    vector<float> depth; // mm inside boundary; 0.0 outside

    inline float sample(double lx, double ly) const {
        if (sw <= 0 || sh <= 0) return 0.0f;
        int ix = (int)floor(lx / cell);
        int iy = (int)floor(ly / cell);
        if (ix < 0 || ix >= sw || iy < 0 || iy >= sh) return 0.0f;
        return depth[(size_t)iy * sw + ix];
    }

    inline float sample_clamped(int ix, int iy) const {
        if (ix < 0 || ix >= sw || iy < 0 || iy >= sh) return 0.0f;
        return depth[(size_t)iy * sw + ix];
    }
};

static void edt_1d_fh(const float* f, float* d, int n, vector<int>& v, vector<float>& z) {
    int k = 0;
    v[0] = 0;
    z[0] = -1e20f;
    z[1] = 1e20f;
    for (int q = 1; q < n; ++q) {
        float s = ((f[q] + (float)(q * q)) - (f[v[k]] + (float)(v[k] * v[k]))) / (float)(2 * q - 2 * v[k]);
        while (s <= z[k]) {
            k--;
            s = ((f[q] + (float)(q * q)) - (f[v[k]] + (float)(v[k] * v[k]))) / (float)(2 * q - 2 * v[k]);
        }
        k++;
        v[k] = q;
        z[k] = s;
        z[k + 1] = 1e20f;
    }
    k = 0;
    for (int q = 0; q < n; ++q) {
        while (z[k + 1] < (float)q) k++;
        float dq = (float)(q - v[k]);
        d[q] = dq * dq + f[v[k]];
    }
}

static void build_piece_sdf(const PolyGeom& pg, double w, double h, double cell, PieceSDF& sdf) {
    sdf.cell = cell;
    sdf.sw = max(1, (int)ceil(w / cell));
    sdf.sh = max(1, (int)ceil(h / cell));
    const int sw = sdf.sw, sh = sdf.sh;
    const float INF = 1e15f;
    // Grid stores squared distance to nearest EXTERIOR cell: exterior = 0, interior = INF
    vector<float> grid((size_t)sw * sh, 0.0f);
    const auto& V = pg.verts;
    int nv = (int)V.size();
    vector<double> xs;
    xs.reserve(64);
    for (int r = 0; r < sh; ++r) {
        double wy = (r + 0.5) * cell;
        xs.clear();
        for (int i = 0; i < nv; ++i) {
            const Pt& a = V[i];
            const Pt& b = V[(i + 1 == nv) ? 0 : (i + 1)];
            if ((a.y <= wy && b.y > wy) || (b.y <= wy && a.y > wy))
                xs.push_back(a.x + (wy - a.y) * (b.x - a.x) / (b.y - a.y));
        }
        sort(xs.begin(), xs.end());
        for (size_t k = 0; k + 1 < xs.size(); k += 2) {
            int c0 = max(0, (int)floor(xs[k] / cell));
            int c1 = min(sw - 1, (int)ceil(xs[k + 1] / cell));
            for (int c = c0; c <= c1; ++c) {
                double wx = (c + 0.5) * cell;
                if (wx >= xs[k] && wx <= xs[k + 1]) {
                    grid[(size_t)r * sw + c] = INF;
                }
            }
        }
    }
    int maxdim = max(sw, sh);
    vector<float> f(maxdim), d(maxdim), z(maxdim + 1);
    vector<int> v(maxdim);
    // Transform along X (rows)
    for (int r = 0; r < sh; ++r) {
        for (int c = 0; c < sw; ++c) f[c] = grid[(size_t)r * sw + c];
        edt_1d_fh(f.data(), d.data(), sw, v, z);
        for (int c = 0; c < sw; ++c) grid[(size_t)r * sw + c] = d[c];
    }
    // Transform along Y (columns)
    for (int c = 0; c < sw; ++c) {
        for (int r = 0; r < sh; ++r) f[r] = grid[(size_t)r * sw + c];
        edt_1d_fh(f.data(), d.data(), sh, v, z);
        for (int r = 0; r < sh; ++r) grid[(size_t)r * sw + c] = d[r];
    }
    sdf.depth.resize((size_t)sw * sh);
    for (size_t i = 0; i < grid.size(); ++i) {
        sdf.depth[i] = (grid[i] > 0.0f && grid[i] < INF * 0.5f) ? (float)(sqrt(grid[i]) * cell) : 0.0f;
    }
}

// ---------------- Exact Vector Geometry ----------------
static inline double point_seg_dist_sq(double px, double py, double ax, double ay, double bx, double by) {
    double vx = bx - ax, vy = by - ay;
    double wx = px - ax, wy = py - ay;
    double c1 = vx * wx + vy * wy;
    if (c1 <= 0.0) return wx * wx + wy * wy;
    double c2 = vx * vx + vy * vy;
    if (c2 <= c1) { double dx = px - bx, dy = py - by; return dx * dx + dy * dy; }
    double t = c1 / c2;
    double dx = px - (ax + t * vx), dy = py - (ay + t * vy);
    return dx * dx + dy * dy;
}

static inline double point_box_dist_sq(double px, double py, double x0, double y0, double x1, double y1) {
    double dx = (px < x0) ? (x0 - px) : ((px > x1) ? (px - x1) : 0.0);
    double dy = (py < y0) ? (y0 - py) : ((py > y1) ? (py - y1) : 0.0);
    return dx * dx + dy * dy;
}

static inline bool seg_intersects_box(double ax, double ay, double bx, double by,
                                      double x0, double y0, double x1, double y1) {
    double dx = bx - ax, dy = by - ay;
    double t0 = 0.0, t1 = 1.0;
    auto clip = [&](double p, double q) -> bool {
        if (fabs(p) < 1e-15) return q >= 0.0;
        double r = q / p;
        if (p < 0.0) { if (r > t1) return false; if (r > t0) t0 = r; }
        else { if (r < t0) return false; if (r < t1) t1 = r; }
        return true;
    };
    return clip(-dx, ax - x0) && clip(dx, x1 - ax) && clip(-dy, ay - y0) && clip(dy, y1 - ay);
}

static inline bool box_seg_within(double x0, double y0, double x1, double y1,
                                  double ax, double ay, double bx, double by, double r, double r2) {
    if (max(ax, bx) < x0 - r || min(ax, bx) > x1 + r ||
        max(ay, by) < y0 - r || min(ay, by) > y1 + r) return false;
    if (seg_intersects_box(ax, ay, bx, by, x0, y0, x1, y1)) return true;
    if (point_box_dist_sq(ax, ay, x0, y0, x1, y1) <= r2) return true;
    if (point_box_dist_sq(bx, by, x0, y0, x1, y1) <= r2) return true;
    if (point_seg_dist_sq(x0, y0, ax, ay, bx, by) <= r2) return true;
    if (point_seg_dist_sq(x1, y0, ax, ay, bx, by) <= r2) return true;
    if (point_seg_dist_sq(x0, y1, ax, ay, bx, by) <= r2) return true;
    if (point_seg_dist_sq(x1, y1, ax, ay, bx, by) <= r2) return true;
    return false;
}

static inline double orient2d(double ax, double ay, double bx, double by, double cx, double cy) {
    return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

static inline bool on_seg(double ax, double ay, double bx, double by, double cx, double cy) {
    return bx >= min(ax, cx) - 1e-12 && bx <= max(ax, cx) + 1e-12 &&
           by >= min(ay, cy) - 1e-12 && by <= max(ay, cy) + 1e-12;
}

static inline bool seg_intersect(double ax, double ay, double bx, double by,
                                 double cx, double cy, double dx, double dy) {
    double o1 = orient2d(ax, ay, bx, by, cx, cy);
    double o2 = orient2d(ax, ay, bx, by, dx, dy);
    double o3 = orient2d(cx, cy, dx, dy, ax, ay);
    double o4 = orient2d(cx, cy, dx, dy, bx, by);
    if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) &&
        ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true;
    if (fabs(o1) <= 1e-12 && on_seg(ax, ay, cx, cy, bx, by)) return true;
    if (fabs(o2) <= 1e-12 && on_seg(ax, ay, dx, dy, bx, by)) return true;
    if (fabs(o3) <= 1e-12 && on_seg(cx, cy, ax, ay, dx, dy)) return true;
    if (fabs(o4) <= 1e-12 && on_seg(cx, cy, bx, by, dx, dy)) return true;
    return false;
}

static inline bool point_in_poly(double px, double py, const vector<Pt>& poly) {
    bool inside = false;
    size_t n = poly.size();
    for (size_t i = 0, j = n - 1; i < n; j = i++) {
        double xi = poly[i].x, yi = poly[i].y;
        double xj = poly[j].x, yj = poly[j].y;
        if (((yi > py) != (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi))
            inside = !inside;
    }
    return inside;
}

static bool polys_too_close(const PolyGeom& g1, double dx1, double dy1,
                            const PolyGeom& g2, double dx2, double dy2, double min_gap) {
    double ox = dx2 - dx1, oy = dy2 - dy1;
    if (g2.maxx + ox + min_gap <= g1.minx || g1.maxx + min_gap <= g2.minx + ox ||
        g2.maxy + oy + min_gap <= g1.miny || g1.maxy + min_gap <= g2.miny + oy)
        return false;

    double gap2 = min_gap * min_gap;
    const auto& p1 = g1.verts;
    const auto& p2 = g2.verts;
    int n1 = (int)p1.size(), n2 = (int)p2.size();

    for (const auto& c1 : g1.chunks) {
        for (const auto& c2 : g2.chunks) {
            if (c2.maxx + ox + min_gap <= c1.minx || c1.maxx + min_gap <= c2.minx + ox ||
                c2.maxy + oy + min_gap <= c1.miny || c1.maxy + min_gap <= c2.miny + oy)
                continue;
            for (int i = c1.start; i < c1.end; ++i) {
                double ax = p1[i].x, ay = p1[i].y;
                const Pt& pb = p1[(i + 1 == n1) ? 0 : (i + 1)];
                double bx = pb.x, by = pb.y;
                double minx1 = min(ax, bx) - min_gap, maxx1 = max(ax, bx) + min_gap;
                double miny1 = min(ay, by) - min_gap, maxy1 = max(ay, by) + min_gap;
                for (int j = c2.start; j < c2.end; ++j) {
                    double cx = p2[j].x + ox, cy = p2[j].y + oy;
                    const Pt& pd = p2[(j + 1 == n2) ? 0 : (j + 1)];
                    double dx = pd.x + ox, dy = pd.y + oy;
                    if (max(cx, dx) < minx1 || min(cx, dx) > maxx1 ||
                        max(cy, dy) < miny1 || min(cy, dy) > maxy1)
                        continue;
                    if (seg_intersect(ax, ay, bx, by, cx, cy, dx, dy)) return true;
                    if (min_gap > 0.0) {
                        if (point_seg_dist_sq(ax, ay, cx, cy, dx, dy) < gap2) return true;
                        if (point_seg_dist_sq(bx, by, cx, cy, dx, dy) < gap2) return true;
                        if (point_seg_dist_sq(cx, cy, ax, ay, bx, by) < gap2) return true;
                        if (point_seg_dist_sq(dx, dy, ax, ay, bx, by) < gap2) return true;
                    }
                }
            }
        }
    }
    if (n1 > 0 && point_in_poly(p1[0].x - ox, p1[0].y - oy, p2)) return true;
    if (n2 > 0 && point_in_poly(p2[0].x + ox, p2[0].y + oy, p1)) return true;
    return false;
}

static double exact_poly_dist(const PolyGeom& g1, double dx1, double dy1,
                              const PolyGeom& g2, double dx2, double dy2) {
    if (polys_too_close(g1, dx1, dy1, g2, dx2, dy2, 0.0)) return 0.0;
    double ox = dx2 - dx1, oy = dy2 - dy1;
    double best2 = 1e30;
    const auto& p1 = g1.verts;
    const auto& p2 = g2.verts;
    int n1 = (int)p1.size(), n2 = (int)p2.size();
    for (int i = 0; i < n1; ++i) {
        double ax = p1[i].x, ay = p1[i].y;
        const Pt& pb = p1[(i + 1 == n1) ? 0 : (i + 1)];
        double bx = pb.x, by = pb.y;
        for (int j = 0; j < n2; ++j) {
            double cx = p2[j].x + ox, cy = p2[j].y + oy;
            const Pt& pd = p2[(j + 1 == n2) ? 0 : (j + 1)];
            double dx = pd.x + ox, dy = pd.y + oy;
            best2 = min(best2, point_seg_dist_sq(ax, ay, cx, cy, dx, dy));
            best2 = min(best2, point_seg_dist_sq(cx, cy, ax, ay, bx, by));
        }
    }
    return sqrt(best2);
}

static double sdf_penetration_mtv(const PolyGeom& ga, const PieceSDF& sa, double ax, double ay, double aw, double ah,
                                  const PolyGeom& gb, const PieceSDF& sb, double bx, double by, double bw, double bh,
                                  double& push_ax, double& push_ay) {
    push_ax = 0.0; push_ay = 0.0;
    if (ax + aw + SAFE_GAP <= bx || bx + bw + SAFE_GAP <= ax ||
        ay + ah + SAFE_GAP <= by || by + bh + SAFE_GAP <= ay) return 0.0;

    double ox = bx - ax, oy = by - ay;
    double max_d = 0.0, sum_d = 0.0;
    int hits = 0;

    // Fast O(perim) SDF probe FIRST: if max_d >= 3.2mm (> sqrt(2)*cell), overlap is guaranteed without O(V1*V2) seg check!
    for (const auto& wp : ga.perim_pts) {
        double lx = wp.x - ox, ly = wp.y - oy;
        if (lx < 0.0 || lx > bw || ly < 0.0 || ly > bh) continue;
        float d = sb.sample(lx, ly);
        if (d > 0.0f) {
            hits++;
            sum_d += d;
            if (d > max_d) max_d = d;
            int ix = (int)floor(lx / sb.cell);
            int iy = (int)floor(ly / sb.cell);
            float gx = sb.sample_clamped(ix - 1, iy) - sb.sample_clamped(ix + 1, iy);
            float gy = sb.sample_clamped(ix, iy - 1) - sb.sample_clamped(ix, iy + 1);
            double gl = hypot(gx, gy);
            if (gl > 1e-4) {
                double w = (double)d + 0.5;
                push_ax += w * (gx / gl);
                push_ay += w * (gy / gl);
            }
        }
    }
    for (const auto& wp : gb.perim_pts) {
        double lx = wp.x + ox, ly = wp.y + oy;
        if (lx < 0.0 || lx > aw || ly < 0.0 || ly > ah) continue;
        float d = sa.sample(lx, ly);
        if (d > 0.0f) {
            hits++;
            sum_d += d;
            if (d > max_d) max_d = d;
            int ix = (int)floor(lx / sa.cell);
            int iy = (int)floor(ly / sa.cell);
            float gx = sa.sample_clamped(ix + 1, iy) - sa.sample_clamped(ix - 1, iy);
            float gy = sa.sample_clamped(ix, iy + 1) - sa.sample_clamped(ix, iy - 1);
            double gl = hypot(gx, gy);
            if (gl > 1e-4) {
                double w = (double)d + 0.5;
                push_ax += w * (gx / gl);
                push_ay += w * (gy / gl);
            }
        }
    }

    if (max_d < 3.25) {
        if (!polys_too_close(ga, ax, ay, gb, bx, by, SAFE_GAP)) {
            push_ax = 0.0; push_ay = 0.0;
            return 0.0;
        }
    }

    if (hits == 0 || max_d == 0.0) {
        double acx = ax + 0.5 * aw, acy = ay + 0.5 * ah;
        double bcx = bx + 0.5 * bw, bcy = by + 0.5 * bh;
        double vx = acx - bcx, vy = acy - bcy;
        double vd = hypot(vx, vy);
        if (vd > 1e-6) { push_ax = vx / vd; push_ay = vy / vd; }
        return 0.05;
    }
    return 0.05 + 2.5 * max_d + 0.30 * sum_d;
}

static double poly_area(const vector<Pt>& pts) {
    double s = 0.0;
    size_t n = pts.size();
    for (size_t i = 0; i < n; ++i) {
        const Pt& a = pts[i];
        const Pt& b = pts[(i + 1) % n];
        s += a.x * b.y - b.x * a.y;
    }
    return 0.5 * fabs(s);
}

// ---------------- Minimal JSON Parser ----------------
struct JsonParser {
    const string& s;
    size_t i = 0;
    explicit JsonParser(const string& str) : s(str) {}

    void skip() {
        while (i < s.size() && (s[i] == ' ' || s[i] == '\n' || s[i] == '\r' || s[i] == '\t')) i++;
    }
    bool match(char c) {
        skip();
        if (i < s.size() && s[i] == c) { i++; return true; }
        return false;
    }
    void expect(char c) {
        skip();
        if (i >= s.size() || s[i] != c) {
            cerr << "JSON parse error: expected '" << c << "' at pos " << i << "\n";
            exit(1);
        }
        i++;
    }
    string parse_string() {
        expect('"');
        string out;
        while (i < s.size() && s[i] != '"') {
            if (s[i] == '\\' && i + 1 < s.size()) {
                i++;
                char esc = s[i++];
                if (esc == 'n') out.push_back('\n');
                else if (esc == 'r') out.push_back('\r');
                else if (esc == 't') out.push_back('\t');
                else out.push_back(esc);
            } else {
                out.push_back(s[i++]);
            }
        }
        expect('"');
        return out;
    }
    double parse_number() {
        skip();
        size_t start = i;
        if (i < s.size() && (s[i] == '-' || s[i] == '+')) i++;
        while (i < s.size() && (isdigit((unsigned char)s[i]) || s[i] == '.' || s[i] == 'e' || s[i] == 'E' || s[i] == '-' || s[i] == '+')) {
            if ((s[i] == '-' || s[i] == '+') && i > start && s[i - 1] != 'e' && s[i - 1] != 'E') break;
            i++;
        }
        return stod(s.substr(start, i - start));
    }
    void skip_value() {
        skip();
        if (i >= s.size()) return;
        if (s[i] == '"') { parse_string(); }
        else if (s[i] == '{') {
            i++;
            if (!match('}')) {
                do { parse_string(); expect(':'); skip_value(); } while (match(','));
                expect('}');
            }
        } else if (s[i] == '[') {
            i++;
            if (!match(']')) {
                do { skip_value(); } while (match(','));
                expect(']');
            }
        } else {
            while (i < s.size() && s[i] != ',' && s[i] != '}' && s[i] != ']' && !isspace((unsigned char)s[i])) i++;
        }
    }
};

// ---------------- Data Structures ----------------
struct RasterMask {
    int pw = 0, ph = 0, nwords = 0;
    vector<uint64_t> mask;
    vector<uint64_t> halo;
    vector<int> col_order;

    void build_col_order() {
        col_order.clear();
        vector<int> non_empty;
        for (int c = 0; c < pw; ++c) {
            uint64_t any = 0;
            for (int w = 0; w < nwords; ++w) any |= mask[(size_t)c * nwords + w];
            if (any) non_empty.push_back(c);
        }
        vector<uint8_t> used(pw, 0);
        auto add = [&](int c) {
            if (c >= 0 && c < pw && !used[c]) { col_order.push_back(c); used[c] = 1; }
        };
        if (!non_empty.empty()) {
            add(non_empty[non_empty.size() / 2]);
            add(non_empty[0]);
            add(non_empty.back());
            add(non_empty[non_empty.size() / 4]);
            add(non_empty[(non_empty.size() * 3) / 4]);
            for (int c : non_empty) add(c);
        }
        // Build 1-cell outer halo bitmask for POPCNT contact scoring
        vector<uint64_t> dil((size_t)pw * nwords, 0ULL);
        for (int c = 0; c < pw; ++c) {
            for (int w = 0; w < nwords; ++w) {
                uint64_t m = mask[(size_t)c * nwords + w];
                if (!m) continue;
                uint64_t v = m | (m << 1) | (m >> 1);
                for (int dc = max(0, c - 1); dc <= min(pw - 1, c + 1); ++dc) {
                    dil[(size_t)dc * nwords + w] |= v;
                    if (w + 1 < nwords && (m >> 63)) dil[(size_t)dc * nwords + w + 1] |= 1ULL;
                    if (w > 0 && (m & 1ULL)) dil[(size_t)dc * nwords + w - 1] |= (1ULL << 63);
                }
            }
        }
        halo.resize((size_t)pw * nwords);
        for (size_t k = 0; k < halo.size(); ++k) halo[k] = dil[k] & ~mask[k];
    }
};

struct PieceDef {
    string id;
    string size;
    int quantity = 1;
    vector<Pt> orig_verts;
    double area = 0.0;
    PolyGeom geom[2];
    PieceSDF sdf[2];
    double shift_x[2] = {0.0, 0.0};
    double shift_y[2] = {0.0, 0.0};
    double centroid_x[2] = {0.0, 0.0};
    double w = 0.0, h = 0.0;
    double bbox_waste = 0.0;
    double fill = 1.0;
    double bot_fill[2] = {0.5, 0.5};
    double top_fill[2] = {0.5, 0.5};
    double left_fill[2] = {0.5, 0.5};
    double right_fill[2] = {0.5, 0.5};
    RasterMask rm[2];           // outer 1.5 mm (pair coarse sweep only)
    RasterMask rm_stamp[2];     // inner 1.0 mm (shrink = 0.72 * cell)
    RasterMask rm_query[2];     // inner 1.0 mm (shrink = 0.02 mm)
    RasterMask rm_fine_stamp[2];// inner 0.75 mm (shrink = 0.72 * fine_cell)
    RasterMask rm_fine_query[2];// inner 0.75 mm (shrink = 0.02 mm)
    RasterMask rm_sp[2];        // inner 2.0 mm (shrink = 0.30 mm) for Sparrow pocket scan
};

struct LockedInput {
    int set_id = -1;
    string size;
    string piece_id;
    vector<Pt> verts;
};

struct Job {
    double W = 1500.0;
    double max_table_length = 1e9;
    int rot_mode = 2; // 0 = ALL_ONE_WAY, 1 = SET_ONE_WAY, 2 = FREE_180
    map<string, int> ratio;
    vector<PieceDef> defs;
    unordered_map<string, int> piece_rotations;
    vector<LockedInput> locked_inputs;
    double total_area = 0.0;
};

struct Instance {
    int inst_id = 0;
    int def_idx = 0;
    int set_id = 1;
    string size;
    string piece_id;
    bool locked = false;
    int locked_rot = 0;
    double locked_dx = 0.0, locked_dy = 0.0;
    int allowed_rot_mask = 3; // bit0 = 0 deg, bit1 = 180 deg
};

struct Placement {
    int inst_id = 0;
    int def_idx = 0;
    int set_id = 1;
    int rot = 0; // 0 or 1
    double dx = 0.0, dy = 0.0;
    double w = 0.0, h = 0.0;
    bool locked = false;
};

struct PairCluster {
    bool valid = false;
    int d1 = 0, r1 = 0;
    int d2 = 0, r2 = 0;
    bool same_set = false;
    double off1_x = 0.0, off1_y = 0.0;
    double off2_x = 0.0, off2_y = 0.0;
    double exact_w = 0.0, exact_h = 0.0;
    double fill_ratio = 0.0;
    double eff_cost = 1e30;
    RasterMask comb;
};

static inline void rasterize_poly_inner(const PolyGeom& pg, double w, double h, double cell, double shrink_mm, RasterMask& rm) {
    rm.pw = max(1, (int)ceil(w / cell));
    rm.ph = max(1, (int)ceil(h / cell));
    rm.nwords = (rm.ph + 63) / 64;
    rm.mask.assign((size_t)rm.pw * rm.nwords, 0ULL);

    auto set_bit = [&](int c, int r) {
        if (c >= 0 && c < rm.pw && r >= 0 && r < rm.ph)
            rm.mask[(size_t)c * rm.nwords + (r >> 6)] |= (1ULL << (r & 63));
    };
    auto clear_bit = [&](int c, int r) {
        if (c >= 0 && c < rm.pw && r >= 0 && r < rm.ph)
            rm.mask[(size_t)c * rm.nwords + (r >> 6)] &= ~(1ULL << (r & 63));
    };

    const auto& V = pg.verts;
    int n = (int)V.size();
    vector<double> xs;
    xs.reserve(64);
    for (int r = 0; r < rm.ph; ++r) {
        double wy = (r + 0.5) * cell;
        xs.clear();
        for (int i = 0; i < n; ++i) {
            const Pt& a = V[i];
            const Pt& b = V[(i + 1 == n) ? 0 : (i + 1)];
            if ((a.y <= wy && b.y > wy) || (b.y <= wy && a.y > wy))
                xs.push_back(a.x + (wy - a.y) * (b.x - a.x) / (b.y - a.y));
        }
        sort(xs.begin(), xs.end());
        for (size_t k = 0; k + 1 < xs.size(); k += 2) {
            double x_lo = xs[k] + shrink_mm;
            double x_hi = xs[k + 1] - shrink_mm;
            if (x_lo > x_hi) continue;
            int c0 = max(0, (int)floor(x_lo / cell));
            int c1 = min(rm.pw - 1, (int)ceil(x_hi / cell));
            for (int c = c0; c <= c1; ++c) {
                double wx = (c + 0.5) * cell;
                if (wx >= x_lo && wx <= x_hi) set_bit(c, r);
            }
        }
    }
    if (shrink_mm > 0.0) {
        double s2 = shrink_mm * shrink_mm;
        int mc = (int)ceil(shrink_mm / cell) + 1;
        for (int i = 0; i < n; ++i) {
            const Pt& a = V[i];
            const Pt& b = V[(i + 1 == n) ? 0 : (i + 1)];
            int c0 = max(0, (int)floor(min(a.x, b.x) / cell) - mc);
            int c1 = min(rm.pw - 1, (int)ceil(max(a.x, b.x) / cell) + mc);
            int r0 = max(0, (int)floor(min(a.y, b.y) / cell) - mc);
            int r1 = min(rm.ph - 1, (int)ceil(max(a.y, b.y) / cell) + mc);
            for (int c = c0; c <= c1; ++c) {
                double wx = (c + 0.5) * cell;
                for (int r = r0; r <= r1; ++r) {
                    if (!(rm.mask[(size_t)c * rm.nwords + (r >> 6)] & (1ULL << (r & 63)))) continue;
                    double wy = (r + 0.5) * cell;
                    if (point_seg_dist_sq(wx, wy, a.x, a.y, b.x, b.y) < s2) clear_bit(c, r);
                }
            }
        }
    }
    rm.build_col_order();
}

static inline void rasterize_poly(const PolyGeom& pg, double w, double h, double cell, double r_safe, RasterMask& rm) {
    int pad = (int)ceil(r_safe / cell);
    rm.pw = (int)ceil(w / cell) + 2 * pad + 1;
    rm.ph = (int)ceil(h / cell) + 2 * pad + 1;
    rm.nwords = (rm.ph + 63) / 64;
    rm.mask.assign((size_t)rm.pw * rm.nwords, 0ULL);

    auto set_bit = [&](int c, int r) {
        if (c >= 0 && c < rm.pw && r >= 0 && r < rm.ph)
            rm.mask[(size_t)c * rm.nwords + (r >> 6)] |= (1ULL << (r & 63));
    };

    const auto& V = pg.verts;
    int n = (int)V.size();
    vector<double> xs;
    xs.reserve(64);
    for (int r = 0; r < rm.ph; ++r) {
        double wy = (r - pad + 0.5) * cell;
        xs.clear();
        for (int i = 0; i < n; ++i) {
            const Pt& a = V[i];
            const Pt& b = V[(i + 1 == n) ? 0 : (i + 1)];
            if ((a.y <= wy && b.y > wy) || (b.y <= wy && a.y > wy))
                xs.push_back(a.x + (wy - a.y) * (b.x - a.x) / (b.y - a.y));
        }
        sort(xs.begin(), xs.end());
        for (size_t k = 0; k + 1 < xs.size(); k += 2) {
            int c0 = max(0, (int)floor(xs[k] / cell) + pad);
            int c1 = min(rm.pw - 1, (int)ceil(xs[k + 1] / cell) + pad);
            for (int c = c0; c <= c1; ++c) {
                double wx = (c - pad + 0.5) * cell;
                if (wx >= xs[k] && wx <= xs[k + 1]) set_bit(c, r);
            }
        }
    }
    double r2 = r_safe * r_safe;
    int mc = (int)ceil(r_safe / cell) + 1;
    for (int i = 0; i < n; ++i) {
        const Pt& a = V[i];
        const Pt& b = V[(i + 1 == n) ? 0 : (i + 1)];
        int c0 = max(0, (int)floor(min(a.x, b.x) / cell) + pad - mc);
        int c1 = min(rm.pw - 1, (int)ceil(max(a.x, b.x) / cell) + pad + mc);
        int r0 = max(0, (int)floor(min(a.y, b.y) / cell) + pad - mc);
        int r1 = min(rm.ph - 1, (int)ceil(max(a.y, b.y) / cell) + pad + mc);
        for (int c = c0; c <= c1; ++c) {
            double x0 = (c - pad) * cell, x1 = x0 + cell;
            for (int r = r0; r <= r1; ++r) {
                if (rm.mask[(size_t)c * rm.nwords + (r >> 6)] & (1ULL << (r & 63))) continue;
                double y0 = (r - pad) * cell, y1 = y0 + cell;
                if (box_seg_within(x0, y0, x1, y1, a.x, a.y, b.x, b.y, r_safe, r2)) set_bit(c, r);
            }
        }
    }
    rm.build_col_order();
}

static bool masks_overlap_offset(const RasterMask& a, const RasterMask& b, int dx, int dy) {
    for (int cb : b.col_order) {
        int ca = cb + dx;
        if (ca < 0 || ca >= a.pw) continue;
        const uint64_t* ma = a.mask.data() + (size_t)ca * a.nwords;
        const uint64_t* mb = b.mask.data() + (size_t)cb * b.nwords;
        for (int wb = 0; wb < b.nwords; ++wb) {
            uint64_t m = mb[wb];
            if (!m) continue;
            int bit_pos = (wb << 6) + dy;
            if (bit_pos >= 0) {
                int wa = bit_pos >> 6, sh = bit_pos & 63;
                if (wa < a.nwords && (ma[wa] & (m << sh))) return true;
                if (sh > 0 && wa + 1 < a.nwords && (ma[wa + 1] & (m >> (64 - sh)))) return true;
            } else {
                int sr = -bit_pos;
                if (sr < 64 && a.nwords > 0 && (ma[0] & (m >> sr))) return true;
            }
        }
    }
    return false;
}

static void build_comb_mask(const vector<PieceDef>& defs, PairCluster& pc, double cell, bool use_query) {
    const auto& a = use_query ? defs[pc.d1].rm_query[pc.r1] : defs[pc.d1].rm[pc.r1];
    const auto& b = use_query ? defs[pc.d2].rm_query[pc.r2] : defs[pc.d2].rm[pc.r2];
    int sh1_x = max(0, (int)llround(pc.off1_x / cell));
    int sh1_y = max(0, (int)llround(pc.off1_y / cell));
    int sh2_x = max(0, (int)llround(pc.off2_x / cell));
    int sh2_y = max(0, (int)llround(pc.off2_y / cell));
    auto& comb = pc.comb;
    comb.pw = max(sh1_x + a.pw, sh2_x + b.pw) + 1;
    comb.ph = max(sh1_y + a.ph, sh2_y + b.ph) + 1;
    comb.nwords = (comb.ph + 63) / 64;
    comb.mask.assign((size_t)comb.pw * comb.nwords, 0ULL);

    auto or_into = [&](const RasterMask& src, int gx, int gy) {
        int word_off = gy >> 6, bit_off = gy & 63, rshift = 64 - bit_off;
        for (int c = 0; c < src.pw; ++c) {
            const uint64_t* sm = src.mask.data() + (size_t)c * src.nwords;
            uint64_t* dm = comb.mask.data() + (size_t)(c + gx) * comb.nwords + word_off;
            for (int w = 0; w < src.nwords; ++w) {
                uint64_t m = sm[w];
                if (!m) continue;
                dm[w] |= (m << bit_off);
                if (bit_off > 0 && word_off + w + 1 < comb.nwords) dm[w + 1] |= (m >> rshift);
            }
        }
    };
    or_into(a, sh1_x, sh1_y);
    or_into(b, sh2_x, sh2_y);
    comb.build_col_order();
}

static PairCluster flip_pair_cluster(const PairCluster& pc, const vector<PieceDef>& defs, double query_cell) {
    PairCluster f;
    f.valid = pc.valid;
    if (!f.valid) return f;
    f.d1 = pc.d1; f.r1 = 1 - pc.r1;
    f.d2 = pc.d2; f.r2 = 1 - pc.r2;
    f.same_set = pc.same_set;
    const auto& p1 = defs[pc.d1];
    const auto& p2 = defs[pc.d2];
    f.off1_x = max(0.0, pc.exact_w - pc.off1_x - p1.w);
    f.off1_y = max(0.0, pc.exact_h - pc.off1_y - p1.h);
    f.off2_x = max(0.0, pc.exact_w - pc.off2_x - p2.w);
    f.off2_y = max(0.0, pc.exact_h - pc.off2_y - p2.h);
    f.exact_w = pc.exact_w;
    f.exact_h = pc.exact_h;
    f.fill_ratio = pc.fill_ratio;
    f.eff_cost = pc.eff_cost;
    build_comb_mask(defs, f, query_cell, true);
    return f;
}

static vector<PairCluster> build_pair_clusters_multi(const vector<PieceDef>& defs, int d1, int r1, int d2, int r2,
                                                     bool same_set, double coarse_cell, double query_cell,
                                                     double max_W, double min_improve = 1.03) {
    (void)coarse_cell;
    vector<PairCluster> results;
    const auto& p1 = defs[d1];
    const auto& p2 = defs[d2];
    const double scan_cell = query_cell;
    const auto& a = p1.rm_stamp[r1];
    const auto& b = p2.rm_stamp[r2];

    double single_fill = (p1.area + p2.area) / max(1.0, p1.w * p1.h + p2.w * p2.h);
    double max_single_w = max(p1.w, p2.w);
    double max_single_h = max(p1.h, p2.h);
    int bw_a = (int)ceil(p1.w / scan_cell), bh_a = (int)ceil(p1.h / scan_cell);
    int bw_b = (int)ceil(p2.w / scan_cell), bh_b = (int)ceil(p2.h / scan_cell);

    struct CoarseHit { double cost; int dx, dy; int niche; };
    // 4 geometric niches:
    //  0: best overall bbox cost (dy >= 0)
    //  1: best overall bbox cost (dy < 0, opposite Y-polarity twin for 3/4-piece 0+180+0 chains!)
    //  2: slim-height horizontal shingle (min ch*1000 + cw, ch <= 1.25*max_single_h, cw <= 1.58*max_single_w)
    //  3: narrow-width vertical stack (min cw*1000 + ch, cw <= 1.12*max_single_w)
    vector<CoarseHit> niche_hits[4];
    int coarse_step = (max({bw_a, bh_a, bw_b, bh_b}) > 350) ? 5 : 3;

    auto push_niche = [&](int ni, double sc, int dx, int dy, size_t cap) {
        auto& v = niche_hits[ni];
        if (v.size() >= cap && sc >= v.back().cost) return;
        v.push_back({sc, dx, dy, ni});
        sort(v.begin(), v.end(), [](const CoarseHit& x, const CoarseHit& y) { return x.cost < y.cost; });
        if (v.size() > cap) v.pop_back();
    };

    for (int dy = -bh_b; dy <= bh_a; dy += coarse_step) {
        double y_min = min(0.0, dy * scan_cell), y_max = max(p1.h, dy * scan_cell + p2.h);
        double ch = y_max - y_min;
        if (ch > max_W) continue;
        for (int dx = -bw_b; dx <= bw_a; dx += coarse_step) {
            double x_min = min(0.0, dx * scan_cell), x_max = max(p1.w, dx * scan_cell + p2.w);
            double cw = x_max - x_min;
            double ar = cw * ch;
            double base_cost = ar * (1.0 + 0.16 * max(0.0, cw / max(1.0, max_single_w) - 1.10));
            int pol = (dy >= 0) ? 0 : 1;
            bool want_pol = (niche_hits[pol].size() < 3 || base_cost < niche_hits[pol].back().cost);
            double slim_sc = ch * (max_single_w * 1.5) + cw * (0.25 * max_single_h);
            bool want_slim = (ch <= 1.26 * max_single_h && cw <= 1.58 * max_single_w &&
                              (niche_hits[2].size() < 2 || slim_sc < niche_hits[2].back().cost));
            double nar_sc = cw * (max_W * 1.5) + ch * (0.25 * max_single_w);
            bool want_nar = (cw <= 1.12 * max_single_w &&
                             (niche_hits[3].size() < 2 || nar_sc < niche_hits[3].back().cost));
            if (!want_pol && !want_slim && !want_nar) continue;
            if (!masks_overlap_offset(a, b, dx, dy)) {
                if (want_pol) push_niche(pol, base_cost, dx, dy, 3);
                if (want_slim) push_niche(2, slim_sc, dx, dy, 2);
                if (want_nar) push_niche(3, nar_sc, dx, dy, 2);
            }
        }
    }

    vector<CoarseHit> all_hits;
    for (int ni = 0; ni < 4; ++ni) {
        for (const auto& h : niche_hits[ni]) {
            bool dup = false;
            for (const auto& ex : all_hits) {
                if (ex.niche == h.niche && abs(ex.dx - h.dx) <= coarse_step && abs(ex.dy - h.dy) <= coarse_step) {
                    dup = true; break;
                }
            }
            if (!dup) all_hits.push_back(h);
        }
    }
    if (all_hits.empty()) return results;

    auto resolve_exact_pair = [&](double& ox1, double& oy1, double& ox2, double& oy2) -> bool {
        if (!polys_too_close(p1.geom[r1], ox1, oy1, p2.geom[r2], ox2, oy2, SAFE_GAP)) return true;
        const double dirs8[8][2] = {{0,1},{0,-1},{-1,0},{1,0},{-1,1},{1,1},{-1,-1},{1,-1}};
        for (double dist : {0.015, 0.04, 0.15, 0.4, 0.9, 1.8, 3.2}) {
            for (const auto& dv : dirs8) {
                if (!polys_too_close(p1.geom[r1], ox1, oy1, p2.geom[r2], ox2 + dv[0] * dist, oy2 + dv[1] * dist, SAFE_GAP)) {
                    ox2 += dv[0] * dist; oy2 += dv[1] * dist;
                    return true;
                }
            }
        }
        return false;
    };

    const double sdirs[8][2] = {
        {-1.0, 0.0}, {1.0, 0.0}, {0.0, -1.0}, {0.0, 1.0},
        {-0.70710678, -0.70710678}, {-0.70710678, 0.70710678},
        {0.70710678, -0.70710678}, {0.70710678, 0.70710678}
    };

    auto niche_obj = [&](int ni, double cw, double ch) -> double {
        if (ni == 2) return ch * (max_single_w * 1.5) + cw * (0.25 * max_single_h);
        if (ni == 3) return cw * (max_W * 1.5) + ch * (0.25 * max_single_w);
        return cw * ch * (1.0 + 0.16 * max(0.0, cw / max(1.0, max_single_w) - 1.10));
    };

    double best_niche_sc[4] = {1e30, 1e30, 1e30, 1e30};
    PairCluster best_niche_pc[4];

    for (const auto& th : all_hits) {
        int cdx = th.dx, cdy = th.dy, ni = th.niche;
        int loc_dx = cdx, loc_dy = cdy;
        double loc_cost = 1e30;
        for (int dy = cdy - coarse_step; dy <= cdy + coarse_step; ++dy) {
            if (ni == 0 && dy < -1) continue;
            if (ni == 1 && dy > 1) continue;
            double y_min = min(0.0, dy * scan_cell), y_max = max(p1.h, dy * scan_cell + p2.h);
            double ch = y_max - y_min;
            if (ch > max_W) continue;
            for (int dx = cdx - coarse_step; dx <= cdx + coarse_step; ++dx) {
                double x_min = min(0.0, dx * scan_cell), x_max = max(p1.w, dx * scan_cell + p2.w);
                double cw = x_max - x_min;
                double cost = niche_obj(ni, cw, ch);
                if (cost >= loc_cost) continue;
                if (!masks_overlap_offset(a, b, dx, dy)) {
                    loc_cost = cost; loc_dx = dx; loc_dy = dy;
                }
            }
        }
        int mgx = min(0, loc_dx), mgy = min(0, loc_dy);
        double ox1 = (-mgx) * scan_cell, oy1 = (-mgy) * scan_cell;
        double ox2 = (loc_dx - mgx) * scan_cell, oy2 = (loc_dy - mgy) * scan_cell;
        if (!resolve_exact_pair(ox1, oy1, ox2, oy2)) continue;

        auto eval_niche = [&](double tx2, double ty2, double& cw_out, double& ch_out) -> double {
            double x0 = min(ox1, tx2), y0 = min(oy1, ty2);
            double x1 = max(ox1 + p1.w, tx2 + p2.w), y1 = max(oy1 + p1.h, ty2 + p2.h);
            cw_out = x1 - x0; ch_out = y1 - y0;
            return niche_obj(ni, cw_out, ch_out);
        };
        for (int pass = 0; pass < 2; ++pass) {
            for (int d = 0; d < 8; ++d) {
                double cw_c = 0, ch_c = 0;
                double cur_sc = eval_niche(ox2, oy2, cw_c, ch_c);
                double st = 2.0 * scan_cell;
                for (int it = 0; it < 16 && st >= 0.01; ++it) {
                    double nx2 = ox2 + sdirs[d][0] * st;
                    double ny2 = oy2 + sdirs[d][1] * st;
                    double cw_n = 0, ch_n = 0;
                    double nsc = eval_niche(nx2, ny2, cw_n, ch_n);
                    if (ch_n <= max_W && nsc <= cur_sc + 1e-6 &&
                        !polys_too_close(p1.geom[r1], ox1, oy1, p2.geom[r2], nx2, ny2, SAFE_GAP)) {
                        ox2 = nx2; oy2 = ny2; cur_sc = nsc;
                    } else {
                        st *= 0.5;
                    }
                }
            }
        }
        double mnx = min(ox1, ox2), mny = min(oy1, oy2);
        ox1 -= mnx; ox2 -= mnx; oy1 -= mny; oy2 -= mny;
        double cw = max(ox1 + p1.w, ox2 + p2.w);
        double ch = max(oy1 + p1.h, oy2 + p2.h);
        if (ch > max_W) continue;

        double fill = (p1.area + p2.area) / max(1.0, cw * ch);
        double big_box = max(p1.w * p1.h, p2.w * p2.h);
        bool bbox_tuck_ok = (min(p1.area, p2.area) < 0.50 * max(p1.area, p2.area)) &&
                            (cw <= max_single_w * 1.035 && ch <= max_single_h * 1.045 && cw * ch <= big_box * 1.045);
        bool span_shrink_ok = (ch <= 0.95 * (p1.h + p2.h) && cw <= 1.05 * max_single_w) ||
                              (cw <= 0.95 * (p1.w + p2.w) && ch <= 1.05 * max_single_h);
        bool slim_shingle_ok = (ni == 2 && ch <= 1.24 * max_single_h && cw <= 1.56 * max_single_w && fill >= single_fill * 1.005);
        double req_imp = (single_fill >= 0.85 && span_shrink_ok) ? 1.02 : min_improve;
        if (!bbox_tuck_ok && !slim_shingle_ok && fill < single_fill * req_imp &&
            !(single_fill >= 0.85 && span_shrink_ok && fill >= single_fill * 1.015)) continue;

        double final_nsc = niche_obj(ni, cw, ch);
        if (final_nsc < best_niche_sc[ni]) {
            best_niche_sc[ni] = final_nsc;
            PairCluster pc;
            pc.valid = true;
            pc.d1 = d1; pc.r1 = r1;
            pc.d2 = d2; pc.r2 = r2;
            pc.same_set = same_set;
            pc.off1_x = ox1; pc.off1_y = oy1;
            pc.off2_x = ox2; pc.off2_y = oy2;
            pc.exact_w = cw; pc.exact_h = ch;
            pc.fill_ratio = fill;
            pc.eff_cost = cw * ch * (1.0 + 0.16 * max(0.0, cw / max(1.0, max_single_w) - 1.10));
            best_niche_pc[ni] = move(pc);
        }
    }

    for (int ni = 0; ni < 4; ++ni) {
        if (!best_niche_pc[ni].valid) continue;
        const auto& c = best_niche_pc[ni];
        double rdx = c.off2_x - c.off1_x, rdy = c.off2_y - c.off1_y;
        bool dup = false;
        for (const auto& ex : results) {
            if (fabs((ex.off2_x - ex.off1_x) - rdx) < 3.0 && fabs((ex.off2_y - ex.off1_y) - rdy) < 3.0) {
                dup = true; break;
            }
        }
        if (!dup) {
            PairCluster add_c = c;
            build_comb_mask(defs, add_c, query_cell, true);
            results.push_back(move(add_c));
        }
    }
    return results;
}

// ---------------- Job Loader ----------------
static bool detect_lock_rot(const PieceDef& pd, const vector<Pt>& placed, int& out_rot, double& out_dx, double& out_dy) {
    int n = (int)pd.orig_verts.size();
    if ((int)placed.size() != n || n < 3) return false;
    double tx0 = 0, ty0 = 0;
    for (int i = 0; i < n; ++i) { tx0 += placed[i].x - pd.orig_verts[i].x; ty0 += placed[i].y - pd.orig_verts[i].y; }
    tx0 /= n; ty0 /= n;
    double err0 = 0.0;
    for (int i = 0; i < n; ++i) {
        err0 = max(err0, hypot(placed[i].x - (tx0 + pd.orig_verts[i].x), placed[i].y - (ty0 + pd.orig_verts[i].y)));
    }
    double tx1 = 0, ty1 = 0;
    for (int i = 0; i < n; ++i) { tx1 += placed[i].x + pd.orig_verts[i].x; ty1 += placed[i].y + pd.orig_verts[i].y; }
    tx1 /= n; ty1 /= n;
    double err1 = 0.0;
    for (int i = 0; i < n; ++i) {
        err1 = max(err1, hypot(placed[i].x - (tx1 - pd.orig_verts[i].x), placed[i].y - (ty1 - pd.orig_verts[i].y)));
    }
    if (err0 <= LOCK_TOL && err0 <= err1) {
        out_rot = 0; out_dx = tx0 - pd.shift_x[0]; out_dy = ty0 - pd.shift_y[0];
        return true;
    }
    if (err1 <= LOCK_TOL) {
        out_rot = 1; out_dx = tx1 - pd.shift_x[1]; out_dy = ty1 - pd.shift_y[1];
        return true;
    }
    return false;
}

static Job load_job(const string& path) {
    ifstream f(path);
    if (!f) { cerr << "Cannot open job JSON: " << path << "\n"; exit(1); }
    stringstream ss; ss << f.rdbuf();
    string content = ss.str();
    JsonParser p(content);
    Job job;
    p.expect('{');
    if (!p.match('}')) {
        do {
            string key = p.parse_string();
            p.expect(':');
            if (key == "W") {
                job.W = p.parse_number();
            } else if (key == "max_table_length") {
                p.skip();
                if (p.i < p.s.size() && p.s[p.i] == 'n') { p.skip_value(); }
                else job.max_table_length = p.parse_number();
            } else if (key == "rotation_mode") {
                string rm = p.parse_string();
                if (rm == "ALL_ONE_WAY") job.rot_mode = 0;
                else if (rm == "SET_ONE_WAY") job.rot_mode = 1;
                else job.rot_mode = 2;
            } else if (key == "ratio") {
                p.expect('{');
                if (!p.match('}')) {
                    do {
                        string sz = p.parse_string();
                        p.expect(':');
                        int cnt = (int)llround(p.parse_number());
                        if (cnt > 0) job.ratio[sz] = cnt;
                    } while (p.match(','));
                    p.expect('}');
                }
            } else if (key == "piece_rotations") {
                p.skip();
                if (p.i < p.s.size() && p.s[p.i] == '{') {
                    p.expect('{');
                    if (!p.match('}')) {
                        do {
                            string pk = p.parse_string();
                            p.expect(':');
                            int ang = (int)llround(p.parse_number());
                            job.piece_rotations[pk] = (ang == 180) ? 1 : 0;
                        } while (p.match(','));
                        p.expect('}');
                    }
                } else p.skip_value();
            } else if (key == "pieces") {
                p.expect('[');
                if (!p.match(']')) {
                    do {
                        PieceDef pd;
                        p.expect('{');
                        if (!p.match('}')) {
                            do {
                                string pk = p.parse_string();
                                p.expect(':');
                                if (pk == "id") pd.id = p.parse_string();
                                else if (pk == "size") pd.size = p.parse_string();
                                else if (pk == "quantity") pd.quantity = (int)llround(p.parse_number());
                                else if (pk == "vertices") {
                                    p.expect('[');
                                    if (!p.match(']')) {
                                        do {
                                            p.expect('[');
                                            double x = p.parse_number();
                                            p.expect(',');
                                            double y = p.parse_number();
                                            p.expect(']');
                                            pd.orig_verts.push_back({x, y});
                                        } while (p.match(','));
                                        p.expect(']');
                                    }
                                } else p.skip_value();
                            } while (p.match(','));
                            p.expect('}');
                        }
                        if (!pd.orig_verts.empty()) {
                            pd.area = poly_area(pd.orig_verts);
                            double mnx0 = 1e18, mny0 = 1e18, mxx0 = -1e18, mxy0 = -1e18;
                            double mnx1 = 1e18, mny1 = 1e18;
                            for (const auto& v : pd.orig_verts) {
                                mnx0 = min(mnx0, v.x); mxx0 = max(mxx0, v.x);
                                mny0 = min(mny0, v.y); mxy0 = max(mxy0, v.y);
                                mnx1 = min(mnx1, -v.x); mny1 = min(mny1, -v.y);
                            }
                            pd.shift_x[0] = -mnx0; pd.shift_y[0] = -mny0;
                            pd.shift_x[1] = -mnx1; pd.shift_y[1] = -mny1;
                            pd.w = mxx0 - mnx0; pd.h = mxy0 - mny0;
                            pd.bbox_waste = max(0.0, pd.w * pd.h - pd.area);
                            pd.fill = pd.area / max(1.0, pd.w * pd.h);
                            pd.geom[0].verts.resize(pd.orig_verts.size());
                            pd.geom[1].verts.resize(pd.orig_verts.size());
                            for (size_t k = 0; k < pd.orig_verts.size(); ++k) {
                                pd.geom[0].verts[k] = {pd.orig_verts[k].x + pd.shift_x[0], pd.orig_verts[k].y + pd.shift_y[0]};
                                pd.geom[1].verts[k] = {-pd.orig_verts[k].x + pd.shift_x[1], -pd.orig_verts[k].y + pd.shift_y[1]};
                            }
                            pd.geom[0].build();
                            pd.geom[1].build();
                            job.defs.push_back(move(pd));
                        }
                    } while (p.match(','));
                    p.expect(']');
                }
            } else if (key == "locked_placements") {
                p.skip();
                if (p.i < p.s.size() && p.s[p.i] == '[') {
                    p.expect('[');
                    if (!p.match(']')) {
                        do {
                            LockedInput li;
                            p.expect('{');
                            if (!p.match('}')) {
                                do {
                                    string lk = p.parse_string();
                                    p.expect(':');
                                    if (lk == "set_id") li.set_id = (int)llround(p.parse_number());
                                    else if (lk == "size") li.size = p.parse_string();
                                    else if (lk == "piece_id") li.piece_id = p.parse_string();
                                    else if (lk == "vertices") {
                                        p.expect('[');
                                        if (!p.match(']')) {
                                            do {
                                                p.expect('[');
                                                double x = p.parse_number();
                                                p.expect(',');
                                                double y = p.parse_number();
                                                p.expect(']');
                                                li.verts.push_back({x, y});
                                            } while (p.match(','));
                                            p.expect(']');
                                        }
                                    } else p.skip_value();
                                } while (p.match(','));
                                p.expect('}');
                            }
                            job.locked_inputs.push_back(move(li));
                        } while (p.match(','));
                        p.expect(']');
                    }
                } else p.skip_value();
            } else {
                p.skip_value();
            }
        } while (p.match(','));
        p.expect('}');
    }
    return job;
}

// ---------------- Spatial Grid for Exact Continuous Geometry ----------------
struct SpatialGrid {
    double L_lim = 10000.0;
    double W = 1500.0;
    double cell_size = 120.0;
    int nx = 0, ny = 0;
    vector<vector<int>> buckets;
    vector<int> seen;
    int stamp = 0;

    void init(double L_limit, double width, int count, double cs = 120.0) {
        L_lim = max(100.0, L_limit);
        W = width;
        cell_size = cs;
        nx = (int)ceil(L_lim / cell_size) + 2;
        ny = (int)ceil(W / cell_size) + 2;
        buckets.assign((size_t)nx * ny, {});
        seen.assign(count, 0);
        stamp = 0;
    }

    void clear_and_rebuild(const vector<Placement>& pls) {
        for (auto& b : buckets) b.clear();
        for (int i = 0; i < (int)pls.size(); ++i) add_idx(i, pls[i]);
    }

    void add_idx(int i, const Placement& p) {
        int x0 = max(0, min(nx - 1, (int)floor((p.dx - SAFE_GAP) / cell_size)));
        int x1 = max(0, min(nx - 1, (int)floor((p.dx + p.w + SAFE_GAP) / cell_size)));
        int y0 = max(0, min(ny - 1, (int)floor((p.dy - SAFE_GAP) / cell_size)));
        int y1 = max(0, min(ny - 1, (int)floor((p.dy + p.h + SAFE_GAP) / cell_size)));
        for (int by = y0; by <= y1; ++by)
            for (int bx = x0; bx <= x1; ++bx)
                buckets[(size_t)by * nx + bx].push_back(i);
    }

    bool valid_at(const vector<PieceDef>& defs, const vector<Placement>& pls,
                  int ignore_idx, int def_idx, int rot, double dx, double dy, double w, double h,
                  double cur_L_lim, double gap = SAFE_GAP) {
        if (dx < 0.0 || dy < 0.0 || dx + w > cur_L_lim || dy + h > W) return false;
        stamp++;
        int x0 = max(0, min(nx - 1, (int)floor((dx - gap) / cell_size)));
        int x1 = max(0, min(nx - 1, (int)floor((dx + w + gap) / cell_size)));
        int y0 = max(0, min(ny - 1, (int)floor((dy - gap) / cell_size)));
        int y1 = max(0, min(ny - 1, (int)floor((dy + h + gap) / cell_size)));
        const PolyGeom& g1 = defs[def_idx].geom[rot];
        for (int by = y0; by <= y1; ++by) {
            for (int bx = x0; bx <= x1; ++bx) {
                for (int j : buckets[(size_t)by * nx + bx]) {
                    if (j == ignore_idx || seen[j] == stamp) continue;
                    seen[j] = stamp;
                    const Placement& q = pls[j];
                    if (dx + w + gap <= q.dx || q.dx + q.w + gap <= dx ||
                        dy + h + gap <= q.dy || q.dy + q.h + gap <= dy) continue;
                    if (polys_too_close(g1, dx, dy, defs[q.def_idx].geom[q.rot], q.dx, q.dy, gap))
                        return false;
                }
            }
        }
        return true;
    }
};

// ---------------- Bitboard Sheet ----------------
struct BitSheet {
    double cell = 1.5;
    int GX = 0, GY = 0, BGX = 0, BGY = 0, BWORDS = 0;
    vector<uint64_t> board;
    vector<int> row_sky_gx;
    int cur_max_gx = 0;

    void init(double L_max, double W, double cell_mm) {
        cell = cell_mm;
        GX = (int)ceil(L_max / cell) + 4;
        GY = (int)ceil(W / cell) + 4;
        BGX = GX + 8;
        BGY = GY + 8;
        BWORDS = (BGY + 63) / 64 + 2;
        board.assign((size_t)BGX * BWORDS, 0ULL);
        row_sky_gx.assign(BGY + 2, 0);
        cur_max_gx = 0;
    }

    inline bool collides(const RasterMask& rm, int gx, int gy) const {
        if (gx < 0 || gy < 0 || gx + rm.pw >= BGX) return true;
        int word_off = gy >> 6, bit_off = gy & 63;
        const int nw = rm.nwords;
        const uint64_t* mdata = rm.mask.data();
        const uint64_t* bdata = board.data();
        if (bit_off == 0) {
            for (int c : rm.col_order) {
                const uint64_t* mc = mdata + (size_t)c * nw;
                const uint64_t* bc = bdata + (size_t)(gx + c) * BWORDS + word_off;
                for (int w = 0; w < nw; ++w) if (mc[w] & bc[w]) return true;
            }
        } else {
            int rshift = 64 - bit_off;
            for (int c : rm.col_order) {
                const uint64_t* mc = mdata + (size_t)c * nw;
                const uint64_t* bc = bdata + (size_t)(gx + c) * BWORDS + word_off;
                for (int w = 0; w < nw; ++w) {
                    uint64_t m = mc[w];
                    if (!m) continue;
                    if ((bc[w] & (m << bit_off)) || (bc[w + 1] & (m >> rshift))) return true;
                }
            }
        }
        return false;
    }

    inline int overlap_popcnt(const RasterMask& rm, int gx, int gy, int abort_above) const {
        if (gx < 0 || gy < 0 || gx + rm.pw >= BGX) return abort_above + 1;
        int wo = gy >> 6, bo = gy & 63;
        const int nw = rm.nwords;
        const uint64_t* mdata = rm.mask.data();
        const uint64_t* bdata = board.data();
        int ov = 0;
        if (bo == 0) {
            for (int c : rm.col_order) {
                const uint64_t* mc = mdata + (size_t)c * nw;
                const uint64_t* bc = bdata + (size_t)(gx + c) * BWORDS + wo;
                for (int w = 0; w < nw; ++w) {
                    if (mc[w]) {
                        ov += __builtin_popcountll(mc[w] & bc[w]);
                        if (ov > abort_above) return ov;
                    }
                }
            }
        } else {
            int rs = 64 - bo;
            for (int c : rm.col_order) {
                const uint64_t* mc = mdata + (size_t)c * nw;
                const uint64_t* bc = bdata + (size_t)(gx + c) * BWORDS + wo;
                for (int w = 0; w < nw; ++w) {
                    uint64_t m = mc[w];
                    if (!m) continue;
                    ov += __builtin_popcountll(bc[w] & (m << bo));
                    if (wo + w + 1 < BWORDS) ov += __builtin_popcountll(bc[w + 1] & (m >> rs));
                    if (ov > abort_above) return ov;
                }
            }
        }
        return ov;
    }

    inline int contact_bits(const RasterMask& rm, int gx, int gy, int mgy) const {
        if (gx < 0 || gy < 0 || rm.halo.empty()) return 0;
        int wo = gy >> 6, bo = gy & 63, nw = rm.nwords;
        const uint64_t* hdata = rm.halo.data();
        const uint64_t* bdata = board.data();
        int c_step = (rm.pw > 160) ? 4 : 2;
        int mult = (c_step == 4) ? 2 : 1;
        int hits = 0;
        if (bo == 0) {
            for (int c = 0; c < rm.pw && gx + c < BGX; c += c_step) {
                const uint64_t* hc = hdata + (size_t)c * nw;
                const uint64_t* bc = bdata + (size_t)(gx + c) * BWORDS + wo;
                for (int w = 0; w < nw && wo + w < BWORDS; ++w) {
                    if (hc[w]) hits += __builtin_popcountll(hc[w] & bc[w]);
                }
            }
        } else {
            int rs = 64 - bo;
            for (int c = 0; c < rm.pw && gx + c < BGX; c += c_step) {
                const uint64_t* hc = hdata + (size_t)c * nw;
                const uint64_t* bc = bdata + (size_t)(gx + c) * BWORDS + wo;
                for (int w = 0; w < nw && wo + w < BWORDS; ++w) {
                    uint64_t h = hc[w];
                    if (!h) continue;
                    hits += __builtin_popcountll(bc[w] & (h << bo));
                    if (wo + w + 1 < BWORDS) hits += __builtin_popcountll(bc[w + 1] & (h >> rs));
                }
            }
        }
        hits *= mult;
        if (gx <= 1) hits += rm.ph / 2;
        if (gy <= 1 || gy >= mgy - 1) hits += rm.pw / 2;
        return hits;
    }

    inline void stamp(const RasterMask& rm, int gx, int gy) {
        if (gx < 0 || gy < 0) return;
        int word_off = gy >> 6, bit_off = gy & 63;
        int rshift = 64 - bit_off;
        int nw = rm.nwords;
        for (int c = 0; c < rm.pw && gx + c < BGX; ++c) {
            const uint64_t* mc = rm.mask.data() + (size_t)c * nw;
            uint64_t* bc = board.data() + (size_t)(gx + c) * BWORDS + word_off;
            for (int w = 0; w < nw && word_off + w < BWORDS; ++w) {
                uint64_t m = mc[w];
                if (!m) continue;
                bc[w] |= (m << bit_off);
                if (bit_off > 0 && word_off + w + 1 < BWORDS) bc[w + 1] |= (m >> rshift);
            }
        }
        int end_gx = gx + rm.pw;
        if (end_gx > cur_max_gx) cur_max_gx = end_gx;
        int r0 = max(0, gy);
        int r1 = min((int)row_sky_gx.size() - 1, gy + rm.ph);
        for (int r = r0; r <= r1; ++r) {
            if (end_gx > row_sky_gx[r]) row_sky_gx[r] = end_gx;
        }
    }
};

// ---------------- Utility: Slide Compaction & Bidirectional Jostle ----------------
static void slide_piece(SpatialGrid& sg, const vector<PieceDef>& defs, const vector<Placement>& pls,
                        int idx, Placement& p, double vx, double vy, double max_step, double cur_L) {
    double st = max_step;
    for (int it = 0; it < 16 && st >= 0.008; ++it) {
        double nx = p.dx + vx * st;
        double ny = p.dy + vy * st;
        if (sg.valid_at(defs, pls, idx, p.def_idx, p.rot, nx, ny, p.w, p.h, cur_L, SAFE_GAP)) {
            p.dx = nx; p.dy = ny;
        } else {
            st *= 0.5;
        }
    }
}

static void slide_piece_taper(SpatialGrid& sg, const vector<PieceDef>& defs, const vector<Placement>& pls,
                              int idx, Placement& p, int x_dir, int yd, double cur_L, double scale = 1.0) {
    slide_piece(sg, defs, pls, idx, p, (double)x_dir, 0.0, 48.0 * scale, cur_L);
    slide_piece(sg, defs, pls, idx, p, 0.0, (double)yd, 30.0 * scale, cur_L);
    slide_piece(sg, defs, pls, idx, p, 0.9659258 * x_dir, 0.2588190 * yd, 28.0 * scale, cur_L);
    slide_piece(sg, defs, pls, idx, p, 0.8660254 * x_dir, 0.5000000 * yd, 24.0 * scale, cur_L);
    slide_piece(sg, defs, pls, idx, p, 0.7071068 * x_dir, 0.7071068 * yd, 22.0 * scale, cur_L);
    slide_piece(sg, defs, pls, idx, p, 0.5000000 * x_dir, 0.8660254 * yd, 18.0 * scale, cur_L);
    slide_piece(sg, defs, pls, idx, p, (double)x_dir, 0.0, 24.0 * scale, cur_L);
}

static void slide_pair_rigid(SpatialGrid& sg, const vector<PieceDef>& defs, const vector<Placement>& pls,
                             Placement& p1, Placement& p2, double vx, double vy, double max_step, double cur_L) {
    double st = max_step;
    for (int it = 0; it < 14 && st >= 0.015; ++it) {
        double nx1 = p1.dx + vx * st, ny1 = p1.dy + vy * st;
        double nx2 = p2.dx + vx * st, ny2 = p2.dy + vy * st;
        if (sg.valid_at(defs, pls, -1, p1.def_idx, p1.rot, nx1, ny1, p1.w, p1.h, cur_L, SAFE_GAP) &&
            sg.valid_at(defs, pls, -1, p2.def_idx, p2.rot, nx2, ny2, p2.w, p2.h, cur_L, SAFE_GAP)) {
            p1.dx = nx1; p1.dy = ny1;
            p2.dx = nx2; p2.dy = ny2;
        } else {
            st *= 0.5;
        }
    }
}

static double layout_max_x(const vector<Placement>& pls);

static bool swap_compact_pass(const vector<PieceDef>& defs, const vector<Instance>& insts,
                              vector<Placement>& pls, double W, int rot_mode,
                              chrono::steady_clock::time_point deadline) {
    int m = (int)pls.size();
    if (m < 8) return false;
    double cur_L = layout_max_x(pls);
    vector<int> tail_ids, int_ids;
    for (int i = 0; i < m; ++i) {
        if (pls[i].locked) continue;
        double ex = pls[i].dx + pls[i].w;
        if (ex >= cur_L - 320.0) tail_ids.push_back(i);
        else if (ex < cur_L - 400.0) int_ids.push_back(i);
    }
    if (tail_ids.empty() || int_ids.empty()) return false;
    sort(tail_ids.begin(), tail_ids.end(), [&](int a, int b) {
        return (pls[a].dx + pls[a].w) > (pls[b].dx + pls[b].w);
    });
    if (tail_ids.size() > 18) tail_ids.resize(18);

    SpatialGrid sg;
    sg.init(cur_L + 40.0, W, m, 120.0);
    sg.clear_and_rebuild(pls);
    bool any_imp = false;

    for (int ti : tail_ids) {
        if (chrono::steady_clock::now() >= deadline) break;
        if (pls[ti].dx + pls[ti].w < cur_L - 220.0) continue;
        double ta = defs[pls[ti].def_idx].area;
        for (int ii : int_ids) {
            if (ii == ti || pls[ii].locked) continue;
            double ia = defs[pls[ii].def_idx].area;
            double ratio = ta / max(1.0, ia);
            if (ratio < 0.55 || ratio > 1.45) continue;
            // Must genuinely swap different shapes or sizes
            if (pls[ti].def_idx == pls[ii].def_idx && pls[ti].rot == pls[ii].rot) continue;

            // Remove both from check by swapping into a temporary candidate check
            vector<Placement> saved = {pls[ti], pls[ii]};
            double tcx = saved[0].dx + 0.5 * saved[0].w, tcy = saved[0].dy + 0.5 * saved[0].h;
            double icx = saved[1].dx + 0.5 * saved[1].w, icy = saved[1].dy + 0.5 * saved[1].h;

            int t_rots[2] = {saved[0].rot, 1 - saved[0].rot};
            int nt_rot = (rot_mode == 2 && insts[saved[0].inst_id].allowed_rot_mask == 3) ? 2 : 1;
            int i_rots[2] = {saved[1].rot, 1 - saved[1].rot};
            int ni_rot = (rot_mode == 2 && insts[saved[1].inst_id].allowed_rot_mask == 3) ? 2 : 1;

            bool swapped = false;
            // Temporarily hide ti and ii by placing them off-board in local copy of sg check? Better: skip both via rebuild when accepted, check against others by using a simple ignore helper
            auto pair_valid = [&](const Placement& a, const Placement& b) -> bool {
                if (a.dx < 0.0 || a.dy < 0.0 || a.dx + a.w > cur_L + 1.0 || a.dy + a.h > W) return false;
                if (b.dx < 0.0 || b.dy < 0.0 || b.dx + b.w > cur_L + 1.0 || b.dy + b.h > W) return false;
                if (polys_too_close(defs[a.def_idx].geom[a.rot], a.dx, a.dy, defs[b.def_idx].geom[b.rot], b.dx, b.dy, SAFE_GAP)) return false;
                auto check_one = [&](const Placement& c) -> bool {
                    int x0 = max(0, min(sg.nx - 1, (int)floor((c.dx - SAFE_GAP) / sg.cell_size)));
                    int x1 = max(0, min(sg.nx - 1, (int)floor((c.dx + c.w + SAFE_GAP) / sg.cell_size)));
                    int y0 = max(0, min(sg.ny - 1, (int)floor((c.dy - SAFE_GAP) / sg.cell_size)));
                    int y1 = max(0, min(sg.ny - 1, (int)floor((c.dy + c.h + SAFE_GAP) / sg.cell_size)));
                    sg.stamp++;
                    const PolyGeom& g1 = defs[c.def_idx].geom[c.rot];
                    for (int by = y0; by <= y1; ++by) {
                        for (int bx = x0; bx <= x1; ++bx) {
                            for (int j : sg.buckets[(size_t)by * sg.nx + bx]) {
                                if (j == ti || j == ii || sg.seen[j] == sg.stamp) continue;
                                sg.seen[j] = sg.stamp;
                                const Placement& q = pls[j];
                                if (c.dx + c.w + SAFE_GAP <= q.dx || q.dx + q.w + SAFE_GAP <= c.dx ||
                                    c.dy + c.h + SAFE_GAP <= q.dy || q.dy + q.h + SAFE_GAP <= c.dy) continue;
                                if (polys_too_close(g1, c.dx, c.dy, defs[q.def_idx].geom[q.rot], q.dx, q.dy, SAFE_GAP)) return false;
                            }
                        }
                    }
                    return true;
                };
                return check_one(a) && check_one(b);
            };

            double old_tail_ex = max(saved[0].dx + saved[0].w, saved[1].dx + saved[1].w);
            const double y_modes_anchor[3] = {0.0, -1.0, 1.0};
            for (int rt = 0; rt < nt_rot && !swapped; ++rt) {
                for (int ri = 0; ri < ni_rot && !swapped; ++ri) {
                    for (double ym_a : y_modes_anchor) {
                        Placement nt = saved[0];
                        nt.rot = t_rots[rt];
                        nt.dx = max(0.0, min(cur_L - nt.w, icx - 0.5 * nt.w));
                        if (ym_a < -0.5) nt.dy = max(0.0, min(W - nt.h, saved[1].dy));
                        else if (ym_a > 0.5) nt.dy = max(0.0, min(W - nt.h, saved[1].dy + saved[1].h - nt.h));
                        else nt.dy = max(0.0, min(W - nt.h, icy - 0.5 * nt.h));

                        Placement ni = saved[1];
                        ni.rot = i_rots[ri];
                        ni.dx = max(0.0, min(cur_L - ni.w, tcx - 0.5 * ni.w));
                        if (ym_a < -0.5) ni.dy = max(0.0, min(W - ni.h, saved[0].dy));
                        else if (ym_a > 0.5) ni.dy = max(0.0, min(W - ni.h, saved[0].dy + saved[0].h - ni.h));
                        else ni.dy = max(0.0, min(W - ni.h, tcy - 0.5 * ni.h));

                        if (pair_valid(nt, ni)) {
                            double new_ex = max(nt.dx + nt.w, ni.dx + ni.w);
                            if (new_ex < old_tail_ex - 0.5) {
                                pls[ti] = nt;
                                pls[ii] = ni;
                                sg.clear_and_rebuild(pls);
                                int yd1 = (pls[ti].dy < W - (pls[ti].dy + pls[ti].h)) ? -1 : 1;
                                slide_piece_taper(sg, defs, pls, ti, pls[ti], -1, yd1, cur_L + 1.0, 0.7);
                                int yd2 = (pls[ii].dy < W - (pls[ii].dy + pls[ii].h)) ? -1 : 1;
                                slide_piece_taper(sg, defs, pls, ii, pls[ii], -1, yd2, cur_L + 1.0, 0.7);
                                sg.clear_and_rebuild(pls);
                                cur_L = layout_max_x(pls);
                                any_imp = true;
                                swapped = true;
                                break;
                            }
                        }
                    }
                }
            }
            if (swapped) break;
        }
    }
    return any_imp;
}

static double layout_max_x(const vector<Placement>& pls) {
    double mx = 0.0;
    for (const auto& p : pls) mx = max(mx, p.dx + p.w);
    return mx;
}

static bool has_any_locked(const vector<Instance>& insts) {
    for (const auto& in : insts) if (in.locked) return true;
    return false;
}

static void shift_to_origin_if_unlocked(vector<Placement>& pls, const vector<Instance>& insts) {
    if (has_any_locked(insts) || pls.empty()) return;
    double mnx = 1e18;
    for (const auto& p : pls) mnx = min(mnx, p.dx);
    if (mnx > 1e-6) {
        for (auto& p : pls) p.dx -= mnx;
    }
}

static double jostle_compact(const vector<PieceDef>& defs, const vector<Instance>& insts,
                             vector<Placement>& pls, double W, double L_lim, int rot_mode,
                             int max_cycles, chrono::steady_clock::time_point deadline) {
    int m = (int)pls.size();
    if (m == 0) return 0.0;
    double cur_max = max(L_lim, layout_max_x(pls) + 10.0);
    SpatialGrid sg;
    sg.init(cur_max + 20.0, W, m, 120.0);

    auto run_sweep = [&](int x_dir, int y_mode, double active_L, bool try_flip) {
        vector<int> ord(m);
        iota(ord.begin(), ord.end(), 0);
        if (x_dir < 0) {
            sort(ord.begin(), ord.end(), [&](int a, int b) { return pls[a].dx < pls[b].dx; });
        } else {
            sort(ord.begin(), ord.end(), [&](int a, int b) { return (pls[a].dx + pls[a].w) > (pls[b].dx + pls[b].w); });
        }
        vector<Placement> placed_tmp = pls;
        sg.clear_and_rebuild(placed_tmp);

        int sweep_step = 0;
        for (int idx : ord) {
            if (((++sweep_step) & 15) == 0 && chrono::steady_clock::now() >= deadline) break;
            Placement& p = placed_tmp[idx];
            if (p.locked) continue;
            double old_dx = p.dx, old_dy = p.dy;
            int old_rot = p.rot;

            double best_dx = p.dx, best_dy = p.dy;
            int best_rot = p.rot;

            {
                Placement cand = p;
                if (x_dir < 0) {
                    for (double leap : {256.0, 64.0}) {
                        while (cand.dx >= leap &&
                               sg.valid_at(defs, placed_tmp, idx, cand.def_idx, cand.rot, cand.dx - leap, cand.dy, cand.w, cand.h, active_L, SAFE_GAP)) {
                            cand.dx -= leap;
                        }
                    }
                }
                int yd = (y_mode == 0) ? ((cand.dy < W - (cand.dy + cand.h)) ? -1 : 1) : y_mode;
                slide_piece_taper(sg, defs, placed_tmp, idx, cand, x_dir, yd, active_L, (x_dir < 0) ? 1.5 : 1.0);
                best_dx = cand.dx; best_dy = cand.dy;
            }

            // Dual-Wall Selvage Snap: eliminate 4..145mm dead slivers along y=W or y=0 without any X regression!
            if (x_dir < 0 && y_mode == 0) {
                double top_gap = W - (best_dy + p.h);
                if (top_gap > 4.0 && top_gap <= 145.0 && best_dy >= top_gap) {
                    Placement ctop = p;
                    ctop.rot = best_rot;
                    ctop.dx = best_dx;
                    ctop.dy = W - p.h;
                    if (sg.valid_at(defs, placed_tmp, idx, ctop.def_idx, ctop.rot, ctop.dx, ctop.dy, ctop.w, ctop.h, active_L, SAFE_GAP)) {
                        slide_piece_taper(sg, defs, placed_tmp, idx, ctop, -1, +1, active_L, 1.2);
                        if (ctop.dx <= best_dx + 1e-4 && ctop.dy > best_dy + 4.0) {
                            best_dx = ctop.dx; best_dy = ctop.dy;
                        }
                    }
                } else if (best_dy > 4.0 && best_dy <= 145.0 && best_dy < top_gap) {
                    Placement cbot = p;
                    cbot.rot = best_rot;
                    cbot.dx = best_dx;
                    cbot.dy = 0.0;
                    if (sg.valid_at(defs, placed_tmp, idx, cbot.def_idx, cbot.rot, cbot.dx, cbot.dy, cbot.w, cbot.h, active_L, SAFE_GAP)) {
                        slide_piece_taper(sg, defs, placed_tmp, idx, cbot, -1, -1, active_L, 1.2);
                        if (cbot.dx <= best_dx + 1e-4 && cbot.dy < best_dy - 4.0) {
                            best_dx = cbot.dx; best_dy = cbot.dy;
                        }
                    }
                }
            }

            if (try_flip && rot_mode == 2 && (insts[p.inst_id].allowed_rot_mask == 3)) {
                const double dy_nudges[6] = {0.0, W - p.h - p.dy, -p.dy, -24.0, 24.0, -10.0};
                for (double dn : dy_nudges) {
                    Placement cand = p;
                    cand.rot = 1 - p.rot;
                    cand.dy = max(0.0, min(W - cand.h, p.dy + dn));
                    if (sg.valid_at(defs, placed_tmp, idx, cand.def_idx, cand.rot, cand.dx, cand.dy, cand.w, cand.h, active_L, SAFE_GAP)) {
                        int yd = (y_mode == 0) ? ((cand.dy < W - (cand.dy + cand.h)) ? -1 : 1) : y_mode;
                        slide_piece_taper(sg, defs, placed_tmp, idx, cand, x_dir, yd, active_L, (x_dir < 0) ? 1.5 : 1.0);
                        bool better = (x_dir < 0) ? (cand.dx < best_dx - 0.05) : (cand.dx > best_dx + 0.05);
                        if (better) {
                            best_dx = cand.dx; best_dy = cand.dy; best_rot = cand.rot;
                        }
                    }
                }
            }

            if (fabs(best_dx - old_dx) > 1e-6 || fabs(best_dy - old_dy) > 1e-6 || best_rot != old_rot) {
                p.dx = best_dx; p.dy = best_dy; p.rot = best_rot;
                sg.add_idx(idx, p);
            }
        }
        pls = move(placed_tmp);
    };

    double best_x = layout_max_x(pls);
    vector<Placement> best_pls = pls;
    auto track = [&]() {
        shift_to_origin_if_unlocked(pls, insts);
        double mx = layout_max_x(pls);
        if (mx < best_x) { best_x = mx; best_pls = pls; }
    };

    run_sweep(-1, 0, cur_max, (rot_mode == 2));
    track();

    for (int cyc = 0; cyc < max_cycles; ++cyc) {
        if (chrono::steady_clock::now() >= deadline) break;
        double prev_best = best_x;
        if (!has_any_locked(insts)) {
            // Double-Ended Right-Wall Closure keeping Dual-Wall Sandwich Y-gravity (0) on primary cycle!
            int r_ym = (cyc == 0) ? 0 : ((cyc & 1) ? -1 : +1);
            run_sweep(+1, r_ym, best_x, false);
        }
        // Fix Top-Wall Collapse Bug: cyc==0 MUST use y_mode=0 (Dual-Wall) instead of dragging top pieces down!
        int l_ym = (cyc % 3 == 0) ? 0 : ((cyc % 3 == 1) ? -1 : +1);
        run_sweep(-1, l_ym, cur_max, (rot_mode == 2));
        if (l_ym != 0) {
            run_sweep(-1, 0, cur_max, false);
        }
        track();
        if (best_x >= prev_best - 1e-6) {
            pls = best_pls; // Never preserve a non-improving directional sweep that disturbed dual-wall balance!
        }
    }
    pls = move(best_pls);
    return best_x;
}

// ---------------- Strict Exact Self-Verification ----------------
static bool verify_layout(const vector<PieceDef>& defs, const vector<Placement>& pls,
                          double W, double max_L, double gap_tol, double* out_min_gap = nullptr) {
    int m = (int)pls.size();
    double min_gap = 1e18;
    for (int i = 0; i < m; ++i) {
        const auto& a = pls[i];
        if (a.dx < -0.002 || a.dy < -0.002 || a.dy + a.h > W + 0.002 || a.dx + a.w > max_L + 0.002)
            return false;
    }
    SpatialGrid sg;
    double mx = layout_max_x(pls) + 10.0;
    sg.init(mx + 20.0, W, m, 140.0);
    sg.clear_and_rebuild(pls);
    vector<int> seen(m, 0);
    int stamp = 0;
    for (int i = 0; i < m; ++i) {
        const auto& a = pls[i];
        stamp++;
        double pad = out_min_gap ? 1.5 : (gap_tol + 0.1);
        int x0 = max(0, min(sg.nx - 1, (int)floor((a.dx - pad) / sg.cell_size)));
        int x1 = max(0, min(sg.nx - 1, (int)floor((a.dx + a.w + pad) / sg.cell_size)));
        int y0 = max(0, min(sg.ny - 1, (int)floor((a.dy - pad) / sg.cell_size)));
        int y1 = max(0, min(sg.ny - 1, (int)floor((a.dy + a.h + pad) / sg.cell_size)));
        for (int by = y0; by <= y1; ++by) {
            for (int bx = x0; bx <= x1; ++bx) {
                for (int j : sg.buckets[(size_t)by * sg.nx + bx]) {
                    if (j <= i || seen[j] == stamp) continue;
                    seen[j] = stamp;
                    const auto& b = pls[j];
                    if (a.dx + a.w + pad <= b.dx || b.dx + b.w + pad <= a.dx ||
                        a.dy + a.h + pad <= b.dy || b.dy + b.h + pad <= a.dy) continue;
                    if (polys_too_close(defs[a.def_idx].geom[a.rot], a.dx, a.dy,
                                        defs[b.def_idx].geom[b.rot], b.dx, b.dy, gap_tol)) {
                        return false;
                    }
                    if (out_min_gap) {
                        double d = exact_poly_dist(defs[a.def_idx].geom[a.rot], a.dx, a.dy,
                                                   defs[b.def_idx].geom[b.rot], b.dx, b.dy);
                        if (d < min_gap) min_gap = d;
                    }
                }
            }
        }
    }
    if (out_min_gap) *out_min_gap = (min_gap > 1e17) ? 0.0 : min_gap;
    return true;
}

static bool vacuum_tail_into_pockets(const Job& job, const vector<Instance>& insts,
                                     double vcell, vector<Placement>& pls,
                                     chrono::steady_clock::time_point deadline) {
    int m = (int)pls.size();
    if (m < 6) return false;
    bool any_moved = false;
    for (int pass = 0; pass < 3; ++pass) {
        if (chrono::steady_clock::now() >= deadline) break;
        double cur_L = layout_max_x(pls);
        double tail_win = min(450.0, max(180.0, 0.08 * cur_L));
        vector<int> tail_ids;
        for (int i = 0; i < m; ++i) {
            if (!pls[i].locked && pls[i].dx + pls[i].w >= cur_L - tail_win) tail_ids.push_back(i);
        }
        if (tail_ids.empty()) break;
        sort(tail_ids.begin(), tail_ids.end(), [&](int a, int b) {
            return (pls[a].dx + pls[a].w) > (pls[b].dx + pls[b].w);
        });
        if (tail_ids.size() > 14) tail_ids.resize(14);

        bool pass_moved = false;
        for (int ti : tail_ids) {
            if (chrono::steady_clock::now() >= deadline) break;
            const Placement orig = pls[ti];
            if (orig.dx < 30.0) continue;
            const auto& pd = job.defs[orig.def_idx];
            int max_gx_search = (int)floor((min(orig.dx - 25.0, cur_L - pd.w - 25.0)) / vcell);
            int mgy = (int)floor((job.W - pd.h) / vcell);
            if (max_gx_search < 0 || mgy < 0) continue;

            BitSheet bs;
            bs.init(cur_L + 10.0, job.W, vcell);
            SpatialGrid sg;
            sg.init(cur_L + 30.0, job.W, m, 120.0);
            for (int k = 0; k < m; ++k) {
                if (k == ti) continue;
                sg.add_idx(k, pls[k]);
                bs.stamp(job.defs[pls[k].def_idx].rm_stamp[pls[k].rot],
                         max(0, (int)llround(pls[k].dx / vcell)),
                         max(0, (int)llround(pls[k].dy / vcell)));
            }

            vector<int> rots = {orig.rot};
            if (job.rot_mode == 2 && insts[orig.inst_id].allowed_rot_mask == 3) rots.push_back(1 - orig.rot);
            int x_st = (pd.w >= 140.0) ? 3 : ((pd.w >= 60.0) ? 2 : 1);
            int y_st = (mgy > 450) ? 2 : 1;
            // Scan from both walls inward so top-selvage pockets get filled immediately!
            vector<int> gy_seq;
            gy_seq.reserve(mgy / y_st + 2);
            int lo_y = 0, hi_y = mgy;
            while (lo_y <= hi_y) {
                gy_seq.push_back(lo_y);
                if (hi_y != lo_y) gy_seq.push_back(hi_y);
                lo_y += y_st;
                hi_y -= y_st;
            }
            bool hit = false;
            Placement best_p = orig;
            for (int r : rots) {
                if (hit) break;
                const auto& rm = pd.rm_query[r];
                for (int gy : gy_seq) {
                    if (hit) break;
                    for (int gx = 0; gx <= max_gx_search; gx += x_st) {
                        if (!bs.collides(rm, gx, gy)) {
                            double bx = gx * vcell, by = gy * vcell;
                            const double offs[3] = {0.0, -0.5 * vcell, 0.5 * vcell};
                            for (double ox : offs) {
                                if (hit) break;
                                double cx = max(0.0, min(cur_L - pd.w - 15.0, bx + ox));
                                for (double oy : offs) {
                                    double cy = max(0.0, min(job.W - pd.h, by + oy));
                                    if (sg.valid_at(job.defs, pls, ti, orig.def_idx, r, cx, cy, pd.w, pd.h, cur_L, SAFE_GAP)) {
                                        best_p = orig;
                                        best_p.rot = r; best_p.dx = cx; best_p.dy = cy;
                                        int yd = (cy < job.W - (cy + pd.h)) ? -1 : 1;
                                        slide_piece_taper(sg, job.defs, pls, ti, best_p, -1, yd, cur_L, 0.8);
                                        if (best_p.dx + pd.w < orig.dx + pd.w - 20.0) {
                                            hit = true;
                                            break;
                                        }
                                    }
                                }
                            }
                            if (hit) break;
                        }
                    }
                }
            }
            if (hit) {
                pls[ti] = best_p;
                any_moved = true;
                pass_moved = true;
                cur_L = layout_max_x(pls);
            }
        }
        if (!pass_moved) break;
    }
    return any_moved;
}

// ---------------- Stage 1: Upgraded Inline-Pair Envelope-BLF + Immediate Slide ----------------
struct BlfStrategy {
    int order_mode = 0; // 0..15 (13=W-col subset-sum, 14=Selvage-Underlay + Curved Legs, 15=Periodic Mini-Wave)
    int tie_mode = 0;   // 0=bottom, 1=top, 2=both-walls-inward
    int env_mode = 1;   // 0=standard, 1=envelope cavity-first, 2=Y-interlock, 3=Dual-Wall Sandwich, 4=Herringbone Shingle
    double x_weight = 1.0;
    bool use_pairs = true;
    int set_rot_pattern = 0;
    double contact_w = 0.0;
    bool fine_stride = false; // v10.0: 1.0mm Y-precision & tight X-stride for deep >25s runs!
    vector<int> custom_order;
};

static bool run_blf(const Job& job, const vector<Instance>& insts,
                    const vector<PairCluster>& pairs,
                    const vector<vector<int>>& best_pairs_of_def,
                    double max_active_area,
                    double cell, double L_cap,
                    const BlfStrategy& st, mt19937& rng,
                    vector<Placement>& out_pls, double& out_max_x,
                    chrono::steady_clock::time_point deadline = chrono::steady_clock::time_point::max(),
                    const atomic<bool>* allow_abort = nullptr,
                    const vector<Placement>* pre_placed = nullptr) {
    int M = (int)insts.size();
    BitSheet bs;
    bs.init(L_cap, job.W, cell);

    int max_set = 0;
    for (const auto& in : insts) max_set = max(max_set, in.set_id);
    vector<int> set_rot(max_set + 1, 0);
    vector<uint8_t> set_fixed(max_set + 1, 0);
    for (const auto& in : insts) {
        if (in.locked) {
            set_rot[in.set_id] = in.locked_rot;
            set_fixed[in.set_id] = 1;
        }
    }
    if (pre_placed) {
        for (const auto& pp : *pre_placed) {
            if (pp.set_id >= 0 && pp.set_id <= max_set) {
                set_rot[pp.set_id] = pp.rot;
                set_fixed[pp.set_id] = 1;
            }
        }
    }
    if (job.rot_mode == 1) {
        int alt = st.set_rot_pattern & 1;
        for (int s = 1; s <= max_set; ++s) {
            if (set_fixed[s]) continue;
            if (st.set_rot_pattern == 2) set_rot[s] = rng() & 1;
            else if (st.set_rot_pattern == 3) set_rot[s] = 0;
            else if (st.set_rot_pattern == 4) set_rot[s] = 1;
            else { set_rot[s] = alt; alt ^= 1; }
        }
    }

    vector<uint8_t> used(M, 0);
    out_pls.clear();
    out_pls.reserve(M);

    SpatialGrid sg;
    sg.init(L_cap + 50.0, job.W, M, 120.0);

    // Stamp locked items (and optional LNS pre-placed prefix/welded block) first using inner stamp mask
    for (int i = 0; i < M; ++i) {
        const auto& in = insts[i];
        if (!in.locked) continue;
        const auto& pd = job.defs[in.def_idx];
        Placement pl{in.inst_id, in.def_idx, in.set_id, in.locked_rot, in.locked_dx, in.locked_dy, pd.w, pd.h, true};
        out_pls.push_back(pl);
        sg.add_idx((int)out_pls.size() - 1, pl);
        used[i] = 1;
        bs.stamp(pd.rm_stamp[pl.rot], max(0, (int)llround(pl.dx / cell)), max(0, (int)llround(pl.dy / cell)));
    }
    if (pre_placed) {
        for (const auto& pp : *pre_placed) {
            if (pp.inst_id < 0 || pp.inst_id >= M || used[pp.inst_id]) continue;
            if (pp.dx < -0.01 || pp.dy < -0.01 || pp.dx + pp.w > L_cap + 0.01 || pp.dy + pp.h > job.W + 0.01) return false;
            Placement cl = pp;
            cl.dx = max(0.0, min(L_cap - cl.w, cl.dx));
            cl.dy = max(0.0, min(job.W - cl.h, cl.dy));
            out_pls.push_back(cl);
            sg.add_idx((int)out_pls.size() - 1, cl);
            used[cl.inst_id] = 1;
            bs.stamp(job.defs[cl.def_idx].rm_stamp[cl.rot],
                     max(0, (int)llround(cl.dx / cell)),
                     max(0, (int)llround(cl.dy / cell)));
        }
    }

    auto get_allowed_rots = [&](int i) -> vector<int> {
        const auto& in = insts[i];
        if (job.rot_mode == 0) return {0};
        if (job.rot_mode == 1) return {set_rot[in.set_id]};
        vector<int> rs;
        if (in.allowed_rot_mask & 1) rs.push_back(0);
        if (in.allowed_rot_mask & 2) rs.push_back(1);
        if (rs.empty()) rs.push_back(0);
        return rs;
    };

    auto build_gy_seq = [&](int mgy, int y_stride, vector<int>& seq) {
        seq.clear();
        if (mgy < 0) return;
        seq.reserve(mgy / max(1, y_stride) + 3);
        if (st.env_mode == 3 || st.env_mode == 4 || st.tie_mode == 2) {
            int lo = 0, hi = mgy;
            while (lo <= hi) {
                seq.push_back(lo);
                if (hi != lo) seq.push_back(hi);
                lo += y_stride;
                hi -= y_stride;
            }
        } else if (st.tie_mode == 1) {
            for (int gy = mgy; gy >= 0; gy -= y_stride) seq.push_back(gy);
            if (seq.back() != 0) seq.push_back(0);
        } else {
            for (int gy = 0; gy <= mgy; gy += y_stride) seq.push_back(gy);
            if (seq.back() != mgy) seq.push_back(mgy);
        }
    };

    auto score_pos = [&](const RasterMask& rm, int r_idx, bool is_large_p, const PieceDef* pd_opt,
                         int fgx, int gy, int pw_nom, int mgy, int ref_min_fgx = 1000000000) -> double {
        double xm;
        double wall_frac = (mgy > 0) ? ((double)min(gy, max(0, mgy - gy)) / max(1.0, 0.5 * mgy)) : 0.0;
        if (st.env_mode == 4) {
            // 5/6-Deep Herringbone Half-Wave Shingle Packer: wide X-stagger (up to 44% piece width) ONLY when zero dead air behind!
            int col_stag = (bs.cur_max_gx > 0) ? min(420, max(90, (int)(pw_nom * 0.44))) : 0;
            int over = (bs.cur_max_gx > 0) ? max(0, (fgx + pw_nom) - bs.cur_max_gx) : fgx;
            double over_pen = min(over, col_stag) * 0.20 + max(0, over - col_stag) * 6.5;
            int mid_gy = min((int)bs.row_sky_gx.size() - 1, max(0, gy + rm.ph / 2));
            int sky_here = max(bs.row_sky_gx[min((int)bs.row_sky_gx.size() - 1, gy)], bs.row_sky_gx[mid_gy]);
            double gap_behind = (bs.cur_max_gx > 0) ? (double)max(0, fgx - sky_here) : (double)fgx;
            xm = over_pen + gap_behind * 0.36 + wall_frac * 22.0 + fgx * 0.10;
        } else if (st.env_mode == 3) {
            int col_stag = (bs.cur_max_gx > 0) ? min(195, max(65, pw_nom / 3)) : 0;
            int over = (bs.cur_max_gx > 0) ? max(0, (fgx + pw_nom) - bs.cur_max_gx) : fgx;
            double over_pen = min(over, col_stag) * 0.28 + max(0, over - col_stag) * 6.5;
            // Normalized [0..1] wall preference (max 26.0, NEVER 336+) so interior middle pockets fill before extending X!
            xm = over_pen + wall_frac * 26.0 + fgx * 0.14;
        } else if (st.env_mode == 2) {
            int col_stag = (bs.cur_max_gx > 0) ? min(165, max(55, pw_nom / 4)) : 0;
            int over = (bs.cur_max_gx > 0) ? max(0, (fgx + pw_nom) - bs.cur_max_gx) : fgx;
            double over_pen = min(over, col_stag) * 0.35 + max(0, over - col_stag) * 6.0;
            double y_raw = (st.tie_mode == 1) ? (double)(mgy - gy) : ((st.tie_mode == 2) ? (double)min(gy, mgy - gy) : (double)gy);
            double y_denom = (st.tie_mode == 2) ? max(1.0, 0.5 * mgy) : max(1.0, (double)mgy);
            xm = over_pen + (y_raw / y_denom) * 32.0 + fgx * 0.14;
        } else if (st.env_mode == 1 && bs.cur_max_gx > 0) {
            double over = max(0, (fgx + pw_nom) - bs.cur_max_gx);
            double gap_behind = max(0, fgx - bs.row_sky_gx[gy]);
            xm = over * 8.0 + fgx * 0.25 + gap_behind * 0.45 + st.x_weight * pw_nom * 0.15;
        } else {
            xm = (double)fgx + st.x_weight * pw_nom;
        }
        if ((st.contact_w > 0.0 || st.env_mode == 4) && fgx <= ref_min_fgx + 28) {
            double cw_eff = (st.env_mode == 4) ? max(0.20, st.contact_w) : st.contact_w;
            xm -= cw_eff * bs.contact_bits(rm, fgx, gy, mgy);
        }
        if (is_large_p && pd_opt && r_idx >= 0 && r_idx <= 1) {
            if (gy <= 4) xm -= 18.0 * pd_opt->bot_fill[r_idx];
            if (gy >= mgy - 4) xm -= 18.0 * pd_opt->top_fill[r_idx];
            xm -= 10.0 * (pd_opt->left_fill[r_idx] - pd_opt->right_fill[r_idx]);
        } else if (r_idx == -2) {
            if (gy <= 4 || gy >= mgy - 4) xm -= 14.0;
        }
        double tie = (st.env_mode >= 3 || st.tie_mode == 2) ? (double)min(gy, max(0, mgy - gy)) :
                     ((st.tie_mode == 1) ? (double)(mgy - gy) : (double)gy);
        return xm * 10000.0 + tie;
    };

    auto max_gx_for_score = [&](double sc_bound, int pw_nom, int mgx) -> int {
        double xm_b = (sc_bound / 10000.0) + 26.0;
        if (st.env_mode == 0) {
            return min(mgx, max(0, (int)floor(xm_b - st.x_weight * pw_nom) + 2));
        } else if (st.env_mode == 1 && bs.cur_max_gx > 0) {
            double max_over = xm_b / 8.0;
            return min(mgx, max(0, (int)ceil((double)bs.cur_max_gx - pw_nom + max_over) + 2));
        } else if (st.env_mode == 2 && bs.cur_max_gx > 0) {
            int col_stag = min(165, max(55, pw_nom / 4));
            double max_over = (xm_b <= col_stag * 0.35)
                ? (xm_b / 0.35)
                : (col_stag + (xm_b - col_stag * 0.35) / 6.0);
            return min(mgx, max(0, (int)ceil((double)bs.cur_max_gx - pw_nom + max_over) + 2));
        } else if (st.env_mode == 3 && bs.cur_max_gx > 0) {
            int col_stag = min(195, max(65, pw_nom / 3));
            double max_over = (xm_b <= col_stag * 0.28)
                ? (xm_b / 0.28)
                : (col_stag + (xm_b - col_stag * 0.28) / 6.5);
            return min(mgx, max(0, (int)ceil((double)bs.cur_max_gx - pw_nom + max_over) + 2));
        } else if (st.env_mode == 4 && bs.cur_max_gx > 0) {
            int col_stag = min(420, max(90, (int)(pw_nom * 0.44)));
            double max_over = (xm_b <= col_stag * 0.20)
                ? (xm_b / 0.20)
                : (col_stag + (xm_b - col_stag * 0.20) / 6.5);
            return min(mgx, max(0, (int)ceil((double)bs.cur_max_gx - pw_nom + max_over) + 2));
        }
        return mgx;
    };

    auto quick_exact_valid = [&](int def_idx, int r, double ew, double eh, double base_x, double base_y,
                                 double& out_x, double& out_y) -> bool {
        const double x_offs[5] = {0.0, -0.02, 0.02, 0.5 * cell, cell};
        const double y_offs[5] = {0.0, -0.02, 0.02, -0.5 * cell, 0.5 * cell};
        for (double ox : x_offs) {
            double cx = min(L_cap - ew, max(0.0, base_x + ox));
            for (double oy : y_offs) {
                double cy = min(job.W - eh, max(0.0, base_y + oy));
                if (sg.valid_at(job.defs, out_pls, -1, def_idx, r, cx, cy, ew, eh, L_cap, SAFE_GAP)) {
                    out_x = cx; out_y = cy;
                    return true;
                }
            }
        }
        return false;
    };

    auto place_pair_blf = [&](const PairCluster& pc, double& best_bx, double& best_by) -> bool {
        int mgx = (int)floor((L_cap - pc.exact_w) / cell);
        int mgy = (int)floor((job.W - pc.exact_h) / cell);
        if (mgx < 0 || mgy < 0) return false;
        int pw_nom = (int)ceil(pc.exact_w / cell);
        int x_stride = st.fine_stride
            ? ((pw_nom >= 200) ? 4 : ((pw_nom >= 50) ? 2 : 1))
            : ((pw_nom >= 200) ? 10 : ((pw_nom >= 60) ? 5 : ((pw_nom >= 25) ? 2 : 1)));
        int y_stride = st.fine_stride ? 1 : ((mgy > 450) ? 2 : 1);
        int c_slack = (st.contact_w > 0.0) ? 20 : 0;
        double best_sc = 1e30;
        int min_fgx = mgx + 1;
        int best_gx = -1, best_gy = -1;
        const auto& pd1 = job.defs[pc.d1];
        const auto& pd2 = job.defs[pc.d2];

        vector<int> pair_gy_seq;
        build_gy_seq(mgy, y_stride, pair_gy_seq);
        for (int gy : pair_gy_seq) {
            int gx_lim = mgx;
            if (best_gx >= 0) {
                if (st.contact_w > 0.0) {
                    gx_lim = min(mgx, min_fgx + c_slack);
                } else {
                    gx_lim = max_gx_for_score(best_sc, pw_nom, mgx);
                }
            }
            if (gx_lim < 0) continue;
            int fgx = -1, gx = 0;
            while (gx <= gx_lim) {
                if (!bs.collides(pc.comb, gx, gy)) {
                    int b = max(0, gx - x_stride + 1);
                    while (b < gx && bs.collides(pc.comb, b, gy)) b++;
                    fgx = b;
                    break;
                }
                gx += x_stride;
            }
            if (fgx < 0 && gx - x_stride < gx_lim) {
                for (int b = max(0, gx - x_stride + 1); b <= gx_lim; ++b) {
                    if (!bs.collides(pc.comb, b, gy)) { fgx = b; break; }
                }
            }
            if (fgx >= 0) {
                if (fgx < min_fgx) min_fgx = fgx;
                double sc = score_pos(pc.comb, -2, false, nullptr, fgx, gy, pw_nom, mgy, min_fgx);
                if (sc < best_sc) {
                    // Exact verify pair at fgx, gy (with +1, +2 retry)
                    for (int adv = 0; adv <= 2 && fgx + adv <= mgx; ++adv) {
                        double bx = (fgx + adv) * cell, by = gy * cell;
                        double x1 = bx + pc.off1_x, y1 = by + pc.off1_y;
                        double x2 = bx + pc.off2_x, y2 = by + pc.off2_y;
                        if (sg.valid_at(job.defs, out_pls, -1, pc.d1, pc.r1, x1, y1, pd1.w, pd1.h, L_cap, SAFE_GAP) &&
                            sg.valid_at(job.defs, out_pls, -1, pc.d2, pc.r2, x2, y2, pd2.w, pd2.h, L_cap, SAFE_GAP) &&
                            !polys_too_close(pd1.geom[pc.r1], x1, y1, pd2.geom[pc.r2], x2, y2, SAFE_GAP)) {
                            double sc2 = (adv == 0) ? sc : score_pos(pc.comb, -2, false, nullptr, fgx + adv, gy, pw_nom, mgy);
                            if (sc2 < best_sc) {
                                best_sc = sc2; best_gx = fgx + adv; best_gy = gy;
                                best_bx = bx; best_by = by;
                            }
                            break;
                        }
                    }
                }
            }
        }
        return best_gx >= 0;
    };

    // Build instance ordering (supports both full M and partial LNS custom_order)
    vector<int> ord;
    if (!st.custom_order.empty()) {
        ord = st.custom_order;
    } else if (st.order_mode == 13) {
        // Exact W-Column Subset-Sum Height Bin-Packer: groups big/medium panels so sum(H_col) ≈ 98-101% of W,
        // eliminating the 250-330mm top-selvage chasm on 9968, 228, V3207, 232161, PPJ!
        vector<int> col_panels, small_fil, horiz_selv;
        for (int i = 0; i < M; ++i) {
            if (used[i]) continue;
            const auto& pd = job.defs[insts[i].def_idx];
            if (pd.h <= 95.0 && pd.w >= 450.0) horiz_selv.push_back(i);
            else if (pd.area >= 0.05 * max_active_area && pd.h >= 95.0) col_panels.push_back(i);
            else small_fil.push_back(i);
        }
        sort(col_panels.begin(), col_panels.end(), [&](int a, int b) {
            const auto& pa = job.defs[insts[a].def_idx];
            const auto& pb = job.defs[insts[b].def_idx];
            if (fabs(pa.h - pb.h) > 15.0) return pa.h > pb.h;
            return pa.area > pb.area;
        });
        sort(small_fil.begin(), small_fil.end(), [&](int a, int b) {
            return job.defs[insts[a].def_idx].area > job.defs[insts[b].def_idx].area;
        });
        sort(horiz_selv.begin(), horiz_selv.end(), [&](int a, int b) {
            return job.defs[insts[a].def_idx].w > job.defs[insts[b].def_idx].w;
        });

        vector<uint8_t> taken(col_panels.size(), 0);
        size_t rem_cnt = col_panels.size();
        size_t sf_idx = 0;

        // Pair-aware height lookup so W-Column Subset-Sum accounts for actual interlocked PairCluster height!
        auto find_pair_mate = [&](int idx_k, double max_h_allow, int& out_mate_k, double& out_pair_h) -> bool {
            if (!st.use_pairs) return false;
            int d_a = insts[col_panels[idx_k]].def_idx;
            if (d_a >= (int)best_pairs_of_def.size()) return false;
            for (int pidx : best_pairs_of_def[d_a]) {
                const auto& pc = pairs[pidx];
                if (pc.exact_h > max_h_allow) continue;
                int d_b = (pc.d1 == d_a) ? pc.d2 : pc.d1;
                if (job.defs[d_b].area < 0.35 * job.defs[d_a].area) continue; // skip small tuck fillers
                for (size_t m_k = 0; m_k < col_panels.size(); ++m_k) {
                    if ((int)m_k == idx_k || taken[m_k]) continue;
                    if (insts[col_panels[m_k]].def_idx == d_b) {
                        out_mate_k = (int)m_k;
                        out_pair_h = pc.exact_h;
                        return true;
                    }
                }
            }
            return false;
        };

        while (rem_cnt > 0) {
            int seed_k = -1;
            for (size_t k = 0; k < col_panels.size(); ++k) {
                if (!taken[k]) { seed_k = (int)k; break; }
            }
            if (seed_k < 0) break;
            taken[seed_k] = 1;
            rem_cnt--;
            ord.push_back(col_panels[seed_k]);
            double used_h = job.defs[insts[col_panels[seed_k]].def_idx].h;
            int mate_k = -1; double pair_h = 0.0;
            if (find_pair_mate(seed_k, job.W, mate_k, pair_h)) {
                taken[mate_k] = 1;
                rem_cnt--;
                ord.push_back(col_panels[mate_k]);
                used_h = pair_h;
            }
            double rem_h = job.W - used_h;

            // Fill remaining vertical height of this W-column using best-fit pair OR single panel!
            while (rem_h >= 95.0 && rem_cnt > 0) {
                int best_k = -1, best_mate = -1;
                double best_used_h = 0.0, best_fit = -1e18;
                for (size_t k = 0; k < col_panels.size(); ++k) {
                    if (taken[k]) continue;
                    const auto& pdk = job.defs[insts[col_panels[k]].def_idx];
                    int mk = -1; double ph = 0.0;
                    if (find_pair_mate((int)k, rem_h + 26.0, mk, ph)) {
                        double fit_sc = ph * 1.06 + 0.00015 * (pdk.area + job.defs[insts[col_panels[mk]].def_idx].area);
                        if (fit_sc > best_fit) {
                            best_fit = fit_sc; best_k = (int)k; best_mate = mk; best_used_h = ph;
                        }
                    }
                    if (pdk.h <= rem_h + 24.0) {
                        double fit_sc = pdk.h + 0.00015 * pdk.area;
                        if (fit_sc > best_fit) {
                            best_fit = fit_sc; best_k = (int)k; best_mate = -1; best_used_h = pdk.h;
                        }
                    }
                }
                if (best_k < 0) break;
                taken[best_k] = 1;
                rem_cnt--;
                ord.push_back(col_panels[best_k]);
                if (best_mate >= 0) {
                    taken[best_mate] = 1;
                    rem_cnt--;
                    ord.push_back(col_panels[best_mate]);
                }
                rem_h -= best_used_h * 0.96;
            }
            for (int f = 0; f < 3 && sf_idx < small_fil.size(); ++f) {
                ord.push_back(small_fil[sf_idx++]);
            }
        }
        while (sf_idx < small_fil.size()) ord.push_back(small_fil[sf_idx++]);
        ord.insert(ord.end(), horiz_selv.begin(), horiz_selv.end());
    } else if (st.order_mode == 7) {
        // Column-interleaved: 4 big panels followed by 5 fillers repeatedly so cavities backfill immediately!
        vector<int> big_ids, fil_ids;
        for (int i = 0; i < M; ++i) {
            if (job.defs[insts[i].def_idx].area >= 0.12 * max_active_area) big_ids.push_back(i);
            else fil_ids.push_back(i);
        }
        auto by_area = [&](int a, int b) { return job.defs[insts[a].def_idx].area > job.defs[insts[b].def_idx].area; };
        sort(big_ids.begin(), big_ids.end(), by_area);
        sort(fil_ids.begin(), fil_ids.end(), by_area);
        size_t bi = 0, fi = 0;
        while (bi < big_ids.size() || fi < fil_ids.size()) {
            for (int k = 0; k < 4 && bi < big_ids.size(); ++k) ord.push_back(big_ids[bi++]);
            for (int k = 0; k < 5 && fi < fil_ids.size(); ++k) ord.push_back(fil_ids[fi++]);
        }
    } else if (st.order_mode == 8 || st.order_mode == 9) {
        // Classify piece roles; exclude thin vertical divider strips (e.g. V3207 LN 38x1144) from front prefix!
        vector<int> tall_ids, horiz_ids, big_ids, med_ids, sml_ids;
        for (int i = 0; i < M; ++i) {
            const auto& pd = job.defs[insts[i].def_idx];
            bool is_thin_div = (pd.w < 115.0 && pd.fill > 0.84 && pd.h >= 2.2 * pd.w);
            bool is_tall = (!is_thin_div && pd.h >= 0.28 * job.W && pd.h >= 2.2 * pd.w);
            bool is_horiz = (pd.w >= 0.40 * job.W && pd.w >= 5.5 * pd.h);
            if (is_tall) tall_ids.push_back(i);
            else if (is_horiz) horiz_ids.push_back(i);
            else if (pd.area >= 0.10 * max_active_area) big_ids.push_back(i);
            else if (pd.area >= 6500.0 && !is_thin_div) med_ids.push_back(i);
            else sml_ids.push_back(i);
        }
        auto by_h = [&](int a, int b) { return job.defs[insts[a].def_idx].h > job.defs[insts[b].def_idx].h; };
        auto by_w = [&](int a, int b) { return job.defs[insts[a].def_idx].w > job.defs[insts[b].def_idx].w; };
        auto by_a = [&](int a, int b) { return job.defs[insts[a].def_idx].area > job.defs[insts[b].def_idx].area; };
        sort(tall_ids.begin(), tall_ids.end(), by_h);
        sort(horiz_ids.begin(), horiz_ids.end(), by_w);
        sort(big_ids.begin(), big_ids.end(), by_a);
        sort(med_ids.begin(), med_ids.end(), by_a);
        sort(sml_ids.begin(), sml_ids.end(), by_a);

        if (st.order_mode == 8) {
            // Big-Panel + Tall-Strip + Horiz-Wall + Med + Small (prevents thin strip ceilings)
            ord.insert(ord.end(), tall_ids.begin(), tall_ids.end());
            ord.insert(ord.end(), horiz_ids.begin(), horiz_ids.end());
            ord.insert(ord.end(), big_ids.begin(), big_ids.end());
            ord.insert(ord.end(), med_ids.begin(), med_ids.end());
            ord.insert(ord.end(), sml_ids.begin(), sml_ids.end());
        } else {
            // Synchronized Multi-Wave Super-Block Packing
            int K_waves = max(2, min(6, (int)llround((job.total_area / max(1.0, job.W)) / 2200.0)));
            vector<int> big_mix;
            big_mix.reserve(big_ids.size());
            size_t lo = 0, hi = big_ids.size();
            while (lo < hi) {
                big_mix.push_back(big_ids[lo++]);
                if (lo < hi) big_mix.push_back(big_ids[--hi]);
            }
            vector<vector<int>> wt(K_waves), wh(K_waves), wb(K_waves), wm(K_waves), ws(K_waves);
            for (size_t k = 0; k < tall_ids.size(); ++k)  wt[k % K_waves].push_back(tall_ids[k]);
            for (size_t k = 0; k < horiz_ids.size(); ++k) wh[k % K_waves].push_back(horiz_ids[k]);
            for (size_t k = 0; k < big_mix.size(); ++k)   wb[k % K_waves].push_back(big_mix[k]);
            for (size_t k = 0; k < med_ids.size(); ++k)   wm[k % K_waves].push_back(med_ids[k]);
            for (size_t k = 0; k < sml_ids.size(); ++k)   ws[k % K_waves].push_back(sml_ids[k]);
            for (int w = 0; w < K_waves; ++w) {
                ord.insert(ord.end(), wb[w].begin(), wb[w].end());
                ord.insert(ord.end(), wt[w].begin(), wt[w].end());
                ord.insert(ord.end(), wh[w].begin(), wh[w].end());
                ord.insert(ord.end(), wm[w].begin(), wm[w].end());
                ord.insert(ord.end(), ws[w].begin(), ws[w].end());
            }
        }
    } else if (st.order_mode == 10) {
        // Size-Complement Interleaved Column Builder: interleave XL/S and L/M big panels, injecting 4 medium fillers per W-height!
        vector<int> big_xl_s, big_l_m, med_fil, horiz_st, vert_st, tiny_fil;
        for (int i = 0; i < M; ++i) {
            const auto& pd = job.defs[insts[i].def_idx];
            if (pd.h <= 95.0 && pd.w >= 450.0) horiz_st.push_back(i);
            else if (pd.w < 115.0 && pd.h >= 2.2 * pd.w) vert_st.push_back(i);
            else if (pd.w >= 140.0 && pd.area >= 0.08 * max_active_area) {
                if (insts[i].size == "XL" || insts[i].size == "S") big_xl_s.push_back(i);
                else big_l_m.push_back(i);
            } else if (pd.area >= 8000.0 && pd.area <= 60000.0) med_fil.push_back(i);
            else tiny_fil.push_back(i);
        }
        auto by_a = [&](int a, int b) { return job.defs[insts[a].def_idx].area > job.defs[insts[b].def_idx].area; };
        auto by_w = [&](int a, int b) { return job.defs[insts[a].def_idx].w > job.defs[insts[b].def_idx].w; };
        auto by_h = [&](int a, int b) { return job.defs[insts[a].def_idx].h > job.defs[insts[b].def_idx].h; };
        sort(big_xl_s.begin(), big_xl_s.end(), by_a);
        sort(big_l_m.begin(), big_l_m.end(), by_a);
        sort(med_fil.begin(), med_fil.end(), by_a);
        sort(horiz_st.begin(), horiz_st.end(), by_w);
        sort(vert_st.begin(), vert_st.end(), by_h);
        sort(tiny_fil.begin(), tiny_fil.end(), by_a);

        auto interleave_hi_lo = [](const vector<int>& src) {
            vector<int> out; out.reserve(src.size());
            size_t lo = 0, hi = src.size();
            while (lo < hi) {
                out.push_back(src[lo++]);
                if (lo < hi) out.push_back(src[--hi]);
            }
            return out;
        };
        vector<int> p_xs = interleave_hi_lo(big_xl_s);
        vector<int> p_lm = interleave_hi_lo(big_l_m);
        vector<int> big_all;
        size_t i1 = 0, i2 = 0;
        while (i1 < p_xs.size() || i2 < p_lm.size()) {
            if (i1 < p_xs.size()) big_all.push_back(p_xs[i1++]);
            if (i2 < p_lm.size()) big_all.push_back(p_lm[i2++]);
        }
        double acc_h = 0.0;
        size_t mf_i = 0;
        for (int bi : big_all) {
            ord.push_back(bi);
            acc_h += job.defs[insts[bi].def_idx].h;
            if (acc_h >= job.W * 0.90) {
                acc_h = 0.0;
                for (int k = 0; k < 4 && mf_i < med_fil.size(); ++k) ord.push_back(med_fil[mf_i++]);
            }
        }
        while (mf_i < med_fil.size()) ord.push_back(med_fil[mf_i++]);
        ord.insert(ord.end(), horiz_st.begin(), horiz_st.end());
        ord.insert(ord.end(), vert_st.begin(), vert_st.end());
        ord.insert(ord.end(), tiny_fil.begin(), tiny_fil.end());
    } else if (st.order_mode == 11 || st.order_mode == 12) {
        // 11: Wide-Block -> Horiz-Selvedge -> Tall-Side -> Fillers
        // 12: Wide-Block -> Tall-Side -> Fillers -> Horiz-Selvedge LAST (consolidates top headspace runway for long straps like DAY/PASS/LOOP!)
        double max_w = 0.0;
        for (int i = 0; i < M; ++i) max_w = max(max_w, job.defs[insts[i].def_idx].w);
        vector<int> wide_main, horiz_selv, tall_side, rest_fil;
        for (int i = 0; i < M; ++i) {
            const auto& pd = job.defs[insts[i].def_idx];
            if (pd.h <= 95.0 && pd.w >= 450.0) horiz_selv.push_back(i);
            else if (pd.w >= 0.45 * max_w && pd.h >= 120.0) wide_main.push_back(i);
            else if (pd.h >= 2.5 * pd.w) tall_side.push_back(i);
            else rest_fil.push_back(i);
        }
        auto by_a = [&](int a, int b) { return job.defs[insts[a].def_idx].area > job.defs[insts[b].def_idx].area; };
        auto by_w = [&](int a, int b) { return job.defs[insts[a].def_idx].w > job.defs[insts[b].def_idx].w; };
        auto by_h = [&](int a, int b) { return job.defs[insts[a].def_idx].h > job.defs[insts[b].def_idx].h; };
        sort(wide_main.begin(), wide_main.end(), by_a);
        sort(horiz_selv.begin(), horiz_selv.end(), by_w);
        sort(tall_side.begin(), tall_side.end(), by_h);
        sort(rest_fil.begin(), rest_fil.end(), by_a);
        if (st.order_mode == 11) {
            ord.insert(ord.end(), wide_main.begin(), wide_main.end());
            ord.insert(ord.end(), horiz_selv.begin(), horiz_selv.end());
            ord.insert(ord.end(), tall_side.begin(), tall_side.end());
            ord.insert(ord.end(), rest_fil.begin(), rest_fil.end());
        } else {
            ord.insert(ord.end(), wide_main.begin(), wide_main.end());
            ord.insert(ord.end(), tall_side.begin(), tall_side.end());
            ord.insert(ord.end(), rest_fil.begin(), rest_fil.end());
            ord.insert(ord.end(), horiz_selv.begin(), horiz_selv.end());
        }
    } else if (st.order_mode == 14) {
        // v10.0 Selvage-Carpet Underlay -> Curved Main Legs -> Fillers:
        // Lays narrow straight/rectangular straps & facings flush along y=0 & y=W FIRST (in small waves interleaved with curved legs)
        // so curved trouser legs (9968, 228) never trap a 45-85mm empty corridor along the two fabric selvedges!
        vector<int> selv_liner, main_panels, med_fil, tiny_fil;
        for (int i = 0; i < M; ++i) {
            if (used[i]) continue;
            const auto& pd = job.defs[insts[i].def_idx];
            bool is_liner = ((pd.h <= 108.0 && pd.w >= 160.0) || (pd.h <= 145.0 && pd.fill >= 0.88 && pd.w >= 2.2 * pd.h));
            if (is_liner) selv_liner.push_back(i);
            else if (pd.area >= 0.10 * max_active_area) main_panels.push_back(i);
            else if (pd.area >= 7000.0) med_fil.push_back(i);
            else tiny_fil.push_back(i);
        }
        auto by_a = [&](int a, int b) { return job.defs[insts[a].def_idx].area > job.defs[insts[b].def_idx].area; };
        auto by_w = [&](int a, int b) { return job.defs[insts[a].def_idx].w > job.defs[insts[b].def_idx].w; };
        sort(selv_liner.begin(), selv_liner.end(), by_w);
        // Interleave XL/S and L/M main panels so heights balance across W!
        sort(main_panels.begin(), main_panels.end(), by_a);
        vector<int> mp_mix;
        mp_mix.reserve(main_panels.size());
        size_t lo = 0, hi = main_panels.size();
        while (lo < hi) {
            mp_mix.push_back(main_panels[lo++]);
            if (lo < hi) mp_mix.push_back(main_panels[--hi]);
        }
        sort(med_fil.begin(), med_fil.end(), by_a);
        sort(tiny_fil.begin(), tiny_fil.end(), by_a);

        size_t sl_i = 0, mp_i = 0, mf_i = 0;
        while (mp_i < mp_mix.size()) {
            // Lay 2 selvedge liners (bottom y=0 & top y=W), then 5 curved main panels, then 2 medium pocket fillers!
            for (int k = 0; k < 2 && sl_i < selv_liner.size(); ++k) ord.push_back(selv_liner[sl_i++]);
            for (int k = 0; k < 5 && mp_i < mp_mix.size(); ++k) ord.push_back(mp_mix[mp_i++]);
            for (int k = 0; k < 2 && mf_i < med_fil.size(); ++k) ord.push_back(med_fil[mf_i++]);
        }
        while (sl_i < selv_liner.size()) ord.push_back(selv_liner[sl_i++]);
        while (mf_i < med_fil.size()) ord.push_back(med_fil[mf_i++]);
        ord.insert(ord.end(), tiny_fil.begin(), tiny_fil.end());
    } else if (st.order_mode == 15) {
        // v10.0 Periodic Balanced Mini-Wave Packer: splits 16..44-set super-markers into uniform ~2.6m waves
        // so large/small sizes and fillers stay 100% uniformly mixed from x=0 to x=L (zero tail starvation)!
        vector<int> unplaced_all;
        unplaced_all.reserve(M);
        double unplaced_ar = 0.0;
        for (int i = 0; i < M; ++i) {
            if (!used[i]) {
                unplaced_all.push_back(i);
                unplaced_ar += job.defs[insts[i].def_idx].area;
            }
        }
        int K_w = max(2, min(10, (int)llround((unplaced_ar / max(1.0, job.W)) / 2600.0)));
        // Group by def_idx so every wave gets an exact proportional quota of EVERY piece type & size!
        map<int, vector<int>> by_def;
        for (int id : unplaced_all) by_def[insts[id].def_idx].push_back(id);
        vector<vector<int>> wave_bins(K_w);
        int rr_w = 0;
        // Sort defs by descending area before round-robin distribution
        vector<int> def_keys;
        for (const auto& kv : by_def) def_keys.push_back(kv.first);
        sort(def_keys.begin(), def_keys.end(), [&](int a, int b) { return job.defs[a].area > job.defs[b].area; });
        for (int d : def_keys) {
            const auto& vec_i = by_def[d];
            // Distribute in pairs when possible so self-pairs stay inside the same wave!
            size_t idx_v = 0;
            while (idx_v + 1 < vec_i.size()) {
                wave_bins[rr_w % K_w].push_back(vec_i[idx_v]);
                wave_bins[rr_w % K_w].push_back(vec_i[idx_v + 1]);
                idx_v += 2;
                rr_w++;
            }
            while (idx_v < vec_i.size()) {
                wave_bins[rr_w % K_w].push_back(vec_i[idx_v++]);
                rr_w++;
            }
        }
        for (int w = 0; w < K_w; ++w) {
            // Within each wave: wide/main panels (hi-lo interleaved) -> tall side -> medium/small fillers -> horizontal straps last
            vector<int> w_main, w_fil, w_horiz;
            for (int id : wave_bins[w]) {
                const auto& pd = job.defs[insts[id].def_idx];
                if (pd.h <= 95.0 && pd.w >= 450.0) w_horiz.push_back(id);
                else if (pd.area >= 0.08 * max_active_area) w_main.push_back(id);
                else w_fil.push_back(id);
            }
            sort(w_main.begin(), w_main.end(), [&](int a, int b) { return job.defs[insts[a].def_idx].h > job.defs[insts[b].def_idx].h; });
            vector<int> w_main_hl;
            size_t lo = 0, hi = w_main.size();
            while (lo < hi) {
                w_main_hl.push_back(w_main[lo++]);
                if (lo < hi) w_main_hl.push_back(w_main[--hi]);
            }
            sort(w_fil.begin(), w_fil.end(), [&](int a, int b) { return job.defs[insts[a].def_idx].area > job.defs[insts[b].def_idx].area; });
            sort(w_horiz.begin(), w_horiz.end(), [&](int a, int b) { return job.defs[insts[a].def_idx].w > job.defs[insts[b].def_idx].w; });
            ord.insert(ord.end(), w_main_hl.begin(), w_main_hl.end());
            ord.insert(ord.end(), w_fil.begin(), w_fil.end());
            ord.insert(ord.end(), w_horiz.begin(), w_horiz.end());
        }
    } else {
        ord.resize(M);
        iota(ord.begin(), ord.end(), 0);
        sort(ord.begin(), ord.end(), [&](int a, int b) {
            const auto& pa = job.defs[insts[a].def_idx];
            const auto& pb = job.defs[insts[b].def_idx];
            switch (st.order_mode) {
                case 0: return pa.area > pb.area;
                case 1: return pa.h > pb.h;
                case 2: return pa.w > pb.w;
                case 3: return pa.bbox_waste > pb.bbox_waste;
                case 4: return max(pa.w, pa.h) > max(pb.w, pb.h);
                case 5:
                    if (insts[a].set_id != insts[b].set_id) return insts[a].set_id < insts[b].set_id;
                    return pa.area > pb.area;
                case 6: {
                    // Sandwich: huge concave/big (>80k) first, then long/tall strips, then medium, then tiny (<6k) last
                    auto tier = [](const PieceDef& d) {
                        if (d.area >= 80000.0) return 0;
                        if (max(d.w, d.h) >= 500.0) return 1;
                        if (d.area >= 6000.0) return 2;
                        return 3;
                    };
                    int ta = tier(pa), tb = tier(pb);
                    if (ta != tb) return ta < tb;
                    return pa.area > pb.area;
                }
                default: return pa.area > pb.area;
            }
        });
    }

    // Build unused lookup by def_idx for fast inline pairing
    vector<vector<int>> avail(job.defs.size());
    for (int i : ord) {
        if (!used[i]) avail[insts[i].def_idx].push_back(i);
    }

    // Unified main ordering loop: inline concave pair-clusters (rigid slide + chevron chains) + immediate taper slide!
    int blf_step = 0;
    for (int i : ord) {
        if (used[i]) continue;
        if (((++blf_step) & 7) == 0 && allow_abort && allow_abort->load(memory_order_relaxed) &&
            chrono::steady_clock::now() >= deadline) {
            return false;
        }
        const auto& in = insts[i];
        const auto& pd = job.defs[in.def_idx];

        // 1. Evaluate Best-of-Top-3 inline pair cluster (with Cavity-First Guard so small/medium pieces don't skip interior pockets!)
        struct BestPairHit {
            bool found = false;
            int pidx = -1;
            int match_i2 = -1;
            double bx = 0.0, by = 0.0;
            double cost = 1e30;
        } bp_hit;

        double cur_env_mm = bs.cur_max_gx * cell;
        if (st.use_pairs && pd.fill < 0.93 && in.def_idx < (int)best_pairs_of_def.size()) {
            auto r1_allowed = get_allowed_rots(i);
            int evaluated_pairs = 0;
            for (int pidx : best_pairs_of_def[in.def_idx]) {
                if (evaluated_pairs >= 4) break;
                const auto& pc = pairs[pidx];
                if (pc.exact_h > job.W || pc.exact_w > L_cap) continue;
                int my_r = (pc.d1 == in.def_idx) ? pc.r1 : pc.r2;
                int partner_d = (pc.d1 == in.def_idx) ? pc.d2 : pc.d1;
                int partner_r = (pc.d1 == in.def_idx) ? pc.r2 : pc.r1;
                if (find(r1_allowed.begin(), r1_allowed.end(), my_r) == r1_allowed.end()) continue;

                int match_i2 = -1;
                for (int cand_i2 : avail[partner_d]) {
                    if (used[cand_i2] || cand_i2 == i) continue;
                    if (job.rot_mode == 1) {
                        if (pc.same_set && insts[cand_i2].set_id != in.set_id) continue;
                        if (!pc.same_set && insts[cand_i2].set_id == in.set_id && my_r != partner_r) continue;
                    }
                    auto r2s = get_allowed_rots(cand_i2);
                    if (find(r2s.begin(), r2s.end(), partner_r) == r2s.end()) continue;
                    match_i2 = cand_i2;
                    break;
                }
                if (match_i2 < 0) continue;

                evaluated_pairs++;
                double bx = 0.0, by = 0.0;
                if (place_pair_blf(pc, bx, by)) {
                    const auto& pd1 = job.defs[pc.d1];
                    const auto& pd2 = job.defs[pc.d2];
                    double over_mm = (cur_env_mm > 0.0) ? max(0.0, (bx + pc.exact_w) - cur_env_mm) : (bx + pc.exact_w);
                    double area_norm = max(0.05, (pd1.area + pd2.area) / max(1.0, max_active_area));
                    double pcost = (over_mm * 8.0 + bx * 0.22) / area_norm;
                    if (pcost < bp_hit.cost) {
                        bp_hit = {true, pidx, match_i2, bx, by, pcost};
                    }
                }
            }
        }

        auto commit_best_pair = [&]() {
            const auto& pc = pairs[bp_hit.pidx];
            int match_i2 = bp_hit.match_i2;
            double bx = bp_hit.bx, by = bp_hit.by;
            int i_a = (pc.d1 == in.def_idx) ? i : match_i2;
            int i_b = (pc.d1 == in.def_idx) ? match_i2 : i;
            const auto& pd1 = job.defs[pc.d1];
            const auto& pd2 = job.defs[pc.d2];
            Placement pl1{insts[i_a].inst_id, pc.d1, insts[i_a].set_id, pc.r1, bx + pc.off1_x, by + pc.off1_y, pd1.w, pd1.h, false};
            Placement pl2{insts[i_b].inst_id, pc.d2, insts[i_b].set_id, pc.r2, bx + pc.off2_x, by + pc.off2_y, pd2.w, pd2.h, false};

            int yd_pair = (by + 0.5 * pc.exact_h < 0.5 * job.W) ? -1 : 1;
            slide_pair_rigid(sg, job.defs, out_pls, pl1, pl2, -1.0, 0.0, 48.0, L_cap);
            slide_pair_rigid(sg, job.defs, out_pls, pl1, pl2, 0.0, (double)yd_pair, 24.0, L_cap);
            slide_pair_rigid(sg, job.defs, out_pls, pl1, pl2, -0.70710678, 0.70710678 * yd_pair, 20.0, L_cap);
            slide_pair_rigid(sg, job.defs, out_pls, pl1, pl2, -1.0, 0.0, 20.0, L_cap);

            out_pls.push_back(pl1);
            sg.add_idx((int)out_pls.size() - 1, pl1);
            bs.stamp(pd1.rm_stamp[pl1.rot], max(0, (int)llround(pl1.dx / cell)), max(0, (int)llround(pl1.dy / cell)));

            slide_piece(sg, job.defs, out_pls, -1, pl2, -1.0, 0.0, 10.0, L_cap);
            slide_piece(sg, job.defs, out_pls, -1, pl2, 0.0, (double)yd_pair, 10.0, L_cap);
            out_pls.push_back(pl2);
            sg.add_idx((int)out_pls.size() - 1, pl2);
            bs.stamp(pd2.rm_stamp[pl2.rot], max(0, (int)llround(pl2.dx / cell)), max(0, (int)llround(pl2.dy / cell)));

            used[i] = 1; used[match_i2] = 1;

            // v10.0 Both-Ends Exact Continuous 3/4-Piece Chevron & Alternating 0+180+0 (+180) Tongue-and-Groove Zigzag Chain!
            // Tests extending from BOTH chain ends (end_a & end_b) so regardless of whether pl1 or pl2 is on top,
            // 3-high stacks (e.g. dev3 3xTHAND = 100x1349mm + 3xDAY = 1469mm <= 1500mm!) ALWAYS lock in!
            if (pc.d1 == pc.d2 && pd1.fill < 0.93) {
                Placement end_a = pl1, end_b = pl2;
                for (int ext = 0; ext < 2; ++ext) {
                    bool found_ext = false;
                    double best_ext_sc = 1e30;
                    Placement best_ext_pl{};
                    int best_extra_i = -1;
                    int best_which_end = 1;
                    double ref_max_x = max({cur_env_mm, end_a.dx + pd1.w, end_b.dx + pd1.w});
                    const double nudges[5] = {0.0, -0.02, 0.02, -0.30, 0.30};

                    const Placement anchors[2] = {end_b, end_a};
                    for (int e_idx = 0; e_idx < 2; ++e_idx) {
                        const Placement& anc = anchors[e_idx];
                        int next_r = (pc.r1 == pc.r2) ? pc.r1 : ((anc.rot == pc.r2) ? pc.r1 : pc.r2);
                        int extra_i = -1;
                        for (int ci : avail[pc.d1]) {
                            if (used[ci]) continue;
                            if (job.rot_mode == 1 && insts[ci].set_id == anc.set_id && next_r != anc.rot) continue;
                            auto rs_ext = get_allowed_rots(ci);
                            if (find(rs_ext.begin(), rs_ext.end(), next_r) == rs_ext.end()) continue;
                            extra_i = ci; break;
                        }
                        if (extra_i < 0) continue;

                        vector<pair<double, double>> step_cands;
                        if (pc.r1 == pc.r2) {
                            double sdx = pl2.dx - pl1.dx, sdy = pl2.dy - pl1.dy;
                            if (e_idx == 0) step_cands.emplace_back(sdx, sdy);
                            else step_cands.emplace_back(-sdx, -sdy);
                        } else {
                            for (int pidx2 : best_pairs_of_def[pc.d1]) {
                                const auto& pc2 = pairs[pidx2];
                                if (pc2.d1 != pc.d1 || pc2.d2 != pc.d1 || pc2.r1 == pc2.r2) continue;
                                if (pc2.r1 == anc.rot && pc2.r2 == next_r) {
                                    step_cands.emplace_back(pc2.off2_x - pc2.off1_x, pc2.off2_y - pc2.off1_y);
                                } else if (pc2.r2 == anc.rot && pc2.r1 == next_r) {
                                    step_cands.emplace_back(pc2.off1_x - pc2.off2_x, pc2.off1_y - pc2.off2_y);
                                }
                            }
                        }
                        for (const auto& sc_step : step_cands) {
                            double bx_e = anc.dx + sc_step.first;
                            double by_e = anc.dy + sc_step.second;
                            for (double ny_off : nudges) {
                                double ny = by_e + ny_off;
                                if (ny < 0.0 || ny + pd1.h > job.W) continue;
                                bool hit_n = false;
                                for (double nx_off : nudges) {
                                    double nx = bx_e + nx_off;
                                    if (nx < 0.0 || nx + pd1.w > L_cap) continue;
                                    if (sg.valid_at(job.defs, out_pls, -1, pc.d1, next_r, nx, ny, pd1.w, pd1.h, L_cap, SAFE_GAP)) {
                                        double over_e = max(0.0, (nx + pd1.w) - ref_max_x);
                                        double y_pref_e = (st.tie_mode == 0 && st.env_mode == 0) ? ny : min(ny, job.W - pd1.h - ny);
                                        double esc = over_e * 10.0 + nx * 0.25 + y_pref_e * 0.10;
                                        if (esc < best_ext_sc) {
                                            best_ext_sc = esc;
                                            best_ext_pl = {insts[extra_i].inst_id, pc.d1, insts[extra_i].set_id, next_r, nx, ny, pd1.w, pd1.h, false};
                                            best_extra_i = extra_i;
                                            best_which_end = (e_idx == 0) ? 1 : 0;
                                            found_ext = true;
                                        }
                                        hit_n = true;
                                        break;
                                    }
                                }
                                if (hit_n) break;
                            }
                        }
                    }
                    if (!found_ext || best_extra_i < 0) break;
                    int yd_e = (st.tie_mode == 0 && st.env_mode == 0) ? -1 : ((best_ext_pl.dy < job.W - (best_ext_pl.dy + pd1.h)) ? -1 : 1);
                    slide_piece(sg, job.defs, out_pls, -1, best_ext_pl, -1.0, 0.0, 8.0, L_cap);
                    slide_piece(sg, job.defs, out_pls, -1, best_ext_pl, 0.0, (double)yd_e, 8.0, L_cap);
                    out_pls.push_back(best_ext_pl);
                    sg.add_idx((int)out_pls.size() - 1, best_ext_pl);
                    bs.stamp(pd1.rm_stamp[best_ext_pl.rot], max(0, (int)llround(best_ext_pl.dx / cell)), max(0, (int)llround(best_ext_pl.dy / cell)));
                    used[best_extra_i] = 1;
                    if (best_which_end == 1) end_b = best_ext_pl;
                    else end_a = best_ext_pl;
                }
            }
        };

        // Commit pair immediately UNLESS piece is a medium/small filler (<35% max_active_area) whose pair failed to enter interior cavities!
        bool test_single_cavity_vs_pair = false;
        if (bp_hit.found) {
            const auto& bpc = pairs[bp_hit.pidx];
            bool pair_in_cavity = (cur_env_mm > 0.0 && bp_hit.bx + bpc.exact_w <= cur_env_mm - 15.0);
            if (pair_in_cavity || pd.area >= 0.35 * max_active_area || cur_env_mm <= 0.0) {
                commit_best_pair();
                continue;
            }
            test_single_cavity_vs_pair = true;
        }

        // 2. Single piece BLF placement (InnerBit + quick_exact_valid + unbiased dual-rotation taper slide!)
        auto rots = get_allowed_rots(i);
        if (rots.size() == 2 && (i & 1)) swap(rots[0], rots[1]);
        int mgx = (int)floor((L_cap - pd.w) / cell);
        int mgy = (int)floor((job.W - pd.h) / cell);
        if (mgx < 0 || mgy < 0) return false;
        int pw_nom = (int)ceil(pd.w / cell);
        int x_stride = st.fine_stride
            ? ((pw_nom >= 200) ? 4 : ((pw_nom >= 50) ? 2 : 1))
            : ((pw_nom >= 200) ? 10 : ((pw_nom >= 60) ? 5 : ((pw_nom >= 25) ? 2 : 1)));
        int y_stride = st.fine_stride ? 1 : ((mgy > 450) ? 2 : 1);
        bool is_multi_cand = (pd.area >= 0.08 * max_active_area || pd.fill < 0.85);

        struct CandPos { double sc; int r, gx, gy; double qx, qy; };
        vector<CandPos> all_cands;
        all_cands.reserve(8);
        double best_sc = 1e30;
        int min_fgx = mgx + 1;
        int c_slack = (st.contact_w > 0.0) ? 20 : 0;
        int best_r = -1, best_gx = -1, best_gy = -1;
        double best_qx = 0.0, best_qy = 0.0;

        vector<int> gy_seq;
        build_gy_seq(mgy, y_stride, gy_seq);

        for (int r : rots) {
            const RasterMask& rm = pd.rm_query[r];
            vector<CandPos> rot_cands;
            rot_cands.reserve(4);
            double r_best_sc = 1e30;
            int r_min_fgx = mgx + 1;

            for (int gy : gy_seq) {
                int gx_lim = mgx;
                if (st.contact_w > 0.0 && (is_multi_cand ? !rot_cands.empty() : best_r >= 0)) {
                    gx_lim = min(mgx, (is_multi_cand ? r_min_fgx : min_fgx) + c_slack);
                } else if (!is_multi_cand && best_r >= 0) {
                    gx_lim = max_gx_for_score(best_sc, pw_nom, mgx);
                } else if (is_multi_cand && rot_cands.size() >= 4) {
                    gx_lim = max_gx_for_score(rot_cands.back().sc, pw_nom, mgx);
                }
                if (gx_lim < 0) continue;
                int fgx = -1, gx = 0;
                while (gx <= gx_lim) {
                    if (!bs.collides(rm, gx, gy)) {
                        int b = max(0, gx - x_stride + 1);
                        while (b < gx && bs.collides(rm, b, gy)) b++;
                        fgx = b;
                        break;
                    }
                    gx += x_stride;
                }
                if (fgx < 0 && gx - x_stride < gx_lim) {
                    for (int b = max(0, gx - x_stride + 1); b <= gx_lim; ++b) {
                        if (!bs.collides(rm, b, gy)) { fgx = b; break; }
                    }
                }
                if (fgx >= 0) {
                    if (fgx < r_min_fgx) r_min_fgx = fgx;
                    if (fgx < min_fgx) min_fgx = fgx;
                    double sc = score_pos(rm, r, is_multi_cand, &pd, fgx, gy, pw_nom, mgy, is_multi_cand ? r_min_fgx : min_fgx);
                    bool worth_check = is_multi_cand ? (rot_cands.size() < 4 || sc < rot_cands.back().sc) : (sc < best_sc);
                    if (worth_check) {
                        double qx = 0.0, qy = 0.0;
                        bool exact_hit = false;
                        int chosen_fgx = fgx;
                        for (int adv = 0; adv <= 2 && fgx + adv <= mgx; ++adv) {
                            if (quick_exact_valid(in.def_idx, r, pd.w, pd.h, (fgx + adv) * cell, gy * cell, qx, qy)) {
                                chosen_fgx = fgx + adv;
                                exact_hit = true;
                                break;
                            }
                        }
                        if (!exact_hit) continue;
                        if (chosen_fgx != fgx) sc = score_pos(rm, r, is_multi_cand, &pd, chosen_fgx, gy, pw_nom, mgy);
                        if (is_multi_cand) {
                            bool replaced = false;
                            bool distinct = true;
                            for (auto& tc : rot_cands) {
                                if (abs(tc.gy - gy) < 12) {
                                    distinct = false;
                                    if (sc < tc.sc) { tc = {sc, r, chosen_fgx, gy, qx, qy}; replaced = true; }
                                    break;
                                }
                            }
                            if (distinct && (rot_cands.size() < 4 || sc < rot_cands.back().sc)) {
                                rot_cands.push_back({sc, r, chosen_fgx, gy, qx, qy});
                                replaced = true;
                            }
                            if (replaced) {
                                sort(rot_cands.begin(), rot_cands.end(), [](const CandPos& a, const CandPos& b) { return a.sc < b.sc; });
                                if (rot_cands.size() > 4) rot_cands.pop_back();
                                r_best_sc = rot_cands[0].sc;
                            }
                        } else if (sc < best_sc) {
                            best_sc = sc; best_r = r; best_gx = chosen_fgx; best_gy = gy;
                            best_qx = qx; best_qy = qy;
                        }
                    }
                }
            }
            if (is_multi_cand) {
                for (const auto& rc : rot_cands) all_cands.push_back(rc);
            }
        }
        if (is_multi_cand ? all_cands.empty() : (best_r < 0)) return false;

        auto resolve_and_slide = [&](int r, double init_x, double init_y, Placement& out_pl) -> bool {
            double dx = init_x, dy = init_y;
            if (!sg.valid_at(job.defs, out_pls, -1, in.def_idx, r, dx, dy, pd.w, pd.h, L_cap, SAFE_GAP)) {
                double qx = 0.0, qy = 0.0;
                if (!quick_exact_valid(in.def_idx, r, pd.w, pd.h, dx, dy, qx, qy)) {
                    bool ok_fb = false;
                    for (double nx_off = cell * 1.5; nx_off <= 60.0; nx_off += cell) {
                        if (sg.valid_at(job.defs, out_pls, -1, in.def_idx, r, dx + nx_off, dy, pd.w, pd.h, L_cap, SAFE_GAP)) {
                            dx += nx_off; ok_fb = true; break;
                        }
                    }
                    if (!ok_fb) return false;
                } else {
                    dx = qx; dy = qy;
                }
            }
            out_pl = {in.inst_id, in.def_idx, in.set_id, r, dx, dy, pd.w, pd.h, false};
            int yd = (st.tie_mode == 0 && st.env_mode == 0) ? -1 : ((out_pl.dy < job.W - (out_pl.dy + out_pl.h)) ? -1 : 1);
            slide_piece_taper(sg, job.defs, out_pls, -1, out_pl, -1, yd, L_cap, 1.0);
            return true;
        };

        Placement pl;
        bool placed_ok = false;
        if (is_multi_cand && !all_cands.empty()) {
            double best_cont_sc = 1e30;
            double cur_max_x_mm = bs.cur_max_gx * cell;
            for (const auto& tc : all_cands) {
                Placement cand;
                if (!resolve_and_slide(tc.r, tc.qx, tc.qy, cand)) continue;
                double cont_obj;
                double max_y_mm = max(1.0, job.W - cand.h);
                double wall_frac_mm = min(cand.dy, max(0.0, max_y_mm - cand.dy)) / max(1.0, 0.5 * max_y_mm);
                if (st.env_mode == 4) {
                    double col_stag_mm = (cur_max_x_mm > 0.0) ? min(420.0 * cell, max(90.0 * cell, cand.w * 0.44)) : 0.0;
                    double over_mm = (cur_max_x_mm > 0.0) ? max(0.0, (cand.dx + cand.w) - cur_max_x_mm) : cand.dx;
                    double over_pen = min(over_mm, col_stag_mm) * 0.20 + max(0.0, over_mm - col_stag_mm) * 6.5;
                    int gy_c = min((int)bs.row_sky_gx.size() - 1, max(0, (int)llround((cand.dy + 0.5 * cand.h) / cell)));
                    double gap_mm = (cur_max_x_mm > 0.0) ? max(0.0, cand.dx - bs.row_sky_gx[gy_c] * cell) : cand.dx;
                    cont_obj = over_pen + gap_mm * 0.36 + wall_frac_mm * 22.0 + (cand.dx + 0.08 * pd.centroid_x[cand.rot]) * 0.10;
                } else if (st.env_mode == 3) {
                    double col_stag_mm = (cur_max_x_mm > 0.0) ? min(195.0 * cell, max(65.0 * cell, cand.w / 3.0)) : 0.0;
                    double over_mm = (cur_max_x_mm > 0.0) ? max(0.0, (cand.dx + cand.w) - cur_max_x_mm) : cand.dx;
                    double over_pen = min(over_mm, col_stag_mm) * 0.28 + max(0.0, over_mm - col_stag_mm) * 6.5;
                    cont_obj = over_pen + wall_frac_mm * 26.0 + (cand.dx + 0.08 * pd.centroid_x[cand.rot]) * 0.14;
                } else if (st.env_mode == 2) {
                    double col_stag_mm = (cur_max_x_mm > 0.0) ? min(165.0 * cell, max(55.0 * cell, cand.w * 0.25)) : 0.0;
                    double over_mm = (cur_max_x_mm > 0.0) ? max(0.0, (cand.dx + cand.w) - cur_max_x_mm) : cand.dx;
                    double over_pen = min(over_mm, col_stag_mm) * 0.35 + max(0.0, over_mm - col_stag_mm) * 6.0;
                    double y_raw = (st.tie_mode == 1) ? (max_y_mm - cand.dy) : ((st.tie_mode == 2) ? min(cand.dy, max_y_mm - cand.dy) : cand.dy);
                    double y_den = (st.tie_mode == 2) ? max(1.0, 0.5 * max_y_mm) : max_y_mm;
                    cont_obj = over_pen + (y_raw / y_den) * 32.0 + (cand.dx + 0.08 * pd.centroid_x[cand.rot]) * 0.14;
                } else if (st.env_mode == 1 && cur_max_x_mm > 0.0) {
                    cont_obj = max(0.0, (cand.dx + cand.w) - cur_max_x_mm) * 8.0 + (cand.dx + 0.08 * pd.centroid_x[cand.rot]) * 0.35 + st.x_weight * cand.w * 0.2;
                } else {
                    cont_obj = (cand.dx + 0.08 * pd.centroid_x[cand.rot]) + st.x_weight * cand.w;
                }
                double wf = (cand.dy <= 6.0) ? pd.bot_fill[cand.rot] : ((cand.dy + cand.h >= job.W - 6.0) ? pd.top_fill[cand.rot] : 0.0);
                cont_obj -= 16.0 * wf + 10.0 * (pd.left_fill[cand.rot] - pd.right_fill[cand.rot]);
                double tie = (st.env_mode >= 3 || st.tie_mode == 2) ? min(cand.dy, max(0.0, job.W - cand.h - cand.dy)) :
                             ((st.tie_mode == 1) ? (job.W - cand.h - cand.dy) : cand.dy);
                double tot_sc = cont_obj * 10000.0 + tie;
                if (tot_sc < best_cont_sc) {
                    best_cont_sc = tot_sc;
                    pl = cand;
                    placed_ok = true;
                }
            }
        } else {
            placed_ok = resolve_and_slide(best_r, best_qx, best_qy, pl);
        }
        if (!placed_ok) {
            if (test_single_cavity_vs_pair && bp_hit.found) {
                commit_best_pair();
                continue;
            }
            return false;
        }
        // Cavity-First Guard comparison: if single piece did NOT enter a deep interior cavity, commit the interlocked pair instead!
        if (test_single_cavity_vs_pair && bp_hit.found) {
            bool single_in_deep_cavity = (pl.dx + pl.w <= cur_env_mm - 20.0 && pl.dx + pl.w < bp_hit.bx - 40.0);
            if (!single_in_deep_cavity) {
                commit_best_pair();
                continue;
            }
        }
        best_r = pl.rot;

        out_pls.push_back(pl);
        sg.add_idx((int)out_pls.size() - 1, pl);
        bs.stamp(pd.rm_stamp[best_r], max(0, (int)llround(pl.dx / cell)), max(0, (int)llround(pl.dy / cell)));
        used[i] = 1;
    }

    if ((int)out_pls.size() != M) return false;
    shift_to_origin_if_unlocked(out_pls, insts);
    out_max_x = layout_max_x(out_pls);
    return true;
}

// ---------------- v8.0 Macro-LNS (Prefix-Freeze Suffix Re-BLF + Accordion Window-Weld + Density Zone-LNS) ----------------
static bool zone_lns_improve(const Job& job, const vector<Instance>& insts,
                             const vector<PairCluster>& pairs,
                             const vector<vector<int>>& best_pairs_of_def,
                             double max_active_area, double cell,
                             double fine_cell, vector<Placement>& pls, double base_L,
                             mt19937& rng, chrono::steady_clock::time_point deadline) {
    int m = (int)pls.size();
    if (m < 8) return false;
    vector<int> unlocked_ids;
    for (int i = 0; i < m; ++i) if (!pls[i].locked) unlocked_ids.push_back(i);
    if ((int)unlocked_ids.size() < 6) return false;

    uniform_real_distribution<double> u01(0.0, 1.0);
    int roll = (int)(rng() % 100);

    // Helper: Re-nest unplaced suffix/window onto `kept` using full Pair-Aware Dual-Wall BLF (3 diverse trials)
    auto repack_with_pair_blf = [&](vector<Placement>& kept_block) -> bool {
        if (chrono::steady_clock::now() >= deadline) return false;
        vector<uint8_t> is_kept_inst(insts.size(), 0);
        for (const auto& kp : kept_block) {
            if (kp.inst_id >= 0 && kp.inst_id < (int)insts.size()) is_kept_inst[kp.inst_id] = 1;
        }
        vector<int> rem_insts;
        for (int idx = 0; idx < (int)insts.size(); ++idx) {
            if (!is_kept_inst[idx] && !insts[idx].locked) rem_insts.push_back(idx);
        }
        if (rem_insts.empty()) return false;

        double L_try = min(job.max_table_length, base_L * 1.01 + 40.0);
        double best_L_out = 1e18;
        vector<Placement> best_out;
        bool deep_rem = getenv("MS_FINE") && (chrono::duration<double>(deadline - chrono::steady_clock::now()).count() > 2.5);

        for (int att = 0; att < 4; ++att) {
            if (chrono::steady_clock::now() >= deadline) break;
            BlfStrategy st;
            st.fine_stride = deep_rem && (att < 2);
            if (att == 0) {
                // Exact W-Column Subset-Sum Height Bin-Packer + Dual-Wall Sandwich!
                st.order_mode = 13;
                st.tie_mode = 2;
                st.env_mode = 3;
                st.x_weight = 1.0;
                st.use_pairs = true;
                st.contact_w = 0.12;
            } else if (att == 1) {
                // v10.0 Selvage-Carpet Underlay (14) or Periodic Balanced Mini-Wave (15) + Herringbone/Dual-Wall
                st.order_mode = (rng() & 1) ? 14 : 15;
                st.tie_mode = 2;
                st.env_mode = (rng() & 1) ? 4 : 3;
                st.x_weight = 0.85;
                st.use_pairs = true;
                st.contact_w = 0.18;
            } else if (att == 2) {
                // Runway-Selvedge-Last (strict bottom-up runway 33% of time) or Size-Complement
                bool strict_runway = (rng() % 3 == 0);
                st.order_mode = strict_runway ? 12 : ((rng() & 1) ? 12 : 10);
                st.tie_mode = strict_runway ? 0 : 2;
                st.env_mode = strict_runway ? 0 : ((rng() & 1) ? 3 : 2);
                st.x_weight = strict_runway ? 0.0 : 0.85;
                st.use_pairs = true;
                st.contact_w = 0.0;
            } else {
                // Jittered area order on remaining pieces + Dual-Wall / Herringbone Shingle
                st.tie_mode = (rng() % 3 == 0) ? 0 : 2;
                st.env_mode = (rng() & 1) ? 4 : 3;
                st.x_weight = 0.5;
                st.use_pairs = (rng() & 1);
                st.contact_w = 0.18;
                vector<pair<double, int>> keys;
                keys.reserve(rem_insts.size());
                for (int id : rem_insts) {
                    keys.emplace_back(job.defs[insts[id].def_idx].area * (0.82 + 0.36 * u01(rng)), id);
                }
                sort(keys.begin(), keys.end(), [](const auto& a, const auto& b) { return a.first > b.first; });
                st.custom_order.reserve(keys.size());
                for (const auto& kv : keys) st.custom_order.push_back(kv.second);
            }

            static const atomic<bool> kAlwaysAbort(true);
            vector<Placement> cand;
            double mx = 0.0;
            if (run_blf(job, insts, pairs, best_pairs_of_def, max_active_area, cell, L_try, st, rng, cand, mx, deadline, &kAlwaysAbort, &kept_block)) {
                double jx = jostle_compact(job.defs, insts, cand, job.W, L_try, job.rot_mode, 1, deadline);
                if (!has_any_locked(insts) && jx < base_L + 45.0 &&
                    vacuum_tail_into_pockets(job, insts, cell, cand, deadline)) {
                    jx = jostle_compact(job.defs, insts, cand, job.W, jx + 1.0, job.rot_mode, 1, deadline);
                }
                if (jx < best_L_out) {
                    best_L_out = jx;
                    best_out = move(cand);
                }
            }
        }
        if (best_out.empty()) return false;
        pls = move(best_out);
        return true;
    };

    // MODE 6 (24%): Cyclic-Roll Head-Demolish LNS (Demolishes bad x=0..cut_x XL-only wall, shifts dense core to x=0, re-BLFs head!)
    if (!has_any_locked(insts) && roll < 24 && base_L >= 2400.0 && (int)unlocked_ids.size() >= 16) {
        int n_bins = 12;
        vector<double> bin_ar(n_bins, 0.0);
        double bw = max(1.0, base_L / n_bins);
        for (int i = 0; i < m; ++i) {
            int b0 = max(0, min(n_bins - 1, (int)(pls[i].dx / bw)));
            int b1 = max(0, min(n_bins - 1, (int)((pls[i].dx + pls[i].w) / bw)));
            for (int b = b0; b <= b1; ++b) {
                double sx0 = b * bw, sx1 = (b + 1) * bw;
                double ov = min(pls[i].dx + pls[i].w, sx1) - max(pls[i].dx, sx0);
                if (ov > 0.0) bin_ar[b] += job.defs[pls[i].def_idx].area * (ov / max(1.0, pls[i].w));
            }
        }
        int worst_head_b = 0;
        for (int b = 0; b <= 4; ++b) {
            if (bin_ar[b] < bin_ar[worst_head_b]) worst_head_b = b;
        }
        double cut_x = (rng() % 3 == 0)
            ? (base_L * (0.18 + 0.28 * u01(rng)))
            : max(0.16 * base_L, min(0.46 * base_L, (worst_head_b + 1) * bw + 0.15 * bw));

        vector<int> by_cx = unlocked_ids;
        sort(by_cx.begin(), by_cx.end(), [&](int a, int b) {
            return (pls[a].dx + 0.5 * pls[a].w) < (pls[b].dx + 0.5 * pls[b].w);
        });
        int max_rip = max(24, min(96, (m * 2) / 5));
        vector<uint8_t> is_rip(m, 0);
        int rip_cnt = 0;
        for (int id : by_cx) {
            if (rip_cnt >= max_rip) break;
            if (pls[id].dx + 0.5 * pls[id].w <= cut_x || rip_cnt < 10) {
                is_rip[id] = 1;
                rip_cnt++;
            }
        }
        // Also rip 6 rightmost tail pieces so head+tail merge seamlessly
        for (int k = (int)by_cx.size() - 1, tc = 0; k >= 0 && tc < 6; --k) {
            if (!is_rip[by_cx[k]]) { is_rip[by_cx[k]] = 1; rip_cnt++; tc++; }
        }
        vector<Placement> kept;
        kept.reserve(m - rip_cnt);
        for (int i = 0; i < m; ++i) if (!is_rip[i]) kept.push_back(pls[i]);
        if (rip_cnt >= 8 && !kept.empty()) {
            shift_to_origin_if_unlocked(kept, insts);
            jostle_compact(job.defs, insts, kept, job.W, base_L, job.rot_mode, 0, deadline);
            if (repack_with_pair_blf(kept)) return true;
        }
    }

    // MODE 4 (30%): Prefix-Freeze + Pair-Aware Dual-Wall Suffix Re-BLF (Eliminates Tail Collapse!)
    if (roll >= 24 && roll < 54 && (int)unlocked_ids.size() >= 14) {
        // Locate worst density drop in [0.42*base_L, 0.84*base_L]
        int n_bins = 12;
        vector<double> bin_ar(n_bins, 0.0);
        double bw = max(1.0, base_L / n_bins);
        for (int i = 0; i < m; ++i) {
            int b0 = max(0, min(n_bins - 1, (int)(pls[i].dx / bw)));
            int b1 = max(0, min(n_bins - 1, (int)((pls[i].dx + pls[i].w) / bw)));
            for (int b = b0; b <= b1; ++b) {
                double sx0 = b * bw, sx1 = (b + 1) * bw;
                double ov = min(pls[i].dx + pls[i].w, sx1) - max(pls[i].dx, sx0);
                if (ov > 0.0) bin_ar[b] += job.defs[pls[i].def_idx].area * (ov / max(1.0, pls[i].w));
            }
        }
        int worst_b = 6;
        for (int b = 5; b <= 10; ++b) {
            if (bin_ar[b] < bin_ar[worst_b]) worst_b = b;
        }
        double cut_x = (rng() % 3 == 0)
            ? (base_L * (0.46 + 0.34 * u01(rng)))
            : max(0.38 * base_L, min(0.82 * base_L, worst_b * bw - 0.15 * bw + (u01(rng) - 0.5) * 0.4 * bw));

        vector<Placement> kept;
        kept.reserve(m);
        int rip_cnt = 0;
        int max_rip = max(32, min(110, m / 2));
        // Sort by center X descending so if > max_rip, we rip the rightmost max_rip pieces
        vector<int> by_cx = unlocked_ids;
        sort(by_cx.begin(), by_cx.end(), [&](int a, int b) {
            return (pls[a].dx + 0.5 * pls[a].w) > (pls[b].dx + 0.5 * pls[b].w);
        });
        vector<uint8_t> is_rip(m, 0);
        for (int id : by_cx) {
            if (rip_cnt >= max_rip) break;
            if (pls[id].dx + 0.5 * pls[id].w >= cut_x || rip_cnt < 12) {
                is_rip[id] = 1;
                rip_cnt++;
            }
        }
        for (int i = 0; i < m; ++i) {
            if (!is_rip[i]) kept.push_back(pls[i]);
        }
        if (rip_cnt >= 8 && !kept.empty()) {
            if (!has_any_locked(insts)) {
                jostle_compact(job.defs, insts, kept, job.W, base_L, job.rot_mode, 0, deadline);
            }
            if (repack_with_pair_blf(kept)) return true;
        }
    }

    // MODE 5 (28%): Accordion Interior-Window Delete + Left-Weld + Pair-Aware Re-BLF (Eliminates Giant Interior/Seam Holes!)
    if (roll >= 54 && roll < 82 && base_L >= 2600.0 && (int)unlocked_ids.size() >= 16) {
        double win_w = max(950.0, min(2600.0, base_L * (0.10 + 0.10 * u01(rng))));
        double max_sx0 = max(100.0, base_L - win_w - 300.0);
        double best_sx0 = 0.0, worst_ar = 1e18;
        if (rng() % 20 < 9) {
            // Directly target SEAM-COMPOSE joints (1/2, 1/3, 2/3, 1/4, 3/4) to dissolve vertical waistband dams!
            const double seam_fracs[5] = {0.50, 0.333333, 0.666667, 0.25, 0.75};
            double sf = seam_fracs[rng() % 5];
            double jitter_x = (u01(rng) - 0.5) * 0.25 * win_w;
            best_sx0 = max(0.0, min(max_sx0, sf * base_L - 0.5 * win_w + jitter_x));
        } else {
            int n_scan = 36;
            for (int s = 0; s < n_scan; ++s) {
                double sx0 = (s < 30) ? (max_sx0 * s / 29.0) : (u01(rng) * max_sx0);
                double sx1 = sx0 + win_w;
                double ar = 0.0;
                for (int i = 0; i < m; ++i) {
                    double ov_x = min(pls[i].dx + pls[i].w, sx1) - max(pls[i].dx, sx0);
                    if (ov_x > 0.0) {
                        ar += job.defs[pls[i].def_idx].area * (ov_x / max(1.0, pls[i].w));
                    }
                }
                ar *= (0.96 + 0.08 * u01(rng));
                if (ar < worst_ar) { worst_ar = ar; best_sx0 = sx0; }
            }
        }
        double sx1 = best_sx0 + win_w;
        vector<uint8_t> is_rip(m, 0);
        vector<int> win_ids;
        for (int id : unlocked_ids) {
            double cx = pls[id].dx + 0.5 * pls[id].w;
            if (cx >= best_sx0 && cx < sx1) win_ids.push_back(id);
        }
        if ((int)win_ids.size() > 68) {
            shuffle(win_ids.begin(), win_ids.end(), rng);
            win_ids.resize(68);
        }
        for (int id : win_ids) is_rip[id] = 1;
        // Also rip 6..10 rightmost tail-cap pieces (e.g. vertical waistbands) so they re-pack cleanly at the end!
        if ((int)win_ids.size() >= 4) {
            vector<int> tail_s = unlocked_ids;
            sort(tail_s.begin(), tail_s.end(), [&](int a, int b) {
                return (pls[a].dx + pls[a].w) > (pls[b].dx + pls[b].w);
            });
            int n_te = 6 + (int)(rng() % 5);
            for (int id : tail_s) {
                if (n_te <= 0) break;
                if (!is_rip[id]) { is_rip[id] = 1; win_ids.push_back(id); n_te--; }
            }
        }

        if ((int)win_ids.size() >= 6) {
            vector<Placement> kept;
            vector<uint8_t> right_block;
            kept.reserve(m - win_ids.size());
            right_block.reserve(m - win_ids.size());
            double max_left_x = 0.0, min_right_x = 1e18;
            for (int i = 0; i < m; ++i) {
                if (is_rip[i]) continue;
                kept.push_back(pls[i]);
                double cx = pls[i].dx + 0.5 * pls[i].w;
                bool is_r = (!pls[i].locked && cx >= sx1);
                right_block.push_back(is_r ? 1 : 0);
                if (is_r) min_right_x = min(min_right_x, pls[i].dx);
                else if (cx < best_sx0) max_left_x = max(max_left_x, pls[i].dx + pls[i].w);
            }
            // Step A: Rigid block shift across guaranteed empty gap
            if (!has_any_locked(insts) && min_right_x < 1e17 && min_right_x > max_left_x + 1.0) {
                double r_shift = min_right_x - max_left_x - 0.5;
                for (size_t k = 0; k < kept.size(); ++k) {
                    if (right_block[k]) kept[k].dx = max(0.0, kept[k].dx - r_shift);
                }
            }
            // Step B: Multi-scale coarse leftward leap + taper weld in ascending dx order!
            SpatialGrid wsg;
            wsg.init(base_L + 40.0, job.W, (int)kept.size(), 120.0);
            wsg.clear_and_rebuild(kept);
            vector<int> k_ord(kept.size());
            iota(k_ord.begin(), k_ord.end(), 0);
            sort(k_ord.begin(), k_ord.end(), [&](int a, int b) { return kept[a].dx < kept[b].dx; });
            for (int k : k_ord) {
                if (kept[k].locked) continue;
                Placement cand = kept[k];
                for (double step_l : {256.0, 64.0, 16.0}) {
                    while (cand.dx >= step_l) {
                        if (wsg.valid_at(job.defs, kept, k, cand.def_idx, cand.rot, cand.dx - step_l, cand.dy, cand.w, cand.h, base_L + 10.0, SAFE_GAP)) {
                            cand.dx -= step_l;
                        } else {
                            // Y-Dodge around small protrusions so right-hand block flows smoothly across deleted seam/window!
                            bool dodged = false;
                            const double yd_tries[4] = {cand.dy - 24.0, cand.dy + 24.0, 0.0, job.W - cand.h};
                            for (double try_y : yd_tries) {
                                double cy = max(0.0, min(job.W - cand.h, try_y));
                                if (fabs(cy - cand.dy) < 1.0) continue;
                                if (wsg.valid_at(job.defs, kept, k, cand.def_idx, cand.rot, cand.dx - step_l, cy, cand.w, cand.h, base_L + 10.0, SAFE_GAP)) {
                                    cand.dx -= step_l;
                                    cand.dy = cy;
                                    dodged = true;
                                    break;
                                }
                            }
                            if (!dodged) break;
                        }
                    }
                }
                int yd = (cand.dy < job.W - (cand.dy + cand.h)) ? -1 : 1;
                slide_piece_taper(wsg, job.defs, kept, k, cand, -1, yd, base_L + 10.0, 1.2);
                if (fabs(cand.dx - kept[k].dx) > 1e-6 || fabs(cand.dy - kept[k].dy) > 1e-6) {
                    kept[k] = cand;
                    wsg.add_idx(k, cand);
                }
            }
            if (!has_any_locked(insts)) {
                jostle_compact(job.defs, insts, kept, job.W, base_L, job.rot_mode, 0, deadline);
            }
            if (repack_with_pair_blf(kept)) return true;
        }
    }

    // Diversified 4-Mode Local/Window Ruin (remaining 35% + fallback)
    int lns_mode = rng() % 4;
    vector<uint8_t> removed(m, 0);
    int total_rip = 0;
    bool is_big_window_mode = (lns_mode == 3);

    if (lns_mode == 0) {
        // Mode 0: Stochastic Low-Density Interior Slice (top 2 lowest) + Tail
        double slice_area[8] = {0};
        double sw = max(1.0, base_L / 8.0);
        for (int i = 0; i < m; ++i) {
            double cx = pls[i].dx + 0.5 * pls[i].w;
            int b = max(0, min(7, (int)(cx / sw)));
            slice_area[b] += job.defs[pls[i].def_idx].area;
        }
        vector<int> slices = {0, 1, 2, 3, 4, 5, 6};
        sort(slices.begin(), slices.end(), [&](int a, int b) { return slice_area[a] < slice_area[b]; });
        int b_pick = (rng() % 3 == 0 && slices.size() > 1) ? slices[1] : slices[0];

        vector<int> slice_cands;
        double sx0 = b_pick * sw, sx1 = (b_pick + 1) * sw;
        for (int i : unlocked_ids) {
            double cx = pls[i].dx + 0.5 * pls[i].w;
            if (cx >= sx0 && cx < sx1 && job.defs[pls[i].def_idx].area < 95000.0) {
                slice_cands.push_back(i);
            }
        }
        shuffle(slice_cands.begin(), slice_cands.end(), rng);
        for (size_t k = 0; k < slice_cands.size() && k < 10; ++k) {
            removed[slice_cands[k]] = 1;
            total_rip++;
        }

        sort(unlocked_ids.begin(), unlocked_ids.end(), [&](int a, int b) {
            return (pls[a].dx + pls[a].w) > (pls[b].dx + pls[b].w);
        });
        int n_tail = min(22 - total_rip, min((int)unlocked_ids.size(), 8 + (int)(rng() % 7)));
        for (int k = 0; k < (int)unlocked_ids.size() && n_tail > 0; ++k) {
            int id = unlocked_ids[k];
            if (!removed[id]) { removed[id] = 1; total_rip++; n_tail--; }
        }
    } else if (lns_mode == 1) {
        // Mode 1: Sliding X-Window Pocket + up to 2 Large-Piece Re-orientations + Tail
        double win_w = max(200.0, 0.16 * base_L);
        double sx0 = u01(rng) * (0.72 * base_L);
        double sx1 = sx0 + win_w;
        vector<int> win_cands;
        for (int i : unlocked_ids) {
            double cx = pls[i].dx + 0.5 * pls[i].w;
            if (cx >= sx0 && cx < sx1) win_cands.push_back(i);
        }
        shuffle(win_cands.begin(), win_cands.end(), rng);
        int large_ripped = 0;
        for (int id : win_cands) {
            if (total_rip >= 8) break;
            bool is_large = (job.defs[pls[id].def_idx].area >= 60000.0);
            if (is_large) {
                if (large_ripped >= 2) continue;
                large_ripped++;
            }
            removed[id] = 1;
            total_rip++;
        }

        sort(unlocked_ids.begin(), unlocked_ids.end(), [&](int a, int b) {
            return (pls[a].dx + pls[a].w) > (pls[b].dx + pls[b].w);
        });
        int n_tail = min(20 - total_rip, min((int)unlocked_ids.size(), 6 + (int)(rng() % 5)));
        for (int k = 0; k < (int)unlocked_ids.size() && n_tail > 0; ++k) {
            int id = unlocked_ids[k];
            if (!removed[id]) { removed[id] = 1; total_rip++; n_tail--; }
        }
    } else if (lns_mode == 2) {
        // Mode 2: Deep-Tail Rebuild (14..22 rightmost unlocked pieces)
        sort(unlocked_ids.begin(), unlocked_ids.end(), [&](int a, int b) {
            return (pls[a].dx + pls[a].w) > (pls[b].dx + pls[b].w);
        });
        int n_tail = min((int)unlocked_ids.size(), 14 + (int)(rng() % 9));
        for (int k = 0; k < n_tail; ++k) {
            removed[unlocked_ids[k]] = 1;
            total_rip++;
        }
    } else {
        // Mode 3: Full Big-Panel Window Rebuild (lowest-density 1800-2600mm window, INCLUDING big panels! + 8 tail pieces)
        double win_w = min(base_L * 0.45, 1800.0 + u01(rng) * 800.0);
        double best_sx0 = 0.0, worst_dens = 1e18;
        int n_scan = 8;
        for (int sc_i = 0; sc_i < n_scan; ++sc_i) {
            double sx0 = (rng() % 3 == 0) ? (u01(rng) * max(0.0, base_L - win_w))
                                          : (max(0.0, base_L - win_w) * (double)sc_i / max(1, n_scan - 1));
            double sx1 = sx0 + win_w;
            double ar_sum = 0.0;
            for (int i = 0; i < m; ++i) {
                double cx = pls[i].dx + 0.5 * pls[i].w;
                if (cx >= sx0 && cx < sx1) ar_sum += job.defs[pls[i].def_idx].area;
            }
            if (ar_sum < worst_dens) { worst_dens = ar_sum; best_sx0 = sx0; }
        }
        double sx1 = best_sx0 + win_w;
        vector<int> win_cands;
        for (int i : unlocked_ids) {
            double cx = pls[i].dx + 0.5 * pls[i].w;
            if (cx >= best_sx0 && cx < sx1) win_cands.push_back(i);
        }
        shuffle(win_cands.begin(), win_cands.end(), rng);
        for (int id : win_cands) {
            if (total_rip >= 28) break;
            removed[id] = 1;
            total_rip++;
        }
        sort(unlocked_ids.begin(), unlocked_ids.end(), [&](int a, int b) {
            return (pls[a].dx + pls[a].w) > (pls[b].dx + pls[b].w);
        });
        int n_tail = 8;
        for (int k = 0; k < (int)unlocked_ids.size() && n_tail > 0; ++k) {
            int id = unlocked_ids[k];
            if (!removed[id]) { removed[id] = 1; total_rip++; n_tail--; }
        }
    }

    vector<Placement> kept, ripped;
    for (int i = 0; i < m; ++i) {
        if (removed[i]) ripped.push_back(pls[i]);
        else kept.push_back(pls[i]);
    }
    if (ripped.empty()) return false;

    if (!has_any_locked(insts)) {
        jostle_compact(job.defs, insts, kept, job.W, base_L, job.rot_mode, 0, deadline);
    }

    auto role_rank = [&](int def_idx) -> int {
        const auto& pd = job.defs[def_idx];
        bool is_thin_div = (pd.w < 115.0 && pd.fill > 0.84 && pd.h >= 2.2 * pd.w);
        if (!is_thin_div && pd.h >= 0.28 * job.W && pd.h >= 2.2 * pd.w) return 0;
        if (pd.area >= 50000.0) return 1;
        if (pd.area >= 6500.0) return 2;
        return 3;
    };

    auto try_repack = [&](double L_re, const vector<Placement>& rip_seq, vector<Placement>& out_kept) -> bool {
        out_kept = kept;
        BitSheet bs;
        bs.init(L_re, job.W, fine_cell);
        SpatialGrid sg;
        sg.init(L_re + 40.0, job.W, m, 120.0);
        for (int k = 0; k < (int)out_kept.size(); ++k) {
            sg.add_idx(k, out_kept[k]);
            bs.stamp(job.defs[out_kept[k].def_idx].rm_fine_stamp[out_kept[k].rot],
                     max(0, (int)llround(out_kept[k].dx / fine_cell)),
                     max(0, (int)llround(out_kept[k].dy / fine_cell)));
        }
        for (const auto& rp : rip_seq) {
            if (chrono::steady_clock::now() >= deadline) return false;
            const auto& pd = job.defs[rp.def_idx];
            vector<int> rots;
            if (job.rot_mode == 2 && insts[rp.inst_id].allowed_rot_mask == 3) rots = {rp.rot, 1 - rp.rot};
            else rots = {rp.rot};
            int mgx = (int)floor((L_re - pd.w) / fine_cell);
            int mgy = (int)floor((job.W - pd.h) / fine_cell);
            if (mgx < 0 || mgy < 0) return false;
            int y_stride = (mgy > 450) ? 2 : 1;
            int best_r = -1, best_gx = -1, best_gy = -1;
            double best_sc = 1e30;
            int min_fgx = mgx + 1;
            const int c_slack = 16;
            for (int r : rots) {
                const auto& rm = pd.rm_fine_query[r];
                for (int gy = 0; gy <= mgy; gy += y_stride) {
                    int gx_lim = (best_r >= 0) ? min(mgx, min_fgx + c_slack) : mgx;
                    int fgx = -1;
                    for (int gx = 0; gx <= gx_lim; ++gx) {
                        if (!bs.collides(rm, gx, gy)) { fgx = gx; break; }
                    }
                    if (fgx >= 0) {
                        if (fgx < min_fgx) min_fgx = fgx;
                        double wall_bonus = (gy == 0) ? pd.bot_fill[r] : ((gy + y_stride > mgy) ? pd.top_fill[r] : 0.0);
                        double sc = (double)fgx - 0.18 * bs.contact_bits(rm, fgx, gy, mgy) - 8.0 * wall_bonus;
                        if (sc < best_sc) {
                            double rx = fgx * fine_cell, ry = gy * fine_cell;
                            if (sg.valid_at(job.defs, out_kept, -1, rp.def_idx, r, rx, ry, pd.w, pd.h, L_re, SAFE_GAP)) {
                                best_sc = sc; best_r = r; best_gx = fgx; best_gy = gy;
                            }
                        }
                    }
                }
            }
            if (best_r < 0) return false;
            Placement cand = rp;
            cand.rot = best_r; cand.dx = best_gx * fine_cell; cand.dy = best_gy * fine_cell;
            int yd = (cand.dy < job.W - (cand.dy + cand.h)) ? -1 : 1;
            slide_piece_taper(sg, job.defs, out_kept, -1, cand, -1, yd, L_re, 1.0);
            out_kept.push_back(cand);
            sg.add_idx((int)out_kept.size() - 1, cand);
            bs.stamp(pd.rm_fine_stamp[best_r], max(0, (int)llround(cand.dx / fine_cell)), max(0, (int)llround(cand.dy / fine_cell)));
        }
        return (int)out_kept.size() == m;
    };

    int n_attempts = is_big_window_mode ? 4 : 1;
    bool any_ok = false;
    double best_res_L = 1e18;
    vector<Placement> best_res;
    for (int att = 0; att < n_attempts; ++att) {
        if (chrono::steady_clock::now() >= deadline) break;
        vector<pair<double, int>> rip_keys;
        rip_keys.reserve(ripped.size());
        for (int k = 0; k < (int)ripped.size(); ++k) {
            double jitter = is_big_window_mode ? (0.80 + 0.40 * u01(rng)) : (0.94 + 0.12 * u01(rng));
            rip_keys.emplace_back(job.defs[ripped[k].def_idx].area * jitter, k);
        }
        vector<int> rip_order(ripped.size());
        iota(rip_order.begin(), rip_order.end(), 0);
        sort(rip_order.begin(), rip_order.end(), [&](int ia, int ib) {
            int ra = role_rank(ripped[ia].def_idx), rb = role_rank(ripped[ib].def_idx);
            if (ra != rb) return ra < rb;
            return rip_keys[ia].first > rip_keys[ib].first;
        });
        vector<Placement> rip_seq;
        rip_seq.reserve(ripped.size());
        for (int idx : rip_order) rip_seq.push_back(ripped[idx]);

        vector<Placement> res;
        bool ok = try_repack(base_L - 1.0, rip_seq, res);
        if (!ok) ok = try_repack(base_L * 1.005, rip_seq, res);
        if (ok) {
            double jx = jostle_compact(job.defs, insts, res, job.W, base_L * 1.005, job.rot_mode, 1, deadline);
            if (jx < best_res_L) { best_res_L = jx; best_res = move(res); any_ok = true; }
        }
    }
    if (!any_ok) return false;
    pls = move(best_res);
    return true;
}

static atomic<long long> g_sp_mincol_sum(0), g_sp_col0_sum(0);
// ---------------- Stage 2: v10.0 True Gardeyn-Wauters GLS-Wave Sparrow Strip-Shrink + Pocket Polish + Cavity LNS ----------------
struct BBoxCell { int x0 = 0, x1 = -1, y0 = 0, y1 = -1; };

static bool sparrow_strip_compress(const Job& job, const vector<Instance>& insts,
                                   double fine_cell, vector<Placement>& items,
                                   double target_L, mt19937& rng,
                                   chrono::steady_clock::time_point deadline,
                                   const atomic<double>& global_best_L) {
    int m = (int)items.size();
    if (m == 0) return false;
    double cur_max_x = layout_max_x(items);
    if (cur_max_x <= target_L) return true;

    double L_cur = target_L;
    bool has_lock = has_any_locked(insts);
    const double sp_cell = 150.0;
    int bnx = (int)ceil(max(cur_max_x, target_L) / sp_cell) + 2;
    int bny = (int)ceil(job.W / sp_cell) + 2;
    vector<vector<int>> buckets((size_t)bnx * bny);
    vector<BBoxCell> ibox(m);

    auto compute_cell = [&](const Placement& p) -> BBoxCell {
        BBoxCell bc;
        bc.x0 = max(0, min(bnx - 1, (int)floor((p.dx - SAFE_GAP) / sp_cell)));
        bc.x1 = max(0, min(bnx - 1, (int)floor((p.dx + p.w + SAFE_GAP) / sp_cell)));
        bc.y0 = max(0, min(bny - 1, (int)floor((p.dy - SAFE_GAP) / sp_cell)));
        bc.y1 = max(0, min(bny - 1, (int)floor((p.dy + p.h + SAFE_GAP) / sp_cell)));
        return bc;
    };

    auto insert_into_buckets = [&](int i) {
        BBoxCell bc = compute_cell(items[i]);
        ibox[i] = bc;
        for (int by = bc.y0; by <= bc.y1; ++by)
            for (int bx = bc.x0; bx <= bc.x1; ++bx)
                buckets[(size_t)by * bnx + bx].push_back(i);
    };

    auto remove_from_buckets = [&](int i) {
        const BBoxCell& bc = ibox[i];
        if (bc.x1 < bc.x0) return;
        for (int by = bc.y0; by <= bc.y1; ++by) {
            for (int bx = bc.x0; bx <= bc.x1; ++bx) {
                auto& v = buckets[(size_t)by * bnx + bx];
                for (size_t k = 0; k < v.size(); ++k) {
                    if (v[k] == i) {
                        v[k] = v.back();
                        v.pop_back();
                        break;
                    }
                }
            }
        }
        ibox[i] = {0, -1, 0, -1};
    };

    auto rebuild_buckets = [&]() {
        for (auto& b : buckets) b.clear();
        for (int i = 0; i < m; ++i) insert_into_buckets(i);
    };

    // v10.0 True Sparrow Boundary-Only Clamp (82%) + Rigid Interior Void-Seam Shift (18%):
    // Preserves 98% of tightly interlocked piece contacts instead of destroying all contacts via affine scaling!
    double shift_amt = max(0.05, cur_max_x - (L_cur - 0.02));
    int sq_mode = has_lock ? 0 : (int)(rng() % 100);
    if (sq_mode < 82 || cur_max_x <= 1800.0) {
        for (auto& p : items) {
            if (p.locked) continue;
            if (p.dx + p.w > L_cur) p.dx = max(0.0, L_cur - p.w);
        }
    } else {
        double s_ar[10] = {0};
        double sw = max(1.0, cur_max_x / 10.0);
        for (int i = 0; i < m; ++i) {
            int b = max(0, min(9, (int)((items[i].dx + 0.5 * items[i].w) / sw)));
            s_ar[b] += job.defs[items[i].def_idx].area;
        }
        int best_b = 1;
        for (int b = 2; b < 9; ++b) if (s_ar[b] < s_ar[best_b]) best_b = b;
        double anchor_x = best_b * sw;
        for (auto& p : items) {
            if (p.locked) continue;
            if (p.dx >= anchor_x) p.dx = max(0.0, min(L_cur - p.w, p.dx - shift_amt));
            else if (p.dx + p.w > L_cur) p.dx = max(0.0, L_cur - p.w);
        }
    }
    rebuild_buckets();

    auto pair_pen = [&](const Placement& a, const Placement& b, double& pax, double& pay) -> double {
        const auto& da = job.defs[a.def_idx];
        const auto& db = job.defs[b.def_idx];
        return sdf_penetration_mtv(
            da.geom[a.rot], da.sdf[a.rot], a.dx, a.dy, a.w, a.h,
            db.geom[b.rot], db.sdf[b.rot], b.dx, b.dy, b.w, b.h,
            pax, pay
        );
    };

    const double sp_bit_cell = 2.0; // matches pd.rm_sp
    BitSheet sp_bs;
    auto rebuild_sp_bs = [&](int exclude_i) {
        sp_bs.init(L_cur + 4.0, job.W, sp_bit_cell);
        for (int k = 0; k < m; ++k) {
            if (k == exclude_i) continue;
            sp_bs.stamp(job.defs[items[k].def_idx].rm_sp[items[k].rot],
                        max(0, (int)llround(items[k].dx / sp_bit_cell)),
                        max(0, (int)llround(items[k].dy / sp_bit_cell)));
        }
    };

    // Sparse GLS adjacency: O(1) memory & O(deg) lookup for ANY marker size (m = 50..2500+)!
    vector<vector<pair<int, float>>> gls_adj(m);
    auto get_w = [&](int i, int j) -> double {
        for (const auto& kv : gls_adj[i]) if (kv.first == j) return (double)kv.second;
        return 1.0;
    };
    auto add_gls_one = [&](int u, int v, float inc) {
        for (auto& kv : gls_adj[u]) {
            if (kv.first == v) { kv.second = min(45.0f, kv.second + inc); return; }
        }
        gls_adj[u].emplace_back(v, min(45.0f, 1.0f + inc));
    };
    auto add_gls_pair = [&](int u, int v, float inc) {
        add_gls_one(u, v, inc);
        add_gls_one(v, u, inc);
    };

    vector<int> seen(m, 0);
    int stamp = 0;
    auto eval_cand = [&](int i, const Placement& cand, double& raw_pen, double& px, double& py, int& cnt) -> double {
        if (cand.dx < 0.0 || cand.dx + cand.w > L_cur || cand.dy < 0.0 || cand.dy + cand.h > job.W) return 1e18;
        stamp++;
        int x0 = max(0, min(bnx - 1, (int)floor((cand.dx - SAFE_GAP) / sp_cell)));
        int x1 = max(0, min(bnx - 1, (int)floor((cand.dx + cand.w + SAFE_GAP) / sp_cell)));
        int y0 = max(0, min(bny - 1, (int)floor((cand.dy - SAFE_GAP) / sp_cell)));
        int y1 = max(0, min(bny - 1, (int)floor((cand.dy + cand.h + SAFE_GAP) / sp_cell)));
        double wsum = 0.0, rsum = 0.0, pxx = 0.0, pyy = 0.0;
        int c = 0;
        for (int by = y0; by <= y1; ++by) {
            for (int bx = x0; bx <= x1; ++bx) {
                for (int j : buckets[(size_t)by * bnx + bx]) {
                    if (j == i || seen[j] == stamp) continue;
                    seen[j] = stamp;
                    double pax = 0.0, pay = 0.0;
                    double pen = pair_pen(cand, items[j], pax, pay);
                    if (pen > 0.0) {
                        double w = get_w(i, j);
                        wsum += w * pen;
                        rsum += pen;
                        c++;
                        pxx += w * pax;
                        pyy += w * pay;
                    }
                }
            }
        }
        raw_pen = rsum; px = pxx; py = pyy; cnt = c;
        return wsum;
    };

    vector<double> piece_pen(m, 0.0);
    vector<int> stagnation(m, 0);
    vector<int> col_list;
    auto recompute_col = [&]() {
        col_list.clear();
        for (int i = 0; i < m; ++i) {
            double rp = 0, px = 0, py = 0; int cnt = 0;
            eval_cand(i, items[i], rp, px, py, cnt);
            piece_pen[i] = rp;
            if (cnt > 0 && !items[i].locked) col_list.push_back(i);
            else if (cnt == 0) stagnation[i] = 0;
        }
    };

    recompute_col();
    if (col_list.empty()) return true;

    const double radii[6] = {0.06, 0.28, 1.2, 4.5, 16.0, 48.0};
    const double push_dists[8] = {0.06, 0.30, 1.1, 3.8, 11.0, 28.0, 68.0, 145.0};
    const double obliq_dists[4] = {1.5, 7.0, 24.0, 64.0};
    const double dirs[8][2] = {{1,0},{-1,0},{0,1},{0,-1},{0.7071,0.7071},{0.7071,-0.7071},{-0.7071,0.7071},{-0.7071,-0.7071}};
    uniform_real_distribution<double> u01(0.0, 1.0);

    // Precompute bit-count of rm_sp for ultra-fast early-abort pocket scanning
    auto mask_popcnt = [](const RasterMask& rm) -> int {
        int tot = 0;
        for (uint64_t w : rm.mask) if (w) tot += __builtin_popcountll(w);
        return max(1, tot);
    };

    int total_evals = 0;
    int min_col_seen = 1 << 30;
    struct SpRep { int* mc; int* nc0; ~SpRep() { g_sp_mincol_sum.fetch_add(*mc < (1<<30) ? *mc : 0); g_sp_col0_sum.fetch_add(*nc0); } };
    int nc0 = (int)col_list.size();
    SpRep sp_rep{&min_col_seen, &nc0};
    const int max_sweeps = 2600;
    const int max_total_Moves = 26000;
    int extend_left = 6;

    for (int sweep = 0; sweep < max_sweeps && total_evals < max_total_Moves; ++sweep) {
        if (chrono::steady_clock::now() >= deadline) return false;
        if (global_best_L.load(memory_order_relaxed) <= target_L) return false;

        recompute_col();
        if ((int)col_list.size() < min_col_seen) min_col_seen = (int)col_list.size();
        if (col_list.empty()) return true;

        // v10.0 Exact Micro-Resolve: SDF (2mm cell) landscape is flat for sub-mm overlaps, so when <= 8 pieces collide
        // run an exact-geometry spiral search (0.03..6mm rings x 24 angles, both rotations) per colliding piece.
        if ((int)col_list.size() <= 8) {
            static const double mr_rad[14] = {0.03, 0.06, 0.12, 0.2, 0.32, 0.5, 0.75, 1.1, 1.6, 2.3, 3.2, 4.4, 6.0, 9.0};
            bool any_fixed = false;
            for (int ci : vector<int>(col_list)) {
                if (items[ci].locked) continue;
                bool can_flip_m = (job.rot_mode == 2 && insts[items[ci].inst_id].allowed_rot_mask == 3);
                double r0p = 0, px0 = 0, py0 = 0; int c0 = 0;
                eval_cand(ci, items[ci], r0p, px0, py0, c0);
                if (c0 == 0) continue;
                double base_ang = atan2(py0, px0);
                bool fixed = false;
                for (int ri = 0; ri < 14 && !fixed; ++ri) {
                    for (int ak = 0; ak < 24 && !fixed; ++ak) {
                        // start angles around MTV push direction, alternate sides
                        int sgn = (ak & 1) ? -1 : 1;
                        double ang = base_ang + sgn * ((ak + 1) / 2) * (3.14159265358979323846 / 12.0);
                        for (int rr = 0; rr < (can_flip_m && ri >= 6 ? 2 : 1) && !fixed; ++rr) {
                            Placement c = items[ci];
                            if (rr == 1) c.rot = 1 - c.rot;
                            c.dx = items[ci].dx + cos(ang) * mr_rad[ri];
                            c.dy = items[ci].dy + sin(ang) * mr_rad[ri];
                            if (c.dx < 0.0 || c.dy < 0.0 || c.dx + c.w > L_cur || c.dy + c.h > job.W) continue;
                            double rp = 0, px = 0, py = 0; int cnt = 0;
                            eval_cand(ci, c, rp, px, py, cnt);
                            if (cnt == 0) {
                                remove_from_buckets(ci);
                                items[ci] = c;
                                insert_into_buckets(ci);
                                stagnation[ci] = 0;
                                fixed = true;
                            }
                        }
                    }
                }
                if (fixed) any_fixed = true;
            }
            if (any_fixed) {
                recompute_col();
                if ((int)col_list.size() < min_col_seen) min_col_seen = (int)col_list.size();
                if (col_list.empty()) return true;
            }
            // Near convergence: extend eval budget (up to 3x) instead of giving up at 26k evals
            if (total_evals >= max_total_Moves - 400 && extend_left > 0) { extend_left--; total_evals -= 8000; }
        }

        // Gentle GLS weight decay every 80 sweeps so resolved wave-trails cool down
        if (sweep > 0 && (sweep % 80 == 0)) {
            for (int u = 0; u < m; ++u) {
                size_t wr = 0;
                for (size_t k = 0; k < gls_adj[u].size(); ++k) {
                    float nw = gls_adj[u][k].second * 0.90f;
                    if (nw > 1.04f) gls_adj[u][wr++] = {gls_adj[u][k].first, nw};
                }
                gls_adj[u].resize(wr);
            }
        }

        // Minimal-Victim Fine-Bitboard Cavity Rescue (LNS) every 28 sweeps when <= 22 colliding pieces remain!
        if (sweep >= 12 && (sweep % 28 == 0) && (int)col_list.size() <= 22) {
            int nc = (int)col_list.size();
            vector<pair<int, int>> c_edges;
            vector<int> deg(nc, 0);
            for (int a = 0; a < nc; ++a) {
                for (int b = a + 1; b < nc; ++b) {
                    double tpx = 0, tpy = 0;
                    if (pair_pen(items[col_list[a]], items[col_list[b]], tpx, tpy) > 0.0) {
                        c_edges.emplace_back(a, b); deg[a]++; deg[b]++;
                    }
                }
            }
            vector<uint8_t> is_vic(m, 0), rem_c(nc, 0);
            while (true) {
                int pick = -1;
                for (int a = 0; a < nc; ++a) {
                    if (rem_c[a] || deg[a] <= 0) continue;
                    if (pick == -1 || deg[a] > deg[pick] ||
                        (deg[a] == deg[pick] &&
                         job.defs[items[col_list[a]].def_idx].area < job.defs[items[col_list[pick]].def_idx].area))
                        pick = a;
                }
                if (pick == -1) break;
                rem_c[pick] = 1;
                is_vic[col_list[pick]] = 1;
                for (const auto& e : c_edges) {
                    if (e.first == pick && !rem_c[e.second]) deg[e.second]--;
                    else if (e.second == pick && !rem_c[e.first]) deg[e.first]--;
                }
            }
            for (int ci : col_list) {
                if (is_vic[ci]) continue;
                for (int j = 0; j < m; ++j) {
                    if (j == ci || is_vic[j]) continue;
                    double tpx = 0, tpy = 0;
                    if (pair_pen(items[ci], items[j], tpx, tpy) > 0.0) { is_vic[ci] = 1; break; }
                }
            }
            vector<Placement> kept, rescued;
            for (int k = 0; k < m; ++k) {
                if (!is_vic[k]) kept.push_back(items[k]);
                else rescued.push_back(items[k]);
            }
            if (!rescued.empty() && (int)rescued.size() <= 16 && verify_layout(job.defs, kept, job.W, L_cur, SAFE_GAP)) {
                if (!has_lock) jostle_compact(job.defs, insts, kept, job.W, L_cur, job.rot_mode, 0, deadline);
                BitSheet rsheet;
                rsheet.init(L_cur, job.W, fine_cell);
                SpatialGrid rsg;
                rsg.init(L_cur + 20.0, job.W, m, 120.0);
                for (int k = 0; k < (int)kept.size(); ++k) {
                    rsg.add_idx(k, kept[k]);
                    const auto& rm = job.defs[kept[k].def_idx].rm_fine_stamp[kept[k].rot];
                    rsheet.stamp(rm, max(0, (int)llround(kept[k].dx / fine_cell)), max(0, (int)llround(kept[k].dy / fine_cell)));
                }
                sort(rescued.begin(), rescued.end(), [&](const Placement& a, const Placement& b) {
                    return job.defs[a.def_idx].area > job.defs[b.def_idx].area;
                });
                bool all_fit = true;
                for (const auto& rp : rescued) {
                    if (chrono::steady_clock::now() >= deadline) { all_fit = false; break; }
                    const auto& pd = job.defs[rp.def_idx];
                    vector<int> rots;
                    if (job.rot_mode == 2 && insts[rp.inst_id].allowed_rot_mask == 3) rots = {rp.rot, 1 - rp.rot};
                    else rots = {rp.rot};
                    int mgx = (int)floor((L_cur - pd.w) / fine_cell);
                    int mgy = (int)floor((job.W - pd.h) / fine_cell);
                    if (mgx < 0 || mgy < 0) { all_fit = false; break; }
                    int rstride = (mgy > 500) ? 2 : 1;
                    int best_r = -1, best_gx = -1, best_gy = -1;
                    double best_rsc = 1e30;
                    int min_fgx = mgx + 1;
                    for (int r : rots) {
                        const auto& rm = pd.rm_fine_query[r];
                        for (int gy = 0; gy <= mgy; gy += rstride) {
                            int gx_lim = (best_r >= 0) ? min(mgx, min_fgx + 24) : mgx;
                            int fgx = -1;
                            for (int gx = 0; gx <= gx_lim; ++gx) {
                                if (!rsheet.collides(rm, gx, gy)) { fgx = gx; break; }
                            }
                            if (fgx >= 0) {
                                if (fgx < min_fgx) min_fgx = fgx;
                                double wbon = (gy == 0) ? pd.bot_fill[r] : ((gy + rstride > mgy) ? pd.top_fill[r] : 0.0);
                                double rsc = (double)fgx - 0.18 * rsheet.contact_bits(rm, fgx, gy, mgy) - 8.0 * wbon;
                                if (rsc < best_rsc) {
                                    double rx = fgx * fine_cell, ry = gy * fine_cell;
                                    if (rsg.valid_at(job.defs, kept, -1, rp.def_idx, r, rx, ry, pd.w, pd.h, L_cur, SAFE_GAP)) {
                                        best_rsc = rsc; best_r = r; best_gx = fgx; best_gy = gy;
                                    }
                                }
                            }
                        }
                    }
                    if (best_r < 0) { all_fit = false; break; }
                    Placement cand = rp;
                    cand.rot = best_r; cand.dx = best_gx * fine_cell; cand.dy = best_gy * fine_cell;
                    int yd = (cand.dy < job.W - (cand.dy + cand.h)) ? -1 : 1;
                    slide_piece_taper(rsg, job.defs, kept, -1, cand, -1, yd, L_cur, 1.0);
                    kept.push_back(cand);
                    rsg.add_idx((int)kept.size() - 1, cand);
                    rsheet.stamp(pd.rm_fine_stamp[best_r], max(0, (int)llround(cand.dx / fine_cell)), max(0, (int)llround(cand.dy / fine_cell)));
                }
                if (all_fit && (int)kept.size() == m) {
                    items = move(kept);
                    return true;
                }
            }
        }

        shuffle(col_list.begin(), col_list.end(), rng);

        for (int i : col_list) {
            total_evals++;
            if ((total_evals & 31) == 0 && chrono::steady_clock::now() >= deadline) return false;

            double cur_rpen = 0, push_x = 0, push_y = 0; int cur_cnt = 0;
            double cur_wpen = eval_cand(i, items[i], cur_rpen, push_x, push_y, cur_cnt);
            if (cur_cnt == 0) { stagnation[i] = 0; continue; }

            Placement best_cand = items[i];
            double best_wpen = cur_wpen;
            bool improved = false;

            Placement best_disp_cand = items[i];
            double best_disp_wpen = 1e18;
            bool has_disp = false;

            auto try_pose = [&](const Placement& cand) {
                double rp = 0, px = 0, py = 0; int cnt = 0;
                double wp = eval_cand(i, cand, rp, px, py, cnt);
                if (cnt == 0) wp = -1e-6;
                if (wp < best_wpen - 1e-6) {
                    best_wpen = wp; best_cand = cand; improved = true;
                }
                if (cand.rot != items[i].rot || hypot(cand.dx - items[i].dx, cand.dy - items[i].dy) > 6.0) {
                    if (wp < best_disp_wpen) {
                        best_disp_wpen = wp; best_disp_cand = cand; has_disp = true;
                    }
                }
            };

            bool can_flip = (job.rot_mode == 2 && insts[items[i].inst_id].allowed_rot_mask == 3);
            vector<int> rot_opts = {items[i].rot};
            if (can_flip && (stagnation[i] >= 1 || (sweep & 1) == 0)) {
                rot_opts.push_back(1 - items[i].rot);
            }

            // 1. MTV gradient + ±35° / ±70° oblique slide + 6-radius compass + dual-wall snaps
            double plen = hypot(push_x, push_y);
            for (int r : rot_opts) {
                Placement base = items[i];
                base.rot = r;
                if (r != items[i].rot) try_pose(base);
                if (best_wpen <= 0.0) break;

                if (plen > 1e-3) {
                    double ux = push_x / plen, uy = push_y / plen;
                    const double pdirs[5][2] = {
                        {ux, uy},
                        {0.819 * ux - 0.574 * uy, 0.819 * uy + 0.574 * ux},
                        {0.819 * ux + 0.574 * uy, 0.819 * uy - 0.574 * ux},
                        {0.342 * ux - 0.940 * uy, 0.342 * uy + 0.940 * ux},
                        {0.342 * ux + 0.940 * uy, 0.342 * uy - 0.940 * ux},
                    };
                    for (double dist : push_dists) {
                        Placement c = base;
                        c.dx = max(0.0, min(L_cur - c.w, base.dx + pdirs[0][0] * dist));
                        c.dy = max(0.0, min(job.W - c.h, base.dy + pdirs[0][1] * dist));
                        try_pose(c);
                        if (best_wpen <= 0.0) break;
                    }
                    for (int pd = 1; pd < 5 && best_wpen > 0.0; ++pd) {
                        for (double dist : obliq_dists) {
                            Placement c = base;
                            c.dx = max(0.0, min(L_cur - c.w, base.dx + pdirs[pd][0] * dist));
                            c.dy = max(0.0, min(job.W - c.h, base.dy + pdirs[pd][1] * dist));
                            try_pose(c);
                            if (best_wpen <= 0.0) break;
                        }
                    }
                }
                for (int ri = 0; ri < 6 && best_wpen > 0.0; ++ri) {
                    double rad = radii[ri];
                    for (int d = 0; d < 8; ++d) {
                        Placement c = base;
                        c.dx = max(0.0, min(L_cur - c.w, base.dx + dirs[d][0] * rad));
                        c.dy = max(0.0, min(job.W - c.h, base.dy + dirs[d][1] * rad));
                        try_pose(c);
                        if (best_wpen <= 0.0) break;
                    }
                }
                // Dual-wall snaps near current X (tucks flat edges directly onto y=0 or y=W)
                if (best_wpen > 0.0) {
                    for (double xoff : {0.0, -28.0, 28.0, -85.0}) {
                        for (double wy : {0.0, max(0.0, job.W - base.h)}) {
                            Placement c = base;
                            c.dx = max(0.0, min(L_cur - c.w, base.dx + xoff));
                            c.dy = wy;
                            try_pose(c);
                        }
                    }
                }
                if (best_wpen <= 0.0) break;
            }

            // 2. Fast Early-Abort Bitboard Pocket Scan + 3-Step Local MTV Polish when stalled!
            if (best_wpen > 0.0 && (stagnation[i] >= 2 || (!improved && (sweep % 5 == 0)))) {
                rebuild_sp_bs(i);
                vector<int> r_scan = can_flip ? vector<int>{items[i].rot, 1 - items[i].rot} : vector<int>{items[i].rot};
                int mgx = max(0, (int)floor((L_cur - items[i].w) / sp_bit_cell));
                int mgy = max(0, (int)floor((job.W - items[i].h) / sp_bit_cell));
                struct Pocket { int ov; double sc; int r; double x, y; };
                vector<Pocket> pockets;
                pockets.reserve(9);
                int rm_bits = mask_popcnt(job.defs[items[i].def_idx].rm_sp[items[i].rot]);
                int max_ov_allow = max(6, rm_bits / 5);
                int gx_step = max(3, mgx / 160);
                int gy_step = max(2, mgy / 80);

                vector<int> gys;
                gys.reserve(mgy / gy_step + 4);
                for (int gy = 0; gy <= mgy; gy += gy_step) gys.push_back(gy);
                if (gys.empty() || gys.back() != mgy) gys.push_back(mgy);

                for (int r : r_scan) {
                    const auto& rm = job.defs[items[i].def_idx].rm_sp[r];
                    for (int gy : gys) {
                        for (int gx = 0; gx <= mgx; gx += gx_step) {
                            int ov = sp_bs.overlap_popcnt(rm, gx, gy, max_ov_allow);
                            if (ov <= max_ov_allow) {
                                double px = gx * sp_bit_cell;
                                double py = gy * sp_bit_cell;
                                double psc = (double)ov + ((px < 0.90 * L_cur) ? 0.0 : 3.0);
                                if (pockets.size() < 8 || psc < pockets.back().sc) {
                                    pockets.push_back({ov, psc, r, px, py});
                                    sort(pockets.begin(), pockets.end(), [](const Pocket& a, const Pocket& b) { return a.sc < b.sc; });
                                    if (pockets.size() > 8) pockets.pop_back();
                                    if (pockets.size() == 8) max_ov_allow = min(max_ov_allow, pockets.back().ov + 3);
                                }
                            }
                        }
                    }
                }
                for (const auto& pk : pockets) {
                    Placement c = items[i];
                    c.rot = pk.r; c.dx = pk.x; c.dy = pk.y;
                    try_pose(c);
                    if (best_wpen <= 0.0) break;
                    // 3-step local MTV gradient polish inside pocket so near-misses slide to 0 overlap!
                    for (int mp = 0; mp < 3; ++mp) {
                        double mrp = 0, mpx = 0, mpy = 0; int mcnt = 0;
                        eval_cand(i, c, mrp, mpx, mpy, mcnt);
                        double ml = hypot(mpx, mpy);
                        if (mcnt == 0 || ml < 1e-4) break;
                        double step_m = min(3.5, max(0.6, mrp * 0.18));
                        c.dx = max(0.0, min(L_cur - c.w, c.dx + (mpx / ml) * step_m));
                        c.dy = max(0.0, min(job.W - c.h, c.dy + (mpy / ml) * step_m));
                    }
                    try_pose(c);
                    if (best_wpen <= 0.0) break;
                }
            }

            // 3. Compatible-Piece Center/Wall Swap with non-colliding unlocked piece
            bool did_swap = false;
            if (!improved && best_wpen > 0.0 && (stagnation[i] >= 1 || (sweep % 3 == 0)) && m > 4) {
                double my_area = job.defs[items[i].def_idx].area;
                double icx = items[i].dx + 0.5 * items[i].w, icy = items[i].dy + 0.5 * items[i].h;
                for (int att = 0; att < 12; ++att) {
                    int j = (int)(rng() % m);
                    if (j == i || items[j].locked || piece_pen[j] > 0.0) continue;
                    double j_area = job.defs[items[j].def_idx].area;
                    if (fabs(my_area - j_area) > 0.45 * max(my_area, j_area)) continue;
                    double jcx = items[j].dx + 0.5 * items[j].w, jcy = items[j].dy + 0.5 * items[j].h;
                    Placement ci = items[i], cj = items[j];
                    ci.dx = max(0.0, min(L_cur - ci.w, jcx - 0.5 * ci.w));
                    ci.dy = (items[j].dy < 4.0) ? 0.0 : ((items[j].dy + items[j].h > job.W - 4.0) ? max(0.0, job.W - ci.h) : max(0.0, min(job.W - ci.h, jcy - 0.5 * ci.h)));
                    cj.dx = max(0.0, min(L_cur - cj.w, icx - 0.5 * cj.w));
                    cj.dy = (items[i].dy < 4.0) ? 0.0 : ((items[i].dy + items[i].h > job.W - 4.0) ? max(0.0, job.W - cj.h) : max(0.0, min(job.W - cj.h, icy - 0.5 * cj.h)));
                    Placement saved_i = items[i], saved_j = items[j];
                    remove_from_buckets(i); remove_from_buckets(j);
                    items[i] = ci; items[j] = cj;
                    insert_into_buckets(i); insert_into_buckets(j);
                    double rpi = 0, pxi = 0, pyi = 0; int cnti = 0;
                    double wpi = eval_cand(i, ci, rpi, pxi, pyi, cnti);
                    double rpj = 0, pxj = 0, pyj = 0; int cntj = 0;
                    double wpj = eval_cand(j, cj, rpj, pxj, pyj, cntj);
                    if (wpi + wpj < cur_wpen * 0.85) {
                        stagnation[i] = 0;
                        piece_pen[i] = rpi;
                        piece_pen[j] = rpj;
                        did_swap = true;
                        break;
                    } else {
                        remove_from_buckets(i); remove_from_buckets(j);
                        items[i] = saved_i; items[j] = saved_j;
                        insert_into_buckets(i); insert_into_buckets(j);
                    }
                }
            }
            if (did_swap) continue;

            if (improved) {
                remove_from_buckets(i);
                items[i] = best_cand;
                insert_into_buckets(i);
                stagnation[i] = 0;
            } else {
                stagnation[i]++;
                // v10.0 Forced GLS Pressure-Wave Escape: never stay pinned in local minimum!
                if (stagnation[i] >= 3 && has_disp && best_disp_wpen < cur_wpen * 1.48) {
                    remove_from_buckets(i);
                    items[i] = best_disp_cand;
                    insert_into_buckets(i);
                    stagnation[i] = 0;
                } else {
                    // Nudge colliding neighbors outward to open a slip channel
                    stamp++;
                    int x0 = max(0, min(bnx - 1, (int)floor((items[i].dx - 10.0) / sp_cell)));
                    int x1 = max(0, min(bnx - 1, (int)floor((items[i].dx + items[i].w + 10.0) / sp_cell)));
                    int y0 = max(0, min(bny - 1, (int)floor((items[i].dy - 10.0) / sp_cell)));
                    int y1 = max(0, min(bny - 1, (int)floor((items[i].dy + items[i].h + 10.0) / sp_cell)));
                    int nudged = 0;
                    for (int by = y0; by <= y1 && nudged < 3; ++by) {
                        for (int bx = x0; bx <= x1 && nudged < 3; ++bx) {
                            for (int j : buckets[(size_t)by * bnx + bx]) {
                                if (j == i || seen[j] == stamp || items[j].locked) continue;
                                seen[j] = stamp;
                                double pax = 0, pay = 0;
                                double p = pair_pen(items[i], items[j], pax, pay);
                                if (p <= 0.0) continue;
                                double vx = -pax, vy = -pay;
                                double vd = hypot(vx, vy);
                                if (vd < 1e-3) {
                                    vx = (items[j].dx + 0.5 * items[j].w) - (items[i].dx + 0.5 * items[i].w);
                                    vy = (items[j].dy + 0.5 * items[j].h) - (items[i].dy + 0.5 * items[i].h);
                                    vd = hypot(vx, vy);
                                }
                                if (vd < 1e-3) continue;
                                vx /= vd; vy /= vd;
                                double jrp = 0, jpx = 0, jpy = 0; int jcnt = 0;
                                double jwp = eval_cand(j, items[j], jrp, jpx, jpy, jcnt);
                                for (double dist : {2.5, 9.0, 24.0}) {
                                    Placement cj = items[j];
                                    cj.dx = max(0.0, min(L_cur - cj.w, items[j].dx + vx * dist));
                                    cj.dy = max(0.0, min(job.W - cj.h, items[j].dy + vy * dist));
                                    double nrp = 0, npx = 0, npy = 0; int ncnt = 0;
                                    double nwp = eval_cand(j, cj, nrp, npx, npy, ncnt);
                                    if (nwp <= jwp * 1.06 + 0.2) {
                                        remove_from_buckets(j);
                                        items[j] = cj;
                                        insert_into_buckets(j);
                                        nudged++;
                                        break;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // End-of-Sweep GLS Penalty Update across ALL active overlapping pairs!
        struct ColEdge { int a, b; double pen; };
        vector<ColEdge> active_edges;
        double max_ep = 0.0;
        for (int a : col_list) {
            stamp++;
            const BBoxCell& bc = ibox[a];
            for (int by = bc.y0; by <= bc.y1; ++by) {
                for (int bx = bc.x0; bx <= bc.x1; ++bx) {
                    for (int b : buckets[(size_t)by * bnx + bx]) {
                        if (b <= a || seen[b] == stamp) continue;
                        seen[b] = stamp;
                        double tpx = 0, tpy = 0;
                        double pen = pair_pen(items[a], items[b], tpx, tpy);
                        if (pen > 0.0) {
                            active_edges.push_back({a, b, pen});
                            if (pen > max_ep) max_ep = pen;
                        }
                    }
                }
            }
        }
        if (active_edges.empty()) {
            recompute_col();
            if (col_list.empty()) return true;
        } else if (max_ep > 0.0) {
            for (const auto& ce : active_edges) {
                float inc = 0.65f * sqrt((float)(ce.pen / max_ep));
                add_gls_pair(ce.a, ce.b, inc);
            }
        }
    }
    return false;
}

#include "nfp_sparrow.hpp"

static atomic<long long> g_sp_calls(0), g_sp_ok(0), g_sp_badverify(0), g_lns_calls(0), g_lns_ok(0), g_evo(0);

// ---------------- Output Writer ----------------
static nfps::Stats g_nfp;

static void write_output(const string& path, const Job& job, const vector<Instance>& insts,
                         const vector<Placement>& pls, double length_mm, double min_gap_mm,
                         bool valid, double elapsed_sec) {
    ofstream f(path);
    if (!f) { cerr << "Cannot write output: " << path << "\n"; exit(1); }
    double eff = (length_mm > 0 && job.W > 0) ? (100.0 * job.total_area / (length_mm * job.W)) : 0.0;
    f << fixed << setprecision(6);
    f << "{\n";
    f << "  \"valid\": " << (valid ? "true" : "false") << ",\n";
    f << "  \"length_mm\": " << length_mm << ",\n";
    f << "  \"efficiency_pct\": " << eff << ",\n";
    f << "  \"total_area_mm2\": " << job.total_area << ",\n";
    f << "  \"min_gap_mm\": " << min_gap_mm << ",\n";
    f << "  \"elapsed_sec\": " << elapsed_sec << ",\n";
    f << "  \"placements\": [\n";
    for (size_t i = 0; i < pls.size(); ++i) {
        const auto& pl = pls[i];
        const auto& in = insts[pl.inst_id];
        const auto& pd = job.defs[pl.def_idx];
        double tx = pl.dx + pd.shift_x[pl.rot];
        double ty = pl.dy + pd.shift_y[pl.rot];
        f << "    {\"set_id\": " << pl.set_id
          << ", \"size\": \"" << in.size
          << "\", \"piece_id\": \"" << in.piece_id
          << "\", \"rot\": " << (pl.rot == 1 ? 180 : 0)
          << ", \"vertices\": [";
        for (size_t k = 0; k < pd.orig_verts.size(); ++k) {
            double x = (pl.rot == 0) ? (tx + pd.orig_verts[k].x) : (tx - pd.orig_verts[k].x);
            double y = (pl.rot == 0) ? (ty + pd.orig_verts[k].y) : (ty - pd.orig_verts[k].y);
            if (k) f << ",";
            f << "[" << x << "," << y << "]";
        }
        f << "]}" << (i + 1 < pls.size() ? "," : "") << "\n";
    }
    f << "  ]\n}\n";
}

// ---------------- Warm-Start Loader ----------------
static bool load_warm_start(const string& path, const Job& job, const vector<Instance>& insts,
                            vector<Placement>& out_pls) {
    ifstream f(path);
    if (!f) return false;
    stringstream ss; ss << f.rdbuf();
    string content = ss.str();
    JsonParser p(content);
    vector<LockedInput> w_items;
    p.expect('{');
    if (!p.match('}')) {
        do {
            string key = p.parse_string();
            p.expect(':');
            if (key == "placements") {
                p.expect('[');
                if (!p.match(']')) {
                    do {
                        LockedInput li;
                        p.expect('{');
                        if (!p.match('}')) {
                            do {
                                string lk = p.parse_string();
                                p.expect(':');
                                if (lk == "set_id") li.set_id = (int)llround(p.parse_number());
                                else if (lk == "size") li.size = p.parse_string();
                                else if (lk == "piece_id") li.piece_id = p.parse_string();
                                else if (lk == "vertices") {
                                    p.expect('[');
                                    if (!p.match(']')) {
                                        do {
                                            p.expect('[');
                                            double x = p.parse_number();
                                            p.expect(',');
                                            double y = p.parse_number();
                                            p.expect(']');
                                            li.verts.push_back({x, y});
                                        } while (p.match(','));
                                        p.expect(']');
                                    }
                                } else p.skip_value();
                            } while (p.match(','));
                            p.expect('}');
                        }
                        w_items.push_back(move(li));
                    } while (p.match(','));
                    p.expect(']');
                }
            } else {
                p.skip_value();
            }
        } while (p.match(','));
        p.expect('}');
    }
    if (w_items.size() != insts.size()) return false;
    vector<uint8_t> matched(insts.size(), 0);
    out_pls.clear();
    out_pls.reserve(insts.size());
    for (const auto& li : w_items) {
        bool ok = false;
        for (size_t i = 0; i < insts.size(); ++i) {
            if (matched[i]) continue;
            const auto& in = insts[i];
            if (in.set_id == li.set_id && in.size == li.size && in.piece_id == li.piece_id) {
                int r = 0; double dx = 0, dy = 0;
                if (detect_lock_rot(job.defs[in.def_idx], li.verts, r, dx, dy)) {
                    const auto& pd = job.defs[in.def_idx];
                    out_pls.push_back({in.inst_id, in.def_idx, in.set_id, r, dx, dy, pd.w, pd.h, in.locked});
                    matched[i] = 1;
                    ok = true;
                    break;
                }
            }
        }
        if (!ok) return false;
    }
    return verify_layout(job.defs, out_pls, job.W, job.max_table_length, VERIFY_GAP);
}

// ---------------- Main ----------------
int main(int argc, char** argv) {
    if (argc < 3) {
        cerr << "Usage: marker_solver <job.json> <out.json> [--time=25] [--threads=N] [--warm-start=file.json]\n";
        return 1;
    }
    string job_path = argv[1];
    string out_path = argv[2];
    string warm_path;
    double time_limit = 25.0;
    int num_threads = max(1, (int)thread::hardware_concurrency());
    for (int i = 3; i < argc; ++i) {
        string a = argv[i];
        if (a.rfind("--time=", 0) == 0) time_limit = max(0.15, stod(a.substr(7)));
        else if (a.rfind("--threads=", 0) == 0) num_threads = max(1, stoi(a.substr(10)));
        else if (a.rfind("--warm-start=", 0) == 0) warm_path = a.substr(13);
    }
    num_threads = min(num_threads, 20);

    auto t0 = chrono::steady_clock::now();
    auto elapsed = [&]() { return chrono::duration<double>(chrono::steady_clock::now() - t0).count(); };

    Job job = load_job(job_path);

    vector<string> size_order;
    for (const string& s : {"S", "M", "L", "XL"}) {
        if (job.ratio.count(s)) size_order.push_back(s);
    }
    for (const auto& kv : job.ratio) {
        if (find(size_order.begin(), size_order.end(), kv.first) == size_order.end())
            size_order.push_back(kv.first);
    }

    map<string, vector<int>> defs_by_size;
    for (int d = 0; d < (int)job.defs.size(); ++d) {
        defs_by_size[job.defs[d].size].push_back(d);
    }

    vector<Instance> insts;
    int cur_set_id = 1;
    for (const auto& sz : size_order) {
        int cnt = job.ratio[sz];
        for (int s = 0; s < cnt; ++s, ++cur_set_id) {
            for (int d : defs_by_size[sz]) {
                const auto& pd = job.defs[d];
                for (int q = 0; q < pd.quantity; ++q) {
                    Instance in;
                    in.inst_id = (int)insts.size();
                    in.def_idx = d;
                    in.set_id = cur_set_id;
                    in.size = sz;
                    in.piece_id = pd.id;
                    if (job.rot_mode == 0) {
                        in.allowed_rot_mask = 1;
                    } else if (job.rot_mode == 2) {
                        auto it1 = job.piece_rotations.find(sz + ":" + pd.id);
                        auto it2 = job.piece_rotations.find(pd.id);
                        if (it1 != job.piece_rotations.end()) in.allowed_rot_mask = (it1->second == 1) ? 2 : 1;
                        else if (it2 != job.piece_rotations.end()) in.allowed_rot_mask = (it2->second == 1) ? 2 : 1;
                        else in.allowed_rot_mask = 3;
                    } else {
                        in.allowed_rot_mask = 3;
                    }
                    insts.push_back(move(in));
                    job.total_area += pd.area;
                }
            }
        }
    }

    vector<uint8_t> active_def(job.defs.size(), 0);
    for (const auto& in : insts) active_def[in.def_idx] = 1;
    for (const auto& li : job.locked_inputs) {
        bool matched = false;
        for (auto& in : insts) {
            if (in.locked) continue;
            if (in.set_id == li.set_id && in.size == li.size && in.piece_id == li.piece_id) {
                int r = 0; double dx = 0, dy = 0;
                if (detect_lock_rot(job.defs[in.def_idx], li.verts, r, dx, dy)) {
                    in.locked = true; in.locked_rot = r; in.locked_dx = dx; in.locked_dy = dy;
                    in.allowed_rot_mask = (r == 1) ? 2 : 1;
                    matched = true; break;
                }
            }
        }
        if (!matched) cerr << "[WARN] Unmatched locked placement set=" << li.set_id << " " << li.size << ":" << li.piece_id << "\n";
    }

    const double cell = 1.0;        // v6 InnerBit primary cell
    const double fine_cell = 0.75;  // v6 InnerBit fine LNS cell
    const double coarse_cell = 1.5; // pair coarse sweep only
    const double sdf_cell = 2.0;    // v6 Euclidean SDF + Sparrow bitboard pocket cell
    vector<int> active_defs;
    double max_active_area = 0.0;
    for (int d = 0; d < (int)job.defs.size(); ++d) {
        if (active_def[d]) {
            active_defs.push_back(d);
            max_active_area = max(max_active_area, job.defs[d].area);
        }
    }
    {
        atomic<int> idx(0);
        vector<thread> ths;
        int nt = min(num_threads, max(1, (int)active_defs.size()));
        for (int t = 0; t < nt; ++t) {
            ths.emplace_back([&]() {
                while (true) {
                    int k = idx.fetch_add(1);
                    if (k >= (int)active_defs.size()) break;
                    int d = active_defs[k];
                    auto& pd = job.defs[d];
                    rasterize_poly(pd.geom[0], pd.w, pd.h, coarse_cell, RASTER_SAFE, pd.rm[0]);
                    rasterize_poly(pd.geom[1], pd.w, pd.h, coarse_cell, RASTER_SAFE, pd.rm[1]);
                    rasterize_poly_inner(pd.geom[0], pd.w, pd.h, cell, 0.72 * cell, pd.rm_stamp[0]);
                    rasterize_poly_inner(pd.geom[1], pd.w, pd.h, cell, 0.72 * cell, pd.rm_stamp[1]);
                    rasterize_poly_inner(pd.geom[0], pd.w, pd.h, cell, 0.02, pd.rm_query[0]);
                    rasterize_poly_inner(pd.geom[1], pd.w, pd.h, cell, 0.02, pd.rm_query[1]);
                    rasterize_poly_inner(pd.geom[0], pd.w, pd.h, fine_cell, 0.72 * fine_cell, pd.rm_fine_stamp[0]);
                    rasterize_poly_inner(pd.geom[1], pd.w, pd.h, fine_cell, 0.72 * fine_cell, pd.rm_fine_stamp[1]);
                    rasterize_poly_inner(pd.geom[0], pd.w, pd.h, fine_cell, 0.02, pd.rm_fine_query[0]);
                    rasterize_poly_inner(pd.geom[1], pd.w, pd.h, fine_cell, 0.02, pd.rm_fine_query[1]);
                    rasterize_poly_inner(pd.geom[0], pd.w, pd.h, sdf_cell, 0.30, pd.rm_sp[0]);
                    rasterize_poly_inner(pd.geom[1], pd.w, pd.h, sdf_cell, 0.30, pd.rm_sp[1]);
                    build_piece_sdf(pd.geom[0], pd.w, pd.h, sdf_cell, pd.sdf[0]);
                    build_piece_sdf(pd.geom[1], pd.w, pd.h, sdf_cell, pd.sdf[1]);
                    // Compute edge-flatness & X-centroid for straight-edge selvedge alignment
                    for (int r = 0; r < 2; ++r) {
                        const auto& rm = pd.rm_query[r];
                        int band = max(2, rm.ph / 5);
                        long long bot_cnt = 0, top_cnt = 0;
                        long long bot_tot = (long long)rm.pw * band;
                        long long top_tot = (long long)rm.pw * band;
                        int y_top0 = max(0, rm.ph - band);
                        for (int c = 0; c < rm.pw; ++c) {
                            for (int y = 0; y < min(rm.ph, band); ++y) {
                                if (rm.mask[(size_t)c * rm.nwords + (y >> 6)] & (1ULL << (y & 63))) bot_cnt++;
                            }
                            for (int y = y_top0; y < rm.ph; ++y) {
                                if (rm.mask[(size_t)c * rm.nwords + (y >> 6)] & (1ULL << (y & 63))) top_cnt++;
                            }
                        }
                        pd.bot_fill[r] = (bot_tot > 0) ? ((double)bot_cnt / bot_tot) : 0.5;
                        pd.top_fill[r] = (top_tot > 0) ? ((double)top_cnt / top_tot) : 0.5;
                        int xband = max(2, rm.pw / 5);
                        long long l_cnt = 0, r_cnt = 0;
                        long long lr_tot = (long long)xband * rm.ph;
                        int x_r0 = max(0, rm.pw - xband);
                        for (int c = 0; c < min(rm.pw, xband); ++c) {
                            for (int w = 0; w < rm.nwords; ++w) l_cnt += __builtin_popcountll(rm.mask[(size_t)c * rm.nwords + w]);
                        }
                        for (int c = x_r0; c < rm.pw; ++c) {
                            for (int w = 0; w < rm.nwords; ++w) r_cnt += __builtin_popcountll(rm.mask[(size_t)c * rm.nwords + w]);
                        }
                        pd.left_fill[r] = (lr_tot > 0) ? ((double)l_cnt / lr_tot) : 0.5;
                        pd.right_fill[r] = (lr_tot > 0) ? ((double)r_cnt / lr_tot) : 0.5;
                        double cx_sum = 0.0;
                        for (const auto& pt : pd.geom[r].verts) cx_sum += pt.x;
                        pd.centroid_x[r] = pd.geom[r].verts.empty() ? (0.5 * pd.w) : (cx_sum / pd.geom[r].verts.size());
                    }
                }
            });
        }
        for (auto& th : ths) th.join();
    }

    auto base_part_id = [](const string& id) -> string {
        string b = id;
        auto pos = b.find('-');
        if (pos != string::npos) b = b.substr(0, pos);
        while (!b.empty() && isdigit((unsigned char)b.back())) b.pop_back();
        return b;
    };

    // v6 Expanded Pair & Chevron Candidate Generation:
    // - self-pairs 0+0 (all modes, fill < 0.86) for chevron stacks
    // - self-pairs 0+180 (rot_mode != 0, fill < 0.93) including dev3 THAND!
    // - cross-pairs & cross-size same-base-part pairs, fixed same_set flag, top-3 variants + 180° twins
    struct PairTask { int d1, r1, d2, r2; bool same_set; };
    vector<PairTask> ptasks;
    for (size_t i = 0; i < active_defs.size(); ++i) {
        int d1 = active_defs[i];
        const auto& p1 = job.defs[d1];
        if (p1.area < 1500.0) continue;
        if (p1.fill < 0.86) {
            ptasks.push_back({d1, 0, d1, 0, false});
        }
        if (job.rot_mode != 0 && p1.fill < 0.93) {
            ptasks.push_back({d1, 0, d1, 1, false});
        }
        string b1 = base_part_id(p1.id);
        for (size_t j = i + 1; j < active_defs.size(); ++j) {
            int d2 = active_defs[j];
            const auto& p2 = job.defs[d2];
            if (p2.area < 1500.0) continue;
            bool same_sz = (p1.size == p2.size);
            bool same_base = (!b1.empty() && b1 == base_part_id(p2.id));
            if (same_sz) {
                const auto& big_p = (p1.area >= p2.area) ? p1 : p2;
                const auto& sml_p = (p1.area >= p2.area) ? p2 : p1;
                bool bbox_tuck_cand = (big_p.fill < 0.82 && big_p.bbox_waste >= 22000.0 &&
                                       sml_p.area >= 4800.0 && sml_p.area <= 0.45 * big_p.area);
                if (!bbox_tuck_cand) {
                    if (fabs(p1.area - p2.area) > 0.40 * max(p1.area, p2.area)) continue;
                    if (fabs(p1.w - p2.w) > 0.25 * max(p1.w, p2.w)) continue;
                }
            } else {
                if (!same_base && min(p1.area, p2.area) < 0.10 * max_active_area) continue;
                if (!same_base && fabs(p1.area - p2.area) > 0.25 * max(p1.area, p2.area)) continue;
                if (!same_base && fabs(p1.w - p2.w) > 0.20 * max(p1.w, p2.w)) continue;
            }
            bool ss_same_rot = (job.rot_mode == 1 && same_sz);
            ptasks.push_back({d1, 0, d2, 0, ss_same_rot});
            if (job.rot_mode != 0) {
                ptasks.push_back({d1, 0, d2, 1, false});
            }
        }
    }

    vector<PairCluster> pairs;
    if (!ptasks.empty()) {
        vector<vector<PairCluster>> tmp(ptasks.size());
        atomic<int> pidx(0);
        int nt = min(num_threads, (int)ptasks.size());
        vector<thread> ths;
        for (int t = 0; t < nt; ++t) {
            ths.emplace_back([&]() {
                while (true) {
                    int k = pidx.fetch_add(1);
                    if (k >= (int)ptasks.size()) break;
                    const auto& tk = ptasks[k];
                    tmp[k] = build_pair_clusters_multi(job.defs, tk.d1, tk.r1, tk.d2, tk.r2, tk.same_set, coarse_cell, cell, job.W, 1.03);
                }
            });
        }
        for (auto& th : ths) th.join();

        // Keep up to 4 distinct geometric variants per unordered {d1, d2} (highest fill, opposite Y-polarity, min width, min height) + 180° twins
        map<pair<int, int>, vector<PairCluster>> grp;
        for (auto& vec_k : tmp) {
            for (auto& pc : vec_k) {
                if (!pc.valid) continue;
                grp[{min(pc.d1, pc.d2), max(pc.d1, pc.d2)}].push_back(move(pc));
            }
        }
        for (auto& kv : grp) {
            auto& vec = kv.second;
            sort(vec.begin(), vec.end(), [](const PairCluster& a, const PairCluster& b) { return a.fill_ratio > b.fill_ratio; });
            vector<PairCluster> picked;
            auto add_if_new = [&](const PairCluster& c) {
                double rdx = c.off2_x - c.off1_x, rdy = c.off2_y - c.off1_y;
                for (const auto& ex : picked) {
                    if (ex.r1 == c.r1 && ex.r2 == c.r2 &&
                        fabs((ex.off2_x - ex.off1_x) - rdx) < 3.0 && fabs((ex.off2_y - ex.off1_y) - rdy) < 3.0) return;
                }
                picked.push_back(c);
            };
            if (!vec.empty()) add_if_new(vec[0]);
            if (vec.size() > 1) {
                add_if_new(vec[1]);
                auto by_w = min_element(vec.begin(), vec.end(), [](const PairCluster& a, const PairCluster& b) { return a.exact_w < b.exact_w; });
                auto by_h = min_element(vec.begin(), vec.end(), [](const PairCluster& a, const PairCluster& b) { return a.exact_h < b.exact_h; });
                add_if_new(*by_w);
                add_if_new(*by_h);
            }
            size_t base_cnt = picked.size();
            for (size_t k = 0; k < base_cnt && k < 4; ++k) {
                pairs.push_back(picked[k]);
                if (job.rot_mode != 0 && !(picked[k].d1 == picked[k].d2 && picked[k].r1 != picked[k].r2)) {
                    pairs.push_back(flip_pair_cluster(picked[k], job.defs, cell));
                }
            }
        }
        sort(pairs.begin(), pairs.end(), [](const PairCluster& a, const PairCluster& b) {
            return a.fill_ratio > b.fill_ratio;
        });
    }

    // Index best pairs per def_idx (asymmetric Big+Small tuck pairs attach ONLY to the big piece!)
    vector<vector<int>> best_pairs_of_def(job.defs.size());
    for (int pi = 0; pi < (int)pairs.size(); ++pi) {
        double a1 = job.defs[pairs[pi].d1].area, a2 = job.defs[pairs[pi].d2].area;
        if (a1 >= 0.50 * max(a1, a2)) best_pairs_of_def[pairs[pi].d1].push_back(pi);
        if (pairs[pi].d2 != pairs[pi].d1 && a2 >= 0.50 * max(a1, a2)) best_pairs_of_def[pairs[pi].d2].push_back(pi);
    }

    double ideal_L = job.total_area / max(1.0, job.W);
    double L_cap = min(job.max_table_length, max(3000.0, 2.2 * ideal_L));
    if (L_cap < ideal_L * 1.15 && job.max_table_length > ideal_L * 1.15) L_cap = min(job.max_table_length, ideal_L * 2.5);
    cerr << "[INIT] M=" << insts.size() << " active_defs=" << active_defs.size()
         << " pairs=" << pairs.size() << " (from " << ptasks.size() << " tasks)"
         << " ideal_L=" << fixed << setprecision(1) << ideal_L
         << "mm L_cap=" << L_cap << "mm precomp=" << setprecision(2) << elapsed() << "s mode=" << job.rot_mode << "\n";

    double eff_limit = (time_limit > 0.60) ? (time_limit - 0.18) : time_limit;
    double stage1_end_sec = warm_path.empty()
        ? min(28.0, max(0.35, eff_limit * (eff_limit < 12.0 ? 0.45 : 0.20)))
        : min(14.0, max(0.20, eff_limit * 0.15));
    auto stage1_deadline = t0 + chrono::milliseconds((long long)(stage1_end_sec * 1000.0));
    auto total_deadline = t0 + chrono::milliseconds((long long)(eff_limit * 1000.0));

    mutex best_mtx;
    bool has_best = false;
    atomic<bool> atomic_has_best(false);
    double best_L_val = 1e18;
    vector<Placement> best_pls;
    vector<Placement> verified_stage1_pls;
    atomic<double> atomic_best_L(1e18);

    struct Elite { double L; vector<Placement> pls; };
    vector<Elite> elites;

    auto try_record_best = [&](const char* tag, vector<Placement> cand, double cand_L) {
        if (!verify_layout(job.defs, cand, job.W, L_cap, VERIFY_GAP)) return;
        lock_guard<mutex> lk(best_mtx);
        if (elites.size() < 12 || cand_L < elites.back().L) {
            elites.push_back({cand_L, cand});
            sort(elites.begin(), elites.end(), [](const Elite& a, const Elite& b) { return a.L < b.L; });
            if (elites.size() > 12) elites.pop_back();
        }
        if (cand_L < best_L_val - 1e-4) {
            best_L_val = cand_L;
            best_pls = move(cand);
            has_best = true;
            atomic_has_best.store(true, memory_order_relaxed);
            atomic_best_L.store(best_L_val, memory_order_relaxed);
            double eff = 100.0 * job.total_area / (best_L_val * job.W);
            cerr << "[" << fixed << setprecision(2) << elapsed() << "s] [" << tag << "] L="
                 << setprecision(2) << best_L_val << "mm eff=" << setprecision(2) << eff << "%\n";
        }
    };

    if (!warm_path.empty()) {
        vector<Placement> wpls;
        if (load_warm_start(warm_path, job, insts, wpls)) {
            double jx = jostle_compact(job.defs, insts, wpls, job.W, L_cap, job.rot_mode, 1, total_deadline);
            if (!has_any_locked(insts) && vacuum_tail_into_pockets(job, insts, cell, wpls, total_deadline)) {
                jx = jostle_compact(job.defs, insts, wpls, job.W, jx + 1.0, job.rot_mode, 1, total_deadline);
            }
            try_record_best("WARM_START", move(wpls), jx);
        } else {
            cerr << "[WARN] Could not load valid warm-start from " << warm_path << "\n";
        }
    }

    // v10.0 BLF portfolio: Strict Bottom-Up Top-Runway (dev3!), Selvage-Underlay (14), Periodic Mini-Wave (15), Pair-Aware W-Col (13), {12,10,11,9,8,0,7,1..6}
    // fine_stride is OPT-IN (MS_FINE=1): measured 2x slower Stage-2 throughput with no gain on 9968 (v10 smoke, 30s).
    bool use_fine = (time_limit >= 15.0) && getenv("MS_FINE");
    vector<BlfStrategy> portfolio;
    // Front-loaded unbroken Top-Runway & Selvage-Underlay topologies (critical for dev3 3-high stacks + DAY straps!)
    portfolio.push_back({12, 0, 0, 0.0,  true,  0, 0.0,  use_fine, {}});
    portfolio.push_back({11, 0, 0, 0.0,  true,  0, 0.0,  use_fine, {}});
    portfolio.push_back({14, 2, 3, 0.85, true,  0, 0.16, use_fine, {}});
    portfolio.push_back({14, 2, 4, 0.85, true,  1, 0.20, use_fine, {}});
    portfolio.push_back({15, 2, 3, 1.0,  true,  0, 0.14, use_fine, {}});
    portfolio.push_back({15, 2, 4, 0.85, true,  1, 0.20, use_fine, {}});
    for (int om : {13, 14, 15, 12, 10, 11, 9, 8, 0, 7, 1, 2, 3, 4, 5, 6}) {
        portfolio.push_back({om, 2, 4, 0.85, true,  om % 2,       0.20, use_fine, {}});
        portfolio.push_back({om, 2, 3, 1.0,  true,  om % 2,       0.14, use_fine, {}});
        portfolio.push_back({om, 2, 4, 0.50, false, (om + 1) % 2, 0.22, false,    {}});
        portfolio.push_back({om, 2, 3, 0.50, false, (om + 1) % 2, 0.0,  false,    {}});
        for (int tm : {2, 0}) {
            portfolio.push_back({om, tm, 2, 1.0,  true,  om % 2,       0.12, use_fine, {}});
            portfolio.push_back({om, tm, 1, 1.0,  true,  om % 2,       0.16, false,    {}});
            portfolio.push_back({om, tm, 0, 1.0,  true,  om % 2,       0.0,  use_fine, {}});
        }
    }

    auto make_mutated_strategy = [&](mt19937& rng) -> BlfStrategy {
        BlfStrategy st;
        int om_roll = rng() % 20;
        if (om_roll < 3) st.order_mode = 13;
        else if (om_roll < 5) st.order_mode = 14;
        else if (om_roll < 7) st.order_mode = 15;
        else if (om_roll < 9) st.order_mode = 12;
        else st.order_mode = (int)(rng() % 16);
        st.tie_mode = (rng() % 3 == 0) ? (int)(rng() % 2) : 2;
        int em_pick = rng() % 10;
        st.env_mode = (em_pick <= 1) ? 0 : ((em_pick <= 3) ? 1 : ((em_pick <= 5) ? 2 : ((em_pick <= 7) ? 3 : 4)));
        const double xws[4] = {0.0, 0.35, 0.85, 1.0};
        st.x_weight = (st.env_mode == 0 && st.tie_mode == 0 && (rng() & 1)) ? 0.0 : xws[rng() % 4];
        st.use_pairs = (rng() % 4 != 0);
        st.set_rot_pattern = rng() % 3;
        st.contact_w = (st.env_mode == 4) ? 0.20 : ((rng() & 1) ? 0.14 : 0.0);
        st.fine_stride = use_fine && (rng() % 3 != 0);

        // 45% of EVO_BLF calls run structured st.order_mode (0..15) directly so fresh topologies compete against warm-start!
        if (rng() % 100 < 45) {
            return st;
        }

        bool did_promo = false;
        if (has_best && (rng() % 100 < 65)) {
            vector<Placement> snap;
            double snap_L = 0.0;
            {
                lock_guard<mutex> lk(best_mtx);
                if (!elites.empty()) {
                    int pk = (rng() % 3 == 0) ? 0 : (rng() % elites.size());
                    snap = elites[pk].pls;
                    snap_L = elites[pk].L;
                }
            }
            if (snap.size() == insts.size()) {
                vector<pair<double, int>> dx_inst;
                vector<int> tail_ids;
                for (const auto& sp : snap) {
                    dx_inst.emplace_back(sp.dx, sp.inst_id);
                    if (!sp.locked && sp.dx + sp.w >= snap_L - 320.0) tail_ids.push_back(sp.inst_id);
                }
                sort(dx_inst.begin(), dx_inst.end());
                st.custom_order.clear();
                st.custom_order.reserve(insts.size());
                for (const auto& di : dx_inst) st.custom_order.push_back(di.second);
                if (rng() % 3 == 0 && st.custom_order.size() >= 12) {
                    // Block-shuffle a contiguous chunk of 4..10 pieces (macro topology mutation)
                    int bsz = 4 + (int)(rng() % 7);
                    int b0 = (int)(rng() % (st.custom_order.size() - bsz));
                    shuffle(st.custom_order.begin() + b0, st.custom_order.begin() + b0 + bsz, rng);
                } else {
                    int n_promo = min((int)tail_ids.size(), 1 + (int)(rng() % 3));
                    for (int k = 0; k < n_promo; ++k) {
                        int tid_inst = tail_ids[rng() % tail_ids.size()];
                        auto it = find(st.custom_order.begin(), st.custom_order.end(), tid_inst);
                        if (it != st.custom_order.end()) {
                            int pos = (int)(it - st.custom_order.begin());
                            int jump = 12 + (int)(rng() % 55);
                            int new_pos = max(0, pos - jump);
                            st.custom_order.erase(it);
                            st.custom_order.insert(st.custom_order.begin() + new_pos, tid_inst);
                        }
                    }
                }
                for (int sw = 0; sw < 2 && st.custom_order.size() > 1; ++sw) {
                    int a = rng() % (st.custom_order.size() - 1);
                    swap(st.custom_order[a], st.custom_order[a + 1]);
                }
                did_promo = true;
            }
        }
        if (!did_promo) {
            st.custom_order.resize(insts.size());
            iota(st.custom_order.begin(), st.custom_order.end(), 0);
            sort(st.custom_order.begin(), st.custom_order.end(), [&](int a, int b) {
                return job.defs[insts[a].def_idx].area > job.defs[insts[b].def_idx].area;
            });
            int swaps = min((int)insts.size(), 6 + (int)(rng() % 14));
            for (int sw = 0; sw < swaps && insts.size() > 1; ++sw) {
                int a = rng() % insts.size();
                int b = min((int)insts.size() - 1, max(0, a + (int)(rng() % 9) - 4));
                swap(st.custom_order[a], st.custom_order[b]);
            }
        }
        return st;
    };

    // Stage 1: Fast initial multi-threaded BLF portfolio burst
    {
        atomic<int> run_idx(0);
        vector<thread> ths;
        for (int tid = 0; tid < num_threads; ++tid) {
            ths.emplace_back([&, tid]() {
                mt19937 rng(202606 + tid * 9973);
                while (true) {
                    if (atomic_has_best.load(memory_order_relaxed) && chrono::steady_clock::now() >= stage1_deadline) break;
                    if (atomic_has_best.load(memory_order_relaxed) && chrono::steady_clock::now() >= total_deadline) break;
                    int r = run_idx.fetch_add(1);
                    if (r >= (int)portfolio.size() && chrono::steady_clock::now() >= stage1_deadline) break;
                    BlfStrategy st = (r < (int)portfolio.size()) ? portfolio[r] : make_mutated_strategy(rng);
                    vector<Placement> pls;
                    double mx = 0.0;
                    if (run_blf(job, insts, pairs, best_pairs_of_def, max_active_area, cell, L_cap, st, rng, pls, mx, stage1_deadline, &atomic_has_best)) {
                        double jx = jostle_compact(job.defs, insts, pls, job.W, L_cap, job.rot_mode, 2, stage1_deadline);
                        if (!has_any_locked(insts) && jx < atomic_best_L.load(memory_order_relaxed) + 40.0 &&
                            vacuum_tail_into_pockets(job, insts, cell, pls, stage1_deadline)) {
                            jx = jostle_compact(job.defs, insts, pls, job.W, jx + 1.0, job.rot_mode, 1, stage1_deadline);
                        }
                        try_record_best("BLF+JOSTLE", move(pls), jx);
                    }
                    if (chrono::steady_clock::now() >= total_deadline && atomic_has_best.load(memory_order_relaxed)) break;
                }
            });
        }
        for (auto& th : ths) th.join();
    }

    if (!has_best) {
        cerr << "[ERROR] Stage 1 failed to find any feasible layout within L_cap=" << L_cap << "mm\n";
        write_output(out_path, job, insts, {}, 0.0, 0.0, false, elapsed());
        return 2;
    }
    verified_stage1_pls = best_pls;

    // Stage 2: v8.0 Cooperative 3-Team 20-Thread Split (until full total_deadline, NO early exit!)
    //   - Team A (~35% threads): Dedicated Macro-LNS (Prefix-Freeze Suffix Re-BLF + Accordion Window-Weld + Swap + Vacuum)
    //   - Team B (~35% threads): SDF Sparrow Strip-Shrink + Bitboard Pocket Teleport + LNS Fallback
    //   - Team C (~30% threads): Continuous Evolutionary Dual-Wall Macro-BLF (order_mode 0..13, env_mode 0..3)
    if (chrono::steady_clock::now() < total_deadline) {
        int n_lns_threads = max(1, (num_threads * 7) / 20);
        int n_sparrow_end = max(n_lns_threads + 1, (num_threads * 14) / 20);
        if (num_threads <= 2) { n_lns_threads = 1; n_sparrow_end = num_threads; }
        // v10.1: most threads run the exact-NFP separation; MS_NFP=<count> overrides (0 = v10.0 behaviour).
        double stage2_sec = chrono::duration<double>(total_deadline - chrono::steady_clock::now()).count();
        int n_nfp = (stage2_sec >= 1.1) ? (num_threads * 3 + 3) / 4 : 0;
        if (const char* e = getenv("MS_NFP")) n_nfp = max(0, min(num_threads, atoi(e)));
        nfps::NfpTable nfp_tab(job.defs);
        vector<thread> ths;
        for (int tid = 0; tid < num_threads; ++tid) {
            if (tid >= num_threads - n_nfp) {
                ths.emplace_back([&, tid]() {
                    nfps::worker(job, insts, nfp_tab, tid, ideal_L, total_deadline, g_nfp,
                        [&](const vector<Placement>& pls, double L) {
                            if (L < atomic_best_L.load(memory_order_relaxed) - 1e-4) try_record_best("NFP_SPARROW", pls, L);
                        },
                        [&](vector<Placement>& pls, double& L, double slack) {
                            lock_guard<mutex> lk(best_mtx);
                            if (best_L_val >= L - slack - 1e-4) return false;
                            pls = best_pls; L = best_L_val;
                            return true;
                        });
                });
            } else if (tid < n_lns_threads) {
                // Team A: Dedicated High-Throughput Macro-LNS (structural jumps of 20..250mm!)
                ths.emplace_back([&, tid]() {
                    mt19937 rng(777701 + tid * 6151);
                    vector<Placement> cur_pls;
                    double cur_L = 1e18;
                    int stale = 0;
                    while (chrono::steady_clock::now() < total_deadline) {
                        {
                            lock_guard<mutex> lk(best_mtx);
                            if (elites.empty()) break;
                            if (cur_pls.empty() || cur_L > best_L_val + 20.0 || stale >= 5) {
                                int pick = (tid % 3 == 0 || elites.size() == 1) ? 0 : (int)(rng() % min((size_t)6, elites.size()));
                                cur_pls = elites[pick].pls;
                                cur_L = elites[pick].L;
                                stale = 0;
                            }
                        }
                        double base_L = min(cur_L, atomic_best_L.load(memory_order_relaxed));
                        vector<Placement> pert = cur_pls;
                        g_lns_calls.fetch_add(1, memory_order_relaxed);
                        if (zone_lns_improve(job, insts, pairs, best_pairs_of_def, max_active_area, cell, fine_cell, pert, base_L, rng, total_deadline)) {
                            g_lns_ok.fetch_add(1, memory_order_relaxed);
                            if (!has_any_locked(insts)) {
                                bool mod = swap_compact_pass(job.defs, insts, pert, job.W, job.rot_mode, total_deadline);
                                if (vacuum_tail_into_pockets(job, insts, cell, pert, total_deadline)) mod = true;
                                if (mod) jostle_compact(job.defs, insts, pert, job.W, layout_max_x(pert) + 1.0, job.rot_mode, 1, total_deadline);
                            }
                            double px = layout_max_x(pert);
                            if (px < cur_L - 0.05) {
                                cur_pls = pert;
                                cur_L = px;
                                stale = 0;
                                if (px < atomic_best_L.load(memory_order_relaxed) - 0.05) {
                                    try_record_best("MACRO_LNS", move(pert), px);
                                }
                            } else {
                                stale++;
                            }
                        } else {
                            stale++;
                        }
                    }
                });
            } else if (tid < n_sparrow_end) {
                // Team B: Continuous SDF Sparrow Strip-Shrink + Macro-LNS Unsticking
                ths.emplace_back([&, tid]() {
                    mt19937 rng(888806 + tid * 4099);
                    vector<Placement> cur_pls;
                    double cur_L = 1e18;
                    int fail_streak = 0;
                    while (chrono::steady_clock::now() < total_deadline) {
                        {
                            lock_guard<mutex> lk(best_mtx);
                            if (elites.empty()) break;
                            double gbest = best_L_val;
                            if (cur_pls.empty() || cur_L > gbest + 25.0) {
                                int pick = (tid % 4 == 0 || elites.size() == 1) ? 0 : (rng() % elites.size());
                                cur_pls = elites[pick].pls;
                                cur_L = elites[pick].L;
                                fail_streak = 0;
                            }
                        }

                        double base_L = min(cur_L, atomic_best_L.load(memory_order_relaxed));
                        if (fail_streak >= 3) {
                            vector<Placement> pert = cur_pls;
                            if (zone_lns_improve(job, insts, pairs, best_pairs_of_def, max_active_area, cell, fine_cell, pert, base_L, rng, total_deadline)) {
                                if (!has_any_locked(insts)) {
                                    swap_compact_pass(job.defs, insts, pert, job.W, job.rot_mode, total_deadline);
                                    if (vacuum_tail_into_pockets(job, insts, cell, pert, total_deadline)) {
                                        jostle_compact(job.defs, insts, pert, job.W, layout_max_x(pert) + 1.0, job.rot_mode, 1, total_deadline);
                                    }
                                }
                                double px = layout_max_x(pert);
                                if (px < cur_L - 0.05) {
                                    try_record_best("ZONE_LNS", pert, px);
                                }
                                cur_pls = move(pert);
                                cur_L = px;
                            }
                            fail_streak = 0;
                            continue;
                        }

                        double step_sh = max(1.5, min(24.0, 0.0085 * cur_L));
                        if (fail_streak == 1) step_sh = max(1.0, step_sh * 0.42);
                        else if (fail_streak == 2) step_sh = max(0.45, step_sh * 0.16);
                        if (const char* ms_step = getenv("MS_STEP")) step_sh = atof(ms_step);
                        double target_L = cur_L - step_sh;
                        if (target_L <= ideal_L * 1.0001) {
                            target_L = max(ideal_L * 1.0001, cur_L - 0.10);
                        }

                        vector<Placement> cand = cur_pls;
                        g_sp_calls.fetch_add(1, memory_order_relaxed);
                        bool ok = sparrow_strip_compress(job, insts, fine_cell, cand, target_L, rng, total_deadline, atomic_best_L);
                        if (ok) g_sp_ok.fetch_add(1, memory_order_relaxed);
                        if (ok && !verify_layout(job.defs, cand, job.W, target_L + 0.5, VERIFY_GAP)) { g_sp_badverify.fetch_add(1, memory_order_relaxed); ok = false; }
                        if (ok) {
                            double jx = jostle_compact(job.defs, insts, cand, job.W, target_L + 1.0, job.rot_mode, 1, total_deadline);
                            if (!has_any_locked(insts)) {
                                bool mod = swap_compact_pass(job.defs, insts, cand, job.W, job.rot_mode, total_deadline);
                                if (vacuum_tail_into_pockets(job, insts, cell, cand, total_deadline)) mod = true;
                                if (mod) jx = jostle_compact(job.defs, insts, cand, job.W, layout_max_x(cand) + 0.5, job.rot_mode, 1, total_deadline);
                            }
                            cur_pls = cand;
                            cur_L = jx;
                            if (jx < best_L_val - 0.05) {
                                try_record_best("SPARROW", move(cand), jx);
                            }
                            fail_streak = 0;
                        } else {
                            fail_streak++;
                        }
                    }
                });
            } else {
                ths.emplace_back([&, tid]() {
                    mt19937 rng(999106 + tid * 7919);
                    while (chrono::steady_clock::now() < total_deadline) {
                        g_evo.fetch_add(1, memory_order_relaxed);
                        BlfStrategy st = make_mutated_strategy(rng);
                        vector<Placement> pls;
                        double mx = 0.0;
                        if (run_blf(job, insts, pairs, best_pairs_of_def, max_active_area, cell, L_cap, st, rng, pls, mx, total_deadline, &atomic_has_best)) {
                            double jx = jostle_compact(job.defs, insts, pls, job.W, L_cap, job.rot_mode, 2, total_deadline);
                            if (!has_any_locked(insts)) {
                                bool mod = swap_compact_pass(job.defs, insts, pls, job.W, job.rot_mode, total_deadline);
                                if (jx < atomic_best_L.load(memory_order_relaxed) + 45.0 &&
                                    vacuum_tail_into_pockets(job, insts, cell, pls, total_deadline)) mod = true;
                                if (mod) jx = jostle_compact(job.defs, insts, pls, job.W, layout_max_x(pls) + 0.5, job.rot_mode, 1, total_deadline);
                            }
                            try_record_best("EVO_BLF", move(pls), jx);
                        }
                    }
                });
            }
        }
        for (auto& th : ths) th.join();
    }

    // Stage 3: Final Polish & Strict Exact Self-Verification
    shift_to_origin_if_unlocked(best_pls, insts);
    double final_L = layout_max_x(best_pls);
    double min_gap = 0.0;
    bool ok = verify_layout(job.defs, best_pls, job.W, job.max_table_length, VERIFY_GAP, &min_gap);
    if (!ok) {
        cerr << "[WARN] Final layout failed strict check, falling back to verified Stage 1 layout.\n";
        best_pls = verified_stage1_pls;
        shift_to_origin_if_unlocked(best_pls, insts);
        final_L = layout_max_x(best_pls);
        ok = verify_layout(job.defs, best_pls, job.W, job.max_table_length, VERIFY_GAP, &min_gap);
    }

    cerr << "[STATS] sparrow_calls=" << g_sp_calls.load() << " sparrow_ok=" << g_sp_ok.load()
         << " sparrow_badverify=" << g_sp_badverify.load() << " lns_calls=" << g_lns_calls.load()
         << " lns_ok=" << g_lns_ok.load() << " evo_blf=" << g_evo.load() << " sp_col0_sum=" << g_sp_col0_sum.load() << " sp_mincol_sum=" << g_sp_mincol_sum.load()
         << " nfp_tries=" << g_nfp.tries.load() << " nfp_ok=" << g_nfp.ok.load() << " nfp_bad=" << g_nfp.bad.load() << " nfp_evals=" << g_nfp.evals.load() << "\n";
    double eff = (final_L > 0 && job.W > 0) ? (100.0 * job.total_area / (final_L * job.W)) : 0.0;
    cerr << "[DONE] valid=" << (ok ? "true" : "false") << " L=" << fixed << setprecision(2) << final_L
         << "mm eff=" << setprecision(2) << eff << "% min_gap=" << setprecision(4) << min_gap
         << "mm elapsed=" << setprecision(2) << elapsed() << "s\n";

    write_output(out_path, job, insts, best_pls, final_L, min_gap, ok, elapsed());
    return ok ? 0 : 3;
}
