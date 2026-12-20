import type { CircuitSpec } from '../types';
import { endpointLabel, parseEndpoint } from './electric';

export interface PlacedComponent {
  id: string;
  x: number;
  z: number;
  rotY: number;
}

export type Placement = Record<string, PlacedComponent>;

const PRIORITY: Record<string, number> = {
  'arduino-uno': 0, 'battery-9v': 0, 'battery-aa': 0,
  'chip-dip': 1, transistor: 1, relay: 1,
  pushbutton: 2, 'slide-switch': 2, potentiometer: 2,
  resistor: 3, diode: 3, 'capacitor-electrolytic': 3, 'capacitor-ceramic': 3, buzzer: 3,
  'seven-segment': 4, lcd1602: 4, ultrasonic: 4, servo: 4, 'dc-motor': 4, led: 4, generic: 5,
};

const SOURCE_TYPES = new Set(['arduino-uno', 'battery-9v', 'battery-aa']);

/** Filas reales del campo, de la a a la j (salvo el hueco central entre e y f). */
const ALL_ROWS = [-6.5, -5.5, -4.5, -3.5, -2.5, 2.5, 3.5, 4.5, 5.5, 6.5];
const SLOT_COLS = [-12, -9, -6, -3, 0, 3, 6, 9, 12];
const ROWS_A = [-5.5, -3.5, 3.5, 5.5];
const ROWS_B = [-4.5, -2.5, 2.5, 4.5];

/** Slots en serpiente: columna a columna, alternando filas A/B y de sentido. */
const MAIN_SLOTS: { x: number; z: number }[] = [];
SLOT_COLS.forEach((x, ci) => {
  const rows = ci % 2 === 0 ? ROWS_A : [...ROWS_B].reverse();
  for (const z of rows) MAIN_SLOTS.push({ x, z });
});
const slotKey = (x: number, z: number) => `${x},${z}`;
const OVERFLOW_SLOTS: { x: number; z: number }[] = [];
for (let x = -15; x <= 15; x++) {
  for (const z of ALL_ROWS) {
    if (!MAIN_SLOTS.some((s) => s.x === x && s.z === z)) OVERFLOW_SLOTS.push({ x, z });
  }
}

function forcedPlacement(c: { id: string; type: string }): PlacedComponent | null {
  switch (c.type) {
    case 'arduino-uno': return { id: c.id, x: -13.2, z: 0, rotY: Math.PI / 2 };
    case 'battery-9v': return { id: c.id, x: -13, z: -6.5, rotY: 0 };
    case 'battery-aa': return { id: c.id, x: -13, z: 6.5, rotY: Math.PI / 2 };
    case 'lcd1602': return { id: c.id, x: 9.5, z: -4.5, rotY: 0 };
    case 'ultrasonic': return { id: c.id, x: 10.5, z: 4.5, rotY: 0 };
    default: return null;
  }
}

/** Solo el DIP va vertical; el resto en 0: el vecino cercano ya da cables cortos sin girar. */
function rotFor(type: string): number {
  return type === 'chip-dip' ? Math.PI / 2 : 0;
}

function buildAdjacency(spec: CircuitSpec): Map<string, string[]> {
  const adj = new Map<string, string[]>(spec.components.map((c) => [c.id, []]));
  for (const w of spec.connections) {
    const a = parseEndpoint(w.from).compId;
    const b = parseEndpoint(w.to).compId;
    if (a === b || !adj.has(a) || !adj.has(b)) continue;
    const na = adj.get(a)!;
    const nb = adj.get(b)!;
    if (!na.includes(b)) na.push(b);
    if (!nb.includes(a)) nb.push(a);
  }
  return adj;
}

