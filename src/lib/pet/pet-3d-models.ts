import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type { PetEmotion, PetSpecies } from "./pet-engine";

export type PetAnimationInput = {
  emotion: PetEmotion;
  isWalking: boolean;
  walkSpeed: number; // 0..1 normalized
  time: number; // seconds
  isDragging: boolean;
  dragVelocityX: number;
  interaction: "none" | "pet" | "feed" | "play" | "tease" | "dizzy";
  interactionTime: number; // 0..1 progress
  headLookX: number; // -1..1
  headLookY: number; // -1..1
};

export type PetRig = {
  species: PetSpecies;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftEar?: THREE.Object3D;
  rightEar?: THREE.Object3D;
  leftEyebrow?: THREE.Object3D;
  rightEyebrow?: THREE.Object3D;
  leftEyelid: THREE.Mesh;
  rightEyelid: THREE.Mesh;
  mouthSmile?: THREE.Object3D;
  mouthSad?: THREE.Object3D;
  tongue?: THREE.Object3D;
  upperBeak?: THREE.Object3D;
  lowerBeak?: THREE.Object3D;
  tail?: THREE.Object3D;
  frontLeftLeg?: THREE.Object3D;
  frontRightLeg?: THREE.Object3D;
  backLeftLeg?: THREE.Object3D;
  backRightLeg?: THREE.Object3D;
  leftFlipper?: THREE.Object3D;
  rightFlipper?: THREE.Object3D;
  shadowMesh: THREE.Mesh;
  baseHeadY: number;
  baseBodyY: number;
  dispose: () => void;
};

// ---------------------------------------------------------------------------
// Procedural Fur & Coat Canvas Textures
// ---------------------------------------------------------------------------

function createFurTexture(
  baseHex: string,
  accentHex: string,
  options?: { stripes?: boolean; speckle?: number; size?: number },
): THREE.CanvasTexture {
  const size = options?.size ?? 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return new THREE.CanvasTexture(canvas);
  }

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  if (options?.stripes) {
    // Organic vertical tabby stripes running over spine/flanks and forehead
    ctx.fillStyle = accentHex;
    for (let i = 0; i < 10; i++) {
      const x = (i / 10) * size;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      for (let y = 0; y <= size; y += 16) {
        const wave = Math.sin((y / size) * Math.PI * 3 + i) * 7;
        ctx.lineTo(x + wave, y);
      }
      for (let y = size; y >= 0; y -= 16) {
        const wave = Math.sin((y / size) * Math.PI * 3 + i) * 7;
        ctx.lineTo(x + 9 + wave, y);
      }
      ctx.closePath();
      ctx.globalAlpha = 0.45;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Soft fibrous fur strokes for plush PBR warmth
  const count = options?.speckle ?? 2200;
  for (let i = 0; i < count; i++) {
    const x = ((i * 73) % size);
    const y = ((i * 137 + (i % 19) * 11) % size);
    const len = 3 + (i % 5);
    ctx.strokeStyle = i % 2 === 0 ? accentHex : "#ffffff";
    ctx.globalAlpha = i % 2 === 0 ? 0.14 : 0.1;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + ((i % 3) - 1) * 1.5, y + len);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createPenguinBodyTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new THREE.CanvasTexture(canvas);

  // Dark slate plumage base
  ctx.fillStyle = "#353841";
  ctx.fillRect(0, 0, size, size);

  // Soft snowy front belly oval (centered at u = 0.5 in SphereGeometry with phiStart)
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.58,
    size * 0.05,
    size * 0.5,
    size * 0.58,
    size * 0.28,
  );
  grad.addColorStop(0, "#f7f5f0");
  grad.addColorStop(0.82, "#efece4");
  grad.addColorStop(1, "rgba(239, 236, 228, 0)");

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(size * 0.5, size * 0.58, size * 0.21, size * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle plumage strokes
  for (let i = 0; i < 1600; i++) {
    const x = (i * 97) % size;
    const y = (i * 151) % size;
    ctx.strokeStyle = "#ffffff";
    ctx.globalAlpha = 0.05;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + 4);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPandaBodyTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new THREE.CanvasTexture(canvas);

  // Creamy white fur base
  ctx.fillStyle = "#f2eee4";
  ctx.fillRect(0, 0, size, size);

  // Black shoulder saddle band across upper torso (matches turnaround front & rear)
  ctx.fillStyle = "#1d1e24";
  ctx.fillRect(0, size * 0.14, size, size * 0.32);

  // Soft fur feathering along transition
  for (let i = 0; i < 2400; i++) {
    const x = (i * 89) % size;
    const y = (i * 143) % size;
    ctx.strokeStyle = y > size * 0.14 && y < size * 0.46 ? "#363842" : "#dfd9cc";
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + ((i % 3) - 1), y + 4);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// Shared Anatomical Helpers
// ---------------------------------------------------------------------------

function makeStandardMat(
  color: THREE.ColorRepresentation,
  opts?: { roughness?: number; metalness?: number; map?: THREE.Texture },
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts?.roughness ?? 0.84,
    metalness: opts?.metalness ?? 0.02,
    map: opts?.map,
  });
}

