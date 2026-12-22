import * as THREE from 'three';
import type { ComponentType } from '../types';

/**
 * Modelos procedurales para los tipos que antes solo existían como GLB.
 * Regla de oro: cada pata nace en y=-0.8 (bajo la superficie) y su (x,z)
 * coincide EXACTO con los offsets declarados en `lib/layout.ts`.
 */

type V3 = [number, number, number];

const std = (p: THREE.MeshStandardMaterialParameters) =>
  new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05, ...p });

const MAT = {
  silver: std({ color: 0xdfe4ea, metalness: 0.9, roughness: 0.2 }),
  gold: std({ color: 0xd4a437, metalness: 0.85, roughness: 0.3 }),
  black: std({ color: 0x1c1f26, roughness: 0.6 }),
  dark: std({ color: 0x2b303a, roughness: 0.55 }),
  pcb: std({ color: 0x14532d, roughness: 0.62 }),
  pcbLight: std({ color: 0x1f7a45, roughness: 0.55 }),
  ceramic: std({ color: 0xf2ede0, roughness: 0.75 }),
  track: std({ color: 0x8a4b13, roughness: 0.45, metalness: 0.15 }),
  brass: std({ color: 0xc9a24a, metalness: 0.8, roughness: 0.32 }),
  white: std({ color: 0xf7f4ec, roughness: 0.8 }),
  red: std({ color: 0xd92b20, roughness: 0.45 }),
  green: std({ color: 0x22c55e, roughness: 0.35, emissive: 0x0c5c2a, emissiveIntensity: 0.35 }),
  blue: std({ color: 0x2f7bff, roughness: 0.35 }),
  clear: std({
    color: 0xdfefff, transparent: true, opacity: 0.34, roughness: 0.08,
    metalness: 0, depthWrite: false,
  }),
};

function box(
  parent: THREE.Object3D, w: number, h: number, d: number,
  x: number, y: number, z: number, material: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function cyl(
  parent: THREE.Object3D, radius: number, height: number,
  x: number, y: number, z: number, material: THREE.Material,
  rotation: V3 = [0, 0, 0], segments = 18,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, segments), material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  parent.add(mesh);
  return mesh;
}

/** Pata normalizada: radio 0.1, desde y=-0.8 hasta topY. */
function pin(parent: THREE.Object3D, x: number, z: number, topY = 0.35, material: THREE.Material = MAT.silver) {
  return cyl(parent, 0.1, topY + 0.8, x, (topY - 0.8) / 2, z, material, [0, 0, 0], 12);
}

function labelSprite(textRaw: string): THREE.Sprite {
  const text = textRaw.trim();
  const font = '800 84px Arial, Helvetica, sans-serif';
  const measure = document.createElement('canvas').getContext('2d');
  if (measure) measure.font = font;
  const textW = measure ? measure.measureText(text).width : text.length * 48;
  const w = Math.ceil(textW + 116);
  const h = 168;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const r = h / 2 - 4;
    ctx.beginPath();
    ctx.moveTo(6 + r, 6);
    ctx.lineTo(w - 6 - r, 6);
    ctx.arc(w - 6 - r, 6 + r, r, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(6 + r, h - 6);
    ctx.arc(6 + r, 6 + r, r, Math.PI / 2, Math.PI * 1.5);
    ctx.closePath();
    ctx.fillStyle = '#fffdf6';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#2a2118';
    ctx.stroke();
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#221a12';
    ctx.fillText(text, w / 2, h / 2 + 4);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }),
  );
  const height = 0.9;
  sprite.scale.set(height * (w / h), height, 1);
  sprite.renderOrder = 999;
  return sprite;
}

function finalize(
  group: THREE.Group, id: string, type: ComponentType, label: string, labelY: number,
): THREE.Group {
  group.userData = { componentId: id, type, label };
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const mat = obj.material as THREE.Material;
      obj.castShadow = !mat.transparent;
      obj.receiveShadow = true;
    }
  });
  if (label.trim() !== '') {
    const sprite = labelSprite(label);
    sprite.position.set(0, labelY, 0);
    group.add(sprite);
  }
  return group;
}

/* ------------------------------------------------------------------ */
/* LDR: disco cerámico con pista serpenteante y dos patas (±1, 0)      */
/* ------------------------------------------------------------------ */

function buildLdr(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  cyl(g, 0.92, 0.16, 0, 0.28, 0, MAT.ceramic, [0, 0, 0], 28);
  cyl(g, 0.78, 0.05, 0, 0.38, 0, std({ color: 0xe8dcc0, roughness: 0.8 }), [0, 0, 0], 28);
  // Pista de CdS en zigzag sobre la cara superior
  for (let i = 0; i < 5; i++) {
    const z = -0.46 + i * 0.23;
    box(g, 1.16, 0.03, 0.09, 0, 0.415, z, MAT.track);
    if (i < 4) box(g, 0.09, 0.03, 0.23, i % 2 ? 0.53 : -0.53, 0.415, z + 0.115, MAT.track);
  }
  for (const x of [-1, 1]) {
    pin(g, x, 0, 0.3);
    box(g, 0.26, 0.06, 0.34, x * 0.72, 0.34, 0, MAT.silver);
  }
  return finalize(g, id, 'ldr', label, 1.15);
}

