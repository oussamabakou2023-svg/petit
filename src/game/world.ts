import * as THREE from 'three';
import type { Models } from './assets';
import type { FX } from './fx';

export const BOUND = 22.5;
export const OBSTACLES: { x: number; z: number; r: number }[] = [
  { x: -11, z: -10, r: 1.4 }, { x: 11, z: -10, r: 1.4 }, { x: -11, z: 10, r: 1.4 }, { x: 11, z: 10, r: 1.4 },
];

interface Place { x: number; y?: number; z: number; r?: number; s?: number; sy?: number; }

export class World {
  private flames: THREE.Vector3[] = [];
  private lights: THREE.PointLight[] = [];
  private rune!: THREE.ShaderMaterial;
  private t = 0;
  moon: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;

  constructor(private scene: THREE.Scene, models: Models) {
    scene.background = new THREE.Color(0x07060f);
    scene.fog = new THREE.FogExp2(0x0b0a18, 0.012);

    this.hemi = new THREE.HemisphereLight(0x8a9cff, 0x3a2418, 1.15);
    scene.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0xbfd0ff, 2.1);
    this.moon.position.set(12, 24, 10);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    const c = this.moon.shadow.camera;
    c.left = -24; c.right = 24; c.top = 24; c.bottom = -24; c.far = 70;
    this.moon.shadow.bias = -0.0005;
    this.moon.shadow.normalBias = 0.04;
    scene.add(this.moon, this.moon.target);

