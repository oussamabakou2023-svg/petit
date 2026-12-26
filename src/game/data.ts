import type { ModelKey } from './assets';

export type HeroId = 'knight' | 'barbarian' | 'mage' | 'rogue';

export interface HeroDef {
  id: HeroId;
  model: ModelKey;
  name: string;
  title: string;
  desc: string;
  icon: string;
  color: string;
  glow: number;
  hp: number;
  speed: number;
  damage: number;
  range: number;
  arc: number; // half angle in radians
  crit: number;
  ranged: boolean;
  combo: { clip: string; dur: number; hit: number; mult: number }[];
  hide: string[];
  skill: { name: string; icon: string; cd: number; desc: string };
  ult: { name: string; icon: string; desc: string };
  stats: [number, number, number]; // power, health, speed (1..5)
}

export const HEROES: HeroDef[] = [
  {
    id: 'knight', model: 'knight', name: 'أرسلان', title: 'فارس النور', icon: '🛡️', color: '#60a5fa', glow: 0x55aaff,
    desc: 'محارب متوازن بسيف ودرع. يصعق الأعداء ويحصدهم بإعصار من الفولاذ.',
    hp: 170, speed: 7.6, damage: 30, range: 3.4, arc: 1.25, crit: 0.12, ranged: false,
    combo: [
      { clip: '1H_Melee_Attack_Slice_Diagonal', dur: 0.42, hit: 0.45, mult: 1 },
      { clip: '1H_Melee_Attack_Slice_Horizontal', dur: 0.42, hit: 0.45, mult: 1.1 },
      { clip: '1H_Melee_Attack_Chop', dur: 0.58, hit: 0.5, mult: 1.8 },
    ],
    hide: ['1H_Sword_Offhand', 'Badge_Shield', 'Rectangle_Shield', 'Spike_Shield', '2H_Sword'],
    skill: { name: 'صدمة الدرع', icon: '💥', cd: 6, desc: 'موجة تصعق الأعداء أمامك' },
    ult: { name: 'إعصار السيف', icon: '🌪️', desc: 'دوران مدمر لا يمكن إيقافه' },
    stats: [3, 4, 3],
  },
  {
    id: 'barbarian', model: 'barbarian', name: 'راغنار', title: 'البربري الهائج', icon: '🪓', color: '#f87171', glow: 0xff5533,
    desc: 'فأس عملاقة وضربات ساحقة. يقفز وسط الأعداء ويطلق غضب الدم.',
    hp: 220, speed: 7.2, damage: 44, range: 3.9, arc: 1.5, crit: 0.1, ranged: false,
    combo: [
      { clip: '2H_Melee_Attack_Slice', dur: 0.62, hit: 0.45, mult: 1 },
      { clip: '2H_Melee_Attack_Chop', dur: 0.7, hit: 0.5, mult: 1.4 },
      { clip: '2H_Melee_Attack_Spin', dur: 0.75, hit: 0.45, mult: 1.7 },
    ],
    hide: ['1H_Axe_Offhand', 'Barbarian_Round_Shield', '1H_Axe', 'Mug'],
    skill: { name: 'القفزة المدمرة', icon: '☄️', cd: 7, desc: 'اقفز وحطم الأرض' },
    ult: { name: 'غضب الدم', icon: '🔥', desc: 'قوة وسرعة وامتصاص حياة' },
    stats: [5, 5, 2],
  },
  {
    id: 'mage', model: 'mage', name: 'ليانا', title: 'ساحرة العناصر', icon: '🔮', color: '#c084fc', glow: 0xaa55ff,
    desc: 'كرات سحرية متفجرة من بعيد، تجمّد الجيوش وتُمطر النيازك.',
    hp: 120, speed: 7.4, damage: 30, range: 22, arc: 0.3, crit: 0.15, ranged: true,
    combo: [{ clip: 'Spellcast_Shoot', dur: 0.4, hit: 0.35, mult: 1 }],
    hide: ['Spellbook', 'Spellbook_open', '1H_Wand'],
    skill: { name: 'نوفا الجليد', icon: '❄️', cd: 8, desc: 'تجميد كل من حولك' },
    ult: { name: 'عاصفة النيازك', icon: '🌠', desc: 'نار من السماء' },
    stats: [5, 2, 3],
  },
  {
    id: 'rogue', model: 'rogue', name: 'ظِلال', title: 'القاتلة الخفية', icon: '🗡️', color: '#4ade80', glow: 0x44ff99,
    desc: 'خنجران خاطفان وضربات قاتلة. تخترق الصفوف كالظل.',
    hp: 130, speed: 9, damage: 22, range: 2.9, arc: 1.2, crit: 0.35, ranged: false,
    combo: [
      { clip: 'Dualwield_Melee_Attack_Slice', dur: 0.3, hit: 0.45, mult: 1 },
      { clip: 'Dualwield_Melee_Attack_Stab', dur: 0.3, hit: 0.45, mult: 1 },
      { clip: 'Dualwield_Melee_Attack_Chop', dur: 0.36, hit: 0.45, mult: 1.5 },
    ],
    hide: ['1H_Crossbow', '2H_Crossbow', 'Throwable'],
    skill: { name: 'وميض الظل', icon: '💨', cd: 4.5, desc: 'اندفاع قاتل يخترق الأعداء' },
    ult: { name: 'وابل الخناجر', icon: '✴️', desc: 'خناجر في كل اتجاه' },
    stats: [4, 2, 5],
  },
];

