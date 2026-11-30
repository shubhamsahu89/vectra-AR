export type CharacterId = 'vanguard' | 'phantom' | 'bastion';
export type WeaponId = 'carbine' | 'scattergun' | 'railgun' | 'flamethrower';
export type SkinId = 'obsidian_gold' | 'crimson_vector' | 'arctic_titanium' | 'emerald_viper';
export type StaminaPresetId = 'tactical' | 'overdrive' | 'hardcore';
export type BotArchetype = 'rusher' | 'kiter' | 'orbiter';
export type CoverType = 'barricade' | 'pillar' | 'crate';

export interface CharacterSpec {
  id: CharacterId;
  name: string;
  callsign: string;
  role: string;
  passiveDesc: string;
  ultimateName: string;
  ultimateDesc: string;
  baseSpeed: number;
  staminaRegenMultiplier: number;
  coverDamageMultiplier: number;
  ultimateDuration: number;
  primaryColor: number;
  accentColor: string;
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  roleClue: string;
  damage: number;
  pellets: number;
  spreadRad: number;
  fireRate: number; // shots per second
  magSize: number;
  reloadTime: number; // seconds
  range: number;
  coverMultiplier: number;
  projectileSpeed: number;
  keyBinding: string;
  burnDps?: number;
  burnDuration?: number;
}

export interface SkinSpec {
  id: SkinId;
  name: string;
  finishLabel: string;
  bodyHex: number;
  barrelHex: number;
  accentHex: number;
  emissiveHex: number;
  cssColor: string;
  roughness: number;
  metalness: number;
}

export interface StaminaPreset {
  id: StaminaPresetId;
  name: string;
  description: string;
  maxStamina: number;
  sprintDrainPerSec: number;
  dashCost: number;
  regenPerSec: number;
  exhaustThreshold: number;
}

export interface DestructibleCover {
  id: string;
  type: CoverType;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  respawnTimer: number;
}

export interface CombatantState {
  id: string;
  name: string;
  isBot: boolean;
  archetype?: BotArchetype;
  characterId: CharacterId;
  weaponId: WeaponId;
  skinId: SkinId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  shield: number;
  stamina: number;
  maxStamina: number;
  exhausted: boolean;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadTimer: number;
  ultimateCharge: number; // 0 to 100
  ultimateActiveTimer: number;
  score: number;
  eliminations: number;
  deaths: number;
  alive: boolean;
  respawnTimer: number;
  telegraphTimer: number;
  dashTimer: number;
  hitFlashTimer: number;
  burnTimer?: number;
  burnDps?: number;
}

export interface TacticalConfig {
  maxHp: number; // 100 | 150 | 200 | 250
  staminaPreset: StaminaPresetId;
  botCount: number; // 1 to 5
  destructibleRegenSec: number;
}

