import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import {
  ExportFormat,
  JEWELRY_TYPE_MAP,
  JewelryParams,
  METALS,
  STONE_CUTS,
} from '../data/jewelryRegistry';
import { EngineeringReport } from './refinementEngine';
import { compressThreeObject, CompressionResult } from './meshCompressor';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildStepAp214Text(params: JewelryParams, report: EngineeringReport): string {
  const now = new Date().toISOString().split('.')[0];
  const innerR = (report.innerDiameterMm / 2).toFixed(12);
  const outerR = (report.innerDiameterMm / 2 + params.wall_thickness_mm).toFixed(12);
  const halfW = (params.band_width_mm / 2).toFixed(12);

  return `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('J CAD v8.0 Parametric Jewelry Assembly - ${params.jewelry_type.toUpperCase()} (${report.indianSizeLabel})'),'2;1');
FILE_NAME('jcad_${params.jewelry_type}.step','${now}',('J CAD Studio'),('Sub-Nanometer Precision Jewelry CAD'),'JCAD-KERNEL','JCAD 8.0','');
FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));
ENDSEC;
DATA;
#10=APPLICATION_CONTEXT('core data for automotive mechanical design processes');
#11=APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#10);
#20=PRODUCT('${params.jewelry_type}','${JEWELRY_TYPE_MAP[params.jewelry_type].name} (${METALS[params.metal].shortLabel})','',(#21));
#21=PRODUCT_CONTEXT('',#10,'mechanical');
#30=CARTESIAN_POINT('Origin',(0.000000000000,0.000000000000,0.000000000000));
#31=DIRECTION('AxisZ',(0.000000000000,0.000000000000,1.000000000000));
#32=DIRECTION('RefX',(1.000000000000,0.000000000000,0.000000000000));
#33=AXIS2_PLACEMENT_3D('DatumFrame',#30,#31,#32);
#34=UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.0E-9),#35,'DISTANCE_ACCURACY_VALUE','0.000000001 mm Analytic Tolerance');
#35=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.));
#40=CIRCLE('InnerBore',#33,${innerR});
#41=CIRCLE('OuterProfile',#33,${outerR});
#42=CYLINDRICAL_SURFACE('ShankBoreSurface',#33,${innerR});
#43=TOROIDAL_SURFACE('OuterShankToroid',#33,${outerR},${halfW});
#50=DESCRIPTIVE_REPRESENTATION_ITEM('MetalMassGrams','${report.metalWeightGrams}');
#51=DESCRIPTIVE_REPRESENTATION_ITEM('IndianTolaMass','${report.metalWeightTola}');
#52=DESCRIPTIVE_REPRESENTATION_ITEM('IndianSizeCode','${report.indianSizeLabel}');
#53=DESCRIPTIVE_REPRESENTATION_ITEM('ShrinkageFactor','${report.shrinkageScaledFactor}');
#54=DESCRIPTIVE_REPRESENTATION_ITEM('StoneDiameterMm','${report.stoneDiameterMm}');
ENDSEC;
END-ISO-10303-21;
`;
}

export function buildRhinoPythonScript(params: JewelryParams, report: EngineeringReport): string {
  const innerD = report.innerDiameterMm;
  return `#!/usr/bin/env python3
# J CAD Studio — Editable Rhino 8 / MatrixGold NURBS Builder Script
# Type: ${params.jewelry_type} | Metal: ${METALS[params.metal].label} | Size: ${report.indianSizeLabel}

import rhinoscriptsyntax as rs
import Rhino.Geometry as rg

def build_jcad_master():
    rs.EnableRedraw(False)
    rs.AddLayer("Metal_${params.metal}", (229, 189, 91))
    rs.AddLayer("Gemstones", (190, 235, 255))
    rs.AddLayer("Settings_Prongs", (210, 210, 220))

    rs.CurrentLayer("Metal_${params.metal}")
    # Primary parametric datum geometry (mm, 9-decimal precision)
    inner_r = ${innerD / 2}
    wall = ${params.wall_thickness_mm}
    width = ${params.band_width_mm}

    torus = rs.AddTorus((0, 0, 0), inner_r + wall / 2.0, wall / 2.0)
    if torus:
        rs.ScaleObject(torus, (0, 0, 0), (1.0, 1.0, width / max(0.5, wall)))

    ${
      params.stone_present
        ? `rs.CurrentLayer("Gemstones")
    stone_r = ${report.stoneDiameterMm / 2}
    stone_z = inner_r + wall + stone_r * 0.45
    rs.AddCone((0, 0, stone_z - stone_r * 0.8), (0, 0, stone_z + stone_r * 0.35), stone_r)`
        : '# No center gemstone configured'
    }

    rs.EnableRedraw(True)
    print("J CAD master assembly built. Estimated weight: ${report.metalWeightGrams} g (${report.metalWeightTola} Tola)")

if __name__ == "__main__":
    build_jcad_master()
`;
}