function createExpressiveEye(
  irisColor: number,
  radius: number,
  eyelidMat: THREE.Material,
): { group: THREE.Group; eyelid: THREE.Mesh } {
  const group = new THREE.Group();

  // Sclera / Dark Outer Ring
  const eyeBall = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 24, 24),
    new THREE.MeshStandardMaterial({
      color: 0x161210,
      roughness: 0.18,
      metalness: 0.08,
    }),
  );
  group.add(eyeBall);

  // Warm Iris Dome slightly forward
  const iris = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.84, 20, 20),
    new THREE.MeshStandardMaterial({
      color: irisColor,
      roughness: 0.22,
      metalness: 0.05,
    }),
  );
  iris.position.set(0, 0, radius * 0.2);
  group.add(iris);

  // Deep Pupil
  const pupil = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.56, 18, 18),
    new THREE.MeshStandardMaterial({
      color: 0x09080a,
      roughness: 0.12,
      metalness: 0.1,
    }),
  );
  pupil.position.set(0, 0, radius * 0.48);
  group.add(pupil);

  // Specular Catchlight (brings 3D eyes to life!)
  const glint = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.24, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  );
  glint.position.set(radius * 0.28, radius * 0.3, radius * 0.85);
  group.add(glint);

  const miniGlint = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.11, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  );
  miniGlint.position.set(-radius * 0.22, -radius * 0.18, radius * 0.86);
  group.add(miniGlint);

  // Upper Eyelid cap for blinking, sleepy, and sad expressions
  const eyelidGeo = new THREE.SphereGeometry(
    radius * 1.07,
    20,
    14,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.55,
  );
  const eyelid = new THREE.Mesh(eyelidGeo, eyelidMat);
  eyelid.rotation.x = -Math.PI * 0.52;
  group.add(eyelid);

  return { group, eyelid };
}

function createPawLeg(
  legMat: THREE.Material,
  pawMat: THREE.Material,
  height: number,
  radius: number,
): THREE.Group {
  const leg = new THREE.Group();

  const limb = new THREE.Mesh(
    new THREE.CapsuleGeometry(radius, Math.max(0.08, height - radius * 2), 10, 18),
    legMat,
  );
  limb.position.y = -height * 0.48;
  limb.castShadow = true;
  leg.add(limb);

  const foot = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.15, 18, 14),
    pawMat,
  );
  foot.scale.set(1.05, 0.72, 1.32);
  foot.position.set(0, -height + radius * 0.45, radius * 0.24);
  foot.castShadow = true;
  leg.add(foot);

  // 3 subtle sculpted toes matching the turnaround sheets
  for (let i = -1; i <= 1; i++) {
    const toe = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 0.35, 10, 10),
      pawMat,
    );
    toe.position.set(i * radius * 0.44, -height + radius * 0.36, radius * 1.15);
    leg.add(toe);
  }

  return leg;
}

function createCurvedMouth(color: number, width: number, flipSad = false): THREE.Mesh {
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-width, flipSad ? -0.025 : 0.025, 0),
    new THREE.Vector3(0, flipSad ? 0.028 : -0.032, 0.015),
    new THREE.Vector3(width, flipSad ? -0.025 : 0.025, 0),
  );
  const geo = new THREE.TubeGeometry(curve, 16, 0.014, 8, false);
  return new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color, roughness: 0.5 }),
  );
}

function createContactShadow(): THREE.Mesh {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.05,
      size / 2,
      size / 2,
      size * 0.48,
    );
    grad.addColorStop(0, "rgba(0,0,0,0.48)");
    grad.addColorStop(0.65, "rgba(0,0,0,0.18)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.55), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.01;
  return mesh;
}

function disposeGroupResources(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial && m.map) {
          m.map.dispose();
        }
        if (m instanceof THREE.MeshBasicMaterial && m.map) {
          m.map.dispose();
        }
        m.dispose();
      }
    }
  });
}

// ---------------------------------------------------------------------------
// 1. PANDA 3D MODEL (from 3D CHARACTER MODEL: PANDA)
// ---------------------------------------------------------------------------

