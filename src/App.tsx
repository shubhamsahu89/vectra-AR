import { useState, useEffect, useRef, useCallback } from 'react';
import {
  CharacterId,
  WeaponId,
  SkinId,
  StaminaPresetId,
} from './game/rules';
import {
  ArenaCanvas,
  GameState,
  PlayMode,
  HudTelemetry,
  RunSummary,
  ArenaControlsRef,
} from './components/ArenaCanvas';
import { TitleScreen } from './components/TitleScreen';
import { GameHud } from './components/GameHud';
import { HudLayoutEditor } from './components/HudLayoutEditor';
import { HudLayoutState, loadHudLayout, saveHudLayout } from './game/hudLayout';
import { soundFX } from './game/sound';
import { DirectP2PBridge } from './game/p2p';

export default function App() {
  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const initialAutostart = searchParams?.get('autostart') === '1';
  const initialModeParam = searchParams?.get('mode');
  const initialLanParam = searchParams?.get('lan');
  const initialRoomParam = searchParams?.get('room')?.trim().toUpperCase();
  const initialHostParam = searchParams?.get('host')?.trim();

  const [gameState, setGameState] = useState<GameState>(
    initialAutostart ? 'playing' : 'title'
  );
  const [playMode, setPlayMode] = useState<PlayMode>(
    initialModeParam === 'multiplayer' || initialLanParam === '1' ? 'multiplayer' : 'practice'
  );
  const [roomCode, setRoomCode] = useState<string>(initialRoomParam || 'LAN-ALPHA');
  const [lanServerUrl, setLanServerUrl] = useState<string>(() => {
    if (initialHostParam) return initialHostParam;
    try {
      return typeof window !== 'undefined'
        ? window.localStorage.getItem('vectra_lan_server_url') || ''
        : '';
    } catch {
      return '';
    }
  });
  const [playerName, setPlayerName] = useState<string>('OPERATIVE-01');
  const [characterId, setCharacterId] = useState<CharacterId>('vanguard');
  const [weaponId, setWeaponId] = useState<WeaponId>('carbine');
  const [skinId, setSkinId] = useState<SkinId>('obsidian_gold');
  const [maxHpSetting, setMaxHpSetting] = useState<number>(150);
  const [staminaPreset, setStaminaPreset] = useState<StaminaPresetId>('tactical');
  const [botCount, setBotCount] = useState<number>(3);
  const [arPassthrough, setArPassthrough] = useState<boolean>(true);
  const [showTouchControls, setShowTouchControls] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      window.innerWidth < 1024
    );
  });
  const [hudLayout, setHudLayout] = useState<HudLayoutState>(() => loadHudLayout());
  const [hudEditorOpen, setHudEditorOpen] = useState<boolean>(false);
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);

  const [telemetry, setTelemetry] = useState<HudTelemetry>({
    hp: 150,
    maxHp: 150,
    shield: 0,
    stamina: 100,
    maxStamina: 100,
    exhausted: false,
    ammo: 28,
    maxAmmo: 28,
    reloading: false,
    ultimateCharge: 45,
    ultimateActive: false,
    score: 0,
    eliminations: 0,
    deaths: 0,
    coverDestroyedCount: 0,
    intactCoverCount: 17,
    totalCoverCount: 17,
    activeOpponents: 3,
    connectedPeers: 0,
    roomPeers: [],
    wsConnected: false,
    lanStatus: 'offline',
    lanError: '',
    arStreamStatus: 'synthetic-ar',
    killFeedText: 'ARENA LINK ESTABLISHED · READY FOR ENGAGEMENT',
  });

  const controlsRef = useRef<ArenaControlsRef | null>(null);

  // Persist LAN host URL for Android APK and browser sessions
  useEffect(() => {
    try {
      window.localStorage.setItem('vectra_lan_server_url', lanServerUrl);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [lanServerUrl]);

  // Persist Custom HUD layout across sessions
  useEffect(() => {
    saveHudLayout(hudLayout);
  }, [hudLayout]);

  // Sync game state to document.body.dataset.state immediately
  useEffect(() => {
    document.body.dataset.state = gameState;
    if (gameState !== 'playing') {
      document.exitPointerLock?.();
    }
  }, [gameState]);

  const startGame = useCallback(() => {
    document.body.dataset.state = 'playing';
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setRunSummary(null);
    controlsRef.current?.resetMatch();
    setGameState('playing');
  }, []);

  const handleRestart = useCallback(() => {
    document.body.dataset.state = 'playing';
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setRunSummary(null);
    controlsRef.current?.resetMatch();
    setGameState('playing');
  }, []);

  const handlePauseToggle = useCallback(() => {
    setGameState((prev) => {
      const next = prev === 'playing' ? 'paused' : prev === 'paused' ? 'playing' : prev;
      document.body.dataset.state = next;
      return next;
    });
  }, []);

  const handleReturnTitle = useCallback(() => {
    document.body.dataset.state = 'title';
    setGameState('title');
  }, []);

  const handleGameOver = useCallback((summary: RunSummary) => {
    document.body.dataset.state = 'gameover';
    setRunSummary(summary);
    setGameState('gameover');
  }, []);

  const handleReconnectLan = useCallback((overrideHost?: string, overrideRoom?: string) => {
    controlsRef.current?.reconnectLan(overrideHost, overrideRoom);
  }, []);

  const handleAttachDirectP2P = useCallback((bridge: DirectP2PBridge) => {
    controlsRef.current?.attachDirectP2P(bridge);
  }, []);

  const handleDisconnectDirectP2P = useCallback(() => {
    controlsRef.current?.disconnectDirectP2P();
  }, []);

  const handleOpenHudEditor = useCallback(() => {
    setHudEditorOpen(true);
  }, []);

  const handleSaveHudLayout = useCallback((next: HudLayoutState) => {
    setHudLayout(next);
    setHudEditorOpen(false);
  }, []);

  // Global keyboard shortcuts for Title Start (Enter/Space), Settings/Pause (Escape/P), AR Cam (C), Mute (M)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (hudEditorOpen) {
        if (e.code === 'Escape') {
          e.preventDefault();
          setHudEditorOpen(false);
        }
        return;
      }

      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || targetEl?.closest('[role="dialog"]')) return;

      if (gameState === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        if (document.querySelector('[role="dialog"]')) return;
        e.preventDefault();
        startGame();
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (gameState === 'playing' || gameState === 'paused') {
          e.preventDefault();
          handlePauseToggle();
        }
      } else if (e.code === 'KeyM') {
        soundFX.muted = !soundFX.muted;
      } else if (e.code === 'KeyC') {
        setArPassthrough((v) => !v);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, hudEditorOpen, startGame, handlePauseToggle]);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950">
      {/* Persistent 3D Mixed-Reality Arena & Rear Camera Engine */}
      <ArenaCanvas
        gameState={gameState}
        playMode={playMode}
        roomCode={roomCode}
        lanServerUrl={lanServerUrl}
        playerName={playerName}
        characterId={characterId}
        weaponId={weaponId}
        skinId={skinId}
        maxHpSetting={maxHpSetting}
        staminaPreset={staminaPreset}
        botCount={botCount}
        arPassthrough={arPassthrough}
        lookSensitivity={hudLayout.lookSensitivity}
        onWeaponChange={setWeaponId}
        onTelemetry={setTelemetry}
        onGameOver={handleGameOver}
        controlsRef={controlsRef}
      />

      {/* Title Screen Overlay */}
      {gameState === 'title' && !hudEditorOpen && (
        <TitleScreen
          playMode={playMode}
          setPlayMode={setPlayMode}
          roomCode={roomCode}
          setRoomCode={setRoomCode}
          lanServerUrl={lanServerUrl}
          setLanServerUrl={setLanServerUrl}
          playerName={playerName}
          setPlayerName={setPlayerName}
          characterId={characterId}
          setCharacterId={setCharacterId}
          weaponId={weaponId}
          setWeaponId={setWeaponId}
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
          onOpenHudEditor={handleOpenHudEditor}
          telemetry={telemetry}
          onReconnectLan={handleReconnectLan}
          onAttachDirectP2P={handleAttachDirectP2P}
          onDisconnectDirectP2P={handleDisconnectDirectP2P}
          onStartGame={startGame}
        />
      )}

      {/* Playing / Paused / Game Over HUD & Settings Modal */}
      {gameState !== 'title' && !hudEditorOpen && (
        <GameHud
          gameState={gameState}
          playMode={playMode}
          setPlayMode={setPlayMode}
          roomCode={roomCode}
          setRoomCode={setRoomCode}
          lanServerUrl={lanServerUrl}
          setLanServerUrl={setLanServerUrl}
          playerName={playerName}
          setPlayerName={setPlayerName}
          characterId={characterId}
          weaponId={weaponId}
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
          onOpenHudEditor={handleOpenHudEditor}
          telemetry={telemetry}
          runSummary={runSummary}
          controlsRef={controlsRef}
          onReconnectLan={handleReconnectLan}
          onAttachDirectP2P={handleAttachDirectP2P}
          onDisconnectDirectP2P={handleDisconnectDirectP2P}
          onPauseToggle={handlePauseToggle}
          onRestart={handleRestart}
          onReturnTitle={handleReturnTitle}
        />
      )}

      {/* Full-Screen Interactive Custom HUD Layout Editor */}
      <HudLayoutEditor
        isOpen={hudEditorOpen}
        layout={hudLayout}
        onSave={handleSaveHudLayout}
        onCancel={() => setHudEditorOpen(false)}
      />
    </div>
  );
}
