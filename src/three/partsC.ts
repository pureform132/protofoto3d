import * as THREE from 'three';

export const COMPONENT_TYPES_C = ['arduino-uno', 'chip-dip', 'transistor', 'relay', 'buzzer'] as const;

/**
 * Procedural models (group C). Origin at the protoboard surface (y = 0),
 * 1 unit = 1 hole pitch (spacing = 1). Insertion pins are cylinders of
 * radius 0.1 reaching down to y = -0.8, placed exactly at the local
 * terminal offsets defined in lib/layout.ts.
 */
const PIN_BOTTOM_Y = -0.8;
const PIN_RADIUS = 0.1;
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- Materials

type StdParams = {
  color: number;
  roughness?: number;
  metalness?: number;
  emissive?: number;
  emissiveIntensity?: number;
};

function std({ color, roughness = 0.7, metalness = 0.05, emissive, emissiveIntensity }: StdParams): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    ...(emissive !== undefined ? { emissive, emissiveIntensity: emissiveIntensity ?? 1 } : {}),
  });
}

const MAT = {
  black: std({ color: 0x17181a, roughness: 0.5, metalness: 0.08 }),
  blackMatte: std({ color: 0x1e1f22, roughness: 0.72, metalness: 0.03 }),
  holeBlack: std({ color: 0x050506, roughness: 0.95, metalness: 0 }),
  pcbBlue: std({ color: 0x0070a6, roughness: 0.58, metalness: 0.08 }),
  pcbBlueDark: std({ color: 0x005a85, roughness: 0.62, metalness: 0.08 }),
  relayBlue: std({ color: 0x1b56c9, roughness: 0.48, metalness: 0.08 }),
  relayDarkBlue: std({ color: 0x11357e, roughness: 0.55, metalness: 0.05 }),
  terminalGreen: std({ color: 0x13612f, roughness: 0.6, metalness: 0.05 }),
  silver: std({ color: 0xc7ccd4, roughness: 0.28, metalness: 0.9 }),
  silverDark: std({ color: 0x8d939b, roughness: 0.42, metalness: 0.82 }),
  gold: std({ color: 0xe0b85c, roughness: 0.3, metalness: 0.88 }),
  grey: std({ color: 0x9aa0a6, roughness: 0.55, metalness: 0.3 }),
  darkGrey: std({ color: 0x2b2d30, roughness: 0.65, metalness: 0.15 }),
  capacitorBlue: std({ color: 0x122c5e, roughness: 0.45, metalness: 0.18 }),
  whiteMark: std({ color: 0xececec, roughness: 0.7, metalness: 0.02 }),
  ledGreen: std({ color: 0x22b866, roughness: 0.35, metalness: 0, emissive: 0x18e364, emissiveIntensity: 2 }),
  ledRed: std({ color: 0xd92b2b, roughness: 0.35, metalness: 0, emissive: 0xff2a2a, emissiveIntensity: 2 }),
  ledAmber: std({ color: 0xe89a12, roughness: 0.35, metalness: 0, emissive: 0xffa500, emissiveIntensity: 1.8 }),
};

// ------------------------------------------------------------------ Helpers

function box(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cyl(
  parent: THREE.Group,
  radiusTop: number,
  radiusBottom: number,
  height: number,
  segments: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Insertion pin: radius 0.1 cylinder from y = -0.8 up to `topY` at (x, z). */
function pin(parent: THREE.Group, x: number, z: number, topY: number, material: THREE.Material = MAT.silver): THREE.Mesh {
  const height = topY - PIN_BOTTOM_Y;
  return cyl(parent, PIN_RADIUS, PIN_RADIUS, height, 12, material, x, PIN_BOTTOM_Y + height / 2, z);
}

/** Flat square header pin sticking up from a black strip. */
function headerPinUp(parent: THREE.Group, x: number, baseY: number, z: number, material: THREE.Material = MAT.gold): void {
  box(parent, 0.13, 0.52, 0.13, material, x, baseY + 0.26, z);
}

/** Cylinder stretched between two points (bent leads / straps). */
function segmentBetween(
  parent: THREE.Group,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  radius: number,
  material: THREE.Material,
): THREE.Mesh {
  const a = new THREE.Vector3(ax, ay, az);
  const b = new THREE.Vector3(bx, by, bz);
  const dir = new THREE.Vector3().subVectors(b, a);
  const length = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 10), material);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, startSize: number): void {
  let size = startSize;
  ctx.font = `700 ${size}px Arial, Helvetica, sans-serif`;
  while (ctx.measureText(text).width > maxWidth && size > 12) {
    size -= 2;
    ctx.font = `700 ${size}px Arial, Helvetica, sans-serif`;
  }
}

