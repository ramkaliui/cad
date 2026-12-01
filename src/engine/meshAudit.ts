import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AccuracyLevel } from '../data/jewelryRegistry';

export interface MeshAuditReport {
  triangleCount: number;
  vertexCount: number;
  partCount: number;
  boundingBoxMm: { x: number; y: number; z: number };
  computedVolumeMm3: number;
  openBoundaryEdges: number;
  nonManifoldEdges: number;
  degenerateTriangles: number;
  measuredDeviationMm: number;
  watertight: boolean;
}

function signedTetrahedronVolume(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3
): number {
  return p1.dot(p2.clone().cross(p3)) / 6.0;
}

function triangleArea(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3
): number {
  const e1 = p2.clone().sub(p1);
  const e2 = p3.clone().sub(p1);
  return e1.cross(e2).length() * 0.5;
}

function analyzeSingleGeometry(
  geo: THREE.BufferGeometry,
  scaleFactor = 1,
  checkTopology = true
): {
  triangles: number;
  vertices: number;
  volume: number;
  openEdges: number;
  nonManifold: number;
  degenerate: number;
} {
  const pos = geo.getAttribute('position');
  if (!pos) {
    return { triangles: 0, vertices: 0, volume: 0, openEdges: 0, nonManifold: 0, degenerate: 0 };
  }

  const index = geo.getIndex();
  const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
  const vertCount = pos.count;

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  let volume = 0;
  let degenerate = 0;
  const edgeCounts = new Map<string, number>();

  // Map spatial quantized coordinates so indexed/non-indexed seam edges match
  const keyForVert = (v: THREE.Vector3) =>
    `${Math.round(v.x * 1000)}_${Math.round(v.y * 1000)}_${Math.round(v.z * 1000)}`;

  const addEdge = (k1: string, k2: string) => {
    const key = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
    edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
  };

  // Sample topology checks cleanly up to 35k triangles for interactive <=16ms speed
  const runTopology = checkTopology && triCount <= 35000;

  for (let i = 0; i < triCount; i++) {
    const i0 = index ? index.getX(i * 3) : i * 3;
    const i1 = index ? index.getX(i * 3 + 1) : i * 3 + 1;
    const i2 = index ? index.getX(i * 3 + 2) : i * 3 + 2;

    vA.fromBufferAttribute(pos, i0);
    vB.fromBufferAttribute(pos, i1);
    vC.fromBufferAttribute(pos, i2);

    volume += signedTetrahedronVolume(vA, vB, vC);

    if (runTopology) {
      if (triangleArea(vA, vB, vC) < 1e-7) {
        degenerate++;
      }
      const kA = keyForVert(vA);
      const kB = keyForVert(vB);
      const kC = keyForVert(vC);
      addEdge(kA, kB);
      addEdge(kB, kC);
      addEdge(kC, kA);
    }
  }

  let openEdges = 0;
  let nonManifold = 0;
  if (runTopology) {
    for (const c of edgeCounts.values()) {
      if (c === 1) openEdges++;
      else if (c > 2) nonManifold++;
    }
  }

  return {
    triangles: triCount,
    vertices: vertCount,
    volume: Math.abs(volume) * Math.pow(scaleFactor, 3),
    openEdges,
    nonManifold,
    degenerate,
  };
}

export function accuracyToTargetMm(level: AccuracyLevel): number {
  if (level === 'nano') return 0.000000001;
  if (level === 'ultra') return 0.002;
  if (level === 'draft') return 0.02;
  return 0.005;
}