export const CHARACTERS: Record<CharacterId, CharacterSpec> = {
  vanguard: {
    id: 'vanguard',
    name: 'Vanguard',
    callsign: 'AEGIS-01',
    role: 'Frontline Shock Trooper',
    passiveDesc: '+20% Stamina Recovery Rate',
    ultimateName: 'EMP Nova Pulse',
    ultimateDesc: 'Emits a 14m shockwave dealing 90 DMG, shattering fragile cover, and granting +60 Overshield.',
    baseSpeed: 8.5,
    staminaRegenMultiplier: 1.2,
    coverDamageMultiplier: 1.0,
    ultimateDuration: 5.0,
    primaryColor: 0xf59e0b,
    accentColor: '#f59e0b',
  },
  phantom: {
    id: 'phantom',
    name: 'Phantom',
    callsign: 'SPECTRE-07',
    role: 'High-Velocity Flanker',
    passiveDesc: '+15% Movement & Dash Speed',
    ultimateName: 'Chrono Overdrive',
    ultimateDesc: 'Refills Stamina, removes dash cost, boosts fire rate by +65%, and fires piercing rounds for 6s.',
    baseSpeed: 9.8,
    staminaRegenMultiplier: 1.05,
    coverDamageMultiplier: 1.0,
    ultimateDuration: 6.0,
    primaryColor: 0x06b6d4,
    accentColor: '#06b6d4',
  },
  bastion: {
    id: 'bastion',
    name: 'Bastion',
    callsign: 'TITAN-04',
    role: 'Demolition Specialist',
    passiveDesc: '+35% Destructible Cover Damage',
    ultimateName: 'Valkyrie Barrage',
    ultimateDesc: 'Launches explosive plasma mortars across enemy positions (110 DMG) and demolishes nearby cover.',
    baseSpeed: 7.9,
    staminaRegenMultiplier: 1.0,
    coverDamageMultiplier: 1.35,
    ultimateDuration: 4.5,
    primaryColor: 0xef4444,
    accentColor: '#ef4444',
  },
};

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  carbine: {
    id: 'carbine',
    name: 'VX-4 Pulse Carbine',
    roleClue: 'Rapid Mid-Range Automatic',
    damage: 19,
    pellets: 1,
    spreadRad: 0.025,
    fireRate: 7.5,
    magSize: 28,
    reloadTime: 1.4,
    range: 46,
    coverMultiplier: 1.0,
    projectileSpeed: 65,
    keyBinding: '1',
  },
  scattergun: {
    id: 'scattergun',
    name: 'SG-9 Shatter Scattergun',
    roleClue: '6-Pellet Close-Quarters Breacher',
    damage: 13,
    pellets: 6,
    spreadRad: 0.13,
    fireRate: 1.85,
    magSize: 8,
    reloadTime: 1.7,
    range: 24,
    coverMultiplier: 1.65,
    projectileSpeed: 55,
    keyBinding: '2',
  },
  railgun: {
    id: 'railgun',
    name: 'LR-X Volt Railgun',
    roleClue: 'High-Velocity Armor & Cover Piercer',
    damage: 68,
    pellets: 1,
    spreadRad: 0.004,
    fireRate: 1.15,
    magSize: 6,
    reloadTime: 1.9,
    range: 68,
    coverMultiplier: 2.1,
    projectileSpeed: 110,
    keyBinding: '3',
  },
  flamethrower: {
    id: 'flamethrower',
    name: 'PY-7 Pyro Flamethrower',
    roleClue: 'Close-Range Flame Stream · Ignites Enemies',
    damage: 8,
    pellets: 2,
    spreadRad: 0.14,
    fireRate: 11.5,
    magSize: 60,
    reloadTime: 1.85,
    range: 14.5,
    coverMultiplier: 1.25,
    projectileSpeed: 28,
    keyBinding: '4',
    burnDps: 14,
    burnDuration: 3.5,
  },
};

export const SKINS: Record<SkinId, SkinSpec> = {
  obsidian_gold: {
    id: 'obsidian_gold',
    name: 'Obsidian Gold',
    finishLabel: 'Matte Carbon & Brushed 24K Gold',
    bodyHex: 0x18181b,
    barrelHex: 0xf59e0b,
    accentHex: 0xfbbf24,
    emissiveHex: 0xf59e0b,
    cssColor: '#f59e0b',
    roughness: 0.25,
    metalness: 0.88,
  },
  crimson_vector: {
    id: 'crimson_vector',
    name: 'Crimson Vector',
    finishLabel: 'Anodized Crimson & Dark Gunmetal',
    bodyHex: 0x0f172a,
    barrelHex: 0xef4444,
    accentHex: 0xf87171,
    emissiveHex: 0xef4444,
    cssColor: '#ef4444',
    roughness: 0.3,
    metalness: 0.82,
  },
  arctic_titanium: {
    id: 'arctic_titanium',
    name: 'Arctic Titanium',
    finishLabel: 'Ceramic White & Cryo Cyan Alloy',
    bodyHex: 0xe2e8f0,
    barrelHex: 0x0284c7,
    accentHex: 0x38bdf8,
    emissiveHex: 0x06b6d4,
    cssColor: '#06b6d4',
    roughness: 0.22,
    metalness: 0.78,
  },
  emerald_viper: {
    id: 'emerald_viper',
    name: 'Emerald Viper',
    finishLabel: 'Spec-Ops Olive & Ion Emerald',
    bodyHex: 0x1e293b,
    barrelHex: 0x10b981,
    accentHex: 0x34d399,
    emissiveHex: 0x10b981,
    cssColor: '#10b981',
    roughness: 0.28,
    metalness: 0.85,
  },
};

