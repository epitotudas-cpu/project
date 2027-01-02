import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { AlertTriangle } from 'lucide-react';
import type * as THREE from 'three';
import type { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import {
  MIN_GEOMETRY_SIZE_METERS,
  WHOLE_EXTERNAL_MODEL_ID,
  computeExplodeOffsets,
  extractUniqueGlbMeshNodeNames,
  getClippingPlaneNormalAndConstant,
  getDisplayPosition,
  getEffectiveObjectLocked,
  getEffectiveObjectVisibility,
  resolveAnimationStepObjectTarget,
  type Model3DAnimationStep,
  type Model3DCameraPose,
  type Model3DClippingPlaneConfig,
  type Model3DExplodeConfig,
  type Model3DLayer,
  type Model3DSceneObject,
  type Model3DTransformMode,
  type Model3DVec3,
} from '../lib/model3dScene';

export { WHOLE_EXTERNAL_MODEL_ID };

export interface Model3DEditorCameraApi {
  getCameraPose: () => Model3DCameraPose | null;
  setCameraPose: (pose: Model3DCameraPose, animate?: boolean, durationMs?: number) => void;
  getExternalExportRoot?: () => THREE.Object3D | null;
}

export interface Model3DEditorAnimationPreview {
  active: boolean;
  targetStep: Model3DAnimationStep | null;
  transitionDurationMs: number;
  animateTransition: boolean;
  transitionKey: number;
}

export interface Model3DExternalGlbSource {
  url?: string | null;
  buffer?: ArrayBuffer | null;
}

export interface Model3DExternalNodeTransform {
  position: Model3DVec3;
  rotation: Model3DVec3;
  scale: Model3DVec3;
  visible: boolean;
}

export interface Model3DEditorCanvasProps {
  objects: Model3DSceneObject[];
  layers?: Model3DLayer[];
  explodeConfig?: Model3DExplodeConfig;
  clippingPlanes?: Model3DClippingPlaneConfig[];
  animationPreview?: Model3DEditorAnimationPreview;
  disableTransformGizmo?: boolean;
  externalGlbSource?: Model3DExternalGlbSource | null;
  selectedExternalObjectId?: string | null;
  selectedExternalObjectIds?: string[];
  externalNodeOverrides?: Record<string, Model3DExternalNodeTransform>;
  onSelectExternalObject?: (objectId: string | null, opts?: { multi?: boolean }) => void;
  onExternalObjectTransform?: (
    nodeName: string,
    transform: { position: Model3DVec3; rotation: Model3DVec3; scale: Model3DVec3 },
  ) => void;
  onExternalNodeBaselines?: (baselines: Record<string, Model3DExternalNodeTransform>) => void;
  onExternalGlbLoaded?: (nodeNames: string[], maxExtentMeters?: number) => void;
  onExternalGlbError?: (errorMessage: string | null) => void;
  selectedObjectId: string | null;
  selectedObjectIds?: string[];
  transformMode: Model3DTransformMode;
  onSelectObject: (id: string | null, opts?: { multi?: boolean; shift?: boolean }) => void;
  onObjectTransform: (
    id: string,
    transform: { position: Model3DVec3; rotation: Model3DVec3; scale: Model3DVec3 },
  ) => void;
  cameraApiRef?: MutableRefObject<Model3DEditorCameraApi | null>;
  showGrid?: boolean;
  showAxes?: boolean;
  gridSizeMeters?: number;
  gridDivisions?: number;
  resetSignal?: number;
}

function disposeMeshResources(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else if (typeof mesh.material.dispose === 'function') {
        mesh.material.dispose();
      }
    }
  });
}

function buildMeshForObject(
  THREEModule: typeof THREE,
  item: Model3DSceneObject,
): THREE.Mesh {
  const { width, height, depth } = item.dimensions;
  let geometry: THREE.BufferGeometry;

  switch (item.primitiveType) {
    case 'sphere':
      geometry = new THREEModule.SphereGeometry(Math.max(width / 2, 0.05), 24, 16);
      break;
    case 'cylinder':
      geometry = new THREEModule.CylinderGeometry(
        Math.max(width / 2, 0.05),
        Math.max(depth / 2, 0.05),
        height,
        24,
      );
      break;
    case 'cone':
      geometry = new THREEModule.ConeGeometry(Math.max(width / 2, 0.05), height, 24);
      break;
    case 'plane':
      geometry = new THREEModule.PlaneGeometry(width, depth);
      geometry.rotateX(-Math.PI / 2);
      break;
    case 'box':
    default:
      geometry = new THREEModule.BoxGeometry(width, height, depth);
      break;
  }

  const isTransparent = item.material.transparent || item.material.opacity < 1;
  const material = new THREEModule.MeshStandardMaterial({
    color: item.material.color,
    metalness: item.material.metalness,
    roughness: item.material.roughness,
    opacity: item.material.opacity,
    transparent: isTransparent,
    depthWrite: !isTransparent,
    side: item.primitiveType === 'plane' ? THREEModule.DoubleSide : THREEModule.FrontSide,
  });

  const mesh = new THREEModule.Mesh(geometry, material);
  mesh.name = item.name;
  mesh.userData = { objectId: item.id, primitiveType: item.primitiveType };
  mesh.position.set(item.position.x, item.position.y, item.position.z);
  mesh.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
  mesh.scale.set(item.scale.x, item.scale.y, item.scale.z);
  mesh.visible = item.visible;
  return mesh;
}

