import * as THREE from 'three';

export const COMPONENT_TYPES_B = ['battery-9v', 'battery-aa', 'pushbutton', 'potentiometer', 'slide-switch'] as const;

type Builder = (id: string, label: string) => THREE.Group;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function std(color: number, roughness = 0.55, metalness = 0.05): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

const MAT = {
  black: () => std(0x151515, 0.6, 0.05),
  darkGrey: () => std(0x2b2b2e, 0.55, 0.2),
  silver: () => std(0xc8ccd2, 0.3, 0.85),
  steel: () => std(0x9aa0a6, 0.35, 0.8),
  gold: () => std(0xc9a227, 0.38, 0.65),
  copper: () => std(0xb87333, 0.4, 0.7),
  red: () => std(0xc81e1e, 0.45, 0.05),
  white: () => std(0xf2f2f2, 0.5, 0.0),
};

function box(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function cyl(
  rTop: number,
  rBottom: number,
  h: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  segments = 24,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, segments), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Pata metalica fina que baja hasta y = -0.6 (debajo de la superficie). */
function leg(x: number, z: number): THREE.Mesh {
  return box(0.09, 0.6, 0.09, MAT.silver(), x, -0.3, z);
}

/** Sprite de texto flotante (pill oscura con texto blanco) sobre el componente. */
function makeLabelSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(12,12,14,0.72)';
    ctx.fillRect(6, 10, canvas.width - 12, canvas.height - 20);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px system-ui, -apple-system, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }),
  );
  sprite.scale.set(1.7, 0.53, 1);
  sprite.renderOrder = 10;
  return sprite;
}

function addLabel(group: THREE.Group, label: string, y: number): void {
  if (!label || label.trim() === '') return;
  const sprite = makeLabelSprite(label);
  sprite.position.set(0, y, 0);
  group.add(sprite);
}

function finish(group: THREE.Group, id: string, type: string, label: string): THREE.Group {
  group.userData = { componentId: id, type, label };
  return group;
}

/** Plano con texto/imagen de canvas (etiquetas frontales de las pilas). */
function textPlane(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, cw: number, ch: number) => void,
): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, canvas.width, canvas.height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.5, metalness: 0.1 }),
  );
  m.castShadow = false;
  m.receiveShadow = true;
  return m;
}

// ---------------------------------------------------------------------------
// Bateria 9V: caja rectangular negra con banda dorada y terminales arriba
// ---------------------------------------------------------------------------

function buildBattery9v(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const W = 1.1; // x
  const H = 1.9; // y
  const D = 0.65; // z

  // Cuerpo negro
  g.add(box(W, H, D, MAT.black(), 0, H / 2, 0));
  // Banda dorada alrededor de la parte superior
  g.add(box(W + 0.02, 0.62, D + 0.02, MAT.gold(), 0, H - 0.45, 0));
  // Tapa superior oscura
  g.add(box(W, 0.12, D, MAT.darkGrey(), 0, H + 0.05, 0));

  // Etiqueta frontal dorada con "9V"
  const front = textPlane(0.9, 1.35, (ctx, cw, ch) => {
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#111111';
    ctx.font = 'bold 52px system-ui, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('9V', cw / 2, 78);
    ctx.font = 'bold 30px system-ui, Arial, sans-serif';
    ctx.fillText('+        -', cw / 2, 132);
    ctx.font = '20px system-ui, Arial, sans-serif';
    ctx.fillText('ALKALINE', cw / 2, 168);
  });
  front.position.set(0, 0.98, D / 2 + 0.016);
  g.add(front);

  // Terminales: - grande (hexagonal) a la izquierda, + pequeno a la derecha
  const neg = cyl(0.17, 0.17, 0.18, MAT.silver(), -0.28, H + 0.2, 0, 6);
  const pos = cyl(0.09, 0.09, 0.24, MAT.silver(), 0.28, H + 0.23, 0, 18);
  g.add(neg, pos);
  // Bases de los terminales
  g.add(cyl(0.2, 0.2, 0.06, MAT.darkGrey(), -0.28, H + 0.12, 0, 18));
  g.add(cyl(0.12, 0.12, 0.06, MAT.darkGrey(), 0.28, H + 0.12, 0, 18));

  addLabel(g, label, H + 0.85);
  return finish(g, id, 'battery-9v', label);
}

// ---------------------------------------------------------------------------
// Pila AA: cilindro bicolor en vertical con punta positiva arriba
// ---------------------------------------------------------------------------

function buildBatteryAA(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const R = 0.32;
  const H = 1.9;

  // Cuerpo inferior negro y superior cobre (estilo clasico)
  g.add(cyl(R, R, 1.35, MAT.black(), 0, 0.68, 0, 28));
  g.add(cyl(R, R, 0.55, MAT.copper(), 0, 1.63, 0, 28));
  // Disco inferior
  g.add(cyl(R * 0.96, R * 0.96, 0.07, MAT.darkGrey(), 0, 0.035, 0, 28));
  // Tapa y punta positiva
  g.add(cyl(0.2, 0.26, 0.1, MAT.steel(), 0, H + 0.03, 0, 24));
  g.add(cyl(0.09, 0.11, 0.2, MAT.silver(), 0, H + 0.16, 0, 18));

  // Etiqueta frontal "AA" sobre el cuerpo negro
  const front = textPlane(0.42, 0.62, (ctx, cw, ch) => {
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 62px system-ui, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('AA', cw / 2, 88);
    ctx.font = 'bold 30px system-ui, Arial, sans-serif';
    ctx.fillText('+', cw / 2, 140);
  });
  front.position.set(0, 0.72, R + 0.006);
  g.add(front);

  addLabel(g, label, H + 0.72);
  return finish(g, id, 'battery-aa', label);
}

