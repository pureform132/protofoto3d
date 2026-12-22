// Utilidades compartidas para las funciones de servidor (las claves viven SOLO aquí, en el servidor).
//
// Cadena de proveedores con visión (en este orden, según disponibilidad de clave):
//  1) NVIDIA qwen/qwen4-35b-a3b (VLM confirmado en el catálogo de NVIDIA)
//  2) NVIDIA nvidia/nemotron-3-nano-omni-30b-a3b-reasoning (omni con visión)
//  3) Google AI Studio / Gemini (GEMINI_MODEL, por defecto gemini-helium)
// Cada intento tiene su propio timeout y el total respeta el límite de la función.

export function geminiConfig() {
  const apiKey = process.env.GEMINI_API_KEY || process.env.AI_API_KEY || '';
  const model = process.env.GEMINI_MODEL || 'gemini-helium';
  return { apiKey, model };
}

function trimSlash(u) {
  return String(u || '').replace(/\/+$/, '');
}

function endpointFor(base) {
  const b = trimSlash(base);
  return b.endsWith('/chat/completions') ? b : `${b}/chat/completions`;
}

export function nvidiaConfig() {
  const apiKey = process.env.NVIDIA_API_KEY || process.env.AI_FALLBACK_API_KEY || '';
  const base = process.env.NVIDIA_BASE_URL || process.env.AI_FALLBACK_BASE_URL || 'https://integrate.api.nvidia.com/v1';
  const model = process.env.NVIDIA_MODEL || 'qwen/qwen4-35b-a3b';
  return { apiKey, endpoint: endpointFor(base), model, base };
}

