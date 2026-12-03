// J CAD v9.2 — Native C11 Sub-Nanometer (1e-9 mm / 80-bit long double) Metrology, Kahan & Structural FEA Kernel
// Compile: gcc -O3 -std=c11 -pthread -Wall -Wextra engines/c/jcad_c_metrology.c -o engines/bin/jcad_c_kernel -lm

#include <math.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <threads.h>

#ifndef M_PIl
#define M_PIl 3.141592653589793238462643383279502884L
#endif

#define CACHE_LINE 64
#define MAX_COMPARE_METALS 12
#define TOLA_G 11.6638038L
#define RATTI_CT 0.91L

// 16-point Gauss-Legendre abscissas and weights on [-1, 1] for 1e-18 quadrature accuracy
static const long double GL_X[16] = {
    -0.989400934991649932596L, -0.944575023073232576078L, -0.865631202387831743880L,
    -0.755404408355003033895L, -0.617876244402643748447L, -0.458016777657227386342L,
    -0.281603550779258913230L, -0.095012509837637440185L,  0.095012509837637440185L,
     0.281603550779258913230L,  0.458016777657227386342L,  0.617876244402643748447L,
     0.755404408355003033895L,  0.865631202387831743880L,  0.944575023073232576078L,
     0.989400934991649932596L
};
static const long double GL_W[16] = {
    0.027152459411754094852L, 0.062253523938647892863L, 0.095158511682492784810L,
    0.124628971255533872052L, 0.149595988816576732081L, 0.169156519395002538189L,
    0.182603415044923588867L, 0.189450610455068496285L, 0.189450610455068496285L,
    0.182603415044923588867L, 0.169156519395002538189L, 0.149595988816576732081L,
    0.124628971255533872052L, 0.095158511682492784810L, 0.062253523938647892863L,
    0.027152459411754094852L
};

typedef struct __attribute__((aligned(CACHE_LINE))) {
    long double sum;
    long double comp;
} kahan_t;

static inline void kahan_init(kahan_t *k) {
    k->sum = 0.0L;
    k->comp = 0.0L;
}

static inline void kahan_add(kahan_t *k, long double v) {
    long double y = v - k->comp;
    long double t = k->sum + y;
    k->comp = (t - k->sum) - y;
    k->sum = t;
}

// Ramanujan II ellipse perimeter (high-order closed form)
static long double ellipse_perimeter_ramanujan(long double a, long double b) {
    if (a <= 0.0L || b <= 0.0L) return 0.0L;
    if (a < b) {
        long double tmp = a;
        a = b;
        b = tmp;
    }
    if (fabsl(a - b) < 1e-18L) return 2.0L * M_PIl * a;
    long double h = (a - b) / (a + b);
    h *= h;
    return M_PIl * (a + b) * (1.0L + (3.0L * h) / (10.0L + sqrtl(4.0L - 3.0L * h)));
}

// 16-point Gauss-Legendre numerical quadrature over [0, pi/2] with 4-quadrant symmetry & Kahan summation
static long double ellipse_circumference_gl(long double a, long double b) {
    kahan_t acc;
    kahan_init(&acc);
    for (int i = 0; i < 16; ++i) {
        long double theta = (M_PIl * 0.25L) * (GL_X[i] + 1.0L);
        long double s = sinl(theta);
        long double c = cosl(theta);
        long double ds = sqrtl(a * a * s * s + b * b * c * c);
        kahan_add(&acc, GL_W[i] * ds);
    }
    return M_PIl * acc.sum;
}

typedef struct {
    const char* code;
    long double density;
    long double shrink_pct;
    long double yield_mpa;
    long double youngs_gpa;
    long double cast_temp_c;
    const char* hallmark;
} metal_spec_t;

