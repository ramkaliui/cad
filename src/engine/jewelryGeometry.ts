import * as THREE from 'three';
import {
  AccuracyLevel,
  BandProfile,
  JewelryParams,
  METALS,
  STONE_CUTS,
  getActiveBangleDiameterMm,
  getActiveRingDiameterMm,
} from '../data/jewelryRegistry';
import { computeStoneDimensions } from './refinementEngine';

export type ViewportRenderMode = 'studio' | 'wireframe' | 'heatmap';

function getTessellationMultiplier(level: AccuracyLevel): number {
  if (level === 'nano') return 2.4;
  if (level === 'ultra') return 1.65;
  if (level === 'draft') return 0.7;
  return 1.1;
}

function createFinishBumpTexture(finish: JewelryParams['finish']): THREE.CanvasTexture | null {
  if (finish === 'high_polish' || finish === 'rhodium_plated') return null;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  if (finish === 'brushed') {
    for (let y = 0; y < size; y++) {
      const v = 115 + Math.floor(Math.random() * 28);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, 1);
    }
  } else if (finish === 'hammered') {
    for (let i = 0; i < 160; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 8 + Math.random() * 14;
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      g.addColorStop(0, '#585858');
      g.addColorStop(0.75, '#9a9a9a');
      g.addColorStop(1, '#808080');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const img = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = 110 + Math.floor(Math.random() * 36);
      img.data[i] = n;
      img.data[i + 1] = n;
      img.data[i + 2] = n;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createEngravingBumpTexture(text: string): THREE.CanvasTexture | null {
  if (!text.trim()) return null;
  const w = 1024;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#181818';
  ctx.font = 'italic 600 48px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.trim(), w / 2, h / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createMetalMaterial(
  params: JewelryParams,
  renderMode: ViewportRenderMode,
  isCriticalThin = false
): THREE.MeshPhysicalMaterial {
  if (renderMode === 'heatmap') {
    return new THREE.MeshPhysicalMaterial({
      color: isCriticalThin ? 0xef4444 : 0x10b981,
      roughness: 0.38,
      metalness: 0.15,
      emissive: isCriticalThin ? 0x7f1d1d : 0x064e3b,
      emissiveIntensity: 0.35,
    });
  }

  const spec = METALS[params.metal] || METALS['18k_yellow_gold'];
  const finishRoughnessOffset =
    params.finish === 'matte' ? 0.24
    : params.finish === 'sandblasted' ? 0.32
    : params.finish === 'brushed' ? 0.16
    : params.finish === 'hammered' ? 0.08
    : params.finish === 'rhodium_plated' ? -0.04
    : 0;

  const bumpMap = createFinishBumpTexture(params.finish);
  const colorHex = params.finish === 'rhodium_plated' ? '#EEF1F6' : spec.hexColor;

  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(colorHex),
    metalness: spec.metalness,
    roughness: THREE.MathUtils.clamp(spec.roughness + finishRoughnessOffset, 0.06, 0.65),
    anisotropy: params.finish === 'brushed' ? 0.85 : 0.25,
    clearcoat: params.finish === 'high_polish' || params.finish === 'rhodium_plated' ? 0.45 : 0.05,
    clearcoatRoughness: 0.08,
    bumpMap,
    bumpScale: params.finish === 'hammered' ? 0.12 : 0.03,
    wireframe: renderMode === 'wireframe',
  });
}

export function createGemMaterial(
  params: JewelryParams,
  renderMode: ViewportRenderMode,
  isSoftwareGl: boolean
): THREE.MeshPhysicalMaterial {
  if (renderMode === 'wireframe') {
    return new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      wireframe: true,
      roughness: 0.1,
    });
  }
  if (renderMode === 'heatmap') {
    return new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      roughness: 0.2,
      transparent: true,
      opacity: 0.72,
    });
  }

  const species = params.gem_species || 'diamond_heera';
  if (species === 'pearl_moti') {
    return new THREE.MeshPhysicalMaterial({
      color: 0xfbf7ef,
      metalness: 0.05,
      roughness: 0.16,
      ior: 1.53,
      reflectivity: 0.85,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      iridescence: 0.65,
      iridescenceIOR: 1.38,
      envMapIntensity: 1.8,
    });
  }

  let colorTint =
    params.stone_color === 'D' || params.stone_color === 'E' ? 0xf8fcff
    : params.stone_color === 'F' || params.stone_color === 'G' ? 0xf4f8ff
    : 0xf7f4e8;
  let ior = 2.417;
  let roughness = 0.03;
  let transmission = isSoftwareGl ? 0 : 0.92;
  let opacity = isSoftwareGl ? 0.78 : 1.0;

  if (species === 'ruby_manikya') {
    colorTint = 0xb91c1c;
    ior = 1.77;
    transmission = isSoftwareGl ? 0 : 0.78;
    opacity = isSoftwareGl ? 0.86 : 1.0;
  } else if (species === 'emerald_panna') {
    colorTint = 0x059669;
    ior = 1.58;
    transmission = isSoftwareGl ? 0 : 0.76;
    opacity = isSoftwareGl ? 0.86 : 1.0;
  } else if (species === 'sapphire_neelam') {
    colorTint = 0x1d4ed8;
    ior = 1.77;
    transmission = isSoftwareGl ? 0 : 0.8;
    opacity = isSoftwareGl ? 0.86 : 1.0;
  } else if (species === 'yellow_sapphire_pukhraj') {
    colorTint = 0xeab308;
    ior = 1.77;
    transmission = isSoftwareGl ? 0 : 0.84;
    opacity = isSoftwareGl ? 0.84 : 1.0;
  } else if (species === 'polki_uncut') {
    colorTint = 0xf5efdf;
    ior = 2.41;
    roughness = 0.11;
    transmission = isSoftwareGl ? 0 : 0.74;
    opacity = isSoftwareGl ? 0.85 : 1.0;
  } else if (species === 'moissanite') {
    colorTint = 0xf0fbff;
    ior = 2.65;
    roughness = 0.02;
    transmission = isSoftwareGl ? 0 : 0.94;
    opacity = isSoftwareGl ? 0.80 : 1.0;
  } else if (species === 'amethyst') {
    colorTint = 0x7e22ce;
    ior = 1.544;
    transmission = isSoftwareGl ? 0 : 0.80;
    opacity = isSoftwareGl ? 0.85 : 1.0;
  } else if (species === 'topaz') {
    colorTint = 0x0ea5e9;
    ior = 1.62;
    transmission = isSoftwareGl ? 0 : 0.84;
    opacity = isSoftwareGl ? 0.85 : 1.0;
  } else if (species === 'garnet') {
    colorTint = 0x881337;
    ior = 1.74;
    transmission = isSoftwareGl ? 0 : 0.75;
    opacity = isSoftwareGl ? 0.88 : 1.0;
  } else if (species === 'peridot') {
    colorTint = 0x65a30d;
    ior = 1.67;
    transmission = isSoftwareGl ? 0 : 0.82;
    opacity = isSoftwareGl ? 0.85 : 1.0;
  }

  return new THREE.MeshPhysicalMaterial({
    color: colorTint,
    metalness: 0.0,
    roughness,
    ior,
    reflectivity: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transmission,
    transparent: isSoftwareGl,
    opacity,
    thickness: 3.2,
    flatShading: true,
    envMapIntensity: 2.2,
  });
}

export function createFacetedGemGeometry(
  cut: JewelryParams['stone_cut'],
  diameterMm: number,
  lowDetailLod = false
): THREE.BufferGeometry {
  const cutSpec = STONE_CUTS[cut] || STONE_CUTS.round_brilliant;
  const r = Math.max(0.6, diameterMm / 2);

  // True 58-facet GIA Round Brilliant (table + 8 star + 8 bezel + 16 upper girdle + 16 lower girdle + 8 pavilion + culet)
  if (cut === 'round_brilliant' && !lowDetailLod) {
    const tableR = r * (cutSpec.tablePct / 100);
    const girdleH = r * 0.05;
    const crownH = (r - tableR) * Math.tan((cutSpec.crownAngleDeg * Math.PI) / 180);
    const pavH = r * Math.tan((cutSpec.pavilionAngleDeg * Math.PI) / 180);
    const starR = (r + tableR) * 0.53;
    const starY = girdleH + crownH * 0.56;
    const pavMidR = r * 0.52;
    const pavMidY = -pavH * 0.44;

    const coords: number[] = [];
    const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
      coords.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    };
    const pt = (rad: number, y: number, deg: number): [number, number, number] => {
      const a = (deg * Math.PI) / 180;
      return [rad * Math.cos(a), y, rad * Math.sin(a)];
    };

    const culet: [number, number, number] = [0, -pavH, 0];
    const tableCenter: [number, number, number] = [0, girdleH + crownH, 0];

    for (let i = 0; i < 8; i++) {
      const a0 = i * 45;
      const aMid = i * 45 + 22.5;
      const a1 = (i + 1) * 45;

      const T0 = pt(tableR, girdleH + crownH, a0);
      const T1 = pt(tableR, girdleH + crownH, a1);
      const S = pt(starR, starY, aMid);
      const GU0 = pt(r, girdleH, a0);
      const GUM = pt(r, girdleH, aMid);
      const GU1 = pt(r, girdleH, a1);
      const GL0 = pt(r, 0, a0);
      const GLM = pt(r, 0, aMid);
      const GL1 = pt(r, 0, a1);
      const PM = pt(pavMidR, pavMidY, aMid);

      // Crown facets (reverse winding for outward normals in right-handed Y-up)
      pushTri(tableCenter, T1, T0);
      pushTri(T0, T1, S);
      pushTri(T0, S, GU0);
      pushTri(T1, GU1, S);
      pushTri(S, GUM, GU0);
      pushTri(S, GU1, GUM);

      // Girdle
      pushTri(GL0, GU0, GUM);
      pushTri(GL0, GUM, GLM);
      pushTri(GLM, GUM, GU1);
      pushTri(GLM, GU1, GL1);

      // Pavilion + Culet
      pushTri(GL0, GLM, PM);
      pushTri(GLM, GL1, PM);
      pushTri(culet, PM, GL0);
      pushTri(culet, GL1, PM);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
    geo.computeVertexNormals();
    return geo;
  }

  const depth = r * 2 * cutSpec.depthRatio;
  const crownH = depth * 0.28;
  const girdleH = depth * 0.08;
  const pavilionH = depth * 0.64;

  let radialSegs = lowDetailLod ? 8 : 16;
  if (cut === 'princess' || cut === 'asscher' || cut === 'emerald' || cut === 'radiant' || cut === 'baguette') {
    radialSegs = 4;
  } else if (cut === 'trillion') {
    radialSegs = 3;
  } else if (cut === 'cushion') {
    radialSegs = lowDetailLod ? 6 : 8;
  }

  const profilePoints = [
    new THREE.Vector2(0.001, -pavilionH),
    new THREE.Vector2(r, 0),
    new THREE.Vector2(r, girdleH),
    new THREE.Vector2(r * (cutSpec.tablePct / 100), girdleH + crownH),
    new THREE.Vector2(0.001, girdleH + crownH),
  ];

  const geo = new THREE.LatheGeometry(profilePoints, radialSegs);
  if (radialSegs === 4) {
    geo.rotateY(Math.PI / 4);
  }
  if (cutSpec.lengthToWidth > 1.05) {
    geo.scale(1 / Math.sqrt(cutSpec.lengthToWidth), 1, Math.sqrt(cutSpec.lengthToWidth));
  }
  geo.computeVertexNormals();
  return geo;
}

