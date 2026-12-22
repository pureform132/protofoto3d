import type { CircuitComponent, CircuitSpec, ComponentResult, SolveResult } from '../types';
import { defaultVf, parseEndpoint, parseOhms, parseVolts, terminalsFor } from './electric';

/** Solver DC por análisis nodal modificado (MNA). La IA nunca calcula: este código sí. */

type Branch =
  | { compId: string; kind: 'R'; a: string; b: string; ohms: number }
  | { compId: string; kind: 'V'; a: string; b: string; volts: number; delivered: boolean };

class DSU {
  parent = new Map<string, string>();
  find(x: string): string {
    let p = this.parent.get(x);
    if (!p) { this.parent.set(x, x); return x; }
    if (p === x) return x;
    const r = this.find(p);
    this.parent.set(x, r);
    return r;
  }
  union(a: string, b: string) {
    const ra = this.find(a), rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

function branchFor(c: CircuitComponent): Branch | null {
  const ep = (t: string) => `${c.id}.${t}`;
  const val = (c.value || '').toLowerCase();
  switch (c.type) {
    case 'resistor':
      return { compId: c.id, kind: 'R', a: ep('A'), b: ep('B'), ohms: c.ohms ?? parseOhms(c.value) ?? 220 };
    case 'potentiometer':
      return { compId: c.id, kind: 'R', a: ep('1'), b: ep('2'), ohms: c.ohms ?? parseOhms(c.value) ?? 10000 };
    case 'pushbutton':
      if (/abierto|open|apagado|suelto/.test(val)) return null;
      return { compId: c.id, kind: 'R', a: ep('A'), b: ep('B'), ohms: 0.1 };
    case 'slide-switch':
      if (/abierto|open|apagado|off/.test(val)) return null;
      return { compId: c.id, kind: 'R', a: ep('A'), b: ep('B'), ohms: 0.1 };
    case 'led':
      return { compId: c.id, kind: 'V', a: ep('+'), b: ep('-'), volts: c.vf ?? defaultVf(c.value + ' ' + c.name), delivered: false };
    case 'diode':
      return { compId: c.id, kind: 'V', a: ep('anode'), b: ep('cathode'), volts: c.vf ?? 0.7, delivered: false };
    case 'battery-9v':
      return { compId: c.id, kind: 'V', a: ep('pos'), b: ep('neg'), volts: c.volts ?? parseVolts(c.value) ?? 9, delivered: true };
    case 'battery-aa':
      return { compId: c.id, kind: 'V', a: ep('pos'), b: ep('neg'), volts: c.volts ?? parseVolts(c.value) ?? 1.5, delivered: true };
    case 'arduino-uno':
    case 'arduino-nano':
      return { compId: c.id, kind: 'V', a: ep('5V'), b: ep('GND'), volts: c.volts ?? parseVolts(c.value) ?? 5, delivered: true };
    case 'buzzer':
      return { compId: c.id, kind: 'R', a: ep('+'), b: ep('-'), ohms: c.ohms ?? parseOhms(c.value) ?? 100 };
    case 'dc-motor':
      return { compId: c.id, kind: 'R', a: ep('+'), b: ep('-'), ohms: c.ohms ?? 50 };
    case 'relay':
      return { compId: c.id, kind: 'R', a: ep('VCC'), b: ep('GND'), ohms: c.ohms ?? 400 };
    case 'ldr':
      return { compId: c.id, kind: 'R', a: ep('A'), b: ep('B'), ohms: c.ohms ?? parseOhms(c.value) ?? 10000 };
    case 'rgb-led':
      return { compId: c.id, kind: 'V', a: ep('R'), b: ep('COM'), volts: c.vf ?? 2, delivered: false };
    case 'piezo-disc':
      return { compId: c.id, kind: 'R', a: ep('+'), b: ep('-'), ohms: c.ohms ?? 400 };
    case 'generic': {
      // Fuente mal clasificada como genérica: si trae voltios, trátala como fuente entre sus 2 primeros terminales
      const txt = `${c.name} ${c.value}`.toLowerCase();
      const v = c.volts ?? parseVolts(c.value);
      const terms = terminalsFor(c.type);
      if (v !== undefined && terms.length >= 2 && /volt|bater|usb|fuente|pila|\dv/.test(txt)) {
        return { compId: c.id, kind: 'V', a: ep(terms[0]), b: ep(terms[1]), volts: v, delivered: true };
      }
      return null;
    }
    default:
      return null; // capacitores (DC abierto), chips, sensores, displays: no calculables por Ohm simple
  }
}

function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-12) return null;
    [M[col], M[piv]] = [M[piv], M[col]];
    const div = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col];
      if (f === 0) continue;
      for (let j = col; j <= n; j++) M[r][j] -= f * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

