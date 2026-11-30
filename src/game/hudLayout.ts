import React from 'react';

export type HudElementId =
  | 'moveStick'
  | 'fireBtn'
  | 'elevateUp'
  | 'elevateDown'
  | 'dashBtn'
  | 'reloadBtn'
  | 'weaponBar'
  | 'vitals'
  | 'score';

export type HudLayoutPresetId = 'default' | 'claw' | 'lefty' | 'compact';

export interface HudElementConfig {
  /** Edge-safe horizontal anchor 0 (left edge) to 100 (right edge) */
  x: number;
  /** Edge-safe vertical anchor 0 (top edge) to 100 (bottom edge) */
  y: number;
  /** Visual scale multiplier (0.65 to 1.50) */
  scale: number;
  /** Element opacity (0.35 to 1.00) */
  opacity: number;
  /** Visibility flag (optional buttons can be hidden) */
  visible: boolean;
}

export interface HudLayoutState {
  presetId: HudLayoutPresetId | 'custom';
  lookSensitivity: number;
  snapToGrid: boolean;
  elements: Record<HudElementId, HudElementConfig>;
}

export interface HudElementMeta {
  id: HudElementId;
  label: string;
  shortDesc: string;
  touchOnly: boolean;
  canHide: boolean;
}

export const HUD_STORAGE_KEY = 'vectra_custom_hud_v2';

export const HUD_ELEMENT_IDS: HudElementId[] = [
  'vitals',
  'score',
  'weaponBar',
  'moveStick',
  'fireBtn',
  'elevateUp',
  'elevateDown',
  'dashBtn',
  'reloadBtn',
];

export const HUD_ELEMENT_META: Record<HudElementId, HudElementMeta> = {
  vitals: {
    id: 'vitals',
    label: 'Life & Stamina',
    shortDesc: 'Health bar, shield, and stamina gauge',
    touchOnly: false,
    canHide: false,
  },
  score: {
    id: 'score',
    label: 'Points & Elims',
    shortDesc: 'Live score and elimination counter',
    touchOnly: false,
    canHide: false,
  },
  weaponBar: {
    id: 'weaponBar',
    label: 'Weapons & Ultimate',
    shortDesc: 'Weapon switcher, ammo counter, and ULT button',
    touchOnly: false,
    canHide: false,
  },
  moveStick: {
    id: 'moveStick',
    label: 'Move Joystick',
    shortDesc: 'Walk and strafe analog thumbstick',
    touchOnly: true,
    canHide: false,
  },
  fireBtn: {
    id: 'fireBtn',
    label: 'Circular Fire Button',
    shortDesc: 'Drag-to-aim & fire trigger (tap, hold, or drag)',
    touchOnly: true,
    canHide: false,
  },
  elevateUp: {
    id: 'elevateUp',
    label: 'Up / Jump Boost',
    shortDesc: 'Vertical jet-boost upward',
    touchOnly: true,
    canHide: true,
  },
  elevateDown: {
    id: 'elevateDown',
    label: 'Down / Crouch',
    shortDesc: 'Lower stance or descend',
    touchOnly: true,
    canHide: true,
  },
  dashBtn: {
    id: 'dashBtn',
    label: 'Dash Button',
    shortDesc: 'High-speed stamina tactical dash',
    touchOnly: true,
    canHide: true,
  },
  reloadBtn: {
    id: 'reloadBtn',
    label: 'Reload Button',
    shortDesc: 'Manual magazine reload',
    touchOnly: true,
    canHide: true,
  },
};

export const HUD_PRESET_INFO: Record<
  HudLayoutPresetId,
  { name: string; subtitle: string }
> = {
  default: {
    name: '2-Thumb Standard',
    subtitle: 'Left Move stick, right circular drag-to-fire, drag empty screen to aim',
  },
  claw: {
    name: '4-Finger Claw',
    subtitle: 'Top-left Fire, top-right Jump & Dash, full screen free-aim',
  },
  lefty: {
    name: 'Left-Handed',
    subtitle: 'Mirrored Move on right, circular Fire on left',
  },
  compact: {
    name: 'Compact Clear View',
    subtitle: 'Smaller translucent controls for wide AR sight',
  },
};

const PRESET_ELEMENTS: Record<
  HudLayoutPresetId,
  Record<HudElementId, HudElementConfig>
