// Prueba end-to-end con la imagen del usuario (Nano + relé + bomba 12V):
// POST /api/analyze en producción → normalize → layout → jumpers.
// Falla si faltan el Arduino/relé/motor, si hay menos de 6 cables, si algún
// jumper no existe, si hay agujeros duplicados o terminales sin pata exacta.
// Uso: npx tsx tests/image-nano-check.ts [baseUrl]
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { normalizeCircuit, parseEndpoint, terminalsFor } from '../src/lib/electric';
import { layoutCircuit, computeJumpers } from '../src/lib/layout';
import { solveCircuit } from '../src/lib/solver';

const BASE = process.argv[2] ?? 'https://protofoto3d.vercel.app';
const IMG = resolve('imports/circuitos-referencia/nano-relay-pump.png');

let fails = 0;
function check(name: string, cond: boolean, detail: string) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} — ${detail}`);
  if (!cond) fails++;
}

const b64 = readFileSync(IMG).toString('base64');
const t0 = Date.now();
const res = await fetch(`${BASE}/api/analyze`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ imageDataUrl: `data:image/png;base64,${b64}` }),
  signal: AbortSignal.timeout(120_000),
});
const data: any = await res.json().catch(() => ({}));
const secs = ((Date.now() - t0) / 1000).toFixed(1);
check('analyze responde 200', res.ok && !!data.circuit, `HTTP ${res.status} en ${secs}s · provider=${data.provider ?? '?'} model=${data.model ?? '?'}${data.attempts ? ` intentosPrevios=${data.attempts}` : ''}${data.providerAttempts ? ` attempts=${data.providerAttempts}` : ''}${res.ok ? '' : ` error=${data?.error ?? ''}`}`);
if (!res.ok || !data.circuit) {
  console.log('\nTOTAL: fails=' + fails);
  process.exit(1);
}

const spec = normalizeCircuit(data.circuit);
console.log(`\ntítulo: ${spec.title}`);
console.log(`componentes (${spec.components.length}):`);
for (const c of spec.components) console.log(`  ${c.id}:${c.type} "${c.name}" ${c.value ?? ''} conf=${c.confidence ?? '-'}`);
console.log(`conexiones (${spec.connections.length}):`);
for (const w of spec.connections) console.log(`  ${w.id}: ${w.from} -> ${w.to}${w.color ? ` (${w.color})` : ''}`);
if (spec.unknowns.length) console.log(`unknowns: ${spec.unknowns.join(' | ')}`);

const types = new Set(spec.components.map((c) => c.type));
check('hay Arduino (nano o uno)', types.has('arduino-nano') || types.has('arduino-uno'), [...types].join(','));
check('hay relé', types.has('relay'), [...types].join(','));
check('hay motor/bomba', types.has('dc-motor'), [...types].join(','));
check('hay al menos 5 componentes', spec.components.length >= 5, `${spec.components.length}`);
check('hay al menos 6 cables', spec.connections.length >= 6, `${spec.connections.length}`);

const placed = layoutCircuit(spec);
const jumpers = computeJumpers(spec, placed);
check('un jumper por conexión', jumpers.size === spec.connections.length, `jumpers=${jumpers.size} conexiones=${spec.connections.length}`);

const holeKeys = new Map<string, string>();
let dups = 0;
let missingLegs: string[] = [];
for (const c of spec.components) {
  const p = placed[c.id];
  if (!p) { missingLegs.push(`${c.id}:sin-colocar`); continue; }
  for (const [t, h] of Object.entries(p.legHoles)) {
    const k = `${h.col}:${h.row}`;
    if (holeKeys.has(k)) dups++;
    holeKeys.set(k, `${c.id}.${t}`);
  }
  for (const h of p.extraHoles) {
    const k = `${h.col}:${h.row}`;
    if (holeKeys.has(k)) dups++;
    holeKeys.set(k, `${c.id}.extra`);
  }
}
check('sin agujeros duplicados', dups === 0, `duplicados=${dups} ocupados=${holeKeys.size}`);

for (const w of spec.connections) {
  for (const ep of [w.from, w.to]) {
    const { compId, terminal } = parseEndpoint(ep);
    const comp = spec.components.find((c) => c.id === compId);
    if (!comp) { missingLegs.push(`${ep}:comp-inexistente`); continue; }
    if (comp.type === 'battery-9v' || comp.type === 'battery-aa') continue; // fuente virtual: ancla en terminal
    if (!terminalsFor(comp.type).includes(terminal)) { missingLegs.push(`${ep}:terminal-no-valida`); continue; }
    if (!placed[compId]?.legHoles?.[terminal]) missingLegs.push(`${ep}:sin-agujero`);
  }
}
check('cada pin usado tiene agujero exacto', missingLegs.length === 0, missingLegs.length ? missingLegs.slice(0, 8).join(', ') : `${spec.connections.length * 2} extremos OK`);

// Jumpers de Arduino: deben entrar directo al pin (hole=null con label de pata)
let arduinoDirect = 0;
let arduinoEnds = 0;
for (const w of spec.connections) {
  const j = jumpers.get(w.id);
  if (!j || j.internal) continue;
  for (const [ep, end] of [[w.from, j.from], [w.to, j.to]] as const) {
    const { compId } = parseEndpoint(ep);
    const t = spec.components.find((c) => c.id === compId)?.type;
    if (t === 'arduino-uno' || t === 'arduino-nano') {
      arduinoEnds++;
      if (!end.hole) arduinoDirect++;
    }
  }
}
check('jumpers de Arduino directos al pin', arduinoEnds === 0 || arduinoDirect === arduinoEnds, `${arduinoDirect}/${arduinoEnds} al pin`);

const solved = solveCircuit(spec);
console.log(`solver: ok=${solved.ok} warnings=${solved.warnings.length} ${solved.warnings[0] ?? ''}`);

console.log(`\nTOTAL: fails=${fails}`);
process.exit(fails > 0 ? 1 : 0);
