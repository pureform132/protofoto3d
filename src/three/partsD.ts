import * as THREE from 'three';

/**
 * ProtoFoto 3D — componentes (grupo D).
 * Origen bajo el componente, y=0 superficie del board, Y arriba.
 * 1 unidad = 1 agujero (paso 2.54 mm). Bajo poligonaje, sin assets externos.
 */

export const COMPONENT_TYPES_D = ['dc-motor', 'servo', 'ultrasonic', 'lcd1602', 'seven-segment'] as const;

export type ComponentTypeD = (typeof COMPONENT_TYPES_D)[number];

type V3 = [number, number, number];

interface MatOpts {
  roughness?: number;
  metalness?: number;
  emissive?: number;
  emissiveIntensity?: number;
}

function std(color: number, opts: MatOpts = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.55,
    metalness: opts.metalness ?? 0.05,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
  });
}

function box(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  ry = 0,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  if (ry !== 0) mesh.rotation.y = ry;
  parent.add(mesh);
  return mesh;
}

function cyl(
  parent: THREE.Object3D,
  radius: number,
  height: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  rotation: V3 = [0, 0, 0],
  segments = 20,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, segments), material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  parent.add(mesh);
  return mesh;
}

function tube(
  parent: THREE.Object3D,
  points: V3[],
  radius: number,
  material: THREE.Material,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, radius, 6, false), material);
  parent.add(mesh);
  return mesh;
}

/** Sprite flotante con el label, visible solo si el label no esta vacio. */
function makeLabelSprite(text: string): THREE.Sprite {
  const font = '600 44px Arial, Helvetica, sans-serif';
  const measure = document.createElement('canvas').getContext('2d');
  const textW = measure ? measure.measureText(text).width : text.length * 26;
  const pad = 28;
  const w = Math.ceil(textW + pad * 2);
  const h = 72;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(12, 16, 24, 0.82)';
    ctx.beginPath();
    ctx.roundRect(1, 1, w - 2, h - 2, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, w / 2, h / 2 + 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }),
  );
  const height = 0.85;
  sprite.scale.set(height * (w / h), height, 1);
  sprite.renderOrder = 999;
  return sprite;
}

function finalize(
  group: THREE.Group,
  id: string,
  type: ComponentTypeD,
  label: string,
  labelY: number,
): THREE.Group {
  group.userData = { componentId: id, type, label };
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  if (label.trim() !== '') {
    const sprite = makeLabelSprite(label);
    sprite.position.set(0, labelY, 0);
    group.add(sprite);
  }
  return group;
}

/* ------------------------------------------------------------------ */
/* Motor DC: cilindro metalico horizontal, eje y patas/cables cortos   */
/* ------------------------------------------------------------------ */
function buildDcMotor(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const steel = std(0xb8bec6, { metalness: 0.85, roughness: 0.32 });
  const steelDark = std(0x6b7280, { metalness: 0.8, roughness: 0.45 });
  const dark = std(0x2b2f36, { metalness: 0.4, roughness: 0.55 });

  // Patas de montaje y pies apoyados en y=0
  for (const sx of [-1.05, 1.05]) {
    box(g, 0.18, 0.6, 1.15, sx, 0.34, 0, steelDark);
    box(g, 0.65, 0.12, 1.15, sx, 0.06, 0, dark);
  }

  // Cuerpo horizontal (eje X) con bandas y tapas
  cyl(g, 0.95, 3.4, 0, 1.45, 0, steel, [0, 0, Math.PI / 2], 24);
  cyl(g, 0.98, 0.2, -1.05, 1.45, 0, steelDark, [0, 0, Math.PI / 2], 24);
  cyl(g, 0.98, 0.2, 1.05, 1.45, 0, steelDark, [0, 0, Math.PI / 2], 24);
  cyl(g, 0.8, 0.5, 1.9, 1.45, 0, steelDark, [0, 0, Math.PI / 2], 24); // carcasa delantera
  cyl(g, 0.85, 0.35, -1.85, 1.45, 0, dark, [0, 0, Math.PI / 2], 24); // tapa trasera

  // Eje saliente
  cyl(g, 0.17, 1.25, 2.65, 1.45, 0, std(0xd6dae0, { metalness: 0.9, roughness: 0.22 }), [0, 0, Math.PI / 2], 16);
  cyl(g, 0.24, 0.3, 2.25, 1.45, 0, steelDark, [0, 0, Math.PI / 2], 16); // buje

  // Terminales traseros + cables cortos rojo/negro hasta el board
  box(g, 0.3, 0.22, 0.7, -2.05, 1.85, 0, dark);
  tube(g, [[-2.15, 1.8, 0.22], [-2.7, 1.45, 0.55], [-3.05, 0.55, 0.78], [-3.15, 0.07, 0.9]], 0.07, std(0xd92b20, { roughness: 0.5 }));
  tube(g, [[-2.15, 1.8, -0.22], [-2.7, 1.45, -0.5], [-3.05, 0.55, -0.68], [-3.15, 0.07, -0.78]], 0.07, std(0x1c1e22, { roughness: 0.5 }));

  return finalize(g, id, 'dc-motor', label, 3.45);
}

