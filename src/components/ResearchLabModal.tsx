import { useEffect, useState } from 'react';
import { Activity, Flame, FlaskConical, Gem, Scale, Upload, X } from 'lucide-react';
import {
  GEM_SPECIES_LABELS,
  JEWELRY_TYPE_MAP,
  JewelryParams,
  METALS,
  MetalCode,
  STONE_CUTS,
} from '../data/jewelryRegistry';
import { EngineeringReport } from '../engine/refinementEngine';
import {
  C11SelfTestResult,
  ResearchLabReport,
  fetchC11SelfTest,
  fetchResearchLabAnalysis,
} from '../engine/nativeBridge';

export type ResearchTabId = 'fea' | 'optics' | 'alloys' | 'raman';

interface ResearchLabModalProps {
  isOpen: boolean;
  onClose: () => void;
  params: JewelryParams;
  report: EngineeringReport;
  initialTab?: ResearchTabId;
  onSelectMetal?: (metal: MetalCode) => void;
}

interface SpectralResult {
  peakCount: number;
  peaksSample: number[];
  identified: string;
  stoneOrigin: string;
  authenticityScore: number;
}

const FLASK_PRESETS = [
  { id: 'small', label: 'Small · 73 × 127 mm', diam: 73, height: 127 },
  { id: 'medium', label: 'Production · 89 × 152 mm', diam: 89, height: 152 },
  { id: 'large', label: 'Master · 102 × 178 mm', diam: 102, height: 178 },
];

const SAMPLE_CURVES: { id: string; label: string; csv: string }[] = [
  { id: 'diamond', label: 'Diamond (Heera)', csv: 'wavenumber,intensity\n1332.4,9850\n1333.1,8420\n2450.0,610' },
  { id: 'ruby', label: 'Ruby (Manikya)', csv: 'wavenumber,intensity\n418.2,7640\n645.1,4200\n1440.0,6940' },
  { id: 'sapphire', label: 'Sapphire (Neelam)', csv: 'wavenumber,intensity\n418.0,8100\n576.0,2100\n750.3,1890' },
  { id: 'emerald', label: 'Emerald (Panna)', csv: 'wavenumber,intensity\n1070.4,8940\n685.2,5200\n398.1,3100' },
  { id: 'moissanite', label: 'Moissanite SiC', csv: 'wavenumber,intensity\n788.6,9120\n967.2,3400\n1331.0,420' },
];

