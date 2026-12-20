import { callChat, readJsonBody, sendJson } from './_ai.js';

export const config = { api: { bodyParser: { sizeLimit: '1mb' } }, maxDuration: 60 };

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

  let answer;
  try {
    answer = await callChat([
      {
        role: 'system',
        content:
          'Eres un tutor de electrónica para estudiantes, en español claro y breve (máx. 5 frases). ' +
          'Usa SOLO el contexto JSON: los números de "calculosVerificadosPorSolver" son la verdad calculada por un solver físico; nunca inventes otros números. ' +
          'Si la pregunta pide cambiar un valor hipotético, explica cómo cambiaría cualitativamente (sube/baja) sin afirmar un número nuevo exacto salvo que puedas derivarlo de forma simple y segura. ' +
          'Sé didáctico: menciona la ley de Ohm/Kirchhoff cuando aplique.',
      },
      { role: 'user', content: `Contexto:\n${JSON.stringify(context).slice(0, 6000)}\n\nPregunta del estudiante:\n${question}` },
    ], { maxTokens: 2500 });
  } catch (err) {
    if (err.code === 'AI_NOT_CONFIGURED' || err.message === 'AI_NOT_CONFIGURED') {
      return sendJson(res, 503, { error: 'Chat IA no configurado en el servidor.', code: 'AI_NOT_CONFIGURED' });
    }
    return sendJson(res, 502, { error: 'No pude consultar a la IA en este momento.' });
  }

  return sendJson(res, 200, { answer: String(answer || '').trim() });
}
