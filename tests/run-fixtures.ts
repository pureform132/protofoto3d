// Pruebas difíciles end-to-end contra producción: hojas con tachaduras, cruces y oscuridad.
// Las imágenes viven en ../protofoto-tests (fuera del repo). Uso: bun run tests/run-fixtures.ts [baseUrl]
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { normalizeCircuit } from '../src/lib/electric';
import { solveCircuit } from '../src/lib/solver';

const BASE = process.argv[2] ?? 'https://protofoto3d.vercel.app';
const FIX = resolve(import.meta.dir, '../../protofoto-tests');
let fails = 0;

function verdict(name: string, ok: boolean, detail: string, warnOnly = false) {
  console.log(`${ok ? 'PASS' : warnOnly ? 'WARN' : 'FAIL'}  ${name} — ${detail}`);
  if (!ok && !warnOnly) fails++;
}

async function analyze(file: string, instruction = '') {
  try {
    const b64 = readFileSync(resolve(FIX, file)).toString('base64');
    const res = await fetch(`${BASE}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageDataUrl: `data:image/png;base64,${b64}`, instruction }),
      signal: AbortSignal.timeout(150_000),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${data?.error ?? 'error desconocido'}`);
    return normalizeCircuit(data.circuit ?? data);
  } catch (e: any) {
    console.log(`FAIL  ${file} — ${String(e?.message ?? e).slice(0, 160)}`);
    fails++;
    return normalizeCircuit({ components: [], connections: [] });
  }
}

const near = (a: number | undefined, b: number, tol: number) => a !== undefined && Math.abs(a - b) <= tol;

// T1 · Valor tachado (1k→470Ω) y foto torcida
{
  const spec = await analyze('t1-tachado-torcida.png');
  const s = solveCircuit(spec);
  const r1 = spec.components.find((c) => c.type === 'resistor');
  const led = spec.components.find((c) => c.type === 'led');
  const ledMa = led ? (s.results[led.id]?.current ?? 0) * 1000 : -1;
  verdict('T1 tachado→470Ω', near(r1?.ohms, 470, 40), `R1=${r1?.value ?? '—'} (${r1?.ohms}Ω, conf=${r1?.confidence ?? '—'})`);
  verdict('T1 batería 9V + LED', spec.components.some((c) => c.type.startsWith('battery')), spec.components.map((c) => c.id + ':' + c.type).join(', '));
  verdict('T1 corriente LED ≈14.9mA', ledMa > 11 && ledMa < 19, `I=${ledMa.toFixed(1)}mA ok=${s.ok}`);
}

// T2 · Paralelo con cruce sin punto y cable suelto
{
  const spec = await analyze('t2-paralelo-cruce.png');
  const s = solveCircuit(spec);
  const resistors = spec.components.filter((c) => c.type === 'resistor');
  const led = spec.components.find((c) => c.type === 'led');
  const ledMa = led ? (s.results[led.id]?.current ?? 0) * 1000 : -1;
  verdict(
    'T2 resistencias 1k y 2k',
    resistors.some((r) => near(r.ohms, 1000, 60)) && resistors.some((r) => near(r.ohms, 2000, 120)),
    resistors.map((r) => `${r.id}=${r.value}`).join(', '),
  );
  verdict('T2 LED presente', !!led, led ? led.id : 'no detectado');
  verdict('T2 I LED ≈7mA (rama 1k)', ledMa > 4 && ledMa < 10.5, `I=${ledMa.toFixed(1)}mA solveOk=${s.ok}`, !(ledMa > 4 && ledMa < 10.5));
}

// T3 · Oscuro tipo tiza con sombra
{
  const spec = await analyze('t3-oscuro-tiza.png');
  const s = solveCircuit(spec);
  const types = spec.components.map((c) => c.type);
  const r1 = spec.components.find((c) => c.type === 'resistor');
  const led = spec.components.find((c) => c.type === 'led');
  const ledMa = led ? (s.results[led.id]?.current ?? 0) * 1000 : -1;
  verdict('T3 componentes (fuente/R/SW/LED)', types.length >= 4 && types.includes('led') && types.includes('resistor'), types.join(', '));
  verdict('T3 R1=220Ω', near(r1?.ohms, 220, 25), `R1=${r1?.value ?? '—'} (${r1?.ohms}Ω)`);
  verdict('T3 pulsador detectado', types.includes('pushbutton'), types.join(', '), !types.includes('pushbutton'));
  verdict('T3 I LED ≈12.7mA', ledMa > 9 && ledMa < 16.5, `I=${ledMa.toFixed(1)}mA solveOk=${s.ok}`);
}

console.log(`\nTOTAL: fails=${fails}`);
process.exit(fails > 0 ? 1 : 0);
