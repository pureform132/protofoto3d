import type { CircuitComponent, CircuitSpec } from '../types';
import { endpointLabel, friendlyTerminal, parseEndpoint, terminalsFor } from './electric';

/**
 * Layout exacto sobre la protoboard real:
 * - Rejilla de agujeros: columnas 1..31 (x = col-16), filas a–j + rieles (+/− arriba y abajo).
 * - Cada pata aterriza en un agujero entero y ÚNICO (sin compartir con otras patas).
 * - Los cuerpos no se solapan entre sí ni pisan patas ajenas (rectángulos de ocupación).
 * - Los jumpers entre redes distintas caen en huecos LIBRES de la misma red
 *   (misma fila a–e / f–j o mismo riel), nunca en el hueco de otra pata.
 * - Si dos terminales ya comparten red (misma fila/riel), no hace falta cable.
 */

export type RowId = 'T+' | 'T-' | 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j' | 'B-' | 'B+';

export interface LegHole {
  col: number;
  row: RowId;
  z: number;
}

export interface PlacedComponent {
  id: string;
  /** Origen del modelo en coordenadas mundo (puede ser fraccional para alinear patas). */
  x: number;
  z: number;
  rotY: number;
  /** Agujero exacto de cada terminal (por nombre de terminal). */
  legHoles: Record<string, LegHole>;
  /** Agujeros ocupados por patas extra del modelo que no son terminales eléctricas (ej. patas traseras). */
  extraHoles: LegHole[];
  /** Rectángulo del cuerpo en el plano de la protoboard (para no meter cables debajo). */
  rect?: { x1: number; x2: number; z1: number; z2: number };
}

export type Placement = Record<string, PlacedComponent>;

interface RowDef { id: RowId; z: number; group: string }

export const ROWS: RowDef[] = [
  { id: 'T+', z: -9, group: 'T+' },
  { id: 'T-', z: -8, group: 'T-' },
  { id: 'a', z: -6.5, group: 'E' },
  { id: 'b', z: -5.5, group: 'E' },
  { id: 'c', z: -4.5, group: 'E' },
  { id: 'd', z: -3.5, group: 'E' },
  { id: 'e', z: -2.5, group: 'E' },
  { id: 'f', z: 2.5, group: 'F' },
  { id: 'g', z: 3.5, group: 'F' },
  { id: 'h', z: 4.5, group: 'F' },
  { id: 'i', z: 5.5, group: 'F' },
  { id: 'j', z: 6.5, group: 'F' },
  { id: 'B-', z: 8, group: 'B-' },
  { id: 'B+', z: 9, group: 'B+' },
];

const rowById = (id: RowId): RowDef => ROWS.find((r) => r.id === id)!;
const nearestRow = (z: number): RowDef =>
  ROWS.reduce((best, r) => (Math.abs(r.z - z) < Math.abs(best.z - z) ? r : best), ROWS[0]);

export function netOfHole(col: number, row: RowId): string {
  const def = rowById(row);
  if (def.group === 'E' || def.group === 'F') return `C${col}:${def.group}`;
  return `R:${row}`;
}

export function holeLabel(col: number, row: RowId): string {
  switch (row) {
    case 'T+': return `columna ${col}, riel + de arriba`;
    case 'T-': return `columna ${col}, riel − de arriba`;
    case 'B-': return `columna ${col}, riel − de abajo`;
    case 'B+': return `columna ${col}, riel + de abajo`;
    default: return `columna ${col}, fila ${row}`;
  }
}

export function boardLabel(x: number, z: number): string {
  const col = Math.max(1, Math.min(31, Math.round(x + 16)));
  return holeLabel(col, nearestRow(z).id);
}

// ---------------------------------------------------------------------------
// Definiciones por tipo: patas (dx,dz enteros salvo origen) y cuerpo (rect)
// ---------------------------------------------------------------------------

interface LegDef { t: string; dx: number; dz: number }
interface CompDef {
  legs: LegDef[];
  extraLegs?: { dx: number; dz: number }[];
  half: { x: number; z: number };
  center?: { x: number; z: number };
  virtual?: boolean;
  prefRot?: number[];
}

