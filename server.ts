import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  CHARACTERS,
  WEAPONS,
  CharacterId,
  WeaponId,
  SkinId,
  StaminaPresetId,
  DestructibleCover,
  createInitialArenaCover,
  applyCoverDamage,
} from './src/game/rules';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RoomPlayer {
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
  lastSeen: number;
  burnDps: number;
  burnUntil: number;
  burnAttackerId: string;
}

interface RoomState {
  roomId: string;
  maxHp: number;
  staminaPreset: StaminaPresetId;
  players: Map<string, RoomPlayer>;
  covers: DestructibleCover[];
  clients: Map<string, WebSocket>;
}

const rooms = new Map<string, RoomState>();

function getOrCreateRoom(roomId: string): RoomState {
  const cleanId = (roomId || 'LAN-ALPHA').toUpperCase().slice(0, 12);
  let room = rooms.get(cleanId);
  if (!room) {
    room = {
      roomId: cleanId,
      maxHp: 150,
      staminaPreset: 'tactical',
      players: new Map(),
      covers: createInitialArenaCover(),
      clients: new Map(),
    };
    rooms.set(cleanId, room);
  }
  return room;
}

function broadcastToRoom(room: RoomState, payload: unknown, excludeId?: string) {
  const message = JSON.stringify(payload);
  for (const [clientId, ws] of room.clients.entries()) {
    if (excludeId && clientId === excludeId) continue;
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(message);
    }
  }
}

function isTailscaleIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  return parts.length === 4 && parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127;
}

