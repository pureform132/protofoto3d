import * as THREE from 'three';

export const COMPONENT_TYPES_C = ['arduino-uno', 'chip-dip', 'transistor', 'relay', 'buzzer'] as const;

type StdParams = {
  color: number;
  roughness?: number;
  metalness?: number;
  emissive?: number;
  emissiveIntensity?: number;
};

function std({ color, roughness = 0.75, metalness = 0.05, emissive, emissiveIntensity }: StdParams): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    ...(emissive !== undefined ? { emissive, emissiveIntensity: emissiveIntensity ?? 1 } : {}),
  });
}

const MAT = {
  black: std({ color: 0x17181a, roughness: 0.55, metalness: 0.08 }),
  blackMatte: std({ color: 0x1b1c1e, roughness: 0.8, metalness: 0.02 }),
  holeBlack: std({ color: 0x050506, roughness: 0.95, metalness: 0 }),
  pcbBlue: std({ color: 0x0072a8, roughness: 0.62, metalness: 0.08 }),
  relayBlue: std({ color: 0x1a56c8, roughness: 0.55, metalness: 0.08 }),
  relayDarkBlue: std({ color: 0x123a8a, roughness: 0.6, metalness: 0.05 }),
  terminalGreen: std({ color: 0x14532d, roughness: 0.65, metalness: 0.05 }),
  silver: std({ color: 0xc3c9d1, roughness: 0.32, metalness: 0.88 }),
  silverDark: std({ color: 0x8d939b, roughness: 0.45, metalness: 0.8 }),
  gold: std({ color: 0xd8b25a, roughness: 0.35, metalness: 0.85 }),
  grey: std({ color: 0x9aa0a6, roughness: 0.6, metalness: 0.25 }),
  darkGrey: std({ color: 0x2b2d30, roughness: 0.7, metalness: 0.15 }),
  capacitorBlue: std({ color: 0x122c5e, roughness: 0.5, metalness: 0.15 }),
  whiteMark: std({ color: 0xe8e8e8, roughness: 0.7, metalness: 0.02 }),
  ledGreen: std({ color: 0x1f9d55, roughness: 0.4, metalness: 0, emissive: 0x18c964, emissiveIntensity: 1.4 }),
  ledRed: std({ color: 0xb91c1c, roughness: 0.4, metalness: 0, emissive: 0xef4444, emissiveIntensity: 1.3 }),
  ledAmber: std({ color: 0xd97706, roughness: 0.4, metalness: 0, emissive: 0xf59e0b, emissiveIntensity: 1.1 }),
};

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

function fitFont(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, startSize: number): void {
  let size = startSize;
  ctx.font = `700 ${size}px Arial, sans-serif`;
  while (ctx.measureText(text).width > maxWidth && size > 12) {
    size -= 2;
    ctx.font = `700 ${size}px Arial, sans-serif`;
  }
}

function makeLabelSprite(label: string, y: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(12, 17, 27, 0.88)';
    ctx.fillRect(6, 24, 500, 80);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 24, 500, 80);
    fitFont(ctx, label, 460, 50);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 256, 66);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  sprite.scale.set(2.6, 0.65, 1);
  sprite.position.set(0, y, 0);
  return sprite;
}

function makeTextPlane(text: string, width: number, height: number, fontSize = 52, color = '#f5f5f5'): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    fitFont(ctx, text, 470, fontSize);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 66);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    roughness: 0.85,
    metalness: 0,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.receiveShadow = true;
  return mesh;
}

function finish(group: THREE.Group, id: string, type: string, label: string, labelY: number): THREE.Group {
  if (label.trim().length > 0) {
    group.add(makeLabelSprite(label, labelY));
  }
  group.userData = { componentId: id, type, label };
  return group;
}

// ---------------------------------------------------------------- Arduino Uno