const chipLegs: LegDef[] = [
  { t: '1', dx: -1, dz: -3 }, { t: '2', dx: -1, dz: -1 }, { t: '3', dx: -1, dz: 1 }, { t: '4', dx: -1, dz: 3 },
  { t: '5', dx: 1, dz: 3 }, { t: '6', dx: 1, dz: 1 }, { t: '7', dx: 1, dz: -1 }, { t: '8', dx: 1, dz: -3 },
];
const sevenSegLegs: LegDef[] = ['COM', 'A', 'B', 'C', 'D', 'E', 'F', 'G'].map((t, i) => ({ t, dx: -3.5 + i, dz: 2 }));

const DEFS: Record<string, CompDef> = {
  resistor: { legs: [{ t: 'A', dx: -3, dz: 0 }, { t: 'B', dx: 3, dz: 0 }], half: { x: 3.2, z: 0.6 } },
  led: { legs: [{ t: '+', dx: -0.5, dz: 0 }, { t: '-', dx: 0.5, dz: 0 }], half: { x: 0.9, z: 0.9 } },
  diode: { legs: [{ t: 'anode', dx: -2, dz: 0 }, { t: 'cathode', dx: 2, dz: 0 }], half: { x: 2.1, z: 0.6 } },
  'capacitor-electrolytic': { legs: [{ t: '+', dx: -0.5, dz: 0 }, { t: '-', dx: 0.5, dz: 0 }], half: { x: 1, z: 1 } },
  'capacitor-ceramic': { legs: [{ t: 'A', dx: -1, dz: 0 }, { t: 'B', dx: 1, dz: 0 }], half: { x: 1.1, z: 0.7 } },
  'battery-9v': { legs: [], half: { x: 1.3, z: 0.9 }, virtual: true },
  'battery-aa': { legs: [], half: { x: 0.9, z: 0.9 }, virtual: true },
  pushbutton: {
    legs: [{ t: 'A', dx: -1, dz: 1 }, { t: 'B', dx: 1, dz: 1 }],
    extraLegs: [{ dx: -1, dz: -1 }, { dx: 1, dz: -1 }],
    half: { x: 1.4, z: 1.4 },
  },
  potentiometer: {
    legs: [{ t: '1', dx: -1, dz: 1.35 }, { t: '2', dx: 0, dz: 1.35 }, { t: '3', dx: 1, dz: 1.35 }],
    half: { x: 1.6, z: 1.6 },
  },
  'slide-switch': {
    legs: [{ t: 'A', dx: -1, dz: 0.5 }, { t: 'B', dx: 1, dz: 0.5 }],
    extraLegs: [{ dx: 0, dz: 0.5 }],
    half: { x: 1.7, z: 1 },
  },
  'arduino-uno': {
    // Dos filas como el Uno real (y como el GLB): power a la derecha, digital a la izquierda.
    legs: [
      { t: '5V', dx: 3, dz: -1 }, { t: 'GND', dx: 3, dz: -2 },
      { t: 'D2', dx: -3, dz: -3 }, { t: 'D13', dx: -3, dz: 0 },
    ],
    half: { x: 3.2, z: 4.6 },
    prefRot: [90],
  },
  // Nano: placa angosta y pequeña, 24 pines numerados (12 por lado, pitch 1).
  'arduino-nano': {
    legs: [
      { t: '5V', dx: 3, dz: -4 }, { t: 'GND', dx: 3, dz: -3 }, { t: 'VIN', dx: 3, dz: -2 },
      { t: '3V3', dx: 3, dz: -1 }, { t: 'A0', dx: 3, dz: 0 }, { t: 'A1', dx: 3, dz: 1 },
      { t: 'A2', dx: 3, dz: 2 }, { t: 'A3', dx: 3, dz: 3 }, { t: 'A4', dx: 3, dz: 4 },
      { t: 'A5', dx: 3, dz: 5 }, { t: 'A6', dx: 3, dz: 6 }, { t: 'A7', dx: 3, dz: 7 },
      { t: 'D2', dx: -3, dz: -4 }, { t: 'D3', dx: -3, dz: -3 }, { t: 'D4', dx: -3, dz: -2 },
      { t: 'D5', dx: -3, dz: -1 }, { t: 'D6', dx: -3, dz: 0 }, { t: 'D7', dx: -3, dz: 1 },
      { t: 'D8', dx: -3, dz: 2 }, { t: 'D9', dx: -3, dz: 3 }, { t: 'D10', dx: -3, dz: 4 },
      { t: 'D11', dx: -3, dz: 5 }, { t: 'D12', dx: -3, dz: 6 }, { t: 'D13', dx: -3, dz: 7 },
    ],
    half: { x: 3.4, z: 6.2 },
    center: { x: 0, z: 1.5 },
    prefRot: [90],
  },
  'chip-dip': { legs: chipLegs, half: { x: 1.3, z: 3.7 }, prefRot: [90] },
  transistor: {
    legs: [{ t: 'C', dx: -1, dz: 1.2 }, { t: 'B', dx: 0, dz: 1.2 }, { t: 'E', dx: 1, dz: 1.2 }],
    half: { x: 1.1, z: 1.3 },
  },
  relay: {
    legs: [
      { t: 'VCC', dx: -2, dz: 2.2 }, { t: 'GND', dx: 0, dz: 2.2 }, { t: 'IN', dx: 2, dz: 2.2 },
      { t: 'COM', dx: -2, dz: -1.8 }, { t: 'NO', dx: 0, dz: -1.8 }, { t: 'NC', dx: 2, dz: -1.8 },
    ],
    half: { x: 2.9, z: 2.7 },
  },
  buzzer: { legs: [{ t: '+', dx: -1, dz: 1.4 }, { t: '-', dx: 1, dz: 1.4 }], half: { x: 2, z: 1.8 } },
  'dc-motor': { legs: [{ t: '+', dx: -1, dz: 1.4 }, { t: '-', dx: 1, dz: 1.4 }], half: { x: 3.6, z: 1.7 } },
  servo: {
    legs: [{ t: 'VCC', dx: -1, dz: 2.4 }, { t: 'GND', dx: 0, dz: 2.4 }, { t: 'SIG', dx: 1, dz: 2.4 }],
    half: { x: 2.3, z: 2.4 },
  },
  ultrasonic: {
    legs: [
      { t: 'VCC', dx: -3, dz: 2.6 }, { t: 'TRIG', dx: -1, dz: 2.6 },
      { t: 'ECHO', dx: 1, dz: 2.6 }, { t: 'GND', dx: 3, dz: 2.6 },
    ],
    half: { x: 3.9, z: 1.7 },
    center: { x: 0, z: 0.8 },
  },
  lcd1602: {
    legs: [
      { t: 'VCC', dx: -3, dz: 2.6 }, { t: 'GND', dx: -1, dz: 2.6 },
      { t: 'SDA', dx: 1, dz: 2.6 }, { t: 'SCL', dx: 3, dz: 2.6 },
    ],
    half: { x: 6.3, z: 2.9 },
    center: { x: 0, z: 0.8 },
  },
  'seven-segment': { legs: sevenSegLegs, half: { x: 4.4, z: 1.9 } },
  ldr: { legs: [{ t: 'A', dx: -1, dz: 0 }, { t: 'B', dx: 1, dz: 0 }], half: { x: 1.1, z: 1.1 } },
  'rgb-led': {
    legs: [
      { t: 'R', dx: -1.5, dz: 0 }, { t: 'COM', dx: -0.5, dz: 0 },
      { t: 'G', dx: 0.5, dz: 0 }, { t: 'B', dx: 1.5, dz: 0 },
    ],
    half: { x: 1.6, z: 1.1 },
  },
  'mosfet-module': {
    legs: [
      { t: 'VIN', dx: -3, dz: 2 }, { t: 'GND', dx: -1, dz: 2 }, { t: 'PWM', dx: 1, dz: 2 },
      { t: 'OUT+', dx: -2, dz: -2 }, { t: 'OUT-', dx: 0, dz: -2 },
    ],
    half: { x: 3.2, z: 2.6 },
  },
  'piezo-disc': {
    legs: [{ t: '+', dx: -2, dz: 0 }, { t: '-', dx: 2, dz: 0 }],
    half: { x: 2.7, z: 2.7 },
  },
  ds18b20: {
    legs: [
      { t: 'VCC', dx: -1, dz: 1.5 }, { t: 'GND', dx: 0, dz: 1.5 }, { t: 'DATA', dx: 1, dz: 1.5 },
    ],
    half: { x: 1.6, z: 1.2 },
  },
  protoboard: { legs: [], half: { x: 16, z: 9 }, virtual: true },
  generic: { legs: [{ t: 'A', dx: -1, dz: 0 }, { t: 'B', dx: 1, dz: 0 }], half: { x: 1.6, z: 1.2 } },
};

