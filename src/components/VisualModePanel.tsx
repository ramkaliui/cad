import { useState } from 'react';
import { Mic, MicOff, Volume2, Undo2 } from 'lucide-react';
import {
  BandProfile,
  JewelryParams,
  METALS,
  MetalCode,
  SETTING_LABELS,
  SettingType,
  STONE_CUTS,
  StoneCut,
} from '../data/jewelryRegistry';
import { parseLocalVoiceCommand, speakPrompt } from '../engine/voiceGrammar';

interface VisualModePanelProps {
  params: JewelryParams;
  onChange: (patch: Partial<JewelryParams>) => void;
  onUndo: () => void;
  canUndo: boolean;
}

function MetalSwatchSvg({ hex }: { hex: string }) {
  return (
    <svg viewBox="0 0 40 40" className="w-9 h-9 shrink-0">
      <defs>
        <linearGradient id={`grad-${hex.slice(1)}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
          <stop offset="45%" stopColor={hex} />
          <stop offset="100%" stopColor="#18181b" stopOpacity="0.65" />
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="15" fill={`url(#grad-${hex.slice(1)})`} stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" />
    </svg>
  );
}

function CutShapeSvg({ cut }: { cut: StoneCut }) {
  const shapes: Record<StoneCut, string> = {
    round_brilliant: 'M20,5 A15,15 0 1,0 20,35 A15,15 0 1,0 20,5 Z',
    oval: 'M20,4 C28,4 32,11 32,20 C32,29 28,36 20,36 C12,36 8,29 8,20 C8,11 12,4 20,4 Z',
    emerald: 'M12,6 L28,6 L32,10 L32,30 L28,34 L12,34 L8,30 L8,10 Z',
    pear: 'M20,4 C24,14 31,19 31,26 A11,11 0 1,1 9,26 C9,19 16,14 20,4 Z',
    princess: 'M7,7 L33,7 L33,33 L7,33 Z',
    cushion: 'M9,9 Q20,5 31,9 Q35,20 31,31 Q20,35 9,31 Q5,20 9,9 Z',
    marquise: 'M20,3 C27,12 27,28 20,37 C13,28 13,12 20,3 Z',
    radiant: 'M11,6 L29,6 L33,10 L33,30 L29,34 L11,34 L7,30 L7,10 Z',
    asscher: 'M11,7 L29,7 L33,11 L33,29 L29,33 L11,33 L7,29 L7,11 Z',
    heart: 'M20,34 L8,21 A7,7 0 0,1 20,12 A7,7 0 0,1 32,21 Z',
    baguette: 'M13,5 L27,5 L27,35 L13,35 Z',
    trillion: 'M20,6 L34,32 L6,32 Z',
  };
  return (
    <svg viewBox="0 0 40 40" className="w-8 h-8 shrink-0 text-sky-200">
      <path d={shapes[cut]} fill="rgba(186,230,253,0.16)" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function VisualModePanel({
  params,
  onChange,
  onUndo,
  canUndo,
}: VisualModePanelProps) {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [voiceFeedback, setVoiceFeedback] = useState('');
  const [manualCommand, setManualCommand] = useState('');

  const handleVoiceText = async (text: string) => {
    if (!text.trim()) return;
    setTranscript(text);

    if (text.toLowerCase().includes('undo')) {
      onUndo();
      const msg = 'Undid last change.';
      setVoiceFeedback(msg);
      speakPrompt(msg);
      return;
    }

    const local = parseLocalVoiceCommand(text, params);
    if (local.matched) {
      onChange(local.patch);
      setVoiceFeedback(local.spokenFeedback);
      speakPrompt(local.spokenFeedback);
      return;
    }

    // Optional server-side natural language parser
    try {
      const res = await fetch('/api/voice-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript: text, currentType: params.jewelry_type }),
      });
      if (res.ok) {
        const data = await res.json();
        const updates = data.updates || {};
        const nextPatch: Partial<JewelryParams> = {};
        if (updates.metal) nextPatch.metal = updates.metal;
        if (updates.stone_cut) nextPatch.stone_cut = updates.stone_cut;
        if (updates.setting_type) nextPatch.setting_type = updates.setting_type;
        if (updates.jewelry_type) nextPatch.jewelry_type = updates.jewelry_type;
        if (updates.subtype) nextPatch.subtype = updates.subtype;
        if (updates.band_profile) nextPatch.band_profile = updates.band_profile;
        if (updates.indian_ring_size) nextPatch.indian_ring_size = updates.indian_ring_size;
        if (updates.indian_bangle_size) nextPatch.indian_bangle_size = updates.indian_bangle_size;
        if (typeof updates.milgrain_beading === 'boolean') nextPatch.milgrain_beading = updates.milgrain_beading;
        if (typeof updates.gallery_rail === 'boolean') nextPatch.gallery_rail = updates.gallery_rail;
        if (updates.prong_count) nextPatch.prong_count = Math.max(3, Math.min(8, Number(updates.prong_count)));
        if (updates.opening_type) nextPatch.opening_type = updates.opening_type;
        if (updates.backing_type) nextPatch.backing_type = updates.backing_type;
        if (updates.stone_carat_delta) {
          nextPatch.stone_carat = Math.max(0.1, Number((params.stone_carat + updates.stone_carat_delta).toFixed(2)));
        }
        if (updates.band_width_delta) {
          nextPatch.band_width_mm = Math.max(1.0, Number((params.band_width_mm + updates.band_width_delta).toFixed(1)));
        }
        if (updates.wall_thickness_delta) {
          nextPatch.wall_thickness_mm = Math.max(0.8, Number((params.wall_thickness_mm + updates.wall_thickness_delta).toFixed(1)));
        }
        onChange(nextPatch);
        const msg = data.spokenConfirmation || 'Design updated.';
        setVoiceFeedback(msg);
        speakPrompt(msg);
        return;
      }
    } catch {
      // Offline fallback message
    }
    setVoiceFeedback('Try: "22K 916", "jhumka", "add a halo", "comfort fit", or "bigger stone".');
  };

  const toggleMic = () => {
    interface BrowserSpeechRec {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((e: { results: { [k: number]: { [k: number]: { transcript?: string } } } }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
    }
    type SpeechRecCtor = new () => BrowserSpeechRec;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecCtor;
      webkitSpeechRecognition?: SpeechRecCtor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceFeedback('Browser voice recognition unavailable. Type a spoken command below.');
      return;
    }

    if (listening) {
      setListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setListening(true);
    setVoiceFeedback('Listening for jewelry command...');
    rec.onresult = (event) => {
      const spoken = event.results[0]?.[0]?.transcript || '';
      setListening(false);
      handleVoiceText(spoken);
    };
    rec.onerror = () => {
      setListening(false);
      setVoiceFeedback('Microphone inactive. Use quick command buttons or text bar.');
    };
    rec.onend = () => setListening(false);
    rec.start();
  };

  const quickVoicePhrases = [
    '22K 916',
    'Jhumka',
    'Comfort fit',
    'Add a halo',
    'Thicker band',
    'Bigger stone',
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Voice & Read-Aloud Controller */}
      <div className="p-3.5 rounded-lg bg-[#14171D] border border-white/10 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-zinc-200">Voice & Read-Aloud Guide</span>
          <button
            type="button"
            onClick={() =>
              speakPrompt(
                `Designing a ${params.jewelry_type.replace('_', ' ')} in ${METALS[params.metal].label}. Tap any picture card below to customize.`
              )
            }
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-200 bg-[#0B0D10] border border-white/10 rounded-md hover:border-[#D4AF37]/50 transition-colors whitespace-nowrap shrink-0"
          >
            <Volume2 className="w-3.5 h-3.5 text-[#E5C158]" />
            <span>Read Aloud</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleMic}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-md text-xs font-semibold transition-colors min-h-[42px] whitespace-nowrap ${
              listening
                ? 'bg-rose-600 text-white'
                : 'bg-[#D4AF37] text-zinc-950 hover:bg-[#E5C158]'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{listening ? 'Stop Listening' : 'Speak Command'}</span>
          </button>

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md text-xs font-medium bg-[#0B0D10] border border-white/10 text-zinc-200 hover:text-white disabled:opacity-40 min-h-[42px] whitespace-nowrap shrink-0"
          >
            <Undo2 className="w-4 h-4" />
            <span>Undo</span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleVoiceText(manualCommand);
            setManualCommand('');
          }}
          className="flex gap-1.5"
        >
          <input
            type="text"
            value={manualCommand}
            onChange={(e) => setManualCommand(e.target.value)}
            placeholder='Try "add a halo" or "white gold"...'
            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#0B0D10] border border-white/10 rounded-md text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#D4AF37]"
          />
          <button
            type="submit"
            className="px-3 py-1.5 text-xs font-medium bg-zinc-800 text-zinc-100 rounded-md hover:bg-zinc-700 whitespace-nowrap shrink-0"
          >
            Apply
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {quickVoicePhrases.map((phrase) => (
            <button
              key={phrase}
              type="button"
              onClick={() => handleVoiceText(phrase)}
              className="px-2.5 py-1 text-[11px] font-medium bg-[#0B0D10] border border-white/10 text-zinc-300 rounded hover:border-[#D4AF37]/50 hover:text-white transition-colors whitespace-nowrap"
            >
              “{phrase}”
            </button>
          ))}
        </div>

        {(transcript || voiceFeedback) && (
          <div className="text-xs text-zinc-400 border-t border-white/5 pt-2">
            {transcript && <div className="text-zinc-300">Heard: “{transcript}”</div>}
            {voiceFeedback && <div className="text-[#E5C158] mt-0.5">{voiceFeedback}</div>}
          </div>
        )}
      </div>

      {/* Visual Metal Cards */}
      <div>
        <div className="text-xs font-semibold text-zinc-300 mb-2">1. Tap Precious Metal</div>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(METALS) as MetalCode[]).map((code) => {
            const m = METALS[code];
            const active = params.metal === code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => {
                  onChange({ metal: code });
                  speakPrompt(`${m.label} selected.`);
                }}
                className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-left transition-colors min-h-[52px] ${
                  active
                    ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-white'
                    : 'bg-[#14171D] border-white/10 text-zinc-300 hover:border-white/25'
                }`}
              >
                <MetalSwatchSvg hex={m.hexColor} />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{m.shortLabel}</div>
                  <div className="text-[11px] text-zinc-400 truncate">{m.label.replace(m.shortLabel, '').trim()}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Visual Stone Cut Cards */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-zinc-300">2. Tap Gemstone Cut</span>
          <button
            type="button"
            onClick={() => onChange({ stone_present: !params.stone_present })}
            className="text-xs text-[#E5C158] hover:underline"
          >
            {params.stone_present ? 'Hide Gem' : 'Add Gem'}
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(STONE_CUTS) as StoneCut[]).map((cutId) => {
            const cut = STONE_CUTS[cutId];
            const active = params.stone_present && params.stone_cut === cutId;
            return (
              <button
                key={cutId}
                type="button"
                onClick={() => {
                  onChange({ stone_present: true, stone_cut: cutId });
                  speakPrompt(`${cut.label} cut selected.`);
                }}
                className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-lg border transition-colors min-h-[70px] ${
                  active
                    ? 'bg-sky-500/15 border-sky-400 text-white'
                    : 'bg-[#14171D] border-white/10 text-zinc-300 hover:border-white/25'
                }`}
              >
                <CutShapeSvg cut={cutId} />
                <span className="text-[11px] font-medium truncate max-w-full">
                  {cut.label.split(' ')[0]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Visual Setting Cards */}
      <div>
        <div className="text-xs font-semibold text-zinc-300 mb-2">3. Tap Setting Style</div>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(SETTING_LABELS) as SettingType[]).map((sKey) => {
            const active = params.stone_present && params.setting_type === sKey;
            return (
              <button
                key={sKey}
                type="button"
                onClick={() => {
                  onChange({ stone_present: true, setting_type: sKey });
                  speakPrompt(`${SETTING_LABELS[sKey]} selected.`);
                }}
                className={`p-2.5 rounded-lg border text-left text-xs font-medium transition-colors min-h-[44px] ${
                  active
                    ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-white'
                    : 'bg-[#14171D] border-white/10 text-zinc-300 hover:border-white/25'
                }`}
              >
                {SETTING_LABELS[sKey]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tactile Size Steppers (Accessible Low-Literacy Adjusters) */}
      <div>
        <div className="text-xs font-semibold text-zinc-300 mb-2">4. Adjust Proportions</div>
        <div className="grid grid-cols-2 gap-2">
          <div className="p-2.5 rounded-lg bg-[#14171D] border border-white/10 flex flex-col gap-2">
            <span className="text-[11px] text-zinc-400 text-center">Gem Size ({params.stone_carat} ct)</span>
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => {
                  const next = Math.max(0.2, Number((params.stone_carat - 0.25).toFixed(2)));
                  onChange({ stone_present: true, stone_carat: next });
                  speakPrompt(`Smaller stone, ${next} carat.`);
                }}
                className="flex-1 py-1.5 rounded bg-[#0B0D10] border border-white/10 text-sm font-semibold hover:border-white/30"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = Math.min(6, Number((params.stone_carat + 0.25).toFixed(2)));
                  onChange({ stone_present: true, stone_carat: next });
                  speakPrompt(`Larger stone, ${next} carat.`);
                }}
                className="flex-1 py-1.5 rounded bg-[#0B0D10] border border-white/10 text-sm font-semibold hover:border-white/30"
              >
                +
              </button>
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-[#14171D] border border-white/10 flex flex-col gap-2">
            <span className="text-[11px] text-zinc-400 text-center">Wall ({params.wall_thickness_mm} mm)</span>
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => {
                  const next = Math.max(0.5, Number((params.wall_thickness_mm - 0.2).toFixed(1)));
                  onChange({ wall_thickness_mm: next });
                  speakPrompt(`Thinner wall, ${next} millimeters.`);
                }}
                className="flex-1 py-1.5 rounded bg-[#0B0D10] border border-white/10 text-sm font-semibold hover:border-white/30"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = Math.min(4.5, Number((params.wall_thickness_mm + 0.2).toFixed(1)));
                  onChange({ wall_thickness_mm: next });
                  speakPrompt(`Thicker wall, ${next} millimeters.`);
                }}
                className="flex-1 py-1.5 rounded bg-[#0B0D10] border border-white/10 text-sm font-semibold hover:border-white/30"
              >
                +
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Shank Profile & Heritage Craftsmanship */}
      <div>
        <div className="text-xs font-semibold text-zinc-300 mb-2">5. Shank Profile & Detailing</div>
        <div className="grid grid-cols-3 gap-1.5 mb-2">
          {(['court', 'comfort-fit', 'knife-edge', 'flat', 'D-shape'] as BandProfile[]).map((prof) => (
            <button
              key={prof}
              type="button"
              onClick={() => {
                onChange({ band_profile: prof });
                speakPrompt(`${prof.replace('-', ' ')} profile selected.`);
              }}
              className={`py-2 px-2 rounded-md border text-[11px] font-medium capitalize transition-colors ${
                params.band_profile === prof
                  ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-white'
                  : 'bg-[#14171D] border-white/10 text-zinc-300 hover:border-white/25'
              }`}
            >
              {prof.replace('-', ' ')}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onChange({ milgrain_beading: !params.milgrain_beading })}
            className={`p-2 rounded-lg border text-xs font-medium transition-colors ${
              params.milgrain_beading
                ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-white'
                : 'bg-[#14171D] border-white/10 text-zinc-300'
            }`}
          >
            {params.milgrain_beading ? 'Milgrain: ON' : 'Milgrain: OFF'}
          </button>
          <button
            type="button"
            onClick={() => onChange({ gallery_rail: !params.gallery_rail })}
            className={`p-2 rounded-lg border text-xs font-medium transition-colors ${
              params.gallery_rail
                ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-white'
                : 'bg-[#14171D] border-white/10 text-zinc-300'
            }`}
          >
            {params.gallery_rail ? 'Gallery Rail: ON' : 'Gallery Rail: OFF'}
          </button>
        </div>
      </div>
    </div>
  );
}
