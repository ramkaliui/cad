import { JewelryParams, JEWELRY_TYPES } from '../data/jewelryRegistry';

export interface VoiceParseResult {
  matched: boolean;
  spokenFeedback: string;
  patch: Partial<JewelryParams>;
}

export function speakPrompt(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.96;
    utter.pitch = 1.0;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis failures on restricted sandboxes
  }
}

export function parseLocalVoiceCommand(
  transcript: string,
  current: JewelryParams
): VoiceParseResult {
  const t = transcript.toLowerCase().trim();
  const patch: Partial<JewelryParams> = {};
  const actions: string[] = [];

  // Metals
  if (t.includes('22k') || t.includes('916') || t.includes('indian gold') || t.includes('hallmark')) {
    patch.metal = '22k_indian_916';
    actions.push('switched to 22K BIS 916 gold');
  } else if (t.includes('white gold')) {
    patch.metal = '18k_white_gold';
    actions.push('switched to 18K white gold');
  } else if (t.includes('rose gold') || t.includes('pink gold')) {
    patch.metal = '14k_rose_gold';
    actions.push('switched to 14K rose gold');
  } else if (t.includes('24k') || t.includes('pure gold')) {
    patch.metal = '24k_pure_gold';
    actions.push('switched to 24K pure gold');
  } else if (t.includes('14k')) {
    patch.metal = '14k_yellow_gold';
    actions.push('switched to 14K yellow gold');
  } else if (t.includes('gold')) {
    patch.metal = '18k_yellow_gold';
    actions.push('switched to 18K yellow gold');
  } else if (t.includes('platinum')) {
    patch.metal = 'platinum_950';
    actions.push('switched to platinum 950');
  } else if (t.includes('silver')) {
    patch.metal = 'sterling_silver';
    actions.push('switched to sterling silver');
  } else if (t.includes('palladium')) {
    patch.metal = 'palladium_950';
    actions.push('switched to palladium 950');
  }

  // Indian Sizes (IS 1..30 and Aana 2-2..2-12)
  const isMatch = t.match(/(?:indian\s*size|is\s*size|size)\s*(\d{1,2})\b/i);
  if (isMatch) {
    const isNum = Math.max(1, Math.min(30, parseInt(isMatch[1], 10)));
    patch.indian_ring_size = String(isNum);
    actions.push(`set Indian size IS ${isNum}`);
  }
  const aanaMatch = t.match(/\b(2-(?:2|4|6|8|10|12))\b/i);
  if (aanaMatch) {
    patch.indian_bangle_size = aanaMatch[1] as JewelryParams['indian_bangle_size'];
    actions.push(`set bangle Aana ${aanaMatch[1]}`);
  }

  // Band profiles & craftsmanship
  if (t.includes('comfort fit') || t.includes('comfort')) {
    patch.band_profile = 'comfort-fit';
    actions.push('applied comfort-fit shank');
  } else if (t.includes('knife edge') || t.includes('knife')) {
    patch.band_profile = 'knife-edge';
    actions.push('applied knife-edge shank');
  } else if (t.includes('flat band') || t.includes('flat profile')) {
    patch.band_profile = 'flat';
    actions.push('applied flat architectural profile');
  } else if (t.includes('d shape') || t.includes('d-shape')) {
    patch.band_profile = 'D-shape';
    actions.push('applied D-shape profile');
  } else if (t.includes('court')) {
    patch.band_profile = 'court';
    actions.push('applied court profile');
  }

  if (t.includes('milgrain')) {
    patch.milgrain_beading = true;
    actions.push('enabled milgrain beading');
  }
  if (t.includes('no stone') || t.includes('remove stone') || t.includes('metal only')) {
    patch.stone_present = false;
    actions.push('switched to metal-only piece');
  }

  // Settings
  if (t.includes('halo')) {
    patch.setting_type = 'halo';
    patch.stone_present = true;
    actions.push('added halo setting');
  } else if (t.includes('bezel')) {
    patch.setting_type = 'bezel';
    patch.stone_present = true;
    actions.push('changed to bezel setting');
  } else if (t.includes('pave') || t.includes('pavé')) {
    patch.setting_type = 'pave';
    patch.stone_present = true;
    actions.push('set micro-pave style');
  } else if (t.includes('cluster')) {
    patch.setting_type = 'cluster';
    patch.stone_present = true;
    actions.push('set floral cluster setting');
  } else if (t.includes('channel')) {
    patch.setting_type = 'channel';
    patch.stone_present = true;
    actions.push('set channel setting');
  } else if (t.includes('tension')) {
    patch.setting_type = 'tension';
    patch.stone_present = true;
    actions.push('set tension mount');
  } else if (t.includes('prong') || t.includes('claw')) {
    patch.setting_type = 'prong';
    patch.stone_present = true;
    if (t.includes('eight') || t.includes('8')) patch.prong_count = 8;
    else if (t.includes('six') || t.includes('6')) patch.prong_count = 6;
    else if (t.includes('four') || t.includes('4')) patch.prong_count = 4;
    else if (t.includes('three') || t.includes('3')) patch.prong_count = 3;
    actions.push('set prong setting');
  }

  // Stone cuts
  const cutMap: [string, JewelryParams['stone_cut']][] = [
    ['oval', 'oval'],
    ['emerald', 'emerald'],
    ['pear', 'pear'],
    ['princess', 'princess'],
    ['cushion', 'cushion'],
    ['marquise', 'marquise'],
    ['radiant', 'radiant'],
    ['asscher', 'asscher'],
    ['heart', 'heart'],
    ['baguette', 'baguette'],
    ['trillion', 'trillion'],
    ['round', 'round_brilliant'],
  ];
  for (const [kw, cutVal] of cutMap) {
    if (t.includes(kw)) {
      patch.stone_cut = cutVal;
      patch.stone_present = true;
      actions.push(`changed stone cut to ${kw}`);
      break;
    }
  }

  // Indian motifs & subtypes
  if (t.includes('jhumka')) {
    patch.jewelry_type = 'earring';
    patch.earring_style = 'jhumka';
    patch.subtype = 'jhumka';
    actions.push('switched to Jhumka earrings');
  } else if (t.includes('chandbali')) {
    patch.jewelry_type = 'earring';
    patch.earring_style = 'chandbali';
    patch.subtype = 'chandbali';
    actions.push('switched to Chandbali earrings');
  } else if (t.includes('mangalsutra')) {
    patch.jewelry_type = 'necklace';
    patch.subtype = 'mangalsutra';
    actions.push('switched to Mangalsutra necklace');
  } else if (t.includes('kundan') || t.includes('polki')) {
    patch.subtype = 'kundan_polki';
    patch.setting_type = 'bezel';
    patch.stone_present = true;
    actions.push('applied Kundan Polki setting');
  } else if (t.includes('navratna')) {
    patch.subtype = 'navratna';
    patch.stone_present = true;
    patch.stone_count = 9;
    actions.push('applied 9-gem Navratna styling');
  } else if (t.includes('kada')) {
    patch.jewelry_type = 'bangle';
    patch.subtype = 'kada_indian';
    actions.push('switched to Indian Kada bangle');
  } else if (t.includes('bichiya')) {
    patch.jewelry_type = 'toe_ring';
    patch.subtype = 'bichiya';
    actions.push('switched to Bichiya toe ring');
  } else if (t.includes('nath')) {
    patch.jewelry_type = 'nose_ring';
    patch.subtype = 'nath_bridal';
    actions.push('switched to bridal Nath nose ring');
  }

  // Geometric adjustments
  if (t.includes('thicker') || t.includes('wider') || t.includes('widen')) {
    patch.band_width_mm = Number((current.band_width_mm + 0.4).toFixed(1));
    patch.wall_thickness_mm = Number((current.wall_thickness_mm + 0.3).toFixed(1));
    actions.push('thickened band and wall');
  }
  if (t.includes('thinner') || t.includes('narrower') || t.includes('slimmer')) {
    patch.band_width_mm = Math.max(1.2, Number((current.band_width_mm - 0.3).toFixed(1)));
    patch.wall_thickness_mm = Math.max(0.8, Number((current.wall_thickness_mm - 0.2).toFixed(1)));
    actions.push('slimmed band profile');
  }
  if (t.includes('bigger stone') || t.includes('larger stone') || t.includes('more carat')) {
    patch.stone_carat = Number((current.stone_carat + 0.35).toFixed(2));
    patch.stone_present = true;
    actions.push(`increased stone to ${patch.stone_carat} carat`);
  }
  if (t.includes('smaller stone')) {
    patch.stone_carat = Math.max(0.25, Number((current.stone_carat - 0.25).toFixed(2)));
    actions.push(`reduced stone to ${patch.stone_carat} carat`);
  }
  if (t.includes('more stone') || t.includes('add stone')) {
    patch.stone_count = current.stone_count + 6;
    patch.stone_present = true;
    actions.push('added accent stones');
  }
  if (t.includes('taller')) {
    patch.tiara_height_mm = Math.min(90, current.tiara_height_mm + 8);
    patch.pendant_height_mm = Math.min(75, current.pendant_height_mm + 5);
    actions.push('increased height');
  }
  if (t.includes('shorter')) {
    patch.chain_length_cm = Math.max(35, current.chain_length_cm - 3);
    actions.push('shortened length');
  }
  if (t.includes('longer')) {
    patch.chain_length_cm = Math.min(65, current.chain_length_cm + 3);
    actions.push('extended length');
  }
  if (t.includes('hinged')) {
    patch.opening_type = 'hinged';
    actions.push('converted to hinged mechanism');
  }
  if (t.includes('screw back')) {
    patch.backing_type = 'screw_back';
    actions.push('switched to screw back');
  }
  if (t.includes('stud')) {
    patch.earring_style = 'stud';
    actions.push('changed earring to stud');
  }
  if (t.includes('hoop')) {
    patch.earring_style = 'hoop';
    actions.push('changed earring to hoop');
  }
  if (t.includes('drop')) {
    patch.earring_style = 'drop';
    actions.push('changed earring to drop');
  }

  // Jewelry type switching
  if (!patch.jewelry_type) {
    for (const jt of JEWELRY_TYPES) {
      if (t.includes(jt.name.toLowerCase()) || t.includes(jt.id.replace('_', ' '))) {
        patch.jewelry_type = jt.id;
        actions.push(`switched category to ${jt.name}`);
        break;
      }
    }
  }

  return {
    matched: actions.length > 0,
    spokenFeedback:
      actions.length > 0
        ? `Updated: ${actions.join(', ')}.`
        : 'Command not recognized locally. Trying natural language parser.',
    patch,
  };
}
