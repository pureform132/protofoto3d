import * as THREE from 'three';

/**
 * ProtoFoto 3D — componentes (grupo D): dc-motor, servo, ultrasonic,
 * lcd1602 y seven-segment.
 * Origen en el centro del componente, y=0 superficie del board, Y arriba.
 * 1 unidad = 1 agujero (paso 2.54 mm). Todas las patas son cilindros
 * de radio 0.1 que bajan hasta y=-0.8. Bajo poligonaje, sin assets.
 */

export const COMPONENT_TYPES_D = ['dc-motor', 'servo', 'ultrasonic', 'lcd1602', 'seven-segment'] as const;

export type ComponentTypeD = (typeof COMPONENT_TYPES_D)[number];

type V3 = [number, number, number];

function std(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05, ...params });
}

function box(
  parent: THREE.Object3D,
  w: number, h: number, d: number,
  x: number, y: number, z: number,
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
  radius: number, height: number,
  x: number, y: number, z: number,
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

function torus(
  parent: THREE.Object3D,
  radius: number, tube: number,
  x: number, y: number, z: number,
  material: THREE.Material,
  rotation: V3 = [0, 0, 0],
  arc = Math.PI * 2,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 10, 36, arc), material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  parent.add(mesh);
  return mesh;
}

/** Tubo curvo (cables rojo/negro del motor, cable tricolor del servo). */
function tube(parent: THREE.Object3D, points: V3[], radius: number, material: THREE.Material): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, radius, 8, false), material);
  parent.add(mesh);
  return mesh;
}

/** Pata metalica normalizada: radio 0.1, de y=-0.8 hasta topY. */
function pin(parent: THREE.Object3D, x: number, z: number, topY: number, material: THREE.Material): THREE.Mesh {
  return cyl(parent, 0.1, topY + 0.8, x, (topY - 0.8) / 2, z, material, [0, 0, 0], 12);
}

/** Cabeza de tornillo con ranura (sin contar en el presupuesto de malla: 2). */
function screw(parent: THREE.Object3D, x: number, y: number, z: number, mat: THREE.Material, dark: THREE.Material, r = 0.13): void {
  cyl(parent, r, 0.09, x, y, z, mat, [0, 0, 0], 16);
  box(parent, r * 1.3, 0.035, r * 0.42, x, y + 0.05, z, dark);
}

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function texturedPlane(
  parent: THREE.Object3D,
  w: number, h: number,
  x: number, y: number, z: number,
  texture: THREE.Texture,
  rotation: V3,
  opts: { emissiveIntensity?: number; transparent?: boolean } = {},
): THREE.Mesh {
  const emissiveIntensity = opts.emissiveIntensity ?? 0;
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.45,
    metalness: 0.02,
    transparent: opts.transparent ?? false,
    depthWrite: !(opts.transparent ?? false),
    emissive: emissiveIntensity > 0 ? 0xffffff : 0x000000,
    emissiveMap: emissiveIntensity > 0 ? texture : null,
    emissiveIntensity,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  parent.add(mesh);
  return mesh;
}

/** Pastilla blanca con borde oscuro y texto grande (sprite flotante). */
function makeLabelSprite(textRaw: string): THREE.Sprite {
  const text = textRaw.trim();
  const fontPx = 84;
  const font = `800 ${fontPx}px Arial, Helvetica, sans-serif`;
  const measure = document.createElement('canvas').getContext('2d');
  if (measure) measure.font = font;
  const textW = measure ? measure.measureText(text).width : text.length * 48;
  const padX = 58;
  const h = 168;
  const w = Math.ceil(textW + padX * 2);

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
  const height = 0.95;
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
  labelZ = 0,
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
    const sprite = makeLabelSprite(label);
    sprite.position.set(0, labelY, labelZ);
    group.add(sprite);
  }
  return group;
}

