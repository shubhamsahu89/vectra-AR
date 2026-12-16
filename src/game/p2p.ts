import {
  CHARACTERS,
  WEAPONS,
  CharacterId,
  WeaponId,
  SkinId,
  DestructibleCover,
  createInitialArenaCover,
  applyCoverDamage,
} from './rules';

export interface MultiplayerTransport {
  readonly kind: 'ws' | 'p2p';
  readonly readyState: number;
  send: (data: string) => void;
  close: () => void;
  onopen: (() => void) | null;
  onmessage: ((ev: { data: string }) => void) | null;
  onerror: (() => void) | null;
  onclose: (() => void) | null;
}

interface P2PPlayerRecord {
  id: string;
  name: string;
  characterId: CharacterId;
  weaponId: WeaponId;
  skinId: SkinId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  shield: number;
  stamina: number;
  maxStamina: number;
  ultimateCharge: number;
  ultimateActiveTimer: number;
  score: number;
  eliminations: number;
  deaths: number;
  alive: boolean;
  burnDps: number;
  burnUntil: number;
  burnAttackerId: string;
}

function encodeToken(prefix: string, payload: unknown): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return `${prefix}:${btoa(bin)}`;
}

function decodeToken<T>(token: string, expectedPrefix: string): T {
  const trimmed = token.trim();
  const prefixWithColon = `${expectedPrefix}:`;
  if (!trimmed.startsWith(prefixWithColon)) {
    throw new Error(`Expected ${expectedPrefix} code`);
  }
  const b64 = trimmed.slice(prefixWithColon.length);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const json = new TextDecoder().decode(bytes);
  return JSON.parse(json) as T;
}

async function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 1800): Promise<void> {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(() => {
      pc.removeEventListener('icegatheringstatechange', onChange);
      resolve();
    }, timeoutMs);
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') {
        window.clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', onChange);
        resolve();
      }
    };
    pc.addEventListener('icegatheringstatechange', onChange);
  });
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

/**
 * Serverless WebRTC DataChannel transport so two phones or laptops on the same
 * Wi-Fi / mobile hotspot can play 1v1 multiplayer without running a Node.js host.
 * Implements the exact same JSON room protocol as `server.ts`.
 */
export class DirectP2PBridge implements MultiplayerTransport {
  readonly kind = 'p2p' as const;
  readyState = 0; // 0 CONNECTING, 1 OPEN, 3 CLOSED
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;

  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private isHost = false;
  private players = new Map<string, P2PPlayerRecord>();
  private covers: DestructibleCover[] = createInitialArenaCover();
  private hostMaxHp = 150;
  private hostPlayerId = '';
  private remotePlayerId = '';
  private burnInterval: number | null = null;

  async createHostInvite(): Promise<string> {
    this.cleanupPeer();
    this.isHost = true;
    this.readyState = 0;
    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.pc = pc;

    const dc = pc.createDataChannel('vectra-arena', { ordered: true });
    this.bindDataChannel(dc);
    this.bindPeerState(pc);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGathering(pc, 1600);
    if (!pc.localDescription) {
      throw new Error('Failed to generate P2P invite');
    }
    return encodeToken('VP2PO', pc.localDescription);
  }

  async acceptHostAnswer(answerCode: string): Promise<void> {
    if (!this.pc || !this.isHost) {
      throw new Error('Create a P2P Host Invite first');
    }
    const desc = decodeToken<RTCSessionDescriptionInit>(answerCode, 'VP2PA');
    await this.pc.setRemoteDescription(new RTCSessionDescription(desc));
  }

