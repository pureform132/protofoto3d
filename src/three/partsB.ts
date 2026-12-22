import * as THREE from 'three';

export const COMPONENT_TYPES_B = ['battery-9v', 'battery-aa', 'pushbutton', 'potentiometer', 'slide-switch'] as const;

type Builder = (id: string, label: string) => THREE.Group;

// ---------------------------------------------------------------------------
// Helpers — rejilla spacing=1, superficie y=0, patas hasta y=-0.8
// ---------------------------------------------------------------------------

function std(color: number, roughness = 0.55, metalness = 0.05): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

const MAT = {
  black: () => std(0x151515, 0.6, 0.05),
  darkGrey: () => std(0x2b2b2e, 0.55, 0.2),
  silver: () => std(0xd6dae2, 0.28, 0.9),
  steel: () => std(0x9aa0a6, 0.35, 0.8),
  gold: () => std(0xc9a227, 0.38, 0.65),
  copper: () => std(0xb87333, 0.4, 0.7),
  red: () => std(0xd92b20, 0.42, 0.05),
  white: () => std(0xf2f2f2, 0.5, 0.0),
};

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function cyl(rTop: number, rBottom: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0, segments = 24): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, segments), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Pata vertical gruesa y brillante: baja hasta y=-0.85. */
function leg(x: number, z: number, topY = 0.45): THREE.Mesh {
  const h = topY + 0.85;
  return box(0.17, h, 0.17, MAT.silver(), x, topY - h / 2, z);
}

/** Conector horizontal (doblez) entre el cuerpo y la cabeza de una pata. */
function link(x1: number, z1: number, x2: number, z2: number, y: number): THREE.Mesh {
  const dx = x2 - x1, dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const m = box(len + 0.17, 0.15, 0.17, MAT.silver(), (x1 + x2) / 2, y, (z1 + z2) / 2);
  m.rotation.y = -Math.atan2(dz, dx);
  return m;
}

/** Etiqueta flotante: pastilla blanca con borde de tinta, legible a distancia. */
function makeLabelSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 340;
  canvas.height = 104;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.beginPath();
    ctx.roundRect(6, 10, canvas.width - 12, canvas.height - 20, 26);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#17263f';
    ctx.stroke();
    ctx.fillStyle = '#17263f';
    ctx.font = '800 46px system-ui, -apple-system, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.scale.set(2.5, 0.77, 1);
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

function textPlane(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, cw: number, ch: number) => void): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 256;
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
// Batería 9V — cuerpo 2.4×4×1.4, terminales en x=±0.6 arriba (y≈4.1)
// ---------------------------------------------------------------------------

function buildBattery9v(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const W = 2.4, H = 4.0, D = 1.4;

  g.add(box(W, H, D, MAT.black(), 0, H / 2, 0));
  g.add(box(W + 0.04, 1.15, D + 0.04, MAT.gold(), 0, H - 0.75, 0));
  g.add(box(W, 0.22, D, MAT.darkGrey(), 0, H + 0.1, 0));

  const front = textPlane(1.9, 2.6, (ctx, cw, ch) => {
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#111111';
    ctx.textAlign = 'center';
    ctx.font = '800 84px system-ui, Arial, sans-serif';
    ctx.fillText('9V', cw / 2, 105);
    ctx.font = '800 54px system-ui, Arial, sans-serif';
    ctx.fillText('−      +', cw / 2, 185);
    ctx.font = '700 30px system-ui, Arial, sans-serif';
    ctx.fillText('ALKALINE', cw / 2, 232);
  });
  front.position.set(0, 2.0, D / 2 + 0.03);
  g.add(front);

  // Negativo grande (hexagonal) a la izquierda, positivo pequeño a la derecha
  g.add(cyl(0.36, 0.36, 0.3, MAT.silver(), -0.6, H + 0.34, 0, 6));
  g.add(cyl(0.42, 0.46, 0.14, MAT.darkGrey(), -0.6, H + 0.22, 0, 20));
  g.add(cyl(0.19, 0.21, 0.44, MAT.silver(), 0.6, H + 0.4, 0, 20));
  g.add(cyl(0.27, 0.3, 0.14, MAT.darkGrey(), 0.6, H + 0.22, 0, 20));

  addLabel(g, label, H + 1.8);
  return finish(g, id, 'battery-9v', label);
}

// ---------------------------------------------------------------------------
// Pila AA — cilindro R=0.55, alto ≈3.3; positivo arriba (+), negativo abajo
// ---------------------------------------------------------------------------

