import * as THREE from 'three';

export const COMPONENT_TYPES_A = ['resistor', 'led', 'diode', 'capacitor-electrolytic', 'capacitor-ceramic'] as const;
export type ComponentTypeA = (typeof COMPONENT_TYPES_A)[number];

/**
 * Procedural models for ProtoFoto 3D (group A).
 * Grid: 1 unit = 1 protoboard pitch, board surface at y=0, Y up.
 * Every leg is a bright-metal cylinder of radius 0.1 reaching y=-0.8.
 * Leg x positions match the terminal offsets in `lib/layout.ts` exactly.
 */

const UP = new THREE.Vector3(0, 1, 0);
const LEG_BOTTOM_Y = -0.8;
const LEG_RADIUS = 0.1;

function std(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.05, ...params });
}

/** Bright tinned-copper look: light colour so it reads silver under scene lights. */
function legMaterial(): THREE.MeshStandardMaterial {
  return std({ color: 0xe9eef5, metalness: 0.72, roughness: 0.26 });
}

function normalizeLabel(label: string): string {
  return label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[µμ]/g, 'u');
}

/** Cylinder stretched between two points (leads, legs, bent wires). */
function segment(
  name: string,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  radius: number,
  material: THREE.Material,
): THREE.Mesh {
  const a = new THREE.Vector3(ax, ay, az);
  const b = new THREE.Vector3(bx, by, bz);
  const dir = new THREE.Vector3().subVectors(b, a);
  const length = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 14), material);
  mesh.name = name;
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  return mesh;
}

function verticalLeg(
  name: string,
  x: number,
  z: number,
  topY: number,
  material: THREE.Material,
  bottomY: number = LEG_BOTTOM_Y,
): THREE.Mesh {
  return segment(name, x, bottomY, z, x, topY, z, LEG_RADIUS, material);
}

function ballJoint(
  name: string,
  x: number,
  y: number,
  z: number,
  radius: number,
  material: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 14, 10), material);
  mesh.name = name;
  mesh.position.set(x, y, z);
  return mesh;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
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

/** White pill with a dark border and large dark text (main component label). */
function makeLabelSprite(label: string, y: number): THREE.Sprite {
  const text = label.trim();
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  roundedRectPath(ctx, 8, 8, 496, 144, 38);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#111827';
  ctx.stroke();
  let fontSize = 92;
  ctx.font = `800 ${fontSize}px system-ui, Arial, sans-serif`;
  while (ctx.measureText(text).width > 452 && fontSize > 24) {
    fontSize -= 6;
    ctx.font = `800 ${fontSize}px system-ui, Arial, sans-serif`;
  }
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 84);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  sprite.name = 'label-sprite';
  const width = Math.min(3.1, Math.max(1.5, 0.85 + text.length * 0.17));
  sprite.scale.set(width, width * (160 / 512), 1);
  sprite.position.set(0, y, 0);
  sprite.renderOrder = 10;
  return sprite;
}

/** Small white pill sprite placed at an arbitrary local position (e.g. LED polarity). */
function makeMiniSprite(
  text: string,
  x: number,
  y: number,
  z: number,
  width: number,
  name: string,
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  roundedRectPath(ctx, 6, 6, 372, 116, 30);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#111827';
  ctx.stroke();
  let fontSize = 68;
  ctx.font = `800 ${fontSize}px system-ui, Arial, sans-serif`;
  while (ctx.measureText(text).width > 338 && fontSize > 20) {
    fontSize -= 5;
    ctx.font = `800 ${fontSize}px system-ui, Arial, sans-serif`;
  }
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 192, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  sprite.name = name;
  sprite.scale.set(width, width * (128 / 384), 1);
  sprite.position.set(x, y, z);
  sprite.renderOrder = 11;
  return sprite;
}

