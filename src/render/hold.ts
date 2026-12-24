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
type Kind = 'long' | 'pistol' | 'tube';
/** Довжина корпусу в одиницях пакета, для якої рідний розмір вузла підходить: коротші моделі не розтягуємо до повної гвинтівки. */
const REF: [RegExp, number, number][] = [[/^(Pistol|Revolver)/, 0, 0.8], [/^Submachine/, 4.4, 1.02], [/^Sniper/, 7.2, 0.88], [/^Shotgun/, 0, 0.95], [/^(Assault|Bullpup)/, 5.4, 1]];

export interface Hold { node: THREE.Object3D; kind: Kind; scale: THREE.Vector3; basis: THREE.Quaternion; grip: THREE.Vector3; fore: THREE.Vector3; back: number; h: number; ref: [THREE.Object3D, THREE.Quaternion][] }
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
    ref: rigs.flatMap(a => [a.upper, a.lower].map(b => [b, b.quaternion.clone()] as [THREE.Object3D, THREE.Quaternion])) };
}

const F = new THREE.Vector3(), U = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3(), T = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Vector3(), W = new THREE.Vector3();
const oq = new THREE.Quaternion(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), Mi = new THREE.Matrix4();
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Що робить боєць: raise 1 — цілиться, 0 — ствол опущено; yaw — поворот до цілі; kick — віддача; free 1 — права рука зайнята (кидок, удар); prone 0..1. */
export interface HoldPose { raise: number; yaw: number; kick: number; free: number; prone: number }

export function applyHold(obj: THREE.Object3D, inner: THREE.Object3D, L: ArmRig, R: ArmRig, hd: Hold, p: HoldPose) {
  const own = p.free > 0.01 ? [R.upper.quaternion.clone(), R.lower.quaternion.clone()] : null; // рух руки з анімації
  for (const [b, q] of hd.ref) b.quaternion.copy(q);
  obj.updateMatrixWorld(true);
  const h = hd.h, up = Math.max(p.raise, p.prone) * (1 - p.free * 0.7), pis = hd.kind === 'pistol', tube = hd.kind === 'tube';
  // напрямок ствола в осях бійця: +Z — уперед, +X — вліво
  const pitch = mix(pis ? -0.75 : tube ? 0.12 : -0.62, 0, up) + p.kick * 0.07, yaw = mix(pis || tube ? 0.1 : 0.5, 0, up) + p.yaw * mix(0.4, 1, up);
  obj.getWorldQuaternion(oq);
  F.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).applyQuaternion(oq);
  U.set(0, 1, 0).applyQuaternion(oq); U.addScaledVector(F, -U.dot(F)).normalize(); Z.crossVectors(F, U);
  Q.setFromRotationMatrix(M.makeBasis(F, U, Z)).multiply(hd.basis);
  // руків'я відносно правого плеча: приклад упирається в плече
  const fwd = pis ? mix(0.4, 0.5, up) : tube ? 0.3 : Math.max(0.25, Math.min(0.38, hd.back / h + 0.02));
  const side = pis ? 0.12 : tube ? -0.08 : mix(0.02, 0.03, up), down = pis ? mix(-0.24, -0.02, up) : tube ? 0 : mix(-0.16, -0.05, up);
  R.upper.getWorldPosition(P);
  T.set(side - p.prone * (pis ? 0.12 : 0.13), down - p.prone * 0.01, 0).multiplyScalar(h).applyQuaternion(oq); P.add(T);
  T.set(Math.sin(yaw * 0.5), Math.sin(pitch) * 0.35, Math.cos(yaw * 0.5)).multiplyScalar((fwd + p.prone * (pis ? 0.06 : 0.14)) * h).applyQuaternion(oq); P.add(T).addScaledVector(F, -p.kick * 0.05 * h);
  const grip = P.clone();
  // цівка: якщо рука не дістає — береться ближче
  const off = hd.fore.clone().sub(hd.grip).multiply(hd.scale).applyQuaternion(Q);
  L.upper.getWorldPosition(S); L.lower.getWorldPosition(E); L.wrist.getWorldPosition(W);
  const reach = (S.distanceTo(E) + E.distanceTo(W)) * 0.96;
  const fore = new THREE.Vector3(); let k = 1;
  for (let i = 0; i < 8; i++, k -= 0.09) { fore.copy(grip).addScaledVector(off, k); if (fore.distanceTo(S) <= reach) break; }
  if (pis) fore.addScaledVector(U, -0.035 * h).addScaledVector(Z, -0.03 * h).addScaledVector(F, 0.02 * h); else fore.addScaledVector(U, -0.075 * h); // долоня знизу, а не поверх зброї
  reachArm(inner, R, T.copy(grip).addScaledVector(U, -0.04 * h).addScaledVector(F, -0.02 * h).clone(), 1 + p.prone); reachArm(inner, L, fore, 0.7 + p.prone);
  if (own) { R.upper.quaternion.slerp(own[0], p.free); R.lower.quaternion.slerp(own[1], p.free); R.upper.updateMatrixWorld(true); }
  // саму зброю ставимо точно в розраховане місце, хоч вона й висить на кістці пальця
  P.copy(grip).sub(T.copy(hd.grip).multiply(hd.scale).applyQuaternion(Q));
  M.compose(P, Q, hd.scale).premultiply(Mi.copy(hd.node.parent!.matrixWorld).invert()).decompose(hd.node.position, hd.node.quaternion, hd.node.scale);
  hd.node.updateMatrixWorld(true);
}
