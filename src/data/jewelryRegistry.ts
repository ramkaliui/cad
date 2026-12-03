export type JewelryTypeId =
  | 'ring'
  | 'necklace'
  | 'choker'
  | 'pendant'
  | 'earring'
  | 'bangle'
  | 'bracelet'
  | 'brooch'
  | 'anklet'
  | 'toe_ring'
  | 'nose_ring'
  | 'belly_ring'
  | 'ear_chain'
  | 'cufflinks'
  | 'tie_bar'
  | 'tie_pin'
  | 'hairpin'
  | 'tiara'
  | 'waist_chain'
  | 'armlet'
  | 'body_chain'
  | 'watch_band'
  | 'keychain'
  | 'money_clip'
  | 'cuff_bracelet';

export type MetalCode =
  | '22k_indian_916'
  | '24k_pure_gold'
  | '18k_yellow_gold'
  | '18k_white_gold'
  | '18k_rose_gold'
  | '14k_yellow_gold'
  | '14k_rose_gold'
  | '9k_yellow_gold'
  | 'platinum_950'
  | 'palladium_950'
  | 'sterling_silver';

export type StoneCut =
  | 'round_brilliant'
  | 'oval'
  | 'emerald'
  | 'pear'
  | 'princess'
  | 'cushion'
  | 'marquise'
  | 'radiant'
  | 'asscher'
  | 'heart'
  | 'baguette'
  | 'trillion';

export type SettingType =
  | 'prong'
  | 'bezel'
  | 'halo'
  | 'cluster'
  | 'pave'
  | 'channel'
  | 'tension';

export type BandProfile =
  | 'court'
  | 'flat'
  | 'D-shape'
  | 'knife-edge'
  | 'comfort-fit';

export type ExportFormat =
  | 'stl'
  | 'step'
  | 'rhino'
  | 'obj'
  | 'glb'
  | 'svg'
  | 'dxf'
  | 'pdf'
  | 'zip';

export type AccuracyLevel = 'draft' | 'standard' | 'ultra' | 'nano';
export type SizeStandard = 'IN' | 'US';
export type GemSpecies =
  | 'diamond_heera'
  | 'moissanite'
  | 'ruby_manikya'
  | 'emerald_panna'
  | 'sapphire_neelam'
  | 'yellow_sapphire_pukhraj'
  | 'polki_uncut'
  | 'pearl_moti'
  | 'amethyst'
  | 'topaz'
  | 'garnet'
  | 'peridot';

export const GEM_SPECIES_LABELS: Record<GemSpecies, string> = {
  diamond_heera: 'Diamond (Heera · IOR 2.42)',
  moissanite: 'Moissanite SiC (IOR 2.65)',
  ruby_manikya: 'Ruby (Manikya · IOR 1.77)',
  emerald_panna: 'Emerald (Panna · IOR 1.58)',
  sapphire_neelam: 'Blue Sapphire (Neelam · IOR 1.77)',
  yellow_sapphire_pukhraj: 'Yellow Sapphire (Pukhraj · IOR 1.77)',
  polki_uncut: 'Polki Uncut Diamond (IOR 2.41)',
  pearl_moti: 'South Sea Pearl (Moti · IOR 1.53)',
  amethyst: 'Amethyst (Jamunia · IOR 1.54)',
  topaz: 'Imperial / Blue Topaz (IOR 1.62)',
  garnet: 'Almandine Garnet (Tamda · IOR 1.74)',
  peridot: 'Peridot (Zabarjad · IOR 1.67)',
};

export interface MetalSpec {
  code: MetalCode;
  label: string;
  shortLabel: string;
  densityGcm3: number;
  waxToMetalFactor: number;
  shrinkagePct: number;
  pricePerGramInr: number;
  hexColor: string;
  roughness: number;
  metalness: number;
}

export const METALS: Record<MetalCode, MetalSpec> = {
  '22k_indian_916': {
    code: '22k_indian_916',
    label: '22K Gold (BIS 916)',
    shortLabel: '22K 916',
    densityGcm3: 17.75,
    waxToMetalFactor: 18.35,
    shrinkagePct: 2.55,
    pricePerGramInr: 7250,
    hexColor: '#F1C232',
    roughness: 0.13,
    metalness: 0.99,
  },
  '18k_yellow_gold': {
    code: '18k_yellow_gold',
    label: '18K Yellow Gold (750)',
    shortLabel: '18K YG',
    densityGcm3: 15.5,
    waxToMetalFactor: 16.25,
    shrinkagePct: 2.5,
    pricePerGramInr: 5950,
    hexColor: '#E5BD5B',
    roughness: 0.14,
    metalness: 0.98,
  },
  '18k_white_gold': {
    code: '18k_white_gold',
    label: '18K White Gold (750)',
    shortLabel: '18K WG',
    densityGcm3: 15.8,
    waxToMetalFactor: 16.95,
    shrinkagePct: 2.6,
    pricePerGramInr: 6050,
    hexColor: '#E6E8EC',
    roughness: 0.12,
    metalness: 0.98,
  },
  '14k_yellow_gold': {
    code: '14k_yellow_gold',
    label: '14K Yellow Gold (585)',
    shortLabel: '14K YG',
    densityGcm3: 13.5,
    waxToMetalFactor: 15.1,
    shrinkagePct: 2.4,
    pricePerGramInr: 4650,
    hexColor: '#DFB968',
    roughness: 0.16,
    metalness: 0.96,
  },
  '14k_rose_gold': {
    code: '14k_rose_gold',
    label: '14K Rose Gold (585)',
    shortLabel: '14K RG',
    densityGcm3: 13.5,
    waxToMetalFactor: 15.1,
    shrinkagePct: 2.4,
    pricePerGramInr: 4700,
    hexColor: '#E0A38D',
    roughness: 0.15,
    metalness: 0.96,
  },
  platinum_950: {
    code: 'platinum_950',
    label: 'Platinum 950',
    shortLabel: 'PT 950',
    densityGcm3: 20.7,
    waxToMetalFactor: 21.4,
    shrinkagePct: 2.2,
    pricePerGramInr: 3150,
    hexColor: '#D6D9DF',
    roughness: 0.18,
    metalness: 0.98,
  },
  sterling_silver: {
    code: 'sterling_silver',
    label: 'Sterling Silver 925',
    shortLabel: 'AG 925',
    densityGcm3: 10.36,
    waxToMetalFactor: 11.2,
    shrinkagePct: 2.8,
    pricePerGramInr: 98,
    hexColor: '#F0F2F5',
    roughness: 0.16,
    metalness: 0.97,
  },
  palladium_950: {
    code: 'palladium_950',
    label: 'Palladium 950',
    shortLabel: 'PD 950',
    densityGcm3: 11.0,
    waxToMetalFactor: 12.5,
    shrinkagePct: 2.3,
    pricePerGramInr: 2850,
    hexColor: '#CFD4DC',
    roughness: 0.17,
    metalness: 0.97,
  },
  '24k_pure_gold': {
    code: '24k_pure_gold',
    label: '24K Pure Gold (999)',
    shortLabel: '24K AU',
    densityGcm3: 19.32,
    waxToMetalFactor: 20.05,
    shrinkagePct: 2.5,
    pricePerGramInr: 7900,
    hexColor: '#F2C744',
    roughness: 0.12,
    metalness: 1.0,
  },
  '18k_rose_gold': {
    code: '18k_rose_gold',
    label: '18K Rose Gold (750)',
    shortLabel: '18K RG',
    densityGcm3: 15.35,
    waxToMetalFactor: 16.05,
    shrinkagePct: 2.5,
    pricePerGramInr: 5980,
    hexColor: '#E59F87',
    roughness: 0.14,
    metalness: 0.98,
  },
  '9k_yellow_gold': {
    code: '9k_yellow_gold',
    label: '9K Yellow Gold (BIS 375)',
    shortLabel: '9K YG',
    densityGcm3: 11.45,
    waxToMetalFactor: 12.1,
    shrinkagePct: 2.45,
    pricePerGramInr: 2980,
    hexColor: '#D6B773',
    roughness: 0.17,
    metalness: 0.95,
  },
};

export interface StoneCutSpec {
  id: StoneCut;
  label: string;
  shapeMultiplier: number;
  lengthToWidth: number;
  depthRatio: number;
  tablePct: number;
  facets: number;
  pavilionAngleDeg: number;
  crownAngleDeg: number;
}

