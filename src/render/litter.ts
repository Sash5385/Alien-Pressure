// Гільзи й порожні магазини на землі: два InstancedMesh на всю карту, найстаріші поступаються місцем новим.
import * as THREE from 'three';

interface Bit { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: number; s: THREE.Vector3; gy: number; rest: boolean; bounced: boolean; ttl: number }
/** Висота землі в точці або null — вода: предмет тоне. */
type Ground = (x: number, z: number) => number | null;

class Pile {
  readonly mesh: THREE.InstancedMesh;
  private bits: Bit[] = []; private next = 0;
  private live = new Set<number>();
  private d = new THREE.Object3D();
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, private cap: number, private lie: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1)); // буфер кольорів одразу, без перекомпіляції шейдера на першому пострілі
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.raycast = () => { /* не заважає вибору клітинки */ };
  }
  add(p: THREE.Vector3, v: THREE.Vector3, s: THREE.Vector3, color: number, gy?: number) {
    const i = this.next; this.next = (i + 1) % this.cap;
    this.bits[i] = { p: p.clone(), v, r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6), w: 8 + Math.random() * 10, s, gy: gy ?? NaN, rest: false, bounced: false, ttl: gy === undefined ? Infinity : 6 };
    this.live.add(i); this.mesh.count = Math.max(this.mesh.count, i + 1);
    this.mesh.setColorAt(i, new THREE.Color(color)); this.mesh.instanceColor!.needsUpdate = true;
  }
  step(dt: number, ground: Ground) {
    if (!this.live.size) return;
    for (const i of this.live) {
      const b = this.bits[i];
      if (b.rest) { b.ttl -= dt; if (b.ttl <= 0) { b.s.setScalar(0); this.live.delete(i); } }
      else {
        b.v.y -= 12 * dt; b.p.addScaledVector(b.v, dt); b.r.x += b.w * dt; b.r.z += b.w * 0.7 * dt;
        const g = Number.isNaN(b.gy) ? ground(b.p.x, b.p.z) : b.gy;
        if (g === null) { if (b.p.y < -0.35) { b.s.setScalar(0); b.rest = true; this.live.delete(i); } }
        else if (b.p.y <= g + this.lie && b.v.y < 0) {
          b.p.y = g + this.lie;
          if (!b.bounced) { b.bounced = true; b.v.y *= -0.3; b.v.x *= 0.45; b.v.z *= 0.45; } // один відскок
          else { b.rest = true; b.r.set(0, b.r.y, 0); if (b.ttl === Infinity) this.live.delete(i); } // лежить пласко
        }
      }
      this.d.position.copy(b.p); this.d.rotation.copy(b.r); this.d.scale.copy(b.s); this.d.updateMatrix(); this.mesh.setMatrixAt(i, this.d.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}

/** Трохи вигнутий магазин, лежить на боці: довжина по X, товщина по Y. */
function magGeo() {
  const g = new THREE.BoxGeometry(1, 1, 1, 4, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + 1.1 * p.getX(i) ** 2);
  g.computeVertexNormals(); return g;
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class Litter {
  private cases: Pile; private mags: Pile;
  constructor(private scene: THREE.Scene, low: boolean, private ground: Ground) {
    this.cases = new Pile(new THREE.CylinderGeometry(1, 1, 1, 6).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ metalness: 0.55, roughness: 0.35 }), low ? 160 : 400, 0.018);
    this.mags = new Pile(magGeo(), new THREE.MeshStandardMaterial({ metalness: 0.35, roughness: 0.55 }), low ? 24 : 48, 0.02);
    scene.add(this.cases.mesh, this.mags.mesh);
  }
  /** Гільза: вправо-вгору від зброї. gy задано — боєць на поверсі: предмет лежить на підлозі недовго. */
  casing(p: THREE.Vector3, facing: number, kind: 'pistol' | 'rifle' | 'shotgun', gy?: number) {
    const a = facing - Math.PI / 2 + rnd(-0.4, 0.4), k = rnd(0.8, 1.7), [r, l] = kind === 'pistol' ? [0.014, 0.045] : kind === 'shotgun' ? [0.021, 0.085] : [0.016, 0.075];
    this.cases.add(p, new THREE.Vector3(Math.sin(a) * k, rnd(1.4, 2.3), Math.cos(a) * k), new THREE.Vector3(l, r, r), kind === 'shotgun' ? 0xb23a2a : 0xe0b252, gy);
  }
  /** Револьвер: гільзи висипаються з барабана під ноги. */
  dump(p: THREE.Vector3, n: number, gy?: number) { for (let i = 0; i < n; i++) this.cases.add(p, new THREE.Vector3(rnd(-0.5, 0.5), rnd(0, 0.4), rnd(-0.5, 0.5)), new THREE.Vector3(0.05, 0.015, 0.015), 0xe0b252, gy); }
  magazine(p: THREE.Vector3, big: boolean, gy?: number) { this.mags.add(p, new THREE.Vector3(rnd(-0.3, 0.3), 0, rnd(-0.3, 0.3)), big ? new THREE.Vector3(0.17, 0.035, 0.06) : new THREE.Vector3(0.11, 0.03, 0.04), 0x4a4a48, gy); }
  step(dt: number) { this.cases.step(dt, this.ground); this.mags.step(dt, this.ground); }
  dispose() { this.scene.remove(this.cases.mesh, this.mags.mesh); this.cases.dispose(); this.mags.dispose(); }
}