export function solveCircuit(spec: CircuitSpec): SolveResult {
  const warnings: string[] = [];
  const dsu = new DSU();
  const allTerms: string[] = [];
  for (const c of spec.components) for (const t of terminalsFor(c.type)) {
    const ep = `${c.id}.${t}`;
    allTerms.push(ep);
    dsu.find(ep);
  }
  for (const w of spec.connections) {
    // unir aunque el terminal no esté catalogado (tolerancia a salidas de IA)
    dsu.union(w.from, w.to);
  }

  const branches: Branch[] = [];
  const branchByComp = new Map<string, Branch>();
  for (const c of spec.components) {
    const b = branchFor(c);
    if (b) { branches.push(b); branchByComp.set(c.id, b); }
  }

  const rootOf = (ep: string) => dsu.find(ep);
  // Nodo de referencia (0V): preferir GND, si no el negativo de una fuente.
  let groundRoot: string | null = null;
  const gndTerm = allTerms.find((t) => parseEndpoint(t).terminal === 'GND');
  if (gndTerm) groundRoot = rootOf(gndTerm);
  if (!groundRoot) {
    const src = branches.find((b) => b.kind === 'V' && b.delivered);
    if (src && src.kind === 'V') groundRoot = rootOf(src.b);
  }

  const results: Record<string, ComponentResult> = {};
  const base: SolveResult = {
    results, totalCurrent: null, totalPower: null, equivalentOhms: null,
    sourceVolts: null, warnings, nodeVoltages: {}, ok: false,
  };

  if (!branches.some((b) => b.kind === 'V' && b.delivered)) {
    warnings.push('No hay fuente de voltaje detectada (batería o Arduino). Agrega una fuente para calcular.');
    for (const c of spec.components) {
      results[c.id] = { id: c.id, voltage: 0, current: 0, power: 0, calculable: false, note: 'Sin fuente: no calculable' };
    }
    return base;
  }
  if (!groundRoot) {
    warnings.push('No se pudo fijar la tierra (GND). Revisa las conexiones a GND/negativo.');
    for (const c of spec.components) results[c.id] = { id: c.id, voltage: 0, current: 0, power: 0, calculable: false };
    return base;
  }

  const roots = new Set<string>();
  for (const t of allTerms) roots.add(rootOf(t));
  const nodeIndex = new Map<string, number>();
  for (const r of roots) if (r !== groundRoot) nodeIndex.set(r, nodeIndex.size);
  const nN = nodeIndex.size;
  const idx = (root: string) => (root === groundRoot ? -1 : nodeIndex.get(root) ?? -1);

  // MNA con reintento: un LED/diodo polarizado al revés bloquea (abierto) y se re-resuelve sin él
  const excluded = new Set<string>();
  let vBranches: Extract<Branch, { kind: 'V' }>[] = [];
  let x: number[] | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const active = branches.filter((b) => !excluded.has(b.compId));
    vBranches = active.filter((b): b is Extract<Branch, { kind: 'V' }> => b.kind === 'V');
    const n = nN + vBranches.length;
    const A: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
    const rhs = new Array(n).fill(0);

    // Conductancia diminuta a tierra para nodos flotantes (capacitores etc.)
    for (let i = 0; i < nN; i++) A[i][i] += 1e-9;

    for (const b of active) {
      if (b.kind !== 'R') continue;
      const ia = idx(rootOf(b.a)), ib = idx(rootOf(b.b));
      const g = 1 / Math.max(b.ohms, 1e-6);
      if (ia >= 0) A[ia][ia] += g;
      if (ib >= 0) A[ib][ib] += g;
      if (ia >= 0 && ib >= 0) { A[ia][ib] -= g; A[ib][ia] -= g; }
    }
    vBranches.forEach((b, k) => {
      const row = nN + k;
      const ia = idx(rootOf(b.a)), ib = idx(rootOf(b.b));
      if (ia >= 0) { A[ia][row] += 1; A[row][ia] += 1; }
      if (ib >= 0) { A[ib][row] -= 1; A[row][ib] -= 1; }
      rhs[row] = b.volts;
    });

    x = solveLinear(A, rhs);
    if (!x) break;
    const xc = x;
    const reversed = vBranches.filter((b, k) => !b.delivered && xc[nN + k] < -1e-7);
    if (!reversed.length) break;
    for (const b of reversed) {
      excluded.add(b.compId);
      warnings.push(`${b.compId} está al revés: bloquea la corriente y no encenderá así. Gira sus terminales (+/−) si es un LED o diodo.`);
    }
    x = null;
  }
  if (!x) {
    warnings.push('Circuito no resoluble: puede haber un corto entre fuentes, un LED sin resistencia en paralelo a una fuente, o conexiones contradictorias. Revisa los cables resaltados en la lista.');
    for (const c of spec.components) results[c.id] = { id: c.id, voltage: 0, current: 0, power: 0, calculable: false, note: 'No resoluble' };
    return base;
  }

  const nodeV = (ep: string): number => {
    const r = rootOf(ep);
    if (r === groundRoot) return 0;
    const i = nodeIndex.get(r);
    return i === undefined ? 0 : x[i];
  };
  for (const [r, i] of nodeIndex) base.nodeVoltages[r] = x[i];
  base.nodeVoltages[groundRoot] = 0;

  let totalPower = 0;
  let totalCurrent: number | null = null;
  let sourceVolts: number | null = null;

  const vsCurrent = new Map<string, number>();
  vBranches.forEach((b, k) => { vsCurrent.set(b.compId, x[nN + k]); });

  for (const c of spec.components) {
    const b = branchByComp.get(c.id);
    const terms = terminalsFor(c.type);
    const va = nodeV(`${c.id}.${terms[0]}`);
    const vb = nodeV(`${c.id}.${terms[terms.length - 1]}`);
    if (!b) {
      results[c.id] = {
        id: c.id, voltage: va - vb, current: 0, power: 0, calculable: false,
        note: c.type.startsWith('capacitor') ? 'Capacitor: en DC se comporta como circuito abierto' : 'Carga digital/activa: no calculable con Ohm simple',
      };
      continue;
    }
    if (b.kind === 'R') {
      const v = nodeV(b.a) - nodeV(b.b);
      const i = v / Math.max(b.ohms, 1e-6);
      const p = Math.abs(v * i);
      totalPower += p;
      const res: ComponentResult = { id: c.id, voltage: v, current: i, power: p, calculable: true };
      if ((c.type === 'resistor' || c.type === 'potentiometer') && p > 0.25) {
        res.note = `Disipa ${p.toFixed(2)} W: usa una resistencia de al menos ${p > 1 ? '1' : '½'} W`;
        warnings.push(`${c.id} disipa ${p.toFixed(2)} W. Una resistencia común de ¼ W se quema: sube el wattage o el valor óhmico.`);
      }
      results[c.id] = res;
    } else {
      const iBranch = vsCurrent.get(c.id) ?? 0; // corriente a->b por la rama
      if (b.delivered) {
        const delivered = -iBranch;
        if (totalCurrent === null) { totalCurrent = delivered; sourceVolts = b.volts; }
        results[c.id] = { id: c.id, voltage: b.volts, current: delivered, power: Math.abs(b.volts * delivered), calculable: true };
        if (Math.abs(delivered) > 5) warnings.push(`${c.id} entrega ${Math.abs(delivered).toFixed(1)} A: posible cortocircuito. Revisa cables.`);
      } else {
        const v = nodeV(b.a) - nodeV(b.b);
        const p = Math.abs(v * iBranch);
        totalPower += p;
        const res: ComponentResult = { id: c.id, voltage: v, current: iBranch, power: p, calculable: true };
        if (c.type === 'led' && iBranch > 0.03) {
          res.note = `Corriente de ${(iBranch * 1e3).toFixed(0)} mA alta para un LED común (máx. ~20–30 mA)`;
          warnings.push(`El LED ${c.id} recibe ${(iBranch * 1e3).toFixed(0)} mA. Ponle una resistencia en serie para protegerlo.`);
        }
        if (excluded.has(c.id)) res.note = 'Al revés: bloquea la corriente (no encenderá)';
        else if (c.type === 'led' && iBranch < -1e-6) res.note = 'El LED está al revés: no permite el paso de corriente en este sentido';
        results[c.id] = res;
      }
    }
  }

  base.ok = true;
  base.totalCurrent = totalCurrent;
  base.totalPower = totalPower;
  base.sourceVolts = sourceVolts;
  if (sourceVolts !== null && totalCurrent !== null && Math.abs(totalCurrent) > 1e-9) {
    base.equivalentOhms = Math.abs(sourceVolts / totalCurrent);
  }
  if (!spec.components.some((c) => c.type === 'led')) {
    // ok
  } else if (!spec.components.some((c) => c.type === 'resistor') && !spec.components.some((c) => c.type === 'potentiometer')) {
    warnings.push('Hay LED(s) pero ninguna resistencia en serie: normalmente necesitas una para fijar la corriente (ej. 220 Ω con 5V).');
  }
  return base;
}