/** Floating label: white pill, dark border, large dark text. */
function makeLabelSprite(label: string, y: number): THREE.Sprite {
  const text = label.trim();
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    roundedRectPath(ctx, 8, 10, 496, 124, 52);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#14171c';
    ctx.stroke();
    fitFont(ctx, text, 430, 78);
    ctx.fillStyle = '#14171c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 76);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  sprite.name = 'label-sprite';
  const width = Math.min(3.0, Math.max(1.3, 0.85 + text.length * 0.17));
  sprite.scale.set(width, (width * 144) / 512, 1);
  sprite.position.set(0, y, 0);
  sprite.renderOrder = 10;
  return sprite;
}

function canvasTexture(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w = 512, h = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function textMaterial(texture: THREE.CanvasTexture): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    roughness: 0.85,
    metalness: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
}

/** Single-line transparent text plane (caller sets rotation/position). */
function makeTextPlane(text: string, width: number, height: number, fontSize = 64, color = '#f5f5f5'): THREE.Mesh {
  const texture = canvasTexture((ctx, w, h) => {
    fitFont(ctx, text, w - 36, fontSize);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 2);
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), textMaterial(texture));
  mesh.receiveShadow = true;
  return mesh;
}

/** Multi-line transparent text plane, lines evenly stacked. */
function makeMultiTextPlane(lines: string[], width: number, height: number, color = '#f5f5f5', fontSize = 62): THREE.Mesh {
  const texture = canvasTexture((ctx, w, h) => {
    const lineH = h / lines.length;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => {
      fitFont(ctx, line, w - 36, fontSize);
      ctx.fillText(line, w / 2, lineH * (i + 0.5) + 2);
    });
  }, 512, 256);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), textMaterial(texture));
  mesh.receiveShadow = true;
  return mesh;
}

/** Lay a plane flat on a horizontal surface (normal +Y, text up toward -Z). */
function flatOnTop(mesh: THREE.Mesh, x: number, y: number, z: number, spin = 0): THREE.Mesh {
  mesh.rotation.x = -Math.PI / 2;
  if (spin !== 0) mesh.rotateZ(spin);
  mesh.position.set(x, y, z);
  return mesh;
}

function finish(group: THREE.Group, id: string, type: string, label: string, labelY: number): THREE.Group {
  if (label.trim().length > 0) {
    group.add(makeLabelSprite(label, labelY));
  }
  group.userData = { componentId: id, type, label };
  return group;
}

/**
 * DIP body extruded along +Y after rotation: shape X = width, shape Y = length
 * (shape +Y end becomes world -Z, where the semicircular notch is cut).
 * Bottom of the extrusion sits at y = bottomY.
 */
function dipBody(width: number, length: number, height: number, bottomY: number, material: THREE.Material): THREE.Mesh {
  const halfW = width / 2;
  const halfL = length / 2;
  const notchR = Math.min(0.34, halfW * 0.55);
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, -halfL);
  shape.lineTo(halfW, -halfL);
  shape.lineTo(halfW, halfL);
  shape.lineTo(notchR, halfL);
  shape.absarc(0, halfL, notchR, 0, Math.PI, true);
  shape.lineTo(-halfW, halfL);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(0, bottomY, 0);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------- Arduino Uno
// Board 6.2 (x) x 9 (z). Referencia en dos filas (como el Uno real y el GLB):
// derecha (+X): 5V (3,-1), GND (3,-2) · izquierda (-X): D2 (-3,-3), D13 (-3,0).

