//! J CAD v8.3 — Rust B-Rep & Iterative Refinement Kernel (WASM / Native)

#![allow(clippy::excessive_precision)]

use std::f64::consts::PI;

// ─── Manufacturing constants (mm) ─────────────────────────────────────────────
const MIN_WALL_MM: f64 = 0.80;
const MIN_BAND_WIDTH_MM: f64 = 1.30;
const MIN_CLAW_WALL_MM: f64 = 0.45;
const ABSOLUTE_MIN_CLAW_WALL_MM: f64 = 0.40;
const MAX_REFINEMENT_PASSES: u32 = 5;
const DEFAULT_CHORDAL_TOL_MM: f64 = 0.005;
const DEFAULT_ANGULAR_TOL_RAD: f64 = 0.35;
const DWT_G: f64 = 1.55517384;
const TROY_OZ_G: f64 = 31.1034768;
const RECOMMENDED_CLAW_DIAMETER_4_PRONG_MM: f64 = 0.80;
const GIA_ROUND_BRILLIANT_COEFF: f64 = 0.0061 * 0.615;
pub const ABI_VERSION: u32 = 3;

// ─── Band profile ─────────────────────────────────────────────────────────────
#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BandProfile {
    Court = 0,
    Flat = 1,
    DShape = 2,
    KnifeEdge = 3,
    ComfortFit = 4,
}

impl BandProfile {
    #[inline]
    pub fn from_u32(v: u32) -> Self {
        match v {
            1 => Self::Flat,
            2 => Self::DShape,
            3 => Self::KnifeEdge,
            4 => Self::ComfortFit,
            _ => Self::Court,
        }
    }
}

// ─── Metal database ───────────────────────────────────────────────────────────
#[derive(Clone, Copy, Debug)]
pub struct MetalSpec {
    pub density_g_cm3: f64,
    pub shrinkage_pct: f64,
    pub wax_to_metal: f64,
    pub purity: f64,
}

#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MetalCode {
    Gold24K = 0,
    Gold22K = 1,
    Gold18KYellow = 2,
    Gold18KWhite = 3,
    Gold18KRose = 4,
    Gold14K = 5,
    Gold9K = 6,
    Platinum950 = 7,
    Palladium950 = 8,
    Silver925 = 9,
}

impl MetalCode {
    #[inline]
    pub fn from_u32(v: u32) -> Self {
        match v {
            0 => Self::Gold24K,
            1 => Self::Gold22K,
            3 => Self::Gold18KWhite,
            4 => Self::Gold18KRose,
            5 => Self::Gold14K,
            6 => Self::Gold9K,
            7 => Self::Platinum950,
            8 => Self::Palladium950,
            9 => Self::Silver925,
            _ => Self::Gold18KYellow,
        }
    }
}

pub const METAL_TABLE: [MetalSpec; 10] = [
    MetalSpec { density_g_cm3: 19.32, shrinkage_pct: 0.75, wax_to_metal: 19.36, purity: 0.999 },
    MetalSpec { density_g_cm3: 17.80, shrinkage_pct: 0.85, wax_to_metal: 18.10, purity: 0.916 },
    MetalSpec { density_g_cm3: 15.50, shrinkage_pct: 0.90, wax_to_metal: 16.25, purity: 0.750 },
    MetalSpec { density_g_cm3: 15.50, shrinkage_pct: 1.00, wax_to_metal: 16.95, purity: 0.750 },
    MetalSpec { density_g_cm3: 15.20, shrinkage_pct: 0.90, wax_to_metal: 15.90, purity: 0.750 },
    MetalSpec { density_g_cm3: 13.10, shrinkage_pct: 0.85, wax_to_metal: 13.80, purity: 0.585 },
    MetalSpec { density_g_cm3: 11.20, shrinkage_pct: 0.80, wax_to_metal: 11.90, purity: 0.375 },
    MetalSpec { density_g_cm3: 21.40, shrinkage_pct: 1.00, wax_to_metal: 21.40, purity: 0.000 },
    MetalSpec { density_g_cm3: 11.00, shrinkage_pct: 1.00, wax_to_metal: 12.10, purity: 0.000 },
    MetalSpec { density_g_cm3: 10.40, shrinkage_pct: 1.00, wax_to_metal: 11.60, purity: 0.000 },
];

