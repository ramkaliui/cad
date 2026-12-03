import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FileArchive,
  X,
} from 'lucide-react';
import * as THREE from 'three';
import {
  ExportFormat,
  JEWELRY_TYPE_MAP,
  JewelryParams,
} from '../data/jewelryRegistry';
import { EngineeringReport } from '../engine/refinementEngine';
import {
  exportCompressedMeshArchive,
  exportFormat,
} from '../engine/exporters';
import {
  buildCSharpRhinoSource,
  buildJavaPrecisionSource,
  fetchC11Metrology,
  generateNativeCadFromCpp,
  triggerBinaryDownload,
} from '../engine/nativeBridge';

interface ExportHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  params: JewelryParams;
  report: EngineeringReport;
  getExportObject: () => THREE.Object3D | null;
  getHighPrecisionExportObject?: () => THREE.Object3D;
}

const FORMAT_CARDS: {
  id: ExportFormat;
  title: string;
  ext: string;
  preserves: string;
  bestFor: string;
}[] = [
  { id: 'stl', title: 'STL Binary Mesh', ext: '.stl', preserves: 'Watertight triangles (<= 0.005 mm)', bestFor: 'Wax 3D printing & casting' },
  { id: 'step', title: 'STEP AP214 B-Rep', ext: '.step', preserves: 'Exact analytic datum & surfaces', bestFor: 'SolidWorks, Fusion 360, CATIA' },
  { id: 'rhino', title: 'Rhino Master Script', ext: '.py', preserves: 'Parametric NURBS layers & materials', bestFor: 'Rhino 8 & MatrixGold editing' },
  { id: 'glb', title: 'GLB PBR Binary', ext: '.glb', preserves: 'Physically-based shaders & gems', bestFor: 'WebAR try-on, Unreal, Unity' },
  { id: 'obj', title: 'Wavefront OBJ + MTL', ext: '.obj', preserves: 'Indexed polygon mesh + material', bestFor: 'ZBrush, Blender, KeyShot' },
  { id: 'svg', title: 'Orthographic SVG', ext: '.svg', preserves: '1:1 Front & Profile vector blueprint', bestFor: 'Laser cutting & client sign-off' },
  { id: 'dxf', title: 'AutoCAD DXF', ext: '.dxf', preserves: '2D CNC arcs, bores & engraving', bestFor: 'CNC routers & laser engravers' },
  { id: 'pdf', title: 'Factory Spec Sheet', ext: '.pdf', preserves: 'Weights, wax ratio, 4Cs, audit', bestFor: 'Bench jeweler & casting house' },
  { id: 'zip', title: 'Complete Casting Bundle', ext: '.zip', preserves: 'All 8 deliverables + stone schedule', bestFor: 'Production manufacturing handoff' },
];

