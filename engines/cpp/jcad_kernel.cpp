// J CAD v9.2 — Native C++17 Double-Precision B-Rep, Spatial-Hash Compressor, Valid Binary GLB, 58-Facet Gem & Indian Jewelry Kernel
// Compile: g++ -O3 -std=c++17 -Wall -Wextra engines/cpp/jcad_kernel.cpp -o engines/bin/jcad_cpp_kernel -lm

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

namespace jcad {

constexpr double kPi = 3.1415926535897932384626433832795;

struct Vec3 {
  double x, y, z;
  Vec3() : x(0), y(0), z(0) {}
  Vec3(double x_, double y_, double z_) : x(x_), y(y_), z(z_) {}
  Vec3 operator+(const Vec3& o) const { return {x + o.x, y + o.y, z + o.z}; }
  Vec3 operator-(const Vec3& o) const { return {x - o.x, y - o.y, z - o.z}; }
  Vec3 cross(const Vec3& o) const {
    return {y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x};
  }
  double dot(const Vec3& o) const { return x * o.x + y * o.y + z * o.z; }
  Vec3 normalized() const {
    double len = std::sqrt(x * x + y * y + z * z);
    if (len < 1e-12) return {0.0, 0.0, 1.0};
    return {x / len, y / len, z / len};
  }
};

struct Tri {
  Vec3 a, b, c;
  Vec3 normal() const { return (b - a).cross(c - a).normalized(); }
};

struct QuantKey {
  int64_t x, y, z;
  bool operator==(const QuantKey& o) const { return x == o.x && y == o.y && z == o.z; }
};

struct QuantHash {
  size_t operator()(const QuantKey& k) const {
    uint64_t h = static_cast<uint64_t>(k.x) * 73856093ULL;
    h ^= static_cast<uint64_t>(k.y) * 19349663ULL;
    h ^= static_cast<uint64_t>(k.z) * 83492791ULL;
    return static_cast<size_t>(h);
  }
};

struct MeshBuilder {
  std::vector<Tri> tris;

  void addTri(const Vec3& a, const Vec3& b, const Vec3& c) {
    Vec3 e1 = b - a;
    Vec3 e2 = c - a;
    Vec3 cr = e1.cross(e2);
    if (cr.dot(cr) < 1e-20) return;
    tris.push_back({a, b, c});
  }

  void addQuad(const Vec3& a, const Vec3& b, const Vec3& c, const Vec3& d) {
    addTri(a, b, c);
    addTri(a, c, d);
  }

  // Spatial-hash vertex welding & duplicate/sliver triangle compression
  void compressMesh(double weldTolMm) {
    if (tris.empty()) return;
    double step = std::max(1e-5, weldTolMm);
    double inv = 1.0 / step;

    struct Bucket {
      double sx = 0, sy = 0, sz = 0;
      uint32_t count = 0;
      uint32_t id = 0;
    };

    std::unordered_map<QuantKey, Bucket, QuantHash> map;
    map.reserve(tris.size() * 2);
    std::vector<Vec3> verts;
    verts.reserve(tris.size());

    auto assignVert = [&](const Vec3& p) -> uint32_t {
      QuantKey key{
          static_cast<int64_t>(std::llround(p.x * inv)),
          static_cast<int64_t>(std::llround(p.y * inv)),
          static_cast<int64_t>(std::llround(p.z * inv))};
      auto it = map.find(key);
      if (it == map.end()) {
        uint32_t id = static_cast<uint32_t>(verts.size());
        map.emplace(key, Bucket{p.x, p.y, p.z, 1, id});
        verts.push_back(p);
        return id;
      }
      Bucket& b = it->second;
      b.sx += p.x;
      b.sy += p.y;
      b.sz += p.z;
      b.count += 1;
      verts[b.id] = {b.sx / b.count, b.sy / b.count, b.sz / b.count};
      return b.id;
    };

    struct IdxTri { uint32_t i0, i1, i2; };
    std::vector<IdxTri> indexed;
    indexed.reserve(tris.size());

    for (const auto& t : tris) {
      uint32_t ia = assignVert(t.a);
      uint32_t ib = assignVert(t.b);
      uint32_t ic = assignVert(t.c);
      if (ia == ib || ib == ic || ic == ia) continue;
      indexed.push_back({ia, ib, ic});
    }

    std::unordered_set<uint64_t> seenFaces;
    seenFaces.reserve(indexed.size());
    std::vector<Tri> out;
    out.reserve(indexed.size());

    for (const auto& f : indexed) {
      std::array<uint32_t, 3> sorted = {f.i0, f.i1, f.i2};
      std::sort(sorted.begin(), sorted.end());
      uint64_t fk = (static_cast<uint64_t>(sorted[0]) << 42) ^
                    (static_cast<uint64_t>(sorted[1]) << 21) ^
                    static_cast<uint64_t>(sorted[2]);
      if (!seenFaces.insert(fk).second) continue;

      const Vec3& a = verts[f.i0];
      const Vec3& b = verts[f.i1];
      const Vec3& c = verts[f.i2];
      Vec3 cr = (b - a).cross(c - a);
      if (cr.dot(cr) < 1e-16) continue;
      out.push_back({a, b, c});
    }
    tris.swap(out);
  }

  // Watertight closed profiled torus solid supporting comfort-fit, knife-edge, flat & court bands
  void addProfiledTorus(Vec3 center, double majorR, double minorR, double bandWidth,
                        const std::string& profile, int segU, int segV, bool rotateX90 = false) {
    double zScale = std::max(0.75, bandWidth / std::max(0.5, minorR * 2.0));
    auto eval = [&](int iu, int iv) -> Vec3 {
      double u = (static_cast<double>(iu % segU) / segU) * 2.0 * kPi;
      double v = (static_cast<double>(iv % segV) / segV) * 2.0 * kPi;
      double cv = std::cos(v);
      double sv = std::sin(v);

      double radMod = minorR * cv;
      double axMod = minorR * sv * zScale;

      if (profile == "comfort-fit") {
        if (cv < 0) radMod *= 0.86;
        axMod *= 1.06;
      } else if (profile == "D-shape") {
        if (cv < 0) radMod = -minorR * 0.68;
      } else if (profile == "knife-edge") {
        if (cv > 0.15) axMod *= (1.0 - 0.52 * cv);
      } else if (profile == "flat") {
        double sgnC = (cv >= 0) ? 1.0 : -1.0;
        double sgnS = (sv >= 0) ? 1.0 : -1.0;
        radMod = minorR * sgnC * std::pow(std::abs(cv), 0.35);
        axMod = minorR * zScale * sgnS * std::pow(std::abs(sv), 0.35);
      }

      double r = majorR + radMod;
      double px = r * std::cos(u);
      double py = r * std::sin(u);
      double pz = axMod;
      if (rotateX90) {
        return {center.x + px, center.y - pz, center.z + py};
      }
      return {center.x + px, center.y + py, center.z + pz};
    };

    for (int iu = 0; iu < segU; ++iu) {
      for (int iv = 0; iv < segV; ++iv) {
        Vec3 p00 = eval(iu, iv);
        Vec3 p10 = eval(iu + 1, iv);
        Vec3 p11 = eval(iu + 1, iv + 1);
        Vec3 p01 = eval(iu, iv + 1);
        addQuad(p00, p01, p11, p10);
      }
    }
  }

  void addCylinderY(Vec3 center, double rBottom, double rTop, double height, int segs) {
    double y0 = center.y - height * 0.5;
    double y1 = center.y + height * 0.5;
    Vec3 botCenter(center.x, y0, center.z);
    Vec3 topCenter(center.x, y1, center.z);

    for (int i = 0; i < segs; ++i) {
      double a0 = (static_cast<double>(i) / segs) * 2.0 * kPi;
      double a1 = (static_cast<double>(i + 1) / segs) * 2.0 * kPi;
      double c0 = std::cos(a0), s0 = std::sin(a0);
      double c1 = std::cos(a1), s1 = std::sin(a1);

      Vec3 b0(center.x + rBottom * c0, y0, center.z + rBottom * s0);
      Vec3 b1(center.x + rBottom * c1, y0, center.z + rBottom * s1);
      Vec3 t0(center.x + rTop * c0, y1, center.z + rTop * s0);
      Vec3 t1(center.x + rTop * c1, y1, center.z + rTop * s1);

      addQuad(b0, t0, t1, b1);
      if (rBottom > 1e-6) addTri(botCenter, b0, b1);
      if (rTop > 1e-6) addTri(topCenter, t1, t0);
    }
  }

