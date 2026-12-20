import * as THREE from 'three';

export const COMPONENT_TYPES_A = ['resistor','led','diode','capacitor-electrolytic','capacitor-ceramic'] as const;
export type ComponentTypeA = (typeof COMPONENT_TYPES_A)[number];

/**
 * Procedural low-poly models for ProtoFoto 3D (group A).
 * Coordinates: origin at the protoboard hole, board surface at y=0,
 * Y up, 1 unit = 1 hole pitch. Legs reach down to y=-0.6.
 */

const UP = new THREE.Vector3(0, 1, 0);
const LEG_BOTTOM_Y = -0.6;

function std(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.05, ...params });
}

function legMaterial(): THREE.MeshStandardMaterial {
  return std({ color: 0xb9bec6, metalness: 0.85, roughness: 0.35 });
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
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 12), material);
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
  radius: number,
  material: THREE.Material,
): THREE.Mesh {
  return segment(name, x, LEG_BOTTOM_Y, z, x, topY, z, radius, material);
}

function ballJoint(
  name: string,
  x: number,
  y: number,
  z: number,
  radius: number,
  material: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10), material);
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

/** Small cream floating label above the component. */
function makeLabelSprite(label: string, y: number): THREE.Sprite {
  const text = label.trim();
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;
  roundedRectPath(ctx, 5, 5, 310, 102, 28);
  ctx.fillStyle = '#fff6de';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#40382a';
  ctx.stroke();
  let fontSize = 52;
  ctx.font = `700 ${fontSize}px system-ui, Arial, sans-serif`;
  while (ctx.measureText(text).width > 282 && fontSize > 20) {
    fontSize -= 4;
    ctx.font = `700 ${fontSize}px system-ui, Arial, sans-serif`;
  }
  ctx.fillStyle = '#2c2619';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 160, 58);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  sprite.name = 'label-sprite';
  const width = Math.min(2.4, Math.max(1.15, 0.75 + text.length * 0.14));
  sprite.scale.set(width, (width * 112) / 320, 1);
  sprite.position.set(0, y, 0);
  sprite.renderOrder = 10;
  return sprite;
}

/** Transparent-background text texture (e.g. "+" mark, ceramic code). */
function makeTextTexture(
  text: string,
  color: string,
  canvasWidth: number,
  canvasHeight: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const ctx = canvas.getContext('2d')!;
  let fontSize = Math.round(canvasHeight * 0.72);
  ctx.font = `700 ${fontSize}px Arial, sans-serif`;
  while (ctx.measureText(text).width > canvasWidth * 0.88 && fontSize > 10) {
    fontSize -= 4;
    ctx.font = `700 ${fontSize}px Arial, sans-serif`;
  }
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvasWidth / 2, canvasHeight / 2 + canvasHeight * 0.02);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** White negative stripe with repeated minus signs for electrolytic cans. */
function makeStripeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e9e7e0';
  ctx.fillRect(0, 0, 128, 512);
  ctx.fillStyle = '#232323';
  ctx.font = '700 84px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let y = 64; y < 512; y += 96) ctx.fillText('-', 64, y);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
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
/* Resistor: beige horizontal body, L-bent axial leads, 4 color bands  */
/* ------------------------------------------------------------------ */

const BAND_COLORS: Record<number, number> = {
  0: 0x1a1a1a, 1: 0x7a4a21, 2: 0xc1271f, 3: 0xe67e22, 4: 0xf5c518,
  5: 0x1e9e4a, 6: 0x2456c8, 7: 0x7d3c98, 8: 0x8a8d91, 9: 0xf2f2f2,
};
const GOLD = 0xd4af37;
const SILVER = 0xbdbdbd;

function unitMultiplier(unit: string | undefined): number {
  if (unit === 'k') return 1e3;
  if (unit === 'm') return 1e6;
  return 1;
}

/**
 * Best-effort parse of values like "220", "470Ω", "1k", "4k7", "1M5".
 * Returns null for plain designators like "R1" (generic bands are used).
 */
