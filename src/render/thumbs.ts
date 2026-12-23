/** 3D-значки спорядження: боєць без зброї в одній речі, знятий крупним планом там, де вона сидить.
 *  Один прихований рендерер, черга по одному; готові картинки кешуються (ключ — річ і колір форми). */
import * as THREE from 'three';
import { loadModels, spawnModel } from './models';
import { loadUniform } from '../game/uniform';
import { buildArmor } from './armorModels';

export type ThumbKind = 'helm' | 'armor' | 'gear';
const S = 160;
const cache = new Map<string, string>();
const wait = new Map<string, ((u: string) => void)[]>();
const queue: { key: string; kind: ThumbKind; id: string }[] = [];
let busy = false, R: { r: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera } | null = null;

/** Кадр: [висота центру кадру — частка зросту, азимут°, висота кадру — частка зросту]. */
const VIEW: Record<string, [number, number, number]> = {
  helm: [0.87, 25, 0.27], armor: [0.63, 25, 0.42],
  kneepads: [0.27, 25, 0.3], pouches: [0.55, 15, 0.3], backpack: [0.63, 155, 0.52], grenrig: [0.55, 15, 0.3],
  smokerig: [0.6, 40, 0.32], ifak: [0.47, -80, 0.3], tourniquet: [0.68, 80, 0.3], gloves: [0.5, 40, 0.38],
  goggles: [0.88, 20, 0.22], headset: [0.86, 70, 0.24], flask: [0.48, 160, 0.3], sling: [0.62, 15, 0.45],
};
/** Поки що лише шоломи: броня й обвіс на значку 50–60 px у 3D нерозрізнені, там чіткіші намальовані значки. */
export const has3d = (kind: ThumbKind, id: string) => id !== 'none' && (kind === 'helm' || kind === 'armor');

function ensure() {
  if (R) return R;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.setSize(S, S); r.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdfe8f4, 0x4a4030, 1.3));
  const key = new THREE.DirectionalLight(0xfff0d8, 2.4); key.position.set(2, 4, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0x8fc4ff, 1.4); rim.position.set(-4, 2.5, -3); scene.add(rim);
  R = { r, scene, cam: new THREE.PerspectiveCamera(30, 1, 0.05, 20) };
  return R;
}

async function pump() {
  if (busy) return; busy = true;
  try {
    await loadModels(false);
    while (queue.length) {
      const job = queue.shift()!;
      const { r, scene, cam } = ensure();
      if (job.kind === 'armor') { // окрема модель броні, 3/4 спереду
        const g = buildArmor(job.id); scene.add(g);
        const bb = new THREE.Box3().setFromObject(g), c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3()), h = Math.max(sz.y, sz.x) * 1.15;
        const dist = (h / 2) / Math.tan((cam.fov / 2) * Math.PI / 180), a = (28 * Math.PI) / 180;
        cam.position.set(c.x + Math.sin(a) * dist, c.y + dist * 0.22, c.z + Math.cos(a) * dist); cam.lookAt(c);
        r.render(scene, cam); const url = r.domElement.toDataURL('image/png');
        scene.remove(g); g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
        cache.set(job.key, url); for (const f of wait.get(job.key) ?? []) f(url); wait.delete(job.key);
        await new Promise(res => setTimeout(res, 0)); continue;
      }
      const who = { id: 2, cls: 'rifleman', kind: 'Soldier', helmet: job.kind === 'helm' ? job.id : 'none', gear: job.kind === 'gear' ? [job.id] : [], grenades: 0, mags: 0 };
      const sp = spawnModel('Soldier', 1.8, undefined, '', 'none', undefined, who);
      let url = '';
      if (sp) {
        sp.actions.get('Idle')?.play(); sp.mixer.update(0.4);
        scene.add(sp.obj);
        const [fy, az, span] = VIEW[job.kind === 'gear' ? job.id : job.kind] ?? VIEW.armor;
        const bb = new THREE.Box3().setFromObject(sp.obj), H = bb.max.y - bb.min.y, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
        const y = bb.min.y + H * fy, dist = (H * span / 2) / Math.tan((cam.fov / 2) * Math.PI / 180), a = (az * Math.PI) / 180;
        cam.position.set(cx + Math.sin(a) * dist, y + dist * 0.12, cz + Math.cos(a) * dist); cam.lookAt(cx, y, cz);
        r.render(scene, cam); url = r.domElement.toDataURL('image/png');
        scene.remove(sp.obj); sp.obj.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry?.dispose(); });
      }
      cache.set(job.key, url);
      for (const f of wait.get(job.key) ?? []) f(url);
      wait.delete(job.key);
      await new Promise(res => setTimeout(res, 0)); // не блокувати інтерфейс
    }
  } finally { busy = false; }
}

/** Картинка-значок; поки рендериться — undefined, потім викликає onReady. */
export function thumb(kind: ThumbKind, id: string, onReady: (url: string) => void): string | undefined {
  if (!has3d(kind, id)) return '';
  const key = `${kind}:${id}:${loadUniform()}`;
  const hit = cache.get(key); if (hit !== undefined) return hit;
  const w = wait.get(key); if (w) { w.push(onReady); return undefined; }
  wait.set(key, [onReady]); queue.push({ key, kind, id }); void pump();
  return undefined;
}
