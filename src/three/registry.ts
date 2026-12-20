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

export function buildComponent(type: ComponentType, id: string, label: string): THREE.Group {
  const builder = BUILDERS[type] ?? genericBuilder;
  try {
    const group = builder(id, label);
    if (!group.userData?.componentId) group.userData = { ...(group.userData ?? {}), componentId: id, type, label };
    return group;
  } catch {
    return genericBuilder(id, label);
  }
}