/** Transparent-background text texture for surface printing; supports '\n' lines. */
function makeTextTexture(
  text: string,
  color: string,
  canvasWidth: number,
  canvasHeight: number,
): THREE.CanvasTexture {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const canvas = document.createElement('canvas');
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const ctx = canvas.getContext('2d')!;
  let fontSize = Math.max(12, Math.floor((canvasHeight * 0.8) / Math.max(1, lines.length * 1.18)));
  const setFont = () => {
    ctx.font = `800 ${fontSize}px Arial, sans-serif`;
  };
  setFont();
  const widest = () => Math.max(...lines.map((l) => ctx.measureText(l).width), 0);
  while (fontSize > 10 && (widest() > canvasWidth * 0.88 || lines.length * fontSize * 1.18 > canvasHeight * 0.92)) {
    fontSize -= 4;
    setFont();
  }
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => {
    const yy = canvasHeight / 2 + (i - (lines.length - 1) / 2) * fontSize * 1.18;
    ctx.fillText(line, canvasWidth / 2, yy);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Flat printed-text plane lying on a surface (caller positions/orients it). */
function printPlane(
  name: string,
  text: string,
  width: number,
  height: number,
  color: string,
  canvasWidth: number,
  canvasHeight: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    std({
      map: makeTextTexture(text, color, canvasWidth, canvasHeight),
      transparent: true,
      roughness: 0.55,
      metalness: 0,
      depthWrite: false,
    }),
  );
  mesh.name = name;
  mesh.renderOrder = 2;
  return mesh;
}

/** Light negative stripe with repeated minus signs for electrolytic cans. */
function makeStripeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f1efe8';
  ctx.fillRect(0, 0, 128, 512);
  ctx.fillStyle = '#151515';
  ctx.font = '800 92px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let y = 66; y < 512; y += 94) ctx.fillText('-', 64, y);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function finalize(
  group: THREE.Group,
  id: string,
  type: ComponentTypeA,
  label: string,
  spriteY: number,
): THREE.Group {
  if (label.trim()) group.add(makeLabelSprite(label, spriteY));
  group.userData = { componentId: id, type, label };
  group.name = `${type}-${id}`;
  return group;
}

/* ------------------------------------------------------------------ */
/* Resistor: axial capsule body, L-bent leads, calculated 4-band code  */
/* ------------------------------------------------------------------ */

const BAND_COLORS: Record<number, number> = {
  0: 0x222222, 1: 0x9c6642, 2: 0xd92323, 3: 0xf97316, 4: 0xfacc15,
  5: 0x22a04b, 6: 0x2456d6, 7: 0x7e35c2, 8: 0x8a9199, 9: 0xf8fafc,
};
const GOLD = 0xd8b13a;
const SILVER = 0xc0c6ce;

function unitMultiplier(unit: string | undefined): number {
  if (unit === 'k') return 1e3;
  if (unit === 'm') return 1e6;
  return 1;
}

/**
 * Parse resistor values from labels such as "220 Ω", "220R", "1 kΩ", "4k7",
 * "0R47", "1M5" or scene labels "R1 · 220 Ω". Returns null when the label
 * carries no value (e.g. a bare designator like "R1") so generic bands apply.
 */