export function ResearchLabModal({
  isOpen,
  onClose,
  params,
  report,
  initialTab = 'fea',
  onSelectMetal,
}: ResearchLabModalProps) {
  const [activeTab, setActiveTab] = useState<ResearchTabId>(initialTab);
  const [treePieces, setTreePieces] = useState<number>(12);
  const [flaskId, setFlaskId] = useState<string>('medium');
  const cutSpec = STONE_CUTS[params.stone_cut] || STONE_CUTS.round_brilliant;
  const [pavAngle, setPavAngle] = useState<number>(cutSpec.pavilionAngleDeg);
  const [crownAngle, setCrownAngle] = useState<number>(cutSpec.crownAngleDeg);

  const [labData, setLabData] = useState<ResearchLabReport | null>(null);
  const [labLoading, setLabLoading] = useState<boolean>(false);
  const [labError, setLabError] = useState<string>('');
  const [wastagePct, setWastagePct] = useState<number>(10);
  const [makingPerGramInr, setMakingPerGramInr] = useState<number>(950);
  const [selfTest, setSelfTest] = useState<C11SelfTestResult | null>(null);
  const [selfTesting, setSelfTesting] = useState<boolean>(false);

  const [spectralResult, setSpectralResult] = useState<SpectralResult | null>(null);
  const [spectralLoading, setSpectralLoading] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    setPavAngle(cutSpec.pavilionAngleDeg);
    setCrownAngle(cutSpec.crownAngleDeg);
  }, [cutSpec.pavilionAngleDeg, cutSpec.crownAngleDeg]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const flask = FLASK_PRESETS.find((f) => f.id === flaskId) || FLASK_PRESETS[1];
    const timer = window.setTimeout(() => {
      setLabLoading(true);
      setLabError('');
      fetchResearchLabAnalysis(params, report, {
        treePieces,
        pavAngle,
        crownAngle,
        flaskDiameterMm: flask.diam,
        flaskHeightMm: flask.height,
        wastagePct: wastagePct / 100,
        makingPerGramInr,
      })
        .then((res) => {
          if (!cancelled) setLabData(res);
        })
        .catch((err) => {
          if (!cancelled) setLabError(err instanceof Error ? err.message : 'Analysis unavailable');
        })
        .finally(() => {
          if (!cancelled) setLabLoading(false);
        });
    }, 90);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, params, report, treePieces, flaskId, pavAngle, crownAngle, wastagePct, makingPerGramInr]);

  if (!isOpen) return null;

  const runSelfTest = async () => {
    setSelfTesting(true);
    try {
      setSelfTest(await fetchC11SelfTest());
    } finally {
      setSelfTesting(false);
    }
  };

  const analyzeCsv = async (csvText: string) => {
    setSpectralLoading(true);
    try {
      const res = await fetch('/api/spectral-analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText }),
      });
      if (res.ok) {
        setSpectralResult(await res.json());
      }
    } finally {
      setSpectralLoading(false);
    }
  };

  const typeSpec = JEWELRY_TYPE_MAP[params.jewelry_type];
  const fea = labData?.c11Fea;
  const py = labData?.pythonResearch;
  const optics = py?.optics;
  const safetyOk = (fea?.feaSafetyFactor ?? 2) >= 1.5;

  // Dynamic 2D gemstone ray geometry parameters
  const pavTan = Math.tan((pavAngle * Math.PI) / 180);
  const crownTan = Math.tan((crownAngle * Math.PI) / 180);
  const pavDepthY = 120 + Math.min(82, Math.max(40, pavTan * 68));
  const crownTopY = 108 - Math.min(34, Math.max(12, crownTan * 30));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-4xl bg-[#11141A] border border-white/10 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 shrink-0">
          <div>
            <h2 className="text-xl font-semibold text-white">
              Polyglot Engineering & Metallurgy Research Lab
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5 font-mono-nums">
              {typeSpec.name} · {METALS[params.metal].label} · C11 80-bit FEA + Python 3.11 Ray Optics & Alloy Formulary
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-zinc-400 hover:text-white rounded-md"
            aria-label="Close research lab"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Interactive Tab Strip */}
        <div className="px-6 py-2.5 bg-[#0B0D10] border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'fea', label: 'FEA & Casting Tree', icon: Flame },
                { id: 'optics', label: 'Tolkowsky Ray Optics', icon: Gem },
                { id: 'alloys', label: '11-Alloy & GST Matrix', icon: Scale },
                { id: 'raman', label: 'Raman Spectral Check', icon: Activity },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#D4AF37] text-zinc-950 font-semibold'
                      : 'bg-[#14171D] text-zinc-300 border border-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
          <div className="text-[11px] font-mono-nums text-zinc-500">
            {labLoading
              ? 'Computing C11 + Python 3.11...'
              : labData
              ? `Solved in ${labData.elapsedMs} ms`
              : ''}
          </div>
        </div>

        {/* Tab Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          {labError && (
            <div className="p-3 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-200">
              {labError}
            </div>
          )}

          {/* TAB 1: C11 Structural FEA & Python 3.11 Casting Tree Scheduler */}
          {activeTab === 'fea' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Left: C11 Structural FEA & Investment Specs */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-zinc-100 flex items-center gap-1.5">
                    <FlaskConical className="w-4 h-4 text-[#E5C158]" />
                    <span>C11 Euler-Bernoulli 30 N Pinch FEA</span>
                  </h3>
                  <span className={`font-mono-nums font-semibold ${safetyOk ? 'text-emerald-400' : 'text-amber-400'}`}>
                    SF {fea?.feaSafetyFactor?.toFixed(2) ?? '—'}
                  </span>
                </div>

                <div className="rounded-lg bg-[#0B0D10] border border-white/10 divide-y divide-white/5 font-mono-nums">
                  <div className="flex justify-between px-3.5 py-2.5">
                    <span className="text-zinc-400">Peak Shank Bending Stress</span>
                    <span className="text-zinc-100">{fea?.peakBendingStressMPa?.toFixed(2) ?? '—'} MPa</span>
                  </div>
                  <div className="flex justify-between px-3.5 py-2.5">
                    <span className="text-zinc-400">Alloy Yield Strength (σy)</span>
                    <span className="text-zinc-100">{fea?.alloyYieldStrengthMPa?.toFixed(0) ?? '—'} MPa</span>
                  </div>
                  <div className="flex justify-between px-3.5 py-2.5">
                    <span className="text-zinc-400">Structural Safety Factor</span>
                    <span className={safetyOk ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                      {fea?.feaSafetyFactor?.toFixed(3) ?? '—'}× {safetyOk ? '(Passed)' : '(Thin Shank)'}
                    </span>
                  </div>
                  <div className="flex justify-between px-3.5 py-2.5">
                    <span className="text-zinc-400">Elastic Flex Deflection (30 N)</span>
                    <span className="text-zinc-100">{fea?.shankFlexDeflectionMm?.toFixed(5) ?? '—'} mm</span>
                  </div>
                  <div className="flex justify-between px-3.5 py-2.5">
                    <span className="text-zinc-400">Recommended Sprue Feeder Ø</span>
                    <span className="text-[#E5C158]">{fea?.recommendedSprueMm?.toFixed(2) ?? '—'} mm</span>
                  </div>
                  <div className="flex justify-between px-3.5 py-2.5">
                    <span className="text-zinc-400">Pour / Vacuum Flask Temp</span>
                    <span className="text-zinc-100">
                      {fea?.metalCastTempC ?? '—'} °C / {fea?.flaskTempC ?? '—'} °C
                    </span>
                  </div>
                  <div className="flex justify-between px-3.5 py-2.5">
                    <span className="text-zinc-400">Shrinkage Porosity Risk</span>
                    <span className={(fea?.porosityRiskPct ?? 0) > 6 ? 'text-amber-400' : 'text-emerald-400'}>
                      {fea?.porosityRiskPct?.toFixed(2) ?? '—'} %
                    </span>
                  </div>
                  <div className="flex justify-between px-3.5 py-2.5">
                    <span className="text-zinc-400">16-Pt Gauss-Legendre Drift</span>
                    <span className="text-emerald-400">
                      {fea?.glQuadratureDeltaMm !== undefined ? `${fea.glQuadratureDeltaMm.toExponential(2)} mm` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between px-3.5 py-2.5">
                    <span className="text-zinc-400">BIS IS 1417 Size / Hallmark</span>
                    <span className="text-zinc-100">
                      {fea?.bisIs1417Size ? `IS ${fea.bisIs1417Size}` : `IS ${report.bisIs1417Size}`} · {fea?.hallmark || 'BIS'}
                    </span>
                  </div>
                </div>

                {/* C11 Kernel Self-Test Verification */}
                <div className="p-3 rounded-lg bg-[#14171D] border border-white/10 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-200 font-medium">
                      C11 Kahan & Gauss-Legendre Kernel Self-Test
                    </span>
                    <button
                      type="button"
                      disabled={selfTesting}
                      onClick={runSelfTest}
                      className="px-2.5 py-1 rounded bg-[#0B0D10] border border-[#D4AF37]/40 hover:border-[#D4AF37] text-[#E5C158] text-[11px] font-medium whitespace-nowrap"
                    >
                      {selfTesting ? 'Running...' : 'Run C11 Self-Test'}
                    </button>
                  </div>
                  {selfTest && (
                    <div className="space-y-1 pt-1 font-mono-nums text-[11px]">
                      <div className={selfTest.allPassed ? 'text-emerald-400 font-semibold' : 'text-amber-400'}>
                        Passed {selfTest.passed}/{selfTest.total} kernel invariants ({selfTest.elapsedMs} ms)
                      </div>
                      {selfTest.tests.map((t) => (
                        <div key={t.name} className="flex justify-between text-zinc-400">
                          <span>{t.name}</span>
                          <span className={t.passed ? 'text-emerald-400' : 'text-rose-400'}>
                            {t.measured} ({t.passed ? 'PASS' : 'FAIL'})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Python 3.11 Wax Tree Alloy Formulary & Investment Calculator */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-zinc-100">Lost-Wax Tree Batch & Investment</h3>
                  <span className="text-[11px] font-mono-nums text-zinc-400">
                    {py?.bisHuidStandard || 'BIS 916 Assay'}
                  </span>
                </div>

                <div className="p-3.5 rounded-lg bg-[#14171D] border border-white/10 space-y-3">
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-400">Wax Tree Piece Count</span>
                      <span className="font-mono-nums text-zinc-100">{treePieces} pcs (+35% sprue button)</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={60}
                      step={1}
                      value={treePieces}
                      onChange={(e) => setTreePieces(Number(e.target.value))}
                      className="w-full accent-[#D4AF37] cursor-pointer"
                    />
                  </div>

                  <label className="flex flex-col gap-1">
                    <span className="text-zinc-400">Vacuum Casting Flask</span>
                    <select
                      value={flaskId}
                      onChange={(e) => setFlaskId(e.target.value)}
                      className="px-2.5 py-1.5 rounded bg-[#0B0D10] border border-white/10 text-zinc-100 text-xs"
                    >
                      {FLASK_PRESETS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {py && (
                  <div className="rounded-lg bg-[#0B0D10] border border-white/10 divide-y divide-white/5 font-mono-nums">
                    <div className="flex justify-between px-3.5 py-2 bg-[#14171D]/60 font-semibold">
                      <span className="text-zinc-300">Total Crucible Alloy Charge</span>
                      <span className="text-[#E5C158]">
                        {py.treeAlloyChargeG.toFixed(2)} g · {py.treeAlloyChargeTola.toFixed(3)} Tola
                      </span>
                    </div>
                    {Object.entries(py.alloyBreakdown).map(([elem, info]) => (
                      <div key={elem} className="flex justify-between px-3.5 py-2">
                        <span className="text-zinc-400">
                          {elem} ({info.pct}%)
                        </span>
                        <span className="text-zinc-100">
                          {info.singlePieceG.toFixed(3)} g/pc · <strong>{info.castingTreeG.toFixed(2)} g</strong> tree
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between px-3.5 py-2">
                      <span className="text-zinc-400">Kerr/SRS Investment Powder</span>
                      <span className="text-zinc-100">{py.investmentFlask.investmentPowderGrams.toFixed(0)} g</span>
                    </div>
                    <div className="flex justify-between px-3.5 py-2">
                      <span className="text-zinc-400">Deionized Water ({py.investmentFlask.waterToPowderRatio})</span>
                      <span className="text-zinc-100">{py.investmentFlask.deionizedWaterMl.toFixed(0)} mL</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: Tolkowsky Optical Ray-Trace */}
          {activeTab === 'optics' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-zinc-100">Snell&apos;s Law 2D Meridian Optical Solver</h3>
                    <p className="text-zinc-400 mt-0.5">{GEM_SPECIES_LABELS[params.gem_species]}</p>
                  </div>
                  {optics && (
                    <button
                      type="button"
                      onClick={() => {
                        setPavAngle(optics.optimalPavilionDeg);
                        setCrownAngle(optics.optimalCrownDeg);
                      }}
                      className="px-2.5 py-1 rounded bg-[#D4AF37] text-zinc-950 font-semibold text-[11px] hover:bg-[#E5C158] whitespace-nowrap"
                    >
                      Snap Ideal ({optics.optimalPavilionDeg}° / {optics.optimalCrownDeg}°)
                    </button>
                  )}
                </div>

                {/* SVG Gemstone Optical Ray Diagram */}
                <div className="rounded-lg bg-[#0B0D10] border border-white/10 p-4 flex items-center justify-center">
                  <svg viewBox="0 0 280 220" className="w-full max-w-[300px] h-auto" role="img" aria-label="Gemstone internal reflection cross section">
                    {/* Gemstone Cut Profile */}
                    <polygon
                      points={`82,${crownTopY} 198,${crownTopY} 236,108 236,120 140,${pavDepthY} 44,120 44,108`}
                      fill="rgba(212, 175, 55, 0.08)"
                      stroke="#E5C158"
                      strokeWidth="1.5"
                    />
                    <line x1="44" y1="108" x2="236" y2="108" stroke="rgba(255,255,255,0.2)" strokeDasharray="3 3" />
                    <line x1="44" y1="120" x2="236" y2="120" stroke="rgba(255,255,255,0.2)" strokeDasharray="3 3" />

                    {/* Incident and Internal Reflection Rays */}
                    {optics?.windowingRisk ? (
                      <>
                        <polyline
                          points={`105,16 105,148 92,196`}
                          fill="none"
                          stroke="#fb7185"
                          strokeWidth="1.8"
                          strokeDasharray="4 3"
                        />
                        <polyline
                          points={`175,16 175,148 188,196`}
                          fill="none"
                          stroke="#fb7185"
                          strokeWidth="1.8"
                          strokeDasharray="4 3"
                        />
                        <text x="140" y="210" textAnchor="middle" fill="#fda4af" fontSize="10" fontFamily="monospace">
                          WINDOWING LEAKAGE (BELOW CRITICAL TIR)
                        </text>
                      </>
                    ) : (
                      <>
                        <polyline
                          points={`104,16 104,${(120 + pavDepthY) * 0.49} 176,${(120 + pavDepthY) * 0.49} 176,16`}
                          fill="none"
                          stroke="#38bdf8"
                          strokeWidth="1.8"
                        />
                        <polyline
                          points={`122,16 122,${(120 + pavDepthY) * 0.56} 158,${(120 + pavDepthY) * 0.56} 158,16`}
                          fill="none"
                          stroke="#E5C158"
                          strokeWidth="1.4"
                        />
                        <text x="140" y="210" textAnchor="middle" fill="#34d399" fontSize="10" fontFamily="monospace">
                          TOTAL INTERNAL REFLECTION RETURN
                        </text>
                      </>
                    )}
                  </svg>
                </div>
              </div>

              <div className="space-y-4">
                <div className="p-4 rounded-lg bg-[#14171D] border border-white/10 space-y-3">
                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <span className="text-zinc-400">Pavilion Angle (β)</span>
                      <span className="font-mono-nums text-zinc-100">{pavAngle.toFixed(1)}°</span>
                    </div>
                    <input
                      type="range"
                      min={36}
                      max={46}
                      step={0.1}
                      value={pavAngle}
                      onChange={(e) => setPavAngle(Number(e.target.value))}
                      className="w-full accent-[#D4AF37] cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <span className="text-zinc-400">Crown Angle (α)</span>
                      <span className="font-mono-nums text-zinc-100">{crownAngle.toFixed(1)}°</span>
                    </div>
                    <input
                      type="range"
                      min={26}
                      max={40}
                      step={0.1}
                      value={crownAngle}
                      onChange={(e) => setCrownAngle(Number(e.target.value))}
                      className="w-full accent-[#D4AF37] cursor-pointer"
                    />
                  </div>
                </div>

                {optics && (
                  <div className="rounded-lg bg-[#0B0D10] border border-white/10 divide-y divide-white/5 font-mono-nums">
                    <div className="flex justify-between px-3.5 py-2.5">
                      <span className="text-zinc-400">Light Return Efficiency</span>
                      <span className={optics.lightReturnPct >= 88 ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                        {optics.lightReturnPct.toFixed(2)}%
                      </span>
                    </div>
                    <div className="flex justify-between px-3.5 py-2.5">
                      <span className="text-zinc-400">Dispersion Fire Score</span>
                      <span className="text-[#E5C158]">{optics.fireDispersionScore} / 100</span>
                    </div>
                    <div className="flex justify-between px-3.5 py-2.5">
                      <span className="text-zinc-400">Refractive Index / Critical θc</span>
                      <span className="text-zinc-100">
                        n = {optics.ior.toFixed(3)} · {optics.criticalAngleDeg.toFixed(2)}°
                      </span>
                    </div>
                    <div className="flex justify-between px-3.5 py-2.5">
                      <span className="text-zinc-400">Indian Carat / Ratti Weight</span>
                      <span className="text-zinc-100">
                        {report.totalCaratWeight} ct · {report.stoneWeightRatti} Ratti
                      </span>
                    </div>
                    <div className="flex justify-between px-3.5 py-2.5">
                      <span className="text-zinc-400">Mohs Scratch Hardness</span>
                      <span className="text-zinc-100">{optics.mohsHardness}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: 11-Alloy Mass & Indian GST Invoice Matrix */}
          {activeTab === 'alloys' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-zinc-400">
                  Instant metallurgical comparison across all {Object.keys(METALS).length} precious alloys computed at CAD Solid Volume{' '}
                  <span className="font-mono-nums text-zinc-200">{report.volumeMm3} mm³</span>.
                </p>
              </div>
              <div className="overflow-x-auto rounded-lg border border-white/10 bg-[#0B0D10]">
                <table className="w-full text-left border-collapse font-mono-nums text-xs">
                  <thead>
                    <tr className="border-b border-white/10 bg-[#14171D] text-zinc-400 font-sans">
                      <th className="py-2.5 px-3">Alloy Standard</th>
                      <th className="py-2.5 px-3 text-right">Density</th>
                      <th className="py-2.5 px-3 text-right">Mass (g)</th>
                      <th className="py-2.5 px-3 text-right">Tola</th>
                      <th className="py-2.5 px-3 text-right">Wax (g)</th>
                      <th className="py-2.5 px-3 text-right">Shrink %</th>
                      <th className="py-2.5 px-3 text-right">Bullion ₹ INR</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {(Object.keys(METALS) as MetalCode[]).map((code) => {
                      const m = METALS[code];
                      const massG = (report.volumeMm3 * m.densityGcm3) / 1000;
                      const tola = massG / 11.6638038;
                      const waxG = massG / m.waxToMetalFactor;
                      const costInr = Math.round(massG * m.pricePerGramInr);
                      const isActive = params.metal === code;
                      return (
                        <tr
                          key={code}
                          className={isActive ? 'bg-[#D4AF37]/10 text-white' : 'hover:bg-white/[0.02] text-zinc-300'}
                        >
                          <td className="py-2 px-3 font-sans font-medium flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: m.hexColor }}
                            />
                            <span>{m.label}</span>
                          </td>
                          <td className="py-2 px-3 text-right text-zinc-400">{m.densityGcm3.toFixed(2)}</td>
                          <td className="py-2 px-3 text-right">{massG.toFixed(2)}</td>
                          <td className="py-2 px-3 text-right">{tola.toFixed(3)}</td>
                          <td className="py-2 px-3 text-right text-zinc-400">{waxG.toFixed(3)}</td>
                          <td className="py-2 px-3 text-right text-zinc-400">{m.shrinkagePct.toFixed(2)}%</td>
                          <td className="py-2 px-3 text-right text-[#E5C158]">
                            ₹{costInr.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2 px-3 text-right font-sans">
                            {isActive ? (
                              <span className="text-emerald-400 text-[11px] font-medium">Active</span>
                            ) : (
                              onSelectMetal && (
                                <button
                                  type="button"
                                  onClick={() => onSelectMetal(code)}
                                  className="text-[11px] text-[#E5C158] hover:underline"
                                >
                                  Apply Alloy
                                </button>
                              )
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Indian 3% Metal + 5% Making GST Tax Invoice Calculator */}
              <div className="p-4 rounded-lg bg-[#14171D] border border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-zinc-100">
                    Indian Retail GST Tax Invoice (3% Metal+Wastage + 5% Making)
                  </h3>
                  <span className="text-[11px] font-mono-nums text-zinc-400">
                    {py?.hallmarkNote || 'BIS IS 1417:2016'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <span className="text-zinc-400">Wastage Allowance</span>
                      <span className="font-mono-nums text-zinc-100">{wastagePct}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={20}
                      step={1}
                      value={wastagePct}
                      onChange={(e) => setWastagePct(Number(e.target.value))}
                      className="w-full accent-[#D4AF37] cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <span className="text-zinc-400">Making Charges</span>
                      <span className="font-mono-nums text-zinc-100">₹{makingPerGramInr}/g</span>
                    </div>
                    <input
                      type="range"
                      min={300}
                      max={2500}
                      step={50}
                      value={makingPerGramInr}
                      onChange={(e) => setMakingPerGramInr(Number(e.target.value))}
                      className="w-full accent-[#D4AF37] cursor-pointer"
                    />
                  </div>
                </div>
                {py?.gstInvoice && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 border-t border-white/5 font-mono-nums">
                    <div className="p-2 rounded bg-[#0B0D10] border border-white/10">
                      <div className="text-zinc-500 text-[11px]">Bullion + Wastage</div>
                      <div className="text-zinc-100 font-semibold">
                        ₹{Math.round(py.gstInvoice.metalValueInr + py.gstInvoice.wastageInr).toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[#0B0D10] border border-white/10">
                      <div className="text-zinc-500 text-[11px]">Making Charges</div>
                      <div className="text-zinc-100 font-semibold">
                        ₹{Math.round(py.gstInvoice.makingChargesInr).toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[#0B0D10] border border-white/10">
                      <div className="text-zinc-500 text-[11px]">GST @ 3% Metal</div>
                      <div className="text-zinc-100 font-semibold">
                        ₹{Math.round(py.gstInvoice.gstMetal3PctInr).toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[#0B0D10] border border-white/10">
                      <div className="text-zinc-500 text-[11px]">GST @ 5% Making</div>
                      <div className="text-zinc-100 font-semibold">
                        ₹{Math.round(py.gstInvoice.gstMaking5PctInr).toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[#0B0D10] border border-[#D4AF37]/40">
                      <div className="text-zinc-400 text-[11px]">GST Metal+Making Total</div>
                      <div className="text-[#E5C158] font-semibold">
                        ₹{Math.round(py.gstInvoice.grandTotalInr).toLocaleString('en-IN')}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: Raman Spectral Check */}
          {activeTab === 'raman' && (
            <div className="space-y-4">
              <p className="text-zinc-400 leading-relaxed">
                Upload a Raman spectrometer CSV file (wavenumber cm⁻¹ column) or verify calibrated Navratna & diamond spectra (Heera, Manikya, Neelam, Panna, SiC) before stone setting.
              </p>

              <label className="flex items-center justify-center gap-2 px-4 py-3 border border-dashed border-white/20 rounded-lg bg-[#0B0D10] hover:border-[#D4AF37]/60 cursor-pointer text-zinc-200">
                <Upload className="w-4 h-4 text-[#E5C158]" />
                <span>Upload Raman CSV Spectrum</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    file.text().then(analyzeCsv);
                  }}
                />
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-zinc-500 mr-1">Reference spectra:</span>
                {SAMPLE_CURVES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => analyzeCsv(item.csv)}
                    className="px-2.5 py-1 rounded bg-[#14171D] border border-white/10 text-zinc-300 hover:text-white hover:border-[#D4AF37]/50"
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {spectralLoading && <div className="text-zinc-400">Analyzing Raman peaks...</div>}

              {spectralResult && (
                <div className="p-4 rounded-lg bg-[#0B0D10] border border-white/10 flex flex-col gap-2 font-mono-nums">
                  <div className="text-zinc-100 font-semibold text-sm">{spectralResult.identified}</div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Classification</span>
                    <span className="text-[#E5C158]">{spectralResult.stoneOrigin}</span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Authenticity Score</span>
                    <span className="text-emerald-400">
                      {Math.round(spectralResult.authenticityScore * 100)}%
                    </span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Peaks Parsed ({spectralResult.peakCount})</span>
                    <span className="text-zinc-200">
                      {spectralResult.peaksSample.join(' · ')} cm⁻¹
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
