import type { CircuitComponent, CircuitSpec, ComponentType } from '../types';
import { applyCircuitActions, type AppliedActionResult, type CircuitAction } from './circuitActions';

/**
 * Parser local en español: interpreta comandos de edición sin gastar IA.
 * Funciona como respaldo instantáneo cuando /api/chat falla o tarda, y como
 * atajo para los casos más comunes ("agrega un LED verde", "quita R2",
 * "conecta D2 con GND", "cambia R1 a 470").
 *
 * Devuelve null si no hay una orden de edición clara (pregunta normal).
 */

const stripAccents = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const TYPE_WORDS: [RegExp, ComponentType][] = [
  [/\b(resistencia|resistor|resistencias)\b/, 'resistor'],
  [/\b(led)\b/, 'led'],
  [/\b(diodo)\b/, 'diode'],
  [/\b(capacitor electrolitico|condensador electrolitico)\b/, 'capacitor-electrolytic'],
  [/\b(capacitor ceramico|condensador ceramico|capacitor|condensador)\b/, 'capacitor-ceramic'],
  [/\b(bateria 9v|pila 9v)\b/, 'battery-9v'],
  [/\b(pila aa|bateria aa)\b/, 'battery-aa'],
  [/\b(bateria|pila|fuente)\b/, 'battery-9v'],
  [/\b(pulsador|boton)\b/, 'pushbutton'],
  [/\b(potenciometro)\b/, 'potentiometer'],
  [/\b(interruptor deslizante)\b/, 'slide-switch'],
  [/\b(interruptor|switch)\b/, 'slide-switch'],
  [/\b(nano)\b/, 'arduino-nano'],
  [/\b(arduino)\b/, 'arduino-uno'],
  [/\b(chip|circuito integrado|555|dip)\b/, 'chip-dip'],
  [/\b(transistor)\b/, 'transistor'],
  [/\b(rele|relay)\b/, 'relay'],
  [/\b(buzzer|zumbador)\b/, 'buzzer'],
  [/\b(servo|servomotor)\b/, 'servo'],
  [/\b(motor paso a paso|stepper)\b/, 'generic'], // aún sin tipo: cae a generic visible
  [/\b(motor)\b/, 'dc-motor'],
  [/\b(ultrasonico|ultrasónico|hcsr04|hc-sr04)\b/, 'ultrasonic'],
  [/\b(lcd|pantalla|display)\b/, 'lcd1602'],
  [/\b(display 7 segmentos|7 segmentos|siete segmentos)\b/, 'seven-segment'],
  [/\b(fotorresistencia|fotoresistencia|ldr)\b/, 'ldr'],
  [/\b(led rgb|rgb led|rgb)\b/, 'rgb-led'],
  [/\b(modulo mosfet|mosfet|driver mosfet)\b/, 'mosfet-module'],
  [/\b(disco piezo|piezoelectrico|piezo)\b/, 'piezo-disc'],
  [/\b(ds18b20|sonda de temperatura|sensor de temperatura)\b/, 'ds18b20'],
];

function typeFromText(norm: string): ComponentType | null {
  // Orden de longitud: la frase más específica primero (ej. display 7 segmentos > display)
  const hits = TYPE_WORDS
    .map(([re, t]) => ({ re, t, m: norm.match(re) }))
    .filter((h) => h.m);
  if (!hits.length) return null;
  hits.sort((a, b) => (b.m![0]?.length ?? 0) - (a.m![0]?.length ?? 0));
  return hits[0].t;
}

const VALUE_RE = /(\d+(?:[.,]\d+)?\s*(?:kΩ|MΩ|mΩ|Ω|kohm|ohmios|ohms|ohm|voltios|volt|v)?|\b(rojo|verde|azul|amarillo|blanco|naranja|morado|violeta)\b)/i;

function findById(spec: CircuitSpec, normRaw: string): CircuitComponent | undefined {
  const m = normRaw.match(/\b([a-z]+\d+)\b/i);
  if (!m) return undefined;
  const id = m[1].toUpperCase();
  return spec.components.find((c) => c.id.toUpperCase() === id);
}

function findCompForType(spec: CircuitSpec, type: ComponentType): CircuitComponent | undefined {
  const found = spec.components.filter((c) => c.type === type);
  return found.length === 1 ? found[0] : undefined;
}


function valueNear(q: string): string | null {
  const m = q.match(VALUE_RE);
  if (!m) return null;
  return m[0].trim().replace(/\s+/g, ' ');
}