/* ------------------------------------------------------------------ */
/* Motor DC: carcasa metalica horizontal con ventana a imanes y        */
/* bobinas, eje, tapa plastica trasera y cablecitos rojo/negro.        */
/* Patas en x=-0.8/+0.8, z=1.4 (radio 0.1, hasta y=-0.8).              */
/* ------------------------------------------------------------------ */
function buildDcMotor(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const steel = std({ color: 0xbdc4cd, metalness: 0.85, roughness: 0.32, side: THREE.DoubleSide });
  const steelDark = std({ color: 0x6e7681, metalness: 0.8, roughness: 0.45 });
  const bright = std({ color: 0xdfe4ea, metalness: 0.9, roughness: 0.2 });
  const black = std({ color: 0x23262c, roughness: 0.62 });
  const copper = std({ color: 0xb86428, metalness: 0.85, roughness: 0.38 });
  const brass = std({ color: 0xc9a24a, metalness: 0.85, roughness: 0.35 });
  const redWire = std({ color: 0xd92b20, roughness: 0.48 });
  const blackWire = std({ color: 0x191b1f, roughness: 0.48 });

  const cy = 1.5; // eje del motor

  // Soportes / pies de montaje a ambos lados de la carcasa
  for (const sx of [-1.15, 1.15]) {
    box(g, 0.95, 0.14, 1.9, sx, 0.07, 0, black);
    box(g, 0.55, 0.75, 1.25, sx, 0.48, 0, steelDark);
    box(g, 0.7, 0.28, 1.5, sx, 0.92, 0, black); // montura (saddle) que abraza la carcasa
    for (const sz of [-0.72, 0.72]) {
      cyl(g, 0.11, 0.09, sx, 0.16, sz, bright, [0, 0, 0], 14);
      box(g, 0.14, 0.035, 0.05, sx, 0.215, sz, black);
    }
  }

  // Carcasa con ventana frontal: cilindro abierto (hueco hacia +Z)
  const canGeo = new THREE.CylinderGeometry(1, 1, 3.4, 36, 1, true, 0.62, Math.PI * 2 - 1.24);
  const can = new THREE.Mesh(canGeo, steel);
  can.rotation.z = Math.PI / 2;
  can.position.set(0, cy, 0);
  g.add(can);
  // Bordes enrollados de la ventana y bandas de refuerzo
  for (const s of [-1, 1]) {
    const edge = box(g, 3.4, 0.09, 0.09, 0, cy + s * 0.58, 0.81, steelDark);
    edge.rotation.x = -s * 0.62;
  }
  for (const bx of [-1.25, 0, 1.25]) {
    torus(g, 1.0, 0.055, bx, cy, 0, steelDark, [0, Math.PI / 2, 0]);
  }

  // Imanes interiores (arcos pegados al interior, polo claro y polo oxido)
  const magnetTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.88, 0.88, 2.9, 24, 1, true, Math.PI / 2 - 0.75, 1.5),
    std({ color: 0x8d97a3, metalness: 0.7, roughness: 0.42, side: THREE.DoubleSide }),
  );
  magnetTop.rotation.z = Math.PI / 2;
  magnetTop.position.set(0, cy, 0);
  g.add(magnetTop);
  const magnetBottom = new THREE.Mesh(
    new THREE.CylinderGeometry(0.88, 0.88, 2.9, 24, 1, true, -Math.PI / 2 - 0.75, 1.5),
    std({ color: 0x8a4a36, metalness: 0.55, roughness: 0.5, side: THREE.DoubleSide }),
  );
  magnetBottom.rotation.z = Math.PI / 2;
  magnetBottom.position.set(0, cy, 0);
  g.add(magnetBottom);

  // Armadura: nucleo, bobinas de cobre, colector y eje pasante
  cyl(g, 0.5, 2.7, -0.1, cy, 0, steelDark, [0, 0, Math.PI / 2], 20);
  cyl(g, 0.16, 5.5, 0.5, cy, 0, bright, [0, 0, Math.PI / 2], 16); // eje: -2.25 .. +3.25
  for (let i = 0; i < 6; i++) {
    torus(g, 0.62, 0.14, -1.25 + i * 0.5, cy, 0, copper, [0, Math.PI / 2, 0]);
  }
  cyl(g, 0.38, 0.5, -1.55, cy, 0, copper, [0, 0, Math.PI / 2], 18); // colector
  for (const dx of [-0.16, 0, 0.16]) {
    torus(g, 0.385, 0.03, -1.55 + dx, cy, 0, black, [0, Math.PI / 2, 0]);
  }
  for (const s of [-1, 1]) {
    box(g, 0.36, 0.18, 0.26, -1.55, cy + s * 0.48, 0, black); // escobillas
  }

  // Tapa plastica trasera con nervios y casquete
  cyl(g, 1.02, 0.35, -1.85, cy, 0, black, [0, 0, Math.PI / 2], 28);
  for (const rx of [-2.02, -1.88, -1.74]) {
    torus(g, 1.03, 0.06, rx, cy, 0, std({ color: 0x33373f, roughness: 0.6 }), [0, Math.PI / 2, 0]);
  }
  const rearDome = new THREE.Mesh(new THREE.SphereGeometry(1.0, 24, 16), black);
  rearDome.scale.set(0.32, 1, 1);
  rearDome.position.set(-2.05, cy, 0);
  g.add(rearDome);

  // Campana frontal metalica, buje y rejilla de ventilacion
  cyl(g, 1.02, 0.3, 1.85, cy, 0, steelDark, [0, 0, Math.PI / 2], 28);
  torus(g, 0.84, 0.08, 2.0, cy, 0, bright, [0, Math.PI / 2, 0]);
  cyl(g, 0.34, 0.38, 2.05, cy, 0, steelDark, [0, 0, Math.PI / 2], 18); // buje
  cyl(g, 0.2, 0.14, 2.3, cy, 0, bright, [0, 0, Math.PI / 2], 14); // punta del eje reforzada
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const vent = box(g, 0.07, 0.24, 0.15, 2.01, cy + Math.sin(a) * 0.62, Math.cos(a) * 0.62, black);
    vent.rotation.x = -a;
  }

  // Etiqueta impresa sobre la zona intacta superior-trasera de la carcasa
  const motorLabelTex = canvasTexture(512, 192, (ctx, w, h) => {
    ctx.fillStyle = '#f3ead2';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c1271f';
    ctx.fillRect(0, 0, w, 26);
    ctx.fillRect(0, h - 26, w, 26);
    ctx.fillStyle = '#26221a';
    ctx.textAlign = 'center';
    ctx.font = '800 62px Arial, sans-serif';
    ctx.fillText('DC MOTOR', w / 2, 92);
    ctx.font = '700 44px Arial, sans-serif';
    ctx.fillText('3-6 V', w / 2, 148);
  });
  texturedPlane(g, 1.75, 0.66, 0.55, cy + 0.95, -0.43, motorLabelTex, [-2.0, 0, 0]);

  // Bloque de terminales en la parte baja frontal + lenguetas de laton
  box(g, 2.1, 0.5, 0.65, 0, 0.62, 0.85, black);
  for (const sx of [-0.8, 0.8]) {
    box(g, 0.3, 0.2, 0.1, sx, 0.62, 1.19, brass);
  }

  // Patas/cablecitos en x=-0.8/+0.8, z=1.4: pin metalico hasta -0.8 y
  // funda de color curvada que sube desde el board hasta el terminal.
  pin(g, -0.8, 1.4, 0.3, bright);
  pin(g, 0.8, 1.4, 0.3, bright);
  cyl(g, 0.17, 0.16, -0.8, 0.1, 1.4, redWire, [0, 0, 0], 14);
  cyl(g, 0.17, 0.16, 0.8, 0.1, 1.4, blackWire, [0, 0, 0], 14);
  tube(g, [[-0.8, 0.06, 1.4], [-0.8, 0.42, 1.38], [-0.81, 0.66, 1.29], [-0.8, 0.63, 1.18]], 0.115, redWire);
  tube(g, [[0.8, 0.06, 1.4], [0.8, 0.42, 1.38], [0.81, 0.66, 1.29], [0.8, 0.63, 1.18]], 0.115, blackWire);

  return finalize(g, id, 'dc-motor', label, 3.55);
}

