import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import {
  JEWELRY_TYPE_MAP,
  JewelryParams,
  METALS,
  STONE_CUTS,
  getActiveBangleDiameterMm,
  getActiveRingDiameterMm,
} from '../data/jewelryRegistry';
import { computeStoneDimensions, EngineeringReport } from './refinementEngine';

export interface C11MetrologyResult {
  engine: string;
  precisionTargetMm: string;
  jewelryType: string;
  metal: string;
  innerDiameterMm: number;
  outerDiameterMm: number;
  innerCircumferenceMm: number;
  crossSectionPerimeterMm: number;
  analyticVolumeMm3: number;
  massGrams: number;
  massTola: number;
  shrinkageCompensationScale: number;
  chordalDeviationMm: number;
  indianRingSizeExact: number;
  elapsedMs?: number;
}

export interface NativeCadResult {
  metrics: {
    engine: string;
    mode: string;
    triangles: number;
    volumeMm3: number;
    minWallMm: number;
    chordalDeviationMm: number;
    watertight: boolean;
    autoRepaired: boolean;
    elapsedMs: number;
  };
  c11Metrology?: C11MetrologyResult;
  stlBytes: Uint8Array;
  stepText: string;
  objText: string;
  meshGroup: THREE.Group;
}

// High-resolution 192x192 edge-sharpened relief heightfield extractor
export async function extractPhotoReliefGrid(
  imageDataUrl: string,
  rows = 192,
  cols = 192,
  options?: { invertForSketch?: boolean }
): Promise<number[]> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = cols;
      canvas.height = rows;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(new Array(rows * cols).fill(0));
        return;
      }

      ctx.drawImage(img, 0, 0, cols, rows);
      const data = ctx.getImageData(0, 0, cols, rows).data;

      // Sample 4 corner border pixels for robust studio/tabletop background estimation
      const corners = [0, (cols - 1) * 4, ((rows - 1) * cols) * 4, (rows * cols - 1) * 4];
      let bgR = 0;
      let bgG = 0;
      let bgB = 0;
      for (const idx of corners) {
        bgR += data[idx];
        bgG += data[idx + 1];
        bgB += data[idx + 2];
      }
      bgR /= 4;
      bgG /= 4;
      bgB /= 4;

      const lumaBuf = new Float32Array(rows * cols);
      const distBuf = new Float32Array(rows * cols);
      for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const R = data[i];
        const G = data[i + 1];
        const B = data[i + 2];
        lumaBuf[p] = (0.299 * R + 0.587 * G + 0.114 * B) / 255;
        distBuf[p] = Math.hypot(R - bgR, G - bgG, B - bgB) / 441.67;
      }

      const isSketch = Boolean(options?.invertForSketch);
      const grid: number[] = new Array(rows * cols).fill(0);

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const p = r * cols + c;
          const A = data[p * 4 + 3] / 255;
          const luma = lumaBuf[p];
          const bgDist = distBuf[p];

          // Local gradient boost to etch prongs, bezels, milgrain & filigree cleanly into relief STL
          const lL = c > 0 ? lumaBuf[p - 1] : luma;
          const lR = c + 1 < cols ? lumaBuf[p + 1] : luma;
          const lU = r > 0 ? lumaBuf[p - cols] : luma;
          const lD = r + 1 < rows ? lumaBuf[p + cols] : luma;
          const edgeBoost = Math.min(0.28, Math.hypot(lR - lL, lD - lU) * 0.65);

          const nx = (c / (cols - 1)) * 2 - 1;
          const ny = (r / (rows - 1)) * 2 - 1;
          const distFromCenter = Math.hypot(nx, ny);

          if (isSketch) {
            const inkStrength = 1 - luma;
            const isInk = A > 0.25 && (inkStrength > 0.20 || bgDist > 0.18);
            grid[p] = isInk
              ? Number(Math.min(1, Math.max(0.26, inkStrength * 0.95 + edgeBoost)).toFixed(4))
              : 0;
          } else {
            const isForeground = A > 0.25 && (bgDist > 0.13 || distFromCenter < 0.44);
            if (!isForeground) {
              grid[p] = 0;
            } else {
              const relief = Math.min(1, Math.max(0.18, 0.26 + luma * 0.44 + bgDist * 0.30 + edgeBoost));
              grid[p] = Number(relief.toFixed(4));
            }
          }
        }
      }
      resolve(grid);
    };
    img.onerror = () => resolve(new Array(rows * cols).fill(0));
    img.src = imageDataUrl;
  });
}