/* ------------------------------------------------------------------ */
/* Servo: caja azul/blanca con flancos, cuerno arriba y cable tricolor */
/* ------------------------------------------------------------------ */
function buildServo(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const blue = std(0x1e6fd9, { roughness: 0.45 });
  const blueDark = std(0x1858ad, { roughness: 0.5 });
  const white = std(0xf2f4f6, { roughness: 0.5 });
  const gray = std(0x9aa3ad, { metalness: 0.3, roughness: 0.5 });
  const dark = std(0x23262b, { roughness: 0.6 });

  // Flancos de montaje con tornillos en los extremos
  box(g, 3.4, 0.26, 1.45, 0, 1.02, 0, white);
  for (const sx of [-1.45, 1.45]) {
    cyl(g, 0.1, 0.3, sx, 1.04, 0, dark, [0, 0, 0], 12);
  }

  // Cuerpo principal azul, banda inferior y flancos blancos frontales
  box(g, 2.0, 1.9, 1.3, 0, 1.02, 0, blue);
  box(g, 2.04, 0.5, 1.34, 0, 0.32, 0, blueDark);
  box(g, 1.55, 1.0, 0.07, 0, 1.15, 0.68, white);
  box(g, 1.55, 1.0, 0.07, 0, 1.15, -0.68, white);
  box(g, 2.08, 0.38, 1.38, 0, 2.06, 0, white); // tapa superior
  for (const sx of [-0.85, 0.85]) {
    for (const sz of [-0.52, 0.52]) {
      cyl(g, 0.07, 0.12, sx, 2.27, sz, dark, [0, 0, 0], 10);
    }
  }

  // Eje de salida y cuerno en cruz sobre la tapa
  cyl(g, 0.33, 0.38, -0.45, 2.4, 0, gray, [0, 0, 0], 18);
  const horn = new THREE.Group();
  horn.position.set(-0.45, 2.63, 0);
  horn.rotation.y = 0.6;
  g.add(horn);
  box(horn, 1.85, 0.14, 0.42, 0, 0, 0, white);
  box(horn, 0.42, 0.14, 1.3, 0, 0, 0, white);
  for (const sx of [-0.72, 0, 0.72]) {
    cyl(horn, 0.09, 0.18, sx, 0.01, 0, dark, [0, 0, 0], 10);
  }

  // Cable tricolor (marron, rojo, naranja) saliendo por la cara trasera
  const leadColors = [0x7c2d12, 0xd92b20, 0xf97316];
  leadColors.forEach((color, i) => {
    const dx = (i - 1) * 0.15;
    tube(
      g,
      [
        [0.55 + dx, 0.55, -0.66],
        [0.7 + dx, 0.45, -1.35],
        [0.9 + dx, 0.14, -1.95],
        [1.1 + dx, 0.06, -2.5],
      ],
      0.055,
      std(color, { roughness: 0.5 }),
    );
  });

  return finalize(g, id, 'servo', label, 3.7);
}

/* ------------------------------------------------------------------ */
/* Ultrasonico HC-SR04: placa azul vertical con dos cilindros "ojos"   */
/* ------------------------------------------------------------------ */
function buildUltrasonic(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const pcb = std(0x1d4ed8, { roughness: 0.55 });
  const steel = std(0xb9c0c9, { metalness: 0.85, roughness: 0.35 });
  const face = std(0xd8dde3, { metalness: 0.7, roughness: 0.3 });
  const dark = std(0x23262b, { roughness: 0.55 });
  const white = std(0xffffff, { roughness: 0.6 });

  // Placa vertical apoyada sobre su fila de pines
  box(g, 4.6, 2.4, 0.16, 0, 1.45, 0, pcb);
  box(g, 2.4, 0.28, 0.34, 0, 0.28, 0, dark); // header inferior
  for (let i = 0; i < 4; i++) {
    cyl(g, 0.06, 0.3, -1.05 + i * 0.7, 0.15, 0, steel, [0, 0, 0], 8);
  }

  // Los dos transductores ("ojos") mirando hacia +Z
  for (const sx of [-1.15, 1.15]) {
    cyl(g, 0.78, 0.55, sx, 1.68, 0.35, steel, [Math.PI / 2, 0, 0], 24);
    cyl(g, 0.62, 0.09, sx, 1.68, 0.66, face, [Math.PI / 2, 0, 0], 24);
    cyl(g, 0.3, 0.08, sx, 1.68, 0.71, dark, [Math.PI / 2, 0, 0], 18);
  }

  // Chip y detalles de serigrafia en la cara frontal
  box(g, 1.2, 0.5, 0.12, -0.9, 0.62, 0.14, dark);
  box(g, 0.7, 0.1, 0.04, 1.25, 0.68, 0.1, white);
  box(g, 0.7, 0.1, 0.04, 1.25, 0.5, 0.1, white);
  box(g, 1.6, 0.08, 0.04, 0, 2.48, 0.1, white);
  cyl(g, 0.11, 0.22, 1.95, 0.62, 0.16, dark, [Math.PI / 2, 0, 0], 12);

  return finalize(g, id, 'ultrasonic', label, 3.6);
}

