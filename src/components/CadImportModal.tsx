import { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  Eye,
  FileUp,
  Layers,
  Wrench,
  X,
} from 'lucide-react';
import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { JewelryParams, METALS } from '../data/jewelryRegistry';
import {
  MeshAuditReport,
  auditThreeObject,
  createDefectiveBenchmarkGroup,
  parseStepAp214ToGroup,
  repairImportedObject,
} from '../engine/meshAudit';
import { EngineeringReport } from '../engine/refinementEngine';
import { exportFormat } from '../engine/exporters';
import {
  CompressionResult,
  compressThreeObject,
} from '../engine/meshCompressor';
import {
  compressCadViaServer,
  triggerBinaryDownload,
} from '../engine/nativeBridge';

interface CadImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  params: JewelryParams;
  report: EngineeringReport;
  onSendToViewport: (group: THREE.Group, label: string) => void;
  getViewportObject?: () => THREE.Object3D | null;
}

export function CadImportModal({
  isOpen,
  onClose,
  params,
  report,
  onSendToViewport,
  getViewportObject,
}: CadImportModalProps) {
  const [fileName, setFileName] = useState<string>('');
  const [sourceGroup, setSourceGroup] = useState<THREE.Group | null>(null);
  const [audit, setAudit] = useState<MeshAuditReport | null>(null);
  const [scaleMultiplier, setScaleMultiplier] = useState<number>(1);
  const [flipNormals, setFlipNormals] = useState<boolean>(false);
  const [infoNote, setInfoNote] = useState<string>('');
  const [repairedState, setRepairedState] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);

  // CAD Compressor controls & output state
  const [weldToleranceMm, setWeldToleranceMm] = useState<number>(0.005);
  const [keepRatio, setKeepRatio] = useState<number>(1.0);
  const [compressing, setCompressing] = useState<boolean>(false);
  const [compResult, setCompResult] = useState<CompressionResult | null>(null);
  const [serverGzipBytes, setServerGzipBytes] = useState<Uint8Array | null>(null);

  if (!isOpen) return null;

  const inspectGroup = (group: THREE.Group, name: string, note: string) => {
    const firstAudit = auditThreeObject(group, params.accuracy_level, true);
    setFileName(name);
    setSourceGroup(group);
    setAudit(firstAudit);
    setRepairedState(false);

    // Heuristic unit auto-suggestion if CAD file was authored in inches or centimeters
    const maxDim = Math.max(
      firstAudit.boundingBoxMm.x,
      firstAudit.boundingBoxMm.y,
      firstAudit.boundingBoxMm.z
    );
    if (maxDim > 0 && maxDim < 2.2) {
      setScaleMultiplier(25.4);
      setInfoNote(`${note} Detected inch-scale mesh (${maxDim.toFixed(2)} units) — ×25.4 mm recommended.`);
    } else if (maxDim > 2.2 && maxDim < 5.5) {
      setScaleMultiplier(10);
      setInfoNote(`${note} Detected cm-scale mesh (${maxDim.toFixed(2)} units) — ×10 mm recommended.`);
    } else {
      setScaleMultiplier(1);
      setInfoNote(note);
    }
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    const ext = file.name.split('.').pop()?.toLowerCase() || '';

    try {
      if (ext === 'stl') {
        const buffer = await file.arrayBuffer();
        const loader = new STLLoader();
        const geo = loader.parse(buffer);
        geo.computeVertexNormals();
        const mat = new THREE.MeshPhysicalMaterial({
          color: '#E5BD5B',
          metalness: 0.95,
          roughness: 0.16,
        });
        const group = new THREE.Group();
        group.name = file.name;
        group.add(new THREE.Mesh(geo, mat));
        inspectGroup(group, file.name, 'Loaded Binary/ASCII STL.');
      } else if (ext === 'obj') {
        const text = await file.text();
        const loader = new OBJLoader();
        const group = loader.parse(text);
        inspectGroup(group, file.name, 'Loaded Wavefront OBJ mesh.');
      } else if (ext === 'step' || ext === 'stp' || ext === 'iges' || ext === 'igs') {
        const text = await file.text();
        const { group, entitiesSummary } = parseStepAp214ToGroup(text);
        inspectGroup(group, file.name, entitiesSummary);
      } else {
        setInfoNote('Unsupported CAD extension. Upload .stl, .obj, .step, or .stp.');
      }
    } catch (err) {
      setInfoNote(err instanceof Error ? err.message : 'Failed to parse uploaded CAD file.');
    } finally {
      setBusy(false);
    }
  };

  const loadDefectiveSample = () => {
    const grp = createDefectiveBenchmarkGroup();
    inspectGroup(
      grp,
      'sample_broken_ring_inch.stl',
      'Loaded diagnostic sample with open non-manifold seam & inch units.'
    );
  };

  const handleAutoRepair = () => {
    if (!sourceGroup) return;
    const { repaired, audit: nextAudit } = repairImportedObject(sourceGroup, {
      scaleMultiplier,
      weldVertices: true,
      flipNormals,
    });
    setSourceGroup(repaired);
    setAudit(nextAudit);
    setScaleMultiplier(1);
    setFlipNormals(false);
    setRepairedState(true);
    setInfoNote('Mesh welded, normals oriented outward, degenerate faces stripped, scaled to mm.');
  };

  const handleConvertExport = async (fmt: 'stl' | 'obj' | 'glb' | 'step') => {
    if (!sourceGroup) return;
    await exportFormat(fmt, sourceGroup, params, report);
  };

  const loadActiveViewportDesign = () => {
    const obj = getViewportObject?.();
    if (!obj) {
      setInfoNote('No active 3D geometry found in viewport.');
      return;
    }
    const clone = obj.clone() as THREE.Group;
    setCompResult(null);
    setServerGzipBytes(null);
    inspectGroup(
      clone,
      `active_${params.jewelry_type}_${params.metal}.stl`,
      'Loaded active parametric 3D model from viewport for compression & inspection.'
    );
  };

  const handleCompressMesh = async () => {
    const targetObj = sourceGroup || getViewportObject?.();
    if (!targetObj) {
      setInfoNote('Upload a CAD file or load the active viewport design first.');
      return;
    }
    setCompressing(true);
    try {
      const res = await compressThreeObject(targetObj, {
        weldToleranceMm,
        keepRatio,
        compressionLevel: 9,
        stlFilename: `${(fileName || `jcad_${params.jewelry_type}`).replace(/\.[^.]+$/, '')}_compressed.stl`,
      });
      setCompResult(res);
      setSourceGroup(res.compressedGroup);
      setAudit(auditThreeObject(res.compressedGroup, params.accuracy_level, true));

      // Also verify / cross-benchmark via server-side binary STL compressor & level-9 gzip
      try {
        const srv = await compressCadViaServer({
          stlBytes: res.stlBytes,
          weldToleranceMm,
          keepRatio,
        });
        setServerGzipBytes(srv.gzipBytes);
      } catch {
        setServerGzipBytes(null);
      }

      setInfoNote(
        `Compressed ${res.stats.origTris.toLocaleString()} -> ${res.stats.finalTris.toLocaleString()} tris (${res.stats.meshReductionPct}% mesh trim, ${res.stats.archiveSavingsPct}% archive savings in ${res.stats.elapsedMs} ms).`
      );
    } catch (err) {
      setInfoNote(err instanceof Error ? err.message : 'Mesh compression failed.');
    } finally {
      setCompressing(false);
    }
  };

  const metalDensity = METALS[params.metal]?.densityGcm3 || 15.5;
  const estMassG = audit ? ((audit.computedVolumeMm3 * metalDensity) / 1000).toFixed(2) : '0.00';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-3xl bg-[#11141A] border border-white/10 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="text-xl font-semibold text-white">CAD Compressor, Inspector & Repair</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Weld vertices, decimate dense meshes, repair non-manifold STL/OBJ/STEP files, and export .stl / .stl.gz / .stl.zip
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-zinc-400 hover:text-white rounded-md"
            aria-label="Close CAD repair modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex-1 min-w-[200px] flex items-center justify-center gap-2 px-4 py-3 border border-dashed border-white/20 rounded-lg bg-[#0B0D10] hover:border-[#D4AF37]/60 cursor-pointer text-sm text-zinc-200 transition-colors">
              <FileUp className="w-4 h-4 text-[#E5C158]" />
              <span>{busy ? 'Parsing Geometry...' : fileName || 'Upload STL / OBJ / STEP File'}</span>
              <input
                type="file"
                accept=".stl,.obj,.step,.stp,.iges,.igs"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
              />
            </label>

            {getViewportObject && (
              <button
                type="button"
                onClick={loadActiveViewportDesign}
                className="px-3.5 py-3 text-xs font-medium bg-[#14171D] border border-[#D4AF37]/40 hover:border-[#D4AF37] text-[#E5C158] rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Load Viewport Model</span>
              </button>
            )}

            <button
              type="button"
              onClick={loadDefectiveSample}
              className="px-3.5 py-3 text-xs font-medium bg-[#14171D] border border-white/15 hover:border-[#D4AF37]/60 text-zinc-200 rounded-lg transition-colors whitespace-nowrap"
            >
              Load Defective Sample
            </button>
          </div>

          {infoNote && (
            <div className="px-3.5 py-2.5 rounded-lg bg-[#0B0D10] border border-white/10 text-xs text-zinc-300">
              {infoNote}
            </div>
          )}

          {/* CAD Mesh & Archive Compressor Panel */}
          <div className="p-4 rounded-lg bg-[#14171D] border border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                <Archive className="w-4 h-4 text-[#E5C158]" />
                <div>
                  <div className="font-semibold text-zinc-100">CAD Mesh & Archive Compressor</div>
                  <div className="text-zinc-400">
                    Spatial-hash vertex welding + adaptive clustering decimation + GZIP / ZIP DEFLATE-9
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={compressing}
                onClick={handleCompressMesh}
                className="px-3.5 py-2 rounded-md bg-[#D4AF37] hover:bg-[#E5C158] text-zinc-950 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{compressing ? 'Compressing...' : 'Compress & Optimize Mesh'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-white/5">
              <label className="flex items-center justify-between gap-2 text-zinc-300">
                <span>Vertex Weld Tolerance:</span>
                <select
                  value={weldToleranceMm}
                  onChange={(e) => setWeldToleranceMm(Number(e.target.value))}
                  className="px-2.5 py-1 bg-[#0B0D10] border border-white/15 rounded text-zinc-100 font-mono-nums"
                >
                  <option value={0.001}>0.001 mm (Lossless Ultra)</option>
                  <option value={0.005}>0.005 mm (Cast Standard)</option>
                  <option value={0.01}>0.010 mm (Compact Wax)</option>
                  <option value={0.025}>0.025 mm (WebAR Aggressive)</option>
                </select>
              </label>

              <label className="flex items-center justify-between gap-2 text-zinc-300">
                <span>Polygon Keep Ratio:</span>
                <select
                  value={keepRatio}
                  onChange={(e) => setKeepRatio(Number(e.target.value))}
                  className="px-2.5 py-1 bg-[#0B0D10] border border-white/15 rounded text-zinc-100 font-mono-nums"
                >
                  <option value={1.0}>100% (Lossless Weld Only)</option>
                  <option value={0.75}>75% (High-Detail Trim)</option>
                  <option value={0.5}>50% (Balanced Print)</option>
                  <option value={0.25}>25% (Fast Preview)</option>
                </select>
              </label>
            </div>

            {compResult && (
              <div className="space-y-3 pt-2 border-t border-white/5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono-nums">
                  <div className="p-2.5 rounded bg-[#0B0D10] border border-white/10">
                    <div className="text-zinc-500">Triangles</div>
                    <div className="text-zinc-100 font-semibold mt-0.5">
                      {compResult.stats.origTris.toLocaleString()} → {compResult.stats.finalTris.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-[#0B0D10] border border-white/10">
                    <div className="text-zinc-500">STL Size</div>
                    <div className="text-zinc-100 font-semibold mt-0.5">
                      {(compResult.stats.origStlBytes / 1024).toFixed(1)} → {(compResult.stats.compressedStlBytes / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-[#0B0D10] border border-white/10">
                    <div className="text-zinc-500">GZIP (.stl.gz)</div>
                    <div className="text-emerald-400 font-semibold mt-0.5">
                      {compResult.stats.gzipBytesCount ? `${(compResult.stats.gzipBytesCount / 1024).toFixed(1)} KB (-${compResult.stats.archiveSavingsPct}%)` : '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-[#0B0D10] border border-white/10">
                    <div className="text-zinc-500">Volume Drift</div>
                    <div className="text-[#E5C158] font-semibold mt-0.5">
                      ±{compResult.stats.volumeDriftPct}% ({compResult.stats.elapsedMs} ms)
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      triggerBinaryDownload(
                        compResult.stlBytes,
                        `${(fileName || `jcad_${params.jewelry_type}`).replace(/\.[^.]+$/, '')}_compressed.stl`,
                        'application/octet-stream'
                      )
                    }
                    className="px-3 py-1.5 rounded bg-[#0B0D10] border border-white/15 hover:border-[#D4AF37] text-xs font-medium text-zinc-100 flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-[#E5C158]" />
                    <span>Compressed .stl</span>
                  </button>
                  {(serverGzipBytes || compResult.gzipBytes) && (
                    <button
                      type="button"
                      onClick={() =>
                        triggerBinaryDownload(
                          (serverGzipBytes || compResult.gzipBytes)!,
                          `${(fileName || `jcad_${params.jewelry_type}`).replace(/\.[^.]+$/, '')}_compressed.stl.gz`,
                          'application/gzip'
                        )
                      }
                      className="px-3 py-1.5 rounded bg-[#0B0D10] border border-emerald-500/35 hover:border-emerald-400 text-xs font-medium text-emerald-300 flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Archive .stl.gz</span>
                    </button>
                  )}
                  {compResult.zipBytes && (
                    <button
                      type="button"
                      onClick={() =>
                        triggerBinaryDownload(
                          compResult.zipBytes!,
                          `${(fileName || `jcad_${params.jewelry_type}`).replace(/\.[^.]+$/, '')}_compressed.stl.zip`,
                          'application/zip'
                        )
                      }
                      className="px-3 py-1.5 rounded bg-[#0B0D10] border border-white/15 hover:border-[#D4AF37] text-xs font-medium text-zinc-100 flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5 text-[#E5C158]" />
                      <span>Archive .stl.zip</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {audit && sourceGroup && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono-nums">
                <div className="p-3 rounded-lg bg-[#0B0D10] border border-white/10">
                  <div className="text-zinc-500">Triangles</div>
                  <div className="text-zinc-100 text-sm font-semibold mt-1">
                    {audit.triangleCount.toLocaleString()}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#0B0D10] border border-white/10">
                  <div className="text-zinc-500">Bounds (mm)</div>
                  <div className="text-zinc-100 text-sm font-semibold mt-1">
                    {audit.boundingBoxMm.x}×{audit.boundingBoxMm.y}×{audit.boundingBoxMm.z}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#0B0D10] border border-white/10">
                  <div className="text-zinc-500">Open Edges</div>
                  <div
                    className={`text-sm font-semibold mt-1 ${
                      audit.openBoundaryEdges === 0 ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {audit.openBoundaryEdges}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#0B0D10] border border-white/10">
                  <div className="text-zinc-500">Est. Mass ({METALS[params.metal].shortLabel})</div>
                  <div className="text-[#E5C158] text-sm font-semibold mt-1">
                    {estMassG} g ({audit.computedVolumeMm3} mm³)
                  </div>
                </div>
              </div>

              {/* Status Banner & Repair Controls */}
              <div className="p-4 rounded-lg bg-[#14171D] border border-white/10 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs">
                    {audit.watertight && scaleMultiplier === 1 && !repairedState ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        <span className="text-emerald-300 font-medium">
                          Manifold & Watertight · Degenerate triangles: {audit.degenerateTriangles}
                        </span>
                      </>
                    ) : repairedState ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        <span className="text-emerald-300 font-medium">
                          Mesh Repaired · Welded vertices & calibrated to mm
                        </span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-4 h-4 text-amber-400" />
                        <span className="text-amber-200 font-medium">
                          Repair Needed: {audit.openBoundaryEdges} open boundary edge(s),{' '}
                          {audit.nonManifoldEdges} non-manifold edge(s), {audit.degenerateTriangles} zero-area tri(s)
                        </span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleAutoRepair}
                    className="px-3.5 py-2 rounded-md bg-[#D4AF37] hover:bg-[#E5C158] text-zinc-950 font-semibold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>Auto-Heal & Apply Scale</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs pt-2 border-t border-white/5">
                  <label className="flex items-center gap-2 text-zinc-300">
                    <span>Unit Scale Factor:</span>
                    <select
                      value={scaleMultiplier}
                      onChange={(e) => setScaleMultiplier(Number(e.target.value))}
                      className="px-2.5 py-1 bg-[#0B0D10] border border-white/15 rounded text-zinc-100 font-mono-nums"
                    >
                      <option value={1}>1.0× (Native mm)</option>
                      <option value={10}>10.0× (cm to mm)</option>
                      <option value={25.4}>25.4× (inches to mm)</option>
                      <option value={1000}>1000× (meters to mm)</option>
                    </select>
                  </label>

                  <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={flipNormals}
                      onChange={(e) => setFlipNormals(e.target.checked)}
                      className="accent-[#D4AF37]"
                    />
                    <span>Invert Triangle Winding / Normals</span>
                  </label>
                </div>
              </div>

              {/* Preview & Re-Export */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onSendToViewport(sourceGroup, fileName);
                    onClose();
                  }}
                  className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <Eye className="w-4 h-4 text-[#E5C158]" />
                  <span>Inspect Mesh in 3D Viewport</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  {(['stl', 'obj', 'glb', 'step'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => handleConvertExport(fmt)}
                      className="px-3 py-2 rounded-md bg-[#0B0D10] border border-white/15 hover:border-[#D4AF37]/60 text-xs font-medium text-zinc-200 flex items-center gap-1.5 uppercase transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 text-[#E5C158]" />
                      <span>{fmt}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
