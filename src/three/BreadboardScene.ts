import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CircuitSpec } from '../types';
import { terminalWorld, type Placement } from '../lib/layout';
import { buildComponent } from './registry';

const WIRE_COLORS: Record<string, number> = {
  rojo: 0xef4444, red: 0xef4444, negro: 0x23272f, black: 0x23272f,
  amarillo: 0xfacc15, yellow: 0xfacc15, verde: 0x22c55e, green: 0x22c55e,
  azul: 0x3b82f6, blue: 0x3b82f6, naranja: 0xf97316, orange: 0xf97316,
  blanco: 0xf8fafc, white: 0xf8fafc, cafe: 0x92400e, marrón: 0x92400e, morado: 0xa855f7,
};

interface Callbacks {
  onSelectComponent?: (id: string) => void;
}

export class BreadboardScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private dynamic = new THREE.Group();
  private poweredMats: THREE.MeshStandardMaterial[] = [];
  private compGroups = new Map<string, THREE.Group>();
  private wireMeshes = new Map<string, THREE.Mesh>();
  private raf = 0;
  private clock = new THREE.Clock();
  private resizeObs: ResizeObserver;
  private downPos: { x: number; y: number } | null = null;
  private disposed = false;
  private raycaster = new THREE.Raycaster();

  constructor(private container: HTMLElement, private callbacks: Callbacks = {}) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
    this.resetView(false);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 13;
    this.controls.maxDistance = 60;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.autoRotateSpeed = 1.1;
    this.controls.target.set(0, 0.4, 0);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x1b2740, 1.05);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.9);
    dir.position.set(14, 24, 10);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.left = -26; dir.shadow.camera.right = 26;
    dir.shadow.camera.top = 26; dir.shadow.camera.bottom = -26;
    dir.shadow.bias = -0.0004;
    this.scene.add(dir);
    const fill = new THREE.PointLight(0x67e8f9, 12, 90);
    fill.position.set(-16, 10, -12);
    this.scene.add(fill);

    this.scene.add(this.buildBoard());
    this.scene.add(this.dynamic);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(60, 48),
      new THREE.MeshStandardMaterial({ color: 0x0a1120, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.35;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();

    this.renderer.domElement.addEventListener('pointerdown', (e) => { this.downPos = { x: e.clientX, y: e.clientY }; });
    this.renderer.domElement.addEventListener('pointerup', (e) => this.onTap(e));

    const loop = () => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      const t = this.clock.getElapsedTime();
      const pulse = 0.55 + Math.sin(t * 4.2) * 0.4;
      for (const m of this.poweredMats) { m.emissiveIntensity = pulse; }
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  resetView(updateTarget = true) {
    this.camera.position.set(19, 17, 23);
    if (updateTarget) this.controls?.target.set(0, 0.4, 0);
  }

  setAutoRotate(v: boolean) { this.controls.autoRotate = v; }

  private resize() {
    const w = this.container.clientWidth || 320;
    const h = this.container.clientHeight || 380;
    this.renderer.setSize(w, h, false);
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
        const id = (obj.userData as any)?.componentId as string | undefined;
        if (id) { this.callbacks.onSelectComponent?.(id); return; }
        obj = obj.parent;
      }
    }
  }

  private boardTexture(): THREE.CanvasTexture {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 600;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#f4f1e8';
    ctx.fillRect(0, 0, 1024, 600);
    // rieles de poder arriba y abajo
    ctx.fillStyle = '#e8e3d5';
    ctx.fillRect(24, 18, 976, 34);
    ctx.fillRect(24, 548, 976, 34);
    ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(30, 32); ctx.lineTo(994, 32); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(30, 564); ctx.lineTo(994, 564); ctx.stroke();
    ctx.strokeStyle = '#2563eb';
    ctx.beginPath(); ctx.moveTo(30, 46); ctx.lineTo(994, 46); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(30, 580); ctx.lineTo(994, 580); ctx.stroke();
    ctx.fillStyle = '#dc2626'; ctx.font = 'bold 15px system-ui';
    ctx.fillText('+', 34, 35); ctx.fillText('+', 34, 567);
    ctx.fillStyle = '#2563eb';
    ctx.fillText('−', 34, 49); ctx.fillText('−', 34, 583);
    // agujeros
    const cols = 63, rowsTop = 5, rowsBot = 5;
    const x0 = 52, yTop = 96, stepX = (1024 - 104) / (cols - 1);
    const stepY = 34;
    const hole = (x: number, y: number) => {
      ctx.fillStyle = '#3a3f4a';
      ctx.beginPath(); ctx.roundRect(x - 4.5, y - 6, 9, 12, 3); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(x - 4.5, y - 6, 9, 2);
    };
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * stepX;
      for (let r = 0; r < rowsTop; r++) hole(x, yTop + r * stepY);
      for (let r = 0; r < rowsBot; r++) hole(x, yTop + 128 + r * stepY + 40);
    }
    // canal central
    ctx.fillStyle = '#ddd6c4';
    ctx.fillRect(40, 292, 944, 16);
    // letras y números
    ctx.fillStyle = '#6b7280'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center';
    const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
    letters.forEach((L, r) => {
      const y = r < 5 ? yTop + r * stepY + 5 : yTop + 168 + (r - 5) * stepY + 5;
      ctx.fillText(L, 316, y);
    });
    ctx.font = '11px system-ui';
    for (let c = 0; c < cols; c += 5) {
      ctx.fillText(String(c + 1), x0 + c * stepX, 86);
      ctx.fillText(String(c + 1), x0 + c * stepX, 522);
    }
    ctx.textAlign = 'left';
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildBoard(): THREE.Group {
    const g = new THREE.Group();
    const topMat = new THREE.MeshStandardMaterial({ map: this.boardTexture(), roughness: 0.85, metalness: 0 });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0xe9e4d6, roughness: 0.9 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(34, 1.1, 20), [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
    board.position.y = -0.55;
    board.receiveShadow = true;
    board.name = 'protoboard';
    g.add(board);
    // patitas plásticas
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
        if (anyM.map) anyM.map.dispose();
        m.dispose();
      }
    });
  }

  setScene(
    spec: CircuitSpec,
    placed: Placement,
    poweredIds: Set<string>,
    highlightComponentId?: string | null,
    highlightConnectionId?: string | null,
  ) {
    this.disposeObject(this.dynamic);
    this.dynamic.clear();
    this.poweredMats = [];
    this.compGroups.clear();
    this.wireMeshes.clear();

    for (const comp of spec.components) {
      const p = placed[comp.id];
      if (!p) continue;
      const label = `${comp.id}${comp.value ? ' · ' + comp.value : ''}`;
      const group = buildComponent(comp.type, comp.id, label);
      group.position.set(p.x, 0, p.z);
      group.rotation.y = p.rotY;
      const isHighlighted = highlightComponentId === comp.id;
      const isPowered = poweredIds.has(comp.id);
      group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            const std = m as THREE.MeshStandardMaterial;
            if (!('emissive' in std)) continue;
            if (isHighlighted) {
              (std as any).userData._em = std.emissive.getHex();
              (std as any).userData._emi = std.emissiveIntensity;
              std.emissive.setHex(0xf59e0b);
              std.emissiveIntensity = 0.55;
            }
            if (isPowered && (comp.type === 'led' || comp.type === 'seven-segment' || comp.type === 'lcd1602')) {
              std.emissive.setHex(comp.type === 'led' ? 0xff2d2d : 0xff7733);
              std.emissiveIntensity = 0.8;
              this.poweredMats.push(std);
            }
          }
        } else if ((obj as THREE.Sprite).isSprite) {
          (obj as any).renderOrder = 10;
        }
      });
      this.dynamic.add(group);
      this.compGroups.set(comp.id, group);
    }

    spec.connections.forEach((wire, i) => {
      const a = terminalWorld(spec, placed, wire.from);
      const b = terminalWorld(spec, placed, wire.to);
      if (!a || !b) return;
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      const lift = Math.min(1.2 + dist * 0.16, 3.4);
      const mid = new THREE.Vector3((a.x + b.x) / 2, lift + 0.7, (a.z + b.z) / 2);
      const p0 = new THREE.Vector3(a.x, Math.max(a.y, 0.5), a.z);
      const p1 = new THREE.Vector3(a.x, lift, a.z);
      const p3 = new THREE.Vector3(b.x, lift, b.z);
      const p4 = new THREE.Vector3(b.x, Math.max(b.y, 0.5), b.z);
      const curve = new THREE.CatmullRomCurve3([p0, p1, mid, p3, p4]);
      const isHl = highlightConnectionId === wire.id;
      const colorKey = (wire.color || '').toLowerCase();
      const color = WIRE_COLORS[colorKey] ?? [0xf97316, 0xef4444, 0xeab308, 0x22c55e, 0x3b82f6][i % 5];
      const mat = new THREE.MeshStandardMaterial({
        color, roughness: 0.45, metalness: 0.05,
        emissive: isHl ? 0xf59e0b : 0x000000, emissiveIntensity: isHl ? 0.9 : 0,
      });
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, isHl ? 0.19 : 0.12, 8), mat);
      tube.castShadow = true;
      tube.name = `wire-${wire.id}`;
      tube.userData = { connectionId: wire.id };
      this.dynamic.add(tube);
      this.wireMeshes.set(wire.id, tube);
    });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.disposeObject(this.dynamic);
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