    const dungeon = models.dungeon.scene;
    dungeon.updateMatrixWorld(true);
    const instances = (name: string, list: Place[], shadow = true, shade = 1) => {
      const piece = dungeon.getObjectByName(name);
      if (!piece || !list.length) return;
      const dummy = new THREE.Object3D();
      const mat = new THREE.Matrix4();
      piece.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        let material = mesh.material as THREE.MeshStandardMaterial;
        if (shade !== 1) {
          material = material.clone();
          material.color.multiplyScalar(shade);
          material.roughness = 0.95;
        }
        const inst = new THREE.InstancedMesh(mesh.geometry, material, list.length);
        list.forEach((p, i) => {
          dummy.position.set(p.x, p.y ?? 0, p.z);
          dummy.rotation.set(0, p.r ?? 0, 0);
          const s = p.s ?? 1;
          dummy.scale.set(s, s * (p.sy ?? 1), s);
          dummy.updateMatrix();
          inst.setMatrixAt(i, mat.multiplyMatrices(dummy.matrix, mesh.matrixWorld));
        });
        inst.receiveShadow = true;
        inst.castShadow = shadow;
        inst.computeBoundingSphere();
        scene.add(inst);
      });
    };

    // Floor
    const floors: Record<string, Place[]> = {};
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 12; i++) {
      for (let j = 0; j < 12; j++) {
        const x = -22 + i * 4;
        const z = -22 + j * 4;
        const v = rnd();
        const edge = i === 0 || j === 0 || i === 11 || j === 11;
        const n = edge && v < 0.3 ? 'floor_tile_large_rocks' : 'floor_tile_large';
        (floors[n] ||= []).push({ x, z, r: Math.floor(rnd() * 4) * (Math.PI / 2) });
      }
    }
    Object.entries(floors).forEach(([n, l]) => instances(n, l, false, 0.42));

    // Walls
    const walls: Record<string, Place[]> = {};
    for (let i = 0; i < 12; i++) {
      const p = -22 + i * 4;
      const pick = () => {
        const v = rnd();
        return v < 0.14 ? 'wall_cracked' : v < 0.24 ? 'wall_archedwindow_gated' : 'wall';
      };
      (walls[i === 5 || i === 6 ? 'wall_gated' : pick()] ||= []).push({ x: p, z: -24.4 });
      (walls[pick()] ||= []).push({ x: -24.4, z: p, r: Math.PI / 2 });
      (walls[pick()] ||= []).push({ x: 24.4, z: p, r: -Math.PI / 2 });
      (walls.wall ||= []).push({ x: p, z: 24.4, r: Math.PI, sy: 0.22 });
    }
    Object.entries(walls).forEach(([n, l]) => instances(n, l));

    instances('pillar_decorated', OBSTACLES.map((o) => ({ x: o.x, z: o.z })));
    instances('column', [[-24.4, -24.4], [24.4, -24.4], [-24.4, 24.4], [24.4, 24.4]].map(([x, z]) => ({ x, z, s: 1.6 })));

    instances('banner_patternA_red', [-16, 0, 16].map((x) => ({ x, y: 0.2, z: -23.7 })));
    instances('banner_patternB_blue', [-12, 4, 14].flatMap((z) => [{ x: -23.7, y: 0.2, z, r: Math.PI / 2 }, { x: 23.7, y: 0.2, z, r: -Math.PI / 2 }]));

    instances('barrel_large', [{ x: -21.8, z: -21.8 }, { x: -19.6, z: -22.3 }, { x: 22, z: 15 }]);
    instances('barrel_small_stack', [{ x: -22, z: -19 }, { x: 22, z: 17.5 }]);
    instances('box_stacked', [{ x: 21.5, z: -21.5, r: 0.4 }, { x: -22, z: 20, r: 1 }]);
    instances('crates_stacked', [{ x: 18, z: -22 }, { x: -22, z: 8, r: 1.6 }]);
    instances('rubble_large', [{ x: -20, z: 21.5 }, { x: 23, z: -6, r: 1.5 }]);
    instances('chest_gold', [{ x: -6, z: -22.4 }, { x: 6, z: -22.4 }]);
    instances('coin_stack_large', [{ x: -4.4, z: -22.6 }, { x: 4.4, z: -22.4 }]);
    instances('keg_decorated', [{ x: 22, z: 3, r: -1.57 }]);
    instances('candle_triple', [{ x: -8, z: -22.5 }, { x: 8, z: -22.5 }, { x: -22.5, z: -3 }, { x: 22.5, z: -14 }]);

    // Torches with real flames
    const torches: Place[] = [
      { x: -8, z: -23.6 }, { x: 8, z: -23.6 }, { x: -23.6, z: -8, r: Math.PI / 2 }, { x: -23.6, z: 8, r: Math.PI / 2 },
      { x: 23.6, z: -8, r: -Math.PI / 2 }, { x: 23.6, z: 8, r: -Math.PI / 2 },
    ].map((p) => ({ ...p, y: 2 }));
    instances('torch_mounted', torches, false);
    for (const t of torches) {
      const fwd = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), t.r ?? 0);
      const flame = new THREE.Vector3(t.x, 3.1, t.z).addScaledVector(fwd, 0.55);
      this.flames.push(flame);
      const l = new THREE.PointLight(0xff8a3a, 60, 20, 1.8);
      l.position.copy(flame).addScaledVector(fwd, 0.8);
      scene.add(l);
      this.lights.push(l);
    }
    for (const o of OBSTACLES) this.flames.push(new THREE.Vector3(o.x, 4.3, o.z));

    // Magic rune circle
    this.rune = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uC: { value: new THREE.Color(0x6a4cff) } },
      vertexShader: `varying vec2 vU; void main(){ vU=uv*2.0-1.0; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `varying vec2 vU; uniform float uT; uniform vec3 uC;
        float ring(float r,float at,float w){ return smoothstep(w,0.0,abs(r-at)); }
        void main(){ float r=length(vU); float a=atan(vU.y,vU.x);
          float c=ring(r,0.95,0.012)+ring(r,0.82,0.008)+ring(r,0.42,0.008);
          float g=step(0.55,sin((a+uT*0.15)*36.0)*sin(r*120.0))*step(0.84,r)*step(r,0.93);
          float star=0.0; for(int i=0;i<6;i++){ float an=float(i)*1.0472+uT*-0.1; vec2 n=vec2(cos(an),sin(an)); star+=smoothstep(0.008,0.0,abs(dot(vU,n)-0.41))*step(r,0.82); }
          float pulse=0.6+0.4*sin(uT*2.0-r*9.0);
          float al=(c+g*0.7+star*0.7)*pulse; gl_FragColor=vec4(uC*1.2,al*0.55); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const rune = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), this.rune);
    rune.rotation.x = -Math.PI / 2;
    rune.position.y = 0.09;
    scene.add(rune);

    // Abyss below and distant stars
    const under = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshBasicMaterial({ color: 0x05040b }));
    under.rotation.x = -Math.PI / 2;
    under.position.y = -3;
    scene.add(under);
    const sg = new THREE.BufferGeometry();
    const sp = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 80 + Math.random() * 90;
      sp.set([Math.cos(a) * r, Math.random() * 70 - 2, Math.sin(a) * r], i * 3);
    }
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0x99aaff, size: 0.5, fog: false })));
    const moonBall = new THREE.Mesh(new THREE.SphereGeometry(6, 32, 16), new THREE.MeshBasicMaterial({ color: 0xcfd8ff, fog: false }));
    moonBall.position.set(40, 34, -110);
    scene.add(moonBall);
  }

  setMood(color: number, sky: number) {
    this.rune.uniforms.uC.value.set(color);
    this.hemi.color.set(sky);
  }

  update(dt: number, fx: FX, focus: THREE.Vector3) {
    this.t += dt;
    this.rune.uniforms.uT.value = this.t;
    this.lights.forEach((l, i) => (l.intensity = 55 + Math.sin(this.t * 11 + i * 3) * 8 + Math.sin(this.t * 23 + i) * 6));
    for (const f of this.flames) {
      if (Math.random() < dt * 40) {
        fx.spawn(f.x + (Math.random() - 0.5) * 0.25, f.y, f.z + (Math.random() - 0.5) * 0.25, 0, 1 + Math.random(), 0,
          Math.random() < 0.5 ? 0xff6a10 : 0xffb030, 0.35 + Math.random() * 0.35, 0.35 + Math.random() * 0.3);
      }
    }
    if (Math.random() < dt * 20) {
      fx.spawn(focus.x + (Math.random() - 0.5) * 30, Math.random() * 0.5, focus.z + (Math.random() - 0.5) * 30,
        (Math.random() - 0.5) * 0.5, 0.4 + Math.random() * 0.8, (Math.random() - 0.5) * 0.5, Math.random() < 0.5 ? 0x7755ff : 0xff7733, 0.12, 3);
    }
    this.moon.position.set(focus.x + 12, 24, focus.z + 10);
    this.moon.target.position.set(focus.x, 0, focus.z);
  }

  dispose() {
    this.scene.clear();
  }
}