const defFor = (type: string): CompDef => DEFS[type] ?? DEFS.generic;

/** Offsets (dx,dz) de todas las patas físicas de un tipo; el modelo 3D debe coincidir exacto. */
export function legOffsetsFor(type: string): { t?: string; dx: number; dz: number }[] {
  const def = defFor(type);
  return [
    ...def.legs.map((l) => ({ t: l.t, dx: l.dx, dz: l.dz })),
    ...(def.extraLegs ?? []).map((l) => ({ dx: l.dx, dz: l.dz })),
  ];
}

const rotOff = (dx: number, dz: number, rot: number): [number, number] =>
  rot === 90 ? [dz, -dx] : [dx, dz];

const rotPoint = (x: number, z: number, rot: number): [number, number] => rotOff(x, z, rot);

// ---------------------------------------------------------------------------
// Orden BFS por topología
// ---------------------------------------------------------------------------

const SOURCE_TYPES = new Set(['arduino-uno', 'arduino-nano', 'battery-9v', 'battery-aa']);
const PRIORITY: Record<string, number> = {
  'arduino-uno': 0, 'arduino-nano': 0, 'battery-9v': 0, 'battery-aa': 0,
  'chip-dip': 1, transistor: 1, relay: 1,
  pushbutton: 2, 'slide-switch': 2, potentiometer: 2,
  resistor: 3, diode: 3, 'capacitor-electrolytic': 3, 'capacitor-ceramic': 3, buzzer: 3,
  'seven-segment': 4, lcd1602: 4, ultrasonic: 4, servo: 4, 'dc-motor': 4, led: 4,
  'rgb-led': 4, ldr: 4, 'piezo-disc': 4, ds18b20: 4, 'mosfet-module': 3, protoboard: 6, generic: 5,
};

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