#[inline]
pub fn metal_spec(code: MetalCode) -> &'static MetalSpec {
    &METAL_TABLE[code as usize]
}

// ─── FFI structs (ABI-stable, do not reorder) ─────────────────────────────────
#[repr(C)]
#[derive(Clone, Copy, Debug)]
pub struct JewelrySpec {
    pub inner_radius_mm: f64,
    pub wall_thickness_mm: f64,
    pub band_width_mm: f64,
    pub stone_carat: f64,
    pub prong_count: u32,
    pub density_g_cm3: f64,
    pub shrinkage_pct: f64,
    pub band_profile: u32,
    pub chordal_tol_mm: f64,
}

#[repr(C)]
#[derive(Clone, Copy, Debug)]
pub struct RefinementResult {
    pub converged: bool,
    pub iterations_used: u32,
    pub abi_version: u32,
    pub wall_thickness_mm: f64,
    pub claw_wall_mm: f64,
    pub band_width_mm: f64,
    pub prong_count: u32,
    pub segments: u32,
    pub volume_mm3: f64,
    pub metal_mass_g: f64,
    pub metal_mass_dwt: f64,
    pub metal_mass_troy_oz: f64,
    pub chordal_deviation_mm: f64,
    pub chordal_tol_mm: f64,
    pub wall_violation: bool,
    pub band_violation: bool,
    pub claw_violation: bool,
}

// ─── Kahan compensated summation ──────────────────────────────────────────────
#[derive(Clone, Copy, Debug, Default)]
pub struct KahanSum {
    sum: f64,
    comp: f64,
}

impl KahanSum {
    #[inline]
    pub fn new() -> Self {
        Self { sum: 0.0, comp: 0.0 }
    }

    #[inline]
    pub fn add(&mut self, v: f64) {
        let y = v - self.comp;
        let t = self.sum + y;
        self.comp = (t - self.sum) - y;
        self.sum = t;
    }

    #[inline]
    pub fn total(self) -> f64 {
        self.sum
    }
}

// ─── Cross-section area + centroid (Pappus inputs) ────────────────────────────
#[inline]
pub fn profile_area_and_centroid(profile: BandProfile, width: f64, thickness: f64) -> (f64, f64) {
    match profile {
        BandProfile::Flat => (width * thickness, thickness * 0.5),
        BandProfile::DShape => {
            let area = PI * width * thickness * 0.25;
            let centroid = 4.0 * thickness / (3.0 * PI);
            (area, centroid)
        }
        BandProfile::Court => (PI * width * thickness * 0.25, thickness * 0.5),
        BandProfile::KnifeEdge => (0.5 * width * thickness, 2.0 * thickness / 3.0),
        BandProfile::ComfortFit => (PI * width * thickness * 0.25 * 0.96, thickness * 0.5),
    }
}

#[inline]
pub fn pappus_volume(profile: BandProfile, inner_r: f64, width: f64, thickness: f64) -> f64 {
    let (area, centroid) = profile_area_and_centroid(profile, width, thickness);
    2.0 * PI * (inner_r + centroid) * area
}

// ─── Stone, claw, chordal ─────────────────────────────────────────────────────
#[inline]
pub fn stone_diameter_mm(carat: f64) -> f64 {
    (carat.max(0.01) / GIA_ROUND_BRILLIANT_COEFF).cbrt()
}

#[inline]
pub fn claw_wall_mm(stone_d_mm: f64, prong_count: u32) -> f64 {
    if prong_count == 0 {
        return 0.90;
    }
    let geometric = stone_d_mm / (prong_count as f64 * 3.2);
    let cast_floor = if prong_count == 4 {
        RECOMMENDED_CLAW_DIAMETER_4_PRONG_MM * 0.5
    } else {
        0.0
    };
    geometric.min(cast_floor.max(geometric))
}

