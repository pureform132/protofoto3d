import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { ComponentType } from '../types';

/**
 * Modelos GLB generados (Electro3D, 26 piezas en public/models/).
 *
 * Contrato con los archivos: traen nodos `PIN_*_<TERMINAL>` (anclas) con el
 * origen en la superficie (y=0 bajo el cuerpo) y escala de escena
 * (1 unidad ≈ 10 mm). Este módulo:
 *  1. Carga cada GLB una sola vez (caché de prototipos) y lo CLONA por uso.
 *  2. Encuentra las anclas PIN_* y las mapea a los terminales de `terminalsFor`.
 *  3. Calcula UN factor de escala uniforme para que la distancia entre
 *     anclas extremas coincida con el pitch real del layout (DEFINITIONS),
 *     preservando la geometría: nunca se estira un eje sin el otro.
 *  4. Si el GLB falla o no trae anclas, el llamador cae al modelo procedural.
 */

export interface PinAnchor { terminal: string; pos: THREE.Vector3 }

export interface LoadedModel {
  prototype: THREE.Group;          // sin escalar (para clonar)
  anchors: Map<string, THREE.Vector3>; // terminal -> posición local sin escalar
  scale: number;                    // factor uniforme a aplicar al grupo
  bbox: THREE.Box3;                 // tras escalar (solo informativo)
}

interface GlbDef {
  url: string;
  /** terminales del solver -> nombre de ancla PIN_* en el GLB */
  pinMap?: Record<string, string>;
  /** distancia objetivo (unidades de placa) entre anclas extremas en el eje dominante */
  span?: number;
  /** altura objetivo del cuerpo (unidades) cuando no hay span de pines útil */
  targetH?: number;
  /** rotY extra del GLB (grados) para igualar la convención del layout */
  yawDeg?: number;
}

/**
 * span: distancia entre la primera y última pata en unidades de placa
 * (1 unidad = 1 agujero). Derivada de las DEFS del layout:
 *  - resistor A(-3)-B(3) => 6 · diode => 4 · pot 1(-1)-3(1) => 2
 *  - transistor C(-1)-E(1) => 2 · buzzer/master => 2 · led ±0.5 => 1
 *  - cap-electrolytic ±0.5 => 1 · cap-ceramic ±1 => 2
 *  - chip-dip lados a 2 en z (no span de x): usamos altura del cuerpo
 *  - servo VCC(-1)-SIG(1) x => 2 (el GLB trae pines en z muy juntos: se escala por spans z=0.2→ targetH)
 *  - relay IN(-2)-VCC(2) dz=2.2: span x entre anclas 0 (GLB en z) => targetH
 *  - ultrasonic x -3..3 => 6 · lcd x -3..3 => 6
 *  - seven-segment x -3.5..3.5 => 7
 *  - battery-9v anclas ±0.62 => 1.24 (span real) · aa único eje vertical
 *  - ldr ±0.64 => 1.28 ≈ 1 (pitch mínimo) · rgb R..B 1.14 => 1.5 (pitch 0.5)
 *  - mosfet x 2.84 => span 5.68 pin a pin (VIN..OUT- en z? no: anclas en x) => 5.7
 *  - piezo ±2.65 en z diagonal: sin span útil => targetH
 *  - ds18b20: cable, sin pitch => targetH por altura (cápsula ~1.0)
 *  - pushbutton 4 pines: x -1.56..1.56 => 3.12 ≈ 2 (entre centros laterales, pitch 2 en x)
 *  - slide-switch ±0.92 => 1.84 ≈ 2
 *  - dc-motor POS/NEG cercanos (0.44) => pitch 2 en diagonales del layout (+,-) dz 1.4... usamos targetH
 */