> = {
  default: {
    vitals: { x: 0, y: 0, scale: 1, opacity: 0.94, visible: true },
    score: { x: 84, y: 0, scale: 1, opacity: 0.94, visible: true },
    weaponBar: { x: 50, y: 100, scale: 0.94, opacity: 0.92, visible: true },
    moveStick: { x: 3, y: 82, scale: 1, opacity: 0.9, visible: true },
    elevateUp: { x: 20, y: 66, scale: 1, opacity: 0.9, visible: true },
    elevateDown: { x: 20, y: 83, scale: 1, opacity: 0.9, visible: true },
    fireBtn: { x: 92, y: 78, scale: 1.06, opacity: 0.95, visible: true },
    dashBtn: { x: 80, y: 64, scale: 0.96, opacity: 0.9, visible: true },
    reloadBtn: { x: 94, y: 56, scale: 0.96, opacity: 0.9, visible: true },
  },
  claw: {
    vitals: { x: 34, y: 0, scale: 0.92, opacity: 0.9, visible: true },
    score: { x: 68, y: 0, scale: 0.92, opacity: 0.9, visible: true },
    weaponBar: { x: 50, y: 100, scale: 0.9, opacity: 0.9, visible: true },
    moveStick: { x: 3, y: 90, scale: 1.06, opacity: 0.9, visible: true },
    fireBtn: { x: 4, y: 20, scale: 1.18, opacity: 0.96, visible: true },
    elevateUp: { x: 96, y: 22, scale: 1.05, opacity: 0.92, visible: true },
    dashBtn: { x: 85, y: 22, scale: 1.04, opacity: 0.92, visible: true },
    elevateDown: { x: 96, y: 40, scale: 0.96, opacity: 0.88, visible: true },
    reloadBtn: { x: 85, y: 40, scale: 0.96, opacity: 0.88, visible: true },
  },
  lefty: {
    vitals: { x: 0, y: 0, scale: 1, opacity: 0.94, visible: true },
    score: { x: 84, y: 0, scale: 1, opacity: 0.94, visible: true },
    weaponBar: { x: 50, y: 100, scale: 0.94, opacity: 0.92, visible: true },
    fireBtn: { x: 8, y: 78, scale: 1.06, opacity: 0.95, visible: true },
    dashBtn: { x: 20, y: 64, scale: 0.96, opacity: 0.9, visible: true },
    reloadBtn: { x: 6, y: 56, scale: 0.96, opacity: 0.9, visible: true },
    moveStick: { x: 97, y: 82, scale: 1, opacity: 0.9, visible: true },
    elevateUp: { x: 80, y: 66, scale: 1, opacity: 0.9, visible: true },
    elevateDown: { x: 80, y: 83, scale: 1, opacity: 0.9, visible: true },
  },
  compact: {
    vitals: { x: 0, y: 0, scale: 0.88, opacity: 0.84, visible: true },
    score: { x: 84, y: 0, scale: 0.88, opacity: 0.84, visible: true },
    weaponBar: { x: 50, y: 100, scale: 0.84, opacity: 0.82, visible: true },
    moveStick: { x: 2, y: 90, scale: 0.84, opacity: 0.72, visible: true },
    elevateUp: { x: 17, y: 76, scale: 0.84, opacity: 0.72, visible: true },
    elevateDown: { x: 17, y: 92, scale: 0.84, opacity: 0.72, visible: true },
    fireBtn: { x: 94, y: 84, scale: 0.92, opacity: 0.84, visible: true },
    dashBtn: { x: 82, y: 74, scale: 0.84, opacity: 0.72, visible: true },
    reloadBtn: { x: 94, y: 62, scale: 0.84, opacity: 0.72, visible: true },
  },
};

export function clampNumber(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export function clampHudElement(
  id: HudElementId,
  cfg: Partial<HudElementConfig> | undefined,
  fallback: HudElementConfig
): HudElementConfig {
  const canHide = HUD_ELEMENT_META[id].canHide;
  return {
    x: Math.round(clampNumber(cfg?.x ?? fallback.x, 0, 100) * 10) / 10,
    y: Math.round(clampNumber(cfg?.y ?? fallback.y, 0, 100) * 10) / 10,
    scale: Math.round(clampNumber(cfg?.scale ?? fallback.scale, 0.65, 1.5) * 100) / 100,
    opacity: Math.round(clampNumber(cfg?.opacity ?? fallback.opacity, 0.35, 1) * 100) / 100,
    visible: canHide ? (cfg?.visible ?? fallback.visible) : true,
  };
}

export function getPresetLayout(
  presetId: HudLayoutPresetId,
  lookSensitivity = 1,
  snapToGrid = false
): HudLayoutState {
  const source = PRESET_ELEMENTS[presetId] || PRESET_ELEMENTS.default;
  const elements = {} as Record<HudElementId, HudElementConfig>;
  for (const id of HUD_ELEMENT_IDS) {
    elements[id] = { ...source[id] };
  }
  return {
    presetId,
    lookSensitivity: Math.round(clampNumber(lookSensitivity, 0.5, 2) * 20) / 20,
    snapToGrid,
    elements,
  };
}

export function loadHudLayout(): HudLayoutState {
  const fallback = getPresetLayout('default');
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(HUD_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;

    const elements = {} as Record<HudElementId, HudElementConfig>;
    for (const id of HUD_ELEMENT_IDS) {
      elements[id] = clampHudElement(id, parsed.elements?.[id], fallback.elements[id]);
    }

    const validPresets: Array<HudLayoutPresetId | 'custom'> = [
      'default',
      'claw',
      'lefty',
      'compact',
      'custom',
    ];
    const presetId = validPresets.includes(parsed.presetId) ? parsed.presetId : 'custom';

    return {
      presetId,
      lookSensitivity: Math.round(clampNumber(parsed.lookSensitivity ?? 1, 0.5, 2) * 20) / 20,
      snapToGrid: Boolean(parsed.snapToGrid),
      elements,
    };
  } catch {
    return fallback;
  }
}

export function saveHudLayout(layout: HudLayoutState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HUD_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

/**
 * Computes edge-safe CSS positioning so widgets never clip off-screen
 * at any viewport aspect ratio (portrait phone, landscape phone, tablet, or desktop).
 */
export function getHudElementStyle(cfg: HudElementConfig): React.CSSProperties {
  return {
    position: 'absolute',
    left: `${cfg.x}%`,
    top: `${cfg.y}%`,
    transform: `translate(${-cfg.x}%, ${-cfg.y}%) scale(${cfg.scale})`,
    transformOrigin: `${cfg.x}% ${cfg.y}%`,
    opacity: cfg.opacity,
  };
}
