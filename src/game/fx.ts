import * as THREE from 'three';

const MAX = 4000;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; r: number; g: number; b: number; grav: number; drag: number; }

interface Temp { obj: THREE.Object3D; t: number; dur: number; update: (k: number, dt: number) => void; dispose?: () => void; }

export interface BurstOpts {
  count?: number; color?: number; speed?: number; size?: number; life?: number; grav?: number; up?: number; spread?: number; drag?: number;
}

const ringGeo = new THREE.RingGeometry(0.82, 1, 64);
const discGeo = new THREE.CircleGeometry(1, 48);
const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
const boneGeo = new THREE.BoxGeometry(0.34, 0.1, 0.1);
const segGeo = new THREE.BoxGeometry(1, 1, 1);

const addMat = (color: number, opacity = 1) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });

export class FX {
  private scene: THREE.Scene;
  private parts: P[] = [];
  private geo = new THREE.BufferGeometry();
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 3);
  private siz = new Float32Array(MAX);
  private temps: Temp[] = [];
  private textCache = new Map<string, THREE.SpriteMaterial>();
  private debris: { m: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3; t: number }[] = [];
  private debrisMat = new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.8 });
  points: THREE.Points;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.siz, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; uniform float uScale;
        void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*uScale/-mv.z; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vC; void main(){ float d=length(gl_PointCoord-0.5)*2.0; float a=smoothstep(1.0,0.0,d); gl_FragColor=vec4(vC*(a+pow(a,4.0)),a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  setScale(h: number) {
    (this.points.material as THREE.ShaderMaterial).uniforms.uScale.value = h * 0.9;
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number, size: number, life: number, grav = 0, drag = 0) {
    if (this.parts.length >= MAX) return;
    this.parts.push({ x, y, z, vx, vy, vz, life, max: life, size, r: ((color >> 16) & 255) / 255, g: ((color >> 8) & 255) / 255, b: (color & 255) / 255, grav, drag });
  }

  burst(at: THREE.Vector3, o: BurstOpts = {}) {
    const { count = 20, color = 0xffaa33, speed = 6, size = 0.3, life = 0.6, grav = 9, up = 2, spread = 0.2, drag = 2 } = o;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = rand(-0.3, 1);
      const s = rand(0.3, 1) * speed;
      this.spawn(at.x + rand(-spread, spread), at.y + rand(-spread, spread), at.z + rand(-spread, spread),
        Math.cos(a) * s, e * s * 0.7 + up, Math.sin(a) * s, color, size * rand(0.5, 1.4), life * rand(0.6, 1.3), grav, drag);
    }
  }

  private addTemp(obj: THREE.Object3D, dur: number, update: Temp['update'], dispose?: () => void) {
    this.scene.add(obj);
    this.temps.push({ obj, t: 0, dur, update, dispose });
  }

  ring(x: number, z: number, radius: number, color: number, dur = 0.45, y = 0.15) {
    const m = new THREE.Mesh(ringGeo, addMat(color));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    this.addTemp(m, dur, (k) => {
      const s = radius * (0.15 + 0.85 * (1 - (1 - k) ** 3));
      m.scale.set(s, s, 1);
      m.material.opacity = 0.75 * (1 - k);
    }, () => m.material.dispose());
  }

  flash(x: number, z: number, radius: number, color: number, dur = 0.3) {
    const m = new THREE.Mesh(discGeo, addMat(color, 0.35));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.12, z);
    m.scale.set(radius, radius, 1);
    this.addTemp(m, dur, (k) => (m.material.opacity = 0.32 * (1 - k)), () => m.material.dispose());
  }

  /** Danger zone that fills over `dur` seconds. */
  telegraph(x: number, z: number, radius: number, dur: number, color = 0xff2a1a) {
    const g = new THREE.Group();
    g.position.set(x, 0.1, z);
    g.rotation.x = -Math.PI / 2;
    const outline = new THREE.Mesh(ringGeo, addMat(color, 0.9));
    outline.scale.set(radius * 1.02, radius * 1.02, 1);
    const fill = new THREE.Mesh(discGeo, addMat(color, 0.25));
    g.add(outline, fill);
    this.addTemp(g, dur, (k) => {
      fill.scale.set(radius * k, radius * k, 1);
      fill.material.opacity = 0.2 + 0.3 * k;
    }, () => { outline.material.dispose(); fill.material.dispose(); });
  }

  beam(x: number, z: number, radius: number, color: number, height = 8, dur = 0.7) {
    const m = new THREE.Mesh(beamGeo, addMat(color, 0.25));
    m.position.set(x, height / 2, z);
    this.addTemp(m, dur, (k) => {
      const r = radius * (1 - k * 0.7);
      m.scale.set(r, height, r);
      m.material.opacity = 0.22 * (1 - k);
    }, () => m.material.dispose());
  }

  slash(pos: THREE.Vector3, facing: number, radius: number, arc: number, color: number, flip = false) {
    const geo = new THREE.RingGeometry(radius * 0.45, radius, 32, 1, -arc, arc * 2);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uK: { value: 0 }, uC: { value: new THREE.Color(color) }, uArc: { value: arc }, uR: { value: radius }, uFlip: { value: flip ? -1 : 1 } },
      vertexShader: `varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `varying vec2 vP; uniform float uK,uArc,uR,uFlip; uniform vec3 uC;
        void main(){ float a=atan(vP.y,vP.x)*uFlip; float t=(a+uArc)/(2.0*uArc); float head=uK*1.8;
        float trail=smoothstep(head-0.8,head,t)*step(t,head); float r=smoothstep(0.45,1.0,length(vP)/uR);
        float al=trail*r*(1.0-smoothstep(0.6,1.0,uK)); gl_FragColor=vec4(mix(uC,vec3(1.0),r*r*r*0.45)*1.15,al*r*0.8); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    const g = new THREE.Group();
    g.add(m);
    g.position.set(pos.x, pos.y + 1.1, pos.z);
    g.rotation.y = facing - Math.PI / 2;
    g.rotation.x = flip ? 0.12 : -0.12;
    this.addTemp(g, 0.28, (k) => (mat.uniforms.uK.value = k), () => { geo.dispose(); mat.dispose(); });
  }

  lightning(a: THREE.Vector3, b: THREE.Vector3, color = 0x88ccff) {
    const g = new THREE.Group();
    const mat = addMat(color);
    let prev = a.clone();
    const n = 7;
    for (let i = 1; i <= n; i++) {
      const p = a.clone().lerp(b, i / n);
      if (i < n) p.add(new THREE.Vector3(rand(-0.5, 0.5), rand(-0.5, 0.5), rand(-0.5, 0.5)));
      const s = new THREE.Mesh(segGeo, mat);
      s.position.copy(prev).lerp(p, 0.5);
      s.scale.set(0.09, 0.09, prev.distanceTo(p));
      s.lookAt(p);
      g.add(s);
      prev = p;
    }
    this.addTemp(g, 0.18, (k) => (mat.opacity = 1 - k), () => mat.dispose());
  }

  /** A falling fireball that calls onImpact when it lands. */
  meteor(x: number, z: number, color: number, dur: number, onImpact: () => void) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 0), new THREE.MeshBasicMaterial({ color }));
    let done = false;
    this.addTemp(m, dur, (k, dt) => {
      m.position.set(x + (1 - k) * 6, (1 - k * k) * 18 + 0.5, z - (1 - k) * 4);
      m.rotation.x += dt * 8;
      for (let i = 0; i < 3; i++) this.spawn(m.position.x + rand(-0.3, 0.3), m.position.y + rand(-0.3, 0.3), m.position.z + rand(-0.3, 0.3), rand(-1, 1), rand(0, 2), rand(-1, 1), color, rand(0.6, 1.2), 0.4);
      if (k >= 1 && !done) { done = true; onImpact(); }
    }, () => { m.geometry.dispose(); (m.material as THREE.Material).dispose(); });
  }

  text(at: THREE.Vector3, str: string, color: string, size = 1) {
    const key = str + color;
    let mat = this.textCache.get(key);
    if (!mat) {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 96;
      const x = c.getContext('2d')!;
      x.font = '900 60px Cairo, Tahoma, sans-serif';
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.lineWidth = 10; x.strokeStyle = 'rgba(0,0,0,0.85)';
      x.strokeText(str, 128, 48);
      x.fillStyle = color;
      x.fillText(str, 128, 48);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
      if (this.textCache.size > 300) {
        this.textCache.forEach((v) => { v.map?.dispose(); v.dispose(); });
        this.textCache.clear();
      }
      this.textCache.set(key, mat);
    }
    const s = new THREE.Sprite(mat);
    s.renderOrder = 20;
    s.position.set(at.x + rand(-0.4, 0.4), at.y, at.z);
    const vx = rand(-0.8, 0.8);
    this.addTemp(s, 0.75, (k, dt) => {
      s.position.y += dt * 3 * (1 - k);
      s.position.x += vx * dt;
      const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.8 : 1.4 - Math.min(0.4, (k - 0.15) * 2);
      const fade = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      s.scale.set(2.4 * size * pop * fade, 0.9 * size * pop * fade, 1);
    });
  }

  bones(at: THREE.Vector3, n: number, scale = 1) {
    for (let i = 0; i < n && this.debris.length < 160; i++) {
      const m = new THREE.Mesh(boneGeo, this.debrisMat);
      m.position.set(at.x, at.y + rand(0.3, 1.8) * scale, at.z);
      m.scale.setScalar(rand(0.6, 1.5) * scale);
      this.scene.add(m);
      this.debris.push({ m, v: new THREE.Vector3(rand(-5, 5), rand(3, 9), rand(-5, 5)), spin: new THREE.Vector3(rand(-12, 12), rand(-12, 12), rand(-12, 12)), t: 0 });
    }
  }

  update(dt: number) {
    let n = 0;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.parts[i] = this.parts[this.parts.length - 1];
        this.parts.pop();
        continue;
      }
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d; p.vz *= d;
      p.vy -= p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.05 && p.grav > 0) { p.y = 0.05; p.vy *= -0.4; }
    }
    for (const p of this.parts) {
      const k = p.life / p.max;
      this.pos[n * 3] = p.x; this.pos[n * 3 + 1] = p.y; this.pos[n * 3 + 2] = p.z;
      this.col[n * 3] = p.r * 1.3; this.col[n * 3 + 1] = p.g * 1.3; this.col[n * 3 + 2] = p.b * 1.3;
      this.siz[n] = p.size * Math.min(1, k * 2);
      n++;
    }
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;

    for (let i = 0; i < this.temps.length; i++) {
      const t = this.temps[i];
      t.t += dt;
      const k = Math.min(1, t.t / t.dur);
      t.update(k, dt);
      if (k >= 1) {
        this.scene.remove(t.obj);
        t.dispose?.();
        this.temps.splice(i--, 1);
      }
    }

    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.t += dt;
      d.v.y -= 22 * dt;
      d.m.position.addScaledVector(d.v, dt);
      if (d.m.position.y < 0.08) {
        d.m.position.y = 0.08;
        d.v.y *= -0.35; d.v.x *= 0.6; d.v.z *= 0.6;
        d.spin.multiplyScalar(0.6);
      }
      d.m.rotation.x += d.spin.x * dt; d.m.rotation.y += d.spin.y * dt; d.m.rotation.z += d.spin.z * dt;
      if (d.t > 3) d.m.position.y -= (d.t - 3) * 0.3;
      if (d.t > 3.6) { this.scene.remove(d.m); this.debris.splice(i, 1); }
    }
  }

  clear() {
    this.temps.forEach((t) => { this.scene.remove(t.obj); t.dispose?.(); });
    this.temps = [];
    this.debris.forEach((d) => this.scene.remove(d.m));
    this.debris = [];
    this.parts = [];
  }
}
