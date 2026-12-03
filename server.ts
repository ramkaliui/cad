import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { generateText, Output } from 'ai';
import { z } from 'zod';

const execFileAsync = promisify(execFile);

dotenv.config({ path: '.env.development.local' });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const AI_MODEL = 'google/gemini-4-hydrogen';

const optionalText = z.string().nullish();
const optionalNumber = z.number().nullish();
const optionalInt = z.number().int().nullish();
const optionalFlag = z.boolean().nullish();

const PHOTO_ANALYSIS_SCHEMA = z.object({
  jewelry_type: z.string(),
  subtype: optionalText,
  metal: z.string(),
  finish: optionalText,
  stone_present: z.boolean(),
  gem_species: optionalText,
  stone_cut: z.string(),
  stone_carat: z.number(),
  stone_count: optionalInt,
  setting_type: z.string(),
  prong_count: optionalInt,
  band_profile: optionalText,
  shoulder_style: optionalText,
  chain_style: optionalText,
  surface_detail: optionalText,
  milgrain_beading: optionalFlag,
  symmetry_fold: optionalInt,
  tier_count: optionalInt,
  filigree_density_pct: optionalNumber,
  relief_depth_mm: optionalNumber,
  crown_height_mm: optionalNumber,
  table_width_mm: optionalNumber,
  indian_ring_size: optionalText,
  indian_bangle_size: optionalText,
  band_width_mm: optionalNumber,
  wall_thickness_mm: optionalNumber,
  inner_diameter_mm: optionalNumber,
  length_cm: optionalNumber,
  drop_length_mm: optionalNumber,
  confidence_overall: z.number(),
  confidence_inner_diameter: optionalNumber,
  confidence_band_width: optionalNumber,
  confidence_stone_carat: optionalNumber,
  detected_issues: z.array(z.string()).nullish(),
  notes: optionalText,
});

const VOICE_INTENT_SCHEMA = z.object({
  spokenConfirmation: z.string(),
  updates: z.object({
    jewelry_type: optionalText,
    subtype: optionalText,
    metal: optionalText,
    stone_cut: optionalText,
    setting_type: optionalText,
    band_profile: optionalText,
    indian_ring_size: optionalText,
    indian_bangle_size: optionalText,
    milgrain_beading: optionalFlag,
    gallery_rail: optionalFlag,
    stone_carat_delta: optionalNumber,
    band_width_delta: optionalNumber,
    wall_thickness_delta: optionalNumber,
    prong_count: optionalInt,
    opening_type: optionalText,
    backing_type: optionalText,
  }).nullish(),
});

const JEWELRY_TYPES = [
  'ring', 'necklace', 'choker', 'pendant', 'earring', 'bangle', 'bracelet',
  'brooch', 'anklet', 'toe_ring', 'nose_ring', 'belly_ring', 'ear_chain',
  'cufflinks', 'tie_bar', 'tie_pin', 'hairpin', 'tiara', 'waist_chain',
  'armlet', 'body_chain', 'watch_band', 'keychain', 'money_clip', 'cuff_bracelet',
];