function buildArduinoUno(id: string, label: string): THREE.Group {
  const group = new THREE.Group();
  const boardW = 8.4;
  const boardD = 6.2;
  const boardT = 0.18;
  const top = boardT;

  // PCB azul
  box(group, boardW, boardT, boardD, MAT.pcbBlue, 0, boardT / 2, 0);

  // Serigrafía sobre la placa
  const silkscreen = makeTextPlane('ARDUINO UNO', 3.4, 0.85, 58);
  silkscreen.rotation.x = -Math.PI / 2;
  silkscreen.position.set(1.4, top + 0.012, -2.05);
  group.add(silkscreen);

  // Conector USB plateado (borde izquierdo, hacia atrás)
  box(group, 1.9, 0.8, 1.7, MAT.silver, -4.55, 0.58, -1.4);
  box(group, 0.06, 0.45, 1.25, MAT.holeBlack, -5.52, 0.58, -1.4);
  box(group, 1.5, 0.04, 0.09, MAT.silverDark, -4.55, 0.99, -1.72);
  box(group, 1.5, 0.04, 0.09, MAT.silverDark, -4.55, 0.99, -1.38);
  box(group, 1.5, 0.04, 0.09, MAT.silverDark, -4.55, 0.99, -1.04);

  // Jack de alimentación (cilindro, eje X) en la esquina frontal izquierda
  const jack = cyl(group, 0.42, 0.42, 1.1, 16, MAT.black, -3.95, 0.6, 1.65);
  jack.rotation.z = Math.PI / 2;
  const jackHole = cyl(group, 0.17, 0.17, 0.08, 12, MAT.holeBlack, -4.52, 0.6, 1.65);
  jackHole.rotation.z = Math.PI / 2;

  // Botón de reset
  box(group, 0.55, 0.28, 0.55, MAT.darkGrey, -3.35, top + 0.14, -0.15);
  box(group, 0.3, 0.08, 0.3, MAT.grey, -3.35, top + 0.32, -0.15);

  // Microcontrolador principal
  box(group, 2.6, 0.24, 1.15, MAT.black, 0.85, top + 0.12, 0.95);
  cyl(group, 0.11, 0.11, 0.04, 10, MAT.whiteMark, -0.15, top + 0.26, 0.6);

  // Cristal plateado junto al micro
  const crystal = cyl(group, 0.3, 0.3, 0.14, 14, MAT.silver, 2.75, top + 0.07, 0.95);
  crystal.scale.set(1.5, 1, 0.75);

  // Chip ATmega secundario / USB-serial
  box(group, 1.25, 0.2, 0.85, MAT.black, -1.55, top + 0.1, -0.75);

  // Regulador de voltaje con pestaña metálica
  box(group, 0.75, 0.5, 0.38, MAT.black, -2.1, top + 0.25, 2.05);
  box(group, 0.75, 0.42, 0.06, MAT.silver, -2.1, top + 0.3, 2.27);

  // Condensadores electrolíticos
  const capPositions: Array<[number, number]> = [
    [3.45, -1.15],
    [2.75, -1.95],
  ];
  for (const [cx, cz] of capPositions) {
    cyl(group, 0.34, 0.34, 0.9, 16, MAT.capacitorBlue, cx, top + 0.45, cz);
    cyl(group, 0.33, 0.33, 0.05, 16, MAT.silver, cx, top + 0.92, cz);
  }

  // Cabecera ICSP pequeña
  box(group, 1.5, 0.2, 0.4, MAT.black, 3.2, top + 0.1, -0.15);

  // LEDs de estado
  box(group, 0.3, 0.09, 0.2, MAT.ledGreen, -0.45, top + 0.05, -1.85);
  box(group, 0.3, 0.09, 0.2, MAT.ledAmber, 0.1, top + 0.05, -1.85);
  box(group, 0.3, 0.09, 0.2, MAT.ledRed, -1.0, top + 0.05, -1.85);

  // Tiras de pines (headers) en los lados largos
  for (const sideZ of [-2.78, 2.78]) {
    box(group, 7.0, 0.22, 0.38, MAT.black, 0, top + 0.11, sideZ);
    for (let i = 0; i < 10; i += 1) {
      const px = -2.88 + i * 0.64;
      box(group, 0.09, 0.55, 0.09, MAT.gold, px, top + 0.42, sideZ);
    }
  }

  return finish(group, id, 'arduino-uno', label, 2.5);
}

