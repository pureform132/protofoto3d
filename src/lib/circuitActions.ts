import type { CircuitComponent, CircuitConnection, CircuitSpec, ComponentType } from '../types';
import {
  COMPONENT_LABELS, COMPONENT_PREFIX, defaultComponent, formatOhms, formatVolts,
  normalizeType, parseEndpoint, parseOhms, parseVolts, terminalsFor,
} from './electric';

/**
 * Protocolo de edición del circuito por lenguaje natural.
 *
 * La IA (o el parser local) nunca entrega un circuito completo nuevo: entrega
 * acciones pequeñas y tipadas. Este módulo las valida contra el spec actual,
 * las aplica de forma atómica (si una falla, no se aplica nada) y devuelve un
 * resumen legible + el siguiente spec. El solver y el layout se recalculan
 * solos aguas abajo, así que los números que ve el estudiante siempre salen
 * del código físico, nunca del LLM.
 */

export type CircuitAction =
  | { op: 'add'; type: string; value?: string; connectTo?: string; terminal?: string; name?: string }
  | { op: 'remove'; target: string }
  | { op: 'setValue'; target: string; value: string }
  | { op: 'setType'; target: string; type: string }
  | { op: 'rename'; target: string; name: string }
  | { op: 'connect'; from: string; to: string; color?: string }
  | { op: 'disconnect'; from: string; to: string };