/* ------------------------------------------------------------------ */
/* LCD 16x2: placa verde plana, pantalla con matriz 16x2 y pines       */
/* ------------------------------------------------------------------ */
function buildLcd1602(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const pcbGreen = std(0x15803d, { roughness: 0.6 });
  const black = std(0x17181c, { roughness: 0.5 });
  const bezel = std(0x26282e, { roughness: 0.45 });
  const steel = std(0xb9c0c9, { metalness: 0.85, roughness: 0.35 });
  const gold = std(0xd8a93c, { metalness: 0.85, roughness: 0.35 });

  // Placa plana sobre el board, respaldo negro y bisel de pantalla
  box(g, 10, 0.16, 4.4, 0, 0.12, 0, pcbGreen);
  box(g, 9.2, 0.22, 3.6, 0, 0.3, 0, black);
  box(g, 8.6, 0.3, 2.9, 0, 0.52, 0, bezel);

  // Cristal LCD y matriz de caracteres 16 columnas x 2 filas
  box(
    g,
    7.8,
    0.1,
    2.1,
    0,
    0.72,
    0,
    std(0x8fb8a8, { roughness: 0.25, emissive: 0x2f6b52, emissiveIntensity: 0.45 }),
  );
  const cellMat = std(0x1f3d33, { roughness: 0.4 });
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 16; col++) {
      box(g, 0.34, 0.035, 0.55, -3.66 + col * 0.488, 0.79, row === 0 ? -0.48 : 0.48, cellMat);
    }
  }

  // Potenciometro de contraste (cajita azul) en una esquina
  box(g, 0.9, 0.38, 0.7, -4.25, 0.38, -1.65, std(0x2563eb, { roughness: 0.5 }));
  cyl(g, 0.16, 0.12, -4.25, 0.62, -1.65, std(0xf2f4f6, { roughness: 0.5 }), [0, 0, 0], 14);

  // Header de pines dorados en el borde frontal
  box(g, 5.2, 0.2, 0.32, 0, 0.28, 1.92, black);
  for (let i = 0; i < 16; i++) {
    box(g, 0.09, 0.42, 0.09, -2.33 + i * 0.311, 0.4, 1.92, gold);
  }

  // Tornillos de esquina
  for (const sx of [-4.6, 4.6]) {
    for (const sz of [-1.9, 1.9]) {
      cyl(g, 0.14, 0.1, sx, 0.22, sz, steel, [0, 0, 0], 12);
    }
  }

  return finalize(g, id, 'lcd1602', label, 2.1);
}

/* ------------------------------------------------------------------ */
/* Display 7 segmentos: caja negra plana con digitos emisivos rojos    */
/* ------------------------------------------------------------------ */
function buildSevenSegment(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const body = std(0x141519, { roughness: 0.45 });
  const face = std(0x2a0505, { roughness: 0.35, emissive: 0x3d0605, emissiveIntensity: 0.5 });
  const segMat = std(0x7f1d1d, {
    roughness: 0.4,
    emissive: 0xff2a1e,
    emissiveIntensity: 1.7,
  });
  const steel = std(0xb9c0c9, { metalness: 0.85, roughness: 0.35 });

  // Caja negra plana con cara oscura ligeramente hundida
  box(g, 5.2, 0.55, 2.4, 0, 0.28, 0, body);
  box(g, 4.9, 0.08, 2.1, 0, 0.58, 0, face);

  // Digito "8": segmentos como rectangulos emisivos sobre el plano XZ.
  // a/g/d horizontales (lejos, centro, cerca) y 4 verticales.
  const segY = 0.66;
  const digit = (cx: number): void => {
    for (const dz of [-0.62, 0, 0.62]) {
      box(g, 0.66, 0.07, 0.18, cx, segY, dz, segMat);
    }
    for (const dx of [-0.33, 0.33]) {
      for (const dz of [-0.31, 0.31]) {
        box(g, 0.18, 0.07, 0.5, cx + dx, segY, dz, segMat);
      }
    }
  };
  for (const cx of [-1.8, -0.6, 0.6, 1.8]) {
    digit(cx);
  }

  // Dos puntos centrales entre los digitos 2 y 3
  cyl(g, 0.09, 0.07, 0, segY, -0.28, segMat, [0, 0, 0], 10);
  cyl(g, 0.09, 0.07, 0, segY, 0.28, segMat, [0, 0, 0], 10);

  // Pines metalicos saliendo por el borde frontal
  for (let i = 0; i < 6; i++) {
    box(g, 0.16, 0.1, 0.55, -1.75 + i * 0.7, 0.18, 1.38, steel);
  }

  return finalize(g, id, 'seven-segment', label, 1.95);
}

export const buildersD: Record<string, (id: string, label: string) => THREE.Group> = {
  'dc-motor': buildDcMotor,
  servo: buildServo,
  ultrasonic: buildUltrasonic,
  lcd1602: buildLcd1602,
  'seven-segment': buildSevenSegment,
};
