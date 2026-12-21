/**
 * Verificación del protocolo de edición por chat (sin red ni IA).
 * Ejecuta: npx tsx tests/actions-check.ts  (o ts-node / vite-node)
 */
import { demoCircuit } from '../src/lib/demo';
import { applyCircuitActions } from '../src/lib/circuitActions';
import { parseLocalCommand } from '../src/lib/localCommands';
import { solveCircuit } from '../src/lib/solver';
import { layoutCircuit } from '../src/lib/layout';

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
let fails = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`);
  if (!ok) fails++;
};

// 1) Agregar LED verde por IA (acción estructurada)
{
  const r = applyCircuitActions(clone(demoCircuit), [{ op: 'add', type: 'led', value: 'Verde' }]);
  check('add LED verde', !!r && r.spec.components.some((c) => c.type === 'led' && /verde/i.test(c.value + ' ' + c.name)));
  if (r) {
    const s = solveCircuit(r.spec);
    const placed = layoutCircuit(r.spec);
    check('layout tras add no explota', Object.keys(placed).length === r.spec.components.length);
    check('solver tras add responde', typeof s.ok === 'boolean');
  }
}

// 2) Quitar un componente y sus cables
{
  const r = applyCircuitActions(clone(demoCircuit), [{ op: 'remove', target: 'R1' }]);
  check('remove R1', !!r && !r.spec.components.some((c) => c.id === 'R1')
    && !r.spec.connections.some((w) => w.from.startsWith('R1.') || w.to.startsWith('R1.')));
}

// 3) Cambiar valor de resistencia
{
  const r = applyCircuitActions(clone(demoCircuit), [{ op: 'setValue', target: 'R1', value: '470' }]);
  const c = r?.spec.components.find((x) => x.id === 'R1');
  check('setValue R1=470', !!c && c.ohms === 470);
}

// 4) Cambiar color de LED actualiza Vf
{
  const r = applyCircuitActions(clone(demoCircuit), [{ op: 'setValue', target: 'D1', value: 'Azul' }]);
  const c = r?.spec.components.find((x) => x.id === 'D1');
  check('setValue LED azul Vf', !!c && c.vf === 3.2, `vf=${c?.vf} value=${c?.value}`);
}

// 5) Conectar y desconectar
{
  const r1 = applyCircuitActions(clone(demoCircuit), [{ op: 'connect', from: 'D1.-', to: 'GND' }]);
  check('connect idempotente si ya existe', !!r1);
  const r2 = applyCircuitActions(clone(demoCircuit), [{ op: 'connect', from: 'R1.B', to: 'U1.GND' }]);
  check('connect nuevo', !!r2 && r2.spec.connections.some((w) => w.from === 'R1.B' && w.to === 'U1.GND'));
  const r3 = applyCircuitActions(r2!.spec, [{ op: 'disconnect', from: 'R1.B', to: 'U1.GND' }]);
  check('disconnect', !!r3 && !r3.spec.connections.some((w) => w.from === 'R1.B' && w.to === 'U1.GND'));
}

// 6) Acción inválida no rompe nada
{
  const r = applyCircuitActions(clone(demoCircuit), [{ op: 'remove', target: 'ZZ9' }]);
  check('target inexistente -> null', r === null);
}

// 7) Parser local en español
{
  const r = parseLocalCommand('Agrega un LED verde en paralelo', clone(demoCircuit));
  check('local: agrega LED verde', !!r && r.spec.components.filter((c) => c.type === 'led').length === 2);
}
{
  const r = parseLocalCommand('Quita R1', clone(demoCircuit));
  check('local: quita R1', !!r && !r.spec.components.some((c) => c.id === 'R1'));
}
{
  const r = parseLocalCommand('Cambia R1 a 470 Ω', clone(demoCircuit));
  const c = r?.spec.components.find((x) => x.id === 'R1');
  check('local: cambia R1 a 470', !!c && c.ohms === 470);
}
{
  const r = parseLocalCommand('¿Qué pasa si cambio R1 a 1 kΩ?', clone(demoCircuit));
  check('local: pregunta hipotética no edita', r === null);
}
{
  const r = parseLocalCommand('Cambia el LED a azul', clone(demoCircuit));
  const c = r?.spec.components.find((x) => x.id === 'D1');
  check('local: LED a azul', !!c && /azul/i.test(c.value), `value=${c?.value}`);
}

console.log(fails ? `\n❌ ${fails} fallos` : '\n✅ Todo OK');
process.exit(fails ? 1 : 0);
