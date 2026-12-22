import type { CircuitComponent, CircuitConnection, CircuitSpec, ComponentType } from '../types';

export const COMPONENT_TYPES: ComponentType[] = [
  'resistor', 'led', 'diode', 'capacitor-electrolytic', 'capacitor-ceramic',
  'battery-9v', 'battery-aa', 'pushbutton', 'potentiometer', 'slide-switch',
  'arduino-uno', 'arduino-nano', 'chip-dip', 'transistor', 'relay', 'buzzer',
  'dc-motor', 'servo', 'ultrasonic', 'lcd1602', 'seven-segment',
  'ldr', 'rgb-led', 'mosfet-module', 'piezo-disc', 'ds18b20',
  'protoboard', 'generic',
];

export const COMPONENT_LABELS: Record<ComponentType, string> = {
  resistor: 'Resistencia',
  led: 'LED',
  diode: 'Diodo',
  'capacitor-electrolytic': 'Capacitor electrolítico',
  'capacitor-ceramic': 'Capacitor cerámico',
  'battery-9v': 'Batería 9V',
  'battery-aa': 'Pila AA',
  pushbutton: 'Pulsador',
  potentiometer: 'Potenciómetro',
  'slide-switch': 'Interruptor',
  'arduino-uno': 'Arduino Uno',
  'arduino-nano': 'Arduino Nano',
  'chip-dip': 'Chip DIP',
  transistor: 'Transistor',
  relay: 'Relé',
  buzzer: 'Buzzer',
  'dc-motor': 'Motor DC',
  servo: 'Servo',
  ultrasonic: 'Sensor ultrasónico',
  lcd1602: 'Pantalla LCD 16x2',
  'seven-segment': 'Display 7 segmentos',
  ldr: 'Fotorresistencia (LDR)',
  'rgb-led': 'LED RGB',
  'mosfet-module': 'Módulo MOSFET',
  'piezo-disc': 'Disco piezoeléctrico',
  ds18b20: 'Sensor DS18B20',
  protoboard: 'Protoboard',
  generic: 'Componente',
};

export const COMPONENT_LABELS_EN: Record<ComponentType, string> = {
  resistor: 'Resistor',
  led: 'LED',
  diode: 'Diode',
  'capacitor-electrolytic': 'Electrolytic capacitor',
  'capacitor-ceramic': 'Ceramic capacitor',
  'battery-9v': '9V battery',
  'battery-aa': 'AA battery',
  pushbutton: 'Pushbutton',
  potentiometer: 'Potentiometer',
  'slide-switch': 'Slide switch',
  'arduino-uno': 'Arduino Uno',
  'arduino-nano': 'Arduino Nano',
  'chip-dip': 'DIP chip',
  transistor: 'Transistor',
  relay: 'Relay',
  buzzer: 'Buzzer',
  'dc-motor': 'DC motor',
  servo: 'Servo',
  ultrasonic: 'Ultrasonic sensor',
  lcd1602: 'LCD 16x2 display',
  'seven-segment': '7-segment display',
  ldr: 'Photoresistor (LDR)',
  'rgb-led': 'RGB LED',
  'mosfet-module': 'MOSFET module',
  'piezo-disc': 'Piezo disc',
  ds18b20: 'DS18B20 sensor',
  protoboard: 'Breadboard',
  generic: 'Component',
};

export const COMPONENT_PREFIX: Record<ComponentType, string> = {
  resistor: 'R', led: 'D', diode: 'D', 'capacitor-electrolytic': 'C', 'capacitor-ceramic': 'C',
  'battery-9v': 'BAT', 'battery-aa': 'BAT', pushbutton: 'SW', potentiometer: 'RP',
  'slide-switch': 'SW', 'arduino-uno': 'U', 'arduino-nano': 'U', 'chip-dip': 'U', transistor: 'Q', relay: 'RLY',
  buzzer: 'BZ', 'dc-motor': 'M', servo: 'SV', ultrasonic: 'US', lcd1602: 'DISP',
  'seven-segment': 'DISP', ldr: 'LDR', 'rgb-led': 'RGB', 'mosfet-module': 'MOS',
  'piezo-disc': 'PZ', ds18b20: 'U', protoboard: 'PB', generic: 'X',
};