function parseResistorOhms(label: string): number | null {
  let t = normalizeLabel(label)
    .replace(/ω/g, ' ohm ')
    .replace(/\bohms?\b/g, ' ');
  // Drop thousands separators ("1,000" -> "1000") without touching decimal commas.
  t = t.replace(/(\d),(\d{3}\b)/g, '$1$2');

  const embedded = t.match(/(\d+(?:[.,]\d+)?)\s*([kmr])\s*(\d+(?:[.,]\d+)?)/);
  if (embedded) {
    const joined = `${embedded[1].replace(',', '.')}.${embedded[3].replace(',', '.')}`;
    const value = parseFloat(joined) * unitMultiplier(embedded[2]);
    return value > 0 ? value : null;
  }
  const withUnit = t.match(/(\d+(?:[.,]\d+)?)\s*([kmr])\b/);
  if (withUnit) {
    const value = parseFloat(withUnit[1].replace(',', '.')) * unitMultiplier(withUnit[2]);
    return value > 0 ? value : null;
  }

  const parseNumber = (s: string): number | null => {
    const num = s.match(/\d+(?:[.,]\d+)?/);
    if (!num) return null;
    const value = parseFloat(num[0].replace(',', '.'));
    return value > 0 ? value : null;
  };

  // Scene labels are "<id> · <value>": trust the part after the separator.
  if (/[·:=]/.test(t)) {
    const tail = t.split(/[·:=]/).pop() ?? t;
    const fromTail = parseNumber(tail);
    if (fromTail !== null) return fromTail;
  }

  // Strip a leading designator ("r12 470" -> "470"); a bare "r12" has no value.
  const stripped = t.replace(/^\s*[a-z]{1,3}\d+\s*/, '');
  if (stripped !== t) return parseNumber(stripped);

  const nums = t.match(/\d+(?:[.,]\d+)?/g);
  if (!nums || nums.length === 0) return null;
  const chosen = /^\s*\d/.test(t) ? nums[0] : nums[nums.length - 1];
  const value = parseFloat(chosen.replace(',', '.'));
  return value > 0 ? value : null;
}

/** 4-band resistor colors: digit, digit, multiplier, gold tolerance (±5%). */
function resistorBandColors(label: string): number[] {
  const ohms = parseResistorOhms(label);
  if (ohms === null || !Number.isFinite(ohms)) {
    return [BAND_COLORS[2], BAND_COLORS[2], BAND_COLORS[1], GOLD];
  }
  let exponent = 0;
  let mantissa = ohms;
  while (mantissa >= 100 && exponent < 9) {
    mantissa /= 10;
    exponent++;
  }
  while (mantissa < 10 && exponent > -2) {
    mantissa *= 10;
    exponent--;
  }
  let rounded = Math.round(mantissa);
  if (rounded >= 100) {
    rounded = 10;
    exponent = Math.min(9, exponent + 1);
  }
  const d1 = Math.floor(rounded / 10);
  const d2 = rounded % 10;
  const multiplier = exponent === -1
    ? GOLD
    : exponent === -2
      ? SILVER
      : BAND_COLORS[Math.min(9, Math.max(0, exponent))];
  return [BAND_COLORS[d1], BAND_COLORS[d2], multiplier, GOLD];
}

function buildResistor(id: string, label: string): THREE.Group {
  const group = new THREE.Group();
  const metal = legMaterial();
  const bodyMaterial = std({ color: 0xe3c493, roughness: 0.5, metalness: 0.05 });
  const bodyY = 1.0;
  const legX = 3;
  const bodyHalf = 1.7;

  // Vertical legs at x=±3, L-bends at body height, leads into the body ends.
  group.add(verticalLeg('resistor-leg-left', -legX, 0, bodyY, metal));
  group.add(verticalLeg('resistor-leg-right', legX, 0, bodyY, metal));
  group.add(segment('resistor-lead-left', -legX, bodyY, 0, -bodyHalf + 0.2, bodyY, 0, LEG_RADIUS, metal));
  group.add(segment('resistor-lead-right', bodyHalf - 0.2, bodyY, 0, legX, bodyY, 0, LEG_RADIUS, metal));
  group.add(ballJoint('resistor-bend-left', -legX, bodyY, 0, LEG_RADIUS, metal));
  group.add(ballJoint('resistor-bend-right', legX, bodyY, 0, LEG_RADIUS, metal));

  // Body: capsule spanning exactly x=-1.7..1.7 (total length 3.4, radius 0.34).
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 2.72, 6, 20), bodyMaterial);
  body.name = 'resistor-body';
  body.rotation.z = Math.PI / 2;
  body.position.set(0, bodyY, 0);
  group.add(body);

  // Four painted bands: three grouped at the left, tolerance band apart at the right.
  const colors = resistorBandColors(label);
  const ringGeometry = new THREE.CylinderGeometry(0.352, 0.352, 0.22, 24);
  const ringPositions = [-1.18, -0.68, -0.18, 1.18];
  ringPositions.forEach((x, i) => {
    const isTolerance = i === 3;
    const ring = new THREE.Mesh(
      ringGeometry,
      std({
        color: colors[i],
        roughness: isTolerance ? 0.32 : 0.42,
        metalness: isTolerance ? 0.72 : 0.08,
      }),
    );
    ring.name = `resistor-ring-${i + 1}`;
    ring.rotation.z = Math.PI / 2;
    ring.position.set(x, bodyY, 0);
    group.add(ring);
  });

  return finalize(group, id, 'resistor', label, 2.15);
}

