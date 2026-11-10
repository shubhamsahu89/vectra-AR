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
  const receiverLen = weaponId === 'railgun' ? 0.68 : weaponId === 'scattergun' ? 0.52 : 0.58;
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

  // 5. Helmet & Visor
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.42, 0.44),
    armorMat
  );
  head.position.set(0, 1.72, 0);
  head.castShadow = true;
  root.add(head);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.13, 0.47),
    visorMat
  );
  visor.position.set(0, 1.74, -0.02);
  root.add(visor);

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