export function buildSvgBlueprint(params: JewelryParams, report: EngineeringReport): string {
  const metal = METALS[params.metal];
  const innerD = report.innerDiameterMm;
  const outerD = innerD + params.wall_thickness_mm * 2;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 260" width="420mm" height="260mm">
  <rect width="420" height="260" fill="#0B0D10"/>
  <g stroke="#27272A" stroke-width="0.4">
    <line x1="20" y1="20" x2="400" y2="20"/>
    <line x1="20" y1="240" x2="400" y2="240"/>
    <line x1="20" y1="20" x2="20" y2="240"/>
    <line x1="400" y1="20" x2="400" y2="240"/>
  </g>
  <text x="32" y="42" fill="#E5C158" font-family="monospace" font-size="11">J CAD TECHNICAL ORTHOGRAPHIC DRAWING · ${JEWELRY_TYPE_MAP[params.jewelry_type].name.toUpperCase()} (${report.indianSizeLabel})</text>
  <text x="32" y="56" fill="#A1A1AA" font-family="monospace" font-size="8">METAL: ${metal.label} · WEIGHT: ${report.metalWeightGrams} g (${report.metalWeightTola} Tola) · WAX: ${report.waxWeightGrams} g · SHRINKAGE: ${report.shrinkageCompensationPct}%</text>

  <!-- Front Elevation -->
  <g transform="translate(130, 145)" stroke="#F4F4F5" stroke-width="1" fill="none">
    <circle cx="0" cy="0" r="${(outerD * 2.2).toFixed(2)}"/>
    <circle cx="0" cy="0" r="${(innerD * 2.2).toFixed(2)}" stroke-dasharray="3,2" stroke="#A1A1AA"/>
    ${
      params.stone_present
        ? `<polygon points="0,${-(outerD * 2.2 + report.stoneDepthMm * 3).toFixed(1)} ${(report.stoneDiameterMm * 1.5).toFixed(1)},${-(outerD * 2.2).toFixed(1)} ${-(report.stoneDiameterMm * 1.5).toFixed(1)},${-(outerD * 2.2).toFixed(1)}" stroke="#38BDF8"/>`
        : ''
    }
    <text x="-38" y="68" fill="#A1A1AA" font-family="monospace" font-size="7" stroke="none">FRONT VIEW (2.2x)</text>
  </g>

  <!-- Side Profile -->
  <g transform="translate(300, 145)" stroke="#F4F4F5" stroke-width="1" fill="none">
    <rect x="${-(params.band_width_mm * 2.2).toFixed(1)}" y="${-(outerD * 2.2).toFixed(1)}" width="${(params.band_width_mm * 4.4).toFixed(1)}" height="${(outerD * 4.4).toFixed(1)}" rx="3"/>
    <text x="-36" y="68" fill="#A1A1AA" font-family="monospace" font-size="7" stroke="none">PROFILE VIEW (2.2x)</text>
  </g>

  ${
    params.engraving
      ? `<text x="32" y="226" fill="#E5C158" font-family="serif" font-size="9">ENGRAVING PATH: "${params.engraving}"</text>`
      : ''
  }
</svg>`;
}

export function buildDxfVector(params: JewelryParams, report: EngineeringReport): string {
  const innerR = (report.innerDiameterMm / 2).toFixed(9);
  const outerR = (report.innerDiameterMm / 2 + params.wall_thickness_mm).toFixed(9);
  return `0
SECTION
2
HEADER
9
$INSUNITS
70
4
0
ENDSEC
0
SECTION
2
ENTITIES
0
CIRCLE
8
OUTER_PROFILE
10
0.0
20
0.0
30
0.0
40
${outerR}
0
CIRCLE
8
INNER_BORE
10
0.0
20
0.0
30
0.0
40
${innerR}
0
CIRCLE
8
STONE_SEAT
10
0.0
20
${(Number(outerR) + report.stoneDiameterMm / 2).toFixed(4)}
30
0.0
40
${(report.stoneDiameterMm / 2).toFixed(4)}
0
TEXT
8
ENGRAVING
10
0.0
20
${(-Number(outerR) - 4).toFixed(4)}
30
0.0
40
1.2
1
${params.engraving || 'JCAD-' + params.jewelry_type.toUpperCase()}
0
ENDSEC
0
EOF
`;
}

export function buildPdfSpecBlob(params: JewelryParams, report: EngineeringReport): Blob {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const typeSpec = JEWELRY_TYPE_MAP[params.jewelry_type];
  const metal = METALS[params.metal];
  const cut = STONE_CUTS[params.stone_cut];

  doc.setFillColor(15, 17, 22);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(229, 193, 88);
  doc.setFontSize(18);
  doc.text('J CAD STUDIO · MANUFACTURING SPECIFICATION', 14, 16);
  doc.setTextColor(210, 214, 220);
  doc.setFontSize(9);
  doc.text(
    `${typeSpec.name.toUpperCase()} (${params.subtype.toUpperCase()})  ·  ${metal.label}  ·  GENERATED ${new Date().toISOString().slice(0, 10)}`,
    14,
    25
  );

  let y = 46;
  doc.setTextColor(20, 24, 32);
  doc.setFontSize(12);
  doc.text('1. CASTING & MASS ENGINEERING', 14, y);
  y += 7;
  doc.setFontSize(10);
  const rows = [
    ['Metal Alloy', `${metal.label} (Density ${metal.densityGcm3} g/cm³)`],
    ['Size & Bore (9-dec)', `${report.indianSizeLabel} · Inner ${report.innerDiameterMm.toFixed(9)} mm Ø`],
    ['CAD Solid Volume', `${report.volumeMm3} mm³`],
    ['Finished Metal Mass', `${report.metalWeightGrams} g  (${report.metalWeightTola} Tola / ${report.metalWeightDwt} dwt)`],
    ['Casting Wax Weight', `${report.waxWeightGrams} g  (Ratio 1:${metal.waxToMetalFactor})`],
    ['Shrinkage Compensation', `${report.shrinkageCompensationPct}%  (Scale wax pattern × ${report.shrinkageScaledFactor})`],
    ['Mesh Deviation Guard', `≤ ${report.meshDeviationMm} mm  (Watertight Manifold: ${report.watertightManifold ? 'PASS' : 'FAIL'})`],
    ['Castability Audit', report.castabilityPassed ? 'PASSED — Ready for Investment Casting' : 'WARNINGS PRESENT — Review Diagnostics'],
  ];

  for (const [label, val] of rows) {
    doc.setFont('helvetica', 'bold');
    doc.text(label, 14, y);
    doc.setFont('helvetica', 'normal');
    doc.text(val, 74, y);
    y += 6.5;
  }

  y += 6;
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('2. GEMSTONE & 4Cs SCHEDULE', 14, y);
  y += 7;
  doc.setFontSize(10);
  const gemRows = params.stone_present
    ? [
        ['Center Cut & Setting', `${cut.label} (${cut.facets} facets) · ${params.setting_type.toUpperCase()}`],
        ['Dimensions (L × W × D)', `${report.stoneLengthMm} × ${report.stoneWidthMm} × ${report.stoneDepthMm} mm (Seat ${report.stoneSeatDepthMm} mm)`],
        ['GIA Facet Angles', `Pavilion ${report.pavilionAngleDeg}° · Crown ${report.crownAngleDeg}° · Table ${cut.tablePct}%`],
        ['Carat & Quality', `${params.stone_carat} ct (${report.stoneWeightRatti} Ratti) + ${params.stone_count} melee (${params.stone_color} / ${params.stone_clarity})`],
        ['Total Gem Weight', `${report.totalCaratWeight} ct  (${report.gemWeightGrams} g)`],
        ['Estimated Stone Value', `Rs. ${report.diamondTotalPriceInr.toLocaleString('en-IN')} INR`],
        ['Estimated Metal Value', `Rs. ${report.estimatedMetalCostInr.toLocaleString('en-IN')} INR`],
        ['Total BOM Valuation', `Rs. ${report.totalEstimatedCostInr.toLocaleString('en-IN')} INR`],
      ]
    : [['Gemstones', 'Metal-only piece (no gemstones configured)']];

  for (const [label, val] of gemRows) {
    doc.setFont('helvetica', 'bold');
    doc.text(label, 14, y);
    doc.setFont('helvetica', 'normal');
    doc.text(val, 74, y);
    y += 6.5;
  }

  y += 6;
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('3. INDIAN GST TAX INVOICE (3% METAL + 5% MAKING)', 14, y);
  y += 7;
  doc.setFontSize(10);
  const gstRows = [
    ['Metal + Wastage (10%)', `Rs. ${(report.estimatedMetalCostInr + report.wastageInr).toLocaleString('en-IN')} INR`],
    ['Making Charges (Rs.950/g)', `Rs. ${report.makingChargesInr.toLocaleString('en-IN')} INR`],
    ['GST @ 3% on Metal', `Rs. ${report.gstMetalInr.toLocaleString('en-IN')} INR`],
    ['GST @ 5% on Making', `Rs. ${report.gstMakingInr.toLocaleString('en-IN')} INR`],
    ['Invoice Grand Total', `Rs. ${report.gstGrandTotalInr.toLocaleString('en-IN')} INR (BIS IS 1417 Size ${report.bisIs1417Size})`],
  ];
  for (const [label, val] of gstRows) {
    doc.setFont('helvetica', 'bold');
    doc.text(label, 14, y);
    doc.setFont('helvetica', 'normal');
    doc.text(val, 74, y);
    y += 6.5;
  }

  if (report.diagnostics.length > 0) {
    y += 6;
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('4. REAL-TIME DIAGNOSTIC NOTES', 14, y);
    y += 7;
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    for (const d of report.diagnostics) {
      doc.text(`• [${d.severity.toUpperCase()}] ${d.title} (${d.measurement} vs ${d.threshold})`, 14, y);
      y += 5.5;
    }
  }

  return doc.output('blob');
}

export async function exportCompressedMeshArchive(
  format: 'stl' | 'stl_gz' | 'stl_zip',
  sceneObject: THREE.Object3D,
  params: JewelryParams,
  options?: { weldToleranceMm?: number; targetRatio?: number }
): Promise<CompressionResult> {
  const result = await compressThreeObject(sceneObject, {
    weldToleranceMm: options?.weldToleranceMm ?? 0.005,
    keepRatio: options?.targetRatio ?? 1.0,
    compressionLevel: 9,
    stlFilename: `jcad_${params.jewelry_type}_${params.metal}_compressed.stl`,
  });

  const baseName = `jcad_${params.jewelry_type}_${params.metal}_compressed`;
  if (format === 'stl_gz' && result.gzipBytes) {
    const ab = new Uint8Array(result.gzipBytes);
    triggerDownload(new Blob([ab], { type: 'application/gzip' }), `${baseName}.stl.gz`);
  } else if (format === 'stl_zip' && result.zipBytes) {
    const ab = new Uint8Array(result.zipBytes);
    triggerDownload(new Blob([ab], { type: 'application/zip' }), `${baseName}.stl.zip`);
  } else {
    const ab = new Uint8Array(result.stlBytes);
    triggerDownload(new Blob([ab], { type: 'application/octet-stream' }), `${baseName}.stl`);
  }
  return result;
}

export function buildMtlText(params: JewelryParams): string {
  const metal = METALS[params.metal];
  const color = new THREE.Color(metal.hexColor);
  return `# J CAD Studio Material Library
newmtl jcad_${params.metal}
Ka 0.2000 0.2000 0.2000
Kd ${color.r.toFixed(4)} ${color.g.toFixed(4)} ${color.b.toFixed(4)}
Ks 0.9500 0.9500 0.9500
Ns 240.0
illum 2

newmtl jcad_gemstone
Ka 0.1500 0.1500 0.1500
Kd 0.9200 0.9600 1.0000
Ks 1.0000 1.0000 1.0000
Tr 0.1200
Ni 2.417
Ns 400.0
illum 2
`;
}

export async function exportFormat(
  format: ExportFormat,
  sceneObject: THREE.Object3D,
  params: JewelryParams,
  report: EngineeringReport,
  rebuildHighPrecision?: () => THREE.Object3D
): Promise<void> {
  const baseName = `jcad_${params.jewelry_type}_${params.metal}`;

  if (format === 'stl') {
    const targetObj = rebuildHighPrecision ? rebuildHighPrecision() : sceneObject;
    const exporter = new STLExporter();
    const bin = exporter.parse(targetObj, { binary: true }) as DataView;
    const bytes = new Uint8Array(bin.byteLength);
    bytes.set(new Uint8Array(bin.buffer, bin.byteOffset, bin.byteLength));
    triggerDownload(new Blob([bytes], { type: 'application/octet-stream' }), `${baseName}.stl`);
    return;
  }

  if (format === 'obj') {
    const exporter = new OBJExporter();
    const objText = `mtllib ${baseName}.mtl\n` + exporter.parse(sceneObject);
    triggerDownload(new Blob([objText], { type: 'text/plain' }), `${baseName}.obj`);
    return;
  }

  if (format === 'glb') {
    const exporter = new GLTFExporter();
    const glbBuffer = await exporter.parseAsync(sceneObject, { binary: true });
    triggerDownload(
      new Blob([glbBuffer as ArrayBuffer], { type: 'model/gltf-binary' }),
      `${baseName}.glb`
    );
    return;
  }

  if (format === 'step') {
    const step = buildStepAp214Text(params, report);
    triggerDownload(new Blob([step], { type: 'application/step' }), `${baseName}.step`);
    return;
  }

  if (format === 'rhino') {
    const script = buildRhinoPythonScript(params, report);
    triggerDownload(new Blob([script], { type: 'text/x-python' }), `${baseName}_rhino_master.py`);
    return;
  }

  if (format === 'svg') {
    const svg = buildSvgBlueprint(params, report);
    triggerDownload(new Blob([svg], { type: 'image/svg+xml' }), `${baseName}_blueprint.svg`);
    return;
  }

  if (format === 'dxf') {
    const dxf = buildDxfVector(params, report);
    triggerDownload(new Blob([dxf], { type: 'application/dxf' }), `${baseName}_cnc.dxf`);
    return;
  }

  if (format === 'pdf') {
    const pdfBlob = buildPdfSpecBlob(params, report);
    triggerDownload(pdfBlob, `${baseName}_spec_sheet.pdf`);
    return;
  }

  // Complete Casting House Bundle ZIP
  const zip = new JSZip();
  const targetObj = rebuildHighPrecision ? rebuildHighPrecision() : sceneObject;
  const stlExporter = new STLExporter();
  const stlBin = stlExporter.parse(targetObj, { binary: true }) as DataView;
  zip.file('model.stl', new Uint8Array(stlBin.buffer, stlBin.byteOffset, stlBin.byteLength));

  const objExporter = new OBJExporter();
  zip.file('model.obj', `mtllib model.mtl\n` + objExporter.parse(targetObj));
  zip.file('model.mtl', buildMtlText(params));

  const gltfExporter = new GLTFExporter();
  const glbBuf = (await gltfExporter.parseAsync(sceneObject, { binary: true })) as ArrayBuffer;
  zip.file('model.glb', glbBuf);

  zip.file('model.step', buildStepAp214Text(params, report));
  zip.file('rhino_master.py', buildRhinoPythonScript(params, report));
  zip.file('blueprint.svg', buildSvgBlueprint(params, report));
  zip.file('engraving.dxf', buildDxfVector(params, report));
  zip.file('spec_sheet.pdf', buildPdfSpecBlob(params, report));
  zip.file(
    'stone_schedule.json',
    JSON.stringify(
      {
        jewelry_type: params.jewelry_type,
        metal: METALS[params.metal],
        stone_present: params.stone_present,
        center_cut: params.stone_cut,
        center_carat: params.stone_carat,
        pavilion_angle_deg: report.pavilionAngleDeg,
        crown_angle_deg: report.crownAngleDeg,
        seat_depth_mm: report.stoneSeatDepthMm,
        side_stone_count: params.stone_count,
        color: params.stone_color,
        clarity: params.stone_clarity,
        total_carat: report.totalCaratWeight,
        stone_weight_ratti: report.stoneWeightRatti,
        currency: 'INR',
        diamond_valuation_inr: report.diamondTotalPriceInr,
        metal_valuation_inr: report.estimatedMetalCostInr,
        total_valuation_inr: report.totalEstimatedCostInr,
      },
      null,
      2
    )
  );
  zip.file(
    'manufacturing_notes.txt',
    `J CAD STUDIO — INDIAN CASTING HOUSE PACKAGE\n` +
      `Category: ${JEWELRY_TYPE_MAP[params.jewelry_type].name}\n` +
      `Size Standard: ${report.indianSizeLabel}\n` +
      `Metal: ${METALS[params.metal].label}\n` +
      `Estimated Metal Mass: ${report.metalWeightGrams} g (${report.metalWeightTola} Tola)\n` +
      `Wax Weight: ${report.waxWeightGrams} g\n` +
      `Shrinkage Compensation Scale: ${report.shrinkageScaledFactor}x (${report.shrinkageCompensationPct}%)\n` +
      `Estimated BOM Valuation: Rs. ${report.totalEstimatedCostInr.toLocaleString('en-IN')} INR\n` +
      `STL Deviation Tolerance: <= ${report.meshDeviationMm} mm\n` +
      `Castability Status: ${report.castabilityPassed ? 'PASSED' : 'REVIEW WARNINGS'}\n` +
      `Priority Notes: ${JEWELRY_TYPE_MAP[params.jewelry_type].exportNotes}\n`
  );

  const content = await zip.generateAsync({ type: 'blob' });
  triggerDownload(content, `${baseName}_casting_bundle.zip`);
}