function buildPandaRig(): PetRig {
  const root = new THREE.Group();
  root.name = "PandaPet";
  const shadowMesh = createContactShadow();
  root.add(shadowMesh);

  const whiteTex = createFurTexture("#f2eee4", "#ded8cb", { speckle: 1800 });
  const bodyTex = createPandaBodyTexture();
  const blackTex = createFurTexture("#1e1f26", "#31333d", { speckle: 1400 });

  const whiteMat = makeStandardMat(0xffffff, { map: whiteTex, roughness: 0.88 });
  const bodyMat = makeStandardMat(0xffffff, { map: bodyTex, roughness: 0.88 });
  const blackMat = makeStandardMat(0xffffff, { map: blackTex, roughness: 0.86 });
  const noseMat = makeStandardMat(0x1b191d, { roughness: 0.35 });

  const bodyGroup = new THREE.Group();
  const baseBodyY = 0.56;
  bodyGroup.position.y = baseBodyY;
  root.add(bodyGroup);

  // Chubby panda torso
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.45, 32, 26), bodyMat);
  torso.scale.set(1.02, 0.94, 1.24);
  torso.rotation.y = Math.PI * 0.5;
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Round white tail
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 16), whiteMat);
  tail.position.set(0, 0.04, -0.56);
  bodyGroup.add(tail);

  // 4 sturdy black legs
  const frontLeftLeg = createPawLeg(blackMat, blackMat, 0.44, 0.145);
  frontLeftLeg.position.set(-0.23, -0.1, 0.25);
  const frontRightLeg = createPawLeg(blackMat, blackMat, 0.44, 0.145);
  frontRightLeg.position.set(0.23, -0.1, 0.25);
  const backLeftLeg = createPawLeg(blackMat, blackMat, 0.42, 0.15);
  backLeftLeg.position.set(-0.23, -0.1, -0.26);
  const backRightLeg = createPawLeg(blackMat, blackMat, 0.42, 0.15);
  backRightLeg.position.set(0.23, -0.1, -0.26);
  bodyGroup.add(frontLeftLeg, frontRightLeg, backLeftLeg, backRightLeg);

  // Head
  const headGroup = new THREE.Group();
  const baseHeadY = 0.46;
  headGroup.position.set(0, baseHeadY, 0.36);
  bodyGroup.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.47, 34, 28), whiteMat);
  cranium.scale.set(1.08, 0.96, 0.98);
  cranium.castShadow = true;
  headGroup.add(cranium);

  // Muzzle puff
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.2, 22, 18), whiteMat);
  muzzle.scale.set(1.18, 0.85, 0.95);
  muzzle.position.set(0, -0.09, 0.38);
  headGroup.add(muzzle);

  // Fluffy round black ears
  const earGeo = new THREE.SphereGeometry(0.155, 22, 18);
  const leftEar = new THREE.Group();
  leftEar.position.set(-0.36, 0.36, -0.02);
  const leftEarMesh = new THREE.Mesh(earGeo, blackMat);
  leftEarMesh.scale.set(1, 1, 0.68);
  leftEar.add(leftEarMesh);
  headGroup.add(leftEar);

  const rightEar = new THREE.Group();
  rightEar.position.set(0.36, 0.36, -0.02);
  const rightEarMesh = new THREE.Mesh(earGeo, blackMat);
  rightEarMesh.scale.set(1, 1, 0.68);
  rightEar.add(rightEarMesh);
  headGroup.add(rightEar);

  // Signature tilted dark eye patches
  const patchGeo = new THREE.SphereGeometry(0.145, 20, 18);
  const leftPatch = new THREE.Mesh(patchGeo, blackMat);
  leftPatch.scale.set(0.95, 1.18, 0.35);
  leftPatch.position.set(-0.18, 0.05, 0.4);
  leftPatch.rotation.set(-0.08, -0.28, 0.25);
  headGroup.add(leftPatch);

  const rightPatch = new THREE.Mesh(patchGeo, blackMat);
  rightPatch.scale.set(0.95, 1.18, 0.35);
  rightPatch.position.set(0.18, 0.05, 0.4);
  rightPatch.rotation.set(-0.08, 0.28, -0.25);
  headGroup.add(rightPatch);

  // Expressive warm brown eyes
  const leftEye = createExpressiveEye(0x4b2e1b, 0.072, blackMat);
  leftEye.group.position.set(-0.175, 0.06, 0.44);
  leftEye.group.rotation.y = -0.2;
  headGroup.add(leftEye.group);

  const rightEye = createExpressiveEye(0x4b2e1b, 0.072, blackMat);
  rightEye.group.position.set(0.175, 0.06, 0.44);
  rightEye.group.rotation.y = 0.2;
  headGroup.add(rightEye.group);

  // Nose + smile / sad mouth
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 14), noseMat);
  nose.scale.set(1.3, 0.88, 0.85);
  nose.position.set(0, -0.03, 0.55);
  headGroup.add(nose);

  const mouthSmile = createCurvedMouth(0x1f1b1e, 0.1);
  mouthSmile.position.set(0, -0.13, 0.52);
  headGroup.add(mouthSmile);

  const mouthSad = createCurvedMouth(0x1f1b1e, 0.09, true);
  mouthSad.position.set(0, -0.145, 0.52);
  mouthSad.visible = false;
  headGroup.add(mouthSad);

  return {
    species: "panda",
    root,
    bodyGroup,
    headGroup,
    leftEar,
    rightEar,
    leftEyelid: leftEye.eyelid,
    rightEyelid: rightEye.eyelid,
    mouthSmile,
    mouthSad,
    tail,
    frontLeftLeg,
    frontRightLeg,
    backLeftLeg,
    backRightLeg,
    shadowMesh,
    baseHeadY,
    baseBodyY,
    dispose: () => disposeGroupResources(root),
  };
}

// ---------------------------------------------------------------------------
// 2. CAT (KITTEN) 3D MODEL (from 3D CHARACTER MODEL: CAT (KITTEN))
// ---------------------------------------------------------------------------