function createBandShankGeometry(
  innerR: number,
  wall: number,
  width: number,
  profile: BandProfile,
  arc: number,
  tessMult: number
): THREE.BufferGeometry {
  const radialSegs = Math.max(14, Math.round(28 * tessMult));
  const tubularSegs = Math.max(48, Math.round(96 * tessMult));
  const tubeR = Math.max(0.35, wall / 2);

  if (profile === 'flat') {
    const outerR = innerR + wall;
    const shape = new THREE.Shape();
    shape.absarc(0, 0, outerR, 0, arc, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerR, arc, 0, true);
    shape.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: Math.min(0.18, width * 0.08),
      bevelSize: Math.min(0.15, wall * 0.08),
      bevelSegments: 3,
      curveSegments: tubularSegs,
    });
    geo.translate(0, 0, -width / 2);
    return geo;
  }

  const shankGeo = new THREE.TorusGeometry(innerR + tubeR, tubeR, radialSegs, tubularSegs, arc);
  const bandWidthScale = Math.max(0.75, width / Math.max(0.7, wall));

  if (profile === 'knife-edge') {
    // Pinch outer perimeter vertices slightly along Z to create a crisp knife ridge
    const pos = shankGeo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const radial = Math.hypot(x, y);
      const outerFactor = Math.max(0, (radial - (innerR + tubeR * 0.8)) / Math.max(0.2, tubeR));
      pos.setZ(i, z * bandWidthScale * (1 - outerFactor * 0.42));
    }
    shankGeo.computeVertexNormals();
    return shankGeo;
  }

  if (profile === 'D-shape') {
    // Flatten inner bore side while rounding outer wall
    const pos = shankGeo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const radial = Math.hypot(x, y);
      if (radial < innerR + tubeR * 0.45) {
        const ratio = (innerR + tubeR * 0.15) / Math.max(0.1, radial);
        pos.setX(i, x * ratio);
        pos.setY(i, y * ratio);
      }
    }
    shankGeo.scale(1, 1, bandWidthScale);
    shankGeo.computeVertexNormals();
    return shankGeo;
  }

  if (profile === 'comfort-fit') {
    shankGeo.scale(1, 1, bandWidthScale * 1.08);
    return shankGeo;
  }

  // Court default
  shankGeo.scale(1, 1, bandWidthScale);
  return shankGeo;
}

function tagExplode(obj: THREE.Object3D, x: number, y: number, z: number) {
  obj.userData.basePos = obj.position.clone();
  obj.userData.explodeVec = new THREE.Vector3(x, y, z);
}

function buildSettingAssembly(
  params: JewelryParams,
  metalMat: THREE.Material,
  gemMat: THREE.Material,
  stoneDiameterMm: number,
  yOffset: number,
  tessMult: number
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'setting_assembly';

  const r = Math.max(0.8, stoneDiameterMm / 2);
  const stoneGeo = createFacetedGemGeometry(params.stone_cut, stoneDiameterMm);
  const centerStone = new THREE.Mesh(stoneGeo, gemMat);
  centerStone.position.set(0, yOffset + r * 0.45, 0);
  centerStone.castShadow = true;
  tagExplode(centerStone, 0, 11, 0);
  group.add(centerStone);

  // Collet / gallery basket + under-gallery support rail
  const segs = Math.max(16, Math.round(24 * tessMult));
  const galleryGeo = new THREE.CylinderGeometry(r * 0.92, r * 0.65, r * 0.55, segs, 1, true);
  const gallery = new THREE.Mesh(galleryGeo, metalMat);
  gallery.position.set(0, yOffset + r * 0.1, 0);
  gallery.castShadow = true;
  tagExplode(gallery, 0, 4.5, 0);
  group.add(gallery);

  if (params.gallery_rail !== false) {
    const railGeo = new THREE.TorusGeometry(r * 0.92, 0.28, 10, Math.round(32 * tessMult));
    railGeo.rotateX(Math.PI / 2);
    const rail = new THREE.Mesh(railGeo, metalMat);
    rail.position.set(0, yOffset + r * 0.34, 0);
    tagExplode(rail, 0, 5.2, 0);
    group.add(rail);
  }

  // Setting-specific metalwork
  if (params.setting_type === 'tension') {
    // Heavy asymmetric clamping jaws leaving girdle visible
    [-1, 1].forEach((dir) => {
      const jawGeo = new THREE.BoxGeometry(r * 0.55, r * 0.85, r * 1.15);
      const jaw = new THREE.Mesh(jawGeo, metalMat);
      jaw.position.set(dir * (r + r * 0.24), yOffset + r * 0.35, 0);
      jaw.rotation.z = dir * -0.18;
      jaw.castShadow = true;
      tagExplode(jaw, dir * 5, 6, 0);
      group.add(jaw);
    });
  } else if (params.setting_type === 'bezel' || params.subtype === 'kundan_polki') {
    const collarH = Math.max(0.95, r * 0.72);
    const outerR = params.subtype === 'kundan_polki' ? r + 0.62 : r + 0.45;
    const bezelWallGeo = new THREE.CylinderGeometry(outerR, r + 0.28, collarH, Math.round(36 * tessMult), 1, true);
    const bezelWall = new THREE.Mesh(bezelWallGeo, metalMat);
    bezelWall.position.set(0, yOffset + r * 0.26, 0);
    bezelWall.castShadow = true;
    tagExplode(bezelWall, 0, 6.5, 0);

    const lipGeo = new THREE.TorusGeometry(outerR - 0.08, params.subtype === 'kundan_polki' ? 0.42 : 0.32, 12, Math.round(36 * tessMult));
    lipGeo.rotateX(Math.PI / 2);
    const lip = new THREE.Mesh(lipGeo, metalMat);
    lip.position.set(0, yOffset + r * 0.26 + collarH * 0.48, 0);
    tagExplode(lip, 0, 7.5, 0);
    group.add(bezelWall, lip);
  } else {
    const prongCount = Math.max(3, Math.min(8, params.prong_count || 4));
    const prongGeo = new THREE.CylinderGeometry(0.28, 0.36, r * 0.95, 10);
    const tipGeo = new THREE.SphereGeometry(0.32, 10, 10);
    for (let i = 0; i < prongCount; i++) {
      const theta = (i / prongCount) * Math.PI * 2 + Math.PI / 4;
      const px = (r + 0.18) * Math.cos(theta);
      const pz = (r + 0.18) * Math.sin(theta);

      const prongGroup = new THREE.Group();
      const shaft = new THREE.Mesh(prongGeo, metalMat);
      shaft.position.y = r * 0.32;
      const tip = new THREE.Mesh(tipGeo, metalMat);
      tip.position.y = r * 0.8;
      prongGroup.add(shaft, tip);
      prongGroup.position.set(px, yOffset, pz);
      prongGroup.lookAt(0, yOffset + r * 2.5, 0);
      prongGroup.rotateX(Math.PI / 2);
      tagExplode(prongGroup, Math.cos(theta) * 4, 7, Math.sin(theta) * 4);
      group.add(prongGroup);
    }
  }

  // Indian Navratna 9 Planetary Gems surround (Sun-Ruby center + 8 surrounding Navagraha stones)
  if (params.subtype === 'navratna') {
    const navColors = [
      0xf6f3ea, // Moti (Pearl)
      0xe84830, // Moonga (Coral)
      0x159a5c, // Panna (Emerald)
      0xf7c927, // Pukhraj (Yellow Sapphire)
      0xeaf4ff, // Heera (Diamond)
      0x1d4ed8, // Neelam (Blue Sapphire)
      0xc25e1a, // Gomed (Hessonite)
      0x8b9b56, // Lehsunia (Cat's Eye)
    ];
    const orbitR = r + 1.45;
    const navGemGeo = createFacetedGemGeometry('oval', 1.45, true);
    const navSeatGeo = new THREE.TorusGeometry(0.78, 0.18, 8, 14);
    navSeatGeo.rotateX(Math.PI / 2);
    navColors.forEach((hex, idx) => {
      const ang = (idx / navColors.length) * Math.PI * 2;
      const nMat = new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: 0.08,
        transmission: 0.45,
        ior: 1.77,
        clearcoat: 1,
      });
      const nMesh = new THREE.Mesh(navGemGeo, nMat);
      nMesh.position.set(orbitR * Math.cos(ang), yOffset + r * 0.34, orbitR * Math.sin(ang));
      const seat = new THREE.Mesh(navSeatGeo, metalMat);
      seat.position.set(orbitR * Math.cos(ang), yOffset + r * 0.22, orbitR * Math.sin(ang));
      tagExplode(nMesh, Math.cos(ang) * 4, 9, Math.sin(ang) * 4);
      tagExplode(seat, Math.cos(ang) * 3, 6.5, Math.sin(ang) * 3);
      group.add(nMesh, seat);
    });
  }

  // Halo or cluster micro-stones (supports up to 50 melee stones with automatic LOD)
  if (params.setting_type === 'halo' || params.setting_type === 'cluster') {
    const requestedCount = Math.max(8, Math.min(50, params.stone_count || (params.setting_type === 'halo' ? 16 : 8)));
    const haloCount = params.setting_type === 'halo' ? requestedCount : Math.min(24, requestedCount);
    const useLod = haloCount > 16;
    const innerRingCount = haloCount > 26 ? Math.ceil(haloCount * 0.45) : haloCount;
    const outerRingCount = haloCount - innerRingCount;
    const haloRadius = r + (params.setting_type === 'halo' ? 1.15 : 1.5);
    const meleeSize = params.setting_type === 'halo' ? (haloCount > 24 ? 0.85 : 1.1) : 1.7;
    const meleeGeo = createFacetedGemGeometry('round_brilliant', meleeSize, useLod);
    const inst = new THREE.InstancedMesh(meleeGeo, gemMat, haloCount);
    const seatGeo = new THREE.TorusGeometry(meleeSize * 0.48, 0.16, useLod ? 6 : 8, useLod ? 10 : 16);
    seatGeo.rotateX(Math.PI / 2);
    const seatInst = new THREE.InstancedMesh(seatGeo, metalMat, haloCount);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < haloCount; i++) {
      const isOuter = i >= innerRingCount;
      const ringTotal = isOuter ? outerRingCount : innerRingCount;
      const idxInRing = isOuter ? i - innerRingCount : i;
      const a = (idxInRing / Math.max(1, ringTotal)) * Math.PI * 2 + (isOuter ? Math.PI / Math.max(1, ringTotal) : 0);
      const rad = isOuter ? haloRadius + meleeSize * 1.15 : haloRadius;
      dummy.position.set(rad * Math.cos(a), yOffset + r * 0.35 - (isOuter ? 0.2 : 0), rad * Math.sin(a));
      dummy.rotation.set(0, a, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      dummy.position.y -= 0.15;
      dummy.updateMatrix();
      seatInst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    seatInst.computeBoundingSphere();
    tagExplode(inst, 0, 8.5, 0);
    tagExplode(seatInst, 0, 6.2, 0);
    group.add(inst, seatInst);
  }

  return group;
}