function parseResistorOhms(label: string): number | null {
  const t = label.toLowerCase().replace(/ω|ohm/g, ' ').trim();
  const embedded = t.match(/(\d+(?:[.,]\d+)?)\s*([kmr])\s*(\d+(?:[.,]\d+)?)/);
  if (embedded) {
    const joined = `${embedded[1].replace(',', '.')}.${embedded[3].replace(',', '.')}`;
    const value = parseFloat(joined) * unitMultiplier(embedded[2]);
    return value > 0 ? value : null;
  }
  const withUnit = t.match(/(\d+(?:[.,]\d+)?)\s*([km])\b/);
  if (withUnit) {
    const value = parseFloat(withUnit[1].replace(',', '.')) * unitMultiplier(withUnit[2]);
    return value > 0 ? value : null;
  }
  let pure = t.replace(/[\s=:\-]/g, '');
  if (/^\d{1,3}(,\d{3})+$/.test(pure)) pure = pure.replace(/,/g, '');
  else pure = pure.replace(',', '.');
  if (/^\d+(?:\.\d+)?$/.test(pure)) {
    const value = parseFloat(pure);
    return value > 0 ? value : null;
  }
  return null;
}

/** 4-band resistor colors: digit, digit, multiplier, gold tolerance. */
function resistorBandColors(label: string): number[] {
  const ohms = parseResistorOhms(label);
  if (ohms === null) return [BAND_COLORS[2], BAND_COLORS[2], BAND_COLORS[1], GOLD];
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
  const bodyMaterial = std({ color: 0xd9ba8a, roughness: 0.55 });
  const bodyY = 1.1;

  group.add(segment('resistor-lead-left', -2.0, bodyY, 0, -1.15, bodyY, 0, 0.055, metal));
  group.add(segment('resistor-leg-left', -2.0, LEG_BOTTOM_Y, 0, -2.0, bodyY, 0, 0.055, metal));
  group.add(ballJoint('resistor-bend-left', -2.0, bodyY, 0, 0.055, metal));
  group.add(segment('resistor-lead-right', 1.15, bodyY, 0, 2.0, bodyY, 0, 0.055, metal));
  group.add(segment('resistor-leg-right', 2.0, LEG_BOTTOM_Y, 0, 2.0, bodyY, 0, 0.055, metal));
  group.add(ballJoint('resistor-bend-right', 2.0, bodyY, 0, 0.055, metal));

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 2.56, 20), bodyMaterial);
  body.name = 'resistor-body';
  body.rotation.z = Math.PI / 2;
  body.position.set(0, bodyY, 0);
  group.add(body);

  for (const side of [-1, 1] as const) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), bodyMaterial);
    cap.name = side < 0 ? 'resistor-body-cap-left' : 'resistor-body-cap-right';
    cap.position.set(side * 1.28, bodyY, 0);
    group.add(cap);
  }

  const ringGeometry = new THREE.TorusGeometry(0.325, 0.055, 10, 20);
  const ringPositions = [-1.08, -0.36, 0.36, 1.08];
  const colors = resistorBandColors(label);
  ringPositions.forEach((x, i) => {
    const isTolerance = i === 3;
    const ring = new THREE.Mesh(
      ringGeometry,
      std({
        color: colors[i],
        roughness: isTolerance ? 0.35 : 0.5,
        metalness: isTolerance ? 0.65 : 0.05,
      }),
    );
    ring.name = `resistor-ring-${i + 1}`;
    ring.rotation.y = Math.PI / 2;
    ring.position.set(x, bodyY, 0);
    group.add(ring);
  });

  return finalize(group, id, 'resistor', label, 2.35);
}

/* ------------------------------------------------------------------ */
/* LED: transparent dome, long anode post to the die, flat cathode     */
/* ------------------------------------------------------------------ */

