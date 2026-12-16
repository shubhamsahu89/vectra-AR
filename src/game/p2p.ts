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

export function minifySdp(sdp: string): string {
  const lines = sdp.split(/\r?\n/).filter(Boolean);
  const kept: string[] = [];
  let hasIpv4Candidate = false;
  for (const line of lines) {
    if (line.startsWith('a=candidate:') && /\s\d{1,3}(?:\.\d{1,3}){3}\s/.test(line)) {
      hasIpv4Candidate = true;
      break;
    }
  }
  for (const line of lines) {
    if (
      line.startsWith('v=') ||
      line.startsWith('o=') ||
      line.startsWith('s=') ||
      line.startsWith('t=') ||
      line.startsWith('m=') ||
      line.startsWith('c=') ||
      line.startsWith('a=ice-ufrag:') ||
      line.startsWith('a=ice-pwd:') ||
      line.startsWith('a=ice-options:') ||
      line.startsWith('a=fingerprint:') ||
      line.startsWith('a=setup:') ||
      line.startsWith('a=mid:') ||
      line.startsWith('a=sctp-port:') ||
      line.startsWith('a=max-message-size:') ||
      line.startsWith('a=group:') ||
      line.startsWith('a=end-of-candidates')
    ) {
      kept.push(line);
    } else if (line.startsWith('a=candidate:')) {
      // Keep UDP candidates; drop redundant TCP/mDNS clutter when IPv4 UDP is available
      if (line.includes(' udp ') && (!hasIpv4Candidate || !line.includes('.local '))) {
        kept.push(line);
      }
    }
  }
  return kept.join('\r\n') + '\r\n';
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
  const bin = atob(b64 + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export async function encodeCompactDesc(
  prefix: string,
  desc: RTCSessionDescriptionInit
): Promise<string> {
  const slim: RTCSessionDescriptionInit = {
    type: desc.type,
    sdp: desc.sdp ? minifySdp(desc.sdp) : '',
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(slim));
  if (typeof CompressionStream !== 'undefined' && typeof Blob !== 'undefined') {
    const stream = new Blob([jsonBytes as BlobPart])
      .stream()
      .pipeThrough(new CompressionStream('deflate-raw'));
    const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
    return `${prefix}:${toBase64Url(compressed)}`;
  }
  return `${prefix}J:${toBase64Url(jsonBytes)}`;
}

export async function decodeCompactDesc(
  token: string,
  compactPrefix: string,
  legacyPrefix: string
): Promise<RTCSessionDescriptionInit> {
  const trimmed = token.trim();
  if (trimmed.startsWith(`${legacyPrefix}:`)) {
    const raw = fromBase64Url(trimmed.slice(legacyPrefix.length + 1));
    return JSON.parse(new TextDecoder().decode(raw)) as RTCSessionDescriptionInit;
  }
  if (trimmed.startsWith(`${compactPrefix}J:`)) {
    const raw = fromBase64Url(trimmed.slice(compactPrefix.length + 2));
    return JSON.parse(new TextDecoder().decode(raw)) as RTCSessionDescriptionInit;
  }
  if (trimmed.startsWith(`${compactPrefix}:`)) {
    const compressed = fromBase64Url(trimmed.slice(compactPrefix.length + 1));
    if (typeof DecompressionStream !== 'undefined' && typeof Blob !== 'undefined') {
      const stream = new Blob([compressed as BlobPart])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'));
      const raw = new Uint8Array(await new Response(stream).arrayBuffer());
      return JSON.parse(new TextDecoder().decode(raw)) as RTCSessionDescriptionInit;
    }
    throw new Error('DecompressionStream unavailable in this browser');
  }
  throw new Error(`Invalid pair code (expected 6-char code or ${compactPrefix}: token)`);
}

async function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 800): Promise<void> {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise<void>((resolve) => {
    let settled = false;
    let graceTimer: number | null = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(hardTimer);
      if (graceTimer !== null) window.clearTimeout(graceTimer);
      pc.removeEventListener('icegatheringstatechange', onChange);
      pc.removeEventListener('icecandidate', onCandidate);
      resolve();
    };
    const hardTimer = window.setTimeout(finish, timeoutMs);
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') {
        finish();
      }
    };
    const onCandidate = (ev: RTCPeerConnectionIceEvent) => {
      if (!ev.candidate) {
        finish();
      } else if (graceTimer === null) {
        // Resolve quickly 280ms after first candidate arrives instead of stalling for slow STUN timeouts
        graceTimer = window.setTimeout(finish, 280);
      }
    };
    pc.addEventListener('icegatheringstatechange', onChange);
    pc.addEventListener('icecandidate', onCandidate);
  });
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  iceCandidatePoolSize: 2,
};