/* ------------------------------------------------------------------ */
/* Servo: caja con orejas de tornillo, cuerno superior con marca roja, */
/* etiqueta SG90 y cable tricolor a la clema.                          */
/* Patas VCC/GND/SIG en x=-1/0/+1, z=2.4 (radio 0.1, hasta y=-0.8).    */
/* ------------------------------------------------------------------ */
function buildServo(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const blue = std({ color: 0x2563c8, roughness: 0.48 });
  const blueDark = std({ color: 0x183f7e, roughness: 0.55 });
  const white = std({ color: 0xf0f3f6, roughness: 0.5 });
  const gray = std({ color: 0x9aa3ad, metalness: 0.55, roughness: 0.42 });
  const dark = std({ color: 0x22252a, roughness: 0.6 });
  const bright = std({ color: 0xd5dae0, metalness: 0.85, roughness: 0.3 });
  const redMark = std({ color: 0xd92b20, roughness: 0.45, emissive: 0x8f130b, emissiveIntensity: 0.5 });

  const cz = -0.45; // centro de la caja

  // Orejas/flancos de montaje superiores con tornillos y apoyos laterales
  box(g, 4.4, 0.18, 1.5, 0, 1.92, cz, white);
  for (const sx of [-1.95, 1.95]) {
    cyl(g, 0.15, 0.1, sx, 2.04, cz, bright, [0, 0, 0], 16);
    box(g, 0.19, 0.04, 0.06, sx, 2.1, cz, dark);
    box(g, 0.75, 0.55, 1.05, sx * 0.74, 1.62, cz, blueDark); // refuerzo bajo la oreja
  }

  // Caja principal, tapa inferior, costura y nervios laterales
  box(g, 2.5, 1.5, 1.35, 0, 1.15, cz, blue);
  box(g, 2.56, 0.45, 1.41, 0, 0.55, cz, blueDark);
  box(g, 2.54, 0.09, 1.39, 0, 1.35, cz, blueDark);
  for (const sx of [-1.28, 1.28]) {
    for (const dz of [-0.35, 0, 0.35]) {
      box(g, 0.07, 1.05, 0.18, sx, 1.1, cz + dz, blueDark);
    }
  }
  box(g, 2.3, 0.55, 1.25, 0, 2.12, cz, blue);
  box(g, 2.42, 0.16, 1.36, 0, 2.44, cz, white); // placa superior
  for (const sx of [-0.95, 0.95]) {
    for (const sz of [cz - 0.5, cz + 0.5]) {
      cyl(g, 0.08, 0.1, sx, 2.54, sz, dark, [0, 0, 0], 12);
    }
  }

  // Etiqueta frontal SG90 y tornillos de la cara
  const servoLabelTex = canvasTexture(512, 320, (ctx, w, h) => {
    ctx.fillStyle = '#f4f6f8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2563c8';
    ctx.fillRect(0, 0, w, 64);
    ctx.fillRect(0, h - 40, w, 40);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '800 44px Arial, sans-serif';
    ctx.fillText('SG90', w / 2, 48);
    ctx.fillStyle = '#1c2430';
    ctx.font = '800 58px Arial, sans-serif';
    ctx.fillText('SERVO 9g', w / 2, 150);
    ctx.font = '700 38px Arial, sans-serif';
    ctx.fillStyle = '#c1271f';
    ctx.fillText('4.8 - 6.0 V', w / 2, 222);
    ctx.fillStyle = '#5a6572';
    ctx.font = '700 32px Arial, sans-serif';
    ctx.fillText('180°', w / 2, 278);
  });
  texturedPlane(g, 1.9, 1.18, 0, 1.22, cz + 0.685, servoLabelTex, [0, 0, 0]);
  for (const sx of [-1.05, 1.05]) {
    for (const sy of [0.68, 1.78]) {
      cyl(g, 0.09, 0.08, sx, sy, cz + 0.69, dark, [Math.PI / 2, 0, 0], 12);
    }
  }

  // Eje de salida estriado y cuerno superior con marca roja de direccion
  cyl(g, 0.38, 0.1, -0.55, 2.55, cz, gray, [0, 0, 0], 20); // arandela
  cyl(g, 0.3, 0.38, -0.55, 2.72, cz, gray, [0, 0, 0], 12); // estrias del eje
  const horn = new THREE.Group();
  horn.position.set(-0.55, 2.98, cz);
  horn.rotation.y = 0.55;
  g.add(horn);
  cyl(horn, 0.34, 0.24, 0, 0, 0, white, [0, 0, 0], 20); // buje del cuerno
  cyl(horn, 0.13, 0.3, 0, 0.03, 0, dark, [0, 0, 0], 12); // tornillo central
  box(horn, 2.25, 0.16, 0.48, 0.55, 0.02, 0, white); // brazo principal
  box(horn, 0.75, 0.16, 0.42, -0.5, 0.02, 0, white); // contrabrazo corto
  cyl(horn, 0.24, 0.17, 1.62, 0.02, 0, white, [0, 0, 0], 18); // punta redondeada
  for (const hx of [0.65, 1.1, 1.55]) {
    cyl(horn, 0.09, 0.2, hx, 0.04, 0, dark, [0, 0, 0], 12); // agujeros del brazo
  }
  box(horn, 0.55, 0.06, 0.34, 1.3, 0.12, 0, redMark); // MARCA roja junto a la punta
  cyl(horn, 0.1, 0.06, 1.62, 0.12, 0, redMark, [0, 0, 0], 14); // punto de marca en la punta

  // Paso de cables en la cara frontal inferior
  box(g, 2.3, 0.34, 0.14, 0, 0.6, cz + 0.69, dark);

  // Clema de conexion sobre las patas (VCC/GND/SIG en x=-1/0/+1, z=2.4)
  pin(g, -1, 2.4, 0.5, bright);
  pin(g, 0, 2.4, 0.5, bright);
  pin(g, 1, 2.4, 0.5, bright);
  box(g, 2.7, 0.5, 0.55, 0, 0.32, 2.4, dark);
  const bandColors = [0xd92b20, 0x191b1f, 0xf97316];
  [-1, 0, 1].forEach((px, i) => {
    box(g, 0.52, 0.07, 0.57, px, 0.59, 2.4, std({ color: bandColors[i], roughness: 0.5 }));
  });

  // Cable tricolor (TubeGeometry): VCC rojo, GND negro, SIG naranja.
  // Sale de la clema hacia atras y entra en la caja del servo.
  const leadMats = [
    std({ color: 0xd92b20, roughness: 0.48 }),
    std({ color: 0x191b1f, roughness: 0.48 }),
    std({ color: 0xf97316, roughness: 0.48 }),
  ];
  const leadPaths: V3[][] = [
    [[-1, 0.4, 2.14], [-1.02, 0.48, 1.55], [-0.98, 0.58, 0.95], [-0.9, 0.62, 0.3]],
    [[0, 0.4, 2.14], [0.07, 0.42, 1.5], [0.05, 0.52, 0.9], [0, 0.58, 0.28]],
    [[1, 0.4, 2.14], [1.04, 0.48, 1.55], [1.0, 0.58, 0.95], [0.9, 0.62, 0.3]],
  ];
  leadPaths.forEach((path, i) => tube(g, path, 0.1, leadMats[i]));

  return finalize(g, id, 'servo', label, 4.05, cz);
}

