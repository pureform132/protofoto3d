import { callChatWithMeta, extractJson, readJsonBody, sendJson } from './_ai.js';

export const config = { api: { bodyParser: { sizeLimit: '12mb' } }, maxDuration: 60 };

const TYPES = [
  'resistor', 'led', 'diode', 'capacitor-electrolytic', 'capacitor-ceramic',
  'battery-9v', 'battery-aa', 'pushbutton', 'potentiometer', 'slide-switch',
  'arduino-uno', 'arduino-nano', 'chip-dip', 'transistor', 'relay', 'buzzer',
  'dc-motor', 'servo', 'ultrasonic', 'lcd1602', 'seven-segment',
  'ldr', 'rgb-led', 'mosfet-module', 'piezo-disc', 'ds18b20',
];

const PROMPT = `Eres un ingeniero electrónico experto extrayendo circuitos desde una imagen (esquemático, dibujo a mano o foto de práctica).

Responde SOLO con un objeto JSON válido, sin markdown y sin explicaciones, con esta forma exacta:
{
  "title": "título corto de la práctica",
  "components": [
    {"id":"R1","type":"resistor","name":"Resistencia R1","value":"220 Ω","ohms":220,"confidence":"alta"}
  ],
  "connections": [
    {"id":"W1","from":"R1.A","to":"D1.+","color":"rojo"}
  ],
  "unknowns": ["cosas que no se ven claras en la imagen"],
  "notes": ["observaciones cortas"]
}

Reglas estrictas:
- type debe ser uno de: ${TYPES.join(', ')}.
- NO calcules voltajes, corrientes ni potencias. Solo extrae lo visible. Si un valor no se lee, ponlo en "unknowns" y estima el campo solo si es el estándar obvio (ej. LED rojo, Arduino 5V).
- Terminales válidas por tipo: resistor=A,B · led=+,- · diode=anode,cathode · capacitor-electrolytic=+,- · capacitor-ceramic=A,B · battery-9v=battery=pos,neg · pushbutton=A,B · potentiometer=1,2,3 · slide-switch=A,B · arduino-uno=5V,GND,D2,D13 · arduino-nano=5V,GND,VIN,3V3,A0,A1,A2,A3,A4,A5,A6,A7,D2,D3,D4,D5,D6,D7,D8,D9,D10,D11,D12,D13 · chip-dip=1..8 · transistor=C,B,E · relay=VCC,GND,IN,COM,NO,NC · buzzer=+,- · dc-motor=+,- · servo=VCC,GND,SIG · ultrasonic=VCC,TRIG,ECHO,GND · lcd1602=VCC,GND,SDA,SCL · seven-segment=COM,A,B,C,D,E,F,G · ldr=A,B · rgb-led=R,COM,G,B · mosfet-module=VIN,GND,PWM,OUT+,OUT- · piezo-disc=+,- · ds18b20=VCC,GND,DATA.
- Arduino: placa ANGOSTA con USB mini y texto "Nano" => "arduino-nano" (pines numerados a ambos lados: usa el número exacto que se lee junto al cable, ej. "U1.D13"). Placa ANCHA con USB cuadrado tipo B y texto "UNO" => "arduino-uno".
- TRAZA CADA CABLE VISIBLE: cuenta los cables de la imagen y emite uno por uno en "connections" con su color, incluidos los cortos (ánodo/cátodo de LEDs, señal al relé). Cada conexión nombra los pines exactos de AMBOS extremos. Si un número de pin no se lee, usa el pin más probable, marca confidence "baja" y anótalo en "unknowns". NUNCA omitas cables ni inventes conexiones que no se ven.
- Módulo azul de relé (texto SRly/Relay/Keyes) => "relay". Motor o bomba ("12V DC Pump") => "dc-motor". Fuente etiquetada ("12V Power Supply") => "battery-9v" con value "12V" y volts 12. Módulo azul con potenciómetro grande/perilla => "potentiometer".
- "from"/"to" usan formato "ID.TERMINAL" (ej. "U1.5V", "R1.A", "D1.-"). En cruces de cables, un punto significa conexión; sin punto NO hay conexión.
- Respeta polaridades visibles (LED, diodos, electrolíticos, fuentes).
- Si hay código Arduino en la imagen, úsalo solo para deducir pines conectados, no lo copies entero.
- "confidence" por componente: "alta" si se lee nítido, "media" si hay tachaduras, borrones, foto inclinada o el valor está corregido a mano, "baja" si es una suposición tuya. Sé honesto: ante la duda, "baja".
- TACHADURAS: si un valor está tachado y hay otro escrito encima o al lado, usa el valor CORREGIDO (el que queda vigente) y marca confidence "media". Nunca uses el valor tachado.
- Cruces de cables: un punto/nudo en el cruce significa conexión; sin punto NO hay conexión aunque se crucen. Si no distingues el punto, marca los componentes implicados con confidence "baja" y anótalo en "unknowns".
- Máximo 12 componentes. Ids cortos y únicos (R1, D1, U1, SW1, BAT1...).
- Una batería/fuente SIEMPRE es "battery-9v" (o "battery-aa" si dice AA/1.5V), nunca "generic". "generic" es solo para módulos que no reconoces. El símbolo de batería (plato largo + plato corto) es una fuente aunque no tenga caja dibujada.`;

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Usa POST' });
  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    return sendJson(res, 400, { error: 'JSON inválido en la solicitud.' });
  }
  const imageDataUrl = body?.imageDataUrl;
  const instruction = String(body?.instruction || '').slice(0, 400);
  if (!imageDataUrl || typeof imageDataUrl !== 'string' || !imageDataUrl.startsWith('data:image/')) {
    return sendJson(res, 400, { error: 'Falta la imagen del circuito (imageDataUrl).' });
  }
  if (imageDataUrl.length > 11_000_000) {
    return sendJson(res, 413, { error: 'La imagen es demasiado grande. Toma una foto más liviana o recorta el circuito.' });
  }

  const userText = PROMPT + (instruction ? `\nNota del estudiante (tómala en cuenta si no contradice la imagen): ${instruction}` : '');

  let raw;
  let provider = null;
  let model = null;
  let attempts = undefined;
  try {
    const meta = await callChatWithMeta([
      { role: 'system', content: 'Responde únicamente con JSON válido.' },
      {
        role: 'user',
        content: [
          { type: 'text', text: userText },
          { type: 'image_url', image_url: { url: imageDataUrl, detail: 'high' } },
        ],
      },
    ], { maxTokens: 2500, thinkingLevel: 'low' });
    raw = meta.text;
    provider = meta.provider;
    model = meta.model;
    attempts = meta.attempts;
  } catch (err) {
    if (err.code === 'AI_NOT_CONFIGURED' || err.message === 'AI_NOT_CONFIGURED') {
      return sendJson(res, 503, { error: 'La IA no está configurada en el servidor (falta AI_API_KEY en Vercel). Puedes probar el circuito ejemplo o armarlo a mano.', code: 'AI_NOT_CONFIGURED' });
    }
    if (err.name === 'AbortError') {
      return sendJson(res, 504, { error: 'La IA tardó demasiado. Intenta con una foto más clara y recortada.', providerAttempts: err.attempts || undefined });
    }
    return sendJson(res, 502, { error: 'El proveedor de IA devolvió un error.', providerStatus: err.status || null, providerAttempts: err.attempts || undefined, detail: err.detail || undefined });
  }

  const parsed = extractJson(raw);
  const circuit = parsed?.circuit ?? parsed;
  if (!circuit || !Array.isArray(circuit.components) || circuit.components.length === 0) {
    return sendJson(res, 502, { error: 'La IA no pudo leer un circuito válido en la imagen. Prueba con más luz, de frente y con el circuito ocupando la mayor parte de la foto.', provider, model, attempts, rawPreview: String(raw || '').slice(0, 800) });
  }
  return sendJson(res, 200, { circuit, provider, model, attempts });
}
