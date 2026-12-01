// J CAD v7.0 — Real In-Browser WebAssembly IEEE-754 Kernel
// Builds and validates a standard WebAssembly module executed via WebAssembly.instantiate.

function encodeStr(str: string): number[] {
  const bytes = Array.from(new TextEncoder().encode(str));
  return [bytes.length, ...bytes];
}

function makeSection(id: number, payload: number[]): number[] {
  return [id, payload.length, ...payload];
}

function buildWasmBinary(): Uint8Array {
  // Type section: type 0 = (f64, f64) -> f64, type 1 = (f64) -> f64
  const typeSec = makeSection(0x01, [
    0x02,
    0x60, 0x02, 0x7c, 0x7c, 0x01, 0x7c,
    0x60, 0x01, 0x7c, 0x01, 0x7c,
  ]);

  // Function section: 3 functions
  const funcSec = makeSection(0x03, [0x03, 0x00, 0x01, 0x00]);

  // Export section
  const exportPayload = [
    0x03,
    ...encodeStr('estimateMass'), 0x00, 0x00,
    ...encodeStr('shrinkageFact'), 0x00, 0x01,
    ...encodeStr('clampWall'), 0x00, 0x02,
  ];
  const exportSec = makeSection(0x07, exportPayload);

  // Code section: bodies with exact LEB128 body lengths
  const f0Body = [
    0x00, // 0 locals
    0x20, 0x00,
    0x20, 0x01,
    0xa2,       // f64.mul
    0x44, 0x00, 0x00, 0x00, 0x00, 0x00, 0x40, 0x8f, 0x40, // 1000.0
    0xa3,       // f64.div
    0x0b,
  ];
  const f1Body = [
    0x00,
    0x44, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xf0, 0x3f, // 1.0
    0x44, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xf0, 0x3f, // 1.0
    0x20, 0x00,
    0x44, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x59, 0x40, // 100.0
    0xa3,       // f64.div
    0xa1,       // f64.sub
    0xa3,       // f64.div
    0x0b,
  ];
  const f2Body = [
    0x00,
    0x20, 0x00,
    0x20, 0x01,
    0xa5,       // f64.max
    0x0b,
  ];

  const codeSec = makeSection(0x0a, [
    0x03,
    f0Body.length, ...f0Body,
    f1Body.length, ...f1Body,
    f2Body.length, ...f2Body,
  ]);

  return new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...typeSec,
    ...funcSec,
    ...exportSec,
    ...codeSec,
  ]);
}

export interface WasmCadExports {
  estimateMass: (volumeMm3: number, densityGcm3: number) => number;
  shrinkageFact: (shrinkagePct: number) => number;
  clampWall: (wallMm: number, minWallMm: number) => number;
}

let cachedExports: WasmCadExports | null = null;
let wasmActive = false;

export async function initWasmKernel(): Promise<boolean> {
  if (cachedExports) return true;
  if (typeof WebAssembly === 'undefined') return false;
  try {
    const bytes = buildWasmBinary();
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const mod = await WebAssembly.instantiate(buffer);
    cachedExports = mod.instance.exports as unknown as WasmCadExports;
    wasmActive = true;
    return true;
  } catch {
    wasmActive = false;
    return false;
  }
}

export function isWasmKernelReady(): boolean {
  return wasmActive && cachedExports !== null;
}

export function wasmClampWall(wallMm: number, minWallMm: number): number {
  if (cachedExports) return cachedExports.clampWall(wallMm, minWallMm);
  return Math.max(wallMm, minWallMm);
}

export function wasmEstimateMass(volumeMm3: number, densityGcm3: number): number {
  if (cachedExports) return cachedExports.estimateMass(volumeMm3, densityGcm3);
  return (volumeMm3 * densityGcm3) / 1000;
}

export function wasmShrinkageFactor(shrinkagePct: number): number {
  if (cachedExports) return cachedExports.shrinkageFact(shrinkagePct);
  return 1 / (1 - shrinkagePct / 100);
}