export function parseLocalCommand(question: string, spec: CircuitSpec): AppliedActionResult | null {
  const raw = String(question || '').trim();
  if (!raw) return null;
  const norm = stripAccents(raw);

  // ¿Es una orden de edición? Preguntas ("¿cuánto…?") van al chat normal.
  const isQuestion = /^(cuanto|que pasa|por que|cuál|cual|como|dime|explica)/.test(norm)
    || (/\?$/.test(raw) && !/\b(agrega|añade|quita|elimina|cambia|conecta|desconecta|pon|borra)\b/.test(norm));
  if (isQuestion && !/\b(agrega|añade|quita|elimina|borra|cambia|conecta|desconecta|pon)\b/.test(norm))
    return null;

  const actions: CircuitAction[] = [];

  // --- Quitar / borrar componente o cable ---
  if (/\b(quita|elimina|borra|remueve|saca)\b/.test(norm)) {
    const comp = findById(spec, norm);
    if (comp) actions.push({ op: 'remove', target: comp.id });
    else {
      const type = typeFromText(norm);
      const c2 = type ? findCompForType(spec, type) : undefined;
      if (c2) actions.push({ op: 'remove', target: c2.id });
    }
  }

  // --- Agregar componente (con conexión opcional) ---
  if (/\b(agrega|anade|pon|pone|ponle|coloca|instala|suma)\b/.test(norm) && !/quita|elimina|borra|cambia/.test(norm)) {
    const type = typeFromText(norm);
    if (type) {
      const value = valueNear(raw) || undefined;
      const action: Extract<CircuitAction, { op: 'add' }> = { op: 'add', type, value };
      // "agrega un LED verde conectado a GND" / "conectado a R1"
      const conn = raw.match(/conectad[oa]\s+(?:a|con|en)\s+([A-Za-z]+\d+(?:\.[A-Za-z0-9+-]+)?|GND|VCC|5V|\+|-)/i);
      if (conn) action.connectTo = conn[1];
      actions.push(action);
    }
  }

  // --- Cambiar valor ---
  const SET_VERB = /\b(cambia|cambiar|pon|pone|ponle|usa|utiliza|sube|baja|prueba|hazlo|deja|queda|ajusta)\b/;
  if (SET_VERB.test(norm) && !actions.length) {
    const comp = findById(spec, norm) ?? (() => {
      const t = typeFromText(norm);
      return t ? findCompForType(spec, t) : undefined;
    })();
    if (comp) {
      const value = valueNear(raw.replace(new RegExp(`\\b${comp.id}\\b`, 'i'), ' '));
      if (value) actions.push({ op: 'setValue', target: comp.id, value });
      else {
        // Cambio textual sin número: "cambia el LED a verde"
        const color = raw.match(/\b(rojo|verde|azul|amarillo|blanco|naranja|morado|violeta)\b/i);
        if (color) actions.push({ op: 'setValue', target: comp.id, value: color[1] });
      }
    }
  }

  // --- Conectar / desconectar dos terminales ---
  if (/\b(conecta|conecta|une|desconecta)\b/.test(norm) && !actions.length) {
    const isDis = /\b(desconecta)\b/.test(norm);
    const ids = norm.match(/\b([a-z]+\d+)\b/g) ?? [];
    // terminales explícitos: "D1.+" "R1.A" "U1.5V"
    const eps = raw.match(/\b([A-Za-z]+\d+\.[A-Za-z0-9+-]+)/g) ?? [];
    let from = '';
    let to = '';
    if (eps.length >= 2) { from = eps[0]!; to = eps[1]!; }
    else if (ids.length >= 2) { from = ids[0]!.toUpperCase(); to = ids[1]!.toUpperCase(); }
    else if (eps.length === 1 && /\bgnd\b/i.test(raw)) { from = eps[0]; to = 'GND'; }
    else if (eps.length === 1 && /\b(5v|vcc)\b/i.test(raw)) { from = eps[0]; to = raw.match(/\b(5V|VCC)\b/i)?.[1] ?? '5V'; }
    if (from && to) {
      actions.push(isDis
        ? { op: 'disconnect', from, to }
        : { op: 'connect', from, to });
    }
  }

  if (!actions.length) return null;
  return applyCircuitActions(spec, actions);
}

export function localCommandLabels(spec: CircuitSpec): string[] {
  if (!spec.components.length) return [];
  const first = spec.components.find((c) => c.type === 'resistor');
  const led = spec.components.find((c) => c.type === 'led');
  const out: string[] = [];
  if (led) out.push('Agrega un LED verde en paralelo');
  if (first) out.push(`Cambia ${first.id} a 470 Ω`);
  out.push('Quita el pulsador');
  return out.slice(0, 3);
}
