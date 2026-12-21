// Auditoría rápida de GLBs: bounding box del scene, nodos pin_*, conteo de vértices.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] || '.';
const files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.glb')).sort();

// multiplicación de matrices 4x4 (col-major, glTF)
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
function trsMatrix(n) {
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
  return mul(m, [s[0],0,0,0, 0,s[1],0,0, 0,0,s[2],0, 0,0,0,1]);
}
function apply(m, p) {
  const [x, y, z] = p;
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

for (const f of files) {
  const buf = readFileSync(join(dir, f));
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const nodes = gltf.nodes || [];
  const meshes = gltf.meshes || [];
  const accessors = gltf.accessors || [];
  const scene = gltf.scenes?.[gltf.scene ?? 0];
  const roots = scene?.nodes || [];

  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let verts = 0;
  const pinNodes = [];
  const walkLocal = (idx, parent) => {
    const n = nodes[idx];
    if (!n) return;
    const local = n.matrix
      ? Array.from(n.matrix)
      : mul(trsMatrix(n), [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
    const world = mul(parent, local);
    if (n.mesh !== undefined) {
      const mesh = meshes[n.mesh];
      for (const prim of mesh?.primitives || []) {
        const acc = accessors[prim.attributes?.POSITION];
        if (!acc) continue;
        verts += acc.count;
        if (acc.min && acc.max) {
          for (const cx of [acc.min[0], acc.max[0]]) for (const cy of [acc.min[1], acc.max[1]]) for (const cz of [acc.min[2], acc.max[2]]) {
            const p = apply(world, [cx, cy, cz]);
            for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]); }
          }
        }
      }
    }
    if (typeof n.name === 'string' && /pin/i.test(n.name)) {
      const p = apply(world, [0, 0, 0]);
      pinNodes.push(`${n.name}@(${p.map((v) => v.toFixed(2)).join(',')})`);
    }
    for (const ch of n.children || []) walkLocal(ch, world);
  };
  for (const r of roots) walkLocal(r, [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);

  const size = max.map((v, i) => (isFinite(v) ? (v - min[i]).toFixed(2) : '?'));
  console.log(`\n== ${f} (${(buf.length / 1024).toFixed(0)} KB) nodos=${nodes.length} meshes=${meshes.length} vértices=${verts}`);
  console.log(`   bbox min=(${min.map((v) => v.toFixed(2)).join(',')}) max=(${max.map((v) => v.toFixed(2)).join(',')}) tamaño=${size.join(' x ')}`);
  console.log(`   pines: ${pinNodes.length ? pinNodes.join(' ') : '(sin nodos pin_*)'}`);
}