export function terminalsFor(type: ComponentType): string[] {
  switch (type) {
    case 'led': return ['+', '-'];
    case 'diode': return ['anode', 'cathode'];
    case 'capacitor-electrolytic': return ['+', '-'];
    case 'battery-9v': case 'battery-aa': return ['pos', 'neg'];
    case 'potentiometer': return ['1', '2', '3'];
    case 'arduino-uno': return ['5V', 'GND', 'D2', 'D13'];
    // Nano: pines numerados como en la placa real (potencia/analógicos a un lado, D2–D13 al otro)
    case 'arduino-nano': return [
      '5V', 'GND', 'VIN', '3V3', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7',
      'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13',
    ];
    case 'chip-dip': return ['1', '2', '3', '4', '5', '6', '7', '8'];
    case 'transistor': return ['C', 'B', 'E'];
    case 'relay': return ['VCC', 'GND', 'IN', 'COM', 'NO', 'NC'];
    case 'buzzer': return ['+', '-'];
    case 'dc-motor': return ['+', '-'];
    case 'servo': return ['VCC', 'GND', 'SIG'];
    case 'ultrasonic': return ['VCC', 'TRIG', 'ECHO', 'GND'];
    case 'lcd1602': return ['VCC', 'GND', 'SDA', 'SCL'];
    case 'seven-segment': return ['COM', 'A', 'B', 'C', 'D', 'E', 'F', 'G'];
    case 'ldr': return ['A', 'B'];
    case 'rgb-led': return ['R', 'COM', 'G', 'B'];
    case 'mosfet-module': return ['VIN', 'GND', 'PWM', 'OUT+', 'OUT-'];
    case 'piezo-disc': return ['+', '-'];
    case 'ds18b20': return ['VCC', 'GND', 'DATA'];
    case 'protoboard': return [];
    default: return ['A', 'B'];
  }
}

export function friendlyTerminal(t: string): string {
  const map: Record<string, string> = {
    '+': 'ánodo (+)', '-': 'cátodo (−)', pos: 'positivo (+)', neg: 'negativo (−)',
    anode: 'ánodo', cathode: 'cátodo', GND: 'tierra (GND)', '5V': '5V', VCC: 'alimentación (VCC)',
    SIG: 'señal', IN: 'entrada IN', TRIG: 'TRIG', ECHO: 'ECHO', SDA: 'SDA', SCL: 'SCL',
    COM: 'común (COM)', C: 'colector (C)', B: 'base (B)', E: 'emisor (E)',
  };
  return map[t] ?? `pin ${t}`;
}

export function parseEndpoint(ep: string): { compId: string; terminal: string } {
  const clean = String(ep || '').trim();
  const idx = clean.indexOf('.');
  if (idx === -1) return { compId: clean, terminal: '' };
  return { compId: clean.slice(0, idx), terminal: clean.slice(idx + 1) };
}

export function endpointLabel(spec: CircuitSpec, ep: string): string {
  const { compId, terminal } = parseEndpoint(ep);
  const comp = spec.components.find((c) => c.id === compId);
  const base = comp ? `${comp.id} (${comp.name})` : compId || '?';
  return terminal ? `${base} · ${friendlyTerminal(terminal)}` : base;
}

export function parseOhms(input: number | string | undefined): number | undefined {
  if (typeof input === 'number' && isFinite(input) && input > 0) return input;
  if (typeof input !== 'string') return undefined;
  const compact = input.replace(/\s+/g, '');
  // Notación europea: 4k7 = 4.7 kΩ, 2M2 = 2.2 MΩ, 4R7 = 4.7 Ω
  const euro = compact.match(/^(\d+)([kKmMrR])(\d+)$/);
  if (euro) {
    const mult = { k: 1e3, K: 1e3, m: 1e6, M: 1e6, r: 1, R: 1 }[euro[2]] ?? 1;
    return parseFloat(`${euro[1]}.${euro[3]}`) * mult;
  }
  const m = input.replace(',', '.').match(/([\d]*\.?[\d]+)\s*([kKmM]?)/);
  if (!m) return undefined;
  const n = parseFloat(m[1]);
  const suf = (m[2] || '').toLowerCase();
  if (suf === 'k') return n * 1e3;
  if (suf === 'm') return n * 1e6;
  return n;
}

export function parseVolts(input: number | string | undefined): number | undefined {
  if (typeof input === 'number' && isFinite(input)) return input;
  if (typeof input !== 'string') return undefined;
  const m = input.replace(',', '.').match(/([\d]*\.?[\d]+)/);
  return m ? parseFloat(m[1]) : undefined;
}

export function defaultVf(text: string): number {
  const t = text.toLowerCase();
  if (t.includes('azul') || t.includes('blue') || t.includes('blanco') || t.includes('white')) return 3.2;
  if (t.includes('verde') || t.includes('green')) return 2.2;
  if (t.includes('amarill') || t.includes('yellow')) return 2.1;
  return 2.0; // rojo por defecto
}

