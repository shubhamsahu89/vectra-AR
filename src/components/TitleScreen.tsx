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
import { PlayMode, HudTelemetry } from './ArenaCanvas';
import { AndroidApkModal } from './AndroidApkModal';
import { SettingsModal } from './SettingsModal';
import { ActiveLanRoom, probeLanServer, resolveLanTarget } from '../game/network';
import { HudLayoutState } from '../game/hudLayout';

interface TitleScreenProps {
  playMode: PlayMode;
  setPlayMode: (m: PlayMode) => void;
  roomCode: string;
  setRoomCode: (code: string) => void;
  lanServerUrl: string;
  setLanServerUrl: (url: string) => void;
  playerName: string;
  setPlayerName: (name: string) => void;
  characterId: CharacterId;
  setCharacterId: (c: CharacterId) => void;
  weaponId: WeaponId;
  setWeaponId: (w: WeaponId) => void;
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
  onStartGame: () => void;
}

type CustomizerTab = 'operative' | 'armory' | 'tactical' | 'network';

export const TitleScreen: React.FC<TitleScreenProps> = ({
  playMode,
  setPlayMode,
  roomCode,
  setRoomCode,
  lanServerUrl,
  setLanServerUrl,
  playerName,
  setPlayerName,
  characterId,
  setCharacterId,
  weaponId,
  setWeaponId,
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
  onStartGame,
}) => {
  const [activeTab, setActiveTab] = useState<CustomizerTab>('operative');
  const [lanIps, setLanIps] = useState<string[]>([]);
  const [activeRooms, setActiveRooms] = useState<ActiveLanRoom[]>([]);
  const [hostDraft, setHostDraft] = useState<string>(lanServerUrl);
  const [probing, setProbing] = useState<boolean>(false);
  const [probeMessage, setProbeMessage] = useState<string>('');
  const [apkModalOpen, setApkModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    setHostDraft(lanServerUrl);
  }, [lanServerUrl]);

  useEffect(() => {
    let cancelled = false;
    probeLanServer(lanServerUrl).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setLanIps(res.localIPs);
        setActiveRooms(res.activeRooms);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [lanServerUrl]);

  const handleConnectLanHost = async () => {
    const trimmed = hostDraft.trim();
    setLanServerUrl(trimmed);
    setProbing(true);
    setProbeMessage('Testing LAN host...');
    const res = await probeLanServer(trimmed);
    setProbing(false);
    if (res.ok) {
      setLanIps(res.localIPs);
      setActiveRooms(res.activeRooms);
      setProbeMessage('Host reachable! Joining LAN room...');
      setPlayMode('multiplayer');
      setTimeout(() => onReconnectLan(), 80);
    } else {
      setProbeMessage(res.error || 'Could not reach LAN host.');
    }
  };

  const lanTarget = resolveLanTarget(hostDraft);
  const currentChar = CHARACTERS[characterId];
  const currentWeapon = WEAPONS[weaponId];
  const currentSkin = SKINS[skinId];

  return (
    <main className="fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-5 md:p-8 pointer-events-none overflow-y-auto">
      {/* Main Asymmetric Split: Left Control & Loadout Stage, Right Negative Space for 3D Operative Showcase */}
      <div className="flex flex-col lg:flex-row items-start justify-between gap-6 w-full max-w-[1380px] mx-auto my-auto">
        {/* Left Column: Bespoke SVG Emblem + Loadout Customizer */}
        <section
          aria-label="Game Setup and Loadout Customizer"
          className="w-full max-w-[560px] pointer-events-auto rounded-xl border border-slate-800 p-4 sm:p-5 md:p-6 shadow-2xl"
          style={{ backgroundColor: 'rgba(9, 13, 22, 0.92)' }}
        >
          {/* Custom Inline SVG Title Lockup */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-800/90">
            <div className="flex items-center gap-3">
              <svg
                width="40"
                height="40"
                viewBox="0 0 48 48"
                className="shrink-0"
                aria-hidden="true"
              >
                <polygon
                  points="24,3 44,14 44,34 24,45 4,34 4,14"
                  fill="#0f172a"
                  stroke="#f59e0b"
                  strokeWidth="2.5"
                />
                <polygon
                  points="24,10 37,18 37,30 24,38 11,30 11,18"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="1.5"
                />
                <path
                  d="M17 18 L24 33 L31 18"
                  fill="none"
                  stroke="#f8fafc"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div>
                <h1 className="font-display text-xl sm:text-2xl md:text-3xl font-bold tracking-wider text-slate-50 uppercase leading-none">
                  VECTRA AR
                </h1>
                <p className="text-[11px] sm:text-xs text-slate-400 mt-1">
                  Mixed-Reality Tactical Arena · Android & Web Sync
                </p>
              </div>
            </div>

            {/* Settings & Quick AR Controls */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border bg-slate-900 text-slate-100 border-slate-700 hover:bg-slate-800 hover:border-amber-400 cursor-pointer flex items-center gap-1.5"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
                <span>Settings</span>
              </button>
              <button
                type="button"
                onClick={() => setArPassthrough(!arPassthrough)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border cursor-pointer ${
                  arPassthrough
                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/50 hover:bg-sky-500/30'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                {arPassthrough ? 'AR Cam: On' : 'AR Cam: Off'}
              </button>
            </div>
          </div>

          {/* Mode Selector Bar (Offline AI Practice vs Local Network Multiplayer) */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-slate-900/90 border border-slate-800 mb-4">
            <button
              type="button"
              onClick={() => setPlayMode('practice')}
              className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                playMode === 'practice'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Practice Local (AI Bots)
            </button>
            <button
              type="button"
              onClick={() => {
                setPlayMode('multiplayer');
                setActiveTab('network');
                onReconnectLan();
              }}
              className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                playMode === 'multiplayer'
                  ? 'bg-sky-400 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              LAN Multiplayer (
              {telemetry.wsConnected
                ? `${roomCode} · ${telemetry.connectedPeers + 1}`
                : telemetry.lanStatus === 'needs-host'
                  ? 'Set Host IP'
                  : telemetry.lanStatus === 'connecting'
                    ? 'Connecting'
                    : 'Setup'}
              )
            </button>
          </div>

          {/* Segmented Customizer Navigation Tabs */}
          <div
            role="tablist"
            aria-label="Loadout and Arena Customization Tabs"
            className="grid grid-cols-4 gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800/80 mb-4"
          >
            {(
              [
                ['operative', 'Operative'],
                ['armory', 'Weapon & Skin'],
                ['tactical', 'Life & Stamina'],
                ['network', 'Lobby & AR'],
              ] as const
            ).map(([tabKey, label]) => (
              <button
                key={tabKey}
                role="tab"
                aria-selected={activeTab === tabKey}
                type="button"
                onClick={() => setActiveTab(tabKey)}
                className={`py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap truncate ${
                  activeTab === tabKey
                    ? 'bg-slate-800 text-amber-400 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Tab 1: Operative Class & Unique Ultimate Move */}
          {activeTab === 'operative' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                {(Object.keys(CHARACTERS) as CharacterId[]).map((cid) => {
                  const c = CHARACTERS[cid];
                  const selected = characterId === cid;
                  return (
                    <button
                      key={cid}
                      type="button"
                      onClick={() => setCharacterId(cid)}
                      className={`text-left p-3 rounded-lg border transition-colors ${
                        selected
                          ? 'bg-slate-800/90 border-amber-500 text-slate-50'
                          : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-display font-bold text-sm uppercase tracking-wide">
                        {c.name}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">{c.role}</div>
                      <div className="text-[11px] text-amber-400 font-medium mt-1.5 truncate">
                        Ult: {c.ultimateName}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="p-3.5 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">
                    {currentChar.name} · {currentChar.callsign}
                  </span>
                  <span className="text-amber-400 font-mono-tabular">
                    Speed {currentChar.baseSpeed} m/s · Passive: {currentChar.passiveDesc}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  <strong className="text-sky-300">Ultimate [Q / E] — {currentChar.ultimateName}:</strong>{' '}
                  {currentChar.ultimateDesc}
                </p>
              </div>
            </div>
          )}

          {/* Tab 2: Weapon & Skin Customizer */}
          {activeTab === 'armory' && (
            <div className="space-y-3.5">
              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">
                  Primary Arena Weapon (Switch Live in Combat with Keys 1 · 2 · 3 · 4)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(WEAPONS) as WeaponId[]).map((wid) => {
                    const w = WEAPONS[wid];
                    const selected = weaponId === wid;
                    return (
                      <button
                        key={wid}
                        type="button"
                        onClick={() => setWeaponId(wid)}
                        className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-slate-800/90 border-amber-500 text-slate-50'
                            : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="font-display font-bold text-xs uppercase truncate">
                          [{w.keyBinding}] {w.name}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 truncate">{w.roleClue}</div>
                        <div className="text-[11px] text-amber-400 font-mono-tabular mt-1">
                          DMG {w.damage * w.pellets} · Mag {w.magSize}
                          {w.burnDps ? ` · Burn ${w.burnDps}/s` : ''}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">
                  Weapon & Armor Material Skin ({currentSkin.finishLabel})
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(Object.keys(SKINS) as SkinId[]).map((sid) => {
                    const s = SKINS[sid];
                    const selected = skinId === sid;
                    return (
                      <button
                        key={sid}
                        type="button"
                        onClick={() => setSkinId(sid)}
                        className={`flex items-center gap-2 p-2.5 rounded-lg border text-left transition-colors ${
                          selected
                            ? 'bg-slate-800 border-amber-400 text-white'
                            : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-sm shrink-0 border border-white/20"
                          style={{ backgroundColor: s.cssColor }}
                        />
                        <span className="text-xs font-medium truncate">{s.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Tab 3: Adjustable Life Bar & Stamina Mechanics */}
          {activeTab === 'tactical' && (
            <div className="space-y-3.5">
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-semibold text-slate-200">Adjustable Max Life Bar</span>
                  <span className="font-mono-tabular text-amber-400">
                    {maxHpSetting} HP ({maxHpSetting / 25} Vitality Pips)
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[100, 150, 200, 250].map((hpVal) => (
                    <button
                      key={hpVal}
                      type="button"
                      onClick={() => setMaxHpSetting(hpVal)}
                      className={`py-2 px-3 rounded-lg border text-xs font-mono-tabular font-semibold transition-colors ${
                        maxHpSetting === hpVal
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      {hpVal} HP
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-200 mb-2">
                  Stamina & Mobility Depth Preset
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(STAMINA_PRESETS) as StaminaPresetId[]).map((pid) => {
                    const p = STAMINA_PRESETS[pid];
                    const selected = staminaPreset === pid;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => setStaminaPreset(pid)}
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          selected
                            ? 'bg-slate-800 border-sky-400 text-slate-50'
                            : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="text-xs font-semibold truncate">{p.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
                          Dash -{p.dashCost} · Regen +{p.regenPerSec}/s
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-slate-300">Practice AI Bot Opponents</span>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setBotCount(n)}
                      className={`w-8 h-8 rounded-md text-xs font-mono-tabular font-semibold border transition-colors ${
                        botCount === n
                          ? 'bg-slate-800 border-amber-400 text-amber-400'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Tab 4: Cross-Platform Local Network Multiplayer & AR Setup */}
          {activeTab === 'network' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs text-slate-300 block mb-1">Operative Callsign</span>
                  <input
                    type="text"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    maxLength={16}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </label>
                <label className="block">
                  <span className="text-xs text-slate-300 block mb-1">Shared LAN Room Code</span>
                  <input
                    type="text"
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                    maxLength={12}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono-tabular text-sky-300 uppercase focus:outline-none focus:border-sky-400"
                  />
                </label>
              </div>

              {/* LAN Host IP / Server URL (Required on Android APK, optional on web) */}
              <div className="space-y-1.5">
                <label className="block">
                  <span className="text-xs text-slate-300 block mb-1">
                    LAN Host IP / Server URL (blank = Auto on browser)
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="e.g. 192.168.1.15:3000"
                      value={hostDraft}
                      onChange={(e) => setHostDraft(e.target.value)}
                      className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono-tabular text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      disabled={probing}
                      onClick={handleConnectLanHost}
                      className="px-3.5 py-2 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 font-display font-bold text-xs uppercase tracking-wider cursor-pointer whitespace-nowrap"
                    >
                      {probing ? 'Testing...' : 'Connect'}
                    </button>
                  </div>
                </label>
                {probeMessage && (
                  <div className="text-[11px] text-amber-300 font-medium">{probeMessage}</div>
                )}
              </div>

              <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 text-xs text-slate-300 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span>LAN Sync Status:</span>
                  <span
                    className={`font-mono-tabular font-semibold ${
                      telemetry.wsConnected
                        ? 'text-emerald-400'
                        : telemetry.lanStatus === 'connecting'
                          ? 'text-sky-300'
                          : 'text-amber-400'
                    }`}
                  >
                    {telemetry.wsConnected
                      ? `Connected · ${telemetry.connectedPeers + 1} in ${roomCode}`
                      : telemetry.lanStatus === 'needs-host'
                        ? 'Enter Host IP above'
                        : telemetry.lanStatus === 'connecting'
                          ? 'Connecting...'
                          : telemetry.lanError || 'Not connected'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 font-mono-tabular truncate">
                  Target: {lanTarget.displayHost}
                </div>
                {lanIps.length > 0 && (
                  <div className="text-[11px] text-slate-300 font-mono-tabular truncate">
                    Same-Wi-Fi Host URL: http://{lanIps[0]}:3000
                  </div>
                )}
                {activeRooms.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] text-slate-400">Active Rooms:</span>
                    {activeRooms.map((r) => (
                      <button
                        key={r.roomId}
                        type="button"
                        onClick={() => {
                          setRoomCode(r.roomId);
                          setPlayMode('multiplayer');
                          onReconnectLan();
                        }}
                        className="px-2 py-0.5 rounded bg-slate-950 border border-sky-500/50 text-[11px] font-mono-tabular text-sky-300 hover:bg-slate-800 cursor-pointer"
                      >
                        {r.roomId} ({r.playerCount})
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Active Loadout Summary Bar + Primary Start CTA */}
          <div className="mt-5 pt-4 border-t border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-400">
              <div>
                <span className="text-slate-100 font-semibold">{currentChar.name}</span>
                <span aria-hidden="true"> · </span>
                <span className="text-slate-300">{currentWeapon.name}</span>
              </div>
              <div className="mt-0.5">
                <span className="font-medium" style={{ color: currentSkin.cssColor }}>
                  {currentSkin.name}
                </span>
                <span aria-hidden="true"> · </span>
                <span className="font-mono-tabular text-slate-300">{maxHpSetting} HP</span>
                <span aria-hidden="true"> · </span>
                <span className="text-slate-400">{STAMINA_PRESETS[staminaPreset].name.split(' ')[0]} Stamina</span>
              </div>
            </div>

            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onStartGame();
              }}
              className="px-6 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-display font-bold text-sm tracking-wider uppercase transition-colors whitespace-nowrap shrink-0 shadow-lg cursor-pointer"
            >
              {playMode === 'practice' ? 'Deploy Practice Arena' : `Join Room ${roomCode}`}
            </button>
          </div>
        </section>

        {/* Right Side: Unobstructed Negative Space framing the 3D Hero Turntable */}
        <div className="hidden lg:flex flex-col items-end text-right mt-auto mb-6 pointer-events-none">
          <div
            className="px-4 py-3 rounded-xl border border-slate-800/80"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.78)' }}
          >
            <div className="text-xs uppercase tracking-widest text-amber-400 font-display font-bold">
              Live 3D Rig Preview
            </div>
            <div className="text-sm font-semibold text-slate-100 mt-0.5">
              {currentChar.name} · {currentWeapon.name}
            </div>
            <div className="text-xs text-slate-400 mt-0.5">
              17 Destructible Cover Nodes · 3 AI Archetypes · Rear AR Feed
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Safe Margin: Single Flat Inline Control Hints */}
      <div className="w-full text-center pointer-events-none hidden sm:block">
        <p className="inline-block px-4 py-1.5 rounded-md text-xs text-slate-300 hud-stroke-sm">
          WASD / Left Stick Move · Drag Screen or Fire Button to Aim · Shift Sprint · Space Dash · Q / E Ultimate · 1-4 Weapons · R Reload · P Settings
        </p>
      </div>

      {/* Settings Section Modal (Accessible from Lobby) */}
      <SettingsModal
        isOpen={settingsOpen}
        inMatch={false}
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
        onOpenHudEditor={() => {
          setSettingsOpen(false);
          onOpenHudEditor();
        }}
        telemetry={telemetry}
        onReconnectLan={onReconnectLan}
        onBack={() => setSettingsOpen(false)}
        onOpenApkModal={() => {
          setSettingsOpen(false);
          setApkModalOpen(true);
        }}
      />

      {/* Android APK & Mobile Installer Modal */}
      <AndroidApkModal
        isOpen={apkModalOpen}
        onClose={() => setApkModalOpen(false)}
        lanIps={lanIps}
        roomCode={roomCode}
      />
    </main>
  );
};