function buildKittenRig(): PetRig {
  const root = new THREE.Group();
  root.name = "KittenPet";
  const shadowMesh = createContactShadow();
  root.add(shadowMesh);

  const tabbyTex = createFurTexture("#e9954d", "#b5561c", {
    stripes: true,
    speckle: 2400,
  });
  const creamTex = createFurTexture("#f8efe2", "#e8d8c1", { speckle: 1400 });

  const gingerMat = makeStandardMat(0xffffff, { map: tabbyTex, roughness: 0.84 });
  const creamMat = makeStandardMat(0xffffff, { map: creamTex, roughness: 0.86 });
  const pinkEarMat = makeStandardMat(0xf0a6ae, { roughness: 0.72 });
  const noseMat = makeStandardMat(0xe88792, { roughness: 0.4 });
  const whiskerMat = makeStandardMat(0xfaf4eb, { roughness: 0.5 });

  const bodyGroup = new THREE.Group();
  const baseBodyY = 0.52;
  bodyGroup.position.y = baseBodyY;
  root.add(bodyGroup);

  // Sleek-chubby kitten body
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.37, 30, 26), gingerMat);
  torso.scale.set(0.95, 0.92, 1.32);
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Cream chest bib
  const bib = new THREE.Mesh(new THREE.SphereGeometry(0.26, 22, 18), creamMat);
  bib.scale.set(0.95, 1.05, 0.75);
  bib.position.set(0, -0.02, 0.3);
  bodyGroup.add(bib);

  // 4 legs with cream paws
  const frontLeftLeg = createPawLeg(gingerMat, creamMat, 0.42, 0.108);
  frontLeftLeg.position.set(-0.17, -0.08, 0.25);
  const frontRightLeg = createPawLeg(gingerMat, creamMat, 0.42, 0.108);
  frontRightLeg.position.set(0.17, -0.08, 0.25);
  const backLeftLeg = createPawLeg(gingerMat, creamMat, 0.4, 0.115);
  backLeftLeg.position.set(-0.18, -0.08, -0.26);
  const backRightLeg = createPawLeg(gingerMat, creamMat, 0.4, 0.115);
  backRightLeg.position.set(0.18, -0.08, -0.26);
  bodyGroup.add(frontLeftLeg, frontRightLeg, backLeftLeg, backRightLeg);

  // Upright curved fluffy striped tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.14, -0.44);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.16, -0.14),
    new THREE.Vector3(0, 0.44, -0.18),
    new THREE.Vector3(0, 0.62, -0.06),
  ]);
  const tailMesh = new THREE.Mesh(
    new THREE.TubeGeometry(tailCurve, 22, 0.075, 14, false),
    gingerMat,
  );
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.078, 14, 14), creamMat);
  tailTip.position.set(0, 0.62, -0.06);
  tailPivot.add(tailMesh, tailTip);
  bodyGroup.add(tailPivot);

  // Kitten Head
  const headGroup = new THREE.Group();
  const baseHeadY = 0.45;
  headGroup.position.set(0, baseHeadY, 0.34);
  bodyGroup.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.41, 32, 28), gingerMat);
  cranium.scale.set(1.08, 0.96, 0.96);
  cranium.castShadow = true;
  headGroup.add(cranium);

  // Cream muzzle & cheeks
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 16), creamMat);
  muzzle.scale.set(1.25, 0.82, 0.85);
  muzzle.position.set(0, -0.1, 0.34);
  headGroup.add(muzzle);

  // Pointed triangular ears with pink inner lining
  function buildCatEar(side: -1 | 1): THREE.Group {
    const ear = new THREE.Group();
    ear.position.set(side * 0.25, 0.31, 0.02);
    ear.rotation.z = -side * 0.28;
    ear.rotation.x = 0.12;

    const outer = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.3, 18),
      gingerMat,
    );
    outer.scale.set(1, 1, 0.6);
    outer.position.y = 0.1;
    ear.add(outer);

    const inner = new THREE.Mesh(
      new THREE.ConeGeometry(0.085, 0.2, 14),
      pinkEarMat,
    );
    inner.scale.set(1, 1, 0.4);
    inner.position.set(0, 0.09, 0.045);
    ear.add(inner);

    return ear;
  }

  const leftEar = buildCatEar(-1);
  const rightEar = buildCatEar(1);
  headGroup.add(leftEar, rightEar);

  // Big luminous amber eyes
  const leftEye = createExpressiveEye(0xc78828, 0.088, gingerMat);
  leftEye.group.position.set(-0.16, 0.04, 0.35);
  leftEye.group.rotation.y = -0.22;
  headGroup.add(leftEye.group);

  const rightEye = createExpressiveEye(0xc78828, 0.088, gingerMat);
  rightEye.group.position.set(0.16, 0.04, 0.35);
  rightEye.group.rotation.y = 0.22;
  headGroup.add(rightEye.group);

  // Pink kitty nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 14), noseMat);
  nose.scale.set(1.2, 0.85, 0.8);
  nose.position.set(0, -0.045, 0.46);
  headGroup.add(nose);

  const mouthSmile = createCurvedMouth(0x7c463c, 0.078);
  mouthSmile.position.set(0, -0.12, 0.44);
  headGroup.add(mouthSmile);

  const mouthSad = createCurvedMouth(0x7c463c, 0.072, true);
  mouthSad.position.set(0, -0.135, 0.44);
  mouthSad.visible = false;
  headGroup.add(mouthSad);

  // Delicate whiskers
  for (const side of [-1, 1] as const) {
    for (let i = -1; i <= 1; i++) {
      const whisker = new THREE.Mesh(
        new THREE.CylinderGeometry(0.004, 0.002, 0.24, 6),
        whiskerMat,
      );
      whisker.rotation.z = Math.PI / 2 + side * i * 0.14;
      whisker.rotation.y = -side * 0.25;
      whisker.position.set(side * 0.22, -0.07 + i * 0.025, 0.39);
      headGroup.add(whisker);
    }
  }

  return {
    species: "kitten",
    root,
    bodyGroup,
    headGroup,
    leftEar,
    rightEar,
    leftEyelid: leftEye.eyelid,
    rightEyelid: rightEye.eyelid,
    mouthSmile,
    mouthSad,
    tail: tailPivot,
    frontLeftLeg,
    frontRightLeg,
    backLeftLeg,
    backRightLeg,
    shadowMesh,
    baseHeadY,
    baseBodyY,
    dispose: () => disposeGroupResources(root),
  };
}

// ---------------------------------------------------------------------------
// 3. PENGUIN 3D MODEL (from 3D CHARACTER MODEL: PENGUIN)
// ---------------------------------------------------------------------------