export default function Model3DEditorCanvas({
  objects,
  layers,
  explodeConfig,
  clippingPlanes,
  animationPreview,
  disableTransformGizmo = false,
  externalGlbSource = null,
  selectedExternalObjectId = null,
  selectedExternalObjectIds,
  externalNodeOverrides,
  onSelectExternalObject,
  onExternalObjectTransform,
  onExternalNodeBaselines,
  onExternalGlbLoaded,
  onExternalGlbError,
  selectedObjectId,
  selectedObjectIds,
  transformMode,
  onSelectObject,
  onObjectTransform,
  cameraApiRef,
  showGrid = true,
  showAxes = true,
  gridSizeMeters = 10,
  gridDivisions = 20,
  resetSignal = 0,
}: Model3DEditorCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [externalLoading, setExternalLoading] = useState(false);

  const threeRef = useRef<typeof THREE | null>(null);
  const contentGroupRef = useRef<THREE.Group | null>(null);
  const externalGroupRef = useRef<THREE.Group | null>(null);
  const multiBoxHelperGroupRef = useRef<THREE.Group | null>(null);
  const externalBaselinesRef = useRef<Record<string, Model3DExternalNodeTransform>>({});
  const externalUniqueNamesSetRef = useRef<Set<string>>(new Set());
  const activeDefaultPoseRef = useRef<Model3DCameraPose>({
    position: { x: 5.5, y: 4.2, z: 6.5 },
    target: { x: 0, y: 0.5, z: 0 },
  });
  const controlsInternalRef = useRef<{
    target: THREE.Vector3;
    update: () => void;
  } | null>(null);
  const cameraInternalRef = useRef<THREE.PerspectiveCamera | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const axesRef = useRef<THREE.AxesHelper | null>(null);
  const transformRef = useRef<TransformControls | null>(null);
  const boxHelperRef = useRef<THREE.BoxHelper | null>(null);
  const clippingHelperGroupRef = useRef<THREE.Group | null>(null);
  const isGizmoDraggingRef = useRef(false);
  const scheduleRenderRef = useRef<(() => void) | null>(null);
  const resetCameraRef = useRef<(() => void) | null>(null);
  const cameraAnimRafRef = useRef<number | null>(null);
  const cameraApiPropRef = useRef(cameraApiRef);
  cameraApiPropRef.current = cameraApiRef;

  const objectsRef = useRef<Model3DSceneObject[]>(objects);
  objectsRef.current = objects;
  const layersRef = useRef<Model3DLayer[] | undefined>(layers);
  layersRef.current = layers;
  const explodeConfigRef = useRef<Model3DExplodeConfig | undefined>(explodeConfig);
  explodeConfigRef.current = explodeConfig;
  const clippingPlanesRef = useRef<Model3DClippingPlaneConfig[] | undefined>(clippingPlanes);
  clippingPlanesRef.current = animationPreview?.active
    ? (animationPreview.targetStep?.clippingPlanes ?? [])
    : clippingPlanes;
  const isPreviewActiveRef = useRef(false);
  isPreviewActiveRef.current = Boolean(animationPreview?.active);
  const disableTransformGizmoRef = useRef(false);
  disableTransformGizmoRef.current = Boolean(disableTransformGizmo);
  const animPreviewRafRef = useRef<number | null>(null);
  const explodeActiveRef = useRef(false);
  explodeActiveRef.current = Boolean(explodeConfig?.enabled);
  const animatedFactorRef = useRef<number>(
    explodeConfig?.enabled ? Math.min(1, Math.max(0, explodeConfig.factor)) : 0,
  );
  const explodeRafRef = useRef<number | null>(null);
  const selectedIdRef = useRef<string | null>(selectedObjectId);
  selectedIdRef.current = selectedObjectId;
  const selectedIdsRef = useRef<string[]>(selectedObjectIds ?? (selectedObjectId ? [selectedObjectId] : []));
  selectedIdsRef.current = selectedObjectIds ?? (selectedObjectId ? [selectedObjectId] : []);
  const transformModeRef = useRef<Model3DTransformMode>(transformMode);
  transformModeRef.current = transformMode;
  const onSelectObjectRef = useRef(onSelectObject);
  onSelectObjectRef.current = onSelectObject;
  const onSelectExternalObjectRef = useRef(onSelectExternalObject);
  onSelectExternalObjectRef.current = onSelectExternalObject;
  const onExternalObjectTransformRef = useRef(onExternalObjectTransform);
  onExternalObjectTransformRef.current = onExternalObjectTransform;
  const onExternalNodeBaselinesRef = useRef(onExternalNodeBaselines);
  onExternalNodeBaselinesRef.current = onExternalNodeBaselines;
  const externalNodeOverridesRef = useRef(externalNodeOverrides);
  externalNodeOverridesRef.current = externalNodeOverrides;
  const onExternalGlbLoadedRef = useRef(onExternalGlbLoaded);
  onExternalGlbLoadedRef.current = onExternalGlbLoaded;
  const onExternalGlbErrorRef = useRef(onExternalGlbError);
  onExternalGlbErrorRef.current = onExternalGlbError;
  const onObjectTransformRef = useRef(onObjectTransform);
  onObjectTransformRef.current = onObjectTransform;

  const syncSelectionAttachment = () => {
    const transform = transformRef.current;
    const boxHelper = boxHelperRef.current;
    const multiGroup = multiBoxHelperGroupRef.current;
    const group = contentGroupRef.current;
    const THREEModule = threeRef.current;
    if (!transform || !boxHelper || !group) return;

    const showHelpers = !isPreviewActiveRef.current && !disableTransformGizmoRef.current;

    if (objectsRef.current.length > 0 && multiGroup) {
      multiGroup.children.forEach((child) => {
        (child as THREE.BoxHelper).dispose?.();
      });
      multiGroup.clear();
    }

    const targetId = selectedIdRef.current;
    const targetObj = targetId
      ? objectsRef.current.find((o) => o.id === targetId)
      : undefined;
    const targetMesh = targetId
      ? group.children.find((c) => c.userData?.objectId === targetId)
      : undefined;

    if (targetMesh && targetMesh.visible) {
      if (
        isPreviewActiveRef.current ||
        disableTransformGizmoRef.current ||
        explodeActiveRef.current ||
        (targetObj && getEffectiveObjectLocked(targetObj, layersRef.current))
      ) {
        transform.detach();
      } else if (transform.object !== targetMesh) {
        transform.attach(targetMesh);
      }
      boxHelper.setFromObject(targetMesh);
      boxHelper.visible = showHelpers;
    } else {
      transform.detach();
      boxHelper.visible = false;
    }

    if (THREEModule && multiGroup && showHelpers && objectsRef.current.length > 0) {
      const secondaryIds = selectedIdsRef.current.filter((id) => id && id !== targetId);
      for (const secId of secondaryIds) {
        const secMesh = group.children.find((c) => c.userData?.objectId === secId);
        if (secMesh && secMesh.visible) {
          const helper = new THREEModule.BoxHelper(secMesh, 0x38bdf8);
          helper.userData.isEditorHelper = true;
          multiGroup.add(helper);
        }
      }
    }
    scheduleRenderRef.current?.();
  };

  const syncClippingPlanes = () => {
    const THREEModule = threeRef.current;
    const group = contentGroupRef.current;
    const extGroup = externalGroupRef.current;
    const helperGroup = clippingHelperGroupRef.current;
    if (!THREEModule || !group) return;

    const activeConfigs = (clippingPlanesRef.current ?? []).filter((p) => p.enabled);
    const threePlanes = activeConfigs.map((cfg) => {
      const { normal, constant } = getClippingPlaneNormalAndConstant(cfg);
      return new THREEModule.Plane(
        new THREEModule.Vector3(normal.x, normal.y, normal.z),
        constant,
      );
    });

    for (const child of group.children) {
      const mesh = child as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!mat || !mat.isMeshStandardMaterial) continue;
      mat.clippingPlanes = threePlanes;
      const isPlanePrimitive = mesh.userData?.primitiveType === 'plane';
      const nextSide =
        threePlanes.length > 0 || isPlanePrimitive
          ? THREEModule.DoubleSide
          : THREEModule.FrontSide;
      if (mat.side !== nextSide) {
        mat.side = nextSide;
        mat.needsUpdate = true;
      }
    }

    if (extGroup) {
      extGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (!mat) continue;
          const userData = (mat.userData ??= {});
          if (userData.__origSide === undefined) {
            userData.__origSide = mat.side;
          }
          mat.clippingPlanes = threePlanes;
          const nextSide =
            threePlanes.length > 0 ? THREEModule.DoubleSide : (userData.__origSide as THREE.Side);
          if (mat.side !== nextSide) {
            mat.side = nextSide;
            mat.needsUpdate = true;
          }
        }
      });
    }

    if (helperGroup) {
      disposeMeshResources(helperGroup);
      helperGroup.clear();
      for (const cfg of activeConfigs) {
        const planeGeo = new THREEModule.PlaneGeometry(10, 10);
        const planeMat = new THREEModule.MeshBasicMaterial({
          color: cfg.inverted ? 0x8b5cf6 : 0x14b8a6,
          transparent: true,
          opacity: 0.08,
          side: THREEModule.DoubleSide,
          depthWrite: false,
          clippingPlanes: [],
        });
        const previewMesh = new THREEModule.Mesh(planeGeo, planeMat);
        const edgesGeo = new THREEModule.EdgesGeometry(planeGeo);
        const edgesMat = new THREEModule.LineBasicMaterial({
          color: cfg.inverted ? 0xa78bfa : 0x2dd4bf,
          transparent: true,
          opacity: 0.55,
          clippingPlanes: [],
        });
        const outline = new THREEModule.LineSegments(edgesGeo, edgesMat);

        if (cfg.axis === 'x') {
          previewMesh.rotation.y = Math.PI / 2;
          outline.rotation.y = Math.PI / 2;
          previewMesh.position.x = cfg.position;
          outline.position.x = cfg.position;
        } else if (cfg.axis === 'y') {
          previewMesh.rotation.x = -Math.PI / 2;
          outline.rotation.x = -Math.PI / 2;
          previewMesh.position.y = cfg.position;
          outline.position.y = cfg.position;
        } else {
          previewMesh.position.z = cfg.position;
          outline.position.z = cfg.position;
        }

        helperGroup.add(previewMesh);
        helperGroup.add(outline);
      }
    }

    scheduleRenderRef.current?.();
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId: number | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let controls: {
      dispose: () => void;
      update: () => void;
      enabled: boolean;
      enableDamping: boolean;
      dampingFactor: number;
      target: THREE.Vector3;
      addEventListener: (type: string, listener: () => void) => void;
      removeEventListener: (type: string, listener: () => void) => void;
    } | null = null;
    let canvasEl: HTMLCanvasElement | null = null;
    let scheduleRenderLocal: (() => void) | null = null;
    let onVisibilityChange: (() => void) | null = null;
    let onPointerDown: ((e: PointerEvent) => void) | null = null;
    let onPointerMoveRender: ((e: PointerEvent) => void) | null = null;
    let onPointerUp: ((e: PointerEvent) => void) | null = null;
    let onWheelRender: (() => void) | null = null;
    let onDraggingChanged: ((e: { value?: unknown }) => void) | null = null;
    let onTransformObjectChange: (() => void) | null = null;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      if (!disposed) {
        setContextLost(true);
      }
    };
    const onContextRestored = () => {
      if (!disposed) {
        setContextLost(false);
        scheduleRenderLocal?.();
      }
    };

    const init = async () => {
      const [THREEModule, { OrbitControls }, { TransformControls }] = await Promise.all([
        import('three'),
        import('three/examples/jsm/controls/OrbitControls.js'),
        import('three/examples/jsm/controls/TransformControls.js'),
      ]);

      if (disposed || !mountRef.current) return;

      threeRef.current = THREEModule;
      const width = Math.max(container.clientWidth, 280);
      const height = Math.max(container.clientHeight, 300);

      scene = new THREEModule.Scene();
      scene.background = new THREEModule.Color(0x0f172a);

      const camera = new THREEModule.PerspectiveCamera(45, width / height, 0.05, 500);
      const defaultCamPos = new THREEModule.Vector3(5.5, 4.2, 6.5);
      const defaultTarget = new THREEModule.Vector3(0, 0.5, 0);
      camera.position.copy(defaultCamPos);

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
      canvasEl.style.touchAction = 'none';
      canvasEl.addEventListener('webglcontextlost', onContextLost);
      canvasEl.addEventListener('webglcontextrestored', onContextRestored);

      container.innerHTML = '';
      container.appendChild(canvasEl);

      scene.add(new THREEModule.AmbientLight(0xffffff, 0.85));
      scene.add(new THREEModule.HemisphereLight(0xe2e8f0, 0x0b2a4a, 0.65));

      const dirMain = new THREEModule.DirectionalLight(0xffffff, 1.25);
      dirMain.position.set(6, 10, 8);
      scene.add(dirMain);

      const dirFill = new THREEModule.DirectionalLight(0x99f6e4, 0.4);
      dirFill.position.set(-6, 3, -5);
      scene.add(dirFill);

      // Helpers are explicitly tagged so future GLB export skips them.
      const grid = new THREEModule.GridHelper(gridSizeMeters, gridDivisions, 0x14b8a6, 0x334155);
      grid.userData.isEditorHelper = true;
      grid.visible = showGrid;
      scene.add(grid);
      gridRef.current = grid;

      const axes = new THREEModule.AxesHelper(2.5);
      axes.userData.isEditorHelper = true;
      axes.visible = showAxes;
      scene.add(axes);
      axesRef.current = axes;

      const contentGroup = new THREEModule.Group();
      contentGroup.name = 'EditorSceneObjects';
      scene.add(contentGroup);
      contentGroupRef.current = contentGroup;

      // Sync any objects that were added while Three.js was loading.
      const initOffsets = computeExplodeOffsets({
        objects: objectsRef.current,
        layers: layersRef.current,
        explodeConfig: explodeConfigRef.current,
      });
      for (const item of objectsRef.current) {
        const mesh = buildMeshForObject(THREEModule, item);
        const disp = getDisplayPosition(item, initOffsets[item.id], animatedFactorRef.current);
        mesh.position.set(disp.x, disp.y, disp.z);
        mesh.visible = getEffectiveObjectVisibility(item, layersRef.current);
        contentGroup.add(mesh);
      }

      const orbit = new OrbitControls(camera, renderer.domElement);
      orbit.enableDamping = true;
      orbit.dampingFactor = 0.08;
      orbit.enableRotate = true;
      orbit.enableZoom = true;
      orbit.enablePan = true;
      orbit.rotateSpeed = 0.85;
      orbit.minAzimuthAngle = -Infinity;
      orbit.maxAzimuthAngle = Infinity;
      orbit.minPolarAngle = 0.05;
      orbit.maxPolarAngle = Math.PI - 0.05;
      // A jobb gombos húzást a böngészők egérgesztusai (pl. Edge: vissza, frissítés,
      // új lap, lap bezárása) elfoghatják, ezt weboldalról nem lehet letiltani.
      // Ezért a mozgatás (pan) a középső gombra és a Shift/Ctrl + bal gombos húzásra
      // kerül, a jobb gomb nem vezérli a kamerát.
      orbit.mouseButtons = {
        LEFT: THREEModule.MOUSE.ROTATE,
        MIDDLE: THREEModule.MOUSE.PAN,
        RIGHT: null,
      };
      orbit.touches = {
        ONE: THREEModule.TOUCH.ROTATE,
        TWO: THREEModule.TOUCH.DOLLY_PAN,
      };
      orbit.target.copy(defaultTarget);
      orbit.update();
      controls = orbit;
      controlsInternalRef.current = orbit;
      cameraInternalRef.current = camera;

      const externalGroup = new THREEModule.Group();
      scene.add(externalGroup);
      externalGroupRef.current = externalGroup;
      setSceneReady(true);

      const boxHelper = new THREEModule.BoxHelper(new THREEModule.Object3D(), 0x2dd4bf);
      boxHelper.visible = false;
      boxHelper.userData.isEditorHelper = true;
      scene.add(boxHelper);
      boxHelperRef.current = boxHelper;

      const multiBoxHelperGroup = new THREEModule.Group();
      multiBoxHelperGroup.name = 'EditorMultiBoxHelpers';
      multiBoxHelperGroup.userData.isEditorHelper = true;
      scene.add(multiBoxHelperGroup);
      multiBoxHelperGroupRef.current = multiBoxHelperGroup;

      const clippingHelperGroup = new THREEModule.Group();
      clippingHelperGroup.name = 'EditorClippingHelpers';
      clippingHelperGroup.userData.isEditorHelper = true;
      scene.add(clippingHelperGroup);
      clippingHelperGroupRef.current = clippingHelperGroup;

      const transform = new TransformControls(camera, renderer.domElement);
      transform.setMode(transformModeRef.current);
      const gizmoHelper = transform.getHelper();
      gizmoHelper.userData.isEditorHelper = true;
      scene.add(gizmoHelper);
      transformRef.current = transform;

      let suppressNextClick = false;
      onDraggingChanged = (event: { value?: unknown }) => {
        const dragging = Boolean(event?.value);
        isGizmoDraggingRef.current = dragging;
        orbit.enabled = !dragging;
        if (!dragging) {
          suppressNextClick = true;
        }
        scheduleRenderLocal?.();
      };
      transform.addEventListener('dragging-changed', onDraggingChanged);

      onTransformObjectChange = () => {
        const attached = transform.object;
        if (!attached) return;
        const objId = attached.userData?.objectId as string | undefined;
        if (objId) {
          const targetObj = objectsRef.current.find((o) => o.id === objId);
          if (
            explodeActiveRef.current ||
            !targetObj ||
            getEffectiveObjectLocked(targetObj, layersRef.current)
          ) {
            return;
          }
          attached.scale.set(
            Math.max(attached.scale.x, MIN_GEOMETRY_SIZE_METERS),
            Math.max(attached.scale.y, MIN_GEOMETRY_SIZE_METERS),
            Math.max(attached.scale.z, MIN_GEOMETRY_SIZE_METERS),
          );
          boxHelper.update();
          if (multiBoxHelperGroupRef.current) {
            multiBoxHelperGroupRef.current.children.forEach((child) => {
              (child as THREE.BoxHelper).update?.();
            });
          }
          onObjectTransformRef.current(objId, {
            position: { x: attached.position.x, y: attached.position.y, z: attached.position.z },
            rotation: { x: attached.rotation.x, y: attached.rotation.y, z: attached.rotation.z },
            scale: { x: attached.scale.x, y: attached.scale.y, z: attached.scale.z },
          });
          scheduleRenderLocal?.();
          return;
        }
        if (attached === externalGroupRef.current && objectsRef.current.length === 0) {
          attached.scale.set(
            Math.max(attached.scale.x, MIN_GEOMETRY_SIZE_METERS),
            Math.max(attached.scale.y, MIN_GEOMETRY_SIZE_METERS),
            Math.max(attached.scale.z, MIN_GEOMETRY_SIZE_METERS),
          );
          boxHelper.update();
          onExternalObjectTransformRef.current?.(WHOLE_EXTERNAL_MODEL_ID, {
            position: { x: attached.position.x, y: attached.position.y, z: attached.position.z },
            rotation: { x: attached.rotation.x, y: attached.rotation.y, z: attached.rotation.z },
            scale: { x: attached.scale.x, y: attached.scale.y, z: attached.scale.z },
          });
          scheduleRenderLocal?.();
          return;
        }
        const extName = typeof attached.name === 'string' ? attached.name.trim() : '';
        if (!extName || objectsRef.current.length > 0) return;
        attached.scale.set(
          Math.max(attached.scale.x, MIN_GEOMETRY_SIZE_METERS),
          Math.max(attached.scale.y, MIN_GEOMETRY_SIZE_METERS),
          Math.max(attached.scale.z, MIN_GEOMETRY_SIZE_METERS),
        );
        boxHelper.update();
        onExternalObjectTransformRef.current?.(extName, {
          position: { x: attached.position.x, y: attached.position.y, z: attached.position.z },
          rotation: { x: attached.rotation.x, y: attached.rotation.y, z: attached.rotation.z },
          scale: { x: attached.scale.x, y: attached.scale.y, z: attached.scale.z },
        });
        scheduleRenderLocal?.();
      };
      transform.addEventListener('objectChange', onTransformObjectChange);

      const raycaster = new THREEModule.Raycaster();
      const pointerDownPos = { x: 0, y: 0 };
      onPointerDown = (e: PointerEvent) => {
        if (e.button === 2) {
          e.preventDefault();
        }
        pointerDownPos.x = e.clientX;
        pointerDownPos.y = e.clientY;
        scheduleRenderLocal?.();
      };
      onPointerMoveRender = (e: PointerEvent) => {
        if (e.buttons !== 0 || e.pointerType === 'touch') {
          scheduleRenderLocal?.();
        }
      };
      onWheelRender = () => {
        scheduleRenderLocal?.();
      };
      onPointerUp = (e: PointerEvent) => {
        if (suppressNextClick) {
          suppressNextClick = false;
          return;
        }
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (isGizmoDraggingRef.current || isPreviewActiveRef.current || !canvasEl) return;
        const dx = e.clientX - pointerDownPos.x;
        const dy = e.clientY - pointerDownPos.y;
        const clickTolerance = e.ctrlKey || e.metaKey || e.shiftKey ? 8 : 5;
        if (Math.hypot(dx, dy) > clickTolerance) return;

        const rect = canvasEl.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const ndc = new THREEModule.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1,
        );
        raycaster.setFromCamera(ndc, camera);
        if (objectsRef.current.length > 0) {
          const hits = raycaster.intersectObjects(contentGroup.children, true);
          const firstHit = hits.find((h) => h.object.visible && h.object.userData?.objectId);
          onSelectObjectRef.current(
            firstHit ? String(firstHit.object.userData.objectId) : null,
            { multi: e.ctrlKey || e.metaKey || e.shiftKey },
          );
        } else if (externalGroupRef.current && externalGroupRef.current.children.length > 0) {
          const extHits = raycaster.intersectObjects(externalGroupRef.current.children, true);
          const uniqueSet = externalUniqueNamesSetRef.current;
          let pickedName: string | null = null;
          for (const hit of extHits) {
            if (!hit.object.visible) continue;
            let uniqueMatch: string | null = null;
            let fallbackMatch: string | null = null;
            let cur: THREE.Object3D | null = hit.object;
            while (cur && cur !== externalGroupRef.current) {
              const trimmed = typeof cur.name === 'string' ? cur.name.trim() : '';
              if (trimmed && trimmed !== 'world') {
                if (uniqueSet.has(trimmed)) {
                  uniqueMatch = trimmed;
                  break;
                }
                if (!fallbackMatch) {
                  fallbackMatch = trimmed;
                }
              }
              cur = cur.parent;
            }
            pickedName = uniqueMatch ?? fallbackMatch;
            if (pickedName) break;
          }
          onSelectExternalObjectRef.current?.(pickedName, {
            multi: e.ctrlKey || e.metaKey || e.shiftKey,
          });
        } else {
          onSelectObjectRef.current(null, { multi: e.ctrlKey || e.metaKey });
        }
      };
      canvasEl.addEventListener('pointerdown', onPointerDown);
      canvasEl.addEventListener('pointermove', onPointerMoveRender);
      canvasEl.addEventListener('pointerup', onPointerUp);
      canvasEl.addEventListener('wheel', onWheelRender, { passive: true });

      let renderNeeded = true;

      const renderLoop = () => {
        if (disposed || !renderer || !scene || !controls) {
          rafId = null;
          return;
        }
        if (document.visibilityState === 'hidden') {
          rafId = null;
          return;
        }
        if (!renderNeeded) {
          rafId = null;
          return;
        }
        rafId = null;
        renderNeeded = false;
        controls.update();
        renderer.render(scene, camera);
      };

      const scheduleRender = () => {
        if (disposed) return;
        renderNeeded = true;
        if (rafId === null) {
          rafId = requestAnimationFrame(renderLoop);
        }
      };

      scheduleRenderLocal = scheduleRender;
      scheduleRenderRef.current = scheduleRender;
      orbit.addEventListener('change', scheduleRender);

      const cancelCameraAnim = () => {
        if (cameraAnimRafRef.current !== null) {
          cancelAnimationFrame(cameraAnimRafRef.current);
          cameraAnimRafRef.current = null;
        }
      };
      orbit.addEventListener('start', cancelCameraAnim);
      orbit.addEventListener('start', scheduleRender);
      canvasEl.addEventListener('pointerdown', cancelCameraAnim);

      const api: Model3DEditorCameraApi = {
        getCameraPose: () => {
          if (disposed) return null;
          return {
            position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
            target: { x: orbit.target.x, y: orbit.target.y, z: orbit.target.z },
          };
        },
        getExternalExportRoot: () => {
          if (disposed || !externalGroupRef.current || externalGroupRef.current.children.length === 0) {
            return null;
          }
          return externalGroupRef.current;
        },
        setCameraPose: (pose: Model3DCameraPose, animate = true, durationMs = 320) => {
          if (disposed) return;
          cancelCameraAnim();
          if (!animate || durationMs <= 0) {
            camera.position.set(pose.position.x, pose.position.y, pose.position.z);
            orbit.target.set(pose.target.x, pose.target.y, pose.target.z);
            orbit.update();
            scheduleRender();
            return;
          }
          const startPos = camera.position.clone();
          const startTarget = orbit.target.clone();
          const endPos = new THREEModule.Vector3(pose.position.x, pose.position.y, pose.position.z);
          const endTarget = new THREEModule.Vector3(pose.target.x, pose.target.y, pose.target.z);
          const startTime = performance.now();
          const step = (now: number) => {
            if (disposed) {
              cameraAnimRafRef.current = null;
              return;
            }
            const t = Math.min(1, (now - startTime) / durationMs);
            const eased = 1 - Math.pow(1 - t, 3);
            camera.position.lerpVectors(startPos, endPos, eased);
            orbit.target.lerpVectors(startTarget, endTarget, eased);
            orbit.update();
            scheduleRender();
            if (t < 1) {
              cameraAnimRafRef.current = requestAnimationFrame(step);
            } else {
              camera.position.copy(endPos);
              orbit.target.copy(endTarget);
              orbit.update();
              scheduleRender();
              cameraAnimRafRef.current = null;
            }
          };
          cameraAnimRafRef.current = requestAnimationFrame(step);
        },
      };
      if (cameraApiPropRef.current) {
        cameraApiPropRef.current.current = api;
      }

      resetCameraRef.current = () => {
        cancelCameraAnim();
        const def = activeDefaultPoseRef.current;
        camera.position.set(def.position.x, def.position.y, def.position.z);
        orbit.target.set(def.target.x, def.target.y, def.target.z);
        orbit.update();
        scheduleRender();
      };

      onVisibilityChange = () => {
        if (document.visibilityState === 'visible' && !disposed) {
          scheduleRender();
        }
      };
      document.addEventListener('visibilitychange', onVisibilityChange);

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
      syncClippingPlanes();
      syncSelectionAttachment();
      scheduleRender();
    };

    void init();

    return () => {
      disposed = true;
      threeRef.current = null;
      scheduleRenderRef.current = null;
      resetCameraRef.current = null;
      if (cameraApiPropRef.current) {
        cameraApiPropRef.current.current = null;
      }
      if (cameraAnimRafRef.current !== null) {
        cancelAnimationFrame(cameraAnimRafRef.current);
        cameraAnimRafRef.current = null;
      }
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (explodeRafRef.current !== null) {
        cancelAnimationFrame(explodeRafRef.current);
        explodeRafRef.current = null;
      }
      if (animPreviewRafRef.current !== null) {
        cancelAnimationFrame(animPreviewRafRef.current);
        animPreviewRafRef.current = null;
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
        if (onPointerDown) canvasEl.removeEventListener('pointerdown', onPointerDown);
        if (onPointerMoveRender) canvasEl.removeEventListener('pointermove', onPointerMoveRender);
        if (onPointerUp) canvasEl.removeEventListener('pointerup', onPointerUp);
        if (onWheelRender) canvasEl.removeEventListener('wheel', onWheelRender);
      }
      if (transformRef.current) {
        if (onDraggingChanged) {
          transformRef.current.removeEventListener('dragging-changed', onDraggingChanged);
        }
        if (onTransformObjectChange) {
          transformRef.current.removeEventListener('objectChange', onTransformObjectChange);
        }
        transformRef.current.detach();
        transformRef.current.dispose();
        transformRef.current = null;
      }
      if (boxHelperRef.current) {
        boxHelperRef.current.dispose();
        boxHelperRef.current = null;
      }
      if (multiBoxHelperGroupRef.current) {
        multiBoxHelperGroupRef.current.children.forEach((child) => {
          (child as THREE.BoxHelper).dispose?.();
        });
        multiBoxHelperGroupRef.current.clear();
        multiBoxHelperGroupRef.current = null;
      }
      if (controls) {
        if (scheduleRenderLocal) {
          controls.removeEventListener('change', scheduleRenderLocal);
        }
        controls.dispose();
      }
      if (contentGroupRef.current) {
        disposeMeshResources(contentGroupRef.current);
        contentGroupRef.current.clear();
        contentGroupRef.current = null;
      }
      if (externalGroupRef.current) {
        disposeMeshResources(externalGroupRef.current);
        externalGroupRef.current.clear();
        externalGroupRef.current = null;
      }
      controlsInternalRef.current = null;
      cameraInternalRef.current = null;
      setSceneReady(false);
      if (clippingHelperGroupRef.current) {
        disposeMeshResources(clippingHelperGroupRef.current);
        clippingHelperGroupRef.current.clear();
        clippingHelperGroupRef.current = null;
      }
      if (gridRef.current) {
        gridRef.current.dispose();
        gridRef.current = null;
      }
      if (axesRef.current) {
        axesRef.current.dispose();
        axesRef.current = null;
      }
      if (renderer) {
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        renderer = null;
      }
    };
    // Initial scene setup runs once per mount; objects/helpers sync in separate effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridSizeMeters, gridDivisions]);

  useEffect(() => {
    const THREEModule = threeRef.current;
    const group = contentGroupRef.current;
    if (!THREEModule || !group) return;

    // While actively dragging with TransformControls, keep the attached mesh intact.
    if (isGizmoDraggingRef.current) return;

    const existingIds = group.children.map((c) => c.userData?.objectId);
    const nextIds = objects.map((o) => o.id);
    const sameOrder =
      existingIds.length === nextIds.length &&
      existingIds.every((id, idx) => id === nextIds[idx]);

    const currentOffsets = computeExplodeOffsets({
      objects,
      layers,
      explodeConfig: explodeConfigRef.current,
    });

    if (sameOrder) {
      objects.forEach((item, idx) => {
        const mesh = group.children[idx] as THREE.Mesh | undefined;
        if (!mesh) return;
        const disp = getDisplayPosition(
          item,
          currentOffsets[item.id],
          animatedFactorRef.current,
        );
        mesh.position.set(disp.x, disp.y, disp.z);
        mesh.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        mesh.scale.set(item.scale.x, item.scale.y, item.scale.z);
        mesh.visible = getEffectiveObjectVisibility(item, layers);

        const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
        if (mat && mat.isMeshStandardMaterial) {
          mat.color.set(item.material.color);
          mat.metalness = item.material.metalness;
          mat.roughness = item.material.roughness;
          mat.opacity = item.material.opacity;
          const isTransparent = item.material.transparent || item.material.opacity < 1;
          if (mat.transparent !== isTransparent) {
            mat.transparent = isTransparent;
            mat.needsUpdate = true;
          }
          mat.depthWrite = !isTransparent;
        }
      });
    } else {
      transformRef.current?.detach();
      disposeMeshResources(group);
      group.clear();
      for (const item of objects) {
        const mesh = buildMeshForObject(THREEModule, item);
        const disp = getDisplayPosition(
          item,
          currentOffsets[item.id],
          animatedFactorRef.current,
        );
        mesh.position.set(disp.x, disp.y, disp.z);
        mesh.visible = getEffectiveObjectVisibility(item, layers);
        group.add(mesh);
      }
    }

    syncClippingPlanes();
    syncSelectionAttachment();
  }, [objects, layers]);

  useEffect(() => {
    syncClippingPlanes();
  }, [clippingPlanes, animationPreview?.active, animationPreview?.targetStep]);

  useEffect(() => {
    const THREEModule = threeRef.current;
    const group = contentGroupRef.current;
    if (!THREEModule || !group) return;

    if (animPreviewRafRef.current !== null) {
      cancelAnimationFrame(animPreviewRafRef.current);
      animPreviewRafRef.current = null;
    }

    if (!animationPreview?.active || !animationPreview.targetStep) {
      const currentOffsets = computeExplodeOffsets({
        objects,
        layers,
        explodeConfig: explodeConfigRef.current,
      });
      objects.forEach((item, idx) => {
        const mesh = group.children[idx] as THREE.Mesh | undefined;
        if (!mesh) return;
        const disp = getDisplayPosition(
          item,
          currentOffsets[item.id],
          animatedFactorRef.current,
        );
        mesh.position.set(disp.x, disp.y, disp.z);
        mesh.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
        mesh.scale.set(item.scale.x, item.scale.y, item.scale.z);
        mesh.visible = getEffectiveObjectVisibility(item, layers);
      });
      syncClippingPlanes();
      syncSelectionAttachment();
      scheduleRenderRef.current?.();
      return;
    }

    syncSelectionAttachment();
    syncClippingPlanes();

    const stepTarget = animationPreview.targetStep;
    const transitions = objects.map((item, idx) => {
      const mesh = group.children[idx] as THREE.Mesh | undefined;
      const target = resolveAnimationStepObjectTarget(item, layers, stepTarget);
      if (mesh) {
        mesh.visible = target.visible;
      }
      const startPos = mesh
        ? mesh.position.clone()
        : new THREEModule.Vector3(item.position.x, item.position.y, item.position.z);
      const startQuat = mesh
        ? mesh.quaternion.clone()
        : new THREEModule.Quaternion().setFromEuler(
            new THREEModule.Euler(item.rotation.x, item.rotation.y, item.rotation.z),
          );
      const startScale = mesh
        ? mesh.scale.clone()
        : new THREEModule.Vector3(item.scale.x, item.scale.y, item.scale.z);
      const endPos = new THREEModule.Vector3(target.position.x, target.position.y, target.position.z);
      const endQuat = new THREEModule.Quaternion().setFromEuler(
        new THREEModule.Euler(target.rotation.x, target.rotation.y, target.rotation.z),
      );
      const endScale = new THREEModule.Vector3(target.scale.x, target.scale.y, target.scale.z);
      return { mesh, startPos, startQuat, startScale, endPos, endQuat, endScale };
    });

    const durationMs = animationPreview.transitionDurationMs;
    if (!animationPreview.animateTransition || durationMs <= 0) {
      for (const tr of transitions) {
        if (!tr.mesh) continue;
        tr.mesh.position.copy(tr.endPos);
        tr.mesh.quaternion.copy(tr.endQuat);
        tr.mesh.scale.copy(tr.endScale);
      }
      scheduleRenderRef.current?.();
      return;
    }

    const startTime = performance.now();
    const interpQuat = new THREEModule.Quaternion();
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      for (const tr of transitions) {
        if (!tr.mesh) continue;
        tr.mesh.position.lerpVectors(tr.startPos, tr.endPos, eased);
        interpQuat.slerpQuaternions(tr.startQuat, tr.endQuat, eased);
        tr.mesh.quaternion.copy(interpQuat);
        tr.mesh.scale.lerpVectors(tr.startScale, tr.endScale, eased);
      }
      scheduleRenderRef.current?.();
      if (t < 1) {
        animPreviewRafRef.current = requestAnimationFrame(tick);
      } else {
        animPreviewRafRef.current = null;
      }
    };

    animPreviewRafRef.current = requestAnimationFrame(tick);

    return () => {
      if (animPreviewRafRef.current !== null) {
        cancelAnimationFrame(animPreviewRafRef.current);
        animPreviewRafRef.current = null;
      }
    };
  }, [
    animationPreview?.active,
    animationPreview?.transitionKey,
    animationPreview?.targetStep,
    animationPreview?.animateTransition,
    animationPreview?.transitionDurationMs,
    objects,
    layers,
  ]);

  useEffect(() => {
    const group = contentGroupRef.current;
    const targetFactor = explodeConfig?.enabled
      ? Math.min(1, Math.max(0, explodeConfig.factor))
      : 0;

    if (explodeRafRef.current !== null) {
      cancelAnimationFrame(explodeRafRef.current);
      explodeRafRef.current = null;
    }

    const offsets = computeExplodeOffsets({ objects, layers, explodeConfig });

    const applyFactor = (factor: number) => {
      if (!group) return;
      objects.forEach((item, idx) => {
        const mesh = group.children[idx] as THREE.Mesh | undefined;
        if (!mesh) return;
        const disp = getDisplayPosition(item, offsets[item.id], factor);
        mesh.position.set(disp.x, disp.y, disp.z);
      });
      if (boxHelperRef.current && boxHelperRef.current.visible) {
        boxHelperRef.current.update();
      }
      if (multiBoxHelperGroupRef.current) {
        multiBoxHelperGroupRef.current.children.forEach((child) => {
          (child as THREE.BoxHelper).update?.();
        });
      }
      scheduleRenderRef.current?.();
    };

    if (!group || Math.abs(animatedFactorRef.current - targetFactor) < 0.002) {
      animatedFactorRef.current = targetFactor;
      applyFactor(targetFactor);
      syncSelectionAttachment();
      return;
    }

    const startFactor = animatedFactorRef.current;
    const startTime = performance.now();
    const durationMs = 180;

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const nextFactor = startFactor + (targetFactor - startFactor) * eased;
      animatedFactorRef.current = nextFactor;
      applyFactor(nextFactor);

      if (t < 1) {
        explodeRafRef.current = requestAnimationFrame(step);
      } else {
        animatedFactorRef.current = targetFactor;
        applyFactor(targetFactor);
        explodeRafRef.current = null;
        syncSelectionAttachment();
      }
    };

    syncSelectionAttachment();
    explodeRafRef.current = requestAnimationFrame(step);

    return () => {
      if (explodeRafRef.current !== null) {
        cancelAnimationFrame(explodeRafRef.current);
        explodeRafRef.current = null;
      }
    };
  }, [explodeConfig, objects, layers]);

  useEffect(() => {
    syncSelectionAttachment();
  }, [selectedObjectId, selectedObjectIds, disableTransformGizmo]);

  useEffect(() => {
    if (transformRef.current) {
      transformRef.current.setMode(transformMode);
      scheduleRenderRef.current?.();
    }
  }, [transformMode]);

  useEffect(() => {
    if (gridRef.current) {
      gridRef.current.visible = showGrid;
    }
    if (axesRef.current) {
      axesRef.current.visible = showAxes;
    }
    scheduleRenderRef.current?.();
  }, [showGrid, showAxes]);

  useEffect(() => {
    if (resetSignal > 0) {
      resetCameraRef.current?.();
    }
  }, [resetSignal]);

  useEffect(() => {
    const THREEModule = threeRef.current;
    const extGroup = externalGroupRef.current;
    if (!sceneReady || !THREEModule || !extGroup) return;

    const buffer = externalGlbSource?.buffer ?? null;
    const trimmedUrl = (externalGlbSource?.url ?? '').trim();

    if (objects.length > 0 || (!buffer && !trimmedUrl)) {
      if (extGroup.children.length > 0) {
        disposeMeshResources(extGroup);
        extGroup.clear();
        scheduleRenderRef.current?.();
      }
      externalUniqueNamesSetRef.current = new Set();
      activeDefaultPoseRef.current = {
        position: { x: 5.5, y: 4.2, z: 6.5 },
        target: { x: 0, y: 0.5, z: 0 },
      };
      setExternalLoading(false);
      return;
    }

    let cancelled = false;
    const abortController = new AbortController();
    setExternalLoading(true);
    onExternalGlbErrorRef.current?.(null);

    (async () => {
      try {
        const [{ GLTFLoader }, { DRACOLoader }] = await Promise.all([
          import('three/examples/jsm/loaders/GLTFLoader.js'),
          import('three/examples/jsm/loaders/DRACOLoader.js'),
        ]);
        const arrayBuffer =
          buffer !== null
            ? buffer.slice(0)
            : await (async () => {
                const res = await fetch(trimmedUrl, { signal: abortController.signal });
                if (!res.ok) {
                  throw new Error(`HTTP ${res.status}`);
                }
                return res.arrayBuffer();
              })();
        if (cancelled) return;

        const dracoLoader = new DRACOLoader();
        dracoLoader.setDecoderPath('/draco/gltf/');
        const gltfLoader = new GLTFLoader();
        gltfLoader.setDRACOLoader(dracoLoader);

        try {
          const gltf = await new Promise<{ scene: THREE.Object3D }>((resolve, reject) => {
            gltfLoader.parse(arrayBuffer, '', resolve, reject);
          });
          if (cancelled) {
            disposeMeshResources(gltf.scene);
            return;
          }

          if (extGroup.children.length > 0) {
            disposeMeshResources(extGroup);
            extGroup.clear();
          }
          extGroup.position.set(0, 0, 0);
          extGroup.rotation.set(0, 0, 0);
          extGroup.scale.set(1, 1, 1);
          extGroup.visible = true;

          const root = gltf.scene;
          const box = new THREEModule.Box3().setFromObject(root);
          const center = box.getCenter(new THREEModule.Vector3());
          const size = box.getSize(new THREEModule.Vector3());
          root.position.sub(center);
          extGroup.add(root);

          const maxDim = Math.max(size.x, size.y, size.z, 1);
          const dist = maxDim * 1.9;
          const nextDefaultPose: Model3DCameraPose = {
            position: { x: dist * 0.85, y: dist * 0.65, z: dist * 0.95 },
            target: { x: 0, y: 0, z: 0 },
          };
          activeDefaultPoseRef.current = nextDefaultPose;
          const cam = cameraInternalRef.current;
          const ctrl = controlsInternalRef.current;
          if (cam && ctrl) {
            cam.far = Math.max(dist * 15, 500);
            cam.updateProjectionMatrix();
            cam.position.set(
              nextDefaultPose.position.x,
              nextDefaultPose.position.y,
              nextDefaultPose.position.z,
            );
            ctrl.target.set(0, 0, 0);
            ctrl.update();
          }

          const names = extractUniqueGlbMeshNodeNames(root);
          externalUniqueNamesSetRef.current = new Set(names);
          const baselines: Record<string, Model3DExternalNodeTransform> = {
            [WHOLE_EXTERNAL_MODEL_ID]: {
              position: { x: 0, y: 0, z: 0 },
              rotation: { x: 0, y: 0, z: 0 },
              scale: { x: 1, y: 1, z: 1 },
              visible: true,
            },
          };
          const nameSet = new Set(names);
          root.traverse((obj) => {
            const nodeName = typeof obj.name === 'string' ? obj.name.trim() : '';
            if (!nodeName || !nameSet.has(nodeName) || baselines[nodeName]) return;
            baselines[nodeName] = {
              position: { x: obj.position.x, y: obj.position.y, z: obj.position.z },
              rotation: { x: obj.rotation.x, y: obj.rotation.y, z: obj.rotation.z },
              scale: { x: obj.scale.x, y: obj.scale.y, z: obj.scale.z },
              visible: obj.visible !== false,
            };
          });
          externalBaselinesRef.current = baselines;
          const initOverrides = externalNodeOverridesRef.current;
          if (initOverrides) {
            const wholeSpec = initOverrides[WHOLE_EXTERNAL_MODEL_ID];
            if (wholeSpec) {
              extGroup.position.set(wholeSpec.position.x, wholeSpec.position.y, wholeSpec.position.z);
              extGroup.rotation.set(wholeSpec.rotation.x, wholeSpec.rotation.y, wholeSpec.rotation.z);
              extGroup.scale.set(
                Math.max(wholeSpec.scale.x, MIN_GEOMETRY_SIZE_METERS),
                Math.max(wholeSpec.scale.y, MIN_GEOMETRY_SIZE_METERS),
                Math.max(wholeSpec.scale.z, MIN_GEOMETRY_SIZE_METERS),
              );
              extGroup.visible = wholeSpec.visible;
            }
            root.traverse((obj) => {
              const nodeName = typeof obj.name === 'string' ? obj.name.trim() : '';
              if (!nodeName) return;
              const spec = initOverrides[nodeName];
              if (!spec) return;
              obj.position.set(spec.position.x, spec.position.y, spec.position.z);
              obj.rotation.set(spec.rotation.x, spec.rotation.y, spec.rotation.z);
              obj.scale.set(
                Math.max(spec.scale.x, MIN_GEOMETRY_SIZE_METERS),
                Math.max(spec.scale.y, MIN_GEOMETRY_SIZE_METERS),
                Math.max(spec.scale.z, MIN_GEOMETRY_SIZE_METERS),
              );
              obj.visible = spec.visible;
            });
          }
          onExternalNodeBaselinesRef.current?.(baselines);
          onExternalGlbLoadedRef.current?.(names, maxDim);
          syncClippingPlanes();
          scheduleRenderRef.current?.();
        } finally {
          dracoLoader.dispose();
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        const msg =
          err instanceof Error && err.message
            ? `GLB betöltése sikertelen (${err.message}).`
            : 'GLB betöltése sikertelen.';
        onExternalGlbErrorRef.current?.(msg);
      } finally {
        if (!cancelled) {
          setExternalLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      abortController.abort();
    };
  }, [sceneReady, objects.length, externalGlbSource?.url, externalGlbSource?.buffer]);

  useEffect(() => {
    const extGroup = externalGroupRef.current;
    if (!extGroup || objects.length > 0 || isGizmoDraggingRef.current) return;
    const overrides = externalNodeOverrides ?? {};
    const baselines = externalBaselinesRef.current;

    const wholeSpec = overrides[WHOLE_EXTERNAL_MODEL_ID] ?? baselines[WHOLE_EXTERNAL_MODEL_ID];
    if (wholeSpec) {
      extGroup.position.set(wholeSpec.position.x, wholeSpec.position.y, wholeSpec.position.z);
      extGroup.rotation.set(wholeSpec.rotation.x, wholeSpec.rotation.y, wholeSpec.rotation.z);
      extGroup.scale.set(
        Math.max(wholeSpec.scale.x, MIN_GEOMETRY_SIZE_METERS),
        Math.max(wholeSpec.scale.y, MIN_GEOMETRY_SIZE_METERS),
        Math.max(wholeSpec.scale.z, MIN_GEOMETRY_SIZE_METERS),
      );
      extGroup.visible = wholeSpec.visible;
    }

    extGroup.traverse((obj) => {
      if (obj === extGroup) return;
      const nodeName = typeof obj.name === 'string' ? obj.name.trim() : '';
      if (!nodeName) return;
      const spec = overrides[nodeName] ?? baselines[nodeName];
      if (!spec) return;
      obj.position.set(spec.position.x, spec.position.y, spec.position.z);
      obj.rotation.set(spec.rotation.x, spec.rotation.y, spec.rotation.z);
      obj.scale.set(
        Math.max(spec.scale.x, MIN_GEOMETRY_SIZE_METERS),
        Math.max(spec.scale.y, MIN_GEOMETRY_SIZE_METERS),
        Math.max(spec.scale.z, MIN_GEOMETRY_SIZE_METERS),
      );
      obj.visible = spec.visible;
    });
    if (boxHelperRef.current?.visible && selectedExternalObjectId) {
      let matched: THREE.Object3D | null = null;
      if (selectedExternalObjectId === WHOLE_EXTERNAL_MODEL_ID) {
        matched = extGroup;
      } else {
        extGroup.traverse((obj) => {
          const nodeName = typeof obj.name === 'string' ? obj.name.trim() : '';
          if (!matched && nodeName === selectedExternalObjectId) {
            matched = obj;
          }
        });
      }
      if (matched && (matched as THREE.Object3D).visible) {
        boxHelperRef.current.setFromObject(matched);
      } else {
        boxHelperRef.current.visible = false;
      }
    }
    if (multiBoxHelperGroupRef.current) {
      multiBoxHelperGroupRef.current.children.forEach((child) => {
        (child as THREE.BoxHelper).update?.();
      });
    }
    scheduleRenderRef.current?.();
  }, [externalNodeOverrides, objects.length, externalLoading, selectedExternalObjectId]);

  useEffect(() => {
    const THREEModule = threeRef.current;
    const extGroup = externalGroupRef.current;
    const boxHelper = boxHelperRef.current;
    const multiGroup = multiBoxHelperGroupRef.current;
    const transform = transformRef.current;
    if (!THREEModule || !extGroup || !boxHelper || objects.length > 0) return;

    if (multiGroup) {
      multiGroup.children.forEach((child) => {
        (child as THREE.BoxHelper).dispose?.();
      });
      multiGroup.clear();
    }

    const activeIds =
      selectedExternalObjectIds && selectedExternalObjectIds.length > 0
        ? selectedExternalObjectIds
        : selectedExternalObjectId
        ? [selectedExternalObjectId]
        : [];

    if (activeIds.length === 0) {
      boxHelper.visible = false;
      if (transform && transform.object && !transform.object.userData?.objectId) {
        transform.detach();
      }
      scheduleRenderRef.current?.();
      return;
    }

    const showHelpers = !isPreviewActiveRef.current && !disableTransformGizmoRef.current;
    const primaryId = activeIds[0];
    let primaryNode: THREE.Object3D | null = null;

    activeIds.forEach((id, idx) => {
      let matched: THREE.Object3D | null = null;
      if (id === WHOLE_EXTERNAL_MODEL_ID) {
        matched = extGroup.children.length > 0 ? extGroup : null;
      } else {
        extGroup.traverse((obj) => {
          const nodeName = typeof obj.name === 'string' ? obj.name.trim() : '';
          if (!matched && nodeName === id) {
            matched = obj;
          }
        });
      }
      if (!matched || !(matched as THREE.Object3D).visible) return;
      const node = matched as THREE.Object3D;
      if (idx === 0 && id === primaryId) {
        primaryNode = node;
      } else if (multiGroup && showHelpers) {
        const helper = new THREEModule.BoxHelper(node, 0x38bdf8);
        helper.userData.isEditorHelper = true;
        multiGroup.add(helper);
      }
    });

    if (primaryNode) {
      boxHelper.setFromObject(primaryNode);
      boxHelper.visible = showHelpers;
      if (transform) {
        if (isPreviewActiveRef.current || disableTransformGizmoRef.current) {
          transform.detach();
        } else if (transform.object !== primaryNode) {
          transform.attach(primaryNode);
        }
      }
    } else {
      boxHelper.visible = false;
      transform?.detach();
    }
    scheduleRenderRef.current?.();
  }, [
    selectedExternalObjectId,
    selectedExternalObjectIds,
    externalNodeOverrides,
    objects.length,
    externalLoading,
    disableTransformGizmo,
    animationPreview?.active,
  ]);

  return (
    <div
      className="relative w-full h-full min-h-[300px] bg-[#0f172a] overflow-hidden select-none"
      onContextMenu={(e) => e.preventDefault()}
      onMouseDown={(e) => {
        if (e.button === 2) e.preventDefault();
      }}
    >
      <div ref={mountRef} className="w-full h-full touch-none" />
      {externalLoading && (
        <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-[#303238]/90 border border-[#55575E] text-[11px] font-semibold text-[#E2E4E8] pointer-events-none">
          GLB modell betöltése...
        </div>
      )}
      {contextLost && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0f172a]/90 p-6 text-center gap-2">
          <AlertTriangle className="w-7 h-7 text-amber-400" />
          <p className="text-xs font-bold text-amber-200">
            A WebGL grafikus kontextus megszakadt. Zárd be és nyisd meg újra a 3D szerkesztőt.
          </p>
        </div>
      )}
    </div>
  );
}