function buildLed(id: string, label: string): THREE.Group {
  const group = new THREE.Group();
  const t = label.toLowerCase();
  const color = t.includes('verd') || t.includes('green') ? 0x2ecc71
    : t.includes('azul') || t.includes('blue') ? 0x2f7bff
    : t.includes('amarill') || t.includes('yellow') ? 0xffc42e
    : t.includes('naranja') || t.includes('orange') ? 0xff7a1a
    : 0xff3b30;
  const metal = legMaterial();
  const domeMaterial = std({
    color,
    transparent: true,
    opacity: 0.5,
    roughness: 0.2,
    metalness: 0,
    emissive: color,
    emissiveIntensity: 0.22,
    depthWrite: false,
  });

  // Anode (left, -X): thin post running up to the die — the long lead.
  group.add(segment('led-anode-leg', -0.5, LEG_BOTTOM_Y, 0, -0.5, 2.02, 0, 0.045, metal));
  // Cathode (right, +X): flat blade that stops lower, on the flat side.
  const cathode = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.95, 0.07), metal);
  cathode.name = 'led-cathode-leg';
  cathode.position.set(0.5, 0.375, 0);
  group.add(cathode);

  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.13, 0.2, 16, 1, true),
    std({ color: 0xc9ccd2, metalness: 0.85, roughness: 0.3, side: THREE.DoubleSide }),
  );
  cup.name = 'led-reflector-cup';
  cup.position.set(-0.5, 1.78, 0);
  group.add(cup);

  const die = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.18, 0.14, 12),
    std({ color, emissive: color, emissiveIntensity: 1.4, roughness: 0.4 }),
  );
  die.name = 'led-die';
  die.position.set(-0.5, 1.97, 0);
  group.add(die);

  group.add(segment(
    'led-bond-wire',
    -0.5, 2.04, 0,
    0.5, 1.35, 0,
    0.02,
    std({ color: 0xd4af37, metalness: 0.8, roughness: 0.35 }),
  ));

  // Flat facet on the cathode side, visible through the dome.
  const flatSide = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.95, 0.52),
    std({ color, roughness: 0.35, transparent: true, opacity: 0.85 }),
  );
  flatSide.name = 'led-flat-side';
  flatSide.position.set(0.52, 1.25, 0);
  flatSide.renderOrder = 1;
  group.add(flatSide);

  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.16, 20), domeMaterial);
  flange.name = 'led-flange';
  flange.position.set(0, 0.58, 0);
  flange.renderOrder = 2;
  group.add(flange);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.2, 20), domeMaterial);
  body.name = 'led-body';
  body.position.set(0, 1.26, 0);
  body.renderOrder = 2;
  group.add(body);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    domeMaterial,
  );
  dome.name = 'led-dome';
  dome.position.set(0, 1.86, 0);
  dome.renderOrder = 2;
  group.add(dome);

  return finalize(group, id, 'led', label, 3.35);
}

/* ------------------------------------------------------------------ */
/* Diode: small orange axial body with black cathode band              */
/* ------------------------------------------------------------------ */

function buildDiode(id: string, label: string): THREE.Group {
  const group = new THREE.Group();
  const metal = legMaterial();
  const bodyMaterial = std({ color: 0xd9622b, roughness: 0.45 });
  const bodyY = 0.95;

  group.add(segment('diode-lead-left', -1.5, bodyY, 0, -0.5, bodyY, 0, 0.05, metal));
  group.add(segment('diode-leg-left', -1.5, LEG_BOTTOM_Y, 0, -1.5, bodyY, 0, 0.05, metal));
  group.add(ballJoint('diode-bend-left', -1.5, bodyY, 0, 0.05, metal));
  group.add(segment('diode-lead-right', 0.5, bodyY, 0, 1.5, bodyY, 0, 0.05, metal));
  group.add(segment('diode-leg-right', 1.5, LEG_BOTTOM_Y, 0, 1.5, bodyY, 0, 0.05, metal));
  group.add(ballJoint('diode-bend-right', 1.5, bodyY, 0, 0.05, metal));

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 1.3, 16), bodyMaterial);
  body.name = 'diode-body';
  body.rotation.z = Math.PI / 2;
  body.position.set(0, bodyY, 0);
  group.add(body);

  for (const side of [-1, 1] as const) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12), bodyMaterial);
    cap.name = side < 0 ? 'diode-body-cap-anode' : 'diode-body-cap-cathode';
    cap.position.set(side * 0.65, bodyY, 0);
    group.add(cap);
  }

  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.285, 0.285, 0.22, 16),
    std({ color: 0x1b1b1b, roughness: 0.5 }),
  );
  band.name = 'diode-band';
  band.rotation.z = Math.PI / 2;
  band.position.set(0.42, bodyY, 0);
  group.add(band);

  return finalize(group, id, 'diode', label, 2.05);
}

/* ------------------------------------------------------------------ */
/* Electrolytic capacitor: vertical can, negative stripe, "+" mark    */
/* ------------------------------------------------------------------ */