function buildArduinoUno(id: string, label: string): THREE.Group {
  const group = new THREE.Group();
  const boardT = 0.18;
  const top = boardT;

  // --- PCB azul con borde inferior oscurecido
  box(group, 6.2, boardT, 9, MAT.pcbBlue, 0, boardT / 2, 0);
  box(group, 6.2, 0.05, 9, MAT.pcbBlueDark, 0, 0.025, 0);

  // Agujeros de montaje en las esquinas
  for (const [hx, hz] of [[-2.75, -4.05], [2.75, -4.05], [-2.75, 4.05], [2.75, 4.05]] as Array<[number, number]>) {
    cyl(group, 0.16, 0.16, 0.03, 14, MAT.holeBlack, hx, top + 0.015, hz);
  }

  // --- USB-B plateado grande en el extremo -Z, sobresaliendo del borde
  box(group, 1.75, 0.88, 1.45, MAT.silver, -1.85, top + 0.44, -3.85);
  box(group, 1.45, 0.58, 0.06, MAT.holeBlack, -1.85, top + 0.44, -4.59);
  box(group, 1.15, 0.16, 0.05, MAT.silverDark, -1.85, top + 0.38, -4.6);
  box(group, 1.75, 0.05, 0.1, MAT.silverDark, -1.85, top + 0.9, -4.3);
  box(group, 1.75, 0.05, 0.1, MAT.silverDark, -1.85, top + 0.9, -3.45);

  // --- Botón de reset junto al USB
  box(group, 0.55, 0.26, 0.55, MAT.black, -0.55, top + 0.13, -3.85);
  cyl(group, 0.17, 0.17, 0.12, 12, MAT.grey, -0.55, top + 0.32, -3.85);

  // --- Chip USB-serial (16U2) cerca del USB
  box(group, 1.05, 0.18, 0.65, MAT.black, -1.95, top + 0.09, -2.15);
  for (const side of [-1, 1]) {
    for (const oz of [-0.18, 0.18]) {
      box(group, 0.22, 0.06, 0.12, MAT.silver, -1.95 + side * 0.62, top + 0.04, -2.15 + oz);
    }
  }
  group.add(flatOnTop(makeTextPlane('16U2', 0.7, 0.32, 58, '#d9d9d9'), -1.95, top + 0.195, -2.15));

  // --- ATmega328Pprincipal: DIP largo a lo largo de Z, muesca hacia -Z
  const megaX = 0.55;
  const megaZ = -0.9;
  const megaH = 0.34;
  const megaBottom = top + 0.14;
  const mega = dipBody(0.9, 4.6, megaH, megaBottom, MAT.blackMatte);
  mega.position.set(megaX, megaBottom, megaZ);
  group.add(mega);
  const megaTop = megaBottom + megaH;
  // Patas planas del DIP (7 por lado)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i += 1) {
      const pz = megaZ - 1.9 + i * 0.63;
      box(group, 0.34, 0.06, 0.2, MAT.silver, megaX + side * 0.58, top + 0.06, pz);
    }
  }
  // Punto del pin 1 junto a la muesca
  cyl(group, 0.12, 0.12, 0.04, 12, MAT.whiteMark, megaX - 0.24, megaTop + 0.02, megaZ - 1.95);
  // Texto del chip leído a lo largo de su eje
  const megaText = makeMultiTextPlane(['ATMEGA328P', 'UNO R3 · 2147'], 1.9, 0.62, '#dedede', 58);
  flatOnTop(megaText, megaX, megaTop + 0.012, megaZ + 0.2, Math.PI / 2);
  group.add(megaText);

  // --- Cristal plateado junto al micro
  box(group, 0.55, 0.14, 0.95, MAT.silver, 1.65, top + 0.07, -2.55);
  cyl(group, 0.27, 0.27, 0.14, 14, MAT.silver, 1.65, top + 0.07, -2.55);

  // --- Condensadores electrolíticos (zona de alimentación, lado -X)
  for (const cz of [-1.35, -0.45]) {
    cyl(group, 0.34, 0.34, 0.88, 18, MAT.capacitorBlue, -2.45, top + 0.44, cz);
    cyl(group, 0.325, 0.325, 0.05, 18, MAT.silver, -2.45, top + 0.9, cz);
    box(group, 0.06, 0.5, 0.14, MAT.whiteMark, -2.45, top + 0.45, cz - 0.33);
  }

  // --- Regulador de voltaje con lengüeta metálica atornillada
  box(group, 0.72, 0.58, 0.36, MAT.black, -2.3, top + 0.29, 1.9);
  box(group, 0.72, 0.5, 0.06, MAT.silver, -2.3, top + 0.35, 2.11);
  cyl(group, 0.09, 0.09, 0.08, 10, MAT.silverDark, -2.3, top + 0.42, 2.16,).rotation.x = Math.PI / 2;

  // --- Jack de alimentación negro en la esquina +Z / -X
  box(group, 1.05, 0.82, 1.15, MAT.black, -2.15, top + 0.41, 3.45);
  const jack = cyl(group, 0.4, 0.4, 0.55, 18, MAT.black, -2.15, top + 0.42, 4.15);
  jack.rotation.x = Math.PI / 2;
  const jackHole = cyl(group, 0.18, 0.18, 0.06, 14, MAT.holeBlack, -2.15, top + 0.42, 4.44);
  jackHole.rotation.x = Math.PI / 2;
  const jackPin = cyl(group, 0.06, 0.06, 0.1, 8, MAT.silver, -2.15, top + 0.42, 4.44);
  jackPin.rotation.x = Math.PI / 2;

  // --- Cabecera ICSP 2x3 al sur del ATmega
  box(group, 1.35, 0.22, 0.5, MAT.black, 0.45, top + 0.11, 2.55);
  for (const dx of [-0.4, 0, 0.4]) {
    for (const dz of [-0.13, 0.13]) {
      box(group, 0.11, 0.34, 0.11, MAT.gold, 0.45 + dx, top + 0.32, 2.55 + dz);
    }
  }
  group.add(flatOnTop(makeTextPlane('ICSP', 0.85, 0.3, 60), 0.45, top + 0.012, 3.05));

  // --- LEDs: verde ON (intensidad 2) y ámbar del pin 13 (L)
  box(group, 0.36, 0.14, 0.22, MAT.ledGreen, 1.35, top + 0.07, 1.95);
  group.add(flatOnTop(makeTextPlane('ON', 0.55, 0.28, 64), 1.35, top + 0.012, 2.35));
  box(group, 0.36, 0.14, 0.22, MAT.ledAmber, 2.0, top + 0.07, 1.95);
  group.add(flatOnTop(makeTextPlane('L·13', 0.7, 0.28, 60), 2.0, top + 0.012, 2.35));
  // TX / RX pequeños junto al chip 16U2
  box(group, 0.26, 0.11, 0.17, MAT.ledAmber, -1.15, top + 0.055, -2.5);
  box(group, 0.26, 0.11, 0.17, MAT.ledGreen, -1.15, top + 0.055, -2.05);
  group.add(flatOnTop(makeTextPlane('TX RX', 0.8, 0.28, 56), -1.15, top + 0.012, -1.55));

  // --- Headers en ambos bordes: tiras negras con pines dorados EXACTOS en los
  // terminales de referencia del layout (power a la derecha, digital a la izquierda).
  box(group, 0.44, 0.28, 3.4, MAT.black, 2.9, top + 0.14, -2.3); // fila power (+X)
  box(group, 0.44, 0.28, 4.4, MAT.black, -2.9, top + 0.14, -1.5); // fila digital (-X)
  const terminals: Array<{ name: string; x: number; z: number }> = [
    { name: '5V', x: 3, z: -1 },
    { name: 'GND', x: 3, z: -2 },
    { name: 'D2', x: -3, z: -3 },
    { name: 'D13', x: -3, z: 0 },
  ];
  for (const t of terminals) {
    headerPinUp(group, t.x, top + 0.28, t.z); // pin dorado visible en el borde
    pin(group, t.x, t.z, top + 0.1, MAT.gold); // pata r=0.1 hasta y = -0.8
    group.add(flatOnTop(makeTextPlane(t.name, 0.85, 0.3, 66), t.x > 0 ? 2.22 : -2.22, top + 0.012, t.z));
    box(group, 0.34, 0.02, 0.06, MAT.whiteMark, t.x > 0 ? 2.72 : -2.72, top + 0.29, t.z);
  }
  for (const ez of [-3.9, -2.9, -0.1, 0.65, 1.75]) {
    headerPinUp(group, 3.02, top + 0.24, ez);
  }
  for (const ez of [-3.9, -2.0, -1.0, 1.0, 2.0]) {
    headerPinUp(group, -3.02, top + 0.24, ez);
  }

  // --- Serigrafía principal de la placa
  const silk = makeMultiTextPlane(['ARDUINO', 'UNO R3'], 2.3, 1.0, '#ffffff', 72);
  group.add(flatOnTop(silk, -1.45, top + 0.012, 0.95));
  group.add(flatOnTop(makeTextPlane('www.arduino.cc', 1.7, 0.32, 52), -1.45, top + 0.012, 1.7));

  return finish(group, id, 'arduino-uno', label, 2.6);
}

