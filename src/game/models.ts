import * as THREE from 'three';
import {
  CHARACTERS,
  SKINS,
  CharacterId,
  WeaponId,
  SkinId,
  CoverType,
} from './rules';

export function createGridTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
  ctx.lineWidth = 1;
  for (let i = 64; i < 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  // Corner AR fiducial crosshairs
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 14);
  ctx.lineTo(0, 0);
  ctx.lineTo(14, 0);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(26, 26);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

export function createBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = '#9a9a9a';
  for (let y = 0; y < 128; y += 16) {
    ctx.fillRect(0, y, 128, 2);
  }
  ctx.strokeStyle = '#606060';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, 120, 120);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

const sharedContactGeo = new THREE.CircleGeometry(0.85, 20);
const sharedContactMat = new THREE.MeshBasicMaterial({
  color: 0x000000,
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
});

export function createWeaponMesh(weaponId: WeaponId, skinId: SkinId): THREE.Group {
  const skin = SKINS[skinId] || SKINS.obsidian_gold;
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: skin.bodyHex,
    roughness: Math.min(0.9, skin.roughness + 0.3),
    metalness: Math.max(0.2, skin.metalness - 0.3),
  });

  const barrelMat = new THREE.MeshStandardMaterial({
    color: skin.barrelHex,
    roughness: skin.roughness,
    metalness: skin.metalness,
  });

  const emissiveMat = new THREE.MeshStandardMaterial({
    color: skin.accentHex,
    emissive: skin.emissiveHex,
    emissiveIntensity: 1.6,
    roughness: 0.15,
    metalness: 0.5,
  });

  // 1. Primary Receiver Hull
  const receiverLen =
    weaponId === 'railgun'
      ? 0.68
      : weaponId === 'flamethrower'
        ? 0.62
        : weaponId === 'scattergun'
          ? 0.52
          : 0.58;
  const receiver = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.14, receiverLen),
    bodyMat
  );
  receiver.position.set(0, 0, 0);
  receiver.castShadow = true;
  group.add(receiver);

  // 2. Barrel Shroud / Assembly
  if (weaponId === 'carbine') {
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.032, 0.46, 12),
      barrelMat
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.42);
    group.add(barrel);
  } else if (weaponId === 'scattergun') {
    // Twin over-under breach barrels
    const topBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.034, 0.036, 0.42, 12),
      barrelMat
    );
    topBarrel.rotation.x = Math.PI / 2;
    topBarrel.position.set(0, 0.035, -0.36);
    const botBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.032, 0.38, 12),
      barrelMat
    );
    botBarrel.rotation.x = Math.PI / 2;
    botBarrel.position.set(0, -0.02, -0.34);
    group.add(topBarrel, botBarrel);
  } else if (weaponId === 'flamethrower') {
    // Wide thermal barrel shroud + flared igniter nozzle + underslung pressurized fuel tank + pilot flame
    const shroud = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.052, 0.52, 12),
      barrelMat
    );
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(0, 0.02, -0.42);
    group.add(shroud);

    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.064, 0.042, 0.12, 12),
      bodyMat
    );
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, 0.02, -0.68);
    group.add(nozzle);

    const tankMat = new THREE.MeshStandardMaterial({
      color: 0xea580c,
      roughness: 0.32,
      metalness: 0.65,
    });
    const fuelTank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.068, 0.42, 14),
      tankMat
    );
    fuelTank.rotation.x = Math.PI / 2;
    fuelTank.position.set(0, -0.1, -0.22);
    group.add(fuelTank);

    const pilotFlameMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xff6b00,
      emissiveIntensity: 2.6,
      roughness: 0.1,
    });
    const pilotFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.034, 0.12, 8),
      pilotFlameMat
    );
    pilotFlame.rotation.x = -Math.PI / 2;
    pilotFlame.position.set(0, -0.02, -0.78);
    group.add(pilotFlame);
  } else {
    // Railgun twin magnetic rails + glowing core
    const leftRail = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.05, 0.64),
      barrelMat
    );
    leftRail.position.set(-0.045, 0.015, -0.48);
    const rightRail = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.05, 0.64),
      barrelMat
    );
    rightRail.position.set(0.045, 0.015, -0.48);
    group.add(leftRail, rightRail);
  }

  // 3. Holographic Optic Sight
  const opticFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 0.06, 0.14),
    barrelMat
  );
  opticFrame.position.set(0, 0.1, -0.05);
  group.add(opticFrame);

  // 4. Energy Core Strip (Accent)
  const coreStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.118, 0.028, receiverLen * 0.72),
    emissiveMat
  );
  coreStrip.position.set(0, 0.02, -0.08);
  group.add(coreStrip);

  // 5. Angled Magazine / Power Cell
  const mag = new THREE.Mesh(
    new THREE.BoxGeometry(0.065, 0.18, 0.09),
    barrelMat
  );
  mag.position.set(0, -0.12, -0.08);
  mag.rotation.x = 0.22;
  group.add(mag);

  // 6. Tactical Stock
  const stock = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, 0.11, 0.22),
    bodyMat
  );
  stock.position.set(0, -0.015, receiverLen * 0.5 + 0.08);
  group.add(stock);

  return group;
}

