import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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
      ? `std|${mat.roughness}|${mat.metalness}|${mat.flatShading}|${mat.transparent}|${mat.opacity}|${mat.side}|${m.castShadow}|${m.receiveShadow}`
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
    if (bake) { const nm = fm.clone(); nm.vertexColors = true; nm.color.set(0xffffff); mat = nm; }
    const mm = new THREE.Mesh(merged, mat);
    mm.castShadow = f.castShadow; mm.receiveShadow = f.receiveShadow; mm.userData.merged = true;
    for (const m of meshes) { m.parent?.remove(m); m.geometry.dispose(); removed++; }
    root.add(mm);
    removed--;
  }
  return removed;
}
