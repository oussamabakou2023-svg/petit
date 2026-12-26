import { HEROES, type HeroId } from '../game/data';
import type { Hud } from '../game/engine';

export default function HudView({ hud, heroId, onPause, onSkill, onUlt, touch, showBanner }: {
  showBanner: boolean;
  hud: Hud; heroId: HeroId; onPause: () => void; onSkill: () => void; onUlt: () => void; touch: boolean;
}) {
  const hero = HEROES.find((h) => h.id === heroId)!;
  const hpK = hud.hp / hud.maxHp;
  const mm = Math.floor(hud.time / 60);
  const ss = String(Math.floor(hud.time % 60)).padStart(2, '0');

  return (
    <div className="pointer-events-none absolute inset-0 select-none">
      {/* player status */}
      <div className="absolute top-3 right-3 w-52 sm:w-80">
        <div className="flex items-center gap-2">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/60 text-2xl sm:h-14 sm:w-14" style={{ boxShadow: `0 0 0 2px ${hero.color}, 0 0 18px ${hero.color}66` }}>{hero.icon}</div>
          <div className="flex-1">
            <div className="relative h-4 overflow-hidden rounded-full bg-black/60 ring-1 ring-white/20 sm:h-5">
              <div className="h-full transition-[width] duration-200" style={{ width: `${hpK * 100}%`, background: hpK < 0.3 ? 'linear-gradient(#ff6b6b,#b91c1c)' : 'linear-gradient(#4ade80,#15803d)' }} />
              <span className="absolute inset-0 flex items-center justify-center text-[11px] font-bold drop-shadow" dir="ltr">{hud.hp} / {hud.maxHp}</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-black/60">
              <div className="h-full bg-sky-400" style={{ width: `${hud.stamina}%` }} />
            </div>
          </div>
        </div>
      </div>

      {/* score */}
      <div className="absolute top-3 left-3 flex items-start gap-2">
        <button className="btn-ghost pointer-events-auto" onClick={onPause}>⏸</button>
        <div className="rounded-xl bg-black/45 px-3 py-1 text-xs ring-1 ring-white/10 sm:text-sm">
          <div className="text-lg font-black text-amber-300 sm:text-2xl">{hud.score.toLocaleString('en')}</div>
          <div className="text-slate-300">💀 {hud.kills} · ⏱ <span dir="ltr">{mm}:{ss}</span></div>
        </div>
      </div>

      <div className="absolute inset-x-0 top-20 mx-auto w-fit text-center sm:top-3">
        <div className="rounded-full bg-black/45 px-4 py-1 text-xs ring-1 ring-white/10 sm:text-sm">
          الموجة <b className="text-base text-indigo-300 sm:text-lg">{hud.wave}</b> · المتبقي <b>{hud.left}</b>
        </div>
      </div>

      {hud.boss && (
        <div className="absolute inset-x-0 top-28 mx-auto w-[85%] max-w-2xl text-center sm:top-14">
          <div className="title-red text-lg font-black sm:text-2xl">☠ {hud.boss.name} ☠</div>
          <div className="h-3 overflow-hidden rounded-sm bg-black/70 ring-2 ring-red-900 sm:h-4">
            <div className="h-full bg-gradient-to-b from-red-500 to-red-900 transition-[width]" style={{ width: `${hud.boss.hp * 100}%` }} />
          </div>
        </div>
      )}

      {hud.combo > 2 && (
        <div className="absolute top-1/3 left-4 text-center sm:left-10">
          <div key={hud.combo} className="pop text-4xl font-black text-orange-400 drop-shadow-[0_0_12px_rgba(255,120,0,.8)] sm:text-6xl" dir="ltr">×{hud.combo}</div>
          <div className="text-xs font-bold text-orange-200 sm:text-sm">ضربات متتالية</div>
        </div>
      )}

      {showBanner && hud.banner && (
        <div key={hud.banner.id} className="banner absolute inset-x-0 top-[24%] text-center">
          <div className="title text-4xl sm:text-6xl">{hud.banner.text}</div>
          <div className="mt-1 text-sm font-bold text-slate-200 drop-shadow sm:text-lg">{hud.banner.sub}</div>
        </div>
      )}

      {/* abilities (desktop) */}
      {!touch && (
        <div className="absolute inset-x-0 bottom-4 flex items-end justify-center gap-4" dir="ltr">
          <Ability icon={hero.skill.icon} label={hero.skill.name} hint="Q" fill={1 - hud.skill} ready={hud.skill <= 0} color={hero.color} onClick={onSkill} />
          <Ability big icon={hero.ult.icon} label={hero.ult.name} hint="E" fill={hud.ultActive ? 1 : hud.rage / 100} ready={hud.rage >= 100} color="#fbbf24" onClick={onUlt} />
          <Ability icon="🤸" label="مراوغة" hint="Space" fill={hud.stamina / 100} ready={hud.stamina >= 28} color="#38bdf8" />
        </div>
      )}
    </div>
  );
}

export function Ability({ icon, label, hint, fill, ready, color, big, onClick }: {
  icon: string; label?: string; hint?: string; fill: number; ready: boolean; color: string; big?: boolean; onClick?: () => void;
}) {
  return (
    <div className="flex flex-col items-center">
      <button onPointerDown={onClick} className={`pointer-events-auto relative flex items-center justify-center rounded-full ${big ? 'h-20 w-20 text-4xl' : 'h-14 w-14 text-2xl'} ${ready ? 'ready' : ''}`}
        style={{ background: `conic-gradient(${color} ${fill * 360}deg, rgba(255,255,255,.1) 0)`, ['--c' as string]: color }}>
        <span className="absolute inset-1 flex items-center justify-center rounded-full bg-slate-950/90" />
        <span className={`relative ${ready ? '' : 'opacity-40 grayscale'}`}>{icon}</span>
        {hint && <span className="absolute -bottom-1 rounded bg-black px-1.5 text-[10px] font-bold ring-1 ring-white/20">{hint}</span>}
      </button>
      {label && <span className="mt-1 text-[11px] font-bold drop-shadow">{label}</span>}
    </div>
  );
}
