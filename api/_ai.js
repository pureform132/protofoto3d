// Utilidades compartidas para las funciones de servidor (la clave vive SOLO aquí, en el servidor).
export function aiConfig() {
  const apiKey = process.env.AI_API_KEY || process.env.OPENAI_API_KEY || '';
  const rawBase = (process.env.AI_BASE_URL || process.env.OPENAI_BASE_URL || 'https://api.subq.ai/v1').replace(/\/+$/, '');
  const base = rawBase.endsWith('/chat/completions') ? rawBase : `${rawBase}/chat/completions`;
  const model = process.env.AI_MODEL || process.env.OPENAI_MODEL || 'subq-savant-latest';
  return { apiKey, endpoint: base, model };
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body) {
    try { return JSON.parse(req.body.replace(/^\uFEFF/, '')); } catch { return {}; }
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '');
  if (!text) return {};
  return JSON.parse(text);
}

export async function callChat(messages, { timeoutMs = 58000, maxTokens = 1600 } = {}) {
  const { apiKey, endpoint, model } = aiConfig();
  if (!apiKey) {
    const err = new Error('AI_NOT_CONFIGURED');
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        // SubQ Savant solo acepta temperature=1 (o omitirla); otros proveedores van mejor con 0.15.
        temperature: /savant|subq\.ai/i.test(`${model} ${endpoint}`) ? 1 : 0.15,
        max_tokens: maxTokens,
      }),
    });
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`Proveedor IA respondió ${res.status}`);
      err.status = res.status;
      err.detail = text.slice(0, 600);
      throw err;
    }
    const json = JSON.parse(text);
    const content = json?.choices?.[0]?.message?.content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      return content.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('\n');
    }
    return JSON.stringify(json);
  } finally {
    clearTimeout(timer);
  }
}

export function extractJson(text) {
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

export function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}
