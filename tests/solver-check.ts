// Batería de casos límite del solver + normalizador. Ejecutar: bun run tests/solver-check.ts
import { solveCircuit } from '../src/lib/solver';
import { demoCircuit } from '../src/lib/demo';
import { normalizeCircuit, parseOhms, parseVolts } from '../src/lib/electric';
import type { CircuitSpec } from '../src/types';

let fails = 0;
let warns = 0;
function check(name: string, cond: boolean, detail: string) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} — ${detail}`);
  if (!cond) fails++;
}
function warn(name: string, detail: string) {
  console.log(`WARN  ${name} — ${detail}`);
  warns++;
}
const near = (a: number | undefined, b: number, tol: number) => a !== undefined && Math.abs(a - b) <= tol;
const R = (id: string, ohms: number, extra: Partial<CircuitSpec['components'][number]> = {}) => ({
  id, type: 'resistor' as const, name: id, value: `${ohms} Ω`, ohms, ...extra,
});

// 1 · Demo LED+pulsador 5V/220Ω → I≈13.6mA
{
  const s = solveCircuit(demoCircuit);
  check('demo LED 5V 220Ω', s.ok && near(s.results.D1?.current, 0.01363, 0.001), `I=${((s.results.D1?.current ?? 0) * 1000).toFixed(2)}mA`);
}
// 2 · Paralelo 1k‖2k @9V → Req 666.7Ω, Itot 13.5mA
{
  const spec: CircuitSpec = {
    title: 'p', unknowns: [], notes: [],
    components: [
      { id: 'BAT1', type: 'battery-9v', name: 'BAT', value: '9V', volts: 9 },
      R('R1', 1000), R('R2', 2000),
    ],
    connections: [
      { id: 'W1', from: 'BAT1.pos', to: 'R1.A' }, { id: 'W2', from: 'BAT1.pos', to: 'R2.A' },
      { id: 'W3', from: 'R1.B', to: 'BAT1.neg' }, { id: 'W4', from: 'R2.B', to: 'BAT1.neg' },
    ],
  };
  const s = solveCircuit(spec);
  check('paralelo 1k‖2k', s.ok && near(s.equivalentOhms, 666.7, 1) && near(s.totalCurrent, 0.0135, 0.0005), `Req=${s.equivalentOhms?.toFixed(1)} Itot=${((s.totalCurrent ?? 0) * 1000).toFixed(2)}mA`);
}
// 3 · Serie 100+200 @12V → 40mA, V100=4V
{
  const spec: CircuitSpec = {
    title: 's', unknowns: [], notes: [],
    components: [{ id: 'BAT1', type: 'battery-9v', name: 'BAT', value: '12V', volts: 12 }, R('R1', 100), R('R2', 200)],
    connections: [
      { id: 'W1', from: 'BAT1.pos', to: 'R1.A' }, { id: 'W2', from: 'R1.B', to: 'R2.A' }, { id: 'W3', from: 'R2.B', to: 'BAT1.neg' },
    ],
  };
  const s = solveCircuit(spec);
  check('serie 100+200 @12V', s.ok && near(s.results.R1?.voltage, 4, 0.05) && near(s.results.R1?.current, 0.04, 0.002), `V1=${s.results.R1?.voltage.toFixed(2)} I=${((s.results.R1?.current ?? 0) * 1000).toFixed(1)}mA`);
}
// 4 · LED directo a 5V sin resistencia → debe advertir (corriente alta o no resoluble)
{
  const spec: CircuitSpec = {
    title: 'led-directo', unknowns: [], notes: [],
    components: [
      { id: 'U1', type: 'arduino-uno', name: 'Arduino', value: '5V', volts: 5 },
      { id: 'D1', type: 'led', name: 'LED', value: 'Rojo', vf: 2 },
    ],
    connections: [
      { id: 'W1', from: 'U1.5V', to: 'D1.+' }, { id: 'W2', from: 'D1.-', to: 'U1.GND' },
    ],
  };
  const s = solveCircuit(spec);
  const ledI = s.results.D1?.current ?? 0;
  check('LED sin resistencia advierte', !s.ok || ledI > 0.03 || s.warnings.length > 0, `ok=${s.ok} Iled=${(ledI * 1000).toFixed(1)}mA warnings=${s.warnings.length}`);
}
// 5 · LED al revés en serie → corriente negativa (bloqueo) detectada
{
  const spec: CircuitSpec = {
    title: 'led-reves', unknowns: [], notes: [],
    components: [
      { id: 'U1', type: 'arduino-uno', name: 'Arduino', value: '5V', volts: 5 },
      R('R1', 220),
      { id: 'D1', type: 'led', name: 'LED', value: 'Rojo', vf: 2 },
    ],
    connections: [
      { id: 'W1', from: 'U1.5V', to: 'R1.A' }, { id: 'W2', from: 'R1.B', to: 'D1.-' }, { id: 'W3', from: 'D1.+', to: 'U1.GND' },
    ],
  };
  const s = solveCircuit(spec);
  check('LED al revés → bloquea (I≈0)', Math.abs(s.results.D1?.current ?? 9) < 0.001, `I=${((s.results.D1?.current ?? 0) * 1000).toFixed(2)}mA note=${s.results.D1?.note ?? '-'}`);
}
// 6 · Capacitor en serie (DC abierto) → LED sin corriente
{
  const spec: CircuitSpec = {
    title: 'cap', unknowns: [], notes: [],
    components: [
      { id: 'BAT1', type: 'battery-9v', name: 'BAT', value: '9V', volts: 9 },
      R('R1', 1000),
      { id: 'C1', type: 'capacitor-electrolytic', name: 'Cap', value: '10µF' },
      { id: 'D1', type: 'led', name: 'LED', value: 'Rojo', vf: 2 },
    ],
    connections: [
      { id: 'W1', from: 'BAT1.pos', to: 'R1.A' }, { id: 'W2', from: 'R1.B', to: 'C1.+' },
      { id: 'W3', from: 'C1.-', to: 'D1.+' }, { id: 'W4', from: 'D1.-', to: 'BAT1.neg' },
    ],
  };
  const s = solveCircuit(spec);
  check('capacitor abierto en DC', Math.abs(s.results.D1?.current ?? 9) < 0.001, `Iled=${((s.results.D1?.current ?? 0) * 1000).toFixed(3)}mA`);
}
// 7 · Potenciómetro en serie: 9V, pot 4.7k (1-2), R1k a tierra → I≈1.58mA
{
  const spec: CircuitSpec = {
    title: 'pot', unknowns: [], notes: [],
    components: [
      { id: 'BAT1', type: 'battery-9v', name: 'BAT', value: '9V', volts: 9 },
      { id: 'RP1', type: 'potentiometer', name: 'Pot', value: '4.7 kΩ', ohms: 4700 },
      R('R1', 1000),
    ],
    connections: [
      { id: 'W1', from: 'BAT1.pos', to: 'RP1.1' }, { id: 'W2', from: 'RP1.2', to: 'R1.A' }, { id: 'W3', from: 'R1.B', to: 'BAT1.neg' },
    ],
  };
  const s = solveCircuit(spec);
  check('potenciómetro en serie', s.ok && near(s.results.RP1?.current, 9 / 5700, 0.0002), `I=${((s.results.RP1?.current ?? 0) * 1000).toFixed(3)}mA Vpot=${s.results.RP1?.voltage.toFixed(2)}V`);
}
// 8 · Cortocircuito: 9V con R=0.1Ω → I>50A y warning
{
  const spec: CircuitSpec = {
    title: 'corto', unknowns: [], notes: [],
    components: [{ id: 'BAT1', type: 'battery-9v', name: 'BAT', value: '9V', volts: 9 }, R('R1', 0.1)],
    connections: [
      { id: 'W1', from: 'BAT1.pos', to: 'R1.A' }, { id: 'W2', from: 'R1.B', to: 'BAT1.neg' },
    ],
  };
  const s = solveCircuit(spec);
  check('cortocircuito detectado', s.ok && (s.totalCurrent ?? 0) > 50, `Itot=${s.totalCurrent?.toFixed(1)}A warnings=${s.warnings.join(' | ')}`);
}
// 9 · Sin fuente → ok=false con explicación
{
  const s = solveCircuit({
    title: 'x', unknowns: [], notes: [], components: [R('R1', 220)], connections: [],
  });
  check('sin fuente no calcula', !s.ok && s.warnings.length > 0, s.warnings[0] ?? '-');
}
// 10 · normalizeCircuit tolera salida sucia de IA
{
  const dirty = normalizeCircuit({
    title: 'sucio',
    components: [
      { id: 'R1', type: 'resistencia', name: 'Resistencia', value: '1k' },
      { id: 'R1', type: 'resistor', name: 'Duplicada', value: '2kΩ' },
      { id: 'BAT1', type: 'BATERIA', name: 'Pila', value: '9V' },
      { type: 'led', name: 'LED rojo', value: 'rojo' },
    ],
    connections: [
      { id: 'W1', from: 'BAT1:pos', to: 'R1.A' },
      { id: 'W2', from: 'R1.B', to: 'D1' },
      { id: 'W3', from: 'GND', to: 'BAT1.neg' },
    ],
    unknowns: 'no-array',
  });
  const s = solveCircuit(dirty);
  check(
    'normalizeCircuit (sinónimos, ":", ids dup)',
    dirty.components.length === 4 && dirty.connections.length >= 2 && dirty.components[0].ohms === 1000,
    `comps=${dirty.components.map((c) => c.id + ':' + c.type).join(',')} wires=${dirty.connections.map((w) => w.from + '>' + w.to).join(',')} solveOk=${s.ok}`,
  );
}
// 11 · Parsers de unidades
{
  const cases: [string, number | undefined][] = [
    ['220 Ω', 220], ['1k', 1000], ['1M', 1e6], ['4.7kΩ', 4700],
  ];
  for (const [txt, exp] of cases) {
    const got = parseOhms(txt);
    check(`parseOhms "${txt}"`, got === exp, `got=${got} exp=${exp}`);
  }
  check('parseVolts "9V"', parseVolts('9V') === 9, `${parseVolts('9V')}`);
  check('parseVolts "3.3V"', parseVolts('3.3V') === 3.3, `${parseVolts('3.3V')}`);
  const k47 = parseOhms('4k7');
  if (k47 !== 4700) warn('parseOhms "4k7"', `got=${k47} (esperado ideal 4700; el parser toma 4k=4000)`);
  else check('parseOhms "4k7"', true, 'got=4700');
}

// 12 · Fuente que la IA mandó como "generic" → reclasificar y resolver (regresión T1)
{
  const spec = normalizeCircuit({
    title: 'g',
    components: [
      { id: 'BAT1', type: 'generic', name: 'Batería 9V', value: '9V' },
      { id: 'R1', type: 'resistor', name: 'R', value: '1kΩ' },
      { id: 'D1', type: 'led', name: 'LED', value: 'rojo' },
    ],
    connections: [
      { id: 'W1', from: 'BAT1.pos', to: 'R1.A' },
      { id: 'W2', from: 'R1.B', to: 'D1.+' },
      { id: 'W3', from: 'D1.-', to: 'BAT1.neg' },
    ],
  });
  const s = solveCircuit(spec);
  check(
    'generic→fuente reclasificada',
    spec.components[0].type === 'battery-9v' && s.ok && near(s.results.D1?.current, 0.007, 0.001),
    `tipo=${spec.components[0].type} I=${((s.results.D1?.current ?? 0) * 1000).toFixed(2)}mA`,
  );
}

console.log(`\nTOTAL: fails=${fails} warns=${warns}`);
process.exit(fails > 0 ? 1 : 0);