// ---------------------------------------------------------------------------
// Pulsador: caja cuadrada negra con embolo rojo redondo y 4 patas
// ---------------------------------------------------------------------------

function buildPushbutton(id: string, label: string): THREE.Group {
  const g = new THREE.Group();

  // Cuerpo cuadrado negro
  g.add(box(0.95, 0.45, 0.95, MAT.black(), 0, 0.25, 0));
  // Reborde superior
  g.add(box(0.8, 0.1, 0.8, MAT.darkGrey(), 0, 0.52, 0));
  // Embolo rojo redondo
  g.add(cyl(0.27, 0.29, 0.3, MAT.red(), 0, 0.7, 0, 28));
  g.add(cyl(0.27, 0.27, 0.04, MAT.red(), 0, 0.87, 0, 28));

  // 4 patas hacia abajo
  g.add(leg(-0.3, -0.3), leg(0.3, -0.3), leg(-0.3, 0.3), leg(0.3, 0.3));

  addLabel(g, label, 1.55);
  return finish(g, id, 'pushbutton', label);
}

// ---------------------------------------------------------------------------
// Potenciometro: cuerpo redondo metalico, perilla estriada y 3 patas
// ---------------------------------------------------------------------------

function buildPotentiometer(id: string, label: string): THREE.Group {
  const g = new THREE.Group();

  // Cuerpo redondo metalico
  g.add(cyl(0.65, 0.68, 0.36, MAT.steel(), 0, 0.18, 0, 32));
  g.add(cyl(0.5, 0.55, 0.14, MAT.darkGrey(), 0, 0.42, 0, 32));
  // Eje
  g.add(cyl(0.11, 0.11, 0.22, MAT.silver(), 0, 0.58, 0, 18));

  // Perilla estriada (cilindro de pocas caras con facetas + estrías)
  const knobMat = new THREE.MeshStandardMaterial({
    color: 0x1c1c1e,
    roughness: 0.5,
    metalness: 0.15,
    flatShading: true,
  });
  const knob = cyl(0.44, 0.47, 0.46, knobMat, 0, 0.9, 0, 24);
  g.add(knob);
  // Estrías alrededor de la perilla
  const ridgeMat = MAT.darkGrey();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const ridge = box(0.055, 0.42, 0.055, ridgeMat, Math.cos(a) * 0.46, 0.9, Math.sin(a) * 0.46);
    ridge.rotation.y = -a;
    g.add(ridge);
  }
  // Marca indicadora blanca en la parte superior de la perilla
  g.add(box(0.06, 0.03, 0.3, MAT.white(), 0, 1.14, 0.2));

  // 3 patas en linea
  g.add(leg(-0.35, 0), leg(0, 0), leg(0.35, 0));

  addLabel(g, label, 1.95);
  return finish(g, id, 'potentiometer', label);
}

// ---------------------------------------------------------------------------
// Interruptor deslizante: caja negra pequeña con palanca y 3 patas
// ---------------------------------------------------------------------------

function buildSlideSwitch(id: string, label: string): THREE.Group {
  const g = new THREE.Group();

  // Caja negra pequena
  g.add(box(1.3, 0.4, 0.6, MAT.black(), 0, 0.2, 0));
  // Placa superior
  g.add(box(1.14, 0.08, 0.46, MAT.darkGrey(), 0, 0.43, 0));
  // Ranura de la palanca
  g.add(box(0.85, 0.03, 0.24, std(0x050505, 0.8, 0.0), 0, 0.48, 0));

  // Palanca desplazada a un lado (posicion OFF)
  const leverMat = std(0x3a3a3e, 0.45, 0.2);
  g.add(box(0.2, 0.36, 0.3, leverMat, -0.32, 0.66, 0));
  g.add(box(0.26, 0.08, 0.34, leverMat, -0.32, 0.86, 0));
  // Estrias de agarre en la palanca
  g.add(box(0.27, 0.03, 0.05, MAT.black(), -0.32, 0.78, -0.09));
  g.add(box(0.27, 0.03, 0.05, MAT.black(), -0.32, 0.78, 0.09));

  // 3 patas en linea a lo largo de x
  g.add(leg(-0.42, 0), leg(0, 0), leg(0.42, 0));

  addLabel(g, label, 1.65);
  return finish(g, id, 'slide-switch', label);
}

// ---------------------------------------------------------------------------
// Registro
// ---------------------------------------------------------------------------

export const buildersB: Record<string, (id: string, label: string) => THREE.Group> = {
  'battery-9v': buildBattery9v,
  'battery-aa': buildBatteryAA,
  'pushbutton': buildPushbutton,
  'potentiometer': buildPotentiometer,
  'slide-switch': buildSlideSwitch,
};