// ---------------------------------------------------------------------------
// Asignador de agujeros sin colisiones
// ---------------------------------------------------------------------------

interface Rect { x1: number; x2: number; z1: number; z2: number }
const rectsOverlap = (a: Rect, b: Rect, m: number) =>
  a.x1 - m < b.x2 && a.x2 + m > b.x1 && a.z1 - m < b.z2 && a.z2 + m > b.z1;
const pointInRect = (x: number, z: number, r: Rect, m: number) =>
  x > r.x1 - m && x < r.x2 + m && z > r.z1 - m && z < r.z2 + m;

interface Candidate {
  score: number;
  originX: number;
  originZ: number;
  rot: number;
  legHoles: Record<string, LegHole>;
  extraHoles: LegHole[];
  rect: Rect;
  legPoints: { x: number; z: number }[];
}

export function layoutCircuit(spec: CircuitSpec): Placement {
  const placed: Placement = {};
  const occupied = new Set<string>();
  const rects: Rect[] = [];
  const legPoints: { x: number; z: number }[] = [];
  const adj = buildAdjacency(spec);
  const order = bfsOrder(spec, adj);
  const byId = new Map(spec.components.map((c) => [c.id, c]));

  const tryPlace = (comp: CircuitComponent, margin: number, ignoreRects: boolean): Candidate | null => {
    const def = defFor(comp.type);
    const neighbors = (adj.get(comp.id) ?? []).map((n) => placed[n]).filter(Boolean) as PlacedComponent[];
    const anchor = neighbors.length
      ? {
          x: neighbors.reduce((s, p) => s + p.x, 0) / neighbors.length,
          z: neighbors.reduce((s, p) => s + p.z, 0) / neighbors.length,
        }
      : SOURCE_TYPES.has(comp.type)
        ? { x: -12, z: -4.5 }
        : { x: 0, z: 0 };
    // Ancla de cadena para fuentes virtuales (baterías): sin patas, no deben arrastrar al resto al riel
    const chainAnchor = def.virtual ? { x: -12, z: -4.5 } : null;
    const rots = def.prefRot ? [...def.prefRot, ...(def.prefRot[0] === 90 ? [0] : [90])] : [0, 90];
    let best: Candidate | null = null;

    for (const rot of rots) {
      const rotPenalty = rots.indexOf(rot) * 4;
      for (let col = 1; col <= 31; col++) {
        for (const row of ROWS) {
          let originX: number, originZ: number;
          if (def.legs.length) {
            const [odx, odz] = rotOff(def.legs[0].dx, def.legs[0].dz, rot);
            originX = col - 16 - odx;
            originZ = row.z - odz;
          } else {
            originX = col - 16;
            originZ = row.z;
          }

          // Patas → agujeros enteros únicos
          const legHoles: Record<string, LegHole> = {};
          const extraHoles: LegHole[] = [];
          const points: { x: number; z: number }[] = [];
          let valid = true;
          const allLegs: { t?: string; dx: number; dz: number }[] = [
            ...def.legs.map((l) => ({ t: l.t, dx: l.dx, dz: l.dz })),
            ...(def.extraLegs ?? []).map((l) => ({ dx: l.dx, dz: l.dz })),
          ];
          for (const leg of allLegs) {
            const [odx, odz] = rotOff(leg.dx, leg.dz, rot);
            const wx = originX + odx;
            const wz = originZ + odz;
            const c2 = Math.round(wx + 16);
            if (c2 < 1 || c2 > 31) { valid = false; break; }
            const r2 = nearestRow(wz);
            if (Math.abs(r2.z - wz) > 0.22) { valid = false; break; }
            const key = `${c2}:${r2.id}`;
            if (occupied.has(key)) { valid = false; break; }
            const hole: LegHole = { col: c2, row: r2.id, z: r2.z };
            if (leg.t) legHoles[leg.t] = hole;
            else extraHoles.push(hole);
            points.push({ x: wx, z: wz });
            // huespedes temporales para detectar duplicados dentro del propio candidato
            occupied.add(key);
          }
          if (!valid) {
            for (const p of points) {
              const rr = nearestRow(p.z);
              occupied.delete(`${Math.round(p.x + 16)}:${rr.id}`);
            }
            continue;
          }

          // Rectángulo del cuerpo (sin solapes ni patas ajenas debajo)
          const [cxo, czo] = rotPoint(def.center?.x ?? 0, def.center?.z ?? 0, rot);
          const halfX = rot === 90 ? def.half.z : def.half.x;
          const halfZ = rot === 90 ? def.half.x : def.half.z;
          const rect: Rect = {
            x1: originX + cxo - halfX, x2: originX + cxo + halfX,
            z1: originZ + czo - halfZ, z2: originZ + czo + halfZ,
          };
          let rectOk = rect.x1 >= -17 && rect.x2 <= 17 && rect.z1 >= -10 && rect.z2 <= 10;
          if (rectOk && !ignoreRects) {
            rectOk =
              !rects.some((r) => rectsOverlap(rect, r, margin)) &&
              !legPoints.some((p) => pointInRect(p.x, p.z, rect, margin)) &&
              !points.some((p) => rects.some((r) => pointInRect(p.x, p.z, r, margin)));
          }
          if (!rectOk) {
            for (const p of points) {
              const rr = nearestRow(p.z);
              occupied.delete(`${Math.round(p.x + 16)}:${rr.id}`);
            }
            continue;
          }

          const chainRef =
            def.virtual && !neighbors.length
              ? chainAnchor
              : neighbors.length
                ? (() => {
                    // Para la primera pieza de una cadena tras una fuente virtual, empuja el ancla 6 columnas a la derecha
                    const src = neighbors.find((n) => defFor(byId.get(n.id)?.type ?? '').virtual);
                    return src ? { x: src.x + 8, z: -4.5 } : anchor;
                  })()
                : anchor;
          const rowDef = def.legs.length
            ? nearestRow(originZ + rotOff(def.legs[0].dx, def.legs[0].dz, rot)[1])
            : nearestRow(originZ);
          const railPenalty = rowDef.group.startsWith('R:') || rowDef.id.startsWith('T') || rowDef.id.startsWith('B') ? 60 : 0;
          const dist2 = (originX - chainRef!.x) ** 2 + (originZ - chainRef!.z) ** 2;
          const score = dist2 + railPenalty + rotPenalty + Math.abs(originX) * 0.001;
          if (!best || score < best.score) {
            best = { score, originX, originZ, rot, legHoles, extraHoles, rect, legPoints: points };
          }
          // liberar para seguir buscando (se reserva al aplicar)
          for (const p of points) {
            const rr = nearestRow(p.z);
            occupied.delete(`${Math.round(p.x + 16)}:${rr.id}`);
          }
        }
      }
    }
    return best;
  };

  for (const id of order) {
    const comp = byId.get(id);
    if (!comp) continue;
    const best =
      tryPlace(comp, 0.35, false) ??
      tryPlace(comp, 0.05, false) ??
      tryPlace(comp, 0, true);
    if (!best) {
      placed[id] = { id, x: 0, z: 0, rotY: 0, legHoles: {}, extraHoles: [] };
      continue;
    }
    placed[id] = {
      id,
      x: best.originX,
      z: best.originZ,
      rotY: (best.rot * Math.PI) / 180,
      legHoles: best.legHoles,
      extraHoles: best.extraHoles,
      rect: best.rect,
    };
    for (const h of [...Object.values(best.legHoles), ...best.extraHoles]) occupied.add(`${h.col}:${h.row}`);
    rects.push(best.rect);
    legPoints.push(...best.legPoints);
  }
  return placed;
}

