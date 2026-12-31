import { useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type * as THREE from 'three';
import type { Model3DSceneObject } from '../lib/model3dScene';

export interface Model3DEditorCanvasProps {
  objects: Model3DSceneObject[];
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

  const material = new THREEModule.MeshStandardMaterial({
    color: item.material.color,
    metalness: item.material.metalness,
    roughness: item.material.roughness,
    opacity: item.material.opacity,
    transparent: item.material.transparent || item.material.opacity < 1,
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
  showGrid = true,
  showAxes = true,
  gridSizeMeters = 10,
  gridDivisions = 20,
  resetSignal = 0,
}: Model3DEditorCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const threeRef = useRef<typeof THREE | null>(null);
  const contentGroupRef = useRef<THREE.Group | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const axesRef = useRef<THREE.AxesHelper | null>(null);
  const scheduleRenderRef = useRef<(() => void) | null>(null);
  const resetCameraRef = useRef<(() => void) | null>(null);
  const objectsRef = useRef<Model3DSceneObject[]>(objects);
  objectsRef.current = objects;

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
      enableDamping: boolean;
      dampingFactor: number;
      target: THREE.Vector3;
      addEventListener: (type: string, listener: () => void) => void;
      removeEventListener: (type: string, listener: () => void) => void;
    } | null = null;
    let canvasEl: HTMLCanvasElement | null = null;
    let scheduleRenderLocal: (() => void) | null = null;
    let onVisibilityChange: (() => void) | null = null;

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
      const [THREEModule, { OrbitControls }] = await Promise.all([
        import('three'),
        import('three/examples/jsm/controls/OrbitControls.js'),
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
      for (const item of objectsRef.current) {
        contentGroup.add(buildMeshForObject(THREEModule, item));
      }

      const orbit = new OrbitControls(camera, renderer.domElement);
      orbit.enableDamping = true;
      orbit.dampingFactor = 0.08;
      orbit.target.copy(defaultTarget);
      orbit.update();
      controls = orbit;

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
        renderNeeded = false;
        controls.update();
        renderer.render(scene, camera);
        rafId = null;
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

      resetCameraRef.current = () => {
        camera.position.copy(defaultCamPos);
        orbit.target.copy(defaultTarget);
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

      scheduleRender();
    };

    void init();

    return () => {
      disposed = true;
      threeRef.current = null;
      scheduleRenderRef.current = null;
      resetCameraRef.current = null;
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

    disposeMeshResources(group);
    group.clear();
    for (const item of objects) {
      group.add(buildMeshForObject(THREEModule, item));
    }
    scheduleRenderRef.current?.();
  }, [objects]);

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

  return (
    <div className="relative w-full h-full min-h-[300px] bg-[#0f172a] overflow-hidden">
      <div ref={mountRef} className="w-full h-full touch-none" />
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
