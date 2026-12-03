import * as THREE from 'three';
import JSZip from 'jszip';

export interface CompressionOptions {
  weldToleranceMm: number; // e.g. 0.001, 0.005, 0.01, 0.025
  keepRatio: number; // 1.0 = lossless weld only, 0.75, 0.5, 0.25
  compressionLevel?: 6 | 9;
  stlFilename?: string;
}

export interface CompressionStats {
  origTris: number;
  finalTris: number;
  origVertices: number;
  finalVertices: number;
  origStlBytes: number;
  compressedStlBytes: number;
  gzipBytesCount: number;
  zipBytesCount: number;
  meshReductionPct: number;
  archiveSavingsPct: number;
  volumeBeforeMm3: number;
  volumeAfterMm3: number;
  volumeDriftPct: number;
  elapsedMs: number;
}

export interface CompressedMeshResult {
  compressedGroup: THREE.Group;
  stlBytes: Uint8Array;
  gzipBytes: Uint8Array;
  zipBytes: Uint8Array;
  zipBlob: Blob;
  stats: CompressionStats;
}

export type CompressionResult = CompressedMeshResult;

interface RawTri {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  cx: number; cy: number; cz: number;
}

function collectWorldTriangles(root: THREE.Object3D): {
  tris: RawTri[];
  boundsMin: THREE.Vector3;
  boundsMax: THREE.Vector3;
} {
  root.updateMatrixWorld(true);
  const tris: RawTri[] = [];
  const boundsMin = new THREE.Vector3(Infinity, Infinity, Infinity);
  const boundsMax = new THREE.Vector3(-Infinity, -Infinity, -Infinity);

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const mat4 = new THREE.Matrix4();
  const worldMat = new THREE.Matrix4();

  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    boundsMin.min(a).min(b).min(c);
    boundsMax.max(a).max(b).max(c);
    tris.push({
      ax: a.x, ay: a.y, az: a.z,
      bx: b.x, by: b.y, bz: b.z,
      cx: c.x, cy: c.y, cz: c.z,
    });
  };

  root.traverse((child) => {
    if ((child as THREE.InstancedMesh).isInstancedMesh) {
      const inst = child as THREE.InstancedMesh;
      const pos = inst.geometry.getAttribute('position');
      if (!pos) return;
      const idx = inst.geometry.getIndex();
      const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);

      for (let mIdx = 0; mIdx < inst.count; mIdx++) {
        inst.getMatrixAt(mIdx, mat4);
        worldMat.multiplyMatrices(inst.matrixWorld, mat4);
        for (let t = 0; t < triCount; t++) {
          const i0 = idx ? idx.getX(t * 3) : t * 3;
          const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
          vA.fromBufferAttribute(pos, i0).applyMatrix4(worldMat);
          vB.fromBufferAttribute(pos, i1).applyMatrix4(worldMat);
          vC.fromBufferAttribute(pos, i2).applyMatrix4(worldMat);
          pushTri(vA, vB, vC);
        }
      }
      return;
    }

    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      const pos = mesh.geometry.getAttribute('position');
      if (!pos) return;
      const idx = mesh.geometry.getIndex();
      const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);

      for (let t = 0; t < triCount; t++) {
        const i0 = idx ? idx.getX(t * 3) : t * 3;
        const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        vA.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld);
        vB.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld);
        vC.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);
        pushTri(vA, vB, vC);
      }
    }
  });

  if (!Number.isFinite(boundsMin.x)) {
    boundsMin.set(0, 0, 0);
    boundsMax.set(0, 0, 0);
  }
  return { tris, boundsMin, boundsMax };
}

function signedVolume(tris: RawTri[]): number {
  let vol = 0;
  for (const t of tris) {
    vol +=
      (t.ax * (t.by * t.cz - t.bz * t.cy) -
        t.ay * (t.bx * t.cz - t.bz * t.cx) +
        t.az * (t.bx * t.cy - t.by * t.cx)) /
      6.0;
  }
  return Math.abs(vol);
}

function countUniqueVertices(tris: RawTri[], tolMm: number): number {
  const inv = 1 / Math.max(1e-5, tolMm);
  const set = new Set<string>();
  for (const t of tris) {
    set.add(`${Math.round(t.ax * inv)}_${Math.round(t.ay * inv)}_${Math.round(t.az * inv)}`);
    set.add(`${Math.round(t.bx * inv)}_${Math.round(t.by * inv)}_${Math.round(t.bz * inv)}`);
    set.add(`${Math.round(t.cx * inv)}_${Math.round(t.cy * inv)}_${Math.round(t.cz * inv)}`);
  }
  return set.size;
}

