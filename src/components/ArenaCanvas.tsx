import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CHARACTERS,
  WEAPONS,
  SKINS,
  STAMINA_PRESETS,
  ARENA_HALF_SIZE,
  CharacterId,
  WeaponId,
  SkinId,
  StaminaPresetId,
  DestructibleCover,
  CombatantState,
  BotArchetype,
  createInitialArenaCover,
  stepStamina,
  applyCombatDamage,
  stepBurnEffect,
  applyCoverDamage,
  resolveCircleAABB,
  computeBotDecision,
} from '../game/rules';
import {
  createGridTexture,
  createBumpTexture,
  createWeaponMesh,
  createOperativeMesh,
  createCoverMesh,
} from '../game/models';
import { soundFX } from '../game/sound';
import { resolveLanTarget } from '../game/network';
import { DirectP2PBridge, MultiplayerTransport } from '../game/p2p';
import {
  MatchReplayData,
  ReplayActionEvent,
  ReplayCoverSnapshot,
  ReplayEventKind,
  ReplayFrame,
  saveLastReplay,
} from '../game/replay';

export type GameState = 'title' | 'playing' | 'paused' | 'gameover';
export type PlayMode = 'practice' | 'multiplayer';

export interface HudTelemetry {
  hp: number;
  maxHp: number;
  shield: number;
  stamina: number;
  maxStamina: number;
  exhausted: boolean;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  ultimateCharge: number;
  ultimateActive: boolean;
  score: number;
  eliminations: number;
  deaths: number;
  coverDestroyedCount: number;
  intactCoverCount: number;
  totalCoverCount: number;
  activeOpponents: number;
  connectedPeers: number;
  roomPeers: string[];
  wsConnected: boolean;
  lanStatus: 'connected' | 'connecting' | 'offline' | 'needs-host';
  lanError: string;
  arStreamStatus: 'live-camera' | 'synthetic-ar' | 'arena-skybox';
  killFeedText: string;
}

export interface RunSummary {
  victory: boolean;
  score: number;
  bestScore: number;
  eliminations: number;
  coverDestroyed: number;
  clearTimeSec: number;
  mode: PlayMode;
  replay: MatchReplayData;
}

export interface ArenaControlsRef {
  triggerFire: () => void;
  setFireHeld: (held: boolean) => void;
  triggerUltimate: () => void;
  triggerDash: () => void;
  triggerReload: () => void;
  switchWeapon: (w: WeaponId) => void;
  setTouchMove: (dx: number, dz: number) => void;
  setTouchLook: (dx: number, dy: number) => void;
  setTouchElevate: (dir: number) => void;
  addLookYaw: (deltaYaw: number) => void;
  addLookDelta: (dxPx: number, dyPx: number) => void;
  finishMatchWithReplay: () => void;
  reconnectLan: (overrideHost?: string, overrideRoom?: string) => void;
  attachDirectP2P: (bridge: DirectP2PBridge) => void;
  disconnectDirectP2P: () => void;
  resetMatch: () => void;
}

interface ArenaCanvasProps {
  gameState: GameState;
  playMode: PlayMode;
  roomCode: string;
  lanServerUrl: string;
  playerName: string;
  characterId: CharacterId;
  weaponId: WeaponId;
  skinId: SkinId;
  maxHpSetting: number;
  staminaPreset: StaminaPresetId;
  botCount: number;
  arPassthrough: boolean;
  lookSensitivity?: number;
  onWeaponChange: (w: WeaponId) => void;
  onTelemetry: (t: HudTelemetry) => void;
  onGameOver: (summary: RunSummary) => void;
  controlsRef: React.MutableRefObject<ArenaControlsRef | null>;
}

const MAX_PARTICLES = 120;
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _dummyObj = new THREE.Object3D();
const _color = new THREE.Color();

