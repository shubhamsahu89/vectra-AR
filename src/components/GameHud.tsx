import React, { useState, useEffect, useRef } from 'react';
import {
  CHARACTERS,
  WEAPONS,
  SKINS,
  CharacterId,
  WeaponId,
  SkinId,
  StaminaPresetId,
} from '../game/rules';
import {
  GameState,
  PlayMode,
  HudTelemetry,
  RunSummary,
  ArenaControlsRef,
} from './ArenaCanvas';
import { VirtualJoystick } from './VirtualJoystick';
import { SettingsModal } from './SettingsModal';
import { MatchReplayMap } from './MatchReplayMap';
import { HudLayoutState, getHudElementStyle } from '../game/hudLayout';
import { DirectP2PBridge } from '../game/p2p';

interface GameHudProps {
  gameState: GameState;
  playMode: PlayMode;
  setPlayMode: (m: PlayMode) => void;
  roomCode: string;
  setRoomCode: (code: string) => void;
  lanServerUrl: string;
  setLanServerUrl: (url: string) => void;
  playerName: string;
  setPlayerName: (name: string) => void;
  characterId: CharacterId;
  weaponId: WeaponId;
  skinId: SkinId;
  setSkinId: (s: SkinId) => void;
  maxHpSetting: number;
  setMaxHpSetting: (hp: number) => void;
  staminaPreset: StaminaPresetId;
  setStaminaPreset: (p: StaminaPresetId) => void;
  botCount: number;
  setBotCount: (n: number) => void;
  arPassthrough: boolean;
  setArPassthrough: (v: boolean) => void;
  showTouchControls: boolean;
  setShowTouchControls: (v: boolean) => void;
  hudLayout: HudLayoutState;
  setHudLayout: (next: HudLayoutState) => void;
  onOpenHudEditor: () => void;
  telemetry: HudTelemetry;
  runSummary: RunSummary | null;
  controlsRef: React.MutableRefObject<ArenaControlsRef | null>;
  onReconnectLan: (overrideHost?: string, overrideRoom?: string) => void;
  onAttachDirectP2P: (bridge: DirectP2PBridge) => void;
  onDisconnectDirectP2P: () => void;
  onPauseToggle: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  gameState,
  playMode,
  setPlayMode,
  roomCode,
  setRoomCode,
  lanServerUrl,
  setLanServerUrl,
  playerName,
  setPlayerName,
  characterId,
  weaponId,
  skinId,
  setSkinId,
  maxHpSetting,
  setMaxHpSetting,
  staminaPreset,
  setStaminaPreset,
  botCount,
  setBotCount,
  arPassthrough,
  setArPassthrough,
  showTouchControls,
  setShowTouchControls,
  hudLayout,
  setHudLayout,
  onOpenHudEditor,
  telemetry,
  runSummary,
  controlsRef,
  onReconnectLan,
  onAttachDirectP2P,
  onDisconnectDirectP2P,
  onPauseToggle,
  onRestart,
  onReturnTitle,
}) => {
  const [ghostHpPct, setGhostHpPct] = useState(100);
  const [ghostStamPct, setGhostStamPct] = useState(100);
  const [fireActive, setFireActive] = useState(false);
  const fireDragRef = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(null);

  const hpPct = Math.max(0, Math.min(100, (telemetry.hp / Math.max(1, telemetry.maxHp)) * 100));
  const stamPct = Math.max(
    0,
    Math.min(100, (telemetry.stamina / Math.max(1, telemetry.maxStamina)) * 100)
  );

  // Delayed trailing ghost bars for HP damage and Stamina drain
  useEffect(() => {
    const t = setTimeout(() => {
      setGhostHpPct(hpPct);
    }, 260);
    return () => clearTimeout(t);
  }, [hpPct]);

  useEffect(() => {
    const t = setTimeout(() => {
      setGhostStamPct(stamPct);
    }, 220);
    return () => clearTimeout(t);
  }, [stamPct]);

  const charSpec = CHARACTERS[characterId];
  const skinSpec = SKINS[skinId];

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* Low-HP Peripheral Warning Vignette */}
      {gameState === 'playing' && telemetry.hp > 0 && hpPct <= 30 && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-200"
          style={{
            boxShadow: 'inset 0 0 90px 28px rgba(239, 68, 68, 0.42)',
          }}
        />
      )}

      {/* Center Tactical Crosshair */}
      {gameState === 'playing' && (
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center"
          aria-hidden="true"
        >
          <svg width="64" height="64" viewBox="0 0 68 68">
            <circle
              cx="34"
              cy="34"
              r="24"
              fill="none"
              stroke="rgba(15, 23, 42, 0.55)"
              strokeWidth="2.5"
            />
            <circle
              cx="34"
              cy="34"
              r="24"
              fill="none"
              stroke={telemetry.exhausted ? '#ef4444' : '#38bdf8'}
              strokeWidth="2"
              strokeDasharray={150.8}
              strokeDashoffset={150.8 * (1 - stamPct / 100)}
              transform="rotate(-90 34 34)"
            />
            <line x1="34" y1="6" x2="34" y2="14" stroke="#f8fafc" strokeWidth="2" />
            <line x1="34" y1="54" x2="34" y2="62" stroke="#f8fafc" strokeWidth="2" />
            <line x1="6" y1="34" x2="14" y2="34" stroke="#f8fafc" strokeWidth="2" />
            <line x1="54" y1="34" x2="62" y2="34" stroke="#f8fafc" strokeWidth="2" />
            <circle cx="34" cy="34" r="2.2" fill={skinSpec.cssColor} />
          </svg>
          {telemetry.reloading && (
            <span className="text-[11px] font-mono-tabular font-bold uppercase tracking-wider text-amber-400 hud-stroke-sm mt-0.5">
              RELOADING
            </span>
          )}
          {playMode === 'multiplayer' && telemetry.hp <= 0 && (
            <span className="text-[11px] font-mono-tabular font-bold uppercase tracking-wider text-rose-400 hud-stroke-sm mt-0.5">
              RESPAWNING...
            </span>
          )}
        </div>
      )}

      {/* ALWAYS-ACCESSIBLE PINNED SETTINGS BUTTON (Top-Right) */}
      {gameState === 'playing' && (
        <div className="fixed top-2.5 right-2.5 sm:top-4 sm:right-4 z-30 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Open Settings [P]"
            title="Settings [Esc / P]"
            data-testid="btn-open-settings"
            onClick={(e) => {
              e.currentTarget.blur();
              onPauseToggle();
            }}
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl border border-slate-700/85 bg-slate-900/88 hover:bg-slate-800 text-slate-200 hover:text-amber-400 flex items-center justify-center transition-colors shadow-lg cursor-pointer"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </div>
      )}

      {/* CUSTOMIZABLE SAFE-AREA HUD STAGE (Matches HudLayoutEditor 1:1) */}
      {gameState === 'playing' && (
        <div className="fixed inset-2.5 sm:inset-4 pointer-events-none">
          {/* 1. Life & Stamina Panel */}
          <div
            style={getHudElementStyle(hudLayout.elements.vitals)}
            className="w-[164px] sm:w-[216px] pointer-events-none"
          >
            <div
              className="px-2.5 py-2 sm:px-3 sm:py-2.5 rounded-xl border border-slate-700/75 shadow-lg space-y-1.5"
              style={{ backgroundColor: 'rgba(9, 13, 22, 0.78)' }}
            >
              <div>
                <div className="flex items-baseline justify-between gap-2 mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    LIFE
                  </span>
                  <div className="flex items-baseline gap-1 font-mono-tabular">
                    <span className="text-base sm:text-lg font-bold text-slate-50 leading-none">
                      {Math.round(telemetry.hp)}
                    </span>
                    <span className="text-[10px] text-slate-400">/{telemetry.maxHp}</span>
                    {telemetry.shield > 0 && (
                      <span className="text-[10px] font-bold text-amber-400">
                        +{Math.round(telemetry.shield)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="relative w-full h-2 rounded-xs bg-slate-900 overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 bg-rose-500/70 transition-all duration-300"
                    style={{ width: `${ghostHpPct}%` }}
                  />
                  <div
                    className="absolute inset-y-0 left-0 bg-emerald-400 transition-all duration-75"
                    style={{ width: `${hpPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[10px] mb-1">
                  <span className="font-bold uppercase tracking-wider text-slate-400">
                    STAMINA {telemetry.exhausted ? '· LOW' : ''}
                  </span>
                  <span className="font-mono-tabular font-semibold text-sky-300">
                    {Math.round(telemetry.stamina)}
                  </span>
                </div>
                <div className="relative w-full h-1.5 rounded-xs bg-slate-900 overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 bg-amber-400/50 transition-all duration-300"
                    style={{ width: `${ghostStamPct}%` }}
                  />
                  <div
                    className={`absolute inset-y-0 left-0 transition-all duration-75 ${
                      telemetry.exhausted ? 'bg-rose-500' : 'bg-sky-400'
                    }`}
                    style={{ width: `${stamPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 2. Points & Elims Panel */}
          <div
            style={getHudElementStyle(hudLayout.elements.score)}
            className="pointer-events-none"
          >
            <div
              className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl border border-slate-700/75 flex items-center gap-3 shadow-lg"
              style={{ backgroundColor: 'rgba(9, 13, 22, 0.78)' }}
            >
              <div>
                <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  POINTS
                </div>
                <div className="text-sm sm:text-lg font-bold font-mono-tabular text-amber-400 leading-tight">
                  {telemetry.score}
                </div>
              </div>
              <div>
                <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  ELIMS
                </div>
                <div className="text-sm sm:text-lg font-bold font-mono-tabular text-slate-100 leading-tight">
                  {telemetry.eliminations}
                  <span className="text-[10px] text-slate-400">/10</span>
                </div>
              </div>
              {playMode === 'multiplayer' && (
                <div className="pl-2 border-l border-slate-700/80">
                  <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    LAN
                  </div>
                  <div
                    className={`text-xs sm:text-sm font-bold font-mono-tabular leading-tight ${
                      telemetry.wsConnected ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {telemetry.wsConnected ? `${telemetry.connectedPeers + 1}P` : 'OFF'}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3. Weapons, Ammo & Ultimate Bar */}
          <div
            style={getHudElementStyle(hudLayout.elements.weaponBar)}
            className="pointer-events-auto"
          >
            <div
              className="rounded-xl border border-slate-700/80 shadow-xl px-2.5 py-1.5 sm:px-3 sm:py-2 flex items-center justify-between gap-2 whitespace-nowrap"
              style={{ backgroundColor: 'rgba(9, 13, 22, 0.82)' }}
            >
              <div className="flex items-center gap-1">
                {(Object.keys(WEAPONS) as WeaponId[]).map((wid) => {
                  const w = WEAPONS[wid];
                  const active = weaponId === wid;
                  return (
                    <button
                      key={wid}
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        controlsRef.current?.switchWeapon(wid);
                      }}
                      className={`px-2 py-1 rounded-lg border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-800 border-amber-400 text-slate-50'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-mono-tabular px-1 rounded bg-slate-950 text-amber-400">
                          {w.keyBinding}
                        </span>
                        <span className="text-[11px] font-display font-bold uppercase whitespace-nowrap">
                          {showTouchControls
                            ? wid === 'flamethrower'
                              ? 'PYRO'
                              : w.name.split(' ')[1].slice(0, 4)
                            : wid === 'flamethrower'
                              ? 'Pyro'
                              : w.name.split(' ')[1]}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="font-mono-tabular leading-none text-right">
                  <span className="text-base sm:text-lg font-bold text-slate-50">{telemetry.ammo}</span>
                  <span className="text-[11px] text-slate-400">/{telemetry.maxAmmo}</span>
                </div>

                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    controlsRef.current?.triggerUltimate();
                  }}
                  disabled={telemetry.ultimateCharge < 100 && !telemetry.ultimateActive}
                  className={`px-2.5 py-1.5 rounded-lg border font-display font-bold text-[11px] uppercase tracking-wider transition-colors whitespace-nowrap cursor-pointer ${
                    telemetry.ultimateActive
                      ? 'bg-sky-400 text-slate-950 border-sky-300'
                      : telemetry.ultimateCharge >= 100
                        ? 'bg-amber-500 text-slate-950 border-amber-300 hover:bg-amber-400'
                        : 'bg-slate-900 text-slate-400 border-slate-800'
                  }`}
                >
                  {showTouchControls ? 'ULT' : `[Q] ${charSpec.ultimateName.split(' ')[0]}`}{' '}
                  <span className="font-mono-tabular ml-0.5">
                    {telemetry.ultimateActive ? 'ON' : `${telemetry.ultimateCharge}%`}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* 4. Customizable Touch Controls (Independent Draggable Positions, Sizes & Opacity) */}
          {showTouchControls && (
            <>
              {/* MOVE Joystick */}
              <div
                style={getHudElementStyle(hudLayout.elements.moveStick)}
                className="z-20 pointer-events-auto"
              >
                <VirtualJoystick
                  label="MOVE"
                  sublabel="WALK"
                  accent="amber"
                  size={108}
                  knobSize={44}
                  ariaLabel="Movement Joystick (Walk and Strafe)"
                  testId="joystick-move"
                  onChange={(x, y) => {
                    controlsRef.current?.setTouchMove(x, y);
                  }}
                />
              </div>

              {/* CIRCULAR DRAG-TO-FIRE BUTTON (Hold to shoot, drag finger to aim yaw + pitch) */}
              <div
                style={getHudElementStyle(hudLayout.elements.fireBtn)}
                className="z-20 pointer-events-auto touch-none"
              >
                <button
                  type="button"
                  aria-label="Fire and Drag to Aim"
                  data-testid="btn-mobile-fire"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                    fireDragRef.current = {
                      pointerId: e.pointerId,
                      lastX: e.clientX,
                      lastY: e.clientY,
                    };
                    setFireActive(true);
                    controlsRef.current?.triggerFire();
                    controlsRef.current?.setFireHeld(true);
                  }}
                  onPointerMove={(e) => {
                    const drag = fireDragRef.current;
                    if (!drag || drag.pointerId !== e.pointerId) return;
                    e.stopPropagation();
                    e.preventDefault();
                    const dx = e.clientX - drag.lastX;
                    const dy = e.clientY - drag.lastY;
                    drag.lastX = e.clientX;
                    drag.lastY = e.clientY;
                    if (dx !== 0 || dy !== 0) {
                      controlsRef.current?.addLookDelta(dx, dy);
                    }
                  }}
                  onPointerUp={(e) => {
                    if (fireDragRef.current?.pointerId === e.pointerId) {
                      fireDragRef.current = null;
                    }
                    e.stopPropagation();
                    setFireActive(false);
                    controlsRef.current?.setFireHeld(false);
                  }}
                  onPointerCancel={(e) => {
                    if (fireDragRef.current?.pointerId === e.pointerId) {
                      fireDragRef.current = null;
                    }
                    e.stopPropagation();
                    setFireActive(false);
                    controlsRef.current?.setFireHeld(false);
                  }}
                  onLostPointerCapture={() => {
                    fireDragRef.current = null;
                    setFireActive(false);
                    controlsRef.current?.setFireHeld(false);
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`w-[78px] h-[78px] rounded-full border-2 flex flex-col items-center justify-center gap-0.5 text-white shadow-2xl touch-none select-none cursor-pointer transition-transform ${
                    weaponId === 'flamethrower'
                      ? fireActive
                        ? 'bg-orange-500 border-amber-200 scale-95'
                        : 'bg-orange-600/95 border-orange-300'
                      : fireActive
                        ? 'bg-rose-500 border-rose-200 scale-95'
                        : 'bg-rose-600/95 border-rose-300'
                  }`}
                  style={{
                    boxShadow:
                      weaponId === 'flamethrower'
                        ? '0 0 24px rgba(249, 115, 22, 0.45)'
                        : '0 0 24px rgba(244, 63, 94, 0.4)',
                  }}
                >
                  {weaponId === 'flamethrower' ? (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M12.5 2C12.5 2 18 6.8 18 12.2C18 16.5 15.1 20 11.5 20C7.8 20 5 17 5 13.1C5 10.2 6.8 7.6 8.3 6.2C8.1 8.1 9.1 9.5 10.3 9.7C9.6 7.4 10.7 4.2 12.5 2ZM11.6 17.5C13.6 17.5 15 15.9 15 13.9C15 12.1 13.8 10.5 12.4 9.2C11.9 10.8 10.9 11.8 9.8 12.2C9.3 12.7 8.8 13.5 8.8 14.5C8.8 16.2 10 17.5 11.6 17.5Z" />
                    </svg>
                  ) : (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                      <circle cx="12" cy="12" r="7" />
                      <line x1="12" y1="2" x2="12" y2="6" />
                      <line x1="12" y1="18" x2="12" y2="22" />
                      <line x1="2" y1="12" x2="6" y2="12" />
                      <line x1="18" y1="12" x2="22" y2="12" />
                    </svg>
                  )}
                  <span className="text-[10px] font-display font-bold tracking-wider uppercase leading-none">
                    {weaponId === 'flamethrower' ? 'BURN' : 'FIRE'}
                  </span>
                </button>
              </div>

              {/* UP / Jump Boost Button */}
              {hudLayout.elements.elevateUp.visible && (
                <div
                  style={getHudElementStyle(hudLayout.elements.elevateUp)}
                  className="z-20 pointer-events-auto touch-none"
                >
                  <button
                    type="button"
                    aria-label="Move Up / Jump Boost"
                    data-testid="btn-elevate-up"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                      controlsRef.current?.setTouchElevate(1);
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      controlsRef.current?.setTouchElevate(0);
                    }}
                    onPointerCancel={(e) => {
                      e.stopPropagation();
                      controlsRef.current?.setTouchElevate(0);
                    }}
                    onLostPointerCapture={() => controlsRef.current?.setTouchElevate(0)}
                    onContextMenu={(e) => e.preventDefault()}
                    className="w-12 h-11 rounded-xl bg-slate-900/90 active:bg-amber-500 active:text-slate-950 border border-amber-400/75 text-[11px] font-display font-bold text-amber-300 shadow-lg flex flex-col items-center justify-center leading-tight touch-none select-none cursor-pointer"
                  >
                    <span aria-hidden="true" className="text-[10px]">▲</span>
                    <span>UP</span>
                  </button>
                </div>
              )}

              {/* DOWN / Crouch Button */}
              {hudLayout.elements.elevateDown.visible && (
                <div
                  style={getHudElementStyle(hudLayout.elements.elevateDown)}
                  className="z-20 pointer-events-auto touch-none"
                >
                  <button
                    type="button"
                    aria-label="Move Down / Crouch"
                    data-testid="btn-elevate-down"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                      controlsRef.current?.setTouchElevate(-1);
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      controlsRef.current?.setTouchElevate(0);
                    }}
                    onPointerCancel={(e) => {
                      e.stopPropagation();
                      controlsRef.current?.setTouchElevate(0);
                    }}
                    onLostPointerCapture={() => controlsRef.current?.setTouchElevate(0)}
                    onContextMenu={(e) => e.preventDefault()}
                    className="w-12 h-11 rounded-xl bg-slate-900/90 active:bg-sky-400 active:text-slate-950 border border-slate-600 text-[11px] font-display font-bold text-slate-200 shadow-lg flex flex-col items-center justify-center leading-tight touch-none select-none cursor-pointer"
                  >
                    <span>DN</span>
                    <span aria-hidden="true" className="text-[10px]">▼</span>
                  </button>
                </div>
              )}

              {/* DASH Button */}
              {hudLayout.elements.dashBtn.visible && (
                <div
                  style={getHudElementStyle(hudLayout.elements.dashBtn)}
                  className="z-20 pointer-events-auto touch-none"
                >
                  <button
                    type="button"
                    aria-label="Tactical Dash"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      controlsRef.current?.triggerDash();
                    }}
                    onContextMenu={(e) => e.preventDefault()}
                    className="w-14 h-11 rounded-xl bg-slate-900/90 active:bg-sky-500 active:text-slate-950 border border-sky-400/75 text-[11px] font-display font-bold text-sky-300 shadow-lg touch-none select-none cursor-pointer"
                  >
                    DASH
                  </button>
                </div>
              )}

              {/* RELOAD Button */}
              {hudLayout.elements.reloadBtn.visible && (
                <div
                  style={getHudElementStyle(hudLayout.elements.reloadBtn)}
                  className="z-20 pointer-events-auto touch-none"
                >
                  <button
                    type="button"
                    aria-label="Reload Weapon"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      controlsRef.current?.triggerReload();
                    }}
                    onContextMenu={(e) => e.preventDefault()}
                    className="w-12 h-11 rounded-xl bg-slate-900/90 active:bg-slate-700 border border-slate-600 text-[11px] font-display font-bold text-slate-200 shadow-lg touch-none select-none cursor-pointer"
                  >
                    RLD
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* IN-GAME SETTINGS MODAL (Back, Leave Game, Restart, Modes, LAN Setup, Controls, Custom HUD, Loadout) */}
      <SettingsModal
        isOpen={gameState === 'paused'}
        inMatch={true}
        playMode={playMode}
        setPlayMode={setPlayMode}
        roomCode={roomCode}
        setRoomCode={setRoomCode}
        lanServerUrl={lanServerUrl}
        setLanServerUrl={setLanServerUrl}
        playerName={playerName}
        setPlayerName={setPlayerName}
        skinId={skinId}
        setSkinId={setSkinId}
        maxHpSetting={maxHpSetting}
        setMaxHpSetting={setMaxHpSetting}
        staminaPreset={staminaPreset}
        setStaminaPreset={setStaminaPreset}
        botCount={botCount}
        setBotCount={setBotCount}
        arPassthrough={arPassthrough}
        setArPassthrough={setArPassthrough}
        showTouchControls={showTouchControls}
        setShowTouchControls={setShowTouchControls}
        hudLayout={hudLayout}
        setHudLayout={setHudLayout}
        onOpenHudEditor={onOpenHudEditor}
        telemetry={telemetry}
        onReconnectLan={onReconnectLan}
        onAttachDirectP2P={onAttachDirectP2P}
        onDisconnectDirectP2P={onDisconnectDirectP2P}
        onBack={onPauseToggle}
        onFinishAndReplay={() => controlsRef.current?.finishMatchWithReplay()}
        onRestart={onRestart}
        onLeaveGame={onReturnTitle}
      />

      {/* VICTORY / GAME OVER RUN SUMMARY + POST-MATCH REPLAY MINIMAP */}
      {gameState === 'gameover' && runSummary && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gameover-modal-title"
          className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-4 pointer-events-auto"
          style={{ backgroundColor: 'rgba(2, 6, 23, 0.84)' }}
        >
          <div
            className="w-full max-w-[560px] max-h-[92vh] overflow-y-auto rounded-xl border border-slate-700 p-4 sm:p-5 shadow-2xl space-y-4"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.97)' }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-widest text-amber-400">
                  {runSummary.victory ? 'Arena Sector Cleared' : 'Operative Down'}
                </div>
                <h2
                  id="gameover-modal-title"
                  className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-slate-50 mt-0.5"
                >
                  {runSummary.victory ? 'Tactical Victory' : 'Combat Summary'}
                </h2>
              </div>
              <div className="text-right font-mono-tabular text-xs text-slate-400">
                <div>Time</div>
                <div className="text-sm font-bold text-slate-100">{runSummary.clearTimeSec}s</div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-[10px] uppercase text-slate-400">Score / Best</div>
                <div className="text-base sm:text-lg font-bold font-mono-tabular text-amber-400 mt-0.5">
                  {runSummary.score} <span className="text-xs text-slate-500">/ {runSummary.bestScore}</span>
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-[10px] uppercase text-slate-400">Eliminations</div>
                <div className="text-base sm:text-lg font-bold font-mono-tabular text-slate-100 mt-0.5">
                  {runSummary.eliminations}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-[10px] uppercase text-slate-400">Cover Shattered</div>
                <div className="text-base sm:text-lg font-bold font-mono-tabular text-sky-300 mt-0.5">
                  {runSummary.coverDestroyed}
                </div>
              </div>
            </div>

            {/* Top-Down Telemetry Replay Minimap */}
            <MatchReplayMap replay={runSummary.replay} />

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                data-start="true"
                onClick={onRestart}
                className="flex-1 py-3 px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm uppercase tracking-wider cursor-pointer"
              >
                {runSummary.victory ? 'Play Again' : 'Try Again'}
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="py-3 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-display font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                Leave Game
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