export const STONE_CUTS: Record<StoneCut, StoneCutSpec> = {
  round_brilliant: { id: 'round_brilliant', label: 'Round Brilliant', shapeMultiplier: 1.0, lengthToWidth: 1.0, depthRatio: 0.615, tablePct: 57, facets: 58, pavilionAngleDeg: 40.8, crownAngleDeg: 34.5 },
  oval: { id: 'oval', label: 'Oval', shapeMultiplier: 0.85, lengthToWidth: 1.38, depthRatio: 0.62, tablePct: 55, facets: 56, pavilionAngleDeg: 41.0, crownAngleDeg: 34.0 },
  emerald: { id: 'emerald', label: 'Emerald', shapeMultiplier: 0.7, lengthToWidth: 1.4, depthRatio: 0.65, tablePct: 60, facets: 50, pavilionAngleDeg: 42.5, crownAngleDeg: 32.0 },
  pear: { id: 'pear', label: 'Pear', shapeMultiplier: 0.8, lengthToWidth: 1.5, depthRatio: 0.62, tablePct: 56, facets: 58, pavilionAngleDeg: 40.6, crownAngleDeg: 34.0 },
  princess: { id: 'princess', label: 'Princess', shapeMultiplier: 0.75, lengthToWidth: 1.0, depthRatio: 0.72, tablePct: 68, facets: 76, pavilionAngleDeg: 43.2, crownAngleDeg: 35.5 },
  cushion: { id: 'cushion', label: 'Cushion', shapeMultiplier: 0.78, lengthToWidth: 1.08, depthRatio: 0.64, tablePct: 60, facets: 58, pavilionAngleDeg: 41.2, crownAngleDeg: 34.2 },
  marquise: { id: 'marquise', label: 'Marquise', shapeMultiplier: 0.75, lengthToWidth: 1.9, depthRatio: 0.6, tablePct: 58, facets: 58, pavilionAngleDeg: 40.5, crownAngleDeg: 33.8 },
  radiant: { id: 'radiant', label: 'Radiant', shapeMultiplier: 0.72, lengthToWidth: 1.25, depthRatio: 0.66, tablePct: 64, facets: 70, pavilionAngleDeg: 42.0, crownAngleDeg: 34.8 },
  asscher: { id: 'asscher', label: 'Asscher', shapeMultiplier: 0.7, lengthToWidth: 1.0, depthRatio: 0.72, tablePct: 62, facets: 58, pavilionAngleDeg: 43.0, crownAngleDeg: 35.0 },
  heart: { id: 'heart', label: 'Heart', shapeMultiplier: 0.68, lengthToWidth: 1.0, depthRatio: 0.6, tablePct: 58, facets: 59, pavilionAngleDeg: 40.4, crownAngleDeg: 33.5 },
  baguette: { id: 'baguette', label: 'Baguette', shapeMultiplier: 0.65, lengthToWidth: 2.0, depthRatio: 0.55, tablePct: 70, facets: 14, pavilionAngleDeg: 39.5, crownAngleDeg: 30.0 },
  trillion: { id: 'trillion', label: 'Trillion', shapeMultiplier: 0.72, lengthToWidth: 1.0, depthRatio: 0.48, tablePct: 58, facets: 31, pavilionAngleDeg: 38.2, crownAngleDeg: 31.5 },
};

export const SETTING_LABELS: Record<SettingType, string> = {
  prong: '4/6-Prong Claw',
  bezel: 'Full Bezel',
  halo: 'Pavé Halo',
  cluster: 'Floral Cluster',
  pave: 'Micro-Pavé',
  channel: 'Channel Set',
  tension: 'Tension Mount',
};

export interface QuestionField {
  id: string;
  label: string;
  type: 'select' | 'number' | 'text' | 'toggle';
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  defaultValue: unknown;
  condition?: (params: JewelryParams) => boolean;
}

export interface JewelryTypeSpec {
  id: JewelryTypeId;
  name: string;
  category: string;
  subtypes: string[];
  priorityExports: ExportFormat[];
  exportNotes: string;
  voiceHints: string[];
  defaultParams: Partial<JewelryParams>;
  fields: QuestionField[];
}

export interface JewelryParams {
  jewelry_type: JewelryTypeId;
  subtype: string;
  metal: MetalCode;
  finish: 'high_polish' | 'matte' | 'brushed' | 'hammered' | 'sandblasted' | 'rhodium_plated';
  stone_present: boolean;
  stone_cut: StoneCut;
  gem_species: GemSpecies;
  stone_carat: number;
  stone_count: number;
  stone_color: 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J';
  stone_clarity: 'FL' | 'IF' | 'VVS1' | 'VVS2' | 'VS1' | 'VS2' | 'SI1' | 'SI2';
  setting_type: SettingType;
  prong_count: number;
  engraving: string;
  accuracy_level: AccuracyLevel;
  size_standard: SizeStandard;
  indian_ring_size: string;
  indian_bangle_size: '2-2' | '2-4' | '2-6' | '2-8' | '2-10' | '2-12' | 'custom';
  milgrain_beading: boolean;
  gallery_rail: boolean;
  // Type-specific geometric parameters
  ring_size: string;
  band_width_mm: number;
  wall_thickness_mm: number;
  band_profile: BandProfile;
  shoulder_style: 'plain' | 'pave' | 'channel' | 'twisted';
  chain_length_cm: number;
  chain_style: 'cable' | 'curb' | 'box' | 'snake' | 'rope' | 'figaro' | 'wheat';
  clasp_type: 'lobster' | 'spring_ring' | 'box' | 'toggle' | 'magnetic';
  clasp_gap_mm: number;
  pendant_height_mm: number;
  pendant_width_mm: number;
  bail_inner_mm: number;
  bail_type: 'single_bail' | 'double_bail' | 'hidden_bail' | 'enhancer';
  earring_style: 'stud' | 'hoop' | 'drop' | 'dangle' | 'chandelier' | 'huggie' | 'ear_cuff' | 'ear_climber' | 'ear_threader' | 'jhumka' | 'chandbali';
  drop_length_mm: number;
  post_diameter_mm: number;
  backing_type: 'push_back' | 'screw_back' | 'lever_back' | 'threaded' | 'omega';
  bangle_diameter_mm: number;
  bangle_width_mm: number;
  opening_type: 'closed' | 'hinged' | 'cuff' | 'torque';
  cuff_opening_mm: number;
  pin_diameter_mm: number;
  wire_thickness_mm: number;
  bar_length_mm: number;
  gauge: '14G' | '16G';
  face_size_mm: number;
  face_shape: 'round' | 'square' | 'oval' | 'rectangular' | 'hexagonal';
  back_type: 'stud' | 'chain' | 'toggle' | 'swivel' | 'fixed_back';
  clip_length_mm: number;
  clip_tension_gf: number;
  hairpin_length_mm: number;
  tiara_circumference_mm: number;
  tiara_height_mm: number;
  waist_circumference_cm: number;
  arm_circumference_cm: number;
  lug_width_mm: number;
  split_ring_opening_mm: number;
  holding_force_n: number;
  adjustable_range_mm: number;
}

export const DEFAULT_PARAMS: JewelryParams = {
  jewelry_type: 'ring',
  subtype: 'solitaire',
  metal: '22k_indian_916',
  finish: 'high_polish',
  stone_present: true,
  stone_cut: 'round_brilliant',
  gem_species: 'diamond_heera',
  stone_carat: 1.25,
  stone_count: 12,
  stone_color: 'G',
  stone_clarity: 'VS1',
  setting_type: 'prong',
  prong_count: 4,
  engraving: '',
  accuracy_level: 'standard',
  size_standard: 'IN',
  indian_ring_size: '16',
  indian_bangle_size: '2-6',
  milgrain_beading: false,
  gallery_rail: true,
  ring_size: '7',
  band_width_mm: 2.2,
  wall_thickness_mm: 1.6,
  band_profile: 'court',
  shoulder_style: 'pave',
  chain_length_cm: 45,
  chain_style: 'cable',
  clasp_type: 'lobster',
  clasp_gap_mm: 2.2,
  pendant_height_mm: 24,
  pendant_width_mm: 16,
  bail_inner_mm: 3.5,
  bail_type: 'single_bail',
  earring_style: 'drop',
  drop_length_mm: 24,
  post_diameter_mm: 0.9,
  backing_type: 'screw_back',
  bangle_diameter_mm: 60.325,
  bangle_width_mm: 6.5,
  opening_type: 'hinged',
  cuff_opening_mm: 28,
  pin_diameter_mm: 0.85,
  wire_thickness_mm: 0.85,
  bar_length_mm: 10,
  gauge: '14G',
  face_size_mm: 14,
  face_shape: 'round',
  back_type: 'swivel',
  clip_length_mm: 54,
  clip_tension_gf: 260,
  hairpin_length_mm: 95,
  tiara_circumference_mm: 160,
  tiara_height_mm: 38,
  waist_circumference_cm: 76,
  arm_circumference_cm: 28,
  lug_width_mm: 20,
  split_ring_opening_mm: 2.5,
  holding_force_n: 7.5,
  adjustable_range_mm: 4.0,
};