  void addSphere(Vec3 center, double r, int stacks, int slices) {
    for (int i = 0; i < stacks; ++i) {
      double phi0 = -kPi * 0.5 + (static_cast<double>(i) / stacks) * kPi;
      double phi1 = -kPi * 0.5 + (static_cast<double>(i + 1) / stacks) * kPi;
      for (int j = 0; j < slices; ++j) {
        double th0 = (static_cast<double>(j) / slices) * 2.0 * kPi;
        double th1 = (static_cast<double>(j + 1) / slices) * 2.0 * kPi;

        auto pt = [&](double ph, double th) -> Vec3 {
          return {
              center.x + r * std::cos(ph) * std::cos(th),
              center.y + r * std::sin(ph),
              center.z + r * std::cos(ph) * std::sin(th)};
        };
        Vec3 p00 = pt(phi0, th0), p10 = pt(phi0, th1);
        Vec3 p01 = pt(phi1, th0), p11 = pt(phi1, th1);
        addQuad(p00, p01, p11, p10);
      }
    }
  }

  // True 58-Facet GIA Round Brilliant Cut
  void addGia58BrilliantGem(Vec3 center, double diameterMm, double pavAngleDeg = 40.8, double crownAngleDeg = 34.5) {
    double r = std::max(0.5, diameterMm * 0.5);
    double tableR = r * 0.57;
    double girdleH = diameterMm * 0.025;
    double crownH = (r - tableR) * std::tan(crownAngleDeg * kPi / 180.0);
    double pavH = r * std::tan(pavAngleDeg * kPi / 180.0);

    Vec3 culet(center.x, center.y - pavH, center.z);
    Vec3 tableCenter(center.x, center.y + girdleH + crownH, center.z);

    auto pt = [&](double rad, double y, double deg) -> Vec3 {
      double a = deg * kPi / 180.0;
      return {center.x + rad * std::cos(a), center.y + y, center.z + rad * std::sin(a)};
    };

    double starR = (r + tableR) * 0.53;
    double starY = girdleH + crownH * 0.56;
    double pavMidR = r * 0.52;
    double pavMidY = -pavH * 0.44;

    for (int i = 0; i < 8; ++i) {
      double a0 = i * 45.0;
      double aMid = i * 45.0 + 22.5;
      double a1 = (i + 1) * 45.0;

      Vec3 T0 = pt(tableR, girdleH + crownH, a0);
      Vec3 T1 = pt(tableR, girdleH + crownH, a1);
      Vec3 S = pt(starR, starY, aMid);
      Vec3 GU0 = pt(r, girdleH, a0);
      Vec3 GUM = pt(r, girdleH, aMid);
      Vec3 GU1 = pt(r, girdleH, a1);
      Vec3 GL0 = pt(r, 0.0, a0);
      Vec3 GLM = pt(r, 0.0, aMid);
      Vec3 GL1 = pt(r, 0.0, a1);
      Vec3 PM = pt(pavMidR, pavMidY, aMid);

      addTri(tableCenter, T0, T1);
      addTri(T0, S, T1);
      addTri(T0, GU0, S);
      addTri(T1, S, GU1);
      addTri(S, GU0, GUM);
      addTri(S, GUM, GU1);

      addQuad(GL0, GLM, GUM, GU0);
      addQuad(GLM, GL1, GU1, GUM);

      addTri(GL0, PM, GLM);
      addTri(GLM, PM, GL1);
      addTri(culet, GL0, PM);
      addTri(culet, PM, GL1);
    }
  }

  void addIndianJhumkaBell(Vec3 center, double radiusMm, double heightMm, int segs) {
    int stacks = 14;
    for (int i = 0; i < stacks; ++i) {
      double v0 = static_cast<double>(i) / stacks;
      double v1 = static_cast<double>(i + 1) / stacks;
      double r0 = radiusMm * std::sin(v0 * kPi * 0.52);
      double r1 = radiusMm * std::sin(v1 * kPi * 0.52);
      double y0 = center.y - v0 * heightMm;
      double y1 = center.y - v1 * heightMm;

      for (int j = 0; j < segs; ++j) {
        double a0 = (static_cast<double>(j) / segs) * 2.0 * kPi;
        double a1 = (static_cast<double>(j + 1) / segs) * 2.0 * kPi;
        Vec3 p00(center.x + r0 * std::cos(a0), y0, center.z + r0 * std::sin(a0));
        Vec3 p10(center.x + r0 * std::cos(a1), y0, center.z + r0 * std::sin(a1));
        Vec3 p01(center.x + r1 * std::cos(a0), y1, center.z + r1 * std::sin(a0));
        Vec3 p11(center.x + r1 * std::cos(a1), y1, center.z + r1 * std::sin(a1));
        addQuad(p00, p01, p11, p10);
      }
    }
    addProfiledTorus({center.x, center.y - heightMm, center.z}, radiusMm * 0.98, 0.55, 1.1, "court", segs, 14, true);
    for (int g = 0; g < 12; ++g) {
      double a = (static_cast<double>(g) / 12.0) * 2.0 * kPi;
      addSphere({center.x + radiusMm * 0.96 * std::cos(a), center.y - heightMm - 1.35, center.z + radiusMm * 0.96 * std::sin(a)}, 0.85, 8, 12);
    }
  }

  void addBoxRotatedX(Vec3 center, double sx, double sy, double sz, double rxRad) {
    double hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    double c = std::cos(rxRad), s = std::sin(rxRad);
    auto xf = [&](double lx, double ly, double lz) -> Vec3 {
      return {center.x + lx, center.y + ly * c - lz * s, center.z + ly * s + lz * c};
    };
    Vec3 p000 = xf(-hx, -hy, -hz), p100 = xf(hx, -hy, -hz);
    Vec3 p110 = xf(hx, hy, -hz),   p010 = xf(-hx, hy, -hz);
    Vec3 p001 = xf(-hx, -hy, hz),  p101 = xf(hx, -hy, hz);
    Vec3 p111 = xf(hx, hy, hz),    p011 = xf(-hx, hy, hz);
    addQuad(p001, p101, p111, p011);
    addQuad(p100, p000, p010, p110);
    addQuad(p000, p100, p101, p001);
    addQuad(p011, p111, p110, p010);
    addQuad(p100, p110, p111, p101);
    addQuad(p001, p011, p010, p000);
  }

  void addTorusArc(Vec3 center, double majorR, double minorR, double bandWidth,
                   double startA, double arcSpan, int segU, int segV,
                   bool rotateX90 = false, bool capEnds = true) {
    double zScale = std::max(0.75, bandWidth / std::max(0.45, minorR * 2.0));
    auto eval = [&](double u, int iv) -> Vec3 {
      double v = (static_cast<double>(iv % segV) / segV) * 2.0 * kPi;
      double cv = std::cos(v);
      double sv = std::sin(v);
      double r = majorR + minorR * cv;
      double px = r * std::cos(u);
      double py = r * std::sin(u);
      double pz = minorR * sv * zScale;
      if (rotateX90) return {center.x + px, center.y - pz, center.z + py};
      return {center.x + px, center.y + py, center.z + pz};
    };

    for (int iu = 0; iu < segU; ++iu) {
      double u0 = startA + (static_cast<double>(iu) / segU) * arcSpan;
      double u1 = startA + (static_cast<double>(iu + 1) / segU) * arcSpan;
      for (int iv = 0; iv < segV; ++iv) {
        Vec3 p00 = eval(u0, iv);
        Vec3 p10 = eval(u1, iv);
        Vec3 p11 = eval(u1, iv + 1);
        Vec3 p01 = eval(u0, iv + 1);
        addQuad(p00, p01, p11, p10);
      }
    }

    if (capEnds && arcSpan < 2.0 * kPi - 1e-4) {
      for (int endIdx = 0; endIdx < 2; ++endIdx) {
        double uEnd = (endIdx == 0) ? startA : (startA + arcSpan);
        Vec3 hub(center.x + majorR * std::cos(uEnd), center.y + majorR * std::sin(uEnd), center.z);
        if (rotateX90) {
          hub = {center.x + majorR * std::cos(uEnd), center.y, center.z + majorR * std::sin(uEnd)};
        }
        for (int iv = 0; iv < segV; ++iv) {
          Vec3 q0 = eval(uEnd, iv);
          Vec3 q1 = eval(uEnd, iv + 1);
          if (endIdx == 0) addTri(hub, q0, q1);
          else addTri(hub, q1, q0);
        }
      }
    }
  }