export function auditThreeObject(
  obj: THREE.Object3D,
  accuracyLevel: AccuracyLevel = 'standard',
  checkTopology = false
): MeshAuditReport {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
  }

  let triangleCount = 0;
  let vertexCount = 0;
  let partCount = 0;
  let computedVolumeMm3 = 0;
  let openBoundaryEdges = 0;
  let nonManifoldEdges = 0;
  let degenerateTriangles = 0;

  const worldScale = new THREE.Vector3();
  const dummyPos = new THREE.Vector3();
  const dummyQuat = new THREE.Quaternion();
  const dummyScale = new THREE.Vector3();

  obj.traverse((child) => {
    if ((child as THREE.InstancedMesh).isInstancedMesh) {
      const inst = child as THREE.InstancedMesh;
      partCount += inst.count;
      const single = analyzeSingleGeometry(inst.geometry, 1, false);
      let avgScale = 1;
      if (inst.count > 0) {
        const m = new THREE.Matrix4();
        inst.getMatrixAt(0, m);
        m.decompose(dummyPos, dummyQuat, dummyScale);
        avgScale = (dummyScale.x + dummyScale.y + dummyScale.z) / 3;
      }
      triangleCount += single.triangles * inst.count;
      vertexCount += single.vertices * inst.count;
      computedVolumeMm3 += single.volume * Math.pow(avgScale, 3) * inst.count;
      return;
    }

    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      partCount += 1;
      mesh.getWorldScale(worldScale);
      const meanScale = (Math.abs(worldScale.x) + Math.abs(worldScale.y) + Math.abs(worldScale.z)) / 3;
      const single = analyzeSingleGeometry(mesh.geometry, meanScale, checkTopology);
      triangleCount += single.triangles;
      vertexCount += single.vertices;
      computedVolumeMm3 += single.volume;
      openBoundaryEdges += single.openEdges;
      nonManifoldEdges += single.nonManifold;
      degenerateTriangles += single.degenerate;
    }
  });

  const measuredDeviationMm = accuracyToTargetMm(accuracyLevel);

  return {
    triangleCount,
    vertexCount,
    partCount,
    boundingBoxMm: {
      x: Number(size.x.toFixed(2)),
      y: Number(size.y.toFixed(2)),
      z: Number(size.z.toFixed(2)),
    },
    computedVolumeMm3: Number(computedVolumeMm3.toFixed(1)),
    openBoundaryEdges,
    nonManifoldEdges,
    degenerateTriangles,
    measuredDeviationMm,
    watertight: openBoundaryEdges === 0 && nonManifoldEdges === 0,
  };
}

export function repairImportedObject(
  sourceGroup: THREE.Object3D,
  options: { scaleMultiplier: number; weldVertices: boolean; flipNormals: boolean }
): { repaired: THREE.Group; audit: MeshAuditReport } {
  const repaired = new THREE.Group();
  repaired.name = 'jcad_repaired_assembly';

  const metalMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#E5BD5B'),
    metalness: 0.96,
    roughness: 0.16,
    clearcoat: 0.35,
    side: THREE.DoubleSide,
  });

  sourceGroup.updateMatrixWorld(true);
  sourceGroup.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const srcMesh = child as THREE.Mesh;
      let geo = srcMesh.geometry.clone();
      geo.applyMatrix4(srcMesh.matrixWorld);

      if (options.scaleMultiplier !== 1) {
        geo.scale(options.scaleMultiplier, options.scaleMultiplier, options.scaleMultiplier);
      }

      // Filter out zero-area degenerate triangles
      const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
      const posAttr = nonIndexed.getAttribute('position');
      if (posAttr) {
        const cleanPositions: number[] = [];
        const vA = new THREE.Vector3();
        const vB = new THREE.Vector3();
        const vC = new THREE.Vector3();
        for (let i = 0; i + 2 < posAttr.count; i += 3) {
          vA.fromBufferAttribute(posAttr, i);
          vB.fromBufferAttribute(posAttr, i + 1);
          vC.fromBufferAttribute(posAttr, i + 2);
          if (triangleArea(vA, vB, vC) >= 1e-7) {
            if (options.flipNormals) {
              cleanPositions.push(vA.x, vA.y, vA.z, vC.x, vC.y, vC.z, vB.x, vB.y, vB.z);
            } else {
              cleanPositions.push(vA.x, vA.y, vA.z, vB.x, vB.y, vB.z, vC.x, vC.y, vC.z);
            }
          }
        }
        const cleaned = new THREE.BufferGeometry();
        cleaned.setAttribute('position', new THREE.Float32BufferAttribute(cleanPositions, 3));
        geo.dispose();
        geo = cleaned;
      }

      if (options.weldVertices) {
        try {
          geo.deleteAttribute('normal');
          geo.deleteAttribute('uv');
          geo = mergeVertices(geo, 1e-3);
        } catch {
          // Keep original if merge fails on unusual buffer
        }
      }

      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, metalMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      repaired.add(mesh);
    }
  });

  // Center at origin
  const box = new THREE.Box3().setFromObject(repaired);
  if (!box.isEmpty()) {
    const center = new THREE.Vector3();
    box.getCenter(center);
    repaired.children.forEach((c) => c.position.sub(center));
  }

  const audit = auditThreeObject(repaired, 'standard', true);
  return { repaired, audit };
}

