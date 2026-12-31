import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Box,
  Circle,
  Cylinder,
  Triangle,
  Square,
  Grid,
  Move3d,
  RotateCcw,
  X,
  Info,
} from 'lucide-react';
import Model3DEditorCanvas from './Model3DEditorCanvas';
import {
  MAX_SCENE_OBJECTS,
  createDefaultSceneObject,
  createEmptySceneProject,
  fromMeters,
  type Model3DObjectPreset,
  type Model3DSceneProject,
  type Model3DUnit,
} from '../lib/model3dScene';

export interface Model3DEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PRIMITIVE_BUTTONS: Array<{
  preset: Model3DObjectPreset;
  label: string;
  icon: typeof Box;
}> = [
  { preset: 'cube', label: 'Kocka', icon: Box },
  { preset: 'box', label: 'Téglatest', icon: Box },
  { preset: 'sphere', label: 'Gömb', icon: Circle },
  { preset: 'cylinder', label: 'Henger', icon: Cylinder },
  { preset: 'cone', label: 'Kúp', icon: Triangle },
  { preset: 'plane', label: 'Sík', icon: Square },
];

export default function Model3DEditorModal({ isOpen, onClose }: Model3DEditorModalProps) {
  const [project, setProject] = useState<Model3DSceneProject>(() => createEmptySceneProject('cm'));
  const [resetSignal, setResetSignal] = useState(0);

  if (!isOpen) return null;

  const handleAddObject = (preset: Model3DObjectPreset) => {
    setProject((prev) => {
      if (prev.objects.length >= MAX_SCENE_OBJECTS) return prev;
      const nextObj = createDefaultSceneObject(
        preset,
        prev.objects.length + 1,
        prev.objects.length,
      );
      return {
        ...prev,
        objects: [...prev.objects, nextObj],
      };
    });
  };

  const handleUnitChange = (unit: Model3DUnit) => {
    setProject((prev) => ({ ...prev, unit }));
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[1250] flex flex-col w-full h-[100dvh] bg-[#020617] text-[#f8fafc] overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="3D Szerkesztő Stúdió"
    >
      {/* Top Toolbar */}
      <header className="shrink-0 min-h-14 border-b border-white/10 bg-[#0f172a] px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#14b8a6]/20 border border-[#14b8a6]/40 flex items-center justify-center shrink-0">
            <Box className="w-4 h-4 text-[#2dd4bf]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold tracking-tight truncate">
              3D Szerkesztő Stúdió
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              1 egység = 1 méter · Rács: 10 m
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <div className="inline-flex rounded-lg border border-white/15 bg-[#020617] p-0.5">
            {(['mm', 'cm', 'm'] as const).map((unit) => (
              <button
                key={unit}
                type="button"
                onClick={() => handleUnitChange(unit)}
                className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                  project.unit === unit
                    ? 'bg-[#14b8a6] text-[#051a2e]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {unit}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              setProject((p) => ({
                ...p,
                settings: { ...p.settings, showGrid: !p.settings.showGrid },
              }))
            }
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
              project.settings.showGrid
                ? 'bg-[#0b2a4a] text-[#2dd4bf] border-[#14b8a6]/50'
                : 'bg-[#020617] text-slate-400 border-white/10'
            }`}
          >
            <Grid size={13} />
            <span>Rács</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setProject((p) => ({
                ...p,
                settings: { ...p.settings, showAxes: !p.settings.showAxes },
              }))
            }
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
              project.settings.showAxes
                ? 'bg-[#0b2a4a] text-[#2dd4bf] border-[#14b8a6]/50'
                : 'bg-[#020617] text-slate-400 border-white/10'
            }`}
          >
            <Move3d size={13} />
            <span>Tengelyek</span>
          </button>

          <button
            type="button"
            onClick={() => setResetSignal((s) => s + 1)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border border-white/15 bg-[#020617] text-slate-200 hover:border-[#2dd4bf]/60 cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>Alapnézet</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X size={14} />
            <span>Bezárás</span>
          </button>
        </div>
      </header>

      {/* Main 3-column Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {/* Left Panel: Primitive Palette & Object List */}
        <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-white/10 bg-[#0b1324] p-3 flex flex-col gap-3 lg:overflow-y-auto">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#2dd4bf] mb-2">
              Alapobjektumok hozzáadása
            </p>
            <div className="grid grid-cols-3 lg:grid-cols-2 gap-1.5">
              {PRIMITIVE_BUTTONS.map(({ preset, label, icon: Icon }) => (
                <button
                  key={preset}
                  type="button"
                  disabled={project.objects.length >= MAX_SCENE_OBJECTS}
                  onClick={() => handleAddObject(preset)}
                  className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-bold border border-white/10 bg-[#0f172a] hover:border-[#14b8a6]/60 hover:bg-[#0b2a4a] text-slate-100 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Icon size={13} className="text-[#2dd4bf] shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between mb-1.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Jelenet objektumai
              </p>
              <span className="text-[11px] font-bold text-[#2dd4bf]">
                {project.objects.length} / {MAX_SCENE_OBJECTS}
              </span>
            </div>

            {project.objects.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-2">
                Még nincs objektum a jelenetben. Kattints egy fenti formára!
              </p>
            ) : (
              <ul className="space-y-1.5 max-h-40 lg:max-h-none overflow-y-auto">
                {project.objects.map((obj) => (
                  <li
                    key={obj.id}
                    className="rounded-lg border border-white/10 bg-[#0f172a] px-2.5 py-2 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: obj.material.color }}
                      />
                      <span className="font-semibold truncate">{obj.name}</span>
                    </div>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {fromMeters(obj.dimensions.width, project.unit)}×
                      {fromMeters(obj.dimensions.height, project.unit)} {project.unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {/* Center: 3D Canvas */}
        <main className="flex-1 min-h-[320px] lg:min-h-0 relative">
          <Model3DEditorCanvas
            objects={project.objects}
            showGrid={project.settings.showGrid}
            showAxes={project.settings.showAxes}
            gridSizeMeters={project.settings.gridSizeMeters}
            gridDivisions={project.settings.gridDivisions}
            resetSignal={resetSignal}
          />
        </main>

        {/* Right Panel: Future Inspector Placeholder */}
        <aside className="w-full lg:w-64 shrink-0 border-t lg:border-t-0 lg:border-l border-white/10 bg-[#0b1324] p-3 flex flex-col gap-3">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Tulajdonságok
          </p>
          <div className="rounded-xl border border-[#14b8a6]/25 bg-[#0f172a] p-3 space-y-2 text-xs text-slate-300">
            <div className="flex items-center gap-1.5 text-[#2dd4bf] font-bold">
              <Info size={14} />
              <span>7C-1 Munkaterület</span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Az objektumkijelölés, X/Y/Z transzformáció, anyagbeállítások és GLB export a következő 7C szakaszokban készülnek el.
            </p>
            <p className="text-[11px] text-slate-400">
              Kamera: bal gomb / 1 ujj = forgatás, görgő / 2 ujj = zoom, jobb gomb = mozgatás.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