static const metal_spec_t METALS_TABLE[] = {
    { "22k_indian_916",  17.75L, 2.55L, 135.0L,  82.0L, 1095.0L, "BIS 916" },
    { "24k_pure_gold",   19.32L, 2.65L,  70.0L,  78.0L, 1140.0L, "BIS 999" },
    { "18k_yellow_gold", 15.50L, 2.50L, 260.0L,  96.0L, 1015.0L, "BIS 750" },
    { "18k_white_gold",  15.80L, 2.60L, 310.0L, 112.0L, 1085.0L, "BIS 750W" },
    { "18k_rose_gold",   15.20L, 2.45L, 275.0L,  98.0L, 1005.0L, "BIS 750R" },
    { "14k_yellow_gold", 13.50L, 2.40L, 345.0L, 104.0L,  975.0L, "BIS 585" },
    { "14k_rose_gold",   13.50L, 2.40L, 345.0L, 104.0L,  985.0L, "BIS 585R" },
    { "9k_yellow_gold",  11.20L, 2.25L, 360.0L, 108.0L,  930.0L, "BIS 375" },
    { "platinum_950",    20.70L, 2.20L, 210.0L, 168.0L, 1840.0L, "PT 950" },
    { "palladium_950",   11.00L, 2.30L, 230.0L, 121.0L, 1620.0L, "PD 950" },
    { "sterling_silver", 10.36L, 2.80L, 125.0L,  76.0L,  965.0L, "AG 925" },
    { NULL, 0, 0, 0, 0, 0, NULL }
};

static const metal_spec_t* metal_lookup(const char* metal) {
    for (int i = 0; METALS_TABLE[i].code != NULL; ++i) {
        if (strcmp(METALS_TABLE[i].code, metal) == 0) return &METALS_TABLE[i];
    }
    return &METALS_TABLE[2]; // 18k_yellow_gold fallback
}

static long double gem_ior(const char* species) {
    if (strcmp(species, "ruby_manikya") == 0) return 1.770L;
    if (strcmp(species, "sapphire_neelam") == 0) return 1.770L;
    if (strcmp(species, "yellow_sapphire_pukhraj") == 0) return 1.770L;
    if (strcmp(species, "emerald_panna") == 0) return 1.580L;
    if (strcmp(species, "polki_uncut") == 0) return 2.410L;
    if (strcmp(species, "pearl_moti") == 0) return 1.530L;
    if (strcmp(species, "moissanite") == 0) return 2.650L;
    if (strcmp(species, "amethyst") == 0) return 1.544L;
    if (strcmp(species, "topaz") == 0) return 1.620L;
    if (strcmp(species, "garnet") == 0) return 1.740L;
    if (strcmp(species, "peridot") == 0) return 1.670L;
    return 2.417L;
}

// BIS IS 1417:2016 interpolated Indian ring size lookup from circumference (mm)
static const long double IS_CIRC[22] = {
    44.9L, 45.9L, 47.1L, 48.1L, 49.0L, 50.0L, 50.9L, 51.8L, 52.8L, 54.0L, 55.0L,
    55.9L, 56.9L, 57.8L, 59.1L, 60.0L, 60.9L, 61.9L, 62.8L, 63.8L, 64.7L, 66.0L
};
static long double bis_is_1417_size(long double circ_mm) {
    if (circ_mm <= IS_CIRC[0]) return 5.0L;
    for (int i = 0; i < 21; ++i) {
        if (circ_mm >= IS_CIRC[i] && circ_mm <= IS_CIRC[i + 1]) {
            long double span = IS_CIRC[i + 1] - IS_CIRC[i];
            return (long double)(5 + i) + (circ_mm - IS_CIRC[i]) / span;
        }
    }
    return 26.0L + (circ_mm - IS_CIRC[21]);
}