// ------------------------------------------------------------------- Chip DIP
// Pines 1-4 en x = -1.1 (z = -3,-1,1,3); pines 5-8 en x = +1.1 (z = 3,1,-1,-3).

function buildChipDip(id: string, label: string): THREE.Group {
  const group = new THREE.Group();
  const bodyH = 0.5;
  const bodyBottom = 0.55;
  const bodyTop = bodyBottom + bodyH;

  // Cuerpo DIP-8 (1.5 x 7.2) con muesca semicircular en el extremo del pin 1 (-Z)
  const body = dipBody(1.5, 7.2, bodyH, bodyBottom, MAT.blackMatte);
  group.add(body);
  // Filete superior ligeramente insetado
  box(group, 1.3, 0.06, 6.7, MAT.darkGrey, 0, bodyTop + 0.02, 0.1);

  // 8 patas: ala horizontal desde el cuerpo + pin cilíndrico r=0.1 en la
  // posición exacta del terminal, bajando hasta y = -0.8.
  const pinZ: Array<{ x: number; z: number }> = [
    { x: -1.1, z: -3 }, { x: -1.1, z: -1 }, { x: -1.1, z: 1 }, { x: -1.1, z: 3 },
    { x: 1.1, z: 3 }, { x: 1.1, z: 1 }, { x: 1.1, z: -1 }, { x: 1.1, z: -3 },
  ];
  for (const p of pinZ) {
    const side = Math.sign(p.x);
    box(group, 0.5, 0.07, 0.34, MAT.silver, side * 0.9, bodyBottom + 0.04, p.z);
    pin(group, p.x, p.z, bodyBottom + 0.06, MAT.silver);
  }

  // Punto del pin 1 en la esquina de la muesca (lado de los pines 1-4, -Z)
  cyl(group, 0.14, 0.14, 0.04, 14, MAT.whiteMark, -0.42, bodyTop + 0.06, -3.05);
  // Texto del chip a lo largo del cuerpo
  const topText = makeMultiTextPlane(['NE555', 'DIP-8'], 2.6, 0.85, '#e3e3e3', 66);
  flatOnTop(topText, 0, bodyTop + 0.062, 0.5, Math.PI / 2);
  group.add(topText);

  return finish(group, id, 'chip-dip', label, 1.9);
}

