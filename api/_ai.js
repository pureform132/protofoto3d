// Utilidades compartidas para las funciones de servidor (las claves viven SOLO aquí, en el servidor).
//
// Único proveedor: Google AI Studio / Gemini (REST nativo) con visión,
// modelo gemini-3.5-flash-lite. Sin respaldos de otros proveedores.

export function geminiConfig() {
  const apiKey = process.env.GEMINI_API_KEY || process.env.AI_API_KEY || '';
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  return { apiKey, model };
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

async function callGemini(messages, { timeoutMs = 58000, maxTokens = 1600, thinkingLevel } = {}) {
  const { apiKey, model } = geminiConfig();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const generationConfig = {
      maxOutputTokens: maxTokens,
      temperature: 0.15,
      responseMimeType: 'text/plain',
      ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
    };
    const request = () => fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: toGeminiContents(messages),
        generationConfig,
      }),
    });
    let res = await request();
    let text = await res.text();
    // Si el modelo/API no conoce thinkingConfig, se reintenta sin él una vez.
    if (!res.ok && res.status === 400 && generationConfig.thinkingConfig && /thinking/i.test(text)) {
      delete generationConfig.thinkingConfig;
      res = await request();
      text = await res.text();
    }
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

export async function callChat(messages, opts = {}) {
  const gemini = geminiConfig();
  if (!gemini.apiKey) {
    const err = new Error('AI_NOT_CONFIGURED');
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }
  // Effort medio: suficiente para entender el circuito sin disparar la latencia.
  return callGemini(messages, { thinkingLevel: 'medium', ...opts });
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