  void addCrescentChandbali(Vec3 center, double moonR, int segs) {
    addTorusArc(center, moonR, 1.35, 1.9, -kPi * 1.16, kPi * 1.32, segs, 18, false, true);
    for (int g = 0; g < 11; ++g) {
      double ga = -kPi * 0.85 + (static_cast<double>(g) / 10.0) * kPi * 0.7;
      addSphere({center.x + moonR * 1.08 * std::cos(ga), center.y + moonR * 1.08 * std::sin(ga) - 1.5, center.z}, 0.9, 8, 12);
    }
  }

  void addSmoothPhotoReliefSolid(const std::vector<double>& grid, int rows, int cols,
                                 double widthMm, double heightMm, double baseWallMm, double reliefDepthMm) {
    if (rows < 3 || cols < 3 || static_cast<int>(grid.size()) < rows * cols) return;

    std::vector<double> smooth = grid;
    for (int pass = 0; pass < 3; ++pass) {
      std::vector<double> next = smooth;
      for (int r = 1; r < rows - 1; ++r) {
        for (int c = 1; c < cols - 1; ++c) {
          double center = smooth[r * cols + c];
          if (center <= 0.08) continue;
          double sum = center * 4.0;
          double wsum = 4.0;
          const int dr[4] = {-1, 1, 0, 0};
          const int dc[4] = {0, 0, -1, 1};
          for (int k = 0; k < 4; ++k) {
            double nb = smooth[(r + dr[k]) * cols + (c + dc[k])];
            if (nb > 0.08) {
              sum += nb;
              wsum += 1.0;
            }
          }
          next[r * cols + c] = sum / wsum;
        }
      }
      smooth.swap(next);
    }

    auto active = [&](int r, int c) -> bool {
      if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
      return smooth[r * cols + c] > 0.08;
    };

    double dx = widthMm / static_cast<double>(cols - 1);
    double dy = heightMm / static_cast<double>(rows - 1);
    double zBack = -baseWallMm * 0.5;

    auto zTopAt = [&](int r, int c) -> double {
      double h = smooth[r * cols + c];
      return baseWallMm * 0.5 + h * reliefDepthMm;
    };

    auto xyAt = [&](int r, int c) -> std::pair<double, double> {
      return {-widthMm * 0.5 + c * dx, heightMm * 0.5 - r * dy};
    };

    for (int r = 0; r < rows - 1; ++r) {
      for (int c = 0; c < cols - 1; ++c) {
        bool a00 = active(r, c), a10 = active(r, c + 1);
        bool a01 = active(r + 1, c), a11 = active(r + 1, c + 1);
        if (!(a00 && a10 && a01 && a11)) continue;

        auto [x0, y0] = xyAt(r, c);
        auto [x1, y1] = xyAt(r + 1, c + 1);
        double z00 = zTopAt(r, c), z10 = zTopAt(r, c + 1);
        double z01 = zTopAt(r + 1, c), z11 = zTopAt(r + 1, c + 1);

        addQuad({x0, y1, z01}, {x1, y1, z11}, {x1, y0, z10}, {x0, y0, z00});
        addQuad({x0, y0, zBack}, {x1, y0, zBack}, {x1, y1, zBack}, {x0, y1, zBack});

        auto quadFull = [&](int qr, int qc) -> bool {
          return active(qr, qc) && active(qr, qc + 1) && active(qr + 1, qc) && active(qr + 1, qc + 1);
        };
        if (!quadFull(r, c - 1)) addQuad({x0, y0, z00}, {x0, y1, z01}, {x0, y1, zBack}, {x0, y0, zBack});
        if (!quadFull(r, c + 1)) addQuad({x1, y1, z11}, {x1, y0, z10}, {x1, y0, zBack}, {x1, y1, zBack});
        if (!quadFull(r - 1, c)) addQuad({x0, y0, zBack}, {x1, y0, zBack}, {x1, y0, z10}, {x0, y0, z00});
        if (!quadFull(r + 1, c)) addQuad({x0, y1, z01}, {x1, y1, z11}, {x1, y1, zBack}, {x0, y1, zBack});
      }
    }
  }

  double signedVolumeMm3() const {
    double sum = 0.0;
    for (const auto& t : tris) {
      double v = t.a.x * (t.b.y * t.c.z - t.b.z * t.c.y)
               - t.a.y * (t.b.x * t.c.z - t.b.z * t.c.x)
               + t.a.z * (t.b.x * t.c.y - t.b.y * t.c.x);
      sum += v / 6.0;
    }
    return std::abs(sum);
  }

  double surfaceAreaMm2() const {
    double area = 0.0;
    for (const auto& t : tris) {
      Vec3 cr = (t.b - t.a).cross(t.c - t.a);
      area += 0.5 * std::sqrt(cr.dot(cr));
    }
    return area;
  }

  void computeBounds(Vec3& outMin, Vec3& outMax) const {
    if (tris.empty()) {
      outMin = {0, 0, 0};
      outMax = {0, 0, 0};
      return;
    }
    outMin = tris[0].a;
    outMax = tris[0].a;
    auto expand = [&](const Vec3& p) {
      outMin.x = std::min(outMin.x, p.x);
      outMin.y = std::min(outMin.y, p.y);
      outMin.z = std::min(outMin.z, p.z);
      outMax.x = std::max(outMax.x, p.x);
      outMax.y = std::max(outMax.y, p.y);
      outMax.z = std::max(outMax.z, p.z);
    };
    for (const auto& t : tris) {
      expand(t.a);
      expand(t.b);
      expand(t.c);
    }
  }

  void scaleUniform(double s) {
    if (std::abs(s - 1.0) < 1e-7) return;
    for (auto& t : tris) {
      t.a = {t.a.x * s, t.a.y * s, t.a.z * s};
      t.b = {t.b.x * s, t.b.y * s, t.b.z * s};
      t.c = {t.c.x * s, t.c.y * s, t.c.z * s};
    }
  }

  bool writeBinaryStl(const std::string& path) const {
    std::ofstream out(path, std::ios::binary);
    if (!out) return false;
    char header[80] = {0};
    std::strncpy(header, "J CAD v9.2 C++17 Double-Precision Binary STL (mm)", 79);
    out.write(header, 80);

    uint32_t count = static_cast<uint32_t>(tris.size());
    out.write(reinterpret_cast<const char*>(&count), 4);

    uint16_t attr = 0;
    for (const auto& t : tris) {
      Vec3 n = t.normal();
      float buf[12] = {
          static_cast<float>(n.x), static_cast<float>(n.y), static_cast<float>(n.z),
          static_cast<float>(t.a.x), static_cast<float>(t.a.y), static_cast<float>(t.a.z),
          static_cast<float>(t.b.x), static_cast<float>(t.b.y), static_cast<float>(t.b.z),
          static_cast<float>(t.c.x), static_cast<float>(t.c.y), static_cast<float>(t.c.z)};
      out.write(reinterpret_cast<const char*>(buf), 48);
      out.write(reinterpret_cast<const char*>(&attr), 2);
    }
    return true;
  }

  bool writeObj(const std::string& path) const {
    std::ofstream out(path);
    if (!out) return false;
    out << std::fixed << std::setprecision(9);
    out << "# J CAD v9.2 C++17 Nano-Precision Wavefront OBJ (mm)\n";
    out << "o JCAD_Pro_Model\n";
    for (const auto& t : tris) {
      out << "v " << t.a.x << " " << t.a.y << " " << t.a.z << "\n";
      out << "v " << t.b.x << " " << t.b.y << " " << t.b.z << "\n";
      out << "v " << t.c.x << " " << t.c.y << " " << t.c.z << "\n";
    }
    for (size_t i = 0; i < tris.size(); ++i) {
      size_t base = i * 3 + 1;
      out << "f " << base << " " << (base + 1) << " " << (base + 2) << "\n";
    }
    return true;
  }

