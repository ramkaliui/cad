import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  ShieldCheck,
  Sliders,
  Trash2,
  Undo2,
  Wrench,
} from 'lucide-react';
import {
  AccuracyLevel,
  DEFAULT_PARAMS,
  GEM_SPECIES_LABELS,
  GemSpecies,
  JEWELRY_TYPES,
  JEWELRY_TYPE_MAP,
  JewelryParams,
  JewelryTypeId,
  METALS,
  MetalCode,
  SETTING_LABELS,
  STONE_CUTS,
  SettingType,
  StoneCut,
} from './data/jewelryRegistry';
import {
  evaluateEngineering,
  runStepwiseRefinement,
} from './engine/refinementEngine';
import { MeshAuditReport } from './engine/meshAudit';
import { exportFormat } from './engine/exporters';
import { initWasmKernel, wasmClampWall } from './engine/wasmKernel';
import { C11MetrologyResult, fetchC11Metrology } from './engine/nativeBridge';
import { CadViewport, CadViewportHandle } from './components/CadViewport';
import { VisualModePanel } from './components/VisualModePanel';
import { PhotoTraceModal } from './components/PhotoTraceModal';
import { CatalogModal } from './components/CatalogModal';
import { ExportHubModal } from './components/ExportHubModal';
import { ResearchLabModal, ResearchTabId } from './components/ResearchLabModal';
import { CadImportModal } from './components/CadImportModal';

interface SavedDesign {
  id: string;
  label: string;
  savedAt: string;
  params: JewelryParams;
}

interface EngineInfo {
  id: string;
  name: string;
  runtime: string;
  active: boolean;
}

const STORAGE_KEY = 'jcad_saved_designs_v1';

