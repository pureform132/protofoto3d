import { callChat, extractJson, readJsonBody, sendJson } from './_ai.js';

export const config = { api: { bodyParser: { sizeLimit: '1mb' } }, maxDuration: 60 };

const TYPES = [
  'resistor', 'led', 'diode', 'capacitor-electrolytic', 'capacitor-ceramic',
  'battery-9v', 'battery-aa', 'pushbutton', 'potentiometer', 'slide-switch',
  'arduino-uno', 'chip-dip', 'transistor', 'relay', 'buzzer',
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
    'Eres un tutor de electrónica para estudiantes, en español claro y breve (máx. 5 frases). ' +
    'Usa SOLO el contexto JSON: los números de "calculosVerificadosPorSolver" son la verdad calculada por un solver físico; nunca inventes otros números. ' +
    'Si la pregunta pide cambiar un valor hipotético, explica cómo cambiaría cualitativamente (sube/baja) sin afirmar un número nuevo exacto salvo que puedas derivarlo de forma simple y segura. ' +
    'Sé didáctico: menciona la ley de Ohm/Kirchhoff cuando aplique. ' +
    'Responde SOLO con un objeto JSON válido, sin markdown y sin explicaciones fuera del JSON, con esta forma exacta: ' +
    '{"answer":"respuesta breve para el estudiante","actions":[]} ' +
    'La respuesta "answer" debe ser corta (máx. 5 frases), en español, y solo usar los números del solver. ' +
    `Acciones permitidas (solo si el estudiante pide EDITAR el circuito: agregar, quitar, cambiar, conectar o desconectar): ` +
    `[{"op":"add","type":"led","value":"Verde"},` +
    `{"op":"remove","target":"R2"},` +
    `{"op":"setValue","target":"R1","value":"470"},` +
    `{"op":"setType","target":"R1","type":"potentiometer"},` +
    `{"op":"rename","target":"D1","name":"LED del semáforo"},` +
    `{"op":"connect","from":"D2.+","to":"GND"},` +
    `{"op":"disconnect","from":"R1.A","to":"D1.-"}] ` +
    `Tipos válidos: ${TYPES.join(', ')}. ` +
    'Usa IDs existentes del circuito (R1, D1, U1, SW1...) para target/from/to. Para "add" asigna el tipo y el valor si lo dice. ' +
    'NUNCA incluyas el circuito completo ni calcules valores nuevos: el cliente valida y recalcula. ' +
    'Si el estudiante NO pide editar, devuelve "actions": [] y responde solo la pregunta. ' +
    'Si pide algo imposible o ambiguo, no pongas acciones y explícalo en "answer".';

  let raw;
  try {
    raw = await callChat([
      { role: 'system', content: system },
      { role: 'user', content: `Contexto:\n${JSON.stringify(context).slice(0, 6000)}\n\nPregunta del estudiante:\n${question}` },
    ], { maxTokens: 2500 });
  } catch (err) {
    if (err.code === 'AI_NOT_CONFIGURED' || err.message === 'AI_NOT_CONFIGURED') {
      return sendJson(res, 503, { error: 'Chat IA no configurado en el servidor.', code: 'AI_NOT_CONFIGURED' });
    }
    return sendJson(res, 502, { error: 'No pude consultar a la IA en este momento.' });
  }

  const parsed = extractJson(raw);
  if (!parsed || typeof parsed !== 'object') {
    return sendJson(res, 200, { answer: String(raw || '').trim(), actions: [] });
  }
  const answer = String(parsed.answer || '').trim();
  const actions = Array.isArray(parsed.actions) ? parsed.actions : [];
  return sendJson(res, 200, { answer, actions });
}
