import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { CircuitComponent, CircuitSpec, ComponentResult } from '../types';
import { computeJumpers, terminalWorld, type Placement } from '../lib/layout';
import { terminalsFor } from '../lib/electric';
import { buildComponent, buildComponentProcedural } from './registry';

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
  private poweredMats: THREE.MeshToonMaterial[] = [];
  private glowSprites: { sprite: THREE.Sprite; base: number }[] = [];
  private flowMats: { mat: THREE.MeshStandardMaterial; phase: number }[] = [];
  private heatMats: { mat: THREE.MeshToonMaterial; base: number; phase: number }[] = [];
  private inkMaterial = new THREE.LineBasicMaterial({ color: 0x232a35, transparent: true, opacity: 0.92 });
  private toonGradient: THREE.DataTexture;
  private toonCache = new Map<THREE.Material, THREE.Material>();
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
    this.toonGradient = this.makeToonGradient();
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

  /** Rampa de 4 tonos para el sombreado tipo dibujo animado. */
  private makeToonGradient(): THREE.DataTexture {
    const steps = new Uint8Array([95, 165, 225, 255]);
    const tex = new THREE.DataTexture(steps, steps.length, 1, THREE.RedFormat);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  }

  /** Convierte un material estándar en toon conservando color, texturas y brillo. */
  private toToon(m: THREE.Material): THREE.Material {
    const cached = this.toonCache.get(m);
    if (cached) return cached;
    const std = m as THREE.MeshStandardMaterial;
    if (!(std as any).isMeshStandardMaterial) return m;
    const toon = new THREE.MeshToonMaterial({
      color: std.color,
      map: std.map,
      gradientMap: this.toonGradient,
      emissive: std.emissive,
      emissiveMap: std.emissiveMap,
      emissiveIntensity: std.emissiveIntensity,
      normalMap: std.normalMap,
      alphaMap: std.alphaMap,
      transparent: std.transparent,
      opacity: std.opacity,
      side: std.side,
      alphaTest: std.alphaTest,
      depthWrite: std.depthWrite,
      vertexColors: std.vertexColors,
    });
    toon.name = std.name;
    this.toonCache.set(m, toon);
    return toon;
  }

  /** Contorno de tinta sobre la silueta del mesh (estilo cómic). */
  private addInk(mesh: THREE.Mesh, material: THREE.Material): void {
    if ((material as THREE.MeshStandardMaterial).transparent) return;
    const edges = new THREE.EdgesGeometry(mesh.geometry, 34);
    if (!edges.attributes.position || edges.attributes.position.count < 6) { edges.dispose(); return; }
    const line = new THREE.LineSegments(edges, this.inkMaterial);
    line.name = 'ink-outline';
    line.scale.setScalar(1.002);
    line.renderOrder = 3;
    mesh.add(line);
  }

  /** Estilo de las piezas: toon + contorno, sin tocar la placa ni los cables. */
  private stylize(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || (mesh as any).isLineSegments) return;
      const wasArray = Array.isArray(mesh.material);
      const mats = wasArray ? (mesh.material as THREE.Material[]) : [mesh.material as THREE.Material];
      const converted = mats.map((m) => this.toToon(m));
      mesh.material = wasArray ? converted : converted[0];
      if (converted[0]) this.addInk(mesh, converted[0]);
    });
  }

  private boardTexture(): THREE.CanvasTexture {
    const PX = 40; // px por unidad (agujero)
    const cv = document.createElement('canvas');
    cv.width = 34 * PX; cv.height = 20 * PX;
    const ctx = cv.getContext('2d')!;
    const X = (x: number) => (x + 17) * PX;
    const Y = (z: number) => (z + 10) * PX;
    const W = cv.width;
    const H = cv.height;

    // Papel crema con grano sutil (estilo cuaderno de dibujo)
    ctx.fillStyle = '#f7f1e2';
    ctx.fillRect(0, 0, W, H);
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = `rgba(120,100,70,${0.012 + rnd() * 0.02})`;
      ctx.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1);
    }

    // Línea "a mano": polilínea con temblor determinista
    const ink = (x1: number, y1: number, x2: number, y2: number, color: string, width: number, amp = 0.9) => {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
      ctx.beginPath();
      const steps = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 16));
      const nx = -(y2 - y1), ny = x2 - x1;
      const nlen = Math.hypot(nx, ny) || 1;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const j = i === 0 || i === steps ? 0 : Math.sin(t * 17.3 + x1 * 0.021) * amp;
        const px = x1 + (x2 - x1) * t + (nx / nlen) * j;
        const py = y1 + (y2 - y1) * t + (ny / nlen) * j;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    };

    // Zonas de rieles con tinte suave
    ctx.fillStyle = 'rgba(214,86,86,0.07)';
    ctx.fillRect(0, Y(-9.8), W, Y(-7.2) - Y(-9.8));
    ctx.fillStyle = 'rgba(70,110,200,0.06)';
    ctx.fillRect(0, Y(7.2), W, Y(9.8) - Y(7.2));

    // Canal central hundido
    ctx.fillStyle = '#ece3ce';
    ctx.fillRect(0, Y(-0.95), W, Y(0.95) - Y(-0.95));
    ink(0, Y(-0.95), W, Y(-0.95), '#c9bda3', 2.2, 1.3);
    ink(0, Y(0.95), W, Y(0.95), '#c9bda3', 2.2, 1.3);

    // Borde dibujado de la placa
    ctx.strokeStyle = '#d9cdb4'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(12, 12, W - 24, H - 24, 22); ctx.stroke();

    // Rieles: rojo (+) y azul (−)
    ink(X(-15.7), Y(-9), X(15.7), Y(-9), '#d95b5b', 3, 0.9);
    ink(X(-15.7), Y(-8), X(15.7), Y(-8), '#5a7fd0', 3, 0.9);
    ink(X(-15.7), Y(8), X(15.7), Y(8), '#5a7fd0', 3, 0.9);
    ink(X(-15.7), Y(9), X(15.7), Y(9), '#d95b5b', 3, 0.9);

    const hand = '"Segoe Print", "Comic Sans MS", cursive';
    ctx.textAlign = 'center';
    ctx.font = `700 21px ${hand}`;
    for (let x = -14; x <= 14; x += 5) {
      ctx.fillStyle = '#cf5555';
      ctx.fillText('+', X(x), Y(-9) - 10);
      ctx.fillText('+', X(x), Y(9) + 27);
      ctx.fillStyle = '#4f74c4';
      ctx.fillText('−', X(x), Y(-8) + 27);
      ctx.fillText('−', X(x), Y(8) - 10);
    }

    // Agujeros: sombra + borde + hueco + brillo. El CENTRO es exacto en la rejilla.
    const hole = (x: number, z: number, r: number) => {
      const px = X(x), py = Y(z);
      const ellipse = (cx: number, cy: number, rx: number, ry: number, color: string) => {
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      };
      ellipse(px + 1, py + 1.6, r + 1.8, r * 0.82 + 1.4, 'rgba(105,88,58,0.22)');
      ellipse(px, py, r + 2.2, r * 0.82 + 1.8, '#e6dcc7');
      ellipse(px, py, r, r * 0.82, '#2e333d');
      ellipse(px - r * 0.28, py - r * 0.3, r * 0.34, r * 0.2, 'rgba(255,255,255,0.35)');
    };
    for (const x of HOLE_COLS) for (const z of FIELD_ROWS) hole(x, z, 5.2);
    for (const x of HOLE_COLS) for (const z of [-9, -8, 8, 9]) hole(x, z, 4.0);

    // Plano cartesiano: X = columna (1..31) en el canal; Y = fila (a..j) en ambos bordes
    ctx.font = `700 14px ${hand}`;
    ctx.fillStyle = '#6d6452';
    for (const x of HOLE_COLS) ctx.fillText(String(x + 16), X(x), Y(0) + 5);
    ctx.font = `700 21px ${hand}`;
    ctx.fillStyle = '#5a5346';
    FIELD_ROWS.forEach((z, i) => {
      ctx.textAlign = 'right';
      ctx.fillText(ROW_LETTERS[i], X(-16.05), Y(z) + 7);
      ctx.textAlign = 'left';
      ctx.fillText(ROW_LETTERS[i], X(16.05), Y(z) + 7);
    });
    ctx.textAlign = 'right';
    ctx.font = `600 16px ${hand}`;
    ctx.fillStyle = '#a3987e';
    ctx.fillText('MB-102 · ProtoFoto 3D', X(16.5), Y(9.72));
    ctx.textAlign = 'left';

    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildBoard(): THREE.Group {
    const g = new THREE.Group();

    // Cuerpo grueso con esquinas redondeadas y una base más oscura: lectura 3D.
    const body = new THREE.Mesh(
      new RoundedBoxGeometry(34, 1.3, 20, 5, 0.55),
      new THREE.MeshStandardMaterial({ color: 0xefe7d6, roughness: 0.88, metalness: 0.02 }),
    );
    body.position.y = -0.65;
    body.receiveShadow = true;
    body.name = 'protoboard-body';
    g.add(body);

    const base = new THREE.Mesh(
      new RoundedBoxGeometry(34.5, 0.3, 20.5, 3, 0.35),
      new THREE.MeshStandardMaterial({ color: 0xd9cfb9, roughness: 0.92 }),
    );
    base.position.y = -1.28;
    base.receiveShadow = true;
    g.add(base);

    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(33.9, 19.9),
      new THREE.MeshStandardMaterial({ map: this.boardTexture(), roughness: 0.9, metalness: 0.02 }),
    );
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.012;
    top.receiveShadow = true;
    top.name = 'protoboard-top';
    g.add(top);

    // Canal central en relieve
    const ridgeMat = new THREE.MeshStandardMaterial({ color: 0xcdc2a8, roughness: 0.9 });
    for (const z of [-0.95, 0.95]) {
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(33.8, 0.05, 0.1), ridgeMat);
      ridge.position.set(0, 0.03, z);
      g.add(ridge);
    }

    // Tomas de agujero en 3D (campo + rieles) instanciadas: una sola draw call.
    const socketGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.1, 10);
    const socketMat = new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.5, metalness: 0.2 });
    const socketRows = [...FIELD_ROWS, -9, -8, 8, 9];
    const sockets = new THREE.InstancedMesh(socketGeo, socketMat, HOLE_COLS.length * socketRows.length);
    const dummy = new THREE.Object3D();
    let hi = 0;
    for (const x of HOLE_COLS) {
      for (const z of socketRows) {
        dummy.position.set(x, 0.03, z);
        dummy.updateMatrix();
        sockets.setMatrixAt(hi++, dummy.matrix);
      }
    }
    sockets.instanceMatrix.needsUpdate = true;
    sockets.name = 'holes-sockets';
    g.add(sockets);

    // Tornillos de esquina
    const screwMat = new THREE.MeshStandardMaterial({ color: 0xb9bec7, roughness: 0.3, metalness: 0.85 });
    const slotMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.5 });
    for (const [x, z] of [[-16.2, -9.2], [16.2, -9.2], [-16.2, 9.2], [16.2, 9.2]] as const) {
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.1, 12), screwMat);
      screw.position.set(x, 0.03, z);
      g.add(screw);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.05), slotMat);
      slot.position.set(x, 0.085, z);
      g.add(slot);
    }

    const footMat = new THREE.MeshStandardMaterial({ color: 0xd8d2bf, roughness: 0.9 });
    for (const [x, z] of [[-15, -8], [15, -8], [-15, 8], [15, 8]] as const) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, 1.4), footMat);
      foot.position.set(x, -1.55, z);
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
        if (m === this.inkMaterial) continue; // material compartido por todos los contornos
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
    this.toonCache.clear();
    this.compGroups.clear();
    this.wireMeshes.clear();

    for (const comp of spec.components) {
      const p = placed[comp.id];
      if (!p) continue;
      const label = `${comp.id}${comp.value ? ' · ' + comp.value : ''}`;
      const group = buildComponentProcedural(comp.type, comp.id, label);
      this.stylize(group);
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
            const std = m as THREE.MeshToonMaterial;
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

      // Único GLB: el Arduino Uno. Se cambia en cuanto carga, sin bloquear el
      // primer pintado; si la escena se rehizo entretanto, el clon se descarta.
      if (comp.type === 'arduino-uno') {
        void buildComponent(comp.type, comp.id, label).then((glb) => {
          if (this.disposed || this.compGroups.get(comp.id) !== group) {
            this.disposeObject(glb);
            return;
          }
          const pos = group.position.clone();
          const rotY = group.rotation.y;
          this.dynamic.remove(group);
          this.disposeObject(group);
          this.stylize(glb);
          glb.position.copy(pos);
          glb.rotation.y = rotY;
          this.dynamic.add(glb);
          this.compGroups.set(comp.id, glb);
          if (isHighlighted) {
            glb.traverse((o) => {
              const m = o as THREE.Mesh;
              if (!m.isMesh) return;
              const mats = Array.isArray(m.material) ? m.material : [m.material];
              for (const mm of mats) {
                const std = mm as THREE.MeshToonMaterial;
                if ('emissive' in std) { std.emissive.setHex(0xffb020); std.emissiveIntensity = 0.85; }
              }
            });
          }
        }).catch(() => { /* se queda el procedural */ });
      }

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