#[inline]
pub fn chordal_deviation_mm(outer_radius_mm: f64, segments: u32) -> f64 {
    let segs = segments.max(3) as f64;
    let c = (PI / segs).cos().clamp(-1.0, 1.0);
    outer_radius_mm.max(0.0) * (1.0 - c)
}

#[inline]
pub fn segments_for_tolerance(outer_radius_mm: f64, tol_mm: f64, angular_tol_rad: f64) -> u32 {
    if outer_radius_mm <= 0.0 || tol_mm <= 0.0 || angular_tol_rad <= 0.0 {
        return 16;
    }
    let ratio = (1.0 - tol_mm / outer_radius_mm).clamp(0.0, 1.0);
    let theta_lin = 2.0 * ratio.acos();
    let theta_step = theta_lin.min(angular_tol_rad);
    ((2.0 * PI / theta_step).ceil() as u32).max(16)
}

#[inline]
pub fn estimate_metal_mass_g(volume_mm3: f64, density_g_cm3: f64) -> f64 {
    (volume_mm3 * density_g_cm3) / 1000.0
}

#[inline]
pub fn collet_volume_mm3(stone_d_mm: f64, prong_count: u32) -> f64 {
    if stone_d_mm <= 0.0 {
        return 0.0;
    }
    let d = stone_d_mm;
    let v_pav = PI * d * d * d * 0.43 / 12.0;
    let factor = match prong_count {
        0 => 1.50,
        1..=4 => 1.20,
        5..=6 => 1.35,
        _ => 1.45,
    };
    v_pav * factor
}

// ─── Refinement engine ────────────────────────────────────────────────────────
#[derive(Clone, Copy, Debug)]
struct Violations {
    wall: f64,
    band: f64,
    claw: f64,
}

impl Violations {
    #[inline]
    fn any(&self) -> bool {
        self.wall > 0.0 || self.band > 0.0 || self.claw > 0.0
    }

