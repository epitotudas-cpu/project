import { useState, useEffect, useCallback } from 'react';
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
  RotateCw,
  Maximize2,
  Move,
  X,
  Info,
} from 'lucide-react';
import Model3DEditorCanvas from './Model3DEditorCanvas';
import {
  MAX_SCENE_OBJECTS,
  MIN_GEOMETRY_SIZE_METERS,
  applyObjectTransformMeters,
  createDefaultSceneObject,
  createEmptySceneProject,
  fromMeters,
  normalizeHexColor,
  radiansToDegrees,
  updateObjectMaterialField,
  updateObjectPositionField,
  updateObjectRotationField,
  updateObjectScaleField,
  type Model3DMaterialType,
  type Model3DObjectPreset,
  type Model3DSceneProject,
  type Model3DTransformMode,
  type Model3DUnit,
  type Model3DVec3,
} from '../lib/model3dScene';

function HexColorInput({
  color,
  onCommit,
}: {
  color: string;
  onCommit: (hex: string) => void;
}) {
  const [draft, setDraft] = useState(color);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(color);
    }
  }, [color, focused]);

  const trimmed = draft.trim();
  const isValid = normalizeHexColor(trimmed) !== null;

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label="Színválasztó"
          value={normalizeHexColor(color) ?? '#8B9AAF'}
          onChange={(e) => {
            const next = e.target.value.toUpperCase();
            setDraft(next);
            onCommit(next);
          }}
          className="w-9 h-8 rounded-lg border border-white/15 bg-[#020617] cursor-pointer shrink-0 p-0.5"
        />
        <input
          type="text"
          aria-label="HEX színkód"
          value={draft}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            const normalized = normalizeHexColor(draft);
            if (normalized) {
              setDraft(normalized);
              onCommit(normalized);
            } else {
              setDraft(color);
            }
          }}
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            const normalized = normalizeHexColor(next);
            if (normalized) {
              onCommit(normalized);
            }
          }}
          placeholder="#8B9AAF"
          className="w-full px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#020617] text-xs font-mono text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#14b8a6]"
        />
      </div>
      {focused && !isValid && (
        <p className="text-[10px] text-amber-400">
          Érvényes HEX formátum: #RGB vagy #RRGGBB
        </p>
      )}
    </div>
  );
}