export function nemotronConfig() {
  const base = nvidiaConfig();
  const model = process.env.NVIDIA_VISION_MODEL || 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';
  return { ...base, model };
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

async function callGemini(messages, { timeoutMs = 58000, maxTokens = 1600, thinkingLevel, json = false, model: modelOverride } = {}) {
  const { apiKey, model: cfgModel } = geminiConfig();
  const model = modelOverride || cfgModel;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const generationConfig = {
      maxOutputTokens: maxTokens,
      temperature: 0.15,
      responseMimeType: json ? 'application/json' : 'text/plain',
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
    const data = JSON.parse(text);
    const parts = data?.candidates?.[0]?.content?.parts ?? [];
    const out = parts.map((p) => p.text || '').filter(Boolean).join('');
    if (out) return out;
    const blocked = data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason;
    const err = new Error('Gemini no devolvió texto');
    err.status = 502;
    err.detail = String(blocked || 'sin contenido');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** OpenAI-compatible: algunos endpoints rechazan campos extra (detail) en image_url. */
function toOpenAICompatMessages(messages) {
  return (messages ?? []).map((m) => {
    if (typeof m.content === 'string' || !Array.isArray(m.content)) return m;
    return {
      ...m,
      content: m.content.map((p) => {
        if (p && typeof p === 'object' && p.type === 'image_url' && p.image_url?.url) {
          return { type: 'image_url', image_url: { url: p.image_url.url } };
        }
        return p;
      }),
    };
  });
}

async function callOpenAICompat(cfg, messages, { timeoutMs = 25000, maxTokens = 1600 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const body = {
      model: cfg.model,
      messages: toOpenAICompatMessages(messages),
      stream: false,
      // Los endpoints alojados de estos modelos de razonamiento exigen temperature=1
      // y NO permiten apagar el thinking (la respuesta final viene en content).
      temperature: 1,
      // El razonamiento cuenta dentro de max_tokens: dar margen extra.
      max_tokens: maxTokens + 3000,
    };
    const res = await fetch(cfg.endpoint, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`Proveedor IA respondió ${res.status}`);
      err.status = res.status;
      err.detail = text.slice(0, 600);
      throw err;
    }
    const data = JSON.parse(text);
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content === 'string' && content.trim()) return content;
    if (Array.isArray(content)) {
      const joined = content.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('\n');
      if (joined.trim()) return joined;
    }
    const err = new Error('El proveedor no devolvió texto');
    err.status = 502;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiWithRetries(messages, opts) {
  // Effort medio: suficiente para entender el circuito sin disparar la latencia.
  const base = { thinkingLevel: 'medium', ...opts };
  try {
    // JSON nativo: chat y analyze esperan un objeto JSON válido.
    return await callGemini(messages, { ...base, json: true });
  } catch (err) {
    const aborted = err.name?.includes('Abort');
    // 503/429 transitorios (modelo saturado): un reintento tras una pausa breve.
    if (!aborted && (err.status === 503 || err.status === 429)) {
      await new Promise((r) => setTimeout(r, 1500));
      return callGemini(messages, { ...base, json: true });
    }
    // Si el modelo no soporta el modo JSON (400/404/422), se reintenta en texto;
    // extractJson() ya tolera cercas y prosa alrededor del objeto.
    const retriable = !aborted && [400, 404, 422].includes(err.status);
    if (!retriable) throw err;
    return callGemini(messages, { ...base, json: false });
  }
}

export async function callChatWithMeta(messages, opts = {}) {
  const started = Date.now();
  const BUDGET_MS = 54000;
  const attempts = [];

  const nv = nvidiaConfig();
  if (nv.apiKey) {
    attempts.push({
      provider: 'nvidia',
      model: nv.model,
      capMs: 20000,
      run: (timeoutMs) => callOpenAICompat(nv, messages, { ...opts, timeoutMs }),
    });
    const nem = nemotronConfig();
    if (nem.model !== nv.model) {
      attempts.push({
        provider: 'nvidia',
        model: nem.model,
        capMs: 12000,
        run: (timeoutMs) => callOpenAICompat(nem, messages, { ...opts, timeoutMs }),
      });
    }
  }

  const gemini = geminiConfig();
  if (gemini.apiKey) {
    attempts.push({
      provider: 'gemini',
      model: gemini.model,
      capMs: 18000,
      run: (timeoutMs) => callGeminiWithRetries(messages, { ...opts, timeoutMs }),
    });
    // Respaldo confiable: si Helium está saturado (503) o tarda, Flash-Lite responde.
    if (gemini.model !== 'gemini-3.5-flash-lite') {
      attempts.push({
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        run: (timeoutMs) => callGeminiWithRetries(messages, { ...opts, timeoutMs, model: 'gemini-3.5-flash-lite' }),
      });
    }
  }

  if (!attempts.length) {
    const err = new Error('AI_NOT_CONFIGURED');
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }

  let lastErr = null;
  const tried = [];
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    const remaining = BUDGET_MS - (Date.now() - started);
    if (remaining < 8000) break;
    // El último intento usa TODO el presupuesto restante (la visión puede tardar);
    // los anteriores tienen tope propio para no comerse el tiempo de la cadena.
    const isLast = i === attempts.length - 1;
    const timeoutMs = isLast ? remaining : Math.min(attempt.capMs ?? 15000, remaining);
    try {
      const text = await attempt.run(timeoutMs);
      return { text, provider: attempt.provider, model: attempt.model, attempts: tried.join(' | ') || undefined };
    } catch (err) {
      lastErr = err;
      const snippet = String(err.detail || '').replace(/\s+/g, ' ').slice(0, 160);
      tried.push(`${attempt.provider}/${attempt.model}:${err.status ?? err.name ?? 'error'}${snippet ? ` (${snippet})` : ''}`);
    }
  }
  if (lastErr) {
    lastErr.attempts = tried.join(' | ');
    throw lastErr;
  }
  const err = new Error('AI_NOT_CONFIGURED');
  err.code = 'AI_NOT_CONFIGURED';
  throw err;
}

export async function callChat(messages, opts = {}) {
  const { text } = await callChatWithMeta(messages, opts);
  return text;
}

/** Primer objeto JSON balanceado, respetando strings y escapes (ignora llaves en ```cpp). */
function firstJsonObject(s) {
  const start = s.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}

/** Escapa saltos de línea/tabs literales dentro de strings (JSON "casi válido"). */
function escapeControlsInStrings(s) {
  let out = '';
  let inStr = false;
  let esc = false;
  for (const ch of s) {
    if (esc) { out += ch; esc = false; continue; }
    if (ch === '\\' && inStr) { out += ch; esc = true; continue; }
    if (ch === '"') { inStr = !inStr; out += ch; continue; }
    if (inStr && ch === '\n') { out += '\\n'; continue; }
    if (inStr && ch === '\r') { out += '\\r'; continue; }
    if (inStr && ch === '\t') { out += '\\t'; continue; }
    out += ch;
  }
  return out;
}

export function extractJson(text) {
  if (!text) return null;
  // Solo quita la cerca si envuelve TODO el texto (una ```cpp interna no debe cortar).
  const fenced = text.match(/^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i);
  const candidate = fenced ? fenced[1] : text;
  const span = firstJsonObject(candidate);
  if (!span) return null;
  try {
    return JSON.parse(span);
  } catch {
    try {
      return JSON.parse(escapeControlsInStrings(span));
    } catch {
      return null;
    }
  }
}

export function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}