export const STAMINA_PRESETS: Record<StaminaPresetId, StaminaPreset> = {
  tactical: {
    id: 'tactical',
    name: 'Tactical Balanced',
    description: 'Standard stamina drain and responsive recovery for balanced firefights.',
    maxStamina: 100,
    sprintDrainPerSec: 22,
    dashCost: 28,
    regenPerSec: 26,
    exhaustThreshold: 24,
  },
  overdrive: {
    id: 'overdrive',
    name: 'High-Octane Mobility',
    description: 'Fast stamina regeneration and reduced dash cost for aggressive arena movement.',
    maxStamina: 120,
    sprintDrainPerSec: 16,
    dashCost: 20,
    regenPerSec: 38,
    exhaustThreshold: 18,
  },
  hardcore: {
    id: 'hardcore',
    name: 'Endurance Realism',
    description: 'High stamina drain on sprint and dash; rewards disciplined cover positioning.',
    maxStamina: 100,
    sprintDrainPerSec: 32,
    dashCost: 38,
    regenPerSec: 18,
    exhaustThreshold: 32,
  },
};

export const ARENA_HALF_SIZE = 26;

export function createInitialArenaCover(): DestructibleCover[] {
  const layout: Array<{
    id: string;
    type: CoverType;
    x: number;
    z: number;
    width: number;
    depth: number;
    height: number;
    maxHp: number;
  }> = [
    // Center tactical ring
    { id: 'cov-c1', type: 'barricade', x: -5.5, z: -3.5, width: 3.4, depth: 1.1, height: 1.7, maxHp: 130 },
    { id: 'cov-c2', type: 'barricade', x: 5.5, z: 3.5, width: 3.4, depth: 1.1, height: 1.7, maxHp: 130 },
    { id: 'cov-c3', type: 'barricade', x: -3.5, z: 5.5, width: 1.1, depth: 3.4, height: 1.7, maxHp: 130 },
    { id: 'cov-c4', type: 'barricade', x: 3.5, z: -5.5, width: 1.1, depth: 3.4, height: 1.7, maxHp: 130 },

    // Volatile Ion Pillars
    { id: 'cov-p1', type: 'pillar', x: 0, z: 0, width: 2.0, depth: 2.0, height: 3.2, maxHp: 180 },
    { id: 'cov-p2', type: 'pillar', x: -11, z: -9, width: 1.8, depth: 1.8, height: 3.0, maxHp: 160 },
    { id: 'cov-p3', type: 'pillar', x: 11, z: -9, width: 1.8, depth: 1.8, height: 3.0, maxHp: 160 },
    { id: 'cov-p4', type: 'pillar', x: -11, z: 9, width: 1.8, depth: 1.8, height: 3.0, maxHp: 160 },
    { id: 'cov-p5', type: 'pillar', x: 11, z: 9, width: 1.8, depth: 1.8, height: 3.0, maxHp: 160 },

    // Outer flank barricades (offset to keep central spawn sightline wide open)
    { id: 'cov-b1', type: 'barricade', x: -6.2, z: -12.5, width: 3.8, depth: 1.2, height: 1.7, maxHp: 140 },
    { id: 'cov-b2', type: 'barricade', x: 6.2, z: 12.5, width: 3.8, depth: 1.2, height: 1.7, maxHp: 140 },
    { id: 'cov-b3', type: 'barricade', x: -14.5, z: 0, width: 1.2, depth: 4.2, height: 1.8, maxHp: 140 },
    { id: 'cov-b4', type: 'barricade', x: 14.5, z: 0, width: 1.2, depth: 4.2, height: 1.8, maxHp: 140 },

    // Supply Crates (drop nanite heal + ult charge when destroyed)
    { id: 'cov-s1', type: 'crate', x: -8.5, z: 0, width: 1.5, depth: 1.5, height: 1.4, maxHp: 80 },
    { id: 'cov-s2', type: 'crate', x: 8.5, z: 0, width: 1.5, depth: 1.5, height: 1.4, maxHp: 80 },
    { id: 'cov-s3', type: 'crate', x: 0, z: -8.5, width: 1.5, depth: 1.5, height: 1.4, maxHp: 80 },
    { id: 'cov-s4', type: 'crate', x: 0, z: 8.5, width: 1.5, depth: 1.5, height: 1.4, maxHp: 80 },
  ];

  return layout.map((item) => ({
    ...item,
    hp: item.maxHp,
    destroyed: false,
    respawnTimer: 0,
  }));
}

