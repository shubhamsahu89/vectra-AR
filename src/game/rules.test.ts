import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHARACTERS,
  WEAPONS,
  STAMINA_PRESETS,
  createInitialArenaCover,
  stepStamina,
  applyCombatDamage,
  stepBurnEffect,
  applyCoverDamage,
  getCoverStateLabel,
  resolveCircleAABB,
  computeBotDecision,
  CombatantState,
} from './rules';
import { MatchReplayData, sampleReplayFrameAtTime } from './replay';
import { HUD_ELEMENT_IDS, getPresetLayout } from './hudLayout';
import { isTailscaleIpv4, resolveLanTarget } from './network';
import { encodeCompactDesc, decodeCompactDesc, minifySdp } from './p2p';

test('stamina system drains on sprint/dash and triggers exhaustion recovery threshold', () => {
  const preset = STAMINA_PRESETS.tactical;
  const initial = {
    characterId: 'vanguard' as const,
    stamina: 30,
    maxStamina: 100,
    exhausted: false,
    ultimateActiveTimer: 0,
  };

  // Dash consumes discrete stamina cost (28)
  const afterDash = stepStamina(initial, preset, false, true, 0.016);
  assert.equal(afterDash.dashed, true);
  assert.equal(afterDash.stamina, 2);
  assert.equal(afterDash.exhausted, true);

  // While exhausted, sprinting does not work and stamina regenerates
  const recovering = stepStamina(
    { ...initial, stamina: afterDash.stamina, exhausted: afterDash.exhausted },
    preset,
    true,
    false,
    0.5
  );
  assert.equal(recovering.dashed, false);
  assert.ok(recovering.stamina > afterDash.stamina);
  assert.equal(recovering.exhausted, true); // still below threshold 24

  // Recover above threshold clears exhaustion
  const recovered = stepStamina(
    { ...initial, stamina: recovering.stamina, exhausted: recovering.exhausted },
    preset,
    false,
    false,
    1.0
  );
  assert.equal(recovered.exhausted, false);
  assert.ok(recovered.stamina >= preset.exhaustThreshold);
});

test('combat damage absorbs overshield before reducing adjustable health bar', () => {
  const target = { hp: 150, maxHp: 150, shield: 40, alive: true };
  const hit1 = applyCombatDamage(target, 65);
  assert.equal(hit1.shield, 0);
  assert.equal(hit1.hp, 125);
  assert.equal(hit1.alive, true);
  assert.equal(hit1.defeatedNow, false);

  const hit2 = applyCombatDamage({ ...hit1, maxHp: 150 }, 130);
  assert.equal(hit2.hp, 0);
  assert.equal(hit2.alive, false);
  assert.equal(hit2.defeatedNow, true);
});

test('destructible cover fractures and triggers crate pickup or pillar explosion on shatter', () => {
  const covers = createInitialArenaCover();
  const crate = covers.find((c) => c.type === 'crate')!;
  const pillar = covers.find((c) => c.type === 'pillar')!;

  const hitCrate = applyCoverDamage(crate, WEAPONS.railgun, CHARACTERS.bastion);
  assert.equal(hitCrate.destroyed, true);
  assert.equal(hitCrate.shatteredNow, true);
  assert.equal(hitCrate.grantsPickup, true);
  assert.equal(hitCrate.triggersExplosion, false);

  const partialPillar = applyCoverDamage(pillar, WEAPONS.carbine, CHARACTERS.vanguard);
  assert.equal(partialPillar.destroyed, false);
  assert.equal(getCoverStateLabel({ hp: partialPillar.hp, maxHp: pillar.maxHp, destroyed: false }), 'intact');
});