// ---------------------------------------------------------------------------
// Posición mundo de un terminal: agujero exacto si es pata; ancla si es batería
// ---------------------------------------------------------------------------

function localOffset(type: string, terminal: string): { x: number; z: number } {
  // Baterías: sin patas en agujeros; anclas en sus terminales reales del modelo
  if (type === 'battery-9v') return terminal === 'pos' ? { x: 0.6, z: 0 } : { x: -0.6, z: 0 };
  if (type === 'battery-aa') return terminal === 'pos' ? { x: 0, z: 0 } : { x: 0.55, z: 0 };
  const def = defFor(type);
  const leg = def.legs.find((l) => l.t === terminal);
  if (leg) return { x: leg.dx, z: leg.dz };
  const terms = terminalsFor(type as never);
  const idx = Math.max(0, terms.indexOf(terminal));
  const anyLeg = def.legs[Math.min(idx, def.legs.length - 1)];
  return anyLeg ? { x: anyLeg.dx, z: anyLeg.dz } : { x: idx === 0 ? -0.6 : 0.6, z: 0 };
}

export function terminalWorld(spec: CircuitSpec, placed: Placement, ep: string): { x: number; y: number; z: number } | null {
  const { compId, terminal } = parseEndpoint(ep);
  const p = placed[compId];
  const comp = spec.components.find((c) => c.id === compId);
  if (!p || !comp) return null;
  const hole = p.legHoles?.[terminal];
  if (hole) return { x: hole.col - 16, y: 0.25, z: hole.z };
  const o = localOffset(comp.type, terminal);
  const rot = Math.round((p.rotY / (Math.PI / 2)) % 4) * 90;
  const [odx, odz] = rotOff(o.x, o.z, rot);
  const y =
    comp.type === 'battery-9v' ? 4.45
    : comp.type === 'battery-aa' ? (terminal === 'pos' ? 3.85 : 0.8)
    : 0.35;
  return { x: p.x + odx, y, z: p.z + odz };
}