export function stepStamina(
  combatant: Pick<CombatantState, 'characterId' | 'stamina' | 'maxStamina' | 'exhausted' | 'ultimateActiveTimer'>,
  preset: StaminaPreset,
  isSprinting: boolean,
  wantsDash: boolean,
  dt: number
): { stamina: number; exhausted: boolean; dashed: boolean; speedMultiplier: number } {
  const charSpec = CHARACTERS[combatant.characterId];
  const isPhantomUlt = combatant.characterId === 'phantom' && combatant.ultimateActiveTimer > 0;

  let stamina = combatant.stamina;
  let exhausted = combatant.exhausted;
  let dashed = false;

  if (isPhantomUlt) {
    return {
      stamina: combatant.maxStamina,
      exhausted: false,
      dashed: wantsDash,
      speedMultiplier: wantsDash ? 2.3 : 1.45,
    };
  }

  if (wantsDash && !exhausted && stamina >= preset.dashCost) {
    stamina = Math.max(0, stamina - preset.dashCost);
    dashed = true;
    if (stamina < 8) {
      exhausted = true;
    }
  } else if (isSprinting && !exhausted && stamina > 0) {
    stamina = Math.max(0, stamina - preset.sprintDrainPerSec * dt);
    if (stamina <= 1) {
      stamina = 0;
      exhausted = true;
    }
  } else {
    const regenRate = preset.regenPerSec * charSpec.staminaRegenMultiplier;
    stamina = Math.min(combatant.maxStamina, stamina + regenRate * dt);
    if (exhausted && stamina >= preset.exhaustThreshold) {
      exhausted = false;
    }
  }

  const speedMultiplier = dashed
    ? 2.2
    : isSprinting && !exhausted && stamina > 0
      ? 1.42
      : exhausted
        ? 0.82
        : 1.0;

  return { stamina, exhausted, dashed, speedMultiplier };
}

export function applyCombatDamage(
  target: Pick<CombatantState, 'hp' | 'maxHp' | 'shield' | 'alive'>,
  rawDamage: number
): { hp: number; shield: number; alive: boolean; defeatedNow: boolean; damageDealt: number } {
  if (!target.alive || rawDamage <= 0) {
    return {
      hp: target.hp,
      shield: target.shield,
      alive: target.alive,
      defeatedNow: false,
      damageDealt: 0,
    };
  }

  let remaining = rawDamage;
  let shield = target.shield;
  let hp = target.hp;

  if (shield > 0) {
    const absorbed = Math.min(shield, remaining);
    shield -= absorbed;
    remaining -= absorbed;
  }

  const prevHp = hp;
  hp = Math.max(0, hp - remaining);
  const alive = hp > 0;
  const defeatedNow = prevHp > 0 && hp === 0;

  return {
    hp,
    shield,
    alive,
    defeatedNow,
    damageDealt: rawDamage,
  };
}