function buildBatteryAA(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const R = 0.55;

  g.add(cyl(R, R, 2.2, MAT.black(), 0, 1.12, 0, 28));
  g.add(cyl(R, R, 1.05, MAT.copper(), 0, 2.75, 0, 28));
  g.add(cyl(R * 0.98, 0.3, 0.16, MAT.darkGrey(), 0, 0.08, 0, 28));
  g.add(cyl(0.34, 0.42, 0.2, MAT.steel(), 0, 3.36, 0, 24));
  g.add(cyl(0.16, 0.19, 0.32, MAT.silver(), 0, 3.6, 0, 18));

  const front = textPlane(0.85, 1.3, (ctx, cw, ch) => {
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '800 92px system-ui, Arial, sans-serif';
    ctx.fillText('AA', cw / 2, 118);
    ctx.font = '800 64px system-ui, Arial, sans-serif';
    ctx.fillText('+', cw / 2, 205);
  });
  front.position.set(0, 1.35, R + 0.01);
  g.add(front);

  addLabel(g, label, 4.6);
  return finish(g, id, 'battery-aa', label);
}

// ---------------------------------------------------------------------------
// Pulsador — cuerpo 2.6×2.6, patas en (±1.05, ±1.05) (par frontal = A/B)
// ---------------------------------------------------------------------------

function buildPushbutton(id: string, label: string): THREE.Group {
  const g = new THREE.Group();

  g.add(box(2.6, 1.0, 2.6, std(0x2456c8, 0.45, 0.05), 0, 0.55, 0));
  g.add(box(2.2, 0.28, 2.2, std(0x7fb2f0, 0.5, 0.05), 0, 1.12, 0));
  g.add(cyl(0.68, 0.74, 0.55, MAT.red(), 0, 1.5, 0, 28));
  g.add(cyl(0.68, 0.68, 0.1, MAT.red(), 0, 1.8, 0, 28));

  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    g.add(leg(x, z, 0.5));
    g.add(link(x * 0.55, z * 0.55, x, z, 0.28));
  }

  addLabel(g, label, 3.1);
  return finish(g, id, 'pushbutton', label);
}

// ---------------------------------------------------------------------------
// Potenciómetro — patas al frente en x=-1.05/0/+1.05, z=1.35
// ---------------------------------------------------------------------------

function buildPotentiometer(id: string, label: string): THREE.Group {
  const g = new THREE.Group();

  g.add(cyl(1.5, 1.56, 0.85, MAT.steel(), 0, 0.48, 0, 36));
  g.add(cyl(1.28, 1.38, 0.3, MAT.darkGrey(), 0, 1.02, 0, 36));
  g.add(cyl(0.26, 0.26, 0.5, MAT.silver(), 0, 1.3, 0, 18));

  const knobMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.5, metalness: 0.15, flatShading: true });
  g.add(cyl(1.02, 1.08, 1.05, knobMat, 0, 2.05, 0, 24));
  const ridgeMat = MAT.darkGrey();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const ridge = box(0.13, 0.95, 0.13, ridgeMat, Math.cos(a) * 1.06, 2.05, Math.sin(a) * 1.06);
    ridge.rotation.y = -a;
    g.add(ridge);
  }
  g.add(box(0.16, 0.08, 0.72, MAT.white(), 0, 2.6, 0.45));

  for (const x of [-1, 0, 1]) {
    g.add(leg(x, 1.35, 0.55));
    g.add(link(x * 0.7, 0.7, x, 1.35, 0.32));
  }

  addLabel(g, label, 4.1);
  return finish(g, id, 'potentiometer', label);
}

// ---------------------------------------------------------------------------
// Interruptor deslizante — cuerpo 3.2×1.4, patas exteriores en x=±1.05, z=0.5
// ---------------------------------------------------------------------------

function buildSlideSwitch(id: string, label: string): THREE.Group {
  const g = new THREE.Group();

  g.add(box(3.2, 0.85, 1.4, std(0x2456c8, 0.45, 0.05), 0, 0.48, 0));
  g.add(box(2.9, 0.18, 1.15, std(0xf59e0b, 0.5, 0.05), 0, 0.98, 0));
  g.add(box(1.9, 0.08, 0.55, std(0x1e293b, 0.8, 0.0), 0, 1.09, 0));

  const leverMat = std(0xd92b20, 0.42, 0.05);
  g.add(box(0.55, 0.75, 0.7, leverMat, -0.85, 1.45, 0));
  g.add(box(0.72, 0.18, 0.82, leverMat, -0.85, 1.88, 0));
  g.add(box(0.74, 0.06, 0.12, MAT.black(), -0.85, 1.72, -0.2));
  g.add(box(0.74, 0.06, 0.12, MAT.black(), -0.85, 1.72, 0.2));

  for (const x of [-1, 0, 1]) {
    g.add(leg(x, 0.5, 0.5));
    g.add(link(x, 0.1, x, 0.5, 0.3));
  }

  addLabel(g, label, 3.4);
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
