import * as THREE from 'three';
import { buildersA } from './partsA';
import { buildersB } from './partsB';
import { buildersC } from './partsC';
import { buildersD } from './partsD';
import type { ComponentType } from '../types';

export type BuilderFn = (id: string, label: string) => THREE.Group;

export const BUILDERS: Record<string, BuilderFn> = {
  ...buildersA,
  ...buildersB,
  ...buildersC,
  ...buildersD,
};

export function genericBuilder(id: string, label: string): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(3, 1.2, 2),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.15 }),
  );
  body.position.y = 0.8;
  body.name = 'generic-body';
  g.add(body);
  const legMat = new THREE.MeshStandardMaterial({ color: 0xb8bec9, roughness: 0.35, metalness: 0.8 });
  for (const x of [-1.2, 1.2]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.4, 8), legMat);
    leg.position.set(x, -0.1, 0);
    g.add(leg);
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

export function buildComponent(type: ComponentType, id: string, label: string): THREE.Group {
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