export const GLB_MODELS: Partial<Record<ComponentType, GlbDef>> = {
  'arduino-uno': { url: '/models/electro3d_arduino_uno_2k.glb', span: 11, yawDeg: 0 },
  'battery-9v': { url: '/models/electro3d_battery_9v_2k.glb', span: 1.24 },
  'battery-aa': { url: '/models/electro3d_battery_aa_2k.glb', targetH: 5.1 },
  buzzer: { url: '/models/electro3d_buzzer_active_2k.glb', span: 2 },
  'capacitor-ceramic': { url: '/models/electro3d_cap_ceramic_104_2k.glb', span: 2 },
  'capacitor-electrolytic': { url: '/models/electro3d_cap_electrolytic_2k.glb', span: 1 },
  diode: { url: '/models/electro3d_diode_axial_2k.glb', span: 3.64 },
  'dc-motor': { url: '/models/electro3d_motor_dc_2k.glb', targetH: 2.2 },
  'chip-dip': { url: '/models/electro3d_ic_ne555_2k.glb', targetH: 1.7 },
  'lcd1602': { url: '/models/electro3d_lcd_1602_i2c_2k.glb', span: 6, yawDeg: 180 },
  led: { url: '/models/electro3d_led_red_2k.glb', span: 0.68 },
  potentiometer: { url: '/models/electro3d_potentiometer_2k.glb', span: 1.28 },
  pushbutton: { url: '/models/electro3d_pushbutton_2k.glb', span: 3.12 },
  relay: { url: '/models/electro3d_relay_5v_2k.glb', targetH: 2.8 },
  resistor: { url: '/models/electro3d_resistor_220_2k.glb', span: 4.16 },
  servo: { url: '/models/electro3d_servo_sg90_2k.glb', targetH: 3.4 },
  'seven-segment': { url: '/models/electro3d_seven_segment_2k.glb', span: 1.92 },
  'slide-switch': { url: '/models/electro3d_slide_switch_2k.glb', span: 1.84 },
  transistor: { url: '/models/electro3d_transistor_2n3904_2k.glb', span: 1.2 },
  ultrasonic: { url: '/models/electro3d_hc_sr04_2k.glb', span: 0.76, yawDeg: 180 },
  ldr: { url: '/models/electro3d_ldr_photoresistor_2k.glb', span: 1.28 },
  'rgb-led': { url: '/models/electro3d_rgb_led_2k.glb', span: 1.14 },
  'mosfet-module': { url: '/models/electro3d_mosfet_module_2k.glb', span: 5.68, yawDeg: 90 },
  'piezo-disc': { url: '/models/electro3d_piezo_disc_2k.glb', targetH: 0.6 },
  ds18b20: { url: '/models/electro3d_ds18b20_probe_2k.glb', targetH: 1.1 },
};

export const JUMPER_URL = '/models/electro3d_jumper_red_2k.glb';

/** Terminales del solver -> ancla PIN_* (por defecto: match por sufijo). */
const PIN_ALIASES: Partial<Record<ComponentType, Record<string, string>>> = {
  led: { '+': 'A', '-': 'K' },
  diode: { anode: 'A', cathode: 'K' },
  transistor: { C: 'C', B: 'B', E: 'E' },
  ultrasonic: { VCC: 'VCC', TRIG: 'TRIG', ECHO: 'ECHO', GND: 'GND' },
  servo: { SIG: 'PWM', VCC: 'VCC', GND: 'GND' },
  relay: { VCC: 'VCC', GND: 'GND', IN: 'IN' },
  'chip-dip': { '1': 'P1', '2': 'P2', '3': 'P3', '4': 'P4', '5': 'P5', '6': 'P6', '7': 'P7', '8': 'P8' },
  potentiometer: { '1': 'GND', '2': 'OUT', '3': 'VCC' },
  'slide-switch': { A: 'P1', B: 'P2' },
  pushbutton: { A: 'P1', B: 'P3' },
  'battery-9v': { pos: 'POS', neg: 'NEG' },
  'battery-aa': { pos: 'POS', neg: 'NEG' },
  buzzer: { '+': 'POS', '-': 'NEG' },
  'capacitor-electrolytic': { '+': 'POS', '-': 'NEG' },
  'dc-motor': { '+': 'POS', '-': 'NEG' },
  resistor: { A: 'P1', B: 'P2' },
  'capacitor-ceramic': { A: 'P1', B: 'P2' },
  ldr: { A: 'P1', B: 'P2' },
  'rgb-led': { R: 'R', COM: 'COM', G: 'G', B: 'B' },
  'mosfet-module': { VIN: 'VIN', GND: 'GND', PWM: 'PWM', 'OUT+': 'OUT+', 'OUT-': 'OUT-' },
  'piezo-disc': { '+': 'POS', '-': 'NEG' },
  ds18b20: { VCC: 'VCC', GND: 'GND', DATA: 'DATA' },
  'seven-segment': { COM: 'P3', A: 'P7', B: 'P6', C: 'P4', D: 'P2', E: 'P1', F: 'P9', G: 'P10' },
  lcd1602: { VCC: 'VCC', GND: 'GND', SDA: 'SDA', SCL: 'SCL' },
  'arduino-uno': { '5V': '5V', GND: 'GND_P1', D2: 'D2', D13: 'D13' },
};