// ----------------------------------------------------------------- Transistor
// Patas C/B/E en x = -0.9 / 0 / +0.9, z = 1.2. Cuerpo TO-92 con cara plana
// redondeada por arriba y letras en la cara frontal.

function buildTransistor(id: string, label: string): THREE.Group {
  const group = new THREE.Group();
  const bodyBottom = 1.12;
  const straightH = 0.55;
  const radius = 0.95;
  const thickness = 0.85;

  // Cuerpo TO-92: perfil en D extruido en Z (cara frontal plana en +Z)
  const shape = new THREE.Shape();
  shape.moveTo(-radius, 0);
  shape.lineTo(radius, 0);
  shape.lineTo(radius, straightH);
  shape.absarc(0, straightH, radius, 0, Math.PI, false);
  shape.lineTo(-radius, 0);
  shape.closePath();
  const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  const body = new THREE.Mesh(bodyGeo, MAT.blackMatte);
  body.position.set(0, bodyBottom, -thickness / 2);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Patas: pin cilíndrico r=0.1 en (C/B/E, z=1.2) hasta y=-0.8, con tramo
  // inclinado que sale de la base del cuerpo y se dobla hacia +Z.
  for (const lx of [-0.9, 0, 0.9]) {
    pin(group, lx, 1.2, 0.5, MAT.silver);
    segmentBetween(group, lx, 0.48, 1.2, lx, bodyBottom - 0.05, 0.18, 0.09, MAT.silver);
    box(group, 0.2, 0.07, 0.3, MAT.silver, lx, bodyBottom - 0.04, 0.05);
  }

  // Letras en la cara frontal plana
  const frontText = makeMultiTextPlane(['2N2222', '222A'], 1.45, 0.8, '#e8e8e8', 64);
  frontText.position.set(0, bodyBottom + 0.88, thickness / 2 + 0.012);
  group.add(frontText);

  return finish(group, id, 'transistor', label, 3.5);
}

// ---------------------------------------------------------------------- Relé
// Terminales VCC/GND/IN en x = -2 / 0 / +2, z = 2.2 y contactos COM/NO/NC en z = -1.8, con pines dorados.