/* ------------------------------------------------------------------ */
/* LED: glowing translucent dome, long anode post, cathode leaf        */
/* ------------------------------------------------------------------ */

function ledColor(label: string): number {
  const t = normalizeLabel(label);
  if (t.includes('blanco') || t.includes('white')) return 0xf8fbff;
  if (t.includes('turquesa') || t.includes('cyan') || t.includes('aqua')) return 0x22d3ee;
  if (t.includes('verd') || t.includes('green')) return 0x25d366;
  if (t.includes('azul') || t.includes('blue')) return 0x2f7bff;
  if (t.includes('amarill') || t.includes('yellow')) return 0xffc42e;
  if (t.includes('ambar') || t.includes('amber')) return 0xffa51f;
  if (t.includes('naranja') || t.includes('orange')) return 0xff7a1a;
  if (t.includes('rosa') || t.includes('pink') || t.includes('fucsia')) return 0xff5da2;
  if (t.includes('morado') || t.includes('violeta') || t.includes('purple') || t.includes('violet') || t.includes('uv')) return 0x8b5cf6;
  return 0xff2d2d; // rojo / red / unspecified
}

function buildLed(id: string, label: string): THREE.Group {
  const group = new THREE.Group();
  const color = ledColor(label);
  const metal = legMaterial();
  const domeMaterial = std({
    color,
    transparent: true,
    opacity: 0.45,
    roughness: 0.16,
    metalness: 0,
    emissive: color,
    emissiveIntensity: 2.2,
    depthWrite: false,
  });
  const dieMaterial = std({ color, emissive: color, emissiveIntensity: 2.2, roughness: 0.35 });
  const cupMaterial = std({ color: 0xdfe5ec, metalness: 0.8, roughness: 0.3, side: THREE.DoubleSide });
  const goldMaterial = std({ color: 0xe8c766, metalness: 0.85, roughness: 0.3 });

  // Anode (+, left): one long leg/post from the board hole up to the die cup.
  group.add(segment('led-anode-leg', -0.55, LEG_BOTTOM_Y, 0, -0.55, 1.92, 0, LEG_RADIUS, metal));
  // Cathode (−, right): leg up to the flange, then a flat internal leaf.
  group.add(segment('led-cathode-leg', 0.55, LEG_BOTTOM_Y, 0, 0.55, 0.72, 0, LEG_RADIUS, metal));
  const cathodeLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.0, 0.08), metal);
  cathodeLeaf.name = 'led-cathode-leaf';
  cathodeLeaf.position.set(0.55, 1.22, 0);
  group.add(cathodeLeaf);

  // Reflector cup around the anode post top, with the glowing die on it.
  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.21, 0.09, 0.26, 20, 1, true),
    cupMaterial,
  );
  cup.name = 'led-reflector-cup';
  cup.position.set(-0.52, 1.78, 0);
  group.add(cup);

  const die = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.13, 16), dieMaterial);
  die.name = 'led-die';
  die.position.set(-0.52, 1.97, 0);
  group.add(die);

  // Gold bond wire from the die sagging down to the cathode leaf top.
  group.add(segment('led-bond-wire-a', -0.52, 2.03, 0, 0.02, 1.93, 0, 0.022, goldMaterial));
  group.add(segment('led-bond-wire-b', 0.02, 1.93, 0, 0.55, 1.7, 0, 0.022, goldMaterial));

  // Dome: flange, straight body and hemispherical top (radius 0.74 keeps the
  // r=0.1 legs at x=±0.55 plus the internal cup/leaf inside the epoxy).
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, 0.18, 24), domeMaterial);
  flange.name = 'led-flange';
  flange.position.set(0, 0.62, 0);
  flange.renderOrder = 2;
  group.add(flange);

  const flangeRim = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.05, 10, 28), domeMaterial);
  flangeRim.name = 'led-flange-rim';
  flangeRim.rotation.x = Math.PI / 2;
  flangeRim.position.set(0, 0.72, 0);
  flangeRim.renderOrder = 2;
  group.add(flangeRim);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 1.25, 24), domeMaterial);
  body.name = 'led-body';
  body.position.set(0, 1.33, 0);
  body.renderOrder = 2;
  group.add(body);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.74, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    domeMaterial,
  );
  dome.name = 'led-dome';
  dome.position.set(0, 1.955, 0);
  dome.renderOrder = 2;
  group.add(dome);

  // Polarity callouts beside the legs, just above the board.
  group.add(makeMiniSprite('+ ánodo', -1.4, 0.36, 0.5, 1.55, 'led-anode-label'));
  group.add(makeMiniSprite('− cátodo', 1.4, 0.36, 0.5, 1.55, 'led-cathode-label'));

  return finalize(group, id, 'led', label, 3.6);
}

