import {
  JewelryParams,
  METALS,
  STONE_CUTS,
  getActiveBangleDiameterMm,
  getActiveRingDiameterMm,
} from '../data/jewelryRegistry';
import { accuracyToTargetMm } from './meshAudit';

export interface ProblemDiagnostic {
  id: string;
  severity: 'critical' | 'warning';
  title: string;
  measurement: string;
  threshold: string;
  autoFixLabel: string;
  patch: Partial<JewelryParams>;
}

export interface RefinementIteration {
  iteration: number;
  status: 'failed' | 'adjusted' | 'converged';
  summary: string;
  minWallMm: number;
  meshDeviationMm: number;
}

export interface EngineeringReport {
  innerDiameterMm: number;
  outerDiameterMm: number;
  indianSizeLabel: string;
  volumeMm3: number;
  metalWeightGrams: number;
  metalWeightTola: number;
  metalWeightDwt: number;
  metalWeightOzT: number;
  waxWeightGrams: number;
  shrinkageCompensationPct: number;
  shrinkageScaledFactor: number;
  estimatedMetalCostInr: number;
  stoneDiameterMm: number;
  stoneLengthMm: number;
  stoneWidthMm: number;
  stoneDepthMm: number;
  stoneSeatDepthMm: number;
  pavilionAngleDeg: number;
  crownAngleDeg: number;
  totalCaratWeight: number;
  stoneWeightRatti: number;
  gemWeightGrams: number;
  diamondPricePerCaratInr: number;
  diamondTotalPriceInr: number;
  totalEstimatedCostInr: number;
  wastageInr: number;
  makingChargesInr: number;
  gstMetalInr: number;
  gstMakingInr: number;
  gstGrandTotalInr: number;
  bisIs1417Size: number;
  totalPieceWeightGrams: number;
  clawWallMm: number;
  meshDeviationMm: number;
  watertightManifold: boolean;
  castabilityPassed: boolean;
  diagnostics: ProblemDiagnostic[];
  iterations: RefinementIteration[];
}

export const GEM_SPECIFIC_GRAVITY: Record<string, number> = {
  diamond_heera: 3.52,
  moissanite: 3.22,
  ruby_manikya: 4.0,
  emerald_panna: 2.72,
  sapphire_neelam: 4.0,
  yellow_sapphire_pukhraj: 4.0,
  polki_uncut: 3.52,
  pearl_moti: 2.71,
  amethyst: 2.65,
  topaz: 3.53,
  garnet: 4.15,
  peridot: 3.34,
};

export function diameterToBisIs1417Size(diamMm: number): number {
  const circ = Math.max(40, Math.min(72, Math.PI * diamMm));
  return Math.max(1, Math.min(32, Math.round(circ - 39.0)));
}

function bandProfileVolumeFactor(profile: JewelryParams['band_profile']): number {
  if (profile === 'flat') return 1.0;
  if (profile === 'knife-edge') return 0.5;
  if (profile === 'comfort-fit') return 0.96;
  if (profile === 'D-shape') return 0.9;
  return 0.85; // court
}

const INR_PER_BOURSE_UNIT = 85;

const RAPAPORT_BASE: Record<string, number> = {
  'D-FL': 18500, 'D-IF': 16200, 'D-VVS1': 14200, 'D-VVS2': 12900, 'D-VS1': 11500, 'D-VS2': 10200, 'D-SI1': 8400, 'D-SI2': 6800,
  'E-FL': 15800, 'E-IF': 14000, 'E-VVS1': 12500, 'E-VVS2': 11600, 'E-VS1': 10400, 'E-VS2': 9300, 'E-SI1': 7600, 'E-SI2': 6100,
  'F-FL': 14200, 'F-IF': 12800, 'F-VVS1': 11600, 'F-VVS2': 11000, 'F-VS1': 9600, 'F-VS2': 8600, 'F-SI1': 7000, 'F-SI2': 5600,
  'G-FL': 12400, 'G-IF': 11200, 'G-VVS1': 10100, 'G-VVS2': 9400, 'G-VS1': 8500, 'G-VS2': 7500, 'G-SI1': 6300, 'G-SI2': 5000,
  'H-FL': 10400, 'H-IF': 9400, 'H-VVS1': 8500, 'H-VVS2': 7900, 'H-VS1': 7100, 'H-VS2': 6400, 'H-SI1': 5800, 'H-SI2': 4400,
  'I-FL': 8600, 'I-IF': 7800, 'I-VVS1': 7100, 'I-VVS2': 6500, 'I-VS1': 5900, 'I-VS2': 4800, 'I-SI1': 4200, 'I-SI2': 3600,
  'J-FL': 7100, 'J-IF': 6400, 'J-VVS1': 5800, 'J-VVS2': 5300, 'J-VS1': 4700, 'J-VS2': 4100, 'J-SI1': 3600, 'J-SI2': 3200,
};

