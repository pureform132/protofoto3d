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

/** Colocación determinística (heurística legible) sobre la protoboard. */
export function layoutCircuit(spec: CircuitSpec): Placement {
  const placed: Placement = {};
  const sorted = [...spec.components].sort((a, b) =>
    (PRIORITY[a.type] ?? 9) - (PRIORITY[b.type] ?? 9) || a.id.localeCompare(b.id));

  const slots: { x: number; z: number; rotY: number }[] = [];
  const cols = [-11, -6.5, -2, 2.5, 7, 11.5];
  const rows = [-6, -2, 2, 6];
  let k = 0;
  for (const z of rows) for (const x of cols) {
    slots.push({ x, z, rotY: (k++ % 2 === 0 ? 0 : Math.PI / 2) });
  }

  let si = 0;
  for (const c of sorted) {
    if (c.type === 'arduino-uno') { placed[c.id] = { id: c.id, x: -13.2, z: 0, rotY: Math.PI / 2 }; continue; }
    if (c.type === 'battery-9v') { placed[c.id] = { id: c.id, x: -13, z: -6.4, rotY: 0 }; continue; }
    if (c.type === 'battery-aa') { placed[c.id] = { id: c.id, x: -13, z: 6.4, rotY: Math.PI / 2 }; continue; }
    if (c.type === 'lcd1602') { placed[c.id] = { id: c.id, x: 9.5, z: -4.5, rotY: 0 }; continue; }
    if (c.type === 'ultrasonic') { placed[c.id] = { id: c.id, x: 10.5, z: 4.5, rotY: 0 }; continue; }
    const s = slots[si++] ?? { x: 0, z: 0, rotY: 0 };
    placed[c.id] = { id: c.id, x: s.x, z: s.z, rotY: s.rotY };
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
    case 'battery-9v': case 'battery-aa': return terminal === 'pos' ? { x: -1, z: 0 } : { x: 1, z: 0 };
    case 'pushbutton': return terminal === 'A' ? { x: -2, z: 1.6 } : { x: 2, z: 1.6 };
    case 'slide-switch': return terminal === 'A' ? { x: -1.6, z: 1.4 } : { x: 1.6, z: 1.4 };
    case 'potentiometer': {
      const map: Record<string, number> = { '1': -1.8, '2': 0, '3': 1.8 };
      return { x: map[terminal] ?? 0, z: 2 };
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
  return {
    x: p.x + o.x * cos + o.z * sin,
    y: comp.type === 'battery-9v' || comp.type === 'battery-aa' ? 2.6 : 0.35,
    z: p.z - o.x * sin + o.z * cos,
  };
}

export function boardLabel(x: number, z: number): string {
  const col = Math.max(1, Math.min(63, Math.round(x + 32)));
  const rowLetters = 'abcdefghij';
  const row = Math.max(0, Math.min(9, Math.round(z + 9)));
  return `columna ≈${col}, fila ${rowLetters[row]}`;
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
  for (const c of spec.components) {
    const p = placed[c.id];
    steps.push({
      id: `place-${c.id}`,
      kind: 'place',
      componentId: c.id,
      text: `Coloca ${c.id} · ${c.name}${c.value ? ` (${c.value})` : ''} en la zona ${p ? boardLabel(p.x, p.z) : ''}. Revisa la polaridad antes de empujar las patas.`,
    });
  }
  spec.connections.forEach((w, i) => {
    steps.push({
      id: `wire-${w.id}`,
      kind: 'wire',
      connectionId: w.id,
      text: `Cable ${i + 1}${w.color ? ` (${w.color})` : ''}: conecta ${endpointLabel(spec, w.from)} → ${endpointLabel(spec, w.to)}.`,
    });
  });
  return steps;
}
