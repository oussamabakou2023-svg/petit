import { useEffect, useRef, useState } from 'react';
import HudView from './components/HudView';
import Menu from './components/Menu';
import TouchControls from './components/TouchControls';
import { loadModels } from './game/assets';
import { audio } from './game/audio';
import type { HeroId, Upgrade } from './game/data';
import { Game, type Hud, type Phase } from './game/engine';

const RARITY = {
  common: { label: 'عادية', color: '#94a3b8' },
  rare: { label: 'نادرة', color: '#38bdf8' },
  legendary: { label: 'أسطورية', color: '#fbbf24' },
};

const emptyHud: Hud = { hp: 1, maxHp: 1, stamina: 100, skill: 0, rage: 0, ultActive: false, wave: 1, left: 0, score: 0, kills: 0, combo: 0, time: 0, boss: null, banner: null };

export default function App() {
  const mount = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<Phase>('menu');
  const [hud, setHud] = useState<Hud>(emptyHud);
  const [upgrades, setUpgrades] = useState<Upgrade[]>([]);
  const [hero, setHero] = useState<HeroId>('knight');
  const [settings, setSettings] = useState(false);
  const [music, setMusic] = useState(0.45);
  const [sfx, setSfx] = useState(0.8);
  const [quality, setQuality] = useState(true);
  const [touch] = useState(() => window.matchMedia('(pointer: coarse)').matches);

  useEffect(() => {
    let instance: Game | null = null;
    let cancelled = false;
    loadModels((p) => !cancelled && setProgress(p))
      .then((models) => {
        if (cancelled || !mount.current) return;
        instance = new Game(mount.current, models, { phase: setPhase, hud: setHud, upgrades: setUpgrades });
        setGame(instance);
      })
      .catch((e) => {
        console.error(e);
        setError('تعذر تشغيل اللعبة. تأكد من أن متصفحك يدعم WebGL.');
      });
    const unlock = () => audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      cancelled = true;
      instance?.dispose();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // number keys pick upgrades
  useEffect(() => {
    if (phase !== 'upgrade' || !game) return;
    const f = (e: KeyboardEvent) => {
      const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
      if (upgrades[i]) game.chooseUpgrade(upgrades[i]);
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [phase, upgrades, game]);

  const click = () => { audio.unlock(); audio.play('click', 0.8); };

  const start = () => {
    click();
    setHud(emptyHud);
    (document.activeElement as HTMLElement | null)?.blur();
    game?.start(hero);
  };

  const stats = (
    <div className="my-4 grid grid-cols-3 gap-2 text-center">
      {[['النقاط', hud.score.toLocaleString('en')], ['القتلى', hud.kills], ['الموجة', hud.wave]].map(([l, v]) => (
        <div key={l as string} className="rounded-xl bg-white/5 p-3">
          <div className="text-2xl font-black text-amber-300">{v}</div>
          <div className="text-xs text-slate-400">{l}</div>
        </div>
      ))}
    </div>
  );

  return (
    <div dir="rtl" className="relative h-dvh w-screen overflow-hidden bg-[#07060f] text-white">
      <div ref={mount} className="absolute inset-0 touch-none" />

      {!game && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 p-6 text-center">
          <h1 className="title text-5xl sm:text-7xl">أسطورة الظلال</h1>
          {error ? <p className="text-red-400">{error}</p> : (
            <>
              <div className="h-3 w-72 overflow-hidden rounded-full bg-white/10">
                <div className="h-full bg-gradient-to-l from-violet-500 to-amber-400 transition-all" style={{ width: `${progress * 100}%` }} />
              </div>
              <p className="text-sm text-slate-400">جارٍ إيقاظ الموتى... {Math.round(progress * 100)}%</p>
            </>
          )}
        </div>
      )}

      {game && phase === 'menu' && (
        <Menu selected={hero} onSelect={(h) => { audio.unlock(); setHero(h); game.selectHero(h); }} onStart={start} onSettings={() => { click(); setSettings(true); }} />
      )}

      {game && phase !== 'menu' && (
        <HudView hud={hud} heroId={hero} touch={touch} showBanner={phase === 'playing'} onPause={() => game.pause()} onSkill={() => game.action('skill')} onUlt={() => game.action('ult')} />
      )}
      {game && touch && phase === 'playing' && <TouchControls game={game} hud={hud} heroId={hero} />}

      {game && phase === 'upgrade' && (
        <div className="fade absolute inset-0 flex flex-col items-center justify-center overflow-auto bg-black/65 p-4">
          <h2 className="title mb-4 text-3xl sm:text-5xl">اختر قوتك</h2>
          <div className="grid w-full max-w-3xl gap-3 sm:grid-cols-3">
            {upgrades.map((u, i) => (
              <button key={u.id} onClick={() => game.chooseUpgrade(u)} className="card panel flex items-center gap-3 p-4 text-center sm:flex-col sm:py-7"
                style={{ ['--c' as string]: RARITY[u.rarity].color, animationDelay: `${i * 90}ms` }}>
                <span className="text-4xl sm:text-6xl">{u.icon}</span>
                <span className="flex flex-1 flex-col gap-1">
                  <span className="text-xs font-bold" style={{ color: RARITY[u.rarity].color }}>{RARITY[u.rarity].label}</span>
                  <span className="text-lg font-black">{u.name}</span>
                  <span className="text-sm text-slate-300">{u.desc.replace(/[+-]\d+%?/g, '\u2066$&\u2069')}</span>
                </span>
                {!touch && <span className="rounded bg-white/10 px-2 text-xs">{i + 1}</span>}
              </button>
            ))}
          </div>
          <p className="mt-4 text-xs text-slate-400">تستعيد أيضاً 25% من صحتك</p>
        </div>
      )}

      {game && phase === 'paused' && !settings && (
        <Modal title="إيقاف مؤقت">
          <button className="btn-primary w-full" onClick={() => { click(); game.resume(); }}>▶ متابعة</button>
          <button className="btn-secondary w-full" onClick={() => { click(); setSettings(true); }}>⚙️ الإعدادات</button>
          <button className="btn-secondary w-full" onClick={start}>↻ إعادة المحاولة</button>
          <button className="btn-secondary w-full" onClick={() => { click(); game.showMenu(); }}>🏠 القائمة الرئيسية</button>
        </Modal>
      )}

      {game && (phase === 'over' || phase === 'victory') && (
        <Modal title={phase === 'victory' ? '👑 انتصرت!' : '💀 سقط البطل'}>
          <p className="text-center text-sm text-slate-300">{phase === 'victory' ? 'لقد دمرت سيد الظلام وأنقذت المملكة. هل تجرؤ على الوضع اللانهائي؟' : 'الظلام لا يرحم... لكن الأبطال ينهضون من جديد.'}</p>
          {stats}
          {phase === 'victory' && <button className="btn-primary w-full" onClick={() => { click(); game.continueEndless(); }}>♾️ الوضع اللانهائي</button>}
          <button className={phase === 'victory' ? 'btn-secondary w-full' : 'btn-primary w-full'} onClick={start}>↻ العب من جديد</button>
          <button className="btn-secondary w-full" onClick={() => { click(); game.showMenu(); }}>🏠 تغيير البطل</button>
        </Modal>
      )}

      {game && settings && (
        <Modal title="الإعدادات">
          <label className="text-sm">🎵 الموسيقى
            <input type="range" min={0} max={1} step={0.05} value={music} className="w-full accent-violet-500"
              onChange={(e) => { const v = +e.target.value; setMusic(v); audio.setVolumes(v, sfx); }} />
          </label>
          <label className="text-sm">🔊 المؤثرات
            <input type="range" min={0} max={1} step={0.05} value={sfx} className="w-full accent-violet-500"
              onChange={(e) => { const v = +e.target.value; setSfx(v); audio.setVolumes(music, v); }} />
          </label>
          <button className="btn-secondary w-full" onClick={() => { setQuality(!quality); game.setQuality(!quality); }}>✨ الجودة: {quality ? 'عالية' : 'أداء سريع'}</button>
          <button className="btn-secondary w-full" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.().catch(() => {}); }}>⛶ ملء الشاشة</button>
          <button className="btn-primary w-full" onClick={() => { click(); setSettings(false); }}>تم</button>
        </Modal>
      )}
    </div>
  );
}

function Modal({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="fade absolute inset-0 z-20 flex items-center justify-center overflow-auto bg-black/65 p-4">
      <div className="panel flex max-h-full w-full max-w-sm flex-col gap-3 overflow-auto p-6">
        <h2 className="title text-center text-4xl">{title}</h2>
        {children}
      </div>
    </div>
  );
}