export function stepBurnEffect(
  target: Pick<CombatantState, 'hp' | 'maxHp' | 'shield' | 'alive' | 'burnTimer' | 'burnDps'>,
  dt: number
): {
  hp: number;
  shield: number;
  alive: boolean;
  defeatedNow: boolean;
  burnTimer: number;
  burnDamageApplied: number;
} {
  const prevTimer = target.burnTimer ?? 0;
  const dps = target.burnDps ?? 0;
  if (!target.alive || prevTimer <= 0 || dps <= 0 || dt <= 0) {
    return {
      hp: target.hp,
      shield: target.shield,
      alive: target.alive,
      defeatedNow: false,
      burnTimer: target.alive ? Math.max(0, prevTimer) : 0,
      burnDamageApplied: 0,
    };
  }

  const activeDt = Math.min(dt, prevTimer);
  const nextTimer = Math.max(0, prevTimer - dt);
  const dmg = dps * activeDt;
  const res = applyCombatDamage(target, dmg);

  return {
    hp: res.hp,
    shield: res.shield,
    alive: res.alive,
    defeatedNow: res.defeatedNow,
    burnTimer: res.alive ? nextTimer : 0,
    burnDamageApplied: res.damageDealt,
  };
}

export function applyCoverDamage(
  cover: DestructibleCover,
  weapon: WeaponSpec,
  attackerChar: CharacterSpec
): {
  hp: number;
  destroyed: boolean;
  shatteredNow: boolean;
  damageApplied: number;
  grantsPickup: boolean;
  triggersExplosion: boolean;
} {
  if (cover.destroyed) {
    return {
      hp: 0,
      destroyed: true,
      shatteredNow: false,
      damageApplied: 0,
      grantsPickup: false,
      triggersExplosion: false,
    };
  }

  const damageApplied = Math.round(
    weapon.damage * weapon.coverMultiplier * attackerChar.coverDamageMultiplier
  );
  const nextHp = Math.max(0, cover.hp - damageApplied);
  const shatteredNow = cover.hp > 0 && nextHp === 0;

  return {
    hp: nextHp,
    destroyed: nextHp === 0,
    shatteredNow,
    damageApplied,
    grantsPickup: shatteredNow && cover.type === 'crate',
    triggersExplosion: shatteredNow && cover.type === 'pillar',
  };
}

export function getCoverStateLabel(cover: Pick<DestructibleCover, 'hp' | 'maxHp' | 'destroyed'>): 'intact' | 'fractured' | 'critical' | 'destroyed' {
  if (cover.destroyed || cover.hp <= 0) return 'destroyed';
  const ratio = cover.hp / cover.maxHp;
  if (ratio <= 0.35) return 'critical';
  if (ratio <= 0.75) return 'fractured';
  return 'intact';
}

export function resolveCircleAABB(
  px: number,
  pz: number,
  radius: number,
  boxX: number,
  boxZ: number,
  boxW: number,
  boxD: number
): { x: number; z: number; collided: boolean } {
  const halfW = boxW * 0.5;
  const halfD = boxD * 0.5;
  const closestX = Math.max(boxX - halfW, Math.min(px, boxX + halfW));
  const closestZ = Math.max(boxZ - halfD, Math.min(pz, boxZ + halfD));

  const dx = px - closestX;
  const dz = pz - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) {
    return { x: px, z: pz, collided: false };
  }

  const dist = Math.sqrt(distSq);
  if (dist < 0.0001) {
    // Push out along shortest axis
    const penX = halfW - Math.abs(px - boxX) + radius;
    const penZ = halfD - Math.abs(pz - boxZ) + radius;
    if (penX < penZ) {
      return {
        x: px >= boxX ? boxX + halfW + radius : boxX - halfW - radius,
        z: pz,
        collided: true,
      };
    }
    return {
      x: px,
      z: pz >= boxZ ? boxZ + halfD + radius : boxZ - halfD - radius,
      collided: true,
    };
  }

  const overlap = radius - dist;
  return {
    x: px + (dx / dist) * overlap,
    z: pz + (dz / dist) * overlap,
    collided: true,
  };
}