export const INDIAN_BANGLE_DIAMETER_MM: Record<string, number> = {
  '2-2': 53.975,
  '2-4': 57.15,
  '2-6': 60.325,
  '2-8': 63.5,
  '2-10': 66.675,
  '2-12': 69.85,
};

export function indianRingSizeToDiameterMm(indianSize: string): number {
  const num = Math.max(1, Math.min(30, parseFloat(indianSize) || 16));
  const circumferenceMm = 39.0 + num; // Indian Standard IS 4940: Size 1 = 40.0 mm .. Size 30 = 69.0 mm
  return Number((circumferenceMm / Math.PI).toFixed(9));
}

export function usToIndianRingSize(usSize: string): string {
  const diam = 11.63 + (parseFloat(usSize) || 7) * 0.8128;
  const circ = diam * Math.PI;
  const indian = Math.max(1, Math.min(30, Math.round(circ - 39.0)));
  return String(indian);
}

export function ringSizeToDiameterMm(sizeCode: string): number {
  if (/^IN[- ]?/i.test(sizeCode)) {
    return indianRingSizeToDiameterMm(sizeCode.replace(/^IN[- ]?/i, ''));
  }
  const num = parseFloat(sizeCode) || 7;
  return Number((11.63 + num * 0.8128).toFixed(9));
}

export function getActiveRingDiameterMm(p: Pick<JewelryParams, 'size_standard' | 'indian_ring_size' | 'ring_size'>): number {
  if (p.size_standard === 'IN') {
    return indianRingSizeToDiameterMm(p.indian_ring_size || '16');
  }
  return ringSizeToDiameterMm(p.ring_size || '7');
}

export function getActiveBangleDiameterMm(
  p: Pick<JewelryParams, 'size_standard' | 'indian_bangle_size' | 'bangle_diameter_mm'>
): number {
  if (p.size_standard === 'IN' && p.indian_bangle_size && p.indian_bangle_size !== 'custom') {
    return INDIAN_BANGLE_DIAMETER_MM[p.indian_bangle_size] || p.bangle_diameter_mm;
  }
  return p.bangle_diameter_mm;
}