function buildRelay(id: string, label: string): THREE.Group {
  const group = new THREE.Group();

  // PCB del módulo (5.6 x 5.2)
  box(group, 5.6, 0.16, 5.2, MAT.pcbBlue, 0, 0.08, 0);
  const pcbTop = 0.16;
  for (const [hx, hz] of [[-2.45, -2.25], [2.45, -2.25]] as Array<[number, number]>) {
    cyl(group, 0.15, 0.15, 0.03, 12, MAT.holeBlack, hx, pcbTop + 0.015, hz);
  }

  // --- Tira de entrada: header negro + pines dorados EXACTOS (VCC/GND/IN)
  box(group, 4.9, 0.28, 0.52, MAT.black, 0, pcbTop + 0.14, 2.2);
  const relayTerminals: Array<{ name: string; x: number }> = [
    { name: 'VCC', x: -2 },
    { name: 'GND', x: 0 },
    { name: 'IN', x: 2 },
  ];
  for (const t of relayTerminals) {
    headerPinUp(group, t.x, pcbTop + 0.28, 2.2);
    pin(group, t.x, 2.2, pcbTop + 0.08, MAT.gold); // r=0.1 hasta y = -0.8
    group.add(flatOnTop(makeTextPlane(t.name, 0.95, 0.32, 64), t.x, pcbTop + 0.012, 1.68));
  }
  for (const ex of [-1, 1]) {
    headerPinUp(group, ex, pcbTop + 0.24, 2.2);
  }

  // --- Tira de salida: contactos COM/NO/NC en el borde opuesto (z = -1.8)
  box(group, 4.9, 0.28, 0.52, MAT.black, 0, pcbTop + 0.14, -1.8);
  const relayOutTerminals: Array<{ name: string; x: number }> = [
    { name: 'COM', x: -2 },
    { name: 'NO', x: 0 },
    { name: 'NC', x: 2 },
  ];
  for (const t of relayOutTerminals) {
    headerPinUp(group, t.x, pcbTop + 0.28, -1.8);
    pin(group, t.x, -1.8, pcbTop + 0.08, MAT.gold); // r=0.1 hasta y = -0.8
    group.add(flatOnTop(makeTextPlane(t.name, 0.95, 0.32, 64), t.x, pcbTop + 0.012, -1.28));
  }

  // --- Caja del relé azul (izquierda)
  const relayW = 2.6;
  const relayH = 1.7;
  const relayD = 2.3;
  const relayX = -1.05;
  const relayZ = -1.05;
  const relayTop = pcbTop + relayH;
  box(group, relayW, relayH, relayD, MAT.relayBlue, relayX, pcbTop + relayH / 2, relayZ);
  // Tapa superior con leve insetado
  box(group, relayW - 0.18, 0.08, relayD - 0.18, MAT.relayDarkBlue, relayX, relayTop + 0.03, relayZ);
  // Texto superior
  const topText = makeMultiTextPlane(['SONGLE', 'SRD-05VDC'], 2.1, 0.85, '#ffffff', 60);
  group.add(flatOnTop(topText, relayX, relayTop + 0.085, relayZ));

  // Diagrama de contactos + tensión en la cara frontal (+Z)
  const frontZ = relayZ + relayD / 2;
  const diagram = canvasTexture((ctx, w, h) => {
    ctx.strokeStyle = '#dbeafe';
    ctx.lineWidth = 7;
    ctx.strokeRect(96, 26, 150, 84); // bobina
    ctx.beginPath(); // contacto móvil
    ctx.moveTo(300, 42);
    ctx.lineTo(392, 78);
    ctx.moveTo(392, 78);
    ctx.lineTo(452, 78);
    ctx.moveTo(452, 62);
    ctx.lineTo(452, 94); // contacto fijo
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 56px Arial, Helvetica, sans-serif';
    ctx.fillText('10A 250V~', w / 2, 168);
    ctx.font = '700 40px Arial, Helvetica, sans-serif';
    ctx.fillText('COM NO NC', w / 2, 222);
  }, 512, 256);
  const diagramPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.25, 1.12), textMaterial(diagram));
  diagramPlane.position.set(relayX, pcbTop + relayH * 0.52, frontZ + 0.012);
  diagramPlane.receiveShadow = true;
  group.add(diagramPlane);
  // Ranuras decorativas sobre/bajo el diagrama
  box(group, 2.3, 0.07, 0.03, MAT.relayDarkBlue, relayX, relayTop - 0.16, frontZ + 0.015);
  box(group, 2.3, 0.07, 0.03, MAT.relayDarkBlue, relayX, pcbTop + 0.18, frontZ + 0.015);

  // --- Bloque verde de terminales de tornillo (derecha, contactos hacia +X)
  box(group, 1.55, 1.12, 2.05, MAT.terminalGreen, 1.85, pcbTop + 0.56, -1.05);
  for (const tz of [-1.68, -1.05, -0.42]) {
    const screw = cyl(group, 0.26, 0.26, 0.12, 16, MAT.silver, 2.66, pcbTop + 0.72, tz);
    screw.rotation.z = Math.PI / 2;
    box(group, 0.05, 0.07, 0.34, MAT.darkGrey, 2.73, pcbTop + 0.72, tz);
    box(group, 0.06, 0.3, 0.42, MAT.holeBlack, 2.64, pcbTop + 0.26, tz);
  }
  group.add(flatOnTop(makeTextPlane('NO COM NC', 1.5, 0.3, 54), 1.85, pcbTop + 1.135, -1.05));

  // --- Driver (transistor) + LED rojo emisor fuerte junto a la entrada
  box(group, 0.85, 0.3, 0.55, MAT.black, 1.15, pcbTop + 0.15, 1.0);
  box(group, 0.38, 0.24, 0.26, MAT.ledRed, 0.35, pcbTop + 0.12, 1.15);
  group.add(flatOnTop(makeTextPlane('LED', 0.6, 0.26, 58, '#ffb4b4'), 0.35, pcbTop + 0.012, 1.62));

  return finish(group, id, 'relay', label, 2.9);
}

