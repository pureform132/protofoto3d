import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { ComponentType } from '../types';

/**
 * ÚNICO modelo GLB de la app: Arduino Uno (Electro3D).
 * El resto de piezas usa los modelos procedurales de partsA–E.
 *
 * El GLB trae nodos `PIN_*_<TERMINAL>` (anclas) sobre la superficie. Se carga
 * una vez, se clona por uso y se escala UNIFORME para que la separación entre
 * anclas extremas coincida con el pitch de la protoboard (1 unidad = 1 agujero).
 */

interface LoadedModel {
  prototype: THREE.Group;
  scale: number;
}

const ARDUINO = {
  url: '/models/electro3d_arduino_uno_2k.glb',
  /** distancia entre la primera y la última pata, en agujeros (layout DEFS) */
  span: 11,
  pinMap: { '5V': '5V', GND: 'GND_P1', D2: 'D2', D13: 'D13' } as Record<string, string>,
};

const loader = new GLTFLoader();
let arduinoPromise: Promise<LoadedModel | null> | null = null;

function collectAnchors(root: THREE.Object3D): Map<string, THREE.Vector3> {
  const map = new Map<string, THREE.Vector3>();
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!obj.name || !/^PIN_/i.test(obj.name)) return;
    const suffix = obj.name.replace(/^PIN_/i, '');
    const parts = suffix.split('_');
    const id = parts[parts.length - 1].toUpperCase();
    const pos = new THREE.Vector3();
    obj.getWorldPosition(pos);
    if (!map.has(id)) map.set(id, pos);
  });
  return map;
}

function spanOf(points: THREE.Vector3[]): number {
  if (points.length < 2) return 0;
  const xs = points.map((p) => p.x);
  const zs = points.map((p) => p.z);
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
}

async function loadArduino(): Promise<LoadedModel | null> {
  try {
    const gltf = await loader.loadAsync(ARDUINO.url);
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const raw = collectAnchors(root);
    const anchors = Object.keys(ARDUINO.pinMap)
      .map((t) => raw.get((ARDUINO.pinMap[t] || t).toUpperCase()))
      .filter((p): p is THREE.Vector3 => Boolean(p));
    const rawSpan = spanOf(anchors);
    const scale = rawSpan > 0.001 ? ARDUINO.span / rawSpan : 1;
    return { prototype: root, scale: Math.min(Math.max(scale, 0.05), 12) };
  } catch {
    return null;
  }
}

export function hasGlbModel(type: ComponentType): boolean {
  return type === 'arduino-uno';
}

/** Clona el Arduino GLB ya escalado. Devuelve null si no carga (se usa el procedural). */
export async function buildGlbComponent(
  type: ComponentType,
  id: string,
  label: string,
): Promise<THREE.Group | null> {
  if (type !== 'arduino-uno') return null;
  if (!arduinoPromise) arduinoPromise = loadArduino();
  const model = await arduinoPromise;
  if (!model) return null;
  const group = model.prototype.clone(true);
  group.scale.setScalar(model.scale);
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