export function createOperativeMesh(
  characterId: CharacterId,
  weaponId: WeaponId,
  skinId: SkinId,
  isBot: boolean
): THREE.Group {
  const charSpec = CHARACTERS[characterId] || CHARACTERS.vanguard;
  const skin = SKINS[skinId] || SKINS.obsidian_gold;
  const root = new THREE.Group();

  // Contact shadow disc grounded at y = 0.015
  const contactShadow = new THREE.Mesh(sharedContactGeo, sharedContactMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  const armorMat = new THREE.MeshStandardMaterial({
    color: isBot ? 0x1e293b : skin.bodyHex,
    roughness: 0.65,
    metalness: 0.35,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: isBot ? charSpec.primaryColor : skin.barrelHex,
    roughness: 0.25,
    metalness: 0.82,
  });

  const visorMat = new THREE.MeshStandardMaterial({
    color: charSpec.primaryColor,
    emissive: charSpec.primaryColor,
    emissiveIntensity: 1.8,
    roughness: 0.15,
    metalness: 0.6,
  });

  // 1. Legs (Left & Right)
  const legGeo = new THREE.BoxGeometry(0.24, 0.72, 0.26);
  const leftLeg = new THREE.Mesh(legGeo, armorMat);
  leftLeg.position.set(-0.18, 0.36, 0);
  leftLeg.castShadow = true;
  leftLeg.name = 'leftLeg';

  const rightLeg = new THREE.Mesh(legGeo, armorMat);
  rightLeg.position.set(0.18, 0.36, 0);
  rightLeg.castShadow = true;
  rightLeg.name = 'rightLeg';
  root.add(leftLeg, rightLeg);

  // 2. Torso Chassis
  const torsoWidth = characterId === 'bastion' ? 0.78 : characterId === 'phantom' ? 0.56 : 0.68;
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(torsoWidth, 0.76, 0.42),
    armorMat
  );
  torso.position.set(0, 1.1, 0);
  torso.castShadow = true;
  torso.name = 'torso';
  root.add(torso);

  // 3. Chest Reactor Core
  const chestPlate = new THREE.Mesh(
    new THREE.BoxGeometry(torsoWidth * 0.72, 0.34, 0.46),
    trimMat
  );
  chestPlate.position.set(0, 1.18, 0);
  root.add(chestPlate);

  const reactorCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.48, 12),
    visorMat
  );
  reactorCore.rotation.x = Math.PI / 2;
  reactorCore.position.set(0, 1.18, 0);
  root.add(reactorCore);

  // 4. Shoulder Pauldrons (varied silhouette by CharacterId)
  const pauldronScale = characterId === 'bastion' ? 1.25 : characterId === 'phantom' ? 0.8 : 1.0;
  const pauldronGeo = new THREE.BoxGeometry(0.26 * pauldronScale, 0.28 * pauldronScale, 0.44);
  const leftPauldron = new THREE.Mesh(pauldronGeo, trimMat);
  leftPauldron.position.set(-(torsoWidth * 0.5 + 0.12), 1.34, 0);
  const rightPauldron = new THREE.Mesh(pauldronGeo, trimMat);
  rightPauldron.position.set(torsoWidth * 0.5 + 0.12, 1.34, 0);
  root.add(leftPauldron, rightPauldron);

  // 5. Sculpted Head, Open-Front Tactical Helmet & Stylized Character Face (Facing -Z)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.72, 0);
  headGroup.name = 'headGroup';

  const skinToneHex = isBot
    ? 0x334155
    : characterId === 'vanguard'
      ? 0xe8b896
      : characterId === 'phantom'
        ? 0xf0d2be
        : 0xc28963;

  const faceMat = new THREE.MeshStandardMaterial({
    color: skinToneHex,
    roughness: isBot ? 0.35 : 0.68,
    metalness: isBot ? 0.65 : 0.04,
  });

  // Inner sculpted face/head block
  const faceCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.38, 0.36),
    faceMat
  );
  faceCore.castShadow = true;
  headGroup.add(faceCore);

  // Open-front helmet shell (crown + back + side ear-comm cheek guards)
  const helmetCrown = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.14, 0.44),
    armorMat
  );
  helmetCrown.position.set(0, 0.16, 0.02);
  helmetCrown.castShadow = true;
  headGroup.add(helmetCrown);

  const helmetBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.36, 0.18),
    armorMat
  );
  helmetBack.position.set(0, 0.02, 0.15);
  headGroup.add(helmetBack);

  const sideGuardGeo = new THREE.BoxGeometry(0.07, 0.28, 0.26);
  const leftGuard = new THREE.Mesh(sideGuardGeo, trimMat);
  leftGuard.position.set(-0.2, 0.01, 0.04);
  const rightGuard = new THREE.Mesh(sideGuardGeo, trimMat);
  rightGuard.position.set(0.2, 0.01, 0.04);
  headGroup.add(leftGuard, rightGuard);

  // Forehead tactical brow crest
  const foreheadCrest = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.055, 0.08),
    visorMat
  );
  foreheadCrest.position.set(0, 0.175, -0.19);
  headGroup.add(foreheadCrest);

  // Expressive Eyes (Sclera + Glowing Iris + Pupils on -Z front face)
  const scleraMat = new THREE.MeshStandardMaterial({
    color: isBot ? 0x0f172a : 0xf8fafc,
    roughness: 0.2,
    metalness: 0.1,
  });
  const irisColor = isBot
    ? 0xef4444
    : characterId === 'vanguard'
      ? 0xf59e0b
      : characterId === 'phantom'
        ? 0x38bdf8
        : 0x34d399;
  const irisMat = new THREE.MeshStandardMaterial({
    color: irisColor,
    emissive: irisColor,
    emissiveIntensity: isBot ? 2.2 : 1.1,
    roughness: 0.15,
  });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x090d16 });
  const browMat = new THREE.MeshStandardMaterial({
    color: isBot ? 0x0f172a : characterId === 'phantom' ? 0x1e293b : 0x291d16,
    roughness: 0.75,
  });

  const eyeOffsets = [-0.082, 0.082];
  eyeOffsets.forEach((ex, idx) => {
    const sclera = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.052, 0.02), scleraMat);
    sclera.position.set(ex, 0.028, -0.184);
    headGroup.add(sclera);

    const iris = new THREE.Mesh(
      new THREE.BoxGeometry(isBot ? 0.068 : 0.046, isBot ? 0.036 : 0.042, 0.024),
      irisMat
    );
    iris.position.set(ex, 0.026, -0.188);
    headGroup.add(iris);

    if (!isBot) {
      const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.024, 0.026), pupilMat);
      pupil.position.set(ex, 0.026, -0.191);
      headGroup.add(pupil);
    }

    // Angled expressive eyebrow
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.022, 0.026), browMat);
    brow.position.set(ex, 0.072, -0.188);
    const tilt = isBot ? 0.24 : characterId === 'bastion' ? 0.18 : 0.12;
    brow.rotation.z = idx === 0 ? -tilt : tilt;
    headGroup.add(brow);
  });

  // Phantom cyber-reticle monocle ring over left eye
  if (!isBot && characterId === 'phantom') {
    const reticle = new THREE.Mesh(
      new THREE.RingGeometry(0.048, 0.062, 14),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
    );
    reticle.position.set(-0.082, 0.028, -0.198);
    headGroup.add(reticle);
  }

  // Sculpted Nose Bridge
  const nose = new THREE.Mesh(
    new THREE.BoxGeometry(0.036, 0.065, 0.035),
    faceMat
  );
  nose.position.set(0, -0.022, -0.192);
  headGroup.add(nose);

  // Mouth / Half-Face Mask / Bot Vocalizer
  if (isBot) {
    const ventMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xef4444,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.048, 0.025), armorMat);
    grille.position.set(0, -0.105, -0.186);
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.016, 0.03), ventMat);
    slit.position.set(0, -0.105, -0.19);
    headGroup.add(grille, slit);
  } else if (characterId === 'phantom') {
    // Sleek stealth tactical half-mask
    const stealthMask = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.12, 0.05),
      armorMat
    );
    stealthMask.position.set(0, -0.1, -0.182);
    const maskAccent = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.056), visorMat);
    maskAccent.position.set(0, -0.115, -0.186);
    headGroup.add(stealthMask, maskAccent);
  } else {
    // Expressive mouth & chin guard
    const mouthMat = new THREE.MeshStandardMaterial({
      color: characterId === 'vanguard' ? 0x7c3a2d : 0x5c2c22,
      roughness: 0.7,
    });
    const mouth = new THREE.Mesh(
      new THREE.BoxGeometry(characterId === 'vanguard' ? 0.1 : 0.09, 0.02, 0.022),
      mouthMat
    );
    mouth.position.set(characterId === 'vanguard' ? 0.008 : 0, -0.102, -0.184);
    if (characterId === 'vanguard') {
      mouth.rotation.z = 0.08; // Confident tactical smirk
    }
    headGroup.add(mouth);

    if (characterId === 'bastion') {
      const chinGuard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.065, 0.08), trimMat);
      chinGuard.position.set(0, -0.165, -0.16);
      headGroup.add(chinGuard);
    }
  }

  root.add(headGroup);

  // 6. Character-Specific Dorsal Pack / Silhouette Crest
  if (characterId === 'vanguard') {
    const leftWing = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.24), trimMat);
    leftWing.position.set(-0.22, 1.36, 0.28);
    leftWing.rotation.z = 0.25;
    const rightWing = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.24), trimMat);
    rightWing.position.set(0.22, 1.36, 0.28);
    rightWing.rotation.z = -0.25;
    root.add(leftWing, rightWing);
  } else if (characterId === 'phantom') {
    const bladeCrest = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.34), visorMat);
    bladeCrest.position.set(0, 1.45, 0.28);
    bladeCrest.rotation.x = -0.35;
    root.add(bladeCrest);
  } else {
    // Bastion shoulder mortar pod
    const mortarPod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.52, 10), trimMat);
    mortarPod.rotation.x = Math.PI / 4;
    mortarPod.position.set(-0.34, 1.68, 0.18);
    root.add(mortarPod);
  }

  // 7. Equipped Weapon in Right Hand
  const weaponGroup = createWeaponMesh(weaponId, skinId);
  weaponGroup.position.set(torsoWidth * 0.5 + 0.16, 1.05, -0.28);
  weaponGroup.name = 'equippedWeapon';
  root.add(weaponGroup);

  // 8. Ultimate Aura Ring (visible when ultimateActiveTimer > 0)
  const ultRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.15, 24),
    new THREE.MeshBasicMaterial({
      color: charSpec.primaryColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    })
  );
  ultRing.rotation.x = -Math.PI / 2;
  ultRing.position.y = 0.04;
  ultRing.visible = false;
  ultRing.name = 'ultRing';
  root.add(ultRing);

  // 9. Telegraph Laser / Ring for AI Bots
  const telegraphBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 22, 6),
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.75,
    })
  );
  telegraphBeam.rotation.x = Math.PI / 2;
  telegraphBeam.position.set(0, 1.35, -11);
  telegraphBeam.visible = false;
  telegraphBeam.name = 'telegraphBeam';
  root.add(telegraphBeam);

  // 10. Burning Status Flame Aura (visible when ignited by Flamethrower)
  const burnFlames = new THREE.Group();
  burnFlames.name = 'burnFlames';
  burnFlames.visible = false;
  const outerFlameMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.85,
  });
  const innerFlameMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.92,
  });
  const flameOffsets: Array<[number, number, number, number]> = [
    [0, 1.25, 0, 1.0],
    [-0.3, 1.05, -0.15, 0.72],
    [0.3, 1.1, 0.15, 0.78],
  ];
  for (const [fx, fy, fz, sc] of flameOffsets) {
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.28 * sc, 0.78 * sc, 7), outerFlameMat);
    outer.position.set(fx, fy, fz);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.15 * sc, 0.52 * sc, 6), innerFlameMat);
    inner.position.set(fx, fy - 0.05, fz);
    burnFlames.add(outer, inner);
  }
  root.add(burnFlames);

  return root;
}

