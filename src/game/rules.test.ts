import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHARACTERS,
  WEAPONS,
  STAMINA_PRESETS,
  createInitialArenaCover,
  stepStamina,
  applyCombatDamage,
  applyCoverDamage,
  getCoverStateLabel,
  resolveCircleAABB,
  computeBotDecision,
  CombatantState,
} from './rules';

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