/**
 * Serverless WebRTC DataChannel transport so two phones or laptops on the same
 * Wi-Fi / mobile hotspot / Tailscale tailnet can play 1v1 multiplayer without running a Node.js host.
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
    await waitForIceGathering(pc, 900);
    if (!pc.localDescription) {
      throw new Error('Failed to generate P2P invite');
    }
    return encodeCompactDesc('VP2C', pc.localDescription);
  }

  async acceptHostAnswer(answerCode: string): Promise<void> {
    if (!this.pc || !this.isHost) {
      throw new Error('Create a P2P Host Invite first');
    }
    const desc = await decodeCompactDesc(answerCode, 'VP2D', 'VP2PA');
    await this.pc.setRemoteDescription(new RTCSessionDescription(desc));
  }

  async joinFromInvite(inviteCode: string): Promise<string> {
    this.cleanupPeer();
    this.isHost = false;
    this.readyState = 0;
    const offerDesc = await decodeCompactDesc(inviteCode, 'VP2C', 'VP2PO');

    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.pc = pc;
    this.bindPeerState(pc);

    pc.ondatachannel = (ev) => {
      this.bindDataChannel(ev.channel);
    };

    await pc.setRemoteDescription(new RTCSessionDescription(offerDesc));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIceGathering(pc, 900);
    if (!pc.localDescription) {
      throw new Error('Failed to generate P2P reply');
    }
    return encodeCompactDesc('VP2D', pc.localDescription);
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

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = 2500
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function createShortP2PPairCode(
  bridge: DirectP2PBridge,
  signalHttpBase: string
): Promise<{ shortCode: string | null; offlineToken: string }> {
  const offlineToken = await bridge.createHostInvite();
  if (!signalHttpBase) {
    return { shortCode: null, offlineToken };
  }
  try {
    const res = await fetchWithTimeout(
      `${signalHttpBase}/api/signal`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offer: offlineToken }),
      },
      2500
    );
    if (!res.ok) return { shortCode: null, offlineToken };
    const data = await res.json();
    if (data?.ok && typeof data?.code === 'string') {
      return { shortCode: data.code, offlineToken };
    }
  } catch {
    // Fallback to compact offline token when signaling server is unreachable
  }
  return { shortCode: null, offlineToken };
}

export async function joinByPairCode(
  bridge: DirectP2PBridge,
  rawInput: string,
  signalHttpBase: string
): Promise<{ viaShortCode: boolean; offlineReplyToken?: string }> {
  const cleaned = rawInput.trim();
  // Short 4-8 character alphanumeric pair code
  if (/^[a-z0-9]{4,8}$/i.test(cleaned)) {
    if (!signalHttpBase) {
      throw new Error('Set a reachable Host/App URL to use 6-char codes, or paste a VP2C: offline code.');
    }
    const code = cleaned.toUpperCase();
    const res = await fetchWithTimeout(
      `${signalHttpBase}/api/signal/${encodeURIComponent(code)}`,
      undefined,
      3000
    );
    const data = await res.json();
    if (!res.ok || !data?.offer) {
      throw new Error(data?.error || 'Pair code expired or not found');
    }
    const reply = await bridge.joinFromInvite(data.offer);
    const postRes = await fetchWithTimeout(
      `${signalHttpBase}/api/signal/${encodeURIComponent(code)}/answer`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer: reply }),
      },
      3000
    );
    if (!postRes.ok) {
      throw new Error('Failed to send P2P handshake to host');
    }
    return { viaShortCode: true };
  }

  // Offline compact/legacy token fallback
  const offlineReplyToken = await bridge.joinFromInvite(cleaned);
  return { viaShortCode: false, offlineReplyToken };
}