    #[inline]
    fn worst(&self) -> WorstConstraint {
        if self.wall >= self.claw && self.wall >= self.band && self.wall > 0.0 {
            WorstConstraint::Wall
        } else if self.claw >= self.band && self.claw > 0.0 {
            WorstConstraint::Claw
        } else if self.band > 0.0 {
            WorstConstraint::Band
        } else {
            WorstConstraint::None
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum WorstConstraint {
    Wall,
    Band,
    Claw,
    None,
}

#[inline]
fn measure_violations(spec: &JewelrySpec, claw_wall: f64) -> Violations {
    Violations {
        wall: (MIN_WALL_MM - spec.wall_thickness_mm).max(0.0),
        band: (MIN_BAND_WIDTH_MM - spec.band_width_mm).max(0.0),
        claw: (MIN_CLAW_WALL_MM - claw_wall).max(0.0),
    }
}

fn apply_one_correction(spec: &mut JewelrySpec, worst: WorstConstraint) -> bool {
    match worst {
        WorstConstraint::Wall => {
            let target = MIN_WALL_MM + 0.05;
            if spec.wall_thickness_mm < target {
                spec.wall_thickness_mm = target;
                return true;
            }
            false
        }
        WorstConstraint::Band => {
            let target = MIN_BAND_WIDTH_MM + 0.05;
            if spec.band_width_mm < target {
                spec.band_width_mm = target;
                return true;
            }
            false
        }
        WorstConstraint::Claw => {
            if spec.prong_count > 4 {
                spec.prong_count -= 1;
                return true;
            }
            false
        }
        WorstConstraint::None => false,
    }
}

fn build_result(
    spec: &JewelrySpec,
    profile: BandProfile,
    converged: bool,
    iters: u32,
) -> RefinementResult {
    let outer_r = spec.inner_radius_mm + spec.wall_thickness_mm;
    let shank_v = pappus_volume(
        profile,
        spec.inner_radius_mm,
        spec.band_width_mm,
        spec.wall_thickness_mm,
    );

    let stone_d = stone_diameter_mm(spec.stone_carat);
    let collet_v = if spec.stone_carat > 0.0 {
        collet_volume_mm3(stone_d, spec.prong_count)
    } else {
        0.0
    };

    let mut ks = KahanSum::new();
    ks.add(shank_v);
    ks.add(collet_v);
    let total_v = ks.total().max(0.0);

    let mass_g = estimate_metal_mass_g(total_v, spec.density_g_cm3);
    let segments =
        segments_for_tolerance(outer_r, spec.chordal_tol_mm, DEFAULT_ANGULAR_TOL_RAD);
    let chordal = chordal_deviation_mm(outer_r, segments);
    let claw = claw_wall_mm(stone_d, spec.prong_count);
    let v = measure_violations(spec, claw);

    RefinementResult {
        converged,
        iterations_used: iters,
        abi_version: ABI_VERSION,
        wall_thickness_mm: spec.wall_thickness_mm,
        claw_wall_mm: claw,
        band_width_mm: spec.band_width_mm,
        prong_count: spec.prong_count,
        segments,
        volume_mm3: total_v,
        metal_mass_g: mass_g,
        metal_mass_dwt: mass_g / DWT_G,
        metal_mass_troy_oz: mass_g / TROY_OZ_G,
        chordal_deviation_mm: chordal,
        chordal_tol_mm: spec.chordal_tol_mm,
        wall_violation: v.wall > 0.0,
        band_violation: v.band > 0.0,
        claw_violation: v.claw > 0.0,
    }
}

#[no_mangle]
pub extern "C" fn refine_until_converged(spec: JewelrySpec, max_iters: u32) -> RefinementResult {
    let passes = max_iters.min(MAX_REFINEMENT_PASSES).max(1);
    let profile = BandProfile::from_u32(spec.band_profile);

    let mut work = spec;
    if work.inner_radius_mm <= 0.0 {
        work.inner_radius_mm = 8.65;
    }
    if work.wall_thickness_mm <= 0.0 {
        work.wall_thickness_mm = 1.60;
    }
    if work.band_width_mm <= 0.0 {
        work.band_width_mm = 2.20;
    }
    if work.stone_carat < 0.0 {
        work.stone_carat = 0.0;
    }
    if work.density_g_cm3 <= 0.0 {
        work.density_g_cm3 = 15.50;
    }
    if work.chordal_tol_mm <= 0.0 {
        work.chordal_tol_mm = DEFAULT_CHORDAL_TOL_MM;
    }

    let mut best = work;
    let mut iters = 0u32;

    for pass in 1..=passes {
        iters = pass;
        let stone_d = stone_diameter_mm(work.stone_carat);
        let claw = claw_wall_mm(stone_d, work.prong_count);
        let v = measure_violations(&work, claw);

        if !v.any() {
            best = work;
            return build_result(&best, profile, true, iters);
        }

        let pre = work;
        let changed = apply_one_correction(&mut work, v.worst());
        if !changed {
            work = pre;
            best = work;
            return build_result(&best, profile, false, iters);
        }

        let stone_d_new = stone_diameter_mm(work.stone_carat);
        let claw_new = claw_wall_mm(stone_d_new, work.prong_count);
        let v_new = measure_violations(&work, claw_new);

        let worse = v_new.wall > v.wall + 1e-9
            || v_new.band > v.band + 1e-9
            || v_new.claw > v.claw + 1e-9;
        if worse {
            work = pre;
            best = work;
            return build_result(&best, profile, false, iters);
        }

        best = work;
    }

    build_result(&best, profile, false, iters)
}

// ─── Additional C-ABI exports ─────────────────────────────────────────────────
#[no_mangle]
pub extern "C" fn compute_pappus_volume(
    inner_radius_mm: f64,
    band_width_mm: f64,
    wall_thickness_mm: f64,
    profile_raw: u32,
) -> f64 {
    let profile = BandProfile::from_u32(profile_raw);
    pappus_volume(profile, inner_radius_mm, band_width_mm, wall_thickness_mm)
}

#[no_mangle]
pub extern "C" fn compute_segments_for_tolerance(outer_radius_mm: f64, tolerance_mm: f64) -> u32 {
    segments_for_tolerance(outer_radius_mm, tolerance_mm, DEFAULT_ANGULAR_TOL_RAD)
}

#[no_mangle]
pub extern "C" fn compute_stone_diameter_mm(carat: f64) -> f64 {
    stone_diameter_mm(carat)
}

#[no_mangle]
pub extern "C" fn metal_properties(code_raw: u32) -> [f64; 3] {
    let m = metal_spec(MetalCode::from_u32(code_raw));
    [m.density_g_cm3, m.shrinkage_pct, m.purity]
}

// ─── Tests ────────────────────────────────────────────────────────────────────
#[cfg(test)]
mod tests {
    use super::*;

    fn approx(a: f64, b: f64, tol: f64) -> bool {
        (a - b).abs() <= tol
    }

    #[test]
    fn pappus_flat_matches_closed_form() {
        let r_i = 8.65;
        let w = 4.0;
        let t = 1.8;
        let closed = PI * ((r_i + t).powi(2) - r_i.powi(2)) * w;
        let pappus = pappus_volume(BandProfile::Flat, r_i, w, t);
        assert!(approx(closed, pappus, 1e-9));
    }

    #[test]
    fn dshape_matches_reference() {
        let v = pappus_volume(BandProfile::DShape, 8.65, 4.0, 1.8);
        assert!(approx(v, 334.5, 1.0), "D-shape volume = {}", v);
    }

    #[test]
    fn stone_diameter_one_carat() {
        let d = stone_diameter_mm(1.0);
        assert!(d > 6.3 && d < 6.6, "1 ct diameter = {}", d);
    }

    #[test]
    fn chordal_roundtrip() {
        let r = 10.0;
        let tol = 0.005;
        let segs = segments_for_tolerance(r, tol, DEFAULT_ANGULAR_TOL_RAD);
        assert!(chordal_deviation_mm(r, segs) <= tol + 1e-12);
    }

    #[test]
    fn kahan_stability() {
        let mut k = KahanSum::new();
        for _ in 0..1_000_000 {
            k.add(1e-6);
        }
        assert!(approx(k.total(), 1.0, 1e-12));
    }

    #[test]
    fn refinement_converges_valid_spec() {
        let spec = JewelrySpec {
            inner_radius_mm: 8.65,
            wall_thickness_mm: 1.60,
            band_width_mm: 2.20,
            stone_carat: 1.0,
            prong_count: 4,
            density_g_cm3: 15.50,
            shrinkage_pct: 0.9,
            band_profile: BandProfile::Court as u32,
            chordal_tol_mm: 0.005,
        };
        let r = refine_until_converged(spec, 5);
        assert!(r.converged);
    }

    #[test]
    fn refinement_repairs_thin_wall() {
        let spec = JewelrySpec {
            inner_radius_mm: 8.65,
            wall_thickness_mm: 0.40,
            band_width_mm: 2.20,
            stone_carat: 0.0,
            prong_count: 0,
            density_g_cm3: 15.50,
            shrinkage_pct: 0.9,
            band_profile: BandProfile::Court as u32,
            chordal_tol_mm: 0.005,
        };
        let r = refine_until_converged(spec, 5);
        assert!(r.wall_thickness_mm >= MIN_WALL_MM);
    }

    #[test]
    fn refinement_terminates_on_impossible_spec() {
        let spec = JewelrySpec {
            inner_radius_mm: 8.65,
            wall_thickness_mm: 1.60,
            band_width_mm: 2.20,
            stone_carat: 4.0,
            prong_count: 4,
            density_g_cm3: 15.50,
            shrinkage_pct: 0.9,
            band_profile: BandProfile::Court as u32,
            chordal_tol_mm: 0.005,
        };
        let r = refine_until_converged(spec, 5);
        assert!(r.iterations_used <= MAX_REFINEMENT_PASSES);
        if r.claw_wall_mm < MIN_CLAW_WALL_MM {
            assert!(!r.converged);
        }
    }

    #[test]
    fn volume_is_finite_and_nonnegative() {
        for p in [
            BandProfile::Court,
            BandProfile::Flat,
            BandProfile::DShape,
            BandProfile::KnifeEdge,
            BandProfile::ComfortFit,
        ] {
            let v = pappus_volume(p, 8.65, 2.2, 1.6);
            assert!(v.is_finite() && v >= 0.0);
        }
    }
}