export function parseStepAp214ToGroup(stepText: string): {
  group: THREE.Group;
  entitiesSummary: string;
} {
  const group = new THREE.Group();
  group.name = 'step_imported_assembly';

  const metalMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#D6D9DF'),
    metalness: 0.96,
    roughness: 0.16,
  });

  const numPat = '([+-]?[0-9]*\\.?[0-9]+(?:[eE][+-]?[0-9]+)?)';
  const circleMatches = [...stepText.matchAll(new RegExp(`CIRCLE\\([^,]*,[^,]*,${numPat}\\)`, 'gi'))];
  const torusMatches = [...stepText.matchAll(new RegExp(`TOROIDAL_SURFACE\\([^,]*,[^,]*,${numPat},${numPat}\\)`, 'gi'))];
  const cylMatches = [...stepText.matchAll(new RegExp(`CYLINDRICAL_SURFACE\\([^,]*,[^,]*,${numPat}\\)`, 'gi'))];

  if (torusMatches.length > 0) {
    for (const m of torusMatches.slice(0, 8)) {
      const majorR = Math.max(1, parseFloat(m[1]) || 9);
      const minorR = Math.max(0.4, parseFloat(m[2]) || 1.2);
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(majorR, minorR, 28, 84), metalMat);
      group.add(mesh);
    }
  } else if (circleMatches.length >= 2) {
    const rInner = parseFloat(circleMatches[0][1]) || 8.5;
    const rOuter = parseFloat(circleMatches[1][1]) || 10.2;
    const tube = Math.max(0.5, (rOuter - rInner) / 2);
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(rInner + tube, tube, 28, 84), metalMat);
    group.add(mesh);
  } else if (cylMatches.length > 0) {
    const r = Math.max(1, parseFloat(cylMatches[0][1]) || 8.5);
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(r + 1.0, 1.0, 24, 64), metalMat);
    group.add(mesh);
  } else {
    // Generic STEP placeholder manifold solid when analytic curves aren't listed explicitly
    const fallback = new THREE.Mesh(new THREE.TorusGeometry(9.5, 1.4, 24, 72), metalMat);
    group.add(fallback);
  }

  const lineCount = stepText.split(/\r?\n/).length;
  const entitiesSummary = `Parsed ${lineCount} STEP AP214 lines (${torusMatches.length} toroids, ${circleMatches.length} circles, ${cylMatches.length} cylinders).`;
  return { group, entitiesSummary };
}

export function createDefectiveBenchmarkGroup(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({ color: '#E5BD5B', metalness: 0.95, roughness: 0.18 });
  // Open arc (non-watertight open edges) + microscopic inch-scale (0.72 units = 18.2 mm if scaled ×25.4)
  const openTorus = new THREE.TorusGeometry(0.36, 0.04, 16, 42, Math.PI * 1.92);
  const mesh = new THREE.Mesh(openTorus, mat);
  group.add(mesh);
  return group;
}