export const ArenaCanvas: React.FC<ArenaCanvasProps> = ({
  gameState,
  playMode,
  roomCode,
  lanServerUrl,
  playerName,
  characterId,
  weaponId,
  skinId,
  maxHpSetting,
  staminaPreset,
  botCount,
  arPassthrough,
  lookSensitivity = 1,
  onWeaponChange,
  onTelemetry,
  onGameOver,
  controlsRef,
}) => {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const propsRef = useRef({
    gameState,
    playMode,
    roomCode,
    lanServerUrl,
    playerName,
    characterId,
    weaponId,
    skinId,
    maxHpSetting,
    staminaPreset,
    botCount,
    arPassthrough,
    lookSensitivity,
    onWeaponChange,
    onTelemetry,
    onGameOver,
  });

  useEffect(() => {
    propsRef.current = {
      gameState,
      playMode,
      roomCode,
      lanServerUrl,
      playerName,
      characterId,
      weaponId,
      skinId,
      maxHpSetting,
      staminaPreset,
      botCount,
      arPassthrough,
      lookSensitivity,
      onWeaponChange,
      onTelemetry,
      onGameOver,
    };
  }, [
    gameState,
    playMode,
    roomCode,
    lanServerUrl,
    playerName,
    characterId,
    weaponId,
    skinId,
    maxHpSetting,
    staminaPreset,
    botCount,
    arPassthrough,
    lookSensitivity,
    onWeaponChange,
    onTelemetry,
    onGameOver,
  ]);

  const arStatusRef = useRef<'live-camera' | 'synthetic-ar' | 'arena-skybox'>('synthetic-ar');

  // Manage Rear Camera Stream (`facingMode: "environment"`)
  useEffect(() => {
    let activeStream: MediaStream | null = null;
    let cancelled = false;

    async function syncCameraStream() {
      if (!arPassthrough) {
        arStatusRef.current = 'arena-skybox';
        if (videoRef.current) {
          videoRef.current.srcObject = null;
        }
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        arStatusRef.current = 'synthetic-ar';
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        activeStream = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        arStatusRef.current = 'live-camera';
      } catch {
        // Fallback to synthetic mixed-reality optical feed when camera is denied or in headless browser
        arStatusRef.current = 'synthetic-ar';
      }
    }

    syncCameraStream();

    return () => {
      cancelled = true;
      if (activeStream) {
        activeStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [arPassthrough]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth || window.innerWidth, mount.clientHeight || window.innerHeight);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.dataset.testid = 'arena-canvas';
    renderer.domElement.style.touchAction = 'none';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      68,
      (mount.clientWidth || window.innerWidth) / (mount.clientHeight || window.innerHeight),
      0.1,
      160
    );

    // Warm Key Light + Cool Hemisphere Fill
    const hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x0f172a, 0.85);
    hemiLight.position.set(0, 35, 0);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfffbeb, 1.55);
    dirLight.position.set(18, 28, 16);
    dirLight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      dirLight.shadow.mapSize.set(1024, 1024);
      const d = 28;
      dirLight.shadow.camera.left = -d;
      dirLight.shadow.camera.right = d;
      dirLight.shadow.camera.top = d;
      dirLight.shadow.camera.bottom = -d;
      dirLight.shadow.camera.near = 1;
      dirLight.shadow.camera.far = 70;
      dirLight.shadow.bias = -0.0005;
      dirLight.shadow.normalBias = 0.02;
    }
    scene.add(dirLight);

    // Arena Spatial Floor Plane (semi-transparent in AR passthrough so rear camera shows through!)
    const gridTex = createGridTexture(renderer);
    const bumpTex = createBumpTexture();

    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: gridTex,
      roughness: 0.7,
      metalness: 0.2,
      transparent: true,
      opacity: 0.88,
    });
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(ARENA_HALF_SIZE * 2, ARENA_HALF_SIZE * 2), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // Outdoor Natural / Tactical Perimeter Anchors (Corner Pylon Beacons + Energy Boundary Posts)
    const pylonGroup = new THREE.Group();
    const pylonGeo = new THREE.CylinderGeometry(0.45, 0.65, 5.5, 8);
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.75 });
    const beaconGeo = new THREE.BoxGeometry(0.95, 0.35, 0.95);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.6,
    });

    const corners = [
      [-ARENA_HALF_SIZE, -ARENA_HALF_SIZE],
      [ARENA_HALF_SIZE, -ARENA_HALF_SIZE],
      [-ARENA_HALF_SIZE, ARENA_HALF_SIZE],
      [ARENA_HALF_SIZE, ARENA_HALF_SIZE],
      [0, -ARENA_HALF_SIZE],
      [0, ARENA_HALF_SIZE],
      [-ARENA_HALF_SIZE, 0],
      [ARENA_HALF_SIZE, 0],
    ];
    for (const [cx, cz] of corners) {
      const p = new THREE.Group();
      const base = new THREE.Mesh(pylonGeo, pylonMat);
      base.position.y = 2.75;
      const top = new THREE.Mesh(beaconGeo, beaconMat);
      top.position.y = 5.6;
      p.add(base, top);
      p.position.set(cx, 0, cz);
      pylonGroup.add(p);
    }
    scene.add(pylonGroup);

    // Title Showcase Operative Mesh (positioned on right stage during 'title')
    const showcaseAnchor = new THREE.Group();
    showcaseAnchor.position.set(1.65, 0, 14.8);
    scene.add(showcaseAnchor);
    let currentShowcaseKey = '';

    // First-Person Viewmodel Weapon attached to Camera
    const fpWeaponHolder = new THREE.Group();
    camera.add(fpWeaponHolder);
    scene.add(camera);
    let currentFpWeaponKey = '';

    // Destructible Cover Meshes Map
    const coverGroup = new THREE.Group();
    scene.add(coverGroup);
    const coverMeshes = new Map<string, THREE.Group>();
    let coversState: DestructibleCover[] = createInitialArenaCover();

    function rebuildCoverMeshes() {
      for (const m of coverMeshes.values()) {
        coverGroup.remove(m);
      }
      coverMeshes.clear();

      for (const cov of coversState) {
        const mesh = createCoverMesh(cov.type, cov.width, cov.height, cov.depth, bumpTex);
        mesh.position.set(cov.x, 0, cov.z);
        coverGroup.add(mesh);
        coverMeshes.set(cov.id, mesh);
      }
    }
    rebuildCoverMeshes();

    // Pooled Zero-GC Particle Ring Buffer (InstancedMesh)
    const particleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    const particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const particleInstanced = new THREE.InstancedMesh(particleGeo, particleMat, MAX_PARTICLES);
    particleInstanced.frustumCulled = false;
    scene.add(particleInstanced);

    interface ParticleSlot {
      active: boolean;
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      life: number;
      maxLife: number;
      scale: number;
      colorHex: number;
    }
    const particlePool: ParticleSlot[] = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1,
      scale: 1,
      colorHex: 0xf59e0b,
    }));
    let particleCursor = 0;

    function spawnParticles(
      x: number,
      y: number,
      z: number,
      count: number,
      colorHex: number,
      speed = 6,
      scale = 1
    ) {
      for (let i = 0; i < count; i++) {
        const slot = particlePool[particleCursor];
        particleCursor = (particleCursor + 1) % MAX_PARTICLES;
        const theta = Math.random() * Math.PI * 2;
        const elev = (Math.random() - 0.2) * Math.PI * 0.6;
        const spd = speed * (0.5 + Math.random() * 0.8);
        slot.active = true;
        slot.x = x;
        slot.y = y;
        slot.z = z;
        slot.vx = Math.cos(theta) * Math.cos(elev) * spd;
        slot.vy = Math.sin(elev) * spd + 2.5;
        slot.vz = Math.sin(theta) * Math.cos(elev) * spd;
        slot.maxLife = 0.25 + Math.random() * 0.35;
        slot.life = slot.maxLife;
        slot.scale = scale * (0.7 + Math.random() * 0.7);
        slot.colorHex = colorHex;
      }
    }

    // Active Tracer Beams Pool (up to 16 beams)
    const tracerPool: Array<{ mesh: THREE.Mesh; life: number }> = [];
    const tracerGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 6);
    tracerGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(
        tracerGeo,
        new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.9 })
      );
      m.visible = false;
      scene.add(m);
      tracerPool.push({ mesh: m, life: 0 });
    }
    let tracerCursor = 0;

    function spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number) {
      const item = tracerPool[tracerCursor];
      tracerCursor = (tracerCursor + 1) % tracerPool.length;
      const dist = start.distanceTo(end);
      item.mesh.position.copy(start).lerp(end, 0.5);
      item.mesh.lookAt(end);
      item.mesh.scale.set(1, 1, Math.max(0.1, dist));
      (item.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      (item.mesh.material as THREE.MeshBasicMaterial).opacity = 0.95;
      item.mesh.visible = true;
      item.life = 0.09;
    }

    // Expanding Ultimate Shockwave Ring
    const shockwaveMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1.25, 32),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      })
    );
    shockwaveMesh.rotation.x = -Math.PI / 2;
    shockwaveMesh.visible = false;
    scene.add(shockwaveMesh);
    let shockwaveTimer = 0;

    // Local Player Combatant State
    const localId = `op-${Math.random().toString(36).slice(2, 8)}`;
    const localPlayer: CombatantState = {
      id: localId,
      name: propsRef.current.playerName || 'YOU',
      isBot: false,
      characterId: propsRef.current.characterId,
      weaponId: propsRef.current.weaponId,
      skinId: propsRef.current.skinId,
      x: 0,
      y: 0,
      z: 18,
      vx: 0,
      vz: 0,
      yaw: 0,
      hp: propsRef.current.maxHpSetting,
      maxHp: propsRef.current.maxHpSetting,
      shield: 0,
      stamina: 100,
      maxStamina: 100,
      exhausted: false,
      ammo: WEAPONS[propsRef.current.weaponId].magSize,
      maxAmmo: WEAPONS[propsRef.current.weaponId].magSize,
      reloading: false,
      reloadTimer: 0,
      ultimateCharge: 100,
      ultimateActiveTimer: 0,
      score: 0,
      eliminations: 0,
      deaths: 0,
      alive: true,
      respawnTimer: 0,
      telegraphTimer: 0,
      dashTimer: 0,
      hitFlashTimer: 0,
      burnTimer: 0,
      burnDps: 0,
    };

    // Opponent Combatants (AI Bots in Practice Mode OR Remote Players in Multiplayer)
    const opponents = new Map<string, CombatantState>();
    const opponentMeshes = new Map<string, { group: THREE.Group; key: string }>();
    const peerNetTargets = new Map<string, { x: number; y: number; z: number; yaw: number; speed: number }>();

    function syncOpponentMesh(op: CombatantState) {
      const key = `${op.characterId}:${op.weaponId}:${op.skinId}`;
      let entry = opponentMeshes.get(op.id);
      if (!entry || entry.key !== key) {
        if (entry) scene.remove(entry.group);
        const group = createOperativeMesh(op.characterId, op.weaponId, op.skinId, op.isBot);
        scene.add(group);
        entry = { group, key };
        opponentMeshes.set(op.id, entry);
      }
      entry.group.visible = op.alive;
      entry.group.position.set(op.x, op.y, op.z);
      entry.group.rotation.y = op.yaw;

      const ultRing = entry.group.getObjectByName('ultRing');
      if (ultRing) ultRing.visible = op.ultimateActiveTimer > 0;

      const telegraphBeam = entry.group.getObjectByName('telegraphBeam');
      if (telegraphBeam) telegraphBeam.visible = op.telegraphTimer > 0.05;

      const burnFlames = entry.group.getObjectByName('burnFlames');
      if (burnFlames) {
        const isBurning = op.alive && (op.burnTimer ?? 0) > 0;
        burnFlames.visible = isBurning;
        if (isBurning) {
          const nowPulse = performance.now() * 0.02;
          burnFlames.rotation.y = nowPulse * 0.45;
          const sx = 0.88 + Math.sin(nowPulse + op.x) * 0.22;
          const sy = 0.92 + Math.cos(nowPulse * 1.3 + op.z) * 0.24;
          burnFlames.scale.set(sx, sy, sx);
        }
      }
    }

    function clearPracticeBots() {
      for (const [id, entry] of opponentMeshes.entries()) {
        if (id.startsWith('bot-')) {
          scene.remove(entry.group);
          opponentMeshes.delete(id);
          opponents.delete(id);
          peerNetTargets.delete(id);
        }
      }
    }

    function clearRemotePeers() {
      for (const [id, entry] of opponentMeshes.entries()) {
        if (!id.startsWith('bot-')) {
          scene.remove(entry.group);
          opponentMeshes.delete(id);
          opponents.delete(id);
          peerNetTargets.delete(id);
        }
      }
      for (const [id, op] of opponents.entries()) {
        if (!op.isBot) {
          opponents.delete(id);
          peerNetTargets.delete(id);
        }
      }
    }

    function spawnPracticeBots(count: number) {
      clearPracticeBots();
      if (propsRef.current.playMode === 'multiplayer') return;

      const archetypes: BotArchetype[] = ['rusher', 'kiter', 'orbiter'];
      const chars: CharacterId[] = ['vanguard', 'phantom', 'bastion'];
      const weapons: WeaponId[] = ['scattergun', 'railgun', 'carbine'];
      const skins: SkinId[] = ['crimson_vector', 'arctic_titanium', 'emerald_viper', 'obsidian_gold'];
      const names = ['STRIKER-01 (RUSHER)', 'WIDOW-02 (MARKSMAN)', 'AEGIS-03 (FLANKER)', 'VORTEX-04', 'APEX-05'];

      for (let i = 0; i < count; i++) {
        const id = `bot-${i + 1}`;
        const angle = -Math.PI * 0.65 + (i / Math.max(1, count - 1 || 1)) * Math.PI * 1.3;
        const spawnDist = 14 + (i % 2) * 4;
        const arch = archetypes[i % archetypes.length];
        const wId = weapons[i % weapons.length];
        const bot: CombatantState = {
          id,
          name: names[i % names.length],
          isBot: true,
          archetype: arch,
          characterId: chars[i % chars.length],
          weaponId: wId,
          skinId: skins[i % skins.length],
          x: Math.sin(angle) * spawnDist,
          y: 0,
          z: -Math.cos(angle) * spawnDist * 0.65,
          vx: 0,
          vz: 0,
          yaw: 0,
          hp: propsRef.current.maxHpSetting,
          maxHp: propsRef.current.maxHpSetting,
          shield: 0,
          stamina: 100,
          maxStamina: 100,
          exhausted: false,
          ammo: WEAPONS[wId].magSize,
          maxAmmo: WEAPONS[wId].magSize,
          reloading: false,
          reloadTimer: 0,
          ultimateCharge: 0,
          ultimateActiveTimer: 0,
          score: 0,
          eliminations: 0,
          deaths: 0,
          alive: true,
          respawnTimer: 0,
          telegraphTimer: 0,
          dashTimer: 0,
          hitFlashTimer: 0,
        };
        opponents.set(id, bot);
        syncOpponentMesh(bot);
      }
    }

    if (propsRef.current.playMode === 'practice') {
      spawnPracticeBots(propsRef.current.botCount);
    }

    // Multiplayer Transport (WebSocket LAN Server OR Direct P2P Hotspot Bridge)
    let ws: WebSocket | MultiplayerTransport | null = null;
    let activeP2PBridge: DirectP2PBridge | null = null;
    let wsConnected = false;
    let lanStatus: 'connected' | 'connecting' | 'offline' | 'needs-host' = 'offline';
    let lanError = '';
    let activeRoomJoined = '';
    let activeWsUrl = '';
    let applyServerSpawnNextInit = false;
    let lastNetSyncTime = 0;
    let lastPingTime = 0;
    let reconnectTimer: number | null = null;
    let reconnectAttempt = 0;
    let disposed = false;

    function clearReconnectTimer() {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    }

    function disconnectMultiplayer() {
      clearReconnectTimer();
      if (ws) {
        const old = ws;
        ws = null;
        if (old.readyState === 1) {
          try {
            old.send(JSON.stringify({ type: 'room:leave' }));
          } catch {}
        }
        old.onopen = null;
        old.onmessage = null;
        old.onerror = null;
        old.onclose = null;
        try {
          old.close();
        } catch {}
      }
      activeP2PBridge = null;
      wsConnected = false;
      activeWsUrl = '';
      activeRoomJoined = '';
      lanStatus = 'offline';
      lanError = '';
      clearRemotePeers();
    }

    function scheduleReconnect() {
      if (disposed || propsRef.current.playMode !== 'multiplayer' || activeP2PBridge) return;
      clearReconnectTimer();
      const delay = Math.min(5000, 1200 + reconnectAttempt * 1000);
      reconnectAttempt += 1;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        if (!disposed && propsRef.current.playMode === 'multiplayer' && !activeP2PBridge) {
          connectWebSocket();
        }
      }, delay);
    }

    function handleMultiplayerMessage(raw: string) {
      try {
        const msg = JSON.parse(raw);
        if (msg.type === 'room:init') {
          clearRemotePeers();
          if (Array.isArray(msg.covers)) {
            coversState = msg.covers;
            rebuildCoverMeshes();
          }
          if (Array.isArray(msg.players)) {
            for (const p of msg.players) {
              if (p.id === localId) {
                if (applyServerSpawnNextInit) {
                  applyServerSpawnNextInit = false;
                  localPlayer.x = typeof p.x === 'number' ? p.x : localPlayer.x;
                  localPlayer.y = typeof p.y === 'number' ? p.y : 0;
                  localPlayer.z = typeof p.z === 'number' ? p.z : localPlayer.z;
                  localPlayer.yaw = typeof p.yaw === 'number' ? p.yaw : localPlayer.yaw;
                  localPlayer.hp = typeof p.hp === 'number' ? p.hp : localPlayer.maxHp;
                  localPlayer.maxHp = typeof p.maxHp === 'number' ? p.maxHp : localPlayer.maxHp;
                  localPlayer.alive = p.alive !== false;
                }
                continue;
              }
              const peer: CombatantState = {
                ...p,
                isBot: false,
                vx: 0,
                vz: 0,
                exhausted: false,
                ammo: 28,
                maxAmmo: 28,
                reloading: false,
                reloadTimer: 0,
                respawnTimer: 0,
                telegraphTimer: 0,
                dashTimer: 0,
                hitFlashTimer: 0,
              };
              opponents.set(p.id, peer);
              peerNetTargets.set(p.id, {
                x: peer.x,
                y: peer.y || 0,
                z: peer.z,
                yaw: peer.yaw || 0,
                speed: 0,
              });
              syncOpponentMesh(peer);
            }
          }
        } else if (
          msg.type === 'player:joined' ||
          msg.type === 'player:moved' ||
          msg.type === 'player:respawned'
        ) {
          const p = msg.player;
          if (p && p.id !== localId) {
            const existing = opponents.get(p.id);
            const isTeleport =
              !existing ||
              msg.type === 'player:joined' ||
              msg.type === 'player:respawned' ||
              Math.hypot((p.x ?? 0) - existing.x, (p.z ?? 0) - existing.z) > 8;

            const prevX = existing?.x ?? p.x ?? 0;
            const prevZ = existing?.z ?? p.z ?? 0;
            const moveDist = Math.hypot((p.x ?? 0) - prevX, (p.z ?? 0) - prevZ);

            const updated: CombatantState = {
              ...(existing || {
                isBot: false,
                vx: 0,
                vz: 0,
                exhausted: false,
                ammo: 28,
                maxAmmo: 28,
                reloading: false,
                reloadTimer: 0,
                respawnTimer: 0,
                telegraphTimer: 0,
                dashTimer: 0,
                hitFlashTimer: 0,
              }),
              ...p,
              isBot: false,
              // Keep current visual coordinates so 60Hz lerp glides smoothly unless teleport/respawn
              x: isTeleport ? (p.x ?? 0) : existing.x,
              y: isTeleport ? (p.y ?? 0) : existing.y,
              z: isTeleport ? (p.z ?? 0) : existing.z,
              yaw: isTeleport ? (p.yaw ?? 0) : existing.yaw,
            };

            peerNetTargets.set(p.id, {
              x: p.x ?? 0,
              y: p.y ?? 0,
              z: p.z ?? 0,
              yaw: p.yaw ?? 0,
              speed: isTeleport ? 0 : moveDist * 15,
            });
            opponents.set(p.id, updated);
            syncOpponentMesh(updated);
            if (msg.type === 'player:joined') {
              killFeedText = `${updated.name} JOINED ARENA`;
            }
          } else if (p && p.id === localId && msg.type === 'player:respawned') {
            localPlayer.hp = p.hp;
            localPlayer.maxHp = p.maxHp;
            localPlayer.shield = 0;
            localPlayer.burnTimer = 0;
            localPlayer.burnDps = 0;
            localPlayer.alive = true;
            localPlayer.respawnTimer = 0;
            localPlayer.x = p.x;
            localPlayer.y = 0;
            localPlayer.z = p.z;
            killFeedText = 'RESPAWNED · BACK IN COMBAT';
          }
        } else if (msg.type === 'player:left') {
          const pid = msg.playerId;
          const gone = opponents.get(pid);
          if (gone) {
            killFeedText = `${gone.name} LEFT ROOM`;
          }
          opponents.delete(pid);
          peerNetTargets.delete(pid);
          const meshEntry = opponentMeshes.get(pid);
          if (meshEntry) {
            scene.remove(meshEntry.group);
            opponentMeshes.delete(pid);
          }
        } else if (msg.type === 'combat:fired') {
          if (msg.origin && msg.dir) {
            const wId = (msg.weaponId as WeaponId) || 'carbine';
            const range = wId === 'flamethrower' ? 14 : 24;
            _vec3A.set(msg.origin.x, msg.origin.y, msg.origin.z);
            _vec3B.set(
              msg.origin.x + msg.dir.x * range,
              msg.origin.y + (msg.dir.y || 0) * range,
              msg.origin.z + msg.dir.z * range
            );
            const skin = SKINS[(msg.skinId as SkinId) || 'obsidian_gold'] || SKINS.obsidian_gold;
            spawnTracer(_vec3A, _vec3B, wId === 'flamethrower' ? 0xf97316 : skin.emissiveHex);
            if (wId === 'flamethrower') {
              spawnParticles(_vec3B.x, Math.max(0.4, _vec3B.y), _vec3B.z, 4, 0xf97316, 4, 1.2);
            }
            soundFX.playShot(wId);
          }
        } else if (msg.type === 'combat:ultimateTriggered') {
          const cid = (msg.characterId as CharacterId) || 'vanguard';
          const cSpec = CHARACTERS[cid] || CHARACTERS.vanguard;
          shockwaveMesh.position.set(Number(msg.x) || 0, 0.12, Number(msg.z) || 0);
          shockwaveMesh.scale.set(1, 1, 1);
          (shockwaveMesh.material as THREE.MeshBasicMaterial).color.setHex(cSpec.primaryColor);
          shockwaveMesh.visible = true;
          shockwaveTimer = 0.65;
          soundFX.playUltimate(cid);
        } else if (msg.type === 'player:damaged') {
          if (msg.targetId === localId) {
            const wasAlive = localPlayer.alive;
            localPlayer.hp = msg.hp;
            localPlayer.shield = msg.shield;
            localPlayer.alive = msg.alive;
            if (typeof msg.burnDps === 'number' && typeof msg.burnDuration === 'number' && msg.burnDps > 0) {
              localPlayer.burnDps = msg.burnDps;
              localPlayer.burnTimer = Math.max(localPlayer.burnTimer ?? 0, msg.burnDuration);
            } else if (!msg.alive) {
              localPlayer.burnTimer = 0;
              localPlayer.burnDps = 0;
            }
            cameraShakeTrauma = Math.min(1, cameraShakeTrauma + 0.45);
            if (wasAlive && !msg.alive) {
              localPlayer.deaths += 1;
              localPlayer.respawnTimer = 2.9;
              recordReplayEvent('player_down', localPlayer.x, localPlayer.z);
              killFeedText = msg.attackerName
                ? `ELIMINATED BY ${msg.attackerName} · RESPAWNING IN 2.5S`
                : 'OPERATIVE DOWN · RESPAWNING IN 2.5S';
            }
          } else {
            const op = opponents.get(msg.targetId);
            if (op) {
              const wasAlive = op.alive;
              op.hp = msg.hp;
              op.shield = msg.shield;
              op.alive = msg.alive;
              if (typeof msg.burnDps === 'number' && typeof msg.burnDuration === 'number' && msg.burnDps > 0) {
                op.burnDps = msg.burnDps;
                op.burnTimer = msg.burnDuration;
              } else if (!msg.alive) {
                op.burnTimer = 0;
                op.burnDps = 0;
              }
              if (wasAlive && !msg.alive && msg.attackerId === localId) {
                recordReplayEvent('elim', op.x, op.z, { label: op.name });
                killFeedText = `ELIMINATED ${op.name} (+150 PTS)`;
                soundFX.playHit(true);
              }
              syncOpponentMesh(op);
            }
          }
          if (msg.attackerId === localId) {
            if (typeof msg.attackerScore === 'number') localPlayer.score = msg.attackerScore;
            if (typeof msg.attackerElims === 'number') localPlayer.eliminations = msg.attackerElims;
          }
        } else if (msg.type === 'cover:updated') {
          const cov = coversState.find((c) => c.id === msg.coverId);
          if (cov) {
            cov.hp = msg.hp;
            cov.destroyed = msg.destroyed;
            if (msg.shatteredNow) {
              soundFX.playCoverShatter();
              spawnParticles(cov.x, 1.0, cov.z, 22, 0xf59e0b, 8, 1.3);
              recordReplayEvent('cover_break', cov.x, cov.z, { coverId: cov.id });
            }
          }
        }
      } catch {
        // ignore
      }
    }

    function connectWebSocket(forceReset = false, overrideHost?: string, overrideRoom?: string) {
      if (disposed) return;
      if (propsRef.current.playMode !== 'multiplayer' && overrideHost === undefined) return;
      clearReconnectTimer();

      if (activeP2PBridge && activeP2PBridge.readyState === 1 && !forceReset) {
        return;
      }
      if (activeP2PBridge) {
        try {
          activeP2PBridge.close();
        } catch {}
        activeP2PBridge = null;
      }

      const hostInput = overrideHost !== undefined ? overrideHost : propsRef.current.lanServerUrl;
      const targetRoom = (overrideRoom !== undefined ? overrideRoom : propsRef.current.roomCode) || 'LAN-ALPHA';
      const target = resolveLanTarget(hostInput);

      if (target.needsExplicitHost || !target.wsUrl) {
        if (ws) {
          try { ws.close(); } catch {}
          ws = null;
        }
        wsConnected = false;
        activeWsUrl = '';
        activeRoomJoined = '';
        lanStatus = 'needs-host';
        lanError = 'Enter LAN Host IP (e.g. 192.168.1.10:3000) or pair via Direct P2P';
        clearRemotePeers();
        return;
      }

      if (target.mixedContentBlocked) {
        if (ws) {
          try { ws.close(); } catch {}
          ws = null;
        }
        wsConnected = false;
        activeWsUrl = '';
        activeRoomJoined = '';
        lanStatus = 'offline';
        lanError = `HTTPS blocks ws://${target.displayHost} — open http://${target.displayHost} or use APK / Direct P2P`;
        clearRemotePeers();
        return;
      }

      if (!forceReset && ws && activeWsUrl === target.wsUrl && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        return;
      }

      if (ws) {
        const oldWs = ws;
        ws = null;
        oldWs.onopen = null;
        oldWs.onmessage = null;
        oldWs.onerror = null;
        oldWs.onclose = null;
        try { oldWs.close(); } catch {}
      }

      wsConnected = false;
      activeRoomJoined = '';
      activeWsUrl = target.wsUrl;
      lanStatus = 'connecting';
      lanError = '';

      try {
        const socket = new WebSocket(target.wsUrl);
        ws = socket;

        socket.onopen = () => {
          if (ws !== socket || disposed) return;
          wsConnected = true;
          reconnectAttempt = 0;
          lanStatus = 'connected';
          lanError = '';
          joinRoomOverWs(targetRoom);
        };

        socket.onmessage = (ev) => {
          if (ws !== socket || disposed) return;
          handleMultiplayerMessage(String(ev.data));
        };

        socket.onerror = () => {
          if (ws !== socket || disposed) return;
          lanError = `Unable to connect to ${target.displayHost}`;
        };

        socket.onclose = () => {
          if (ws !== socket) return;
          wsConnected = false;
          activeRoomJoined = '';
          lanStatus = 'offline';
          if (!lanError) {
            lanError = `Disconnected from ${target.displayHost} — retrying...`;
          }
          scheduleReconnect();
        };
      } catch {
        wsConnected = false;
        lanStatus = 'offline';
        lanError = `Invalid LAN server URL: ${target.displayHost}`;
      }
    }

    function attachDirectP2PBridge(bridge: DirectP2PBridge) {
      disconnectMultiplayer();
      activeP2PBridge = bridge;
      ws = bridge;
      activeWsUrl = 'p2p://direct';
      wsConnected = bridge.readyState === 1;
      lanStatus = bridge.readyState === 1 ? 'connected' : 'connecting';
      lanError = '';

      bridge.onopen = () => {
        if (activeP2PBridge !== bridge || disposed) return;
        wsConnected = true;
        lanStatus = 'connected';
        lanError = '';
        joinRoomOverWs(propsRef.current.roomCode);
      };
      bridge.onmessage = (ev) => {
        if (activeP2PBridge !== bridge || disposed) return;
        handleMultiplayerMessage(ev.data);
      };
      bridge.onerror = () => {
        if (activeP2PBridge !== bridge || disposed) return;
        lanError = 'Direct P2P connection error';
      };
      bridge.onclose = () => {
        if (activeP2PBridge !== bridge) return;
        wsConnected = false;
        lanStatus = 'offline';
        lanError = 'Direct P2P link closed';
      };

      if (bridge.readyState === 1) {
        joinRoomOverWs(propsRef.current.roomCode);
      }
    }

    function joinRoomOverWs(room: string) {
      if (!ws || ws.readyState !== 1) return;
      const normalized = (room || 'LAN-ALPHA').trim().toUpperCase();
      activeRoomJoined = normalized;
      ws.send(
        JSON.stringify({
          type: 'room:join',
          roomId: normalized,
          playerId: localId,
          name: propsRef.current.playerName || 'OPERATIVE',
          maxHp: propsRef.current.maxHpSetting,
          characterId: propsRef.current.characterId,
          weaponId: propsRef.current.weaponId,
          skinId: propsRef.current.skinId,
        })
      );
    }

    if (propsRef.current.playMode === 'multiplayer') {
      connectWebSocket();
    }

    // Input State
    const keysPressed = new Set<string>();
    const justPressed = new Set<string>();
    let mouseDown = false;
    let touchFireHeld = false;
    let touchMoveX = 0;
    let touchMoveZ = 0;
    let touchLookX = 0;
    let touchLookY = 0;
    let touchElevate = 0;
    let playerPitch = 0;
    let playerVelY = 0;
    let fireCooldown = 0;
    let recoilOffset = 0;
    let cameraShakeTrauma = 0;
    let hitstopTimer = 0;
    let coverDestroyedCount = 0;
    let bestScore = 0;
    let matchStartTime = performance.now();
    let matchElapsedSec = 0;
    let killFeedText = 'ARENA LINK ESTABLISHED · READY FOR ENGAGEMENT';

    // Match Telemetry Replay Recorder (10Hz positions + discrete action events)
    const snapshotInitialCovers = (): ReplayCoverSnapshot[] =>
      coversState.map((c) => ({
        id: c.id,
        type: c.type,
        x: Number(c.x.toFixed(2)),
        z: Number(c.z.toFixed(2)),
        width: c.width,
        depth: c.depth,
      }));

    let replayInitialCovers: ReplayCoverSnapshot[] = snapshotInitialCovers();
    let replayFrames: ReplayFrame[] = [];
    let replayEvents: ReplayActionEvent[] = [];
    let lastReplaySampleSec = -1;

    function recordReplayFrame(force = false) {
      if (!force && matchElapsedSec - lastReplaySampleSec < 0.1) return;
      if (replayFrames.length >= 2400 && !force) return;
      lastReplaySampleSec = matchElapsedSec;
      const oppSamples = Array.from(opponents.values()).map((op) => ({
        id: op.id,
        name: op.name,
        x: Number(op.x.toFixed(2)),
        z: Number(op.z.toFixed(2)),
        yaw: Number(op.yaw.toFixed(2)),
        alive: op.alive,
        isBot: op.isBot,
        burning: (op.burnTimer ?? 0) > 0 && op.alive,
        characterId: op.characterId,
      }));
      replayFrames.push({
        t: Number(matchElapsedSec.toFixed(2)),
        player: {
          x: Number(localPlayer.x.toFixed(2)),
          z: Number(localPlayer.z.toFixed(2)),
          yaw: Number(localPlayer.yaw.toFixed(2)),
          hp: Math.round(localPlayer.hp),
          maxHp: localPlayer.maxHp,
          alive: localPlayer.alive,
          ultActive: localPlayer.ultimateActiveTimer > 0,
          burning: (localPlayer.burnTimer ?? 0) > 0 && localPlayer.alive,
        },
        opponents: oppSamples,
      });
    }

    function recordReplayEvent(
      kind: ReplayEventKind,
      x: number,
      z: number,
      opts?: { tx?: number; tz?: number; coverId?: string; label?: string }
    ) {
      if (replayEvents.length >= 1200) return;
      replayEvents.push({
        t: Number(matchElapsedSec.toFixed(2)),
        kind,
        x: Number(x.toFixed(2)),
        z: Number(z.toFixed(2)),
        tx: opts?.tx !== undefined ? Number(opts.tx.toFixed(2)) : undefined,
        tz: opts?.tz !== undefined ? Number(opts.tz.toFixed(2)) : undefined,
        coverId: opts?.coverId,
        label: opts?.label,
      });
    }

    function buildReplayData(): MatchReplayData {
      recordReplayFrame(true);
      const durationSec = Math.max(
        0.1,
        Number(
          Math.max(
            matchElapsedSec,
            replayFrames[replayFrames.length - 1]?.t ?? 0
          ).toFixed(2)
        )
      );
      const data: MatchReplayData = {
        durationSec,
        arenaHalfSize: ARENA_HALF_SIZE,
        initialCovers: replayInitialCovers,
        frames: replayFrames.slice(),
        events: replayEvents.slice(),
      };
      saveLastReplay(data);
      return data;
    }

    function resetMatchState() {
      const cfg = propsRef.current;
      localPlayer.characterId = cfg.characterId;
      localPlayer.weaponId = cfg.weaponId;
      localPlayer.skinId = cfg.skinId;
      localPlayer.maxHp = cfg.maxHpSetting;
      localPlayer.hp = cfg.maxHpSetting;
      localPlayer.shield = 0;
      const preset = STAMINA_PRESETS[cfg.staminaPreset];
      localPlayer.maxStamina = preset.maxStamina;
      localPlayer.stamina = preset.maxStamina;
      localPlayer.exhausted = false;
      localPlayer.ammo = WEAPONS[cfg.weaponId].magSize;
      localPlayer.maxAmmo = WEAPONS[cfg.weaponId].magSize;
      localPlayer.reloading = false;
      localPlayer.reloadTimer = 0;
      localPlayer.ultimateCharge = 100;
      localPlayer.ultimateActiveTimer = 0;
      localPlayer.score = 0;
      localPlayer.eliminations = 0;
      localPlayer.deaths = 0;
      localPlayer.alive = true;
      localPlayer.burnTimer = 0;
      localPlayer.burnDps = 0;
      localPlayer.x = 0;
      localPlayer.y = 0;
      localPlayer.z = 17;
      localPlayer.yaw = 0;
      playerPitch = 0;
      playerVelY = 0;
      touchMoveX = 0;
      touchMoveZ = 0;
      touchLookX = 0;
      touchLookY = 0;
      touchElevate = 0;
      touchFireHeld = false;
      coverDestroyedCount = 0;
      matchStartTime = performance.now();
      matchElapsedSec = 0;
      killFeedText = 'SECTOR CALIBRATED · ALL TARGETS LIVE';

      coversState = createInitialArenaCover();
      rebuildCoverMeshes();
      if (cfg.playMode === 'practice') {
        disconnectMultiplayer();
        spawnPracticeBots(cfg.botCount);
      } else {
        clearPracticeBots();
        applyServerSpawnNextInit = true;
        if (ws && wsConnected) {
          joinRoomOverWs(cfg.roomCode);
        } else if (!activeP2PBridge) {
          connectWebSocket(true);
        }
      }

      replayInitialCovers = snapshotInitialCovers();
      replayFrames = [];
      replayEvents = [];
      lastReplaySampleSec = -1;
      recordReplayFrame(true);
    }

    function executeReload() {
      if (localPlayer.reloading || !localPlayer.alive) return;
      const wSpec = WEAPONS[localPlayer.weaponId];
      if (localPlayer.ammo >= wSpec.magSize) return;
      localPlayer.reloading = true;
      localPlayer.reloadTimer = wSpec.reloadTime;
      killFeedText = `RELOADING ${wSpec.name.toUpperCase()}...`;
    }

    function executeUltimate() {
      if (!localPlayer.alive) return;
      if (localPlayer.ultimateCharge < 100 && localPlayer.ultimateActiveTimer <= 0) {
        // Allow tactical overdrive activation if >= 100%
        return;
      }
      const charSpec = CHARACTERS[localPlayer.characterId];
      localPlayer.ultimateCharge = 0;
      localPlayer.ultimateActiveTimer = charSpec.ultimateDuration;
      soundFX.playUltimate(localPlayer.characterId);
      cameraShakeTrauma = Math.min(1, cameraShakeTrauma + 0.55);
      hitstopTimer = 0.045;

      shockwaveMesh.position.set(localPlayer.x, 0.12, localPlayer.z);
      shockwaveMesh.scale.set(1, 1, 1);
      (shockwaveMesh.material as THREE.MeshBasicMaterial).color.setHex(charSpec.primaryColor);
      shockwaveMesh.visible = true;
      shockwaveTimer = 0.65;
      recordReplayEvent('ultimate', localPlayer.x, localPlayer.z, { label: charSpec.ultimateName });

      if (localPlayer.characterId === 'vanguard') {
        // EMP Nova Pulse: +60 Overshield + 90 DMG in 14m radius + shatters weakened cover
        localPlayer.shield = Math.min(100, localPlayer.shield + 60);
        killFeedText = 'ULTIMATE: EMP NOVA PULSE (+60 OVERSHIELD)';
        for (const op of opponents.values()) {
          if (!op.alive) continue;
          const dist = Math.hypot(op.x - localPlayer.x, op.z - localPlayer.z);
          if (dist <= 15) {
            const dmgRes = applyCombatDamage(op, 95);
            op.hp = dmgRes.hp;
            op.shield = dmgRes.shield;
            op.alive = dmgRes.alive;
            spawnParticles(op.x, 1.2, op.z, 18, 0xf59e0b, 8, 1.2);
            if (dmgRes.defeatedNow) {
              op.burnTimer = 0;
              op.burnDps = 0;
              localPlayer.eliminations += 1;
              localPlayer.score += 150;
              op.respawnTimer = 2.8;
              soundFX.playHit(true);
              recordReplayEvent('elim', op.x, op.z, { label: op.name });
            }
          }
        }
      } else if (localPlayer.characterId === 'phantom') {
        // Chrono Overdrive: Refills Stamina & Ammo + hyper fire rate
        localPlayer.stamina = localPlayer.maxStamina;
        localPlayer.exhausted = false;
        localPlayer.ammo = localPlayer.maxAmmo;
        localPlayer.reloading = false;
        killFeedText = 'ULTIMATE: CHRONO OVERDRIVE ACTIVE (6.0S)';
      } else {
        // Bastion Valkyrie Barrage: Explosive plasma strike on all visible enemies & cover
        killFeedText = 'ULTIMATE: VALKYRIE MORTAR BARRAGE LAUNCHED';
        for (const op of opponents.values()) {
          if (!op.alive) continue;
          const dmgRes = applyCombatDamage(op, 110);
          op.hp = dmgRes.hp;
          op.shield = dmgRes.shield;
          op.alive = dmgRes.alive;
          spawnParticles(op.x, 1.4, op.z, 24, 0xef4444, 10, 1.4);
          if (dmgRes.defeatedNow) {
            op.burnTimer = 0;
            op.burnDps = 0;
            localPlayer.eliminations += 1;
            localPlayer.score += 150;
            op.respawnTimer = 2.8;
            soundFX.playHit(true);
            recordReplayEvent('elim', op.x, op.z, { label: op.name });
          }
        }
        // Also fracture nearest 3 covers
        for (const cov of coversState.slice(0, 3)) {
          if (!cov.destroyed) {
            cov.hp = 0;
            cov.destroyed = true;
            cov.respawnTimer = 12;
            coverDestroyedCount += 1;
            spawnParticles(cov.x, 1.0, cov.z, 20, 0xef4444, 9, 1.3);
            recordReplayEvent('cover_break', cov.x, cov.z, { coverId: cov.id });
          }
        }
      }

      if (ws && wsConnected) {
        ws.send(
          JSON.stringify({
            type: 'combat:ultimate',
            characterId: localPlayer.characterId,
            x: localPlayer.x,
            z: localPlayer.z,
          })
        );
      }
    }

    function executeFire() {
      if (!localPlayer.alive || localPlayer.reloading || fireCooldown > 0) return;
      const wSpec = WEAPONS[localPlayer.weaponId];
      const charSpec = CHARACTERS[localPlayer.characterId];
      const skinSpec = SKINS[localPlayer.skinId];

      if (localPlayer.ammo <= 0) {
        executeReload();
        return;
      }

      const isFlamethrower = localPlayer.weaponId === 'flamethrower';
      const isPhantomUlt = localPlayer.characterId === 'phantom' && localPlayer.ultimateActiveTimer > 0;
      localPlayer.ammo = Math.max(0, localPlayer.ammo - 1);
      fireCooldown = 1 / (wSpec.fireRate * (isPhantomUlt ? 1.65 : 1.0));
      recoilOffset = Math.min(
        0.22,
        recoilOffset + (isFlamethrower ? 0.028 : localPlayer.weaponId === 'carbine' ? 0.06 : 0.14)
      );

      soundFX.playShot(localPlayer.weaponId);

      // 3D Raycast following yaw + pitch and vertical elevation (with generous magnetic aim-assist cone!)
      const cosPitchBase = Math.cos(playerPitch);
      const forwardX = -Math.sin(localPlayer.yaw) * cosPitchBase;
      const forwardY = Math.sin(playerPitch);
      const forwardZ = -Math.cos(localPlayer.yaw) * cosPitchBase;
      const muzzleY = Math.max(0.4, 1.32 + localPlayer.y);
      const muzzlePos = new THREE.Vector3(
        localPlayer.x + forwardX * 0.7,
        muzzleY,
        localPlayer.z + forwardZ * 0.7
      );

      let recordedPrimaryShot = false;

      for (let p = 0; p < wSpec.pellets; p++) {
        const spreadAngle = (Math.random() - 0.5) * wSpec.spreadRad;
        const spreadPitch = (Math.random() - 0.5) * wSpec.spreadRad * 0.6;
        const shotYaw = localPlayer.yaw + spreadAngle;
        const shotPitch = playerPitch + spreadPitch;
        const cosP = Math.cos(shotPitch);
        const dirX = -Math.sin(shotYaw) * cosP;
        const dirY = Math.sin(shotPitch);
        const dirZ = -Math.cos(shotYaw) * cosP;

        let closestDist = wSpec.range;
        let hitCover: DestructibleCover | null = null;
        let hitOpponent: CombatantState | null = null;

        // Check Destructible Cover intersections along 3D ray (allows shooting over cover when boosted up!)
        for (const cov of coversState) {
          if (cov.destroyed) continue;
          const toCovX = cov.x - localPlayer.x;
          const toCovY = cov.height * 0.5 - muzzleY;
          const toCovZ = cov.z - localPlayer.z;
          const proj = toCovX * dirX + toCovY * dirY + toCovZ * dirZ;
          if (proj > 0.5 && proj < closestDist) {
            const hitX = localPlayer.x + dirX * proj;
            const hitY = muzzleY + dirY * proj;
            const hitZ = localPlayer.z + dirZ * proj;
            const horizDist = Math.hypot(hitX - cov.x, hitZ - cov.z);
            const hitRadius = Math.max(cov.width, cov.depth) * 0.52;
            if (horizDist <= hitRadius && hitY >= -0.15 && hitY <= cov.height + 0.35) {
              closestDist = proj;
              hitCover = cov;
              hitOpponent = null;
            }
          }
        }

        // Check Opponent intersections along 3D ray (generous 1.05m horizontal & 1.25m vertical hitbox)
        const opHitRadius = isFlamethrower ? 1.32 : 1.08;
        for (const op of opponents.values()) {
          if (!op.alive) continue;
          if (propsRef.current.playMode === 'multiplayer' && op.isBot) continue;
          const targetY = op.y + 1.15;
          const toOpX = op.x - localPlayer.x;
          const toOpY = targetY - muzzleY;
          const toOpZ = op.z - localPlayer.z;
          const proj = toOpX * dirX + toOpY * dirY + toOpZ * dirZ;
          if (proj > 0.4 && proj < closestDist) {
            const hitX = localPlayer.x + dirX * proj;
            const hitY = muzzleY + dirY * proj;
            const hitZ = localPlayer.z + dirZ * proj;
            const horizDist = Math.hypot(hitX - op.x, hitZ - op.z);
            const vertDist = Math.abs(hitY - targetY);
            if (horizDist <= opHitRadius && vertDist <= 1.25) {
              closestDist = proj;
              hitOpponent = op;
              hitCover = null;
            }
          }
        }

        const endPos = new THREE.Vector3(
          localPlayer.x + dirX * closestDist,
          Math.max(0.05, muzzleY + dirY * closestDist),
          localPlayer.z + dirZ * closestDist
        );

        if (isFlamethrower) {
          // Billowing fiery cone particles along the flamethrower jet
          spawnTracer(muzzlePos, endPos, p === 0 ? 0xf97316 : 0xfacc15);
          const steps = 3;
          for (let s = 1; s <= steps; s++) {
            const frac = (s / (steps + 0.4)) * (0.7 + Math.random() * 0.35);
            const fx = muzzlePos.x + (endPos.x - muzzlePos.x) * frac + (Math.random() - 0.5) * 0.45 * frac;
            const fy = Math.max(0.15, muzzlePos.y + (endPos.y - muzzlePos.y) * frac + (Math.random() - 0.35) * 0.3);
            const fz = muzzlePos.z + (endPos.z - muzzlePos.z) * frac + (Math.random() - 0.5) * 0.45 * frac;
            const flameColor = s === 1 ? 0xfef08a : s === 2 ? 0xf97316 : 0xef4444;
            spawnParticles(fx, fy, fz, 2, flameColor, 3.2, 1.35 + frac * 0.65);
          }
        } else {
          spawnTracer(muzzlePos, endPos, skinSpec.emissiveHex);
        }

        if (!recordedPrimaryShot) {
          recordedPrimaryShot = true;
          recordReplayEvent(isFlamethrower ? 'flame' : 'fire', localPlayer.x, localPlayer.z, {
            tx: endPos.x,
            tz: endPos.z,
          });
        }

        if (hitOpponent) {
          const isRemoteHuman = !hitOpponent.isBot;
          const dmgRes = applyCombatDamage(hitOpponent, wSpec.damage);
          hitOpponent.hp = dmgRes.hp;
          hitOpponent.shield = dmgRes.shield;
          hitOpponent.alive = dmgRes.alive;
          hitOpponent.hitFlashTimer = 0.08;

          // Ignite burning DoT effect when hitting with Flamethrower
          if (wSpec.burnDps && wSpec.burnDuration && hitOpponent.alive) {
            const wasBurning = (hitOpponent.burnTimer ?? 0) > 0;
            hitOpponent.burnTimer = wSpec.burnDuration;
            hitOpponent.burnDps = wSpec.burnDps;
            if (!wasBurning) {
              recordReplayEvent('burn_ignite', hitOpponent.x, hitOpponent.z, {
                label: hitOpponent.name,
              });
              killFeedText = `IGNITED ${hitOpponent.name} · BURNING (${wSpec.burnDps} DPS)`;
            }
          }

          localPlayer.score += isFlamethrower ? 12 : 25;
          localPlayer.ultimateCharge = Math.min(100, localPlayer.ultimateCharge + (isFlamethrower ? 4 : 9));
          spawnParticles(
            endPos.x,
            1.3,
            endPos.z,
            isFlamethrower ? 10 : 8,
            isFlamethrower ? 0xf97316 : skinSpec.emissiveHex,
            6,
            isFlamethrower ? 1.25 : 0.9
          );

          if (dmgRes.defeatedNow && !isRemoteHuman) {
            hitOpponent.burnTimer = 0;
            hitOpponent.burnDps = 0;
            localPlayer.eliminations += 1;
            localPlayer.score += 125;
            localPlayer.ultimateCharge = Math.min(100, localPlayer.ultimateCharge + 24);
            hitOpponent.respawnTimer = 2.6;
            hitstopTimer = 0.04;
            cameraShakeTrauma = Math.min(1, cameraShakeTrauma + 0.32);
            killFeedText = `ELIMINATED ${hitOpponent.name} (+150 PTS)`;
            soundFX.playHit(true);
            spawnParticles(hitOpponent.x, 1.2, hitOpponent.z, 22, 0xef4444, 9, 1.3);
            recordReplayEvent('elim', hitOpponent.x, hitOpponent.z, { label: hitOpponent.name });
          } else {
            soundFX.playHit(dmgRes.defeatedNow);
          }

          if (ws && wsConnected && isRemoteHuman) {
            ws.send(
              JSON.stringify({
                type: 'combat:hitPlayer',
                targetId: hitOpponent.id,
                damage: wSpec.damage,
                burnDps: wSpec.burnDps,
                burnDuration: wSpec.burnDuration,
              })
            );
          }
        } else if (hitCover) {
          const covRes = applyCoverDamage(hitCover, wSpec, charSpec);
          hitCover.hp = covRes.hp;
          hitCover.destroyed = covRes.destroyed;
          spawnParticles(endPos.x, 1.1, endPos.z, 6, isFlamethrower ? 0xf97316 : 0x94a3b8, 5, 0.8);

          if (covRes.shatteredNow) {
            hitCover.respawnTimer = 14.0;
            coverDestroyedCount += 1;
            localPlayer.score += 40;
            localPlayer.ultimateCharge = Math.min(100, localPlayer.ultimateCharge + 14);
            hitstopTimer = 0.035;
            cameraShakeTrauma = Math.min(1, cameraShakeTrauma + 0.28);
            soundFX.playCoverShatter();
            spawnParticles(hitCover.x, 1.0, hitCover.z, 24, 0xf59e0b, 8.5, 1.35);
            recordReplayEvent('cover_break', hitCover.x, hitCover.z, { coverId: hitCover.id });

            if (covRes.grantsPickup) {
              localPlayer.hp = Math.min(localPlayer.maxHp, localPlayer.hp + 35);
              localPlayer.ultimateCharge = Math.min(100, localPlayer.ultimateCharge + 25);
              killFeedText = 'SUPPLY CRATE SHATTERED · +35 HP & +25% ULTIMATE CHARGE';
            } else if (covRes.triggersExplosion) {
              killFeedText = 'ION REACTOR PILLAR DETONATED · 45 SPLASH DMG';
              for (const op of opponents.values()) {
                if (op.alive && Math.hypot(op.x - hitCover.x, op.z - hitCover.z) <= 5.5) {
                  const splash = applyCombatDamage(op, 45);
                  op.hp = splash.hp;
                  op.alive = splash.alive;
                  if (splash.defeatedNow) {
                    op.burnTimer = 0;
                    op.burnDps = 0;
                    localPlayer.eliminations += 1;
                    localPlayer.score += 150;
                    op.respawnTimer = 2.6;
                    recordReplayEvent('elim', op.x, op.z, { label: op.name });
                  }
                }
              }
            } else {
              killFeedText = 'BALLISTIC COVER DESTROYED (+40 PTS)';
            }
          }

          if (ws && wsConnected) {
            ws.send(
              JSON.stringify({
                type: 'cover:damage',
                coverId: hitCover.id,
                weaponId: localPlayer.weaponId,
                characterId: localPlayer.characterId,
              })
            );
          }
        }
      }

      if (ws && wsConnected) {
        ws.send(
          JSON.stringify({
            type: 'combat:fire',
            origin: { x: muzzlePos.x, y: muzzlePos.y, z: muzzlePos.z },
            dir: { x: forwardX, y: forwardY, z: forwardZ },
            weaponId: localPlayer.weaponId,
            skinId: localPlayer.skinId,
          })
        );
      }

      if (localPlayer.ammo === 0) {
        executeReload();
      }
    }

    // Wire imperative controlsRef for HUD buttons & dual-joystick touch controls
    controlsRef.current = {
      triggerFire: () => executeFire(),
      setFireHeld: (held: boolean) => {
        touchFireHeld = held;
      },
      triggerUltimate: () => executeUltimate(),
      triggerDash: () => {
        justPressed.add('Space');
      },
      triggerReload: () => executeReload(),
      switchWeapon: (w: WeaponId) => {
        localPlayer.weaponId = w;
        localPlayer.ammo = WEAPONS[w].magSize;
        localPlayer.maxAmmo = WEAPONS[w].magSize;
        localPlayer.reloading = false;
        propsRef.current.onWeaponChange(w);
      },
      setTouchMove: (dx: number, dz: number) => {
        touchMoveX = dx;
        touchMoveZ = dz;
      },
      setTouchLook: (dx: number, dy: number) => {
        touchLookX = dx;
        touchLookY = dy;
      },
      setTouchElevate: (dir: number) => {
        touchElevate = dir;
      },
      addLookYaw: (deltaYaw: number) => {
        localPlayer.yaw -= deltaYaw;
      },
      addLookDelta: (dxPx: number, dyPx: number) => {
        const lookSens = propsRef.current.lookSensitivity || 1;
        const sensitivity = 0.0062 * lookSens;
        localPlayer.yaw -= dxPx * sensitivity;
        playerPitch = THREE.MathUtils.clamp(
          playerPitch - dyPx * sensitivity * 0.85,
          -1.05,
          1.05
        );
      },
      finishMatchWithReplay: () => {
        const cfg = propsRef.current;
        bestScore = Math.max(bestScore, localPlayer.score);
        const clearTimeSec = Math.max(1, Math.round(matchElapsedSec));
        cfg.onGameOver({
          victory: localPlayer.eliminations >= 10,
          score: localPlayer.score,
          bestScore,
          eliminations: localPlayer.eliminations,
          coverDestroyed: coverDestroyedCount,
          clearTimeSec,
          mode: cfg.playMode,
          replay: buildReplayData(),
        });
      },
      reconnectLan: (overrideHost?: string, overrideRoom?: string) => {
        reconnectAttempt = 0;
        connectWebSocket(true, overrideHost, overrideRoom);
      },
      attachDirectP2P: (bridge: DirectP2PBridge) => {
        attachDirectP2PBridge(bridge);
      },
      disconnectDirectP2P: () => {
        if (activeP2PBridge) {
          disconnectMultiplayer();
          if (propsRef.current.playMode === 'multiplayer') {
            connectWebSocket(true);
          }
        }
      },
      resetMatch: () => resetMatchState(),
    };

    // Event Listeners
    const onKeyDown = (e: KeyboardEvent) => {
      if (!keysPressed.has(e.code)) {
        justPressed.add(e.code);
      }
      keysPressed.add(e.code);

      if (propsRef.current.gameState === 'playing') {
        if (e.code === 'Digit1') controlsRef.current?.switchWeapon('carbine');
        if (e.code === 'Digit2') controlsRef.current?.switchWeapon('scattergun');
        if (e.code === 'Digit3') controlsRef.current?.switchWeapon('railgun');
        if (e.code === 'Digit4') controlsRef.current?.switchWeapon('flamethrower');
        if (e.code === 'KeyR') executeReload();
        if (e.code === 'KeyQ' || e.code === 'KeyE') executeUltimate();
        if (e.code === 'KeyF') executeFire();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressed.delete(e.code);
    };

    const onBlur = () => {
      keysPressed.clear();
      justPressed.clear();
      mouseDown = false;
      touchFireHeld = false;
      touchMoveX = 0;
      touchMoveZ = 0;
      touchLookX = 0;
      touchLookY = 0;
      touchElevate = 0;
    };

    let canvasLookPointerId: number | null = null;
    let lastPointerX: number | null = null;
    let lastPointerY: number | null = null;

    const onPointerDown = (e: PointerEvent) => {
      if (propsRef.current.gameState !== 'playing') return;
      if (e.pointerType === 'touch') {
        // Touch-drag anywhere on open 3D canvas rotates yaw + pitch smoothly without misfiring
        if (canvasLookPointerId === null) {
          canvasLookPointerId = e.pointerId;
          lastPointerX = e.clientX;
          lastPointerY = e.clientY;
        }
        return;
      }
      if (e.button === 0) {
        mouseDown = true;
        canvasLookPointerId = e.pointerId;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        executeFire();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (propsRef.current.gameState !== 'playing') return;
      const lookSens = propsRef.current.lookSensitivity || 1;
      if (document.pointerLockElement === renderer.domElement) {
        localPlayer.yaw -= e.movementX * 0.0032 * lookSens;
        playerPitch = THREE.MathUtils.clamp(playerPitch - e.movementY * 0.0028 * lookSens, -1.05, 1.05);
        return;
      }
      if (canvasLookPointerId !== null && e.pointerId === canvasLookPointerId && lastPointerX !== null && lastPointerY !== null) {
        const dx = e.clientX - lastPointerX;
        const dy = e.clientY - lastPointerY;
        const sensitivity = (e.pointerType === 'touch' ? 0.0062 : 0.005) * lookSens;
        localPlayer.yaw -= dx * sensitivity;
        playerPitch = THREE.MathUtils.clamp(playerPitch - dy * sensitivity * 0.85, -1.05, 1.05);
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') {
        mouseDown = false;
      }
      if (canvasLookPointerId === e.pointerId) {
        canvasLookPointerId = null;
        lastPointerX = null;
        lastPointerY = null;
      }
    };

    const onResize = () => {
      const w = mount.clientWidth || window.innerWidth;
      const h = mount.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onResize);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Main Clamped Simulation & Render Loop (with Software-WebGL afterDraw pacing)
    let frameId = 0;
    let lastTime = performance.now();
    let elapsedTotal = 0;
    let lastTelemetryPush = 0;
    let prevBotCount = propsRef.current.botCount;
    let prevMaxHp = propsRef.current.maxHpSetting;
    let prevPlayMode = propsRef.current.playMode;
    let prevLanServerUrl = propsRef.current.lanServerUrl;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      const now = performance.now();
      const rawDt = (now - lastTime) * 0.001;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      elapsedTotal += dt;

      const cfg = propsRef.current;

      // Reconnect if custom LAN server URL changed (skip while Direct P2P is active)
      if (cfg.lanServerUrl !== prevLanServerUrl) {
        prevLanServerUrl = cfg.lanServerUrl;
        if (cfg.playMode === 'multiplayer' && !activeP2PBridge) {
          reconnectAttempt = 0;
          connectWebSocket(true);
        }
      }

      // Handle Practice <-> LAN Multiplayer mode switches cleanly
      if (cfg.playMode !== prevPlayMode) {
        prevPlayMode = cfg.playMode;
        if (cfg.playMode === 'multiplayer') {
          clearPracticeBots();
          if (activeP2PBridge) {
            if (ws && wsConnected) joinRoomOverWs(cfg.roomCode);
          } else if (ws && wsConnected) {
            joinRoomOverWs(cfg.roomCode);
          } else {
            connectWebSocket(true);
          }
        } else {
          disconnectMultiplayer();
          spawnPracticeBots(cfg.botCount);
        }
      }

      // Sync room code if changed in multiplayer mode
      const normalizedRoom = (cfg.roomCode || 'LAN-ALPHA').trim().toUpperCase();
      if (
        cfg.playMode === 'multiplayer' &&
        ws &&
        wsConnected &&
        normalizedRoom &&
        normalizedRoom !== activeRoomJoined &&
        !activeP2PBridge
      ) {
        joinRoomOverWs(normalizedRoom);
      }

      // Periodic WebSocket keep-alive ping every 12s
      if (ws && wsConnected && now - lastPingTime > 12000) {
        lastPingTime = now;
        try {
          ws.send(JSON.stringify({ type: 'ping' }));
        } catch {}
      }

      // Sync bot count or max HP if changed in customizer
      if (cfg.botCount !== prevBotCount) {
        prevBotCount = cfg.botCount;
        if (cfg.playMode === 'practice') {
          spawnPracticeBots(cfg.botCount);
        }
      }
      if (cfg.maxHpSetting !== prevMaxHp) {
        prevMaxHp = cfg.maxHpSetting;
        localPlayer.maxHp = cfg.maxHpSetting;
        localPlayer.hp = Math.min(localPlayer.hp, cfg.maxHpSetting);
      }

      // Update AR transparent background vs Solid Arena Skybox
      if (cfg.arPassthrough) {
        scene.background = null;
        scene.fog = null;
        renderer.setClearColor(0x000000, 0);
        floorMat.opacity = 0.55;
      } else {
        if (!scene.background) {
          scene.background = new THREE.Color(0x090d16);
          scene.fog = new THREE.FogExp2(0x090d16, 0.018);
        }
        renderer.setClearColor(0x090d16, 1);
        floorMat.opacity = 0.96;
      }

      // Sync local player loadout meshes
      localPlayer.characterId = cfg.characterId;
      localPlayer.weaponId = cfg.weaponId;
      localPlayer.skinId = cfg.skinId;
      localPlayer.maxAmmo = WEAPONS[cfg.weaponId].magSize;
      if (localPlayer.ammo > localPlayer.maxAmmo) {
        localPlayer.ammo = localPlayer.maxAmmo;
      }

      const desiredKey = `${cfg.characterId}:${cfg.weaponId}:${cfg.skinId}`;
      if (currentFpWeaponKey !== desiredKey) {
        currentFpWeaponKey = desiredKey;
        fpWeaponHolder.clear();
        const fpMesh = createWeaponMesh(cfg.weaponId, cfg.skinId);
        fpWeaponHolder.add(fpMesh);
      }

      if (cfg.gameState === 'title') {
        // Title Screen Stage: Interactive Centerpiece Turntable + Live Arena Tour
        showcaseAnchor.visible = true;
        fpWeaponHolder.visible = false;
        if (currentShowcaseKey !== desiredKey) {
          currentShowcaseKey = desiredKey;
          showcaseAnchor.clear();
          const heroMesh = createOperativeMesh(cfg.characterId, cfg.weaponId, cfg.skinId, false);
          showcaseAnchor.add(heroMesh);
        }
        // Face the camera so the stylized operative face & weapon silhouette are clearly visible
        showcaseAnchor.rotation.y = Math.PI - 0.28 + Math.sin(elapsedTotal * 0.55) * 0.52;
        camera.position.set(0.35 + Math.sin(elapsedTotal * 0.35) * 0.25, 1.55, 18.0);
        camera.lookAt(0.55, 1.15, 14.5);
      } else {
        showcaseAnchor.visible = false;
        fpWeaponHolder.visible = true;
      }

      if (cfg.gameState === 'playing') {
        if (hitstopTimer > 0) {
          hitstopTimer = Math.max(0, hitstopTimer - dt);
        }
        const simDt = hitstopTimer > 0 ? 0 : dt;
        matchElapsedSec += simDt;
        recordReplayFrame();

        // Safety fallback respawn timer if local player died in multiplayer and missed packet
        if (cfg.playMode === 'multiplayer' && !localPlayer.alive) {
          localPlayer.respawnTimer -= simDt;
          if (localPlayer.respawnTimer <= 0) {
            localPlayer.alive = true;
            localPlayer.hp = localPlayer.maxHp;
            localPlayer.shield = 0;
            localPlayer.burnTimer = 0;
            localPlayer.burnDps = 0;
            const angle = Math.random() * Math.PI * 2;
            localPlayer.x = Math.cos(angle) * 15;
            localPlayer.z = Math.sin(angle) * 15;
            killFeedText = 'RESPAWNED · BACK IN COMBAT';
          }
        }

        // Step burning DoT on local player (if ignited by LAN flamethrower)
        if (localPlayer.alive && (localPlayer.burnTimer ?? 0) > 0 && simDt > 0 && cfg.playMode === 'practice') {
          const selfBurn = stepBurnEffect(localPlayer, simDt);
          localPlayer.hp = selfBurn.hp;
          localPlayer.shield = selfBurn.shield;
          localPlayer.alive = selfBurn.alive;
          localPlayer.burnTimer = selfBurn.burnTimer;
          if (selfBurn.defeatedNow) {
            localPlayer.deaths += 1;
            recordReplayEvent('player_down', localPlayer.x, localPlayer.z);
            bestScore = Math.max(bestScore, localPlayer.score);
            const clearTimeSec = Math.max(1, Math.round(matchElapsedSec));
            cfg.onGameOver({
              victory: false,
              score: localPlayer.score,
              bestScore,
              eliminations: localPlayer.eliminations,
              coverDestroyed: coverDestroyedCount,
              clearTimeSec,
              mode: cfg.playMode,
              replay: buildReplayData(),
            });
          }
        } else if (cfg.playMode === 'multiplayer' && (localPlayer.burnTimer ?? 0) > 0) {
          localPlayer.burnTimer = Math.max(0, (localPlayer.burnTimer ?? 0) - simDt);
        }

        // Cooldowns & Timers
        if (fireCooldown > 0) fireCooldown = Math.max(0, fireCooldown - simDt);
        if (localPlayer.ultimateActiveTimer > 0) {
          localPlayer.ultimateActiveTimer = Math.max(0, localPlayer.ultimateActiveTimer - simDt);
        } else {
          // Passive ultimate charge buildup
          localPlayer.ultimateCharge = Math.min(100, localPlayer.ultimateCharge + simDt * 2.2);
        }

        if (localPlayer.reloading) {
          localPlayer.reloadTimer -= simDt;
          if (localPlayer.reloadTimer <= 0) {
            localPlayer.reloading = false;
            localPlayer.ammo = WEAPONS[localPlayer.weaponId].magSize;
            killFeedText = `${WEAPONS[localPlayer.weaponId].name.toUpperCase()} READY`;
          }
        }

        // Continuous fire when holding mouse button or mobile FIRE trigger
        if ((mouseDown || touchFireHeld) && fireCooldown <= 0) {
          executeFire();
        }

        // Camera Look Input: Right Virtual Joystick (360° Yaw + Up/Down Pitch) & Keyboard
        const lookSens = propsRef.current.lookSensitivity || 1;
        if (Math.abs(touchLookX) > 0.01) {
          localPlayer.yaw -= touchLookX * 2.55 * lookSens * simDt;
        }
        if (Math.abs(touchLookY) > 0.01) {
          playerPitch = THREE.MathUtils.clamp(
            playerPitch + touchLookY * 1.95 * lookSens * simDt,
            -1.05,
            1.05
          );
        }
        if (keysPressed.has('ArrowLeft')) localPlayer.yaw += 2.2 * simDt;
        if (keysPressed.has('ArrowRight')) localPlayer.yaw -= 2.2 * simDt;
        if (keysPressed.has('KeyI') || keysPressed.has('PageUp')) {
          playerPitch = THREE.MathUtils.clamp(playerPitch + 1.6 * simDt, -1.05, 1.05);
        }
        if (keysPressed.has('KeyK') || keysPressed.has('PageDown')) {
          playerPitch = THREE.MathUtils.clamp(playerPitch - 1.6 * simDt, -1.05, 1.05);
        }

        // Movement Input Vector (WASD / Arrows + Left Virtual Joystick)
        let moveForward = 0;
        let moveRight = 0;
        if (keysPressed.has('KeyW') || keysPressed.has('ArrowUp')) moveForward += 1;
        if (keysPressed.has('KeyS') || keysPressed.has('ArrowDown')) moveForward -= 1;
        if (keysPressed.has('KeyD')) moveRight += 1;
        if (keysPressed.has('KeyA')) moveRight -= 1;

        moveForward += touchMoveZ;
        moveRight += touchMoveX;

        const inputLen = Math.hypot(moveForward, moveRight);
        if (inputLen > 1) {
          moveForward /= inputLen;
          moveRight /= inputLen;
        }

        const isMoving = inputLen > 0.05;
        const touchStickSprint = Math.hypot(touchMoveX, touchMoveZ) > 0.88;
        const wantsSprint =
          isMoving && (keysPressed.has('ShiftLeft') || keysPressed.has('ShiftRight') || touchStickSprint);
        const wantsDash = justPressed.has('Space');

        // Vertical Movement (Jump / Jet-Boost UP & Descend / Crouch DOWN)
        let elevateDir = touchElevate;
        if (keysPressed.has('KeyV') || keysPressed.has('KeyU')) elevateDir += 1;
        if (keysPressed.has('ControlLeft') || keysPressed.has('KeyX')) elevateDir -= 1;

        if (elevateDir > 0) {
          if (localPlayer.y <= 0.05 && playerVelY <= 0.5) {
            playerVelY = 5.4;
          } else {
            playerVelY = THREE.MathUtils.damp(playerVelY, 4.6, 10, simDt);
          }
          localPlayer.y = Math.min(3.4, localPlayer.y + playerVelY * simDt);
          if (localPlayer.y >= 3.4) playerVelY = 0;
        } else if (elevateDir < 0) {
          playerVelY = THREE.MathUtils.damp(playerVelY, -5.4, 12, simDt);
          localPlayer.y = Math.max(-0.58, localPlayer.y + playerVelY * simDt);
          if (localPlayer.y <= -0.58) playerVelY = 0;
        } else {
          if (localPlayer.y > 0.005) {
            playerVelY = Math.max(-8.0, playerVelY - 10.5 * simDt);
            localPlayer.y = Math.max(0, localPlayer.y + playerVelY * simDt);
            if (localPlayer.y === 0) playerVelY = 0;
          } else if (localPlayer.y < -0.005) {
            playerVelY = 0;
            localPlayer.y = THREE.MathUtils.damp(localPlayer.y, 0, 12, simDt);
          } else {
            localPlayer.y = 0;
            playerVelY = 0;
          }
        }

        const preset = STAMINA_PRESETS[cfg.staminaPreset];
        const stamStep = stepStamina(localPlayer, preset, wantsSprint, wantsDash, simDt);
        localPlayer.stamina = stamStep.stamina;
        localPlayer.exhausted = stamStep.exhausted;
        if (stamStep.dashed) {
          localPlayer.dashTimer = 0.18;
          soundFX.playDash();
          recordReplayEvent('dash', localPlayer.x, localPlayer.z);
        }
        if (localPlayer.dashTimer > 0) {
          localPlayer.dashTimer = Math.max(0, localPlayer.dashTimer - simDt);
        }

        const charSpec = CHARACTERS[localPlayer.characterId];
        const dashBoost = localPlayer.dashTimer > 0 ? 2.15 : stamStep.speedMultiplier;
        const moveSpeed = charSpec.baseSpeed * dashBoost;

        const forwardX = -Math.sin(localPlayer.yaw);
        const forwardZ = -Math.cos(localPlayer.yaw);
        const rightX = Math.cos(localPlayer.yaw);
        const rightZ = -Math.sin(localPlayer.yaw);

        const worldMoveX = forwardX * moveForward + rightX * moveRight;
        const worldMoveZ = forwardZ * moveForward + rightZ * moveRight;

        localPlayer.x += worldMoveX * moveSpeed * simDt;
        localPlayer.z += worldMoveZ * moveSpeed * simDt;

        // Clamp to Arena Perimeter & Resolve Cover Collisions (skip cover collision if boosted above cover height)
        localPlayer.x = THREE.MathUtils.clamp(localPlayer.x, -ARENA_HALF_SIZE + 1.2, ARENA_HALF_SIZE - 1.2);
        localPlayer.z = THREE.MathUtils.clamp(localPlayer.z, -ARENA_HALF_SIZE + 1.2, ARENA_HALF_SIZE - 1.2);

        for (const cov of coversState) {
          if (cov.destroyed) continue;
          if (localPlayer.y > cov.height - 0.25) continue;
          const col = resolveCircleAABB(
            localPlayer.x,
            localPlayer.z,
            0.65,
            cov.x,
            cov.z,
            cov.width,
            cov.depth
          );
          localPlayer.x = col.x;
          localPlayer.z = col.z;
        }

        // Smooth First-Person Camera (with 3D Pitch & Vertical Elevation) + Viewmodel Bob & Recoil Damping
        recoilOffset = THREE.MathUtils.damp(recoilOffset, 0, 14, dt);
        cameraShakeTrauma = Math.max(0, cameraShakeTrauma - dt * 1.8);
        const shakeAmt = cameraShakeTrauma * cameraShakeTrauma * 0.12;
        const shakeX = (Math.random() - 0.5) * shakeAmt;
        const shakeY = (Math.random() - 0.5) * shakeAmt;

        const bobPhase = elapsedTotal * (wantsSprint ? 13 : 8.5);
        const bobY =
          isMoving && Math.abs(localPlayer.y) < 0.1
            ? Math.sin(bobPhase) * 0.045
            : Math.sin(elapsedTotal * 2) * 0.01;
        const bobX = isMoving && Math.abs(localPlayer.y) < 0.1 ? Math.cos(bobPhase * 0.5) * 0.03 : 0;

        camera.position.set(localPlayer.x + shakeX, 1.62 + localPlayer.y + bobY + shakeY, localPlayer.z);
        camera.rotation.set(
          THREE.MathUtils.clamp(playerPitch + recoilOffset * 0.35, -1.2, 1.2),
          localPlayer.yaw,
          0,
          'YXZ'
        );

        fpWeaponHolder.position.set(
          0.32 + bobX,
          -0.28 + bobY * 0.6 - (localPlayer.reloading ? 0.18 : 0),
          -0.52 + recoilOffset
        );
        fpWeaponHolder.rotation.set(localPlayer.reloading ? -0.45 : recoilOffset * 0.8, 0.04, 0);

        // Step Destructible Cover Animations & Respawns
        for (const cov of coversState) {
          const mesh = coverMeshes.get(cov.id);
          if (!mesh) continue;
          if (cov.destroyed) {
            mesh.visible = false;
            if (cfg.playMode === 'practice') {
              cov.respawnTimer -= simDt;
              if (cov.respawnTimer <= 0) {
                cov.destroyed = false;
                cov.hp = cov.maxHp;
                mesh.visible = true;
              }
            }
          } else {
            mesh.visible = true;
            const hpRatio = cov.hp / cov.maxHp;
            const topCap = mesh.getObjectByName('topCap');
            if (topCap) {
              topCap.rotation.z = hpRatio < 0.5 ? 0.14 : hpRatio < 0.8 ? 0.05 : 0;
            }
          }
        }

        // Step AI Bots (strictly in Practice Mode; LAN Multiplayer uses real synced human opponents)
        let concurrentBotAttackers = 0;
        for (const op of opponents.values()) {
          if (cfg.playMode === 'multiplayer' && op.isBot) {
            op.alive = false;
            syncOpponentMesh(op);
            continue;
          }

          if (!op.alive) {
            if (op.isBot) {
              op.respawnTimer -= simDt;
              if (op.respawnTimer <= 0) {
                const angle = Math.random() * Math.PI * 2;
                op.x = Math.cos(angle) * 16;
                op.z = Math.sin(angle) * 16;
                op.hp = cfg.maxHpSetting;
                op.maxHp = cfg.maxHpSetting;
                op.alive = true;
              }
            }
            syncOpponentMesh(op);
            continue;
          }

          if (op.alive && (op.burnTimer ?? 0) > 0 && simDt > 0) {
            if (!op.isBot) {
              // Multiplayer remote peer: server/host handles authoritative burn damage; render embers locally
              op.burnTimer = Math.max(0, (op.burnTimer ?? 0) - simDt);
              if (Math.random() < simDt * 14) {
                spawnParticles(
                  op.x + (Math.random() - 0.5) * 0.5,
                  op.y + 0.9 + Math.random() * 0.6,
                  op.z + (Math.random() - 0.5) * 0.5,
                  1,
                  Math.random() > 0.45 ? 0xf97316 : 0xfef08a,
                  2.4,
                  0.95
                );
              }
            } else {
              const burnStep = stepBurnEffect(op, simDt);
              op.hp = burnStep.hp;
              op.shield = burnStep.shield;
              op.alive = burnStep.alive;
              op.burnTimer = burnStep.burnTimer;

              if (Math.random() < simDt * 14) {
                spawnParticles(
                  op.x + (Math.random() - 0.5) * 0.5,
                  op.y + 0.9 + Math.random() * 0.6,
                  op.z + (Math.random() - 0.5) * 0.5,
                  1,
                  Math.random() > 0.45 ? 0xf97316 : 0xfef08a,
                  2.4,
                  0.95
                );
              }

              if (burnStep.defeatedNow) {
                op.burnTimer = 0;
                op.burnDps = 0;
                op.respawnTimer = 2.6;
                localPlayer.eliminations += 1;
                localPlayer.score += 150;
                localPlayer.ultimateCharge = Math.min(100, localPlayer.ultimateCharge + 24);
                killFeedText = `BURNED DOWN ${op.name} (+150 PTS)`;
                soundFX.playHit(true);
                spawnParticles(op.x, 1.2, op.z, 22, 0xf97316, 8.5, 1.3);
                recordReplayEvent('elim', op.x, op.z, { label: op.name });
                syncOpponentMesh(op);
                continue;
              }
            }
          }

          if (!op.isBot && simDt > 0) {
            const nt = peerNetTargets.get(op.id);
            if (nt) {
              const lerpAlpha = Math.min(1, simDt * 14);
              op.x += (nt.x - op.x) * lerpAlpha;
              op.y += (nt.y - op.y) * lerpAlpha;
              op.z += (nt.z - op.z) * lerpAlpha;
              let yawDiff = ((nt.yaw - op.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
              if (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
              op.yaw += yawDiff * lerpAlpha;
            }
          }

          if (op.isBot && simDt > 0) {
            const dec = computeBotDecision(op, localPlayer, elapsedTotal);
            op.yaw = dec.aimYaw;
            const botChar = CHARACTERS[op.characterId];
            const botSpd = botChar.baseSpeed * (dec.wantsSprint ? 1.15 : 0.78);
            op.x = THREE.MathUtils.clamp(
              op.x + dec.moveDirX * botSpd * simDt,
              -ARENA_HALF_SIZE + 1.5,
              ARENA_HALF_SIZE - 1.5
            );
            op.z = THREE.MathUtils.clamp(
              op.z + dec.moveDirZ * botSpd * simDt,
              -ARENA_HALF_SIZE + 1.5,
              ARENA_HALF_SIZE - 1.5
            );

            for (const cov of coversState) {
              if (cov.destroyed) continue;
              const col = resolveCircleAABB(op.x, op.z, 0.65, cov.x, cov.z, cov.width, cov.depth);
              op.x = col.x;
              op.z = col.z;
            }

            // Crowd attack token pool (max 2 bots attacking simultaneously with visible telegraph)
            if (dec.wantsShoot && concurrentBotAttackers < 2) {
              concurrentBotAttackers++;
              if (op.telegraphTimer <= 0) {
                op.telegraphTimer = 1.35 + Math.random() * 0.8;
              } else {
                op.telegraphTimer -= simDt;
                if (op.telegraphTimer <= 0.04) {
                  op.telegraphTimer = 1.6 + Math.random() * 0.7;
                  // Bot fires shot with fair accuracy
                  const startVec = new THREE.Vector3(op.x, 1.3, op.z);
                  const hitRoll = Math.random();
                  const hitsPlayer = hitRoll < 0.34 && localPlayer.dashTimer <= 0;
                  const endVec = new THREE.Vector3(
                    localPlayer.x + (hitsPlayer ? 0 : (Math.random() - 0.5) * 2.5),
                    1.2,
                    localPlayer.z + (hitsPlayer ? 0 : (Math.random() - 0.5) * 2.5)
                  );
                  spawnTracer(startVec, endVec, 0xef4444);
                  recordReplayEvent('bot_fire', op.x, op.z, { tx: endVec.x, tz: endVec.z });
                  if (hitsPlayer) {
                    const botDmg = op.archetype === 'kiter' ? 16 : 10;
                    const res = applyCombatDamage(localPlayer, botDmg);
                    localPlayer.hp = res.hp;
                    localPlayer.shield = res.shield;
                    localPlayer.alive = res.alive;
                    cameraShakeTrauma = Math.min(1, cameraShakeTrauma + 0.25);

                    if (res.defeatedNow) {
                      localPlayer.deaths += 1;
                      recordReplayEvent('player_down', localPlayer.x, localPlayer.z);
                      bestScore = Math.max(bestScore, localPlayer.score);
                      const clearTimeSec = Math.max(1, Math.round(matchElapsedSec));
                      cfg.onGameOver({
                        victory: false,
                        score: localPlayer.score,
                        bestScore,
                        eliminations: localPlayer.eliminations,
                        coverDestroyed: coverDestroyedCount,
                        clearTimeSec,
                        mode: cfg.playMode,
                        replay: buildReplayData(),
                      });
                    }
                  }
                }
              }
            }
          }

          syncOpponentMesh(op);
          // Animate walk cycle on legs (always animate patrolling bots, and remote peers when moving)
          const meshEntry = opponentMeshes.get(op.id);
          if (meshEntry) {
            const lLeg = meshEntry.group.getObjectByName('leftLeg');
            const rLeg = meshEntry.group.getObjectByName('rightLeg');
            const remoteMoving = op.isBot || (peerNetTargets.get(op.id)?.speed ?? 0) > 0.25;
            const swing = remoteMoving ? Math.sin(elapsedTotal * 8 + op.x) * 0.38 : 0;
            if (lLeg) lLeg.rotation.x = swing;
            if (rLeg) rLeg.rotation.x = -swing;
          }
        }

        // Check Victory Condition (10 Eliminations in Practice or Arena Round)
        if (localPlayer.eliminations >= 10) {
          bestScore = Math.max(bestScore, localPlayer.score);
          const clearTimeSec = Math.max(1, Math.round(matchElapsedSec));
          localPlayer.eliminations = 0; // reset before modal
          cfg.onGameOver({
            victory: true,
            score: localPlayer.score,
            bestScore,
            eliminations: 10,
            coverDestroyed: coverDestroyedCount,
            clearTimeSec,
            mode: cfg.playMode,
            replay: buildReplayData(),
          });
        }

        // Broadcast local player movement/aim/loadout to room at 15Hz (server stays authoritative for HP/score)
        if (cfg.playMode === 'multiplayer' && ws && wsConnected && now - lastNetSyncTime > 66) {
          lastNetSyncTime = now;
          ws.send(
            JSON.stringify({
              type: 'player:update',
              name: cfg.playerName || 'OPERATIVE',
              x: Number(localPlayer.x.toFixed(2)),
              y: Number(localPlayer.y.toFixed(2)),
              z: Number(localPlayer.z.toFixed(2)),
              yaw: Number(localPlayer.yaw.toFixed(3)),
              stamina: Math.round(localPlayer.stamina),
              ultimateCharge: Math.round(localPlayer.ultimateCharge),
              ultimateActiveTimer: Number(localPlayer.ultimateActiveTimer.toFixed(1)),
              characterId: localPlayer.characterId,
              weaponId: localPlayer.weaponId,
              skinId: localPlayer.skinId,
            })
          );
        }
      }

      justPressed.clear();

      // Step Pooled Particles & Tracers
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = particlePool[i];
        if (!p.active) {
          _dummyObj.position.set(0, -100, 0);
          _dummyObj.scale.setScalar(0.001);
          _dummyObj.updateMatrix();
          particleInstanced.setMatrixAt(i, _dummyObj.matrix);
          continue;
        }
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          _dummyObj.position.set(0, -100, 0);
          _dummyObj.scale.setScalar(0.001);
          _dummyObj.updateMatrix();
          particleInstanced.setMatrixAt(i, _dummyObj.matrix);
          continue;
        }
        p.vy -= 14 * dt;
        p.x += p.vx * dt;
        p.y = Math.max(0.05, p.y + p.vy * dt);
        p.z += p.vz * dt;

        const lifeRatio = p.life / p.maxLife;
        _dummyObj.position.set(p.x, p.y, p.z);
        _dummyObj.scale.setScalar(p.scale * lifeRatio);
        _dummyObj.rotation.set(p.life * 4, p.life * 6, 0);
        _dummyObj.updateMatrix();
        particleInstanced.setMatrixAt(i, _dummyObj.matrix);
        _color.setHex(p.colorHex);
        particleInstanced.setColorAt(i, _color);
      }
      particleInstanced.instanceMatrix.needsUpdate = true;
      if (particleInstanced.instanceColor) particleInstanced.instanceColor.needsUpdate = true;

      for (const tr of tracerPool) {
        if (tr.life > 0) {
          tr.life -= dt;
          if (tr.life <= 0) {
            tr.mesh.visible = false;
          } else {
            (tr.mesh.material as THREE.MeshBasicMaterial).opacity = tr.life / 0.09;
          }
        }
      }

      if (shockwaveTimer > 0) {
        shockwaveTimer -= dt;
        if (shockwaveTimer <= 0) {
          shockwaveMesh.visible = false;
        } else {
          const progress = 1 - shockwaveTimer / 0.65;
          const s = 1 + progress * 14;
          shockwaveMesh.scale.set(s, s, 1);
          (shockwaveMesh.material as THREE.MeshBasicMaterial).opacity = 1 - progress;
        }
      }

      // Throttle HUD Telemetry to <= 10Hz so React state never stalls WebGL
      if (now - lastTelemetryPush > 100) {
        lastTelemetryPush = now;
        let intactCovers = 0;
        for (const c of coversState) {
          if (!c.destroyed) intactCovers++;
        }
        let humanPeers = 0;
        const roomPeers: string[] = [];
        let liveOpponents = 0;
        for (const op of opponents.values()) {
          if (!op.isBot) {
            humanPeers++;
            roomPeers.push(op.name);
          }
          if (op.alive) liveOpponents++;
        }
        cfg.onTelemetry({
          hp: Math.round(localPlayer.hp),
          maxHp: localPlayer.maxHp,
          shield: Math.round(localPlayer.shield),
          stamina: Math.round(localPlayer.stamina),
          maxStamina: localPlayer.maxStamina,
          exhausted: localPlayer.exhausted,
          ammo: localPlayer.ammo,
          maxAmmo: localPlayer.maxAmmo,
          reloading: localPlayer.reloading,
          ultimateCharge: Math.round(localPlayer.ultimateCharge),
          ultimateActive: localPlayer.ultimateActiveTimer > 0,
          score: localPlayer.score,
          eliminations: localPlayer.eliminations,
          deaths: localPlayer.deaths,
          coverDestroyedCount,
          intactCoverCount: intactCovers,
          totalCoverCount: coversState.length,
          activeOpponents: liveOpponents,
          connectedPeers: humanPeers,
          roomPeers,
          wsConnected,
          lanStatus,
          lanError,
          arStreamStatus: arStatusRef.current,
          killFeedText,
        });
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      clearReconnectTimer();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      if (ws) {
        try { ws.close(); } catch {}
      }
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="fixed inset-0 w-full h-full overflow-hidden bg-slate-950 touch-none">
      {/* Rear Camera Mixed Reality Passthrough Layer */}
      {arPassthrough && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="w-full h-full object-cover opacity-85"
          />
          {/* Synthetic Optical Mixed-Reality Passthrough Backdrop (visible when no physical rear camera is attached) */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 38%, rgba(14, 165, 233, 0.16) 0%, rgba(15, 23, 42, 0.72) 55%, rgba(2, 6, 23, 0.92) 100%)',
            }}
          />
          {/* Spatial AR Corner Fiducial Framing */}
          <svg
            className="absolute inset-0 w-full h-full opacity-35"
            viewBox="0 0 1440 900"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M60 110 V60 H110 M1380 110 V60 H1330 M60 790 V840 H110 M1380 790 V840 H1330"
              stroke="#38bdf8"
              strokeWidth="2"
              fill="none"
            />
            <line x1="720" y1="40" x2="720" y2="65" stroke="#f59e0b" strokeWidth="1.5" />
            <line x1="720" y1="835" x2="720" y2="860" stroke="#f59e0b" strokeWidth="1.5" />
          </svg>
        </div>
      )}

      {/* Isolated Three.js WebGL Mount Container */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full touch-none" />
    </div>
  );
};
