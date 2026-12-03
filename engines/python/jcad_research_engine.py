#!/usr/bin/env python3
"""
J CAD v9.2 — Python 3.11 Metallurgical Formulary, Pappus Profile LRU, Tolkowsky Ray-Bounce, Indian GST & Casting Tree Engine
Pure Python 3 standard library for zero-dependency sub-10ms execution.
"""

from functools import lru_cache
import json
import math
import sys

ALLOY_RECIPES = {
    "22k_indian_916": {
        "label": "22K Gold (BIS 916)",
        "au_pct": 91.67, "ag_pct": 4.83, "cu_pct": 3.20, "zn_pct": 0.30, "pd_pct": 0.00,
        "density_g_cm3": 17.75, "liquidus_c": 1005, "cast_temp_c": 1095,
        "price_inr_g": 7250.0, "bis_huid": "916 (22K) Hallmark Eligible",
    },
    "24k_pure_gold": {
        "label": "24K Pure Gold (999.9)",
        "au_pct": 99.99, "ag_pct": 0.01, "cu_pct": 0.00, "zn_pct": 0.00, "pd_pct": 0.00,
        "density_g_cm3": 19.32, "liquidus_c": 1064, "cast_temp_c": 1140,
        "price_inr_g": 7900.0, "bis_huid": "999 (24K) Sovereign Bullion",
    },
    "18k_yellow_gold": {
        "label": "18K Yellow Gold (750)",
        "au_pct": 75.00, "ag_pct": 12.50, "cu_pct": 12.20, "zn_pct": 0.30, "pd_pct": 0.00,
        "density_g_cm3": 15.50, "liquidus_c": 920, "cast_temp_c": 1015,
        "price_inr_g": 5950.0, "bis_huid": "750 (18K) Hallmark Eligible",
    },
    "18k_white_gold": {
        "label": "18K White Gold (Ni-Free Pd)",
        "au_pct": 75.00, "ag_pct": 7.00, "cu_pct": 4.00, "zn_pct": 0.00, "pd_pct": 14.00,
        "density_g_cm3": 15.80, "liquidus_c": 1005, "cast_temp_c": 1085,
        "price_inr_g": 6050.0, "bis_huid": "750 (18K White) Hallmark Eligible",
    },
    "18k_rose_gold": {
        "label": "18K Rose Gold (750 Cu-Rich)",
        "au_pct": 75.00, "ag_pct": 4.50, "cu_pct": 20.20, "zn_pct": 0.30, "pd_pct": 0.00,
        "density_g_cm3": 15.20, "liquidus_c": 935, "cast_temp_c": 1005,
        "price_inr_g": 5980.0, "bis_huid": "750 (18K Rose) Hallmark Eligible",
    },
    "14k_yellow_gold": {
        "label": "14K Yellow Gold (585)",
        "au_pct": 58.50, "ag_pct": 21.00, "cu_pct": 19.50, "zn_pct": 1.00, "pd_pct": 0.00,
        "density_g_cm3": 13.50, "liquidus_c": 885, "cast_temp_c": 975,
        "price_inr_g": 4650.0, "bis_huid": "585 (14K) Hallmark Eligible",
    },
    "14k_rose_gold": {
        "label": "14K Rose Gold (585 Cu-Rich)",
        "au_pct": 58.50, "ag_pct": 9.00, "cu_pct": 32.00, "zn_pct": 0.50, "pd_pct": 0.00,
        "density_g_cm3": 13.50, "liquidus_c": 905, "cast_temp_c": 985,
        "price_inr_g": 4700.0, "bis_huid": "585 (14K Rose) Hallmark Eligible",
    },
    "9k_yellow_gold": {
        "label": "9K Yellow Gold (BIS 375)",
        "au_pct": 37.50, "ag_pct": 25.00, "cu_pct": 35.50, "zn_pct": 2.00, "pd_pct": 0.00,
        "density_g_cm3": 11.20, "liquidus_c": 845, "cast_temp_c": 930,
        "price_inr_g": 3100.0, "bis_huid": "375 (9K) BIS Export Hallmark",
    },
    "platinum_950": {
        "label": "Platinum 950 (Ru)",
        "au_pct": 0.00, "ag_pct": 0.00, "cu_pct": 0.00, "zn_pct": 0.00, "pd_pct": 0.00,
        "pt_pct": 95.00, "ru_pct": 5.00,
        "density_g_cm3": 20.70, "liquidus_c": 1785, "cast_temp_c": 1840,
        "price_inr_g": 3150.0, "bis_huid": "PT950 International Platinum",
    },
    "palladium_950": {
        "label": "Palladium 950",
        "au_pct": 0.00, "ag_pct": 0.00, "cu_pct": 0.00, "zn_pct": 0.00, "pd_pct": 95.00,
        "ru_pct": 5.00,
        "density_g_cm3": 11.00, "liquidus_c": 1555, "cast_temp_c": 1620,
        "price_inr_g": 2850.0, "bis_huid": "PD950 Assay Spec",
    },
    "sterling_silver": {
        "label": "Sterling Silver (925 Anti-Tarnish)",
        "au_pct": 0.00, "ag_pct": 92.50, "cu_pct": 6.50, "zn_pct": 1.00, "pd_pct": 0.00,
        "density_g_cm3": 10.36, "liquidus_c": 893, "cast_temp_c": 965,
        "price_inr_g": 98.0, "bis_huid": "925 Sterling Silver",
    },
}