/** BFS desde las fuentes; si queda una isla sin conectar, se siembra desde la siguiente pieza. */
function bfsOrder(spec: CircuitSpec, adj: Map<string, string[]>): string[] {
  const order: string[] = [];
  const visited = new Set<string>();
  const queue: string[] = [];
  const enqueue = (id: string) => {
    if (!visited.has(id)) { visited.add(id); queue.push(id); }
  };
  spec.components.filter((c) => SOURCE_TYPES.has(c.type)).forEach((c) => enqueue(c.id));
  const fallbacks = [...spec.components]
    .sort((a, b) => (PRIORITY[a.type] ?? 9) - (PRIORITY[b.type] ?? 9) || a.id.localeCompare(b.id))
    .map((c) => c.id);
  let head = 0;
  while (order.length < spec.components.length) {
    if (head >= queue.length) {
      const next = fallbacks.find((id) => !visited.has(id));
      if (!next) break;
      enqueue(next);
    }
    const id = queue[head++];
    order.push(id);
    for (const nb of adj.get(id) ?? []) enqueue(nb);
  }
  return order;
}

/** Colocación por topología: en orden BFS, cada pieza junto a sus vecinos ya colocados. */
export function layoutCircuit(spec: CircuitSpec): Placement {
  const placed: Placement = {};
  const byId = new Map(spec.components.map((c) => [c.id, c]));
  for (const c of spec.components) {
    const f = forcedPlacement(c);
    if (f) placed[c.id] = f;
  }

  const adj = buildAdjacency(spec);
  const used = new Set<string>();
  const takeSlot = (ref: { x: number; z: number } | null) => {
    const pick = (pool: { x: number; z: number }[]) => {
      let best: { x: number; z: number } | null = null;
      let bestScore = Infinity;
      pool.forEach((s, i) => {
        if (used.has(slotKey(s.x, s.z))) return;
        const score = ref ? (s.x - ref.x) ** 2 + (s.z - ref.z) ** 2 : i;
        if (score < bestScore) { bestScore = score; best = s; }
      });
      return best;
    };
    const s = pick(MAIN_SLOTS) ?? pick(OVERFLOW_SLOTS) ?? { x: 0, z: 0 };
    used.add(slotKey(s.x, s.z));
    return s;
  };

  for (const id of bfsOrder(spec, adj)) {
    if (placed[id]) continue;
    const comp = byId.get(id);
    if (!comp) continue;
    const refs = (adj.get(id) ?? []).map((nb) => placed[nb]).filter(Boolean) as PlacedComponent[];
    const ref = refs.length
      ? { x: refs.reduce((sum, r) => sum + r.x, 0) / refs.length, z: refs.reduce((sum, r) => sum + r.z, 0) / refs.length }
      : null;
    const s = takeSlot(ref);
    placed[id] = { id, x: s.x, z: s.z, rotY: rotFor(comp.type) };
  }
  return placed;
}

function localOffset(type: string, terminal: string): { x: number; z: number } {
  switch (type) {
    case 'resistor': return terminal === 'A' ? { x: -3, z: 0 } : { x: 3, z: 0 };
    case 'led': return terminal === '+' ? { x: -0.55, z: 0 } : { x: 0.55, z: 0 };
    case 'diode': return terminal === 'anode' ? { x: -1.8, z: 0 } : { x: 1.8, z: 0 };
    case 'capacitor-electrolytic': return terminal === '+' ? { x: -0.7, z: 0 } : { x: 0.7, z: 0 };
    case 'capacitor-ceramic': return terminal === 'A' ? { x: -1, z: 0 } : { x: 1, z: 0 };
    case 'battery-9v': return terminal === 'pos' ? { x: 0.6, z: 0 } : { x: -0.6, z: 0 };
    case 'battery-aa': return terminal === 'pos' ? { x: 0, z: 0 } : { x: 0.55, z: 0 };
    case 'pushbutton': return terminal === 'A' ? { x: -1.05, z: 1.05 } : { x: 1.05, z: 1.05 };
    case 'slide-switch': return terminal === 'A' ? { x: -1.05, z: 0.5 } : { x: 1.05, z: 0.5 };
    case 'potentiometer': {
      const map: Record<string, number> = { '1': -1.05, '2': 0, '3': 1.05 };
      return { x: map[terminal] ?? 0, z: 1.35 };
    }
    case 'arduino-uno': {
      const map: Record<string, number> = { '5V': -3.4, GND: -2.4, D2: -1.2, D13: 1.2 };
      return { x: 3.1, z: map[terminal] ?? 0 };
    }
    case 'chip-dip': {
      const n = parseInt(terminal, 10);
      const left = n >= 1 && n <= 4;
      return { x: left ? -1.1 : 1.1, z: left ? -3 + (n - 1) * 2 : 3 - (n - 5) * 2 };
    }
    case 'transistor': {
      const map: Record<string, number> = { C: -0.9, B: 0, E: 0.9 };
      return { x: map[terminal] ?? 0, z: 1.2 };
    }
    case 'relay': {
      const map: Record<string, number> = { VCC: -2, GND: 0, IN: 2 };
      return { x: map[terminal] ?? 0, z: 2.2 };
    }
    case 'buzzer': case 'dc-motor': return terminal === '+' ? { x: -0.8, z: 1.4 } : { x: 0.8, z: 1.4 };
    case 'servo': {
      const map: Record<string, number> = { VCC: -1, GND: 0, SIG: 1 };
      return { x: map[terminal] ?? 0, z: 2.4 };
    }
    case 'ultrasonic': {
      const map: Record<string, number> = { VCC: -3, TRIG: -1, ECHO: 1, GND: 3 };
      return { x: map[terminal] ?? 0, z: 2.6 };
    }
    case 'lcd1602': {
      const map: Record<string, number> = { VCC: -2.4, GND: -0.8, SDA: 0.8, SCL: 2.4 };
      return { x: map[terminal] ?? 0, z: 2.6 };
    }
    case 'seven-segment': {
      const order = ['COM', 'A', 'B', 'C', 'D', 'E', 'F', 'G'];
      return { x: -2.8 + order.indexOf(terminal) * 0.8, z: 2 };
    }
    default: return terminal === 'A' || terminal === '+' ? { x: -1.6, z: 0 } : { x: 1.6, z: 0 };
  }
}