function base64ToUint8Array(b64: string): Uint8Array {
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

function resolveKernelInnerRadius(params: JewelryParams): number {
  if (params.jewelry_type === 'bangle' || params.jewelry_type === 'cuff_bracelet') {
    return getActiveBangleDiameterMm(params) / 2;
  }
  if (params.jewelry_type === 'armlet') {
    return ((params.arm_circumference_cm || 28) * 10) / (Math.PI * 2);
  }
  if (params.jewelry_type === 'nose_ring') {
    return (params.bangle_diameter_mm || 12) / 2;
  }
  return getActiveRingDiameterMm(params) / 2;
}

function resolveKernelSegments(accuracy: JewelryParams['accuracy_level']): number {
  if (accuracy === 'nano') return 360;
  if (accuracy === 'ultra') return 240;
  if (accuracy === 'draft') return 72;
  return 160;
}

export async function fetchC11Metrology(params: JewelryParams): Promise<C11MetrologyResult> {
  const stoneDims = computeStoneDimensions(params.stone_carat, params.stone_cut);
  const innerR = resolveKernelInnerRadius(params);
  const segments = resolveKernelSegments(params.accuracy_level);

  const res = await fetch('/api/cad/metrology-c', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: params.jewelry_type,
      metal: params.metal,
      innerR,
      wall: params.wall_thickness_mm,
      width: params.band_width_mm,
      stonePresent: params.stone_present,
      stoneD: stoneDims.diameterMm,
      segments,
    }),
  });
  if (!res.ok) {
    throw new Error('C11 metrology call failed.');
  }
  return (await res.json()) as C11MetrologyResult;
}

export async function generateNativeCadFromCpp(
  params: JewelryParams,
  options: {
    mode: 'parametric' | 'relief';
    reliefGrid?: number[];
    reliefRows?: number;
    reliefCols?: number;
    safeGuard?: boolean;
  }
): Promise<NativeCadResult> {
  const stoneDims = computeStoneDimensions(params.stone_carat, params.stone_cut);
  const cutSpec = STONE_CUTS[params.stone_cut] || STONE_CUTS.round_brilliant;
  const innerR = resolveKernelInnerRadius(params);
  const segs = resolveKernelSegments(params.accuracy_level);

  const res = await fetch('/api/cad/generate-native', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: options.mode,
      type: params.jewelry_type,
      subtype: params.subtype,
      bandProfile: params.band_profile,
      earringStyle: params.earring_style,
      settingType: params.setting_type,
      metal: params.metal,
      innerR,
      wall: params.wall_thickness_mm,
      width: params.jewelry_type === 'bangle' || params.jewelry_type === 'cuff_bracelet' ? params.bangle_width_mm : params.band_width_mm,
      stonePresent: params.stone_present,
      stoneD: stoneDims.diameterMm,
      pavAngle: cutSpec.pavilionAngleDeg,
      crownAngle: cutSpec.crownAngleDeg,
      prongs: params.prong_count,
      segments: segs,
      safeGuard: options.safeGuard !== false,
      reliefRows: options.reliefRows || 192,
      reliefCols: options.reliefCols || 192,
      reliefGrid: options.reliefGrid,
      reliefW: params.pendant_width_mm || 22,
      reliefH: params.pendant_height_mm || 24,
      dropLen: params.drop_length_mm,
      chainCm: params.jewelry_type === 'waist_chain' || params.jewelry_type === 'body_chain' ? params.waist_circumference_cm : params.chain_length_cm,
      clipLen: params.clip_length_mm,
      lugW: params.lug_width_mm,
      openGap: params.cuff_opening_mm,
      faceSize: params.face_size_mm,
      tiaraH: params.tiara_height_mm,
      hairpinLen: params.hairpin_length_mm,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Native C++ CAD kernel call failed.');
  }

  const data = await res.json();
  const stlBytes = base64ToUint8Array(data.stlBase64 || '');

  const loader = new STLLoader();
  const ab = stlBytes.buffer.slice(stlBytes.byteOffset, stlBytes.byteOffset + stlBytes.byteLength) as ArrayBuffer;
  const geo = loader.parse(ab);
  geo.computeVertexNormals();

  const metalSpec = METALS[params.metal] || METALS['22k_indian_916'];
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(metalSpec.hexColor),
    metalness: metalSpec.metalness,
    roughness: metalSpec.roughness,
    clearcoat: 0.4,
  });
  const meshGroup = new THREE.Group();
  meshGroup.name = `cpp_reconstructed_${params.jewelry_type}`;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  meshGroup.add(mesh);

  return {
    metrics: data.metrics,
    c11Metrology: data.c11Metrology,
    stlBytes,
    stepText: data.stepText || '',
    objText: data.objText || '',
    meshGroup,
  };
}

