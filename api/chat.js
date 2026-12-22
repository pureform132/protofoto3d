import { callChatWithMeta, extractJson, readJsonBody, sendJson } from './_ai.js';

export const config = { api: { bodyParser: { sizeLimit: '1mb' } }, maxDuration: 60 };

const TYPES = [
  'resistor', 'led', 'diode', 'capacitor-electrolytic', 'capacitor-ceramic',
  'battery-9v', 'battery-aa', 'pushbutton', 'potentiometer', 'slide-switch',
  'arduino-uno', 'arduino-nano', 'chip-dip', 'transistor', 'relay', 'buzzer',
  'dc-motor', 'servo', 'ultrasonic', 'lcd1602', 'seven-segment',
  'ldr', 'rgb-led', 'mosfet-module', 'piezo-disc', 'ds18b20', 'protoboard', 'generic',
];

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Usa POST' });
  let body;
  try { body = await readJsonBody(req); } catch { return sendJson(res, 400, { error: 'JSON inválido.' }); }

  const question = String(body?.question || '').slice(0, 600);
  if (!question.trim()) return sendJson(res, 400, { error: 'Escribe una pregunta.' });

  const context = {
    circuito: body?.circuit ?? null,
    calculosVerificadosPorSolver: body?.results ?? null,
  };

  const system =
    'Eres ProtoFoto, un tutor de electrónica neutral y amable para estudiantes. ' +
    'Habla en el mismo idioma en el que te escriben (si es español, español sencillo). ' +
    'Usa palabras simples, ejemplos cortos y algunos emojis (💡🔌⚡). ' +
    'El campo "answer" acepta Markdown: negritas, listas, tablas comparativas y bloques de código. ' +
    'Si piden el código de Arduino ("dame el código", "programa este circuito"), SIEMPRE incluye el sketch COMPLETO en un bloque ```cpp (constantes de pines, setup() con pinMode y loop()), aunque el circuito actual no use pines digitales: adapta con un ejemplo claro (p. ej. LED al pin 13 y botón al pin 2) y explica en una frase cómo habría que conectar. Nunca respondas solo que "no necesita código" sin entregar el sketch. ' +
    'Usa SOLO el contexto JSON. Los números de "calculosVerificadosPorSolver" son la verdad del solver: nunca inventes otros. ' +
    'Si piden editar el circuito, agrega acciones pequeñas en "actions"; NUNCA devuelvas el circuito completo. ' +
    'Responde SOLO con JSON válido: {"answer":"texto markdown","actions":[]}. ' +
    'Acciones posibles: [{"op":"add","type":"led","value":"Verde"},{"op":"remove","target":"R2"},{"op":"setValue","target":"R1","value":"470"},{"op":"setType","target":"R1","type":"potentiometer"},{"op":"rename","target":"D1","name":"LED"},{"op":"connect","from":"D2.+","to":"GND"},{"op":"disconnect","from":"R1.A","to":"D1.-"}]. ' +
    `Tipos válidos: ${TYPES.join(', ')}. ` +
    'Si no piden editar, "actions": []. Si algo es imposible o ambiguo, no pongas acciones y explícalo en "answer".';

  let raw;
  let provider = null;
  let model = null;
  let attempts = undefined;
  try {
    const meta = await callChatWithMeta([
      { role: 'system', content: system },
      { role: 'user', content: `Contexto:\n${JSON.stringify(context).slice(0, 6000)}\n\nPregunta del estudiante:\n${question}` },
    ], { maxTokens: 2500 });
    raw = meta.text;
    provider = meta.provider;
    model = meta.model;
    attempts = meta.attempts;
  } catch (err) {
    if (err.code === 'AI_NOT_CONFIGURED' || err.message === 'AI_NOT_CONFIGURED') {
      return sendJson(res, 503, { error: 'Chat IA no configurado en el servidor.', code: 'AI_NOT_CONFIGURED' });
    }
    return sendJson(res, 502, { error: 'No pude consultar a la IA en este momento.', providerAttempts: err.attempts || undefined });
  }

  const parsed = extractJson(raw);
  if (!parsed || typeof parsed !== 'object') {
    return sendJson(res, 200, { answer: String(raw || '').trim(), actions: [], provider, model, attempts });
  }
  const answer = String(parsed.answer || '').trim();
  const actions = Array.isArray(parsed.actions) ? parsed.actions : [];
  return sendJson(res, 200, { answer, actions, provider, model, attempts });
}
