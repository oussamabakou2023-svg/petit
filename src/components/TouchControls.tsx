import { useRef, useState } from 'react';
import { HEROES, type HeroId } from '../game/data';
import type { Game, Hud } from '../game/engine';
import { Ability } from './HudView';

export default function TouchControls({ game, hud, heroId }: { game: Game; hud: Hud; heroId: HeroId }) {
  const hero = HEROES.find((h) => h.id === heroId)!;
  const [stick, setStick] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const id = useRef<number | null>(null);
  const origin = useRef({ x: 0, y: 0 });

  const end = () => {
    id.current = null;
    setStick(null);
    game.touch.x = game.touch.y = 0;
  };

  return (
    <div className="pointer-events-none absolute inset-0 touch-none select-none" dir="ltr">
      <div
        className="pointer-events-auto absolute bottom-0 left-0 h-3/5 w-1/2 touch-none"
        onPointerDown={(e) => {
          if (id.current !== null) return;
          id.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          game.touch.active = true;
          origin.current = { x: e.clientX, y: e.clientY };
          setStick({ x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
        }}
        onPointerMove={(e) => {
          if (e.pointerId !== id.current) return;
          let dx = e.clientX - origin.current.x;
          let dy = e.clientY - origin.current.y;
          const l = Math.hypot(dx, dy);
          if (l > 55) { dx *= 55 / l; dy *= 55 / l; }
          game.touch.x = dx / 55;
          game.touch.y = dy / 55;
          setStick({ x: origin.current.x, y: origin.current.y, dx, dy });
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      />
      {stick ? (
        <div className="fixed h-32 w-32 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/30 bg-white/5" style={{ left: stick.x, top: stick.y }}>
          <div className="absolute top-1/2 left-1/2 h-14 w-14 rounded-full bg-white/40" style={{ transform: `translate(calc(-50% + ${stick.dx}px), calc(-50% + ${stick.dy}px))` }} />
        </div>
      ) : (
        <div className="absolute bottom-10 left-10 flex h-28 w-28 items-center justify-center rounded-full border-2 border-dashed border-white/25 text-3xl text-white/40">✥</div>
      )}

      <div className="absolute right-4 bottom-6 h-52 w-52">
        <button
          className="pointer-events-auto absolute right-0 bottom-0 flex h-24 w-24 touch-none items-center justify-center rounded-full bg-red-600/70 text-4xl ring-4 ring-red-300/40 active:scale-95"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); game.touch.active = true; game.touch.attack = true; }}
          onPointerUp={() => (game.touch.attack = false)}
          onPointerCancel={() => (game.touch.attack = false)}
          onLostPointerCapture={() => (game.touch.attack = false)}
        >⚔️</button>
        <div className="absolute right-28 bottom-0">
          <Ability icon="🤸" fill={hud.stamina / 100} ready={hud.stamina >= 28} color="#38bdf8" onClick={() => { game.touch.active = true; game.action('dodge'); }} />
        </div>
        <div className="absolute right-22 bottom-22">
          <Ability icon={hero.skill.icon} fill={1 - hud.skill} ready={hud.skill <= 0} color={hero.color} onClick={() => { game.touch.active = true; game.action('skill'); }} />
        </div>
        <div className="absolute right-0 bottom-28">
          <Ability icon={hero.ult.icon} fill={hud.ultActive ? 1 : hud.rage / 100} ready={hud.rage >= 100} color="#fbbf24" onClick={() => { game.touch.active = true; game.action('ult'); }} />
        </div>
      </div>
    </div>
  );
}