GEM_OPTICS = {
    "diamond_heera": {"ior": 2.417, "sg": 3.52, "dispersion": 0.044, "ideal_pav": 40.8, "ideal_crown": 34.5, "mohs": 10.0},
    "ruby_manikya": {"ior": 1.770, "sg": 4.00, "dispersion": 0.018, "ideal_pav": 42.0, "ideal_crown": 36.0, "mohs": 9.0},
    "emerald_panna": {"ior": 1.580, "sg": 2.72, "dispersion": 0.014, "ideal_pav": 43.0, "ideal_crown": 35.0, "mohs": 7.8},
    "sapphire_neelam": {"ior": 1.770, "sg": 4.00, "dispersion": 0.018, "ideal_pav": 42.0, "ideal_crown": 36.0, "mohs": 9.0},
    "yellow_sapphire_pukhraj": {"ior": 1.770, "sg": 4.00, "dispersion": 0.018, "ideal_pav": 42.0, "ideal_crown": 36.0, "mohs": 9.0},
    "polki_uncut": {"ior": 2.410, "sg": 3.52, "dispersion": 0.044, "ideal_pav": 38.0, "ideal_crown": 28.0, "mohs": 10.0},
    "pearl_moti": {"ior": 1.530, "sg": 2.70, "dispersion": 0.010, "ideal_pav": 45.0, "ideal_crown": 30.0, "mohs": 3.5},
    "moissanite": {"ior": 2.650, "sg": 3.22, "dispersion": 0.104, "ideal_pav": 40.2, "ideal_crown": 33.8, "mohs": 9.25},
    "amethyst": {"ior": 1.544, "sg": 2.65, "dispersion": 0.013, "ideal_pav": 43.5, "ideal_crown": 35.0, "mohs": 7.0},
    "topaz": {"ior": 1.620, "sg": 3.53, "dispersion": 0.014, "ideal_pav": 42.8, "ideal_crown": 35.0, "mohs": 8.0},
    "garnet": {"ior": 1.740, "sg": 3.90, "dispersion": 0.022, "ideal_pav": 42.0, "ideal_crown": 34.5, "mohs": 7.5},
    "peridot": {"ior": 1.670, "sg": 3.34, "dispersion": 0.020, "ideal_pav": 42.5, "ideal_crown": 35.0, "mohs": 6.8},
}


@lru_cache(maxsize=4096)
def pappus_profile_volume(profile: str, inner_r: float, width: float, wall: float) -> float:
    areas = {
        "flat": width * wall,
        "D-shape": math.pi * width * wall * 0.25,
        "court": math.pi * width * wall * 0.25,
        "knife-edge": 0.5 * width * wall,
        "comfort-fit": math.pi * width * wall * 0.25 * 0.96,
    }
    centroids = {
        "flat": wall * 0.5,
        "D-shape": (4.0 * wall) / (3.0 * math.pi),
        "court": wall * 0.5,
        "knife-edge": (2.0 * wall) / 3.0,
        "comfort-fit": wall * 0.5,
    }
    area = areas.get(profile, areas["court"])
    centroid = centroids.get(profile, centroids["court"])
    return round(2.0 * math.pi * (inner_r + centroid) * area, 6)


def compute_tolkowsky_ray_return(ior: float, pav_deg: float, crown_deg: float, species: str):
    crit_rad = math.asin(min(0.999, 1.0 / max(1.01, ior)))
    crit_deg = math.degrees(crit_rad)
    ideal = GEM_OPTICS.get(species, GEM_OPTICS["diamond_heera"])
    pav_err = abs(pav_deg - ideal["ideal_pav"])
    crown_err = abs(crown_deg - ideal["ideal_crown"])

    window_leakage = max(0.0, (crit_deg + 14.0 - pav_deg) * 5.2) if pav_deg < crit_deg + 14.0 else 0.0
    if species == "pearl_moti":
        light_return = 74.0
    else:
        light_return = max(35.0, min(99.2, 96.8 - pav_err * 3.1 - crown_err * 1.4 - window_leakage))

    fire_score = min(100.0, round((ideal["dispersion"] / 0.044) * 88.0 + max(0.0, 12.0 - crown_err * 1.5), 1))
    return {
        "ior": ior,
        "specificGravity": ideal["sg"],
        "criticalAngleDeg": round(crit_deg, 3),
        "dispersionBg": ideal["dispersion"],
        "mohsHardness": ideal["mohs"],
        "lightReturnPct": round(light_return, 2),
        "fireDispersionScore": fire_score,
        "windowingRisk": window_leakage > 8.0,
        "optimalPavilionDeg": ideal["ideal_pav"],
        "optimalCrownDeg": ideal["ideal_crown"],
    }


