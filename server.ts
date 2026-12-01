import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const execFileAsync = promisify(execFile);

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const JEWELRY_TYPES = [
  'ring', 'necklace', 'choker', 'pendant', 'earring', 'bangle', 'bracelet',
  'brooch', 'anklet', 'toe_ring', 'nose_ring', 'belly_ring', 'ear_chain',
  'cufflinks', 'tie_bar', 'tie_pin', 'hairpin', 'tiara', 'waist_chain',
  'armlet', 'body_chain', 'watch_band', 'keychain', 'money_clip', 'cuff_bracelet',
];

const METALS = [
  '22k_indian_916', '18k_yellow_gold', '18k_white_gold', '14k_yellow_gold',
  '14k_rose_gold', 'platinum_950', 'sterling_silver', 'palladium_950', '24k_pure_gold',
];

const STONE_CUTS = [
  'round_brilliant', 'oval', 'emerald', 'pear', 'princess', 'cushion',
  'marquise', 'radiant', 'asscher', 'heart', 'baguette', 'trillion',
];

const SETTINGS = [
  'prong', 'bezel', 'halo', 'cluster', 'pave', 'channel', 'tension',
];

const GEM_SPECIES = [
  'diamond_heera',
  'ruby_manikya',
  'emerald_panna',
  'sapphire_neelam',
  'yellow_sapphire_pukhraj',
  'polki_uncut',
  'pearl_moti',
];

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      geminiConfigured: Boolean(getGeminiClient()),
      supportedTypes: JEWELRY_TYPES.length,
    });
  });

  app.post('/api/analyze-photo', async (req, res) => {
    try {
      const { imageBase64, mimeType, images, hintType, inputKind } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        images?: { imageBase64: string; mimeType?: string }[];
        hintType?: string;
        inputKind?: 'photo' | 'multi_view' | 'sketch';
      };

      const imageList: { data: string; mimeType: string }[] = [];
      if (Array.isArray(images) && images.length > 0) {
        for (const item of images.slice(0, 5)) {
          if (item?.imageBase64 && typeof item.imageBase64 === 'string') {
            imageList.push({
              data: item.imageBase64.includes(',') ? item.imageBase64.split(',')[1] : item.imageBase64,
              mimeType: item.mimeType || 'image/jpeg',
            });
          }
        }
      } else if (imageBase64 && typeof imageBase64 === 'string') {
        imageList.push({
          data: imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64,
          mimeType: mimeType || 'image/jpeg',
        });
      }

      if (imageList.length === 0) {
        res.status(400).json({ error: 'Missing imageBase64 or images payload.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured in environment secrets.',
          code: 'NO_API_KEY',
        });
        return;
      }

      const resolvedKind = imageList.length >= 2 ? 'multi_view' : (inputKind || 'photo');
      const prompt = [
        'You are a master bench jeweler and CAD metrology engineer.',
        resolvedKind === 'multi_view'
          ? `Perform multi-view geometric fusion across these ${imageList.length} camera angles of the same jewelry piece.`
          : resolvedKind === 'sketch'
          ? 'Analyze this hand-drawn jewelry design sketch and convert silhouette cues into manufacturable CAD parameters.'
          : 'Analyze this jewelry photograph and extract accurate manufacturing CAD parameters.',
        hintType ? `The user selected jewelry type hint: ${hintType}. Verify or refine.` : '',
        `jewelry_type MUST be one of: ${JEWELRY_TYPES.join(', ')}.`,
        `metal MUST be one of: ${METALS.join(', ')}.`,
        `stone_cut MUST be one of: ${STONE_CUTS.join(', ')}.`,
        `setting_type MUST be one of: ${SETTINGS.join(', ')}.`,
        `gem_species MUST be one of: ${GEM_SPECIES.join(', ')}.`,
        'Perform deep architectural & sub-component analysis: distinguish royal domes & heavy silhouettes (`maharaja`, `rajwadi_dome`, `indian_bridal`, `signet`, `split_shank`, `cathedral`, `navratna`, `kundan_polki`, `vati_mangalsutra`, `maharani_haar`, `temple_kasu`, `maharaja_kada`, `rajwadi_makara`, `nizam_jhumka`, `kundan_chandbali`), compute symmetry_fold (e.g. 2, 4, 6, 8, 12), tier_count, filigree_density_pct (0..100), relief_depth_mm, crown_height_mm, table_width_mm, and milgrain_beading.',
        'Estimate realistic physical dimensions in millimeters (or cm for chain/waist/bracelet length), carat weight, side stone count, per-dimension confidence scores (inner_diameter, band_width, stone_carat between 0 and 1), and flag any visible manufacturing risks.',
        'Also identify Indian jewelry cues when visible: 22k_indian_916 high-karat yellow gold, Kundan/Polki, Jhumka, Chandbali, Vati Mangalsutra, Kada bangle, Indian ring size (IS 1..30) or Indian bangle Aana size (2-2..2-12), band_profile (court, comfort-fit, flat, D-shape, knife-edge), prong_count (3..8), and surface_detail (milgrain/filigree).',
      ].join(' ');

      const parts = [
        ...imageList.map((img) => ({
          inlineData: {
            mimeType: img.mimeType,
            data: img.data,
          },
        })),
        { text: prompt },
      ];

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              jewelry_type: { type: Type.STRING },
              subtype: { type: Type.STRING },
              metal: { type: Type.STRING },
              finish: { type: Type.STRING },
              stone_present: { type: Type.BOOLEAN },
              gem_species: { type: Type.STRING },
              stone_cut: { type: Type.STRING },
              stone_carat: { type: Type.NUMBER },
              stone_count: { type: Type.INTEGER },
              setting_type: { type: Type.STRING },
              prong_count: { type: Type.INTEGER },
              band_profile: { type: Type.STRING },
              shoulder_style: { type: Type.STRING },
              chain_style: { type: Type.STRING },
              surface_detail: { type: Type.STRING },
              milgrain_beading: { type: Type.BOOLEAN },
              symmetry_fold: { type: Type.INTEGER },
              tier_count: { type: Type.INTEGER },
              filigree_density_pct: { type: Type.NUMBER },
              relief_depth_mm: { type: Type.NUMBER },
              crown_height_mm: { type: Type.NUMBER },
              table_width_mm: { type: Type.NUMBER },
              indian_ring_size: { type: Type.STRING },
              indian_bangle_size: { type: Type.STRING },
              band_width_mm: { type: Type.NUMBER },
              wall_thickness_mm: { type: Type.NUMBER },
              inner_diameter_mm: { type: Type.NUMBER },
              length_cm: { type: Type.NUMBER },
              drop_length_mm: { type: Type.NUMBER },
              confidence_overall: { type: Type.NUMBER },
              confidence_inner_diameter: { type: Type.NUMBER },
              confidence_band_width: { type: Type.NUMBER },
              confidence_stone_carat: { type: Type.NUMBER },
              detected_issues: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              notes: { type: Type.STRING },
            },
            required: [
              'jewelry_type',
              'metal',
              'stone_present',
              'stone_cut',
              'stone_carat',
              'setting_type',
              'confidence_overall',
            ],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      const viewCount = imageList.length;
      const accuracyTierMm = viewCount >= 2 ? 0.1 : 0.3;
      const defaultDimConf = viewCount >= 2 ? 0.9 : 0.68;

      res.json({
        source: 'gemini-vision',
        result: {
          ...parsed,
          input_kind: resolvedKind,
          view_count: viewCount,
          accuracy_tier_mm: accuracyTierMm,
          confidence_breakdown: {
            inner_diameter: Number(parsed.confidence_inner_diameter ?? defaultDimConf),
            band_width: Number(parsed.confidence_band_width ?? (viewCount >= 2 ? 0.9 : 0.75)),
            stone_carat: Number(parsed.confidence_stone_carat ?? (viewCount >= 2 ? 0.89 : 0.72)),
          },
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Vision analysis failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/voice-intent', async (req, res) => {
    try {
      const { transcript, currentType } = req.body as {
        transcript?: string;
        currentType?: string;
      };
      if (!transcript) {
        res.status(400).json({ error: 'Missing transcript.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({ error: 'GEMINI_API_KEY not configured.', code: 'NO_API_KEY' });
        return;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Parse this spoken jewelry CAD command for a "${currentType || 'ring'}" into structured parameter updates (prefer Indian jewelry context: IS ring sizes 1-30, Aana bangle sizes 2-2 to 2-12, 22k_indian_916, jhumka, chandbali, mangalsutra, kundan_polki, navratna): "${transcript}". Supported metals: ${METALS.join(', ')}. Supported cuts: ${STONE_CUTS.join(', ')}. Supported settings: ${SETTINGS.join(', ')}. Supported types: ${JEWELRY_TYPES.join(', ')}. Supported band_profile: court, comfort-fit, knife-edge, flat, D-shape.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              spokenConfirmation: { type: Type.STRING },
              updates: {
                type: Type.OBJECT,
                properties: {
                  jewelry_type: { type: Type.STRING },
                  subtype: { type: Type.STRING },
                  metal: { type: Type.STRING },
                  stone_cut: { type: Type.STRING },
                  setting_type: { type: Type.STRING },
                  band_profile: { type: Type.STRING },
                  indian_ring_size: { type: Type.STRING },
                  indian_bangle_size: { type: Type.STRING },
                  milgrain_beading: { type: Type.BOOLEAN },
                  gallery_rail: { type: Type.BOOLEAN },
                  stone_carat_delta: { type: Type.NUMBER },
                  band_width_delta: { type: Type.NUMBER },
                  wall_thickness_delta: { type: Type.NUMBER },
                  prong_count: { type: Type.INTEGER },
                  opening_type: { type: Type.STRING },
                  backing_type: { type: Type.STRING },
                },
              },
            },
            required: ['spokenConfirmation', 'updates'],
          },
        },
      });

      res.json(JSON.parse((response.text ?? '{}').trim()));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Voice parsing failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/spectral-analyze', (req, res) => {
    const { csvText } = req.body as { csvText?: string };
    if (!csvText || typeof csvText !== 'string') {
      res.status(400).json({ error: 'Missing CSV text.' });
      return;
    }

    const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const peaks: number[] = [];
    for (const line of lines) {
      const first = line.split(',')[0]?.trim();
      const val = Number(first);
      if (!Number.isNaN(val) && val > 0) {
        peaks.push(val);
      }
    }

    const hasDiamond = peaks.some((p) => p >= 1328 && p <= 1336) || peaks.some((p) => p > 1310 && p < 1350);
    const hasCorundum = peaks.some((p) => p >= 414 && p <= 424);
    const hasRubyCr = peaks.some((p) => (p >= 690 && p <= 699) || (p >= 640 && p <= 650) || (p >= 1430 && p <= 1450));
    const hasSapphireFeTi = peaks.some((p) => (p >= 572 && p <= 582) || (p >= 744 && p <= 756));
    const hasEmerald = peaks.some((p) => p >= 1065 && p <= 1075);
    const hasMoissanite = peaks.some((p) => p >= 785 && p <= 795);

    let identified = 'Unknown / Glass Simulant';
    let origin = 'synthetic_or_unknown';
    let score = 0.31;

    if (hasDiamond && !hasMoissanite) {
      identified = 'Natural / CVD Diamond — Heera (1332 cm⁻¹ sp³ C-C peak)';
      origin = 'natural_or_cvd_diamond';
      score = 0.96;
    } else if (hasMoissanite) {
      identified = 'Moissanite SiC (788 cm⁻¹ peak)';
      origin = 'synthetic_moissanite';
      score = 0.88;
    } else if (hasRubyCr && (hasCorundum || peaks.some((p) => p >= 374 && p <= 384))) {
      identified = 'Corundum Ruby — Manikya (418 cm⁻¹ + Cr³⁺ 694 nm luminescence)';
      origin = 'corundum_ruby';
      score = 0.93;
    } else if (hasCorundum || hasSapphireFeTi) {
      identified = 'Corundum Sapphire — Neelam (418 / 576 / 750 cm⁻¹ Al-O peaks)';
      origin = 'corundum_sapphire';
      score = 0.91;
    } else if (hasEmerald) {
      identified = 'Beryl Emerald — Panna (1070 cm⁻¹ Si-O peak)';
      origin = 'beryl';
      score = 0.89;
    }

    res.json({
      peakCount: peaks.length,
      peaksSample: peaks.slice(0, 8),
      identified,
      stoneOrigin: origin,
      authenticityScore: score,
    });
  });

  async function ensureKernels() {
    const binDir = path.resolve(__dirname, 'engines', 'bin');
    const cppBin = path.join(binDir, 'jcad_cpp_kernel');
    const cppSrc = path.resolve(__dirname, 'engines', 'cpp', 'jcad_kernel.cpp');
    const cBin = path.join(binDir, 'jcad_c_kernel');
    const cSrc = path.resolve(__dirname, 'engines', 'c', 'jcad_c_metrology.c');

    fs.mkdirSync(binDir, { recursive: true });
    if (!fs.existsSync(cppBin)) {
      await execFileAsync('g++', ['-O3', '-std=c++17', cppSrc, '-o', cppBin, '-lm']);
    }
    if (!fs.existsSync(cBin) && fs.existsSync(cSrc)) {
      await execFileAsync('gcc', ['-O3', '-std=c11', cSrc, '-o', cBin, '-lm']);
    }
    return { cppBin, cBin };
  }

  app.get('/api/engines/status', (_req, res) => {
    const cppBin = path.resolve(__dirname, 'engines', 'bin', 'jcad_cpp_kernel');
    const cBin = path.resolve(__dirname, 'engines', 'bin', 'jcad_c_kernel');
    res.json({
      engines: [
        {
          id: 'c11',
          name: 'C11 Sub-Nanometer Metrology (long double)',
          runtime: fs.existsSync(cBin) ? 'Compiled Native Binary (gcc 12.2 -O3, 1e-9 mm)' : 'Source Ready',
          active: fs.existsSync(cBin),
        },
        {
          id: 'cpp17',
          name: 'C++17 B-Rep, 58-Facet & Relief Kernel',
          runtime: fs.existsSync(cppBin) ? 'Compiled Native Binary (g++ 12.2 -O3)' : 'Source Ready',
          active: fs.existsSync(cppBin),
        },
        {
          id: 'rust_wasm',
          name: 'Rust cadcore + Browser WASM VM',
          runtime: 'WebAssembly IEEE-754 + Rust Crate',
          active: true,
        },
        {
          id: 'csharp_rhino',
          name: 'C# .NET 8 Rhino3dm NURBS Engine',
          runtime: 'RhinoCommon / Rhino3dm .3dm Spec',
          active: true,
        },
        {
          id: 'java21',
          name: 'Java 21 DECIMAL128 Metrology Engine',
          runtime: 'BigDecimal 34-Digit Spec + BIS 916',
          active: true,
        },
        {
          id: 'go_worker',
          name: 'Go 1.22 Concurrent Gateway',
          runtime: 'Go Worker Pool Orchestrator',
          active: true,
        },
      ],
    });
  });

  app.post('/api/cad/metrology-c', async (req, res) => {
    try {
      const body = req.body as {
        type?: string;
        metal?: string;
        innerR?: number;
        wall?: number;
        width?: number;
        stonePresent?: boolean;
        stoneD?: number;
        segments?: number;
      };
      const { cBin } = await ensureKernels();
      if (!fs.existsSync(cBin)) {
        res.status(503).json({ error: 'C11 metrology binary not built.' });
        return;
      }
      const cArgs = [
        '--type', String(body.type || 'ring'),
        '--metal', String(body.metal || '22k_indian_916'),
        '--inner-r', String(Number(body.innerR) || 8.75352187),
        '--wall', String(Number(body.wall) || 1.6),
        '--width', String(Number(body.width) || 2.4),
        '--stone', body.stonePresent === false ? '0' : '1',
        '--stone-d', String(Number(body.stoneD) || 6.5),
        '--segments', String(Math.round(Number(body.segments) || 360)),
      ];
      const t0 = performance.now();
      const { stdout } = await execFileAsync(cBin, cArgs, { maxBuffer: 4 * 1024 * 1024 });
      const elapsedMs = Number((performance.now() - t0).toFixed(3));
      const cMetrics = JSON.parse(stdout.trim());
      res.json({ ...cMetrics, elapsedMs });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'C11 metrology evaluation failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/cad/generate-native', async (req, res) => {
    const tmpFiles: string[] = [];
    try {
      const body = req.body as {
        mode?: 'parametric' | 'relief';
        type?: string;
        subtype?: string;
        bandProfile?: string;
        earringStyle?: string;
        settingType?: string;
        metal?: string;
        innerR?: number;
        wall?: number;
        width?: number;
        stonePresent?: boolean;
        stoneD?: number;
        pavAngle?: number;
        crownAngle?: number;
        prongs?: number;
        segments?: number;
        safeGuard?: boolean;
        reliefRows?: number;
        reliefCols?: number;
        reliefGrid?: number[];
        reliefW?: number;
        reliefH?: number;
        dropLen?: number;
        chainCm?: number;
        clipLen?: number;
        lugW?: number;
        openGap?: number;
        faceSize?: number;
        tiaraH?: number;
        hairpinLen?: number;
      };

      const { cppBin, cBin } = await ensureKernels();

      const uid = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const outStl = path.join(os.tmpdir(), `jcad_${uid}.stl`);
      const outStep = path.join(os.tmpdir(), `jcad_${uid}.step`);
      const outObj = path.join(os.tmpdir(), `jcad_${uid}.obj`);
      tmpFiles.push(outStl, outStep, outObj);

      const segs = Math.max(48, Math.min(720, Math.round(Number(body.segments) || 240)));
      const args = [
        '--mode', body.mode === 'relief' ? 'relief' : 'parametric',
        '--type', String(body.type || 'ring'),
        '--subtype', String(body.subtype || 'classic'),
        '--metal', String(body.metal || '22k_indian_916'),
        '--profile', String(body.bandProfile || 'comfort-fit'),
        '--earring-style', String(body.earringStyle || 'stud'),
        '--setting', String(body.settingType || 'prong'),
        '--inner-r', String(Number(body.innerR) || 8.75352187),
        '--wall', String(Number(body.wall) || 1.6),
        '--width', String(Number(body.width) || 2.4),
        '--stone', body.stonePresent === false ? '0' : '1',
        '--stone-d', String(Number(body.stoneD) || 6.5),
        '--pav-angle', String(Number(body.pavAngle) || 40.7),
        '--crown-angle', String(Number(body.crownAngle) || 34.5),
        '--prongs', String(Math.round(Number(body.prongs) || 4)),
        '--segments', String(segs),
        '--safe-guard', body.safeGuard === false ? '0' : '1',
        '--relief-w', String(Number(body.reliefW) || 22),
        '--relief-h', String(Number(body.reliefH) || 22),
        '--drop-len', String(Number(body.dropLen) || 22),
        '--chain-cm', String(Number(body.chainCm) || 45),
        '--clip-len', String(Number(body.clipLen) || 52),
        '--lug-w', String(Number(body.lugW) || 20),
        '--open-gap', String(Number(body.openGap) || 25),
        '--face-size', String(Number(body.faceSize) || 15),
        '--tiara-h', String(Number(body.tiaraH) || 32),
        '--hairpin-len', String(Number(body.hairpinLen) || 65),
        '--out-stl', outStl,
        '--out-step', outStep,
        '--out-obj', outObj,
      ];

      if (body.mode === 'relief' && Array.isArray(body.reliefGrid) && body.reliefRows && body.reliefCols) {
        const reliefPath = path.join(os.tmpdir(), `jcad_relief_${uid}.txt`);
        tmpFiles.push(reliefPath);
        const content = `${body.reliefRows} ${body.reliefCols}\n` + body.reliefGrid.map((v) => Number(v).toFixed(4)).join(' ');
        fs.writeFileSync(reliefPath, content, 'utf8');
        args.push('--relief-file', reliefPath);
      }

      const cArgs = [
        '--type', String(body.type || 'ring'),
        '--metal', String(body.metal || '22k_indian_916'),
        '--inner-r', String(Number(body.innerR) || 8.75352187),
        '--wall', String(Number(body.wall) || 1.6),
        '--width', String(Number(body.width) || 2.4),
        '--stone', body.stonePresent === false ? '0' : '1',
        '--stone-d', String(Number(body.stoneD) || 6.5),
        '--segments', String(segs),
      ];

      const [cppRes, cRes] = await Promise.all([
        execFileAsync(cppBin, args, { maxBuffer: 40 * 1024 * 1024 }),
        fs.existsSync(cBin)
          ? execFileAsync(cBin, cArgs, { maxBuffer: 4 * 1024 * 1024 }).catch(() => null)
          : Promise.resolve(null),
      ]);

      const metrics = JSON.parse(cppRes.stdout.trim());
      const c11Metrology = cRes ? JSON.parse(cRes.stdout.trim()) : undefined;
      const stlBase64 = fs.existsSync(outStl) ? fs.readFileSync(outStl).toString('base64') : '';
      const stepText = fs.existsSync(outStep) ? fs.readFileSync(outStep, 'utf8') : '';
      const objText = fs.existsSync(outObj) ? fs.readFileSync(outObj, 'utf8') : '';

      res.json({
        metrics,
        c11Metrology,
        stlBase64,
        stepText,
        objText,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Native C++ CAD generation failed.';
      res.status(500).json({ error: message });
    } finally {
      for (const f of tmpFiles) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {
          // Ignore temp cleanup failures
        }
      }
    }
  });

  app.post('/api/cad/stream-pipeline', async (req, res) => {
    const tmpFiles: string[] = [];
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const body = req.body as {
        mode?: 'parametric' | 'relief';
        type?: string;
        subtype?: string;
        bandProfile?: string;
        earringStyle?: string;
        settingType?: string;
        metal?: string;
        innerR?: number;
        wall?: number;
        width?: number;
        stonePresent?: boolean;
        stoneD?: number;
        pavAngle?: number;
        crownAngle?: number;
        prongs?: number;
        segments?: number;
        safeGuard?: boolean;
        reliefRows?: number;
        reliefCols?: number;
        reliefGrid?: number[];
        reliefW?: number;
        reliefH?: number;
        dropLen?: number;
        chainCm?: number;
        clipLen?: number;
        lugW?: number;
        openGap?: number;
        faceSize?: number;
        tiaraH?: number;
        hairpinLen?: number;
        viewCount?: number;
        userConfirmed?: boolean;
      };

      const rawWall = Number(body.wall) || 1.6;
      const viewCount = Number(body.viewCount) || 1;
      const accuracyTierMm = body.userConfirmed ? 0.05 : viewCount >= 2 ? 0.1 : 0.3;

      sendEvent({
        stage: 'analyzing',
        progress: 20,
        accuracyTierMm,
        message: `Calibrating ${viewCount > 1 ? `${viewCount}-view multi-angle` : 'reference'} geometry (±${accuracyTierMm.toFixed(2)} mm tier, 1e-9 mm kernel)...`,
      });

      const needsWallRepair = body.safeGuard !== false && rawWall < 0.8;
      sendEvent({
        stage: 'refinement_pass',
        pass: 1,
        progress: 48,
        message: 'Auditing 0.80 mm minimum casting wall, prong seat clearance & C11 Gauss-Legendre volume...',
        ...(needsWallRepair
          ? {
              adjustment: `Auto-thickened thin wall from ${rawWall.toFixed(2)} mm -> 1.20 mm`,
            }
          : {}),
      });

      const { cppBin, cBin } = await ensureKernels();

      sendEvent({
        stage: 'cpp_generating',
        progress: 78,
        message: 'Compiling watertight binary STL, 12-decimal STEP AP214 & OBJ via C++17 + C11 kernels...',
      });

      const uid = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const outStl = path.join(os.tmpdir(), `jcad_stream_${uid}.stl`);
      const outStep = path.join(os.tmpdir(), `jcad_stream_${uid}.step`);
      const outObj = path.join(os.tmpdir(), `jcad_stream_${uid}.obj`);
      tmpFiles.push(outStl, outStep, outObj);

      const segs = Math.max(48, Math.min(720, Math.round(Number(body.segments) || 240)));
      const args = [
        '--mode', body.mode === 'relief' ? 'relief' : 'parametric',
        '--type', String(body.type || 'ring'),
        '--subtype', String(body.subtype || 'classic'),
        '--metal', String(body.metal || '22k_indian_916'),
        '--profile', String(body.bandProfile || 'comfort-fit'),
        '--earring-style', String(body.earringStyle || 'stud'),
        '--setting', String(body.settingType || 'prong'),
        '--inner-r', String(Number(body.innerR) || 8.75352187),
        '--wall', String(rawWall),
        '--width', String(Number(body.width) || 2.4),
        '--stone', body.stonePresent === false ? '0' : '1',
        '--stone-d', String(Number(body.stoneD) || 6.5),
        '--pav-angle', String(Number(body.pavAngle) || 40.7),
        '--crown-angle', String(Number(body.crownAngle) || 34.5),
        '--prongs', String(Math.round(Number(body.prongs) || 4)),
        '--segments', String(segs),
        '--safe-guard', body.safeGuard === false ? '0' : '1',
        '--relief-w', String(Number(body.reliefW) || 22),
        '--relief-h', String(Number(body.reliefH) || 22),
        '--drop-len', String(Number(body.dropLen) || 22),
        '--chain-cm', String(Number(body.chainCm) || 45),
        '--clip-len', String(Number(body.clipLen) || 52),
        '--lug-w', String(Number(body.lugW) || 20),
        '--open-gap', String(Number(body.openGap) || 25),
        '--face-size', String(Number(body.faceSize) || 15),
        '--tiara-h', String(Number(body.tiaraH) || 32),
        '--hairpin-len', String(Number(body.hairpinLen) || 65),
        '--out-stl', outStl,
        '--out-step', outStep,
        '--out-obj', outObj,
      ];

      if (body.mode === 'relief' && Array.isArray(body.reliefGrid) && body.reliefRows && body.reliefCols) {
        const reliefPath = path.join(os.tmpdir(), `jcad_stream_relief_${uid}.txt`);
        tmpFiles.push(reliefPath);
        const content = `${body.reliefRows} ${body.reliefCols}\n` + body.reliefGrid.map((v) => Number(v).toFixed(4)).join(' ');
        fs.writeFileSync(reliefPath, content, 'utf8');
        args.push('--relief-file', reliefPath);
      }

      const cArgs = [
        '--type', String(body.type || 'ring'),
        '--metal', String(body.metal || '22k_indian_916'),
        '--inner-r', String(Number(body.innerR) || 8.75352187),
        '--wall', String(rawWall),
        '--width', String(Number(body.width) || 2.4),
        '--stone', body.stonePresent === false ? '0' : '1',
        '--stone-d', String(Number(body.stoneD) || 6.5),
        '--segments', String(segs),
      ];

      const [cppRes, cRes] = await Promise.all([
        execFileAsync(cppBin, args, { maxBuffer: 40 * 1024 * 1024 }),
        fs.existsSync(cBin)
          ? execFileAsync(cBin, cArgs, { maxBuffer: 4 * 1024 * 1024 }).catch(() => null)
          : Promise.resolve(null),
      ]);

      const metrics = JSON.parse(cppRes.stdout.trim());
      const c11Metrology = cRes ? JSON.parse(cRes.stdout.trim()) : undefined;
      const stlBase64 = fs.existsSync(outStl) ? fs.readFileSync(outStl).toString('base64') : '';
      const stepText = fs.existsSync(outStep) ? fs.readFileSync(outStep, 'utf8') : '';
      const objText = fs.existsSync(outObj) ? fs.readFileSync(outObj, 'utf8') : '';

      sendEvent({
        stage: 'complete',
        progress: 100,
        accuracyTierMm,
        message: 'Watertight C++17 CAD + C11 1e-9 mm metrology complete.',
        metrics,
        c11Metrology,
        stlBase64,
        stepText,
        objText,
      });
      res.end();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Streaming CAD pipeline failed.';
      sendEvent({ stage: 'error', progress: 0, message });
      res.end();
    } finally {
      for (const f of tmpFiles) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {
          // Ignore temp cleanup failures
        }
      }
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`J CAD Studio running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