function weldAndDecimateTriangles(
  tris: RawTri[],
  gridStepMm: number,
  dedupeFaces = true
): { weldedTris: RawTri[]; uniqueVertices: number } {
  const step = Math.max(1e-5, gridStepMm);
  const inv = 1 / step;

  interface Bucket {
    sumX: number;
    sumY: number;
    sumZ: number;
    count: number;
    id: number;
  }

  const buckets = new Map<string, Bucket>();
  const vertList: { x: number; y: number; z: number }[] = [];

  const assignVertex = (x: number, y: number, z: number): number => {
    const key = `${Math.round(x * inv)}_${Math.round(y * inv)}_${Math.round(z * inv)}`;
    let b = buckets.get(key);
    if (!b) {
      b = { sumX: x, sumY: y, sumZ: z, count: 1, id: vertList.length };
      buckets.set(key, b);
      vertList.push({ x, y, z });
    } else {
      b.sumX += x;
      b.sumY += y;
      b.sumZ += z;
      b.count += 1;
      const v = vertList[b.id];
      v.x = b.sumX / b.count;
      v.y = b.sumY / b.count;
      v.z = b.sumZ / b.count;
    }
    return b.id;
  };

  const indexedFaces: [number, number, number][] = [];
  for (const t of tris) {
    const ia = assignVertex(t.ax, t.ay, t.az);
    const ib = assignVertex(t.bx, t.by, t.bz);
    const ic = assignVertex(t.cx, t.cy, t.cz);
    if (ia === ib || ib === ic || ic === ia) continue;
    indexedFaces.push([ia, ib, ic]);
  }

  const seenFaces = new Set<string>();
  const weldedTris: RawTri[] = [];
  for (const [ia, ib, ic] of indexedFaces) {
    if (dedupeFaces) {
      const sorted = [ia, ib, ic].sort((x, y) => x - y);
      const fk = `${sorted[0]}_${sorted[1]}_${sorted[2]}`;
      if (seenFaces.has(fk)) continue;
      seenFaces.add(fk);
    }
    const a = vertList[ia];
    const b = vertList[ib];
    const c = vertList[ic];

    const e1x = b.x - a.x, e1y = b.y - a.y, e1z = b.z - a.z;
    const e2x = c.x - a.x, e2y = c.y - a.y, e2z = c.z - a.z;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    if (nx * nx + ny * ny + nz * nz < 1e-14) continue;

    weldedTris.push({
      ax: a.x, ay: a.y, az: a.z,
      bx: b.x, by: b.y, bz: b.z,
      cx: c.x, cy: c.y, cz: c.z,
    });
  }

  return { weldedTris, uniqueVertices: vertList.length };
}

export function serializeBinaryStl(tris: RawTri[]): Uint8Array {
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  const headerText = 'J CAD v9.2 Welded & Compressed Binary STL (mm)';
  for (let i = 0; i < Math.min(79, headerText.length); i++) {
    bytes[i] = headerText.charCodeAt(i);
  }
  view.setUint32(80, tris.length, true);

  let offset = 84;
  for (const t of tris) {
    const e1x = t.bx - t.ax, e1y = t.by - t.ay, e1z = t.bz - t.az;
    const e2x = t.cx - t.ax, e2y = t.cy - t.ay, e2z = t.cz - t.az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    view.setFloat32(offset, nx, true);
    view.setFloat32(offset + 4, ny, true);
    view.setFloat32(offset + 8, nz, true);
    view.setFloat32(offset + 12, t.ax, true);
    view.setFloat32(offset + 16, t.ay, true);
    view.setFloat32(offset + 20, t.az, true);
    view.setFloat32(offset + 24, t.bx, true);
    view.setFloat32(offset + 28, t.by, true);
    view.setFloat32(offset + 32, t.bz, true);
    view.setFloat32(offset + 36, t.cx, true);
    view.setFloat32(offset + 40, t.cy, true);
    view.setFloat32(offset + 44, t.cz, true);
    view.setUint16(offset + 48, 0, true);
    offset += 50;
  }
  return bytes;
}

async function gzipCompressBytes(raw: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== 'undefined') {
    const cs = new CompressionStream('gzip');
    const copy = new Uint8Array(raw.byteLength);
    copy.set(raw);
    const stream = new Blob([copy]).stream().pipeThrough(cs);
    const outBuf = await new Response(stream).arrayBuffer();
    return new Uint8Array(outBuf);
  }
  // Fallback using DEFLATE blob via JSZip if browser lacks CompressionStream
  const zip = new JSZip();
  zip.file('model.stl', raw);
  const ab = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
  return ab;
}

