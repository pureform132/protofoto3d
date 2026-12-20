// Mide los 20 modelos 3D: conteo de meshes, tamaño y posición de patas bajo la board.
// Se ejecuta con bun (stubs mínimos de DOM para canvas).
const ctxStub: any = new Proxy(
  {},
  {
    get: (_t, p) => {
      if (p === 'canvas') return undefined;
      return (..._a: any[]) => ({ width: 10 });
    },
    set: () => true,
  },
);
(globalThis as any).document = {
  createElement: () => ({ width: 256, height: 80, getContext: () => ctxStub }),
};

const THREE = await import('three');
const { BUILDERS } = await import('../src/three/registry');

const types = Object.keys(BUILDERS).sort();
console.log('builders:', types.length);

for (const type of types) {
  try {
    const g = BUILDERS[type]('X1', 'X1 test');
    g.updateMatrixWorld(true);
    let meshes = 0;
    const box = new THREE.Box3();
    const legs: string[] = [];
    g.traverse((obj: any) => {
      if (!obj.isMesh) return;
      meshes++;
      const geo = obj.geometry;
      geo.computeBoundingBox();
      const wb = geo.boundingBox.clone().applyMatrix4(obj.matrixWorld);
      box.union(wb);
      if (wb.min.y < -0.08) {
        const cx = (wb.min.x + wb.max.x) / 2;
        const cz = (wb.min.z + wb.max.z) / 2;
        legs.push(`${cx.toFixed(2)},${cz.toFixed(2)}`);
      }
    });
    const size = new THREE.Vector3();
    box.getSize(size);
    console.log(
      `${type.padEnd(24)} meshes=${String(meshes).padStart(3)} size=${size.x.toFixed(1)}x${size.y.toFixed(1)}x${size.z.toFixed(1)} minY=${box.min.y.toFixed(2)} patas=[${[...new Set(legs)].join(' ')}]`,
    );
  } catch (e: any) {
    console.log(`${type} ERROR: ${String(e?.message || e).slice(0, 160)}`);
  }
}