// ---------------------------------------------------------------------------
// Jumpers: huecos libres de la misma red; conexión interna si ya comparten red
// ---------------------------------------------------------------------------

export interface JumperEnd {
  x: number; y: number; z: number;
  hole: LegHole | null;
  label: string;
}

export interface JumperInfo {
  id: string;
  from: JumperEnd;
  to: JumperEnd;
  internal: boolean;
}

function freeHoleNear(net: string, ref: LegHole, occupied: Set<string>, rects: Rect[]): LegHole | null {
  const candidates: LegHole[] = [];
  for (let col = 1; col <= 31; col++) {
    for (const row of ROWS) {
      if (netOfHole(col, row.id) === net) candidates.push({ col, row: row.id, z: row.z });
    }
  }
  candidates.sort(
    (a, b) =>
      Math.abs(a.col - ref.col) * 2 + Math.abs(a.z - ref.z) - (Math.abs(b.col - ref.col) * 2 + Math.abs(b.z - ref.z)),
  );
  const found =
    candidates.find(
      (h) =>
        !occupied.has(`${h.col}:${h.row}`) &&
        !rects.some((r) => pointInRect(h.col - 16, h.z, r, 0.05)),
    ) ?? null;
  if (found) occupied.add(`${found.col}:${found.row}`);
  return found;
}

