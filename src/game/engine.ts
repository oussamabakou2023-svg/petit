import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { Models } from './assets';
import { Actor } from './actor';
import { audio } from './audio';
import { FX } from './fx';
import { BOUND, OBSTACLES, World } from './world';
import { baseStats, ENEMIES, HEROES, UPGRADES, type EnemyDef, type EnemyKind, type HeroDef, type HeroId, type Stats, type Upgrade } from './data';

export type Phase = 'menu' | 'playing' | 'upgrade' | 'paused' | 'over' | 'victory';
export type Action = 'dodge' | 'skill' | 'ult';

export interface Hud {
  hp: number; maxHp: number; stamina: number; skill: number; rage: number; ultActive: boolean;
  wave: number; left: number; score: number; kills: number; combo: number; time: number;
  boss: { name: string; hp: number } | null;
  banner: { id: number; text: string; sub: string } | null;
}

export interface UIEvents {
  phase: (p: Phase) => void;
  hud: (h: Hud) => void;
  upgrades: (u: Upgrade[]) => void;
}

interface Enemy {
  kind: EnemyKind; def: EnemyDef; actor: Actor; pos: THREE.Vector3;
  hp: number; maxHp: number; dmg: number; speed: number;
  state: 'spawn' | 'chase' | 'attack' | 'dead';
  t: number; cd: number; stun: number; frozen: number; burn: number; burnTick: number; orbitCd: number;
  knock: THREE.Vector3; hitDone: boolean; boss: boolean; move: string; dir: THREE.Vector3; enraged: boolean;
  bar: THREE.Group; fill: THREE.Mesh; ice?: THREE.Mesh;
}

interface Shot { mesh: THREE.Object3D; vel: THREE.Vector3; life: number; dmg: number; friendly: boolean; hit: Set<Enemy>; pierce: number; color: number; explode: number; }
interface Drop { mesh: THREE.Mesh; kind: 'heal' | 'soul'; t: number; v: THREE.Vector3; }
interface Delayed { t: number; fn: () => void; }

const V = THREE.Vector3;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const yawTo = (from: THREE.Vector3, to: THREE.Vector3) => Math.atan2(to.x - from.x, to.z - from.z);
const flatDist = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
const fwd = (yaw: number) => new V(Math.sin(yaw), 0, Math.cos(yaw));

const barGeo = new THREE.PlaneGeometry(1, 1);
const barBg = new THREE.MeshBasicMaterial({ color: 0x140808, depthTest: false, transparent: true, opacity: 0.85 });
const barFg = new THREE.MeshBasicMaterial({ color: 0xff3b30, depthTest: false, transparent: true });
const orbGeo = new THREE.IcosahedronGeometry(0.28, 1);
const soulGeo = new THREE.OctahedronGeometry(0.2);
const iceGeo = new THREE.IcosahedronGeometry(1, 0);
const iceMat = new THREE.MeshStandardMaterial({ color: 0x99ddff, emissive: 0x2266aa, transparent: true, opacity: 0.45, roughness: 0.1, depthWrite: false });