export interface AppliedActionResult {
  spec: CircuitSpec;
  applied: string[];      // qué cambió, en lenguaje del estudiante
  skipped: string[];      // qué no se pudo aplicar y por qué
  focusId: string | null; // componente a resaltar en el 3D
  focusConnId: string | null;
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const LED_COLORS: Record<string, string> = {
  rojo: 'Rojo', red: 'Rojo', verde: 'Verde', green: 'Verde', azul: 'Azul', blue: 'Azul',
  amarillo: 'Amarillo', yellow: 'Amarillo', blanco: 'Blanco', white: 'Blanco',
  naranja: 'Naranja', orange: 'Naranja', morado: 'Morado', purple: 'Morado', violeta: 'Violeta',
};

const LED_VF: Record<string, number> = {
  Rojo: 2, Verde: 2.2, Amarillo: 2.1, Azul: 3.2, Blanco: 3.2, Naranja: 2.1, Morado: 3.1, Violeta: 3.1,
};

function valuePatchFor(comp: CircuitComponent, value: string): Partial<CircuitComponent> | null {
  const v = value.trim();
  if (!v) return null;
  const volts = parseVolts(v);
  const ohms = parseOhms(v);
  switch (comp.type) {
    case 'resistor':
    case 'potentiometer': {
      if (ohms === undefined) return null;
      return { value: formatOhms(ohms), ohms, volts: undefined };
    }
    case 'led': {
      const color = LED_COLORS[v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')];
      if (/^\d/.test(v)) {
        if (volts === undefined || volts <= 0 || volts > 6) return null;
        return { value: `LED ${volts}V`, vf: volts };
      }
      if (color) return { value: color, vf: LED_VF[color] ?? 2 };
      if (volts !== undefined && /v$/i.test(v.replace(/\s+/g, ''))) {
        return { value: `LED ${volts}V`, vf: volts };
      }
      // Cualquier otro texto (ej. "led verde brillante") se guarda como valor
      // y derivamos el Vf del color mencionado si aparece.
      let vf = comp.vf;
      for (const [word, c] of Object.entries(LED_COLORS)) {
        if (v.toLowerCase().includes(word)) { vf = LED_VF[c] ?? 2; break; }
      }
      return { value: v, vf };
    }
    case 'battery-9v':
    case 'battery-aa':
    case 'arduino-uno':
    case 'arduino-nano': {
      if (volts === undefined) return null;
      return { value: formatVolts(volts), volts, ohms: undefined };
    }
    case 'buzzer':
    case 'dc-motor':
    case 'relay':
    case 'capacitor-electrolytic':
    case 'capacitor-ceramic': {
      // No inventar: si trae número, se guarda; ohms/volts se derivan si se leen.
      const patch: Partial<CircuitComponent> = { value: v };
      if (ohms !== undefined && /[kKmM]?[Ωω]/.test(v)) patch.ohms = ohms;
      if (volts !== undefined && /\d\s*v/i.test(v)) patch.volts = volts;
      return patch;
    }
    default:
      return { value: v };
  }
}

function nextWireId(connections: CircuitConnection[]): string {
  const used = new Set(connections.map((w) => w.id));
  let i = connections.length + 1;
  while (used.has(`W${i}`)) i++;
  return `W${i}`;
}

export function nextIdFor(type: ComponentType, existing: CircuitComponent[]): string {
  const prefix = COMPONENT_PREFIX[type];
  let i = 1;
  while (existing.some((c) => c.id === `${prefix}${i}`)) i++;
  return `${prefix}${i}`;
}

function normalizeEndpoint(
  raw: string,
  spec: CircuitSpec,
  role: 'first' | 'second' = 'first',
): { endpoint: string; compId: string } | null {
  const s = String(raw || '').trim().replace(/\s+/g, '');
  if (!s) return null;
  const byId = new Map(spec.components.map((c) => [c.id, c]));
  const byIdLower = new Map(spec.components.map((c) => [c.id.toLowerCase(), c]));

  const make = (comp: CircuitComponent, termRaw?: string): { endpoint: string; compId: string } => {
    const terms = terminalsFor(comp.type);
    let term = '';
    if (termRaw) {
      const tl = termRaw.toLowerCase();
      term = terms.find((t) => t.toLowerCase() === tl) ?? '';
      if (!term) {
        if (['pos', '+', 'positivo', 'plus', 'vcc', '5v', 'anodo', 'ánodo'].includes(tl)) term = terms[0];
        else if (['neg', '-', 'negativo', 'minus', 'gnd', 'tierra', 'catodo', 'cátodo'].includes(tl)) term = terms[1] ?? terms[0];
        else if (role === 'second' && terms.length > 1) term = terms[terms.length - 1];
        else term = terms[0];
      }
    } else {
      term = role === 'second' && terms.length > 1 ? terms[terms.length - 1] : terms[0];
    }
    return { endpoint: `${comp.id}.${term}`, compId: comp.id };
  };

  if (!s.includes('.')) {
    const direct = byId.get(s) ?? byIdLower.get(s.toLowerCase());
    if (direct) return make(direct);
    const up = s.toUpperCase();
    if (up === 'GND' || up === 'TIERRA') {
      const g = spec.components.find((c) => terminalsFor(c.type).includes('GND'));
      if (g) return make(g, 'GND');
    }
    if (['VCC', '5V', '+', 'POS'].includes(up)) {
      const src = spec.components.find((c) => ['battery-9v', 'battery-aa', 'arduino-uno', 'arduino-nano'].includes(c.type));
      if (src) return make(src);
    }
    return null;
  }

  const { compId, terminal } = parseEndpoint(s);
  const comp = byId.get(compId) ?? byIdLower.get(compId.toLowerCase());
  if (!comp) return null;
  return make(comp, terminal);
}

const describeComp = (c: CircuitComponent) =>
  `${c.id}${c.value ? ` (${c.value})` : ''}`;

export function applyCircuitActions(
  spec: CircuitSpec,
  input: unknown,
): AppliedActionResult | null {
  const rawActions: unknown[] = Array.isArray(input)
    ? input
    : Array.isArray((input as any)?.actions)
      ? ((input as any).actions as unknown[])
      : [];

  const OP_MAP: Record<string, CircuitAction['op']> = {
    add: 'add', remove: 'remove', setvalue: 'setValue', settype: 'setType',
    rename: 'rename', connect: 'connect', disconnect: 'disconnect',
  };
  const actions: CircuitAction[] = [];
  for (const a of rawActions) {
    if (!a || typeof a !== 'object') continue;
    const opRaw = String((a as any).op || '').trim().toLowerCase();
    const op = OP_MAP[opRaw];
    if (op) actions.push({ ...(a as object), op } as CircuitAction);
  }
  if (!actions.length) return null;

  const next: CircuitSpec = clone(spec);
  const applied: string[] = [];
  const skipped: string[] = [];
  let focusId: string | null = null;
  let focusConnId: string | null = null;

  const snapshot = clone(next);
  const rollback = () => {
    next.title = snapshot.title;
    next.components = snapshot.components;
    next.connections = snapshot.connections;
    next.unknowns = snapshot.unknowns;
    next.notes = snapshot.notes;
  };

  try {
    for (const action of actions) {
      const byId = new Map(next.components.map((c) => [c.id, c]));
      const byIdLower = new Map(next.components.map((c) => [c.id.toLowerCase(), c]));
      const findComp = (target: string): CircuitComponent | undefined =>
        byId.get(String(target || '').trim()) ?? byIdLower.get(String(target || '').trim().toLowerCase());

      switch (action.op) {
        case 'add': {
          const type = normalizeType(action.type);
          const comp = defaultComponent(type, next.components);
          const id = nextIdFor(type, next.components);
          const created: CircuitComponent = {
            ...comp,
            id,
            name: (action.name && String(action.name).trim()) || `${COMPONENT_LABELS[type]} ${id}`,
          };
          if (action.value && String(action.value).trim()) {
            const patch = valuePatchFor(created, String(action.value));
            if (patch) Object.assign(created, patch);
          }
          next.components.push(created);
          const desc = `Agregué ${describeComp(created)}`;
          applied.push(desc);
          focusId = created.id;
          if (action.connectTo) {
            const from = normalizeEndpoint(`${created.id}.${action.terminal || ''}`, next, 'first');
            const to = normalizeEndpoint(String(action.connectTo), next, 'second');
            if (from && to && from.endpoint !== to.endpoint) {
              if (!next.connections.some((w) => (w.from === from.endpoint && w.to === to.endpoint) || (w.from === to.endpoint && w.to === from.endpoint))) {
                const wid = nextWireId(next.connections);
                next.connections.push({ id: wid, from: from.endpoint, to: to.endpoint });
                applied.push(`y lo conecté ${created.id} → ${to.endpoint.replace(`${to.compId}.`, `${to.compId} · `)}`);
                focusConnId = wid;
              }
            } else {
              skipped.push(`No pude conectar ${created.id} automáticamente: revisa sus cables en “Confirma tu circuito”.`);
            }
          }
          break;
        }
        case 'remove': {
          const comp = findComp(action.target);
          if (!comp) { skipped.push(`No encontré ${action.target} para quitar.`); break; }
          next.components = next.components.filter((c) => c.id !== comp.id);
          next.connections = next.connections.filter(
            (w) => parseEndpoint(w.from).compId !== comp.id && parseEndpoint(w.to).compId !== comp.id,
          );
          applied.push(`Quité ${describeComp(comp)}`);
          focusId = null;
          focusConnId = null;
          break;
        }
        case 'setValue': {
          const comp = findComp(action.target);
          if (!comp) { skipped.push(`No encontré ${action.target} para cambiar.`); break; }
          const patch = valuePatchFor(comp, String(action.value || ''));
          if (!patch) {
            skipped.push(`No pude interpretar “${action.value}” como valor válido para ${comp.id}.`);
            break;
          }
          Object.assign(comp, patch);
          applied.push(`Cambié ${describeComp(comp)}`);
          focusId = comp.id;
          break;
        }
        case 'setType': {
          const comp = findComp(action.target);
          if (!comp) { skipped.push(`No encontré ${action.target} para convertir.`); break; }
          const type = normalizeType(action.type);
          if (type === comp.type) break;
          const def = defaultComponent(type, next.components.filter((c) => c.id !== comp.id));
          const old = describeComp(comp);
          comp.type = type;
          comp.value = def.value;
          comp.ohms = def.ohms;
          comp.volts = def.volts;
          comp.vf = def.vf;
          // Dejar solo conexiones cuyos terminales sigan existiendo en el nuevo tipo
          const valid = new Set(terminalsFor(type));
          next.connections = next.connections.filter((w) => {
            for (const ep of [w.from, w.to]) {
              const p = parseEndpoint(ep);
              if (p.compId === comp.id && !valid.has(p.terminal)) return false;
            }
            return true;
          });
          applied.push(`Convertí ${old} en ${COMPONENT_LABELS[type]} ${comp.id}`);
          focusId = comp.id;
          break;
        }
        case 'rename': {
          const comp = findComp(action.target);
          if (!comp) { skipped.push(`No encontré ${action.target} para renombrar.`); break; }
          const name = String(action.name || '').trim();
          if (!name) break;
          comp.name = name;
          applied.push(`Renombré ${comp.id} a “${name}”`);
          focusId = comp.id;
          break;
        }
        case 'connect': {
          const from = normalizeEndpoint(String(action.from || ''), next, 'first');
          const to = normalizeEndpoint(String(action.to || ''), next, 'second');
          if (!from || !to || from.endpoint === to.endpoint) {
            skipped.push(`No pude conectar ${action.from} con ${action.to}: revisa los IDs y pines.`);
            break;
          }
          if (next.connections.some((w) => (w.from === from.endpoint && w.to === to.endpoint) || (w.from === to.endpoint && w.to === from.endpoint))) {
            applied.push(`Ese cable ya existe: ${from.endpoint} ↔ ${to.endpoint}`);
            break;
          }
          const wid = nextWireId(next.connections);
          next.connections.push({
            id: wid, from: from.endpoint, to: to.endpoint,
            color: action.color ? String(action.color) : undefined,
          });
          applied.push(`Conecté ${from.endpoint} ↔ ${to.endpoint}`);
          focusConnId = wid;
          break;
        }
        case 'disconnect': {
          const from = normalizeEndpoint(String(action.from || ''), next, 'first');
          const to = normalizeEndpoint(String(action.to || ''), next, 'second');
          if (!from || !to) {
            skipped.push(`No pude desconectar ${action.from} con ${action.to}.`);
            break;
          }
          const before = next.connections.length;
          next.connections = next.connections.filter(
            (w) => !((w.from === from.endpoint && w.to === to.endpoint) || (w.from === to.endpoint && w.to === from.endpoint)),
          );
          if (next.connections.length === before) {
            skipped.push(`Ese cable no estaba conectado (${from.endpoint} ↔ ${to.endpoint}).`);
          } else {
            applied.push(`Desconecté ${from.endpoint} ↔ ${to.endpoint}`);
          }
          focusConnId = null;
          break;
        }
      }
    }
  } catch (err) {
    rollback();
    return null;
  }

  if (!applied.length) return null;
  // Seguridad: nunca dejar el circuito sin componentes por una acción ambigua.
  if (!next.components.length) {
    rollback();
    return null;
  }
  return { spec: next, applied, skipped, focusId, focusConnId };
}
