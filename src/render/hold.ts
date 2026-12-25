// Як бійці тримають зброю: приклад у плечі, ствол уперед (або опущений «напоготові»), обидві руки — на руків'ї та цівці.
import * as THREE from 'three';
import { reachArm, type ArmRig } from './ik';

/** Місця хвату на корпусах: руків'я (x, y) і цівка (x, y) у частках довжини, 0 — центр габариту, ствол уздовж +X. */
const SPOTS: Record<string, [number, number, number, number]> = {
  SubmachineGun_1: [-0.33, -0.05, 0.03, 0.02], SubmachineGun_2: [-0.08, -0.05, 0.28, 0.06], SubmachineGun_3: [-0.03, -0.05, 0.34, 0], SubmachineGun_4: [-0.36, -0.05, 0.17, 0.13], SubmachineGun_5: [-0.16, -0.04, 0.25, 0.04],
  AssaultRifle_1: [-0.45, -0.07, 0.2, 0.06], AssaultRifle_2: [-0.21, -0.01, 0.16, 0.07], AssaultRifle_3: [-0.45, -0.05, 0.19, 0.09], AssaultRifle_4: [-0.2, -0.01, 0.17, 0.07], AssaultRifle_5: [-0.2, -0.01, 0.16, 0.07],
  AssaultRifle2_1: [-0.22, -0.03, 0.15, 0.05], AssaultRifle2_2: [-0.19, -0.03, 0.16, 0.05], AssaultRifle2_3: [-0.43, -0.08, 0.1, 0.04], AssaultRifle2_4: [-0.17, -0.1, 0.22, 0.08],
  Bullpup_1: [-0.02, -0.06, 0.32, 0.02], Bullpup_2: [-0.25, -0.08, 0.3, 0], Bullpup_3: [-0.13, -0.06, 0.25, 0.04],
  SniperRifle_1: [-0.25, -0.01, 0.08, 0.02], SniperRifle_2: [-0.25, -0.01, 0.1, 0.02], SniperRifle_3: [-0.25, -0.03, 0.1, 0], SniperRifle_4: [-0.26, -0.01, 0.06, 0], SniperRifle_5: [-0.26, -0.02, 0.06, 0.05], SniperRifle_6: [-0.25, -0.02, 0.11, 0.02],
  Shotgun_1: [-0.22, 0, 0.2, 0.01], RocketLauncher: [0.02, -0.2, 0.25, -0.17], ShortCannon: [-0.2, -0.2, 0.2, -0.12],
};
/** Де на корпусі магазин: x від і до, усе нижче y — у тих самих частках довжини. */
const MAGS: Record<string, [number, number, number]> = {
  SubmachineGun_1: [-0.08, 0.09, 0], SubmachineGun_2: [0.11, 0.2, -0.01], SubmachineGun_3: [0.12, 0.21, 0], SubmachineGun_4: [-0.11, 0.11, 0.02], SubmachineGun_5: [-0.01, 0.065, 0.02],
  AssaultRifle_1: [-0.18, -0.05, 0.03], AssaultRifle_2: [-0.085, 0.12, 0.04], AssaultRifle_3: [-0.235, 0.04, 0.06], AssaultRifle_4: [-0.075, 0.12, 0.04], AssaultRifle_5: [-0.075, 0.12, 0.04],
  AssaultRifle2_1: [-0.085, 0.12, 0], AssaultRifle2_2: [-0.045, 0.12, -0.01], AssaultRifle2_3: [-0.3, -0.17, -0.04], AssaultRifle2_4: [0.085, 0.25, -0.03],
  Bullpup_1: [-0.26, -0.16, 0], Bullpup_2: [-0.46, -0.35, 0], Bullpup_3: [-0.48, -0.31, -0.03],
};
/** Куди подають патрони чи ракету там, де знімного магазина немає. */
const feedOf = (body: string): [number, number] => body.startsWith('Revolver') ? [-0.12, -0.02] : body === 'RocketLauncher' ? [0.5, 0] : body.startsWith('Sniper') ? [-0.1, -0.02] : [0, -0.06];
export const DROP_AT = 0.3; // порожній магазин випускають з руки
export const RELOAD_SECS = 2; // уміщується в паузу після перезаряджання (від 2,4 с)
interface Mag { main: [THREE.Mesh, THREE.BufferGeometry, THREE.BufferGeometry][]; obj: THREE.Group; at: THREE.Vector3; shells: boolean; on: boolean; glow: THREE.MeshStandardMaterial[] }

