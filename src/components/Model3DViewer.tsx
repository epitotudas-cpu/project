import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  Box,
  RotateCcw,
  Maximize2,
  Minimize2,
  Play,
  Pause,
  Lock,
  Unlock,
  AlertTriangle,
  RefreshCw,
  Scissors,
  ChevronLeft,
  ChevronRight,
  Camera,
} from 'lucide-react';
import type * as THREE from 'three';
import { sanitizeExternalUrl } from '../lib/urlUtils';
import {
  applyCameraPoseOffset,
  computeExplodeOffsets,
  getClippingPlaneNormalAndConstant,
  getDisplayPosition,
  sanitizeClippingPlanes,
  sanitizeEducationalViews,
  type Model3DCameraPose,
  type Model3DExplodeConfig,
  type Model3DSceneObject,
  type Model3DSceneProject,
  type Model3DVec3,
} from '../lib/model3dScene';

const ALLOWED_MODEL_HOST = 'models.epitotudas.hu';
const DRACO_DECODER_PATH = '/draco/gltf/';
const MODEL_FETCH_TIMEOUT_MS = 30_000;

export class ModelFetchError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ModelFetchError';
    this.status = status;
  }
}

export function mapModelLoadError(err: unknown): string {
  if (err instanceof ModelFetchError) {
    if (err.status === 403) {
      return 'A 3D modell nem érhető el (HTTP 403 hozzáférés megtagadva).';
    }
    if (err.status === 404) {
      return 'A 3D modell nem található a tárhelyen (HTTP 404).';
    }
    return err.message;
  }
  if (err instanceof Error && err.name === 'AbortError') {
    return 'A 3D modell letöltése időtúllépés miatt megszakadt. Próbáld újra.';
  }
  return 'A 3D modell betöltése sikertelen. Ellenőrizd a GLB fájl érvényességét és a hálózati kapcsolatot.';
}

export interface Model3DViewerProps {
  modelUrl?: string;
  modelFormat?: 'glb';
  title?: string;
  description?: string;
  posterUrl?: string;
  cameraControls?: boolean;
  autoRotate?: boolean;
  sceneData?: Model3DSceneProject;
}

export function sanitizeModel3dUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname.toLowerCase() !== ALLOWED_MODEL_HOST) return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function disposeMaterial(material: THREE.Material) {
  const texKeys = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'emissiveMap',
    'aoMap',
    'alphaMap',
    'bumpMap',
    'envMap',
    'lightMap',
  ] as const;
  const record = material as unknown as Record<string, unknown>;
  for (const key of texKeys) {
    const tex = record[key];
    if (tex && typeof (tex as THREE.Texture).dispose === 'function') {
      (tex as THREE.Texture).dispose();
    }
  }
  material.dispose();
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach(disposeMaterial);
      } else {
        disposeMaterial(mesh.material);
      }
    }
  });
}

export interface MatchedViewerNodeEntry {
  node: { position: { x: number; y: number; z: number; set: (x: number, y: number, z: number) => unknown } };
  originalPosition: Model3DVec3;
}

export function buildUniqueObjectNodeMap(
  root: { traverse: (cb: (obj: { userData?: Record<string, unknown>; position?: { x: number; y: number; z: number; set: (x: number, y: number, z: number) => unknown } }) => void) => void },
  sceneObjects: Model3DSceneObject[],
): Map<string, MatchedViewerNodeEntry> {
  const validIds = new Set(
    Array.isArray(sceneObjects) ? sceneObjects.map((o) => o.id).filter(Boolean) : [],
  );
  if (validIds.size === 0) return new Map();

  const counts = new Map<string, number>();
  const candidates = new Map<string, MatchedViewerNodeEntry>();

  root.traverse((obj) => {
    const rawId = obj.userData?.objectId;
    if (typeof rawId !== 'string') return;
    const objectId = rawId.trim();
    if (!objectId || !validIds.has(objectId)) return;
    if (!obj.position || typeof obj.position.set !== 'function') return;

    const nextCount = (counts.get(objectId) ?? 0) + 1;
    counts.set(objectId, nextCount);
    if (nextCount === 1) {
      candidates.set(objectId, {
        node: obj as MatchedViewerNodeEntry['node'],
        originalPosition: {
          x: obj.position.x,
          y: obj.position.y,
          z: obj.position.z,
        },
      });
    } else {
      // Duplicate objectId in GLB is ambiguous -> exclude completely
      candidates.delete(objectId);
    }
  });

  return candidates;
}