const FinalShader = {
  uniforms: { tDiffuse: { value: null }, uHurt: { value: 0 }, uAberr: { value: 0 }, uRage: { value: 0 } },
  vertexShader: `varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `varying vec2 vU; uniform sampler2D tDiffuse; uniform float uHurt,uAberr,uRage;
    void main(){ vec2 d=vU-0.5; float ab=uAberr*0.012;
      vec3 c=vec3(texture2D(tDiffuse,vU+d*ab).r, texture2D(tDiffuse,vU).g, texture2D(tDiffuse,vU-d*ab).b);
      float v=smoothstep(0.35,0.85,length(d));
      c*=1.0-v*0.55; c=mix(c,vec3(0.6,0.0,0.0),v*clamp(uHurt+uRage*0.5,0.0,1.0));
      float l=dot(c,vec3(0.299,0.587,0.114)); c=mix(vec3(l),c,1.12);
      gl_FragColor=vec4(c,1.0); }`,
};

export class Game {
  phase: Phase = 'menu';
  touch = { x: 0, y: 0, attack: false, active: false };
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private final: ShaderPass;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, 1, 0.5, 400);
  private world: World;
  private fx: FX;
  private raf = 0;
  private last = performance.now();
  private ro: ResizeObserver;
  private keys = new Set<string>();
  private mouse = new THREE.Vector2();
  private mouseDown = false;
  private aim = new V(0, 0, 5);
  private ray = new THREE.Raycaster();
  private ground = new THREE.Plane(new V(0, 1, 0), 0);
  private zoom = 1;
  private shake = 0;
  private hurtFx = 0;
  private hitStop = 0;
  private slowMo = 0;
  private hudT = 0;
  private quality = true;
  private slowFrames = 0;

  // menu
  private previews: Actor[] = [];
  private extras: Actor[] = [];
  private selected: HeroId = 'knight';

  // run state
  private hero!: HeroDef;
  private player: Actor | null = null;
  private stats: Stats = baseStats();
  private taken: Record<string, number> = {};
  private hp = 100;
  private stamina = 100;
  private skillCd = 0;
  private rage = 0;
  private ultT = 0;
  private ultTick = 0;
  private yaw = 0;
  private pState: 'free' | 'attack' | 'dodge' | 'skill' | 'dead' = 'free';
  private pT = 0;
  private pDur = 0;
  private pHit = false;
  private comboStep = 0;
  private comboReset = 0;
  private invuln = 0;
  private dashDir = new V();
  private leapFrom = new V();
  private leapTo = new V();
  private dashHit = new Set<Enemy>();
  private stepT = 0;
  private blades: THREE.Mesh[] = [];
  private bladeA = 0;
  private enemies: Enemy[] = [];
  private shots: Shot[] = [];
  private drops: Drop[] = [];
  private delayed: Delayed[] = [];
  private queue: EnemyKind[] = [];
  private spawnT = 0;
  private wave = 0;
  private waveDone = false;
  private endless = false;
  private score = 0;
  private kills = 0;
  private hitCombo = 0;
  private hitComboT = 0;
  private time = 0;
  private bannerData: Hud['banner'] = null;
  private bannerId = 0;
  private playerLight = new THREE.PointLight(0xffffff, 12, 9, 2);
  private arrow = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 3).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff5544, transparent: true, opacity: 0.85 }));

  constructor(private container: HTMLElement, private models: Models, private ui: UIEvents) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.appendChild(this.renderer.domElement);

    this.world = new World(this.scene, models);
    this.fx = new FX(this.scene);
    this.scene.add(this.playerLight);
    this.arrow.scale.y = 0.3;
    this.arrow.visible = false;
    this.scene.add(this.arrow);

    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.42, 0.4, 0.88);
    this.composer.addPass(this.bloom);
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
    this.composer.addPass(new OutputPass());

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    this.bindInput();
    this.showMenu();
    this.camera.position.set(0, 8, 24);
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  // ───────────────────────── setup / UI API ─────────────────────────
  private resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fx.setScale(h * this.renderer.getPixelRatio());
  }

  setQuality(high: boolean) {
    this.quality = high;
    this.bloom.enabled = high;
    this.world.moon.castShadow = high;
    this.renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio, 1.6) : 1);
    this.resize();
  }

  private listeners: [EventTarget, string, EventListener][] = [];
  private on<E extends Event>(t: EventTarget, n: string, f: (e: E) => void) {
    t.addEventListener(n, f as EventListener);
    this.listeners.push([t, n, f as EventListener]);
  }

  private bindInput() {
    const el = this.renderer.domElement;
    this.on<KeyboardEvent>(window, 'keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && this.phase === 'playing') e.preventDefault();
      this.keys.add(e.code);
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (this.phase === 'playing') this.pause();
        else if (this.phase === 'paused') this.resume();
      }
      if (e.code === 'Space' || e.code.startsWith('Shift')) this.action('dodge');
      if (e.code === 'KeyQ') this.action('skill');
      if (e.code === 'KeyE' || e.code === 'KeyR') this.action('ult');
    });
    this.on<KeyboardEvent>(window, 'keyup', (e) => this.keys.delete(e.code));
    this.on<Event>(window, 'blur', () => { this.keys.clear(); this.mouseDown = false; if (this.phase === 'playing') this.pause(); });
    const setMouse = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    };
    this.on<PointerEvent>(el, 'pointermove', setMouse);
    this.on<PointerEvent>(el, 'pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      setMouse(e);
      this.touch.active = false;
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2) this.action('skill');
    });
    this.on<PointerEvent>(window, 'pointerup', (e) => { if (e.button === 0) this.mouseDown = false; });
    this.on<Event>(el, 'contextmenu', (e) => e.preventDefault());
    this.on<WheelEvent>(el, 'wheel', (e) => (this.zoom = THREE.MathUtils.clamp(this.zoom + e.deltaY * 0.0008, 0.65, 1.45)));
  }

  private clearRun() {
    this.enemies.forEach((e) => this.removeEnemy(e));
    this.enemies = [];
    this.shots.forEach((s) => this.scene.remove(s.mesh));
    this.shots = [];
    this.drops.forEach((d) => this.scene.remove(d.mesh));
    this.drops = [];
    this.blades.forEach((b) => this.scene.remove(b));
    this.blades = [];
    this.delayed = [];
    this.queue = [];
    this.player?.dispose();
    this.player = null;
    this.fx.clear();
    this.shake = this.hurtFx = this.slowMo = this.hitStop = 0;
    this.arrow.visible = false;
    this.final.uniforms.uRage.value = 0;
  }

  showMenu() {
    this.clearRun();
    this.clearPreviews();
    this.setPhase('menu');
    this.world.setMood(0x6a4cff, 0x8a9cff);
    HEROES.forEach((h, i) => {
      const a = new Actor(this.models[h.model], 1.15, h.hide);
      a.root.position.set((1.5 - i) * 3.2, 0, 3);
      a.play('Idle');
      a.mixer.setTime(i * 0.4);
      this.scene.add(a.root);
      this.previews.push(a);
    });
    const kinds: EnemyKind[] = ['minion', 'warrior', 'mage', 'rogue', 'minion', 'boneking'];
    kinds.forEach((k, i) => {
      const def = ENEMIES[k];
      const boss = k === 'boneking';
      const a = this.makeSkeleton(def);
      a.root.position.set(boss ? 0 : (i - 2) * 4.2, 0, boss ? -12 : -5 - (i % 2) * 2);
      a.play(a.has('Idle_Combat') ? 'Idle_Combat' : 'Idle');
      a.mixer.setTime(i * 0.7);
      this.scene.add(a.root);
      this.extras.push(a);
    });
    this.selectHero(this.selected, false);
    audio.music('menu');
  }

  private clearPreviews() {
    this.previews.forEach((a) => a.dispose());
    this.extras.forEach((a) => a.dispose());
    this.previews = [];
    this.extras = [];
  }

  selectHero(id: HeroId, sound = true) {
    this.selected = id;
    this.previews.forEach((a, i) => {
      if (HEROES[i].id === id) a.play('Cheer', { restart: true });
      else a.play('Idle', { fade: 0.3 });
    });
    if (sound) {
      audio.play('draw', 0.8);
      const i = HEROES.findIndex((h) => h.id === id);
      const p = this.previews[i]?.root.position;
      if (p) {
        this.fx.ring(p.x, p.z + 1, 2, HEROES[i].glow);
        this.fx.burst(new V(p.x, 0.5, p.z + 1), { color: HEROES[i].glow, count: 30, grav: -2, up: 3, speed: 2 });
      }
    }
  }

  start(id: HeroId) {
    this.clearRun();
    this.clearPreviews();
    this.hero = HEROES.find((h) => h.id === id)!;
    this.selected = id;
    this.stats = baseStats();
    this.taken = {};
    this.player = new Actor(this.models[this.hero.model], 1, this.hero.hide);
    this.player.root.position.set(0, 0, 4);
    this.player.play('Idle');
    this.scene.add(this.player.root);
    this.playerLight.color.setHex(this.hero.glow);
    this.hp = this.maxHp();
    this.stamina = 100;
    this.skillCd = this.rage = this.ultT = this.score = this.kills = this.hitCombo = this.time = this.wave = 0;
    this.pState = 'free';
    this.invuln = 0;
    this.yaw = Math.PI;
    this.endless = false;
    this.keys.clear();
    this.mouseDown = false;
    this.setPhase('playing');
    audio.play('confirm', 0.8);
    this.startWave(1);
  }

  private setPhase(p: Phase) {
    this.phase = p;
    this.ui.phase(p);
  }

  pause() { if (this.phase === 'playing') this.setPhase('paused'); }
  resume() { if (this.phase === 'paused') { this.last = performance.now(); this.setPhase('playing'); } }

  chooseUpgrade(u: Upgrade) {
    if (this.phase !== 'upgrade') return;
    u.apply(this.stats);
    this.taken[u.id] = (this.taken[u.id] ?? 0) + 1;
    if (u.id === 'hp') this.hp = this.maxHp();
    else this.hp = Math.min(this.maxHp(), this.hp + this.maxHp() * 0.25);
    this.syncBlades();
    audio.play('power', 0.9);
    audio.play('confirm', 0.6);
    this.keys.clear();
    this.mouseDown = false;
    this.setPhase('playing');
    const p = this.player!.root.position;
    this.fx.beam(p.x, p.z, 1.6, 0xffd76a, 10, 1);
    this.fx.ring(p.x, p.z, 4, 0xffd76a, 0.7);
    this.startWave(this.wave + 1);
  }

  continueEndless() {
    this.endless = true;
    this.offerUpgrades();
  }

  private maxHp() {
    return Math.round(this.hero.hp * this.stats.maxHp);
  }

  private banner(text: string, sub = '') {
    this.bannerData = { id: ++this.bannerId, text, sub };
  }

  // ───────────────────────── waves ─────────────────────────
  private startWave(n: number) {
    this.wave = n;
    this.waveDone = false;
    this.queue = [];
    const boss = n % 5 === 0;
    const pool: EnemyKind[] = ['minion', 'minion', 'minion'];
    if (n >= 2) pool.push('rogue', 'rogue');
    if (n >= 3) pool.push('mage');
    if (n >= 4) pool.push('warrior');
    if (n >= 6) pool.push('archer', 'warrior', 'archer');
    const count = boss ? 6 + Math.floor(n / 2) : Math.min(42, 5 + n * 3);
    for (let i = 0; i < count; i++) this.queue.push(pick(pool));
    if (n === 2) this.queue[0] = 'rogue';
    if (n === 3) this.queue[1] = 'mage';
    if (n === 4) this.queue[1] = 'warrior';
    this.spawnT = 1;
    const moods: [number, number][] = [[0x6a4cff, 0x8a9cff], [0x22aaff, 0x80c0ff], [0x33dd88, 0x90d0b0], [0xffaa22, 0xc0a0ff]];
    const mood = moods[(n - 1) % moods.length];
    this.world.setMood(boss ? 0xff2233 : mood[0], boss ? 0xff8a90 : mood[1]);
    if (boss) {
      const kind: EnemyKind = n % 10 === 0 ? 'lich' : 'boneking';
      this.delayed.push({ t: 1.8, fn: () => this.spawn(kind, new V(0, 0, -6)) });
      this.banner(ENEMIES[kind].name, `الموجة ${n} — معركة الزعيم`);
      audio.music('boss');
      audio.play('drama', 1);
    } else {
      this.banner(`الموجة ${n}`, n === 1 ? 'استعد... الموتى ينهضون!' : 'اسحقهم جميعاً');
      audio.music('battle');
      audio.play('bell', 0.5, 0.6);
    }
  }

  private offerUpgrades() {
    const pool = UPGRADES.filter((u) => (!u.max || (this.taken[u.id] ?? 0) < u.max) && (!u.rangedOnly || this.hero.ranged || this.hero.id === 'rogue'));
    const weight = { common: 10, rare: 6, legendary: this.wave % 5 === 0 ? 14 : 3 };
    const out: Upgrade[] = [];
    while (out.length < 3 && pool.length) {
      let r = Math.random() * pool.reduce((s, u) => s + weight[u.rarity], 0);
      const i = pool.findIndex((u) => (r -= weight[u.rarity]) <= 0);
      out.push(pool.splice(Math.max(0, i), 1)[0]);
    }
    this.ui.upgrades(out);
    this.setPhase('upgrade');
  }

  private makeSkeleton(def: EnemyDef) {
    const a = new Actor(this.models[def.model], def.scale);
    for (const [name, slot] of def.weapons) {
      const w = this.models.weapons.scene.getObjectByName(name);
      const bone = a.model.getObjectByName(slot);
      if (w && bone) bone.add(w.clone(true));
    }
    return a;
  }

  private spawn(kind: EnemyKind, at?: THREE.Vector3) {
    const def = ENEMIES[kind];
    const boss = kind === 'boneking' || kind === 'lich';
    const actor = this.makeSkeleton(def);
    let p = at;
    const pp = this.player!.root.position;
    if (!p) {
      for (let i = 0; i < 20; i++) {
        p = new V(rand(-19, 19), 0, rand(-19, 19));
        if (flatDist(p, pp) > 9 && OBSTACLES.every((o) => flatDist(p!, new V(o.x, 0, o.z)) > o.r + 2)) break;
      }
    }
    actor.root.position.copy(p!);
    actor.root.rotation.y = yawTo(p!, pp);
    this.scene.add(actor.root);
    actor.play('Spawn_Ground_Skeletons', { loop: false, dur: boss ? 2.2 : 1.2, fade: 0 });
    const mult = 1 + (this.wave - 1) * 0.13 + Math.max(0, this.wave - 10) * 0.12;
    const hp = def.hp * (boss ? 1 + Math.max(0, this.wave - 10) * 0.1 : mult);
    const bar = new THREE.Group();
    const bg = new THREE.Mesh(barGeo, barBg);
    bg.scale.set(1.3, 0.16, 1);
    const fill = new THREE.Mesh(barGeo, barFg);
    bg.renderOrder = 10;
    fill.renderOrder = 11;
    fill.scale.set(1.24, 0.1, 1);
    bar.add(bg, fill);
    bar.visible = false;
    this.scene.add(bar);
    this.enemies.push({
      kind, def, actor, pos: actor.root.position, hp, maxHp: hp,
      dmg: def.damage * (1 + (this.wave - 1) * 0.07), speed: def.speed * rand(0.9, 1.1),
      state: 'spawn', t: boss ? 2.2 : 1.2, cd: boss ? 1 : rand(0, 1), stun: 0, frozen: 0, burn: 0, burnTick: 0, orbitCd: 0,
      knock: new V(), hitDone: false, boss, move: '', dir: new V(), enraged: false, bar, fill,
    });
    this.fx.beam(p!.x, p!.z, boss ? 3 : 1, boss ? 0xff2244 : 0x44ff99, boss ? 16 : 6, boss ? 1.6 : 0.8);
    this.fx.ring(p!.x, p!.z, boss ? 6 : 2, boss ? 0xff2244 : 0x44ff99, 0.7);
    this.fx.burst(p!.clone().setY(0.2), { color: 0x6b5a48, count: boss ? 60 : 12, speed: 4, up: 4, size: 0.4 });
    audio.play(boss ? 'boom1' : 'bone2', boss ? 1 : 0.35, boss ? 0.7 : 0.8);
    if (boss) this.shake = 1;
  }

  private removeEnemy(e: Enemy) {
    e.actor.dispose();
    this.scene.remove(e.bar);
    if (e.ice) this.scene.remove(e.ice);
  }

  // ───────────────────────── combat ─────────────────────────
  private hitEnemy(e: Enemy, base: number, opts: { from?: THREE.Vector3; knock?: number; source?: 'hit' | 'chain' | 'burn' | 'orbit' | 'thorns'; noCrit?: boolean; stun?: number } = {}) {
    if (e.state === 'dead' || (e.state === 'spawn' && e.boss)) return;
    const { from, knock = 4, source = 'hit', noCrit, stun = 0 } = opts;
    const crit = !noCrit && Math.random() < this.hero.crit + this.stats.crit;
    const amount = base * rand(0.9, 1.1) * (crit ? this.stats.critMult : 1);
    e.hp -= amount;
    const head = e.pos.clone().setY(2.4 * e.def.scale);
    const color = source === 'burn' ? '#ff9a3c' : source === 'chain' ? '#8fd3ff' : crit ? '#ffd23f' : '#ffffff';
    this.fx.text(head, String(Math.round(amount)), color, crit ? 1.35 : source === 'burn' ? 0.7 : 0.9);
    this.gainRage(amount / 45);
    const ls = this.stats.lifesteal + (this.hero.id === 'barbarian' && this.ultT > 0 ? 0.08 : 0);
    if (ls > 0) this.hp = Math.min(this.maxHp(), this.hp + amount * ls);
    if (source !== 'burn') {
      e.actor.flash();
      this.fx.burst(e.pos.clone().setY(1.2 * e.def.scale), { color: crit ? 0xffd23f : 0xfff1c0, count: crit ? 16 : 7, speed: 7, size: 0.22, life: 0.35 });
      audio.play(pick(['bone1', 'bone2', 'hit1']), 0.55);
      if (crit) audio.play('metal2', 0.3, 1.3);
      if (from && !e.boss) {
        const d = e.pos.clone().sub(from).setY(0).normalize();
        e.knock.addScaledVector(d, knock * (e.kind === 'warrior' ? 0.4 : 1));
      }
      this.hitCombo++;
      this.hitComboT = 2.5;
    }
    if (stun > 0) {
      e.stun = Math.max(e.stun, e.boss ? stun * 0.25 : stun);
      if (!e.boss) e.state = 'chase';
    }
    if (source === 'hit') {
      if (this.stats.burn) e.burn = 3;
      if (this.stats.chain && Math.random() < 0.45) this.chain(e, amount * 0.55);
      // light stagger
      if (!e.boss && e.kind !== 'warrior' && e.hp > 0 && crit) {
        e.stun = Math.max(e.stun, 0.35);
        e.state = 'chase';
        e.actor.play('Hit_A', { loop: false, dur: 0.35, restart: true });
      }
    }
    if (e.hp <= 0) this.kill(e);
  }

  private chain(from: Enemy, dmg: number) {
    const done = new Set([from]);
    let cur = from;
    for (let i = 0; i < this.stats.chain + 1; i++) {
      let best: Enemy | null = null;
      let bd = 8;
      for (const o of this.enemies) {
        if (o.state === 'dead' || done.has(o)) continue;
        const d = flatDist(cur.pos, o.pos);
        if (d < bd) { bd = d; best = o; }
      }
      if (!best) break;
      this.fx.lightning(cur.pos.clone().setY(1.3), best.pos.clone().setY(1.3));
      this.hitEnemy(best, dmg, { source: 'chain', noCrit: true });
      done.add(best);
      cur = best;
    }
  }

  private kill(e: Enemy) {
    e.state = 'dead';
    e.t = e.boss ? 4 : 1.8;
    e.frozen = 0;
    e.burn = 0;
    e.bar.visible = false;
    if (e.ice) { this.scene.remove(e.ice); e.ice = undefined; }
    e.actor.setTint(0);
    e.actor.play(e.actor.has('Death_C_Skeletons') && Math.random() < 0.6 ? 'Death_C_Skeletons' : 'Death_A', { loop: false, speed: e.boss ? 0.6 : 1.3 });
    this.fx.bones(e.pos, e.boss ? 40 : 6, e.boss ? 2 : 1);
    this.fx.burst(e.pos.clone().setY(1), { color: 0x66ffcc, count: 18, grav: -3, up: 2, speed: 3, size: 0.35, life: 0.9 });
    audio.play('bone2', 0.7, e.boss ? 0.5 : 1);
    this.kills++;
    this.score += Math.round(e.def.score * (1 + Math.min(this.hitCombo, 100) / 50));
    this.gainRage(e.kind === 'warrior' ? 6 : 3);
    this.hitStop = Math.max(this.hitStop, 0.035);
    if (e.boss) {
      this.slowMo = 2.2;
      this.shake = 1.4;
      audio.play('boom1', 1, 0.6);
      audio.play('drama', 1);
      this.fx.ring(e.pos.x, e.pos.z, 16, 0xffcc55, 1.4);
      this.fx.beam(e.pos.x, e.pos.z, 1.8, 0xffcc55, 16, 1.6);
      this.banner('سقط الزعيم!', e.def.name + ' أصبح رماداً');
      this.queue = [];
      this.enemies.forEach((o) => { if (o !== e && o.state !== 'dead') this.kill(o); });
      for (let i = 0; i < 5; i++) this.drop('heal', e.pos);
    }
    const souls = e.boss ? 25 : e.kind === 'warrior' ? 3 : 1;
    for (let i = 0; i < souls; i++) this.drop('soul', e.pos);
    if (Math.random() < (e.kind === 'warrior' ? 0.35 : 0.07)) this.drop('heal', e.pos);
  }

  private drop(kind: Drop['kind'], at: THREE.Vector3) {
    if (this.drops.length > 80) return;
    const color = kind === 'heal' ? 0xff3355 : 0x55ddff;
    const mesh = new THREE.Mesh(kind === 'heal' ? orbGeo : soulGeo, new THREE.MeshBasicMaterial({ color }));
    mesh.position.copy(at).setY(1);
    this.scene.add(mesh);
    this.drops.push({ mesh, kind, t: 0, v: new V(rand(-4, 4), rand(4, 8), rand(-4, 4)) });
  }

  private gainRage(v: number) {
    if (this.ultT > 0) return;
    const before = this.rage;
    this.rage = Math.min(100, this.rage + v * this.stats.ultGain);
    if (before < 100 && this.rage >= 100) {
      audio.play('phaser', 0.8);
      this.banner('القدرة الخارقة جاهزة!', 'اضغط E');
    }
  }

  private hurtPlayer(dmg: number, from?: Enemy) {
    if (this.pState === 'dead' || this.invuln > 0 || !this.player || this.waveDone) return;
    let d = dmg * (1 - Math.min(0.6, this.stats.armor));
    if (this.hero.id === 'knight') d *= this.ultT > 0 ? 0.3 : 0.9;
    this.hp -= d;
    this.invuln = 0.35;
    this.hurtFx = 1;
    this.shake = Math.max(this.shake, 0.45);
    this.hitCombo = 0;
    this.player.flash();
    const p = this.player.root.position;
    this.fx.text(p.clone().setY(3), '-' + Math.round(d), '#ff5555', 1);
    this.fx.burst(p.clone().setY(1.3), { color: 0xff2222, count: 14, speed: 5 });
    audio.play('hit2', 0.9, 0.8);
    if (from && this.stats.thorns) this.hitEnemy(from, this.stats.thorns, { source: 'thorns', noCrit: true });
    if (this.hp <= 0) {
      this.hp = 0;
      this.pState = 'dead';
      this.ultT = 0;
      this.player.setTint(0);
      this.player.play('Death_A', { loop: false, restart: true });
      this.slowMo = 1.8;
      audio.play('drama', 1, 0.7);
      this.delayed.push({ t: 1.2, fn: () => { this.saveBest(); this.setPhase('over'); audio.music('menu'); } });
    }
  }

  private saveBest() {
    try {
      const best = Number(localStorage.getItem('shadow-best') || 0);
      if (this.score > best) localStorage.setItem('shadow-best', String(this.score));
    } catch { /* storage unavailable */ }
  }

  private area(at: THREE.Vector3, radius: number, dmg: number, opts: Parameters<Game['hitEnemy']>[2] = {}) {
    for (const e of [...this.enemies]) if (flatDist(at, e.pos) < radius + e.def.radius * 0.6) this.hitEnemy(e, dmg, { from: at, ...opts });
  }

  private explosion(at: THREE.Vector3, radius: number, color: number) {
    this.fx.ring(at.x, at.z, radius * 1.15, color, 0.5);
    this.fx.flash(at.x, at.z, radius, color, 0.35);
    this.fx.burst(at.clone().setY(0.4), { color, count: 45, speed: radius * 2.4, up: 5, size: 0.5, life: 0.7 });
    this.fx.burst(at.clone().setY(0.4), { color: 0xfff0c0, count: 15, speed: radius, up: 7, size: 0.3 });
  }

  private power() {
    let d = this.hero.damage * this.stats.damage;
    if (this.hero.id === 'barbarian' && this.ultT > 0) d *= 1.8;
    return d;
  }

  private fireShot(from: THREE.Vector3, yaw: number, speed: number, dmg: number, friendly: boolean, color: number, extra: { pierce?: number; explode?: number; size?: number; knife?: boolean } = {}) {
    const { pierce = 0, explode = 0, size = 0.28, knife } = extra;
    const mesh = new THREE.Mesh(knife ? soulGeo : orbGeo, new THREE.MeshBasicMaterial({ color }));
    if (knife) mesh.scale.set(0.8, 0.5, 3);
    else mesh.scale.setScalar(size / 0.28);
    mesh.position.copy(from).addScaledVector(fwd(yaw), 1).setY(1.3);
    mesh.rotation.y = yaw;
    this.scene.add(mesh);
    this.shots.push({ mesh, vel: fwd(yaw).multiplyScalar(speed), life: 1.6 + (friendly ? 0 : 1.5), dmg, friendly, hit: new Set(), pierce, color, explode });
  }

  private nearest(max: number, yawLimit?: { yaw: number; arc: number }) {
    const p = this.player!.root.position;
    let best: Enemy | null = null;
    let bs = Infinity;
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const d = flatDist(p, e.pos);
      if (d > max + e.def.radius) continue;
      let s = d;
      if (yawLimit) {
        const a = Math.abs(angleDiff(yawTo(p, e.pos), yawLimit.yaw));
        if (a > yawLimit.arc) continue;
        s = d + a * 6;
      }
      if (s < bs) { bs = s; best = e; }
    }
    return best;
  }

  private moveInput() {
    const k = this.keys;
    const m = new V(
      (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0), 0,
      (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0));
    m.x += this.touch.x;
    m.z += this.touch.y;
    if (m.lengthSq() > 1) m.normalize();
    return m;
  }

  private aimYaw(range: number) {
    const p = this.player!.root.position;
    if (this.touch.active) {
      const e = this.nearest(this.hero.ranged ? 20 : range + 3);
      if (e) return yawTo(p, e.pos);
      const m = this.moveInput();
      return m.lengthSq() > 0.04 ? Math.atan2(m.x, m.z) : this.yaw;
    }
    const yaw = yawTo(p, this.aim);
    const e = this.nearest(this.hero.ranged ? 20 : range + 0.8, { yaw, arc: this.hero.ranged ? 0.14 : 0.8 });
    return e ? yawTo(p, e.pos) : yaw;
  }

  action(a: Action) {
    if (this.phase !== 'playing' || !this.player || this.pState === 'dead') return;
    const pl = this.player;
    const p = pl.root.position;
    if (a === 'dodge') {
      if (this.stamina < 28 || this.pState === 'dodge' || this.pState === 'skill') return;
      this.stamina -= 28;
      const m = this.moveInput();
      this.dashDir.copy(m.lengthSq() > 0.04 ? m.normalize() : fwd(this.yaw));
      this.yaw = Math.atan2(this.dashDir.x, this.dashDir.z);
      this.pState = 'dodge';
      this.pT = 0;
      this.pDur = 0.34;
      this.invuln = Math.max(this.invuln, 0.42);
      pl.play('Dodge_Forward', { loop: false, dur: 0.4, restart: true, fade: 0.05 });
      audio.play('whoosh', 0.5, 1.4);
      this.fx.ring(p.x, p.z, 1.6, 0xaabbff, 0.3);
    } else if (a === 'skill') {
      if (this.skillCd > 0 || this.pState === 'skill' || this.pState === 'dodge') return;
      this.skillCd = 1;
      this.pState = 'skill';
      this.pT = 0;
      this.pHit = false;
      this.dashHit.clear();
      this.yaw = this.aimYaw(8);
      const id = this.hero.id;
      if (id === 'knight') {
        this.pDur = 0.55;
        pl.play('Block_Attack', { loop: false, dur: 0.55, restart: true, fade: 0.05 });
        audio.play('whoosh', 0.8, 0.8);
      } else if (id === 'barbarian') {
        this.pDur = 0.7;
        this.leapFrom.copy(p);
        const near = this.touch.active ? this.nearest(12) : null;
        const target = near ? near.pos.clone() : this.touch.active ? p.clone().addScaledVector(fwd(this.yaw), 8) : this.aim.clone();
        const off = target.sub(p).setY(0);
        if (off.length() > 12) off.setLength(12);
        this.leapTo.copy(p).add(off);
        this.leapTo.x = THREE.MathUtils.clamp(this.leapTo.x, -BOUND, BOUND);
        this.leapTo.z = THREE.MathUtils.clamp(this.leapTo.z, -BOUND, BOUND);
        this.yaw = yawTo(p, this.leapTo);
        this.invuln = 0.9;
        pl.play('Jump_Full_Long', { loop: false, dur: 0.85, restart: true, fade: 0.05 });
        this.fx.telegraph(this.leapTo.x, this.leapTo.z, 6, 0.7, 0xff8833);
        audio.play('whoosh', 0.9, 0.6);
      } else if (id === 'mage') {
        this.pDur = 0.5;
        pl.play('Spellcast_Raise', { loop: false, dur: 0.6, restart: true, fade: 0.05 });
        audio.tone(300, 1800, 0.4, 'triangle', 0.2);
      } else {
        this.pDur = 0.24;
        this.dashDir.copy(fwd(this.yaw));
        this.invuln = 0.55;
        pl.play('Dualwield_Melee_Attack_Stab', { loop: false, dur: 0.35, restart: true, fade: 0.05 });
        audio.play('whoosh', 0.9, 1.6);
        audio.play('slash2', 0.9);
      }
    } else {
      if (this.rage < 100 || this.ultT > 0 || this.pState === 'skill') return;
      this.rage = 0;
      this.ultTick = 0;
      this.pState = 'free';
      const id = this.hero.id;
      this.shake = 0.8;
      this.slowMo = 0.35;
      this.fx.beam(p.x, p.z, 2, this.hero.glow, 14, 1);
      this.fx.ring(p.x, p.z, 8, this.hero.glow, 0.8);
      audio.play('drama', 0.9, 1.2);
      audio.play('phaser', 1);
      this.banner(this.hero.ult.name, '');
      if (id === 'knight') this.ultT = 4;
      else if (id === 'barbarian') {
        this.ultT = 9;
        pl.model.scale.setScalar(1.28);
        pl.setTint(0x551100);
        this.area(p, 6, this.power() * 1.5, { stun: 1 });
        this.explosion(p, 6, 0xff3311);
      } else if (id === 'mage') {
        this.ultT = 3.6;
        this.pState = 'skill';
        this.pT = 0;
        this.pDur = 0.7;
        this.pHit = true;
        pl.play('Spellcast_Raise', { loop: false, dur: 0.8, restart: true });
      } else this.ultT = 2.8;
      this.invuln = Math.max(this.invuln, 1);
    }
  }

  // ───────────────────────── player update ─────────────────────────
  private updatePlayer(dt: number) {
    const pl = this.player!;
    const p = pl.root.position;
    if (this.pState === 'dead') return;
    const h = this.hero;
    const s = this.stats;
    this.invuln = Math.max(0, this.invuln - dt);
    this.stamina = Math.min(100, this.stamina + dt * 30);
    if (this.skillCd > 0) this.skillCd = Math.max(0, this.skillCd - dt / (h.skill.cd * (1 - Math.min(0.6, s.cdr))));
    if (s.regen) this.hp = Math.min(this.maxHp(), this.hp + s.regen * dt);

    const move = this.moveInput();
    const moving = move.lengthSq() > 0.04;
    const spinning = h.id === 'knight' && this.ultT > 0;
    const enraged = h.id === 'barbarian' && this.ultT > 0;
    let speed = h.speed * s.speed * (enraged ? 1.2 : 1);
    this.comboReset -= dt;

    const attackHeld = this.mouseDown || this.keys.has('KeyJ') || this.touch.attack;

    if (this.pState === 'free' && attackHeld && !spinning) {
      if (this.comboReset <= 0) this.comboStep = 0;
      const c = h.combo[this.comboStep % h.combo.length];
      this.pState = 'attack';
      this.pT = 0;
      this.pDur = c.dur / (s.attackSpeed * (enraged ? 1.4 : 1));
      this.pHit = false;
      this.yaw = this.aimYaw(h.range);
      pl.play(c.clip, { loop: false, dur: this.pDur * 1.15, restart: true, fade: 0.07 });
      if (!h.ranged) audio.play(pick(['slash1', 'slash2']), 0.6, h.id === 'barbarian' ? 0.7 : 1);
    }

    if (this.pState === 'attack') {
      this.pT += dt;
      speed *= h.ranged ? 0.55 : 0.35;
      const c = h.combo[this.comboStep % h.combo.length];
      if (!this.pHit && this.pT >= this.pDur * c.hit) {
        this.pHit = true;
        const dmg = this.power() * c.mult;
        if (h.ranged) {
          const n = 1 + s.multishot;
          for (let i = 0; i < n; i++) this.fireShot(p, this.yaw + (i - (n - 1) / 2) * 0.16, 28, dmg, true, 0xbb66ff, { explode: 2.2, size: 0.34 });
          audio.tone(720, 180, 0.18, 'sawtooth', 0.08);
          audio.play('whoosh', 0.35, 1.8);
        } else {
          const range = h.range * (enraged ? 1.25 : 1);
          const heavy = this.comboStep % h.combo.length === h.combo.length - 1;
          const arc = heavy && h.id === 'barbarian' ? Math.PI : h.arc;
          this.fx.slash(p, this.yaw, range + 0.3, arc, h.glow, this.comboStep % 2 === 1);
          let hits = 0;
          for (const e of [...this.enemies]) {
            const d = flatDist(p, e.pos);
            if (d > range + e.def.radius) continue;
            if (d > e.def.radius + 0.8 && Math.abs(angleDiff(yawTo(p, e.pos), this.yaw)) > arc) continue;
            if (e.state !== 'dead') hits++;
            this.hitEnemy(e, dmg, { from: p, knock: heavy ? 12 : 5 });
          }
          if (s.multishot && h.id === 'rogue') for (let i = -1; i <= 1; i += 2) this.fireShot(p, this.yaw + i * 0.18, 30, dmg * 0.6, true, 0x66ffaa, { knife: true });
          if (hits) {
            this.hitStop = Math.max(this.hitStop, heavy ? 0.07 : 0.025);
            if (heavy) { this.shake = Math.max(this.shake, 0.35); audio.play('metal1', 0.5, 0.8); }
          }
          if (heavy && h.id !== 'rogue') {
            const at = p.clone().addScaledVector(fwd(this.yaw), 2);
            this.fx.ring(at.x, at.z, 2.5, h.glow, 0.35);
            this.fx.burst(at.setY(0.2), { color: 0xc8a878, count: 14, speed: 5, size: 0.25 });
          }
        }
      }
      if (this.pT >= this.pDur) {
        this.pState = 'free';
        this.comboStep++;
        this.comboReset = 0.45;
      }
    } else if (this.pState === 'dodge') {
      this.pT += dt;
      p.addScaledVector(this.dashDir, 19 * dt);
      this.fx.spawn(p.x, 1, p.z, 0, 0, 0, h.glow, 0.9, 0.25);
      speed = 0;
      if (this.pT >= this.pDur) this.pState = 'free';
    } else if (this.pState === 'skill') {
      this.pT += dt;
      speed = 0;
      const k = Math.min(1, this.pT / this.pDur);
      if (h.id === 'knight' && !this.pHit && k > 0.4) {
        this.pHit = true;
        const at = p.clone().addScaledVector(fwd(this.yaw), 3);
        this.explosion(at, 5, 0x55aaff);
        this.fx.slash(p, this.yaw, 7, 1.2, 0x88ccff);
        for (const e of [...this.enemies]) {
          if (flatDist(p, e.pos) < 8 + e.def.radius && Math.abs(angleDiff(yawTo(p, e.pos), this.yaw)) < 1.3) this.hitEnemy(e, this.power() * 2, { from: p, knock: 16, stun: 2.2 });
        }
        this.shake = 0.7;
        audio.play('boom2', 0.9);
        audio.play('metal1', 1, 0.6);
      } else if (h.id === 'barbarian') {
        p.lerpVectors(this.leapFrom, this.leapTo, k);
        p.y = Math.sin(k * Math.PI) * 4.5;
        if (k >= 1 && !this.pHit) {
          this.pHit = true;
          p.y = 0;
          this.explosion(p, 6, 0xff6622);
          this.fx.bones(p, 8);
          this.area(p, 6, this.power() * 2.6, { knock: 14, stun: 1.2 });
          this.shake = 1;
          this.hitStop = 0.08;
          audio.play('boom1', 1);
        }
      } else if (h.id === 'mage' && !this.pHit && k > 0.5) {
        this.pHit = true;
        this.fx.ring(p.x, p.z, 10, 0x99eeff, 0.6);
        this.fx.ring(p.x, p.z, 7, 0x55aaff, 0.8, 0.3);
        this.fx.flash(p.x, p.z, 9, 0x3388ff, 0.6);
        this.fx.burst(p.clone().setY(0.6), { color: 0xaaeeff, count: 140, speed: 18, up: 2, grav: 4, size: 0.4, life: 0.8 });
        for (const e of [...this.enemies]) {
          if (e.state !== 'dead' && flatDist(p, e.pos) < 9.5) {
            e.frozen = e.boss ? 1.2 : 3.5;
            this.hitEnemy(e, this.power() * 1.4, { knock: 0 });
          }
        }
        this.shake = 0.5;
        audio.play('glass', 1);
        audio.play('boom2', 0.6, 1.4);
      } else if (h.id === 'rogue') {
        p.addScaledVector(this.dashDir, 40 * dt);
        this.fx.burst(p.clone().setY(1.2), { color: 0x44ff99, count: 6, speed: 1, grav: 0, up: 0, size: 0.6, life: 0.35 });
        for (const e of [...this.enemies]) {
          if (!this.dashHit.has(e) && flatDist(p, e.pos) < 2.4 + e.def.radius) {
            this.dashHit.add(e);
            this.fx.slash(e.pos, this.yaw + Math.PI / 2, 2.2, 1.4, 0x66ffaa);
            this.hitEnemy(e, this.power() * 3, { from: p, knock: 6 });
          }
        }
      }
      if (this.pT >= this.pDur) { this.pState = 'free'; p.y = 0; }
    }

    // Ultimates
    if (this.ultT > 0) {
      this.ultT -= dt;
      this.ultTick -= dt;
      if (h.id === 'knight') {
        this.pState = this.pState === 'dodge' ? 'dodge' : 'free';
        pl.play('2H_Melee_Attack_Spinning', { speed: 2 });
        speed *= 1.25;
        if (this.ultTick <= 0) {
          this.ultTick = 0.2;
          this.fx.slash(p, this.bladeA * 5 + this.ultT * 17, 5, Math.PI, 0x66bbff);
          this.area(p, 4.8, this.power() * 0.9, { knock: 3 });
          audio.play('slash1', 0.6, 0.9);
        }
        this.fx.burst(p.clone().setY(1), { color: 0x88ccff, count: 2, speed: 9, grav: 0, up: 1 });
      } else if (h.id === 'barbarian') {
        if (Math.random() < dt * 30) this.fx.spawn(p.x + rand(-0.8, 0.8), rand(0.2, 2.5), p.z + rand(-0.8, 0.8), 0, 2.5, 0, 0xff3311, 0.5, 0.6);
      } else if (h.id === 'mage') {
        if (this.ultTick <= 0 && this.ultT < 3.1) {
          this.ultTick = 0.14;
          const alive = this.enemies.filter((e) => e.state !== 'dead');
          const t = alive.length && Math.random() < 0.8 ? pick(alive).pos : p.clone().add(new V(rand(-12, 12), 0, rand(-12, 12)));
          const x = t.x + rand(-1, 1);
          const z = t.z + rand(-1, 1);
          this.fx.telegraph(x, z, 3.2, 0.55, 0xff7722);
          this.fx.meteor(x, z, 0xff7a22, 0.55, () => {
            const at = new V(x, 0, z);
            this.explosion(at, 3.5, 0xff6611);
            this.area(at, 3.5, this.power() * 2.4, { knock: 8 });
            this.shake = Math.max(this.shake, 0.4);
            audio.play(pick(['boom1', 'boom2']), 0.55);
          });
        }
      } else if (h.id === 'rogue') {
        if (this.ultTick <= 0) {
          this.ultTick = 0.1;
          for (let i = 0; i < 7; i++) this.fireShot(p, this.ultT * 4.3 + (i / 7) * Math.PI * 2, 30, this.power() * 0.8, true, 0x66ffaa, { knife: true, pierce: 2 });
          audio.play('slash2', 0.4, 1.5);
        }
      }
      if (this.ultT <= 0) {
        this.ultT = 0;
        pl.model.scale.setScalar(1);
        pl.setTint(0);
      }
    }

    if (moving && speed > 0) p.addScaledVector(move, speed * dt);
    this.collide(p, 0.7);

    // facing & locomotion animation
    if (this.pState === 'free' && !spinning) {
      if (moving) {
        this.yaw = Math.atan2(move.x, move.z);
        pl.play('Running_A', { speed: speed / 7 });
        this.stepT -= dt;
        if (this.stepT <= 0) {
          this.stepT = 2.2 / speed;
          audio.play(pick(['step1', 'step2']), 0.22);
          this.fx.spawn(p.x, 0.15, p.z, rand(-0.5, 0.5), 0.6, rand(-0.5, 0.5), 0x555060, 0.6, 0.4);
        }
      } else pl.play('Idle');
    } else if (this.pState === 'attack' && h.ranged && moving) {
      // keep casting while strafing
    }
    pl.root.rotation.y += angleDiff(this.yaw, pl.root.rotation.y) * Math.min(1, dt * 22);
    this.playerLight.position.set(p.x, 3, p.z + 1);
  }

  private collide(p: THREE.Vector3, r: number) {
    p.x = THREE.MathUtils.clamp(p.x, -BOUND, BOUND);
    p.z = THREE.MathUtils.clamp(p.z, -BOUND, BOUND);
    for (const o of OBSTACLES) {
      const dx = p.x - o.x;
      const dz = p.z - o.z;
      const d = Math.hypot(dx, dz);
      const min = o.r + r;
      if (d < min && d > 0.001) {
        p.x = o.x + (dx / d) * min;
        p.z = o.z + (dz / d) * min;
      }
    }
  }

  // ───────────────────────── enemies ─────────────────────────
  private updateEnemies(dt: number) {
    const pp = this.player!.root.position;
    const dead = this.pState === 'dead';
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.state === 'dead') {
        e.t -= dt;
        e.actor.update(dt);
        if (e.t < 0.8) e.pos.y -= dt * 1.6;
        if (e.t <= 0) { this.removeEnemy(e); this.enemies.splice(i, 1); }
        continue;
      }
      if (e.burn > 0) {
        e.burn -= dt;
        e.burnTick -= dt;
        if (Math.random() < dt * 14) this.fx.spawn(e.pos.x + rand(-0.4, 0.4), rand(0.5, 2) * e.def.scale, e.pos.z + rand(-0.4, 0.4), 0, 2, 0, 0xff6a11, 0.5, 0.4);
        if (e.burnTick <= 0) {
          e.burnTick = 0.5;
          this.hitEnemy(e, this.hero.damage * this.stats.damage * 0.12 * this.stats.burn, { source: 'burn', noCrit: true });
          if ((e.state as string) === 'dead') continue;
        }
      }
      // knockback
      e.pos.addScaledVector(e.knock, dt);
      e.knock.multiplyScalar(Math.max(0, 1 - dt * 8));

      if (e.frozen > 0) {
        e.frozen -= dt;
        if (!e.ice) {
          e.ice = new THREE.Mesh(iceGeo, iceMat);
          this.scene.add(e.ice);
        }
        e.ice.position.copy(e.pos).setY(1.2 * e.def.scale);
        e.ice.scale.set(e.def.scale, 1.5 * e.def.scale, e.def.scale);
        e.actor.setTint(0x113355);
        e.actor.update(0);
      } else {
        if (e.ice) { this.scene.remove(e.ice); e.ice = undefined; }
        e.actor.setTint(e.enraged ? 0x440000 : 0);
        e.actor.update(dt);
        if (e.stun > 0) {
          e.stun -= dt;
          if (Math.random() < dt * 8) this.fx.spawn(e.pos.x + rand(-0.5, 0.5), 2.8 * e.def.scale, e.pos.z + rand(-0.5, 0.5), 0, 0.3, 0, 0xffee55, 0.35, 0.3);
          if (e.stun <= 0 && e.state === 'chase') e.actor.play('Idle');
        } else this.think(e, dt, pp, dead);
      }

      if (e.state !== 'spawn') {
        // separation
        for (const o of this.enemies) {
          if (o === e || o.state === 'dead') continue;
          const dx = e.pos.x - o.pos.x;
          const dz = e.pos.z - o.pos.z;
          const d = Math.hypot(dx, dz);
          const min = e.def.radius + o.def.radius;
          if (d < min && d > 0.001 && !e.boss) {
            const push = (min - d) * 0.5;
            e.pos.x += (dx / d) * push;
            e.pos.z += (dz / d) * push;
          }
        }
        const d = flatDist(e.pos, pp);
        const min = e.def.radius + 0.55;
        if (d < min && d > 0.001 && this.pState !== 'dodge' && this.pState !== 'skill') {
          e.pos.x += ((e.pos.x - pp.x) / d) * (min - d);
          e.pos.z += ((e.pos.z - pp.z) / d) * (min - d);
        }
        this.collide(e.pos, e.def.radius * 0.8);
      }
      e.bar.visible = !e.boss && e.hp < e.maxHp;
      if (e.bar.visible) {
        const k = Math.max(0, e.hp / e.maxHp);
        e.bar.position.set(e.pos.x, 2.9 * e.def.scale, e.pos.z);
        e.bar.quaternion.copy(this.camera.quaternion);
        e.fill.scale.x = 1.24 * k;
        e.fill.position.x = -0.62 * (1 - k);
      }
    }
  }

  private think(e: Enemy, dt: number, pp: THREE.Vector3, playerDead: boolean) {
    const d = flatDist(e.pos, pp);
    const face = (rate = 10) => (e.actor.root.rotation.y += angleDiff(yawTo(e.pos, pp), e.actor.root.rotation.y) * Math.min(1, dt * rate));
    e.cd -= dt;
    if (e.state === 'spawn') {
      e.t -= dt;
      if (e.t <= 0) e.state = 'chase';
      return;
    }
    if (playerDead) {
      e.state = 'chase';
      e.actor.play('Taunt');
      return;
    }
    if (e.boss) {
      this.bossThink(e, dt, pp, d, face);
      return;
    }
    const ranged = e.kind === 'mage' || e.kind === 'archer';
    if (e.state === 'chase') {
      face();
      const dir = pp.clone().sub(e.pos).setY(0).normalize();
      // steer around pillars
      for (const o of OBSTACLES) {
        const ox = e.pos.x - o.x;
        const oz = e.pos.z - o.z;
        const od = Math.hypot(ox, oz);
        if (od < o.r + 2.2) {
          const side = Math.sign(ox * dir.z - oz * dir.x) || 1;
          dir.x += (oz / od) * -side * 1.2 + (ox / od) * 0.4;
          dir.z += (ox / od) * side * 1.2 + (oz / od) * 0.4;
          dir.normalize();
        }
      }
      let move = 0;
      if (ranged) {
        if (d > e.def.range) move = 1;
        else if (d < 6) move = -0.8;
      } else if (d > e.def.range) move = 1;
      if (move) {
        e.pos.addScaledVector(dir, e.speed * move * dt);
        e.actor.play(e.kind === 'rogue' ? 'Running_C' : e.kind === 'warrior' || e.kind === 'minion' ? 'Walking_D_Skeletons' : 'Running_A', { speed: e.kind === 'minion' ? 2 : e.speed / 4 });
      } else e.actor.play('Idle_Combat');
      if (e.cd <= 0 && d <= e.def.range + 0.3) {
        e.state = 'attack';
        e.t = 0;
        e.hitDone = false;
        e.actor.play(e.def.clip, { loop: false, dur: e.def.windup * 1.7, restart: true });
        if (e.kind === 'warrior') {
          const at = e.pos.clone().addScaledVector(fwd(e.actor.root.rotation.y), 1.8);
          e.dir.copy(at);
          this.fx.telegraph(at.x, at.z, 2.6, e.def.windup);
        }
      }
    } else if (e.state === 'attack') {
      e.t += dt;
      if (e.t < e.def.windup * 0.6 && e.kind !== 'warrior') face(8);
      if (!e.hitDone && e.t >= e.def.windup) {
        e.hitDone = true;
        const yaw = e.actor.root.rotation.y;
        if (e.kind === 'mage') {
          this.fireShot(e.pos, yaw, 12, e.dmg, false, 0x55ff77, { size: 0.36 });
          audio.tone(500, 120, 0.3, 'square', 0.05);
        } else if (e.kind === 'archer') {
          this.fireShot(e.pos, yaw, 22, e.dmg, false, 0xffaa55, { knife: true });
          audio.play('whoosh', 0.3, 2);
        } else if (e.kind === 'warrior') {
          this.fx.burst(e.dir.clone().setY(0.2), { color: 0xc8a070, count: 25, speed: 6 });
          this.fx.ring(e.dir.x, e.dir.z, 2.8, 0xff6633, 0.3);
          audio.play('boom2', 0.45, 1.1);
          if (flatDist(e.dir, pp) < 3) this.hurtPlayer(e.dmg, e);
        } else {
          audio.play('slash1', 0.25, 0.8);
          if (d < e.def.range + 0.7 && Math.abs(angleDiff(yawTo(e.pos, pp), yaw)) < 1.2) this.hurtPlayer(e.dmg, e);
        }
      }
      if (e.t >= e.def.windup * 1.7) {
        e.state = 'chase';
        e.cd = e.def.cooldown * rand(0.8, 1.3);
      }
    }
  }

  private bossThink(e: Enemy, dt: number, pp: THREE.Vector3, d: number, face: (r?: number) => void) {
    if (!e.enraged && e.hp < e.maxHp * 0.5) {
      e.enraged = true;
      this.banner('الغضب!', `${e.def.name} أصبح أكثر شراسة`);
      this.explosion(e.pos, 7, 0xff1133);
      audio.play('drama', 1, 0.8);
      this.shake = 1;
    }
    const rate = e.enraged ? 1.35 : 1;
    if (e.state === 'chase') {
      face(5);
      const want = e.kind === 'lich' ? 10 : 4;
      if (d > want) {
        e.pos.addScaledVector(pp.clone().sub(e.pos).setY(0).normalize(), e.speed * rate * dt);
        e.actor.play('Walking_D_Skeletons', { speed: 1.3 * rate });
      } else e.actor.play('Idle_Combat');
      if (e.cd > 0) return;
      const moves = e.kind === 'boneking'
        ? (d < 7 ? ['slam', 'slam', 'charge', 'spin', 'summon'] : ['charge', 'charge', 'summon', 'slam'])
        : (d < 6 ? ['teleport', 'ring', 'ring'] : ['ring', 'meteors', 'volley', 'summon', 'meteors']);
      let m = pick(moves);
      if (m === 'summon' && this.enemies.length > 8) m = e.kind === 'boneking' ? 'charge' : 'volley';
      e.move = m;
      e.state = 'attack';
      e.t = 0;
      e.hitDone = false;
      const w = 1.1 / rate;
      if (m === 'slam') {
        e.actor.play('2H_Melee_Attack_Chop', { loop: false, dur: w * 1.6, restart: true });
        this.fx.telegraph(e.pos.x, e.pos.z, 7, w);
      } else if (m === 'charge') {
        e.actor.play('Taunt', { loop: false, dur: w, restart: true });
        e.dir.copy(pp).sub(e.pos).setY(0).normalize();
        for (let i = 1; i <= 5; i++) this.fx.telegraph(e.pos.x + e.dir.x * i * 3.5, e.pos.z + e.dir.z * i * 3.5, 2.4, w);
      } else if (m === 'spin') {
        e.actor.play('2H_Melee_Attack_Spinning', { speed: 1.6 });
        this.fx.telegraph(e.pos.x, e.pos.z, 5, 0.8);
      } else if (m === 'summon') {
        e.actor.play('Spellcast_Summon', { loop: false, dur: 1.4, restart: true });
        audio.play('phaser', 0.8, 0.5);
      } else if (m === 'ring' || m === 'volley') {
        e.actor.play('Spellcast_Raise', { loop: false, dur: w, restart: true });
        audio.tone(100, 900, w, 'sawtooth', 0.08);
      } else if (m === 'meteors') {
        e.actor.play('Spellcast_Summon', { loop: false, dur: 1.5, restart: true });
        const n = e.enraged ? 12 : 8;
        for (let i = 0; i < n; i++) {
          const x = THREE.MathUtils.clamp(pp.x + (i ? rand(-9, 9) : 0), -BOUND, BOUND);
          const z = THREE.MathUtils.clamp(pp.z + (i ? rand(-9, 9) : 0), -BOUND, BOUND);
          const delay = 1.1 + i * 0.12;
          this.fx.telegraph(x, z, 3, delay, 0xaa33ff);
          this.delayed.push({ t: delay - 0.6, fn: () => this.fx.meteor(x, z, 0xaa44ff, 0.6, () => {
            const at = new V(x, 0, z);
            this.explosion(at, 3, 0x9933ff);
            audio.play('boom2', 0.5);
            if (this.player && flatDist(at, this.player.root.position) < 3.2) this.hurtPlayer(e.dmg);
          }) });
        }
      } else if (m === 'teleport') {
        e.actor.play('Spellcast_Raise', { loop: false, dur: 0.6, restart: true });
      }
      return;
    }

    // attacking
    e.t += dt;
    const w = 1.1 / rate;
    let done = false;
    const m = e.move;
    if (m === 'slam') {
      if (!e.hitDone && e.t >= w) {
        e.hitDone = true;
        this.explosion(e.pos, 7, 0xff4422);
        this.fx.bones(e.pos, 10);
        this.shake = 1;
        audio.play('boom1', 1);
        if (flatDist(e.pos, pp) < 7.2) this.hurtPlayer(e.dmg * 1.3, e);
      }
      done = e.t > w * 1.8;
    } else if (m === 'charge') {
      if (e.t > w && e.t < w + 0.7) {
        e.actor.play('Running_A', { speed: 2 });
        e.actor.root.rotation.y = Math.atan2(e.dir.x, e.dir.z);
        e.pos.addScaledVector(e.dir, 26 * dt);
        this.fx.burst(e.pos.clone().setY(0.3), { color: 0xff5533, count: 6, speed: 4, size: 0.5 });
        if (!e.hitDone && flatDist(e.pos, pp) < 2.8) { e.hitDone = true; this.hurtPlayer(e.dmg, e); }
      }
      done = e.t > w + 1;
    } else if (m === 'spin') {
      if (e.t > 0.8) {
        e.pos.addScaledVector(pp.clone().sub(e.pos).setY(0).normalize(), 5.5 * rate * dt);
        if (Math.floor(e.t * 3) !== Math.floor((e.t - dt) * 3)) {
          this.fx.slash(e.pos, e.t * 9, 5, Math.PI, 0xff4433);
          audio.play('slash1', 0.8, 0.5);
          if (flatDist(e.pos, pp) < 5) this.hurtPlayer(e.dmg * 0.7, e);
        }
      }
      done = e.t > 3.2;
    } else if (m === 'summon') {
      if (!e.hitDone && e.t > 0.9) {
        e.hitDone = true;
        const n = e.enraged ? 5 : 3;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const at = new V(e.pos.x + Math.cos(a) * 5, 0, e.pos.z + Math.sin(a) * 5);
          this.collide(at, 1);
          this.spawn(e.kind === 'lich' ? pick<EnemyKind>(['minion', 'rogue', 'mage']) : pick<EnemyKind>(['minion', 'minion', 'rogue']), at);
        }
      }
      done = e.t > 1.6;
    } else if (m === 'ring') {
      const waves = e.enraged ? 3 : 2;
      const idx = Math.floor((e.t - w) / 0.45);
      if (e.t >= w && idx < waves && idx !== Math.floor((e.t - dt - w) / 0.45)) {
        for (let i = 0; i < 22; i++) this.fireShot(e.pos, (i / 22) * Math.PI * 2 + idx * 0.14, 10, e.dmg * 0.7, false, 0xbb44ff, { size: 0.4 });
        audio.tone(600, 100, 0.3, 'square', 0.07);
      }
      done = e.t > w + waves * 0.45 + 0.4;
    } else if (m === 'volley') {
      face(6);
      if (e.t >= w && e.t < w + 1.2 && Math.floor(e.t / 0.2) !== Math.floor((e.t - dt) / 0.2)) {
        const y = yawTo(e.pos, pp);
        for (let i = -2; i <= 2; i++) this.fireShot(e.pos, y + i * 0.2, 15, e.dmg * 0.6, false, 0x55ff77, { size: 0.32 });
        audio.tone(500, 150, 0.15, 'square', 0.05);
      }
      done = e.t > w + 1.5;
    } else if (m === 'meteors') {
      done = e.t > 2;
    } else if (m === 'teleport') {
      if (!e.hitDone && e.t > 0.45) {
        e.hitDone = true;
        this.fx.beam(e.pos.x, e.pos.z, 2, 0xaa44ff);
        const a = Math.atan2(-pp.z, -pp.x) + rand(-0.8, 0.8);
        e.pos.set(Math.cos(a) * 14, 0, Math.sin(a) * 14);
        this.fx.beam(e.pos.x, e.pos.z, 2, 0xaa44ff);
        audio.play('phaser', 0.8, 1.5);
      }
      done = e.t > 0.9;
    } else done = true;
    if (done) {
      e.state = 'chase';
      e.cd = (e.def.cooldown * rand(0.7, 1.2)) / rate;
    }
  }

  // ───────────────────────── projectiles, drops, blades ─────────────────────────
  private updateShots(dt: number) {
    const pp = this.player!.root.position;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.life -= dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      const m = s.mesh.position;
      if (Math.random() < 0.8) this.fx.spawn(m.x, m.y, m.z, rand(-0.5, 0.5), rand(-0.5, 0.5), rand(-0.5, 0.5), s.color, 0.55, 0.22);
      let gone = s.life <= 0 || Math.abs(m.x) > 24 || Math.abs(m.z) > 24 || OBSTACLES.some((o) => Math.hypot(m.x - o.x, m.z - o.z) < o.r);
      if (s.friendly) {
        for (const e of this.enemies) {
          if (e.state === 'dead' || s.hit.has(e) || flatDist(m, e.pos) > e.def.radius + 0.5) continue;
          s.hit.add(e);
          this.hitEnemy(e, s.dmg, { from: m.clone().sub(s.vel), knock: 3 });
          if (s.pierce-- <= 0) { gone = true; break; }
        }
        if (gone && s.explode && s.life > 0) {
          this.fx.ring(m.x, m.z, s.explode, s.color, 0.3, 0.6);
          this.fx.burst(m.clone(), { color: s.color, count: 18, speed: 7, grav: 2, up: 1 });
          for (const e of [...this.enemies]) if (!s.hit.has(e) && flatDist(m, e.pos) < s.explode + e.def.radius * 0.5) this.hitEnemy(e, s.dmg * 0.5, { source: 'orbit', from: m });
        }
      } else if (!gone && Math.hypot(m.x - pp.x, m.z - pp.z) < 0.85 && pp.y < 1.5 && this.pState !== 'dodge') {
        this.hurtPlayer(s.dmg);
        gone = true;
      }
      if (gone) {
        this.scene.remove(s.mesh);
        ((s.mesh as THREE.Mesh).material as THREE.Material).dispose();
        this.shots.splice(i, 1);
      }
    }
  }

  private updateDrops(dt: number) {
    const pp = this.player!.root.position;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.t += dt;
      const m = d.mesh.position;
      const dist = flatDist(m, pp);
      const wanted = d.kind === 'soul' || this.hp < this.maxHp();
      if (d.t > 0.6 && wanted && (dist < this.stats.magnet || this.waveDone)) {
        d.v.set(pp.x - m.x, 1 - m.y, pp.z - m.z).normalize().multiplyScalar(10 + d.t * 6);
        m.addScaledVector(d.v, dt);
      } else {
        d.v.y -= 20 * dt;
        m.addScaledVector(d.v, dt);
        if (m.y < 0.5) { m.y = 0.5; d.v.set(0, 0, 0); }
      }
      this.collide(m, 0.1);
      d.mesh.rotation.y += dt * 3;
      if (d.kind === 'heal' && Math.random() < dt * 6) this.fx.spawn(m.x, m.y, m.z, 0, 1, 0, 0xff5577, 0.4, 0.5);
      if (d.t > 0.6 && wanted && dist < 0.9 && this.pState !== 'dead') {
        if (d.kind === 'heal') {
          const v = Math.round(this.maxHp() * 0.18);
          this.hp = Math.min(this.maxHp(), this.hp + v);
          this.fx.text(pp.clone().setY(3), '+' + v, '#66ff88', 1.1);
          this.fx.ring(pp.x, pp.z, 2, 0x44ff66);
          audio.tone(400, 900, 0.3, 'sine', 0.2);
        } else {
          this.score += 5;
          this.gainRage(0.8);
          audio.tone(900 + Math.random() * 300, 1600, 0.09, 'sine', 0.07);
        }
        this.scene.remove(d.mesh);
        (d.mesh.material as THREE.Material).dispose();
        this.drops.splice(i, 1);
      }
    }
  }

  private syncBlades() {
    while (this.blades.length < this.stats.orbit) {
      const b = new THREE.Mesh(soulGeo, new THREE.MeshBasicMaterial({ color: 0x88e0ff }));
      b.scale.set(0.9, 0.5, 4);
      this.scene.add(b);
      this.blades.push(b);
    }
  }

  private updateBlades(dt: number) {
    this.bladeA += dt * 3.2;
    if (!this.blades.length) return;
    const pp = this.player!.root.position;
    this.blades.forEach((b, i) => {
      const a = this.bladeA + (i / this.blades.length) * Math.PI * 2;
      b.position.set(pp.x + Math.cos(a) * 3.2, 1.2, pp.z + Math.sin(a) * 3.2);
      b.rotation.y = -a;
      this.fx.spawn(b.position.x, 1.2, b.position.z, 0, 0, 0, 0x55bbff, 0.6, 0.2);
      for (const e of this.enemies) {
        if (e.state !== 'dead' && e.orbitCd <= 0 && flatDist(b.position, e.pos) < e.def.radius + 0.8) {
          e.orbitCd = 0.5;
          this.hitEnemy(e, this.power() * 0.45, { source: 'orbit', from: pp, knock: 2 });
        }
      }
    });
    this.enemies.forEach((e) => (e.orbitCd -= dt));
  }

  // ───────────────────────── main loop ─────────────────────────
  private loop(now: number) {
    this.raf = requestAnimationFrame(this.loop);
    const real = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    // auto quality for weak devices
    if (this.quality && now - this.last > 45 && this.phase === 'playing') {
      if (++this.slowFrames > 120) this.setQuality(false);
    } else this.slowFrames = Math.max(0, this.slowFrames - 1);
    this.last = now;
    let dt = real;
    if (this.hitStop > 0) { this.hitStop -= real; dt *= 0.08; }
    if (this.slowMo > 0) { this.slowMo -= real; dt *= 0.35; }

    if (this.phase === 'menu') this.updateMenu(real);
    else if (this.phase !== 'paused') this.updateGame(this.phase === 'playing' ? dt : dt * 0.25);

    this.hurtFx = Math.max(0, this.hurtFx - real * 2.5);
    this.shake = Math.max(0, this.shake - real * 2.2);
    const u = this.final.uniforms;
    const low = this.player && this.hp < this.maxHp() * 0.3 && this.phase === 'playing' ? 0.35 + Math.sin(now / 160) * 0.2 : 0;
    u.uHurt.value = Math.max(this.hurtFx * 0.8, low);
    u.uAberr.value = this.hurtFx + this.shake * 0.8;
    u.uRage.value = this.hero?.id === 'barbarian' && this.ultT > 0 ? 0.6 : 0;
    this.composer.render();
  }

  private updateMenu(dt: number) {
    const t = performance.now() / 1000;
    const i = HEROES.findIndex((h) => h.id === this.selected);
    this.previews.forEach((a, j) => {
      const sel = j === i;
      a.root.position.z += ((sel ? 4.6 : 3) - a.root.position.z) * Math.min(1, dt * 6);
      a.update(dt);
      if (sel && Math.random() < dt * 16) this.fx.spawn(a.root.position.x + rand(-1, 1), rand(0, 0.4), a.root.position.z + rand(-0.8, 0.8), 0, rand(1, 2.5), 0, HEROES[j].glow, 0.22, 1.2);
    });
    this.extras.forEach((a) => a.update(dt));
    const portrait = this.camera.aspect < 1;
    const sx = this.previews[i]?.root.position.x ?? 0;
    const target = portrait ? new V(sx, 4.5, 17) : new V(sx * 0.25 + Math.sin(t * 0.2) * 0.8, 4.6, 16.5 / Math.min(1.1, Math.max(0.8, this.camera.aspect / 1.6)));
    this.camera.position.lerp(target, Math.min(1, dt * 2.5));
    this.camera.lookAt(portrait ? sx : this.camera.position.x * 0.5, portrait ? 0 : -0.8, 2);
    this.playerLight.position.set(sx, 3.5, 7);
    this.playerLight.color.setHex(HEROES[i].glow);
    this.world.update(dt, this.fx, new V(0, 0, 0));
    this.fx.update(dt);
  }

  private updateGame(dt: number) {
    const pl = this.player;
    if (!pl) return;
    const playing = this.phase === 'playing';
    this.ray.setFromCamera(this.mouse, this.camera);
    this.ray.ray.intersectPlane(this.ground, this.aim);

    if (playing) {
      this.time += dt;
      for (let i = this.delayed.length - 1; i >= 0; i--) {
        const d = this.delayed[i];
        d.t -= dt;
        if (d.t <= 0) { this.delayed.splice(i, 1); d.fn(); }
      }
      // spawning
      this.spawnT -= dt;
      const alive = this.enemies.filter((e) => e.state !== 'dead').length;
      const cap = Math.min(20, 7 + this.wave);
      if (this.queue.length && this.spawnT <= 0 && alive < cap && this.pState !== 'dead') {
        const n = Math.min(this.queue.length, 1 + Math.floor(Math.random() * 3));
        for (let i = 0; i < n; i++) this.spawn(this.queue.shift()!);
        this.spawnT = alive < 3 ? 0.6 : 1.6;
      }
      if (this.hitComboT > 0 && (this.hitComboT -= dt) <= 0) this.hitCombo = 0;
      this.updatePlayer(dt);
    }
    pl.update(dt);
    if (playing) {
      this.updateEnemies(dt);
      this.updateShots(dt);
      this.updateDrops(dt);
      this.updateBlades(dt);
    }

    // pointer to the closest far-away enemy
    const far = playing && this.pState !== 'dead' ? this.nearest(100) : null;
    this.arrow.visible = !!far && flatDist(far.pos, pl.root.position) > 11;
    if (this.arrow.visible) {
      const yaw = yawTo(pl.root.position, far!.pos);
      this.arrow.position.copy(pl.root.position).addScaledVector(fwd(yaw), 2.2 + Math.sin(this.time * 8) * 0.2).setY(0.3);
      this.arrow.rotation.y = yaw;
    }

    // wave clear
    const bossPending = this.wave % 5 === 0 && this.delayed.length > 0;
    if (playing && !this.waveDone && !this.queue.length && !bossPending && this.pState !== 'dead' && this.enemies.every((e) => e.state === 'dead')) {
      this.waveDone = true;
      this.shots.forEach((s) => (s.life = 0));
      this.delayed = [];
      if (this.wave % 5 !== 0) this.banner('اكتملت الموجة!', 'اختر قوة جديدة');
      audio.play('confirm', 0.9, 0.8);
      this.delayed.push({ t: this.wave % 5 === 0 ? 2 : 1.5, fn: () => {
        this.saveBest();
        if (this.wave === 10 && !this.endless) {
          this.setPhase('victory');
          pl.play('Cheer');
          audio.music('menu');
        } else this.offerUpgrades();
      } });
    }

    // camera
    const p = pl.root.position;
    const k = this.zoom * (this.camera.aspect < 1 ? 1.35 : 1);
    const want = new V(p.x * 0.92, 15.5 * k, p.z + 12.5 * k);
    this.camera.position.lerp(want, Math.min(1, dt * 5 + 0.01));
    const look = new V(this.camera.position.x, 0.5, this.camera.position.z - 12.5 * k);
    if (this.shake > 0) {
      const s = this.shake * this.shake * 0.5;
      this.camera.position.x += rand(-s, s);
      this.camera.position.y += rand(-s, s);
    }
    this.camera.lookAt(look);

    this.world.update(dt, this.fx, p);
    this.fx.update(dt);

    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.06;
      const boss = this.enemies.find((e) => e.boss && e.state !== 'dead');
      this.ui.hud({
        hp: Math.ceil(this.hp), maxHp: this.maxHp(), stamina: this.stamina, skill: this.skillCd, rage: this.rage, ultActive: this.ultT > 0,
        wave: this.wave, left: this.queue.length + this.enemies.filter((e) => e.state !== 'dead').length,
        score: this.score, kills: this.kills, combo: this.hitCombo, time: this.time,
        boss: boss ? { name: boss.def.name, hp: Math.max(0, boss.hp / boss.maxHp) } : null,
        banner: this.bannerData,
      });
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.listeners.forEach(([t, n, f]) => t.removeEventListener(n, f));
    this.clearRun();
    this.clearPreviews();
    this.world.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
