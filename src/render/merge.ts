import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fireLit, snowTop } from './wind';

/**
 * Склеює статичні меші всередині групи: десятки викликів відмальовки → кілька.
 * Матеріали без текстур, що різняться лише кольором, зливаються в один з кольором у вершинах.
 * Меші з дочірніми об'єктами, анімовані (skinned/instanced) і позначені userData.keep лишаються окремо.
 */
export function mergeStatic(root: THREE.Object3D, minCount = 2, direct = false): number {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map<string, { meshes: THREE.Mesh[]; bake: boolean }>();
  const visit = (o: THREE.Object3D) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || (m as THREE.InstancedMesh).isInstancedMesh || m.children.length || m.userData.keep || !m.visible) return;
    if (Array.isArray(m.material)) return;
    for (let p = m.parent; p && p !== root; p = p.parent) if (!p.visible) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    const bake = mat.isMeshStandardMaterial && !mat.map && !mat.vertexColors && !(mat.emissive && mat.emissive.getHex() !== 0);
    const key = bake
      ? `std|${mat.roughness}|${mat.metalness}|${mat.flatShading}|${mat.transparent}|${mat.opacity}|${mat.side}|${m.castShadow}|${m.receiveShadow}|${mat.userData.snowTop ? mat.userData.snowK : ''}|${!!mat.userData.fireLit}`
      : `mat|${mat.uuid}|${m.castShadow}|${m.receiveShadow}`;
    let g = groups.get(key); if (!g) groups.set(key, g = { meshes: [], bake }); g.meshes.push(m);
  };
  if (direct) root.children.slice().forEach(visit); else root.traverse(visit); // direct: лише прямі діти (кістка, вузол зброї)
  let removed = 0;
  for (const { meshes, bake } of groups.values()) {
    if (meshes.length < minCount) continue;
    const geos: THREE.BufferGeometry[] = [];
    const keepUv = meshes.every(m => !!m.geometry.attributes.uv);
    for (const m of meshes) {
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone());
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && !(k === 'uv' && keepUv) && !(k === 'color' && !bake)) g.deleteAttribute(k);
      g.morphAttributes = {};
      if (!g.attributes.normal) g.computeVertexNormals();
      if (bake) {
        const c = (m.material as THREE.MeshStandardMaterial).color, n = g.attributes.position.count, col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      }
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false); geos.forEach(g => g.dispose());
    if (!merged) continue;
    const f = meshes[0], fm = f.material as THREE.MeshStandardMaterial;
    let mat: THREE.Material = fm;
    if (bake) { const nm = fm.clone(); nm.vertexColors = true; nm.color.set(0xffffff); mat = nm;
      // clone() не переносить шейдерні вставки, лише позначки в userData — накладаємо сніг і відсвіт наново
      if (nm.userData.snowTop) { nm.userData.snowTop = false; snowTop(nm, nm.userData.snowK); }
      if (nm.userData.fireLit) { nm.userData.fireLit = false; fireLit(nm); } }
    const mm = new THREE.Mesh(merged, mat);
    mm.castShadow = f.castShadow; mm.receiveShadow = f.receiveShadow; mm.userData.merged = true;
    for (const m of meshes) { m.parent?.remove(m); m.geometry.dispose(); removed++; }
    root.add(mm);
    removed--;
  }
  return removed;
}

/** Групи геометрії одного матеріалу — в одну (індекси переставляються): 81 група на 2 матеріали → 2 виклики відмальовки замість 81. */
export function compactGroups(g: THREE.BufferGeometry) {
  if (g.userData.compacted || g.groups.length < 2) return;
  g.userData.compacted = true;
  const by = new Map<number, number[]>(), src: ArrayLike<number> = g.index ? g.index.array : { length: g.attributes.position.count } as ArrayLike<number>, idx = (i: number) => (g.index ? src[i] : i); // без індексу — номери вершин
  for (const gr of g.groups) { const mi = gr.materialIndex ?? 0; let a = by.get(mi); if (!a) by.set(mi, a = []); for (let i = gr.start; i < Math.min(gr.start + gr.count, src.length); i++) a.push(idx(i)); }
  if (by.size === g.groups.length) return;
  const out: number[] = []; g.clearGroups();
  for (const [mi, a] of [...by.entries()].sort((x, y) => x[0] - y[0])) { g.addGroup(out.length, a.length, mi); for (const v of a) out.push(v); }
  g.setIndex(out);
}