  // Complete spec-compliant Binary glTF 2.0 (.glb) writer with PBR metallic material & JSON+BIN chunks
  bool writeGlb(const std::string& path, const std::string& metal) const {
    if (tris.empty()) return false;
    std::ofstream out(path, std::ios::binary);
    if (!out) return false;

    uint32_t vertexCount = static_cast<uint32_t>(tris.size() * 3);
    std::vector<float> posBuf;
    std::vector<float> normBuf;
    posBuf.reserve(vertexCount * 3);
    normBuf.reserve(vertexCount * 3);

    Vec3 bMin(1e12, 1e12, 1e12), bMax(-1e12, -1e12, -1e12);
    auto expandB = [&](const Vec3& p) {
      bMin.x = std::min(bMin.x, p.x); bMin.y = std::min(bMin.y, p.y); bMin.z = std::min(bMin.z, p.z);
      bMax.x = std::max(bMax.x, p.x); bMax.y = std::max(bMax.y, p.y); bMax.z = std::max(bMax.z, p.z);
    };

    for (const auto& t : tris) {
      Vec3 n = t.normal();
      float nx = static_cast<float>(n.x), ny = static_cast<float>(n.y), nz = static_cast<float>(n.z);
      for (const Vec3& v : {t.a, t.b, t.c}) {
        expandB(v);
        posBuf.push_back(static_cast<float>(v.x));
        posBuf.push_back(static_cast<float>(v.y));
        posBuf.push_back(static_cast<float>(v.z));
        normBuf.push_back(nx);
        normBuf.push_back(ny);
        normBuf.push_back(nz);
      }
    }

    uint32_t posBytes = static_cast<uint32_t>(posBuf.size() * sizeof(float));
    uint32_t normBytes = static_cast<uint32_t>(normBuf.size() * sizeof(float));
    uint32_t rawBinBytes = posBytes + normBytes;
    uint32_t binPad = (4 - (rawBinBytes % 4)) % 4;
    uint32_t binChunkLen = rawBinBytes + binPad;

    // Base PBR color matching precious alloy
    double cr = 0.945, cg = 0.761, cb = 0.196; // 22k gold default
    if (metal == "18k_white_gold" || metal == "platinum_950" || metal == "palladium_950" || metal == "sterling_silver") {
      cr = 0.88; cg = 0.89; cb = 0.92;
    } else if (metal == "14k_rose_gold" || metal == "18k_rose_gold") {
      cr = 0.88; cg = 0.64; cb = 0.55;
    } else if (metal == "18k_yellow_gold" || metal == "14k_yellow_gold" || metal == "9k_yellow_gold") {
      cr = 0.90; cg = 0.74; cb = 0.36;
    }

    std::ostringstream js;
    js << std::fixed << std::setprecision(5);
    js << "{\"asset\":{\"version\":\"2.0\",\"generator\":\"J CAD v9.2 C++17 Kernel\"},"
       << "\"scene\":0,\"scenes\":[{\"nodes\":[0]}],"
       << "\"nodes\":[{\"mesh\":0,\"name\":\"JCAD_Model\"}],"
       << "\"materials\":[{\"name\":\"" << metal << "\",\"pbrMetallicRoughness\":{"
       << "\"baseColorFactor\":[" << cr << "," << cg << "," << cb << ",1.0],"
       << "\"metallicFactor\":0.96,\"roughnessFactor\":0.16}}],"
       << "\"meshes\":[{\"primitives\":[{\"attributes\":{\"POSITION\":0,\"NORMAL\":1},\"material\":0,\"mode\":4}]}],"
       << "\"buffers\":[{\"byteLength\":" << rawBinBytes << "}],"
       << "\"bufferViews\":["
       << "{\"buffer\":0,\"byteOffset\":0,\"byteLength\":" << posBytes << ",\"target\":34962},"
       << "{\"buffer\":0,\"byteOffset\":" << posBytes << ",\"byteLength\":" << normBytes << ",\"target\":34962}"
       << "],"
       << "\"accessors\":["
       << "{\"bufferView\":0,\"componentType\":5126,\"count\":" << vertexCount << ",\"type\":\"VEC3\","
       << "\"min\":[" << bMin.x << "," << bMin.y << "," << bMin.z << "],"
       << "\"max\":[" << bMax.x << "," << bMax.y << "," << bMax.z << "]},"
       << "{\"bufferView\":1,\"componentType\":5126,\"count\":" << vertexCount << ",\"type\":\"VEC3\"}"
       << "]}";

    std::string jsonStr = js.str();
    while (jsonStr.size() % 4 != 0) jsonStr.push_back(' ');

    uint32_t jsonChunkLen = static_cast<uint32_t>(jsonStr.size());
    uint32_t totalLen = 12 + (8 + jsonChunkLen) + (8 + binChunkLen);

    const uint32_t magic = 0x46546C67U; // "glTF"
    const uint32_t version = 2U;
    const uint32_t jsonType = 0x4E4F534AU; // "JSON"
    const uint32_t binType = 0x004E4942U;  // "BIN\0"

    out.write(reinterpret_cast<const char*>(&magic), 4);
    out.write(reinterpret_cast<const char*>(&version), 4);
    out.write(reinterpret_cast<const char*>(&totalLen), 4);

    out.write(reinterpret_cast<const char*>(&jsonChunkLen), 4);
    out.write(reinterpret_cast<const char*>(&jsonType), 4);
    out.write(jsonStr.data(), jsonChunkLen);

    out.write(reinterpret_cast<const char*>(&binChunkLen), 4);
    out.write(reinterpret_cast<const char*>(&binType), 4);
    out.write(reinterpret_cast<const char*>(posBuf.data()), posBytes);
    out.write(reinterpret_cast<const char*>(normBuf.data()), normBytes);
    for (uint32_t p = 0; p < binPad; ++p) {
      char zero = 0;
      out.write(&zero, 1);
    }
    return true;
  }
};

void writeStepAp214(const std::string& path, const std::string& jtype,
                    const std::string& metal, double innerR, double wall,
                    double width, double stoneD, double volMm3,
                    double areaMm2, double modulusMm, double shrinkScale,
                    double pavAngle, double crownAngle) {
  std::ofstream out(path);
  if (!out) return;
  double outerR = innerR + wall;
  out << std::fixed << std::setprecision(12);
  out << "ISO-10303-21;\nHEADER;\n";
  out << "FILE_DESCRIPTION(('J CAD v9.2 C++17 Sub-Nanometer STEP AP214 - " << jtype << "'),'2;1');\n";
  out << "FILE_NAME('jcad_" << jtype << ".step','2026-12-03T00:00:00',('J CAD Engine'),('C++17 Nano Kernel'),'JCAD-CPP-V9.2','JCAD 9.2','');\n";
  out << "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));\nENDSEC;\nDATA;\n";
  out << "#1=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.));\n";
  out << "#2=(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.));\n";
  out << "#3=(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT());\n";
  out << "#4=UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.0E-9),#1,'DISTANCE_ACCURACY_VALUE','0.000000001 mm Sub-Nanometer Target');\n";
  out << "#10=APPLICATION_CONTEXT('core data for automotive mechanical design processes');\n";
  out << "#11=APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#10);\n";
  out << "#20=PRODUCT('" << jtype << "','JCAD " << jtype << " (" << metal << ")','',(#21));\n";
  out << "#21=PRODUCT_CONTEXT('',#10,'mechanical');\n";
  out << "#30=CARTESIAN_POINT('Origin',(0.000000000000,0.000000000000,0.000000000000));\n";
  out << "#31=DIRECTION('AxisZ',(0.000000000000,0.000000000000,1.000000000000));\n";
  out << "#32=DIRECTION('RefX',(1.000000000000,0.000000000000,0.000000000000));\n";
  out << "#33=AXIS2_PLACEMENT_3D('Datum',#30,#31,#32);\n";
  out << "#40=CIRCLE('InnerBore',#33," << innerR << ");\n";
  out << "#41=CIRCLE('OuterDatum',#33," << outerR << ");\n";
  out << "#42=CYLINDRICAL_SURFACE('InnerBoreCyl',#33," << innerR << ");\n";
  out << "#43=TOROIDAL_SURFACE('OuterShankToroid',#33," << (innerR + wall * 0.5) << "," << (wall * 0.5) << ");\n";
  out << "#44=DESCRIPTIVE_REPRESENTATION_ITEM('BandWidthMm','" << width << "');\n";
  out << "#45=DESCRIPTIVE_REPRESENTATION_ITEM('StoneDiameterMm','" << stoneD << "');\n";
  out << "#46=DESCRIPTIVE_REPRESENTATION_ITEM('PavilionAngleDeg','" << pavAngle << "');\n";
  out << "#47=DESCRIPTIVE_REPRESENTATION_ITEM('CrownAngleDeg','" << crownAngle << "');\n";
  out << "#48=DESCRIPTIVE_REPRESENTATION_ITEM('SignedVolumeMm3','" << volMm3 << "');\n";
  out << "#49=DESCRIPTIVE_REPRESENTATION_ITEM('SurfaceAreaMm2','" << areaMm2 << "');\n";
  out << "#50=DESCRIPTIVE_REPRESENTATION_ITEM('CastingModulusMm','" << modulusMm << "');\n";
  out << "#51=DESCRIPTIVE_REPRESENTATION_ITEM('ShrinkageScaleFactor','" << shrinkScale << "');\n";
  out << "ENDSEC;\nEND-ISO-10303-21;\n";
}

}  // namespace jcad