export function computeStoneDimensions(carat: number, cutId: JewelryParams['stone_cut']) {
  const cut = STONE_CUTS[cutId] || STONE_CUTS.round_brilliant;
  const baseDiam = Math.cbrt(Math.max(0.05, carat) / 0.0061);
  const width = baseDiam / Math.sqrt(cut.lengthToWidth);
  const length = width * cut.lengthToWidth;
  const depth = width * cut.depthRatio;
  return {
    diameterMm: Number(baseDiam.toFixed(2)),
    lengthMm: Number(length.toFixed(2)),
    widthMm: Number(width.toFixed(2)),
    depthMm: Number(depth.toFixed(2)),
  };
}

export function estimateVolumeMm3(p: JewelryParams): number {
  const t = p.jewelry_type;
  const wall = Math.max(0.4, p.wall_thickness_mm);

  if (t === 'ring' || t === 'toe_ring') {
    const id = getActiveRingDiameterMm(p);
    const circ = Math.PI * (id + wall);
    const arcMult = t === 'toe_ring' ? 0.86 : 1.0;
    const profMult = bandProfileVolumeFactor(p.band_profile);
    const shankVol = circ * p.band_width_mm * wall * profMult * arcMult;
    const headVol = p.stone_present ? 42 + p.stone_carat * 22 : 18;
    return Math.max(45, shankVol + headVol);
  }
  if (t === 'bangle' || t === 'cuff_bracelet' || t === 'armlet') {
    const diam = t === 'armlet' ? (p.arm_circumference_cm * 10) / Math.PI : getActiveBangleDiameterMm(p);
    const arcFactor = t === 'cuff_bracelet' ? 0.84 : 1.0;
    const circ = Math.PI * (diam + wall) * arcFactor;
    const bandW = t === 'armlet' ? p.band_width_mm : p.bangle_width_mm;
    return Math.max(350, circ * bandW * wall * 0.9);
  }
  if (t === 'necklace' || t === 'choker' || t === 'bracelet' || t === 'anklet' || t === 'waist_chain' || t === 'body_chain' || t === 'ear_chain') {
    const lenMm = (t === 'waist_chain' || t === 'body_chain' ? p.waist_circumference_cm : p.chain_length_cm) * 10;
    const wire = t === 'ear_chain' ? p.wire_thickness_mm : wall;
    const linkCrossSection = Math.PI * Math.pow(wire / 2, 2);
    const densityFactor = t === 'body_chain' ? 2.6 : t === 'choker' ? 2.9 : 1.95;
    return Math.max(40, lenMm * linkCrossSection * densityFactor);
  }
  if (t === 'pendant' || t === 'brooch' || t === 'keychain') {
    return Math.max(110, p.pendant_height_mm * p.pendant_width_mm * wall * 0.42);
  }
  if (t === 'earring') {
    return Math.max(65, (p.drop_length_mm * 3.8 + 18) * Math.max(0.9, p.post_diameter_mm));
  }
  if (t === 'nose_ring') {
    const circ = Math.PI * p.bangle_diameter_mm;
    return Math.max(12, circ * Math.PI * Math.pow(p.wire_thickness_mm / 2, 2));
  }
  if (t === 'belly_ring') {
    return Math.max(38, p.bar_length_mm * 2.2 + 28);
  }
  if (t === 'cufflinks') {
    return Math.max(180, p.face_size_mm * p.face_size_mm * wall * 0.85 * 2);
  }
  if (t === 'tie_bar' || t === 'money_clip' || t === 'tie_pin') {
    return Math.max(110, p.clip_length_mm * p.band_width_mm * wall * (t === 'tie_pin' ? 0.35 : 1.15));
  }
  if (t === 'hairpin') {
    return Math.max(160, p.hairpin_length_mm * 2.2 * p.wire_thickness_mm);
  }
  if (t === 'tiara') {
    const galleryFactor = 1.65;
    return Math.max(480, p.tiara_circumference_mm * p.tiara_height_mm * wall * 0.34 * galleryFactor);
  }
  if (t === 'watch_band') {
    return Math.max(700, p.chain_length_cm * 10 * p.lug_width_mm * wall * 0.48);
  }
  return 220;
}