function buildPenguinRig(): PetRig {
  const root = new THREE.Group();
  root.name = "PenguinPet";
  const shadowMesh = createContactShadow();
  root.add(shadowMesh);

  const bodyTex = createPenguinBodyTexture();
  const slateTex = createFurTexture("#353841", "#4b4f5b", { speckle: 1800 });
  const creamTex = createFurTexture("#f5f3ec", "#e2dfd5", { speckle: 1200 });

  const bodyMat = makeStandardMat(0xffffff, { map: bodyTex, roughness: 0.86 });
  const slateMat = makeStandardMat(0xffffff, { map: slateTex, roughness: 0.86 });
  const whiteMat = makeStandardMat(0xffffff, { map: creamTex, roughness: 0.88 });
  const beakMat = makeStandardMat(0xf08c2e, { roughness: 0.42 });
  const blushMat = makeStandardMat(0xf49ba8, { roughness: 0.8 });

  const bodyGroup = new THREE.Group();
  const baseBodyY = 0.56;
  bodyGroup.position.y = baseBodyY;
  root.add(bodyGroup);

  // Plump oval penguin torso (phiStart = -PI/2 puts u=0.5 directly at +Z front!)
  const torsoGeo = new THREE.SphereGeometry(0.45, 34, 28);
  const torso = new THREE.Mesh(torsoGeo, bodyMat);
  torso.scale.set(0.98, 1.15, 0.92);
  torso.rotation.y = -Math.PI / 2;
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Stubby rear tail tuft
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 14), slateMat);
  tail.rotation.x = -Math.PI * 0.65;
  tail.position.set(0, -0.26, -0.39);
  bodyGroup.add(tail);

  // Articulated Flippers
  function buildFlipper(side: -1 | 1): THREE.Group {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.4, 0.1, 0.02);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 18, 16),
      slateMat,
    );
    mesh.scale.set(0.45, 1.85, 0.92);
    mesh.position.set(side * 0.06, -0.22, 0);
    mesh.rotation.z = side * 0.24;
    mesh.castShadow = true;
    pivot.add(mesh);
    return pivot;
  }

  const leftFlipper = buildFlipper(-1);
  const rightFlipper = buildFlipper(1);
  bodyGroup.add(leftFlipper, rightFlipper);

  // Webbed Orange Feet
  function buildWebbedFoot(side: -1 | 1): THREE.Group {
    const foot = new THREE.Group();
    foot.position.set(side * 0.17, -0.44, 0.06);
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), beakMat);
    pad.scale.set(1.05, 0.42, 1.45);
    pad.position.set(0, -0.05, 0.07);
    pad.castShadow = true;
    foot.add(pad);

    for (let i = -1; i <= 1; i++) {
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), beakMat);
      toe.scale.set(0.9, 0.6, 1.5);
      toe.position.set(i * 0.065, -0.07, 0.21);
      foot.add(toe);
    }
    return foot;
  }

  const backLeftLeg = buildWebbedFoot(-1);
  const backRightLeg = buildWebbedFoot(1);
  bodyGroup.add(backLeftLeg, backRightLeg);

  // Penguin Head
  const headGroup = new THREE.Group();
  const baseHeadY = 0.56;
  headGroup.position.set(0, baseHeadY, 0.04);
  bodyGroup.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.37, 32, 26), slateMat);
  cranium.scale.set(1.02, 0.96, 0.98);
  cranium.castShadow = true;
  headGroup.add(cranium);

  // Heart-shaped white facial cheeks/mask (left & right overlapping discs)
  const cheekGeo = new THREE.SphereGeometry(0.2, 22, 18);
  const leftMask = new THREE.Mesh(cheekGeo, whiteMat);
  leftMask.scale.set(0.88, 1.05, 0.55);
  leftMask.position.set(-0.12, -0.03, 0.28);
  const rightMask = new THREE.Mesh(cheekGeo, whiteMat);
  rightMask.scale.set(0.88, 1.05, 0.55);
  rightMask.position.set(0.12, -0.03, 0.28);
  const chinMask = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 16), whiteMat);
  chinMask.scale.set(1.1, 0.8, 0.62);
  chinMask.position.set(0, -0.15, 0.26);
  headGroup.add(leftMask, rightMask, chinMask);

  // Rosy cheeks
  const blushGeo = new THREE.SphereGeometry(0.055, 12, 12);
  const leftBlush = new THREE.Mesh(blushGeo, blushMat);
  leftBlush.scale.set(1.2, 0.7, 0.4);
  leftBlush.position.set(-0.22, -0.09, 0.34);
  const rightBlush = leftBlush.clone();
  rightBlush.position.x = 0.22;
  headGroup.add(leftBlush, rightBlush);

  // Expressive Eyes
  const leftEye = createExpressiveEye(0x2a201b, 0.068, slateMat);
  leftEye.group.position.set(-0.145, 0.03, 0.36);
  leftEye.group.rotation.y = -0.22;
  headGroup.add(leftEye.group);

  const rightEye = createExpressiveEye(0x2a201b, 0.068, slateMat);
  rightEye.group.position.set(0.145, 0.03, 0.36);
  rightEye.group.rotation.y = 0.22;
  headGroup.add(rightEye.group);

  // Two-piece smiling orange beak
  const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.16, 16), beakMat);
  upperBeak.scale.set(1.25, 1, 0.65);
  upperBeak.rotation.x = Math.PI * 0.5;
  upperBeak.position.set(0, -0.055, 0.43);
  headGroup.add(upperBeak);

  const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.13, 14), beakMat);
  lowerBeak.scale.set(1.15, 1, 0.5);
  lowerBeak.rotation.x = Math.PI * 0.56;
  lowerBeak.position.set(0, -0.085, 0.415);
  headGroup.add(lowerBeak);

  return {
    species: "penguin",
    root,
    bodyGroup,
    headGroup,
    leftEyelid: leftEye.eyelid,
    rightEyelid: rightEye.eyelid,
    upperBeak,
    lowerBeak,
    tail,
    backLeftLeg,
    backRightLeg,
    leftFlipper,
    rightFlipper,
    shadowMesh,
    baseHeadY,
    baseBodyY,
    dispose: () => disposeGroupResources(root),
  };
}

// ---------------------------------------------------------------------------
// 4. PUPPY 3D MODEL (from 3D CHARACTER MODEL: PUPPY)
// ---------------------------------------------------------------------------