type Kind = 'long' | 'pistol' | 'tube';
/** Довжина корпусу в одиницях пакета, для якої рідний розмір вузла підходить: коротші моделі не розтягуємо до повної гвинтівки. */
const REF: [RegExp, number, number][] = [[/^(Pistol|Revolver)/, 0, 0.8], [/^Submachine/, 4.4, 1.02], [/^Sniper/, 7.2, 0.88], [/^Shotgun/, 0, 0.95], [/^(Assault|Bullpup)/, 5.4, 1]];

export interface Hold { node: THREE.Object3D; kind: Kind; scale: THREE.Vector3; basis: THREE.Quaternion; grip: THREE.Vector3; fore: THREE.Vector3; back: number; h: number; body: string; at: (x: number, y: number) => THREE.Vector3; uv: (v: THREE.Vector3) => [number, number]; len: number; foot?: number; mag?: Mag; ref: [THREE.Object3D, THREE.Quaternion][] }
interface Frame { ctr: THREE.Vector3; la: 'x' | 'y' | 'z'; ha: 'x' | 'y' | 'z'; mz: number; up: number; len: number }

/** Підготувати хват: викликати, коли модель стоїть у позі «Idle», а зброю вже поставлено на вузол. */
export function makeHold(node: THREE.Object3D, f: Frame, body: string, size: number[] | undefined, height: number, rigs: ArmRig[]): Hold {
  const pistol = /^(Pistol|Revolver)/.test(body), kind: Kind = pistol ? 'pistol' : body === 'RocketLauncher' ? 'tube' : 'long';
  const [gx, gy, fx, fy] = SPOTS[body] ?? (pistol ? [-0.34, -0.09, -0.34, -0.09] : [-0.2, -0.04, 0.16, 0.03]);
  const e = (a: 'x' | 'y' | 'z') => new THREE.Vector3(+(a === 'x'), +(a === 'y'), +(a === 'z'));
  const ex = e(f.la).multiplyScalar(f.mz), ey = e(f.ha).multiplyScalar(f.up), ez = new THREE.Vector3().crossVectors(ex, ey);
  const r = REF.find(q => q[0].test(body)), k = r ? r[2] * (r[1] && size ? Math.max(0.68, Math.min(1.08, size[0] / r[1])) : 1) : 0.9;
  const at = (x: number, y: number) => f.ctr.clone().addScaledVector(ex, x * f.len).addScaledVector(ey, y * f.len);
  const scale = node.getWorldScale(new THREE.Vector3()).multiplyScalar(k);
  return { node, kind, scale, basis: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ex, ey, ez)).invert(), grip: at(gx, gy), fore: at(fx, fy), back: (gx + 0.5) * f.len * Math.abs(scale.x), h: height / 1.8,
    body, at, uv: v => { const d = v.clone().sub(f.ctr); return [d.dot(ex) / f.len, d.dot(ey) / f.len]; }, len: f.len,
    ref: rigs.flatMap(a => [a.upper, a.lower].map(b => [b, b.quaternion.clone()] as [THREE.Object3D, THREE.Quaternion])) };
}

