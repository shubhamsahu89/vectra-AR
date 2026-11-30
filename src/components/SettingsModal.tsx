import React, { useState, useEffect } from 'react';
import {
  SKINS,
  STAMINA_PRESETS,
  SkinId,
  StaminaPresetId,
} from '../game/rules';
import { PlayMode, HudTelemetry } from './ArenaCanvas';
import { ActiveLanRoom, probeLanServer, resolveLanTarget } from '../game/network';
import {
  HUD_PRESET_INFO,
  HudLayoutPresetId,
  HudLayoutState,
  getPresetLayout,
} from '../game/hudLayout';
import { soundFX } from '../game/sound';

interface SettingsModalProps {
  isOpen: boolean;
  inMatch: boolean;
  playMode: PlayMode;
  setPlayMode: (m: PlayMode) => void;
  roomCode: string;
  setRoomCode: (code: string) => void;
  lanServerUrl: string;
  setLanServerUrl: (url: string) => void;
  playerName: string;
  setPlayerName: (name: string) => void;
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
  onReconnectLan: () => void;
  onBack: () => void;
  onRestart?: () => void;
  onFinishAndReplay?: () => void;
  onLeaveGame?: () => void;
  onOpenApkModal?: () => void;
}

type SettingsTab = 'modes' | 'controls' | 'loadout';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  inMatch,
  playMode,
  setPlayMode,
  roomCode,
  setRoomCode,
  lanServerUrl,
  setLanServerUrl,
  playerName,
  setPlayerName,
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
  onReconnectLan,
  onBack,
  onRestart,
  onFinishAndReplay,
  onLeaveGame,
  onOpenApkModal,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('modes');
  const [muted, setMuted] = useState(soundFX.muted);
  const [hostDraft, setHostDraft] = useState(lanServerUrl);
  const [probing, setProbing] = useState(false);
  const [probeMessage, setProbeMessage] = useState<string>('');
  const [discoveredIps, setDiscoveredIps] = useState<string[]>([]);
  const [activeRooms, setActiveRooms] = useState<ActiveLanRoom[]>([]);

  useEffect(() => {
    setHostDraft(lanServerUrl);
  }, [lanServerUrl]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    probeLanServer(lanServerUrl).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setDiscoveredIps(res.localIPs);
        setActiveRooms(res.activeRooms);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, lanServerUrl]);

  if (!isOpen) return null;

  const target = resolveLanTarget(hostDraft);

  const handleTestAndConnect = async () => {
    const trimmed = hostDraft.trim();
    setLanServerUrl(trimmed);
    setProbing(true);
    setProbeMessage('Testing LAN host...');
    const res = await probeLanServer(trimmed);
    setProbing(false);
    if (res.ok) {
      setDiscoveredIps(res.localIPs);
      setActiveRooms(res.activeRooms);
      setProbeMessage('Host reachable! Connecting to room...');
      setPlayMode('multiplayer');
      setTimeout(() => onReconnectLan(), 80);
    } else {
      setProbeMessage(res.error || 'Unable to reach LAN host.');
    }
  };

  const handleToggleAudio = () => {
    soundFX.muted = !soundFX.muted;
    setMuted(soundFX.muted);
  };

  const statusLabel =
    telemetry.lanStatus === 'connected'
      ? `Connected · ${telemetry.connectedPeers + 1} player${telemetry.connectedPeers === 0 ? '' : 's'} in ${roomCode}`
      : telemetry.lanStatus === 'connecting'
        ? 'Connecting to LAN host...'
        : telemetry.lanStatus === 'needs-host'
          ? 'Enter LAN Host IP to connect'
          : telemetry.lanError || 'Offline / Retrying';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 pointer-events-auto"
      style={{ backgroundColor: 'rgba(2, 6, 23, 0.84)' }}
    >
      <div
        className="w-full max-w-[560px] max-h-[90vh] overflow-y-auto rounded-xl border border-slate-700 p-4 sm:p-6 shadow-2xl space-y-4"
        style={{ backgroundColor: 'rgba(9, 13, 22, 0.98)' }}
      >
        {/* Header with Back Button */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h2
              id="settings-modal-title"
              className="font-display text-xl sm:text-2xl font-bold uppercase tracking-wider text-slate-50"
            >
              Settings
            </h2>
            <p className="text-xs text-slate-400">
              {playMode === 'practice'
                ? `Practice Local · ${botCount} AI Bots`
                : `LAN Multiplayer · Room ${roomCode}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs uppercase tracking-wider cursor-pointer whitespace-nowrap"
          >
            {inMatch ? 'Back to Game' : 'Back'}
          </button>
        </div>

        {/* Settings Section Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
          {(
            [
              ['modes', 'Modes & LAN'],
              ['controls', 'Controls & AR'],
              ['loadout', 'Life & Skins'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`py-2 px-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === key
                  ? 'bg-slate-800 text-amber-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* TAB 1: MODES & LAN MULTIPLAYER */}
        {activeTab === 'modes' && (
          <div className="space-y-4">
            {/* Game Mode Selector */}
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">Select Game Mode</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPlayMode('practice')}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    playMode === 'practice'
                      ? 'bg-amber-500/15 border-amber-400 text-slate-50'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="font-display font-bold text-sm uppercase">Practice Local</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Offline warm-up vs AI bots
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlayMode('multiplayer');
                    onReconnectLan();
                  }}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    playMode === 'multiplayer'
                      ? 'bg-sky-500/15 border-sky-400 text-slate-50'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="font-display font-bold text-sm uppercase">LAN Multiplayer</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Same Wi-Fi / Hotspot PvP
                  </div>
                </button>
              </div>
            </div>

            {playMode === 'practice' ? (
              <div className="p-3.5 rounded-lg bg-slate-900/90 border border-slate-800 flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-slate-200">AI Bot Opponents</div>
                  <div className="text-[11px] text-slate-400">
                    Works 100% offline with zero network needed
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setBotCount(n)}
                      className={`w-8 h-8 rounded-md text-xs font-mono-tabular font-semibold border cursor-pointer ${
                        botCount === n
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-950 border-slate-800 text-slate-300'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-lg bg-slate-900/90 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-200">LAN Sync Status</span>
                  <span
                    className={`font-mono-tabular font-semibold ${
                      telemetry.wsConnected
                        ? 'text-emerald-400'
                        : telemetry.lanStatus === 'connecting'
                          ? 'text-sky-300'
                          : 'text-amber-400'
                    }`}
                  >
                    {statusLabel}
                  </span>
                </div>

                {/* Callsign & Room Code */}
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="text-[11px] text-slate-400 block mb-1">Player Name</span>
                    <input
                      type="text"
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      maxLength={16}
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-400 block mb-1">Shared Room Code</span>
                    <input
                      type="text"
                      value={roomCode}
                      onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                      maxLength={12}
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono-tabular text-sky-300 uppercase focus:outline-none focus:border-sky-400"
                    />
                  </label>
                </div>

                {/* LAN Server Host IP / URL (Essential for Android APK & cross-device Wi-Fi!) */}
                <div className="space-y-1.5">
                  <label className="block">
                    <span className="text-[11px] text-slate-400 block mb-1">
                      LAN Host IP or Server URL (leave blank for Auto on web)
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="e.g. 192.168.1.15:3000 or your-app.run.app"
                        value={hostDraft}
                        onChange={(e) => setHostDraft(e.target.value)}
                        className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono-tabular text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                      />
                      <button
                        type="button"
                        disabled={probing}
                        onClick={handleTestAndConnect}
                        className="px-3 py-2 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 font-display font-bold text-xs uppercase tracking-wider cursor-pointer whitespace-nowrap"
                      >
                        {probing ? 'Testing...' : 'Connect'}
                      </button>
                    </div>
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span className="font-mono-tabular truncate">
                      Target: {target.displayHost}
                    </span>
                    {hostDraft && (
                      <button
                        type="button"
                        onClick={() => {
                          setHostDraft('');
                          setLanServerUrl('');
                          setProbeMessage('');
                        }}
                        className="text-sky-300 hover:text-sky-200 underline cursor-pointer"
                      >
                        Reset to Auto
                      </button>
                    )}
                  </div>

                  {probeMessage && (
                    <div className="text-[11px] text-amber-300 font-medium">{probeMessage}</div>
                  )}

                  {discoveredIps.length > 0 && (
                    <div className="text-[11px] text-slate-300 bg-slate-950/90 border border-slate-800 rounded-md px-2.5 py-1.5 font-mono-tabular">
                      Host LAN Address: http://{discoveredIps[0]}:3000
                    </div>
                  )}

                  {activeRooms.length > 0 && (
                    <div className="space-y-1 pt-1">
                      <div className="text-[11px] text-slate-400">Active Rooms on Host (tap to join):</div>
                      <div className="flex flex-wrap gap-1.5">
                        {activeRooms.map((r) => (
                          <button
                            key={r.roomId}
                            type="button"
                            onClick={() => {
                              setRoomCode(r.roomId);
                              onReconnectLan();
                            }}
                            className="px-2.5 py-1 rounded-md bg-slate-950 border border-sky-500/50 text-xs font-mono-tabular text-sky-300 hover:bg-slate-800 cursor-pointer"
                          >
                            {r.roomId} ({r.playerCount})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: CONTROLS, AUDIO & AR DISPLAY */}
        {activeTab === 'controls' && (
          <div className="space-y-2.5">
            {/* Custom HUD Layout Editor Card */}
            <div className="p-3 rounded-lg bg-slate-900 border border-amber-500/40 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-100">
                    Custom HUD Controls
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Drag, resize &amp; adjust opacity of every joystick, button &amp; bar
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="btn-edit-custom-hud"
                  onClick={onOpenHudEditor}
                  className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs uppercase tracking-wider whitespace-nowrap cursor-pointer"
                >
                  Customize HUD
                </button>
              </div>

              {/* Quick Comfort Presets */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(Object.keys(HUD_PRESET_INFO) as HudLayoutPresetId[]).map((pid) => {
                  const active = hudLayout.presetId === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() =>
                        setHudLayout(
                          getPresetLayout(
                            pid,
                            hudLayout.lookSensitivity,
                            hudLayout.snapToGrid
                          )
                        )
                      }
                      className={`py-1.5 px-2 rounded-md border text-[11px] font-semibold truncate cursor-pointer ${
                        active
                          ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {HUD_PRESET_INFO[pid].name.split(' ')[0]}
                      {pid === 'claw' ? ' Claw' : pid === 'default' ? ' Std' : ''}
                    </button>
                  );
                })}
              </div>

              {/* Touch Aim Sensitivity */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-slate-300 whitespace-nowrap">
                  Touch Aim Sensitivity
                </span>
                <div className="flex items-center gap-2 flex-1 max-w-[220px]">
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    value={hudLayout.lookSensitivity}
                    onChange={(e) =>
                      setHudLayout({
                        ...hudLayout,
                        lookSensitivity: Number(e.target.value),
                      })
                    }
                    className="flex-1 accent-sky-400 cursor-pointer"
                  />
                  <span className="font-mono-tabular text-xs font-semibold text-sky-300 w-9 text-right">
                    {hudLayout.lookSensitivity.toFixed(1)}x
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-900 border border-slate-800">
              <div>
                <div className="text-xs font-semibold text-slate-100">On-Screen Touch Controls</div>
                <div className="text-[11px] text-slate-400">
                  Move joystick + circular drag-to-fire; drag empty screen to aim
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTouchControls(!showTouchControls)}
                className={`px-3.5 py-1.5 rounded-lg border text-xs font-bold uppercase cursor-pointer ${
                  showTouchControls
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-950 text-slate-300 border-slate-700'
                }`}
              >
                {showTouchControls ? 'On' : 'Off'}
              </button>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-900 border border-slate-800">
              <div>
                <div className="text-xs font-semibold text-slate-100">Rear Camera AR Passthrough</div>
                <div className="text-[11px] text-slate-400">
                  Overlays the 3D arena on your device rear camera feed
                </div>
              </div>
              <button
                type="button"
                onClick={() => setArPassthrough(!arPassthrough)}
                className={`px-3.5 py-1.5 rounded-lg border text-xs font-bold uppercase cursor-pointer ${
                  arPassthrough
                    ? 'bg-sky-400 text-slate-950 border-sky-300'
                    : 'bg-slate-950 text-slate-300 border-slate-700'
                }`}
              >
                {arPassthrough ? 'On' : 'Off'}
              </button>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-900 border border-slate-800">
              <div>
                <div className="text-xs font-semibold text-slate-100">Combat Sound Effects</div>
                <div className="text-[11px] text-slate-400">
                  Procedural weapon shots, hits, cover shatters & ultimates
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleAudio}
                className={`px-3.5 py-1.5 rounded-lg border text-xs font-bold uppercase cursor-pointer ${
                  !muted
                    ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                    : 'bg-slate-950 text-slate-300 border-slate-700'
                }`}
              >
                {muted ? 'Muted' : 'On'}
              </button>
            </div>

            {onOpenApkModal && (
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-900 border border-slate-800">
                <div>
                  <div className="text-xs font-semibold text-slate-100">Android Mobile APK</div>
                  <div className="text-[11px] text-slate-400">
                    Install WebAPK or download native Android project bundle
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenApkModal}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-amber-300 cursor-pointer"
                >
                  Open
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: LIFE BAR, STAMINA & SKINS */}
        {activeTab === 'loadout' && (
          <div className="space-y-3.5">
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
                    className={`py-2 rounded-lg border text-xs font-mono-tabular font-semibold cursor-pointer ${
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
                    className={`py-2 px-2 rounded-lg border text-xs font-medium truncate cursor-pointer ${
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
                    className={`flex items-center gap-2 p-2.5 rounded-lg border text-xs cursor-pointer ${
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
        )}

        {/* Footer Match Navigation Actions (Back, Restart, Leave Game) */}
        <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
          {inMatch ? (
            <>
              <button
                type="button"
                onClick={onBack}
                className="flex-1 py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                Back to Game
              </button>
              {onFinishAndReplay && (
                <button
                  type="button"
                  data-testid="btn-end-and-replay"
                  onClick={onFinishAndReplay}
                  className="py-2.5 px-3.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/70 text-sky-200 font-display font-bold text-xs uppercase tracking-wider cursor-pointer"
                >
                  End &amp; Replay
                </button>
              )}
              {onRestart && (
                <button
                  type="button"
                  onClick={onRestart}
                  className="py-2.5 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-display font-bold text-xs uppercase tracking-wider cursor-pointer"
                >
                  Restart
                </button>
              )}
              {onLeaveGame && (
                <button
                  type="button"
                  onClick={onLeaveGame}
                  className="py-2.5 px-4 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-500/60 text-rose-200 font-display font-bold text-xs uppercase tracking-wider cursor-pointer"
                >
                  Leave Game
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={onBack}
              className="w-full py-2.5 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-display font-bold text-xs uppercase tracking-wider cursor-pointer"
            >
              Done &amp; Back to Lobby
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
