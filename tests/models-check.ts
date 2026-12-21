// Mide los modelos 3D procedurales y comprueba que cada pata visual caiga
// EXACTA en los offsets declarados en lib/layout.ts.
// Stub encadenable: cualquier método devuelve el propio stub.
const ctxStub: any = new Proxy(function () {}, {
  get: (_t, p) => (typeof p === 'string' ? () => ctxStub : undefined),
  set: () => true,
});
(globalThis as any).document = {
  createElement: () => ({ width: 256, height: 80, getContext: () => ctxStub }),
};

const THREE = await import('three');
const { BUILDERS, buildComponentProcedural } = await import('../src/three/registry');
const { legOffsetsFor } = await import('../src/lib/layout');

// Incluye 'generic' (componente desconocido): no está en BUILDERS, cae al builder genérico.
const types = [...Object.keys(BUILDERS).sort(), 'generic'];
console.log('modelos:', types.length);
let fails = 0;

for (const type of types) {
  try {
    const g = buildComponentProcedural(type as any, 'X1', 'X1 · test');
    g.updateMatrixWorld(true);
    let meshes = 0;
    const box = new THREE.Box3();
    const legs: { x: number; z: number }[] = [];
    g.traverse((obj: any) => {
      if (!obj.isMesh) return;
      meshes++;
      const geo = obj.geometry;
      geo.computeBoundingBox();
      const wb = geo.boundingBox.clone().applyMatrix4(obj.matrixWorld);
      box.union(wb);
      // Pata = malla que baja por debajo de la superficie de la placa.
      if (wb.min.y < -0.5) {
        legs.push({ x: (wb.min.x + wb.max.x) / 2, z: (wb.min.z + wb.max.z) / 2 });
      }
    });
    const size = new THREE.Vector3();
    box.getSize(size);

    // Deduplicar patas (misma x,z) y comparar con lo esperado por el layout.
    const uniq: { x: number; z: number }[] = [];
    for (const p of legs) {
      if (!uniq.some((q) => Math.abs(q.x - p.x) < 0.03 && Math.abs(q.z - p.z) < 0.03)) uniq.push(p);
    }
    const expected = legOffsetsFor(type);
    const missing = expected.filter(
      (e: any) => !uniq.some((u) => Math.abs(u.x - e.dx) < 0.03 && Math.abs(u.z - e.dz) < 0.03),
    );
    const extra = uniq.filter(
      (u) => !expected.some((e: any) => Math.abs(u.x - e.dx) < 0.03 && Math.abs(u.z - e.dz) < 0.03),
    );
    const ok = missing.length === 0 && extra.length === 0;
    if (!ok) fails++;
    console.log(
      `${type.padEnd(24)} meshes=${String(meshes).padStart(3)} size=${size.x.toFixed(1)}x${size.y.toFixed(1)}x${size.z.toFixed(1)} minY=${box.min.y.toFixed(2)} ${ok ? 'OK-PATAS' : 'MISMATCH!'}` +
        ` esperadas=[${expected.map((e: any) => `${e.dx},${e.dz}`).join(' ')}] visuales=[${uniq.map((u) => `${u.x.toFixed(2)},${u.z.toFixed(2)}`).join(' ')}]` +
        (missing.length ? ` FALTAN=[${missing.map((e: any) => `${e.dx},${e.dz}`).join(' ')}]` : '') +
        (extra.length ? ` SOBRAN=[${extra.map((u) => `${u.x.toFixed(2)},${u.z.toFixed(2)}`).join(' ')}]` : ''),
    );
  } catch (e: any) {
    fails++;
    console.log(`${type} ERROR: ${String(e?.message || e).slice(0, 160)}`);
  }
}

console.log(`\nTOTAL: fails=${fails}`);
if (fails > 0) process.exit(1);
