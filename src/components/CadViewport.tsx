import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { Crosshair, Eye, EyeOff, RefreshCw, RotateCw, Ruler, Scissors, X } from 'lucide-react';
import {
  JewelryParams,
  METALS,
  getActiveBangleDiameterMm,
  getActiveRingDiameterMm,
} from '../data/jewelryRegistry';
import {
  ViewportRenderMode,
  buildJewelryGroup,
} from '../engine/jewelryGeometry';
import { MeshAuditReport, auditThreeObject } from '../engine/meshAudit';

export interface CadViewportHandle {
  getExportGroup: () => THREE.Object3D | null;
  buildHighPrecisionExportGroup: () => THREE.Object3D;
}

interface CadViewportProps {
  params: JewelryParams;
  isCriticalThin: boolean;
  metalWeightGrams: number;
  stoneDiameterMm: number;
  castabilityPassed: boolean;
  shrinkageScaledFactor?: number;
  customPreview?: { group: THREE.Group; label: string } | null;
  onExitCustomPreview?: () => void;
  onKernelAudit?: (audit: MeshAuditReport, buildMs: number) => void;
  pendingRebuildCount?: number;
  deferredMode?: boolean;
  onToggleDeferredMode?: () => void;
  onTriggerRebuild?: () => void;
}

type CameraPreset = 'perspective' | 'top' | 'front' | 'profile';

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.04,
      size / 2,
      size / 2,
      size * 0.48
    );
    grad.addColorStop(0, 'rgba(0,0,0,0.55)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.18)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeObjectTree(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
    }
  });
}

