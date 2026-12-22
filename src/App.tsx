import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Box, Calculator, Camera, Check, ChevronRight, Copy, Cpu, Download,
  ImagePlus, Info, Lightbulb, MessageCircle, Play, Plus, RefreshCw, RotateCw, Send, Sparkles, Square,
  Trash2, X, Zap, Maximize2, Minimize2,
} from 'lucide-react';
import type { CircuitComponent, CircuitSpec, ComponentType, SolveResult } from './types';
import {
  COMPONENT_LABELS, COMPONENT_TYPES, allTerminals, defaultComponent, endpointLabel,
  formatCurrent, formatOhms, formatPower, formatVolts, friendlyTerminal, nextComponentId,
  normalizeCircuit, parseEndpoint, parseOhms, parseVolts, terminalsFor,
} from './lib/electric';
import { solveCircuit } from './lib/solver';
import { layoutCircuit, makeSteps, type Placement } from './lib/layout';
import { demoCircuit } from './lib/demo';
import { applyCircuitActions, type AppliedActionResult } from './lib/circuitActions';
import { parseLocalCommand } from './lib/localCommands';
import Markdown from './Markdown';
type SceneHandle = {
  setScene: (...args: any[]) => void;
  setAutoRotate: (v: boolean) => void;
  resetView: () => void;
  dispose: () => void;
  dropComponent?: (id: string) => void;
  resize?: () => void;
};

interface ChatMsg { role: 'user' | 'assistant'; text: string }

const AGENT_MSGS = [
  'Agente de visión: leyendo tu circuito…',
  '20 agentes 3D: identificando componentes…',
  'Agente de topología: siguiendo cables y cruces…',
  'Solver físico: preparando voltaje, corriente y potencia…',
  'Agentes de armado: ubicando todo en la protoboard…',
];

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