export type EnemyKind = 'minion' | 'rogue' | 'warrior' | 'mage' | 'archer' | 'boneking' | 'lich';

export interface EnemyDef {
  model: ModelKey;
  name: string;
  hp: number;
  speed: number;
  damage: number;
  range: number;
  windup: number;
  cooldown: number;
  clip: string;
  scale: number;
  radius: number;
  score: number;
  weapons: [string, 'handslotr' | 'handslotl'][];
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  minion: { model: 'skMinion', name: 'هيكل', hp: 55, speed: 4.4, damage: 8, range: 1.9, windup: 0.5, cooldown: 1.1, clip: '1H_Melee_Attack_Chop', scale: 0.95, radius: 0.7, score: 10, weapons: [['Skeleton_Blade', 'handslotr']] },
  rogue: { model: 'skRogue', name: 'متسلل', hp: 45, speed: 6.4, damage: 10, range: 1.9, windup: 0.38, cooldown: 1.2, clip: '1H_Melee_Attack_Stab', scale: 0.95, radius: 0.65, score: 15, weapons: [['Skeleton_Blade', 'handslotr']] },
  warrior: { model: 'skWarrior', name: 'محارب', hp: 190, speed: 3.2, damage: 22, range: 2.8, windup: 0.85, cooldown: 1.6, clip: '1H_Melee_Attack_Jump_Chop', scale: 1.15, radius: 0.9, score: 35, weapons: [['Skeleton_Axe', 'handslotr'], ['Skeleton_Shield_Large_A', 'handslotl']] },
  mage: { model: 'skMage', name: 'عرّاف', hp: 60, speed: 3.6, damage: 13, range: 13, windup: 0.7, cooldown: 2.4, clip: 'Spellcast_Shoot', scale: 1, radius: 0.7, score: 25, weapons: [['Skeleton_Staff', 'handslotr']] },
  archer: { model: 'skRogue', name: 'رامي', hp: 50, speed: 4, damage: 11, range: 15, windup: 0.8, cooldown: 2.2, clip: '1H_Ranged_Shoot', scale: 1, radius: 0.7, score: 25, weapons: [['Skeleton_Crossbow', 'handslotr']] },
  boneking: { model: 'skWarrior', name: 'ملك العظام', hp: 2200, speed: 3.6, damage: 28, range: 5, windup: 1, cooldown: 1.6, clip: '1H_Melee_Attack_Jump_Chop', scale: 2.4, radius: 1.9, score: 1000, weapons: [['Skeleton_Axe', 'handslotr'], ['Skeleton_Shield_Large_A', 'handslotl']] },
  lich: { model: 'skMage', name: 'سيد الظلام', hp: 4200, speed: 3.4, damage: 22, range: 16, windup: 0.9, cooldown: 1.7, clip: 'Spellcast_Summon', scale: 2.3, radius: 1.7, score: 3000, weapons: [['Skeleton_Staff', 'handslotr']] },
};

export interface Stats {
  damage: number;
  attackSpeed: number;
  maxHp: number;
  speed: number;
  crit: number;
  critMult: number;
  lifesteal: number;
  cdr: number;
  chain: number;
  burn: number;
  orbit: number;
  magnet: number;
  regen: number;
  armor: number;
  multishot: number;
  thorns: number;
  ultGain: number;
}

