// Prueba extractJson: el chat devuelve JSON con markdown y bloques ```cpp dentro.
import { extractJson } from '../api/_ai.js';

const cases = [
  {
    name: 'JSON simple',
    raw: '{"answer":"hola","actions":[]}',
    ok: (v) => v.answer === 'hola',
  },
  {
    name: 'cerca externa + ```cpp interno con llaves',
    raw: '```json\n{"answer":"Codigo:\\n```cpp\\nvoid loop() { digitalWrite(13, HIGH); }\\n```\\nListo","actions":[]}\n```',
    ok: (v) => v.answer.includes('digitalWrite') && v.answer.includes('Listo'),
  },
  {
    name: 'prosa antes y después',
    raw: 'Claro, aquí está:\n{"answer":"ok","actions":[{"op":"add","type":"led"}]}\nEspero que sirva.',
    ok: (v) => v.actions.length === 1,
  },
  {
    name: 'salto de línea literal dentro del string',
    raw: '{"answer":"linea1\nlinea2","actions":[]}',
    ok: (v) => v.answer === 'linea1\nlinea2',
  },
  {
    name: 'texto sin JSON',
    raw: 'No hay objeto aquí',
    ok: (v) => v === null,
  },
];

let fails = 0;
for (const c of cases) {
  let got;
  try {
    got = extractJson(c.raw);
  } catch (e) {
    got = e;
  }
  const pass = c.ok(got);
  if (!pass) fails++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${c.name} — ${JSON.stringify(got).slice(0, 140)}`);
}
console.log(`\nTOTAL: fails=${fails}`);
process.exit(fails > 0 ? 1 : 0);