const TYPE_ALIASES: Record<string, ComponentType> = {
  resistance: 'resistor', resistor: 'resistor', resistencia: 'resistor', r: 'resistor',
  led: 'led', diodoled: 'led', diode: 'diode', diodo: 'diode',
  capacitor: 'capacitor-electrolytic', capacitor_electrolytic: 'capacitor-electrolytic',
  electrolitico: 'capacitor-electrolytic', ceramico: 'capacitor-ceramic', ceramic: 'capacitor-ceramic',
  battery: 'battery-9v', bateria: 'battery-9v', '9v': 'battery-9v', pila: 'battery-aa', aa: 'battery-aa',
  battery_aa: 'battery-aa', bateria_aa: 'battery-aa',
  button: 'pushbutton', pulsador: 'pushbutton', switch_button: 'pushbutton',
  potentiometer: 'potentiometer', potenciometro: 'potentiometer', pot: 'potentiometer',
  interruptor: 'slide-switch', switch: 'slide-switch', slide_switch: 'slide-switch',
  arduino: 'arduino-uno', arduino_uno: 'arduino-uno', uno: 'arduino-uno',
  nano: 'arduino-nano', arduino_nano: 'arduino-nano', nanoboard: 'arduino-nano',
  chip: 'chip-dip', ic: 'chip-dip', dip8: 'chip-dip', '555': 'chip-dip',
  transistor: 'transistor', relay: 'relay', rele: 'relay', buzzer: 'buzzer', zumbador: 'buzzer',
  motor: 'dc-motor', dc_motor: 'dc-motor', moto: 'dc-motor',
  servo: 'servo', motor_servo: 'servo',
  ultrasonic: 'ultrasonic', ultrasonico: 'ultrasonic', hcsr04: 'ultrasonic',
  lcd: 'lcd1602', lcd1602: 'lcd1602', pantalla: 'lcd1602', display: 'lcd1602',
  seven_segment: 'seven-segment', '7segmentos': 'seven-segment', display7: 'seven-segment',
  ldr: 'ldr', fotorresistencia: 'ldr', fotoresistencia: 'ldr', gl5506: 'ldr',
  rgb: 'rgb-led', led_rgb: 'rgb-led', ledrgb: 'rgb-led',
  mosfet: 'mosfet-module', modulo_mosfet: 'mosfet-module', irf520: 'mosfet-module',
  piezo: 'piezo-disc', piezoelectrico: 'piezo-disc', buzzer_piezo: 'piezo-disc',
  ds18b20: 'ds18b20', sensor_temperatura: 'ds18b20', sonda: 'ds18b20',
  protoboard: 'protoboard', breadboard: 'protoboard', mb102: 'protoboard',
  hc04: 'ultrasonic', sr04: 'ultrasonic', ne555: 'chip-dip',
};

