import { useState } from 'react';
import { HEROES, type HeroId } from '../game/data';

function Bar({ label, v, color }: { label: string; v: number; color: string }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-10 text-slate-300">{label}</span>
      <div className="flex flex-1 gap-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className="h-1.5 flex-1 -skew-x-12 rounded-sm" style={{ background: i <= v ? color : 'rgba(255,255,255,.12)' }} />
        ))}
      </div>
    </div>
  );
}

export default function Menu({ selected, onSelect, onStart, onSettings }: {
  selected: HeroId; onSelect: (h: HeroId) => void; onStart: () => void; onSettings: () => void;
}) {
  const [help, setHelp] = useState(false);
  const hero = HEROES.find((h) => h.id === selected)!;
  let best = 0;
  try { best = Number(localStorage.getItem('shadow-best') || 0); } catch { /* ignore */ }

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 sm:p-5">
      <div className="flex items-start justify-between">
        <div className="pointer-events-auto flex gap-2">
          <button className="btn-ghost" onClick={onSettings}>⚙️</button>
          <button className="btn-ghost" onClick={() => setHelp(true)}>❓</button>
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-20 text-center md:top-4">
          <h1 className="title text-4xl sm:text-6xl lg:text-7xl [@media(max-height:560px)]:text-3xl">أسطورة الظلال</h1>
          <p className="mt-1 text-xs tracking-wide text-indigo-200/80 sm:text-base">انهض يا بطل... فقد نهض الموتى قبلك</p>
        </div>
        <div className="pointer-events-auto rounded-xl bg-black/40 px-3 py-1 text-center text-xs text-amber-200 ring-1 ring-amber-300/20">
          🏆 أفضل نتيجة<div className="text-lg font-black">{best.toLocaleString('en')}</div>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-3">
        <div className="panel pointer-events-auto w-full max-w-xl p-3 text-center sm:p-4">
          <div className="text-xl font-black sm:text-2xl" style={{ color: hero.color }}>{hero.name} — {hero.title}</div>
          <p className="mt-1 text-xs text-slate-300 sm:text-sm [@media(max-height:720px)]:hidden">{hero.desc}</p>
          <div className="mt-2 grid grid-cols-3 gap-3 [@media(max-height:560px)]:hidden">
            <Bar label="القوة" v={hero.stats[0]} color={hero.color} />
            <Bar label="الصحة" v={hero.stats[1]} color={hero.color} />
            <Bar label="السرعة" v={hero.stats[2]} color={hero.color} />
          </div>
          <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-slate-200">
            <span>{hero.skill.icon} <b>{hero.skill.name}</b></span>
            <span>{hero.ult.icon} <b>{hero.ult.name}</b></span>
          </div>
        </div>
        <div className="pointer-events-auto grid w-full max-w-xl grid-cols-4 gap-2">
          {HEROES.map((h) => (
            <button key={h.id} onClick={() => onSelect(h.id)}
              className={`panel flex flex-col items-center py-2 transition hover:-translate-y-1 ${selected === h.id ? 'scale-105' : 'opacity-70'}`}
              style={selected === h.id ? { boxShadow: `0 0 24px ${h.color}88, inset 0 0 0 2px ${h.color}` } : undefined}>
              <span className="text-2xl sm:text-3xl [@media(max-height:560px)]:hidden">{h.icon}</span>
              <span className="text-sm font-bold">{h.name}</span>
            </button>
          ))}
        </div>
        <button className="btn-primary pointer-events-auto w-full max-w-xs text-2xl" onClick={onStart}>⚔️ ابدأ المعركة</button>
      </div>

      {help && (
        <div className="pointer-events-auto absolute inset-0 z-10 flex items-center justify-center bg-black/70 p-4" onClick={() => setHelp(false)}>
          <div className="panel max-h-full w-full max-w-md overflow-auto p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-3 text-2xl font-black text-amber-300">طريقة اللعب</h2>
            <ul className="space-y-2 text-sm">
              <li><kbd>WASD</kbd> أو الأسهم — الحركة</li>
              <li><kbd>الزر الأيسر</kbd> (استمر بالضغط) أو <kbd>J</kbd> — الهجوم والكومبو</li>
              <li><kbd>الزر الأيمن</kbd> أو <kbd>Q</kbd> — المهارة الخاصة</li>
              <li><kbd>E</kbd> — القدرة الخارقة عند امتلائها</li>
              <li><kbd>Space</kbd> أو <kbd>Shift</kbd> — المراوغة (لا تتأذى أثناءها)</li>
              <li><kbd>عجلة الفأرة</kbd> تقريب · <kbd>Esc</kbd> إيقاف مؤقت</li>
              <li>📱 على الهاتف: عصا تحكم وأزرار مع تصويب تلقائي</li>
            </ul>
            <p className="mt-3 text-sm text-slate-300">انجُ من 10 موجات، واهزم «ملك العظام» ثم «سيد الظلام». الدوائر الحمراء تعني الخطر: ابتعد!</p>
            <p className="mt-3 text-[11px] text-slate-500">المجسمات: KayKit · الأصوات: Kenney · الموسيقى: OpenGameArt — جميعها برخصة CC0</p>
            <button className="btn-primary mt-4 w-full" onClick={() => setHelp(false)}>فهمت</button>
          </div>
        </div>
      )}
    </div>
  );
}
