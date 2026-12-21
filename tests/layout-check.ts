// Verifica el layout exacto: agujeros únicos, jumpers sin pisar patas, pasos con columna/fila.
// Uso: bun run tests/layout-check.ts
import { layoutCircuit, computeJumpers, makeSteps, holeLabel, legOffsetsFor, ROWS } from '../src/lib/layout';
import { demoCircuit } from '../src/lib/demo';
import { terminalsFor } from '../src/lib/electric';
import type { CircuitSpec } from '../src/types';

let fails = 0;
function check(name: string, cond: boolean, detail: string) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} — ${detail}`);
  if (!cond) fails++;
}

function legHoleKeys(spec: CircuitSpec) {
  const placed = layoutCircuit(spec);
  const keys = new Map<string, string>();
  let dups = 0;
  for (const p of Object.values(placed)) {
    for (const [t, h] of Object.entries(p.legHoles)) {
      const k = `${h.col}:${h.row}`;
      if (keys.has(k)) {
        dups++;
        console.log(`  duplicado: ${k} en ${keys.get(k)} y ${p.id}.${t}`);
      }
      keys.set(k, `${p.id}.${t}`);
    }
    for (const h of p.extraHoles) {
      const k = `${h.col}:${h.row}`;
      if (keys.has(k)) dups++;
      keys.set(k, `${p.id}.extra`);
    }
  }
  return { placed, keys, dups };
}

function jumperCollisions(spec: CircuitSpec, placed: ReturnType<typeof layoutCircuit>) {
  const legKeys = new Set<string>();
  for (const p of Object.values(placed)) {
    for (const h of [...Object.values(p.legHoles), ...p.extraHoles]) legKeys.add(`${h.col}:${h.row}`);
  }
  const jumpers = computeJumpers(spec, placed);
  const usedJumperHoles = new Set<string>();
  let collisions = 0;
  const hits: string[] = [];
  for (const j of jumpers.values()) {
    if (j.internal) continue;
    for (const end of [j.from, j.to]) {
      if (!end.hole) continue;
      const k = `${end.hole.col}:${end.hole.row}`;
      if (legKeys.has(k) || usedJumperHoles.has(k)) {
        collisions++;
        hits.push(`${j.id}→${k}${legKeys.has(k) ? '(pata)' : '(repetido)'}`);
      }
      usedJumperHoles.add(k);
    }
  }
  return { jumpers, collisions, hits };
}

// 1 · Demo: todas las patas en agujero, únicos, jumpers sin pisar
{
  const { placed, keys, dups } = legHoleKeys(demoCircuit);
  const missing = demoCircuit.components.flatMap((c) =>
    terminalsFor(c.type).filter((t) => !placed[c.id]?.legHoles?.[t]).map((t) => `${c.id}.${t}`),
  );
  check('demo: patas en agujero', missing.length === 0, missing.length ? `faltan: ${missing.join(',')}` : `${keys.size} agujeros ocupados`);
  check('demo: sin agujeros duplicados', dups === 0, `duplicados=${dups}`);
  const { jumpers, collisions } = jumperCollisions(demoCircuit, placed);
  check('demo: jumpers libres', collisions === 0, `colisiones=${collisions} jumpers=${jumpers.size} internos=${[...jumpers.values()].filter((j) => j.internal).length}`);
  for (const c of demoCircuit.components) {
    const p = placed[c.id];
    const desc = Object.entries(p.legHoles).map(([t, h]) => `${t}→${holeLabel(h.col, h.row)}`).join(' · ');
    console.log(`  ${c.id}: origen x=${p.x.toFixed(2)} z=${p.z.toFixed(2)} rotY=${p.rotY.toFixed(2)} | ${desc}`);
  }
  const steps = makeSteps(demoCircuit, placed);
  check('demo: pasos con columna/fila', steps.every((s) => /columna/.test(s.text) || /Sin cable/.test(s.text) || /apoyad/.test(s.text)), steps.map((s) => s.text).join(' | ').slice(0, 220));
  // Regresión visual: la cadena demo debe vivir en el campo central, no pegada al riel superior
  const fieldZ = (id: string) => Math.abs(placed[id]?.z ?? 99);
  check('demo: cadena en campo central', ['SW1', 'R1', 'D1'].every((id) => fieldZ(id) <= 7), `z: SW1=${placed.SW1?.z.toFixed(1)} R1=${placed.R1?.z.toFixed(1)} D1=${placed.D1?.z.toFixed(1)}`);
  // Sin solape de cuerpos (rectángulos de regresión aproximados por origen+medio tamaño)
  const HALF: Record<string, [number, number]> = {
    'arduino-uno': [3.2, 4.6], pushbutton: [1.4, 1.4], resistor: [3.2, 0.6], led: [0.9, 0.9],
  };
  const rects = demoCircuit.components.map((c) => {
    const p = placed[c.id];
    const [hx, hz] = HALF[c.type] ?? [1.5, 1.5];
    const swap = Math.round(p.rotY / (Math.PI / 2)) % 2 !== 0;
    return { id: c.id, x1: p.x - (swap ? hz : hx), x2: p.x + (swap ? hz : hx), z1: p.z - (swap ? hx : hz), z2: p.z + (swap ? hx : hz) };
  });
  let overlap = '';
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      if (a.x1 < b.x2 && a.x2 > b.x1 && a.z1 < b.z2 && a.z2 > b.z1) overlap = `${a.id}×${b.id}`;
    }
  }
  check('demo: cuerpos sin solape', !overlap, overlap ? `solape ${overlap}` : rects.map((r) => `${r.id}[${r.x1.toFixed(1)}..${r.x2.toFixed(1)}|${r.z1.toFixed(1)}..${r.z2.toFixed(1)}]`).join(' '));
}

// 2 · Todos los tipos a la vez en cadena: densidad máxima sin pisarse
{
  const defs: [string, string, string][] = [
    ['BAT1', 'battery-9v', '9V'], ['BAA1', 'battery-aa', '1.5V'], ['U1', 'arduino-uno', '5V'],
    ['R1', 'resistor', '220Ω'], ['R2', 'resistor', '1kΩ'], ['D1', 'led', 'rojo'], ['D2', 'diode', '1N4007'],
    ['C1', 'capacitor-electrolytic', '10µF'], ['C2', 'capacitor-ceramic', '104'], ['SW1', 'pushbutton', ''],
    ['RP1', 'potentiometer', '10kΩ'], ['SW2', 'slide-switch', ''], ['IC1', 'chip-dip', 'NE555'],
    ['Q1', 'transistor', 'PN2222'], ['RLY1', 'relay', '5V'], ['BZ1', 'buzzer', '5V'],
    ['M1', 'dc-motor', '5V'], ['SV1', 'servo', 'SG90'], ['US1', 'ultrasonic', 'HC-SR04'],
    ['DSP1', 'lcd1602', 'LCD'], ['DSP2', 'seven-segment', ''], ['X1', 'generic', ''],
    ['LDR1', 'ldr', '10kΩ'], ['RGB1', 'rgb-led', 'RGB'], ['MOS1', 'mosfet-module', 'MOSFET'],
    ['PZ1', 'piezo-disc', 'Piezo'], ['T1', 'ds18b20', 'DS18B20'],
  ];
  const components = defs.map(([id, type, value]) => ({
    id, type: type as never, name: id, value,
    ohms: /Ω|kΩ/.test(value) ? 1000 : undefined,
    volts: /V/.test(value) ? 5 : undefined,
  }));
  const byId = new Map(components.map((c) => [c.id, c]));
  const chainEnds: string[] = [];
  for (const c of components) {
    const terms = terminalsFor(c.type);
    chainEnds.push(`${c.id}.${terms[0]}`);
    if (terms.length > 1) chainEnds.push(`${c.id}.${terms[1]}`);
  }
  const connections = [];
  for (let i = 0; i + 1 < chainEnds.length; i += 2) {
    connections.push({ id: `W${i / 2 + 1}`, from: chainEnds[i], to: chainEnds[i + 1] });
  }
  const spec: CircuitSpec = { title: 'todos', components, connections, unknowns: [], notes: [] };
  const { placed, keys, dups } = legHoleKeys(spec);
  const missingAll = components.flatMap((c) =>
    terminalsFor(c.type).filter((t) => !placed[c.id]?.legHoles?.[t]).map((t) => `${c.id}.${t}`),
  );
  const virtuals = ['BAT1', 'BAA1'];
  const missingReal = missingAll.filter((m) => !virtuals.some((v) => m.startsWith(v + '.')));
  check('todos: patas en agujero', missingReal.length === 0, missingReal.length ? `faltan: ${missingReal.slice(0, 8).join(',')}` : `${keys.size} agujeros únicos`);
  check('todos: sin duplicados', dups === 0, `duplicados=${dups} (circuito: ${byId.size} componentes)`);
  const { jumpers, collisions, hits } = jumperCollisions(spec, placed);
  check('todos: jumpers sin pisar patas', collisions === 0, `colisiones=${collisions} jumpers=${jumpers.size} ${hits.slice(0, 10).join(' ')}`);

  // Exactitud: el agujero asignado debe ser idéntico a origen + offset rotado.
  let offGrid = 0;
  const offDetail: string[] = [];
  for (const c of components) {
    const p = placed[c.id];
    if (!p) { offGrid++; offDetail.push(`${c.id}: sin colocar`); continue; }
    const rot = ((Math.round(p.rotY / (Math.PI / 2)) % 4) + 4) % 4 * 90;
    for (const leg of legOffsetsFor(c.type)) {
      if (!leg.t) continue;
      const hole = p.legHoles[leg.t];
      if (!hole) { offGrid++; offDetail.push(`${c.id}.${leg.t}: sin agujero`); continue; }
      const [ox, oz] = rot === 90 ? [leg.dz, -leg.dx] : [leg.dx, leg.dz];
      const ex = p.x + ox;
      const ez = p.z + oz;
      if (Math.abs(hole.col - 16 - ex) > 1e-6 || Math.abs(hole.z - ez) > 1e-6) {
        offGrid++;
        offDetail.push(`${c.id}.${leg.t}: agujero=(${hole.col - 16},${hole.z}) esperado=(${ex},${ez})`);
      }
    }
  }
  check('todos: pata = origen + offset exacto', offGrid === 0, offGrid ? offDetail.slice(0, 6).join(' | ') : `${components.length} componentes alineados`);

  // Jumpers: cada extremo con agujero debe ser un agujero real de la rejilla.
  const rowZ = new Map(ROWS.map((r) => [r.id, r.z]));
  let badJump = 0;
  for (const j of jumpers.values()) {
    for (const end of [j.from, j.to]) {
      if (!end.hole) continue;
      if (end.hole.col < 1 || end.hole.col > 31 || rowZ.get(end.hole.row) !== end.hole.z) badJump++;
      if (Math.abs(end.x - (end.hole.col - 16)) > 1e-6 || Math.abs(end.z - end.hole.z) > 1e-6) badJump++;
    }
  }
  check('todos: extremos de jumper en agujero exacto', badJump === 0, `desalineados=${badJump}`);
}

console.log(`\nTOTAL: fails=${fails}`);
process.exit(fails > 0 ? 1 : 0);