/* ------------------------------------------------------------------ */
/* Diode: orange axial capsule with a black cathode band               */
/* ------------------------------------------------------------------ */

function buildDiode(id: string, label: string): THREE.Group {
  const group = new THREE.Group();
  const metal = legMaterial();
  const bodyMaterial = std({ color: 0xe86a1c, roughness: 0.42, metalness: 0.05 });
  const bodyY = 1.0;
  const legX = 1.8;

  group.add(verticalLeg('diode-leg-left', -legX, 0, bodyY, metal));
  group.add(verticalLeg('diode-leg-right', legX, 0, bodyY, metal));
  group.add(segment('diode-lead-left', -legX, bodyY, 0, -0.55, bodyY, 0, LEG_RADIUS, metal));
  group.add(segment('diode-lead-right', 0.55, bodyY, 0, legX, bodyY, 0, LEG_RADIUS, metal));
  group.add(ballJoint('diode-bend-left', -legX, bodyY, 0, LEG_RADIUS, metal));
  group.add(ballJoint('diode-bend-right', legX, bodyY, 0, LEG_RADIUS, metal));

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.29, 0.95, 6, 20), bodyMaterial);
  body.name = 'diode-body';
  body.rotation.z = Math.PI / 2;
  body.position.set(0, bodyY, 0);
  group.add(body);

  // Black cathode band on the +X end of the body.
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.305, 0.305, 0.26, 20),
    std({ color: 0x17181c, roughness: 0.45 }),
  );
  band.name = 'diode-band';
  band.rotation.z = Math.PI / 2;
  band.position.set(0.38, bodyY, 0);
  group.add(band);

  return finalize(group, id, 'diode', label, 2.0);
}

/* ------------------------------------------------------------------ */
/* Electrolytic capacitor: can, negative stripe, "+" and value print   */
/* ------------------------------------------------------------------ */

function formatCapacitance(raw: string): string {
  return raw
    .replace(/\s+/g, '')
    .replace(/farad$/i, 'F')
    .replace(/uf$/i, 'µF')
    .replace(/mf$/i, 'mF')
    .replace(/nf$/i, 'nF')
    .replace(/pf$/i, 'pF');
}

