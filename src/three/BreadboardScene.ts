import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { CircuitComponent, CircuitSpec, ComponentResult } from '../types';
import { computeJumpers, terminalWorld, type Placement } from '../lib/layout';
import { terminalsFor } from '../lib/electric';
import { buildComponentProcedural } from './registry';

const WIRE_COLORS: Record<string, number> = {
  rojo: 0xef4444, red: 0xef4444, negro: 0x23272f, black: 0x23272f,
  amarillo: 0xfacc15, yellow: 0xfacc15, verde: 0x22c55e, green: 0x22c55e,
  azul: 0x3b82f6, blue: 0x3b82f6, naranja: 0xf97316, orange: 0xf97316,
  blanco: 0xf8fafc, white: 0xf8fafc, cafe: 0x92400e, marrón: 0x92400e, morado: 0xa855f7,
};

// Rejilla real de la protoboard: 1 unidad = 1 agujero (pitch).
const HOLE_COLS = Array.from({ length: 31 }, (_, i) => i - 15); // x=-15..15 → columnas 1..31
const FIELD_ROWS = [-6.5, -5.5, -4.5, -3.5, -2.5, 2.5, 3.5, 4.5, 5.5, 6.5];
const ROW_LETTERS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];

interface Callbacks {
  onSelectComponent?: (id: string) => void;
  onSelectConnection?: (id: string) => void;
}

