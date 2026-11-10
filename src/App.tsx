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
import { soundFX } from './game/sound';

export default function App() {
  const initialAutostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [gameState, setGameState] = useState<GameState>(
    initialAutostart ? 'playing' : 'title'
  );
  const [playMode, setPlayMode] = useState<PlayMode>('practice');
  const [roomCode, setRoomCode] = useState<string>('LAN-ALPHA');
  const [playerName, setPlayerName] = useState<string>('OPERATIVE-01');
  const [characterId, setCharacterId] = useState<CharacterId>('vanguard');
  const [weaponId, setWeaponId] = useState<WeaponId>('carbine');
  const [skinId, setSkinId] = useState<SkinId>('obsidian_gold');
  const [maxHpSetting, setMaxHpSetting] = useState<number>(150);
  const [staminaPreset, setStaminaPreset] = useState<StaminaPresetId>('tactical');
  const [botCount, setBotCount] = useState<number>(3);
  const [arPassthrough, setArPassthrough] = useState<boolean>(true);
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
    wsConnected: false,
    arStreamStatus: 'synthetic-ar',
    killFeedText: 'ARENA LINK ESTABLISHED · READY FOR ENGAGEMENT',
  });

  const controlsRef = useRef<ArenaControlsRef | null>(null);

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

  // Global keyboard shortcuts for Title Start (Enter/Space), Pause (Escape/P), AR Cam (C), Mute (M)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (gameState === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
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
  }, [gameState, startGame, handlePauseToggle]);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950">
      {/* Persistent 3D Mixed-Reality Arena & Rear Camera Engine */}
      <ArenaCanvas
        gameState={gameState}
        playMode={playMode}
        roomCode={roomCode}
        playerName={playerName}
        characterId={characterId}
        weaponId={weaponId}
        skinId={skinId}
        maxHpSetting={maxHpSetting}
        staminaPreset={staminaPreset}
        botCount={botCount}
        arPassthrough={arPassthrough}
        onWeaponChange={setWeaponId}
        onTelemetry={setTelemetry}
        onGameOver={handleGameOver}
        controlsRef={controlsRef}
      />

      {/* Title Screen Overlay */}
      {gameState === 'title' && (
        <TitleScreen
          playMode={playMode}
          setPlayMode={setPlayMode}
          roomCode={roomCode}
          setRoomCode={setRoomCode}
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
          wsConnected={telemetry.wsConnected}
          connectedPeers={telemetry.connectedPeers}
          onStartGame={startGame}
        />
      )}

      {/* Playing / Paused / Game Over HUD & Modals */}
      {gameState !== 'title' && (
        <GameHud
          gameState={gameState}
          playMode={playMode}
          roomCode={roomCode}
          characterId={characterId}
          weaponId={weaponId}
          skinId={skinId}
          setSkinId={setSkinId}
          maxHpSetting={maxHpSetting}
          setMaxHpSetting={setMaxHpSetting}
          staminaPreset={staminaPreset}
          setStaminaPreset={setStaminaPreset}
          arPassthrough={arPassthrough}
          setArPassthrough={setArPassthrough}
          telemetry={telemetry}
          runSummary={runSummary}
          controlsRef={controlsRef}
          onPauseToggle={handlePauseToggle}
          onRestart={handleRestart}
          onReturnTitle={handleReturnTitle}
        />
      )}
    </div>
  );
}