export function ExportHubModal({
  isOpen,
  onClose,
  params,
  report,
  getExportObject,
  getHighPrecisionExportObject,
}: ExportHubModalProps) {
  const [busyFormat, setBusyFormat] = useState<string | null>(null);
  const [lastExported, setLastExported] = useState<string>('');
  const [applyShrinkage, setApplyShrinkage] = useState<boolean>(false);

  if (!isOpen) return null;

  const typeSpec = JEWELRY_TYPE_MAP[params.jewelry_type];

  const handleDownload = async (fmt: ExportFormat) => {
    const obj = getExportObject();
    if (!obj) return;
    setBusyFormat(fmt);
    try {
      await exportFormat(fmt, obj, params, report, getHighPrecisionExportObject);
      setLastExported(`${fmt.toUpperCase()} downloaded`);
    } finally {
      setBusyFormat(null);
    }
  };

  const handleCppNativeStl = async () => {
    setBusyFormat('cpp_stl');
    try {
      const scale = applyShrinkage ? report.shrinkageScaledFactor : 1.0;
      const res = await generateNativeCadFromCpp(params, {
        mode: 'parametric',
        safeGuard: true,
        shrinkageScale: scale,
        compress: true,
        weldMm: 0.005,
        includeGlb: true,
      });
      const suffix = applyShrinkage ? '_wax_prescaled' : '';
      triggerBinaryDownload(
        res.stlBytes,
        `jcad_cpp_native_${params.jewelry_type}_${params.metal}${suffix}.stl`,
        'application/octet-stream'
      );
      setLastExported(
        `C++17 Welded STL${applyShrinkage ? ` (${scale}× wax)` : ''} downloaded (${res.metrics.triangles.toLocaleString()} tris in ${res.metrics.elapsedMs} ms)`
      );
    } finally {
      setBusyFormat(null);
    }
  };

  const handleCppNativeGlb = async () => {
    setBusyFormat('cpp_glb');
    try {
      const scale = applyShrinkage ? report.shrinkageScaledFactor : 1.0;
      const res = await generateNativeCadFromCpp(params, {
        mode: 'parametric',
        safeGuard: true,
        shrinkageScale: scale,
        compress: true,
        weldMm: 0.005,
        includeGlb: true,
      });
      if (res.glbBytes && res.glbBytes.byteLength > 0) {
        triggerBinaryDownload(
          res.glbBytes,
          `jcad_cpp_native_${params.jewelry_type}_${params.metal}.glb`,
          'model/gltf-binary'
        );
        setLastExported(
          `C++17 PBR Binary GLB downloaded (${(res.glbBytes.byteLength / 1024).toFixed(1)} KB)`
        );
      }
    } finally {
      setBusyFormat(null);
    }
  };

  const handleCompressedArchive = async (fmt: 'stl_gz' | 'stl_zip') => {
    const obj = getExportObject();
    if (!obj) return;
    setBusyFormat(fmt);
    try {
      const target = getHighPrecisionExportObject ? getHighPrecisionExportObject() : obj;
      const res = await exportCompressedMeshArchive(fmt, target, params, {
        weldToleranceMm: 0.005,
        targetRatio: 1.0,
      });
      setLastExported(
        `${fmt === 'stl_gz' ? 'Compressed .stl.gz' : 'Compressed .stl.zip'} downloaded (${res.stats.archiveSavingsPct}% smaller · ${res.stats.finalTris.toLocaleString()} tris)`
      );
    } finally {
      setBusyFormat(null);
    }
  };

  const handleCSharpScript = () => {
    const cs = buildCSharpRhinoSource(params, report);
    triggerBinaryDownload(
      cs,
      `JCad_${params.jewelry_type}_RhinoEngine.cs`,
      'text/plain'
    );
    setLastExported('C# .NET 8 Rhino3dm (1e-9 mm) script downloaded');
  };

  const handleJavaPrecisionScript = () => {
    const java = buildJavaPrecisionSource(params, report);
    triggerBinaryDownload(
      java,
      `JCadDesignPrecision.java`,
      'text/plain'
    );
    setLastExported('Java 21 DECIMAL128 (34-digit) metrology class downloaded');
  };

  const handleC11MetrologyJson = async () => {
    setBusyFormat('c11_json');
    try {
      const cMetrics = await fetchC11Metrology(params);
      triggerBinaryDownload(
        JSON.stringify(cMetrics, null, 2),
        `jcad_c11_metrology_${params.jewelry_type}.json`,
        'application/json'
      );
      setLastExported(
        `C11 1e-9 mm Audit JSON downloaded (Inner Ø ${Number(cMetrics.innerDiameterMm).toFixed(9)} mm)`
      );
    } finally {
      setBusyFormat(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-4xl bg-[#11141A] border border-white/10 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="text-xl font-semibold text-white">Universal 9-Format & Polyglot Kernel Export Hub</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {typeSpec.name} · {typeSpec.exportNotes}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-zinc-400 hover:text-white rounded-md"
            aria-label="Close export hub"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Pre-flight castability bar */}
        <div className="px-6 py-3 bg-[#0B0D10] border-b border-white/5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2">
            {report.castabilityPassed ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span className="text-zinc-200">
              {report.castabilityPassed
                ? 'Castability Guard Passed · Watertight manifold verified'
                : `${report.diagnostics.length} structural warning(s) active — review before wax printing`}
            </span>
          </div>
          <div className="font-mono-nums text-zinc-400">
            Tolerance ≤ {report.meshDeviationMm} mm · Wax {report.waxWeightGrams} g · Shrinkage {report.shrinkageCompensationPct}%
          </div>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Direct Native C11 / C++17 / C# / Java Polyglot Engine Exports */}
          <div className="p-4 rounded-lg bg-[#14171D] border border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs">
                <Cpu className="w-4 h-4 text-[#E5C158] shrink-0" />
                <div>
                  <div className="font-semibold text-zinc-100">Native Polyglot Kernels (C11, C++17, C# Rhino3dm, Java 21)</div>
                  <div className="text-zinc-400">Compile exact manifold STL in C++17, export C11 1e-9 mm audit, C# .3dm, or Java 21 BigDecimal</div>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={applyShrinkage}
                  onChange={(e) => setApplyShrinkage(e.target.checked)}
                  className="accent-[#D4AF37]"
                />
                <span className="font-mono-nums">
                  Pre-scale C++17 STL for casting shrinkage (+{report.shrinkageCompensationPct}% · {report.shrinkageScaledFactor}×)
                </span>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyFormat !== null}
                onClick={handleCppNativeStl}
                className="px-3 py-2 rounded-md bg-[#D4AF37] hover:bg-[#E5C158] text-zinc-950 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{busyFormat === 'cpp_stl' ? 'Compiling...' : 'C++17 Binary STL'}</span>
              </button>
              <button
                type="button"
                disabled={busyFormat !== null}
                onClick={handleCppNativeGlb}
                className="px-3 py-2 rounded-md bg-[#0B0D10] border border-white/15 hover:border-[#D4AF37] text-zinc-100 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#E5C158]" />
                <span>{busyFormat === 'cpp_glb' ? 'Building...' : 'C++17 Binary GLB'}</span>
              </button>
              <button
                type="button"
                disabled={busyFormat !== null}
                onClick={() => handleCompressedArchive('stl_gz')}
                className="px-3 py-2 rounded-md bg-[#0B0D10] border border-emerald-500/35 hover:border-emerald-400 text-emerald-300 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{busyFormat === 'stl_gz' ? 'Compressing...' : 'Compressed .stl.gz'}</span>
              </button>
              <button
                type="button"
                disabled={busyFormat !== null}
                onClick={() => handleCompressedArchive('stl_zip')}
                className="px-3 py-2 rounded-md bg-[#0B0D10] border border-white/15 hover:border-[#D4AF37] text-zinc-100 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#E5C158]" />
                <span>{busyFormat === 'stl_zip' ? 'Zipping...' : 'Compressed .stl.zip'}</span>
              </button>
              <button
                type="button"
                disabled={busyFormat !== null}
                onClick={handleC11MetrologyJson}
                className="px-3 py-2 rounded-md bg-[#0B0D10] border border-emerald-500/35 hover:border-emerald-400 text-emerald-300 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{busyFormat === 'c11_json' ? 'Computing...' : 'C11 1e-9 Audit (.json)'}</span>
              </button>
              <button
                type="button"
                disabled={busyFormat !== null}
                onClick={handleCSharpScript}
                className="px-3 py-2 rounded-md bg-[#0B0D10] border border-white/15 hover:border-[#D4AF37] text-zinc-100 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#E5C158]" />
                <span>C# Rhino (.cs)</span>
              </button>
              <button
                type="button"
                disabled={busyFormat !== null}
                onClick={handleJavaPrecisionScript}
                className="px-3 py-2 rounded-md bg-[#0B0D10] border border-white/15 hover:border-[#D4AF37] text-zinc-100 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#E5C158]" />
                <span>Java 21 (.java)</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {FORMAT_CARDS.map((card) => {
              const isPriority = typeSpec.priorityExports.includes(card.id) || card.id === 'zip';
              const isBusy = busyFormat === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  disabled={busyFormat !== null}
                  onClick={() => handleDownload(card.id)}
                  className={`p-4 rounded-lg border text-left transition-colors flex flex-col justify-between gap-3 ${
                    card.id === 'zip'
                      ? 'bg-[#D4AF37]/12 border-[#D4AF37]/70 hover:bg-[#D4AF37]/20'
                      : isPriority
                      ? 'bg-[#14171D] border-white/20 hover:border-[#D4AF37]/60'
                      : 'bg-[#0B0D10] border-white/10 hover:border-white/25'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white">{card.title}</span>
                      <span className="text-xs font-mono-nums text-[#E5C158]">{card.ext}</span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1">{card.preserves}</p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/5 text-[11px] text-zinc-400">
                    <span className="truncate">{card.bestFor}</span>
                    {card.id === 'zip' ? (
                      <FileArchive className="w-4 h-4 text-[#E5C158] shrink-0" />
                    ) : (
                      <Download className="w-4 h-4 text-zinc-300 shrink-0" />
                    )}
                  </div>
                  {isBusy && <div className="text-[11px] text-[#E5C158]">Generating...</div>}
                </button>
              );
            })}
          </div>
        </div>

        {lastExported && (
          <div className="px-6 py-3 border-t border-white/10 bg-[#0B0D10] text-xs text-emerald-400">
            {lastExported} successfully.
          </div>
        )}
      </div>
    </div>
  );
}