// -------------------------------------------------------------------- Buzzer
// Patas + / - en x = -0.8 / +0.8, z = 1.4. Cilindro negro con agujero y marca +.

function buildBuzzer(id: string, label: string): THREE.Group {
  const group = new THREE.Group();

  // Base + cuerpo cilíndrico negro con tapa superior escalonada
  cyl(group, 1.5, 1.52, 0.2, 28, MAT.blackMatte, 0, 0.22, 0);
  cyl(group, 1.45, 1.48, 0.58, 28, MAT.black, 0, 0.55, 0);
  cyl(group, 1.28, 1.42, 0.14, 28, MAT.blackMatte, 0, 0.9, 0);
  const topY = 0.97;
  // Junta lateral fina alrededor del cuerpo
  const seam = new THREE.Mesh(new THREE.TorusGeometry(1.47, 0.035, 8, 36), MAT.darkGrey);
  seam.rotation.x = Math.PI / 2;
  seam.position.set(0, 0.34, 0);
  seam.castShadow = true;
  seam.receiveShadow = true;
  group.add(seam);

  // Agujero superior: aro + fondo oscuro + pared interior
  const holeZ = -0.38;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.06, 10, 24), MAT.darkGrey);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, topY + 0.01, holeZ);
  ring.castShadow = true;
  ring.receiveShadow = true;
  group.add(ring);
  cyl(group, 0.32, 0.3, 0.05, 20, MAT.holeBlack, 0, topY - 0.01, holeZ);

  // Leads: pletinas planas desde el cuerpo + pin r=0.1 EXACTO en (±0.8, 1.4)
  for (const side of [-1, 1]) {
    box(group, 0.3, 0.07, 0.85, MAT.silver, side * 0.8, 0.3, 1.12);
    pin(group, side * 0.8, 1.4, 0.32, MAT.silver);
  }

  // Marcas de polaridad sobre la tapa (+ sobre la pata izquierda, como layout)
  group.add(flatOnTop(makeTextPlane('+', 0.6, 0.6, 110, '#ffffff'), -0.8, topY + 0.012, 0.92));
  group.add(flatOnTop(makeTextPlane('−', 0.6, 0.6, 110, '#ffffff'), 0.8, topY + 0.012, 0.92));
  group.add(flatOnTop(makeTextPlane('BUZZER 5V', 1.5, 0.36, 60, '#cfcfcf'), 0, topY + 0.012, 0.45));

  return finish(group, id, 'buzzer', label, 2.1);
}

// --------------------------------------------------------------------- Mapa

export const buildersC: Record<string, (id: string, label: string) => THREE.Group> = {
  'arduino-uno': buildArduinoUno,
  'chip-dip': buildChipDip,
  transistor: buildTransistor,
  relay: buildRelay,
  buzzer: buildBuzzer,
};
