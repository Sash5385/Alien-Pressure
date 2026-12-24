import { nodeOf } from './game/catalog';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { applyTwoHands, loadModels, spawnModel } from './render/models';
import type { ArmorId, WeaponId } from './game/types';
import { loadUniform } from './game/uniform';



/** Боец в 3D для экрана снаряжения: форма, разгрузка, броня и оружие видны на фигуре; вращается мышью или пальцем. */
export function SoldierView({ weapon, armor, width, height, helmet, gear, sec, grenades, mags }: { weapon: WeaponId; armor: ArmorId; width: number; height: number; helmet?: string; gear?: string[]; sec?: string; grenades?: number; mags?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<{ scene: THREE.Scene; cur: THREE.Object3D | null; gen: number } | null>(null);
  // сцена й рендерер живуть, поки змінюється лише розмір; зміна спорядження лише міняє модель — без блимання й без нового WebGL-контексту
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let raf = 0;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(30, width / height, 0.1, 50);
    cam.position.set(2.0, 1.35, 3.9); // ближче: фігура на ~80% висоти
    const ctl = new OrbitControls(cam, renderer.domElement);
    ctl.target.set(0, 0.9, 0);
    ctl.enableZoom = false; ctl.enablePan = false;
    ctl.minPolarAngle = ctl.maxPolarAngle = Math.PI / 2.15; // только вокруг фигуры
    ctl.autoRotate = true; ctl.autoRotateSpeed = 1.1; ctl.enableDamping = true;
    scene.add(new THREE.HemisphereLight(0xbfd0e6, 0x3a3328, 1.1));
    const key = new THREE.DirectionalLight(0xfff0d8, 2.2); key.position.set(3, 4, 4); scene.add(key);
    const rim = new THREE.DirectionalLight(0x6fb4ff, 1.6); rim.position.set(-4, 2.5, -3); scene.add(rim);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.06, 40), new THREE.MeshStandardMaterial({ color: 0x1b2230, roughness: 0.8 }));
    disc.position.y = -0.03; scene.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.012, 8, 64), new THREE.MeshBasicMaterial({ color: 0x7ee0ff }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.005; scene.add(ring);
    const prev = sceneRef.current;
    sceneRef.current = { scene, cur: null, gen: (prev?.gen ?? 0) + 1 };
    setModel.current?.();
    const loop = () => { raf = requestAnimationFrame(loop); ctl.update(); renderer.render(scene, cam); };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      ctl.dispose(); renderer.dispose();
      scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry?.dispose(); } });
      el.removeChild(renderer.domElement);
      sceneRef.current = null;
    };
  }, [width, height]);
  const setModel = useRef<(() => void) | null>(null);
  const gearKey = (gear ?? []).join();
  useEffect(() => {
    const put = () => {
      const r = sceneRef.current; if (!r) return;
      const gen = ++r.gen;
      void loadModels(false).then(() => {
        const r2 = sceneRef.current; if (!r2 || r2.gen !== gen) return; // уже вибрано інше
        const sp = spawnModel('Soldier', 1.8, undefined, nodeOf(weapon), armor, undefined, { id: 1, cls: 'rifleman', kind: 'Soldier', weapon, helmet, gear, sec, grenades, mags });
        if (!sp) return;
        sp.actions.get('Idle')?.play();
        sp.mixer.update(0);
        sp.pose.raise = 0; // ствол опущено — зброя вся в кадрі
        applyTwoHands(sp);
        if (r2.cur) { r2.scene.remove(r2.cur); r2.cur.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry?.dispose(); }); }
        r2.cur = sp.obj; r2.scene.add(sp.obj);
      });
    };
    setModel.current = put;
    put();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weapon, armor, helmet, gearKey, sec, grenades, mags, loadUniform()]);
  return <div ref={host} style={{ width, height, touchAction: 'pan-y', cursor: 'grab' }} title="Потягни, щоб повернути" />;
}