// ------------------------------------------------------------------- Chip DIP

function buildChipDip(id: string, label: string): THREE.Group {
  const group = new THREE.Group();
  const bodyW = 1.5;
  const bodyL = 3.8;
  const bodyH = 0.45;
  const legH = 0.32;
  const r = 0.32;

  // Cuerpo con muesca semicircular en un extremo corto (extrusión)
  const halfW = bodyW / 2;
  const halfL = bodyL / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, -halfL);
  shape.lineTo(halfW, -halfL);
  shape.lineTo(halfW, halfL);
  shape.lineTo(r, halfL);
  shape.absarc(0, halfL, r, 0, Math.PI, true);
  shape.lineTo(-halfW, halfL);
  shape.closePath();
  const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth: bodyH, bevelEnabled: false });
  bodyGeo.rotateX(-Math.PI / 2);
  const body = new THREE.Mesh(bodyGeo, MAT.blackMatte);
  body.position.set(0, legH, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 8 patas: 4 por lado, en forma de L
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) {
      const pz = -1.35 + i * 0.9;
      box(group, 0.55, 0.07, 0.24, MAT.silver, side * 0.82, legH + 0.02, pz);
      box(group, 0.2, legH, 0.24, MAT.silver, side * 1.02, legH / 2, pz);
      box(group, 0.38, 0.06, 0.26, MAT.silverDark, side * 0.96, 0.03, pz);
    }
  }

  // Marca del pin 1 y texto superior
  cyl(group, 0.13, 0.13, 0.04, 12, MAT.grey, -0.45, legH + bodyH + 0.02, -1.45);
  const topText = makeTextPlane('DIP-8', 0.95, 0.24, 64, '#d4d4d4');
  topText.rotation.x = -Math.PI / 2;
  topText.position.set(0, legH + bodyH + 0.012, 0.55);
  group.add(topText);

  return finish(group, id, 'chip-dip', label, 1.9);
}

// ----------------------------------------------------------------- Transistor

function buildTransistor(id: string, label: string): THREE.Group {
  const group = new THREE.Group();
  const legH = 0.95;
  const bodyBottom = 0.85;
  const thickness = 0.52;

  // 3 patas metálicas
  for (const lx of [-0.42, 0, 0.42]) {
    box(group, 0.16, legH, 0.08, MAT.silver, lx, legH / 2, 0);
  }

  // Cuerpo TO-92: perfil en D (recto abajo, semicírculo arriba) extruido
  const shape = new THREE.Shape();
  shape.moveTo(-0.6, 0);
  shape.lineTo(0.6, 0);
  shape.lineTo(0.6, 0.95);
  shape.absarc(0, 0.95, 0.6, 0, Math.PI, false);
  shape.lineTo(-0.6, 0);
  shape.closePath();
  const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  const body = new THREE.Mesh(bodyGeo, MAT.blackMatte);
  body.position.set(0, bodyBottom, -thickness / 2);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Letras en la cara frontal plana
  const frontText = makeTextPlane('222A', 0.95, 0.24, 64, '#e5e5e5');
  frontText.position.set(0, bodyBottom + 0.75, thickness / 2 + 0.012);
  group.add(frontText);

  return finish(group, id, 'transistor', label, 3.4);
}

// ---------------------------------------------------------------------- Relé