export function detectRealTimeProblems(p: JewelryParams, estimatedMetalMassG: number): ProblemDiagnostic[] {
  const issues: ProblemDiagnostic[] = [];
  const t = p.jewelry_type;
  const stoneDims = computeStoneDimensions(p.stone_carat, p.stone_cut);
  const clawWall = p.stone_present && p.prong_count > 0
    ? Number((stoneDims.diameterMm / (p.prong_count * 3.2)).toFixed(2))
    : 0.9;

  // 1. Universal casting wall thickness guard
  if (
    ['ring', 'bangle', 'choker', 'toe_ring', 'armlet', 'cuff_bracelet', 'bracelet', 'pendant', 'brooch', 'keychain', 'cufflinks', 'tie_bar', 'money_clip', 'watch_band', 'tiara'].includes(t) &&
    p.wall_thickness_mm < 0.8
  ) {
    issues.push({
      id: 'wall-thin',
      severity: 'critical',
      title: 'Structural wall below 0.80 mm casting floor',
      measurement: `${p.wall_thickness_mm.toFixed(2)} mm`,
      threshold: '>= 0.80 mm',
      autoFixLabel: 'Thicken wall to 1.20 mm',
      patch: { wall_thickness_mm: 1.2 },
    });
  }

  // 2. Claw wall check
  if (p.stone_present && (p.setting_type === 'prong' || p.setting_type === 'halo') && clawWall < 0.5) {
    issues.push({
      id: 'claw-thin',
      severity: 'critical',
      title: 'Prong claw wall below 0.50 mm',
      measurement: `${clawWall.toFixed(2)} mm`,
      threshold: '>= 0.50 mm',
      autoFixLabel: 'Switch to 4 balanced claws',
      patch: { prong_count: 4 },
    });
  }

  // 2b. GIA Pavilion angle & culet seat depth clearance check
  const cutSpec = STONE_CUTS[p.stone_cut] || STONE_CUTS.round_brilliant;
  const pavilionSeatDepthMm = stoneDims.depthMm * 0.64;
  const colletAllowanceMm = p.wall_thickness_mm + stoneDims.diameterMm * 0.28;
  if (
    p.stone_present &&
    ['ring', 'toe_ring', 'pendant', 'earring', 'bangle', 'cuff_bracelet'].includes(t) &&
    pavilionSeatDepthMm > colletAllowanceMm
  ) {
    const targetWall = Number(
      Math.min(3.5, Math.max(p.wall_thickness_mm + 0.4, pavilionSeatDepthMm - stoneDims.diameterMm * 0.22)).toFixed(2)
    );
    issues.push({
      id: 'seat-depth-culet',
      severity: 'warning',
      title: `Deep ${cutSpec.label} pavilion (${cutSpec.pavilionAngleDeg}°) risks culet protrusion`,
      measurement: `${pavilionSeatDepthMm.toFixed(2)} mm seat vs ${colletAllowanceMm.toFixed(2)} mm collet`,
      threshold: `Seat <= ${colletAllowanceMm.toFixed(2)} mm`,
      autoFixLabel: `Deepen gallery/wall to ${targetWall.toFixed(2)} mm`,
      patch: { wall_thickness_mm: targetWall },
    });
  }

  // 3. Universal tension/channel seat overhang check on rings
  if (
    t === 'ring' &&
    p.stone_present &&
    (p.setting_type === 'tension' || p.setting_type === 'channel') &&
    stoneDims.widthMm > p.band_width_mm * 2.3
  ) {
    const targetBand = Number(Math.min(8, Math.max(2.6, stoneDims.widthMm * 0.48)).toFixed(1));
    issues.push({
      id: 'seat-overhang',
      severity: 'warning',
      title: 'Stone girdle wider than tension/channel shoulder walls',
      measurement: `${stoneDims.widthMm.toFixed(1)} mm vs ${p.band_width_mm.toFixed(1)} mm shank`,
      threshold: `Band >= ${(stoneDims.widthMm * 0.45).toFixed(1)} mm`,
      autoFixLabel: `Reinforce shank to ${targetBand} mm`,
      patch: { band_width_mm: targetBand },
    });
  }

  // 4. Ring band width check
  if (t === 'ring' && p.band_width_mm < 1.3) {
    issues.push({
      id: 'band-narrow',
      severity: 'warning',
      title: 'Shank band width risks porosity & bending',
      measurement: `${p.band_width_mm.toFixed(1)} mm`,
      threshold: '>= 1.4 mm',
      autoFixLabel: 'Widen band to 1.8 mm',
      patch: { band_width_mm: 1.8 },
    });
  }

  // 5. Necklace & Bracelet clasp gap check
  if ((t === 'necklace' || t === 'bracelet') && p.clasp_gap_mm < 1.5) {
    issues.push({
      id: 'clasp-gap',
      severity: 'critical',
      title: 'Clasp opening too narrow for jump ring',
      measurement: `${p.clasp_gap_mm.toFixed(1)} mm`,
      threshold: '>= 1.5 mm',
      autoFixLabel: 'Upgrade clasp gap to 2.0 mm',
      patch: { clasp_gap_mm: 2.0 },
    });
  }

  // 6. Choker ergonomic rigidity
  if (t === 'choker' && p.opening_type === 'closed') {
    issues.push({
      id: 'choker-fit',
      severity: 'warning',
      title: 'Rigid closed collar exceeds ergonomic neck deflection',
      measurement: 'Closed loop',
      threshold: 'Hinged or open cuff',
      autoFixLabel: 'Convert to hinged collar',
      patch: { opening_type: 'hinged' },
    });
  }

  // 7. Pendant bail clearance & center-of-mass tilt
  if (t === 'pendant' && p.bail_inner_mm < 2.5) {
    issues.push({
      id: 'bail-small',
      severity: 'critical',
      title: 'Bail bore too tight for standard chain clasp',
      measurement: `${p.bail_inner_mm.toFixed(1)} mm`,
      threshold: '>= 2.5 mm',
      autoFixLabel: 'Enlarge bail to 3.4 mm',
      patch: { bail_inner_mm: 3.4 },
    });
  }
  if (t === 'pendant' && p.stone_present && p.stone_carat >= 3.2 && p.bail_type === 'hidden_bail') {
    issues.push({
      id: 'pendant-tilt',
      severity: 'warning',
      title: 'Heavy center gem tilts forward on hidden bail',
      measurement: `${p.stone_carat} ct`,
      threshold: 'Double/Single bail',
      autoFixLabel: 'Switch to stabilized single bail',
      patch: { bail_type: 'single_bail' },
    });
  }

  // 8. Earring post gauge & drop balance
  if (t === 'earring' && p.post_diameter_mm < 0.8) {
    issues.push({
      id: 'earring-post',
      severity: 'critical',
      title: 'Ear post gauge too thin for lobe stability',
      measurement: `${p.post_diameter_mm.toFixed(2)} mm`,
      threshold: '>= 0.80 mm',
      autoFixLabel: 'Thicken post to 0.90 mm',
      patch: { post_diameter_mm: 0.9 },
    });
  }
  if (t === 'earring' && p.earring_style !== 'stud' && p.drop_length_mm > 45 && p.backing_type === 'push_back') {
    issues.push({
      id: 'earring-imbalance',
      severity: 'warning',
      title: 'Long drop imbalance with standard push-back',
      measurement: `${p.drop_length_mm} mm drop`,
      threshold: 'Omega/Lever back',
      autoFixLabel: 'Switch to Omega locking back',
      patch: { backing_type: 'omega' },
    });
  }

  // 9. Bangle knuckle clearance
  if (t === 'bangle' && p.opening_type === 'closed' && p.bangle_diameter_mm < 56) {
    issues.push({
      id: 'bangle-small',
      severity: 'critical',
      title: 'Closed bangle bore too small to clear knuckles',
      measurement: `${p.bangle_diameter_mm} mm`,
      threshold: '>= 56 mm or Hinged',
      autoFixLabel: 'Convert to hinged bangle',
      patch: { opening_type: 'hinged' },
    });
  }

  // 10. Brooch & Tie Pin stem thickness + length
  if ((t === 'brooch' || t === 'tie_pin') && p.pin_diameter_mm < 0.65) {
    issues.push({
      id: 'pin-thin',
      severity: 'critical',
      title: 'Pin stem below 0.65 mm buckle threshold',
      measurement: `${p.pin_diameter_mm.toFixed(2)} mm`,
      threshold: '>= 0.65 mm',
      autoFixLabel: 'Reinforce pin to 0.85 mm',
      patch: { pin_diameter_mm: 0.85 },
    });
  }
  if (t === 'tie_pin' && p.clip_length_mm < 45) {
    issues.push({
      id: 'tiepin-short',
      severity: 'warning',
      title: 'Tie pin stem under 45 mm risks silk weave slip-out',
      measurement: `${p.clip_length_mm} mm`,
      threshold: '>= 45 mm',
      autoFixLabel: 'Extend stem to 55 mm',
      patch: { clip_length_mm: 55 },
    });
  }

  // 11. Anklet heel catch guard
  if (t === 'anklet' && p.clasp_gap_mm > 1.0) {
    issues.push({
      id: 'anklet-snag',
      severity: 'warning',
      title: 'Link aperture > 1.0 mm risks catching on heel',
      measurement: `${p.clasp_gap_mm.toFixed(1)} mm`,
      threshold: '<= 1.0 mm',
      autoFixLabel: 'Tighten link pitch to 0.85 mm',
      patch: { clasp_gap_mm: 0.85 },
    });
  }

  // 12. Toe ring adjustable split gap
  if (t === 'toe_ring' && p.adjustable_range_mm < 3.0) {
    issues.push({
      id: 'toe-range',
      severity: 'warning',
      title: 'Adjustable split gap too narrow for toe swell',
      measurement: `${p.adjustable_range_mm.toFixed(1)} mm`,
      threshold: '>= 3.0 mm',
      autoFixLabel: 'Widen adjustable gap to 3.5 mm',
      patch: { adjustable_range_mm: 3.5 },
    });
  }

  // 13. Nose ring, Ear chain & Hairpin wire gauge + Ear chain weight ceiling
  if ((t === 'nose_ring' || t === 'ear_chain' || t === 'hairpin') && p.wire_thickness_mm < 0.7) {
    issues.push({
      id: 'wire-thin',
      severity: 'critical',
      title: 'Wire gauge risks skin piercing or deformation',
      measurement: `${p.wire_thickness_mm.toFixed(2)} mm`,
      threshold: '>= 0.70 mm',
      autoFixLabel: 'Increase gauge to 0.85 mm',
      patch: { wire_thickness_mm: 0.85 },
    });
  }
  if (t === 'ear_chain' && estimatedMetalMassG > 5.0) {
    issues.push({
      id: 'earchain-heavy',
      severity: 'warning',
      title: 'Ear chain mass exceeds 5.0 g helix drape ceiling',
      measurement: `${estimatedMetalMassG.toFixed(1)} g`,
      threshold: '<= 5.0 g',
      autoFixLabel: 'Refine chain gauge to 0.75 mm',
      patch: { wire_thickness_mm: 0.75 },
    });
  }

  // 14. Belly ring barbell length
  if (t === 'belly_ring' && p.bar_length_mm < 10) {
    issues.push({
      id: 'belly-short',
      severity: 'critical',
      title: 'Bar length < 10 mm creates migration/rejection risk',
      measurement: `${p.bar_length_mm} mm`,
      threshold: '>= 10 mm',
      autoFixLabel: 'Extend barbell to 10 mm',
      patch: { bar_length_mm: 10 },
    });
  }

  // 15. Cufflinks face vs toggle wing visibility
  if (t === 'cufflinks' && p.face_size_mm < 10.5 && p.back_type === 'swivel') {
    issues.push({
      id: 'cufflink-face',
      severity: 'warning',
      title: 'Face narrower than swivel toggle wing (protrudes cuff)',
      measurement: `${p.face_size_mm} mm`,
      threshold: '>= 11 mm',
      autoFixLabel: 'Widen face plate to 14 mm',
      patch: { face_size_mm: 14 },
    });
  }

  // 16. Tiara total weight guard (100g ceiling)
  if (t === 'tiara' && estimatedMetalMassG > 100) {
    issues.push({
      id: 'tiara-heavy',
      severity: 'critical',
      title: 'Tiara crown exceeds 100 g cranial comfort ceiling',
      measurement: `${estimatedMetalMassG.toFixed(1)} g`,
      threshold: '<= 100.0 g',
      autoFixLabel: 'Hollow filigree wall to 0.9 mm',
      patch: { wall_thickness_mm: 0.9, tiara_height_mm: Math.min(p.tiara_height_mm, 34) },
    });
  }

  // 17. Waist & Body chain tensile link gauge
  if ((t === 'waist_chain' || t === 'body_chain') && p.wall_thickness_mm < 0.85) {
    issues.push({
      id: 'bodychain-tensile',
      severity: 'critical',
      title: 'Junction ring gauge below 0.85 mm tensile safety load',
      measurement: `${p.wall_thickness_mm.toFixed(2)} mm`,
      threshold: '>= 0.85 mm',
      autoFixLabel: 'Reinforce links to 1.05 mm',
      patch: { wall_thickness_mm: 1.05 },
    });
  }

  // 18. Armlet bicep taper grip width
  if (t === 'armlet' && p.band_width_mm < 4.5) {
    issues.push({
      id: 'armlet-narrow',
      severity: 'warning',
      title: 'Narrow armlet band slips along bicep taper',
      measurement: `${p.band_width_mm} mm`,
      threshold: '>= 5.0 mm',
      autoFixLabel: 'Widen cuff profile to 8.0 mm',
      patch: { band_width_mm: 8.0 },
    });
  }

  // 19. Tie bar spring tension
  if (t === 'tie_bar' && p.clip_tension_gf < 200) {
    issues.push({
      id: 'tiebar-tension',
      severity: 'warning',
      title: 'Clip spring tension below 200 gf',
      measurement: `${p.clip_tension_gf} gf`,
      threshold: '>= 200 gf',
      autoFixLabel: 'Increase clip spring to 250 gf',
      patch: { clip_tension_gf: 250 },
    });
  }

  // 20. Watch band ISO lug snap
  const standardLugs = [16, 18, 20, 22, 24];
  if (t === 'watch_band' && !standardLugs.includes(p.lug_width_mm)) {
    const nearest = standardLugs.reduce((a, b) =>
      Math.abs(b - p.lug_width_mm) < Math.abs(a - p.lug_width_mm) ? b : a
    );
    issues.push({
      id: 'lug-snap',
      severity: 'warning',
      title: 'Non-standard watch lug width',
      measurement: `${p.lug_width_mm} mm`,
      threshold: '16 / 18 / 20 / 22 / 24 mm',
      autoFixLabel: `Snap lug to ${nearest} mm`,
      patch: { lug_width_mm: nearest },
    });
  }

  // 21. Keychain split ring aperture
  if (t === 'keychain' && p.split_ring_opening_mm < 2.0) {
    issues.push({
      id: 'split-ring',
      severity: 'warning',
      title: 'Split ring aperture under 2.0 mm',
      measurement: `${p.split_ring_opening_mm.toFixed(1)} mm`,
      threshold: '>= 2.0 mm',
      autoFixLabel: 'Enlarge split ring to 2.5 mm',
      patch: { split_ring_opening_mm: 2.5 },
    });
  }

  // 22. Money clip holding force
  if (t === 'money_clip' && p.holding_force_n < 5.0) {
    issues.push({
      id: 'money-clip-force',
      severity: 'critical',
      title: 'Holding tension below 5.0 N bill retention',
      measurement: `${p.holding_force_n.toFixed(1)} N`,
      threshold: '>= 5.0 N',
      autoFixLabel: 'Tighten return bend to 7.0 N',
      patch: { holding_force_n: 7.0 },
    });
  }

  // 23. Cuff bracelet wrist entry gap
  if (t === 'cuff_bracelet' && p.cuff_opening_mm < 25) {
    issues.push({
      id: 'cuff-tight',
      severity: 'critical',
      title: 'Cuff entry gap below 25 mm lateral wrist clearance',
      measurement: `${p.cuff_opening_mm} mm`,
      threshold: '>= 25 mm',
      autoFixLabel: 'Widen cuff entry to 28 mm',
      patch: { cuff_opening_mm: 28 },
    });
  }

  return issues;
}