export interface CadStreamEvent {
  stage: 'analyzing' | 'refinement_pass' | 'cpp_generating' | 'complete' | 'error';
  pass?: number;
  progress: number;
  message: string;
  adjustment?: string;
  accuracyTierMm?: number;
  metrics?: NativeCadResult['metrics'];
  c11Metrology?: C11MetrologyResult;
  stlBase64?: string;
  stepText?: string;
  objText?: string;
}

export async function streamNativeCadPipeline(
  params: JewelryParams,
  options: {
    mode: 'parametric' | 'relief';
    reliefGrid?: number[];
    reliefRows?: number;
    reliefCols?: number;
    safeGuard?: boolean;
    viewCount?: number;
    userConfirmed?: boolean;
  },
  onProgress?: (event: CadStreamEvent) => void
): Promise<NativeCadResult> {
  const stoneDims = computeStoneDimensions(params.stone_carat, params.stone_cut);
  const cutSpec = STONE_CUTS[params.stone_cut] || STONE_CUTS.round_brilliant;
  const innerR = resolveKernelInnerRadius(params);
  const segs = resolveKernelSegments(params.accuracy_level);

  const res = await fetch('/api/cad/stream-pipeline', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: options.mode,
      type: params.jewelry_type,
      subtype: params.subtype,
      bandProfile: params.band_profile,
      earringStyle: params.earring_style,
      settingType: params.setting_type,
      metal: params.metal,
      innerR,
      wall: params.wall_thickness_mm,
      width: params.jewelry_type === 'bangle' || params.jewelry_type === 'cuff_bracelet' ? params.bangle_width_mm : params.band_width_mm,
      stonePresent: params.stone_present,
      stoneD: stoneDims.diameterMm,
      pavAngle: cutSpec.pavilionAngleDeg,
      crownAngle: cutSpec.crownAngleDeg,
      prongs: params.prong_count,
      segments: segs,
      safeGuard: options.safeGuard !== false,
      reliefRows: options.reliefRows || 192,
      reliefCols: options.reliefCols || 192,
      reliefGrid: options.reliefGrid,
      reliefW: params.pendant_width_mm || 22,
      reliefH: params.pendant_height_mm || 24,
      dropLen: params.drop_length_mm,
      chainCm: params.jewelry_type === 'waist_chain' || params.jewelry_type === 'body_chain' ? params.waist_circumference_cm : params.chain_length_cm,
      clipLen: params.clip_length_mm,
      lugW: params.lug_width_mm,
      openGap: params.cuff_opening_mm,
      faceSize: params.face_size_mm,
      tiaraH: params.tiara_height_mm,
      hairpinLen: params.hairpin_length_mm,
      viewCount: options.viewCount || 1,
      userConfirmed: Boolean(options.userConfirmed),
    }),
  });

  if (!res.ok || !res.body) {
    return generateNativeCadFromCpp(params, options);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalEvent: CadStreamEvent | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';
    for (const chunk of chunks) {
      const line = chunk.trim();
      if (!line.startsWith('data:')) continue;
      try {
        const evt = JSON.parse(line.slice(5).trim()) as CadStreamEvent;
        onProgress?.(evt);
        if (evt.stage === 'error') {
          throw new Error(evt.message || 'Streaming pipeline failed.');
        }
        if (evt.stage === 'complete') {
          finalEvent = evt;
        }
      } catch (e) {
        if (e instanceof Error && e.message !== 'Unexpected end of JSON input') {
          throw e;
        }
      }
    }
  }

  if (!finalEvent || !finalEvent.stlBase64 || !finalEvent.metrics) {
    return generateNativeCadFromCpp(params, options);
  }

  const stlBytes = base64ToUint8Array(finalEvent.stlBase64);
  const loader = new STLLoader();
  const ab = stlBytes.buffer.slice(stlBytes.byteOffset, stlBytes.byteOffset + stlBytes.byteLength) as ArrayBuffer;
  const geo = loader.parse(ab);
  geo.computeVertexNormals();

  const metalSpec = METALS[params.metal] || METALS['22k_indian_916'];
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(metalSpec.hexColor),
    metalness: metalSpec.metalness,
    roughness: metalSpec.roughness,
    clearcoat: 0.4,
  });
  const meshGroup = new THREE.Group();
  meshGroup.name = `cpp_streamed_${params.jewelry_type}`;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  meshGroup.add(mesh);

  return {
    metrics: finalEvent.metrics,
    c11Metrology: finalEvent.c11Metrology,
    stlBytes,
    stepText: finalEvent.stepText || '',
    objText: finalEvent.objText || '',
    meshGroup,
  };
}