export const JEWELRY_TYPES: JewelryTypeSpec[] = [
  {
    id: 'ring',
    name: 'Ring',
    category: 'Ring',
    subtypes: ['solitaire', 'maharaja', 'rajwadi_dome', 'kundan_polki', 'navratna', 'signet', 'split_shank', 'cathedral', 'halo', 'three-stone', 'eternity', 'cocktail', 'indian_bridal', 'wedding'],
    priorityExports: ['stl', 'rhino', 'step', 'pdf'],
    exportNotes: 'Precision investment casting profile (Indian IS 4940 1–30 Sizing)',
    voiceHints: ['maharaja ring', 'make the band thicker', 'add a halo', 'indian size 16'],
    defaultParams: { band_width_mm: 2.2, wall_thickness_mm: 1.6, stone_present: true, setting_type: 'prong' },
    fields: [
      { id: 'indian_ring_size', label: 'Indian Ring Size (IS 1–30)', type: 'select', defaultValue: '16', condition: (p) => p.size_standard === 'IN', options: Array.from({ length: 30 }, (_, i) => String(i + 1)).map((v) => ({ value: v, label: `IS ${v} (${(39 + Number(v)).toFixed(0)}mm · ${indianRingSizeToDiameterMm(v).toFixed(2)} mm Ø)` })) },
      { id: 'ring_size', label: 'Ring Size (US)', type: 'select', defaultValue: '7', condition: (p) => p.size_standard === 'US', options: ['3','3.5','4','4.5','5','5.5','6','6.5','7','7.5','8','8.5','9','9.5','10','10.5','11','12','13'].map((v) => ({ value: v, label: `US ${v} (${ringSizeToDiameterMm(v).toFixed(2)} mm Ø)` })) },
      { id: 'band_width_mm', label: 'Band Width', type: 'number', min: 0.5, max: 14, step: 0.1, unit: 'mm', defaultValue: 2.2 },
      { id: 'wall_thickness_mm', label: 'Shank Wall Thickness', type: 'number', min: 0.4, max: 5.0, step: 0.1, unit: 'mm', defaultValue: 1.6 },
      { id: 'band_profile', label: 'Band Profile', type: 'select', defaultValue: 'court', options: [{ value: 'court', label: 'Court' }, { value: 'comfort-fit', label: 'Comfort Fit' }, { value: 'flat', label: 'Flat Band' }, { value: 'D-shape', label: 'D-Shape' }, { value: 'knife-edge', label: 'Knife Edge' }] },
      { id: 'shoulder_style', label: 'Shoulder Style', type: 'select', defaultValue: 'pave', options: [{ value: 'plain', label: 'Plain Cathedral' }, { value: 'pave', label: 'Pavé Set' }, { value: 'channel', label: 'Channel Set' }, { value: 'twisted', label: 'Twisted Rope' }] },
      { id: 'prong_count', label: 'Prong Count', type: 'number', min: 3, max: 8, step: 1, defaultValue: 4, condition: (p) => p.stone_present && (p.setting_type === 'prong' || p.setting_type === 'halo') },
    ],
  },
  {
    id: 'necklace',
    name: 'Necklace',
    category: 'Neck',
    subtypes: ['chain', 'mangalsutra', 'vati_mangalsutra', 'maharani_haar', 'haar_rani', 'temple_kasu', 'jadau_choker', 'pendant', 'station', 'lariat'],
    priorityExports: ['rhino', 'step', 'pdf', 'dxf'],
    exportNotes: 'DXF for clasp spring fabrication + articulated link count',
    voiceHints: ['make it shorter', 'use a rope chain', 'mangalsutra style'],
    defaultParams: { chain_length_cm: 45, wall_thickness_mm: 1.2, stone_count: 5 },
    fields: [
      { id: 'chain_length_cm', label: 'Chain Length', type: 'number', min: 35, max: 65, step: 1, unit: 'cm', defaultValue: 45 },
      { id: 'chain_style', label: 'Chain Style', type: 'select', defaultValue: 'cable', options: ['cable','curb','box','snake','rope','figaro','wheat'].map((v) => ({ value: v, label: v.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) })) },
      { id: 'clasp_type', label: 'Clasp Type', type: 'select', defaultValue: 'lobster', options: ['lobster','spring_ring','box','toggle','magnetic'].map((v) => ({ value: v, label: v.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) })) },
      { id: 'clasp_gap_mm', label: 'Clasp Opening Gap', type: 'number', min: 0.8, max: 4.5, step: 0.1, unit: 'mm', defaultValue: 2.2 },
      { id: 'wall_thickness_mm', label: 'Link Wire Gauge', type: 'number', min: 0.4, max: 4.0, step: 0.1, unit: 'mm', defaultValue: 1.2 },
    ],
  },
  {
    id: 'choker',
    name: 'Choker',
    category: 'Neck',
    subtypes: ['ribbon', 'jadau_choker', 'kundan_collar', 'chain', 'pearl', 'gemstone'],
    priorityExports: ['stl', 'rhino', 'pdf'],
    exportNotes: 'Ergonomic cervical curve profile',
    voiceHints: ['convert to hinged', 'widen band', 'change to white gold'],
    defaultParams: { chain_length_cm: 37, band_width_mm: 5.5, wall_thickness_mm: 1.4, opening_type: 'hinged' },
    fields: [
      { id: 'chain_length_cm', label: 'Choker Circumference', type: 'number', min: 32, max: 42, step: 0.5, unit: 'cm', defaultValue: 37 },
      { id: 'band_width_mm', label: 'Collar Width', type: 'number', min: 2, max: 20, step: 0.5, unit: 'mm', defaultValue: 5.5 },
      { id: 'opening_type', label: 'Articulation', type: 'select', defaultValue: 'hinged', options: [{ value: 'hinged', label: 'Hinged Collar' }, { value: 'closed', label: 'Rigid Closed' }, { value: 'cuff', label: 'Open Torque' }] },
      { id: 'wall_thickness_mm', label: 'Wall Thickness', type: 'number', min: 0.5, max: 4.0, step: 0.1, unit: 'mm', defaultValue: 1.4 },
    ],
  },
  {
    id: 'pendant',
    name: 'Pendant',
    category: 'Neck',
    subtypes: ['solitaire', 'maang_tikka', 'mangalsutra_pendant', 'temple_lakshmi', 'locket', 'charm', 'coin', 'religious'],
    priorityExports: ['stl', 'rhino', 'glb'],
    exportNotes: 'Bail clearance engineered for heavy chains + GLB retail preview',
    voiceHints: ['enlarge bail', 'make it oval', 'change to bezel'],
    defaultParams: { pendant_height_mm: 24, pendant_width_mm: 16, bail_inner_mm: 3.5, wall_thickness_mm: 1.5 },
    fields: [
      { id: 'pendant_height_mm', label: 'Pendant Height', type: 'number', min: 8, max: 80, step: 1, unit: 'mm', defaultValue: 24 },
      { id: 'pendant_width_mm', label: 'Pendant Width', type: 'number', min: 6, max: 60, step: 1, unit: 'mm', defaultValue: 16 },
      { id: 'bail_type', label: 'Bail Style', type: 'select', defaultValue: 'single_bail', options: ['single_bail','double_bail','hidden_bail','enhancer'].map((v) => ({ value: v, label: v.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) })) },
      { id: 'bail_inner_mm', label: 'Bail Inner Diameter', type: 'number', min: 1.0, max: 8.0, step: 0.2, unit: 'mm', defaultValue: 3.5 },
      { id: 'wall_thickness_mm', label: 'Frame Thickness', type: 'number', min: 0.5, max: 5.0, step: 0.1, unit: 'mm', defaultValue: 1.5 },
    ],
  },
  {
    id: 'earring',
    name: 'Earring',
    category: 'Ear',
    subtypes: ['stud', 'jhumka', 'kundan_jhumka', 'nizam_jhumka', 'chandbali', 'kundan_chandbali', 'kashmiri_dejhoor', 'hoop', 'drop', 'dangle', 'chandelier', 'huggie'],
    priorityExports: ['stl', 'glb', 'rhino'],
    exportNotes: 'Lobe post gauge + drop center-of-mass balance + WebAR GLB',
    voiceHints: ['jhumka style', 'make the hoop bigger', 'change to screw back'],
    defaultParams: { earring_style: 'drop', drop_length_mm: 24, post_diameter_mm: 0.9, backing_type: 'screw_back' },
    fields: [
      { id: 'earring_style', label: 'Earring Style', type: 'select', defaultValue: 'drop', options: ['stud','jhumka','chandbali','hoop','drop','dangle','chandelier','huggie','ear_cuff','ear_climber','ear_threader'].map((v) => ({ value: v, label: v.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) })) },
      { id: 'drop_length_mm', label: 'Drop / Hoop Size', type: 'number', min: 5, max: 80, step: 1, unit: 'mm', defaultValue: 24 },
      { id: 'post_diameter_mm', label: 'Ear Post Gauge', type: 'number', min: 0.5, max: 1.6, step: 0.05, unit: 'mm', defaultValue: 0.9 },
      { id: 'backing_type', label: 'Backing Mechanism', type: 'select', defaultValue: 'screw_back', options: ['push_back','screw_back','lever_back','threaded','omega'].map((v) => ({ value: v, label: v.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) })) },
    ],
  },
  {
    id: 'bangle',
    name: 'Bangle',
    category: 'Wrist',
    subtypes: ['kada_indian', 'maharaja_kada', 'rajwadi_makara', 'chooda', 'kangan', 'patla', 'closed', 'hinged', 'cuff', 'torque'],
    priorityExports: ['stl', 'rhino', 'step'],
    exportNotes: 'Indian Bangle Sizes 2-2 to 2-12 + STEP box-clasp knuckle tolerances',
    voiceHints: ['size 2-6', 'make it hinged', 'widen the band'],
    defaultParams: { bangle_diameter_mm: 60.325, indian_bangle_size: '2-6', bangle_width_mm: 6.5, wall_thickness_mm: 1.6, opening_type: 'hinged' },
    fields: [
      { id: 'indian_bangle_size', label: 'Indian Bangle Size (Aana)', type: 'select', defaultValue: '2-6', condition: (p) => p.size_standard === 'IN', options: [{ value: '2-2', label: '2-2 (2.125" / 53.98 mm)' }, { value: '2-4', label: '2-4 (2.250" / 57.15 mm)' }, { value: '2-6', label: '2-6 (2.375" / 60.33 mm)' }, { value: '2-8', label: '2-8 (2.500" / 63.50 mm)' }, { value: '2-10', label: '2-10 (2.625" / 66.68 mm)' }, { value: '2-12', label: '2-12 (2.750" / 69.85 mm)' }, { value: 'custom', label: 'Custom mm' }] },
      { id: 'bangle_diameter_mm', label: 'Inner Diameter', type: 'number', min: 48, max: 76, step: 0.5, unit: 'mm', defaultValue: 60.325, condition: (p) => p.size_standard === 'US' || p.indian_bangle_size === 'custom' },
      { id: 'bangle_width_mm', label: 'Band Width', type: 'number', min: 2, max: 25, step: 0.5, unit: 'mm', defaultValue: 6.5 },
      { id: 'wall_thickness_mm', label: 'Wall Thickness', type: 'number', min: 0.5, max: 5, step: 0.1, unit: 'mm', defaultValue: 1.6 },
      { id: 'opening_type', label: 'Opening Type', type: 'select', defaultValue: 'hinged', options: [{ value: 'closed', label: 'Closed Kada' }, { value: 'hinged', label: 'Hinged Clasp' }, { value: 'cuff', label: 'Open Cuff' }, { value: 'torque', label: 'Torque Spiral' }] },
    ],
  },
  {
    id: 'bracelet',
    name: 'Bracelet',
    category: 'Wrist',
    subtypes: ['tennis', 'tennis_bracelet', 'chain', 'cuff', 'link', 'charm', 'id', 'beaded'],
    priorityExports: ['stl', 'rhino', 'pdf'],
    exportNotes: 'Link count & articulated box clasp clearance',
    voiceHints: ['tennis bracelet', 'longer wrist length', 'box clasp'],
    defaultParams: { chain_length_cm: 18, chain_style: 'box', clasp_type: 'box', wall_thickness_mm: 1.4, stone_count: 36 },
    fields: [
      { id: 'chain_length_cm', label: 'Wrist Length', type: 'number', min: 13, max: 25, step: 0.5, unit: 'cm', defaultValue: 18 },
      { id: 'chain_style', label: 'Link Architecture', type: 'select', defaultValue: 'box', options: ['cable','curb','box','snake','rope','figaro','wheat'].map((v) => ({ value: v, label: v.replace(/\b\w/g, (c) => c.toUpperCase()) })) },
      { id: 'clasp_type', label: 'Clasp Style', type: 'select', defaultValue: 'box', options: ['lobster','spring_ring','box','toggle','magnetic'].map((v) => ({ value: v, label: v.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) })) },
      { id: 'wall_thickness_mm', label: 'Link Thickness', type: 'number', min: 0.5, max: 4.5, step: 0.1, unit: 'mm', defaultValue: 1.4 },
    ],
  },
  {
    id: 'brooch',
    name: 'Brooch',
    category: 'Adornment',
    subtypes: ['pin', 'bar', 'cluster', 'insect', 'floral', 'geometric'],
    priorityExports: ['stl', 'rhino', 'dxf'],
    exportNotes: 'DXF for pin stem & safety catch assembly',
    voiceHints: ['thicken pin', 'floral cluster', 'add emerald cut'],
    defaultParams: { pendant_height_mm: 36, pendant_width_mm: 24, pin_diameter_mm: 0.85, wall_thickness_mm: 1.5 },
    fields: [
      { id: 'pendant_height_mm', label: 'Brooch Length', type: 'number', min: 15, max: 100, step: 1, unit: 'mm', defaultValue: 36 },
      { id: 'pendant_width_mm', label: 'Brooch Width', type: 'number', min: 8, max: 65, step: 1, unit: 'mm', defaultValue: 24 },
      { id: 'pin_diameter_mm', label: 'Pin Stem Gauge', type: 'number', min: 0.4, max: 1.8, step: 0.05, unit: 'mm', defaultValue: 0.85 },
      { id: 'wall_thickness_mm', label: 'Chassis Thickness', type: 'number', min: 0.5, max: 4.0, step: 0.1, unit: 'mm', defaultValue: 1.5 },
    ],
  },
  {
    id: 'anklet',
    name: 'Anklet',
    category: 'Ankle',
    subtypes: ['payal_ghungroo', 'chain', 'beaded', 'charm', 'toe_ring_attached'],
    priorityExports: ['stl', 'rhino', 'pdf'],
    exportNotes: 'Snag-free link aperture < 1.0 mm',
    voiceHints: ['tighter chain links', '24 cm anklet', 'add charms'],
    defaultParams: { chain_length_cm: 24, chain_style: 'figaro', clasp_type: 'lobster', clasp_gap_mm: 0.9, wall_thickness_mm: 1.0 },
    fields: [
      { id: 'chain_length_cm', label: 'Anklet Length', type: 'number', min: 20, max: 30, step: 0.5, unit: 'cm', defaultValue: 24 },
      { id: 'chain_style', label: 'Chain Weave', type: 'select', defaultValue: 'figaro', options: ['cable','curb','box','snake','rope','figaro','wheat'].map((v) => ({ value: v, label: v.replace(/\b\w/g, (c) => c.toUpperCase()) })) },
      { id: 'clasp_gap_mm', label: 'Link Aperture', type: 'number', min: 0.4, max: 2.5, step: 0.1, unit: 'mm', defaultValue: 0.9 },
      { id: 'wall_thickness_mm', label: 'Wire Thickness', type: 'number', min: 0.5, max: 3.0, step: 0.1, unit: 'mm', defaultValue: 1.0 },
    ],
  },
  {
    id: 'toe_ring',
    name: 'Toe Ring (Bichiya)',
    category: 'Foot',
    subtypes: ['bichiya', 'single', 'double', 'adjustable', 'midi'],
    priorityExports: ['stl', 'rhino'],
    exportNotes: 'Micro-ring profile with ergonomic adjustable split gap',
    voiceHints: ['widen opening', 'make it double band', 'sterling silver'],
    defaultParams: { ring_size: '3', indian_ring_size: '5', band_width_mm: 2.0, wall_thickness_mm: 1.2, adjustable_range_mm: 4.0 },
    fields: [
      { id: 'indian_ring_size', label: 'Indian Toe Size (IS 1–10)', type: 'select', defaultValue: '5', condition: (p) => p.size_standard === 'IN', options: ['1','2','3','4','5','6','7','8','9','10'].map((v) => ({ value: v, label: `IS ${v} (${indianRingSizeToDiameterMm(v).toFixed(2)} mm Ø)` })) },
      { id: 'ring_size', label: 'Toe Size (US)', type: 'select', defaultValue: '3', condition: (p) => p.size_standard === 'US', options: ['1','2','3','4','5'].map((v) => ({ value: v, label: `US ${v}` })) },
      { id: 'band_width_mm', label: 'Band Width', type: 'number', min: 1.0, max: 6.0, step: 0.1, unit: 'mm', defaultValue: 2.0 },
      { id: 'adjustable_range_mm', label: 'Adjustable Gap', type: 'number', min: 1.0, max: 8.0, step: 0.5, unit: 'mm', defaultValue: 4.0 },
      { id: 'wall_thickness_mm', label: 'Wall Thickness', type: 'number', min: 0.5, max: 3.0, step: 0.1, unit: 'mm', defaultValue: 1.2 },
    ],
  },
  {
    id: 'nose_ring',
    name: 'Nose Ring (Nath)',
    category: 'Face',
    subtypes: ['nath_bridal', 'nostril', 'septum', 'hoop', 'stud', 'slave'],
    priorityExports: ['stl', 'rhino'],
    exportNotes: 'Biocompatible wire gauge & seamless clicker closure',
    voiceHints: ['8mm hoop', 'bridal nath', 'add tiny diamond'],
    defaultParams: { bangle_diameter_mm: 8, wire_thickness_mm: 0.85, stone_carat: 0.08, stone_count: 0 },
    fields: [
      { id: 'bangle_diameter_mm', label: 'Hoop Inner Diameter', type: 'number', min: 6, max: 36, step: 0.5, unit: 'mm', defaultValue: 8 },
      { id: 'wire_thickness_mm', label: 'Wire Thickness', type: 'number', min: 0.4, max: 1.6, step: 0.05, unit: 'mm', defaultValue: 0.85 },
    ],
  },
  {
    id: 'belly_ring',
    name: 'Belly Ring',
    category: 'Body',
    subtypes: ['barbell', 'curved', 'captive_bead', 'jeweled'],
    priorityExports: ['stl', 'rhino'],
    exportNotes: 'Curved barbell clearance & threaded top ball',
    voiceHints: ['12mm bar', '14G gauge', 'pear cut bottom'],
    defaultParams: { bar_length_mm: 10, gauge: '14G', stone_carat: 0.5, stone_cut: 'round_brilliant' },
    fields: [
      { id: 'bar_length_mm', label: 'Curved Bar Length', type: 'number', min: 6, max: 16, step: 0.5, unit: 'mm', defaultValue: 10 },
      { id: 'gauge', label: 'Wire Gauge', type: 'select', defaultValue: '14G', options: [{ value: '14G', label: '14G (1.6 mm)' }, { value: '16G', label: '16G (1.2 mm)' }] },
    ],
  },
  {
    id: 'ear_chain',
    name: 'Ear Chain',
    category: 'Ear',
    subtypes: ['ear_to_ear', 'helix_to_lobe', 'wrap'],
    priorityExports: ['stl', 'rhino', 'pdf'],
    exportNotes: 'Catenary drape profile & dual anchor loops',
    voiceHints: ['helix to lobe', 'thicker wire gauge', 'add pearl drops'],
    defaultParams: { chain_length_cm: 12, wire_thickness_mm: 0.85, stone_count: 6 },
    fields: [
      { id: 'chain_length_cm', label: 'Drape Span', type: 'number', min: 6, max: 24, step: 0.5, unit: 'cm', defaultValue: 12 },
      { id: 'wire_thickness_mm', label: 'Chain Wire Gauge', type: 'number', min: 0.4, max: 1.6, step: 0.05, unit: 'mm', defaultValue: 0.85 },
    ],
  },
  {
    id: 'cufflinks',
    name: 'Cufflinks',
    category: 'Formal',
    subtypes: ['stud', 'chain', 'toggle', 'swivel', 'fixed_back'],
    priorityExports: ['stl', 'rhino', 'dxf'],
    exportNotes: 'DXF vector engraving map + swivel whale-back tolerance',
    voiceHints: ['square face', 'swivel back', 'engrave initials'],
    defaultParams: { face_size_mm: 15, face_shape: 'square', back_type: 'swivel', wall_thickness_mm: 1.8 },
    fields: [
      { id: 'face_size_mm', label: 'Face Size', type: 'number', min: 8, max: 26, step: 0.5, unit: 'mm', defaultValue: 15 },
      { id: 'face_shape', label: 'Face Geometry', type: 'select', defaultValue: 'square', options: ['round','square','oval','rectangular','hexagonal'].map((v) => ({ value: v, label: v.replace(/\b\w/g, (c) => c.toUpperCase()) })) },
      { id: 'back_type', label: 'Backing Mechanism', type: 'select', defaultValue: 'swivel', options: ['stud','chain','toggle','swivel','fixed_back'].map((v) => ({ value: v, label: v.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) })) },
      { id: 'wall_thickness_mm', label: 'Bezel Wall', type: 'number', min: 0.6, max: 4.0, step: 0.1, unit: 'mm', defaultValue: 1.8 },
    ],
  },
  {
    id: 'tie_bar',
    name: 'Tie Bar',
    category: 'Formal',
    subtypes: ['clip', 'slide', 'chain'],
    priorityExports: ['stl', 'rhino', 'dxf'],
    exportNotes: 'Spring leaf tension >= 200 gf + DXF engraving',
    voiceHints: ['55mm length', 'increase clip spring', 'platinum'],
    defaultParams: { clip_length_mm: 52, band_width_mm: 6, clip_tension_gf: 260, wall_thickness_mm: 1.4, stone_present: false },
    fields: [
      { id: 'clip_length_mm', label: 'Bar Length', type: 'number', min: 35, max: 70, step: 1, unit: 'mm', defaultValue: 52 },
      { id: 'band_width_mm', label: 'Bar Width', type: 'number', min: 3, max: 12, step: 0.5, unit: 'mm', defaultValue: 6 },
      { id: 'clip_tension_gf', label: 'Spring Tension', type: 'number', min: 100, max: 450, step: 10, unit: 'gf', defaultValue: 260 },
      { id: 'wall_thickness_mm', label: 'Bar Thickness', type: 'number', min: 0.6, max: 3.5, step: 0.1, unit: 'mm', defaultValue: 1.4 },
    ],
  },
  {
    id: 'tie_pin',
    name: 'Tie Pin',
    category: 'Formal',
    subtypes: ['stick', 'chain', 'pearl_tip'],
    priorityExports: ['stl', 'rhino'],
    exportNotes: 'Head-to-stem mass ratio <= 30% prevents forward tilt',
    voiceHints: ['pearl tip', 'lighter head', '58mm pin'],
    defaultParams: { clip_length_mm: 58, pin_diameter_mm: 0.9, stone_carat: 0.35 },
    fields: [
      { id: 'clip_length_mm', label: 'Pin Length', type: 'number', min: 45, max: 75, step: 1, unit: 'mm', defaultValue: 58 },
      { id: 'pin_diameter_mm', label: 'Stem Gauge', type: 'number', min: 0.5, max: 1.5, step: 0.05, unit: 'mm', defaultValue: 0.9 },
    ],
  },
  {
    id: 'hairpin',
    name: 'Hairpin',
    category: 'Hair',
    subtypes: ['pin', 'vine', 'comb', 'clip'],
    priorityExports: ['stl', 'rhino'],
    exportNotes: 'Bending stiffness calibrated for dense updo hold',
    voiceHints: ['bridal comb', 'longer tines', 'add marquis stones'],
    defaultParams: { hairpin_length_mm: 95, wire_thickness_mm: 1.2, stone_count: 9 },
    fields: [
      { id: 'hairpin_length_mm', label: 'Total Length', type: 'number', min: 55, max: 200, step: 5, unit: 'mm', defaultValue: 95 },
      { id: 'wire_thickness_mm', label: 'Tine Gauge', type: 'number', min: 0.5, max: 2.5, step: 0.1, unit: 'mm', defaultValue: 1.2 },
    ],
  },
  {
    id: 'tiara',
    name: 'Tiara',
    category: 'Head',
    subtypes: ['crown', 'bandeau', 'halo', 'comb_attached'],
    priorityExports: ['stl', 'rhino', 'pdf'],
    exportNotes: 'Total metal mass <= 100 g comfort limit + cranial arc',
    voiceHints: ['make it taller', 'add more stones', 'change to silver'],
    defaultParams: { tiara_circumference_mm: 160, tiara_height_mm: 38, wall_thickness_mm: 1.3, stone_count: 28, metal: '18k_white_gold' },
    fields: [
      { id: 'tiara_circumference_mm', label: 'Headband Span', type: 'number', min: 120, max: 210, step: 5, unit: 'mm', defaultValue: 160 },
      { id: 'tiara_height_mm', label: 'Peak Height', type: 'number', min: 15, max: 100, step: 2, unit: 'mm', defaultValue: 38 },
      { id: 'wall_thickness_mm', label: 'Filigree Thickness', type: 'number', min: 0.6, max: 3.5, step: 0.1, unit: 'mm', defaultValue: 1.3 },
    ],
  },
  {
    id: 'waist_chain',
    name: 'Waist Chain',
    category: 'Body',
    subtypes: ['layered', 'single', 'charm', 'belly'],
    priorityExports: ['stl', 'rhino', 'pdf'],
    exportNotes: 'Adjustable extender rings + waist drape profile',
    voiceHints: ['layered chain', '80cm waist', 'gold charms'],
    defaultParams: { waist_circumference_cm: 76, clasp_type: 'lobster', wall_thickness_mm: 1.0, stone_count: 8 },
    fields: [
      { id: 'waist_circumference_cm', label: 'Waist Circumference', type: 'number', min: 55, max: 110, step: 1, unit: 'cm', defaultValue: 76 },
      { id: 'wall_thickness_mm', label: 'Link Gauge', type: 'number', min: 0.5, max: 3.0, step: 0.1, unit: 'mm', defaultValue: 1.0 },
    ],
  },
  {
    id: 'armlet',
    name: 'Armlet',
    category: 'Arm',
    subtypes: ['upper_arm_band', 'arm_chain', 'slave'],
    priorityExports: ['stl', 'rhino'],
    exportNotes: 'Bicep taper angle + interior anti-slip micro-grooves',
    voiceHints: ['28cm arm', 'wider cuff', 'coil style'],
    defaultParams: { arm_circumference_cm: 28, band_width_mm: 9, wall_thickness_mm: 1.5, cuff_opening_mm: 30 },
    fields: [
      { id: 'arm_circumference_cm', label: 'Upper Arm Circumference', type: 'number', min: 20, max: 42, step: 0.5, unit: 'cm', defaultValue: 28 },
      { id: 'band_width_mm', label: 'Armlet Width', type: 'number', min: 3, max: 30, step: 1, unit: 'mm', defaultValue: 9 },
      { id: 'wall_thickness_mm', label: 'Wall Thickness', type: 'number', min: 0.6, max: 4.0, step: 0.1, unit: 'mm', defaultValue: 1.5 },
    ],
  },
  {
    id: 'body_chain',
    name: 'Body Chain',
    category: 'Body',
    subtypes: ['harness', 'chain', 'layered'],
    priorityExports: ['stl', 'rhino', 'pdf'],
    exportNotes: '3× tensile safety factor at central sternum junction ring',
    voiceHints: ['harness style', 'reinforce junction', 'rose gold'],
    defaultParams: { waist_circumference_cm: 75, wall_thickness_mm: 1.1, stone_count: 10 },
    fields: [
      { id: 'waist_circumference_cm', label: 'Torso Waist Span', type: 'number', min: 55, max: 110, step: 1, unit: 'cm', defaultValue: 75 },
      { id: 'wall_thickness_mm', label: 'Junction Ring Gauge', type: 'number', min: 0.5, max: 3.5, step: 0.1, unit: 'mm', defaultValue: 1.1 },
    ],
  },
  {
    id: 'watch_band',
    name: 'Watch Band',
    category: 'Wrist',
    subtypes: ['metal_link', 'mesh', 'oyster', 'jubilee'],
    priorityExports: ['stl', 'rhino', 'step'],
    exportNotes: 'ISO standard lug width (16/18/20/22/24 mm) + spring bar bores',
    voiceHints: ['20mm lug width', 'platinum link', 'deployant clasp'],
    defaultParams: { lug_width_mm: 20, chain_length_cm: 18, wall_thickness_mm: 2.2, stone_present: false },
    fields: [
      { id: 'lug_width_mm', label: 'Lug Width', type: 'number', min: 14, max: 26, step: 0.5, unit: 'mm', defaultValue: 20 },
      { id: 'chain_length_cm', label: 'Bracelet Length', type: 'number', min: 14, max: 24, step: 0.5, unit: 'cm', defaultValue: 18 },
      { id: 'wall_thickness_mm', label: 'Link Thickness', type: 'number', min: 1.0, max: 4.5, step: 0.1, unit: 'mm', defaultValue: 2.2 },
    ],
  },
  {
    id: 'keychain',
    name: 'Keychain',
    category: 'Accessory',
    subtypes: ['charm', 'tag', 'bottle_opener', 'locket'],
    priorityExports: ['stl', 'rhino', 'dxf'],
    exportNotes: 'Hardened split-ring clearance + DXF tag engraving',
    voiceHints: ['heavy split ring', 'engraved tag', 'sterling silver'],
    defaultParams: { pendant_height_mm: 42, pendant_width_mm: 24, split_ring_opening_mm: 2.5, wall_thickness_mm: 2.0, stone_present: false },
    fields: [
      { id: 'pendant_height_mm', label: 'Fob Length', type: 'number', min: 25, max: 90, step: 1, unit: 'mm', defaultValue: 42 },
      { id: 'pendant_width_mm', label: 'Fob Width', type: 'number', min: 14, max: 45, step: 1, unit: 'mm', defaultValue: 24 },
      { id: 'split_ring_opening_mm', label: 'Split Ring Aperture', type: 'number', min: 1.2, max: 5.0, step: 0.2, unit: 'mm', defaultValue: 2.5 },
      { id: 'wall_thickness_mm', label: 'Fob Thickness', type: 'number', min: 0.8, max: 5.0, step: 0.1, unit: 'mm', defaultValue: 2.0 },
    ],
  },
  {
    id: 'money_clip',
    name: 'Money Clip',
    category: 'Accessory',
    subtypes: ['bar', 'engraved', 'gemstone_set'],
    priorityExports: ['stl', 'rhino', 'step'],
    exportNotes: 'Work-hardened return bend for >= 5 N bill retention',
    voiceHints: ['increase spring bend', '58mm bar', 'yellow gold'],
    defaultParams: { clip_length_mm: 56, band_width_mm: 20, holding_force_n: 7.5, wall_thickness_mm: 1.6, stone_present: false },
    fields: [
      { id: 'clip_length_mm', label: 'Clip Length', type: 'number', min: 45, max: 75, step: 1, unit: 'mm', defaultValue: 56 },
      { id: 'band_width_mm', label: 'Clip Width', type: 'number', min: 12, max: 32, step: 1, unit: 'mm', defaultValue: 20 },
      { id: 'holding_force_n', label: 'Spring Retention', type: 'number', min: 2.0, max: 14.0, step: 0.5, unit: 'N', defaultValue: 7.5 },
      { id: 'wall_thickness_mm', label: 'Leaf Thickness', type: 'number', min: 0.7, max: 3.5, step: 0.1, unit: 'mm', defaultValue: 1.6 },
    ],
  },
  {
    id: 'cuff_bracelet',
    name: 'Cuff Bracelet',
    category: 'Wrist',
    subtypes: ['open_cuff', 'kada_cuff', 'closed_cuff', 'hinge'],
    priorityExports: ['stl', 'rhino', 'step'],
    exportNotes: 'Anatomical oval wrist curve + >= 25 mm entry opening',
    voiceHints: ['widen opening', 'thicker cuff', 'hammered finish'],
    defaultParams: { bangle_diameter_mm: 60.325, indian_bangle_size: '2-6', bangle_width_mm: 12, cuff_opening_mm: 28, wall_thickness_mm: 1.8 },
    fields: [
      { id: 'indian_bangle_size', label: 'Indian Wrist Size (Aana)', type: 'select', defaultValue: '2-6', condition: (p) => p.size_standard === 'IN', options: [{ value: '2-2', label: '2-2 (53.98 mm)' }, { value: '2-4', label: '2-4 (57.15 mm)' }, { value: '2-6', label: '2-6 (60.33 mm)' }, { value: '2-8', label: '2-8 (63.50 mm)' }, { value: '2-10', label: '2-10 (66.68 mm)' }, { value: 'custom', label: 'Custom mm' }] },
      { id: 'bangle_diameter_mm', label: 'Major Axis Width', type: 'number', min: 50, max: 74, step: 1, unit: 'mm', defaultValue: 60.325, condition: (p) => p.size_standard === 'US' || p.indian_bangle_size === 'custom' },
      { id: 'bangle_width_mm', label: 'Cuff Height', type: 'number', min: 4, max: 35, step: 1, unit: 'mm', defaultValue: 12 },
      { id: 'cuff_opening_mm', label: 'Wrist Entry Gap', type: 'number', min: 15, max: 42, step: 1, unit: 'mm', defaultValue: 28 },
      { id: 'wall_thickness_mm', label: 'Wall Thickness', type: 'number', min: 0.6, max: 5.0, step: 0.1, unit: 'mm', defaultValue: 1.8 },
    ],
  },
];