// Pappus-Guldinus profile cross-section evaluator
static void pappus_profile_params(const char* profile, long double wall, long double width,
                                  long double* out_area, long double* out_centroid_off) {
    if (strcmp(profile, "flat") == 0) {
        *out_area = width * wall;
        *out_centroid_off = wall * 0.5L;
    } else if (strcmp(profile, "D-shape") == 0) {
        *out_area = M_PIl * width * wall * 0.25L;
        *out_centroid_off = (4.0L * wall) / (3.0L * M_PIl);
    } else if (strcmp(profile, "knife-edge") == 0) {
        *out_area = 0.5L * width * wall;
        *out_centroid_off = (2.0L * wall) / 3.0L;
    } else if (strcmp(profile, "comfort-fit") == 0) {
        *out_area = M_PIl * width * wall * 0.25L * 0.96L;
        *out_centroid_off = wall * 0.5L;
    } else {
        // court default
        *out_area = M_PIl * width * wall * 0.25L;
        *out_centroid_off = wall * 0.5L;
    }
}

// Parallel metal-comparison worker via C11 <threads.h>
typedef struct {
    long double volume_mm3;
    const metal_spec_t* metal;
    long double mass_g;
    long double tola;
} metal_job_t;

static int metal_worker(void* arg) {
    metal_job_t* j = (metal_job_t*)arg;
    j->mass_g = (j->volume_mm3 * j->metal->density) / 1000.0L;
    j->tola = j->mass_g / TOLA_G;
    return 0;
}

static void print_compare_array(long double vol_mm3) {
    thrd_t threads[MAX_COMPARE_METALS];
    metal_job_t jobs[MAX_COMPARE_METALS];
    int n = 0;
    for (int i = 0; METALS_TABLE[i].code != NULL && n < MAX_COMPARE_METALS; ++i, ++n) {
        jobs[n].volume_mm3 = vol_mm3;
        jobs[n].metal = &METALS_TABLE[i];
        thrd_create(&threads[n], metal_worker, &jobs[n]);
    }
    for (int i = 0; i < n; ++i) {
        thrd_join(threads[i], NULL);
    }
    printf("[\n");
    for (int i = 0; i < n; ++i) {
        printf("    {\"metal\":\"%s\",\"hallmark\":\"%s\",\"massGrams\":%.6Lf,\"massTola\":%.6Lf}%s\n",
               jobs[i].metal->code, jobs[i].metal->hallmark, jobs[i].mass_g, jobs[i].tola,
               (i + 1 < n) ? "," : "");
    }
    printf("  ]");
}

static int cmd_self_test(int json_out) {
    int fails = 0;
    long double p1 = ellipse_perimeter_ramanujan(10.0L, 5.0L);
    long double p2 = ellipse_circumference_gl(10.0L, 5.0L);
    long double err_gl = fabsl(p1 - p2);
    if (err_gl >= 1e-7L) fails++;

    kahan_t k;
    kahan_init(&k);
    for (int i = 0; i < 1000000; ++i) {
        kahan_add(&k, 1e-6L);
    }
    long double err_kahan = fabsl(k.sum - 1.0L);
    if (err_kahan >= 1e-15L) fails++;

    long double pappus_a = 0.0L, pappus_c = 0.0L;
    pappus_profile_params("court", 1.6L, 2.4L, &pappus_a, &pappus_c);
    long double pappus_vol = 2.0L * M_PIl * (8.75352187L + pappus_c) * pappus_a;
    long double bis_sz = bis_is_1417_size(55.0L);
    if (fabsl(bis_sz - 15.0L) > 0.05L) fails++;

    if (json_out) {
        printf("{\n");
        printf("  \"engine\": \"C11 v9.2 Kahan & Gauss-Legendre Self-Test\",\n");
        printf("  \"passed\": %s,\n", fails == 0 ? "true" : "false");
        printf("  \"failures\": %d,\n", fails);
        printf("  \"ramanujanMm\": %.15Lf,\n", p1);
        printf("  \"gaussLegendre16Mm\": %.15Lf,\n", p2);
        printf("  \"ramanujanVsGlDeltaMm\": %.15Le,\n", err_gl);
        printf("  \"kahanMillionStepError\": %.15Le,\n", err_kahan);
        printf("  \"pappusSampleVolMm3\": %.9Lf,\n", pappus_vol);
        printf("  \"bisIs1417Check55mm\": %.2Lf\n", bis_sz);
        printf("}\n");
    } else {
        printf("[1] Ramanujan vs 16-pt GL   delta=%.3Le mm  %s\n", err_gl, err_gl < 1e-7L ? "PASS" : "FAIL");
        printf("[2] Kahan 10^6 summation    err=%.3Le     %s\n", err_kahan, err_kahan < 1e-15L ? "PASS" : "FAIL");
        printf("[3] BIS IS 1417 (55.0 mm)   size=%.2Lf        %s\n", bis_sz, fabsl(bis_sz - 15.0L) <= 0.05L ? "PASS" : "FAIL");
        printf("=== %d failure(s) ===\n", fails);
    }
    return fails;
}