test('3 AI bot archetypes produce genuinely distinct movement decisions', () => {
  const baseBot: CombatantState = {
    id: 'bot-1',
    name: 'TestBot',
    isBot: true,
    characterId: 'vanguard',
    weaponId: 'carbine',
    skinId: 'obsidian_gold',
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vz: 0,
    yaw: 0,
    hp: 100,
    maxHp: 100,
    shield: 0,
    stamina: 100,
    maxStamina: 100,
    exhausted: false,
    ammo: 28,
    maxAmmo: 28,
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

  const target = { x: 0, z: 10, alive: true }; // 10m away along +Z
  const rusher = computeBotDecision({ ...baseBot, archetype: 'rusher' }, target, 1.0);
  const kiter = computeBotDecision({ ...baseBot, archetype: 'kiter' }, target, 1.0);
  const orbiter = computeBotDecision({ ...baseBot, archetype: 'orbiter' }, target, 1.0);

  // At 10m, Rusher moves toward target (+Z), while Kiter retreats (-Z) and Orbiter strafes perpendicular (X)
  assert.ok(rusher.moveDirZ > 0.5, 'Rusher advances toward target');
  assert.ok(kiter.moveDirZ < -0.3, 'Kiter retreats when target is within 14m');
  assert.ok(Math.abs(orbiter.moveDirX) > 0.7, 'Orbiter strafes laterally');
});

test('circle-AABB collision pushes combatant cleanly outside solid cover', () => {
  const res = resolveCircleAABB(1.2, 0, 0.6, 0, 0, 2.0, 2.0);
  assert.equal(res.collided, true);
  assert.ok(res.x >= 1.59, `Expected pushed x >= 1.6, got ${res.x}`);
});

test('flamethrower spec and stepBurnEffect apply burning damage over time and eliminate low-HP enemies', () => {
  const flamethrower = WEAPONS.flamethrower;
  assert.equal(flamethrower.keyBinding, '4');
  assert.ok((flamethrower.burnDps ?? 0) > 0);
  assert.ok((flamethrower.burnDuration ?? 0) > 0);

  const burningTarget = {
    hp: 30,
    maxHp: 150,
    shield: 10,
    alive: true,
    burnTimer: flamethrower.burnDuration!,
    burnDps: flamethrower.burnDps!,
  };

  // 1 second of 14 DPS burn absorbs 10 shield + 4 HP -> 26 HP remaining
  const tick1 = stepBurnEffect(burningTarget, 1.0);
  assert.equal(tick1.shield, 0);
  assert.equal(tick1.hp, 26);
  assert.equal(tick1.alive, true);
  assert.equal(tick1.defeatedNow, false);
  assert.ok(tick1.burnTimer < burningTarget.burnTimer);

  // Another 2 seconds of 14 DPS burn deals 28 damage -> eliminates target and clears burnTimer
  const tick2 = stepBurnEffect({ ...burningTarget, ...tick1 }, 2.0);
  assert.equal(tick2.hp, 0);
  assert.equal(tick2.alive, false);
  assert.equal(tick2.defeatedNow, true);
  assert.equal(tick2.burnTimer, 0);
});

test('sampleReplayFrameAtTime smoothly interpolates movement between telemetry snapshots', () => {
  const replay: MatchReplayData = {
    durationSec: 2,
    arenaHalfSize: 28,
    initialCovers: [],
    frames: [
      {
        t: 0,
        player: { x: 0, z: 10, yaw: 0, hp: 150, maxHp: 150, alive: true, ultActive: false, burning: false },
        opponents: [
          { id: 'bot-1', name: 'BOT', x: -4, z: -4, yaw: 0, alive: true, isBot: true, burning: false, characterId: 'vanguard' },
        ],
      },
      {
        t: 2,
        player: { x: 4, z: 6, yaw: 1, hp: 100, maxHp: 150, alive: true, ultActive: false, burning: false },
        opponents: [
          { id: 'bot-1', name: 'BOT', x: 0, z: 0, yaw: 0.5, alive: true, isBot: true, burning: true, characterId: 'vanguard' },
        ],
      },
    ],
    events: [],
  };

  const mid = sampleReplayFrameAtTime(replay, 1.0);
  assert.ok(mid);
  assert.ok(Math.abs(mid.player.x - 2) < 0.01);
  assert.ok(Math.abs(mid.player.z - 8) < 0.01);
  assert.equal(mid.player.hp, 125);
  assert.ok(Math.abs(mid.opponents[0].x - -2) < 0.01);
  assert.equal(mid.opponents[0].burning, true);
});

test('custom HUD layout excludes lookStick and preserves circular fireBtn across all presets', () => {
  assert.equal((HUD_ELEMENT_IDS as readonly string[]).includes('lookStick'), false);
  assert.equal(HUD_ELEMENT_IDS.includes('fireBtn'), true);
  assert.equal(HUD_ELEMENT_IDS.includes('moveStick'), true);

  for (const presetId of ['default', 'claw', 'lefty', 'compact'] as const) {
    const layout = getPresetLayout(presetId);
    assert.ok(layout.elements.fireBtn.visible);
    assert.ok(layout.elements.moveStick.visible);
    assert.ok(layout.elements.fireBtn.x >= 0 && layout.elements.fireBtn.x <= 100);
    assert.ok(layout.elements.fireBtn.y >= 0 && layout.elements.fireBtn.y <= 100);
  }
});

test('resolveLanTarget normalizes bare LAN IPs, full URLs with paths/queries, and ws schemes', () => {
  const bareIp = resolveLanTarget('192.168.1.42');
  assert.equal(bareIp.httpBase, 'http://192.168.1.42:3000');
  assert.equal(bareIp.wsUrl, 'ws://192.168.1.42:3000/ws');
  assert.equal(bareIp.displayHost, '192.168.1.42:3000');
  assert.equal(bareIp.needsExplicitHost, false);

  const pastedUrl = resolveLanTarget('http://192.168.43.1:3000/arena?autostart=1#lobby');
  assert.equal(pastedUrl.httpBase, 'http://192.168.43.1:3000');
  assert.equal(pastedUrl.wsUrl, 'ws://192.168.43.1:3000/ws');

  const cloudWss = resolveLanTarget('vectra-arena.run.app/room');
  assert.equal(cloudWss.httpBase, 'https://vectra-arena.run.app');
  assert.equal(cloudWss.wsUrl, 'wss://vectra-arena.run.app/ws');

  const autoNode = resolveLanTarget('');
  assert.equal(autoNode.needsExplicitHost, true);
});

test('resolveLanTarget and isTailscaleIpv4 support Tailscale CGNAT IPs, MagicDNS, and tailscale serve HTTPS', () => {
  assert.equal(isTailscaleIpv4('100.64.0.1'), true);
  assert.equal(isTailscaleIpv4('100.127.255.254'), true);
  assert.equal(isTailscaleIpv4('100.63.0.1'), false);
  assert.equal(isTailscaleIpv4('192.168.1.10'), false);

  const tsIp = resolveLanTarget('100.101.42.8');
  assert.equal(tsIp.httpBase, 'http://100.101.42.8:3000');
  assert.equal(tsIp.wsUrl, 'ws://100.101.42.8:3000/ws');

  const shortDns = resolveLanTarget('gaming-pc');
  assert.equal(shortDns.httpBase, 'http://gaming-pc:3000');
  assert.equal(shortDns.wsUrl, 'ws://gaming-pc:3000/ws');

  const magicDns = resolveLanTarget('arena-host.tailnet-abc.ts.net');
  assert.equal(magicDns.httpBase, 'http://arena-host.tailnet-abc.ts.net:3000');
  assert.equal(magicDns.wsUrl, 'ws://arena-host.tailnet-abc.ts.net:3000/ws');

  const tailscaleServe = resolveLanTarget('https://arena-host.tailnet-abc.ts.net');
  assert.equal(tailscaleServe.httpBase, 'https://arena-host.tailnet-abc.ts.net');
  assert.equal(tailscaleServe.wsUrl, 'wss://arena-host.tailnet-abc.ts.net/ws');
});

test('minifySdp and encodeCompactDesc shrink WebRTC tokens significantly and roundtrip cleanly', async () => {
  const sampleSdp = [
    'v=0',
    'o=- 12345 2 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    'a=extmap-allow-mixed',
    'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    'a=ice-ufrag:abcd',
    'a=ice-pwd:supersecretpassword123456',
    'a=fingerprint:sha-256 AA:BB:CC:DD',
    'a=setup:actpass',
    'a=mid:0',
    'a=sctp-port:5000',
    'a=candidate:1 1 udp 2122260223 192.168.1.25 54321 typ host',
    'a=candidate:2 1 tcp 1518280447 192.168.1.25 9 typ host tcptype active',
    'a=end-of-candidates',
  ].join('\r\n');

  const slim = minifySdp(sampleSdp);
  assert.ok(!slim.includes('extmap-allow-mixed'));
  assert.ok(!slim.includes(' tcp '));
  assert.ok(slim.includes('192.168.1.25'));

  const encoded = await encodeCompactDesc('VP2C', { type: 'offer', sdp: sampleSdp });
  assert.ok(encoded.startsWith('VP2C:'));
  const decoded = await decodeCompactDesc(encoded, 'VP2C', 'VP2PO');
  assert.equal(decoded.type, 'offer');
  assert.ok(decoded.sdp?.includes('a=ice-ufrag:abcd'));
});