function NumericAxisInput({
  label,
  value,
  step,
  min,
  onCommit,
}: {
  label: string;
  value: number;
  step?: number;
  min?: number;
  onCommit: (num: number) => void;
}) {
  const [draft, setDraft] = useState<string>(() => String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-bold text-slate-400">{label}</span>
      <input
        type="number"
        step={step ?? 'any'}
        min={min}
        value={draft}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          const parsed = Number(draft);
          if (!Number.isFinite(parsed) || (typeof min === 'number' && parsed < min)) {
            setDraft(String(value));
          }
        }}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          if (next.trim() === '' || next === '-' || next === '.') return;
          const parsed = Number(next);
          if (!Number.isFinite(parsed)) return;
          if (typeof min === 'number' && parsed < min) return;
          onCommit(parsed);
        }}
        className="w-full px-2 py-1.5 rounded-lg border border-white/15 bg-[#020617] text-xs font-mono text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#14b8a6]"
      />
    </label>
  );
}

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
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [transformMode, setTransformMode] = useState<Model3DTransformMode>('translate');
  const [resetSignal, setResetSignal] = useState(0);

  const handleObjectTransform = useCallback(
    (
      id: string,
      transform: { position: Model3DVec3; rotation: Model3DVec3; scale: Model3DVec3 },
    ) => {
      setProject((prev) => ({
        ...prev,
        objects: prev.objects.map((o) =>
          o.id === id ? applyObjectTransformMeters(o, transform) : o,
        ),
      }));
    },
    [],
  );

  if (!isOpen) return null;

  const selectedObject = project.objects.find((o) => o.id === selectedObjectId) || null;

  const handleAddObject = (preset: Model3DObjectPreset) => {
    const nextObj = createDefaultSceneObject(
      preset,
      project.objects.length + 1,
      project.objects.length,
    );
    setProject((prev) => {
      if (prev.objects.length >= MAX_SCENE_OBJECTS) return prev;
      return {
        ...prev,
        objects: [...prev.objects, nextObj],
      };
    });
    setSelectedObjectId(nextObj.id);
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
          <div className="inline-flex rounded-lg border border-white/15 bg-[#020617] p-0.5" role="group" aria-label="Transzformációs mód">
            {(
              [
                { mode: 'translate', label: 'Mozgatás', icon: Move },
                { mode: 'rotate', label: 'Forgatás', icon: RotateCw },
                { mode: 'scale', label: 'Méretezés', icon: Maximize2 },
              ] as const
            ).map(({ mode, label, icon: Icon }) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTransformMode(mode)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                  transformMode === mode
                    ? 'bg-[#14b8a6] text-[#051a2e]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Icon size={12} />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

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
                {project.objects.map((obj) => {
                  const isSelected = selectedObject?.id === obj.id;
                  return (
                    <li key={obj.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedObjectId(obj.id)}
                        className={`w-full text-left rounded-lg border px-2.5 py-2 text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-[#14b8a6] bg-[#0b2a4a] text-white'
                            : 'border-white/10 bg-[#0f172a] text-slate-200 hover:border-[#14b8a6]/50'
                        }`}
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
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>

        {/* Center: 3D Canvas */}
        <main className="flex-1 min-h-[320px] lg:min-h-0 relative">
          <Model3DEditorCanvas
            objects={project.objects}
            selectedObjectId={selectedObject?.id ?? null}
            transformMode={transformMode}
            onSelectObject={setSelectedObjectId}
            onObjectTransform={handleObjectTransform}
            showGrid={project.settings.showGrid}
            showAxes={project.settings.showAxes}
            gridSizeMeters={project.settings.gridSizeMeters}
            gridDivisions={project.settings.gridDivisions}
            resetSignal={resetSignal}
          />
        </main>

        {/* Right Panel: Numeric Inspector */}
        <aside className="w-full lg:w-72 shrink-0 border-t lg:border-t-0 lg:border-l border-white/10 bg-[#0b1324] p-3 flex flex-col gap-3 lg:overflow-y-auto">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              Tulajdonságok
            </p>
            {selectedObject && (
              <button
                type="button"
                onClick={() => setSelectedObjectId(null)}
                className="text-[11px] font-semibold text-slate-400 hover:text-white cursor-pointer"
              >
                Kijelölés törlése
              </button>
            )}
          </div>

          {selectedObject ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-[#14b8a6]/30 bg-[#0f172a] p-2.5 flex items-center gap-2">
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: selectedObject.material.color }}
                />
                <span className="text-xs font-bold truncate">{selectedObject.name}</span>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0f172a] p-2.5 space-y-2">
                <p className="text-[11px] font-bold text-[#2dd4bf]">
                  Pozíció ({project.unit})
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <NumericAxisInput
                      key={`pos-${selectedObject.id}-${axis}`}
                      label={axis.toUpperCase()}
                      value={fromMeters(selectedObject.position[axis], project.unit)}
                      step={project.unit === 'mm' ? 10 : project.unit === 'cm' ? 1 : 0.1}
                      onCommit={(val) =>
                        setProject((prev) => ({
                          ...prev,
                          objects: prev.objects.map((o) => {
                            if (o.id !== selectedObject.id) return o;
                            return updateObjectPositionField(o, axis, val, prev.unit) ?? o;
                          }),
                        }))
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0f172a] p-2.5 space-y-2">
                <p className="text-[11px] font-bold text-[#2dd4bf]">
                  Forgatás (°)
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <NumericAxisInput
                      key={`rot-${selectedObject.id}-${axis}`}
                      label={axis.toUpperCase()}
                      value={radiansToDegrees(selectedObject.rotation[axis])}
                      step={5}
                      onCommit={(val) =>
                        setProject((prev) => ({
                          ...prev,
                          objects: prev.objects.map((o) => {
                            if (o.id !== selectedObject.id) return o;
                            return updateObjectRotationField(o, axis, val) ?? o;
                          }),
                        }))
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0f172a] p-2.5 space-y-2">
                <p className="text-[11px] font-bold text-[#2dd4bf]">
                  Méretezés (szorzó)
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <NumericAxisInput
                      key={`scale-${selectedObject.id}-${axis}`}
                      label={axis.toUpperCase()}
                      value={Math.round(selectedObject.scale[axis] * 1000) / 1000}
                      step={0.1}
                      min={MIN_GEOMETRY_SIZE_METERS}
                      onCommit={(val) =>
                        setProject((prev) => ({
                          ...prev,
                          objects: prev.objects.map((o) => {
                            if (o.id !== selectedObject.id) return o;
                            return updateObjectScaleField(o, axis, val) ?? o;
                          }),
                        }))
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0f172a] p-2.5 space-y-2.5">
                <p className="text-[11px] font-bold text-[#2dd4bf]">
                  Anyag és szín
                </p>

                <HexColorInput
                  key={`color-${selectedObject.id}`}
                  color={selectedObject.material.color}
                  onCommit={(hex) =>
                    setProject((prev) => ({
                      ...prev,
                      objects: prev.objects.map((o) => {
                        if (o.id !== selectedObject.id) return o;
                        return updateObjectMaterialField(o, { color: hex }) ?? o;
                      }),
                    }))
                  }
                />

                <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Anyagtípus">
                  {(
                    [
                      { type: 'standard', label: 'Standard' },
                      { type: 'metal', label: 'Metal' },
                    ] as Array<{ type: Model3DMaterialType; label: string }>
                  ).map(({ type, label }) => {
                    const active = (selectedObject.material.materialType ?? 'standard') === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() =>
                          setProject((prev) => ({
                            ...prev,
                            objects: prev.objects.map((o) => {
                              if (o.id !== selectedObject.id) return o;
                              return updateObjectMaterialField(o, { materialType: type }) ?? o;
                            }),
                          }))
                        }
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#14b8a6] text-[#051a2e] border-[#2dd4bf]'
                            : 'bg-[#020617] text-slate-300 border-white/15 hover:border-[#14b8a6]/60'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-semibold">Érdesség (Roughness)</span>
                    <span className="font-mono text-[#2dd4bf]">
                      {selectedObject.material.roughness.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Roughness"
                    min={0}
                    max={1}
                    step={0.01}
                    value={selectedObject.material.roughness}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setProject((prev) => ({
                        ...prev,
                        objects: prev.objects.map((o) => {
                          if (o.id !== selectedObject.id) return o;
                          return updateObjectMaterialField(o, { roughness: val }) ?? o;
                        }),
                      }));
                    }}
                    className="w-full accent-[#14b8a6] cursor-pointer"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-semibold">Fémesség (Metalness)</span>
                    <span className="font-mono text-[#2dd4bf]">
                      {selectedObject.material.metalness.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Metalness"
                    min={0}
                    max={1}
                    step={0.01}
                    value={selectedObject.material.metalness}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setProject((prev) => ({
                        ...prev,
                        objects: prev.objects.map((o) => {
                          if (o.id !== selectedObject.id) return o;
                          return updateObjectMaterialField(o, { metalness: val }) ?? o;
                        }),
                      }));
                    }}
                    className="w-full accent-[#14b8a6] cursor-pointer"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-semibold">Átlátszóság (Opacity)</span>
                    <span className="font-mono text-[#2dd4bf]">
                      {selectedObject.material.opacity.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Opacity"
                    min={0}
                    max={1}
                    step={0.01}
                    value={selectedObject.material.opacity}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setProject((prev) => ({
                        ...prev,
                        objects: prev.objects.map((o) => {
                          if (o.id !== selectedObject.id) return o;
                          return updateObjectMaterialField(o, { opacity: val }) ?? o;
                        }),
                      }));
                    }}
                    className="w-full accent-[#14b8a6] cursor-pointer"
                  />
                </label>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[#14b8a6]/25 bg-[#0f172a] p-3 space-y-2 text-xs text-slate-300">
              <div className="flex items-center gap-1.5 text-[#2dd4bf] font-bold">
                <Info size={14} />
                <span>Nincs kijelölt objektum</span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Kattints egy objektumra a 3D vásznon vagy a bal oldali listában a pozíció, forgatás és méretezés szerkesztéséhez.
              </p>
              <p className="text-[11px] text-slate-400">
                Kamera: bal gomb / 1 ujj = forgatás, görgő / 2 ujj = zoom, jobb gomb = mozgatás.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