/** "1000µF\n25V" style print extracted from the label, or null if absent. */
function electrolyticPrint(label: string): string | null {
  const t = normalizeLabel(label);
  const cap = t.match(/\d+(?:[.,]\d+)?\s*(?:uf|mf|nf|pf|farad)\b/);
  const volt = t.match(/\d+(?:[.,]\d+)?\s*v\b/);
  const lines: string[] = [];
  if (cap) lines.push(formatCapacitance(cap[0]));
  if (volt) lines.push(volt[0].replace(/\s+/g, '').replace(/v$/i, 'V'));
  return lines.length > 0 ? lines.join('\n') : null;
}

function buildElectrolytic(id: string, label: string): THREE.Group {
  const group = new THREE.Group();
  const t = normalizeLabel(label);
  const isBlue = t.includes('azul') || t.includes('blue');
  const metal = legMaterial();
  const bodyMaterial = std({
    color: isBlue ? 0x1d3f9e : 0x23232b,
    roughness: 0.4,
    metalness: 0.15,
  });

  // Anode (+) leg is the longer one: it reaches further up inside the can.
  group.add(verticalLeg('electrolytic-leg-anode', -0.7, 0, 0.72, metal));
  group.add(verticalLeg('electrolytic-leg-cathode', 0.7, 0, 0.42, metal));

  const bung = new THREE.Mesh(
    new THREE.CylinderGeometry(0.82, 0.82, 0.16, 24),
    std({ color: 0x141416, roughness: 0.9 }),
  );
  bung.name = 'electrolytic-bung';
  bung.position.set(0, 0.36, 0);
  group.add(bung);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 2.35, 28), bodyMaterial);
  body.name = 'electrolytic-body';
  body.position.set(0, 1.615, 0);
  group.add(body);

  const bottomRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.9, 0.05, 10, 32),
    std({ color: isBlue ? 0x18337f : 0x1b1b21, roughness: 0.5 }),
  );
  bottomRim.name = 'electrolytic-bottom-rim';
  bottomRim.rotation.x = Math.PI / 2;
  bottomRim.position.set(0, 0.48, 0);
  group.add(bottomRim);

  // Negative stripe on the cathode (+X) front quadrant.
  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.912, 0.912, 2.15, 14, 1, true, 0.55, 0.75),
    std({ map: makeStripeTexture(), roughness: 0.6 }),
  );
  stripe.name = 'electrolytic-negative-stripe';
  stripe.position.set(0, 1.58, 0);
  group.add(stripe);

  // White "+" printed low on the anode front quadrant, tangent to the can.
  const plus = printPlane('electrolytic-plus', '+', 0.46, 0.46, '#ffffff', 128, 128);
  const plusAngle = -0.92;
  plus.position.set(0.915 * Math.sin(plusAngle), 0.82, 0.915 * Math.cos(plusAngle));
  plus.rotation.y = plusAngle;
  group.add(plus);

  // Value print on the front of the can, only when the label carries one.
  const printText = electrolyticPrint(label);
  if (printText) {
    const valuePrint = printPlane(
      'electrolytic-value-print',
      printText,
      0.98,
      0.6,
      '#f5f5f0',
      512,
      300,
    );
    const valueAngle = 0.02;
    valuePrint.position.set(0.918 * Math.sin(valueAngle), 1.78, 0.918 * Math.cos(valueAngle));
    valuePrint.rotation.y = valueAngle;
    group.add(valuePrint);
  }

  const topCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.86, 0.86, 0.1, 28),
    std({ color: 0xa8adb4, metalness: 0.78, roughness: 0.32 }),
  );
  topCap.name = 'electrolytic-top-cap';
  topCap.position.set(0, 2.83, 0);
  group.add(topCap);

  const ventMaterial = std({ color: 0x2a2d31, metalness: 0.4, roughness: 0.55 });
  const ventA = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.03, 0.16), ventMaterial);
  ventA.name = 'electrolytic-vent-a';
  ventA.position.set(0, 2.895, 0);
  group.add(ventA);
  const ventB = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.95), ventMaterial);
  ventB.name = 'electrolytic-vent-b';
  ventB.position.set(0, 2.895, 0);
  group.add(ventB);

  return finalize(group, id, 'capacitor-electrolytic', label, 3.85);
}

