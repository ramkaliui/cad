// J CAD v9.2 — Rust B-Rep, Pappus Profile, Kahan Summation & Iterative Refinement Kernel (WASM / Native cadcore)

use std::f64::consts::PI;

pub const MIN_WALL_MM: f64 = 0.80;
pub const MIN_BAND_MM: f64 = 1.30;
pub const MIN_CLAW_MM: f64 = 0.45;
pub const MAX_PASSES: u32 = 5;
pub const DWT_G: f64 = 1.55517384;
pub const TROY_OZ_G: f64 = 31.1034768;
pub const TOLA_G: f64 = 11.6638038;
pub const ABI_VERSION: u32 = 4;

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
    pub fn from_u32(v: u32) -> Self {
        match v {
            1 => Self::Flat,
            2 => Self::DShape,
            3 => Self::KnifeEdge,
            4 => Self::ComfortFit,
            _ => Self::Court,
        }
    }

    pub fn area_centroid(self, w: f64, t: f64) -> (f64, f64) {
        match self {
            Self::Flat => (w * t, t * 0.5),
            Self::DShape => (PI * w * t * 0.25, (4.0 * t) / (3.0 * PI)),
            Self::Court => (PI * w * t * 0.25, t * 0.5),
            Self::KnifeEdge => (0.5 * w * t, (2.0 * t) / 3.0),
            Self::ComfortFit => (PI * w * t * 0.25 * 0.96, t * 0.5),
        }
    }
}

#[derive(Clone, Copy, Debug, Default)]
pub struct KahanSum {
    sum: f64,
    comp: f64,
}

impl KahanSum {
    pub fn new() -> Self {
        Self::default()
    }
    #[inline]
    pub fn add(&mut self, v: f64) {
        let y = v - self.comp;
        let t = self.sum + y;
        self.comp = (t - self.sum) - y;
        self.sum = t;
    }
    pub fn total(self) -> f64 {
        self.sum
    }
}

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
    pub volume_mm3: f64,
    pub metal_mass_g: f64,
    pub metal_mass_tola: f64,
    pub metal_mass_dwt: f64,
    pub metal_mass_troy_oz: f64,
    pub chordal_deviation_mm: f64,
}

#[no_mangle]
pub extern "C" fn compute_chordal_deviation(outer_radius_mm: f64, segments: u32) -> f64 {
    let segs = segments.max(16) as f64;
    outer_radius_mm * (1.0 - (PI / segs).cos())
}

#[no_mangle]
pub extern "C" fn pappus_shank_volume(profile_code: u32, inner_r: f64, w: f64, t: f64) -> f64 {
    let (a, c) = BandProfile::from_u32(profile_code).area_centroid(w, t);
    2.0 * PI * (inner_r + c) * a
}

#[no_mangle]
pub extern "C" fn estimate_metal_mass_g(volume_mm3: f64, density_g_cm3: f64) -> f64 {
    (volume_mm3 * density_g_cm3) / 1000.0
}

#[no_mangle]
pub extern "C" fn refine_until_converged(mut spec: JewelrySpec, max_iters: u32) -> RefinementResult {
    let stone_diam = (spec.stone_carat.max(0.05) / 0.0061).cbrt();
    let mut converged = false;
    let mut iters = 0;

    for pass in 1..=max_iters.min(MAX_PASSES).max(1) {
        iters = pass;
        let claw_wall = if spec.prong_count > 0 {
            stone_diam / (spec.prong_count as f64 * 3.2)
        } else {
            0.90
        };

        if spec.wall_thickness_mm < MIN_WALL_MM {
            spec.wall_thickness_mm = 1.20;
            continue;
        }
        if spec.band_width_mm < MIN_BAND_MM {
            spec.band_width_mm = 1.80;
            continue;
        }
        if claw_wall < MIN_CLAW_MM && spec.prong_count > 4 {
            spec.prong_count = 4;
            continue;
        }
        converged = true;
        break;
    }

    let outer_r = spec.inner_radius_mm + spec.wall_thickness_mm;
    let shank_vol = pappus_shank_volume(
        spec.band_profile,
        spec.inner_radius_mm,
        spec.band_width_mm,
        spec.wall_thickness_mm,
    );
    let head_vol = if spec.stone_carat > 0.0 {
        42.0 + spec.stone_carat * 22.0
    } else {
        0.0
    };
    let mut k = KahanSum::new();
    k.add(shank_vol);
    k.add(head_vol);
    let total_vol = k.total().max(45.0);
    let mass = estimate_metal_mass_g(total_vol, spec.density_g_cm3);

    let claw_wall = if spec.prong_count > 0 {
        stone_diam / (spec.prong_count as f64 * 3.2)
    } else {
        0.90
    };

    RefinementResult {
        converged,
        iterations_used: iters,
        abi_version: ABI_VERSION,
        wall_thickness_mm: spec.wall_thickness_mm,
        claw_wall_mm: claw_wall,
        band_width_mm: spec.band_width_mm,
        volume_mm3: total_vol,
        metal_mass_g: mass,
        metal_mass_tola: mass / TOLA_G,
        metal_mass_dwt: mass / DWT_G,
        metal_mass_troy_oz: mass / TROY_OZ_G,
        chordal_deviation_mm: compute_chordal_deviation(outer_r, 144),
    }
}