function buildRelay(id: string, label: string): THREE.Group {
  const group = new THREE.Group();

  // PCB del módulo
  box(group, 3.4, 0.16, 2.4, MAT.pcbBlue, 0, 0.08, 0);
  const pcbTop = 0.16;

  // Caja del relé (azul)
  const relayW = 2.0;
  const relayH = 1.35;
  const relayD = 1.7;
  const relayX = -0.55;
  const relayZ = -0.1;
  box(group, relayW, relayH, relayD, MAT.relayBlue, relayX, pcbTop + relayH / 2, relayZ);

  // Ranuras decorativas en la cara frontal
  box(group, 1.7, 0.07, 0.03, MAT.relayDarkBlue, relayX, pcbTop + 0.95, relayZ + relayD / 2 + 0.015);
  box(group, 1.7, 0.07, 0.03, MAT.relayDarkBlue, relayX, pcbTop + 0.55, relayZ + relayD / 2 + 0.015);

  // Etiqueta superior
  const topText = makeTextPlane('SRD-05VDC', 1.7, 0.42, 54);
  topText.rotation.x = -Math.PI / 2;
  topText.position.set(relayX, pcbTop + relayH + 0.012, relayZ);
  group.add(topText);

  // Terminales metálicas que salen por la base frontal del relé
  for (const px of [-1.25, -0.55, 0.15]) {
    box(group, 0.2, 0.34, 0.08, MAT.silver, px, pcbTop + 0.17, relayZ + relayD / 2 + 0.04);
  }

  // Bloque de terminales de tornillo a la derecha (caras hacia +X)
  box(group, 0.85, 0.95, 1.9, MAT.terminalGreen, 1.22, pcbTop + 0.475, 0);
  for (const tz of [-0.6, 0, 0.6]) {
    const screw = cyl(group, 0.24, 0.24, 0.1, 14, MAT.silver, 1.68, pcbTop + 0.58, tz);
    screw.rotation.z = Math.PI / 2;
    box(group, 0.06, 0.22, 0.3, MAT.holeBlack, 1.66, pcbTop + 0.18, tz);
  }

  // Tira de pines de entrada en el borde frontal de la PCB
  box(group, 2.0, 0.18, 0.3, MAT.black, -0.75, pcbTop + 0.09, 1.02);
  for (let i = 0; i < 4; i += 1) {
    box(group, 0.09, 0.42, 0.09, MAT.gold, -1.5 + i * 0.5, pcbTop + 0.35, 1.02);
  }

  // LED indicador
  box(group, 0.26, 0.12, 0.18, MAT.ledRed, 0.42, pcbTop + 0.06, 0.88);

  return finish(group, id, 'relay', label, 2.7);
}

// -------------------------------------------------------------------- Buzzer

function buildBuzzer(id: string, label: string): THREE.Group {
  const group = new THREE.Group();

  // Cuerpo cilíndrico plano con tapa ligeramente menor
  cyl(group, 1.05, 1.05, 0.5, 24, MAT.black, 0, 0.25, 0);
  cyl(group, 0.94, 0.98, 0.12, 24, MAT.blackMatte, 0, 0.56, 0);

  // Agujero superior: aro + disco oscuro interior
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 8, 20), MAT.darkGrey);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, 0.625, -0.15);
  ring.castShadow = true;
  ring.receiveShadow = true;
  group.add(ring);
  cyl(group, 0.28, 0.28, 0.03, 16, MAT.holeBlack, 0, 0.63, -0.15);

  // Pads terminales metálicos que sobresalen por el frontal
  for (const side of [-1, 1]) {
    box(group, 0.34, 0.07, 0.55, MAT.silver, side * 0.5, 0.035, 1.02);
  }

  // Texto en la cara superior
  const topText = makeTextPlane('BUZZER 5V', 1.15, 0.29, 56, '#cfcfcf');
  topText.rotation.x = -Math.PI / 2;
  topText.position.set(0, 0.632, 0.55);
  group.add(topText);

  return finish(group, id, 'buzzer', label, 1.9);
}

// --------------------------------------------------------------------- Mapa

export const buildersC: Record<string, (id: string, label: string) => THREE.Group> = {
  'arduino-uno': buildArduinoUno,
  'chip-dip': buildChipDip,
  transistor: buildTransistor,
  relay: buildRelay,
  buzzer: buildBuzzer,
};