/* ------------------------------------------------------------------ */
/* LED RGB: cápsula ovalada clara, 4 patas (-1.5..1.5, 0)              */
/* ------------------------------------------------------------------ */

function buildRgbLed(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const xs = [-1.5, -0.5, 0.5, 1.5];
  const colors = [MAT.red, MAT.green, MAT.blue, MAT.silver];
  xs.forEach((x, i) => {
    pin(g, x, 0, 0.5, i === 3 ? MAT.silver : MAT.silver);
    const die = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), colors[i]);
    die.position.set(x * 0.55, 0.85, 0);
    g.add(die);
  });
  const flange = cyl(g, 1.55, 0.16, 0, 0.42, 0, MAT.clear, [0, 0, 0], 28);
  flange.scale.z = 0.62;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), MAT.clear);
  dome.scale.set(1.55, 1.1, 0.95);
  dome.position.y = 0.5;
  g.add(dome);
  // Base opaca con muescas de polaridad
  const base = cyl(g, 1.52, 0.2, 0, 0.24, 0, std({ color: 0x1d2733, roughness: 0.6 }), [0, 0, 0], 28);
  base.scale.z = 0.62;
  return finalize(g, id, 'rgb-led', label, 1.8);
}

/* ------------------------------------------------------------------ */
/* Módulo MOSFET: PCB, bornera de 3 y salidas OUT+ / OUT-               */
/* ------------------------------------------------------------------ */

function buildMosfetModule(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  box(g, 6.4, 0.22, 4.6, 0, 0.32, 0, MAT.pcb);
  box(g, 6.0, 0.1, 4.2, 0, 0.45, 0, MAT.pcbLight);
  // Bornera frontal (z=+2): VIN, GND, PWM
  box(g, 2.6, 0.9, 1.15, 0, 0.8, 2, std({ color: 0x1b5e3a, roughness: 0.6 }));
  for (const x of [-3, -1, 1]) {
    cyl(g, 0.16, 0.1, x, 1.28, 2, MAT.gold, [0, 0, 0], 16);
    box(g, 0.26, 0.05, 0.06, x, 1.35, 2, MAT.black);
    pin(g, x, 2, 0.3);
  }
  // Salidas traseras (z=-2): OUT+ y OUT-
  for (const x of [-2, 0]) {
    box(g, 0.55, 0.12, 0.5, x, 0.5, -2, MAT.gold);
    pin(g, x, -2, 0.3);
  }
  // MOSFET TO-220 + disipador
  box(g, 1.3, 1.5, 0.55, 2.1, 1.15, -0.4, MAT.black);
  box(g, 1.7, 0.16, 1.5, 2.1, 1.9, -0.4, MAT.silver);
  for (let i = 0; i < 4; i++) box(g, 0.1, 0.7, 1.3, 1.6 + i * 0.32, 2.3, -0.4, MAT.silver);
  // Patas del TO-220: se quedan sobre el PCB (no son terminales de la protoboard).
  for (const x of [1.7, 2.1, 2.5]) cyl(g, 0.05, 0.5, x, 0.65, -0.4, MAT.silver, [0, 0, 0], 8);
  // Serigrafía simple
  box(g, 1.8, 0.02, 0.22, -1.6, 0.52, -0.6, MAT.white);
  box(g, 1.2, 0.02, 0.22, -1.9, 0.52, -1.1, MAT.white);
  return finalize(g, id, 'mosfet-module', label, 2.2);
}

/* ------------------------------------------------------------------ */
/* Disco piezoeléctrico: latón + cerámica blanca, patas (±2, 0)        */
/* ------------------------------------------------------------------ */

function buildPiezoDisc(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  cyl(g, 2.1, 0.12, 0, 0.35, 0, MAT.brass, [0, 0, 0], 36);
  cyl(g, 1.55, 0.06, 0, 0.44, 0, std({ color: 0xe9e4d4, roughness: 0.85 }), [0, 0, 0], 32);
  cyl(g, 1.35, 0.02, 0, 0.48, 0, std({ color: 0xb9b3a2, roughness: 0.9 }), [0, 0, 0], 32);
  for (const x of [-2, 2]) {
    pin(g, x, 0, 0.32);
    cyl(g, 0.14, 0.1, x, 0.38, 0, MAT.silver, [0, 0, 0], 12);
  }
  return finalize(g, id, 'piezo-disc', label, 1.2);
}

/* ------------------------------------------------------------------ */
/* DS18B20: TO-92 negro con 3 patas (-1, 0, 1 en z=1.5)                */
/* ------------------------------------------------------------------ */