export function normalizeType(raw: unknown): ComponentType {
  const key = String(raw ?? '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  if ((COMPONENT_TYPES as string[]).includes(key)) return key as ComponentType;
  return TYPE_ALIASES[key] ?? (TYPE_ALIASES[key.replace(/_/g, '')] as ComponentType | undefined) ?? 'generic';
}

function fmtEng(n: number, unit: string, scales: [number, string][]): string {
  const abs = Math.abs(n);
  for (const [factor, label] of scales) {
    if (abs >= factor) return `${trimNum(n / factor)} ${label}${unit}`;
  }
  return `${trimNum(n)} ${unit}`;
}
function trimNum(n: number): string {
  if (!isFinite(n)) return '∞';
  const a = Math.abs(n);
  const digits = a >= 100 ? 0 : a >= 10 ? 1 : 2;
  return n.toFixed(digits).replace(/\.?0+$/, '');
}
export const formatOhms = (n: number) => fmtEng(n, 'Ω', [[1e6, 'M'], [1e3, 'k'], [1, '']]).replace(' Ω', ' Ω');
export const formatVolts = (n: number) => fmtEng(n, 'V', [[1e3, 'k'], [1, ''], [1e-3, 'm']]);
export const formatCurrent = (n: number) =>
  Math.abs(n) < 1e-3 ? `${trimNum(n * 1e6)} µA` : fmtEng(n, 'A', [[1, ''], [1e-3, 'm']]);
export const formatPower = (n: number) =>
  Math.abs(n) < 1 ? `${trimNum(n * 1e3)} mW` : `${trimNum(n)} W`;

export function nextComponentId(type: ComponentType, existing: CircuitComponent[]): string {
  const prefix = COMPONENT_PREFIX[type];
  let i = 1;
  while (existing.some((c) => c.id === `${prefix}${i}`)) i++;
  return `${prefix}${i}`;
}

export function defaultComponent(type: ComponentType, existing: CircuitComponent[]): CircuitComponent {
  const id = nextComponentId(type, existing);
  const base: CircuitComponent = { id, type, name: `${COMPONENT_LABELS[type]} ${id}`, value: '' };
  switch (type) {
    case 'resistor': return { ...base, value: '220 Ω', ohms: 220 };
    case 'led': return { ...base, value: 'Rojo', vf: 2 };
    case 'diode': return { ...base, value: '1N4007', vf: 0.7 };
    case 'battery-9v': return { ...base, value: '9V', volts: 9 };
    case 'battery-aa': return { ...base, value: '1.5V', volts: 1.5 };
    case 'arduino-uno': return { ...base, value: '5V', volts: 5 };
    case 'arduino-nano': return { ...base, value: '5V', volts: 5 };
    case 'potentiometer': return { ...base, value: '10 kΩ', ohms: 10000 };
    case 'ldr': return { ...base, value: 'LDR', ohms: 10000 };
    case 'rgb-led': return { ...base, value: 'RGB', vf: 2 };
    case 'mosfet-module': return { ...base, value: '5V', volts: 5 };
    case 'piezo-disc': return { ...base, value: 'Piezo', ohms: 400 };
    case 'ds18b20': return { ...base, value: 'DS18B20', volts: 5 };
    case 'protoboard': return { ...base, value: '830 puntos' };
    case 'pushbutton': return { ...base, value: 'Pulsador' };
    case 'slide-switch': return { ...base, value: 'Encendido' };
    case 'buzzer': return { ...base, value: '5V', ohms: 100 };
    case 'dc-motor': return { ...base, value: 'Motor 5V', volts: 5, ohms: 50 };
    default: return { ...base, value: COMPONENT_LABELS[type] };
  }
}

export function normalizeCircuit(raw: any): CircuitSpec {
  const compsRaw: any[] = Array.isArray(raw?.components) ? raw.components : [];
  const usedIds = new Set<string>();
  const components: CircuitComponent[] = compsRaw.map((c: any, i: number) => {
    const type = normalizeType(c?.type ?? c?.kind ?? '');
    let id = String(c?.id ?? '').trim() || `${COMPONENT_PREFIX[type]}${i + 1}`;
    if (usedIds.has(id)) id = `${id}_${i + 1}`;
    usedIds.add(id);
    const value = String(c?.value ?? c?.label ?? '').trim();
    const ohms = c?.ohms !== undefined ? parseOhms(c.ohms) : parseOhms(value);
    const volts = c?.volts !== undefined ? parseVolts(c.volts) : parseVolts(value);
    const confRaw = String(c?.confidence ?? '').toLowerCase();
    const confidence: CircuitComponent['confidence'] =
      confRaw.includes('baja') || confRaw.includes('low') ? 'baja'
      : confRaw.includes('media') || confRaw.includes('medium') ? 'media'
      : confRaw.includes('alta') || confRaw.includes('high') ? 'alta'
      : undefined;
    const comp: CircuitComponent = {
      id, type,
      name: String(c?.name ?? `${COMPONENT_LABELS[type]} ${id}`).trim(),
      value: value || COMPONENT_LABELS[type],
      ohms, volts,
      vf: c?.vf !== undefined ? parseVolts(c.vf) : (type === 'led' ? defaultVf(value + ' ' + (c?.name ?? '')) : type === 'diode' ? 0.7 : undefined),
      confidence,
    };
    // Reclasificación defensiva: la IA a veces manda fuentes/resistencias como "generic"
    if (comp.type === 'generic') {
      const txt = `${comp.name} ${comp.value}`.toLowerCase();
      if (/resistencia|resistor/.test(txt) || (comp.ohms !== undefined && /ohm|Ω/.test(txt))) {
        comp.type = 'resistor';
      } else if (/9v|bater/.test(txt)) {
        comp.type = 'battery-9v';
        comp.volts = comp.volts ?? parseVolts(comp.value) ?? 9;
      } else if (/aa|pila|1\.5/.test(txt)) {
        comp.type = 'battery-aa';
        comp.volts = comp.volts ?? 1.5;
      } else if (/nano/.test(txt)) {
        comp.type = 'arduino-nano';
        comp.volts = comp.volts ?? 5;
      } else if (/5v|usb|arduino/.test(txt)) {
        comp.type = 'arduino-uno';
        comp.volts = comp.volts ?? 5;
      } else if (comp.volts !== undefined && /volt|fuente|usb/.test(txt)) {
        comp.type = 'battery-9v';
      }
    }
    return comp;
  });

  const byId = new Map(components.map((c) => [c.id, c]));
  const fixEndpoint = (ep: any): string => {
    let s = String(ep ?? '').trim().replace(/\s+/g, '');
    if (!s) return s;
    s = s.replace(':', '.');
    if (!s.includes('.')) {
      const comp = byId.get(s);
      if (comp) return `${comp.id}.${terminalsFor(comp.type)[0]}`;
      const up = s.toUpperCase();
      if (up === 'GND' || up === 'TIERRA') {
        const g = components.find((c) => terminalsFor(c.type).includes('GND'));
        return g ? `${g.id}.GND` : s;
      }
      if (up === 'VCC' || up === '5V' || up === '+' || up === 'POS') {
        const src = components.find((c) => ['battery-9v', 'battery-aa', 'arduino-uno', 'arduino-nano'].includes(c.type));
        if (src) return `${src.id}.${terminalsFor(src.type)[0]}`;
      }
      return s;
    }
    const { compId, terminal } = parseEndpoint(s);
    const comp = byId.get(compId) ?? components.find((c) => c.id.toLowerCase() === compId.toLowerCase());
    if (!comp) return s;
    const terms = terminalsFor(comp.type);
    const tl = terminal.toLowerCase();
    let t = terms.find((x) => x.toLowerCase() === tl) ?? terminal;
    if (!terms.some((x) => x.toLowerCase() === tl)) {
      // Terminales genéricos (pos/neg) sobre tipos ya tipados: mapear al primer/segundo terminal real
      if (tl === 'vin') t = terms.includes('VIN') ? 'VIN' : terms.includes('VCC') ? 'VCC' : terms[0];
      else if (['out', 'out+', 'salida', 'output', 'pwm', 'sig', 'signal', 'data', 'senal', 'señal'].includes(tl)) {
        t = terms.includes('OUT+') ? 'OUT+'
          : terms.includes('NO') ? 'NO'
          : comp.type === 'potentiometer' ? '2'
          : terms.includes('SIG') ? 'SIG'
          : terms[0];
      }
      else if (tl === 'out-') t = terms.includes('OUT-') ? 'OUT-' : terms[0];
      else if (['no', 'com', 'comun', 'nc'].includes(tl) && terms.includes(tl.toUpperCase())) t = tl.toUpperCase();
      else if (['pos', '+', 'positivo', 'plus', 'vcc', '5v'].includes(tl)) t = terms[0];
      else if (['neg', '-', 'negativo', 'minus', 'gnd', 'tierra'].includes(tl)) t = terms[1] ?? terms[0];
    }
    return `${comp.id}.${t}`;
  };

  const connsRaw: any[] = Array.isArray(raw?.connections) ? raw.connections : [];
  const connections: CircuitConnection[] = connsRaw.map((w: any, i: number) => ({
    id: String(w?.id ?? `W${i + 1}`),
    from: fixEndpoint(w?.from ?? w?.a ?? w?.start ?? ''),
    to: fixEndpoint(w?.to ?? w?.b ?? w?.end ?? ''),
    color: w?.color ? String(w.color) : undefined,
  })).filter((w) => w.from && w.to && w.from !== w.to);

  // Si la IA devolvió from/to por componente en vez de connections, inferir cables.
  if (connections.length === 0) {
    compsRaw.forEach((c: any, i: number) => {
      const comp = components[i];
      if (!comp) return;
      const terms = terminalsFor(comp.type);
      const f = c?.from ? fixEndpoint(c.from) : `${comp.id}.${terms[0]}`;
      const t = c?.to ? fixEndpoint(c.to) : `${comp.id}.${terms[terms.length - 1]}`;
      if (f !== t) connections.push({ id: `W${i + 1}`, from: f, to: t });
    });
  }

  return {
    title: String(raw?.title ?? 'Mi circuito'),
    components,
    connections,
    unknowns: Array.isArray(raw?.unknowns) ? raw.unknowns.map(String).slice(0, 8) : [],
    notes: Array.isArray(raw?.notes) ? raw.notes.map(String).slice(0, 8) : [],
  };
}

export function allTerminals(spec: CircuitSpec): string[] {
  const out: string[] = [];
  for (const c of spec.components) for (const t of terminalsFor(c.type)) out.push(`${c.id}.${t}`);
  return out;
}
