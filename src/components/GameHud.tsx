import React, { useState, useEffect } from 'react';
import {
  CHARACTERS,
  WEAPONS,
  SKINS,
  STAMINA_PRESETS,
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
import { soundFX } from '../game/sound';

interface GameHudProps {
  gameState: GameState;
  playMode: PlayMode;
  roomCode: string;
  characterId: CharacterId;
  weaponId: WeaponId;
  skinId: SkinId;
  setSkinId: (s: SkinId) => void;
  maxHpSetting: number;
  setMaxHpSetting: (hp: number) => void;
  staminaPreset: StaminaPresetId;
  setStaminaPreset: (p: StaminaPresetId) => void;
  arPassthrough: boolean;
  setArPassthrough: (v: boolean) => void;
  telemetry: HudTelemetry;
  runSummary: RunSummary | null;
  controlsRef: React.MutableRefObject<ArenaControlsRef | null>;
  onPauseToggle: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  gameState,
  playMode,
  roomCode,
  characterId,
  weaponId,
  skinId,
  setSkinId,
  maxHpSetting,
  setMaxHpSetting,
  staminaPreset,
  setStaminaPreset,
  arPassthrough,
  setArPassthrough,
  telemetry,
  runSummary,
  controlsRef,
  onPauseToggle,
  onRestart,
  onReturnTitle,
}) => {
  const [muted, setMuted] = useState(soundFX.muted);
  const [ghostHpPct, setGhostHpPct] = useState(100);
  const [ghostStamPct, setGhostStamPct] = useState(100);

  const hpPct = Math.max(0, Math.min(100, (telemetry.hp / Math.max(1, telemetry.maxHp)) * 100));
  const stamPct = Math.max(
    0,
    Math.min(100, (telemetry.stamina / Math.max(1, telemetry.maxStamina)) * 100)
  );

  // Delayed trailing ghost bars for HP damage and Stamina drain
  useEffect(() => {
    const t = setTimeout(() => {
      setGhostHpPct((prev) => (hpPct < prev ? hpPct : hpPct));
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
  const weaponSpec = WEAPONS[weaponId];
  const skinSpec = SKINS[skinId];

  // Number of discrete vitality pip sockets (1 pip per 25 HP)
  const totalPips = Math.max(4, Math.round(telemetry.maxHp / 25));
  const filledPips = Math.ceil((telemetry.hp / Math.max(1, telemetry.maxHp)) * totalPips);

  const toggleMute = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    soundFX.muted = !soundFX.muted;
    setMuted(soundFX.muted);
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* Low-HP Peripheral Warning Vignette */}
      {telemetry.hp > 0 && hpPct <= 30 && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-200"
          style={{
            boxShadow: 'inset 0 0 90px 28px rgba(239, 68, 68, 0.42)',
          }}
        />
      )}

      {/* Center Gaze-Routed Tactical Crosshair & Live Ammo/Reload Arc */}
      {gameState === 'playing' && (
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center"
          aria-hidden="true"
        >
          <svg width="68" height="68" viewBox="0 0 68 68">
            {/* Outer Stamina Ring */}
            <circle
              cx="34"
              cy="34"
              r="24"
              fill="none"
              stroke="rgba(15, 23, 42, 0.65)"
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
            {/* Precision Reticle Ticks */}
            <line x1="34" y1="4" x2="34" y2="13" stroke="#f8fafc" strokeWidth="2" />
            <line x1="34" y1="55" x2="34" y2="64" stroke="#f8fafc" strokeWidth="2" />
            <line x1="4" y1="34" x2="13" y2="34" stroke="#f8fafc" strokeWidth="2" />
            <line x1="55" y1="34" x2="64" y2="34" stroke="#f8fafc" strokeWidth="2" />
            <circle cx="34" cy="34" r="2.2" fill={skinSpec.cssColor} />
          </svg>
          {telemetry.reloading && (
            <span className="text-[11px] font-mono-tabular font-bold uppercase tracking-wider text-amber-400 hud-stroke-sm mt-0.5">
              RELOADING
            </span>
          )}
        </div>
      )}

      {/* CLUSTER 1 (Top-Left): Vitality Pips, Adjustable HP Bar + Stamina Bar with Trailing Ghost Drain */}
      <div className="fixed top-3 left-3 md:top-6 md:left-6 flex flex-col gap-2 w-[178px] sm:w-auto sm:max-w-[330px]">
        <div
          className="p-2.5 sm:p-3.5 rounded-xl border border-slate-700/80 shadow-lg"
          style={{ backgroundColor: 'rgba(9, 13, 22, 0.84)' }}
        >
          {/* Vitality Header + Numeric Readout */}
          <div className="flex items-baseline justify-between gap-2 sm:gap-4 mb-1.5">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-400 truncate">
              HP · {charSpec.name}
            </span>
            <div className="flex items-baseline gap-1 font-mono-tabular shrink-0">
              <span className="text-lg sm:text-2xl font-bold text-slate-50 hud-stroke-sm">
                {Math.round(telemetry.hp)}
              </span>
              <span className="text-[10px] sm:text-xs text-slate-400">/ {telemetry.maxHp}</span>
              {telemetry.shield > 0 && (
                <span className="text-[10px] sm:text-xs font-bold text-amber-400">
                  +{Math.round(telemetry.shield)}
                </span>
              )}
            </div>
          </div>

          {/* Discrete Vitality Pips (3 States: Full, Damaged/Cracked, Empty Hollow Socket) */}
          <div className="grid gap-1 mb-2" style={{ gridTemplateColumns: `repeat(${totalPips}, minmax(0, 1fr))` }}>
            {Array.from({ length: totalPips }).map((_, idx) => {
              const isFull = idx < filledPips - 1 || (idx === filledPips - 1 && telemetry.hp % 25 === 0);
              const isPartial = idx === filledPips - 1 && telemetry.hp % 25 !== 0;
              return (
                <div
                  key={idx}
                  className={`h-2 sm:h-2.5 rounded-xs border ${
                    isFull
                      ? 'bg-emerald-400 border-emerald-300'
                      : isPartial
                        ? 'bg-amber-400 border-amber-300'
                        : 'bg-slate-900/90 border-slate-700'
                  }`}
                />
              );
            })}
          </div>

          {/* Continuous HP Rally Bar with Delayed Trailing Damage Ghost */}
          <div className="relative w-full h-1.5 sm:h-2 rounded-xs bg-slate-900 overflow-hidden mb-2 sm:mb-3">
            <div
              className="absolute inset-y-0 left-0 bg-rose-500/70 transition-all duration-300"
              style={{ width: `${ghostHpPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-emerald-400 transition-all duration-75"
              style={{ width: `${hpPct}%` }}
            />
          </div>

          {/* Stamina Bar + Exhaustion State */}
          <div className="flex items-center justify-between text-[10px] sm:text-[11px] mb-1">
            <span className="font-bold uppercase tracking-wider text-slate-400 truncate">
              STAMINA {telemetry.exhausted ? '· LOW' : ''}
            </span>
            <span className="font-mono-tabular font-semibold text-sky-300 shrink-0">
              {Math.round(telemetry.stamina)}/{telemetry.maxStamina}
            </span>
          </div>
          <div className="relative w-full h-1.5 sm:h-2 rounded-xs bg-slate-900 overflow-hidden">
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

        {/* Live Combat Feed Banner */}
        <div
          className="hidden sm:block px-3 py-1.5 rounded-lg border border-slate-800/80 text-[11px] font-mono-tabular text-slate-300 truncate"
          style={{ backgroundColor: 'rgba(9, 13, 22, 0.78)' }}
        >
          {telemetry.killFeedText}
        </div>
      </div>

      {/* CLUSTER 2 (Top-Right): Score/Eliminations Telemetry + Compact Square SVG Utility Buttons */}
      <div className="fixed top-3 right-3 md:top-6 md:right-6 flex flex-col-reverse sm:flex-row items-end sm:items-start gap-2 sm:gap-3">
        <div
          className="px-3 py-1.5 sm:px-4 sm:py-2.5 rounded-xl border border-slate-700/80 flex items-center gap-3 sm:gap-5 shadow-lg"
          style={{ backgroundColor: 'rgba(9, 13, 22, 0.84)' }}
        >
          <div>
            <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400">
              SCORE
            </div>
            <div className="text-base sm:text-xl font-bold font-mono-tabular text-amber-400 leading-tight">
              {telemetry.score}
            </div>
          </div>
          <div>
            <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400">
              ELIMS
            </div>
            <div className="text-base sm:text-xl font-bold font-mono-tabular text-slate-100 leading-tight">
              {telemetry.eliminations} <span className="text-[10px] sm:text-xs text-slate-400">/ 10</span>
            </div>
          </div>
          <div className="hidden sm:block">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              COVER INTACT
            </div>
            <div className="text-xl font-bold font-mono-tabular text-sky-300 leading-tight">
              {telemetry.intactCoverCount} <span className="text-xs text-slate-400">/ {telemetry.totalCoverCount}</span>
            </div>
          </div>
        </div>

        {/* Square Utility Controls (AR Cam [C], Mute [M], Restart [R], Pause [P]) */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Toggle Rear Camera AR Passthrough"
            title="Toggle Rear Camera AR Passthrough"
            onClick={(e) => {
              e.currentTarget.blur();
              setArPassthrough(!arPassthrough);
            }}
            className={`w-10 h-10 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
              arPassthrough
                ? 'bg-sky-500/25 border-sky-400 text-sky-300'
                : 'bg-slate-900/90 border-slate-700 text-slate-300 hover:text-white'
            }`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute Audio [M]' : 'Mute Audio [M]'}
            title="Mute / Unmute Audio [M]"
            onClick={toggleMute}
            className="w-10 h-10 rounded-lg border border-slate-700 bg-slate-900/90 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              {muted ? (
                <line x1="23" y1="9" x2="17" y2="15" />
              ) : (
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              )}
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Restart Match"
            title="Restart Match"
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            className="w-10 h-10 rounded-lg border border-slate-700 bg-slate-900/90 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause Game [P]"
            title="Pause Game [P]"
            onClick={(e) => {
              e.currentTarget.blur();
              onPauseToggle();
            }}
            className="w-10 h-10 rounded-lg border border-slate-700 bg-slate-900/90 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="6" y="4" width="4" height="16" />
              <rect x="14" y="4" width="4" height="16" />
            </svg>
          </button>
        </div>
      </div>

      {/* CLUSTER 3 (Bottom-Center Dock): Weapon Slots [1-3], Live Ammo Counter, Skin Swatch & Ultimate Ability [Q] */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 w-full max-w-[920px] px-4 pointer-events-auto">
        <div
          className="rounded-xl border border-slate-700/85 p-2.5 md:px-4 md:py-2.5 flex flex-wrap md:flex-nowrap items-center justify-between gap-3 shadow-2xl"
          style={{ backgroundColor: 'rgba(9, 13, 22, 0.88)' }}
        >
          {/* Weapon Switcher Slots with [Key], Name & Role Clue */}
          <div className="flex items-center gap-1.5">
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
                  className={`px-3 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-800 border-amber-400 text-slate-50'
                      : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-mono-tabular px-1 rounded bg-slate-950 text-amber-400">
                      [{w.keyBinding}]
                    </span>
                    <span className="text-xs font-display font-bold uppercase whitespace-nowrap">
                      {w.name.split(' ')[1]}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 hidden sm:block truncate max-w-[115px]">
                    {w.roleClue}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Live Ammo Readout + Ultimate Ability [Q] */}
          <div className="flex items-center justify-between w-full md:w-auto gap-3">
            <div className="text-left md:text-right shrink-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                AMMO · {weaponSpec.name.split(' ')[0]}
              </div>
              <div className="font-mono-tabular leading-tight">
                <span className="text-xl sm:text-2xl font-bold text-slate-50">{telemetry.ammo}</span>
                <span className="text-xs text-slate-400"> / {telemetry.maxAmmo}</span>
              </div>
            </div>

            {/* Ultimate Move Button [Q] */}
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                controlsRef.current?.triggerUltimate();
              }}
              disabled={telemetry.ultimateCharge < 100 && !telemetry.ultimateActive}
              className={`px-3 py-2 rounded-lg border font-display font-bold text-xs uppercase tracking-wider transition-colors whitespace-nowrap cursor-pointer ${
                telemetry.ultimateActive
                  ? 'bg-sky-400 text-slate-950 border-sky-300'
                  : telemetry.ultimateCharge >= 100
                    ? 'bg-amber-500 text-slate-950 border-amber-300 hover:bg-amber-400'
                    : 'bg-slate-900 text-slate-400 border-slate-800'
              }`}
            >
              [Q] {charSpec.ultimateName}{' '}
              <span className="font-mono-tabular ml-1">
                {telemetry.ultimateActive ? 'ACTIVE' : `${telemetry.ultimateCharge}%`}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Android Mobile Dual-Thumb Controls (Left Thumbstick + Right Combat Pad, clear of bottom dock) */}
      {gameState === 'playing' && (
        <>
          <div
            className="fixed bottom-36 left-4 z-20 md:hidden w-24 h-24 rounded-full border-2 border-slate-600/80 flex items-center justify-center pointer-events-auto touch-none"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.72)' }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const rect = e.currentTarget.getBoundingClientRect();
              const dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
              const dz = -(e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
              controlsRef.current?.setTouchMove(
                Math.max(-1, Math.min(1, dx)),
                Math.max(-1, Math.min(1, dz))
              );
            }}
            onPointerMove={(e) => {
              if (e.buttons === 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
              const dz = -(e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
              controlsRef.current?.setTouchMove(
                Math.max(-1, Math.min(1, dx)),
                Math.max(-1, Math.min(1, dz))
              );
            }}
            onPointerUp={() => {
              controlsRef.current?.setTouchMove(0, 0);
            }}
            onPointerCancel={() => {
              controlsRef.current?.setTouchMove(0, 0);
            }}
          >
            <div className="w-10 h-10 rounded-full bg-amber-500/85 border border-amber-300 flex items-center justify-center text-[10px] font-display font-bold text-slate-950 uppercase">
              MOVE
            </div>
          </div>

          <div className="fixed bottom-36 right-4 z-20 md:hidden flex flex-col items-end gap-2 pointer-events-auto">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Reload Weapon"
                onClick={() => controlsRef.current?.triggerReload()}
                className="w-12 h-11 rounded-xl bg-slate-900/90 border border-slate-600 text-xs font-display font-bold text-slate-200 shadow-lg"
              >
                RLD
              </button>
              <button
                type="button"
                aria-label="Tactical Dash"
                onClick={() => controlsRef.current?.triggerDash()}
                className="w-14 h-11 rounded-xl bg-slate-900/90 border border-sky-400/70 text-xs font-display font-bold text-sky-300 shadow-lg"
              >
                DASH
              </button>
            </div>
            <button
              type="button"
              aria-label="Fire Weapon"
              onClick={() => controlsRef.current?.triggerFire()}
              className="w-28 h-12 rounded-xl bg-rose-600 active:bg-rose-500 border border-rose-400 text-sm font-display font-bold tracking-wider text-white uppercase shadow-xl"
            >
              FIRE
            </button>
          </div>
        </>
      )}

      {/* PAUSE MODAL (Triggered by Escape or P) */}
      {gameState === 'paused' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-modal-title"
          className="fixed inset-0 z-30 flex items-center justify-center p-4 pointer-events-auto"
          style={{ backgroundColor: 'rgba(2, 6, 23, 0.78)' }}
        >
          <div
            className="w-full max-w-[480px] rounded-xl border border-slate-700 p-6 shadow-2xl space-y-5"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.96)' }}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2
                  id="pause-modal-title"
                  className="font-display text-2xl font-bold uppercase tracking-wider text-slate-50"
                >
                  Tactical Pause
                </h2>
                <p className="text-xs text-slate-400">
                  {playMode === 'practice'
                    ? 'Offline Practice Arena'
                    : `LAN Multiplayer · Room ${roomCode}`}
                </p>
              </div>
              <span className="font-mono-tabular text-xs text-amber-400">
                Score {telemetry.score} · Elims {telemetry.eliminations}
              </span>
            </div>

            {/* Live Mid-Match Customizer: Adjustable Life Bar, Stamina & Weapon Skin */}
            <div className="space-y-3">
              <div>
                <div className="text-xs font-semibold text-slate-300 mb-1.5">
                  Adjust Max Life Bar
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[100, 150, 200, 250].map((hpVal) => (
                    <button
                      key={hpVal}
                      type="button"
                      onClick={() => setMaxHpSetting(hpVal)}
                      className={`py-1.5 rounded-lg border text-xs font-mono-tabular font-semibold ${
                        maxHpSetting === hpVal
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-900 text-slate-300 border-slate-800'
                      }`}
                    >
                      {hpVal} HP
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-1.5">
                  Stamina Mechanics Preset
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(STAMINA_PRESETS) as StaminaPresetId[]).map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => setStaminaPreset(pid)}
                      className={`py-1.5 px-2 rounded-lg border text-xs font-medium truncate ${
                        staminaPreset === pid
                          ? 'bg-sky-500/25 border-sky-400 text-sky-300'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      {STAMINA_PRESETS[pid].name.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-1.5">
                  Weapon Skin Finish
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(SKINS) as SkinId[]).map((sid) => (
                    <button
                      key={sid}
                      type="button"
                      onClick={() => setSkinId(sid)}
                      className={`flex items-center gap-2 p-2 rounded-lg border text-xs ${
                        skinId === sid
                          ? 'bg-slate-800 border-amber-400 text-white'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-xs shrink-0"
                        style={{ backgroundColor: SKINS[sid].cssColor }}
                      />
                      <span className="truncate">{SKINS[sid].name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={onPauseToggle}
                className="py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="py-2.5 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-display font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                Restart
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-display font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                Title Screen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / GAME OVER MODAL */}
      {gameState === 'gameover' && runSummary && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gameover-modal-title"
          className="fixed inset-0 z-30 flex items-center justify-center p-4 pointer-events-auto"
          style={{ backgroundColor: 'rgba(2, 6, 23, 0.82)' }}
        >
          <div
            className="w-full max-w-[460px] rounded-xl border border-slate-700 p-6 shadow-2xl space-y-5"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.96)' }}
          >
            <div>
              <div className="text-xs font-bold uppercase tracking-widest text-amber-400">
                {runSummary.victory ? 'Arena Sector Cleared' : 'Operative Down'}
              </div>
              <h2
                id="gameover-modal-title"
                className="font-display text-3xl font-bold uppercase tracking-wide text-slate-50 mt-0.5"
              >
                {runSummary.victory ? 'Tactical Victory' : 'Combat Defeat'}
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-[10px] uppercase text-slate-400">Score / Best</div>
                <div className="text-lg font-bold font-mono-tabular text-amber-400 mt-0.5">
                  {runSummary.score} <span className="text-xs text-slate-500">/ {runSummary.bestScore}</span>
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-[10px] uppercase text-slate-400">Eliminations</div>
                <div className="text-lg font-bold font-mono-tabular text-slate-100 mt-0.5">
                  {runSummary.eliminations}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-[10px] uppercase text-slate-400">Cover Shattered</div>
                <div className="text-lg font-bold font-mono-tabular text-sky-300 mt-0.5">
                  {runSummary.coverDestroyed}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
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
                Loadout
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