function isPrivateLanIpv4(ip: string): boolean {
  if (ip.startsWith('192.168.') || ip.startsWith('10.')) return true;
  if (ip.startsWith('172.')) {
    const second = Number(ip.split('.')[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

function getNetworkAddresses(): {
  localIPs: string[];
  tailscaleIPs: string[];
  hostname: string;
} {
  const nets = os.networkInterfaces();
  const preferredLan: string[] = [];
  const tailscaleIPs: string[] = [];
  const other: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        // Skip APIPA / link-local metadata addresses (169.254.x.x) unreachable by peers
        if (net.address.startsWith('169.254.')) continue;
        if (isTailscaleIpv4(net.address)) {
          tailscaleIPs.push(net.address);
        } else if (isPrivateLanIpv4(net.address)) {
          preferredLan.push(net.address);
        } else {
          other.push(net.address);
        }
      }
    }
  }
  preferredLan.sort((a, b) => {
    const score = (ip: string) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);
    return score(a) - score(b);
  });
  return {
    localIPs: [...preferredLan, ...tailscaleIPs, ...other],
    tailscaleIPs,
    hostname: os.hostname(),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // Allow cross-origin LAN & Tailscale requests from Android APK (http://localhost) and MagicDNS hosts
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  const httpServer = createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = request.url ? request.url.split('?')[0] : '';
    if (pathname === '/ws' || pathname === '/ws/') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (process.env.NODE_ENV === 'production') {
      socket.destroy();
    }
  });

  const buildNetworkPayload = () => {
    const netInfo = getNetworkAddresses();
    const activeRooms = Array.from(rooms.values())
      .filter((r) => r.players.size > 0)
      .map((r) => ({
        roomId: r.roomId,
        playerCount: r.players.size,
        maxHp: r.maxHp,
        staminaPreset: r.staminaPreset,
        players: Array.from(r.players.values()).map((p) => p.name),
      }));
    return {
      ok: true,
      localIPs: netInfo.localIPs,
      tailscaleIPs: netInfo.tailscaleIPs,
      hostname: netInfo.hostname,
      appUrl: process.env.APP_URL || '',
      activeRooms,
      serverTime: Date.now(),
    };
  };

  app.get('/api/ping', (_req, res) => {
    res.json(buildNetworkPayload());
  });

  app.get('/api/network-info', (_req, res) => {
    res.json(buildNetworkPayload());
  });

  // Short 6-char pairing relay for cross-device Phone <-> Computer WebRTC setup
  interface SignalEntry {
    offer: string;
    answer?: string;
    createdAt: number;
  }
  const p2pSignals = new Map<string, SignalEntry>();
  const SIGNAL_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const genSignalCode = (): string => {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += SIGNAL_ALPHABET[Math.floor(Math.random() * SIGNAL_ALPHABET.length)];
    }
    return code;
  };
  setInterval(() => {
    const cutoff = Date.now() - 5 * 60 * 1000;
    for (const [k, v] of p2pSignals.entries()) {
      if (v.createdAt < cutoff) p2pSignals.delete(k);
    }
  }, 60000);

  app.post('/api/signal', (req, res) => {
    const offer = typeof req.body?.offer === 'string' ? req.body.offer : '';
    if (!offer || offer.length > 8192) {
      res.status(400).json({ ok: false, error: 'Invalid offer payload' });
      return;
    }
    let code = genSignalCode();
    while (p2pSignals.has(code)) code = genSignalCode();
    p2pSignals.set(code, { offer, createdAt: Date.now() });
    res.json({ ok: true, code });
  });

  app.get('/api/signal/:code', (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const entry = p2pSignals.get(code);
    if (!entry) {
      res.status(404).json({ ok: false, error: 'Pair code expired or not found' });
      return;
    }
    res.json({ ok: true, code, offer: entry.offer, answer: entry.answer || null });
  });

  app.post('/api/signal/:code/answer', (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const entry = p2pSignals.get(code);
    if (!entry) {
      res.status(404).json({ ok: false, error: 'Pair code expired or not found' });
      return;
    }
    const answer = typeof req.body?.answer === 'string' ? req.body.answer : '';
    if (!answer || answer.length > 8192) {
      res.status(400).json({ ok: false, error: 'Invalid answer payload' });
      return;
    }
    entry.answer = answer;
    res.json({ ok: true });
  });

  app.get('/api/android-apk-bundle', async (_req, res) => {
    try {
      const { spawn } = await import('child_process');
      const fs = await import('fs');
      res.setHeader('Content-Type', 'application/gzip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="vectra-ar-android-apk-project.tar.gz"'
      );
      const paths = [
        'android',
        'capacitor.config.json',
        'build-android-apk.sh',
        '.github',
        'package.json',
        'tsconfig.json',
        'vite.config.ts',
        'index.html',
        'server.ts',
        'public',
        'src',
      ];
      if (fs.existsSync(path.join(__dirname, 'dist'))) {
        paths.push('dist');
      }
      const tar = spawn('tar', ['-czf', '-', ...paths]);
      tar.stdout.pipe(res);
      tar.stderr.on('data', () => {});
    } catch {
      res.status(500).json({ error: 'Failed to create Android APK project bundle' });
    }
  });

  const scheduleRespawn = (room: RoomState, target: RoomPlayer) => {
    setTimeout(() => {
      const respawnTarget = room.players.get(target.id);
      if (respawnTarget) {
        const angle = Math.random() * Math.PI * 2;
        respawnTarget.x = Math.cos(angle) * 16;
        respawnTarget.z = Math.sin(angle) * 16;
        respawnTarget.y = 0;
        respawnTarget.hp = room.maxHp;
        respawnTarget.maxHp = room.maxHp;
        respawnTarget.shield = 0;
        respawnTarget.burnDps = 0;
        respawnTarget.burnUntil = 0;
        respawnTarget.alive = true;
        broadcastToRoom(room, {
          type: 'player:respawned',
          player: respawnTarget,
        });
      }
    }, 2500);
  };

  // Authoritative server-side burn DoT & stale socket cleanup every 500ms
  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      for (const target of room.players.values()) {
        if (!target.alive || target.burnUntil <= now || target.burnDps <= 0) continue;
        const dmg = target.burnDps * 0.5;
        const shieldAbsorb = Math.min(target.shield, dmg);
        target.shield = Math.max(0, target.shield - shieldAbsorb);
        const rem = dmg - shieldAbsorb;
        target.hp = Math.max(0, Math.round((target.hp - rem) * 10) / 10);
        const attacker = room.players.get(target.burnAttackerId);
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
          scheduleRespawn(room, target);
        }
        broadcastToRoom(room, {
          type: 'player:damaged',
          targetId: target.id,
          attackerId: target.burnAttackerId,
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
  }, 500);

  // WebSocket protocol heartbeat to evict dead mobile connections cleanly
  const heartbeatClients = new WeakMap<WebSocket, boolean>();
  setInterval(() => {
    for (const client of wss.clients) {
      if (heartbeatClients.get(client) === false) {
        client.terminate();
        continue;
      }
      heartbeatClients.set(client, false);
      if (client.readyState === WebSocket.OPEN) {
        client.ping();
      }
    }
  }, 20000);

  wss.on('connection', (ws) => {
    let currentRoom: RoomState | null = null;
    let currentPlayerId = '';
    heartbeatClients.set(ws, true);
    ws.on('pong', () => {
      heartbeatClients.set(ws, true);
    });

    ws.on('message', (raw) => {
      heartbeatClients.set(ws, true);
      try {
        const msg = JSON.parse(String(raw));
        if (!msg || typeof msg.type !== 'string') return;

        if (msg.type === 'room:join') {
          const roomId = String(msg.roomId || 'LAN-ALPHA').toUpperCase();
          const playerId = String(msg.playerId || `p-${Math.random().toString(36).slice(2, 8)}`);

          if (currentRoom && currentPlayerId) {
            currentRoom.players.delete(currentPlayerId);
            currentRoom.clients.delete(currentPlayerId);
            broadcastToRoom(currentRoom, {
              type: 'player:left',
              playerId: currentPlayerId,
            });
            if (currentRoom.players.size === 0) {
              rooms.delete(currentRoom.roomId);
            }
          }

          currentPlayerId = playerId;
          currentRoom = getOrCreateRoom(roomId);
          // Apply host maxHp if this client is creating/restarting an empty room
          if (
            currentRoom.players.size === 0 &&
            typeof msg.maxHp === 'number' &&
            [100, 150, 200, 250].includes(msg.maxHp)
          ) {
            currentRoom.maxHp = msg.maxHp;
          }
          currentRoom.clients.set(playerId, ws);

          const spawnIdx = currentRoom.players.size;
          const spawnAngle = (spawnIdx * Math.PI * 0.5) % (Math.PI * 2);
          const spawnX = Math.cos(spawnAngle) * 16;
          const spawnZ = Math.sin(spawnAngle) * 16;
          const spawnYaw = Math.atan2(spawnX, spawnZ); // face center of arena along -Z forward
          const player: RoomPlayer = {
            id: playerId,
            name: String(msg.name || `OPERATIVE-${playerId.slice(0, 4).toUpperCase()}`).slice(0, 16),
            characterId: (msg.characterId as CharacterId) || 'vanguard',
            weaponId: (msg.weaponId as WeaponId) || 'carbine',
            skinId: (msg.skinId as SkinId) || 'obsidian_gold',
            x: Number(spawnX.toFixed(2)),
            y: 0,
            z: Number(spawnZ.toFixed(2)),
            yaw: Number(spawnYaw.toFixed(3)),
            hp: currentRoom.maxHp,
            maxHp: currentRoom.maxHp,
            shield: 0,
            stamina: 100,
            maxStamina: 100,
            ultimateCharge: 100,
            ultimateActiveTimer: 0,
            score: 0,
            eliminations: 0,
            deaths: 0,
            alive: true,
            lastSeen: Date.now(),
            burnDps: 0,
            burnUntil: 0,
            burnAttackerId: '',
          };

          currentRoom.players.set(playerId, player);

          // Send authoritative snapshot to joining client
          ws.send(
            JSON.stringify({
              type: 'room:init',
              roomId: currentRoom.roomId,
              maxHp: currentRoom.maxHp,
              staminaPreset: currentRoom.staminaPreset,
              players: Array.from(currentRoom.players.values()),
              covers: currentRoom.covers,
            })
          );

          // Broadcast join to peers
          broadcastToRoom(
            currentRoom,
            {
              type: 'player:joined',
              player,
            },
            playerId
          );
          return;
        }

        if (msg.type === 'room:leave') {
          if (currentRoom && currentPlayerId) {
            currentRoom.players.delete(currentPlayerId);
            currentRoom.clients.delete(currentPlayerId);
            broadcastToRoom(currentRoom, {
              type: 'player:left',
              playerId: currentPlayerId,
            });
            if (currentRoom.players.size === 0) {
              rooms.delete(currentRoom.roomId);
            }
            currentRoom = null;
            currentPlayerId = '';
          }
          return;
        }

        if (msg.type === 'ping') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
          }
          return;
        }

        if (!currentRoom || !currentPlayerId) return;

        if (msg.type === 'player:update') {
          const p = currentRoom.players.get(currentPlayerId);
          if (!p) return;
          if (typeof msg.x === 'number') p.x = msg.x;
          if (typeof msg.y === 'number') p.y = msg.y;
          if (typeof msg.z === 'number') p.z = msg.z;
          if (typeof msg.yaw === 'number') p.yaw = msg.yaw;
          // Note: hp, shield, alive, score, eliminations remain server-authoritative in combat!
          if (typeof msg.stamina === 'number') p.stamina = msg.stamina;
          if (typeof msg.ultimateCharge === 'number') p.ultimateCharge = msg.ultimateCharge;
          if (typeof msg.ultimateActiveTimer === 'number') p.ultimateActiveTimer = msg.ultimateActiveTimer;
          if (typeof msg.name === 'string' && msg.name.trim()) p.name = msg.name.trim().slice(0, 16);
          if (msg.characterId) p.characterId = msg.characterId;
          if (msg.weaponId) p.weaponId = msg.weaponId;
          if (msg.skinId) p.skinId = msg.skinId;
          p.lastSeen = Date.now();

          broadcastToRoom(
            currentRoom,
            {
              type: 'player:moved',
              player: p,
            },
            currentPlayerId
          );
          return;
        }

        if (msg.type === 'combat:fire') {
          broadcastToRoom(
            currentRoom,
            {
              type: 'combat:fired',
              playerId: currentPlayerId,
              origin: msg.origin,
              dir: msg.dir,
              weaponId: msg.weaponId,
              skinId: msg.skinId,
            },
            currentPlayerId
          );
          return;
        }

        if (msg.type === 'combat:hitPlayer') {
          const target = currentRoom.players.get(String(msg.targetId));
          const attacker = currentRoom.players.get(currentPlayerId);
          if (target && target.alive) {
            const dmg = Math.max(1, Math.min(200, Number(msg.damage) || 20));
            const shieldAbsorb = Math.min(target.shield, dmg);
            target.shield -= shieldAbsorb;
            const rem = dmg - shieldAbsorb;
            target.hp = Math.max(0, target.hp - rem);

            const burnDps =
              typeof msg.burnDps === 'number' && msg.burnDps > 0
                ? Math.min(30, msg.burnDps)
                : 0;
            const burnDuration =
              typeof msg.burnDuration === 'number' && msg.burnDuration > 0
                ? Math.min(6, msg.burnDuration)
                : 0;

            if (attacker) {
              attacker.score += burnDps > 0 ? 12 : 25;
            }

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
              scheduleRespawn(currentRoom, target);
            } else if (burnDps > 0 && burnDuration > 0) {
              target.burnDps = burnDps;
              target.burnUntil = Date.now() + burnDuration * 1000;
              target.burnAttackerId = currentPlayerId;
            }

            broadcastToRoom(currentRoom, {
              type: 'player:damaged',
              targetId: target.id,
              attackerId: currentPlayerId,
              attackerName: attacker?.name,
              hp: Math.round(target.hp),
              shield: Math.round(target.shield),
              alive: target.alive,
              burnDps: target.alive ? burnDps : 0,
              burnDuration: target.alive ? burnDuration : 0,
              attackerScore: attacker?.score,
              attackerElims: attacker?.eliminations,
            });
          }
          return;
        }

        if (msg.type === 'cover:damage') {
          const cover = currentRoom.covers.find((c) => c.id === msg.coverId);
          if (cover && !cover.destroyed) {
            const weapon = WEAPONS[(msg.weaponId as WeaponId) || 'carbine'] || WEAPONS.carbine;
            const charSpec = CHARACTERS[(msg.characterId as CharacterId) || 'vanguard'] || CHARACTERS.vanguard;
            const res = applyCoverDamage(cover, weapon, charSpec);
            cover.hp = res.hp;
            cover.destroyed = res.destroyed;
            broadcastToRoom(currentRoom, {
              type: 'cover:updated',
              coverId: cover.id,
              hp: cover.hp,
              destroyed: cover.destroyed,
              shatteredNow: res.shatteredNow,
              attackerId: currentPlayerId,
            });

            if (cover.destroyed) {
              const roomRef = currentRoom;
              const coverId = cover.id;
              setTimeout(() => {
                const c = roomRef.covers.find((item) => item.id === coverId);
                if (c) {
                  c.hp = c.maxHp;
                  c.destroyed = false;
                  broadcastToRoom(roomRef, {
                    type: 'cover:updated',
                    coverId: c.id,
                    hp: c.hp,
                    destroyed: false,
                    shatteredNow: false,
                  });
                }
              }, 14000);
            }
          }
          return;
        }

        if (msg.type === 'room:rules') {
          if (typeof msg.maxHp === 'number' && [100, 150, 200, 250].includes(msg.maxHp)) {
            currentRoom.maxHp = msg.maxHp;
            for (const p of currentRoom.players.values()) {
              p.maxHp = msg.maxHp;
              p.hp = Math.min(p.hp, msg.maxHp);
            }
          }
          if (msg.staminaPreset) {
            currentRoom.staminaPreset = msg.staminaPreset;
          }
          broadcastToRoom(currentRoom, {
            type: 'room:rulesUpdated',
            maxHp: currentRoom.maxHp,
            staminaPreset: currentRoom.staminaPreset,
          });
          return;
        }

        if (msg.type === 'combat:ultimate') {
          broadcastToRoom(
            currentRoom,
            {
              type: 'combat:ultimateTriggered',
              playerId: currentPlayerId,
              characterId: msg.characterId,
              x: msg.x,
              z: msg.z,
            },
            currentPlayerId
          );
          return;
        }
      } catch {
        // Ignore malformed message
      }
    });

    ws.on('close', () => {
      if (currentRoom && currentPlayerId) {
        currentRoom.players.delete(currentPlayerId);
        currentRoom.clients.delete(currentPlayerId);
        broadcastToRoom(currentRoom, {
          type: 'player:left',
          playerId: currentPlayerId,
        });
        if (currentRoom.players.size === 0) {
          rooms.delete(currentRoom.roomId);
        }
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { path: '/__vite_hmr' },
        ws: { server: httpServer, path: '/__vite_hmr' },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`VECTRA AR Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