function buildPuppyRig(): PetRig {
  const root = new THREE.Group();
  root.name = "PuppyPet";
  const shadowMesh = createContactShadow();
  root.add(shadowMesh);

  const goldenTex = createFurTexture("#e9be7c", "#c99248", { speckle: 2200 });
  const creamTex = createFurTexture("#f5e3c6", "#e4cba4", { speckle: 1400 });
  const earTex = createFurTexture("#d49b52", "#b3762e", { speckle: 1800 });

  const goldenMat = makeStandardMat(0xffffff, { map: goldenTex, roughness: 0.85 });
  const creamMat = makeStandardMat(0xffffff, { map: creamTex, roughness: 0.87 });
  const earMat = makeStandardMat(0xffffff, { map: earTex, roughness: 0.86 });
  const noseMat = makeStandardMat(0x1f1917, { roughness: 0.25 });
  const tongueMat = makeStandardMat(0xef7b8d, { roughness: 0.45 });

  const bodyGroup = new THREE.Group();
  const baseBodyY = 0.53;
  bodyGroup.position.y = baseBodyY;
  root.add(bodyGroup);

  // Fluffy golden torso
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.39, 32, 26), goldenMat);
  torso.scale.set(0.96, 0.94, 1.32);
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Cream chest tuft
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.27, 22, 18), creamMat);
  chest.scale.set(0.95, 1.05, 0.8);
  chest.position.set(0, -0.02, 0.31);
  bodyGroup.add(chest);

  // 4 paws
  const frontLeftLeg = createPawLeg(goldenMat, creamMat, 0.42, 0.115);
  frontLeftLeg.position.set(-0.18, -0.08, 0.25);
  const frontRightLeg = createPawLeg(goldenMat, creamMat, 0.42, 0.115);
  frontRightLeg.position.set(0.18, -0.08, 0.25);
  const backLeftLeg = createPawLeg(goldenMat, creamMat, 0.4, 0.12);
  backLeftLeg.position.set(-0.18, -0.08, -0.26);
  const backRightLeg = createPawLeg(goldenMat, creamMat, 0.4, 0.12);
  backRightLeg.position.set(0.18, -0.08, -0.26);
  bodyGroup.add(frontLeftLeg, frontRightLeg, backLeftLeg, backRightLeg);

  // Fluffy upright curved wagging tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.16, -0.44);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.16, -0.14),
    new THREE.Vector3(0, 0.38, -0.12),
    new THREE.Vector3(0, 0.52, 0.02),
  ]);
  const tailMesh = new THREE.Mesh(
    new THREE.TubeGeometry(tailCurve, 20, 0.078, 12, false),
    goldenMat,
  );
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 14), creamMat);
  tailTip.position.set(0, 0.52, 0.02);
  tailPivot.add(tailMesh, tailTip);
  bodyGroup.add(tailPivot);

  // Puppy Head
  const headGroup = new THREE.Group();
  const baseHeadY = 0.46;
  headGroup.position.set(0, baseHeadY, 0.35);
  bodyGroup.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.41, 32, 26), goldenMat);
  cranium.scale.set(1.04, 0.96, 0.98);
  cranium.castShadow = true;
  headGroup.add(cranium);

  // Puppy snout
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.185, 22, 18), creamMat);
  snout.scale.set(1.12, 0.84, 1.15);
  snout.position.set(0, -0.09, 0.37);
  headGroup.add(snout);

  // Soft Floppy Ears hinged high on sides
  function buildFloppyEar(side: -1 | 1): THREE.Group {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.35, 0.18, 0.02);
    const earMesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 18), earMat);
    earMesh.scale.set(0.55, 1.65, 1.05);
    earMesh.position.set(side * 0.05, -0.22, -0.02);
    earMesh.rotation.z = side * 0.22;
    earMesh.castShadow = true;
    earPivot.add(earMesh);
    return earPivot;
  }

  const leftEar = buildFloppyEar(-1);
  const rightEar = buildFloppyEar(1);
  headGroup.add(leftEar, rightEar);

  // Warm puppy eyes
  const leftEye = createExpressiveEye(0x3a2113, 0.072, goldenMat);
  leftEye.group.position.set(-0.16, 0.06, 0.36);
  leftEye.group.rotation.y = -0.18;
  headGroup.add(leftEye.group);

  const rightEye = createExpressiveEye(0x3a2113, 0.072, goldenMat);
  rightEye.group.position.set(0.16, 0.06, 0.36);
  rightEye.group.rotation.y = 0.18;
  headGroup.add(rightEye.group);

  // Glossy black button nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 14), noseMat);
  nose.scale.set(1.22, 0.88, 0.9);
  nose.position.set(0, -0.025, 0.54);
  headGroup.add(nose);

  // Smile + happy pink tongue
  const mouthSmile = createCurvedMouth(0x281c1a, 0.105);
  mouthSmile.position.set(0, -0.125, 0.51);
  headGroup.add(mouthSmile);

  const mouthSad = createCurvedMouth(0x281c1a, 0.09, true);
  mouthSad.position.set(0, -0.14, 0.51);
  mouthSad.visible = false;
  headGroup.add(mouthSad);

  const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 14), tongueMat);
  tongue.scale.set(1.05, 1.35, 0.55);
  tongue.position.set(0, -0.185, 0.5);
  tongue.rotation.x = 0.35;
  headGroup.add(tongue);

  return {
    species: "puppy",
    root,
    bodyGroup,
    headGroup,
    leftEar,
    rightEar,
    leftEyelid: leftEye.eyelid,
    rightEyelid: rightEye.eyelid,
    mouthSmile,
    mouthSad,
    tongue,
    tail: tailPivot,
    frontLeftLeg,
    frontRightLeg,
    backLeftLeg,
    backRightLeg,
    shadowMesh,
    baseHeadY,
    baseBodyY,
    dispose: () => disposeGroupResources(root),
  };
}

// ---------------------------------------------------------------------------
// Factory & GLB Export
// ---------------------------------------------------------------------------

export function createPetRig(species: PetSpecies): PetRig {
  switch (species) {
    case "panda":
      return buildPandaRig();
    case "kitten":
      return buildKittenRig();
    case "penguin":
      return buildPenguinRig();
    case "puppy":
      return buildPuppyRig();
  }
}

export async function exportPetRigToGLB(species: PetSpecies): Promise<Blob> {
  const rig = createPetRig(species);
  // Remove ground contact shadow before exporting clean 3D character mesh
  rig.root.remove(rig.shadowMesh);
  const exporter = new GLTFExporter();
  try {
    const buffer = await exporter.parseAsync(rig.root, { binary: true });
    if (buffer instanceof ArrayBuffer) {
      return new Blob([buffer], { type: "model/gltf-binary" });
    }
    return new Blob([JSON.stringify(buffer)], { type: "model/gltf+json" });
  } finally {
    rig.dispose();
  }
}