export default function App() {
  const viewportRef = useRef<CadViewportHandle | null>(null);

  const [params, setParams] = useState<JewelryParams>(DEFAULT_PARAMS);
  const [committedParams, setCommittedParams] = useState<JewelryParams>(DEFAULT_PARAMS);
  const [deferredMode, setDeferredMode] = useState(false);
  const [safeEditLock, setSafeEditLock] = useState(true);
  const [pendingRebuildCount, setPendingRebuildCount] = useState(0);
  const [history, setHistory] = useState<JewelryParams[]>([]);
  const [inputMode, setInputMode] = useState<'pro' | 'visual'>('pro');
  const [savedDesigns, setSavedDesigns] = useState<SavedDesign[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedDesign[]) : [];
    } catch {
      return [];
    }
  });

  const [catalogOpen, setCatalogOpen] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [cadRepairOpen, setCadRepairOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [researchLabOpen, setResearchLabOpen] = useState(false);
  const [researchTab, setResearchTab] = useState<ResearchTabId>('fea');
  const [statusNotice, setStatusNotice] = useState<string>('');
  const [zipExporting, setZipExporting] = useState(false);
  const [refiningPass, setRefiningPass] = useState<boolean>(false);
  const [customPreview, setCustomPreview] = useState<{ group: THREE.Group; label: string } | null>(null);
  const [kernelAudit, setKernelAudit] = useState<{ audit: MeshAuditReport; buildMs: number } | null>(null);
  const [c11Audit, setC11Audit] = useState<C11MetrologyResult | null>(null);
  const [engines, setEngines] = useState<EngineInfo[]>([]);
  const [wasmReady, setWasmReady] = useState(false);

  useEffect(() => {
    initWasmKernel().then((ok) => setWasmReady(ok));
    fetch('/api/engines/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.engines) setEngines(d.engines);
      })
      .catch(() => {
        // Offline fallback handled cleanly
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetchC11Metrology(committedParams, controller.signal)
        .then(setC11Audit)
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') return;
          // Non-blocking fallback
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [committedParams]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedDesigns));
    } catch {
      // Ignore storage quota issues
    }
  }, [savedDesigns]);

  const report = useMemo(() => evaluateEngineering(params), [params]);
  const typeSpec = JEWELRY_TYPE_MAP[params.jewelry_type];

  const applyParamState = (
    rawNext: JewelryParams,
    notice?: string,
    forceCommit = false,
    saveBaselineLabel?: string
  ) => {
    setCustomPreview(null);
    let next = rawNext;
    let guardTriggered = false;

    if (safeEditLock && next.wall_thickness_mm < 0.8) {
      next = { ...next, wall_thickness_mm: wasmClampWall(next.wall_thickness_mm, 0.8) };
      guardTriggered = true;
    }

    setHistory((prev) => [...prev.slice(-19), params]);
    setParams(next);

    if (saveBaselineLabel) {
      const entry: SavedDesign = {
        id: `base-${Date.now()}`,
        label: saveBaselineLabel,
        savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        params: next,
      };
      setSavedDesigns((prev) => [entry, ...prev].slice(0, 12));
    }

    if (!deferredMode || forceCommit) {
      setCommittedParams(next);
      setPendingRebuildCount(0);
    } else {
      setPendingRebuildCount((c) => c + 1);
    }

    if (guardTriggered) {
      setStatusNotice('Safe Edit Guard held wall thickness at 0.80 mm minimum casting floor.');
    } else if (notice) {
      setStatusNotice(notice);
    }
  };

  const updateParams = (
    patch: Partial<JewelryParams>,
    notice?: string,
    forceCommit = false,
    saveBaselineLabel?: string
  ) => {
    applyParamState({ ...params, ...patch }, notice, forceCommit, saveBaselineLabel);
  };

  const selectJewelryType = (typeId: JewelryTypeId) => {
    const spec = JEWELRY_TYPE_MAP[typeId];
    const next: JewelryParams = {
      ...params,
      ...spec.defaultParams,
      jewelry_type: typeId,
      subtype: spec.subtypes[0] || 'classic',
    };
    applyParamState(next, `Switched workspace to ${spec.name}`, true);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setParams(prev);
    setCommittedParams(prev);
    setPendingRebuildCount(0);
    setStatusNotice('Reverted previous parameter change.');
  };

  const handleTriggerRebuild = () => {
    setCommittedParams(params);
    setPendingRebuildCount(0);
    setStatusNotice('Viewport synchronized with batched parametric edits.');
  };

  const handleToggleDeferredMode = () => {
    const next = !deferredMode;
    setDeferredMode(next);
    if (!next && pendingRebuildCount > 0) {
      setCommittedParams(params);
      setPendingRebuildCount(0);
      setStatusNotice('Live mode enabled — geometry rebuilt.');
    }
  };

  const handleAutoFixAll = () => {
    if (refiningPass) return;
    const { steps, finalParams } = runStepwiseRefinement(params);
    if (steps.length === 0) {
      setStatusNotice('All constraints already converged.');
      return;
    }

    setHistory((prev) => [...prev.slice(-19), params]);
    setRefiningPass(true);
    setCustomPreview(null);

    steps.forEach((step, idx) => {
      window.setTimeout(() => {
        setParams(step.params);
        setCommittedParams(step.params);
        setPendingRebuildCount(0);
        setStatusNotice(`Refinement Pass ${idx + 1}/${steps.length}: ${step.summary}`);
        if (idx === steps.length - 1) {
          setParams(finalParams);
          setCommittedParams(finalParams);
          setRefiningPass(false);
          setStatusNotice(`Converged in ${steps.length} iterative pass(es). Ready for casting.`);
        }
      }, idx * 160);
    });
  };

  const handleSaveSnapshot = () => {
    const entry: SavedDesign = {
      id: `${Date.now()}`,
      label: `${typeSpec.name} · ${METALS[params.metal].shortLabel}`,
      savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      params,
    };
    setSavedDesigns((prev) => [entry, ...prev].slice(0, 12));
    setStatusNotice(`Saved ${entry.label}`);
  };

  const handleQuickZip = async () => {
    const obj = viewportRef.current?.getExportGroup();
    if (!obj) return;
    setZipExporting(true);
    try {
      await exportFormat('zip', obj, params, report, () =>
        viewportRef.current ? viewportRef.current.buildHighPrecisionExportGroup() : obj
      );
      setStatusNotice('Casting House ZIP bundle exported (<= 0.005 mm tolerance).');
    } finally {
      setZipExporting(false);
    }
  };

  const isCriticalThin = report.diagnostics.some((d) => d.severity === 'critical');

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0D10] text-zinc-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="h-14 px-4 md:px-6 border-b border-white/10 flex items-center justify-between gap-4 md:gap-6 shrink-0 bg-[#0B0D10]">
        <a
          href="/"
          className="font-display text-2xl font-semibold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          J CAD Studio
        </a>

        <nav
          aria-label="Primary"
          className="flex min-w-0 flex-1 items-center gap-4 xl:gap-6 overflow-x-auto text-sm font-medium text-zinc-400"
        >
          <button
            type="button"
            onClick={() => setCatalogOpen(true)}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Catalog (25)
          </button>
          <button
            type="button"
            onClick={() => setPhotoModalOpen(true)}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Photo Trace
          </button>
          <button
            type="button"
            onClick={() => setCadRepairOpen(true)}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Compress &amp; Repair
          </button>
          <button
            type="button"
            onClick={() => {
              setResearchTab('fea');
              setResearchLabOpen(true);
            }}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Research Lab
          </button>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Export Hub
          </button>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <div
            className="hidden xl:flex items-center px-2.5 py-1.5 bg-[#14171D] border border-white/10 rounded-md text-[11px] font-medium text-[#E5C158] font-mono-nums whitespace-nowrap"
            title="Indian Standard Sizing (IS 4940 / Aana / BIS 916 / Tola / Ratti / ₹ INR)"
          >
            IS 4940 · Aana · Tola · INR ₹
          </div>

          <button
            type="button"
            disabled={zipExporting}
            onClick={handleQuickZip}
            className="px-4 py-2 text-xs font-semibold text-zinc-950 bg-[#D4AF37] hover:bg-[#E5C158] rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {zipExporting ? 'Packaging...' : 'Export Casting ZIP'}
          </button>
        </div>
      </header>

      {/* Main 3-Column Parametric CAD Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[320px_1fr_340px] lg:h-[calc(100vh-56px)] lg:overflow-hidden">
        {/* LEFT RAIL: Parametric Schema / Visual & Voice Mode */}
        <aside className="border-b lg:border-b-0 lg:border-r border-white/10 bg-[#0E1116] flex flex-col overflow-hidden">
          <div className="p-3 border-b border-white/10 flex flex-col gap-2.5 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-[#0B0D10] rounded-md border border-white/5">
              <button
                type="button"
                onClick={() => setInputMode('pro')}
                className={`flex-1 py-1.5 px-2.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  inputMode === 'pro'
                    ? 'bg-[#1A1F29] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Pro Parametric
              </button>
              <button
                type="button"
                onClick={() => setInputMode('visual')}
                className={`flex-1 py-1.5 px-2.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  inputMode === 'visual'
                    ? 'bg-[#1A1F29] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Visual & Voice
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">Jewelry Type</span>
                <select
                  value={params.jewelry_type}
                  onChange={(e) => selectJewelryType(e.target.value as JewelryTypeId)}
                  className="px-2.5 py-1.5 text-xs bg-[#14171D] border border-white/10 rounded-md text-zinc-100 focus:outline-none focus:border-[#D4AF37]"
                >
                  {JEWELRY_TYPES.map((jt) => (
                    <option key={jt.id} value={jt.id}>
                      {jt.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">Style Subtype</span>
                <select
                  value={params.subtype}
                  onChange={(e) => updateParams({ subtype: e.target.value })}
                  className="px-2.5 py-1.5 text-xs bg-[#14171D] border border-white/10 rounded-md text-zinc-100 focus:outline-none focus:border-[#D4AF37]"
                >
                  {typeSpec.subtypes.map((st) => (
                    <option key={st} value={st}>
                      {st.replace('_', ' ')}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Safe Edit Lock & Undo Controls */}
            <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
              <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={safeEditLock}
                  onChange={(e) => setSafeEditLock(e.target.checked)}
                  className="accent-emerald-500"
                />
                <ShieldCheck className={`w-3.5 h-3.5 ${safeEditLock ? 'text-emerald-400' : 'text-zinc-500'}`} />
                <span>Safe Edit Guard</span>
              </label>
              <button
                type="button"
                disabled={history.length === 0}
                onClick={handleUndo}
                className="flex items-center gap-1 px-2 py-1 rounded bg-[#14171D] border border-white/10 text-zinc-300 hover:text-white disabled:opacity-40"
              >
                <Undo2 className="w-3 h-3" />
                <span>Undo ({history.length})</span>
              </button>
            </div>

            {/* Mobile quick actions */}
            <div className="flex md:hidden flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCatalogOpen(true)}
                className="px-2.5 py-1 text-xs bg-[#14171D] border border-white/10 rounded text-zinc-200"
              >
                Catalog (25)
              </button>
              <button
                type="button"
                onClick={() => setPhotoModalOpen(true)}
                className="px-2.5 py-1 text-xs bg-[#14171D] border border-white/10 rounded text-zinc-200"
              >
                Photo Trace
              </button>
              <button
                type="button"
                onClick={() => setCadRepairOpen(true)}
                className="px-2.5 py-1 text-xs bg-[#14171D] border border-white/10 rounded text-zinc-200"
              >
                Compress &amp; Repair
              </button>
              <button
                type="button"
                onClick={() => {
                  setResearchTab('fea');
                  setResearchLabOpen(true);
                }}
                className="px-2.5 py-1 text-xs bg-[#14171D] border border-white/10 rounded text-zinc-200"
              >
                Research Lab
              </button>
              <button
                type="button"
                onClick={() => setExportOpen(true)}
                className="px-2.5 py-1 text-xs bg-[#14171D] border border-white/10 rounded text-zinc-200"
              >
                9 Formats
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {inputMode === 'visual' ? (
              <VisualModePanel
                params={params}
                onChange={(patch) => updateParams(patch)}
                onUndo={handleUndo}
                canUndo={history.length > 0}
              />
            ) : (
              <>
                {/* Type-Specific Branching Dimensions */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-sans text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-[#E5C158]" />
                      <span>{typeSpec.name} Dimensions</span>
                    </h2>
                    <span className="text-[11px] text-zinc-500">{typeSpec.category}</span>
                  </div>

                  {typeSpec.fields
                    .filter((f) => !f.condition || f.condition(params))
                    .map((field) => {
                      const val = params[field.id as keyof JewelryParams];
                      if (field.type === 'select') {
                        return (
                          <label key={field.id} className="flex flex-col gap-1">
                            <span className="text-xs text-zinc-400">{field.label}</span>
                            <select
                              value={String(val)}
                              onChange={(e) =>
                                updateParams({ [field.id]: e.target.value } as Partial<JewelryParams>)
                              }
                              className="px-2.5 py-1.5 text-xs bg-[#14171D] border border-white/10 rounded-md text-zinc-100 focus:outline-none focus:border-[#D4AF37]"
                            >
                              {field.options?.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        );
                      }

                      return (
                        <div key={field.id} className="flex flex-col gap-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-zinc-400">{field.label}</span>
                            <span className="font-mono-nums text-zinc-200">
                              {String(val)} {field.unit || ''}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={field.min}
                            max={field.max}
                            step={field.step}
                            value={Number(val)}
                            onChange={(e) =>
                              updateParams({
                                [field.id]: Number(e.target.value),
                              } as Partial<JewelryParams>)
                            }
                            className="w-full accent-[#D4AF37] cursor-pointer"
                          />
                        </div>
                      );
                    })}
                </section>

                {/* Metal, Surface Finish & Tessellation Tolerance */}
                <section className="space-y-3 pt-4 border-t border-white/10">
                  <h2 className="font-sans text-xs font-semibold text-zinc-200">
                    Alloy, Finish & Kernel Tolerance
                  </h2>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-zinc-400">Precious Metal</span>
                    <select
                      value={params.metal}
                      onChange={(e) => updateParams({ metal: e.target.value as MetalCode })}
                      className="px-2.5 py-1.5 text-xs bg-[#14171D] border border-white/10 rounded-md text-zinc-100 focus:outline-none focus:border-[#D4AF37]"
                    >
                      {(Object.keys(METALS) as MetalCode[]).map((code) => (
                        <option key={code} value={code}>
                          {METALS[code].label} (₹{METALS[code].pricePerGramInr.toLocaleString('en-IN')}/g)
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-zinc-400">Finish</span>
                      <select
                        value={params.finish}
                        onChange={(e) =>
                          updateParams({
                            finish: e.target.value as JewelryParams['finish'],
                          })
                        }
                        className="px-2 py-1.5 text-xs bg-[#14171D] border border-white/10 rounded-md text-zinc-100 focus:outline-none focus:border-[#D4AF37]"
                      >
                        <option value="high_polish">High Mirror Polish</option>
                        <option value="rhodium_plated">Rhodium Plated</option>
                        <option value="brushed">Anisotropic Brushed</option>
                        <option value="hammered">Artisan Hammered</option>
                        <option value="matte">Satin Matte</option>
                        <option value="sandblasted">Micro-Sandblasted</option>
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-zinc-400">Deviation Guard</span>
                      <select
                        value={params.accuracy_level}
                        onChange={(e) =>
                          updateParams({
                            accuracy_level: e.target.value as AccuracyLevel,
                          })
                        }
                        className="px-2 py-1.5 text-xs bg-[#14171D] border border-white/10 rounded-md text-zinc-100 focus:outline-none focus:border-[#D4AF37]"
                      >
                        <option value="draft">Draft (0.020 mm)</option>
                        <option value="standard">Cast (0.005 mm)</option>
                        <option value="ultra">Ultra (0.002 mm)</option>
                        <option value="nano">Nano (0.000000001 mm)</option>
                      </select>
                    </label>
                  </div>
                </section>

                {/* Gemstone & Setting Parameters */}
                <section className="space-y-3 pt-4 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <h2 className="font-sans text-xs font-semibold text-zinc-200">
                      Gemstone & Setting
                    </h2>
                    <label className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={params.stone_present}
                        onChange={(e) => updateParams({ stone_present: e.target.checked })}
                        className="accent-[#D4AF37]"
                      />
                      <span>Active</span>
                    </label>
                  </div>

                  {params.stone_present && (
                    <>
                      <label className="flex flex-col gap-1">
                        <span className="text-xs text-zinc-400">Gemstone Species (PBR IOR)</span>
                        <select
                          value={params.gem_species}
                          onChange={(e) =>
                            updateParams({ gem_species: e.target.value as GemSpecies })
                          }
                          className="px-2.5 py-1.5 text-xs bg-[#14171D] border border-white/10 rounded-md text-zinc-100"
                        >
                          {(Object.keys(GEM_SPECIES_LABELS) as GemSpecies[]).map((sp) => (
                            <option key={sp} value={sp}>
                              {GEM_SPECIES_LABELS[sp]}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1">
                          <span className="text-xs text-zinc-400">GIA Cut</span>
                          <select
                            value={params.stone_cut}
                            onChange={(e) =>
                              updateParams({ stone_cut: e.target.value as StoneCut })
                            }
                            className="px-2 py-1.5 text-xs bg-[#14171D] border border-white/10 rounded-md text-zinc-100"
                          >
                            {(Object.keys(STONE_CUTS) as StoneCut[]).map((c) => (
                              <option key={c} value={c}>
                                {STONE_CUTS[c].label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="flex flex-col gap-1">
                          <span className="text-xs text-zinc-400">Setting</span>
                          <select
                            value={params.setting_type}
                            onChange={(e) =>
                              updateParams({ setting_type: e.target.value as SettingType })
                            }
                            className="px-2 py-1.5 text-xs bg-[#14171D] border border-white/10 rounded-md text-zinc-100"
                          >
                            {(Object.keys(SETTING_LABELS) as SettingType[]).map((s) => (
                              <option key={s} value={s}>
                                {SETTING_LABELS[s]}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div className="flex flex-col gap-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-zinc-400">Center Carat</span>
                          <span className="font-mono-nums text-zinc-200">{params.stone_carat} ct</span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={6.0}
                          step={0.05}
                          value={params.stone_carat}
                          onChange={(e) =>
                            updateParams({ stone_carat: Number(e.target.value) })
                          }
                          className="w-full accent-[#D4AF37] cursor-pointer"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-zinc-400">Side / Halo Stones</span>
                          <span className="font-mono-nums text-zinc-200">{params.stone_count} pcs</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={50}
                          step={1}
                          value={params.stone_count}
                          onChange={(e) =>
                            updateParams({ stone_count: Number(e.target.value) })
                          }
                          className="w-full accent-[#D4AF37] cursor-pointer"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1">
                          <span className="text-xs text-zinc-400">Color</span>
                          <select
                            value={params.stone_color}
                            onChange={(e) =>
                              updateParams({
                                stone_color: e.target.value as JewelryParams['stone_color'],
                              })
                            }
                            className="px-2 py-1.5 text-xs bg-[#14171D] border border-white/10 rounded-md text-zinc-100"
                          >
                            {['D', 'E', 'F', 'G', 'H', 'I', 'J'].map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-xs text-zinc-400">Clarity</span>
                          <select
                            value={params.stone_clarity}
                            onChange={(e) =>
                              updateParams({
                                stone_clarity: e.target.value as JewelryParams['stone_clarity'],
                              })
                            }
                            className="px-2 py-1.5 text-xs bg-[#14171D] border border-white/10 rounded-md text-zinc-100"
                          >
                            {['FL', 'IF', 'VVS1', 'VVS2', 'VS1', 'VS2', 'SI1', 'SI2'].map((cl) => (
                              <option key={cl} value={cl}>
                                {cl}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex items-center gap-2 px-2.5 py-2 rounded-md bg-[#14171D] border border-white/10 text-xs text-zinc-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={params.milgrain_beading}
                            onChange={(e) => updateParams({ milgrain_beading: e.target.checked })}
                            className="accent-[#D4AF37]"
                          />
                          <span>Milgrain Beading</span>
                        </label>
                        <label className="flex items-center gap-2 px-2.5 py-2 rounded-md bg-[#14171D] border border-white/10 text-xs text-zinc-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={params.gallery_rail}
                            onChange={(e) => updateParams({ gallery_rail: e.target.checked })}
                            className="accent-[#D4AF37]"
                          />
                          <span>Under-Gallery Rail</span>
                        </label>
                      </div>
                    </>
                  )}

                  <label className="flex flex-col gap-1 pt-1">
                    <span className="text-xs text-zinc-400">Laser / CNC Engraving Text</span>
                    <input
                      type="text"
                      maxLength={32}
                      value={params.engraving}
                      onChange={(e) => updateParams({ engraving: e.target.value })}
                      placeholder="Optional inner inscription..."
                      className="px-2.5 py-1.5 text-xs bg-[#14171D] border border-white/10 rounded-md text-zinc-100 placeholder:text-zinc-600"
                    />
                  </label>
                </section>
              </>
            )}
          </div>
        </aside>

        {/* CENTER: Unobstructed 3D CAD Viewport */}
        <main className="relative h-[460px] lg:h-full w-full">
          <CadViewport
            ref={viewportRef}
            params={committedParams}
            isCriticalThin={isCriticalThin}
            metalWeightGrams={report.metalWeightGrams}
            stoneDiameterMm={report.stoneDiameterMm}
            castabilityPassed={report.castabilityPassed}
            shrinkageScaledFactor={report.shrinkageScaledFactor}
            customPreview={customPreview}
            onExitCustomPreview={() => setCustomPreview(null)}
            onKernelAudit={(audit, buildMs) => setKernelAudit({ audit, buildMs })}
            pendingRebuildCount={pendingRebuildCount}
            deferredMode={deferredMode}
            onToggleDeferredMode={handleToggleDeferredMode}
            onTriggerRebuild={handleTriggerRebuild}
          />
        </main>

        {/* RIGHT RAIL: Real-Time Problem Engine & Engineering Ledger */}
        <aside className="border-t lg:border-t-0 lg:border-l border-white/10 bg-[#0E1116] flex flex-col overflow-y-auto p-4 space-y-5">
          {statusNotice && (
            <div className="px-3 py-2 rounded-md bg-[#14171D] border border-white/10 text-xs text-zinc-300">
              {statusNotice}
            </div>
          )}

          {/* Real-Time Problem Handling & Iterative Refinement */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-sans text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                {report.castabilityPassed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                )}
                <span>Castability & Problem Guard</span>
              </h2>
              {report.diagnostics.length > 0 && (
                <button
                  type="button"
                  disabled={refiningPass}
                  onClick={handleAutoFixAll}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-[#D4AF37] text-zinc-950 rounded hover:bg-[#E5C158] transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Wrench className="w-3 h-3" />
                  <span>{refiningPass ? 'Converging...' : 'Auto-Fix All'}</span>
                </button>
              )}
            </div>

            {report.diagnostics.length === 0 ? (
              <div className="p-3 rounded-lg bg-[#14171D] border border-emerald-500/25 text-xs text-zinc-300 space-y-1">
                <div className="font-medium text-emerald-400">All manufacturing checks passed</div>
                <div className="text-zinc-400">
                  Watertight manifold · Deviation ≤ {report.meshDeviationMm} mm · Ready for wax printing.
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {report.diagnostics.map((issue) => (
                  <div
                    key={issue.id}
                    className="p-3 rounded-lg bg-[#14171D] border border-amber-500/30 text-xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-amber-200">{issue.title}</span>
                      <span className="text-[11px] font-mono-nums text-zinc-400 shrink-0">
                        {issue.measurement}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                      <span>Required: {issue.threshold}</span>
                      <button
                        type="button"
                        onClick={() => updateParams(issue.patch, `Applied fix: ${issue.autoFixLabel}`, true)}
                        className="text-[#E5C158] hover:underline font-medium whitespace-nowrap"
                      >
                        {issue.autoFixLabel}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Iterative Refinement Solver Trace */}
            <div className="text-[11px] text-zinc-500 space-y-1 pt-1">
              {report.iterations.map((it) => (
                <div key={it.iteration} className="flex items-start gap-2 font-mono-nums">
                  <span className="text-zinc-400 shrink-0">Pass {it.iteration}:</span>
                  <span className="text-zinc-400">{it.summary}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Metal, Wax & 4Cs Engineering Table */}
          <section className="space-y-2.5 pt-4 border-t border-white/10">
            <h2 className="font-sans text-xs font-semibold text-zinc-200">
              Metal, Wax & 4Cs Valuation
            </h2>

            <div className="rounded-lg bg-[#14171D] border border-white/10 divide-y divide-white/5 text-xs font-mono-nums">
              <div className="flex justify-between px-3 py-2">
                <span className="text-zinc-400">Size Spec ({params.size_standard})</span>
                <span className="text-[#E5C158]">{report.indianSizeLabel}</span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-zinc-400">Inner / Outer Ø</span>
                <span className="text-zinc-100">
                  {report.innerDiameterMm.toFixed(params.accuracy_level === 'nano' ? 9 : 3)} / {report.outerDiameterMm.toFixed(params.accuracy_level === 'nano' ? 9 : 3)} mm
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-zinc-400">CAD Solid Volume</span>
                <span className="text-zinc-100">{report.volumeMm3} mm³</span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-zinc-400">Metal Weight</span>
                <span className="text-zinc-100">
                  {report.metalWeightGrams} g · {report.metalWeightTola} Tola
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-zinc-400">Casting Wax</span>
                <span className="text-zinc-100">{report.waxWeightGrams} g ({report.metalWeightDwt} dwt)</span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-zinc-400">Shrinkage Scale</span>
                <span className="text-zinc-100">
                  {report.shrinkageScaledFactor}× ({report.shrinkageCompensationPct}%)
                </span>
              </div>
              {params.stone_present && (
                <>
                  <div className="flex justify-between px-3 py-2">
                    <span className="text-zinc-400">Stone Box (L×W×D)</span>
                    <span className="text-zinc-100">
                      {report.stoneLengthMm}×{report.stoneWidthMm}×{report.stoneDepthMm} mm
                    </span>
                  </div>
                  <div className="flex justify-between px-3 py-2">
                    <span className="text-zinc-400">Total Gem Weight</span>
                    <span className="text-zinc-100">
                      {report.totalCaratWeight} ct · {report.stoneWeightRatti} Ratti
                    </span>
                  </div>
                  <div className="flex justify-between px-3 py-2">
                    <span className="text-zinc-400">4Cs Est. Stone Value</span>
                    <span className="text-zinc-100">₹{report.diamondTotalPriceInr.toLocaleString('en-IN')}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between px-3 py-2">
                <span className="text-zinc-400">Metal Bullion Cost</span>
                <span className="text-zinc-100">₹{report.estimatedMetalCostInr.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-zinc-400">Est. GST Invoice (3%+5%)</span>
                <span className="text-zinc-200">₹{report.gstGrandTotalInr.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between px-3 py-2.5 bg-[#0B0D10] font-semibold">
                <span className="text-zinc-200">Total BOM Valuation</span>
                <span className="text-[#E5C158]">₹{report.totalEstimatedCostInr.toLocaleString('en-IN')} INR</span>
              </div>
            </div>
          </section>

          {/* Live Mesh & Polyglot Kernel Stack */}
          {kernelAudit && (
            <section className="space-y-2 pt-4 border-t border-white/10">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-sans text-xs font-semibold text-zinc-200">
                  Polyglot CAD Stack (C / C++ / Py / Rust / C# / Java)
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setResearchTab('fea');
                    setResearchLabOpen(true);
                  }}
                  className="text-[11px] text-[#E5C158] hover:underline whitespace-nowrap"
                >
                  Open Lab
                </button>
              </div>
              <div className="rounded-lg bg-[#14171D] border border-white/10 divide-y divide-white/5 text-xs font-mono-nums">
                <div className="flex justify-between px-3 py-1.5">
                  <span className="text-zinc-400">Rebuild Latency</span>
                  <span className={kernelAudit.buildMs <= 16 ? 'text-emerald-400' : 'text-zinc-200'}>
                    {kernelAudit.buildMs} ms
                  </span>
                </div>
                <div className="flex justify-between px-3 py-1.5">
                  <span className="text-zinc-400">Triangles / Parts</span>
                  <span className="text-zinc-100">
                    {kernelAudit.audit.triangleCount.toLocaleString()} / {kernelAudit.audit.partCount}
                  </span>
                </div>
                <div className="flex justify-between px-3 py-1.5">
                  <span className="text-zinc-400">Bounding Box</span>
                  <span className="text-zinc-100">
                    {kernelAudit.audit.boundingBoxMm.x}×{kernelAudit.audit.boundingBoxMm.y}×{kernelAudit.audit.boundingBoxMm.z} mm
                  </span>
                </div>
                {c11Audit && (
                  <>
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-zinc-400">C11 1e-9 Datum</span>
                      <span className="text-emerald-400">
                        {Number(c11Audit.innerDiameterMm).toFixed(9)} mm
                      </span>
                    </div>
                    {c11Audit.feaSafetyFactor !== undefined && (
                      <div className="flex justify-between px-3 py-1.5">
                        <span className="text-zinc-400">FEA Safety · Sprue Ø</span>
                        <span className={c11Audit.feaSafetyFactor >= 1.5 ? 'text-emerald-400' : 'text-amber-400'}>
                          {c11Audit.feaSafetyFactor.toFixed(2)}× · {c11Audit.recommendedSprueMm?.toFixed(2)} mm
                        </span>
                      </div>
                    )}
                  </>
                )}
                <div className="flex justify-between px-3 py-1.5">
                  <span className="text-zinc-400">WebAssembly VM</span>
                  <span className="text-emerald-400">{wasmReady ? 'Active' : 'Fallback'}</span>
                </div>
                {engines.map((eng) => (
                  <div key={eng.id} className="flex justify-between px-3 py-1.5 gap-2">
                    <span className="text-zinc-400 truncate">{eng.name}</span>
                    <span className="text-zinc-200 shrink-0">{eng.active ? 'Ready' : 'Spec'}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Saved Design Sessions */}
          <section className="space-y-2.5 pt-4 border-t border-white/10">
            <div className="flex items-center justify-between">
              <h2 className="font-sans text-xs font-semibold text-zinc-200">Saved Snapshots</h2>
              <button
                type="button"
                onClick={handleSaveSnapshot}
                className="flex items-center gap-1 text-xs text-[#E5C158] hover:underline"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>Save Current</span>
              </button>
            </div>

            {savedDesigns.length === 0 ? (
              <div className="text-xs text-zinc-500">
                Save snapshots to compare alloys, stone cuts, and casting weights.
              </div>
            ) : (
              <div className="space-y-1.5">
                {savedDesigns.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-[#14171D] border border-white/10 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => applyParamState(item.params, `Loaded ${item.label}`, true)}
                      className="text-left min-w-0 flex-1 hover:text-[#E5C158] truncate"
                    >
                      <span className="font-medium text-zinc-200">{item.label}</span>
                      <span className="text-zinc-500 ml-2 font-mono-nums">{item.savedAt}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSavedDesigns((prev) => prev.filter((d) => d.id !== item.id))
                      }
                      className="text-zinc-500 hover:text-rose-400 p-1 shrink-0"
                      aria-label="Delete snapshot"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>

      {/* Modals */}
      <CatalogModal
        isOpen={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        activeType={params.jewelry_type}
        onSelectType={selectJewelryType}
        onSelectArchetype={(patch, label) => {
          const targetType = patch.jewelry_type || params.jewelry_type;
          const spec = JEWELRY_TYPE_MAP[targetType];
          applyParamState(
            {
              ...params,
              ...spec.defaultParams,
              ...patch,
            },
            `Loaded Heritage Archetype: ${label}`,
            true
          );
        }}
      />

      <PhotoTraceModal
        isOpen={photoModalOpen}
        onClose={() => setPhotoModalOpen(false)}
        currentType={params.jewelry_type}
        baseParams={params}
        onApplyParameters={(patch, summary, baselineLabel) =>
          updateParams(patch, summary, true, baselineLabel)
        }
        onPreviewGeneratedMesh={(group, label) => {
          setCustomPreview({ group, label });
          setStatusNotice(`Previewing reconstructed STL: ${label}`);
        }}
      />

      <CadImportModal
        isOpen={cadRepairOpen}
        onClose={() => setCadRepairOpen(false)}
        params={params}
        report={report}
        getViewportObject={() => viewportRef.current?.getExportGroup() ?? null}
        onSendToViewport={(group, label) => {
          setCustomPreview({ group, label });
          setStatusNotice(`Inspecting CAD mesh: ${label}`);
        }}
      />

      <ExportHubModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        params={params}
        report={report}
        getExportObject={() => viewportRef.current?.getExportGroup() ?? null}
        getHighPrecisionExportObject={() =>
          viewportRef.current?.buildHighPrecisionExportGroup() ?? new THREE.Group()
        }
      />

      <ResearchLabModal
        isOpen={researchLabOpen}
        onClose={() => setResearchLabOpen(false)}
        params={params}
        report={report}
        initialTab={researchTab}
        onSelectMetal={(metal) => {
          updateParams({ metal }, `Switched alloy to ${METALS[metal].label}`, true);
        }}
      />
    </div>
  );
}