/** Розрізати меш на корпус і магазин; вершини спільні, різняться лише індекси. */
function split(m: THREE.Mesh, uv: (v: THREE.Vector3) => [number, number], box: [number, number, number]): { main: THREE.BufferGeometry; mag: THREE.BufferGeometry; low: number } | null {
  const g = m.geometry, pos = g.attributes.position, n = g.index ? g.index.count : pos.count, id = (i: number) => g.index ? g.index.getX(i) : i;
  const make = () => { const r = new THREE.BufferGeometry(); for (const k of Object.keys(g.attributes)) r.setAttribute(k, g.attributes[k]); r.boundingSphere = g.boundingSphere; return r; };
  const out = [make(), make()], idx: number[][] = [[], []], v = new THREE.Vector3();
  // координати корпусу — лінійні функції вершини: рахуємо коефіцієнти один раз
  const o = uv(v.set(0, 0, 0)), ax = [uv(v.set(1, 0, 0)), uv(v.set(0, 1, 0)), uv(v.set(0, 0, 1))], X = new Float32Array(pos.count), Y = new Float32Array(pos.count); let low = 1;
  for (let i = 0; i < pos.count; i++) { const a = pos.getX(i), b = pos.getY(i), c = pos.getZ(i); X[i] = o[0] + a * (ax[0][0] - o[0]) + b * (ax[1][0] - o[0]) + c * (ax[2][0] - o[0]); Y[i] = o[1] + a * (ax[0][1] - o[1]) + b * (ax[1][1] - o[1]) + c * (ax[2][1] - o[1]); }
  for (const gr of g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: 0 }]) {
    const s0 = [idx[0].length, idx[1].length];
    for (let i = gr.start; i < Math.min(n, gr.start + gr.count); i += 3) {
      const a = id(i), b = id(i + 1), c = id(i + 2), x = (X[a] + X[b] + X[c]) / 3, y = (Y[a] + Y[b] + Y[c]) / 3, mag = x > box[0] && x < box[1] && y < box[2];
      idx[mag ? 1 : 0].push(a, b, c); if (mag) low = Math.min(low, Y[a], Y[b], Y[c]);
    }
    if (g.groups.length) for (const k of [0, 1]) if (idx[k].length > s0[k]) out[k].addGroup(s0[k], idx[k].length - s0[k], gr.materialIndex);
  }
  if (!idx[1].length) return null;
  out[0].setIndex(idx[0]); out[1].setIndex(idx[1]);
  return { main: out[0], mag: out[1], low };
}
function buildMag(hd: Hold): Mag {
  const box = MAGS[hd.body], L = hd.len, obj = new THREE.Group(), main: Mag['main'] = [], glow: Mag['glow'] = [], pistol = hd.body.startsWith('Pistol');
  hd.node.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(hd.node.matrixWorld).invert(); let low = 0;
  if (box) hd.node.traverseVisible(o => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const loc = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    const r = split(m, v => hd.uv(v.clone().applyMatrix4(loc)), box);
    if (!r) return;
    main.push([m, m.geometry, r.main]); low = Math.min(low, r.low);
    const lit = (x: THREE.Material) => { const y = x.clone() as THREE.MeshStandardMaterial; y.emissive?.setHex(0x453d31); y.emissiveIntensity = 0; glow.push(y); return y; }; // свій матеріал: у руці магазин світліший, щоб не губився на темному рукаві
    const q = new THREE.Mesh(r.mag, Array.isArray(m.material) ? m.material.map(lit) : lit(m.material)); q.castShadow = true; loc.decompose(q.position, q.quaternion, q.scale); obj.add(q);
  });
  const at = pistol ? hd.at(-0.38, -0.42) : box ? hd.at((box[0] + box[1]) / 2, low - 0.01) : hd.at(...feedOf(hd.body));
  if (!main.length) { // окрема деталь у руці: магазин пістолета, набій або ракета
    const big = hd.body === 'RocketLauncher';
    const geo = pistol ? new THREE.BoxGeometry(L * 0.13, L * 0.3, L * 0.09) : new THREE.CylinderGeometry(L * (big ? 0.05 : 0.02), L * (big ? 0.06 : 0.02), L * (big ? 0.24 : 0.09), 8).rotateZ(-Math.PI / 2);
    const q = new THREE.Mesh(geo, new THREE.MeshStandardMaterial(pistol ? { color: 0x5b5a55, roughness: 0.5, metalness: 0.5 } : big ? { color: 0x5a6a3a, roughness: 0.7 } : { color: 0xb5452f, roughness: 0.5, metalness: 0.2 }));
    q.castShadow = true; q.position.copy(pistol ? hd.at(-0.37, -0.22) : at.clone().add(hd.at(0, big ? 0 : 0.07)).sub(hd.at(0, 0))); q.quaternion.copy(hd.basis).invert(); obj.add(q);
  }
  obj.visible = false; hd.node.add(obj);
  return { main, obj, at, shells: !main.length && !pistol, on: false, glow };
}
/** Повернути зброю до цілого вигляду (кінець перезаряджання, загибель бійця). */
export function endReload(hd: Hold) {
  const m = hd.mag; if (!m?.on) return;
  m.on = false; m.obj.visible = false; for (const [q, g] of m.main) q.geometry = g;
}
const ease = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
type Spot = 'fore' | 'mag' | 'low' | 'bag' | 'bolt' | 'pull';
const WAY_MAG: [number, Spot][] = [[0, 'fore'], [0.13, 'mag'], [0.19, 'mag'], [0.27, 'low'], [0.31, 'low'], [0.41, 'bag'], [0.45, 'bag'], [0.57, 'low'], [0.66, 'mag'], [0.71, 'mag'], [0.79, 'bolt'], [0.85, 'pull'], [0.89, 'bolt'], [1, 'fore']];
const WAY_SHELL: [number, Spot][] = [[0, 'fore'], [0.14, 'bag'], [0.18, 'bag'], [0.31, 'mag'], [0.35, 'mag'], [0.46, 'bag'], [0.5, 'bag'], [0.63, 'mag'], [0.67, 'mag'], [0.77, 'bolt'], [0.84, 'pull'], [0.89, 'bolt'], [1, 'fore']];

