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

function getLocalNetworkIPs(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // Allow cross-origin LAN requests from Android APK (http://localhost) and same-network devices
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
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  const buildNetworkPayload = () => {
    const activeRooms = Array.from(rooms.values())
      .filter((r) => r.players.size > 0)
      .map((r) => ({
        roomId: r.roomId,
        playerCount: r.players.size,
        maxHp: r.maxHp,
        staminaPreset: r.staminaPreset,
      }));
    return {
      ok: true,
      localIPs: getLocalNetworkIPs(),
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

  wss.on('connection', (ws) => {
    let currentRoom: RoomState | null = null;
    let currentPlayerId = '';

    ws.on('message', (raw) => {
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
          }

          currentPlayerId = playerId;
          currentRoom = getOrCreateRoom(roomId);
          currentRoom.clients.set(playerId, ws);

          const spawnAngle = (currentRoom.players.size * Math.PI * 0.5) % (Math.PI * 2);
          const player: RoomPlayer = {
            id: playerId,
            name: String(msg.name || `OPERATIVE-${playerId.slice(0, 4).toUpperCase()}`),
            characterId: (msg.characterId as CharacterId) || 'vanguard',
            weaponId: (msg.weaponId as WeaponId) || 'carbine',
            skinId: (msg.skinId as SkinId) || 'obsidian_gold',
            x: Math.cos(spawnAngle) * 16,
            y: 0,
            z: Math.sin(spawnAngle) * 16,
            yaw: spawnAngle + Math.PI,
            hp: currentRoom.maxHp,
            maxHp: currentRoom.maxHp,
            shield: 0,
            stamina: 100,
            maxStamina: 100,
            ultimateCharge: 0,
            ultimateActiveTimer: 0,
            score: 0,
            eliminations: 0,
            deaths: 0,
            alive: true,
            lastSeen: Date.now(),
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
          if (typeof msg.hp === 'number') p.hp = msg.hp;
          if (typeof msg.maxHp === 'number') p.maxHp = msg.maxHp;
          if (typeof msg.shield === 'number') p.shield = msg.shield;
          if (typeof msg.stamina === 'number') p.stamina = msg.stamina;
          if (typeof msg.ultimateCharge === 'number') p.ultimateCharge = msg.ultimateCharge;
          if (typeof msg.ultimateActiveTimer === 'number') p.ultimateActiveTimer = msg.ultimateActiveTimer;
          if (typeof msg.score === 'number') p.score = msg.score;
          if (typeof msg.eliminations === 'number') p.eliminations = msg.eliminations;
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
            if (target.hp === 0) {
              target.alive = false;
              target.deaths += 1;
              if (attacker) {
                attacker.eliminations += 1;
                attacker.score += 150;
                attacker.ultimateCharge = Math.min(100, attacker.ultimateCharge + 35);
              }
              setTimeout(() => {
                if (!currentRoom) return;
                const respawnTarget = currentRoom.players.get(target.id);
                if (respawnTarget) {
                  const angle = Math.random() * Math.PI * 2;
                  respawnTarget.x = Math.cos(angle) * 16;
                  respawnTarget.z = Math.sin(angle) * 16;
                  respawnTarget.hp = currentRoom.maxHp;
                  respawnTarget.maxHp = currentRoom.maxHp;
                  respawnTarget.shield = 0;
                  respawnTarget.alive = true;
                  broadcastToRoom(currentRoom, {
                    type: 'player:respawned',
                    player: respawnTarget,
                  });
                }
              }, 2500);
            }
            const burnDps =
              typeof msg.burnDps === 'number' && msg.burnDps > 0
                ? Math.min(30, msg.burnDps)
                : 0;
            const burnDuration =
              typeof msg.burnDuration === 'number' && msg.burnDuration > 0
                ? Math.min(6, msg.burnDuration)
                : 0;
            broadcastToRoom(currentRoom, {
              type: 'player:damaged',
              targetId: target.id,
              attackerId: currentPlayerId,
              hp: target.hp,
              shield: target.shield,
              alive: target.alive,
              burnDps,
              burnDuration,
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
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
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