export function computeJumpers(spec: CircuitSpec, placed: Placement): Map<string, JumperInfo> {
  const occupied = new Set<string>();
  for (const p of Object.values(placed)) {
    for (const h of [...Object.values(p.legHoles ?? {}), ...(p.extraHoles ?? [])]) {
      occupied.add(`${h.col}:${h.row}`);
    }
  }
  const out = new Map<string, JumperInfo>();
  const rects = Object.values(placed)
    .map((p) => p.rect)
    .filter((r): r is Rect => Boolean(r));

  const holeEnd = (h: LegHole): JumperEnd => ({
    x: h.col - 16, y: 0.1, z: h.z, hole: h, label: holeLabel(h.col, h.row),
  });
  // Red llena: el cable se conecta directo a la pata, nunca a un agujero ajeno.
  const legEnd = (h: LegHole, ep: string): JumperEnd => ({
    ...holeEnd(h), hole: null, label: `pata de ${endpointLabel(spec, ep)}`,
  });
  // En Arduino el cable entra DIRECTO al pin numerado (no al hueco vecino de la misma fila).
  const isArduinoPin = (compId: string) => {
    const t = spec.components.find((c) => c.id === compId)?.type;
    return t === 'arduino-uno' || t === 'arduino-nano';
  };
  const anchorEnd = (ep: string): JumperEnd => {
    const w = terminalWorld(spec, placed, ep);
    return {
      x: w?.x ?? 0, y: w?.y ?? 0.35, z: w?.z ?? 0, hole: null,
      label: endpointLabel(spec, ep),
    };
  };

  for (const conn of spec.connections) {
    const a = parseEndpoint(conn.from);
    const b = parseEndpoint(conn.to);
    const holeA = placed[a.compId]?.legHoles?.[a.terminal] ?? null;
    const holeB = placed[b.compId]?.legHoles?.[b.terminal] ?? null;
    const netA = holeA ? netOfHole(holeA.col, holeA.row) : null;
    const netB = holeB ? netOfHole(holeB.col, holeB.row) : null;

    if (holeA && holeB && netA === netB) {
      out.set(conn.id, { id: conn.id, from: holeEnd(holeA), to: holeEnd(holeB), internal: true });
      continue;
    }
    const from = holeA
      ? isArduinoPin(a.compId)
        ? legEnd(holeA, conn.from)
        : (() => { const f = freeHoleNear(netA!, holeA, occupied, rects); return f ? holeEnd(f) : legEnd(holeA, conn.from); })()
      : anchorEnd(conn.from);
    const to = holeB
      ? isArduinoPin(b.compId)
        ? legEnd(holeB, conn.to)
        : (() => { const f = freeHoleNear(netB!, holeB, occupied, rects); return f ? holeEnd(f) : legEnd(holeB, conn.to); })()
      : anchorEnd(conn.to);
    out.set(conn.id, { id: conn.id, from, to, internal: false });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pasos de armado con agujeros exactos por pata
// ---------------------------------------------------------------------------

export interface AssemblyStep {
  id: string;
  kind: 'place' | 'wire';
  text: string;
  componentId?: string;
  connectionId?: string;
}

function holeLabelFor(col: number, row: RowId, lang: 'es' | 'en'): string {
  if (lang === 'es') return holeLabel(col, row);
  switch (row) {
    case 'T+': return `column ${col}, top + rail`;
    case 'T-': return `column ${col}, top − rail`;
    case 'B-': return `column ${col}, bottom − rail`;
    case 'B+': return `column ${col}, bottom + rail`;
    default: return `column ${col}, row ${row}`;
  }
}

function friendlyTerminalEn(t: string): string {
  const map: Record<string, string> = {
    '+': 'anode (+)', '-': 'cathode (−)', pos: 'positive (+)', neg: 'negative (−)',
    anode: 'anode', cathode: 'cathode', GND: 'ground (GND)', '5V': '5V', VCC: 'power (VCC)',
    SIG: 'signal', IN: 'input (IN)', TRIG: 'TRIG', ECHO: 'ECHO', SDA: 'SDA', SCL: 'SCL',
    COM: 'common (COM)', C: 'collector (C)', B: 'base (B)', E: 'emitter (E)',
  };
  return map[t] ?? `pin ${t}`;
}

/** Traduce las etiquetas de agujero/pata (generadas en español) para los pasos en inglés. */
function labelEn(s: string): string {
  return s
    .replace('riel + de arriba', 'top + rail')
    .replace('riel − de arriba', 'top − rail')
    .replace('riel − de abajo', 'bottom − rail')
    .replace('riel + de abajo', 'bottom + rail')
    .replace(/columna (\d+), fila ([a-j])/, 'column $1, row $2')
    .replace('pata de ', 'pin of ')
    .replace('tierra (GND)', 'ground (GND)')
    .replace('alimentación (VCC)', 'power (VCC)')
    .replace('ánodo (+)', 'anode (+)')
    .replace('cátodo (−)', 'cathode (−)')
    .replace('positivo (+)', 'positive (+)')
    .replace('negativo (−)', 'negative (−)')
    .replace('señal', 'signal')
    .replace('entrada IN', 'input (IN)')
    .replace('colector (C)', 'collector (C)')
    .replace('emisor (E)', 'emitter (E)')
    .replace('común (COM)', 'common (COM)');
}

export function makeSteps(spec: CircuitSpec, placed: Placement, lang: 'es' | 'en' = 'es'): AssemblyStep[] {
  const en = lang === 'en';
  const steps: AssemblyStep[] = [];
  const byId = new Map(spec.components.map((c) => [c.id, c]));
  const order = bfsOrder(spec, buildAdjacency(spec));
  const orderedIds = [...order, ...spec.components.map((c) => c.id).filter((id) => !order.includes(id))];
  const jumpers = computeJumpers(spec, placed);

  for (const id of orderedIds) {
    const c = byId.get(id);
    if (!c) continue;
    const p = placed[c.id];
    const legs = terminalsFor(c.type)
      .filter((t) => p?.legHoles?.[t])
      .map((t) => `${en ? friendlyTerminalEn(t) : friendlyTerminal(t)} → ${holeLabelFor(p.legHoles[t].col, p.legHoles[t].row, lang)}`);
    steps.push({
      id: `place-${c.id}`,
      kind: 'place',
      componentId: c.id,
      text: legs.length
        ? en
          ? `Push the legs of ${c.id}${c.value ? ` (${c.value})` : ''}: ${legs.join(' · ')}.`
          : `Empuja las patitas de ${c.id}${c.value ? ` (${c.value})` : ''}: ${legs.join(' · ')}.`
        : en
          ? `Leave ${c.id}${c.value ? ` (${c.value})` : ''} resting in its zone; its wires come out of the top terminals (+/−).`
          : `Deja ${c.id}${c.value ? ` (${c.value})` : ''} apoyado en su zona; sus cables salen de los terminales de arriba (+/−).`,
    });
  }

  for (const w of spec.connections) {
    const j = jumpers.get(w.id);
    if (!j) continue;
    const color = w.color ? ` (${w.color})` : '';
    steps.push({
      id: `wire-${w.id}`,
      kind: 'wire',
      connectionId: w.id,
      text: j.internal
        ? en
          ? `No wire needed: ${endpointLabel(spec, w.from)} (${labelEn(j.from.label)}) and ${endpointLabel(spec, w.to)} (${labelEn(j.to.label)}) already connect inside the breadboard.`
          : `Sin cable: ${endpointLabel(spec, w.from)} (${j.from.label}) y ${endpointLabel(spec, w.to)} (${j.to.label}) ya se conectan dentro de la protoboard.`
        : en
          ? `Wire${color}: plug one end into ${j.from.hole ? `${labelEn(j.from.label)} (free hole next to ${endpointLabel(spec, w.from)})` : labelEn(j.from.label)} and the other into ${j.to.hole ? `${labelEn(j.to.label)} (free hole next to ${endpointLabel(spec, w.to)})` : labelEn(j.to.label)}.`
          : `Cable${color}: pincha un extremo en ${j.from.hole ? `${j.from.label} (hueco libre junto a ${endpointLabel(spec, w.from)})` : j.from.label} y el otro en ${j.to.hole ? `${j.to.label} (hueco libre junto a ${endpointLabel(spec, w.to)})` : j.to.label}.`,
    });
  }
  return steps;
}