const F = new THREE.Vector3(), U = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3(), T = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Vector3(), W = new THREE.Vector3();
const oq = new THREE.Quaternion(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), Mi = new THREE.Matrix4();
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Що робить боєць: raise 1 — цілиться, 0 — ствол опущено; yaw — поворот до цілі; kick — віддача; free 1 — права рука зайнята (кидок, удар); prone 0..1; rest 0..1 — сошки стоять на упорі висотою top (світова Y), ahead — як далеко вперед від бійця сошки; reload 0..1 — хід перезаряджання (0 — немає). */
export interface HoldPose { raise: number; yaw: number; kick: number; free: number; prone: number; reload: number; rest?: number; top?: number; ahead?: number }

export function applyHold(obj: THREE.Object3D, inner: THREE.Object3D, L: ArmRig, R: ArmRig, hd: Hold, p: HoldPose) {
  const own = p.free > 0.01 ? [R.upper.quaternion.clone(), R.lower.quaternion.clone()] : null; // рух руки з анімації
  for (const [b, q] of hd.ref) b.quaternion.copy(q);
  obj.updateMatrixWorld(true);
  const h = hd.h, up = Math.max(p.raise, p.prone) * (1 - p.free * 0.7), pis = hd.kind === 'pistol', tube = hd.kind === 'tube';
  // напрямок ствола в осях бійця: +Z — уперед, +X — вліво
  const rt = p.free < 0.5 && p.reload > 0 && p.reload < 1 ? p.reload : 0, e = rt ? ease(rt / 0.14) * ease((1 - rt) / 0.14) : 0; // e — зброю підведено до себе для перезаряджання
  const pitch = mix(mix(pis ? -0.75 : tube ? 0.12 : -0.62, 0, up), tube ? 0 : mix(0.3, 0.12, p.prone), e) + p.kick * 0.07, yaw = mix(mix(pis || tube ? 0.1 : 0.5, 0, up) + p.yaw * mix(0.4, 1, up), 0.25, e);
  obj.getWorldQuaternion(oq);
  F.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).applyQuaternion(oq);
  U.set(0, 1, 0).applyQuaternion(oq); U.addScaledVector(F, -U.dot(F)).normalize(); Z.crossVectors(F, U);
  if (e && !tube) { U.addScaledVector(Z, 0.45 * e).normalize(); Z.crossVectors(F, U); } // нахил набік: горловина магазина до лівої руки
  Q.setFromRotationMatrix(M.makeBasis(F, U, Z)).multiply(hd.basis);
  // руків'я відносно правого плеча: приклад упирається в плече
  const fwd = pis ? mix(mix(0.4, 0.5, up), 0.36, e) : tube ? 0.3 : Math.max(0.25, Math.min(0.38, hd.back / h + 0.02));
  const side = pis ? 0.12 : tube ? -0.08 : mix(0.02, 0.03, up), down = tube ? 0 : mix(pis ? mix(-0.24, -0.02, up) : mix(-0.16, -0.05, up), mix(-0.12, 0, p.prone), e);
  R.upper.getWorldPosition(P);
  T.set(side - p.prone * (pis ? 0.12 : 0.13), down - p.prone * 0.01, 0).multiplyScalar(h).applyQuaternion(oq); P.add(T);
  T.set(Math.sin(yaw * 0.5), Math.sin(pitch) * 0.35, Math.cos(yaw * 0.5)).multiplyScalar((fwd + p.prone * (pis ? 0.06 : 0.14)) * h).applyQuaternion(oq); P.add(T).addScaledVector(F, -p.kick * 0.05 * h);
  const rest = p.rest ?? 0;
  if (rest > 0.01) { // сошки: піднімаємо або опускаємо зброю, щоб ніжки стали на упор
    const ft = hd.at(0.3, hd.foot ?? -0.1).sub(hd.grip).multiply(hd.scale).applyQuaternion(Q).add(P);
    P.y += Math.max(-0.3 * h, Math.min(0.4 * h, (p.top ?? ft.y) - ft.y)) * rest;
    inner.getWorldPosition(T); p.ahead = (ft.x - T.x) * F.x + (ft.z - T.z) * F.z;
  }
  const grip = P.clone();
  // цівка: якщо рука не дістає — береться ближче
  const off = hd.fore.clone().sub(hd.grip).multiply(hd.scale).applyQuaternion(Q);
  L.upper.getWorldPosition(S); L.lower.getWorldPosition(E); L.wrist.getWorldPosition(W);
  const reach = (S.distanceTo(E) + E.distanceTo(W)) * 0.96;
  const fore = new THREE.Vector3(); let k = 1;
  for (let i = 0; i < 8; i++, k -= 0.09) { fore.copy(grip).addScaledVector(off, k); if (fore.distanceTo(S) <= reach) break; }
  if (pis) fore.addScaledVector(U, -0.035 * h).addScaledVector(Z, -0.03 * h).addScaledVector(F, 0.02 * h); else fore.addScaledVector(U, -0.075 * h); // долоня знизу, а не поверх зброї
  let held: THREE.Vector3 | null = null; // зсув магазина разом із рукою
  if (rt) {
    const m = hd.mag ??= buildMag(hd), way = m.shells ? WAY_SHELL : WAY_MAG;
    if (!m.on) { m.on = true; for (const [q, , g] of m.main) q.geometry = g; }
    const gun = (v: THREE.Vector3) => v.clone().sub(hd.grip).multiply(hd.scale).applyQuaternion(Q).add(grip), home = gun(m.at), rest = fore.clone();
    const [gx] = SPOTS[hd.body] ?? [-0.34], spot = (s: Spot) => {
      if (s === 'fore') return rest;
      if (s === 'mag') return home;
      if (s === 'low') return home.clone().addScaledVector(U, -0.2 * h).addScaledVector(F, 0.04 * h);
      if (s === 'bag') return S.clone().add(new THREE.Vector3(mix(-0.02, 0.12, p.prone), mix(-0.42, -0.06, p.prone), mix(0.2, 0.1, p.prone)).multiplyScalar(h).applyQuaternion(oq)); // підсумок на поясі
      return pis ? gun(hd.at(-0.1 - (s === 'pull' ? 0.15 : 0), 0.12)) : tube || hd.body.startsWith('Shotgun') ? rest.clone().addScaledVector(F, s === 'pull' ? -0.1 * h : 0) : gun(hd.at(gx + (s === 'pull' ? 0.14 : 0.25), 0));
    };
    let i = 1; while (i < way.length - 1 && way[i][0] < rt) i++;
    fore.copy(spot(way[i - 1][1])).lerp(spot(way[i][1]), ease((rt - way[i - 1][0]) / (way[i][0] - way[i - 1][0])));
    const carry = m.shells ? rt > 0.16 && rt < 0.33 || rt > 0.48 && rt < 0.65 : rt > 0.19 && rt < 0.66;
    m.obj.visible = m.shells ? carry : !(rt >= DROP_AT && rt < 0.44) && (m.main.length > 0 || carry); // порожній упав на землю, новий — з підсумка
    fore.y = Math.max(fore.y, obj.getWorldPosition(T).y + 0.09 * h); // лежачи рука не заходить під землю
    const out = m.shells ? 0 : ease((rt - 0.19) / 0.06) * ease((0.66 - rt) / 0.06); // виступає з кулака, щоб його було видно
    for (const q of m.glow) q.emissiveIntensity = out;
    held = carry ? fore.clone().sub(home).addScaledVector(U, 0.06 * h * out).addScaledVector(F, 0.07 * h * out) : new THREE.Vector3();
  } else if (hd.mag?.on) endReload(hd);
  reachArm(inner, R, T.copy(grip).addScaledVector(U, -0.04 * h).addScaledVector(F, -0.02 * h).clone(), 1 + p.prone); reachArm(inner, L, fore, 0.7 + p.prone);
  if (own) { R.upper.quaternion.slerp(own[0], p.free); R.lower.quaternion.slerp(own[1], p.free); R.upper.updateMatrixWorld(true); }
  // саму зброю ставимо точно в розраховане місце, хоч вона й висить на кістці пальця
  P.copy(grip).sub(T.copy(hd.grip).multiply(hd.scale).applyQuaternion(Q));
  M.compose(P, Q, hd.scale).premultiply(Mi.copy(hd.node.parent!.matrixWorld).invert()).decompose(hd.node.position, hd.node.quaternion, hd.node.scale);
  hd.node.updateMatrixWorld(true);
  if (held && hd.mag) hd.mag.obj.position.copy(held.applyQuaternion(Q.invert()).divide(hd.scale));
}
