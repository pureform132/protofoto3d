// Utilidades compartidas para las funciones de servidor (las claves viven SOLO aquí, en el servidor).
//
// Proveedor principal: Google Gemini (REST nativo) — modelo gemini-3.5-flash-lite con visión.
// Solo si Gemini no está configurado o falla, se usa el respaldo OpenAI-compatible
// configurado por AI_FALLBACK_* (NVIDIA/SubQ), sin filtrar claves en los logs.

function trimSlash(u) {
  return String(u || '').replace(/\/+$/, '');
}

function endpointFor(base) {
  const b = trimSlash(base);
  return b.endsWith('/chat/completions') ? b : `${b}/chat/completions`;
}

export function geminiConfig() {
  const apiKey = process.env.GEMINI_API_KEY || process.env.AI_API_KEY || '';
  const model = process.env.AI_MODEL || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  return { apiKey, model };
}

export function aiConfig() {
  const apiKey = process.env.AI_FALLBACK_API_KEY || process.env.NVIDIA_API_KEY || process.env.SUBQ_API_KEY || '';
  const base = process.env.AI_FALLBACK_BASE_URL || 'https://integrate.api.nvidia.com/v1';
  const model = process.env.AI_FALLBACK_MODEL || 'qwen/qwen4-35b-a3b';
  return { apiKey, endpoint: endpointFor(base), model, base };
}

/** Segunda línea de respaldo (NVIDIA Qwen4 35B): texto y visión. */
export function nvidiaVisionConfig() {
  const apiKey = process.env.NVIDIA_API_KEY || process.env.AI_FALLBACK_API_KEY || '';
  const base = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';
  const model = process.env.NVIDIA_VISION_MODEL || 'qwen/qwen4-35b-a3b';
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

function toGeminiContents(messages) {
  const contents = [];
  for (const m of messages ?? []) {
    const role = m.role === 'assistant' ? 'model' : 'user';
    const parts = [];
    const pushText = (t) => { if (typeof t === 'string' && t) parts.push({ text: t }); };
    if (typeof m.content === 'string') {
      pushText(m.content);
    } else if (Array.isArray(m.content)) {
      for (const p of m.content) {
        if (typeof p === 'string') { pushText(p); continue; }
        if (p?.type === 'text' && p.text) pushText(p.text);
        const url = p?.image_url?.url;
        if (typeof url === 'string' && url.startsWith('data:image/')) {
          const comma = url.indexOf(',');
          const mimeType = url.slice(5, comma).split(';')[0] || 'image/jpeg';
          parts.push({ inlineData: { mimeType, data: url.slice(comma + 1) } });
        } else if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
          parts.push({ fileData: { mimeType: 'image/jpeg', fileUri: url } });
        }
      }
    }
    if (parts.length) contents.push({ role, parts });
  }
  return contents;
}

async function callGemini(messages, { timeoutMs = 58000, maxTokens = 1600 } = {}) {
  const { apiKey, model } = geminiConfig();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: toGeminiContents(messages),
        generationConfig: {
          maxOutputTokens: maxTokens,
          temperature: 0.15,
          responseMimeType: 'text/plain',
        },
      }),
    });
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`Gemini respondió ${res.status}`);
      err.status = res.status;
      err.detail = text.slice(0, 600);
      throw err;
    }
    const json = JSON.parse(text);
    const parts = json?.candidates?.[0]?.content?.parts ?? [];
    const out = parts.map((p) => p.text || '').filter(Boolean).join('');
    if (out) return out;
    const blocked = json?.promptFeedback?.blockReason || json?.candidates?.[0]?.finishReason;
    const err = new Error('Gemini no devolvió texto');
    err.status = 502;
    err.detail = String(blocked || 'sin contenido');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenAICompat(cfg, messages, { timeoutMs = 58000, maxTokens = 1600 } = {}) {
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
  const gemini = geminiConfig();
  const hasGemini = Boolean(gemini.apiKey);
  if (hasGemini) {
    try {
      return await callGemini(messages, opts);
    } catch (geminiErr) {
      // Respaldo 1: NVIDIA Qwen4 35B (texto y visión) — si Gemini falla.
      const nv = nvidiaVisionConfig();
      if (nv.apiKey) {
        try {
          return await callOpenAICompat(nv, messages, opts);
        } catch {
          // sigue al respaldo genérico
        }
      }
      const fallback = aiConfig();
      if (!fallback.apiKey) throw geminiErr;
      try {
        return await callOpenAICompat(fallback, messages, opts);
      } catch {
        throw geminiErr;
      }
    }
  }
  const nv = nvidiaVisionConfig();
  if (nv.apiKey) {
    try {
      return await callOpenAICompat(nv, messages, opts);
    } catch (nvErr) {
      const fallback = aiConfig();
      if (fallback.apiKey && fallback.model !== nv.model) {
        try { return await callOpenAICompat(fallback, messages, opts); } catch { /* cae abajo */ }
      }
      throw nvErr;
    }
  }
  const fallback = aiConfig();
  if (!fallback.apiKey) {
    const err = new Error('AI_NOT_CONFIGURED');
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }
  return callOpenAICompat(fallback, messages, opts);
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
