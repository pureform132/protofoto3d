// Verifica el ajuste del GLB del Arduino Uno: rotado +90°, escalado a la
// huella del layout (9.2) y centrado, cada pin expuesto (5V/GND/D2/D13)
// debe quedar a < 0.7 agujeros de su pata declarada en lib/layout.ts.
// Uso: npx tsx tests/arduino-glb-check.ts
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { legOffsetsFor } from '../src/lib/layout';
import { ARDUINO_FIT } from '../src/three/glbRegistry';

let fails = 0;
const check = (name: string, cond: boolean, detail: string) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} — ${detail}`);
  if (!cond) fails++;
};

// --- Parseo crudo del GLB (mismas matemáticas que imports/audit-glb.mjs) ---
type V3 = [number, number, number];
function mul(a: number[], b: number[]): number[] {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
function trs(n: any): number[] {
  const t = n.translation || [0, 0, 0];
  const q = n.rotation || [0, 0, 0, 1];
  const s = n.scale || [1, 1, 1];
  const [x, y, z, w] = q;
  const m = [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    t[0], t[1], t[2], 1,
  ];
  return mul(m, [s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0, 0, 0, 0, 1]);
}
const apply = (m: number[], p: V3): V3 => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];

const buf = readFileSync(resolve('public/models/electro3d_arduino_uno_2k.glb'));
const gltf = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
const nodes = gltf.nodes || [];
const meshes = gltf.meshes || [];
const accessors = gltf.accessors || [];
const roots = gltf.scenes?.[gltf.scene ?? 0]?.nodes || [];

const min: V3 = [Infinity, Infinity, Infinity];
const max: V3 = [-Infinity, -Infinity, -Infinity];
const pins = new Map<string, V3>();
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

const walk = (idx: number, parent: number[]) => {
  const n = nodes[idx];
  if (!n) return;
  const world = mul(parent, n.matrix ? Array.from(n.matrix) : trs(n));
  if (n.mesh !== undefined) {
    for (const prim of meshes[n.mesh]?.primitives || []) {
      const acc = accessors[prim.attributes?.POSITION];
      if (!acc?.min || !acc?.max) continue;
      for (const cx of [acc.min[0], acc.max[0]]) for (const cy of [acc.min[1], acc.max[1]]) for (const cz of [acc.min[2], acc.max[2]]) {
        const p = apply(world, [cx, cy, cz]);
        for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]); }
      }
    }
  }
  if (typeof n.name === 'string' && /^PIN_/i.test(n.name)) pins.set(n.name, apply(world, [0, 0, 0]));
  for (const ch of n.children || []) walk(ch, world);
};
for (const r of roots) walk(r, IDENTITY);

const size: V3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
const center: V3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
const scale = ARDUINO_FIT.targetLength / size[0];

// Misma transformación que src/three/glbRegistry.ts (yaw +90: (x,z)->(z,-x))
const fit = (p: V3): V3 => [
  p[2] * scale - center[2] * scale,
  p[1] * scale - min[1] * scale,
  -p[0] * scale + center[0] * scale + ARDUINO_FIT.shiftZ,
];

const wanted: Record<string, string> = {
  '5V': 'PIN_5V_5V',
  GND: 'PIN_G1_GND_P1',
  D2: 'PIN_2_D2',
  D13: 'PIN_13_D13',
};
const legs = new Map(legOffsetsFor('arduino-uno').filter((l) => l.t).map((l) => [l.t!, l]));

let maxResid = 0;
for (const [term, nodeName] of Object.entries(wanted)) {
  const raw = pins.get(nodeName);
  const leg = legs.get(term);
  if (!raw || !leg) {
    check(`pin ${term}`, false, `falta nodo ${nodeName} o pata del layout`);
    continue;
  }
  const p = fit(raw);
  const resid = Math.hypot(p[0] - leg.dx, p[2] - leg.dz);
  maxResid = Math.max(maxResid, resid);
  check(
    `pin ${term} cerca de su agujero`,
    resid < 0.7,
    `GLB=(${p[0].toFixed(2)},${p[2].toFixed(2)}) layout=(${leg.dx},${leg.dz}) error=${resid.toFixed(2)} agujeros`,
  );
}

const footX = size[2] * scale;
const footZ = size[0] * scale;
check('huella del cuerpo calza con el layout', footZ <= 9.3 && footX <= 6.9, `huella=${footX.toFixed(2)} x ${footZ.toFixed(2)} (layout 6.4 x 9.2)`);
check('yaw configurado', ARDUINO_FIT.yawDeg === 90, `yawDeg=${ARDUINO_FIT.yawDeg} (filas de pines a los lados correctos)`);

console.log(`\nTOTAL: fails=${fails} (error pin máx=${maxResid.toFixed(2)} agujeros)`);
process.exit(fails > 0 ? 1 : 0);
