// Utilidades compartidas para las funciones de servidor (las claves viven SOLO aquí, en el servidor).
//
// Proveedor principal: NVIDIA NIM (OpenAI-compatible) — modelo qwen/qwen4-35b-a3b (solo texto).
// La visión de ese despliegue devuelve 503 en NVIDIA, así que si una llamada lleva imagen
// y NVIDIA falla, se reintenta automáticamente con el proveedor de respaldo configurado
// por AI_FALLBACK_API_KEY / AI_FALLBACK_BASE_URL / AI_FALLBACK_MODEL (SubQ Savant).

function trimSlash(u) {
  return String(u || '').replace(/\/+$/, '');
}

function endpointFor(base) {
  const b = trimSlash(base);
  return b.endsWith('/chat/completions') ? b : `${b}/chat/completions`;
}

export function aiConfig() {
  const apiKey = process.env.AI_API_KEY || process.env.NVIDIA_API_KEY || process.env.OPENAI_API_KEY || '';
  const base = process.env.AI_BASE_URL || process.env.OPENAI_BASE_URL || 'https://integrate.api.nvidia.com/v1';
  const model = process.env.AI_MODEL || process.env.OPENAI_MODEL || 'qwen/qwen4-35b-a3b';
  return { apiKey, endpoint: endpointFor(base), model, base };
}

export function aiFallbackConfig() {
  const apiKey = process.env.AI_FALLBACK_API_KEY || process.env.SUBQ_API_KEY || '';
  if (!apiKey) return null;
  const base = process.env.AI_FALLBACK_BASE_URL || 'https://api.subq.ai/v1';
  const model = process.env.AI_FALLBACK_MODEL || 'subq-savant-latest';
  return { apiKey, endpoint: endpointFor(base), model, base };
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

function hasImage(messages) {
  try {
    return JSON.stringify(messages ?? '').includes('image_url') || JSON.stringify(messages ?? '').includes('image/');
  } catch {
    return false;
  }
}

async function callProvider(cfg, messages, { timeoutMs = 58000, maxTokens = 1600 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(cfg.endpoint, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        stream: false,
        // SubQ Savant solo acepta temperature=1 (o omitirla); otros proveedores van mejor con 0.15.
        temperature: /savant|subq\.ai/i.test(`${cfg.model} ${cfg.endpoint}`) ? 1 : 0.15,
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

export async function callChat(messages, opts = {}) {
  const primary = aiConfig();
  if (!primary.apiKey) {
    const err = new Error('AI_NOT_CONFIGURED');
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }
  try {
    return await callProvider(primary, messages, opts);
  } catch (primaryErr) {
    // Respaldo automático: imprescindible para visión (el Qwen de NVIDIA es solo texto)
    const needsFallback = hasImage(messages) || primaryErr?.status === 503 || primaryErr?.status === 404 || primaryErr?.status === 410;
    const fallback = needsFallback ? aiFallbackConfig() : null;
    if (!fallback) throw primaryErr;
    try {
      return await callProvider(fallback, messages, opts);
    } catch {
      throw primaryErr;
    }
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