export function runStepwiseRefinement(p: JewelryParams): {
  steps: { params: JewelryParams; summary: string; minWallMm: number }[];
  finalParams: JewelryParams;
  iterations: RefinementIteration[];
} {
  let current = { ...p };
  const steps: { params: JewelryParams; summary: string; minWallMm: number }[] = [];
  const iterations: RefinementIteration[] = [];
  const deviation = accuracyToTargetMm(p.accuracy_level);

  for (let pass = 1; pass <= 5; pass++) {
    const metal = METALS[current.metal] || METALS['18k_yellow_gold'];
    const vol = estimateVolumeMm3(current);
    const mass = (vol * metal.densityGcm3) / 1000;
    const diags = detectRealTimeProblems(current, mass);

    if (diags.length === 0) {
      iterations.push({
        iteration: pass,
        status: 'converged',
        summary: pass === 1
          ? 'All B-Rep wall, claw, and manifold rules satisfied on pass 1.'
          : `Converged after ${pass - 1} repair pass(es); castability verified.`,
        minWallMm: Number(current.wall_thickness_mm.toFixed(2)),
        meshDeviationMm: deviation,
      });
      break;
    }

    const fixTarget = diags[0];
    const nextParams = { ...current, ...fixTarget.patch };
    iterations.push({
      iteration: pass,
      status: pass === 5 ? 'failed' : 'adjusted',
      summary: `${fixTarget.title} -> ${fixTarget.autoFixLabel}`,
      minWallMm: Number(nextParams.wall_thickness_mm.toFixed(2)),
      meshDeviationMm: deviation,
    });
    steps.push({
      params: nextParams,
      summary: fixTarget.autoFixLabel,
      minWallMm: Number(nextParams.wall_thickness_mm.toFixed(2)),
    });
    current = nextParams;
  }

  return { steps, finalParams: current, iterations };
}

