// Mide los 20 modelos 3D: conteo de meshes, tamaño y posición de patas bajo la board.
// Se ejecuta con bun (stubs mínimos de DOM para canvas).
// Stub encadenable: cualquier método devuelve el propio stub (soporta createLinearGradient().addColorStop())
const ctxStub: any = new Proxy(function () {}, {
  get: (_t, p) => (typeof p === 'string' ? () => ctxStub : undefined),
  set: () => true,
});
(globalThis as any).document = {
  createElement: () => ({ width: 256, height: 80, getContext: () => ctxStub }),
};

const THREE = await import('three');
const { BUILDERS, buildComponentProcedural, hasGlbModel } = await import('../src/three/registry');
const { GLB_MODELS, loadGlbModel } = await import('../src/three/glbRegistry').catch(() => ({ GLB_MODELS: {}, loadGlbModel: async () => null }));

const types = Object.keys(BUILDERS).sort();
console.log('builders:', types.length);

for (const type of types) {
  try {
    const g = buildComponentProcedural(type as any, 'X1', 'X1 · test');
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
    const uniqLegs = [...new Set(legs)];
    // Criterio correcto: las DIFERENCIAS entre patas deben ser enteras (el origen puede ir fraccional)
    const offGrid =
      uniqLegs.length > 1 &&
      (() => {
        const pts = uniqLegs.map((s) => s.split(',').map(Number));
        const [x0, z0] = pts[0];
        return pts.some(
          ([lx, lz]) => Math.abs(lx - x0 - Math.round(lx - x0)) > 0.22 || Math.abs(lz - z0 - Math.round(lz - z0)) > 0.22,
        );
      })();
    const glbTag = hasGlbModel(type as any) ? 'GLB' : '---';
    console.log(
      `${type.padEnd(24)} meshes=${String(meshes).padStart(3)} size=${size.x.toFixed(1)}x${size.y.toFixed(1)}x${size.z.toFixed(1)} minY=${box.min.y.toFixed(2)} ${offGrid ? 'OFF-GRID!' : 'OK-REJILLA'} [${glbTag}] patas=[${uniqLegs.join(' ')}]`,
    );
  } catch (e: any) {
    console.log(`${type} ERROR: ${String(e?.message || e).slice(0, 160)}`);
  }
}