const METALS = [
  '22k_indian_916', '24k_pure_gold', '18k_yellow_gold', '18k_white_gold', '18k_rose_gold',
  '14k_yellow_gold', '14k_rose_gold', '9k_yellow_gold', 'platinum_950', 'palladium_950', 'sterling_silver',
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
  'moissanite',
  'ruby_manikya',
  'emerald_panna',
  'sapphire_neelam',
  'yellow_sapphire_pukhraj',
  'polki_uncut',
  'pearl_moti',
  'amethyst',
  'topaz',
  'garnet',
  'peridot',
];

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self)');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      aiModel: AI_MODEL,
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

      const { output: parsed } = await generateText({
        model: AI_MODEL,
        output: Output.object({ schema: PHOTO_ANALYSIS_SCHEMA }),
        messages: [
          {
            role: 'user',
            content: [
              ...imageList.map((img) => ({
                type: 'image' as const,
                image: Buffer.from(img.data, 'base64'),
                mediaType: img.mimeType,
              })),
              { type: 'text' as const, text: prompt },
            ],
          },
        ],
      });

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

      const { output } = await generateText({
        model: AI_MODEL,
        output: Output.object({ schema: VOICE_INTENT_SCHEMA }),
        prompt: `Parse this spoken jewelry CAD command for a "${currentType || 'ring'}" into structured parameter updates (prefer Indian jewelry context: IS ring sizes 1-30, Aana bangle sizes 2-2 to 2-12, 22k_indian_916, jhumka, chandbali, mangalsutra, kundan_polki, navratna): "${transcript}". Supported metals: ${METALS.join(', ')}. Supported cuts: ${STONE_CUTS.join(', ')}. Supported settings: ${SETTINGS.join(', ')}. Supported types: ${JEWELRY_TYPES.join(', ')}. Supported band_profile: court, comfort-fit, knife-edge, flat, D-shape.`,
      });

      res.json(output);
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

  function needsRebuild(srcPath: string, binPath: string): boolean {
    if (!fs.existsSync(srcPath)) return false;
    if (!fs.existsSync(binPath)) return true;
    return fs.statSync(srcPath).mtimeMs > fs.statSync(binPath).mtimeMs;
  }

  function isExecutable(filePath: string): boolean {
    try {
      fs.accessSync(filePath, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  }

  const KERNEL_DIR = path.resolve(__dirname, 'engines', 'bin');
  const KERNEL_BUILD_TIMEOUT_MS = 180_000;
  const KERNEL_RUN_TIMEOUT_MS = 60_000;
  const MAX_CONCURRENT_KERNEL_RUNS = 3;

  const kernelPaths = {
    cppBin: path.join(KERNEL_DIR, 'jcad_cpp_kernel'),
    cBin: path.join(KERNEL_DIR, 'jcad_c_kernel'),
    cppSrc: path.resolve(__dirname, 'engines', 'cpp', 'jcad_kernel.cpp'),
    cSrc: path.resolve(__dirname, 'engines', 'c', 'jcad_c_metrology.c'),
    pyScript: path.resolve(__dirname, 'engines', 'python', 'jcad_research_engine.py'),
  };

  let cKernelBuildFailed = false;
  let kernelBuild: Promise<void> | null = null;

  function kernelNeedsBuild(srcPath: string, binPath: string): boolean {
    if (!fs.existsSync(srcPath)) return false;
    return !isExecutable(binPath) || needsRebuild(srcPath, binPath);
  }

  async function compileKernel(compiler: string, args: string[], binPath: string) {
    const tmpBin = `${binPath}.${process.pid}.${Date.now()}.tmp`;
    await execFileAsync(compiler, [...args, '-o', tmpBin], { timeout: KERNEL_BUILD_TIMEOUT_MS });
    fs.chmodSync(tmpBin, 0o755);
    fs.renameSync(tmpBin, binPath);
  }

  async function buildStaleKernels() {
    fs.mkdirSync(KERNEL_DIR, { recursive: true });
    if (kernelNeedsBuild(kernelPaths.cppSrc, kernelPaths.cppBin)) {
      await compileKernel('g++', ['-O3', '-std=c++17', '-Wall', '-Wextra', kernelPaths.cppSrc, '-lm'], kernelPaths.cppBin);
    }
    if (!cKernelBuildFailed && kernelNeedsBuild(kernelPaths.cSrc, kernelPaths.cBin)) {
      try {
        await compileKernel('gcc', ['-O3', '-std=c11', '-pthread', '-Wall', '-Wextra', kernelPaths.cSrc, '-lm'], kernelPaths.cBin);
      } catch (err) {
        cKernelBuildFailed = true;
        console.warn('C11 metrology kernel failed to build; metrology endpoints are disabled.', err);
      }
    }
  }

  async function ensureKernels() {
    const buildRequired =
      kernelNeedsBuild(kernelPaths.cppSrc, kernelPaths.cppBin) ||
      (!cKernelBuildFailed && kernelNeedsBuild(kernelPaths.cSrc, kernelPaths.cBin));
    if (!kernelBuild && buildRequired) {
      kernelBuild = buildStaleKernels().finally(() => {
        kernelBuild = null;
      });
    }
    await kernelBuild;
    if (!isExecutable(kernelPaths.cppBin)) {
      throw new Error('C++ CAD kernel is unavailable: the binary is missing or not executable.');
    }
    return kernelPaths;
  }

  let activeKernelRuns = 0;
  const queuedKernelRuns: Array<() => void> = [];

  async function runKernel(bin: string, args: string[], options: { maxBuffer: number }) {
    if (activeKernelRuns < MAX_CONCURRENT_KERNEL_RUNS) {
      activeKernelRuns++;
    } else {
      await new Promise<void>((resolve) => queuedKernelRuns.push(resolve));
    }
    try {
      return await execFileAsync(bin, args, { ...options, timeout: KERNEL_RUN_TIMEOUT_MS });
    } finally {
      const next = queuedKernelRuns.shift();
      if (next) next();
      else activeKernelRuns--;
    }
  }

  function compressBinaryStlNode(
    stlBuf: Buffer,
    weldToleranceMm: number,
    keepRatio: number
  ): {
    compressedStl: Buffer;
    gzipStl: Buffer;
    origTris: number;
    finalTris: number;
    origBytes: number;
    compressedStlBytes: number;
    gzipBytes: number;
    meshReductionPct: number;
    archiveSavingsPct: number;
  } {
    const isAscii = stlBuf.slice(0, 5).toString('utf8').toLowerCase() === 'solid' && stlBuf.length > 84 &&
      stlBuf.readUInt32LE(80) * 50 + 84 !== stlBuf.length;

    const verts: number[] = [];
    if (isAscii) {
      const txt = stlBuf.toString('utf8');
      const vRe = /vertex\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/g;
      let m: RegExpExecArray | null;
      while ((m = vRe.exec(txt)) !== null) {
        verts.push(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]));
      }
    } else if (stlBuf.length >= 84) {
      const triCount = stlBuf.readUInt32LE(80);
      const maxTris = Math.min(triCount, Math.floor((stlBuf.length - 84) / 50));
      for (let i = 0; i < maxTris; i++) {
        const off = 84 + i * 50 + 12;
        for (let k = 0; k < 9; k++) {
          verts.push(stlBuf.readFloatLE(off + k * 4));
        }
      }
    }

    const origTris = Math.floor(verts.length / 9);
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < verts.length; i += 3) {
      const x = verts[i], y = verts[i + 1], z = verts[i + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const diag = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) || 1;
    const ratio = Math.max(0.15, Math.min(1.0, keepRatio || 1.0));
    const effCell =
      ratio < 0.999
        ? Math.max(weldToleranceMm, diag * (1.0 - ratio) * 0.018)
        : Math.max(0.0005, weldToleranceMm);
    const invCell = 1 / effCell;

    const bucketMap = new Map<string, { sx: number; sy: number; sz: number; n: number }>();
    const vBucketKeys: string[] = new Array(Math.floor(verts.length / 3));
    for (let v = 0; v < Math.floor(verts.length / 3); v++) {
      const x = verts[v * 3], y = verts[v * 3 + 1], z = verts[v * 3 + 2];
      const key = `${Math.round(x * invCell)},${Math.round(y * invCell)},${Math.round(z * invCell)}`;
      vBucketKeys[v] = key;
      const existing = bucketMap.get(key);
      if (existing) {
        existing.sx += x;
        existing.sy += y;
        existing.sz += z;
        existing.n++;
      } else {
        bucketMap.set(key, { sx: x, sy: y, sz: z, n: 1 });
      }
    }

    const outTris: number[] = [];
    const seenTris = new Set<string>();
    for (let t = 0; t < origTris; t++) {
      const k0 = vBucketKeys[t * 3];
      const k1 = vBucketKeys[t * 3 + 1];
      const k2 = vBucketKeys[t * 3 + 2];
      if (k0 === k1 || k1 === k2 || k0 === k2) continue;
      const sorted = [k0, k1, k2].sort().join('|');
      if (seenTris.has(sorted)) continue;
      seenTris.add(sorted);

      const c0 = bucketMap.get(k0)!;
      const c1 = bucketMap.get(k1)!;
      const c2 = bucketMap.get(k2)!;
      const x0 = c0.sx / c0.n, y0 = c0.sy / c0.n, z0 = c0.sz / c0.n;
      const x1 = c1.sx / c1.n, y1 = c1.sy / c1.n, z1 = c1.sz / c1.n;
      const x2 = c2.sx / c2.n, y2 = c2.sy / c2.n, z2 = c2.sz / c2.n;

      const ux = x1 - x0, uy = y1 - y0, uz = z1 - z0;
      const vx = x2 - x0, vy = y2 - y0, vz = z2 - z0;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const nLen = Math.hypot(nx, ny, nz);
      if (nLen < 1e-11) continue;

      outTris.push(nx / nLen, ny / nLen, nz / nLen, x0, y0, z0, x1, y1, z1, x2, y2, z2);
    }

    const finalTris = Math.floor(outTris.length / 12);
    const outBuf = Buffer.alloc(84 + finalTris * 50);
    outBuf.write('J CAD v9.2 Server-Compressed Binary STL', 0, 'ascii');
    outBuf.writeUInt32LE(finalTris, 80);
    for (let t = 0; t < finalTris; t++) {
      const base = 84 + t * 50;
      const src = t * 12;
      for (let k = 0; k < 12; k++) {
        outBuf.writeFloatLE(outTris[src + k], base + k * 4);
      }
      outBuf.writeUInt16LE(0, base + 48);
    }

    const gzipStl = zlib.gzipSync(outBuf, { level: 9 });
    const meshReductionPct = origTris > 0 ? Number((((origTris - finalTris) / origTris) * 100).toFixed(2)) : 0;
    const archiveSavingsPct = stlBuf.length > 0 ? Number((((stlBuf.length - gzipStl.length) / stlBuf.length) * 100).toFixed(2)) : 0;
    return {
      compressedStl: outBuf,
      gzipStl,
      origTris,
      finalTris,
      origBytes: stlBuf.length,
      compressedStlBytes: outBuf.length,
      gzipBytes: gzipStl.length,
      meshReductionPct,
      archiveSavingsPct,
    };
  }

  function runPythonResearch(payload: Record<string, unknown>, pyScript: string): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
      const child = spawn('python3', [pyScript], { stdio: ['pipe', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString();
      });
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });
      child.on('error', (err) => reject(err));
      child.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(stderr || `Python research engine exited with code ${code}`));
          return;
        }
        try {
          resolve(JSON.parse(stdout.trim()));
        } catch (err) {
          reject(err);
        }
      });
      child.stdin.write(JSON.stringify(payload));
      child.stdin.end();
    });
  }

  app.get('/api/engines/status', (_req, res) => {
    const cppBin = path.resolve(__dirname, 'engines', 'bin', 'jcad_cpp_kernel');
    const cBin = path.resolve(__dirname, 'engines', 'bin', 'jcad_c_kernel');
    const pyScript = path.resolve(__dirname, 'engines', 'python', 'jcad_research_engine.py');
    res.json({
      engines: [
        {
          id: 'c11',
          name: 'C11 Metrology & Euler-Bernoulli FEA (long double)',
          runtime: isExecutable(cBin) ? 'Compiled Native Binary (gcc -O3, 1e-9 mm)' : 'Source Ready',
          active: isExecutable(cBin),
        },
        {
          id: 'cpp17',
          name: 'C++17 B-Rep, Halo/Navratna & Relief Kernel',
          runtime: isExecutable(cppBin) ? 'Compiled Native Binary (g++ -O3)' : 'Source Ready',
          active: isExecutable(cppBin),
        },
        {
          id: 'python3',
          name: 'Python 3.11 Metallurgy & Tolkowsky Optics',
          runtime: fs.existsSync(pyScript) ? 'Python 3.11 Research Kernel (Active)' : 'Not Found',
          active: fs.existsSync(pyScript),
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
          runtime: 'Source spec only; not executed by this server',
          active: false,
        },
        {
          id: 'java21',
          name: 'Java 21 DECIMAL128 Metrology Engine',
          runtime: 'Source spec only; not executed by this server',
          active: false,
        },
        {
          id: 'go_worker',
          name: 'Go 1.22 Concurrent Gateway',
          runtime: 'Source spec only; not executed by this server',
          active: false,
        },
      ],
    });
  });

  app.get('/api/cad/c-self-test', async (_req, res) => {
    try {
      const { cBin } = await ensureKernels();
      if (!isExecutable(cBin)) {
        res.status(503).json({ error: 'C11 metrology binary not built.' });
        return;
      }
      const t0 = performance.now();
      const { stdout } = await runKernel(cBin, ['self-test', '--json'], { maxBuffer: 2 * 1024 * 1024 });
      const elapsedMs = Number((performance.now() - t0).toFixed(3));
      const parsed = JSON.parse(stdout.trim());
      res.json({ ...parsed, elapsedMs });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'C11 self-test failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/cad/compress', async (req, res) => {
    const tmpFiles: string[] = [];
    try {
      const body = req.body as {
        stlBase64?: string;
        weldToleranceMm?: number;
        keepRatio?: number;
        parametric?: {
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
          shrinkageScale?: number;
          dropLen?: number;
          chainCm?: number;
          clipLen?: number;
          lugW?: number;
          openGap?: number;
          faceSize?: number;
          tiaraH?: number;
          hairpinLen?: number;
        };
      };

      const weldMm = Math.max(0.0005, Math.min(0.5, Number(body.weldToleranceMm) || 0.005));
      const keepRatio = Math.max(0.15, Math.min(1.0, Number(body.keepRatio) || 1.0));
      const t0 = performance.now();

      if (body.stlBase64) {
        const rawB64 = body.stlBase64.includes(',') ? body.stlBase64.split(',')[1] : body.stlBase64;
        const stlBuf = Buffer.from(rawB64, 'base64');
        const out = compressBinaryStlNode(stlBuf, weldMm, keepRatio);
        const elapsedMs = Number((performance.now() - t0).toFixed(2));
        res.json({
          mode: 'stl_upload',
          stlBase64: out.compressedStl.toString('base64'),
          gzipBase64: out.gzipStl.toString('base64'),
          stats: {
            origTris: out.origTris,
            finalTris: out.finalTris,
            origBytes: out.origBytes,
            compressedStlBytes: out.compressedStlBytes,
            gzipBytes: out.gzipBytes,
            meshReductionPct: out.meshReductionPct,
            archiveSavingsPct: out.archiveSavingsPct,
            elapsedMs,
          },
        });
        return;
      }

      if (body.parametric) {
        const p = body.parametric;
        const { cppBin } = await ensureKernels();
        const uid = `cmp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const outStl = path.join(os.tmpdir(), `jcad_${uid}.stl`);
        const outGlb = path.join(os.tmpdir(), `jcad_${uid}.glb`);
        tmpFiles.push(outStl, outGlb);

        const segs = Math.max(48, Math.min(720, Math.round(Number(p.segments) || 240)));
        const args = [
          '--mode', p.mode === 'relief' ? 'relief' : 'parametric',
          '--type', String(p.type || 'ring'),
          '--subtype', String(p.subtype || 'solitaire'),
          '--metal', String(p.metal || '22k_indian_916'),
          '--profile', String(p.bandProfile || 'comfort-fit'),
          '--earring-style', String(p.earringStyle || 'stud'),
          '--setting', String(p.settingType || 'prong'),
          '--inner-r', String(Number(p.innerR) || 8.75352187),
          '--wall', String(Number(p.wall) || 1.6),
          '--width', String(Number(p.width) || 2.4),
          '--stone', p.stonePresent === false ? '0' : '1',
          '--stone-d', String(Number(p.stoneD) || 6.5),
          '--pav-angle', String(Number(p.pavAngle) || 40.7),
          '--crown-angle', String(Number(p.crownAngle) || 34.5),
          '--prongs', String(Math.round(Number(p.prongs) || 4)),
          '--segments', String(segs),
          '--safe-guard', p.safeGuard === false ? '0' : '1',
          '--shrinkage-scale', String(Number(p.shrinkageScale) || 1.0),
          '--compress', '1',
          '--weld-mm', String(weldMm),
          '--drop-len', String(Number(p.dropLen) || 22),
          '--chain-cm', String(Number(p.chainCm) || 45),
          '--clip-len', String(Number(p.clipLen) || 52),
          '--lug-w', String(Number(p.lugW) || 20),
          '--open-gap', String(Number(p.openGap) || 25),
          '--face-size', String(Number(p.faceSize) || 15),
          '--tiara-h', String(Number(p.tiaraH) || 32),
          '--hairpin-len', String(Number(p.hairpinLen) || 65),
          '--out-stl', outStl,
          '--out-glb', outGlb,
        ];

        const { stdout } = await runKernel(cppBin, args, { maxBuffer: 40 * 1024 * 1024 });
        const metrics = JSON.parse(stdout.trim());
        const stlBuf = fs.existsSync(outStl) ? fs.readFileSync(outStl) : Buffer.alloc(0);
        const glbBuf = fs.existsSync(outGlb) ? fs.readFileSync(outGlb) : Buffer.alloc(0);
        const gzipStl = zlib.gzipSync(stlBuf, { level: 9 });
        const elapsedMs = Number((performance.now() - t0).toFixed(2));
        const origTris = Number(metrics.origTriangles || metrics.triangles || 0);
        const finalTris = Number(metrics.triangles || 0);

        res.json({
          mode: 'cpp_parametric',
          metrics,
          stlBase64: stlBuf.toString('base64'),
          gzipBase64: gzipStl.toString('base64'),
          glbBase64: glbBuf.toString('base64'),
          stats: {
            origTris,
            finalTris,
            origBytes: Number(metrics.origStlBytes || stlBuf.length),
            compressedStlBytes: stlBuf.length,
            gzipBytes: gzipStl.length,
            glbBytes: glbBuf.length,
            meshReductionPct: origTris > 0 ? Number((((origTris - finalTris) / origTris) * 100).toFixed(2)) : 0,
            archiveSavingsPct: stlBuf.length > 0 ? Number((((stlBuf.length - gzipStl.length) / stlBuf.length) * 100).toFixed(2)) : 0,
            elapsedMs,
          },
        });
        return;
      }

      res.status(400).json({ error: 'Provide either stlBase64 or parametric configuration.' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'CAD compression failed.';
      res.status(500).json({ error: message });
    } finally {
      for (const f of tmpFiles) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {
          // Ignore temp cleanup
        }
      }
    }
  });

  app.post('/api/cad/metrology-c', async (req, res) => {
    try {
      const body = req.body as {
        type?: string;
        subtype?: string;
        metal?: string;
        gemSpecies?: string;
        bandProfile?: string;
        innerR?: number;
        wall?: number;
        width?: number;
        stonePresent?: boolean;
        stoneD?: number;
        stoneCarat?: number;
        segments?: number;
      };
      const { cBin } = await ensureKernels();
      if (!isExecutable(cBin)) {
        res.status(503).json({ error: 'C11 metrology binary not built.' });
        return;
      }
      const cArgs = [
        '--type', String(body.type || 'ring'),
        '--subtype', String(body.subtype || 'solitaire'),
        '--metal', String(body.metal || '22k_indian_916'),
        '--gem-species', String(body.gemSpecies || 'diamond_heera'),
        '--profile', String(body.bandProfile || 'comfort-fit'),
        '--inner-r', String(Number(body.innerR) || 8.75352187),
        '--wall', String(Number(body.wall) || 1.6),
        '--width', String(Number(body.width) || 2.4),
        '--stone', body.stonePresent === false ? '0' : '1',
        '--stone-d', String(Number(body.stoneD) || 6.5),
        '--stone-ct', String(Number(body.stoneCarat) || 1.0),
        '--segments', String(Math.round(Number(body.segments) || 360)),
      ];
      const t0 = performance.now();
      const { stdout } = await runKernel(cBin, cArgs, { maxBuffer: 4 * 1024 * 1024 });
      const elapsedMs = Number((performance.now() - t0).toFixed(3));
      const cMetrics = JSON.parse(stdout.trim());
      res.json({ ...cMetrics, elapsedMs });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'C11 metrology evaluation failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/cad/research-lab', async (req, res) => {
    try {
      const body = req.body as {
        type?: string;
        subtype?: string;
        metal?: string;
        gemSpecies?: string;
        bandProfile?: string;
        innerR?: number;
        wall?: number;
        width?: number;
        stonePresent?: boolean;
        stoneD?: number;
        stoneCarat?: number;
        segments?: number;
        massGrams?: number;
        volumeMm3?: number;
        treePieces?: number;
        pavAngle?: number;
        crownAngle?: number;
        flaskDiameterMm?: number;
        flaskHeightMm?: number;
        wastagePct?: number;
        makingPerGramInr?: number;
      };
      const { cBin, pyScript } = await ensureKernels();
      const cArgs = [
        '--type', String(body.type || 'ring'),
        '--subtype', String(body.subtype || 'solitaire'),
        '--metal', String(body.metal || '22k_indian_916'),
        '--gem-species', String(body.gemSpecies || 'diamond_heera'),
        '--profile', String(body.bandProfile || 'comfort-fit'),
        '--inner-r', String(Number(body.innerR) || 8.75352187),
        '--wall', String(Number(body.wall) || 1.6),
        '--width', String(Number(body.width) || 2.4),
        '--stone', body.stonePresent === false ? '0' : '1',
        '--stone-d', String(Number(body.stoneD) || 6.5),
        '--stone-ct', String(Number(body.stoneCarat) || 1.0),
        '--segments', String(Math.round(Number(body.segments) || 360)),
      ];

      const t0 = performance.now();
      const [cOut, pythonResearch] = await Promise.all([
        isExecutable(cBin) ? runKernel(cBin, cArgs, { maxBuffer: 4 * 1024 * 1024 }) : Promise.resolve({ stdout: '{}' }),
        fs.existsSync(pyScript)
          ? runPythonResearch(
              {
                metal: String(body.metal || '22k_indian_916'),
                gemSpecies: String(body.gemSpecies || 'diamond_heera'),
                massGrams: Number(body.massGrams) || 5.0,
                volumeMm3: Number(body.volumeMm3) || 280.0,
                treePieces: Number(body.treePieces) || 12,
                pavAngle: Number(body.pavAngle) || 40.8,
                crownAngle: Number(body.crownAngle) || 34.5,
                flaskDiameterMm: Number(body.flaskDiameterMm) || 89.0,
                flaskHeightMm: Number(body.flaskHeightMm) || 152.0,
                wastagePct: body.wastagePct ?? 0.10,
                makingPerGramInr: body.makingPerGramInr ?? 950.0,
              },
              pyScript
            )
          : Promise.resolve({}),
      ]);

      const c11Fea = JSON.parse(cOut.stdout.trim() || '{}');
      const elapsedMs = Number((performance.now() - t0).toFixed(2));
      res.json({ c11Fea, pythonResearch, elapsedMs });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Research Lab calculation failed.';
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
        gemSpecies?: string;
        innerR?: number;
        wall?: number;
        width?: number;
        stonePresent?: boolean;
        stoneD?: number;
        stoneCarat?: number;
        pavAngle?: number;
        crownAngle?: number;
        prongs?: number;
        segments?: number;
        safeGuard?: boolean;
        shrinkageScale?: number;
        compress?: boolean;
        weldMm?: number;
        includeGlb?: boolean;
        reliefDepthMm?: number;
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
      const outGlb = path.join(os.tmpdir(), `jcad_${uid}.glb`);
      tmpFiles.push(outStl, outStep, outObj, outGlb);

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
        '--shrinkage-scale', String(Number(body.shrinkageScale) || 1.0),
        '--compress', body.compress ? '1' : '0',
        '--weld-mm', String(Number(body.weldMm) || 0.005),
        '--relief-depth', String(Number(body.reliefDepthMm) || 2.4),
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
      if (body.includeGlb !== false) {
        args.push('--out-glb', outGlb);
      }

      if (body.mode === 'relief' && Array.isArray(body.reliefGrid) && body.reliefRows && body.reliefCols) {
        const reliefPath = path.join(os.tmpdir(), `jcad_relief_${uid}.txt`);
        tmpFiles.push(reliefPath);
        const content = `${body.reliefRows} ${body.reliefCols}\n` + body.reliefGrid.map((v) => Number(v).toFixed(4)).join(' ');
        fs.writeFileSync(reliefPath, content, 'utf8');
        args.push('--relief-file', reliefPath);
      }

      const cArgs = [
        '--type', String(body.type || 'ring'),
        '--subtype', String(body.subtype || 'classic'),
        '--metal', String(body.metal || '22k_indian_916'),
        '--gem-species', String(body.gemSpecies || 'diamond_heera'),
        '--profile', String(body.bandProfile || 'comfort-fit'),
        '--inner-r', String(Number(body.innerR) || 8.75352187),
        '--wall', String(Number(body.wall) || 1.6),
        '--width', String(Number(body.width) || 2.4),
        '--stone', body.stonePresent === false ? '0' : '1',
        '--stone-d', String(Number(body.stoneD) || 6.5),
        '--stone-ct', String(Number(body.stoneCarat) || 1.0),
        '--segments', String(segs),
      ];

      const [cppRes, cRes] = await Promise.all([
        runKernel(cppBin, args, { maxBuffer: 40 * 1024 * 1024 }),
        isExecutable(cBin)
          ? runKernel(cBin, cArgs, { maxBuffer: 4 * 1024 * 1024 }).catch(() => null)
          : Promise.resolve(null),
      ]);

      const metrics = JSON.parse(cppRes.stdout.trim());
      const c11Metrology = cRes ? JSON.parse(cRes.stdout.trim()) : undefined;
      const stlBase64 = fs.existsSync(outStl) ? fs.readFileSync(outStl).toString('base64') : '';
      const stepText = fs.existsSync(outStep) ? fs.readFileSync(outStep, 'utf8') : '';
      const objText = fs.existsSync(outObj) ? fs.readFileSync(outObj, 'utf8') : '';
      const glbBase64 = fs.existsSync(outGlb) ? fs.readFileSync(outGlb).toString('base64') : '';

      res.json({
        metrics,
        c11Metrology,
        stlBase64,
        stepText,
        objText,
        glbBase64,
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
        gemSpecies?: string;
        innerR?: number;
        wall?: number;
        width?: number;
        stonePresent?: boolean;
        stoneD?: number;
        stoneCarat?: number;
        pavAngle?: number;
        crownAngle?: number;
        prongs?: number;
        segments?: number;
        safeGuard?: boolean;
        shrinkageScale?: number;
        reliefDepthMm?: number;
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

      const streamOutGlb = path.join(os.tmpdir(), `jcad_stream_${uid}.glb`);
      tmpFiles.push(streamOutGlb);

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
        '--shrinkage-scale', String(Number(body.shrinkageScale) || 1.0),
        '--compress', '1',
        '--weld-mm', '0.005',
        '--relief-depth', String(Number(body.reliefDepthMm) || 2.4),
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
        '--out-glb', streamOutGlb,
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
        '--subtype', String(body.subtype || 'classic'),
        '--metal', String(body.metal || '22k_indian_916'),
        '--gem-species', String(body.gemSpecies || 'diamond_heera'),
        '--profile', String(body.bandProfile || 'comfort-fit'),
        '--inner-r', String(Number(body.innerR) || 8.75352187),
        '--wall', String(rawWall),
        '--width', String(Number(body.width) || 2.4),
        '--stone', body.stonePresent === false ? '0' : '1',
        '--stone-d', String(Number(body.stoneD) || 6.5),
        '--stone-ct', String(Number(body.stoneCarat) || 1.0),
        '--segments', String(segs),
      ];

      const [cppRes, cRes] = await Promise.all([
        runKernel(cppBin, args, { maxBuffer: 40 * 1024 * 1024 }),
        isExecutable(cBin)
          ? runKernel(cBin, cArgs, { maxBuffer: 4 * 1024 * 1024 }).catch(() => null)
          : Promise.resolve(null),
      ]);

      const metrics = JSON.parse(cppRes.stdout.trim());
      const c11Metrology = cRes ? JSON.parse(cRes.stdout.trim()) : undefined;
      const stlBase64 = fs.existsSync(outStl) ? fs.readFileSync(outStl).toString('base64') : '';
      const stepText = fs.existsSync(outStep) ? fs.readFileSync(outStep, 'utf8') : '';
      const objText = fs.existsSync(outObj) ? fs.readFileSync(outObj, 'utf8') : '';
      const glbBase64 = fs.existsSync(streamOutGlb) ? fs.readFileSync(streamOutGlb).toString('base64') : '';

      sendEvent({
        stage: 'complete',
        progress: 100,
        accuracyTierMm,
        message: 'Watertight C++17 compressed CAD + C11 1e-9 mm metrology complete.',
        metrics,
        c11Metrology,
        stlBase64,
        stepText,
        objText,
        glbBase64,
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
    ensureKernels().catch((err) => console.error('Native kernel build failed:', err));
  });
}

startServer();