/* ------------------------------------------------------------------ */
/* Ultrasonico HC-SR04: placa azul vertical y 2 transductores grandes  */
/* con anillo metalico y centro oscuro.                                */
/* Pines VCC/TRIG/ECHO/GND en x=-3,-1,1,3, z=2.6 (radio 0.1, y=-0.8).  */
/* ------------------------------------------------------------------ */
function buildUltrasonic(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const pcb = std({ color: 0x1d4ed8, roughness: 0.55 });
  const steel = std({ color: 0xb9c0c9, metalness: 0.85, roughness: 0.32 });
  const bright = std({ color: 0xe2e7ee, metalness: 0.9, roughness: 0.22 });
  const dark = std({ color: 0x1e2126, roughness: 0.55 });
  const gold = std({ color: 0xc9a24a, metalness: 0.85, roughness: 0.35 });
  const frontZ = 2.68; // cara frontal de la placa (centro z=2.6)
  const pinXs = [-3, -1, 1, 3];

  // Pines y header inferior que sostiene la placa vertical
  for (const px of pinXs) pin(g, px, 2.6, 0.74, bright);
  box(g, 7.2, 0.5, 0.5, 0, 0.42, 2.6, dark);
  for (const gx of [-2, 0, 2]) {
    box(g, 0.14, 0.54, 0.54, gx, 0.42, 2.6, std({ color: 0x33373f, roughness: 0.55 }));
  }

  // Placa azul vertical: y 0.65 .. 3.65, ancho 7.6
  box(g, 7.6, 3.0, 0.16, 0, 2.15, 2.6, pcb);

  // Serigrafia en canvas: titulo HC-SR04, pistas y nombres de los pines
  const silkTex = canvasTexture(1024, 512, (ctx, w, h) => {
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 5;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 92px Arial, sans-serif';
    ctx.fillText('HC-SR04', w / 2, 104);
    ctx.fillStyle = '#fde68a';
    ctx.font = '700 36px Arial, sans-serif';
    ctx.fillText('ULTRASONIC', w / 2, 152);
    // Pistas hacia los transductores y hacia el chip
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 6;
    const track = (x1: number, y1: number, x2: number, y2: number) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1, (y1 + y2) / 2);
      ctx.lineTo(x2, (y1 + y2) / 2);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };
    track(512, h - 70, 242, 210);
    track(512, h - 70, 782, 210);
    track(512, h - 70, 512, 380);
    ctx.fillStyle = '#f5c518';
    for (const px of pinXs) {
      const cx = ((px + 3.8) / 7.6) * w;
      ctx.beginPath();
      ctx.arc(cx, h - 52, 13, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 44px Arial, sans-serif';
    const names = ['VCC', 'TRIG', 'ECHO', 'GND'];
    pinXs.forEach((px, i) => {
      ctx.fillText(names[i], ((px + 3.8) / 7.6) * w, h - 78);
    });
  });
  texturedPlane(g, 7.6, 3.0, 0, 2.15, frontZ + 0.01, silkTex, [0, 0, 0], { transparent: true });

  // Transductores ("ojos"): lata metalica, anillo brillante, cara y domo oscuro
  for (const sx of [-2, 2]) {
    cyl(g, 1.08, 0.6, sx, 2.45, 3.0, steel, [Math.PI / 2, 0, 0], 32); // lata
    torus(g, 1.08, 0.07, sx, 2.45, 2.84, bright); // nervio trasero de la lata
    torus(g, 0.94, 0.15, sx, 2.45, 3.32, bright); // anillo metalico frontal
    cyl(g, 0.92, 0.09, sx, 2.45, 3.33, std({ color: 0x3a3f46, metalness: 0.4, roughness: 0.45 }), [Math.PI / 2, 0, 0], 32); // cara
    torus(g, 0.58, 0.07, sx, 2.45, 3.39, steel); // aro interior
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.46, 24, 16),
      std({ color: 0x14161a, roughness: 0.35 }),
    );
    dome.scale.set(1, 1, 0.45);
    dome.position.set(sx, 2.45, 3.36);
    g.add(dome); // centro oscuro abombado
    cyl(g, 0.14, 0.07, sx, 2.45, 3.55, bright, [Math.PI / 2, 0, 0], 16); // nucleo central
  }

  // Chip frontal con pines, condensador, LED verde y condensadores ceramicos
  box(g, 1.7, 0.55, 0.12, 0, 1.02, frontZ + 0.06, dark);
  for (const s of [-1, 1]) {
    for (const dy of [-0.18, -0.06, 0.06, 0.18]) {
      box(g, 0.2, 0.09, 0.05, s * 0.95, 1.02 + dy, frontZ + 0.06, bright);
    }
  }
  cyl(g, 0.28, 0.42, 2.9, 1.0, frontZ + 0.24, dark, [Math.PI / 2, 0, 0], 18);
  cyl(g, 0.28, 0.05, 2.9, 1.0, frontZ + 0.47, bright, [Math.PI / 2, 0, 0], 18);
  box(g, 0.24, 0.24, 0.12, -2.9, 1.0, frontZ + 0.08, std({ color: 0x1d7a38, emissive: 0x22c55e, emissiveIntensity: 1.4, roughness: 0.4 }));
  for (const sx of [-0.75, 0.75]) {
    cyl(g, 0.2, 0.1, sx, 1.02, frontZ + 0.07, std({ color: 0xd97b29, roughness: 0.5 }), [Math.PI / 2, 0, 0], 16);
  }

  // Tornillos dorados de las esquinas de la placa
  for (const sx of [-3.45, 3.45]) {
    for (const sy of [0.92, 3.38]) {
      cyl(g, 0.14, 0.09, sx, sy, frontZ + 0.03, gold, [Math.PI / 2, 0, 0], 16);
      box(g, 0.17, 0.045, 0.04, sx, sy, frontZ + 0.09, dark);
    }
  }

  // Cara trasera: chip, cristal y condensador electrolitico
  box(g, 1.8, 0.55, 0.14, -1.8, 1.15, 2.45, dark);
  box(g, 0.9, 0.3, 0.12, 0.4, 0.95, 2.46, bright);
  cyl(g, 0.28, 0.38, 1.8, 1.05, 2.42, dark, [Math.PI / 2, 0, 0], 18);
  cyl(g, 0.28, 0.05, 1.8, 1.05, 2.21, bright, [Math.PI / 2, 0, 0], 18);

  return finalize(g, id, 'ultrasonic', label, 4.6, 2.6);
}

