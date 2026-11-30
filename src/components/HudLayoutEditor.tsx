import React, { useState, useRef, useEffect } from 'react';
import {
  HUD_ELEMENT_IDS,
  HUD_ELEMENT_META,
  HUD_PRESET_INFO,
  HudElementId,
  HudLayoutPresetId,
  HudLayoutState,
  clampNumber,
  getHudElementStyle,
  getPresetLayout,
} from '../game/hudLayout';

interface HudLayoutEditorProps {
  isOpen: boolean;
  layout: HudLayoutState;
  onSave: (next: HudLayoutState) => void;
  onCancel: () => void;
}

interface DragState {
  id: HudElementId;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startX: number;
  startY: number;
  availW: number;
  availH: number;
}

export const HudLayoutEditor: React.FC<HudLayoutEditorProps> = ({
  isOpen,
  layout,
  onSave,
  onCancel,
}) => {
  const [draft, setDraft] = useState<HudLayoutState>(layout);
  const [selectedId, setSelectedId] = useState<HudElementId>('fireBtn');
  const [dockPos, setDockPos] = useState<'top' | 'bottom'>('top');
  const [draggingId, setDraggingId] = useState<HudElementId | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraft({
        ...layout,
        elements: Object.fromEntries(
          HUD_ELEMENT_IDS.map((id) => [id, { ...layout.elements[id] }])
        ) as HudLayoutState['elements'],
      });
      setDraggingId(null);
      dragRef.current = null;
    }
  }, [isOpen, layout]);

  if (!isOpen) return null;

  const selectedCfg = draft.elements[selectedId];
  const selectedMeta = HUD_ELEMENT_META[selectedId];

  const updateSelected = (patch: Partial<typeof selectedCfg>) => {
    setDraft((prev) => ({
      ...prev,
      presetId: 'custom',
      elements: {
        ...prev.elements,
        [selectedId]: {
          ...prev.elements[selectedId],
          ...patch,
        },
      },
    }));
  };

  const applyPreset = (presetId: HudLayoutPresetId) => {
    setDraft((prev) =>
      getPresetLayout(presetId, prev.lookSensitivity, prev.snapToGrid)
    );
  };

  const resetSelectedItem = () => {
    const def = getPresetLayout('default').elements[selectedId];
    updateSelected({ ...def });
  };

  const handleItemPointerDown = (
    id: HudElementId,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.stopPropagation();
    e.preventDefault();
    setSelectedId(id);

    const stage = stageRef.current;
    if (!stage) return;

    const stageRect = stage.getBoundingClientRect();
    const elRect = e.currentTarget.getBoundingClientRect();
    const cfg = draft.elements[id];

    dragRef.current = {
      id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: cfg.x,
      startY: cfg.y,
      availW: Math.max(40, stageRect.width - elRect.width),
      availH: Math.max(40, stageRect.height - elRect.height),
    };
    setDraggingId(id);

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
  };

  const handleItemPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const active = dragRef.current;
    if (!active || active.pointerId !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();

    const dxPx = e.clientX - active.startClientX;
    const dyPx = e.clientY - active.startClientY;

    let nextX = clampNumber(active.startX + (dxPx / active.availW) * 100, 0, 100);
    let nextY = clampNumber(active.startY + (dyPx / active.availH) * 100, 0, 100);

    if (draft.snapToGrid) {
      nextX = Math.round(nextX / 2) * 2;
      nextY = Math.round(nextY / 2) * 2;
    } else {
      nextX = Math.round(nextX * 10) / 10;
      nextY = Math.round(nextY * 10) / 10;
    }

    setDraft((prev) => ({
      ...prev,
      presetId: 'custom',
      elements: {
        ...prev.elements,
        [active.id]: {
          ...prev.elements[active.id],
          x: nextX,
          y: nextY,
        },
      },
    }));
  };

  const handleItemPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const active = dragRef.current;
    if (!active || active.pointerId !== e.pointerId) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    dragRef.current = null;
    setDraggingId(null);
  };

  const renderElementPreview = (id: HudElementId) => {
    switch (id) {
      case 'vitals':
        return (
          <div
            className="w-[164px] sm:w-[210px] px-2.5 py-2 rounded-xl border border-slate-700/80 shadow-lg space-y-1.5"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.82)' }}
          >
            <div className="flex items-baseline justify-between text-[10px]">
              <span className="font-bold uppercase tracking-wider text-slate-400">LIFE</span>
              <span className="font-mono-tabular font-bold text-slate-100 text-sm">150/150</span>
            </div>
            <div className="w-full h-2 rounded-xs bg-slate-900 overflow-hidden">
              <div className="h-full w-4/5 bg-emerald-400" />
            </div>
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-bold uppercase tracking-wider text-slate-400">STAMINA</span>
              <span className="font-mono-tabular text-sky-300">100</span>
            </div>
            <div className="w-full h-1.5 rounded-xs bg-slate-900 overflow-hidden">
              <div className="h-full w-3/4 bg-sky-400" />
            </div>
          </div>
        );

      case 'score':
        return (
          <div
            className="px-3 py-1.5 rounded-xl border border-slate-700/80 flex items-center gap-3 shadow-lg"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.82)' }}
          >
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                POINTS
              </div>
              <div className="text-sm sm:text-base font-bold font-mono-tabular text-amber-400 leading-tight">
                450
              </div>
            </div>
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                ELIMS
              </div>
              <div className="text-sm sm:text-base font-bold font-mono-tabular text-slate-100 leading-tight">
                3<span className="text-[10px] text-slate-400">/10</span>
              </div>
            </div>
          </div>
        );

      case 'weaponBar':
        return (
          <div
            className="rounded-xl border border-slate-700/80 shadow-xl px-2.5 py-1.5 flex items-center gap-2 whitespace-nowrap"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.86)' }}
          >
            <div className="flex items-center gap-1">
              {['1 CARB', '2 SCAT', '3 RAIL'].map((label, idx) => (
                <div
                  key={label}
                  className={`px-2 py-1 rounded-lg border text-[10px] font-display font-bold ${
                    idx === 0
                      ? 'bg-slate-800 border-amber-400 text-slate-50'
                      : 'bg-slate-900 border-slate-800 text-slate-400'
                  }`}
                >
                  {label}
                </div>
              ))}
            </div>
            <div className="font-mono-tabular text-sm font-bold text-slate-100">28/28</div>
            <div className="px-2 py-1 rounded-lg bg-amber-500 text-slate-950 font-display font-bold text-[10px]">
              ULT 100%
            </div>
          </div>
        );

      case 'moveStick':
        return (
          <div
            className="relative w-[108px] h-[108px] rounded-full border-2 border-amber-400/80 flex items-center justify-center shadow-2xl"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.78)' }}
          >
            <div className="w-[60px] h-[60px] rounded-full border border-slate-600/50" />
            <div className="absolute w-[44px] h-[44px] rounded-full bg-amber-500/90 border-2 border-amber-200 text-slate-950 flex flex-col items-center justify-center">
              <span className="text-[10px] font-display font-bold leading-none">MOVE</span>
              <span className="text-[8px] font-mono-tabular font-bold leading-none mt-0.5">WALK</span>
            </div>
          </div>
        );

      case 'lookStick':
        return (
          <div
            className="relative w-[108px] h-[108px] rounded-full border-2 border-sky-400/80 flex items-center justify-center shadow-2xl"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.78)' }}
          >
            <div className="w-[60px] h-[60px] rounded-full border border-slate-600/50" />
            <div className="absolute w-[44px] h-[44px] rounded-full bg-sky-400/90 border-2 border-sky-100 text-slate-950 flex flex-col items-center justify-center">
              <span className="text-[10px] font-display font-bold leading-none">LOOK</span>
              <span className="text-[8px] font-mono-tabular font-bold leading-none mt-0.5">AIM</span>
            </div>
          </div>
        );

      case 'fireBtn':
        return (
          <div className="w-[106px] h-12 rounded-xl bg-rose-600 border border-rose-400 text-sm font-display font-bold tracking-wider text-white uppercase shadow-xl flex items-center justify-center">
            FIRE
          </div>
        );

      case 'elevateUp':
        return (
          <div className="w-12 h-11 rounded-xl bg-slate-900/92 border border-amber-400/80 text-[11px] font-display font-bold text-amber-300 shadow-lg flex flex-col items-center justify-center leading-tight">
            <span className="text-[10px]">▲</span>
            <span>UP</span>
          </div>
        );

      case 'elevateDown':
        return (
          <div className="w-12 h-11 rounded-xl bg-slate-900/92 border border-slate-500 text-[11px] font-display font-bold text-slate-200 shadow-lg flex flex-col items-center justify-center leading-tight">
            <span>DN</span>
            <span className="text-[10px]">▼</span>
          </div>
        );

      case 'dashBtn':
        return (
          <div className="w-14 h-11 rounded-xl bg-slate-900/92 border border-sky-400/80 text-[11px] font-display font-bold text-sky-300 shadow-lg flex items-center justify-center">
            DASH
          </div>
        );

      case 'reloadBtn':
        return (
          <div className="w-12 h-11 rounded-xl bg-slate-900/92 border border-slate-500 text-[11px] font-display font-bold text-slate-200 shadow-lg flex items-center justify-center">
            RLD
          </div>
        );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Custom HUD Controls Layout Editor"
      className="fixed inset-0 z-50 select-none overflow-hidden pointer-events-auto"
      style={{
        backgroundColor: 'rgba(2, 6, 23, 0.72)',
        backgroundImage: draft.snapToGrid
          ? 'linear-gradient(to right, rgba(56, 189, 248, 0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(56, 189, 248, 0.14) 1px, transparent 1px)'
          : 'linear-gradient(to right, rgba(148, 163, 184, 0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.08) 1px, transparent 1px)',
        backgroundSize: '36px 36px',
      }}
    >
      {/* Center Crosshair Reference */}
      <div
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none opacity-45"
        aria-hidden="true"
      >
        <svg width="56" height="56" viewBox="0 0 68 68">
          <circle cx="34" cy="34" r="22" fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="4 4" />
          <line x1="34" y1="8" x2="34" y2="16" stroke="#f8fafc" strokeWidth="1.5" />
          <line x1="34" y1="52" x2="34" y2="60" stroke="#f8fafc" strokeWidth="1.5" />
          <line x1="8" y1="34" x2="16" y2="34" stroke="#f8fafc" strokeWidth="1.5" />
          <line x1="52" y1="34" x2="60" y2="34" stroke="#f8fafc" strokeWidth="1.5" />
        </svg>
      </div>

      {/* Pinned Settings Gear Reference (Always Locked Top-Right) */}
      <div className="fixed top-2.5 right-2.5 sm:top-4 sm:right-4 z-10 pointer-events-none opacity-60">
        <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl border border-dashed border-slate-500 bg-slate-900/70 flex flex-col items-center justify-center text-slate-400">
          <span className="text-xs leading-none">⚙</span>
          <span className="text-[7px] font-mono-tabular uppercase mt-0.5">LOCK</span>
        </div>
      </div>

      {/* Interactive Safe-Area HUD Stage (Matches GameHud Stage 1:1) */}
      <div ref={stageRef} className="fixed inset-2.5 sm:inset-4 z-20">
        {HUD_ELEMENT_IDS.map((id) => {
          const cfg = draft.elements[id];
          const isSelected = selectedId === id;
          const isDragging = draggingId === id;
          const style = getHudElementStyle({
            ...cfg,
            opacity: cfg.visible ? cfg.opacity : 0.28,
          });

          return (
            <div
              key={id}
              data-testid={`hud-edit-${id}`}
              style={{
                ...style,
                zIndex: isDragging ? 40 : isSelected ? 30 : 20,
              }}
              onPointerDown={(e) => handleItemPointerDown(id, e)}
              onPointerMove={handleItemPointerMove}
              onPointerUp={handleItemPointerEnd}
              onPointerCancel={handleItemPointerEnd}
              onLostPointerCapture={handleItemPointerEnd}
              onContextMenu={(e) => e.preventDefault()}
              className={`touch-none cursor-grab active:cursor-grabbing rounded-xl transition-shadow ${
                isSelected
                  ? 'ring-2 ring-amber-400 shadow-[0_0_0_4px_rgba(245,158,11,0.18)]'
                  : 'ring-1 ring-slate-500/40 hover:ring-sky-400/70'
              } ${!cfg.visible ? 'outline-dashed outline-1 outline-rose-400' : ''}`}
            >
              <div className="pointer-events-none">{renderElementPreview(id)}</div>
              {!cfg.visible && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <span className="px-1.5 py-0.5 rounded bg-slate-950/90 text-[9px] font-bold uppercase text-rose-300 border border-rose-500/50">
                    Hidden
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Floating Compact Editor Control Dock (Flips Top/Bottom so it never blocks dragging) */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 z-50 w-[calc(100%-16px)] max-w-[660px] rounded-xl border border-slate-700/90 shadow-2xl p-2.5 sm:p-3 space-y-2 ${
          dockPos === 'top' ? 'top-2 sm:top-3' : 'bottom-2 sm:bottom-3'
        }`}
        style={{ backgroundColor: 'rgba(9, 13, 22, 0.95)' }}
      >
        {/* Row 1: Title + Dock Flip + Snap + Reset + Cancel + Save */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-display text-sm sm:text-base font-bold uppercase tracking-wider text-slate-50 whitespace-nowrap">
              Custom HUD
            </span>
            <span className="text-[11px] text-slate-400 hidden sm:inline truncate">
              Drag any button to reposition
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDockPos((p) => (p === 'top' ? 'bottom' : 'top'))}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 whitespace-nowrap cursor-pointer"
              title="Move toolbar to top or bottom"
            >
              {dockPos === 'top' ? 'Bar ↓' : 'Bar ↑'}
            </button>
            <button
              type="button"
              onClick={() =>
                setDraft((prev) => ({ ...prev, snapToGrid: !prev.snapToGrid }))
              }
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                draft.snapToGrid
                  ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                  : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              Grid {draft.snapToGrid ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              onClick={() => applyPreset('default')}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-300 whitespace-nowrap cursor-pointer"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 whitespace-nowrap cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="btn-save-hud-layout"
              onClick={() => onSave(draft)}
              className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs uppercase tracking-wider whitespace-nowrap cursor-pointer"
            >
              Save
            </button>
          </div>
        </div>

        {/* Row 2: One-Tap Ergonomic Presets + Look Sensitivity */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/90">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(Object.keys(HUD_PRESET_INFO) as HudLayoutPresetId[]).map((pid) => {
              const active = draft.presetId === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => applyPreset(pid)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-sky-400 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
                  }`}
                >
                  {HUD_PRESET_INFO[pid].name.split(' ')[0]}
                  {pid === 'claw' ? ' Claw' : pid === 'default' ? ' Std' : ''}
                </button>
              );
            })}
          </div>

          <label className="flex items-center gap-2 text-[11px] text-slate-300 shrink-0">
            <span className="whitespace-nowrap">Look Speed</span>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.05}
              value={draft.lookSensitivity}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  lookSensitivity: Number(e.target.value),
                }))
              }
              className="w-20 sm:w-24 accent-sky-400 cursor-pointer"
            />
            <span className="font-mono-tabular text-sky-300 w-8 text-right">
              {draft.lookSensitivity.toFixed(1)}x
            </span>
          </label>
        </div>

        {/* Row 3: Selected Control Sliders (Size, Opacity, Visibility, Reset Item) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/90">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-amber-400 whitespace-nowrap">
              {selectedMeta.label}
            </span>
            <span className="text-[10px] font-mono-tabular text-slate-400 hidden sm:inline">
              X {Math.round(selectedCfg.x)}% · Y {Math.round(selectedCfg.y)}%
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
              <span>Size</span>
              <input
                type="range"
                min={0.65}
                max={1.5}
                step={0.05}
                value={selectedCfg.scale}
                onChange={(e) =>
                  updateSelected({ scale: Number(e.target.value) })
                }
                className="w-20 accent-amber-400 cursor-pointer"
              />
              <span className="font-mono-tabular text-amber-300 w-9 text-right">
                {Math.round(selectedCfg.scale * 100)}%
              </span>
            </label>

            <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
              <span>Opacity</span>
              <input
                type="range"
                min={0.35}
                max={1.0}
                step={0.05}
                value={selectedCfg.opacity}
                onChange={(e) =>
                  updateSelected({ opacity: Number(e.target.value) })
                }
                className="w-20 accent-sky-400 cursor-pointer"
              />
              <span className="font-mono-tabular text-sky-300 w-9 text-right">
                {Math.round(selectedCfg.opacity * 100)}%
              </span>
            </label>

            {selectedMeta.canHide && (
              <button
                type="button"
                onClick={() => updateSelected({ visible: !selectedCfg.visible })}
                className={`px-2 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                  selectedCfg.visible
                    ? 'bg-slate-900 border-slate-700 text-slate-200'
                    : 'bg-rose-950/80 border-rose-500/60 text-rose-200'
                }`}
              >
                {selectedCfg.visible ? 'Hide' : 'Show'}
              </button>
            )}

            <button
              type="button"
              onClick={resetSelectedItem}
              className="px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300 whitespace-nowrap cursor-pointer"
            >
              Reset Item
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