  async joinFromInvite(inviteCode: string): Promise<string> {
    this.cleanupPeer();
    this.isHost = false;
    this.readyState = 0;
    const offerDesc = decodeToken<RTCSessionDescriptionInit>(inviteCode, 'VP2PO');

    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.pc = pc;
    this.bindPeerState(pc);

    pc.ondatachannel = (ev) => {
      this.bindDataChannel(ev.channel);
    };

    await pc.setRemoteDescription(new RTCSessionDescription(offerDesc));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIceGathering(pc, 1600);
    if (!pc.localDescription) {
      throw new Error('Failed to generate P2P reply');
    }
    return encodeToken('VP2PA', pc.localDescription);
  }

  private bindPeerState(pc: RTCPeerConnection) {
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.handleClosed();
      }
    };
  }

  private bindDataChannel(dc: RTCDataChannel) {
    this.dc = dc;
    dc.onopen = () => {
      this.readyState = 1;
      if (this.isHost && this.burnInterval === null) {
        this.burnInterval = window.setInterval(() => this.tickHostBurn(), 500);
      }
      this.onopen?.();
    };
    dc.onerror = () => {
      this.onerror?.();
    };
    dc.onclose = () => {
      this.handleClosed();
    };
    dc.onmessage = (ev) => {
      const raw = String(ev.data || '');
      if (this.isHost) {
        try {
          const msg = JSON.parse(raw);
          this.handleHostMessage(msg, this.remotePlayerId || 'peer', false);
        } catch {
          // ignore
        }
      } else {
        this.onmessage?.({ data: raw });
      }
    };
  }

  private handleClosed() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    if (this.burnInterval !== null) {
      window.clearInterval(this.burnInterval);
      this.burnInterval = null;
    }
    this.onclose?.();
  }

  send(data: string) {
    if (this.readyState !== 1) return;
    if (this.isHost) {
      try {
        const msg = JSON.parse(data);
        if (msg.type === 'room:join' && msg.playerId) {
          this.hostPlayerId = String(msg.playerId);
        }
        this.handleHostMessage(msg, this.hostPlayerId || 'host', true);
      } catch {
        // ignore
      }
    } else if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(data);
    }
  }

  close() {
    this.cleanupPeer();
    this.handleClosed();
  }

  private cleanupPeer() {
    if (this.burnInterval !== null) {
      window.clearInterval(this.burnInterval);
      this.burnInterval = null;
    }
    try {
      this.dc?.close();
    } catch {}
    try {
      this.pc?.close();
    } catch {}
    this.dc = null;
    this.pc = null;
    this.players.clear();
    this.covers = createInitialArenaCover();
  }

  private emitLocal(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }

  private emitRemote(payload: unknown) {
    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify(payload));
    }
  }

  private emitBoth(payload: unknown) {
    const raw = JSON.stringify(payload);
    this.onmessage?.({ data: raw });
    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(raw);
    }
  }

  private scheduleRespawn(target: P2PPlayerRecord) {
    window.setTimeout(() => {
      const p = this.players.get(target.id);
      if (!p || this.readyState !== 1) return;
      const angle = Math.random() * Math.PI * 2;
      p.x = Math.cos(angle) * 16;
      p.z = Math.sin(angle) * 16;
      p.y = 0;
      p.hp = this.hostMaxHp;
      p.maxHp = this.hostMaxHp;
      p.shield = 0;
      p.burnDps = 0;
      p.burnUntil = 0;
      p.alive = true;
      this.emitBoth({ type: 'player:respawned', player: p });
    }, 2500);
  }

  private tickHostBurn() {
    const now = Date.now();
    for (const target of this.players.values()) {
      if (!target.alive || target.burnUntil <= now || target.burnDps <= 0) continue;
      const dmg = target.burnDps * 0.5;
      const shieldAbsorb = Math.min(target.shield, dmg);
      target.shield = Math.max(0, target.shield - shieldAbsorb);
      const rem = dmg - shieldAbsorb;
      target.hp = Math.max(0, Math.round((target.hp - rem) * 10) / 10);
      const attacker = this.players.get(target.burnAttackerId);
      if (target.hp <= 0) {
        target.hp = 0;
        target.alive = false;
        target.burnDps = 0;
        target.burnUntil = 0;
        target.deaths += 1;
        if (attacker) {
          attacker.eliminations += 1;
          attacker.score += 150;
          attacker.ultimateCharge = Math.min(100, attacker.ultimateCharge + 30);
        }
        this.scheduleRespawn(target);
      }
      this.emitBoth({
        type: 'player:damaged',
        targetId: target.id,
        attackerId: target.burnAttackerId,
        attackerName: attacker?.name,
        hp: Math.round(target.hp),
        shield: Math.round(target.shield),
        alive: target.alive,
        burnDps: target.alive ? target.burnDps : 0,
        burnDuration: target.alive ? Math.max(0, (target.burnUntil - now) / 1000) : 0,
        attackerScore: attacker?.score,
        attackerElims: attacker?.eliminations,
      });
    }
  }

  private handleHostMessage(msg: Record<string, unknown>, senderId: string, fromLocalHost: boolean) {
    const type = String(msg.type || '');
    const sendToSender = fromLocalHost ? (p: unknown) => this.emitLocal(p) : (p: unknown) => this.emitRemote(p);
    const sendToOther = fromLocalHost ? (p: unknown) => this.emitRemote(p) : (p: unknown) => this.emitLocal(p);

    if (type === 'ping') {
      sendToSender({ type: 'pong', ts: Date.now() });
      return;
    }

    if (type === 'room:join') {
      const pid = String(msg.playerId || senderId);
      if (fromLocalHost) this.hostPlayerId = pid;
      else this.remotePlayerId = pid;

      if (this.players.size === 0 && typeof msg.maxHp === 'number') {
        this.hostMaxHp = msg.maxHp;
      }

      const spawnIdx = this.players.has(pid) ? 0 : this.players.size;
      const spawnAngle = (spawnIdx * Math.PI * 0.5) % (Math.PI * 2);
      const spawnX = Math.cos(spawnAngle) * 16;
      const spawnZ = Math.sin(spawnAngle) * 16;
      const spawnYaw = Math.atan2(spawnX, spawnZ);

      const player: P2PPlayerRecord = {
        id: pid,
        name: String(msg.name || 'OPERATIVE').slice(0, 16),
        characterId: (msg.characterId as CharacterId) || 'vanguard',
        weaponId: (msg.weaponId as WeaponId) || 'carbine',
        skinId: (msg.skinId as SkinId) || 'obsidian_gold',
        x: Number(spawnX.toFixed(2)),
        y: 0,
        z: Number(spawnZ.toFixed(2)),
        yaw: Number(spawnYaw.toFixed(3)),
        hp: this.hostMaxHp,
        maxHp: this.hostMaxHp,
        shield: 0,
        stamina: 100,
        maxStamina: 100,
        ultimateCharge: 100,
        ultimateActiveTimer: 0,
        score: 0,
        eliminations: 0,
        deaths: 0,
        alive: true,
        burnDps: 0,
        burnUntil: 0,
        burnAttackerId: '',
      };

      this.players.set(pid, player);
      sendToSender({
        type: 'room:init',
        roomId: 'P2P-DIRECT',
        maxHp: this.hostMaxHp,
        staminaPreset: 'tactical',
        players: Array.from(this.players.values()),
        covers: this.covers,
      });
      sendToOther({
        type: 'player:joined',
        player,
      });
      return;
    }

    if (type === 'room:leave') {
      this.players.delete(senderId);
      sendToOther({ type: 'player:left', playerId: senderId });
      return;
    }

    if (type === 'player:update') {
      const p = this.players.get(senderId);
      if (!p) return;
      if (typeof msg.x === 'number') p.x = msg.x;
      if (typeof msg.y === 'number') p.y = msg.y;
      if (typeof msg.z === 'number') p.z = msg.z;
      if (typeof msg.yaw === 'number') p.yaw = msg.yaw;
      if (typeof msg.stamina === 'number') p.stamina = msg.stamina;
      if (typeof msg.ultimateCharge === 'number') p.ultimateCharge = msg.ultimateCharge;
      if (typeof msg.ultimateActiveTimer === 'number') p.ultimateActiveTimer = msg.ultimateActiveTimer;
      if (typeof msg.name === 'string' && msg.name.trim()) p.name = msg.name.trim().slice(0, 16);
      if (msg.characterId) p.characterId = msg.characterId as CharacterId;
      if (msg.weaponId) p.weaponId = msg.weaponId as WeaponId;
      if (msg.skinId) p.skinId = msg.skinId as SkinId;
      sendToOther({ type: 'player:moved', player: p });
      return;
    }

    if (type === 'combat:fire') {
      sendToOther({
        type: 'combat:fired',
        playerId: senderId,
        origin: msg.origin,
        dir: msg.dir,
        weaponId: msg.weaponId,
        skinId: msg.skinId,
      });
      return;
    }

    if (type === 'combat:ultimate') {
      sendToOther({
        type: 'combat:ultimateTriggered',
        playerId: senderId,
        characterId: msg.characterId,
        x: msg.x,
        z: msg.z,
      });
      return;
    }

    if (type === 'combat:hitPlayer') {
      const target = this.players.get(String(msg.targetId || ''));
      const attacker = this.players.get(senderId);
      if (!target || !target.alive) return;
      const dmg = Math.max(1, Math.min(200, Number(msg.damage) || 20));
      const shieldAbsorb = Math.min(target.shield, dmg);
      target.shield -= shieldAbsorb;
      target.hp = Math.max(0, target.hp - (dmg - shieldAbsorb));
      const burnDps = typeof msg.burnDps === 'number' && msg.burnDps > 0 ? Math.min(30, msg.burnDps) : 0;
      const burnDuration =
        typeof msg.burnDuration === 'number' && msg.burnDuration > 0 ? Math.min(6, msg.burnDuration) : 0;
      if (attacker) attacker.score += burnDps > 0 ? 12 : 25;
      if (target.hp <= 0) {
        target.hp = 0;
        target.alive = false;
        target.burnDps = 0;
        target.burnUntil = 0;
        target.deaths += 1;
        if (attacker) {
          attacker.eliminations += 1;
          attacker.score += 125;
          attacker.ultimateCharge = Math.min(100, attacker.ultimateCharge + 35);
        }
        this.scheduleRespawn(target);
      } else if (burnDps > 0 && burnDuration > 0) {
        target.burnDps = burnDps;
        target.burnUntil = Date.now() + burnDuration * 1000;
        target.burnAttackerId = senderId;
      }
      this.emitBoth({
        type: 'player:damaged',
        targetId: target.id,
        attackerId: senderId,
        attackerName: attacker?.name,
        hp: Math.round(target.hp),
        shield: Math.round(target.shield),
        alive: target.alive,
        burnDps: target.alive ? burnDps : 0,
        burnDuration: target.alive ? burnDuration : 0,
        attackerScore: attacker?.score,
        attackerElims: attacker?.eliminations,
      });
      return;
    }

    if (type === 'cover:damage') {
      const cov = this.covers.find((c) => c.id === msg.coverId);
      if (!cov || cov.destroyed) return;
      const weapon = WEAPONS[(msg.weaponId as WeaponId) || 'carbine'] || WEAPONS.carbine;
      const charSpec = CHARACTERS[(msg.characterId as CharacterId) || 'vanguard'] || CHARACTERS.vanguard;
      const res = applyCoverDamage(cov, weapon, charSpec);
      cov.hp = res.hp;
      cov.destroyed = res.destroyed;
      this.emitBoth({
        type: 'cover:updated',
        coverId: cov.id,
        hp: cov.hp,
        destroyed: cov.destroyed,
        shatteredNow: res.shatteredNow,
        attackerId: senderId,
      });
    }
  }
}