export interface HeritageArchetype {
  id: string;
  name: string;
  region: string;
  jewelry_type: JewelryTypeId;
  summary: string;
  patch: Partial<JewelryParams>;
}

export const HERITAGE_ARCHETYPES: HeritageArchetype[] = [
  {
    id: 'maharaja_royal_ring',
    name: 'Maharaja Royal Dome Ring',
    region: 'Jaipur / Mewar',
    jewelry_type: 'ring',
    summary: 'Heavy 22K flared crown ring with gadroon ribs, stepped collet gallery & royal ruby centerpiece',
    patch: { jewelry_type: 'ring', subtype: 'maharaja', metal: '22k_indian_916', gem_species: 'ruby_manikya', stone_cut: 'cushion', stone_carat: 2.8, band_width_mm: 7.5, wall_thickness_mm: 2.6, band_profile: 'comfort-fit', setting_type: 'bezel', milgrain_beading: true, indian_ring_size: '20' },
  },
  {
    id: 'navratna_ring',
    name: 'Navratna 9-Planetary Ring',
    region: 'Vedic Heritage',
    jewelry_type: 'ring',
    summary: 'Sun-ruby crown surrounded by 8 Vedic planetary gemstones in 22K BIS 916 gold',
    patch: { jewelry_type: 'ring', subtype: 'navratna', metal: '22k_indian_916', gem_species: 'ruby_manikya', stone_cut: 'oval', stone_carat: 1.8, band_width_mm: 5.5, wall_thickness_mm: 2.2, band_profile: 'comfort-fit', setting_type: 'bezel', milgrain_beading: true, indian_ring_size: '18' },
  },
  {
    id: 'rajwadi_dome_ring',
    name: 'Jodhpur Rajwadi Filigree Dome',
    region: 'Rajasthan',
    jewelry_type: 'ring',
    summary: 'Fluted royal dome umbrella crown with beaded rava granulation & Emerald Panna stone',
    patch: { jewelry_type: 'ring', subtype: 'rajwadi_dome', metal: '22k_indian_916', gem_species: 'emerald_panna', stone_cut: 'emerald', stone_carat: 2.2, band_width_mm: 6.2, wall_thickness_mm: 2.4, band_profile: 'court', setting_type: 'bezel', milgrain_beading: true, indian_ring_size: '16' },
  },
  {
    id: 'kundan_polki_ring',
    name: 'Bikaneri Kundan Polki Ring',
    region: 'Bikaner / Jaipur',
    jewelry_type: 'ring',
    summary: '24K foil katori bezel seat holding uncut Polki diamond over enameled comfort band',
    patch: { jewelry_type: 'ring', subtype: 'kundan_polki', metal: '22k_indian_916', gem_species: 'polki_uncut', stone_cut: 'cushion', stone_carat: 2.5, band_width_mm: 4.8, wall_thickness_mm: 2.0, band_profile: 'comfort-fit', setting_type: 'bezel', milgrain_beading: true, indian_ring_size: '15' },
  },
  {
    id: 'sovereign_signet_ring',
    name: 'Royal Seal Signet Crest Ring',
    region: 'Classic Heritage',
    jewelry_type: 'ring',
    summary: 'Flared tapered flat-table crest face for deep laser monogramming & 18K/22K solidity',
    patch: { jewelry_type: 'ring', subtype: 'signet', metal: '18k_yellow_gold', stone_present: false, band_width_mm: 9.0, wall_thickness_mm: 2.5, band_profile: 'D-shape', engraving: 'ROYAL', indian_ring_size: '21' },
  },
  {
    id: 'split_shank_cathedral',
    name: 'Split-Shank Cathedral Solitaire',
    region: 'Fine Solitaire',
    jewelry_type: 'ring',
    summary: 'Dual bifurcated pavé arches sweeping up into an open 6-prong Heera gallery',
    patch: { jewelry_type: 'ring', subtype: 'split_shank', metal: '18k_white_gold', gem_species: 'diamond_heera', stone_cut: 'round_brilliant', stone_carat: 2.0, prong_count: 6, band_width_mm: 3.4, wall_thickness_mm: 1.8, setting_type: 'prong', shoulder_style: 'pave', indian_ring_size: '14' },
  },
  {
    id: 'maharaja_kada_bangle',
    name: 'Maharaja Elephant-Spine Kada',
    region: 'Amritsar / Patiala',
    jewelry_type: 'bangle',
    summary: 'Heavy 22K hinged Kada with raised spine ridge, Makara boss terminals & ruby accents',
    patch: { jewelry_type: 'bangle', subtype: 'maharaja_kada', metal: '22k_indian_916', gem_species: 'ruby_manikya', indian_bangle_size: '2-8', bangle_width_mm: 11.5, wall_thickness_mm: 2.8, opening_type: 'hinged', stone_present: true, stone_carat: 1.4, setting_type: 'bezel' },
  },
  {
    id: 'vati_mangalsutra',
    name: 'Maharashtrian Vati Mangalsutra',
    region: 'Maharashtra',
    jewelry_type: 'necklace',
    summary: 'Dual sacred 22K hemispherical Vati bowls on alternating black onyx & gold bead mala',
    patch: { jewelry_type: 'necklace', subtype: 'vati_mangalsutra', metal: '22k_indian_916', gem_species: 'ruby_manikya', chain_length_cm: 46, wall_thickness_mm: 1.5, stone_carat: 0.85, stone_present: true },
  },
  {
    id: 'maharani_haar',
    name: 'Maharani Double-Drape Rani Haar',
    region: 'Royal Bridal',
    jewelry_type: 'necklace',
    summary: 'Multi-strand cascaded festive goldhaar with antique coin drops & Emerald Panna center',
    patch: { jewelry_type: 'necklace', subtype: 'maharani_haar', metal: '22k_indian_916', gem_species: 'emerald_panna', stone_cut: 'emerald', chain_length_cm: 56, wall_thickness_mm: 1.6, stone_carat: 3.2, stone_present: true },
  },
  {
    id: 'temple_kasu_mala',
    name: 'South Indian Temple Kasu Mala',
    region: 'Tamil Nadu / Kerala',
    jewelry_type: 'necklace',
    summary: '15 overlapping Lakshmi Kasu coin medallions along a high-purity 22K necklace collar',
    patch: { jewelry_type: 'necklace', subtype: 'temple_kasu', metal: '22k_indian_916', gem_species: 'ruby_manikya', chain_length_cm: 44, wall_thickness_mm: 1.5, stone_carat: 1.5, stone_present: true },
  },
  {
    id: 'nizam_pearl_jhumka',
    name: 'Nizami Pearl-Drop Jhumka',
    region: 'Hyderabad',
    jewelry_type: 'earring',
    summary: 'Deep domed bell Jhumka with 12 Basra pearl drops and Polki diamond stud crown',
    patch: { jewelry_type: 'earring', subtype: 'nizam_jhumka', earring_style: 'jhumka', metal: '22k_indian_916', gem_species: 'polki_uncut', drop_length_mm: 32, stone_carat: 1.1, stone_present: true, backing_type: 'screw_back' },
  },
  {
    id: 'mughal_chandbali',
    name: 'Mughal Polki Chandbali',
    region: 'Lucknow / Delhi',
    jewelry_type: 'earring',
    summary: 'Crescent moon filigree body with hand-strung pearl fringe & Neelam/Panna accent',
    patch: { jewelry_type: 'earring', subtype: 'kundan_chandbali', earring_style: 'chandbali', metal: '22k_indian_916', gem_species: 'emerald_panna', drop_length_mm: 34, stone_carat: 1.2, stone_present: true, backing_type: 'screw_back' },
  },
  {
    id: 'eternity_diamond_band',
    name: 'Full-Circle Diamond Eternity Band',
    region: 'Mumbai / Surat',
    jewelry_type: 'ring',
    summary: '360-degree continuous shared-prong Heera eternity band in 18K White Gold or Platinum 950',
    patch: { jewelry_type: 'ring', subtype: 'eternity', metal: '18k_white_gold', gem_species: 'diamond_heera', stone_cut: 'round_brilliant', stone_count: 24, band_width_mm: 2.6, wall_thickness_mm: 1.8, band_profile: 'comfort-fit', indian_ring_size: '14' },
  },
  {
    id: 'three_stone_trilogy_ring',
    name: 'Imperial Three-Stone Trilogy Solitaire',
    region: 'Heritage Engagement',
    jewelry_type: 'ring',
    summary: 'Tapered flanking diamond trilogy on comfort-fit 18K Rose Gold gallery with dual side baskets',
    patch: { jewelry_type: 'ring', subtype: 'three-stone', metal: '18k_rose_gold', gem_species: 'moissanite', stone_cut: 'cushion', stone_carat: 2.1, band_width_mm: 2.8, wall_thickness_mm: 1.8, setting_type: 'prong', prong_count: 4, indian_ring_size: '15' },
  },
  {
    id: 'royal_tennis_bracelet',
    name: '36-Stone Diamond Tennis Bracelet',
    region: 'Zaveri Bazaar',
    jewelry_type: 'bracelet',
    summary: 'Articulated 4-prong basket link bracelet with continuous Moissanite/Heera setting & box lock',
    patch: { jewelry_type: 'bracelet', subtype: 'tennis_bracelet', metal: 'platinum_950', gem_species: 'diamond_heera', stone_cut: 'round_brilliant', stone_count: 36, chain_length_cm: 18, chain_style: 'box', clasp_type: 'box', wall_thickness_mm: 1.6, stone_present: true },
  },
  {
    id: 'kundan_jhumka_lotus',
    name: 'Jaipur Kundan Lotus Jhumka',
    region: 'Jaipur Heritage',
    jewelry_type: 'earring',
    summary: 'Octagonal kundan lotus stud crown suspending a fluted 22K bell with Basra pearl tassels',
    patch: { jewelry_type: 'earring', subtype: 'kundan_jhumka', earring_style: 'jhumka', metal: '22k_indian_916', gem_species: 'polki_uncut', drop_length_mm: 36, stone_carat: 1.4, stone_present: true, backing_type: 'screw_back' },
  },
  {
    id: 'bridal_maang_tikka',
    name: 'Rajputana Kundan Maang Tikka',
    region: 'Udaipur / Jodhpur',
    jewelry_type: 'pendant',
    summary: 'Forehead medallion with kundan bezel, pearl tassels & articulated hair-parting chain',
    patch: { jewelry_type: 'pendant', subtype: 'maang_tikka', metal: '22k_indian_916', gem_species: 'polki_uncut', pendant_height_mm: 26, pendant_width_mm: 20, stone_carat: 1.8, stone_present: true },
  },
  {
    id: 'ghungroo_payal_anklet',
    name: 'Silver Bridal Ghungroo Payal',
    region: 'Agra / Kolhapur',
    jewelry_type: 'anklet',
    summary: 'Sterling Silver 925 Figaro-weave bridal anklet adorned with chime ghungroo bell clusters',
    patch: { jewelry_type: 'anklet', subtype: 'payal_ghungroo', metal: 'sterling_silver', gem_species: 'garnet', chain_length_cm: 24, chain_style: 'figaro', wall_thickness_mm: 1.2, clasp_gap_mm: 0.85, stone_present: true, stone_count: 8 },
  },
];

export const JEWELRY_TYPE_MAP: Record<JewelryTypeId, JewelryTypeSpec> = Object.fromEntries(
  JEWELRY_TYPES.map((t) => [t.id, t])
) as Record<JewelryTypeId, JewelryTypeSpec>;

export const TOTAL_COMBINATIONS =
  25 * 12 * 11 * 6 * 12 * 12 * 7 * 5 * 4 * 30 * 3 * 4; // 25,401,600,000+ unique parametric designs