export function applyViewerExplodeToNodes(
  nodeMap: Map<string, MatchedViewerNodeEntry>,
  sceneData: Model3DSceneProject | undefined,
  explodeConfig: Model3DExplodeConfig | undefined,
): boolean {
  if (nodeMap.size === 0 || !sceneData) return false;

  if (!explodeConfig || !explodeConfig.enabled || explodeConfig.factor <= 0) {
    for (const entry of nodeMap.values()) {
      entry.node.position.set(
        entry.originalPosition.x,
        entry.originalPosition.y,
        entry.originalPosition.z,
      );
    }
    return false;
  }

  const offsets = computeExplodeOffsets({
    objects: sceneData.objects,
    layers: sceneData.layers,
    explodeConfig,
  });

  for (const [objectId, entry] of nodeMap.entries()) {
    const disp = getDisplayPosition(
      { position: entry.originalPosition },
      offsets[objectId],
      explodeConfig.factor,
    );
    entry.node.position.set(disp.x, disp.y, disp.z);
  }
  return true;
}

export default function Model3DViewer({
  modelUrl,
  modelFormat = 'glb',
  title,
  description,
  posterUrl,
  cameraControls = true,
  autoRotate = false,
  sceneData,
}: Model3DViewerProps) {
  const safeModelUrl = sanitizeModel3dUrl(modelUrl);
  const safePosterUrl = sanitizeExternalUrl(posterUrl, {
    allowAutoHttps: true,
    allowRelative: true,
  });

  const savedClippingPlanes = useMemo(
    () => (sanitizeClippingPlanes(sceneData?.clippingPlanes) ?? []).filter((p) => p.enabled),
    [sceneData],
  );
  const savedViews = useMemo(() => {
    const validIds = new Set(
      Array.isArray(sceneData?.objects) ? sceneData.objects.map((o) => o.id) : [],
    );
    return sanitizeEducationalViews(sceneData?.educationalViews, validIds) ?? [];
  }, [sceneData]);

  const [hasRequestedLoad, setHasRequestedLoad] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isAutoRotate, setIsAutoRotate] = useState(Boolean(autoRotate));
  const [isRotateEnabled, setIsRotateEnabled] = useState(cameraControls !== false);
  const [isClippingActive, setIsClippingActive] = useState(savedClippingPlanes.length > 0);
  const [activeViewIndex, setActiveViewIndex] = useState<number | null>(null);
  const [canApplyExplode, setCanApplyExplode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [posterLoadError, setPosterLoadError] = useState(false);

  const activeView = activeViewIndex !== null ? savedViews[activeViewIndex] ?? null : null;
  const effectiveClippingPlanes = useMemo(() => {
    if (activeView) {
      return (sanitizeClippingPlanes(activeView.clippingPlanes) ?? []).filter((p) => p.enabled);
    }
    return savedClippingPlanes;
  }, [activeView, savedClippingPlanes]);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const resetViewRef = useRef<(() => void) | null>(null);
  const animateCameraToPoseRef = useRef<((pose: Model3DCameraPose) => void) | null>(null);
  const threeRef = useRef<typeof THREE | null>(null);
  const loadedRootRef = useRef<THREE.Object3D | null>(null);
  const objectNodeMapRef = useRef<Map<string, MatchedViewerNodeEntry>>(new Map());
  const modelOffsetRef = useRef<{ x: number; y: number; z: number }>({ x: 0, y: 0, z: 0 });
  const sceneDataRef = useRef(sceneData);
  sceneDataRef.current = sceneData;
  const activeViewRef = useRef(activeView);
  activeViewRef.current = activeView;
  const effectiveClippingPlanesRef = useRef(effectiveClippingPlanes);
  effectiveClippingPlanesRef.current = effectiveClippingPlanes;
  const isClippingActiveRef = useRef(isClippingActive);
  isClippingActiveRef.current = isClippingActive;

  useEffect(() => {
    setActiveViewIndex(null);
    setIsClippingActive(savedClippingPlanes.length > 0);
  }, [savedClippingPlanes.length, savedViews.length]);

  const applyViewerExplode = useCallback(() => {
    const targetConfig = activeViewRef.current
      ? activeViewRef.current.explodeConfig
      : sceneDataRef.current?.explodeConfig;
    applyViewerExplodeToNodes(
      objectNodeMapRef.current,
      sceneDataRef.current,
      targetConfig,
    );
    requestRenderRef.current?.();
  }, []);

  useEffect(() => {
    applyViewerExplode();
  }, [activeView, sceneData, applyViewerExplode]);

  const applyViewerClipping = useCallback(() => {
    const THREEModule = threeRef.current;
    const root = loadedRootRef.current;
    if (!THREEModule || !root) return;

    const activeConfigs = isClippingActiveRef.current ? effectiveClippingPlanesRef.current : [];
    const offset = modelOffsetRef.current;
    const offsetVec = new THREEModule.Vector3(offset.x, offset.y, offset.z);

    const planes = activeConfigs.map((cfg) => {
      const { normal, constant } = getClippingPlaneNormalAndConstant(cfg);
      return new THREEModule.Plane(
        new THREEModule.Vector3(normal.x, normal.y, normal.z),
        constant,
      ).translate(offsetVec);
    });

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat) continue;
        const userData = (mat.userData ??= {});
        if (userData.__origSide === undefined) {
          userData.__origSide = mat.side;
        }
        mat.clippingPlanes = planes;
        const nextSide =
          planes.length > 0 ? THREEModule.DoubleSide : (userData.__origSide as THREE.Side);
        if (mat.side !== nextSide) {
          mat.side = nextSide;
          mat.needsUpdate = true;
        }
      }
    });

    requestRenderRef.current?.();
  }, []);

  useEffect(() => {
    applyViewerClipping();
  }, [isClippingActive, effectiveClippingPlanes, applyViewerClipping]);

  const selectEducationalView = useCallback(
    (index: number) => {
      const view = savedViews[index];
      if (!view) return;
      setActiveViewIndex(index);
      const hasViewClipping = (view.clippingPlanes ?? []).some((p) => p.enabled);
      setIsClippingActive(hasViewClipping);
      const offsetPose = applyCameraPoseOffset(view.camera, modelOffsetRef.current);
      animateCameraToPoseRef.current?.(offsetPose);
    },
    [savedViews],
  );
  const controlsRef = useRef<{
    autoRotate: boolean;
    enableRotate: boolean;
    enableZoom: boolean;
    enablePan: boolean;
    update: () => void;
  } | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);
  const autoRotateRef = useRef(isAutoRotate);
  const rotateEnabledRef = useRef(isRotateEnabled);
  const cameraControlsRef = useRef(cameraControls !== false);

  useEffect(() => {
    setPosterLoadError(false);
  }, [safePosterUrl]);

  useEffect(() => {
    setIsAutoRotate(Boolean(autoRotate));
  }, [autoRotate]);

  useEffect(() => {
    setIsRotateEnabled(cameraControls !== false);
  }, [cameraControls]);

  useEffect(() => {
    autoRotateRef.current = isAutoRotate;
    rotateEnabledRef.current = isRotateEnabled;
    cameraControlsRef.current = cameraControls !== false;
    if (controlsRef.current) {
      controlsRef.current.autoRotate = isAutoRotate;
      controlsRef.current.enableRotate = cameraControls !== false && isRotateEnabled;
      controlsRef.current.enableZoom = cameraControls !== false;
      controlsRef.current.enablePan = cameraControls !== false;
      requestRenderRef.current?.();
    }
  }, [isAutoRotate, isRotateEnabled, cameraControls]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === wrapperRef.current);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    const el = wrapperRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
      } else {
        setIsFullscreen((prev) => !prev);
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  }, []);

  useEffect(() => {
    if (!hasRequestedLoad || !safeModelUrl || !mountRef.current) return;

    const container = mountRef.current;
    let disposed = false;
    let rafId: number | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let loadedRoot: THREE.Object3D | null = null;
    let controls: {
      dispose: () => void;
      update: () => void;
      autoRotate: boolean;
      enableRotate: boolean;
      enableZoom: boolean;
      enablePan: boolean;
      enableDamping: boolean;
      dampingFactor: number;
      target: THREE.Vector3;
      addEventListener: (type: string, listener: () => void) => void;
      removeEventListener: (type: string, listener: () => void) => void;
    } | null = null;
    let dracoLoader: { dispose: () => void } | null = null;
    let canvasEl: HTMLCanvasElement | null = null;
    let scheduleRenderRefLocal: (() => void) | null = null;
    let cancelCameraAnimLocal: (() => void) | null = null;
    let onVisibilityChange: (() => void) | null = null;
    const abortController = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let timedOut = false;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      if (!disposed) {
        setLoadError('A WebGL grafikus kontextus megszakadt. Próbáld újra betölteni a modellt.');
      }
    };
    const onContextRestored = () => {
      if (!disposed) {
        setLoadError(null);
        requestRenderRef.current?.();
      }
    };

    const initAndLoad = async () => {
      setIsLoading(true);
      setLoadError(null);

      try {
        const [THREEModule, { GLTFLoader }, { DRACOLoader }, { OrbitControls }] =
          await Promise.all([
            import('three'),
            import('three/examples/jsm/loaders/GLTFLoader.js'),
            import('three/examples/jsm/loaders/DRACOLoader.js'),
            import('three/examples/jsm/controls/OrbitControls.js'),
          ]);

        if (disposed || !mountRef.current) return;

        threeRef.current = THREEModule;
        const width = Math.max(container.clientWidth, 280);
        const height = Math.max(container.clientHeight, 320);

        scene = new THREEModule.Scene();
        scene.background = new THREEModule.Color(0x051424);

        const camera = new THREEModule.PerspectiveCamera(45, width / height, 0.05, 2000);
        camera.position.set(3, 2, 4);

        renderer = new THREEModule.WebGLRenderer({
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
        });
        renderer.localClippingEnabled = true;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.setSize(width, height);
        renderer.outputColorSpace = THREEModule.SRGBColorSpace;
        canvasEl = renderer.domElement;
        canvasEl.style.display = 'block';
        canvasEl.style.width = '100%';
        canvasEl.style.height = '100%';
        canvasEl.addEventListener('webglcontextlost', onContextLost);
        canvasEl.addEventListener('webglcontextrestored', onContextRestored);

        container.innerHTML = '';
        container.appendChild(canvasEl);

        const ambient = new THREEModule.AmbientLight(0xffffff, 0.9);
        scene.add(ambient);

        const hemi = new THREEModule.HemisphereLight(0xe2e8f0, 0x0b2a4a, 0.7);
        scene.add(hemi);

        const dirMain = new THREEModule.DirectionalLight(0xffffff, 1.3);
        dirMain.position.set(5, 10, 7);
        scene.add(dirMain);

        const dirFill = new THREEModule.DirectionalLight(0x99f6e4, 0.45);
        dirFill.position.set(-6, -3, -5);
        scene.add(dirFill);

        const orbit = new OrbitControls(camera, renderer.domElement);
        orbit.enableDamping = true;
        orbit.dampingFactor = 0.08;
        orbit.enableZoom = cameraControlsRef.current;
        orbit.enablePan = cameraControlsRef.current;
        orbit.enableRotate = cameraControlsRef.current && rotateEnabledRef.current;
        orbit.autoRotate = autoRotateRef.current;
        orbit.autoRotateSpeed = 1.4;
        controls = orbit;
        controlsRef.current = orbit;

        let renderNeeded = true;
        let initialCamPos = camera.position.clone();
        const initialTarget = new THREEModule.Vector3(0, 0, 0);

        const renderLoop = () => {
          if (disposed || !renderer || !scene || !controls) {
            rafId = null;
            return;
          }
          if (document.visibilityState === 'hidden') {
            rafId = null;
            return;
          }
          const needsNext = controls.autoRotate || renderNeeded;
          if (!needsNext) {
            rafId = null;
            return;
          }
          renderNeeded = false;
          controls.update();
          renderer.render(scene, camera);
          if (controls.autoRotate) {
            rafId = requestAnimationFrame(renderLoop);
          } else {
            rafId = null;
          }
        };

        const scheduleRender = () => {
          if (disposed) return;
          renderNeeded = true;
          if (rafId === null) {
            rafId = requestAnimationFrame(renderLoop);
          }
        };
        scheduleRenderRefLocal = scheduleRender;
        requestRenderRef.current = scheduleRender;
        orbit.addEventListener('change', scheduleRender);

        onVisibilityChange = () => {
          if (document.visibilityState === 'visible' && !disposed) {
            scheduleRender();
          }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);

        let cameraAnimRafId: number | null = null;
        const cancelCameraAnim = () => {
          if (cameraAnimRafId !== null) {
            cancelAnimationFrame(cameraAnimRafId);
            cameraAnimRafId = null;
          }
        };
        cancelCameraAnimLocal = cancelCameraAnim;
        orbit.addEventListener('start', cancelCameraAnim);
        canvasEl.addEventListener('pointerdown', cancelCameraAnim);

        animateCameraToPoseRef.current = (pose: Model3DCameraPose) => {
          if (disposed) return;
          cancelCameraAnim();
          const startPos = camera.position.clone();
          const startTarget = orbit.target.clone();
          const endPos = new THREEModule.Vector3(pose.position.x, pose.position.y, pose.position.z);
          const endTarget = new THREEModule.Vector3(pose.target.x, pose.target.y, pose.target.z);
          const startTime = performance.now();
          const durationMs = 350;
          const step = (now: number) => {
            if (disposed) {
              cameraAnimRafId = null;
              return;
            }
            const t = Math.min(1, (now - startTime) / durationMs);
            const eased = 1 - Math.pow(1 - t, 3);
            camera.position.lerpVectors(startPos, endPos, eased);
            orbit.target.lerpVectors(startTarget, endTarget, eased);
            orbit.update();
            scheduleRender();
            if (t < 1) {
              cameraAnimRafId = requestAnimationFrame(step);
            } else {
              camera.position.copy(endPos);
              orbit.target.copy(endTarget);
              orbit.update();
              scheduleRender();
              cameraAnimRafId = null;
            }
          };
          cameraAnimRafId = requestAnimationFrame(step);
        };

        resetViewRef.current = () => {
          cancelCameraAnim();
          setActiveViewIndex(null);
          setIsClippingActive(savedClippingPlanesRef.current.length > 0);
          camera.position.copy(initialCamPos);
          orbit.target.copy(initialTarget);
          orbit.update();
          scheduleRender();
        };

        resizeObserver = new ResizeObserver((entries) => {
          if (disposed || !renderer) return;
          const entry = entries[0];
          const nextW = Math.max(Math.round(entry?.contentRect.width || container.clientWidth), 200);
          const nextH = Math.max(Math.round(entry?.contentRect.height || container.clientHeight), 240);
          camera.aspect = nextW / nextH;
          camera.updateProjectionMatrix();
          renderer.setSize(nextW, nextH);
          scheduleRender();
        });
        resizeObserver.observe(container);

        // Block any external resource URI inside GLB except the validated model URL,
        // embedded blob/data URIs, and local version-locked Draco decoders.
        const manager = new THREEModule.LoadingManager();
        manager.setURLModifier((url) => {
          if (
            url === safeModelUrl ||
            url.startsWith('blob:') ||
            url.startsWith('data:') ||
            url.startsWith(DRACO_DECODER_PATH) ||
            url.startsWith(`${window.location.origin}${DRACO_DECODER_PATH}`)
          ) {
            return url;
          }
          return 'data:,';
        });

        const draco = new DRACOLoader(manager);
        draco.setDecoderPath(DRACO_DECODER_PATH);
        dracoLoader = draco;

        const loader = new GLTFLoader(manager);
        loader.setDRACOLoader(draco);

        timeoutId = setTimeout(() => {
          timedOut = true;
          abortController.abort();
        }, MODEL_FETCH_TIMEOUT_MS);

        const response = await fetch(safeModelUrl, { signal: abortController.signal });
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        if (!response.ok) {
          throw new ModelFetchError(
            `A 3D modell letöltése sikertelen (HTTP ${response.status}).`,
            response.status,
          );
        }

        const buffer = await response.arrayBuffer();
        if (disposed) return;

        const gltf = await loader.parseAsync(buffer, '');
        if (disposed || !scene) {
          disposeObject3D(gltf.scene);
          return;
        }

        loadedRoot = gltf.scene;
        const box = new THREEModule.Box3().setFromObject(loadedRoot);
        const center = box.getCenter(new THREEModule.Vector3());
        const size = box.getSize(new THREEModule.Vector3());
        loadedRoot.position.sub(center);
        modelOffsetRef.current = {
          x: loadedRoot.position.x,
          y: loadedRoot.position.y,
          z: loadedRoot.position.z,
        };
        loadedRootRef.current = loadedRoot;
        objectNodeMapRef.current = buildUniqueObjectNodeMap(
          loadedRoot,
          sceneDataRef.current?.objects ?? [],
        );
        if (!disposed) {
          setCanApplyExplode(objectNodeMapRef.current.size > 0);
        }
        scene.add(loadedRoot);
        applyViewerExplode();
        applyViewerClipping();

        const maxDim = Math.max(size.x, size.y, size.z, 0.5);
        const fovRad = (camera.fov * Math.PI) / 180;
        const dist = (maxDim / (2 * Math.tan(fovRad / 2))) * 1.65;
        camera.near = Math.max(maxDim / 1000, 0.01);
        camera.far = Math.max(dist * 20, 500);
        camera.updateProjectionMatrix();

        initialCamPos = new THREEModule.Vector3(dist * 0.75, dist * 0.55, dist);
        camera.position.copy(initialCamPos);
        orbit.target.copy(initialTarget);
        orbit.minDistance = maxDim * 0.35;
        orbit.maxDistance = maxDim * 8;
        orbit.update();

        setIsLoading(false);
        scheduleRender();
      } catch (err) {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        if (!disposed) {
          setIsLoading(false);
          if (timedOut) {
            setLoadError('A 3D modell letöltése időtúllépés miatt megszakadt. Próbáld újra.');
          } else {
            setLoadError(mapModelLoadError(err));
          }
        }
      }
    };

    void initAndLoad();

    return () => {
      disposed = true;
      const cancelCamCleanup = cancelCameraAnimLocal;
      cancelCameraAnimLocal = null;
      cancelCamCleanup?.();
      threeRef.current = null;
      loadedRootRef.current = null;
      objectNodeMapRef.current.clear();
      animateCameraToPoseRef.current = null;
      abortController.abort();
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      resetViewRef.current = null;
      controlsRef.current = null;
      requestRenderRef.current = null;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (onVisibilityChange) {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      if (canvasEl) {
        canvasEl.removeEventListener('webglcontextlost', onContextLost);
        canvasEl.removeEventListener('webglcontextrestored', onContextRestored);
        if (cancelCamCleanup) {
          canvasEl.removeEventListener('pointerdown', cancelCamCleanup);
        }
      }
      if (controls) {
        if (scheduleRenderRefLocal) {
          controls.removeEventListener('change', scheduleRenderRefLocal);
        }
        if (cancelCamCleanup) {
          controls.removeEventListener('start', cancelCamCleanup);
        }
        controls.dispose();
      }
      if (loadedRoot) {
        disposeObject3D(loadedRoot);
        loadedRoot = null;
      }
      if (dracoLoader) {
        dracoLoader.dispose();
        dracoLoader = null;
      }
      if (renderer) {
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        renderer = null;
      }
    };
  }, [hasRequestedLoad, loadAttempt, safeModelUrl, applyViewerClipping, applyViewerExplode]);

  const handleTriggerLoad = () => {
    if (isLoading) return;
    setHasRequestedLoad(true);
    setLoadAttempt((prev) => prev + 1);
  };

  return (
    <figure
      ref={wrapperRef}
      className={`my-6 rounded-2xl border border-[#14b8a6]/30 bg-[#081e36] text-[#f8fafc] overflow-hidden shadow-lg ${
        isFullscreen ? 'fixed inset-0 z-[1200] my-0 rounded-none flex flex-col' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#0b2a4a] border-b border-[#14b8a6]/25">
        <div className="flex items-center gap-2 min-w-0">
          <Box className="w-4 h-4 text-[#2dd4bf] shrink-0" />
          <span className="text-xs font-bold tracking-wide text-[#f8fafc] truncate">
            {title?.trim() || 'Interaktív 3D modell'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#14b8a6]/15 text-[#2dd4bf] border border-[#14b8a6]/35">
            {(modelFormat || 'glb').toUpperCase()}
          </span>
          {hasRequestedLoad && !loadError && !isLoading && (
            <>
              <button
                type="button"
                onClick={() => resetViewRef.current?.()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-[#081e36] text-[#e2e8f0] border border-white/15 hover:border-[#2dd4bf]/60 cursor-pointer"
                title="Alapnézet visszaállítása"
              >
                <RotateCcw size={12} />
                <span>Alapnézet</span>
              </button>
              <button
                type="button"
                onClick={() => setIsAutoRotate((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  isAutoRotate
                    ? 'bg-[#14b8a6] text-[#051a2e] border-[#2dd4bf]'
                    : 'bg-[#081e36] text-[#e2e8f0] border-white/15 hover:border-[#2dd4bf]/60'
                }`}
                title="Automatikus forgatás"
              >
                {isAutoRotate ? <Pause size={12} /> : <Play size={12} />}
                <span className="hidden sm:inline">Auto</span>
              </button>
              {cameraControls !== false && (
                <button
                  type="button"
                  onClick={() => setIsRotateEnabled((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    isRotateEnabled
                      ? 'bg-[#081e36] text-[#e2e8f0] border-white/15 hover:border-[#2dd4bf]/60'
                      : 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                  }`}
                  title={isRotateEnabled ? 'Forgatás kikapcsolása' : 'Forgatás engedélyezése'}
                >
                  {isRotateEnabled ? <Unlock size={12} /> : <Lock size={12} />}
                  <span className="hidden sm:inline">{isRotateEnabled ? 'Forgatható' : 'Zárolt'}</span>
                </button>
              )}
              {(savedClippingPlanes.length > 0 || (activeView?.clippingPlanes ?? []).some((p) => p.enabled)) && (
                <button
                  type="button"
                  aria-pressed={isClippingActive}
                  onClick={() => setIsClippingActive((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    isClippingActive
                      ? 'bg-[#8b5cf6] text-white border-[#a78bfa]'
                      : 'bg-[#081e36] text-[#e2e8f0] border-white/15 hover:border-[#2dd4bf]/60'
                  }`}
                  title={isClippingActive ? 'Metszet kikapcsolása' : 'Metszet bekapcsolása'}
                >
                  <Scissors size={12} />
                  <span>Metszet</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleToggleFullscreen}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-[#081e36] text-[#e2e8f0] border border-white/15 hover:border-[#2dd4bf]/60 cursor-pointer"
                title={isFullscreen ? 'Kilépés a teljes képernyőből' : 'Teljes képernyős nézet'}
              >
                {isFullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
              </button>
            </>
          )}
        </div>
      </div>

      <div
        className={`relative w-full bg-[#051424] ${
          isFullscreen ? 'flex-1 min-h-0' : 'h-[320px] sm:h-[420px]'
        }`}
      >
        {!safeModelUrl ? (
          <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center gap-2">
            <AlertTriangle className="w-7 h-7 text-amber-400" />
            <p className="text-xs font-bold text-amber-200">
              Érvénytelen vagy nem engedélyezett 3D modell URL.
            </p>
            <p className="text-[11px] text-[#94a3b8]">
              Csak a biztonságos https://models.epitotudas.hu domainről származó GLB fájlok tölthetők be.
            </p>
          </div>
        ) : !hasRequestedLoad ? (
          <div className="relative h-full w-full flex flex-col items-center justify-center p-6 text-center gap-3">
            {safePosterUrl && !posterLoadError && (
              <img
                src={safePosterUrl}
                alt={title || '3D modell előnézet'}
                onError={() => setPosterLoadError(true)}
                className="absolute inset-0 w-full h-full object-cover opacity-30 pointer-events-none"
              />
            )}
            <div className="relative z-10 flex flex-col items-center gap-3 max-w-sm">
              <div className="w-12 h-12 rounded-2xl bg-[#0b2a4a]/90 border border-[#14b8a6]/40 flex items-center justify-center">
                <Box className="w-6 h-6 text-[#2dd4bf]" />
              </div>
              <p className="text-xs text-[#cbd5e1]">
                A 3D modell adatforgalom-kímélő módon csak kattintásra töltődik be.
              </p>
              <button
                type="button"
                onClick={handleTriggerLoad}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] transition-colors shadow-md cursor-pointer"
              >
                <Box size={15} />
                <span>3D modell betöltése</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div ref={mountRef} className="w-full h-full touch-none" />
            {isLoading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#051424]/85 gap-2 p-4">
                <div className="w-7 h-7 rounded-full border-2 border-[#14b8a6] border-t-transparent animate-spin" />
                <p className="text-xs font-semibold text-[#e2e8f0]">3D modell betöltése...</p>
              </div>
            )}
            {loadError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#051424]/95 gap-3 p-6 text-center">
                <AlertTriangle className="w-7 h-7 text-red-400" />
                <p className="text-xs font-semibold text-red-200 max-w-sm">{loadError}</p>
                <button
                  type="button"
                  onClick={handleTriggerLoad}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] cursor-pointer"
                >
                  <RefreshCw size={13} />
                  <span>Újrapróbálkozás</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {hasRequestedLoad && !loadError && !isLoading && savedViews.length > 0 && (
        <div
          role="region"
          aria-label="Oktatási nézetek"
          className="px-3 py-2.5 bg-[#0b2a4a]/90 border-t border-[#14b8a6]/25 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#ddd6fe]">
              <Camera size={13} className="text-[#a78bfa] shrink-0" />
              <span>Oktatási nézetek</span>
              {canApplyExplode && activeView?.explodeConfig?.enabled && (
                <span className="px-1.5 py-0.5 rounded bg-[#8b5cf6]/25 text-[10px] text-[#ddd6fe]">
                  Robbantott ({Math.round(activeView.explodeConfig.factor * 100)}%)
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Előző nézet"
                onClick={() => {
                  const prevIdx =
                    activeViewIndex === null
                      ? savedViews.length - 1
                      : (activeViewIndex - 1 + savedViews.length) % savedViews.length;
                  selectEducationalView(prevIdx);
                }}
                className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md text-[11px] font-bold bg-[#081e36] text-slate-200 border border-white/15 hover:border-[#2dd4bf]/60 cursor-pointer"
              >
                <ChevronLeft size={12} />
                <span>Előző</span>
              </button>
              <button
                type="button"
                aria-label="Következő nézet"
                onClick={() => {
                  const nextIdx =
                    activeViewIndex === null ? 0 : (activeViewIndex + 1) % savedViews.length;
                  selectEducationalView(nextIdx);
                }}
                className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md text-[11px] font-bold bg-[#081e36] text-slate-200 border border-white/15 hover:border-[#2dd4bf]/60 cursor-pointer"
              >
                <span>Következő</span>
                <ChevronRight size={12} />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {savedViews.map((view, idx) => {
              const isActive = activeViewIndex === idx;
              return (
                <button
                  key={view.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => selectEducationalView(idx)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[#8b5cf6] text-white border-[#a78bfa]'
                      : 'bg-[#081e36] text-slate-200 border-white/15 hover:border-[#8b5cf6]/60'
                  }`}
                >
                  {idx + 1}. {view.name}
                </button>
              );
            })}
          </div>

          {activeView?.description && (
            <p className="text-xs leading-relaxed text-[#e2e8f0] bg-[#051424]/70 rounded-lg px-3 py-2 border border-white/10">
              {activeView.description}
            </p>
          )}
        </div>
      )}

      {description?.trim() && (
        <figcaption className="px-4 py-2.5 text-xs leading-relaxed text-[#cbd5e1] bg-[#0b2a4a]/70 border-t border-[#14b8a6]/20">
          {description.trim()}
        </figcaption>
      )}
    </figure>
  );
}