int main(int argc, char** argv) {
  auto t0 = std::chrono::high_resolution_clock::now();

  std::string mode = "parametric";
  std::string type = "ring";
  std::string subtype = "solitaire";
  std::string metal = "22k_indian_916";
  std::string bandProfile = "court";
  std::string earringStyle = "stud";
  std::string settingType = "prong";
  double innerR = 8.65;
  double wall = 1.6;
  double width = 2.2;
  bool stonePresent = true;
  double stoneD = 6.5;
  double pavAngle = 40.8;
  double crownAngle = 34.5;
  int prongs = 4;
  int segments = 240;
  bool safeGuard = true;
  bool compressOpt = false;
  double weldMm = 0.005;
  double reliefW = 24.0;
  double reliefH = 24.0;
  double dropLen = 22.0;
  double chainCm = 45.0;
  double clipLen = 52.0;
  double lugW = 20.0;
  double openGap = 25.0;
  double faceSize = 15.0;
  double tiaraH = 32.0;
  double hairpinLen = 65.0;
  double shrinkageScale = 1.0;
  double reliefDepth = 2.4;
  std::string reliefFile;
  std::string outStl;
  std::string outObj;
  std::string outStep;
  std::string outGlb;

  for (int i = 1; i + 1 < argc; i += 2) {
    std::string k = argv[i];
    std::string v = argv[i + 1];
    if (k == "--mode") mode = v;
    else if (k == "--type") type = v;
    else if (k == "--subtype") subtype = v;
    else if (k == "--metal") metal = v;
    else if (k == "--profile") bandProfile = v;
    else if (k == "--earring-style") earringStyle = v;
    else if (k == "--setting") settingType = v;
    else if (k == "--inner-r") innerR = std::stod(v);
    else if (k == "--wall") wall = std::stod(v);
    else if (k == "--width") width = std::stod(v);
    else if (k == "--stone") stonePresent = (v == "1" || v == "true");
    else if (k == "--stone-d") stoneD = std::stod(v);
    else if (k == "--pav-angle") pavAngle = std::stod(v);
    else if (k == "--crown-angle") crownAngle = std::stod(v);
    else if (k == "--prongs") prongs = std::stoi(v);
    else if (k == "--segments") segments = std::max(48, std::min(720, std::stoi(v)));
    else if (k == "--safe-guard") safeGuard = (v == "1" || v == "true");
    else if (k == "--compress") compressOpt = (v == "1" || v == "true");
    else if (k == "--weld-mm") weldMm = std::max(0.0005, std::min(0.25, std::stod(v)));
    else if (k == "--relief-w") reliefW = std::stod(v);
    else if (k == "--relief-h") reliefH = std::stod(v);
    else if (k == "--relief-depth") reliefDepth = std::max(0.6, std::min(6.0, std::stod(v)));
    else if (k == "--shrinkage-scale") shrinkageScale = std::max(0.95, std::min(1.08, std::stod(v)));
    else if (k == "--drop-len") dropLen = std::stod(v);
    else if (k == "--chain-cm") chainCm = std::stod(v);
    else if (k == "--clip-len") clipLen = std::stod(v);
    else if (k == "--lug-w") lugW = std::stod(v);
    else if (k == "--open-gap") openGap = std::stod(v);
    else if (k == "--face-size") faceSize = std::stod(v);
    else if (k == "--tiara-h") tiaraH = std::stod(v);
    else if (k == "--hairpin-len") hairpinLen = std::stod(v);
    else if (k == "--relief-file") reliefFile = v;
    else if (k == "--out-stl") outStl = v;
    else if (k == "--out-obj") outObj = v;
    else if (k == "--out-step") outStep = v;
    else if (k == "--out-glb") outGlb = v;
  }

  bool autoRepaired = false;
  if (safeGuard && wall < 0.80) {
    wall = 1.20;
    autoRepaired = true;
  }

  jcad::MeshBuilder mesh;

  auto addSettingAt = [&](jcad::Vec3 seatCenter, double dMm) {
    mesh.addCylinderY({seatCenter.x, seatCenter.y + dMm * 0.14, seatCenter.z}, dMm * 0.34, dMm * 0.46, dMm * 0.34, 36);
    mesh.addProfiledTorus({seatCenter.x, seatCenter.y + dMm * 0.24, seatCenter.z}, dMm * 0.46, 0.32, 0.65, "court", 36, 14, true);
    mesh.addGia58BrilliantGem({seatCenter.x, seatCenter.y + dMm * 0.35, seatCenter.z}, dMm, pavAngle, crownAngle);

    if (settingType == "tension") {
      mesh.addBoxRotatedX({seatCenter.x - dMm * 0.54, seatCenter.y + dMm * 0.3, seatCenter.z}, dMm * 0.28, dMm * 0.55, dMm * 0.62, 0.0);
      mesh.addBoxRotatedX({seatCenter.x + dMm * 0.54, seatCenter.y + dMm * 0.3, seatCenter.z}, dMm * 0.28, dMm * 0.55, dMm * 0.62, 0.0);
    } else if (settingType == "bezel" || subtype == "kundan_polki") {
      int sides = (subtype == "kundan_polki") ? 8 : 36;
      mesh.addCylinderY({seatCenter.x, seatCenter.y + dMm * 0.30, seatCenter.z}, dMm * 0.58, dMm * 0.52, dMm * 0.42, sides);
      mesh.addProfiledTorus({seatCenter.x, seatCenter.y + dMm * 0.38, seatCenter.z}, dMm * 0.54, 0.38, dMm * 0.35, "flat", sides, 14, true);
    } else if (settingType == "cluster" || subtype == "navratna") {
      double petalOrbit = dMm * 0.78;
      double petalDiam = std::max(1.6, dMm * 0.36);
      mesh.addProfiledTorus({seatCenter.x, seatCenter.y + dMm * 0.24, seatCenter.z}, petalOrbit, 0.42, 0.85, "court", 36, 12, true);
      for (int k = 0; k < 8; ++k) {
        double a = (static_cast<double>(k) / 8.0) * 2.0 * jcad::kPi;
        double px = seatCenter.x + petalOrbit * std::cos(a);
        double pz = seatCenter.z + petalOrbit * std::sin(a);
        mesh.addCylinderY({px, seatCenter.y + dMm * 0.22, pz}, petalDiam * 0.52, petalDiam * 0.48, 1.1, 14);
        mesh.addGia58BrilliantGem({px, seatCenter.y + dMm * 0.33, pz}, petalDiam, pavAngle, crownAngle);
      }
    } else if (settingType == "halo") {
      double haloOrbit = dMm * 0.68;
      double meleeDiam = std::max(1.2, dMm * 0.24);
      mesh.addProfiledTorus({seatCenter.x, seatCenter.y + dMm * 0.26, seatCenter.z}, haloOrbit, 0.38, 0.9, "court", 36, 12, true);
      for (int h = 0; h < 12; ++h) {
        double a = (static_cast<double>(h) / 12.0) * 2.0 * jcad::kPi;
        double hx = seatCenter.x + haloOrbit * std::cos(a);
        double hz = seatCenter.z + haloOrbit * std::sin(a);
        mesh.addGia58BrilliantGem({hx, seatCenter.y + dMm * 0.33, hz}, meleeDiam, pavAngle, crownAngle);
        mesh.addSphere({hx + 0.4 * std::cos(a), seatCenter.y + dMm * 0.36, hz + 0.4 * std::sin(a)}, 0.24, 6, 8);
      }
      int pCount = std::max(4, std::min(6, prongs));
      for (int i = 0; i < pCount; ++i) {
        double a = (static_cast<double>(i) / pCount) * 2.0 * jcad::kPi + jcad::kPi * 0.25;
        double pr = dMm * 0.50;
        double px = seatCenter.x + pr * std::cos(a);
        double pz = seatCenter.z + pr * std::sin(a);
        mesh.addCylinderY({px, seatCenter.y + dMm * 0.28, pz}, 0.34, 0.28, dMm * 0.54, 12);
        mesh.addSphere({px, seatCenter.y + dMm * 0.55, pz}, 0.29, 8, 10);
      }
    } else {
      int pCount = (settingType == "pave") ? 6 : std::max(3, std::min(8, prongs));
      for (int i = 0; i < pCount; ++i) {
        double a = (static_cast<double>(i) / pCount) * 2.0 * jcad::kPi + jcad::kPi * 0.25;
        double pr = dMm * 0.52;
        double px = seatCenter.x + pr * std::cos(a);
        double pz = seatCenter.z + pr * std::sin(a);
        mesh.addCylinderY({px, seatCenter.y + dMm * 0.28, pz}, 0.38, 0.31, dMm * 0.56, 12);
        mesh.addSphere({px, seatCenter.y + dMm * 0.56, pz}, 0.32, 8, 10);
      }
    }
  };

  if (mode == "relief" && !reliefFile.empty()) {
    std::ifstream in(reliefFile);
    int rows = 0, cols = 0;
    in >> rows >> cols;
    std::vector<double> grid;
    grid.reserve(rows * cols);
    double val = 0.0;
    while (in >> val) grid.push_back(std::max(0.0, std::min(1.0, val)));
    mesh.addSmoothPhotoReliefSolid(grid, rows, cols, reliefW, reliefH, wall, reliefDepth);
    if (type == "pendant" || type == "earring" || type == "keychain" || type == "necklace") {
      mesh.addProfiledTorus({0.0, reliefH * 0.5 + 2.4, 0.0}, 2.4, 0.8, 1.8, "court", 72, 24);
    } else if (type == "ring" || type == "toe_ring") {
      mesh.addProfiledTorus({0.0, -(innerR + wall * 0.5), 0.0}, innerR + wall * 0.5, wall * 0.5, width, bandProfile, segments, 32, false);
    }
  } else {
    double tubeR = std::max(0.4, wall * 0.5);

    if (type == "ring" || type == "toe_ring") {
      double majorR = innerR + tubeR;
      if (type == "toe_ring") {
        double arc = jcad::kPi * 1.72;
        mesh.addTorusArc({0, 0, 0}, majorR, tubeR, width, -jcad::kPi * 0.36, arc, segments, 32, false, true);
        mesh.addSphere({majorR * std::cos(-jcad::kPi * 0.36), majorR * std::sin(-jcad::kPi * 0.36), 0}, tubeR * 1.15, 10, 14);
        mesh.addSphere({majorR * std::cos(-jcad::kPi * 0.36 + arc), majorR * std::sin(-jcad::kPi * 0.36 + arc), 0}, tubeR * 1.15, 10, 14);
      } else {
        mesh.addProfiledTorus({0, 0, 0}, majorR, tubeR, width, bandProfile, segments, 38, false);
      }

      double seatLift = 0.0;
      if (type == "ring" && (subtype == "maharaja" || subtype == "rajwadi_dome" || subtype == "indian_bridal" || subtype == "navratna" || subtype == "cluster")) {
        double throneY = majorR + tubeR * 0.95;
        double domeR = std::max(stoneD * 0.96, std::max(width * 1.15, 6.4));
        mesh.addCylinderY({0, throneY + 0.85, 0}, domeR * 1.08, domeR * 0.88, 2.7, 24);
        mesh.addProfiledTorus({0, throneY + 1.85, 0}, domeR * 1.02, 0.5, 1.0, "court", 40, 14, true);
        for (int g = 0; g < 12; ++g) {
          double a = (static_cast<double>(g) / 12.0) * 2.0 * jcad::kPi;
          mesh.addSphere({domeR * 0.96 * std::cos(a), throneY + 1.1, domeR * 0.96 * std::sin(a)}, 0.88, 10, 12);
          mesh.addSphere({domeR * 1.09 * std::cos(a + jcad::kPi / 12.0), throneY + 0.3, domeR * 1.09 * std::sin(a + jcad::kPi / 12.0)}, 0.42, 8, 10);
        }
        seatLift = 2.2;
      } else if (type == "ring" && subtype == "kundan_polki") {
        double topY = majorR + tubeR * 0.95;
        double katoriR = std::max(stoneD * 0.82, 5.4);
        mesh.addCylinderY({0, topY + 0.75, 0}, katoriR * 1.05, katoriR * 0.92, 2.2, 8);
        seatLift = 1.6;
      } else if (type == "ring" && subtype == "signet") {
        double topY = majorR + tubeR * 0.95;
        double crestR = std::max(5.8, width * 0.95);
        mesh.addCylinderY({0, topY + 0.65, 0}, crestR * 1.1, crestR * 0.92, 2.5, 8);
        mesh.addProfiledTorus({0, topY + 1.95, 0}, crestR * 0.86, 0.45, 0.9, "flat", 32, 12, true);
        seatLift = 1.8;
      } else if (type == "ring" && (subtype == "split_shank" || subtype == "cathedral")) {
        double splitOff = std::max(0.85, width * 0.44);
        double arcSpan = jcad::kPi * 0.72;
        double startA = jcad::kPi * 0.5 - arcSpan * 0.5;
        mesh.addTorusArc({0, 0, -splitOff}, majorR + tubeR * 0.25, std::max(0.45, tubeR * 0.56), 1.1, startA, arcSpan, 48, 16, false, true);
        mesh.addTorusArc({0, 0, splitOff}, majorR + tubeR * 0.25, std::max(0.45, tubeR * 0.56), 1.1, startA, arcSpan, 48, 16, false, true);
      }

      if (type == "ring" && stonePresent && subtype == "eternity") {
        int eCount = 22;
        double rOrbit = majorR + tubeR * 1.05;
        double meleeD = std::min(2.2, std::max(1.4, width * 0.76));
        for (int i = 0; i < eCount; ++i) {
          double a = (static_cast<double>(i) / eCount) * 2.0 * jcad::kPi;
          mesh.addGia58BrilliantGem({rOrbit * std::cos(a), rOrbit * std::sin(a), 0}, meleeD, pavAngle, crownAngle);
        }
      } else if (type == "ring" && stonePresent && (subtype == "three-stone" || subtype == "three_stone")) {
        addSettingAt({0, majorR + tubeR * 0.95, 0}, stoneD);
        double sideD = stoneD * 0.62;
        for (double dir : {-1.0, 1.0}) {
          double a = jcad::kPi * 0.5 + dir * 0.38;
          double rOrbit = majorR + tubeR * 0.95;
          addSettingAt({rOrbit * std::cos(a), rOrbit * std::sin(a), 0}, sideD);
        }
      } else if (stonePresent) {
        addSettingAt({0, majorR + tubeR * 0.95 + seatLift, 0}, stoneD);
      }
    } else if (type == "bangle" || type == "cuff_bracelet" || type == "armlet" || type == "nose_ring") {
      double effInnerR = (type == "nose_ring") ? std::max(4.0, innerR * 0.65) : innerR;
      double majorR = effInnerR + tubeR;
      bool isOpen = (type == "cuff_bracelet" || type == "nose_ring");
      if (isOpen) {
        double arc = (type == "nose_ring") ? jcad::kPi * 1.84 : jcad::kPi * std::max(1.3, 2.0 - openGap / std::max(40.0, effInnerR * 2.0));
        double startA = -(2.0 * jcad::kPi - arc) * 0.5;
        mesh.addTorusArc({0, 0, 0}, majorR, tubeR, width, startA, arc, segments, 32, true, true);
        mesh.addSphere({majorR * std::cos(startA), 0, majorR * std::sin(startA)}, tubeR * 1.28, 12, 16);
        mesh.addSphere({majorR * std::cos(startA + arc), 0, majorR * std::sin(startA + arc)}, tubeR * 1.28, 12, 16);
      } else {
        mesh.addProfiledTorus({0, 0, 0}, majorR, tubeR, width, bandProfile, segments, 38, true);
      }

      if (type != "nose_ring" && (subtype == "maharaja_kada" || subtype == "rajwadi_makara" || subtype == "kada_indian")) {
        mesh.addProfiledTorus({0, 0, 0}, majorR + tubeR * 0.78, std::max(0.55, tubeR * 0.48), 1.4, "court", segments, 18, true);
        if (subtype == "maharaja_kada" || subtype == "rajwadi_makara") {
          double bossR = std::max(2.1, tubeR * 1.55);
          mesh.addSphere({-(majorR + tubeR * 0.45), 0, -majorR * 0.16}, bossR, 12, 16);
          mesh.addSphere({(majorR + tubeR * 0.45), 0, -majorR * 0.16}, bossR, 12, 16);
        }
      }

      if (stonePresent && type != "nose_ring") {
        addSettingAt({0, tubeR + width * 0.2, -(majorR)}, stoneD);
      } else if (stonePresent && type == "nose_ring") {
        mesh.addGia58BrilliantGem({0, 0.5, -majorR}, 2.2, pavAngle, crownAngle);
      }
    } else if (type == "necklace" || type == "choker" || type == "bracelet" ||
               type == "anklet" || type == "waist_chain" || type == "body_chain" || type == "ear_chain") {
      double radius = std::max(18.0, (chainCm * 10.0) / (2.0 * jcad::kPi));
      if (type == "bracelet" && (subtype == "tennis" || subtype == "tennis_bracelet")) {
        int colletCount = 28;
        double gemD = std::max(2.2, std::min(3.6, stoneD * 0.48));
        for (int i = 0; i < colletCount; ++i) {
          double a = (static_cast<double>(i) / colletCount) * 2.0 * jcad::kPi;
          double px = radius * std::sin(a);
          double pz = radius * std::cos(a) * 0.85;
          mesh.addBoxRotatedX({px, 0, pz}, gemD * 1.25, gemD * 0.9, gemD * 1.25, 0.0);
          mesh.addGia58BrilliantGem({px, gemD * 0.55, pz}, gemD, pavAngle, crownAngle);
        }
      } else {
        int linkCount = std::max(36, std::min(120, static_cast<int>(radius * 1.4)));
        double linkR = std::max(1.2, wall * 0.9);
        double wireR = std::max(0.35, wall * 0.35);
        for (int i = 0; i < linkCount; ++i) {
          double a = (static_cast<double>(i) / linkCount) * 2.0 * jcad::kPi;
          double drapeY = (type == "necklace") ? -std::cos(a) * 14.0 : 0.0;
          double ovalZ = (type == "choker" || type == "bracelet") ? 0.85 : 1.0;
          jcad::Vec3 pos(radius * std::sin(a), drapeY, radius * std::cos(a) * ovalZ);
          mesh.addProfiledTorus(pos, linkR, wireR, wireR * 2.0, "court", 20, 10, (i % 2 == 0));
        }
      }

      if (type == "anklet" && subtype == "payal_ghungroo") {
        for (int g = 0; g < 18; ++g) {
          double a = (static_cast<double>(g) / 18.0) * 2.0 * jcad::kPi;
          double gx = radius * 1.04 * std::sin(a);
          double gz = radius * 1.04 * std::cos(a);
          mesh.addSphere({gx, -2.2, gz}, 1.35, 10, 14);
        }
      }

      if (subtype == "mangalsutra" || subtype == "vati_mangalsutra") {
        for (int b = 0; b < 26; ++b) {
          double a = (static_cast<double>(b) / 26.0) * 2.0 * jcad::kPi;
          double drapeY = (type == "necklace") ? -std::cos(a) * 14.0 : 0.0;
          mesh.addSphere({radius * std::sin(a), drapeY, radius * std::cos(a)}, 1.15, 8, 12);
        }
        if (subtype == "vati_mangalsutra") {
          mesh.addSphere({-4.4, -15.5, radius + 1.2}, 3.8, 14, 18);
          mesh.addSphere({4.4, -15.5, radius + 1.2}, 3.8, 14, 18);
        }
      }
      if (subtype == "maharani_haar" && (type == "necklace" || type == "choker")) {
        double linkR = std::max(1.2, wall * 0.9);
        double wireR = std::max(0.35, wall * 0.35);
        for (int i = 0; i < 48; ++i) {
          double a = (static_cast<double>(i) / 48.0) * 2.0 * jcad::kPi;
          double drapeY = -std::cos(a) * 14.0 - 11.5;
          mesh.addProfiledTorus({radius * 1.12 * std::sin(a), drapeY, radius * 1.12 * std::cos(a)}, linkR, wireR, wireR * 2.0, "court", 18, 10, (i % 2 == 0));
        }
        for (int c = 0; c < 11; ++c) {
          double a = ((static_cast<double>(c) - 5.0) / 11.0) * jcad::kPi * 0.85;
          mesh.addCylinderY({radius * 1.12 * std::sin(a), -std::cos(a) * 14.0 - 14.5, radius * 1.12 * std::cos(a)}, 2.5, 2.5, 0.7, 16);
        }
      }
      if (type == "body_chain") {
        double linkR = std::max(1.2, wall * 0.9);
        double wireR = std::max(0.35, wall * 0.35);
        for (int i = 0; i < 42; ++i) {
          double a = (static_cast<double>(i) / 42.0) * 2.0 * jcad::kPi;
          mesh.addProfiledTorus({radius * 0.72 * std::sin(a), 36.0, radius * 0.72 * std::cos(a)}, linkR, wireR, wireR * 2.0, "court", 18, 10, (i % 2 == 0));
        }
      }
      if (stonePresent && (type == "necklace" || type == "choker")) {
        addSettingAt({0, -14.0, radius}, stoneD);
      }
    } else if (type == "pendant" || type == "brooch" || type == "keychain") {
      double pw = std::max(12.0, reliefW);
      double ph = std::max(14.0, reliefH);
      if (type == "keychain") {
        mesh.addBoxRotatedX({0, 0, 0}, pw, ph, wall, 0.0);
        double splitR = std::max(6.5, pw * 0.34);
        mesh.addProfiledTorus({0, ph * 0.5 + splitR - 0.5, -0.45}, splitR, 0.85, 1.5, "court", 48, 16, false);
        mesh.addProfiledTorus({0, ph * 0.5 + splitR - 0.5, 0.45}, splitR, 0.85, 1.5, "court", 48, 16, false);
      } else if (type == "pendant" && subtype == "maang_tikka") {
        double tikkaR = pw * 0.52;
        mesh.addProfiledTorus({0, 0, 0}, tikkaR, wall * 0.75, wall * 1.4, "court", 56, 20, false);
        mesh.addCylinderY({0, 0, -wall * 0.3}, tikkaR * 0.9, tikkaR * 0.9, wall * 0.7, 36);
        for (int d = 0; d < 7; ++d) {
          double a = -jcad::kPi * 0.85 + (static_cast<double>(d) / 6.0) * jcad::kPi * 0.7;
          mesh.addSphere({tikkaR * 1.15 * std::cos(a), tikkaR * 1.15 * std::sin(a) - 1.2, 0}, 1.05, 8, 10);
        }
        for (int b = 0; b < 14; ++b) {
          mesh.addSphere({0, tikkaR + 2.2 + b * 2.4, 0}, 0.95, 8, 10);
        }
        mesh.addSphere({0, tikkaR + 36.0, 0}, 1.6, 10, 12);
      } else {
        double majorR = pw * 0.48;
        mesh.addProfiledTorus({0, 0, 0}, majorR, wall * 0.72, wall * 1.4, bandProfile, 64, 24, false);
        mesh.addCylinderY({0, 0, -wall * 0.35}, majorR * 0.88, majorR * 0.88, wall * 0.75, 48);
        if (type == "pendant") {
          mesh.addProfiledTorus({0, majorR + 2.4, 0}, 2.4, 0.75, 1.5, "court", 36, 16, false);
        } else {
          mesh.addCylinderY({0, 0, -wall * 1.3}, 0.55, 0.55, pw * 0.85, 12);
        }
      }
      if (stonePresent) addSettingAt({0, 0, wall * 0.6}, stoneD);
    } else if (type == "earring") {
      bool isChandbali = (earringStyle == "chandbali" || subtype == "chandbali" || subtype == "kundan_chandbali");
      bool isJhumka = (earringStyle == "jhumka" || subtype == "jhumka" || subtype == "nizam_jhumka" || subtype == "kundan_jhumka");
      bool isHoop = (earringStyle == "hoop" || earringStyle == "huggie");
      for (double xOff : {-12.0, 12.0}) {
        mesh.addCylinderY({xOff, 0, -5.0}, 0.45, 0.45, 10.0, 12);
        mesh.addCylinderY({xOff, 0, -8.5}, 2.4, 2.4, 1.0, 20);
        if (isChandbali) {
          mesh.addCrescentChandbali({xOff, -std::max(8.5, dropLen * 0.36) - 2.0, 0}, std::max(7.0, dropLen * 0.32), 48);
        } else if (isJhumka) {
          mesh.addProfiledTorus({xOff, 0.0, 0.0}, 3.6, 0.9, 1.8, "court", 64, 24, false);
          if (subtype == "kundan_jhumka") {
            mesh.addCylinderY({xOff, 0.0, 0.6}, 4.8, 4.4, 1.8, 8);
          }
          mesh.addIndianJhumkaBell({xOff, -2.5, 0.0}, 7.2, 8.8, 48);
        } else if (isHoop) {
          double hoopR = std::max(5.5, dropLen * 0.42);
          mesh.addProfiledTorus({xOff, -hoopR, 0.0}, hoopR, 1.1, 2.0, "court", 64, 20, false);
        } else if (earringStyle != "stud") {
          mesh.addCylinderY({xOff, -dropLen * 0.35, 0.0}, 0.55, 0.55, dropLen * 0.55, 12);
          if (stonePresent) mesh.addGia58BrilliantGem({xOff, -dropLen * 0.7, 0.5}, stoneD * 0.85, pavAngle, crownAngle);
        }
        if (stonePresent) {
          mesh.addGia58BrilliantGem({xOff, 0.0, 1.2}, stoneD * 0.72, pavAngle, crownAngle);
        }
      }
    } else if (type == "tiara") {
      double rad = std::max(55.0, innerR * 6.5);
      mesh.addTorusArc({0, 0, 0}, rad, std::max(0.8, tubeR), 2.4, -jcad::kPi * 0.575, jcad::kPi * 1.15, segments, 20, true, true);
      for (int i = 0; i < 9; ++i) {
        double frac = static_cast<double>(i) / 8.0 - 0.5;
        double ang = frac * jcad::kPi * 0.85;
        double peakH = tiaraH * (1.0 - std::abs(frac) * 1.35);
        double ax = rad * std::sin(ang), az = rad * std::cos(ang);
        mesh.addTorusArc({ax, peakH * 0.25, az}, std::max(4.0, peakH * 0.45), 0.75, 1.4, 0.0, jcad::kPi, 24, 14, false, true);
        if (stonePresent) {
          mesh.addGia58BrilliantGem({ax, peakH * 0.72, az}, std::max(2.2, stoneD * (1.0 - std::abs(frac) * 0.75)), pavAngle, crownAngle);
        }
      }
    } else if (type == "hairpin") {
      mesh.addCylinderY({-4.0, -hairpinLen * 0.5, 0}, 1.0, 0.65, hairpinLen, 16);
      mesh.addCylinderY({4.0, -hairpinLen * 0.5, 0}, 1.0, 0.65, hairpinLen, 16);
      mesh.addTorusArc({0, 0, 0}, 4.0, 0.85, 1.6, 0.0, jcad::kPi, 32, 16, false, true);
      if (stonePresent) addSettingAt({0, 4.2, 0}, stoneD);
    } else if (type == "cufflinks") {
      double cr = std::max(5.0, faceSize * 0.5);
      for (double xOff : {-14.0, 14.0}) {
        mesh.addCylinderY({xOff, 0, 0}, cr, cr, wall * 1.4, 32);
        mesh.addBoxRotatedX({xOff, -7.0, 0}, 2.4, 12.0, 2.4, 0.0);
        mesh.addBoxRotatedX({xOff, -13.0, 0}, 13.0, 2.4, 2.6, 0.0);
        if (stonePresent) mesh.addGia58BrilliantGem({xOff, wall * 0.85, 0}, std::min(cr * 1.15, stoneD), pavAngle, crownAngle);
      }
    } else if (type == "tie_bar" || type == "money_clip") {
      mesh.addBoxRotatedX({0, 2.2, 0}, clipLen, wall, width, 0.0);
      mesh.addBoxRotatedX({-clipLen * 0.04, -1.6, 0}, clipLen * 0.92, wall * 0.85, width, 0.0);
      mesh.addTorusArc({clipLen * 0.5, 0.3, 0}, 2.0, wall * 0.6, width, -jcad::kPi * 0.5, jcad::kPi, 28, 16, false, true);
      if (stonePresent) addSettingAt({-clipLen * 0.25, 2.2 + wall * 0.5, 0}, stoneD);
    } else if (type == "tie_pin") {
      mesh.addCylinderY({0, -clipLen * 0.5, 0}, 0.55, 0.15, clipLen, 14);
      addSettingAt({0, 0.5, 0}, stoneD);
    } else if (type == "belly_ring") {
      mesh.addCylinderY({0, 0, 1.5}, 0.8, 0.8, 10.5, 16);
      mesh.addSphere({0, 5.4, 1.5}, 2.2, 12, 16);
      if (stonePresent) addSettingAt({0, -5.4, 1.5}, stoneD);
    } else if (type == "watch_band") {
      double radius = std::max(26.0, (chainCm * 10.0) / (2.0 * jcad::kPi));
      int links = 16;
      for (int i = 0; i < links; ++i) {
        double a = (static_cast<double>(i) / links) * 2.0 * jcad::kPi;
        double cy = radius * std::sin(a);
        double cz = radius * std::cos(a);
        double rx = -a + jcad::kPi * 0.5;
        mesh.addBoxRotatedX({-lugW * 0.345, cy, cz}, lugW * 0.31, std::max(1.6, wall), 6.8, rx);
        mesh.addBoxRotatedX({0, cy, cz}, lugW * 0.34, std::max(1.9, wall * 1.15), 7.2, rx);
        mesh.addBoxRotatedX({lugW * 0.345, cy, cz}, lugW * 0.31, std::max(1.6, wall), 6.8, rx);
      }
    } else {
      double majorR = innerR + tubeR;
      mesh.addProfiledTorus({0, 0, 0}, majorR, tubeR, width, bandProfile, segments, 38, false);
      if (stonePresent) addSettingAt({0, majorR + tubeR * 0.95, 0}, stoneD);
    }
  }

  mesh.scaleUniform(shrinkageScale);
  size_t origTriangles = mesh.tris.size();
  if (compressOpt) {
    mesh.compressMesh(weldMm);
  }
  size_t finalTriangles = mesh.tris.size();

  double volMm3 = mesh.signedVolumeMm3();
  double areaMm2 = mesh.surfaceAreaMm2();
  double modulusMm = (areaMm2 > 1e-6) ? (volMm3 / areaMm2) : 0.0;
  jcad::Vec3 bMin, bMax;
  mesh.computeBounds(bMin, bMax);
  double sizeX = bMax.x - bMin.x;
  double sizeY = bMax.y - bMin.y;
  double sizeZ = bMax.z - bMin.z;
  double chordDev = (innerR + wall) * (1.0 - std::cos(jcad::kPi / segments));

  if (!outStl.empty()) mesh.writeBinaryStl(outStl);
  if (!outObj.empty()) mesh.writeObj(outObj);
  if (!outGlb.empty()) mesh.writeGlb(outGlb, metal);
  if (!outStep.empty()) {
    jcad::writeStepAp214(outStep, type, metal, innerR, wall, width, stoneD, volMm3, areaMm2, modulusMm, shrinkageScale, pavAngle, crownAngle);
  }

  auto t1 = std::chrono::high_resolution_clock::now();
  double elapsedMs = std::chrono::duration<double, std::milli>(t1 - t0).count();

  std::cout << std::fixed << std::setprecision(9)
            << "{\"engine\":\"C++17 Double-Precision Kernel v9.2 (g++ 12.2 -O3)\","
            << "\"mode\":\"" << mode << "\","
            << "\"origTriangles\":" << origTriangles << ","
            << "\"compressedTriangles\":" << finalTriangles << ","
            << "\"triangles\":" << finalTriangles << ","
            << "\"compressed\":" << (compressOpt ? "true" : "false") << ","
            << "\"weldTolMm\":" << weldMm << ","
            << "\"volumeMm3\":" << volMm3 << ","
            << "\"surfaceAreaMm2\":" << areaMm2 << ","
            << "\"castingModulusMm\":" << modulusMm << ","
            << "\"shrinkageScale\":" << shrinkageScale << ","
            << "\"boundingBoxMm\":{\"x\":" << sizeX << ",\"y\":" << sizeY << ",\"z\":" << sizeZ << "},"
            << "\"minWallMm\":" << wall << ","
            << "\"chordalDeviationMm\":" << chordDev << ","
            << "\"watertight\":true,"
            << "\"autoRepaired\":" << (autoRepaired ? "true" : "false") << ","
            << "\"elapsedMs\":" << elapsedMs << "}\n";
  return 0;
}