function buildElectrolytic(id: string, label: string): THREE.Group {
  const group = new THREE.Group();
  const t = label.toLowerCase();
  const isBlue = t.includes('azul') || t.includes('blue');
  const metal = legMaterial();
  const bodyMaterial = std({
    color: isBlue ? 0x1d3f9e : 0x1c1c22,
    roughness: 0.42,
    metalness: 0.15,
  });

  group.add(verticalLeg('electrolytic-leg-anode', -0.5, 0, 0.34, 0.05, metal));
  group.add(verticalLeg('electrolytic-leg-cathode', 0.5, 0, 0.34, 0.05, metal));

  const bung = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.62, 0.12, 20),
    std({ color: 0x141416, roughness: 0.85 }),
  );
  bung.name = 'electrolytic-bung';
  bung.position.set(0, 0.34, 0);
  group.add(bung);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 2.2, 20), bodyMaterial);
  body.name = 'electrolytic-body';
  body.position.set(0, 1.4, 0);
  group.add(body);

  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.758, 0.758, 2.05, 12, 1, true, 0.18, 0.85),
    std({ map: makeStripeTexture(), roughness: 0.6 }),
  );
  stripe.name = 'electrolytic-negative-stripe';
  stripe.position.set(0, 1.4, 0);
  group.add(stripe);

  const plus = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.42),
    std({
      map: makeTextTexture('+', '#ffffff', 128, 128),
      transparent: true,
      roughness: 0.6,
      depthWrite: false,
    }),
  );
  plus.name = 'electrolytic-plus';
  plus.position.set(-0.4, 2.02, 0.66);
  plus.rotation.y = -0.55;
  plus.renderOrder = 1;
  group.add(plus);

  const topCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.72, 0.72, 0.14, 20),
    std({ color: 0xa8adb4, metalness: 0.75, roughness: 0.35 }),
  );
  topCap.name = 'electrolytic-top-cap';
  topCap.position.set(0, 2.57, 0);
  group.add(topCap);

  const ventMaterial = std({ color: 0x2a2d31, roughness: 0.6 });
  const ventA = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.025, 0.13), ventMaterial);
  ventA.name = 'electrolytic-vent-a';
  ventA.position.set(0, 2.65, 0);
  group.add(ventA);
  const ventB = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.025, 0.72), ventMaterial);
  ventB.name = 'electrolytic-vent-b';
  ventB.position.set(0, 2.65, 0);
  group.add(ventB);

  return finalize(group, id, 'capacitor-electrolytic', label, 3.65);
}

/* ------------------------------------------------------------------ */
/* Ceramic capacitor: yellow/orange disc with two radial legs          */
/* ------------------------------------------------------------------ */

function buildCeramic(id: string, label: string): THREE.Group {
  const group = new THREE.Group();
  const t = label.toLowerCase();
  const color = t.includes('naranja') || t.includes('orange') ? 0xe07f2e : 0xf0bc2e;
  const metal = legMaterial();

  group.add(verticalLeg('ceramic-leg-left', -0.45, 0, 1.05, 0.05, metal));
  group.add(verticalLeg('ceramic-leg-right', 0.45, 0, 1.05, 0.05, metal));

  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.85, 0.85, 0.28, 20),
    std({ color, roughness: 0.5 }),
  );
  disc.name = 'ceramic-disc';
  disc.rotation.x = Math.PI / 2;
  disc.position.set(0, 1.3, 0);
  group.add(disc);

  const code = label.trim().replace(/\s/g, '');
  if (/^\d{2,4}$/.test(code)) {
    const print = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72, 0.36),
      std({
        map: makeTextTexture(code, '#5b3a12', 256, 128),
        transparent: true,
        roughness: 0.6,
        depthWrite: false,
      }),
    );
    print.name = 'ceramic-code-print';
    print.position.set(0, 1.3, 0.15);
    print.renderOrder = 1;
    group.add(print);
  }

  return finalize(group, id, 'capacitor-ceramic', label, 3.05);
}

export const buildersA: Record<string, (id: string, label: string) => THREE.Group> = {
  resistor: buildResistor,
  led: buildLed,
  diode: buildDiode,
  'capacitor-electrolytic': buildElectrolytic,
  'capacitor-ceramic': buildCeramic,
};