export function terminalWorld(spec: CircuitSpec, placed: Placement, ep: string): { x: number; y: number; z: number } | null {
  const { compId, terminal } = parseEndpoint(ep);
  const p = placed[compId];
  const comp = spec.components.find((c) => c.id === compId);
  if (!p || !comp) return null;
  const o = localOffset(comp.type, terminal);
  const cos = Math.cos(p.rotY), sin = Math.sin(p.rotY);
  const y =
    comp.type === 'battery-9v' ? 4.45
    : comp.type === 'battery-aa' ? (terminal === 'pos' ? 3.85 : 0.8)
    : 0.35;
  return {
    x: p.x + o.x * cos + o.z * sin,
    y,
    z: p.z - o.x * sin + o.z * cos,
  };
}

export function boardLabel(x: number, z: number): string {
  const col = Math.max(1, Math.min(63, Math.round(x) + 16));
  const rz = Math.round(z);
  let row = 0;
  let best = Infinity;
  ALL_ROWS.forEach((rowZ, i) => {
    const d = Math.abs(rowZ - rz);
    if (d < best) { best = d; row = i; }
  });
  return `columna ${col}, fila ${'abcdefghij'[row]}`;
}

export interface AssemblyStep {
  id: string;
  kind: 'place' | 'wire';
  text: string;
  componentId?: string;
  connectionId?: string;
}

export function makeSteps(spec: CircuitSpec, placed: Placement): AssemblyStep[] {
  const steps: AssemblyStep[] = [];
  const byId = new Map(spec.components.map((c) => [c.id, c]));
  const order = bfsOrder(spec, buildAdjacency(spec));
  const orderedIds = [...order, ...spec.components.map((c) => c.id).filter((id) => !order.includes(id))];
  for (const id of orderedIds) {
    const c = byId.get(id);
    if (!c) continue;
    const p = placed[c.id];
    steps.push({
      id: `place-${c.id}`,
      kind: 'place',
      componentId: c.id,
      text: `Empuja las patitas de ${c.id}${c.value ? ` (${c.value})` : ''} en ${p ? boardLabel(p.x, p.z) : 'su hueco'}.`,
    });
  }
  for (const w of spec.connections) {
    steps.push({
      id: `wire-${w.id}`,
      kind: 'wire',
      connectionId: w.id,
      text: `Ahora el cable${w.color ? ` ${w.color}` : ''} va de ${endpointLabel(spec, w.from)} a ${endpointLabel(spec, w.to)}.`,
    });
  }
  return steps;
}
