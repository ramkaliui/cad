// J CAD v7.0 — Rust B-Rep & Iterative Refinement Kernel (WASM / Native cadcore)

use std::f64::consts::PI;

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
}

#[repr(C)]
#[derive(Clone, Copy, Debug)]
pub struct RefinementResult {
    pub converged: bool,
    pub iterations_used: u32,
    pub wall_thickness_mm: f64,
    pub claw_wall_mm: f64,
    pub volume_mm3: f64,
    pub metal_mass_g: f64,
    pub chordal_deviation_mm: f64,
}

#[no_mangle]
pub extern "C" fn compute_chordal_deviation(outer_radius_mm: f64, segments: u32) -> f64 {
    let segs = segments.max(16) as f64;
    outer_radius_mm * (1.0 - (PI / segs).cos())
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

    for pass in 1..=max_iters.min(5) {
        iters = pass;
        let claw_wall = if spec.prong_count > 0 {
            stone_diam / (spec.prong_count as f64 * 3.2)
        } else {
            0.90
        };

        if spec.wall_thickness_mm < 0.80 {
            spec.wall_thickness_mm = 1.20;
            continue;
        }
        if spec.band_width_mm < 1.30 {
            spec.band_width_mm = 1.80;
            continue;
        }
        if claw_wall < 0.50 && spec.prong_count > 4 {
            spec.prong_count = 4;
            continue;
        }
        converged = true;
        break;
    }

    let outer_r = spec.inner_radius_mm + spec.wall_thickness_mm;
    let ring_vol = PI * (spec.inner_radius_mm * 2.0 + spec.wall_thickness_mm)
        * spec.band_width_mm
        * spec.wall_thickness_mm
        * 0.85;
    let head_vol = 42.0 + spec.stone_carat * 22.0;
    let total_vol = (ring_vol + head_vol).max(45.0);
    let claw_wall = if spec.prong_count > 0 {
        stone_diam / (spec.prong_count as f64 * 3.2)
    } else {
        0.90
    };

    RefinementResult {
        converged,
        iterations_used: iters,
        wall_thickness_mm: spec.wall_thickness_mm,
        claw_wall_mm: claw_wall,
        volume_mm3: total_vol,
        metal_mass_g: estimate_metal_mass_g(total_vol, spec.density_g_cm3),
        chordal_deviation_mm: compute_chordal_deviation(outer_r, 144),
    }
}