export function computeBotDecision(
  bot: CombatantState,
  target: Pick<CombatantState, 'x' | 'z' | 'alive'>,
  timeSec: number
): {
  moveDirX: number;
  moveDirZ: number;
  aimYaw: number;
  wantsSprint: boolean;
  wantsDash: boolean;
  wantsShoot: boolean;
  startingTelegraph: boolean;
} {
  if (!target.alive) {
    return {
      moveDirX: 0,
      moveDirZ: 0,
      aimYaw: bot.yaw,
      wantsSprint: false,
      wantsDash: false,
      wantsShoot: false,
      startingTelegraph: false,
    };
  }

  const dx = target.x - bot.x;
  const dz = target.z - bot.z;
  const dist = Math.hypot(dx, dz) || 0.001;
  const toTargetX = dx / dist;
  const toTargetZ = dz / dist;
  const perpX = -toTargetZ;
  const perpZ = toTargetX;

  const aimYaw = Math.atan2(-dx, -dz);
  const archetype = bot.archetype || 'rusher';

  if (archetype === 'rusher') {
    // Aggressive close-range rusher: charges in and weaves slightly
    const weave = Math.sin(timeSec * 3.2 + bot.x * 0.3) * 0.4;
    const moveDirX = dist > 5.5 ? toTargetX + perpX * weave : perpX * 0.85;
    const moveDirZ = dist > 5.5 ? toTargetZ + perpZ * weave : perpZ * 0.85;
    const len = Math.hypot(moveDirX, moveDirZ) || 1;
    return {
      moveDirX: moveDirX / len,
      moveDirZ: moveDirZ / len,
      aimYaw,
      wantsSprint: dist > 10,
      wantsDash: dist > 7 && dist < 13 && bot.stamina >= 45,
      wantsShoot: dist < 19,
      startingTelegraph: false,
    };
  }

  if (archetype === 'kiter') {
    // Long-range marksman: backs away if target is < 15m, advances if > 24m, strafes in sweet spot
    let radial = 0;
    if (dist < 14) radial = -0.9;
    else if (dist > 23) radial = 0.75;
    const strafeSign = Math.sin(timeSec * 1.4) >= 0 ? 1 : -1;
    const mx = toTargetX * radial + perpX * 0.65 * strafeSign;
    const mz = toTargetZ * radial + perpZ * 0.65 * strafeSign;
    const len = Math.hypot(mx, mz) || 1;
    const inRange = dist < 42;
    return {
      moveDirX: mx / len,
      moveDirZ: mz / len,
      aimYaw,
      wantsSprint: dist < 10,
      wantsDash: dist < 7.5 && bot.stamina >= 40,
      wantsShoot: inRange && bot.telegraphTimer <= 0.05,
      startingTelegraph: inRange && bot.telegraphTimer <= 0,
    };
  }

  // 'orbiter': mid-range tactical flanker that orbits around player at 11-16m
  const orbitRadial = dist > 15 ? 0.55 : dist < 9.5 ? -0.55 : 0;
  const orbitDir = (bot.id.charCodeAt(bot.id.length - 1) % 2 === 0 ? 1 : -1);
  const mx = toTargetX * orbitRadial + perpX * 0.9 * orbitDir;
  const mz = toTargetZ * orbitRadial + perpZ * 0.9 * orbitDir;
  const len = Math.hypot(mx, mz) || 1;

  return {
    moveDirX: mx / len,
    moveDirZ: mz / len,
    aimYaw,
    wantsSprint: false,
    wantsDash: false,
    wantsShoot: dist < 30,
    startingTelegraph: false,
  };
}
