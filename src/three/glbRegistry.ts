import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { ComponentType } from '../types';

/**
 * ÚNICO modelo GLB de la app: Arduino Uno (Electro3D).
 * El resto de piezas usa los modelos procedurales de partsA–E.
 *
 * Ajuste del GLB (medido con imports/audit-glb.mjs):
 *  - El GLB trae su eje largo en X (7.60) y las filas de pines en z=±2.35:
 *    power (5V/GND) en z=+2.35 y digital (D13/D2) en z=-2.35.
 *  - El layout espera el eje largo en Z y power a la derecha (+X):
 *    se rota el modelo +90° en Y ((x,z) -> (z,-x)).
 *  - Se escala UNIFORME para que el largo iguale la huella del layout
 *    (9.2 agujeros) y se centra el bbox en el origen, con un pequeño
 *    desplazamiento en Z que minimiza el error pin↔agujero (ver
 *    tests/arduino-glb-check.ts). Los pines del encabezado del Uno real
 *    están mucho más juntos que los agujeros de la protoboard, así que
 *    el error residual es < 0.7 agujeros; el cuerpo sí calza exacto.
 */

export const ARDUINO_FIT = {
  /** largo objetivo del modelo tras rotar (unidades de placa) */
  targetLength: 9.2,
  /** rotación interna del GLB (grados, eje Y) para igualar la convención del layout */
  yawDeg: 90,
  /** desplazamiento extra en Z tras centrar (minimiza el error pin↔agujero) */
  shiftZ: -0.16,
} as const;

interface LoadedModel {
  prototype: THREE.Group;
  scale: number;
  offset: THREE.Vector3;
  anchors: Map<string, THREE.Vector3>;
}

const ARDUINO_URL = '/models/electro3d_arduino_uno_2k.glb';
const PIN_MAP: Record<string, string> = { '5V': '5V', GND: 'GND_P1', D2: 'D2', D13: 'D13' };

const loader = new GLTFLoader();
let arduinoPromise: Promise<LoadedModel | null> | null = null;

function collectAnchors(root: THREE.Object3D): Map<string, THREE.Vector3> {
  const map = new Map<string, THREE.Vector3>();
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!obj.name || !/^PIN_/i.test(obj.name)) return;
    const suffix = obj.name.replace(/^PIN_/i, '');
    const parts = suffix.split('_');
    // PIN_G1_GND_P1 -> "GND_P1"; PIN_5V_5V -> "5V"; PIN_2_D2 -> "D2"
    const id = parts.length > 2 ? `${parts[parts.length - 2]}_${parts[parts.length - 1]}`.toUpperCase() : parts[parts.length - 1].toUpperCase();
    const pos = new THREE.Vector3();
    obj.getWorldPosition(pos);
    if (!map.has(id)) map.set(id, pos);
    const short = parts[parts.length - 1].toUpperCase();
    if (!map.has(short)) map.set(short, pos);
  });
  return map;
}

async function loadArduino(): Promise<LoadedModel | null> {
  try {
    const gltf = await loader.loadAsync(ARDUINO_URL);
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const bbox = new THREE.Box3().setFromObject(root);
    const size = bbox.getSize(new THREE.Vector3());
    const center = bbox.getCenter(new THREE.Vector3());
    if (size.x < 0.001) return null;

    const scale = ARDUINO_FIT.targetLength / size.x;
    // Tras rotY(yaw): (x,z) -> (z,-x) para yaw=+90°. Centrar bbox en el origen
    // y aplicar el desplazamiento fino en Z. Y: la base queda sobre la placa.
    const offset = new THREE.Vector3(
      -center.z * scale,
      -bbox.min.y * scale,
      center.x * scale + ARDUINO_FIT.shiftZ,
    );
    return { prototype: root, scale, offset, anchors: collectAnchors(root) };
  } catch {
    return null;
  }
}

function makePinLabel(text: string): THREE.Sprite {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 96;
  const ctx = cv.getContext('2d')!;
  ctx.beginPath();
  ctx.roundRect(6, 6, 244, 84, 20);
  ctx.fillStyle = '#fffdf6';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#17263f';
  ctx.stroke();
  ctx.fillStyle = '#17263f';
  ctx.font = '800 54px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 50);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }),
  );
  sprite.scale.set(1.15, 0.43, 1);
  sprite.renderOrder = 999;
  return sprite;
}

export function hasGlbModel(type: ComponentType): boolean {
  return type === 'arduino-uno';
}

/** Clona el Arduino GLB ya ajustado. Devuelve null si no carga (se usa el procedural). */
export async function buildGlbComponent(
  type: ComponentType,
  id: string,
  label: string,
): Promise<THREE.Group | null> {
  if (type !== 'arduino-uno') return null;
  if (!arduinoPromise) arduinoPromise = loadArduino();
  const model = await arduinoPromise;
  if (!model) return null;

  const inner = model.prototype.clone(true);
  inner.rotation.y = (ARDUINO_FIT.yawDeg * Math.PI) / 180;
  inner.scale.setScalar(model.scale);
  inner.position.copy(model.offset);

  const group = new THREE.Group();
  group.add(inner);

  // Número del pin junto a cada terminal expuesto, para que el estudiante
  // y el jumper caigan justo en su número (D2, D13, 5V, GND).
  for (const term of Object.keys(PIN_MAP)) {
    const raw = model.anchors.get(PIN_MAP[term]);
    if (!raw) continue;
    const s = model.scale;
    const o = model.offset;
    const sprite = makePinLabel(term);
    sprite.position.set(raw.z * s + o.x, raw.y * s + o.y + 1.05, -raw.x * s + o.z);
    group.add(sprite);
  }
  group.traverse((obj) => {
    obj.userData.componentId = id;
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  group.userData = { componentId: id, type, label, isGlb: true };
  return group;
}

/** Anclas PIN_* crudas del GLB (sin ajustar); solo para auditoría/tests. */
export async function loadArduinoAnchors(): Promise<Map<string, THREE.Vector3> | null> {
  try {
    const gltf = await loader.loadAsync(ARDUINO_URL);
    return collectAnchors(gltf.scene);
  } catch {
    return null;
  }
}

export { PIN_MAP as ARDUINO_PIN_MAP };