/* ------------------------------------------------------------------ */
/* Ceramic capacitor: disc with printed code, legs converging upward   */
/* ------------------------------------------------------------------ */

function ceramicColor(label: string): number {
  const t = normalizeLabel(label);
  if (t.includes('naranja') || t.includes('orange')) return 0xe07f2e;
  if (t.includes('azul') || t.includes('blue')) return 0x3b6fe0;
  if (t.includes('rojo') || t.includes('red')) return 0xc93a2e;
  return 0xefb92e; // mustard yellow, the classic ceramic disc
}

function ceramicCode(label: string): string {
  const t = normalizeLabel(label);
  const tail = t.split(/[·:=]/).pop() ?? t;
  const cap = tail.match(/\d+(?:[.,]\d+)?\s*(?:uf|nf|pf|mf)\b/) ?? t.match(/\d+(?:[.,]\d+)?\s*(?:uf|nf|pf|mf)\b/);
  if (cap) return formatCapacitance(cap[0]);
  const code = tail.match(/\b\d{2,4}\b/) ?? t.match(/\b\d{2,4}\b/);
  return code ? code[0] : '104';
}

function buildCeramic(id: string, label: string): THREE.Group {
  const group = new THREE.Group();
  const color = ceramicColor(label);
  const metal = legMaterial();
  const legX = 1;
  const bendY = 0.55;

  group.add(verticalLeg('ceramic-leg-left', -legX, 0, bendY, metal));
  group.add(verticalLeg('ceramic-leg-right', legX, 0, bendY, metal));
  group.add(ballJoint('ceramic-bend-left', -legX, bendY, 0, LEG_RADIUS, metal));
  group.add(ballJoint('ceramic-bend-right', legX, bendY, 0, LEG_RADIUS, metal));
  // Leads converge from the ±1 board holes into the underside of the disc.
  group.add(segment('ceramic-lead-left', -legX, bendY, 0, -0.48, 1.02, 0, LEG_RADIUS, metal));
  group.add(segment('ceramic-lead-right', 0.48, 1.02, 0, legX, bendY, 0, LEG_RADIUS, metal));

  const discY = 1.32;
  const discRadius = 0.88;
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(discRadius, discRadius, 0.3, 28),
    std({ color, roughness: 0.48, metalness: 0.05 }),
  );
  disc.name = 'ceramic-disc';
  disc.rotation.x = Math.PI / 2;
  disc.position.set(0, discY, 0);
  group.add(disc);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(discRadius, 0.035, 10, 36),
    std({ color, roughness: 0.35, metalness: 0.05 }),
  );
  rim.name = 'ceramic-disc-rim';
  rim.position.set(0, discY, 0);
  group.add(rim);

  const code = ceramicCode(label);
  const front = printPlane('ceramic-code-print', code, 0.95, 0.48, '#4a2c08', 256, 128);
  front.position.set(0, discY, 0.16);
  group.add(front);
  const back = printPlane('ceramic-code-print-back', code, 0.95, 0.48, '#4a2c08', 256, 128);
  back.position.set(0, discY, -0.16);
  back.rotation.y = Math.PI;
  group.add(back);

  return finalize(group, id, 'capacitor-ceramic', label, 3.05);
}

export const buildersA: Record<string, (id: string, label: string) => THREE.Group> = {
  resistor: buildResistor,
  led: buildLed,
  diode: buildDiode,
  'capacitor-electrolytic': buildElectrolytic,
  'capacitor-ceramic': buildCeramic,
};