// ---------------------------------------------------------------------------
// Emotion & Treatment-Driven Procedural Animation Loop
// ---------------------------------------------------------------------------

export function animatePetRig(rig: PetRig, input: PetAnimationInput, dt: number): void {
  const lerpAlpha = Math.min(1, dt * 10);
  const t = input.time;
  const isSadOrSulking = input.emotion === "sad" || input.emotion === "sulking";
  const isHungry = input.emotion === "hungry";
  const isSleeping = input.emotion === "sleepy";
  const isJoyful =
    input.emotion === "ecstatic" ||
    input.emotion === "happy" ||
    input.emotion === "playful";

  // Natural periodic blink
  const blinkPhase = (t * 0.7) % 4.2;
  const autoBlink = blinkPhase > 4.02 ? 1 : 0;

  // Target eyelid closure based on emotion
  let eyelidClosure = autoBlink;
  if (isSleeping) eyelidClosure = 0.96;
  else if (isSadOrSulking) eyelidClosure = Math.max(autoBlink, 0.34);
  else if (input.interaction === "pet") eyelidClosure = 0.82; // happy squint!

  const targetLidRotX = -Math.PI * (0.52 - eyelidClosure * 0.44);
  rig.leftEyelid.rotation.x = THREE.MathUtils.lerp(
    rig.leftEyelid.rotation.x,
    targetLidRotX,
    lerpAlpha * 1.4,
  );
  rig.rightEyelid.rotation.x = THREE.MathUtils.lerp(
    rig.rightEyelid.rotation.x,
    targetLidRotX,
    lerpAlpha * 1.4,
  );

  // Mouth / tongue / beak expression
  if (rig.mouthSmile && rig.mouthSad) {
    const showSad = isSadOrSulking || isHungry || input.interaction === "tease";
    rig.mouthSmile.visible = !showSad;
    rig.mouthSad.visible = showSad;
  }
  if (rig.tongue) {
    const showTongue =
      (isJoyful || input.interaction === "play" || input.interaction === "pet") &&
      !isSleeping &&
      !isSadOrSulking;
    rig.tongue.scale.y = THREE.MathUtils.lerp(
      rig.tongue.scale.y,
      showTongue ? 1.35 + Math.sin(t * 9) * 0.14 : 0.05,
      lerpAlpha,
    );
    rig.tongue.visible = rig.tongue.scale.y > 0.12;
  }
  if (rig.lowerBeak) {
    const beakOpen =
      input.interaction === "feed"
        ? Math.abs(Math.sin(t * 14)) * 0.35
        : isJoyful
          ? 0.16 + Math.sin(t * 4) * 0.04
          : 0.03;
    rig.lowerBeak.rotation.x = THREE.MathUtils.lerp(
      rig.lowerBeak.rotation.x,
      Math.PI * 0.56 + beakOpen,
      lerpAlpha,
    );
  }

  // Body & Head Posture
  let targetBodyY = rig.baseBodyY;
  let targetBodyRotX = 0;
  let targetBodyRotZ = 0;
  let targetHeadRotX = -input.headLookY * 0.18;
  let targetHeadRotY = input.headLookX * 0.34;
  let targetHeadRotZ = 0;

  if (input.isDragging) {
    // Dangling legs & slight tilt opposite to drag speed
    targetBodyY = rig.baseBodyY + 0.18 + Math.sin(t * 7) * 0.03;
    targetBodyRotZ = THREE.MathUtils.clamp(-input.dragVelocityX * 0.04, -0.35, 0.35);
    targetHeadRotZ = THREE.MathUtils.clamp(input.dragVelocityX * 0.025, -0.25, 0.25);
  } else if (isSleeping) {
    targetBodyY = rig.baseBodyY - 0.17 + Math.sin(t * 1.4) * 0.015;
    targetBodyRotX = 0.22;
    targetHeadRotX = 0.28 + Math.sin(t * 1.4) * 0.04;
    targetHeadRotZ = 0.18;
  } else if (input.isWalking) {
    const strideFreq = isJoyful ? 10.5 : isSadOrSulking ? 5.2 : 8.2;
    const bounceAmp = isJoyful ? 0.075 : isSadOrSulking ? 0.022 : 0.045;
    targetBodyY = rig.baseBodyY + Math.abs(Math.sin(t * strideFreq)) * bounceAmp * input.walkSpeed;
    targetBodyRotZ =
      rig.species === "penguin"
        ? Math.sin(t * strideFreq * 0.5) * 0.14 * input.walkSpeed
        : Math.sin(t * strideFreq * 0.5) * 0.04 * input.walkSpeed;
    targetHeadRotX += isSadOrSulking ? 0.26 : -0.05;
  } else {
    // Idle breathing + emotion posture
    const breath = Math.sin(t * (isJoyful ? 3.4 : 2.1)) * 0.02;
    targetBodyY = rig.baseBodyY + breath;
    if (input.emotion === "ecstatic") {
      targetBodyY += Math.abs(Math.sin(t * 4.5)) * 0.09;
      targetHeadRotZ = Math.sin(t * 2.2) * 0.09;
    } else if (isSadOrSulking) {
      targetBodyY -= 0.07;
      targetBodyRotX = 0.12;
      targetHeadRotX = 0.3 + Math.sin(t * 1.3) * 0.04;
      if (input.emotion === "sulking") {
        targetHeadRotY -= 0.35; // turned away slightly when sulking!
      }
    } else if (isHungry) {
      targetBodyY -= 0.04;
      targetHeadRotX = 0.18 + Math.sin(t * 2.6) * 0.06;
    } else {
      targetHeadRotZ = Math.sin(t * 1.1) * 0.05;
    }
  }

  // Interaction Overlay Boosts
  if (input.interaction === "play" && input.interactionTime < 1) {
    const hop = Math.sin(input.interactionTime * Math.PI);
    targetBodyY += hop * 0.42;
    rig.root.rotation.y += dt * 7.5;
  } else if (input.interaction === "pet" && input.interactionTime < 1) {
    targetHeadRotZ = Math.sin(t * 8) * 0.16;
    targetBodyY += Math.abs(Math.sin(t * 6)) * 0.04;
  } else if (input.interaction === "feed" && input.interactionTime < 1) {
    targetHeadRotX = Math.sin(t * 14) * 0.18;
    targetBodyY += Math.abs(Math.sin(t * 7)) * 0.05;
  } else if (input.interaction === "tease" || input.interaction === "dizzy") {
    targetBodyRotZ = Math.sin(t * 18) * 0.16;
    targetHeadRotY = Math.sin(t * 15) * 0.25;
  }

  rig.bodyGroup.position.y = THREE.MathUtils.lerp(rig.bodyGroup.position.y, targetBodyY, lerpAlpha);
  rig.bodyGroup.rotation.x = THREE.MathUtils.lerp(rig.bodyGroup.rotation.x, targetBodyRotX, lerpAlpha);
  rig.bodyGroup.rotation.z = THREE.MathUtils.lerp(rig.bodyGroup.rotation.z, targetBodyRotZ, lerpAlpha);

  rig.headGroup.rotation.x = THREE.MathUtils.lerp(rig.headGroup.rotation.x, targetHeadRotX, lerpAlpha);
  rig.headGroup.rotation.y = THREE.MathUtils.lerp(rig.headGroup.rotation.y, targetHeadRotY, lerpAlpha);
  rig.headGroup.rotation.z = THREE.MathUtils.lerp(rig.headGroup.rotation.z, targetHeadRotZ, lerpAlpha);

  // Ear Animations (droop when sad/sulking, perk & bounce when happy!)
  if (rig.leftEar && rig.rightEar) {
    const earDroop = isSadOrSulking || isSleeping ? 0.42 : 0;
    const earBounce = input.isWalking ? Math.sin(t * 9) * 0.12 : Math.sin(t * 2.5) * 0.04;
    if (rig.species === "puppy") {
      rig.leftEar.rotation.z = THREE.MathUtils.lerp(
        rig.leftEar.rotation.z,
        -earDroop * 0.3 + earBounce,
        lerpAlpha,
      );
      rig.rightEar.rotation.z = THREE.MathUtils.lerp(
        rig.rightEar.rotation.z,
        earDroop * 0.3 - earBounce,
        lerpAlpha,
      );
    } else {
      rig.leftEar.rotation.x = THREE.MathUtils.lerp(
        rig.leftEar.rotation.x,
        earDroop + earBounce,
        lerpAlpha,
      );
      rig.rightEar.rotation.x = THREE.MathUtils.lerp(
        rig.rightEar.rotation.x,
        earDroop - earBounce,
        lerpAlpha,
      );
    }
  }

  // Tail Wag / Sway
  if (rig.tail) {
    const wagSpeed = isJoyful ? 11 : isSadOrSulking ? 1.5 : 4.2;
    const wagAmp = isJoyful ? 0.38 : isSleeping || isSadOrSulking ? 0.05 : 0.16;
    rig.tail.rotation.y = Math.sin(t * wagSpeed) * wagAmp;
    rig.tail.rotation.x = THREE.MathUtils.lerp(
      rig.tail.rotation.x,
      isSadOrSulking ? -0.4 : 0,
      lerpAlpha,
    );
  }

  // Flipper Animations (Penguin)
  if (rig.leftFlipper && rig.rightFlipper) {
    const flapSpeed = isJoyful || input.isWalking ? 8.5 : 2.2;
    const flapAmp =
      input.interaction === "play" || input.emotion === "ecstatic"
        ? 0.55
        : input.isWalking
          ? 0.3
          : isSadOrSulking
            ? 0.04
            : 0.1;
    const baseOut = isSadOrSulking || isSleeping ? 0.02 : 0.18;
    rig.leftFlipper.rotation.z = -(baseOut + Math.abs(Math.sin(t * flapSpeed)) * flapAmp);
    rig.rightFlipper.rotation.z = baseOut + Math.abs(Math.sin(t * flapSpeed + 0.3)) * flapAmp;
  }

  // 4-Legged / 2-Legged Walk Cycle
  const strideFreq = isJoyful ? 10.5 : isSadOrSulking ? 5.2 : 8.2;
  const legSwing = input.isDragging
    ? Math.sin(t * 14) * 0.35
    : input.isWalking
      ? Math.sin(t * strideFreq) * 0.45 * input.walkSpeed
      : 0;
  const oppSwing = -legSwing;

  if (rig.frontLeftLeg) {
    rig.frontLeftLeg.rotation.x = THREE.MathUtils.lerp(rig.frontLeftLeg.rotation.x, legSwing, lerpAlpha * 1.4);
  }
  if (rig.frontRightLeg) {
    rig.frontRightLeg.rotation.x = THREE.MathUtils.lerp(rig.frontRightLeg.rotation.x, oppSwing, lerpAlpha * 1.4);
  }
  if (rig.backLeftLeg) {
    rig.backLeftLeg.rotation.x = THREE.MathUtils.lerp(
      rig.backLeftLeg.rotation.x,
      rig.species === "penguin" ? legSwing * 0.7 : oppSwing,
      lerpAlpha * 1.4,
    );
  }
  if (rig.backRightLeg) {
    rig.backRightLeg.rotation.x = THREE.MathUtils.lerp(
      rig.backRightLeg.rotation.x,
      rig.species === "penguin" ? oppSwing * 0.7 : legSwing,
      lerpAlpha * 1.4,
    );
  }

  // Ground shadow scales subtly with height
  const heightDelta = Math.max(0, rig.bodyGroup.position.y - rig.baseBodyY);
  const shadowScale = Math.max(0.55, 1 - heightDelta * 0.6);
  rig.shadowMesh.scale.setScalar(shadowScale);
}