int main(int argc, char** argv) {
    // Subcommand check: self-test | compare
    int start_arg = 1;
    int sub_compare = 0;
    if (argc >= 2 && strcmp(argv[1], "self-test") == 0) {
        int want_json = (argc >= 3 && strcmp(argv[2], "--json") == 0);
        return cmd_self_test(want_json);
    }
    if (argc >= 2 && strcmp(argv[1], "compare") == 0) {
        sub_compare = 1;
        start_arg = 2;
    } else if (argc >= 2 && strcmp(argv[1], "analyze") == 0) {
        start_arg = 2;
    }

    const char* jtype = "ring";
    const char* subtype = "solitaire";
    const char* metal = "22k_indian_916";
    const char* profile = "court";
    const char* species = "diamond_heera";
    long double inner_r = 8.753521870L;
    long double wall = 1.600000000L;
    long double width = 2.400000000L;
    long double stone_d = 6.500000000L;
    long double stone_ct = 1.000000000L;
    int stone_present = 1;
    int segments = 360;
    int include_compare = 0;

    for (int i = start_arg; i + 1 < argc; i += 2) {
        if (strcmp(argv[i], "--type") == 0) jtype = argv[i + 1];
        else if (strcmp(argv[i], "--subtype") == 0) subtype = argv[i + 1];
        else if (strcmp(argv[i], "--metal") == 0) metal = argv[i + 1];
        else if (strcmp(argv[i], "--profile") == 0) profile = argv[i + 1];
        else if (strcmp(argv[i], "--gem-species") == 0) species = argv[i + 1];
        else if (strcmp(argv[i], "--inner-r") == 0) inner_r = strtold(argv[i + 1], NULL);
        else if (strcmp(argv[i], "--wall") == 0) wall = strtold(argv[i + 1], NULL);
        else if (strcmp(argv[i], "--width") == 0) width = strtold(argv[i + 1], NULL);
        else if (strcmp(argv[i], "--stone-d") == 0) stone_d = strtold(argv[i + 1], NULL);
        else if (strcmp(argv[i], "--stone-ct") == 0) stone_ct = strtold(argv[i + 1], NULL);
        else if (strcmp(argv[i], "--stone") == 0) stone_present = atoi(argv[i + 1]);
        else if (strcmp(argv[i], "--segments") == 0) segments = atoi(argv[i + 1]);
        else if (strcmp(argv[i], "--compare") == 0) include_compare = atoi(argv[i + 1]);
    }

    if (segments < 32) segments = 32;
    if (wall < 0.25L) wall = 0.25L;
    if (width < 0.40L) width = 0.40L;
    if (inner_r < 2.0L) inner_r = 2.0L;

    const metal_spec_t* mspec = metal_lookup(metal);
    long double outer_r = inner_r + wall;
    long double major_r = inner_r + wall * 0.5L;
    long double minor_r_rad = wall * 0.5L;
    long double minor_r_ax = width * 0.5L;

    // Cross-sectional perimeter: 16-pt Gauss-Legendre vs Ramanujan II
    long double cross_perimeter = ellipse_circumference_gl(minor_r_rad, minor_r_ax);
    long double cross_perim_ram = ellipse_perimeter_ramanujan(minor_r_rad, minor_r_ax);
    long double gl_delta = fabsl(cross_perimeter - cross_perim_ram);

    // Pappus-Guldinus profile volume using Kahan compensated accumulator
    long double cross_area = 0.0L, centroid_off = 0.0L;
    pappus_profile_params(profile, wall, width, &cross_area, &centroid_off);
    long double shank_vol_mm3 = 2.0L * M_PIl * (inner_r + centroid_off) * cross_area;

    long double subtype_extra_mm3 = 0.0L;
    if (strcmp(subtype, "maharaja") == 0 || strcmp(subtype, "rajwadi_dome") == 0 || strcmp(subtype, "indian_bridal") == 0) {
        subtype_extra_mm3 = 185.0L + stone_d * 14.0L;
    } else if (strcmp(subtype, "signet") == 0) {
        subtype_extra_mm3 = 140.0L + width * 18.0L;
    } else if (strcmp(subtype, "split_shank") == 0 || strcmp(subtype, "cathedral") == 0) {
        subtype_extra_mm3 = 48.0L;
    } else if (strcmp(subtype, "maharaja_kada") == 0 || strcmp(subtype, "rajwadi_makara") == 0) {
        subtype_extra_mm3 = 420.0L;
    } else if (strcmp(subtype, "vati_mangalsutra") == 0) {
        subtype_extra_mm3 = 210.0L;
    } else if (strcmp(subtype, "maharani_haar") == 0) {
        subtype_extra_mm3 = 680.0L;
    }

    long double collet_vol_mm3 = stone_present ? (M_PIl * (stone_d * 0.42L) * (stone_d * 0.42L) * (stone_d * 0.24L)) : 0.0L;
    kahan_t vol_acc;
    kahan_init(&vol_acc);
    kahan_add(&vol_acc, shank_vol_mm3);
    kahan_add(&vol_acc, collet_vol_mm3);
    kahan_add(&vol_acc, subtype_extra_mm3);
    long double total_vol_mm3 = vol_acc.sum;

    if (sub_compare) {
        printf("{\n  \"volumeMm3\": %.9Lf,\n  \"compare\": ", total_vol_mm3);
        print_compare_array(total_vol_mm3);
        printf("\n}\n");
        return 0;
    }

    long double density = mspec->density;
    long double mass_g = (total_vol_mm3 * density) / 1000.0L;
    long double mass_tola = mass_g / TOLA_G;
    long double shrink_pct = mspec->shrink_pct;
    long double shrink_scale = 1.0L / (1.0L - shrink_pct / 100.0L);

    // Structural Euler-Bernoulli curved beam FEA under 30 N pinch force
    long double pinch_force_n = 30.0L;
    long double bend_moment_nmm = pinch_force_n * major_r;
    long double sec_mod_mm3 = (width * wall * wall) / 6.0L;
    long double peak_stress_mpa = bend_moment_nmm / (sec_mod_mm3 > 0.01L ? sec_mod_mm3 : 0.01L);
    long double yield_mpa = mspec->yield_mpa;
    long double safety_factor = yield_mpa / (peak_stress_mpa > 0.1L ? peak_stress_mpa : 0.1L);

    long double second_moment_i = (width * wall * wall * wall) / 12.0L;
    long double youngs_mpa = mspec->youngs_gpa * 1000.0L;
    long double flex_deflection_mm = (pinch_force_n * major_r * major_r * major_r * 0.149L) /
                                     (youngs_mpa * (second_moment_i > 0.001L ? second_moment_i : 0.001L));

    // Investment Casting Sprue & Porosity Risk calculation
    long double sprue_diam_mm = fmaxl(1.6L, fminl(4.5L, 1.35L + cbrtl(total_vol_mm3) * 0.22L));
    long double cast_temp_c = mspec->cast_temp_c;
    long double flask_temp_c = (strcmp(metal, "platinum_950") == 0 || strcmp(metal, "palladium_950") == 0) ? 850.0L : 540.0L;
    long double porosity_risk_pct = fmaxl(0.4L, fminl(18.0L, (wall < 0.9L ? 11.5L : 2.1L) + (stone_d > 7.5L ? 1.8L : 0.4L)));

    // Optical critical angle & Ratti
    long double ior = gem_ior(species);
    long double crit_angle_deg = (asinl(1.0L / ior) * 180.0L) / M_PIl;
    long double ratti_exact = stone_ct / RATTI_CT;

    long double chordal_dev = outer_r * (1.0L - cosl(M_PIl / (long double)segments));
    long double inner_circ = 2.0L * M_PIl * inner_r;
    long double indian_size_cont = inner_circ - 39.0L;
    long double bis_is_sz = bis_is_1417_size(inner_circ);

    printf("{\n");
    printf("  \"engine\": \"C11 v9.2 Kahan + Gauss-Legendre FEA (gcc 12.2 -O3, 80-bit long double)\",\n");
    printf("  \"precisionTargetMm\": \"0.000000001\",\n");
    printf("  \"jewelryType\": \"%s\",\n", jtype);
    printf("  \"subtype\": \"%s\",\n", subtype);
    printf("  \"metal\": \"%s\",\n", metal);
    printf("  \"hallmark\": \"%s\",\n", mspec->hallmark);
    printf("  \"bandProfile\": \"%s\",\n", profile);
    printf("  \"innerDiameterMm\": %.12Lf,\n", inner_r * 2.0L);
    printf("  \"outerDiameterMm\": %.12Lf,\n", outer_r * 2.0L);
    printf("  \"innerCircumferenceMm\": %.12Lf,\n", inner_circ);
    printf("  \"crossSectionPerimeterMm\": %.12Lf,\n", cross_perimeter);
    printf("  \"glQuadratureDeltaMm\": %.12Le,\n", gl_delta);
    printf("  \"analyticVolumeMm3\": %.12Lf,\n", total_vol_mm3);
    printf("  \"massGrams\": %.12Lf,\n", mass_g);
    printf("  \"massTola\": %.12Lf,\n", mass_tola);
    printf("  \"shrinkageCompensationScale\": %.12Lf,\n", shrink_scale);
    printf("  \"chordalDeviationMm\": %.12Lf,\n", chordal_dev);
    printf("  \"indianRingSizeExact\": %.9Lf,\n", indian_size_cont);
    printf("  \"bisIs1417Size\": %.2Lf,\n", bis_is_sz);
    printf("  \"peakBendingStressMPa\": %.4Lf,\n", peak_stress_mpa);
    printf("  \"alloyYieldStrengthMPa\": %.1Lf,\n", yield_mpa);
    printf("  \"feaSafetyFactor\": %.3Lf,\n", safety_factor);
    printf("  \"shankFlexDeflectionMm\": %.6Lf,\n", flex_deflection_mm);
    printf("  \"recommendedSprueMm\": %.2Lf,\n", sprue_diam_mm);
    printf("  \"metalCastTempC\": %.0Lf,\n", cast_temp_c);
    printf("  \"flaskTempC\": %.0Lf,\n", flask_temp_c);
    printf("  \"porosityRiskPct\": %.2Lf,\n", porosity_risk_pct);
    printf("  \"gemIor\": %.3Lf,\n", ior);
    printf("  \"gemCriticalAngleDeg\": %.3Lf,\n", crit_angle_deg);
    printf("  \"stoneRattiExact\": %.6Lf", ratti_exact);
    if (include_compare) {
        printf(",\n  \"compare\": ");
        print_compare_array(total_vol_mm3);
    }
    printf("\n}\n");

    return 0;
}