export const CadViewport = forwardRef<CadViewportHandle, CadViewportProps>(
  function CadViewport(
    {
      params,
      isCriticalThin,
      metalWeightGrams,
      stoneDiameterMm,
      castabilityPassed,
      shrinkageScaledFactor = 1,
      customPreview,
      onExitCustomPreview,
      onKernelAudit,
      pendingRebuildCount = 0,
      deferredMode = false,
      onToggleDeferredMode,
      onTriggerRebuild,
    },
    ref
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const jewelryGroupRef = useRef<THREE.Group | null>(null);
    const measureGroupRef = useRef<THREE.Group | null>(null);
    const measurePointsRef = useRef<THREE.Vector3[]>([]);
    const measureModeRef = useRef<boolean>(false);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const shadowPlaneRef = useRef<THREE.Mesh | null>(null);
    const isSoftwareGlRef = useRef<boolean>(false);
    const requestRenderRef = useRef<() => void>(() => {});
    const targetCamPosRef = useRef<THREE.Vector3 | null>(null);
    const explodeValueRef = useRef<number>(0);
    const explodeTargetRef = useRef<number>(0);
    const turntableRef = useRef<boolean>(false);
    const boundingRadiusRef = useRef<number>(18);
    const onKernelAuditRef = useRef(onKernelAudit);
    onKernelAuditRef.current = onKernelAudit;

    const [renderMode, setRenderMode] = useState<ViewportRenderMode>('studio');
    const [explodePct, setExplodePct] = useState<number>(0);
    const [turntable, setTurntable] = useState<boolean>(false);
    const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
    const [activePreset, setActivePreset] = useState<CameraPreset>('perspective');
    const [contextLost, setContextLost] = useState<boolean>(false);
    const [cutawayEnabled, setCutawayEnabled] = useState<boolean>(false);
    const [cutawayOffsetMm, setCutawayOffsetMm] = useState<number>(0);
    const [caliperHudOpen, setCaliperHudOpen] = useState<boolean>(false);
    const [measureMode, setMeasureMode] = useState<boolean>(false);
    const [measureCount, setMeasureCount] = useState<number>(0);
    const [measureResult, setMeasureResult] = useState<{
      distanceMm: number;
      dx: number;
      dy: number;
      dz: number;
    } | null>(null);
    const [waxPreview, setWaxPreview] = useState<boolean>(false);
    const clipPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0));

    measureModeRef.current = measureMode;

    const clearMeasurement = () => {
      measurePointsRef.current = [];
      setMeasureCount(0);
      setMeasureResult(null);
      if (measureGroupRef.current) {
        while (measureGroupRef.current.children.length > 0) {
          const child = measureGroupRef.current.children[0];
          measureGroupRef.current.remove(child);
          disposeObjectTree(child);
        }
      }
      requestRenderRef.current();
    };

    useImperativeHandle(ref, () => ({
      getExportGroup: () => jewelryGroupRef.current,
      buildHighPrecisionExportGroup: () => {
        if (customPreview && jewelryGroupRef.current) {
          return jewelryGroupRef.current;
        }
        return buildJewelryGroup(
          params,
          'studio',
          isSoftwareGlRef.current,
          false,
          params.accuracy_level === 'nano' || params.accuracy_level === 'ultra' ? 'ultra' : 'standard'
        );
      },
    }));

    // Initialize WebGL Scene once
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareWebGL();
      isSoftwareGlRef.current = isSoftwareGl;

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      renderer.localClippingEnabled = true;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setSize(container.clientWidth, container.clientHeight);
      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
        requestRenderRef.current();
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x0b0d10);
      scene.fog = new THREE.FogExp2(0x0b0d10, 0.0022);
      sceneRef.current = scene;

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(
        38,
        Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
        0.1,
        1500
      );
      camera.position.set(28, 22, 34);
      cameraRef.current = camera;

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.minDistance = 8;
      controls.maxDistance = 420;
      controlsRef.current = controls;

      // Studio 3-point warm/cool lighting
      const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
      keyLight.position.set(35, 55, 40);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);

      const hemi = new THREE.HemisphereLight(0xdbeafe, 0x18181b, 0.85);
      scene.add(hemi);

      const rimLight = new THREE.DirectionalLight(0xe0f2fe, 1.35);
      rimLight.position.set(-40, 28, -45);
      scene.add(rimLight);

      if (!isSoftwareGl) {
        RectAreaLightUniformsLib.init();
        const softboxTop = new THREE.RectAreaLight(0xffffff, 2.5, 45, 25);
        softboxTop.position.set(0, 60, 15);
        softboxTop.lookAt(0, 0, 0);
        scene.add(softboxTop);
      }

      // Precision mm reference grid + contact shadow plane
      const grid = new THREE.GridHelper(160, 32, 0x27272a, 0x18181b);
      grid.position.y = -18;
      scene.add(grid);

      const shadowGeo = new THREE.PlaneGeometry(60, 60);
      shadowGeo.rotateX(-Math.PI / 2);
      const shadowMat = new THREE.MeshBasicMaterial({
        map: createContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.6,
      });
      const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
      shadowPlane.position.y = -17.95;
      scene.add(shadowPlane);
      shadowPlaneRef.current = shadowPlane;

      const measureGroup = new THREE.Group();
      measureGroup.name = 'laser_caliper_overlay';
      scene.add(measureGroup);
      measureGroupRef.current = measureGroup;

      let frameId = 0;
      let renderBusy = false;
      let renderDirty = false;
      let lastTime = performance.now();

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      function requestRender() {
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame((now) => {
          renderDirty = false;
          const dt = Math.min(0.1, (now - lastTime) / 1000);
          lastTime = now;

          let needsAnother = false;

          if (Math.abs(explodeValueRef.current - explodeTargetRef.current) > 0.002) {
            explodeValueRef.current = THREE.MathUtils.damp(
              explodeValueRef.current,
              explodeTargetRef.current,
              8,
              dt
            );
            const grp = jewelryGroupRef.current;
            if (grp) {
              grp.traverse((child) => {
                if (child.userData.basePos && child.userData.explodeVec) {
                  child.position
                    .copy(child.userData.basePos)
                    .addScaledVector(child.userData.explodeVec, explodeValueRef.current);
                }
              });
            }
            needsAnother = true;
          }

          if (targetCamPosRef.current) {
            camera.position.lerp(targetCamPosRef.current, 1 - Math.exp(-7 * dt));
            if (camera.position.distanceTo(targetCamPosRef.current) < 0.08) {
              camera.position.copy(targetCamPosRef.current);
              targetCamPosRef.current = null;
            } else {
              needsAnother = true;
            }
          }

          if (turntableRef.current && jewelryGroupRef.current) {
            jewelryGroupRef.current.rotation.y += dt * 0.55;
            needsAnother = true;
          }

          controls.update();
          renderer.render(scene, camera);

          const done = () => {
            renderBusy = false;
            if (renderDirty || needsAnother) requestRender();
          };
          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      }

      requestRenderRef.current = requestRender;

      controls.addEventListener('start', () => {
        targetCamPosRef.current = null;
      });
      controls.addEventListener('change', () => {
        requestRender();
      });

      const handleResize = () => {
        if (!container) return;
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      };

      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);

      const raycaster = new THREE.Raycaster();
      const pointerDownPos = { x: 0, y: 0 };
      const handlePointerDown = (ev: PointerEvent) => {
        pointerDownPos.x = ev.clientX;
        pointerDownPos.y = ev.clientY;
      };
      const handlePointerUp = (ev: PointerEvent) => {
        if (!measureModeRef.current || ev.button !== 0) return;
        if (Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y) > 4) return;
        const grp = jewelryGroupRef.current;
        const mGrp = measureGroupRef.current;
        if (!grp || !mGrp) return;

        const rect = renderer.domElement.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((ev.clientX - rect.left) / rect.width) * 2 - 1,
          -((ev.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObject(grp, true);
        if (hits.length === 0) return;

        const hitPt = hits[0].point.clone();
        if (measurePointsRef.current.length >= 2) {
          measurePointsRef.current = [];
          while (mGrp.children.length > 0) {
            const c = mGrp.children[0];
            mGrp.remove(c);
            disposeObjectTree(c);
          }
          setMeasureResult(null);
        }

        measurePointsRef.current.push(hitPt);
        setMeasureCount(measurePointsRef.current.length);

        const pinGeo = new THREE.SphereGeometry(0.28, 12, 12);
        const pinMat = new THREE.MeshBasicMaterial({
          color: measurePointsRef.current.length === 1 ? 0xd4af37 : 0x38bdf8,
          depthTest: false,
        });
        const pin = new THREE.Mesh(pinGeo, pinMat);
        pin.position.copy(hitPt);
        pin.renderOrder = 999;
        mGrp.add(pin);

        if (measurePointsRef.current.length === 2) {
          const [p1, p2] = measurePointsRef.current;
          const lineGeo = new THREE.BufferGeometry().setFromPoints([p1, p2]);
          const lineMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, depthTest: false });
          const line = new THREE.Line(lineGeo, lineMat);
          line.renderOrder = 998;
          mGrp.add(line);
          setMeasureResult({
            distanceMm: Number(p1.distanceTo(p2).toFixed(4)),
            dx: Number(Math.abs(p2.x - p1.x).toFixed(3)),
            dy: Number(Math.abs(p2.y - p1.y).toFixed(3)),
            dz: Number(Math.abs(p2.z - p1.z).toFixed(3)),
          });
        }
        requestRender();
      };
      renderer.domElement.addEventListener('pointerdown', handlePointerDown);
      renderer.domElement.addEventListener('pointerup', handlePointerUp);

      return () => {
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        controls.dispose();
        renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
        renderer.domElement.removeEventListener('pointerup', handlePointerUp);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
        if (jewelryGroupRef.current) {
          disposeObjectTree(jewelryGroupRef.current);
        }
        if (measureGroupRef.current) {
          disposeObjectTree(measureGroupRef.current);
        }
        envTex.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, []);

    // Rebuild procedural 3D jewelry assembly or render custom uploaded CAD mesh
    useEffect(() => {
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      if (!scene || !camera || !controls) return;

      const tStart = performance.now();
      const prevYRot = jewelryGroupRef.current ? jewelryGroupRef.current.rotation.y : 0;
      if (jewelryGroupRef.current && jewelryGroupRef.current !== customPreview?.group) {
        scene.remove(jewelryGroupRef.current);
        disposeObjectTree(jewelryGroupRef.current);
      } else if (jewelryGroupRef.current) {
        scene.remove(jewelryGroupRef.current);
      }

      let nextGroup: THREE.Group;
      if (customPreview) {
        nextGroup = customPreview.group.clone();
        const metalSpec = METALS[params.metal] || METALS['22k_indian_916'];
        const customColor =
          renderMode === 'heatmap'
            ? (isCriticalThin ? 0xef4444 : 0x10b981)
            : params.finish === 'rhodium_plated'
            ? 0xeef1f6
            : new THREE.Color(metalSpec.hexColor).getHex();
        const customRough =
          renderMode === 'heatmap'
            ? 0.35
            : THREE.MathUtils.clamp(
                metalSpec.roughness +
                  (params.finish === 'matte'
                    ? 0.24
                    : params.finish === 'sandblasted'
                    ? 0.32
                    : params.finish === 'brushed'
                    ? 0.16
                    : 0),
                0.06,
                0.65
              );
        nextGroup.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const m = child as THREE.Mesh;
            m.material = new THREE.MeshPhysicalMaterial({
              color: customColor,
              metalness: renderMode === 'heatmap' ? 0.15 : metalSpec.metalness,
              roughness: customRough,
              emissive: renderMode === 'heatmap' ? (isCriticalThin ? 0x7f1d1d : 0x064e3b) : 0x000000,
              emissiveIntensity: renderMode === 'heatmap' ? 0.35 : 0,
              wireframe: renderMode === 'wireframe',
              side: THREE.DoubleSide,
            });
          }
        });
      } else {
        nextGroup = buildJewelryGroup(
          params,
          renderMode,
          isSoftwareGlRef.current,
          isCriticalThin
        );
      }

      nextGroup.rotation.y = prevYRot;

      const box = new THREE.Box3().setFromObject(nextGroup);
      const center = new THREE.Vector3();
      const size = new THREE.Vector3();
      if (!box.isEmpty()) {
        box.getCenter(center);
        box.getSize(size);
        nextGroup.position.sub(center);
      }

      nextGroup.traverse((child) => {
        if (child.userData.basePos && child.userData.explodeVec) {
          child.position
            .copy(child.userData.basePos)
            .addScaledVector(child.userData.explodeVec, explodeValueRef.current);
        }
      });

      nextGroup.scale.setScalar(waxPreview && shrinkageScaledFactor > 1 ? shrinkageScaledFactor : 1);
      scene.add(nextGroup);
      jewelryGroupRef.current = nextGroup;
      if (measurePointsRef.current.length > 0) {
        clearMeasurement();
      }

      const radius = Math.max(10, size.length() * 0.65);
      boundingRadiusRef.current = radius;

      if (shadowPlaneRef.current) {
        shadowPlaneRef.current.position.y = -size.y / 2 - 4;
        const s = Math.max(1, radius / 12);
        shadowPlaneRef.current.scale.set(s, 1, s);
      }

      const currentDist = camera.position.length();
      const idealDist = radius * 2.35;
      if (Math.abs(currentDist - idealDist) > idealDist * 0.45) {
        const dir = camera.position.clone().normalize();
        targetCamPosRef.current = dir.multiplyScalar(idealDist);
      }

      const audit = auditThreeObject(nextGroup, params.accuracy_level, Boolean(customPreview));
      const buildMs = Math.max(0.2, Number((performance.now() - tStart).toFixed(1)));
      onKernelAuditRef.current?.(audit, buildMs);

      requestRenderRef.current();
    }, [params, renderMode, isCriticalThin, customPreview]);

    // Sync Cast Wax Shrinkage Preview scale live without full mesh rebuild
    useEffect(() => {
      if (!jewelryGroupRef.current) return;
      jewelryGroupRef.current.scale.setScalar(waxPreview && shrinkageScaledFactor > 1 ? shrinkageScaledFactor : 1);
      requestRenderRef.current();
    }, [waxPreview, shrinkageScaledFactor]);

    // Update interactive cross-section clipping plane on jewelry meshes
    useEffect(() => {
      clipPlaneRef.current.constant = cutawayOffsetMm;
      const grp = jewelryGroupRef.current;
      if (!grp) return;
      grp.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          m.clippingPlanes = cutawayEnabled ? [clipPlaneRef.current] : [];
          m.clipShadows = cutawayEnabled;
          m.needsUpdate = true;
        }
      });
      requestRenderRef.current();
    }, [cutawayEnabled, cutawayOffsetMm, params, renderMode, customPreview]);

    const applyPreset = (preset: CameraPreset) => {
      setActivePreset(preset);
      const d = boundingRadiusRef.current * 2.35;
      if (preset === 'perspective') targetCamPosRef.current = new THREE.Vector3(d * 0.65, d * 0.5, d * 0.78);
      if (preset === 'top') targetCamPosRef.current = new THREE.Vector3(0, d * 1.15, 0.01);
      if (preset === 'front') targetCamPosRef.current = new THREE.Vector3(0, 0, d * 1.15);
      if (preset === 'profile') targetCamPosRef.current = new THREE.Vector3(d * 1.15, 0, 0);
      requestRenderRef.current();
    };

    const handleExplodeChange = (val: number) => {
      setExplodePct(val);
      explodeTargetRef.current = val / 100;
      requestRenderRef.current();
    };

    const handleTurntableToggle = () => {
      const next = !turntable;
      setTurntable(next);
      turntableRef.current = next;
      requestRenderRef.current();
    };

    const isBangleLike =
      params.jewelry_type === 'bangle' ||
      params.jewelry_type === 'cuff_bracelet';
    const activeInnerD = isBangleLike
      ? getActiveBangleDiameterMm(params)
      : params.jewelry_type === 'armlet'
      ? (params.arm_circumference_cm * 10) / Math.PI
      : params.jewelry_type === 'nose_ring'
      ? params.bangle_diameter_mm
      : getActiveRingDiameterMm(params);
    const activeOuterD = activeInnerD + params.wall_thickness_mm * 2;
    const decDigits = params.accuracy_level === 'nano' || caliperHudOpen ? 9 : 3;

    return (
      <div className="relative w-full h-full overflow-hidden bg-[#0B0D10]">
        <div ref={mountRef} className="w-full h-full" />

        {contextLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0B0D10]/90 text-zinc-200 text-sm">
            WebGL viewport restoring context...
          </div>
        )}

        {/* Top-left minimal dimensional readout */}
        <div className="pointer-events-none absolute top-4 left-4 z-10 flex flex-col gap-1.5">
          <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono-nums">
            <span className="text-zinc-200 font-medium">{metalWeightGrams.toFixed(2)} g</span>
            <span aria-hidden="true">·</span>
            <span>{params.stone_present ? `${stoneDiameterMm.toFixed(2)} mm stone` : 'Metal-only'}</span>
            <span aria-hidden="true">·</span>
            <span className={castabilityPassed ? 'text-emerald-400' : 'text-amber-400'}>
              {castabilityPassed ? 'Castable' : 'Constraint alert'}
            </span>
            {waxPreview && shrinkageScaledFactor > 1 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-sky-400">Wax Scale {shrinkageScaledFactor.toFixed(4)}×</span>
              </>
            )}
          </div>
          <div className="text-[11px] text-zinc-500 font-mono-nums">
            {measureMode
              ? 'Laser Caliper active · Click two surface points on 3D mesh'
              : 'Drag to orbit · Scroll to zoom · Right-drag to pan'}
          </div>
          {(measureMode || measureResult) && (
            <div className="pointer-events-auto inline-flex items-center gap-2.5 self-start px-3 py-1.5 rounded-md bg-[#11141A]/95 border border-sky-400/40 text-[11px] font-mono-nums text-zinc-100 shadow-lg">
              <Crosshair className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              {measureResult ? (
                <span>
                  Span <strong className="text-sky-300">{measureResult.distanceMm.toFixed(4)} mm</strong> · ΔX {measureResult.dx} · ΔY {measureResult.dy} · ΔZ {measureResult.dz}
                </span>
              ) : (
                <span className="text-zinc-300">
                  {measureCount === 1 ? 'Point A locked — click Point B' : 'Pick Point A on mesh'}
                </span>
              )}
              {(measureCount > 0 || measureResult) && (
                <button
                  type="button"
                  onClick={clearMeasurement}
                  className="text-zinc-400 hover:text-white underline ml-1"
                >
                  Clear
                </button>
              )}
            </div>
          )}
        </div>

        {/* Top-right 1e-9 mm Caliper HUD when toggled or in Nano precision */}
        {(caliperHudOpen || params.accuracy_level === 'nano') && !customPreview && (
          <div className="pointer-events-none absolute top-4 right-4 z-10 w-64 rounded-lg bg-[#11141A]/90 border border-[#D4AF37]/35 px-3 py-2.5 text-[11px] font-mono-nums shadow-xl space-y-1">
            <div className="flex items-center justify-between text-[#E5C158] font-semibold border-b border-white/10 pb-1">
              <span>Metrological Caliper HUD</span>
              <span>{params.size_standard === 'IN' ? 'IS / Aana' : 'US'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Inner Ø</span>
              <span className="text-zinc-100">{activeInnerD.toFixed(decDigits)} mm</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Outer Ø</span>
              <span className="text-zinc-100">{activeOuterD.toFixed(decDigits)} mm</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Min Wall / Shank</span>
              <span className="text-emerald-400">{params.wall_thickness_mm.toFixed(decDigits)} mm</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Band Width</span>
              <span className="text-zinc-100">{params.band_width_mm.toFixed(4)} mm</span>
            </div>
          </div>
        )}

        {/* Custom Imported Mesh Banner */}
        {customPreview && (
          <div className="absolute top-4 right-4 z-10 flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#14171D] border border-[#D4AF37]/50 text-xs text-zinc-100">
            <span className="truncate max-w-[180px]">Inspecting: {customPreview.label}</span>
            {onExitCustomPreview && (
              <button
                type="button"
                onClick={onExitCustomPreview}
                className="text-zinc-400 hover:text-white p-0.5"
                aria-label="Return to parametric model"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Deferred Rebuild Action Bar (MatrixGold Dynamic Power pattern) */}
        {pendingRebuildCount > 0 && onTriggerRebuild && (
          <div className="absolute top-14 left-1/2 -translate-x-1/2 z-10">
            <button
              type="button"
              onClick={onTriggerRebuild}
              className="flex items-center gap-2 px-4 py-2 rounded-md bg-[#D4AF37] hover:bg-[#E5C158] text-zinc-950 font-semibold text-xs shadow-xl transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Rebuild Geometry ({pendingRebuildCount} pending edit{pendingRebuildCount > 1 ? 's' : ''})</span>
            </button>
          </div>
        )}

        {/* Collapsible Bottom Control Dock */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center max-w-[95vw]">
          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            className="mb-1.5 flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium text-zinc-300 bg-[#14171D] border border-white/10 rounded-t-md hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {dockCollapsed ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{dockCollapsed ? 'Show Controls' : 'Hide Controls'}</span>
          </button>

          {!dockCollapsed && (
            <div className="flex flex-wrap items-center justify-center gap-3 px-4 py-2.5 bg-[#14171D] border border-white/10 rounded-lg shadow-2xl">
              <div className="flex items-center gap-1 p-0.5 bg-[#0B0D10] rounded-md border border-white/5">
                {(['studio', 'wireframe', 'heatmap'] as ViewportRenderMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setRenderMode(mode)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      renderMode === mode
                        ? 'bg-[#D4AF37] text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {mode === 'studio' ? 'Studio PBR' : mode === 'wireframe' ? 'Mesh Wire' : 'Wall Guard'}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-0.5 bg-[#0B0D10] rounded-md border border-white/5">
                {(['perspective', 'top', 'front', 'profile'] as CameraPreset[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors capitalize whitespace-nowrap shrink-0 ${
                      activePreset === p
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-300 whitespace-nowrap shrink-0">
                <span>Explode</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={explodePct}
                  onChange={(e) => handleExplodeChange(Number(e.target.value))}
                  className="w-20 accent-[#D4AF37] cursor-pointer"
                />
                <span className="w-8 text-right font-mono-nums text-zinc-400">{explodePct}%</span>
              </label>

              <button
                type="button"
                onClick={() => setCutawayEnabled((v) => !v)}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  cutawayEnabled
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-[#0B0D10] border-white/10 text-zinc-300 hover:text-white'
                }`}
                title="Slice 3D solid to inspect inner wall thickness & diamond culet seat"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Slice</span>
              </button>

              {cutawayEnabled && (
                <input
                  type="range"
                  min={-15}
                  max={15}
                  step={0.25}
                  value={cutawayOffsetMm}
                  onChange={(e) => setCutawayOffsetMm(Number(e.target.value))}
                  className="w-20 accent-amber-400 cursor-pointer"
                  title={`Cutaway plane X = ${cutawayOffsetMm} mm`}
                />
              )}

              <button
                type="button"
                onClick={() => setCaliperHudOpen((v) => !v)}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  caliperHudOpen || params.accuracy_level === 'nano'
                    ? 'bg-[#D4AF37]/20 border-[#D4AF37]/50 text-[#E5C158]'
                    : 'bg-[#0B0D10] border-white/10 text-zinc-300 hover:text-white'
                }`}
                title="Toggle 9-decimal 0.000000001 mm dimensional caliper HUD"
              >
                <Ruler className="w-3.5 h-3.5" />
                <span>1e-9 HUD</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !measureMode;
                  setMeasureMode(next);
                  if (!next && measurePointsRef.current.length === 1) {
                    clearMeasurement();
                  }
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  measureMode
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                    : 'bg-[#0B0D10] border-white/10 text-zinc-300 hover:text-white'
                }`}
                title="Point-to-point 3D laser distance caliper on jewelry surface"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Measure</span>
              </button>

              {shrinkageScaledFactor > 1 && (
                <button
                  type="button"
                  onClick={() => setWaxPreview((v) => !v)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    waxPreview
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                      : 'bg-[#0B0D10] border-white/10 text-zinc-300 hover:text-white'
                  }`}
                  title="Preview enlarged wax tree print compensation before metal casting shrinkage"
                >
                  Wax Scale
                </button>
              )}

              <button
                type="button"
                onClick={handleTurntableToggle}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  turntable
                    ? 'bg-[#D4AF37]/20 border-[#D4AF37]/50 text-[#E5C158]'
                    : 'bg-[#0B0D10] border-white/10 text-zinc-300 hover:text-white'
                }`}
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>360°</span>
              </button>

              {onToggleDeferredMode && (
                <button
                  type="button"
                  onClick={onToggleDeferredMode}
                  title="Switch between Live instant rebuild (<=16ms) and MatrixGold-style Deferred batch rebuild"
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    deferredMode
                      ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                      : 'bg-[#0B0D10] border-white/10 text-zinc-300 hover:text-white'
                  }`}
                >
                  {deferredMode ? 'Deferred' : 'Live'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
);