function buildDs18b20(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  box(g, 2.1, 1.35, 0.62, 0, 1.05, 0.45, MAT.black);
  box(g, 1.7, 0.12, 0.5, 0, 1.7, 0.45, MAT.dark);
  // Cara plana con texto
  box(g, 1.4, 0.5, 0.03, 0, 1.15, 0.77, std({ color: 0x3a3f48, roughness: 0.7 }));
  // Patas: nacen del cuerpo y bajan en z=1.5
  const xs = [-1, 0, 1];
  xs.forEach((x, i) => {
    pin(g, x, 1.5, 0.3);
    box(g, 0.16, 0.08, 1.05, x, 0.42, 1.0, MAT.silver);
    if (i === 1) box(g, 0.2, 0.02, 0.2, x, 0.35, 1.5, MAT.silver);
  });
  return finalize(g, id, 'ds18b20', label, 2.1);
}

/* ------------------------------------------------------------------ */
/* Protoboard (virtual): contorno translúcido, sin patas               */
/* ------------------------------------------------------------------ */

function buildProtoboard(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const outline = std({
    color: 0xf7f4ec, transparent: true, opacity: 0.05, roughness: 0.9,
    depthWrite: false,
  });
  box(g, 32, 0.08, 18, 0, 0.02, 0, outline);
  const rail = std({ color: 0xdc2626, transparent: true, opacity: 0.18, depthWrite: false });
  box(g, 32, 0.09, 0.12, 0, 0.06, -9, rail);
  box(g, 32, 0.09, 0.12, 0, 0.06, 9, rail);
  return finalize(g, id, 'protoboard', label, 1.2);
}

/* ------------------------------------------------------------------ */
/* Arduino Nano: placa angosta y pequeña, 24 pines NUMERADOS           */
/* (derecha: 5V,GND,VIN,3V3,A0-A7 · izquierda: D2-D13), pitch 1.       */
/* Cada pata visual está EXACTA en su offset del layout y lleva su    */
/* etiqueta junto al pin, para que el jumper caiga en su número.      */
/* ------------------------------------------------------------------ */

const NANO_TEAL = std({ color: 0x0e7c86, roughness: 0.5, metalness: 0.08 });
const NANO_TEAL_DARK = std({ color: 0x0a5c66, roughness: 0.55 });

function flatPinLabel(text: string): THREE.Mesh {
  const cv = document.createElement('canvas');
  cv.width = 160; cv.height = 80;
  const ctx = cv.getContext('2d')!;
  ctx.clearRect(0, 0, 160, 80);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 52px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 80, 42);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.48), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 2;
  return mesh;
}

function buildArduinoNano(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const top = 0.46;

  // PCB angosto (centro en z=1.5 como el layout)
  box(g, 6.4, 0.1, 12.4, 0, top - 0.16, 1.5, NANO_TEAL_DARK);
  box(g, 6.4, 0.22, 12.4, 0, top - 0.11, 1.5, NANO_TEAL);

  // USB mini en el extremo superior (-Z)
  box(g, 1.7, 0.5, 1.3, 0, top + 0.25, -4.1, MAT.silver);
  box(g, 1.2, 0.3, 0.1, 0, top + 0.25, -4.78, MAT.black);

  // Chip principal + botón de reset
  box(g, 1.9, 0.3, 3.4, 0, top + 0.15, 1.2, MAT.black);
  cyl(g, 0.14, 0.06, 0, top + 0.32, -0.2, MAT.white, [0, 0, 0], 12);
  box(g, 0.5, 0.3, 0.5, 0, top + 0.15, 6.9, std({ color: 0xd92b20, roughness: 0.45 }));

  // Tiras de encabezado en ambos bordes
  box(g, 0.5, 0.35, 11.6, 3, top + 0.05, 1.5, MAT.black);
  box(g, 0.5, 0.35, 11.6, -3, top + 0.05, 1.5, MAT.black);

  const rightPins = ['5V', 'GND', 'VIN', '3V3', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'];
  const leftPins = ['D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13'];
  const placePins = (x: number, names: string[]) => {
    names.forEach((name, i) => {
      const dz = -4 + i;
      pin(g, x, dz, 0.55, MAT.gold);
      const lab = flatPinLabel(name);
      lab.position.set(x > 0 ? 2.05 : -2.05, top + 0.015, dz);
      g.add(lab);
    });
  };
  placePins(3, rightPins);
  placePins(-3, leftPins);

  return finalize(g, id, 'arduino-nano', label, 1.6);
}

export const buildersE: Record<string, (id: string, label: string) => THREE.Group> = {
  ldr: buildLdr,
  'rgb-led': buildRgbLed,
  'mosfet-module': buildMosfetModule,
  'piezo-disc': buildPiezoDisc,
  ds18b20: buildDs18b20,
  protoboard: buildProtoboard,
  'arduino-nano': buildArduinoNano,
};