def main():
    raw = sys.stdin.read().strip()
    payload = json.loads(raw) if raw else {}

    metal = payload.get("metal", "22k_indian_916")
    species = payload.get("gemSpecies", "diamond_heera")
    mass_g = max(0.2, float(payload.get("massGrams", 5.0)))
    vol_mm3 = max(10.0, float(payload.get("volumeMm3", 280.0)))
    tree_pieces = max(1, min(60, int(payload.get("treePieces", 12))))
    pav_deg = float(payload.get("pavAngle", 40.8))
    crown_deg = float(payload.get("crownAngle", 34.5))
    flask_diam_mm = float(payload.get("flaskDiameterMm", 89.0))
    flask_height_mm = float(payload.get("flaskHeightMm", 152.0))
    wastage_pct = max(0.0, min(0.35, float(payload.get("wastagePct", 0.10))))
    making_per_g = max(0.0, float(payload.get("makingPerGramInr", 650.0)))

    recipe = ALLOY_RECIPES.get(metal, ALLOY_RECIPES["22k_indian_916"])
    total_charge_g = mass_g * tree_pieces * 1.35
    breakdown = {}
    for k, v in recipe.items():
        if k.endswith("_pct") and v > 0:
            elem = k.replace("_pct", "").upper()
            breakdown[elem] = {
                "pct": v,
                "singlePieceG": round(mass_g * v / 100.0, 4),
                "castingTreeG": round(total_charge_g * v / 100.0, 3),
            }

    flask_vol_cm3 = math.pi * ((flask_diam_mm / 20.0) ** 2) * (flask_height_mm / 10.0)
    wax_tree_vol_cm3 = (vol_mm3 / 1000.0) * tree_pieces * 1.25
    slurry_cm3 = max(50.0, flask_vol_cm3 - wax_tree_vol_cm3)
    powder_g = slurry_cm3 * 1.18
    water_ml = powder_g * 0.38

    metal_val = mass_g * recipe["price_inr_g"]
    wastage_val = metal_val * wastage_pct
    making_val = mass_g * making_per_g
    gst_metal = (metal_val + wastage_val) * 0.03
    gst_making = making_val * 0.05
    gst_grand = metal_val + wastage_val + making_val + gst_metal + gst_making

    optics = compute_tolkowsky_ray_return(
        GEM_OPTICS.get(species, GEM_OPTICS["diamond_heera"])["ior"],
        pav_deg,
        crown_deg,
        species,
    )

    out = {
        "engine": "Python 3.11 v9.2 Metallurgy, Tolkowsky Ray-Trace, GST & Tree Scheduler",
        "alloyLabel": recipe["label"],
        "bisHuidStandard": recipe["bis_huid"],
        "liquidusTempC": recipe["liquidus_c"],
        "recommendedCastTempC": recipe["cast_temp_c"],
        "treePieces": tree_pieces,
        "singlePieceMassG": round(mass_g, 4),
        "singlePieceTola": round(mass_g / 11.6638038, 4),
        "treeAlloyChargeG": round(total_charge_g, 3),
        "treeAlloyChargeTola": round(total_charge_g / 11.6638038, 4),
        "alloyBreakdown": breakdown,
        "investmentFlask": {
            "flaskSpecMm": f"{int(flask_diam_mm)}x{int(flask_height_mm)} mm",
            "slurryVolumeCm3": round(slurry_cm3, 1),
            "investmentPowderGrams": round(powder_g, 1),
            "deionizedWaterMl": round(water_ml, 1),
            "waterToPowderRatio": "38:100",
        },
        "gstInvoice": {
            "metalValueINR": round(metal_val, 2),
            "wastageINR": round(wastage_val, 2),
            "makingChargesINR": round(making_val, 2),
            "gstMetal3PctINR": round(gst_metal, 2),
            "gstMaking5PctINR": round(gst_making, 2),
            "grandTotalINR": round(gst_grand, 2),
        },
        "optics": optics,
    }
    print(json.dumps(out))


if __name__ == "__main__":
    main()