const cache = new Map<ComponentType, Promise<LoadedModel | null>>();
const loader = new GLTFLoader();

function collectAnchors(root: THREE.Object3D): Map<string, THREE.Vector3> {
  const map = new Map<string, THREE.Vector3>();
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!obj.name || !/^PIN_/i.test(obj.name)) return;
    const suffix = obj.name.replace(/^PIN_/i, '');
    // sufijo tras el último '_': el ID del pin en el manifest (ej. "5V", "OUT+", "P3")
    const parts = suffix.split('_');
    const id = parts[parts.length - 1].toUpperCase();
    const pos = new THREE.Vector3();
    obj.getWorldPosition(pos);
    if (!map.has(id)) map.set(id, pos);
  });
  return map;
}

function dominantSpan(anchors: Map<string, THREE.Vector3>): number {
  const pts = [...anchors.values()];
  if (pts.length < 2) return 0;
  let sx = 0, sz = 0;
  for (const p of pts) { sx = Math.max(sx, p.x); sz = Math.max(sz, p.z); }
  const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
  const minZ = Math.min(...pts.map((p) => p.z)), maxZ = Math.max(...pts.map((p) => p.z));
  return Math.max(maxX - minX, maxZ - minZ);
}

async function loadOne(type: ComponentType, def: GlbDef): Promise<LoadedModel | null> {
  try {
    const gltf = await loader.loadAsync(def.url);
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const rawAnchors = collectAnchors(root);
    if (!rawAnchors.size) return null;

    // Mapeo terminal -> ancla
    const alias = PIN_ALIASES[type] ?? {};
    const anchors = new Map<string, THREE.Vector3>();
    const terms = Object.keys(alias);
    for (const t of terms) {
      const want = (alias[t] || t).toUpperCase();
      const pos = rawAnchors.get(want);
      if (pos) anchors.set(t, pos.clone());
    }
    // Fallback: si el alias no casó, usar todos los anclas tal cual (por ID)
    if (!anchors.size) {
      for (const [k, v] of rawAnchors) anchors.set(k, v.clone());
    }

    const bbox = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    bbox.getSize(size);

    let scale = 1;
    if (def.span && def.span > 0) {
      const rawSpan = dominantSpan(anchors);
      if (rawSpan > 0.001) scale = def.span / rawSpan;
    }
    if (def.targetH && def.targetH > 0 && size.y > 0.001) {
      scale = def.targetH / size.y;
    }
    // Seguridad: nunca escalar a extremos absurdos
    scale = Math.min(Math.max(scale, 0.05), 12);

    const scaledBbox = bbox.clone();
    scaledBbox.min.multiplyScalar(scale);
    scaledBbox.max.multiplyScalar(scale);

    return {
      prototype: root,
      anchors,
      scale,
      bbox: scaledBbox,
    };
  } catch {
    return null;
  }
}

export function loadGlbModel(type: ComponentType): Promise<LoadedModel | null> {
  const def = GLB_MODELS[type];
  if (!def) return Promise.resolve(null);
  let p = cache.get(type);
  if (!p) {
    p = loadOne(type, def);
    cache.set(type, p);
  }
  return p;
}

/** Clona el prototipo con la escala/yaw correctos. Devuelve null si no hay modelo. */
export async function buildGlbComponent(
  type: ComponentType,
  id: string,
  label: string,
): Promise<THREE.Group | null> {
  const def = GLB_MODELS[type];
  const model = await loadGlbModel(type);
  if (!model) return null;
  const group = model.prototype.clone(true);
  group.scale.setScalar(model.scale);
  (group.userData as any).isGlb = true;
  if (def?.yawDeg) group.rotation.y = (def.yawDeg * Math.PI) / 180;
  group.traverse((obj) => {
    obj.userData.componentId = id;
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  group.userData = { componentId: id, type, label };
  return group;
}

export async function loadJumperPrototype(): Promise<{ prototype: THREE.Group; scale: number } | null> {
  try {
    const gltf = await loader.loadAsync(JUMPER_URL);
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const anchors = collectAnchors(root);
    const rawSpan = dominantSpan(anchors);
    const scale = rawSpan > 0.001 ? Math.min(2 / rawSpan, 3) : 1;
    return { prototype: root, scale };
  } catch {
    return null;
  }
}