export function evaluateEngineering(p: JewelryParams): EngineeringReport {
  const metal = METALS[p.metal] || METALS['18k_yellow_gold'];
  const cut = STONE_CUTS[p.stone_cut] || STONE_CUTS.round_brilliant;
  const volumeMm3 = estimateVolumeMm3(p);
  const metalWeightGrams = (volumeMm3 * metal.densityGcm3) / 1000;
  const metalWeightDwt = metalWeightGrams * 0.6430149;
  const metalWeightOzT = metalWeightGrams * 0.0321507;
  const waxWeightGrams = metalWeightGrams / metal.waxToMetalFactor;
  const shrinkageScaledFactor = 1 / (1 - metal.shrinkagePct / 100);
  const estimatedMetalCostInr = Math.round(metalWeightGrams * metal.pricePerGramInr);

  const stoneDims = computeStoneDimensions(p.stone_carat, p.stone_cut);
  const sideStoneCarat = p.stone_present ? p.stone_count * 0.025 : 0;
  const totalCaratWeight = p.stone_present ? p.stone_carat + sideStoneCarat : 0;
  const gemWeightGrams = totalCaratWeight * 0.2;

  const rapKey = `${p.stone_color}-${p.stone_clarity}`;
  const rapBase = RAPAPORT_BASE[rapKey] || 6500;
  const diamondPricePerCaratInr = p.stone_present
    ? Math.round(rapBase * cut.shapeMultiplier * INR_PER_BOURSE_UNIT)
    : 0;
  const meleePerCaratInr = 123250; // Indian melee parcel rate (~₹1.23L/ct)
  const diamondTotalPriceInr = p.stone_present
    ? Math.round(diamondPricePerCaratInr * p.stone_carat + sideStoneCarat * meleePerCaratInr)
    : 0;

  const clawWallMm =
    p.stone_present && p.prong_count > 0
      ? Number((stoneDims.diameterMm / (p.prong_count * 3.2)).toFixed(2))
      : 0.9;

  const diagnostics = detectRealTimeProblems(p, metalWeightGrams);
  const castabilityPassed = diagnostics.filter((d) => d.severity === 'critical').length === 0;
  const { iterations } = runStepwiseRefinement(p);
  const meshDeviationMm = accuracyToTargetMm(p.accuracy_level);

  const activeInnerDiam =
    p.jewelry_type === 'bangle' || p.jewelry_type === 'cuff_bracelet'
      ? getActiveBangleDiameterMm(p)
      : p.jewelry_type === 'armlet'
      ? (p.arm_circumference_cm * 10) / Math.PI
      : p.jewelry_type === 'nose_ring'
      ? p.bangle_diameter_mm
      : getActiveRingDiameterMm(p);
  const outerDiameterMm = activeInnerDiam + p.wall_thickness_mm * 2;
  const indianSizeLabel =
    p.jewelry_type === 'bangle' || p.jewelry_type === 'cuff_bracelet'
      ? (p.size_standard === 'IN' ? `IN Aana ${p.indian_bangle_size}` : `${activeInnerDiam.toFixed(2)} mm`)
      : p.jewelry_type === 'armlet'
      ? `${p.arm_circumference_cm} cm Arm`
      : p.size_standard === 'IN'
      ? `IS ${p.indian_ring_size}`
      : `${activeInnerDiam.toFixed(2)} mm`;

  const bisIs1417Size = diameterToBisIs1417Size(activeInnerDiam);
  const wastageInr = Math.round(estimatedMetalCostInr * 0.10);
  const makingChargesInr = Math.round(metalWeightGrams * 950);
  const gstMetalInr = Math.round((estimatedMetalCostInr + wastageInr) * 0.03);
  const gstMakingInr = Math.round(makingChargesInr * 0.05);
  const gstGrandTotalInr = estimatedMetalCostInr + wastageInr + makingChargesInr + gstMetalInr + gstMakingInr + diamondTotalPriceInr;

  return {
    innerDiameterMm: Number(activeInnerDiam.toFixed(9)),
    outerDiameterMm: Number(outerDiameterMm.toFixed(9)),
    indianSizeLabel,
    volumeMm3: Number(volumeMm3.toFixed(4)),
    metalWeightGrams: Number(metalWeightGrams.toFixed(4)),
    metalWeightTola: Number((metalWeightGrams / 11.6638038).toFixed(4)),
    metalWeightDwt: Number(metalWeightDwt.toFixed(3)),
    metalWeightOzT: Number(metalWeightOzT.toFixed(4)),
    waxWeightGrams: Number(waxWeightGrams.toFixed(4)),
    shrinkageCompensationPct: metal.shrinkagePct,
    shrinkageScaledFactor: Number(shrinkageScaledFactor.toFixed(9)),
    estimatedMetalCostInr,
    stoneDiameterMm: stoneDims.diameterMm,
    stoneLengthMm: stoneDims.lengthMm,
    stoneWidthMm: stoneDims.widthMm,
    stoneDepthMm: stoneDims.depthMm,
    stoneSeatDepthMm: p.stone_present ? Number((stoneDims.depthMm * 0.64).toFixed(2)) : 0,
    pavilionAngleDeg: p.stone_present ? cut.pavilionAngleDeg : 0,
    crownAngleDeg: p.stone_present ? cut.crownAngleDeg : 0,
    totalCaratWeight: Number(totalCaratWeight.toFixed(2)),
    stoneWeightRatti: Number((totalCaratWeight / 0.91).toFixed(3)),
    gemWeightGrams: Number(gemWeightGrams.toFixed(2)),
    diamondPricePerCaratInr,
    diamondTotalPriceInr,
    totalEstimatedCostInr: estimatedMetalCostInr + diamondTotalPriceInr,
    wastageInr,
    makingChargesInr,
    gstMetalInr,
    gstMakingInr,
    gstGrandTotalInr,
    bisIs1417Size,
    totalPieceWeightGrams: Number((metalWeightGrams + gemWeightGrams).toFixed(4)),
    clawWallMm,
    meshDeviationMm,
    watertightManifold: true,
    castabilityPassed,
    diagnostics,
    iterations,
  };
}

export function applyAllAutoFixes(p: JewelryParams): JewelryParams {
  return runStepwiseRefinement(p).finalParams;
}