export function createCoverMesh(
  type: CoverType,
  width: number,
  height: number,
  depth: number,
  bumpMap: THREE.Texture
): THREE.Group {
  const group = new THREE.Group();

  const baseMat = new THREE.MeshStandardMaterial({
    color: type === 'crate' ? 0x1e293b : type === 'pillar' ? 0x0f172a : 0x334155,
    roughness: 0.75,
    metalness: 0.25,
    bumpMap,
    bumpScale: 0.03,
  });

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.35,
    metalness: 0.8,
  });

  const accentColor = type === 'pillar' ? 0xef4444 : type === 'crate' ? 0x10b981 : 0xf59e0b;
  const emissiveMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.5,
  });

  if (type === 'barricade') {
    // 1. Main ballistic concrete wall
    const mainSlab = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.94, height * 0.86, depth * 0.88),
      baseMat
    );
    mainSlab.position.y = height * 0.43;
    mainSlab.castShadow = true;
    mainSlab.receiveShadow = true;
    mainSlab.name = 'mainPart';
    group.add(mainSlab);

    // 2. Heavy steel footing plinth
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(width, height * 0.18, depth),
      frameMat
    );
    plinth.position.y = height * 0.09;
    plinth.receiveShadow = true;
    group.add(plinth);

    // 3. Top angled deflector cap
    const topCap = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.98, height * 0.14, depth * 0.95),
      frameMat
    );
    topCap.position.y = height * 0.93;
    topCap.name = 'topCap';
    group.add(topCap);

    // 4. Emissive tactical hazard strip
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.85, 0.09, depth * 0.92),
      emissiveMat
    );
    strip.position.y = height * 0.72;
    strip.name = 'coreGlow';
    group.add(strip);
  } else if (type === 'pillar') {
    // Volatile Ion Reactor Pillar
    const radius = width * 0.48;
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, height * 0.92, 8),
      emissiveMat
    );
    core.position.y = height * 0.48;
    core.name = 'coreGlow';
    group.add(core);

    const lowerCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius * 1.08, height * 0.34, 8),
      baseMat
    );
    lowerCollar.position.y = height * 0.17;
    lowerCollar.castShadow = true;
    lowerCollar.name = 'mainPart';
    group.add(lowerCollar);

    const upperCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 1.02, radius * 0.95, height * 0.34, 8),
      baseMat
    );
    upperCollar.position.y = height * 0.83;
    upperCollar.castShadow = true;
    upperCollar.name = 'topCap';
    group.add(upperCollar);

    const midRing = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 1.06, radius * 1.06, 0.18, 8),
      frameMat
    );
    midRing.position.y = height * 0.5;
    group.add(midRing);
  } else {
    // Tactical Supply Crate (drops nanite heal + ult boost)
    const crateBox = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.9, height * 0.88, depth * 0.9),
      baseMat
    );
    crateBox.position.y = height * 0.44;
    crateBox.castShadow = true;
    crateBox.name = 'mainPart';
    group.add(crateBox);

    const frameTop = new THREE.Mesh(
      new THREE.BoxGeometry(width, height * 0.14, depth),
      frameMat
    );
    frameTop.position.y = height * 0.93;
    frameTop.name = 'topCap';
    group.add(frameTop);

    const naniteBand = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.96, 0.12, depth * 0.96),
      emissiveMat
    );
    naniteBand.position.y = height * 0.5;
    naniteBand.name = 'coreGlow';
    group.add(naniteBand);
  }

  return group;
}
