import { useState } from 'react';
import { Activity, Upload, X } from 'lucide-react';

interface SpectralModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface SpectralResult {
  peakCount: number;
  peaksSample: number[];
  identified: string;
  stoneOrigin: string;
  authenticityScore: number;
}

const SAMPLE_CURVES: { id: string; label: string; csv: string }[] = [
  { id: 'diamond', label: 'Diamond (Heera)', csv: 'wavenumber,intensity\n1332.4,9850\n1333.1,8420\n2450.0,610' },
  { id: 'ruby', label: 'Ruby (Manikya)', csv: 'wavenumber,intensity\n418.2,7640\n645.1,4200\n1440.0,6940' },
  { id: 'sapphire', label: 'Sapphire (Neelam)', csv: 'wavenumber,intensity\n418.0,8100\n576.0,2100\n750.3,1890' },
  { id: 'emerald', label: 'Emerald (Panna)', csv: 'wavenumber,intensity\n1070.4,8940\n685.2,5200\n398.1,3100' },
  { id: 'moissanite', label: 'Moissanite SiC', csv: 'wavenumber,intensity\n788.6,9120\n967.2,3400\n1331.0,420' },
];

export function SpectralModal({ isOpen, onClose }: SpectralModalProps) {
  const [result, setResult] = useState<SpectralResult | null>(null);
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const analyzeCsv = async (csvText: string) => {
    setLoading(true);
    try {
      const res = await fetch('/api/spectral-analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText }),
      });
      if (res.ok) {
        setResult(await res.json());
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-lg bg-[#11141A] border border-white/10 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#E5C158]" />
            <h2 className="text-lg font-semibold text-white">Raman Spectral Authenticity Check</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white"
            aria-label="Close spectral check"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 flex flex-col gap-4 text-xs">
          <p className="text-zinc-400 leading-relaxed">
            Upload a Raman spectrometer CSV file (wavenumber cm⁻¹ column) or test calibrated Navratna & diamond spectra (Heera, Manikya, Neelam, Panna, SiC) before setting.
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

          {loading && <div className="text-zinc-400">Analyzing Raman peaks...</div>}

          {result && (
            <div className="p-4 rounded-lg bg-[#0B0D10] border border-white/10 flex flex-col gap-2 font-mono-nums">
              <div className="text-zinc-100 font-semibold text-sm">{result.identified}</div>
              <div className="flex justify-between text-zinc-400">
                <span>Classification</span>
                <span className="text-[#E5C158]">{result.stoneOrigin}</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Authenticity Score</span>
                <span className="text-emerald-400">{Math.round(result.authenticityScore * 100)}%</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Peaks Parsed ({result.peakCount})</span>
                <span className="text-zinc-200">{result.peaksSample.join(' · ')} cm⁻¹</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
