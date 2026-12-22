import * as THREE from 'three';
import { buildersA } from './partsA';
import { buildersB } from './partsB';
import { buildersC } from './partsC';
import { buildersD } from './partsD';
import { buildersE } from './partsE';
import type { ComponentType } from '../types';
import { hasGlbModel, buildGlbComponent } from './glbRegistry';

export type BuilderFn = (id: string, label: string) => THREE.Group;

export const BUILDERS: Record<string, BuilderFn> = {
  ...buildersA,
  ...buildersB,
  ...buildersC,
  ...buildersD,
  ...buildersE,
};

export function genericBuilder(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(3, 1.2, 2),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.18 }),
  );
  body.position.y = 0.8;
  body.name = 'generic-body';
  g.add(body);
  // Tapa y franja de identificación: se lee como un módulo, no como una caja.
  const top = new THREE.Mesh(
    new THREE.BoxGeometry(2.45, 0.14, 1.45),
    new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.4, metalness: 0.3 }),
  );
  top.position.y = 1.47;
  g.add(top);
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.05, 0.2),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.5, roughness: 0.4 }),
  );
  stripe.position.set(0, 1.55, 0.4);
  g.add(stripe);
  const legMat = new THREE.MeshStandardMaterial({ color: 0xe9eef5, roughness: 0.26, metalness: 0.72 });
  for (const x of [-1.2, 1.2]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.4, 12), legMat);
    leg.position.set(x, -0.1, 0);
    leg.name = 'generic-leg';
    g.add(leg);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 14), legMat);
    pad.position.set(x, 0.55, 0);
    g.add(pad);
  }
  // Etiqueta flotante para que el estudiante sepa qué pieza es.
  if (label.trim()) {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 64;
    const ctx = cv.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#fffdf6';
      ctx.fillRect(0, 0, 256, 64);
      ctx.strokeStyle = '#2a2118';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 248, 56);
      ctx.fillStyle = '#221a12';
      ctx.font = '800 34px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label.slice(0, 16), 128, 34);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }),
    );
    sprite.scale.set(1.9, 0.48, 1);
    sprite.position.set(0, 2.15, 0);
    sprite.renderOrder = 999;
    g.add(sprite);
  }
  g.userData = { componentId: id, type: 'generic', label };
  return g;
}

/**
 * Escalado de precisión: ajusta la separación entre patas de cada modelo al pitch
 * entero de la protoboard (1 unidad = 1 agujero) sin reconstruir cada modelo.
 * LED/diodo/capacitores y el set B ya traen patas enteras desde el builder.
 */
const LEG_SNAP: Record<string, { sx?: number; sz?: number }> = {
  transistor: { sx: 1 / 0.9 },
  'chip-dip': { sx: 1 / 1.1 },
  buzzer: { sx: 1.25 },
  'dc-motor': { sx: 1.25 },
  'seven-segment': { sx: 1.25 },
  lcd1602: { sx: 1.25 },
  generic: { sx: 1 / 1.2 },
};

export function buildComponentProcedural(type: ComponentType, id: string, label: string): THREE.Group {
  const builder = BUILDERS[type] ?? genericBuilder;
  let group: THREE.Group;
  try {
    group = builder(id, label);
    if (!group.userData?.componentId) group.userData = { ...(group.userData ?? {}), componentId: id, type, label };
  } catch {
    group = genericBuilder(id, label);
  }
  const snap = LEG_SNAP[type] ?? (builder === genericBuilder ? LEG_SNAP.generic : undefined);
  if (snap) group.scale.set(snap.sx ?? 1, 1, snap.sz ?? 1);
  return group;
}

/**
 * Construye un componente: solo el Arduino Uno intenta el GLB; el resto usa
 * el modelo procedural. Nunca lanza: si el GLB falla, cae al procedural.
 */
export async function buildComponent(
  type: ComponentType,
  id: string,
  label: string,
): Promise<THREE.Group> {
  if (hasGlbModel(type)) {
    try {
      const glb = await buildGlbComponent(type, id, label);
      if (glb) return glb;
    } catch {
      // cae al procedural
    }
  }
  return buildComponentProcedural(type, id, label);
}