/* ------------------------------------------------------------------ */
/* LCD 16x2 con backpack I2C: pantalla azul retroiluminada EMISIVA     */
/* (emissiveIntensity 1.2) con texto en canvas estilo pixel LCD,       */
/* potenciometro mini trasero y tornillos.                             */
/* Pines VCC/GND/SDA/SCL en x=-2.4,-0.8,0.8,2.4, z=2.6 (radio 0.1).     */
/* ------------------------------------------------------------------ */
function buildLcd1602(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const pcb = std({ color: 0x14532d, roughness: 0.58 });
  const black = std({ color: 0x17181c, roughness: 0.52 });
  const bezelMat = std({ color: 0x2a2d33, roughness: 0.45 });
  const steel = std({ color: 0xbdc4cd, metalness: 0.85, roughness: 0.32 });
  const gold = std({ color: 0xc9a24a, metalness: 0.85, roughness: 0.35 });
  const dark = std({ color: 0x1e2126, roughness: 0.55 });
  const topY = 0.44; // cara superior de la placa
  const pinXs = [-2.4, -0.8, 0.8, 2.4];

  // Placa plana elevada sobre 4 separadores cortos
  box(g, 10, 0.16, 5.2, 0, 0.36, 0, pcb);
  for (const sx of [-4.5, 4.5]) {
    for (const sz of [-2.1, 2.1]) {
      cyl(g, 0.2, 0.28, sx, 0.14, sz, black, [0, 0, 0], 14);
    }
  }

  // Header frontal negro y pines VCC/GND/SDA/SCL (x=-2.4,-0.8,0.8,2.4; z=2.6)
  box(g, 6, 0.5, 0.55, 0, 0.3, 2.6, black);
  for (const px of pinXs) pin(g, px, 2.6, 0.62, gold);

  // Serigrafia superior: borde, titulo y nombres de los pines del header
  const silkTex = canvasTexture(1024, 532, (ctx, w, h) => {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 5;
    ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 44px Arial, sans-serif';
    ctx.fillText('LCD1602 · I2C', w / 2, 66);
    ctx.font = '700 30px Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText('HD44780', 110, h - 34);
    const names = ['VCC', 'GND', 'SDA', 'SCL'];
    ctx.font = '800 38px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    pinXs.forEach((px, i) => {
      ctx.fillText(names[i], ((px + 5) / 10) * w, h - 22);
    });
  });
  texturedPlane(g, 10, 5.2, 0, topY + 0.005, 0, silkTex, [-Math.PI / 2, 0, 0], { transparent: true });

  // Respaldo negro, bisel y cristal de la pantalla
  box(g, 8.8, 0.32, 3.6, 0, 0.62, -0.25, black);
  box(g, 8.4, 0.28, 3.2, 0, 0.88, -0.25, bezelMat);
  box(g, 7.7, 0.07, 2.35, 0, 1.0, -0.25, std({ color: 0x123a8f, emissive: 0x1d4ed8, emissiveIntensity: 1.2, roughness: 0.35 }));

  // Pantalla LCD azul emisiva con texto en canvas tipo pixel LCD
  const lcdTex = canvasTexture(1024, 320, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#2b59e6');
    grad.addColorStop(1, '#173f9e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // Cuadraditos de pixel deterministas (trama sutil de la matriz)
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let gy = 0; gy < h / 16; gy++) {
      for (let gx = 0; gx < w / 16; gx++) {
        if ((gx * 7 + gy * 13) % 5 === 0) ctx.fillRect(gx * 16, gy * 16, 16, 16);
      }
    }
    // Rejilla de celdas 16x2
    ctx.strokeStyle = 'rgba(8,24,90,0.35)';
    ctx.lineWidth = 3;
    for (let c = 0; c <= 16; c++) {
      ctx.beginPath();
      ctx.moveTo(c * 64, 0);
      ctx.lineTo(c * 64, h);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    // Texto principal estilo LCD
    ctx.shadowColor = 'rgba(0,16,80,0.6)';
    ctx.shadowOffsetX = 4;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = '#eef4ff';
    ctx.textAlign = 'left';
    ctx.font = '700 92px "Courier New", monospace';
    ctx.fillText('ProtoFoto 3D', 48, 122);
    ctx.font = '700 54px "Courier New", monospace';
    ctx.fillText('LCD 16x2  OK', 52, 240);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillRect(600, 196, 36, 54); // cursor de bloque
    // Brillo diagonal del cristal
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(420, 0);
    ctx.lineTo(180, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  });
  texturedPlane(g, 7.7, 2.35, 0, 1.045, -0.25, lcdTex, [-Math.PI / 2, 0, 0], { emissiveIntensity: 1.2 });

  // Tornillos del bisel (con ranura) y de las esquinas de la placa
  for (const sx of [-3.9, 3.9]) {
    for (const sz of [-1.6, 1.1]) {
      screw(g, sx, 1.04, sz, steel, dark, 0.13);
    }
  }
  for (const sx of [-4.6, 4.6]) {
    for (const sz of [-2.3, 2.3]) {
      screw(g, sx, topY + 0.03, sz, gold, dark, 0.15);
    }
  }

  // Potenciometro mini trasero: cajita azul que asoma tras la pantalla,
  // con tornillo de ajuste blanco y ranura en cruz en su cara posterior
  box(g, 0.95, 0.75, 0.55, -4.15, 0.82, -2.25, std({ color: 0x2563eb, roughness: 0.5 }));
  cyl(g, 0.26, 0.14, -4.15, 0.84, -2.58, std({ color: 0xf2f4f6, roughness: 0.45 }), [Math.PI / 2, 0, 0], 18);
  box(g, 0.36, 0.07, 0.04, -4.15, 0.84, -2.66, dark);
  box(g, 0.07, 0.36, 0.04, -4.15, 0.84, -2.66, dark);
  cyl(g, 0.13, 0.08, -4.15, 1.22, -2.25, std({ color: 0xf2f4f6, roughness: 0.45 }), [0, 0, 0], 14);

  // Detalle trasero derecho: condensador que asoma por detras de la pantalla
  cyl(g, 0.23, 0.52, 4.35, 0.7, -2.15, dark, [0, 0, 0], 16);
  cyl(g, 0.23, 0.05, 4.35, 0.98, -2.15, steel, [0, 0, 0], 16);

  return finalize(g, id, 'lcd1602', label, 2.25);
}