async function fileToDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      i.src = url;
    });
    // 1024 px basta para leer valores y esquemas, y acelera la visión (menos tokens).
    const max = 1024;
    const scale = Math.min(1, max / Math.max(img.width || max, img.height || max));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return url;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function escapeRegExp(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function tryWhatIf(q: string, spec: CircuitSpec): { spec: CircuitSpec; msg: string } | null {
  if (!/cambi|pon|pone|ponle|usa|utiliza|sube|baja|prueba|qué pasa si|que pasa si|hazlo/i.test(q)) return null;
  let comp: CircuitComponent | undefined = [...spec.components]
    .sort((a, b) => b.id.length - a.id.length)
    .find((c) => new RegExp(`\\b${escapeRegExp(c.id)}\\b`, 'i').test(q));
  if (!comp) {
    const wordMap: [RegExp, ComponentType][] = [
      [/resistencia/i, 'resistor'], [/potenciómetro|potenciometro/i, 'potentiometer'],
      [/led/i, 'led'], [/arduino/i, 'arduino-uno'], [/bater|pila|fuente/i, 'battery-9v'],
    ];
    for (const [re, type] of wordMap) {
      if (re.test(q)) {
        const found = spec.components.filter((c) => c.type === type);
        if (found.length === 1) { comp = found[0]; break; }
      }
    }
  }
  if (!comp) return null;
  const cleanQ = q.replace(new RegExp(escapeRegExp(comp.id), 'ig'), ' ');
  const m = cleanQ.match(/(\d+(?:[.,]\d+)?)\s*(kΩ|MΩ|mΩ|Ω|kohm|ohmios|ohms|ohm|voltios|v)?/i);
  if (!m) return null;
  const isVolt = /v/i.test(m[2] || '') || /volt/i.test(q);
  const next = clone(spec);
  const target = next.components.find((c) => c.id === comp!.id)!;
  let desc = '';
  if ((target.type === 'resistor' || target.type === 'potentiometer') && !isVolt) {
    const ohms = parseOhms(m[0]);
    if (!ohms) return null;
    target.ohms = ohms;
    target.value = formatOhms(ohms);
    desc = `${target.id} quedó en ${formatOhms(ohms)}`;
  } else if (['battery-9v', 'battery-aa', 'arduino-uno'].includes(target.type)) {
    const volts = parseVolts(m[1]);
    if (volts === undefined) return null;
    target.volts = volts;
    target.value = formatVolts(volts);
    desc = `${target.id} quedó en ${formatVolts(volts)}`;
  } else if (target.type === 'led' && isVolt) {
    const vf = parseVolts(m[1]);
    if (vf === undefined || vf <= 0 || vf > 6) return null;
    target.vf = vf;
    target.value = `LED ${vf}V`;
    desc = `${target.id} quedó con caída de ${vf}V`;
  } else {
    return null;
  }
  const s = solveCircuit(next);
  const main = s.ok
    ? `Nuevo cálculo: corriente total ${s.totalCurrent !== null ? formatCurrent(s.totalCurrent) : '—'}${s.equivalentOhms ? `, resistencia equivalente ${formatOhms(s.equivalentOhms)}` : ''}${s.totalPower !== null ? ` y potencia total ${formatPower(s.totalPower)}` : ''}.`
    : 'Ojo: el circuito quedó no resoluble. Revisa las conexiones y alertas.';
  return { spec: next, msg: `Listo: ${desc}. ${main}${s.warnings[0] ? `\n⚠️ ${s.warnings[0]}` : ''}` };
}

function localAnswer(q: string, spec: CircuitSpec, solve: SolveResult): string {
  const mentioned = [...spec.components]
    .sort((a, b) => b.id.length - a.id.length)
    .find((c) => new RegExp(`\\b${escapeRegExp(c.id)}\\b`, 'i').test(q));
  if (mentioned && solve.results[mentioned.id]) {
    const r = solve.results[mentioned.id];
    return `${mentioned.id} (${mentioned.type}${mentioned.value ? `, ${mentioned.value}` : ''}): ${r.calculable
      ? `le caen ${formatVolts(r.voltage)}, pasan ${formatCurrent(r.current)} y disipa ${formatPower(r.power)}.${r.note ? ` ${r.note}.` : ''}`
      : `no es calculable con Ohm simple en este prototipo (${r.note || 'carga activa/digital'}). Su voltaje estimado en terminales es ${formatVolts(r.voltage)}.`}`;
  }
  if (solve.ok) {
    const entries = Object.values(solve.results).filter((r) => r.calculable && r.power > 0);
    const max = entries.sort((a, b) => b.power - a.power)[0];
    return `Respuesta rápida con el solver: la fuente entrega ${solve.totalCurrent !== null ? formatCurrent(solve.totalCurrent) : '—'}${solve.equivalentOhms ? ` y la resistencia equivalente es ${formatOhms(solve.equivalentOhms)}` : ''}. ` +
      `${max ? `El que más potencia consume es ${max.id} con ${formatPower(max.power)}.` : ''} ` +
      `${solve.warnings[0] || 'No veo alertas de seguridad en este circuito.'} Prueba preguntar: “qué pasa si cambio R1 a 1 kΩ”.`;
  }
  return `Ahora no puedo calcular este circuito: ${solve.warnings.join(' ') || 'revisa fuentes y conexiones.'} Primero confirma los componentes en la sección “Confirma tu circuito”.`;
}

export default function App() {
  const [spec, setSpec] = useState<CircuitSpec>(() => clone(demoCircuit));
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [instruction, setInstruction] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [agentIdx, setAgentIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [aiMissing, setAiMissing] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [selectedComp, setSelectedComp] = useState<string | null>('D1');
  const [selectedConn, setSelectedConn] = useState<string | null>(null);
  const [doneSteps, setDoneSteps] = useState<Record<string, boolean>>({});
  const [autoRotate, setAutoRotate] = useState(false);
  const [bigText, setBigText] = useState(false);
  const [tourIndex, setTourIndex] = useState<number | null>(null);
  const [sceneError, setSceneError] = useState<string | null>(null);
  const [addType, setAddType] = useState<ComponentType>('resistor');
  const [chat, setChat] = useState<ChatMsg[]>([
    { role: 'assistant', text: '¡Hola! Soy tu circuito. Estoy viendo el ejemplo de un LED con pulsador. Pídeme un cambio —“agrega un LED verde”, “quita R1”, “cambia el LED a azul”— o pregúntame “¿qué pasa si cambio R1 a 1 kΩ?” y recalculo todo al instante.' },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<CircuitSpec[]>([]);
  const [future, setFuture] = useState<CircuitSpec[]>([]);

  const fileRef = useRef<HTMLInputElement>(null);
  const sceneWrapRef = useRef<HTMLDivElement>(null);
  // Evita que la página salte al chat en la primera pintura (solo al conversar).
  const chatAutoScroll = useRef(false);
  const sceneRef = useRef<SceneHandle | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const [mobileFs, setMobileFs] = useState(false);

  useEffect(() => {
    const onResize = () => sceneRef.current?.resize?.();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const placed: Placement = useMemo(() => layoutCircuit(spec), [spec]);
  const steps = useMemo(() => makeSteps(spec, placed), [spec, placed]);
  const solve = useMemo(() => solveCircuit(spec), [spec]);
  const poweredIds = useMemo(() => {
    const s = new Set<string>();
    for (const c of spec.components) {
      const r = solve.results[c.id];
      if ((c.type === 'led' || c.type === 'seven-segment') && r && Math.abs(r.current) > 5e-4) s.add(c.id);
    }
    return s;
  }, [spec, solve]);
  const poweredKey = [...poweredIds].join(',');
  const sourceComp = spec.components.find((c) => ['battery-9v', 'battery-aa', 'arduino-uno'].includes(c.type));
  const terms = useMemo(() => allTerminals(spec), [spec]);
  const doneCount = steps.filter((s) => doneSteps[s.id]).length;

  // Ciclo de mensajes de agentes mientras la IA trabaja
  useEffect(() => {
    if (!analyzing) return;
    setAgentIdx(0);
    const id = window.setInterval(() => setAgentIdx((i) => (i + 1) % AGENT_MSGS.length), 1500);
    return () => window.clearInterval(id);
  }, [analyzing]);

  // Escena 3D (una vez, con carga diferida para que el móvil abra rápido)
  useEffect(() => {
    let cancelled = false;
    let scene: SceneHandle | null = null;
    void import('./three/BreadboardScene')
      .then(({ BreadboardScene }) => {
        if (cancelled || !sceneWrapRef.current) return;
        try {
          const created = new BreadboardScene(sceneWrapRef.current, {
            onSelectComponent: (id) => { setSelectedComp(id); setSelectedConn(null); },
            onSelectConnection: (id) => { setSelectedConn(id); setSelectedComp(null); },
          }) as unknown as SceneHandle;
          scene = created;
          sceneRef.current = created;
          created.setScene(clone(demoCircuit), layoutCircuit(demoCircuit), new Set(['D1']), 'D1', null, solveCircuit(demoCircuit).results);
        } catch (e) {
          setSceneError(e instanceof Error ? e.message : 'Tu dispositivo no pudo iniciar WebGL para el 3D.');
        }
      })
      .catch(() => setSceneError('No se pudo cargar el motor 3D (Three.js).'));
    return () => { cancelled = true; scene?.dispose(); if (sceneRef.current === scene) sceneRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneRef.current?.setScene(spec, placed, poweredIds, selectedComp, selectedConn, solve.results);
    // poweredKey representa el cambio real de encendidos
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec, placed, selectedComp, selectedConn, poweredKey]);

  useEffect(() => { sceneRef.current?.setAutoRotate(autoRotate); }, [autoRotate]);
  useEffect(() => {
    if (!chatAutoScroll.current) { chatAutoScroll.current = true; return; }
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [chat, chatBusy]);

  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  // Al terminar el tour (o al avanzar), marcar el paso como hecho sin tocar el estado del tour
  const autoCheckStep = (stepId: string) => {
    setDoneSteps((d) => (d[stepId] ? d : { ...d, [stepId]: true }));
  };

  // Tour guiado: avanza solo por los pasos de armado resaltando en el 3D
  useEffect(() => {
    if (tourIndex === null) return;
    const step = steps[tourIndex];
    if (!step) { setTourIndex(null); return; }
    if (step.componentId) {
      setSelectedComp(step.componentId);
      setSelectedConn(null);
      sceneRef.current?.dropComponent?.(step.componentId);
    }
    if (step.connectionId) { setSelectedConn(step.connectionId); setSelectedComp(null); }
    if (step.kind === 'wire' && step.connectionId) autoCheckStep(step.id);
    if (tourIndex === 0) go('vista3d');
    const id = window.setTimeout(() => {
      setTourIndex((i) => (i === null || i >= steps.length - 1 ? null : i + 1));
    }, 2400);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourIndex, steps]);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Selecciona un archivo de imagen (foto o captura del circuito).'); return; }
    try {
      const url = await fileToDataUrl(file);
      setImageUrl(url);
      setError(null);
      setAiMissing(false);
    } catch {
      setError('No se pudo leer esa imagen. Prueba con otra foto.');
    }
  }

  async function analyze() {
    if (!imageUrl) {
      setError('Primero sube la foto de tu circuito. También puedes tocar “Ver ejemplo” para probarlo ya.');
      fileRef.current?.click();
      return;
    }
    setAnalyzing(true);
    setError(null);
    setAiMissing(false);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: imageUrl, instruction }),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data?.error || 'La IA no pudo analizar la imagen.') as Error & { code?: string };
        err.code = data?.code;
        throw err;
      }
      const normalized = normalizeCircuit(data.circuit ?? data);
      if (!normalized.components.length) throw new Error('La IA no detectó componentes. Toma la foto más de frente y con buena luz.');
      setHistory([]);
      setFuture([]);
      setSpec(normalized);
      setDoneSteps({});
      setSelectedComp(normalized.components[0]?.id ?? null);
      setSelectedConn(null);
      setChat([{
        role: 'assistant',
        text: `¡Listo! Detecté ${normalized.components.length} componentes y ${normalized.connections.length} cables. Confirma valores en “Confirma tu circuito” (la IA a veces se equivoca leyendo). ${normalized.unknowns.length ? `No pude leer con seguridad: ${normalized.unknowns.join('; ')}.` : ''} Pregúntame lo que quieras sobre este circuito.`,
      }]);
      window.setTimeout(() => go('vista3d'), 120);
    } catch (e: any) {
      if (e?.code === 'AI_NOT_CONFIGURED') {
        setAiMissing(true);
        setError('La IA aún no está configurada en el servidor: falta GEMINI_API_KEY (o AI_API_KEY) en Vercel. Mientras tanto puedes probar el ejemplo o armar tu circuito a mano abajo — el 3D y los cálculos funcionan igual.');
      } else {
        setError(e instanceof Error ? e.message : 'Algo salió mal analizando la imagen.');
      }
    } finally {
      setAnalyzing(false);
    }
  }

  function loadDemo() {
    setHistory([]);
    setFuture([]);
    setSpec(clone(demoCircuit));
    setDoneSteps({});
    setSelectedComp('D1');
    setSelectedConn(null);
    setError(null);
    setChat([{ role: 'assistant', text: 'Cargué el ejemplo: Arduino 5V → pulsador → resistencia 220 Ω → LED → tierra. Prueba el “qué pasa si…” con R1.' }]);
    window.setTimeout(() => go('vista3d'), 80);
  }

  function pushHistory(prev: CircuitSpec) {
    setHistory((h) => [...h.slice(-29), clone(prev)]);
    setFuture([]);
  }

  function undoSpec() {
    if (!history.length) return;
    const prev = history[history.length - 1];
    setFuture([clone(spec), ...future].slice(0, 30));
    setHistory(history.slice(0, -1));
    setSpec(clone(prev));
    setSelectedComp(null);
    setSelectedConn(null);
  }

  function redoSpec() {
    if (!future.length) return;
    const [next, ...rest] = future;
    setHistory([...history.slice(-29), clone(spec)]);
    setFuture(rest);
    setSpec(clone(next));
    setSelectedComp(null);
    setSelectedConn(null);
  }

  function applyEditResult(next: AppliedActionResult, userText: string) {
    pushHistory(spec);
    setSpec(next.spec);
    setDoneSteps({});
    if (next.focusId) { setSelectedComp(next.focusId); setSelectedConn(null); }
    if (next.focusConnId) { setSelectedConn(next.focusConnId); setSelectedComp(null); }
    const s2 = solveCircuit(next.spec);
    const main = s2.ok
      ? `Nuevo cálculo: corriente total ${s2.totalCurrent !== null ? formatCurrent(s2.totalCurrent) : '—'}${s2.equivalentOhms ? ` · Req ${formatOhms(s2.equivalentOhms)}` : ''}${s2.totalPower !== null ? ` · potencia ${formatPower(s2.totalPower)}` : ''}.`
      : 'El circuito quedó sin cálculo todavía: revisa fuente y cables abajo.';
    const lines = [
      `Listo: ${next.applied.join('. ')}.`,
      main,
      ...(next.skipped.length ? next.skipped : []),
      ...(s2.warnings[0] ? [`⚠️ ${s2.warnings[0]}`] : []),
      '¿Seguimos? Puedes pedirme otro cambio o una pregunta.',
    ];
    setChat((m) => [...m, { role: 'assistant', text: lines.join('\n') }]);
    void userText;
  }

  function updateComp(id: string, patch: Partial<CircuitComponent>) {
    setSpec((s) => ({ ...s, components: s.components.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  }

  function changeCompType(comp: CircuitComponent, type: ComponentType) {
    const d = defaultComponent(type, spec.components.filter((x) => x.id !== comp.id));
    updateComp(comp.id, { type, name: comp.name, value: d.value, ohms: d.ohms, volts: d.volts, vf: d.vf });
  }

  function deleteComp(id: string) {
    pushHistory(spec);
    setSpec((s) => ({
      ...s,
      components: s.components.filter((c) => c.id !== id),
      connections: s.connections.filter((w) => parseEndpoint(w.from).compId !== id && parseEndpoint(w.to).compId !== id),
    }));
    if (selectedComp === id) setSelectedComp(null);
  }

  function deleteConnection(id: string) {
    pushHistory(spec);
    setSpec((s) => ({ ...s, connections: s.connections.filter((x) => x.id !== id) }));
    if (selectedConn === id) setSelectedConn(null);
  }

  function addComponent() {
    const comp = defaultComponent(addType, spec.components);
    const id = nextComponentId(addType, spec.components);
    setSpec((s) => ({ ...s, components: [...s.components, { ...comp, id, name: `${COMPONENT_LABELS[addType]} ${id}` }] }));
    setSelectedComp(id);
  }

  function updateConn(id: string, patch: Partial<{ from: string; to: string }>) {
    setSpec((s) => ({ ...s, connections: s.connections.map((w) => (w.id === id ? { ...w, ...patch } : w)) }));
  }

  function addConnection() {
    if (terms.length < 2) return;
    const id = `W${spec.connections.length + 1}_${Math.floor(Math.random() * 999)}`;
    setSpec((s) => ({ ...s, connections: [...s.connections, { id, from: terms[0], to: terms[1] }] }));
    setSelectedConn(id);
  }

  async function askQuestion(rawQ: string) {
    const q = rawQ.trim();
    if (!q || chatBusy) return;
    setChat((m) => [...m, { role: 'user', text: q }]);
    setChatInput('');

    // 1) Parser local instantáneo (sin IA): agrega/quita/cambia/conecta.
    const local = parseLocalCommand(q, spec);
    if (local) {
      applyEditResult(local, q);
      return;
    }

    const whatIf = tryWhatIf(q, spec);
    if (whatIf) {
      pushHistory(spec);
      setSpec(whatIf.spec);
      setDoneSteps({});
      setChat((m) => [...m, { role: 'assistant', text: whatIf.msg }]);
      return;
    }

    setChatBusy(true);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, circuit: spec, results: solve }),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok || !data?.answer) throw new Error('sin IA');
      // 2) La IA puede proponer acciones; el cliente las valida y aplica.
      const actions = Array.isArray(data.actions) ? data.actions : [];
      const applied = actions.length ? applyCircuitActions(spec, actions) : null;
      if (applied) {
        pushHistory(spec);
        setSpec(applied.spec);
        setDoneSteps({});
        if (applied.focusId) { setSelectedComp(applied.focusId); setSelectedConn(null); }
        if (applied.focusConnId) { setSelectedConn(applied.focusConnId); setSelectedComp(null); }
        const s2 = solveCircuit(applied.spec);
        const main = s2.ok
          ? `Nuevo cálculo: corriente total ${s2.totalCurrent !== null ? formatCurrent(s2.totalCurrent) : '—'}${s2.equivalentOhms ? ` · Req ${formatOhms(s2.equivalentOhms)}` : ''}${s2.totalPower !== null ? ` · potencia ${formatPower(s2.totalPower)}` : ''}.`
          : 'El circuito quedó sin cálculo todavía: revisa fuente y cables abajo.';
        const extra = [
          ...(applied.skipped.length ? applied.skipped : []),
          ...(s2.warnings[0] ? [`⚠️ ${s2.warnings[0]}`] : []),
        ];
        setChat((m) => [...m, {
          role: 'assistant',
          text: `${String(data.answer).trim()}\n\nHecho: ${applied.applied.join('. ')}.\n${main}${extra.length ? `\n${extra.join('\n')}` : ''}`,
        }]);
      } else {
        setChat((m) => [...m, { role: 'assistant', text: String(data.answer) }]);
      }
    } catch {
      // 3) Respaldo local reforzado: reintenta el parser (por si la IA no
      // interpretó un comando claro) y si no, responde con el solver.
      const retry = parseLocalCommand(q, spec);
      if (retry) {
        applyEditResult(retry, q);
      } else {
        setChat((m) => [...m, { role: 'assistant', text: localAnswer(q, spec, solve) }]);
      }
    } finally {
      setChatBusy(false);
    }
  }

  function buildGuide(): string {
    const lines: string[] = [
      'PROTOFOTO 3D — Guía de práctica',
      spec.title,
      '',
      'Materiales:',
      ...spec.components.map((c) => `- ${c.id} · ${c.name}${c.value ? ` (${c.value})` : ''}`),
      '',
      'Cálculos (verificados con solver):',
      `- Fuente: ${sourceComp ? `${sourceComp.id} ${sourceComp.value || formatVolts(solve.sourceVolts ?? 0)}` : 'sin fuente'}`,
      `- Resistencia equivalente: ${solve.equivalentOhms ? formatOhms(solve.equivalentOhms) : '—'}`,
      `- Corriente total: ${solve.totalCurrent !== null ? formatCurrent(solve.totalCurrent) : '—'}`,
      `- Potencia total: ${solve.totalPower !== null ? formatPower(solve.totalPower) : '—'}`,
      ...spec.components.map((c) => {
        const r = solve.results[c.id];
        return r?.calculable
          ? `- ${c.id}: ${formatVolts(r.voltage)}, ${formatCurrent(r.current)}, ${formatPower(r.power)}`
          : `- ${c.id}: no calculable con Ohm simple${r?.note ? ` (${r.note})` : ''}`;
      }),
      ...(solve.warnings.length ? ['', 'Alertas:', ...solve.warnings.map((w) => `- ${w}`)] : []),
      '',
      'Armado paso a paso:',
      ...steps.map((s, i) => `${i + 1}. ${s.text}`),
      ...(spec.unknowns.length ? ['', 'Datos que la IA no pudo leer:', ...spec.unknowns.map((u) => `- ${u}`)] : []),
    ];
    return lines.join('\n');
  }

  async function copyGuide() {
    try {
      await navigator.clipboard.writeText(buildGuide());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      downloadGuide();
    }
  }

  function downloadGuide() {
    const blob = new Blob([buildGuide()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'protofoto3d-guia.txt';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 800);
  }

  const firstResistor = spec.components.find((c) => c.type === 'resistor' || c.type === 'potentiometer');
  const quickQuestions = [
    'Dame el código Arduino de este circuito',
    'Agrega un LED verde en paralelo',
    firstResistor ? `¿Qué pasa si cambio ${firstResistor.id} a 1 kΩ?` : '¿Qué pasa si cambio la fuente a 9V?',
    '¿Cuál componente consume más potencia?',
    '¿Está protegido el LED?',
    'Explícame la ley de Ohm en este circuito',
  ];

  return (
    <div className={`app ${bigText ? 'bigText' : ''}`}>
      <header className="topbar">
        <div className="brand">
          <div className="brandIcon"><Zap size={20} /></div>
          <span className="resistorStrip" aria-hidden="true"><i /><i /><i /><i /></span>
          <div>
            <strong>ProtoFoto 3D</strong>
            <span>Foto → protoboard → cálculo</span>
          </div>
        </div>
        <button type="button" className={`bigBtn ${bigText ? 'active' : ''}`} onClick={() => setBigText((v) => !v)} aria-pressed={bigText} title="Letra grande">
          A<span>+</span>
        </button>
        <div className="topPill"><Cpu size={14} /> {spec.components.length} componentes · 26 modelos 3D</div>
      </header>

      <section className="hero">
        <h1>Tu práctica, <em>armada en 3D</em> desde una foto.</h1>
        <p>Sube el circuito que te dejaron, míralo en la protoboard paso a paso, calcula voltaje, corriente, ohmios y potencia, y pregúntale al circuito. Diseñado para el celular.</p>
        <div className="chips">
          <button type="button" onClick={() => go('foto')}>1 · Foto</button>
          <button type="button" onClick={() => go('vista3d')}>2 · 3D</button>
          <button type="button" onClick={() => go('confirmar')}>3 · Confirmar</button>
          <button type="button" onClick={() => go('calculos')}>4 · Cálculos</button>
          <button type="button" onClick={() => go('preguntar')}>5 · Preguntar</button>
        </div>
      </section>

      <main className="layout">
        {/* 1 · FOTO */}
        <section id="foto" className="card colLeft">
          <div className="cardHead">
            <span className="stepNum">1</span>
            <div>
              <h2>Sube tu circuito</h2>
              <p>Foto del papel, captura o esquema. Que se vea de frente y con luz.</p>
            </div>
          </div>

          <div
            className={`dropzone ${dragOver ? 'drag' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); void handleFile(e.dataTransfer.files?.[0]); }}
            onClick={() => fileRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileRef.current?.click(); }}
          >
            {imageUrl ? (
              <img src={imageUrl} alt="Tu circuito" className="previewImg" />
            ) : (
              <>
                <Camera size={34} />
                <strong>{dragOver ? 'Suelta la imagen aquí' : 'Toca para tomar o subir la foto'}</strong>
                <span>En el celular se abrirá tu cámara. También puedes arrastrar la imagen.</span>
              </>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => { void handleFile(e.target.files?.[0]); e.target.value = ''; }}
          />

          <label className="fieldLabel" htmlFor="note">¿Algo que la foto no muestra? <span>(opcional)</span></label>
          <input
            id="note"
            className="textInput"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="Ej.: LED rojo, fuente de 9V, R1 es de 1k…"
          />

          <button type="button" className="btnPrimary" onClick={() => void analyze()} disabled={analyzing}>
            <Sparkles size={19} />
            {analyzing ? 'Analizando con 20 agentes…' : 'Analizar foto y armar en 3D'}
          </button>

          {analyzing && (
            <div className="agentBox" aria-live="polite">
              <div className="agentRow"><span className="pulseDot" />{AGENT_MSGS[agentIdx]}</div>
              <div className="progressBar"><span /></div>
            </div>
          )}

          <div className="rowGap">
            <button type="button" className="btnGhost" onClick={loadDemo}>
              <Lightbulb size={17} /> Ver ejemplo
            </button>
            <button type="button" className="btnGhost" onClick={() => go('confirmar')}>
              <ImagePlus size={17} /> Armar a mano
            </button>
            {imageUrl && (
              <button type="button" className="btnGhost danger" onClick={() => { setImageUrl(null); }}>
                <X size={17} /> Quitar foto
              </button>
            )}
          </div>

          {error && (
            <div className={`alert ${aiMissing ? 'warn' : 'error'}`} role="alert">
              <AlertTriangle size={18} />
              <p>{error}</p>
            </div>
          )}
        </section>

        {/* 2 · 3D */}
        <section id="vista3d" className="card viewerCard">
          <div className="cardHead rowBetween">
            <div className="headLeft">
              <span className="stepNum">2</span>
              <div>
                <h2>Protoboard 3D</h2>
                <p>Arrastra para girar · pellizca para zoom · toca un componente</p>
              </div>
            </div>
            <div className="toolRow">
              <button type="button" className={`iconBtn ${autoRotate ? 'active' : ''}`} onClick={() => setAutoRotate((v) => !v)} aria-label="Rotación automática">
                <RotateCw size={18} />
              </button>
              <button type="button" className="iconBtn" onClick={() => sceneRef.current?.resetView()} aria-label="Reiniciar vista">
                <RefreshCw size={18} />
              </button>
              <button type="button" className={`iconBtn mobileOnly ${mobileFs ? 'active' : ''}`} onClick={() => setMobileFs((v) => !v)} aria-label={mobileFs ? 'Salir de pantalla completa' : 'Pantalla completa'}>
                {mobileFs ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
              </button>
            </div>
          </div>

          <div className={`sceneWrap${mobileFs ? ' mobileFs' : ''}`} ref={sceneWrapRef}>
            {sceneError && <div className="sceneFallback">No se pudo iniciar el 3D en este dispositivo: {sceneError}<br />Los cálculos y pasos siguen funcionando abajo.</div>}
            {poweredIds.size > 0 && (
              <div className="poweredBadge"><span className="ledDot" /> LED encendido</div>
            )}
            {selectedComp && (
              <div className="selBadge">
                {selectedComp}
                {solve.results[selectedComp]?.calculable
                  ? ` · ${formatVolts(solve.results[selectedComp].voltage)} · ${formatCurrent(solve.results[selectedComp].current)}`
                  : ''}
              </div>
            )}
            {selectedConn && (
              <div className="selBadge selConnBadge">
                {(() => {
                  const w = spec.connections.find((x) => x.id === selectedConn);
                  return w ? `${w.id}: ${endpointLabel(spec, w.from)} ↔ ${endpointLabel(spec, w.to)}` : selectedConn;
                })()}
                <button type="button" className="selConnDel" aria-label="Borrar este cable"
                  onClick={(e) => { e.stopPropagation(); deleteConnection(selectedConn); }}>
                  <Trash2 size={14} /> Borrar cable
                </button>
              </div>
            )}
          </div>

          <div className="legendRow">
            <span><i className="dot r" /> Toca un paso y míralo aquí</span>
            <span><i className="dot a" /> El aro ámbar marca el pin exacto</span>
            <span><Lightbulb size={13} /> El LED calculado brilla</span>
            <span>Coordenadas: x = columna (1–31) · y = fila (a–j)</span>
          </div>
        </section>

        {/* 3 · CONFIRMAR */}
        <section id="confirmar" className="card colLeft">
          <div className="cardHead">
            <span className="stepNum">3</span>
            <div>
              <h2>Confirma tu circuito</h2>
              <p>La IA a veces lee mal un valor. Revisa, edita y conecta. Todo se recalcula solo.</p>
            </div>
          </div>

          {spec.unknowns.length > 0 && (
            <div className="alert warn">
              <Info size={18} />
              <div>
                <strong>La IA no pudo leer esto con seguridad:</strong>
                <ul>{spec.unknowns.map((u, i) => <li key={i}>{u}</li>)}</ul>
              </div>
            </div>
          )}

          <div className="compList">
            {spec.components.map((c) => {
              const r = solve.results[c.id];
              const active = selectedComp === c.id;
              return (
                <div key={c.id} className={`compCard ${active ? 'active' : ''}`} onClick={() => { setSelectedComp(c.id); setSelectedConn(null); }}>
                  <div className="compTop">
                    <span className="compId">{c.id}</span>
                    <span className="compType">{COMPONENT_LABELS[c.type]}</span>
                    {c.confidence && c.confidence !== 'alta' && (
                      <span className={`confBadge ${c.confidence}`}>{c.confidence === 'baja' ? 'Revisa este valor' : 'Valor dudoso'}</span>
                    )}
                    <button type="button" className="miniBtn danger" aria-label={`Borrar ${c.id}`} onClick={(e) => { e.stopPropagation(); deleteComp(c.id); }}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <div className="compGrid">
                    <label>
                      <span>Nombre</span>
                      <input className="textInput small" value={c.name} onClick={(e) => e.stopPropagation()}
                        onChange={(e) => updateComp(c.id, { name: e.target.value })} />
                    </label>
                    <label>
                      <span>Tipo</span>
                      <select className="textInput small" value={c.type} onClick={(e) => e.stopPropagation()}
                        onChange={(e) => changeCompType(c, e.target.value as ComponentType)}>
                        {COMPONENT_TYPES.map((t) => <option key={t} value={t}>{COMPONENT_LABELS[t]}</option>)}
                      </select>
                    </label>
                    <label>
                      <span>Valor</span>
                      <input className="textInput small" value={c.value} onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const v = e.target.value;
                          updateComp(c.id, { value: v, ohms: parseOhms(v), volts: parseVolts(v) });
                        }} placeholder="220 Ω · 9V · Rojo" />
                    </label>
                  </div>
                  {r && (
                    <div className="compResult">
                      {r.calculable
                        ? <><b>{formatVolts(r.voltage)}</b><span>{formatCurrent(r.current)}</span><span>{formatPower(r.power)}</span></>
                        : <span className="muted">{r.note || 'Sin cálculo Ohm'}</span>}
                      {r.note && r.calculable && <em>{r.note}</em>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="addRow">
            <select className="textInput" value={addType} onChange={(e) => setAddType(e.target.value as ComponentType)} aria-label="Tipo a agregar">
              {COMPONENT_TYPES.map((t) => <option key={t} value={t}>{COMPONENT_LABELS[t]}</option>)}
            </select>
            <button type="button" className="btnGhost" onClick={addComponent}><Plus size={17} /> Agregar</button>
          </div>

          <h3 className="subHead">Cables <span>({spec.connections.length})</span></h3>
          <div className="connList">
            {spec.connections.map((w, i) => (
              <div key={w.id} className={`connRow ${selectedConn === w.id ? 'active' : ''}`}
                onClick={() => { setSelectedConn(w.id); setSelectedComp(null); }}>
                <span className="wireNum" style={{ background: wireDot(w.color, i) }}>{i + 1}</span>
                <select className="textInput small" value={w.from} onClick={(e) => e.stopPropagation()}
                  onChange={(e) => updateConn(w.id, { from: e.target.value })} aria-label="Desde">
                  {!terms.includes(w.from) && <option value={w.from}>{endpointLabel(spec, w.from)}</option>}
                  {terms.map((t) => <option key={t} value={t}>{endpointLabel(spec, t)}</option>)}
                </select>
                <ChevronRight size={16} className="arrowIcon" />
                <select className="textInput small" value={w.to} onClick={(e) => e.stopPropagation()}
                  onChange={(e) => updateConn(w.id, { to: e.target.value })} aria-label="Hacia">
                  {!terms.includes(w.to) && <option value={w.to}>{endpointLabel(spec, w.to)}</option>}
                  {terms.map((t) => <option key={t} value={t}>{endpointLabel(spec, t)}</option>)}
                </select>
                <button type="button" className="miniBtn danger" aria-label="Borrar cable"
                  onClick={(e) => { e.stopPropagation(); deleteConnection(w.id); }}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            {spec.connections.length === 0 && <p className="muted pad">Sin cables todavía. Agrega la fuente y conecta sus terminales.</p>}
          </div>
          <button type="button" className="btnGhost wide" onClick={addConnection} disabled={terms.length < 2}>
            <Plus size={17} /> Agregar cable
          </button>
          <p className="hintLine">Pines disponibles: {terms.slice(0, 14).join(' · ')}{terms.length > 14 ? '…' : ''} — {friendlyTerminal('GND')} es tierra.</p>
        </section>

        {/* 4 · CÁLCULOS */}
        <section id="calculos" className="card colLeft">
          <div className="cardHead">
            <span className="stepNum">4</span>
            <div>
              <h2>Cálculos verificados</h2>
              <p>Los calcula un solver físico, no la IA. Edita un valor arriba y esto se actualiza.</p>
            </div>
          </div>

          <div className="statGrid">
            <div className="stat">
              <span>Fuente</span>
              <strong>{solve.sourceVolts !== null ? formatVolts(solve.sourceVolts) : '—'}</strong>
              <small>{sourceComp ? `${sourceComp.id} · ${sourceComp.name}` : 'sin fuente detectada'}</small>
            </div>
            <div className="stat">
              <span>Resistencia equiv.</span>
              <strong>{solve.equivalentOhms ? formatOhms(solve.equivalentOhms) : '—'}</strong>
              <small>Req vista por la fuente</small>
            </div>
            <div className="stat">
              <span>Corriente total</span>
              <strong>{solve.totalCurrent !== null ? formatCurrent(solve.totalCurrent) : '—'}</strong>
              <small>sale de la fuente</small>
            </div>
            <div className="stat">
              <span>Potencia total</span>
              <strong>{solve.totalPower !== null ? formatPower(solve.totalPower) : '—'}</strong>
              <small>summada en cargas</small>
            </div>
          </div>

          <div className="calcList">
            {spec.components.map((c) => {
              const r = solve.results[c.id];
              if (!r) return null;
              return (
                <button key={c.id} type="button" className={`calcRow ${selectedComp === c.id ? 'active' : ''}`}
                  onClick={() => { setSelectedComp(c.id); setSelectedConn(null); go('vista3d'); }}>
                  <span className="compId">{c.id}</span>
                  <span className="calcName">{c.name}<small>{c.value}</small></span>
                  {r.calculable ? (
                    <span className="calcNums"><b>{formatVolts(r.voltage)}</b><span>{formatCurrent(r.current)}</span><span>{formatPower(r.power)}</span></span>
                  ) : (
                    <span className="muted right">{r.note || '—'}</span>
                  )}
                </button>
              );
            })}
          </div>

          {solve.warnings.map((w, i) => (
            <div key={i} className="alert warn"><AlertTriangle size={17} /><p>{w}</p></div>
          ))}
          {!solve.ok && spec.components.length > 0 && (
            <div className="alert error"><Info size={17} /><p>Sin cálculo todavía: agrega una batería/Arduino y conecta (+/5V y −/GND) con cables.</p></div>
          )}
          <p className="hintLine">En DC, el capacitor se comporta como abierto y los módulos digitales (sensores, pantallas, chips) no se calculan con Ohm simple: la app lo indica en vez de inventar.</p>
        </section>

        {/* 5 · PASOS */}
        <section id="pasos" className="card colLeft">
          <div className="cardHead rowBetween">
            <div className="headLeft">
              <span className="stepNum">5</span>
              <div>
                <h2>Ármalo paso a paso</h2>
                <p>Toca un paso para verlo resaltado en el 3D. Marca al terminar.</p>
              </div>
            </div>
            <div className="toolRow">
              <button type="button" className={`btnGhost small ${tourIndex !== null ? 'danger' : ''}`} onClick={() => setTourIndex(tourIndex !== null ? null : 0)}>
                {tourIndex !== null ? <><Square size={15} /> Detener</> : <><Play size={15} /> Armar conmigo</>}
              </button>
              <span className="progressPill">{doneCount}/{steps.length}</span>
            </div>
          </div>
          <div className="stepsProgress"><span style={{ width: `${steps.length ? (doneCount / steps.length) * 100 : 0}%` }} /></div>
          <div className="stepList">
            {steps.map((s, i) => {
              const done = !!doneSteps[s.id];
              const active = (s.componentId && selectedComp === s.componentId) || (s.connectionId && selectedConn === s.connectionId);
              return (
                <div key={s.id} className={`stepRow ${done ? 'done' : ''} ${active ? 'active' : ''}`}
                  onClick={() => {
                    if (s.componentId) { setSelectedComp(s.componentId); setSelectedConn(null); }
                    if (s.connectionId) { setSelectedConn(s.connectionId); setSelectedComp(null); }
                  }}>
                  <button type="button" className="checkBtn" aria-label={done ? 'Desmarcar paso' : 'Marcar paso hecho'}
                    onClick={(e) => { e.stopPropagation(); setDoneSteps((d) => ({ ...d, [s.id]: !d[s.id] })); }}>
                    {done ? <Check size={16} /> : <span>{i + 1}</span>}
                  </button>
                  <span className="stepKind">{s.kind === 'place' ? <Box size={15} /> : <Zap size={15} />}</span>
                  <p>{s.text}</p>
                </div>
              );
            })}
            {steps.length === 0 && <p className="muted pad">Agrega componentes para generar los pasos.</p>}
          </div>

          <div className="rowGap">
            <button type="button" className="btnGhost" onClick={() => void copyGuide()}>
              {copied ? <Check size={17} /> : <Copy size={17} />} {copied ? '¡Copiado!' : 'Copiar guía'}
            </button>
            <button type="button" className="btnGhost" onClick={downloadGuide}>
              <Download size={17} /> Descargar guía
            </button>
          </div>
          <p className="hintLine">La guía incluye materiales, cálculos y pasos: lista para pegarle en tu reporte de práctica.</p>
        </section>

        {/* 6 · PREGUNTAR */}
        <section id="preguntar" className="card colLeft">
          <div className="cardHead">
            <span className="stepNum">6</span>
            <div>
              <h2>Pregúntale a tu circuito</h2>
              <p>Los “qué pasa si…” se recalculan con el solver al instante.</p>
            </div>
          </div>

          <div className="quickRow">
            {quickQuestions.map((q) => (
              <button key={q} type="button" className="chipBtn" onClick={() => void askQuestion(q)} disabled={chatBusy}>{q}</button>
            ))}
          </div>

          <div className="chatBox">
            {chat.map((m, i) => (
              <div key={i} className={`bubble ${m.role}`}>
                {m.role === 'assistant' ? <Markdown>{m.text}</Markdown> : m.text}
              </div>
            ))}
            {chatBusy && <div className="bubble assistant typing">Pensando<span>.</span><span>.</span><span>.</span></div>}
            <div ref={chatEndRef} />
          </div>

          <div className="rowGap" style={{ marginTop: 8 }}>
            <button type="button" className="btnGhost small" onClick={undoSpec} disabled={!history.length} aria-label="Volver antes del último cambio">
              ↩ Deshacer
            </button>
            <button type="button" className="btnGhost small" onClick={redoSpec} disabled={!future.length} aria-label="Repetir el cambio deshecho">
              Rehacer ↪
            </button>
            {selectedConn && (
              <button type="button" className="btnGhost small danger" onClick={() => deleteConnection(selectedConn)}>
                <Trash2 size={14} /> Borrar cable {selectedConn}
              </button>
            )}
          </div>

          <form className="chatForm" onSubmit={(e) => { e.preventDefault(); void askQuestion(chatInput); }}>
            <input
              className="textInput"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ej.: agrega un LED verde · cambia R1 a 470 Ω"
              aria-label="Pregunta o cambio del circuito"
            />
            <button type="submit" className="sendBtn" disabled={chatBusy || !chatInput.trim()} aria-label="Enviar pregunta">
              <Send size={18} />
            </button>
          </form>
          <p className="hintLine"><Calculator size={13} /> Prueba: “agrega un LED azul”, “quita el pulsador”, “cambia la fuente a 9V” o “¿cuánto consume D1?”.</p>
        </section>
      </main>

      <footer className="foot">
        <p>ProtoFoto 3D · Prototipo de hackathon — la IA lee, el solver calcula, tú confirmas. Verifica siempre polaridad y conexiones antes de energizar.</p>
      </footer>

      <nav className="bottomNav" aria-label="Secciones">
        <a href="#foto"><Camera size={20} /><span>Foto</span></a>
        <a href="#vista3d"><Box size={20} /><span>3D</span></a>
        <a href="#calculos"><Calculator size={20} /><span>Cálculos</span></a>
        <a href="#preguntar"><MessageCircle size={20} /><span>Preguntar</span></a>
      </nav>
    </div>
  );
}

function wireDot(color: string | undefined, i: number): string {
  const map: Record<string, string> = {
    rojo: '#ef4444', red: '#ef4444', negro: '#e5e7eb', amarillo: '#facc15',
    verde: '#22c55e', azul: '#3b82f6', naranja: '#f97316', blanco: '#f8fafc',
  };
  return map[(color || '').toLowerCase()] ?? ['#f97316', '#ef4444', '#eab308', '#22c55e', '#3b82f6'][i % 5];
}