export function triggerBinaryDownload(bytes: Uint8Array | string, filename: string, mime: string) {
  let blob: Blob;
  if (typeof bytes === 'string') {
    blob = new Blob([bytes], { type: mime });
  } else {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    blob = new Blob([copy], { type: mime });
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildCSharpRhinoSource(params: JewelryParams, report: EngineeringReport): string {
  const innerD = getActiveRingDiameterMm(params).toFixed(9);
  const innerR = (getActiveRingDiameterMm(params) / 2).toFixed(9);
  const wallHalf = (params.wall_thickness_mm / 2).toFixed(9);
  return `// Auto-generated C# .NET 8 + Rhino3dm NURBS Builder (Tolerance = 1e-9 mm)
// Design: ${JEWELRY_TYPE_MAP[params.jewelry_type].name} (${params.subtype}) · ${report.indianSizeLabel}
using System;
using Rhino.FileIO;
using Rhino.Geometry;

namespace JCadStudio.Generated
{
    public class DesignBuilder
    {
        public static void Main()
        {
            var doc = new File3dm();
            doc.Settings.ModelUnitSystem = Rhino.UnitSystem.Millimeters;
            doc.Settings.ModelAbsoluteTolerance = 1e-9;

            int layer = doc.AllLayers.AddLayer("Metal_${params.metal}", System.Drawing.Color.Gold);
            double innerD = ${innerD};
            double majorR = ${innerR} + ${wallHalf};
            double minorR = ${wallHalf};

            var torus = new Torus(Plane.WorldXY, majorR, minorR);
            doc.Objects.AddSurface(torus.ToNurbsSurface(), new Rhino.DocObjects.ObjectAttributes { LayerIndex = layer });
            doc.Write("jcad_${params.jewelry_type}_${params.metal}.3dm", 8);

            double massTola = ${report.metalWeightGrams} / 11.6638038;
            Console.WriteLine($"Exported .3dm | Inner Ø {innerD} mm | Mass: ${report.metalWeightGrams} g ({massTola:F4} Tola)");
        }
    }
}
`;
}

export function buildJavaPrecisionSource(params: JewelryParams, report: EngineeringReport): string {
  const innerD = getActiveRingDiameterMm(params).toFixed(9);
  return `// Auto-generated Java 21 DECIMAL128 Metrology Builder (34-Digit IEEE-754R Precision)
// Design: ${JEWELRY_TYPE_MAP[params.jewelry_type].name} (${params.subtype}) · ${report.indianSizeLabel}
import java.math.BigDecimal;
import java.math.MathContext;

public class JCadDesignPrecision {
    private static final MathContext MC = MathContext.DECIMAL128;
    private static final BigDecimal TOLA_GRAMS = new BigDecimal("11.6638038", MC);
    private static final BigDecimal RATTI_CARATS = new BigDecimal("0.91", MC);

    public static void main(String[] args) {
        BigDecimal innerDiameterMm = new BigDecimal("${innerD}", MC);
        BigDecimal wallMm = new BigDecimal("${params.wall_thickness_mm.toFixed(9)}", MC);
        BigDecimal outerDiameterMm = innerDiameterMm.add(wallMm.multiply(new BigDecimal("2"), MC), MC);
        BigDecimal massGrams = new BigDecimal("${report.metalWeightGrams}", MC);
        BigDecimal massTola = massGrams.divide(TOLA_GRAMS, MC);
        BigDecimal carat = new BigDecimal("${params.stone_carat}", MC);
        BigDecimal ratti = carat.divide(RATTI_CARATS, MC);

        System.out.println("Type: ${JEWELRY_TYPE_MAP[params.jewelry_type].name} | Standard: ${report.indianSizeLabel}");
        System.out.println("Inner Diameter (mm): " + innerDiameterMm.toPlainString());
        System.out.println("Outer Diameter (mm): " + outerDiameterMm.toPlainString());
        System.out.println("Metal Mass (g / Tola): " + massGrams + " g / " + massTola + " Tola");
        System.out.println("Gem Weight (ct / Ratti): " + carat + " ct / " + ratti + " Ratti");
    }
}
`;
}