/* ------------------------------------------------------------------ */
/* Display 7 segmentos: caja negra con digitos "8.8." en rojo          */
/* EMISIVO FUERTE (emissiveIntensity 2.4) sobre segmentos fantasma     */
/* apagados, puntos decimales y puntos separadores (dos puntos).       */
/* Pines COM,A,B,C,D,E,F,G en x=-2.8..2.8 paso 0.8, z=2 (radio 0.1).    */
/* ------------------------------------------------------------------ */
function buildSevenSegment(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const body = std({ color: 0x141519, roughness: 0.48 });
  const skirt = std({ color: 0x1d1e24, roughness: 0.55 });
  const face = std({ color: 0x220606, roughness: 0.38, emissive: 0x3d0605, emissiveIntensity: 0.4 });
  const segMat = std({ color: 0x5a0d08, roughness: 0.4, emissive: 0xff2418, emissiveIntensity: 2.4 });
  const ghostMat = std({ color: 0x330b08, roughness: 0.6, emissive: 0xff1808, emissiveIntensity: 0.16 });
  const bright = std({ color: 0xd5dae0, metalness: 0.85, roughness: 0.3 });
  const segY = 1.02;
  const digitZ = 0.55;

  // Pines COM,A,B,C,D,E,F,G: x=-2.8,-2,-1.2,-0.4,0.4,1.2,2,2.8 en z=2
  const pinXs = [-2.8, -2.0, -1.2, -0.4, 0.4, 1.2, 2.0, 2.8];
  for (const px of pinXs) pin(g, px, 2, 0.55, bright);

  // Caja negra: falda inferior, cuerpo principal y cara oscura hundida
  box(g, 6.9, 0.3, 3.0, 0, 0.42, 0.6, skirt);
  box(g, 6.6, 0.5, 2.8, 0, 0.62, 0.6, body);
  box(g, 6.25, 0.1, 2.45, 0, 0.9, 0.6, face);

  // Un digito "8" completo: segmentos fantasma apagados + segmentos rojos encendidos
  const digit = (cx: number): void => {
    for (const dz of [-0.85, 0, 0.85]) {
      box(g, 1.24, 0.07, 0.3, cx, segY - 0.045, digitZ + dz, ghostMat);
      box(g, 1.08, 0.1, 0.2, cx, segY, digitZ + dz, segMat);
    }
    for (const dx of [-0.56, 0.56]) {
      for (const dz of [-0.43, 0.43]) {
        box(g, 0.3, 0.07, 0.8, cx + dx, segY - 0.045, digitZ + dz, ghostMat);
        box(g, 0.2, 0.1, 0.66, cx + dx, segY, digitZ + dz, segMat);
      }
    }
  };
  digit(-1.7);
  digit(0.9);

  // Puntos separadores (dos puntos) en la columna central x=-0.4
  cyl(g, 0.15, 0.1, -0.4, segY, digitZ - 0.32, segMat, [0, 0, 0], 14);
  cyl(g, 0.15, 0.1, -0.4, segY, digitZ + 0.32, segMat, [0, 0, 0], 14);

  // Puntos decimales: tras el primer 8 (columna x=-0.4, abajo) y final tras el segundo
  cyl(g, 0.17, 0.1, -0.4, segY, digitZ + 1.03, segMat, [0, 0, 0], 14);
  cyl(g, 0.17, 0.1, 1.95, segY, digitZ + 1.03, segMat, [0, 0, 0], 14);

  // Serigrafia con los nombres de los pines en el frente de la falda
  const pinNamesTex = canvasTexture(1024, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#d8dbe0';
    ctx.font = '700 34px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const names = ['COM', 'A', 'B', 'C', 'D', 'E', 'F', 'G'];
    pinXs.forEach((px, i) => {
      ctx.fillText(names[i], ((px + 3.3) / 6.6) * w, h / 2 + 1);
    });
  });
  texturedPlane(g, 6.6, 0.3, 0, 0.42, 2.11, pinNamesTex, [0, 0, 0], { transparent: true });

  return finalize(g, id, 'seven-segment', label, 2.1, 0.6);
}

export const buildersD: Record<string, (id: string, label: string) => THREE.Group> = {
  'dc-motor': buildDcMotor,
  servo: buildServo,
  ultrasonic: buildUltrasonic,
  lcd1602: buildLcd1602,
  'seven-segment': buildSevenSegment,
};
