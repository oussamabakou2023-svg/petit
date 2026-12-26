import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

export class Actor {
  root = new THREE.Group();
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private mats: THREE.MeshStandardMaterial[] = [];
  private flashT = 0;
  private tint = new THREE.Color(0, 0, 0);
  clipName = '';

  constructor(gltf: GLTF, scale = 1, hide: string[] = []) {
    this.model = clone(gltf.scene);
    this.model.scale.setScalar(scale);
    this.root.add(this.model);
    const cache = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    this.model.traverse((o) => {
      if (hide.includes(o.name)) o.visible = false;
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        const src = m.material as THREE.MeshStandardMaterial;
        let mat = cache.get(src);
        if (!mat) {
          mat = src.clone();
          cache.set(src, mat);
          this.mats.push(mat);
        }
        m.material = mat;
        m.frustumCulled = false;
      }
    });
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const clip of gltf.animations) this.actions.set(clip.name, this.mixer.clipAction(clip));
  }

  has(name: string) {
    return this.actions.has(name);
  }

  duration(name: string) {
    return this.actions.get(name)?.getClip().duration ?? 1;
  }

  /** Play a clip; `dur` stretches the clip to last that many seconds. */
  play(name: string, opts: { loop?: boolean; speed?: number; fade?: number; dur?: number; restart?: boolean } = {}) {
    const a = this.actions.get(name);
    if (!a) return;
    const { loop = true, speed = 1, fade = 0.15, dur, restart = false } = opts;
    const ts = dur ? a.getClip().duration / dur : speed;
    if (a === this.current && !restart) {
      a.timeScale = ts;
      return;
    }
    a.reset();
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    a.clampWhenFinished = !loop;
    a.timeScale = ts;
    a.enabled = true;
    a.setEffectiveWeight(1);
    if (this.current && this.current !== a) a.crossFadeFrom(this.current, fade, false);
    a.play();
    this.current = a;
    this.clipName = name;
  }

  flash() {
    this.flashT = 0.14;
  }

  setTint(hex: number) {
    this.tint.setHex(hex);
  }

  update(dt: number) {
    this.mixer.update(dt);
    this.flashT = Math.max(0, this.flashT - dt);
    const f = this.flashT > 0 ? 0.9 : 0;
    for (const m of this.mats) m.emissive.setRGB(this.tint.r + f, this.tint.g + f, this.tint.b + f);
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mats.forEach((m) => m.dispose());
    this.root.removeFromParent();
  }
}