export async function compressThreeObject(
  sourceObject: THREE.Object3D,
  options: CompressionOptions
): Promise<CompressedMeshResult> {
  const t0 = performance.now();
  const { tris: rawTris, boundsMin, boundsMax } = collectWorldTriangles(sourceObject);
  const origTris = rawTris.length;
  const origStlBytes = 84 + origTris * 50;
  const origVertices = countUniqueVertices(rawTris, Math.min(0.0005, options.weldToleranceMm));
  const volBefore = signedVolume(rawTris);

  const diag = boundsMax.clone().sub(boundsMin).length() || 20;
  let workingTris = rawTris;
  let uniqueVerts = origVertices;

  if (options.keepRatio >= 0.99) {
    const res = weldAndDecimateTriangles(rawTris, options.weldToleranceMm, true);
    workingTris = res.weldedTris;
    uniqueVerts = res.uniqueVertices;
  } else {
    // Iterative adaptive vertex-clustering decimation until close to keepRatio
    const targetTris = Math.max(24, Math.round(origTris * options.keepRatio));
    let cellSize = Math.max(options.weldToleranceMm, diag * (1 - options.keepRatio) * 0.022);
    for (let iter = 0; iter < 5; iter++) {
      const res = weldAndDecimateTriangles(rawTris, cellSize, true);
      workingTris = res.weldedTris;
      uniqueVerts = res.uniqueVertices;
      if (workingTris.length <= targetTris * 1.12 || workingTris.length <= 24) break;
      cellSize *= 1.45;
    }
  }

  const stlBytes = serializeBinaryStl(workingTris);
  const gzipBytes = await gzipCompressBytes(stlBytes);

  const zip = new JSZip();
  zip.file(options.stlFilename || 'compressed_model.stl', stlBytes);
  const level = options.compressionLevel ?? 9;
  const zipBytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level },
  });
  const zipCopy = new Uint8Array(zipBytes.byteLength);
  zipCopy.set(zipBytes);
  const zipBlob = new Blob([zipCopy], { type: 'application/zip' });

  // Build THREE.Group from compressed triangles for live 3D inspection
  const coords = new Float32Array(workingTris.length * 9);
  for (let i = 0; i < workingTris.length; i++) {
    const t = workingTris[i];
    const base = i * 9;
    coords[base] = t.ax; coords[base + 1] = t.ay; coords[base + 2] = t.az;
    coords[base + 3] = t.bx; coords[base + 4] = t.by; coords[base + 5] = t.bz;
    coords[base + 6] = t.cx; coords[base + 7] = t.cy; coords[base + 8] = t.cz;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(coords, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#E5BD5B'),
    metalness: 0.96,
    roughness: 0.16,
    clearcoat: 0.4,
  });
  const compressedGroup = new THREE.Group();
  compressedGroup.name = 'jcad_compressed_mesh';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  compressedGroup.add(mesh);

  const volAfter = signedVolume(workingTris);
  const driftPct = volBefore > 1e-6 ? (Math.abs(volAfter - volBefore) / volBefore) * 100 : 0;
  const meshReductionPct = origTris > 0 ? ((origTris - workingTris.length) / origTris) * 100 : 0;
  const archiveSavingsPct = origStlBytes > 0 ? ((origStlBytes - gzipBytes.byteLength) / origStlBytes) * 100 : 0;
  const elapsedMs = Number((performance.now() - t0).toFixed(2));

  return {
    compressedGroup,
    stlBytes,
    gzipBytes,
    zipBytes,
    zipBlob,
    stats: {
      origTris,
      finalTris: workingTris.length,
      origVertices,
      finalVertices: uniqueVerts,
      origStlBytes,
      compressedStlBytes: stlBytes.byteLength,
      gzipBytesCount: gzipBytes.byteLength,
      zipBytesCount: zipBlob.size,
      meshReductionPct: Number(meshReductionPct.toFixed(1)),
      archiveSavingsPct: Number(archiveSavingsPct.toFixed(1)),
      volumeBeforeMm3: Number(volBefore.toFixed(2)),
      volumeAfterMm3: Number(volAfter.toFixed(2)),
      volumeDriftPct: Number(driftPct.toFixed(2)),
      elapsedMs,
    },
  };
}