export const baseStats = (): Stats => ({
  damage: 1, attackSpeed: 1, maxHp: 1, speed: 1, crit: 0, critMult: 2, lifesteal: 0, cdr: 0,
  chain: 0, burn: 0, orbit: 0, magnet: 3.5, regen: 0, armor: 0, multishot: 0, thorns: 0, ultGain: 1,
});

export type Rarity = 'common' | 'rare' | 'legendary';

export interface Upgrade {
  id: string;
  name: string;
  desc: string;
  icon: string;
  rarity: Rarity;
  max?: number;
  rangedOnly?: boolean;
  apply: (s: Stats) => void;
}

export const UPGRADES: Upgrade[] = [
  { id: 'dmg', name: 'نصل مشحوذ', desc: '+20% ضرر', icon: '⚔️', rarity: 'common', apply: (s) => (s.damage += 0.2) },
  { id: 'aspd', name: 'يدان خاطفتان', desc: '+15% سرعة هجوم', icon: '⚡', rarity: 'common', max: 5, apply: (s) => (s.attackSpeed += 0.15) },
  { id: 'hp', name: 'قلب العملاق', desc: '+25% صحة قصوى وشفاء كامل', icon: '❤️', rarity: 'common', apply: (s) => (s.maxHp += 0.25) },
  { id: 'spd', name: 'حذاء الريح', desc: '+10% سرعة حركة', icon: '👢', rarity: 'common', max: 4, apply: (s) => (s.speed += 0.1) },
  { id: 'armor', name: 'جلد من حديد', desc: '-12% ضرر تتلقاه', icon: '🧱', rarity: 'common', max: 4, apply: (s) => (s.armor += 0.12) },
  { id: 'regen', name: 'دم الترول', desc: '+2 صحة كل ثانية', icon: '🌿', rarity: 'common', apply: (s) => (s.regen += 2) },
  { id: 'magnet', name: 'مغناطيس الأرواح', desc: 'جذب الغنائم من مسافة أبعد', icon: '🧲', rarity: 'common', max: 3, apply: (s) => (s.magnet += 3) },
  { id: 'crit', name: 'عين الصقر', desc: '+12% فرصة ضربة حرجة', icon: '🎯', rarity: 'rare', max: 4, apply: (s) => (s.crit += 0.12) },
  { id: 'critm', name: 'الضربة القاضية', desc: '+60% ضرر الضربات الحرجة', icon: '💀', rarity: 'rare', apply: (s) => (s.critMult += 0.6) },
  { id: 'life', name: 'ناب مصاص الدماء', desc: 'استرد 4% من الضرر صحةً', icon: '🩸', rarity: 'rare', max: 3, apply: (s) => (s.lifesteal += 0.04) },
  { id: 'cdr', name: 'الساعة الرملية', desc: '-18% وقت انتظار المهارة', icon: '⏳', rarity: 'rare', max: 3, apply: (s) => (s.cdr += 0.18) },
  { id: 'ult', name: 'روح ملتهبة', desc: '+35% شحن القدرة الخارقة', icon: '🌟', rarity: 'rare', max: 3, apply: (s) => (s.ultGain += 0.35) },
  { id: 'thorns', name: 'درع الأشواك', desc: 'المهاجمون يتلقون 40 ضرراً', icon: '🌵', rarity: 'rare', apply: (s) => (s.thorns += 40) },
  { id: 'chain', name: 'سلسلة البرق', desc: 'ضرباتك تقفز كالبرق بين الأعداء', icon: '🌩️', rarity: 'legendary', max: 4, apply: (s) => (s.chain += 1) },
  { id: 'burn', name: 'نار الجحيم', desc: 'ضرباتك تحرق الأعداء', icon: '🔥', rarity: 'legendary', max: 4, apply: (s) => (s.burn += 1) },
  { id: 'orbit', name: 'شفرات الأرواح', desc: 'شفرة مضيئة تدور حولك', icon: '🌀', rarity: 'legendary', max: 5, apply: (s) => (s.orbit += 1) },
  { id: 'multi', name: 'انشطار سحري', desc: '+2 مقذوفات إضافية', icon: '🎇', rarity: 'legendary', max: 2, rangedOnly: true, apply: (s) => (s.multishot += 2) },
];