export class BreadboardScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private envTexture: THREE.Texture | null = null;
  private dynamic = new THREE.Group();
  private poweredMats: THREE.MeshStandardMaterial[] = [];
  private glowSprites: { sprite: THREE.Sprite; base: number }[] = [];
  private flowMats: { mat: THREE.MeshStandardMaterial; phase: number }[] = [];
  private heatMats: { mat: THREE.MeshStandardMaterial; base: number; phase: number }[] = [];
  private compGroups = new Map<string, THREE.Group>();
  private wireMeshes = new Map<string, THREE.Mesh>();
  private glowTexture: THREE.CanvasTexture;
  private raf = 0;
  private clock = new THREE.Clock();
  private resizeObs: ResizeObserver;
  private downPos: { x: number; y: number } | null = null;
  private disposed = false;
  private raycaster = new THREE.Raycaster();
  private framedKey = '';
  private frameCenter = new THREE.Vector3(0, 0.4, 0);
  private frameDist = 33;
  // Animación de caída (tour "Armar conmigo"): la pieza baja a su agujero con rebote
  private dropAnim: { compId: string; group: THREE.Group; start: number; dur: number } | null = null;

  constructor(private container: HTMLElement, private callbacks: Callbacks = {}) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // Reflejos suaves y realistas: entorno de estudio preintegrado (PMREM).
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.32;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
    this.resetView(false);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 10;
    this.controls.maxDistance = 60;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.autoRotateSpeed = 1.1;
    this.controls.target.set(0, 0.4, 0);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x1b2740, 0.55);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.7);
    dir.position.set(14, 24, 10);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.left = -26; dir.shadow.camera.right = 26;
    dir.shadow.camera.top = 26; dir.shadow.camera.bottom = -26;
    dir.shadow.bias = -0.0004;
    this.scene.add(dir);
    const fill = new THREE.PointLight(0x67e8f9, 5, 90);
    fill.position.set(-16, 10, -12);
    this.scene.add(fill);

    this.glowTexture = this.makeGlowTexture();
    this.scene.add(this.buildBoard());
    this.scene.add(this.dynamic);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(60, 48),
      new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.72, metalness: 0.35 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.35;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Post-proceso: bloom sutil para LEDs, destellos y reflejos metálicos.
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.45, 1.0);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();

    this.renderer.domElement.addEventListener('pointerdown', (e) => { this.downPos = { x: e.clientX, y: e.clientY }; });
    this.renderer.domElement.addEventListener('pointerup', (e) => this.onTap(e));

    const loop = () => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      const t = this.clock.getElapsedTime();
      const pulse = 1.55 + Math.sin(t * 4.2) * 0.85;
      for (const m of this.poweredMats) m.emissiveIntensity = pulse;
      for (const g of this.glowSprites) {
        const s = g.base * (1 + Math.sin(t * 4.2) * 0.14);
        g.sprite.scale.set(s, s, 1);
        (g.sprite.material as THREE.SpriteMaterial).opacity = 0.22 + Math.sin(t * 4.2) * 0.1;
      }
      for (const f of this.flowMats) f.mat.emissiveIntensity = 0.38 + Math.sin(t * 3 + f.phase) * 0.26;
      for (const h of this.heatMats) h.mat.emissiveIntensity = h.base * (0.82 + Math.sin(t * 2 + h.phase) * 0.18);
      if (this.dropAnim) {
        const { group, start, dur } = this.dropAnim;
        const k = Math.min(1, Math.max(0, (t - start) / dur));
        const eased = k < 1 ? 1 - Math.pow(1 - k, 3) : 1;
        const bounce = k >= 0.75 && k < 1 ? Math.sin((k - 0.75) / 0.25 * Math.PI) * 0.22 : 0;
        group.position.y = (1 - eased) * 7 + bounce + (k >= 1 ? 0 : 0);
        if (k >= 1) { group.position.y = 0; this.dropAnim = null; }
      }
      this.controls.update();
      this.composer.render();
    };
    loop();
  }

  resetView(updateTarget = true) {
    const dir = new THREE.Vector3(0.55, 0.49, 0.67).normalize();
    const center = updateTarget ? this.frameCenter : new THREE.Vector3(0, 0.4, 0);
    const dist = updateTarget ? this.frameDist : 33;
    this.camera.position.copy(center).addScaledVector(dir, dist);
    if (updateTarget) this.controls?.target.copy(center);
  }

  /** Encuadra la cámara sobre los componentes colocados (solo cuando cambia el conjunto). */
  private frameContent(spec: CircuitSpec, placed: Placement) {
    const key = spec.components.map((c) => c.id).sort().join(',');
    if (!key || key === this.framedKey) return;
    this.framedKey = key;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const c of spec.components) {
      const p = placed[c.id];
      if (!p) continue;
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
    if (!isFinite(minX)) return;
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    // Si el contenido toca un borde, centra casi en la placa para no recortar el otro lado
    const touchesEdge = minX < -13 || maxX > 13 || minZ < -7 || maxZ > 7;
    this.frameCenter.set(touchesEdge ? cx * 0.35 : cx, 0.4, touchesEdge ? cz * 0.35 : cz);
    const spread = Math.max(maxX - minX, maxZ - minZ, 7);
    this.frameDist = Math.min(Math.max(spread * 2.15 + 13, 22), 52);
    this.resetView(true);
  }

  setAutoRotate(v: boolean) { this.controls.autoRotate = v; }

  /** Anima la caída de un componente a su agujero (tour guiado). */
  dropComponent(compId: string) {
    const group = this.compGroups.get(compId);
    if (!group) return;
    group.position.y = 7;
    this.dropAnim = { compId, group, start: this.clock.getElapsedTime(), dur: 0.85 };
  }

  resize() {
    const w = this.container.clientWidth || 320;
    const h = this.container.clientHeight || 380;
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    if (this.bloomPass) this.bloomPass.strength = w < 640 ? 0.24 : 0.32;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private onTap(e: PointerEvent) {
    if (!this.downPos) return;
    const dx = e.clientX - this.downPos.x, dy = e.clientY - this.downPos.y;
    this.downPos = null;
    if (Math.hypot(dx, dy) > 7) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.dynamic.children, true);
    for (const hit of hits) {
      let obj: THREE.Object3D | null = hit.object;
      while (obj) {
        const ud = obj.userData as any;
        const connId = ud?.connectionId as string | undefined;
        if (connId) { this.callbacks.onSelectConnection?.(connId); return; }
        const id = ud?.componentId as string | undefined;
        if (id) { this.callbacks.onSelectComponent?.(id); return; }
        obj = obj.parent;
      }
    }
  }

  private makeGlowTexture(): THREE.CanvasTexture {
    const cv = document.createElement('canvas');
    cv.width = 128; cv.height = 128;
    const ctx = cv.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.6, 'rgba(255,255,255,0.16)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(cv);
  }

  private boardTexture(): THREE.CanvasTexture {
    const PX = 40; // px por unidad (agujero)
    const cv = document.createElement('canvas');
    cv.width = 34 * PX; cv.height = 20 * PX;
    const ctx = cv.getContext('2d')!;
    const X = (x: number) => (x + 17) * PX;
    const Y = (z: number) => (z + 10) * PX;

    ctx.fillStyle = '#f7f4ec';
    ctx.fillRect(0, 0, cv.width, cv.height);

    // zonas de rieles
    ctx.fillStyle = '#ece7d8';
    ctx.fillRect(0, Y(-9.8), cv.width, Y(-7.2) - Y(-9.8));
    ctx.fillRect(0, Y(7.2), cv.width, Y(9.8) - Y(7.2));

    // canal central
    ctx.fillStyle = '#ddd5c2';
    ctx.fillRect(0, Y(-0.95), cv.width, Y(0.95) - Y(-0.95));
    ctx.fillStyle = 'rgba(90,80,55,0.35)';
    ctx.fillRect(0, Y(-0.95), cv.width, 3);
    ctx.fillRect(0, Y(0.95) - 3, cv.width, 3);

    const hole = (x: number, z: number, size: number) => {
      const px = X(x), py = Y(z), h = size / 2;
      ctx.fillStyle = '#22262f';
      ctx.beginPath();
      ctx.roundRect(px - h, py - h, size, size, size * 0.32);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      ctx.fillRect(px - h + 2, py - h + 1.5, size - 4, 3);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(px - h + 2, py + h - 4.5, size - 4, 3);
    };

    // agujeros del campo (los que importan)
    for (const x of HOLE_COLS) for (const z of FIELD_ROWS) hole(x, z, 18);
    // agujeros de rieles
    for (const x of HOLE_COLS) for (const z of [-9, -8, 8, 9]) hole(x, z, 13);

    // líneas de rieles + y −
    const railLine = (z: number, color: string) => {
      ctx.strokeStyle = color; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(X(-15.7), Y(z)); ctx.lineTo(X(15.7), Y(z)); ctx.stroke();
    };
    railLine(-9, '#dc2626'); railLine(-8, '#2563eb');
    railLine(8, '#2563eb'); railLine(9, '#dc2626');

    ctx.textAlign = 'center';
    ctx.font = '700 21px Arial, sans-serif';
    for (let x = -14; x <= 14; x += 4) {
      ctx.fillStyle = '#dc2626';
      ctx.fillText('+', X(x), Y(-9) - 12);
      ctx.fillText('+', X(x), Y(9) + 30);
      ctx.fillStyle = '#2563eb';
      ctx.fillText('−', X(x), Y(-8) + 30);
      ctx.fillText('−', X(x), Y(8) - 12);
    }

    // Plano cartesiano de la placa: X = columna (1..31), Y = fila (a..j).
    // Eje X: el número de CADA columna, en el canal central.
    ctx.font = '700 13px Arial, sans-serif';
    ctx.fillStyle = '#6b7280';
    for (const x of HOLE_COLS) ctx.fillText(String(x + 16), X(x), Y(0) + 5);
    // Eje Y: la letra de CADA fila, en ambos bordes (izquierda y derecha).
    ctx.font = '700 20px Arial, sans-serif';
    ctx.fillStyle = '#3f4c63';
    FIELD_ROWS.forEach((z, i) => {
      ctx.textAlign = 'right';
      ctx.fillText(ROW_LETTERS[i], X(-16.05), Y(z) + 7);
      ctx.textAlign = 'left';
      ctx.fillText(ROW_LETTERS[i], X(16.05), Y(z) + 7);
    });
    ctx.textAlign = 'center';
    // marca de la placa
    ctx.font = '600 15px Arial, sans-serif';
    ctx.fillStyle = '#9aa5b5';
    ctx.textAlign = 'right';
    ctx.fillText('MB-102 · ProtoFoto 3D', X(16.6), Y(9.75));
    ctx.textAlign = 'left';

    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildBoard(): THREE.Group {
    const g = new THREE.Group();
    const sideMat = new THREE.MeshStandardMaterial({ color: 0xe9e4d6, roughness: 0.9 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(34, 1.1, 20), sideMat);
    box.position.y = -0.56;
    box.receiveShadow = true;
    box.name = 'protoboard-body';
    g.add(box);

    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 20),
      new THREE.MeshStandardMaterial({ map: this.boardTexture(), roughness: 0.92, metalness: 0 }),
    );
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.001;
    top.receiveShadow = true;
    top.name = 'protoboard-top';
    g.add(top);

    // Relieve real de los agujeros del campo (instanciado)
    const holeGeo = new THREE.BoxGeometry(0.46, 0.07, 0.46);
    const holeMat = new THREE.MeshStandardMaterial({ color: 0x1f232d, roughness: 0.45, metalness: 0.35 });
    const holes = new THREE.InstancedMesh(holeGeo, holeMat, HOLE_COLS.length * FIELD_ROWS.length);
    const dummy = new THREE.Object3D();
    let hi = 0;
    for (const x of HOLE_COLS) {
      for (const z of FIELD_ROWS) {
        dummy.position.set(x, 0.035, z);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        holes.setMatrixAt(hi++, dummy.matrix);
      }
    }
    holes.instanceMatrix.needsUpdate = true;
    holes.name = 'holes-field';
    g.add(holes);

    const footMat = new THREE.MeshStandardMaterial({ color: 0xd8d2bf, roughness: 0.9 });
    for (const [x, z] of [[-15, -8], [15, -8], [-15, 8], [15, 8]] as const) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, 1.4), footMat);
      foot.position.set(x, -1.3, z);
      g.add(foot);
    }
    return g;
  }

  private disposeObject(root: THREE.Object3D) {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = (mesh as any).material as THREE.Material | THREE.Material[] | undefined;
      const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
      for (const m of mats) {
        const anyM = m as any;
        if (anyM.map && !anyM.userData?.keepMap) anyM.map.dispose();
        m.dispose();
      }
    });
  }

  private ledGlowColor(comp: CircuitComponent): number {
    const t = `${comp.value} ${comp.name}`.toLowerCase();
    if (t.includes('verde') || t.includes('green')) return 0x2bff62;
    if (t.includes('azul') || t.includes('blue')) return 0x3b82f6;
    if (t.includes('amarill') || t.includes('yellow') || t.includes('blanco') || t.includes('white')) return 0xffc21c;
    if (t.includes('naranja') || t.includes('orange')) return 0xff7a1a;
    return 0xff2626;
  }

  setScene(
    spec: CircuitSpec,
    placed: Placement,
    poweredIds: Set<string>,
    highlightComponentId?: string | null,
    highlightConnectionId?: string | null,
    results?: Record<string, ComponentResult>,
  ) {
    this.disposeObject(this.dynamic);
    this.dynamic.clear();
    this.poweredMats = [];
    this.glowSprites = [];
    this.flowMats = [];
    this.heatMats = [];
    this.compGroups.clear();
    this.wireMeshes.clear();

    for (const comp of spec.components) {
      const p = placed[comp.id];
      if (!p) continue;
      const label = `${comp.id}${comp.value ? ' · ' + comp.value : ''}`;
      const group = buildComponentProcedural(comp.type, comp.id, label);
      group.position.set(p.x, 0, p.z);
      group.rotation.y = p.rotY;
      const isHighlighted = highlightComponentId === comp.id;
      const isPowered = poweredIds.has(comp.id);
      const heat = results?.[comp.id];
      const heatBase =
        (comp.type === 'resistor' || comp.type === 'potentiometer') && heat?.calculable && heat.power > 0.2
          ? Math.min(0.3 + heat.power * 1.1, 1.7)
          : 0;
      group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            const std = m as THREE.MeshStandardMaterial;
            if (!('emissive' in std)) continue;
            if (heatBase > 0 && comp.type !== 'led') {
              std.emissive.setHex(0xff4400);
              std.emissiveIntensity = heatBase;
              this.heatMats.push({ mat: std, base: heatBase, phase: comp.id.length * 1.7 });
            }
            if (isHighlighted) {
              std.emissive.setHex(0xffb020);
              std.emissiveIntensity = 0.85;
            } else if (isPowered && (comp.type === 'led' || comp.type === 'seven-segment' || comp.type === 'lcd1602')) {
              std.emissive.setHex(comp.type === 'led' ? this.ledGlowColor(comp) : comp.type === 'lcd1602' ? 0x66d9ff : 0xff7722);
              std.emissiveIntensity = 1.6;
              this.poweredMats.push(std);
            }
          }
        } else if ((obj as THREE.Sprite).isSprite) {
          (obj as any).renderOrder = 10;
        }
      });
      this.dynamic.add(group);
      this.compGroups.set(comp.id, group);

      if (isPowered && (comp.type === 'led' || comp.type === 'seven-segment')) {
        const isLed = comp.type === 'led';
        const mat = new THREE.SpriteMaterial({
          map: this.glowTexture,
          color: isLed ? this.ledGlowColor(comp) : 0xff7722,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          transparent: true,
          opacity: 0.7,
        });
        (mat as any).userData.keepMap = true;
        const sprite = new THREE.Sprite(mat);
        const base = isLed ? 3.3 : 5.2;
        sprite.scale.set(base, base, 1);
        sprite.position.set(p.x, isLed ? 2.1 : 1.5, p.z);
        sprite.renderOrder = 20;
        this.dynamic.add(sprite);
        this.glowSprites.push({ sprite, base });
      }
    }

    const circuitEnergized = poweredIds.size > 0;
    const jumpers = computeJumpers(spec, placed);
    spec.connections.forEach((wire, i) => {
      const j = jumpers.get(wire.id);
      if (!j) return;
      const a = j.from;
      const b = j.to;
      if (j.internal) {
        // Ya están en la misma red interna (fila/riel): enlace ámbar tenue a ras de la placa
        const isHlI = highlightConnectionId === wire.id;
        const curveI = new THREE.CatmullRomCurve3([
          new THREE.Vector3(a.x, a.y, a.z),
          new THREE.Vector3((a.x + b.x) / 2, Math.max(a.y, b.y) + 0.14, (a.z + b.z) / 2),
          new THREE.Vector3(b.x, b.y, b.z),
        ]);
        const matI = new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: isHlI ? 0.95 : 0.45 });
        const tubeI = new THREE.Mesh(new THREE.TubeGeometry(curveI, 12, isHlI ? 0.09 : 0.055, 6), matI);
        tubeI.name = `wire-${wire.id}`;
        tubeI.userData = { connectionId: wire.id };
        this.dynamic.add(tubeI);
        this.wireMeshes.set(wire.id, tubeI);
        return;
      }
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      const lift = Math.min(Math.max(1.2 + dist * 0.16, a.y + 0.9, b.y + 0.9), 6.5);
      const mid = new THREE.Vector3((a.x + b.x) / 2, lift + 0.7, (a.z + b.z) / 2);
      const p0 = new THREE.Vector3(a.x, a.y, a.z);
      const p1 = new THREE.Vector3(a.x, Math.max(lift, a.y + 0.6), a.z);
      const p3 = new THREE.Vector3(b.x, Math.max(lift, b.y + 0.6), b.z);
      const p4 = new THREE.Vector3(b.x, b.y, b.z);
      const curve = new THREE.CatmullRomCurve3([p0, p1, mid, p3, p4]);
      const isHl = highlightConnectionId === wire.id;
      const colorKey = (wire.color || '').toLowerCase();
      const color = WIRE_COLORS[colorKey] ?? [0xf97316, 0xef4444, 0xeab308, 0x22c55e, 0x3b82f6][i % 5];
      const mat = new THREE.MeshStandardMaterial({
        color, roughness: 0.45, metalness: 0.05,
        emissive: isHl ? 0xffb020 : color, emissiveIntensity: isHl ? 1.1 : circuitEnergized ? 0.4 : 0,
      });
      if (circuitEnergized && !isHl) this.flowMats.push({ mat, phase: i * 0.7 });
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, isHl ? 0.19 : 0.12, 8), mat);
      tube.castShadow = true;
      tube.name = `wire-${wire.id}`;
      tube.userData = { connectionId: wire.id };
      this.dynamic.add(tube);
      this.wireMeshes.set(wire.id, tube);
    });

    // Marcadores ámbar en el agujero exacto (pin del componente o extremos del jumper resaltado)
    const markerPoints: { x: number; y: number; z: number; hole: boolean }[] = [];
    if (highlightConnectionId) {
      const j = jumpers.get(highlightConnectionId);
      if (j) {
        markerPoints.push({ x: j.from.x, y: j.from.y, z: j.from.z, hole: !!j.from.hole });
        markerPoints.push({ x: j.to.x, y: j.to.y, z: j.to.z, hole: !!j.to.hole });
      }
    } else if (highlightComponentId) {
      const comp = spec.components.find((c) => c.id === highlightComponentId);
      if (comp) {
        for (const t of terminalsFor(comp.type)) {
          const w = terminalWorld(spec, placed, `${comp.id}.${t}`);
          if (w) markerPoints.push({ x: w.x, y: w.y, z: w.z, hole: !!placed[comp.id]?.legHoles?.[t] });
        }
      }
    }
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffb020 });
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.5 });
    for (const pt of markerPoints) {
      if (pt.hole) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 10, 28), ringMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(pt.x, 0.16, pt.z);
        ring.name = 'pin-marker-ring';
        this.dynamic.add(ring);
      }
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.4, 8), beamMat);
      beam.position.set(pt.x, pt.y + 1.7, pt.z);
      beam.name = 'pin-marker-beam';
      this.dynamic.add(beam);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), ringMat);
      tip.position.set(pt.x, pt.y + 3.6, pt.z);
      tip.name = 'pin-marker-tip';
      this.dynamic.add(tip);
    }

    this.frameContent(spec, placed);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.disposeObject(this.dynamic);
    this.glowTexture.dispose();
    this.envTexture?.dispose();
    this.controls.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