function buildChainCurveGroup(
  points: THREE.Vector3[],
  linkThickness: number,
  chainStyle: JewelryParams['chain_style'],
  metalMat: THREE.Material,
  gemMat: THREE.Material,
  stoneCount: number,
  closed: boolean,
  tessMult: number
): THREE.Group {
  const group = new THREE.Group();
  group.name = `chain_${chainStyle}`;
  const curve = new THREE.CatmullRomCurve3(points, closed);
  const length = curve.getLength();
  const baseMajor = Math.max(0.8, linkThickness * 1.1);
  const wireR = Math.max(0.28, linkThickness * 0.38);
  const tubeSegs = Math.max(8, Math.round(10 * tessMult));
  const radSegs = Math.max(14, Math.round(20 * tessMult));
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);

  if (chainStyle === 'snake') {
    const segCount = Math.max(48, Math.min(260, Math.round(length / Math.max(0.85, linkThickness * 0.95))));
    const snakeGeo = new THREE.CylinderGeometry(wireR * 1.35, wireR * 1.55, (length / segCount) * 1.25, Math.max(12, Math.round(16 * tessMult)));
    const inst = new THREE.InstancedMesh(snakeGeo, metalMat, segCount);
    for (let i = 0; i < segCount; i++) {
      const t = i / segCount;
      dummy.position.copy(curve.getPointAt(t));
      dummy.quaternion.setFromUnitVectors(up, curve.getTangentAt(t));
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    tagExplode(inst, 0, -2, 0);
    group.add(inst);
  } else if (chainStyle === 'box') {
    const linkCount = Math.max(20, Math.min(180, Math.round(length / Math.max(1.6, linkThickness * 2.1))));
    const boxGeo = new THREE.TorusGeometry(baseMajor * 0.95, wireR * 0.95, 4, 4);
    boxGeo.rotateZ(Math.PI / 4);
    const inst = new THREE.InstancedMesh(boxGeo, metalMat, linkCount);
    for (let i = 0; i < linkCount; i++) {
      const t = i / linkCount;
      dummy.position.copy(curve.getPointAt(t));
      dummy.quaternion.setFromUnitVectors(up, curve.getTangentAt(t));
      dummy.rotateY(i % 2 === 0 ? 0 : Math.PI / 2);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    tagExplode(inst, 0, -2, 0);
    group.add(inst);
  } else if (chainStyle === 'curb') {
    const linkCount = Math.max(22, Math.min(200, Math.round(length / Math.max(1.5, linkThickness * 1.9))));
    const curbGeo = new THREE.TorusGeometry(baseMajor * 1.15, wireR * 1.15, tubeSegs, radSegs);
    curbGeo.scale(1.45, 0.88, 0.62);
    const inst = new THREE.InstancedMesh(curbGeo, metalMat, linkCount);
    for (let i = 0; i < linkCount; i++) {
      const t = i / linkCount;
      dummy.position.copy(curve.getPointAt(t));
      dummy.quaternion.setFromUnitVectors(up, curve.getTangentAt(t));
      dummy.rotateX(0.42);
      dummy.rotateY(i % 2 === 0 ? 0.34 : -0.34);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    tagExplode(inst, 0, -2, 0);
    group.add(inst);
  } else if (chainStyle === 'rope') {
    const linkCount = Math.max(36, Math.min(240, Math.round(length / Math.max(1.2, linkThickness * 1.5))));
    const ropeGeo = new THREE.TorusGeometry(baseMajor * 0.92, wireR * 0.85, tubeSegs, radSegs);
    ropeGeo.scale(1.25, 0.92, 0.92);
    const inst = new THREE.InstancedMesh(ropeGeo, metalMat, linkCount * 2);
    for (let i = 0; i < linkCount; i++) {
      const t = i / linkCount;
      const pos = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      for (let strand = 0; strand < 2; strand++) {
        dummy.position.copy(pos);
        dummy.quaternion.setFromUnitVectors(up, tangent);
        dummy.rotateY(i * 0.55 + strand * Math.PI);
        dummy.rotateZ(0.48);
        dummy.updateMatrix();
        inst.setMatrixAt(i * 2 + strand, dummy.matrix);
      }
    }
    inst.computeBoundingSphere();
    tagExplode(inst, 0, -2, 0);
    group.add(inst);
  } else if (chainStyle === 'figaro') {
    // Classic 3 compact + 1 elongated Italian link cadence
    const cycleCount = Math.max(6, Math.min(55, Math.round(length / Math.max(7.2, linkThickness * 9.5))));
    const totalLinks = cycleCount * 4;
    const shortGeo = new THREE.TorusGeometry(baseMajor * 0.95, wireR, tubeSegs, radSegs);
    shortGeo.scale(1.2, 0.85, 0.72);
    const longGeo = new THREE.TorusGeometry(baseMajor * 1.05, wireR, tubeSegs, radSegs);
    longGeo.scale(2.15, 0.82, 0.72);

    const shortInst = new THREE.InstancedMesh(shortGeo, metalMat, cycleCount * 3);
    const longInst = new THREE.InstancedMesh(longGeo, metalMat, cycleCount);
    let sIdx = 0;
    let lIdx = 0;

    for (let c = 0; c < cycleCount; c++) {
      const baseT = c / cycleCount;
      const cycleSpan = 1 / cycleCount;
      const offsets = [0.0, 0.40, 0.60, 0.80]; // elongated link occupies ~0..0.4, 3 short links occupy 0.4..1.0
      for (let k = 0; k < 4; k++) {
        const t = (baseT + offsets[k] * cycleSpan) % 1;
        dummy.position.copy(curve.getPointAt(t));
        dummy.quaternion.setFromUnitVectors(up, curve.getTangentAt(t));
        dummy.rotateY((c * 4 + k) % 2 === 0 ? 0.25 : Math.PI / 2 - 0.25);
        dummy.updateMatrix();
        if (k === 0 && lIdx < cycleCount) {
          longInst.setMatrixAt(lIdx++, dummy.matrix);
        } else if (sIdx < totalLinks - cycleCount) {
          shortInst.setMatrixAt(sIdx++, dummy.matrix);
        }
      }
    }
    shortInst.computeBoundingSphere();
    longInst.computeBoundingSphere();
    tagExplode(shortInst, 0, -2, 0);
    tagExplode(longInst, 0, -2, 0);
    group.add(shortInst, longInst);
  } else if (chainStyle === 'wheat') {
    // Spiga / chevron braided tear-drop V-links
    const linkCount = Math.max(28, Math.min(200, Math.round(length / Math.max(1.3, linkThickness * 1.7))));
    const vLinkGeo = new THREE.TorusGeometry(baseMajor * 0.9, wireR * 0.78, tubeSegs, radSegs);
    vLinkGeo.scale(1.55, 0.65, 0.85);
    const inst = new THREE.InstancedMesh(vLinkGeo, metalMat, linkCount * 2);
    for (let i = 0; i < linkCount; i++) {
      const t = i / linkCount;
      const pos = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      for (let wing = -1; wing <= 1; wing += 2) {
        dummy.position.copy(pos);
        dummy.quaternion.setFromUnitVectors(up, tangent);
        dummy.rotateY((i % 2 === 0 ? 0 : Math.PI / 2));
        dummy.rotateZ(wing * 0.52);
        dummy.updateMatrix();
        inst.setMatrixAt(i * 2 + (wing === -1 ? 0 : 1), dummy.matrix);
      }
    }
    inst.computeBoundingSphere();
    tagExplode(inst, 0, -2, 0);
    group.add(inst);
  } else {
    // Classic Cable link (alternating 90-degree oval torus loops)
    const linkCount = Math.max(16, Math.min(180, Math.round(length / Math.max(1.8, linkThickness * 2.4))));
    const linkGeo = new THREE.TorusGeometry(baseMajor, wireR, tubeSegs, radSegs);
    linkGeo.scale(1.4, 0.85, 1.0);
    const inst = new THREE.InstancedMesh(linkGeo, metalMat, linkCount);
    for (let i = 0; i < linkCount; i++) {
      const t = i / linkCount;
      dummy.position.copy(curve.getPointAt(t));
      dummy.quaternion.setFromUnitVectors(up, curve.getTangentAt(t));
      dummy.rotateY(i % 2 === 0 ? 0 : Math.PI / 2);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    tagExplode(inst, 0, -2, 0);
    group.add(inst);
  }

  if (stoneCount > 0) {
    const count = Math.min(stoneCount, 50);
    const useLod = count > 16;
    const gemGeo = createFacetedGemGeometry('round_brilliant', 2.4, useLod);
    const gemInst = new THREE.InstancedMesh(gemGeo, gemMat, count);
    const bezelGeo = new THREE.TorusGeometry(1.3, 0.25, useLod ? 6 : 10, useLod ? 12 : 20);
    const bezelInst = new THREE.InstancedMesh(bezelGeo, metalMat, count);

    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const pos = curve.getPointAt(t);
      dummy.position.copy(pos);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      gemInst.setMatrixAt(i, dummy.matrix);
      bezelInst.setMatrixAt(i, dummy.matrix);
    }
    gemInst.computeBoundingSphere();
    bezelInst.computeBoundingSphere();
    tagExplode(gemInst, 0, 5, 0);
    tagExplode(bezelInst, 0, 3, 0);
    group.add(gemInst, bezelInst);
  }

  const claspPos = curve.getPointAt(0);
  const claspBody = new THREE.Mesh(
    new THREE.CapsuleGeometry(Math.max(0.7, linkThickness * 0.9), 3.2, 8, 16),
    metalMat
  );
  claspBody.position.copy(claspPos);
  tagExplode(claspBody, 0, 6, -4);
  group.add(claspBody);

  return group;
}

export function buildJewelryGroup(
  params: JewelryParams,
  renderMode: ViewportRenderMode,
  isSoftwareGl: boolean,
  isCriticalThin: boolean,
  overrideAccuracy?: AccuracyLevel
): THREE.Group {
  const root = new THREE.Group();
  root.name = `jcad_${params.jewelry_type}`;

  const tessMult = getTessellationMultiplier(overrideAccuracy || params.accuracy_level);
  const metalMat = createMetalMaterial(params, renderMode, isCriticalThin);
  const gemMat = createGemMaterial(params, renderMode, isSoftwareGl);
  const stoneDims = computeStoneDimensions(params.stone_carat, params.stone_cut);
  const t = params.jewelry_type;

  // 1. RING & TOE RING (Uses exact active Indian IS 1-30 or US size)
  if (t === 'ring' || t === 'toe_ring') {
    const innerDiam = getActiveRingDiameterMm(params);
    const innerR = innerDiam / 2;
    const tubeR = Math.max(0.4, params.wall_thickness_mm / 2);
    const arc = t === 'toe_ring' ? Math.PI * 1.72 : Math.PI * 2;

    const shankGeo = createBandShankGeometry(
      innerR,
      params.wall_thickness_mm,
      params.band_width_mm,
      params.band_profile,
      arc,
      tessMult
    );
    const shank = new THREE.Mesh(shankGeo, metalMat);
    if (t === 'toe_ring') {
      shank.rotation.z = -Math.PI * 0.36;
      // Watertight solid end-bead finials on open Indian Bichiya toe-ring ends
      const capGeo = new THREE.SphereGeometry(tubeR * 1.18, 12, 12);
      const majorR = innerR + tubeR;
      [0, arc].forEach((endA) => {
        const worldA = endA - Math.PI * 0.36;
        const cap = new THREE.Mesh(capGeo, metalMat);
        cap.position.set(majorR * Math.cos(worldA), majorR * Math.sin(worldA), 0);
        cap.scale.set(1, 1, Math.max(1, params.band_width_mm / Math.max(0.8, params.wall_thickness_mm)) * 0.72);
        tagExplode(cap, 0, -4, 0);
        root.add(cap);
      });
    }
    shank.castShadow = true;
    shank.receiveShadow = true;
    tagExplode(shank, 0, -4, 0);
    root.add(shank);

    // Optional heritage Milgrain Beaded Rim along shank edges
    if (params.milgrain_beading) {
      const beadCount = 56;
      const beadGeo = new THREE.SphereGeometry(0.18, 6, 6);
      const beadInst = new THREE.InstancedMesh(beadGeo, metalMat, beadCount * 2);
      const dummy = new THREE.Object3D();
      const rimR = innerR + params.wall_thickness_mm * 0.96;
      const zOff = params.band_width_mm * 0.45;
      for (let i = 0; i < beadCount; i++) {
        const a = (i / beadCount) * arc;
        for (let side = 0; side < 2; side++) {
          dummy.position.set(rimR * Math.cos(a), rimR * Math.sin(a), side === 0 ? zOff : -zOff);
          dummy.updateMatrix();
          beadInst.setMatrixAt(i * 2 + side, dummy.matrix);
        }
      }
      beadInst.computeBoundingSphere();
      tagExplode(beadInst, 0, -3, 0);
      root.add(beadInst);
    }

    // Inner comfort sleeve with live engraving bump map when text provided
    const engraveMap = createEngravingBumpTexture(params.engraving);
    const sleeveMat = engraveMap && renderMode === 'studio'
      ? new THREE.MeshPhysicalMaterial({
          color: (metalMat as THREE.MeshPhysicalMaterial).color,
          metalness: (metalMat as THREE.MeshPhysicalMaterial).metalness,
          roughness: (metalMat as THREE.MeshPhysicalMaterial).roughness,
          bumpMap: engraveMap,
          bumpScale: 0.14,
          side: THREE.DoubleSide,
        })
      : metalMat;

    const innerSleeveGeo = new THREE.CylinderGeometry(
      innerR + 0.04,
      innerR + 0.04,
      params.band_width_mm * 0.82,
      Math.max(48, Math.round(64 * tessMult)),
      1,
      true
    );
    innerSleeveGeo.rotateX(Math.PI / 2);
    const innerSleeve = new THREE.Mesh(innerSleeveGeo, sleeveMat);
    tagExplode(innerSleeve, 0, -4, 3);
    root.add(innerSleeve);

    // Eternity band full 360 gem ring OR shoulder pave/channel (LOD enabled > 16 stones)
    if (params.stone_present && params.subtype === 'eternity') {
      const eCount = Math.max(18, Math.min(50, params.stone_count || 22));
      const useLod = eCount > 16;
      const meleeGeo = createFacetedGemGeometry(params.stone_cut, Math.min(2.0, params.band_width_mm * 0.78), useLod);
      const eInst = new THREE.InstancedMesh(meleeGeo, gemMat, eCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < eCount; i++) {
        const a = (i / eCount) * Math.PI * 2;
        const r = innerR + tubeR * 2.02;
        dummy.position.set(r * Math.cos(a), r * Math.sin(a), 0);
        dummy.rotation.set(0, 0, a - Math.PI / 2);
        dummy.updateMatrix();
        eInst.setMatrixAt(i, dummy.matrix);
      }
      eInst.computeBoundingSphere();
      tagExplode(eInst, 0, 5, 0);
      root.add(eInst);
      return root;
    }

    if (params.stone_present && (params.shoulder_style === 'pave' || params.shoulder_style === 'channel') && params.stone_count > 0) {
      const pCount = Math.min(50, Math.max(4, params.stone_count));
      const useLod = pCount > 16;
      const cutType = params.shoulder_style === 'channel' ? 'baguette' : 'round_brilliant';
      const meleeGeo = createFacetedGemGeometry(cutType, pCount > 24 ? 1.0 : 1.3, useLod);
      const meleeInst = new THREE.InstancedMesh(meleeGeo, gemMat, pCount);
      const dummy = new THREE.Object3D();
      const half = Math.floor(pCount / 2);
      const twoRow = pCount > 18;
      for (let i = 0; i < pCount; i++) {
        const side = i < half ? 1 : -1;
        const idx = i < half ? i : i - half;
        const row = twoRow ? idx % 2 : 0;
        const col = twoRow ? Math.floor(idx / 2) : idx;
        const angle = Math.PI / 2 + side * (0.28 + col * 0.12);
        const zOff = twoRow ? (row === 0 ? -0.55 : 0.55) : 0;
        const r = innerR + tubeR * 2.02;
        dummy.position.set(r * Math.cos(angle), r * Math.sin(angle), zOff);
        dummy.rotation.set(0, 0, angle - Math.PI / 2);
        dummy.updateMatrix();
        meleeInst.setMatrixAt(i, dummy.matrix);
      }
      meleeInst.computeBoundingSphere();
      tagExplode(meleeInst, 0, 5, 0);
      root.add(meleeInst);
    }

    // Three-stone flanking side gems
    if (params.stone_present && params.subtype === 'three-stone') {
      const sideDiam = stoneDims.diameterMm * 0.62;
      [-1, 1].forEach((dir) => {
        const angle = Math.PI / 2 + dir * 0.36;
        const rOrbit = innerR + tubeR * 1.9;
        const sideSetting = buildSettingAssembly(params, metalMat, gemMat, sideDiam, 0, tessMult);
        sideSetting.position.set(rOrbit * Math.cos(angle), rOrbit * Math.sin(angle), 0);
        sideSetting.rotation.z = angle - Math.PI / 2;
        tagExplode(sideSetting, dir * 4, 8, 0);
        root.add(sideSetting);
      });
    }

    // Sovereign Maharaja / Rajwadi Dome / Indian Bridal sculptural plinth, fluted gadroons & granulation
    if (
      t === 'ring' &&
      (params.subtype === 'maharaja' || params.subtype === 'rajwadi_dome' || params.subtype === 'indian_bridal')
    ) {
      const throneY = innerR + tubeR * 1.95;
      const domeRadius = Math.max(stoneDims.diameterMm * 0.92, params.band_width_mm * 1.12, 6.2);

      const throneGeo = new THREE.CylinderGeometry(domeRadius * 0.88, domeRadius * 1.12, 2.8, 32);
      const throne = new THREE.Mesh(throneGeo, metalMat);
      throne.position.set(0, throneY + 0.8, 0);
      throne.castShadow = true;
      tagExplode(throne, 0, 5, 0);
      root.add(throne);

      const collarGeo = new THREE.TorusGeometry(domeRadius * 1.04, 0.52, 12, 40);
      collarGeo.rotateX(Math.PI / 2);
      const collar = new THREE.Mesh(collarGeo, metalMat);
      collar.position.set(0, throneY + 1.8, 0);
      tagExplode(collar, 0, 6, 0);
      root.add(collar);

      // 12 radial fluted gadroon ribs + granulation beads around Maharaja crown
      const ribCount = 12;
      const ribGeo = new THREE.SphereGeometry(0.88, 12, 10);
      const ribInst = new THREE.InstancedMesh(ribGeo, metalMat, ribCount);
      const granGeo = new THREE.SphereGeometry(0.42, 8, 8);
      const granInst = new THREE.InstancedMesh(granGeo, metalMat, ribCount * 2);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < ribCount; i++) {
        const a = (i / ribCount) * Math.PI * 2;
        dummy.position.set(domeRadius * 0.96 * Math.cos(a), throneY + 1.1, domeRadius * 0.96 * Math.sin(a));
        dummy.scale.set(1.25, 0.95, 0.85);
        dummy.rotation.set(0, -a, 0);
        dummy.updateMatrix();
        ribInst.setMatrixAt(i, dummy.matrix);

        for (let b = 0; b < 2; b++) {
          const ba = a + b * (Math.PI / ribCount);
          dummy.position.set(domeRadius * 1.1 * Math.cos(ba), throneY + 0.25, domeRadius * 1.1 * Math.sin(ba));
          dummy.scale.set(1, 1, 1);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          granInst.setMatrixAt(i * 2 + b, dummy.matrix);
        }
      }
      ribInst.computeBoundingSphere();
      granInst.computeBoundingSphere();
      tagExplode(ribInst, 0, 7, 0);
      tagExplode(granInst, 0, 6, 0);
      root.add(ribInst, granInst);
    }

    // Royal Seal Signet Crest Plate
    if (t === 'ring' && params.subtype === 'signet') {
      const topY = innerR + tubeR * 1.95;
      const crestR = Math.max(5.8, params.band_width_mm * 0.95);
      const signetGeo = new THREE.CylinderGeometry(crestR * 0.94, crestR * 1.12, 2.6, 8);
      const signetHead = new THREE.Mesh(signetGeo, metalMat);
      signetHead.position.set(0, topY + 0.6, 0);
      signetHead.scale.set(1.18, 1, 0.92);
      signetHead.castShadow = true;
      tagExplode(signetHead, 0, 5, 0);
      root.add(signetHead);

      const bezelRimGeo = new THREE.TorusGeometry(crestR * 0.88, 0.45, 12, 32);
      bezelRimGeo.rotateX(Math.PI / 2);
      const bezelRim = new THREE.Mesh(bezelRimGeo, metalMat);
      bezelRim.position.set(0, topY + 1.95, 0);
      bezelRim.scale.set(1.18, 1, 0.92);
      tagExplode(bezelRim, 0, 6, 0);
      root.add(bezelRim);
    }

    // Split-Shank / Cathedral dual sweeping upper shoulder rails
    if (t === 'ring' && (params.subtype === 'split_shank' || params.subtype === 'cathedral')) {
      const splitOffset = Math.max(0.85, params.band_width_mm * 0.44);
      [-1, 1].forEach((side) => {
        const arcSpan = Math.PI * 0.72;
        const railGeo = new THREE.TorusGeometry(
          innerR + tubeR * 1.24,
          Math.max(0.45, tubeR * 0.56),
          14,
          48,
          arcSpan
        );
        railGeo.rotateZ(Math.PI * 0.5 - arcSpan * 0.5);
        const rail = new THREE.Mesh(railGeo, metalMat);
        rail.position.set(0, 0, side * splitOffset);
        rail.castShadow = true;
        tagExplode(rail, 0, 2, side * 3);
        root.add(rail);
      });
    }

    if (params.stone_present) {
      const seatOffset =
        params.subtype === 'maharaja' || params.subtype === 'rajwadi_dome' || params.subtype === 'indian_bridal'
          ? 2.2
          : params.subtype === 'signet'
          ? 1.8
          : 0;
      const setting = buildSettingAssembly(
        params,
        metalMat,
        gemMat,
        stoneDims.diameterMm,
        innerR + tubeR * 1.95 + seatOffset,
        tessMult
      );
      root.add(setting);
    }
    return root;
  }

  // 2. BANGLE, CUFF BRACELET, ARMLET, NOSE RING
  if (t === 'bangle' || t === 'cuff_bracelet' || t === 'armlet' || t === 'nose_ring') {
    const innerD =
      t === 'armlet' ? (params.arm_circumference_cm * 10) / Math.PI
      : t === 'nose_ring' ? params.bangle_diameter_mm
      : getActiveBangleDiameterMm(params);
    const innerR = innerD / 2;
    const thickness = t === 'nose_ring' ? params.wire_thickness_mm : params.wall_thickness_mm;
    const width =
      t === 'nose_ring' ? params.wire_thickness_mm
      : t === 'armlet' ? params.band_width_mm
      : params.bangle_width_mm;
    const tubeR = Math.max(0.3, thickness / 2);
    const arc =
      t === 'cuff_bracelet' || params.opening_type === 'cuff'
        ? Math.PI * Math.max(1.3, 2 - params.cuff_opening_mm / Math.max(40, innerD))
        : t === 'nose_ring' ? Math.PI * 1.85
        : Math.PI * 2;

    const bandGeo = new THREE.TorusGeometry(
      innerR + tubeR,
      tubeR,
      Math.max(18, Math.round(28 * tessMult)),
      Math.max(72, Math.round(120 * tessMult)),
      arc
    );
    bandGeo.scale(1, 1, Math.max(1, width / Math.max(0.6, thickness)));
    bandGeo.rotateX(Math.PI / 2);
    if (arc < Math.PI * 2) {
      bandGeo.rotateZ(-(Math.PI * 2 - arc) / 2);
    }
    const band = new THREE.Mesh(bandGeo, metalMat);
    band.castShadow = true;
    tagExplode(band, 0, -5, 0);
    root.add(band);

    // Solid domed/ball end-caps on open cuffs, nose rings & open armlets so cross-sections stay watertight
    if (arc < Math.PI * 2 - 0.01) {
      const capRadius = t === 'cuff_bracelet' || t === 'armlet' ? tubeR * 1.38 : tubeR * 1.15;
      const capGeo = new THREE.SphereGeometry(capRadius, 14, 14);
      const majorR = innerR + tubeR;
      const zGapOffset = -(Math.PI * 2 - arc) / 2;
      [0, arc].forEach((rawA) => {
        // Matching bandGeo.rotateX(PI/2) + bandGeo.rotateZ(zGapOffset) -> mapped via rotated space
        const aRot = rawA;
        const px = majorR * Math.cos(aRot);
        const py = majorR * Math.sin(aRot);
        const cosZ = Math.cos(zGapOffset);
        const sinZ = Math.sin(zGapOffset);
        const cap = new THREE.Mesh(capGeo, metalMat);
        // After rotateX(PI/2), torus lies on XZ plane with point (px, 0, py), then rotateZ rotates XY
        cap.position.set(px * cosZ, px * sinZ, py);
        cap.scale.set(1, Math.max(1, width / Math.max(0.6, thickness)) * 0.65, 1);
        tagExplode(cap, 0, -5, 0);
        root.add(cap);
      });
    }

    if (params.opening_type === 'hinged' && t !== 'nose_ring') {
      const hingeGeo = new THREE.CylinderGeometry(tubeR * 1.35, tubeR * 1.35, width * 1.05, 16);
      const hinge = new THREE.Mesh(hingeGeo, metalMat);
      hinge.position.set(innerR + tubeR, 0, 0);
      tagExplode(hinge, 6, 0, 0);
      const claspPin = new THREE.Mesh(hingeGeo, metalMat);
      claspPin.position.set(-(innerR + tubeR), 0, 0);
      tagExplode(claspPin, -6, 0, 0);
      root.add(hinge, claspPin);
    }

    // Maharaja Elephant-Spine & Rajwadi Makara Kada structural dorsal ridge + terminal finials
    if (params.subtype === 'maharaja_kada' || params.subtype === 'rajwadi_makara' || params.subtype === 'kada_indian') {
      const majorR = innerR + tubeR;
      const ridgeGeo = new THREE.TorusGeometry(
        majorR + tubeR * 0.78,
        Math.max(0.55, tubeR * 0.48),
        14,
        Math.max(64, Math.round(96 * tessMult)),
        arc
      );
      ridgeGeo.rotateX(Math.PI / 2);
      if (arc < Math.PI * 2) {
        ridgeGeo.rotateZ(-(Math.PI * 2 - arc) / 2);
      }
      const ridge = new THREE.Mesh(ridgeGeo, metalMat);
      tagExplode(ridge, 0, -4, 0);
      root.add(ridge);

      if (params.subtype === 'rajwadi_makara' || params.subtype === 'maharaja_kada') {
        const bossGeo = new THREE.SphereGeometry(Math.max(2.1, tubeR * 1.55), 14, 14);
        [-1, 1].forEach((dir) => {
          const boss = new THREE.Mesh(bossGeo, metalMat);
          boss.position.set(dir * (majorR + tubeR * 0.45), 0, -majorR * 0.16);
          boss.scale.set(1.15, 0.9, 1.35);
          tagExplode(boss, dir * 5, 0, -3);
          root.add(boss);
        });
      }
    }

    if (params.stone_present && t !== 'nose_ring') {
      const setting = buildSettingAssembly(params, metalMat, gemMat, stoneDims.diameterMm, 0, tessMult);
      setting.position.set(0, 0, -(innerR + tubeR * 2));
      setting.rotation.x = -Math.PI / 2;
      tagExplode(setting, 0, 6, -6);
      root.add(setting);
    } else if (params.stone_present && t === 'nose_ring') {
      const tinyGem = new THREE.Mesh(createFacetedGemGeometry(params.stone_cut, 1.8), gemMat);
      tinyGem.position.set(0, 0, -(innerR + tubeR));
      tagExplode(tinyGem, 0, 3, -3);
      root.add(tinyGem);
    }
    return root;
  }

  // 3. NECKLACE, CHOKER, BRACELET, ANKLET, WAIST CHAIN, BODY CHAIN, EAR CHAIN
  if (
    t === 'necklace' || t === 'choker' || t === 'bracelet' ||
    t === 'anklet' || t === 'waist_chain' || t === 'body_chain' || t === 'ear_chain'
  ) {
    const lenCm =
      t === 'waist_chain' || t === 'body_chain'
        ? params.waist_circumference_cm
        : params.chain_length_cm;
    const radius = Math.max(18, (lenCm * 10) / (Math.PI * 2));
    const pts: THREE.Vector3[] = [];
    const segs = 32;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const drapeY = t === 'necklace' ? -Math.cos(a) * 14 : 0;
      const ovalZ = t === 'choker' || t === 'bracelet' ? 0.85 : 1.0;
      pts.push(new THREE.Vector3(radius * Math.sin(a), drapeY, radius * Math.cos(a) * ovalZ));
    }
    const chainGroup = buildChainCurveGroup(
      pts,
      t === 'ear_chain' ? params.wire_thickness_mm : params.wall_thickness_mm,
      params.chain_style,
      metalMat,
      gemMat,
      params.stone_present ? params.stone_count : 0,
      true,
      tessMult
    );
    root.add(chainGroup);

    if (t === 'body_chain') {
      const harnessPts = pts.map((v) => new THREE.Vector3(v.x * 0.72, v.y + 38, v.z * 0.72));
      const harness = buildChainCurveGroup(harnessPts, params.wall_thickness_mm, params.chain_style, metalMat, gemMat, 4, true, tessMult);
      tagExplode(harness, 0, 12, 0);
      root.add(harness);
    }

    if (params.stone_present && (t === 'necklace' || t === 'choker')) {
      const drop = buildSettingAssembly(params, metalMat, gemMat, stoneDims.diameterMm * 1.1, 0, tessMult);
      drop.position.set(0, -14, radius);
      drop.rotation.x = Math.PI / 2;
      tagExplode(drop, 0, -6, 8);
      root.add(drop);
    }

    // Authentic Indian Mangalsutra & Maharashtrian Vati Mangalsutra Black Onyx & Twin 22K Vati Cups
    if (params.subtype === 'mangalsutra' || params.subtype === 'vati_mangalsutra') {
      const beadMat = new THREE.MeshPhysicalMaterial({ color: 0x111216, roughness: 0.14, metalness: 0.1, clearcoat: 0.9 });
      const beadCount = 26;
      const onyxGeo = new THREE.SphereGeometry(1.15, 10, 10);
      const onyxInst = new THREE.InstancedMesh(onyxGeo, beadMat, beadCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < beadCount; i++) {
        const a = (i / beadCount) * Math.PI * 2;
        const drapeY = t === 'necklace' ? -Math.cos(a) * 14 : 0;
        dummy.position.set(radius * Math.sin(a), drapeY, radius * Math.cos(a));
        dummy.updateMatrix();
        onyxInst.setMatrixAt(i, dummy.matrix);
      }
      onyxInst.computeBoundingSphere();
      tagExplode(onyxInst, 0, 2, 0);
      root.add(onyxInst);

      if (params.subtype === 'vati_mangalsutra') {
        const vatiGeo = new THREE.SphereGeometry(4.1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56);
        [-4.4, 4.4].forEach((vx) => {
          const cup = new THREE.Mesh(vatiGeo, metalMat);
          cup.position.set(vx, -15.5, radius + 1.2);
          cup.rotation.x = Math.PI * 0.48;
          tagExplode(cup, vx * 0.8, -8, 8);
          root.add(cup);
        });
      }
    }

    // Authentic Indian Heritage Rani Haar / Maharani Double-Drape Haar / Temple Kasu gold coin drops
    if (
      (t === 'necklace' || t === 'choker') &&
      (params.subtype === 'haar_rani' || params.subtype === 'maharani_haar' || params.subtype === 'temple_kasu')
    ) {
      if (params.subtype === 'maharani_haar') {
        const lowerPts = pts.map((v) => new THREE.Vector3(v.x * 1.12, v.y - 11.5, v.z * 1.12));
        const lowerStrand = buildChainCurveGroup(
          lowerPts,
          params.wall_thickness_mm * 0.92,
          params.chain_style,
          metalMat,
          gemMat,
          params.stone_present ? Math.min(20, Math.max(8, params.stone_count)) : 0,
          true,
          tessMult
        );
        tagExplode(lowerStrand, 0, -10, 4);
        root.add(lowerStrand);
      }

      const coinCount = params.subtype === 'temple_kasu' ? 15 : params.subtype === 'maharani_haar' ? 13 : 9;
      const coinGeo = new THREE.CylinderGeometry(2.6, 2.6, 0.65, 20);
      coinGeo.rotateX(Math.PI / 2);
      const coinInst = new THREE.InstancedMesh(coinGeo, metalMat, coinCount);
      const dummy = new THREE.Object3D();
      const tierMult = params.subtype === 'maharani_haar' ? 1.12 : 1.0;
      const yOffset = params.subtype === 'maharani_haar' ? -14.8 : -3.2;
      for (let i = 0; i < coinCount; i++) {
        const a = ((i - (coinCount - 1) / 2) / Math.max(1, coinCount)) * Math.PI * 0.85;
        const drapeY = t === 'necklace' ? -Math.cos(a) * 14 + yOffset : yOffset;
        dummy.position.set(
          radius * tierMult * Math.sin(a),
          drapeY,
          radius * tierMult * Math.cos(a) * (t === 'choker' ? 0.85 : 1.0)
        );
        dummy.rotation.set(0, a, 0);
        dummy.updateMatrix();
        coinInst.setMatrixAt(i, dummy.matrix);
      }
      coinInst.computeBoundingSphere();
      tagExplode(coinInst, 0, -9, 2);
      root.add(coinInst);
    }

    // Articulated 4-Prong Tennis Bracelet Basket Collets
    if (t === 'bracelet' && (params.subtype === 'tennis' || params.subtype === 'tennis_bracelet')) {
      const colletCount = Math.max(16, Math.min(48, params.stone_count || 32));
      const boxGeo = new THREE.BoxGeometry(2.6, 1.8, 2.6);
      const boxInst = new THREE.InstancedMesh(boxGeo, metalMat, colletCount);
      const gemGeo = createFacetedGemGeometry(params.stone_cut, 2.2, true);
      const tGemInst = new THREE.InstancedMesh(gemGeo, gemMat, colletCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < colletCount; i++) {
        const a = (i / colletCount) * Math.PI * 2;
        const px = radius * Math.sin(a);
        const pz = radius * 0.85 * Math.cos(a);
        dummy.position.set(px, 0, pz);
        dummy.rotation.set(0, a, 0);
        dummy.updateMatrix();
        boxInst.setMatrixAt(i, dummy.matrix);
        dummy.position.set(px, 1.15, pz);
        dummy.updateMatrix();
        tGemInst.setMatrixAt(i, dummy.matrix);
      }
      boxInst.computeBoundingSphere();
      tGemInst.computeBoundingSphere();
      tagExplode(boxInst, 0, 2, 0);
      tagExplode(tGemInst, 0, 6, 0);
      root.add(boxInst, tGemInst);
    }

    // Silver/Gold Bridal Payal Ghungroo Chime Clusters
    if (t === 'anklet' && params.subtype === 'payal_ghungroo') {
      const bellCount = 24;
      const bellGeo = new THREE.SphereGeometry(1.55, 10, 10);
      const bellInst = new THREE.InstancedMesh(bellGeo, metalMat, bellCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < bellCount; i++) {
        const a = (i / bellCount) * Math.PI * 2;
        const radialOffset = i % 2 === 0 ? 3.2 : 2.1;
        dummy.position.set((radius + radialOffset) * Math.sin(a), -1.8, (radius + radialOffset) * Math.cos(a));
        dummy.updateMatrix();
        bellInst.setMatrixAt(i, dummy.matrix);
      }
      bellInst.computeBoundingSphere();
      tagExplode(bellInst, 0, -5, 0);
      root.add(bellInst);
    }
    return root;
  }

  // 4. PENDANT, BROOCH, KEYCHAIN
  if (t === 'pendant' || t === 'brooch' || t === 'keychain') {
    const h = params.pendant_height_mm;
    const w = params.pendant_width_mm;
    const thickness = Math.max(0.8, params.wall_thickness_mm);

    if (t === 'keychain') {
      // Rounded-rectangle extruded fob tag + double coiled split-ring
      const rw = Math.max(14, w);
      const rh = Math.max(20, h);
      const rad = Math.min(4.2, rw * 0.2);
      const tagShape = new THREE.Shape();
      tagShape.moveTo(-rw / 2 + rad, -rh / 2);
      tagShape.lineTo(rw / 2 - rad, -rh / 2);
      tagShape.quadraticCurveTo(rw / 2, -rh / 2, rw / 2, -rh / 2 + rad);
      tagShape.lineTo(rw / 2, rh / 2 - rad);
      tagShape.quadraticCurveTo(rw / 2, rh / 2, rw / 2 - rad, rh / 2);
      tagShape.lineTo(-rw / 2 + rad, rh / 2);
      tagShape.quadraticCurveTo(-rw / 2, rh / 2, -rw / 2, rh / 2 - rad);
      tagShape.lineTo(-rw / 2, -rh / 2 + rad);
      tagShape.quadraticCurveTo(-rw / 2, -rh / 2, -rw / 2 + rad, -rh / 2);

      const fobGeo = new THREE.ExtrudeGeometry(tagShape, {
        depth: thickness,
        bevelEnabled: true,
        bevelThickness: 0.45,
        bevelSize: 0.45,
        bevelSegments: 3,
      });
      fobGeo.center();
      const fobMesh = new THREE.Mesh(fobGeo, metalMat);
      fobMesh.castShadow = true;
      tagExplode(fobMesh, 0, -3, 0);
      root.add(fobMesh);

      const splitR = Math.max(6.5, params.split_ring_opening_mm * 3.0);
      [-0.42, 0.42].forEach((zCoil) => {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(splitR, 0.85, 14, 36), metalMat);
        coil.position.set(0, rh / 2 + splitR - 0.5, zCoil);
        tagExplode(coil, 0, 9, zCoil * 4);
        root.add(coil);
      });
    } else {
      const frameGeo = new THREE.TorusGeometry(w / 2, thickness * 0.85, Math.round(20 * tessMult), Math.round(64 * tessMult));
      frameGeo.scale(1, h / Math.max(1, w), 1);
      const frame = new THREE.Mesh(frameGeo, metalMat);
      frame.castShadow = true;
      tagExplode(frame, 0, -3, 0);
      root.add(frame);

      const backingGeo = new THREE.CylinderGeometry(w * 0.44, w * 0.44, thickness * 0.7, Math.round(36 * tessMult));
      backingGeo.rotateX(Math.PI / 2);
      backingGeo.scale(1, h / Math.max(1, w), 1);
      const backing = new THREE.Mesh(backingGeo, metalMat);
      backing.position.z = -thickness * 0.4;
      tagExplode(backing, 0, 0, -6);
      root.add(backing);

      if (t === 'pendant') {
        const bailR = Math.max(2, params.bail_inner_mm / 2);
        const bail = new THREE.Mesh(new THREE.TorusGeometry(bailR, 0.8, 14, 32), metalMat);
        bail.position.set(0, h / 2 + bailR + 0.5, 0);
        tagExplode(bail, 0, 8, 0);
        root.add(bail);
      } else {
        const pinGeo = new THREE.CylinderGeometry(params.pin_diameter_mm / 2, params.pin_diameter_mm / 2, w * 0.9, 12);
        pinGeo.rotateZ(Math.PI / 2);
        const pin = new THREE.Mesh(pinGeo, metalMat);
        pin.position.set(0, 0, -thickness * 1.4);
        tagExplode(pin, 0, 0, -10);
        root.add(pin);
      }
    }

    if (t === 'pendant' && params.subtype === 'maang_tikka') {
      // Forehead pearl fringe drops + upper hair-parting chain & hook
      const pearlMat = new THREE.MeshPhysicalMaterial({ color: 0xfbf7ef, roughness: 0.16, clearcoat: 0.9 });
      const pearlGeo = new THREE.SphereGeometry(1.15, 10, 10);
      [-w * 0.32, 0, w * 0.32].forEach((px, idx) => {
        const py = -h * 0.56 - (idx === 1 ? 2.4 : 1.0);
        const drop = new THREE.Mesh(pearlGeo, pearlMat);
        drop.position.set(px, py, 0);
        tagExplode(drop, px * 0.2, -5, 0);
        root.add(drop);
      });
      const chainPts = [
        new THREE.Vector3(0, h / 2 + 2.5, 0),
        new THREE.Vector3(0, h / 2 + 16, 2),
        new THREE.Vector3(0, h / 2 + 32, 0),
      ];
      const upperChain = buildChainCurveGroup(chainPts, 1.05, 'box', metalMat, gemMat, 3, false, tessMult);
      tagExplode(upperChain, 0, 10, 0);
      root.add(upperChain);
    }

    if (params.stone_present) {
      const setting = buildSettingAssembly(params, metalMat, gemMat, stoneDims.diameterMm, 0, tessMult);
      setting.rotation.x = Math.PI / 2;
      tagExplode(setting, 0, 0, 8);
      root.add(setting);
    }
    return root;
  }

  // 5. EARRING (pair)
  if (t === 'earring') {
    const offsets = [-12, 12];
    offsets.forEach((xOff, idx) => {
      const ear = new THREE.Group();
      ear.position.x = xOff;
      const postLen = 10;
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(params.post_diameter_mm / 2, params.post_diameter_mm / 2, postLen, 14),
        metalMat
      );
      post.rotation.x = Math.PI / 2;
      post.position.z = -postLen / 2;
      tagExplode(post, idx === 0 ? -4 : 4, 0, -6);
      ear.add(post);

      const backDisc = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 1.0, 20), metalMat);
      backDisc.rotation.x = Math.PI / 2;
      backDisc.position.z = -postLen + 2;
      tagExplode(backDisc, idx === 0 ? -4 : 4, 0, -11);
      ear.add(backDisc);

      if (params.earring_style === 'chandbali' || params.subtype === 'chandbali') {
        // Authentic Indian Chandbali Crescent Moon + Pearl Fringe
        const moonR = Math.max(7.2, params.drop_length_mm * 0.34);
        const moonCenterY = -moonR * 1.15 - 2.0;
        const crescent = new THREE.Mesh(
          new THREE.TorusGeometry(moonR, 1.35, 16, Math.round(48 * tessMult), Math.PI * 1.32),
          metalMat
        );
        crescent.rotation.z = -Math.PI * 1.16;
        crescent.scale.set(1.0, 1.08, 0.72);
        crescent.position.y = moonCenterY;
        tagExplode(crescent, idx === 0 ? -3 : 3, -4, 0);
        ear.add(crescent);

        const pearlMat = new THREE.MeshPhysicalMaterial({ color: 0xfbf7ef, roughness: 0.16, clearcoat: 0.9 });
        const dropGeo = new THREE.SphereGeometry(0.95, 10, 10);
        const pearlCount = 11;
        const dropInst = new THREE.InstancedMesh(dropGeo, pearlMat, pearlCount);
        const dummy = new THREE.Object3D();
        for (let g = 0; g < pearlCount; g++) {
          const ga = -Math.PI * 0.85 + (g / (pearlCount - 1)) * Math.PI * 0.7;
          dummy.position.set(moonR * 1.06 * Math.cos(ga), moonCenterY + moonR * 1.12 * Math.sin(ga) - 1.6, 0);
          dummy.updateMatrix();
          dropInst.setMatrixAt(g, dummy.matrix);
        }
        dropInst.computeBoundingSphere();
        ear.add(dropInst);
      } else if (params.earring_style === 'jhumka' || params.subtype === 'jhumka' || params.subtype === 'kundan_jhumka' || params.subtype === 'nizam_jhumka') {
        const bellR = Math.max(5.5, params.drop_length_mm * 0.28);
        const bellH = Math.max(7.0, params.drop_length_mm * 0.36);
        const bellGeo = new THREE.SphereGeometry(bellR, Math.round(28 * tessMult), 16, 0, Math.PI * 2, 0, Math.PI * 0.55);
        bellGeo.scale(1, bellH / bellR, 1);
        const bell = new THREE.Mesh(bellGeo, metalMat);
        bell.position.y = -bellH * 0.95 - 2;
        tagExplode(bell, idx === 0 ? -3 : 3, -4, 0);
        ear.add(bell);

        if (params.subtype === 'kundan_jhumka') {
          const lotusGeo = new THREE.CylinderGeometry(bellR * 0.72, bellR * 0.52, 2.4, 8);
          lotusGeo.rotateX(Math.PI / 2);
          const lotus = new THREE.Mesh(lotusGeo, metalMat);
          lotus.position.set(0, 0.5, 0);
          tagExplode(lotus, idx === 0 ? -2 : 2, 3, 2);
          ear.add(lotus);
        }

        const rim = new THREE.Mesh(new THREE.TorusGeometry(bellR * 0.98, 0.52, 10, Math.round(32 * tessMult)), metalMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = -bellH * 0.95 - 2;
        ear.add(rim);

        const pearlMat = new THREE.MeshPhysicalMaterial({ color: 0xfbf7ef, roughness: 0.16, clearcoat: 0.9 });
        const dropGeo = new THREE.SphereGeometry(0.85, 8, 8);
        const dropInst = new THREE.InstancedMesh(dropGeo, pearlMat, 12);
        const dummy = new THREE.Object3D();
        for (let g = 0; g < 12; g++) {
          const ga = (g / 12) * Math.PI * 2;
          dummy.position.set(bellR * 0.96 * Math.cos(ga), -bellH * 0.95 - 3.3, bellR * 0.96 * Math.sin(ga));
          dummy.updateMatrix();
          dropInst.setMatrixAt(g, dummy.matrix);
        }
        dropInst.computeBoundingSphere();
        ear.add(dropInst);
      } else if (params.earring_style === 'hoop' || params.earring_style === 'huggie') {
        const hoopR = Math.max(5, params.drop_length_mm / 2);
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(hoopR, 1.1, 18, Math.round(48 * tessMult)), metalMat);
        hoop.position.y = -hoopR;
        ear.add(hoop);
      } else if (params.earring_style !== 'stud') {
        const dropLen = Math.max(10, params.drop_length_mm);
        const linkBar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, dropLen * 0.55, 10), metalMat);
        linkBar.position.y = -dropLen * 0.35;
        ear.add(linkBar);

        if (params.stone_present) {
          const dropStone = buildSettingAssembly(params, metalMat, gemMat, stoneDims.diameterMm * 0.9, 0, tessMult);
          dropStone.position.y = -dropLen * 0.7;
          dropStone.rotation.x = Math.PI / 2;
          ear.add(dropStone);
        }
      }

      if (params.stone_present) {
        const studHead = buildSettingAssembly(params, metalMat, gemMat, stoneDims.diameterMm * 0.72, 0, tessMult);
        studHead.rotation.x = Math.PI / 2;
        ear.add(studHead);
      }
      root.add(ear);
    });
    return root;
  }

  // 6. TIARA & HAIRPIN
  if (t === 'tiara') {
    const radius = params.tiara_circumference_mm / Math.PI;
    const baseBand = new THREE.Mesh(
      new THREE.TorusGeometry(radius, Math.max(0.8, params.wall_thickness_mm), 18, Math.round(80 * tessMult), Math.PI * 1.15),
      metalMat
    );
    baseBand.rotation.x = Math.PI / 2;
    baseBand.rotation.z = -Math.PI * 0.575;
    tagExplode(baseBand, 0, -6, 0);
    root.add(baseBand);

    const archCount = 9;
    for (let i = 0; i < archCount; i++) {
      const frac = i / (archCount - 1) - 0.5;
      const angle = frac * Math.PI * 0.85;
      const peakH = params.tiara_height_mm * (1 - Math.abs(frac) * 1.35);
      const x = radius * Math.sin(angle);
      const z = radius * Math.cos(angle);

      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(Math.max(4, peakH * 0.45), Math.max(0.6, params.wall_thickness_mm * 0.7), 12, 24, Math.PI),
        metalMat
      );
      arch.position.set(x, peakH * 0.25, z);
      arch.rotation.y = angle;
      tagExplode(arch, x * 0.15, 6, z * 0.15);
      root.add(arch);

      if (params.stone_present) {
        const gemSize = Math.max(2.2, stoneDims.diameterMm * (1 - Math.abs(frac) * 0.8));
        const gem = new THREE.Mesh(createFacetedGemGeometry(params.stone_cut, gemSize), gemMat);
        gem.position.set(x, peakH * 0.72, z);
        gem.rotation.x = Math.PI / 2;
        gem.rotation.z = -angle;
        tagExplode(gem, x * 0.2, 12, z * 0.2);
        root.add(gem);
      }
    }
    return root;
  }

  if (t === 'hairpin') {
    const len = params.hairpin_length_mm;
    const tineSpacing = 8;
    [-tineSpacing / 2, tineSpacing / 2].forEach((x) => {
      const tine = new THREE.Mesh(
        new THREE.CylinderGeometry(params.wire_thickness_mm / 2, params.wire_thickness_mm * 0.35, len, 14),
        metalMat
      );
      tine.position.set(x, -len / 2, 0);
      root.add(tine);
    });
    const bridge = new THREE.Mesh(new THREE.TorusGeometry(tineSpacing / 2, params.wire_thickness_mm / 2, 12, 24, Math.PI), metalMat);
    root.add(bridge);
    // Ornamental scrolled floral arch + flanking stones
    [-1, 1].forEach((dir) => {
      const scroll = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.55, 10, 24, Math.PI * 1.25), metalMat);
      scroll.position.set(dir * 5.2, 2.2, 0);
      scroll.rotation.z = dir * -0.45;
      root.add(scroll);
      if (params.stone_present) {
        const wingGem = new THREE.Mesh(createFacetedGemGeometry('marquise', Math.max(2.6, stoneDims.diameterMm * 0.55), true), gemMat);
        wingGem.position.set(dir * 6.5, 3.2, 1.0);
        wingGem.rotation.set(Math.PI / 2, 0, dir * -0.6);
        root.add(wingGem);
      }
    });
    if (params.stone_present) {
      const crown = buildSettingAssembly(params, metalMat, gemMat, stoneDims.diameterMm, 3, tessMult);
      crown.rotation.x = Math.PI / 2;
      root.add(crown);
    }
    return root;
  }

  // 7. CUFFLINKS, TIE BAR, TIE PIN, MONEY CLIP, WATCH BAND, BELLY RING
  if (t === 'cufflinks') {
    [-14, 14].forEach((xOff) => {
      const unit = new THREE.Group();
      unit.position.x = xOff;
      const r = params.face_size_mm / 2;
      const segs = params.face_shape === 'square' || params.face_shape === 'rectangular' ? 4 : params.face_shape === 'hexagonal' ? 6 : 36;
      const faceGeo = new THREE.CylinderGeometry(r, r, params.wall_thickness_mm * 1.4, segs);
      if (segs === 4) faceGeo.rotateY(Math.PI / 4);
      faceGeo.rotateX(Math.PI / 2);
      const face = new THREE.Mesh(faceGeo, metalMat);
      unit.add(face);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 12, 12), metalMat);
      post.rotation.x = Math.PI / 2;
      post.position.z = -7;
      unit.add(post);

      const swivel = new THREE.Mesh(new THREE.CapsuleGeometry(1.3, 10, 8, 12), metalMat);
      swivel.rotation.z = Math.PI / 2;
      swivel.position.z = -13;
      tagExplode(swivel, 0, 0, -8);
      unit.add(swivel);

      if (params.stone_present) {
        const gem = new THREE.Mesh(createFacetedGemGeometry(params.stone_cut, Math.min(r * 1.2, stoneDims.diameterMm)), gemMat);
        gem.rotation.x = Math.PI / 2;
        gem.position.z = params.wall_thickness_mm;
        unit.add(gem);
      }
      root.add(unit);
    });
    return root;
  }

  if (t === 'tie_bar' || t === 'money_clip') {
    const len = params.clip_length_mm;
    const w = params.band_width_mm;
    const th = params.wall_thickness_mm;
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(len, th, w), metalMat);
    topBar.position.y = 2.2;
    tagExplode(topBar, 0, 6, 0);

    const bottomBar = new THREE.Mesh(new THREE.BoxGeometry(len * 0.92, th * 0.85, w), metalMat);
    bottomBar.position.set(-len * 0.04, -1.6, 0);
    tagExplode(bottomBar, 0, -6, 0);

    const bend = new THREE.Mesh(new THREE.TorusGeometry(2.0, th * 0.55, 14, 24, Math.PI), metalMat);
    bend.rotation.z = -Math.PI / 2;
    bend.position.set(len / 2, 0.3, 0);
    bend.scale.set(1, 1, w / Math.max(1, th * 2));
    root.add(topBar, bottomBar, bend);

    if (params.stone_present) {
      const gem = buildSettingAssembly(params, metalMat, gemMat, stoneDims.diameterMm * 0.7, 2.2 + th / 2, tessMult);
      gem.position.x = -len * 0.25;
      root.add(gem);
    }
    return root;
  }

  if (t === 'tie_pin') {
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(params.pin_diameter_mm / 2, params.pin_diameter_mm * 0.2, params.clip_length_mm, 14),
      metalMat
    );
    stem.rotation.x = Math.PI / 2;
    stem.position.z = -params.clip_length_mm / 2;
    root.add(stem);
    const head = buildSettingAssembly(params, metalMat, gemMat, stoneDims.diameterMm, 0, tessMult);
    head.rotation.x = Math.PI / 2;
    root.add(head);
    return root;
  }

  if (t === 'belly_ring') {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, params.bar_length_mm / 2, 0),
      new THREE.Vector3(0, 0, 4.5),
      new THREE.Vector3(0, -params.bar_length_mm / 2, 0)
    );
    const barR = params.gauge === '14G' ? 0.8 : 0.6;
    const bar = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, barR, 14, false), metalMat);
    const topBall = new THREE.Mesh(new THREE.SphereGeometry(2.2, 20, 20), metalMat);
    topBall.position.set(0, params.bar_length_mm / 2, 0);
    const bottomSetting = buildSettingAssembly(params, metalMat, gemMat, stoneDims.diameterMm, -params.bar_length_mm / 2, tessMult);
    bottomSetting.rotation.x = Math.PI / 2;
    root.add(bar, topBall, bottomSetting);
    return root;
  }

  // 8. WATCH BAND (3-Piece Oyster Beveled Bracelet + End Spring-Bar Lugs)
  const linkCount = 16;
  const lugW = Math.max(12, params.lug_width_mm);
  const linkLen = 8.0;
  const th = Math.max(1.6, params.wall_thickness_mm);
  const radius = Math.max(26, (params.chain_length_cm * 10) / (Math.PI * 2));

  const outerGeo = new THREE.BoxGeometry(lugW * 0.31, th, linkLen * 0.86);
  const centerGeo = new THREE.BoxGeometry(lugW * 0.34, th * 1.18, linkLen * 0.9);
  const leftInst = new THREE.InstancedMesh(outerGeo, metalMat, linkCount);
  const rightInst = new THREE.InstancedMesh(outerGeo, metalMat, linkCount);
  const centerInst = new THREE.InstancedMesh(centerGeo, metalMat, linkCount);

  const dummy = new THREE.Object3D();
  for (let i = 0; i < linkCount; i++) {
    const a = (i / linkCount) * Math.PI * 2;
    const cy = radius * Math.sin(a);
    const cz = radius * Math.cos(a);
    const rx = -a + Math.PI / 2;

    dummy.position.set(-lugW * 0.345, cy, cz);
    dummy.rotation.set(rx, 0, 0);
    dummy.updateMatrix();
    leftInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lugW * 0.345, cy, cz);
    dummy.updateMatrix();
    rightInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(0, cy, cz);
    dummy.updateMatrix();
    centerInst.setMatrixAt(i, dummy.matrix);
  }
  leftInst.computeBoundingSphere();
  rightInst.computeBoundingSphere();
  centerInst.computeBoundingSphere();
  tagExplode(leftInst, -4, 0, 0);
  tagExplode(rightInst, 4, 0, 0);
  tagExplode(centerInst, 0, 2, 0);
  root.add(leftInst, rightInst, centerInst);

  // Spring-bar end-lug tubes
  const lugBarGeo = new THREE.CylinderGeometry(0.9, 0.9, lugW + 1.4, 14);
  lugBarGeo.rotateZ(Math.PI / 2);
  [-1, 1].forEach((dir) => {
    const lugBar = new THREE.Mesh(lugBarGeo, metalMat);
    lugBar.position.set(0, radius, dir * 5.2);
    tagExplode(lugBar, 0, 5, dir * 3);
    root.add(lugBar);
  });
  return root;
}
