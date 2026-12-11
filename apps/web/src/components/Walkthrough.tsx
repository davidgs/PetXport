import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BRUNO, LEGS, PLACES } from './Demo';

/**
 * A longer animated walk-through, made of scenes. Each scene is a drawing of a screen in the app
 * that fills itself in over a few "beats", the way someone using it would.
 *
 * Like the short demo on the home page, it is drawn rather than recorded: sharp at any size,
 * light and dark, and a few kilobytes. Everything shown is a function of (scene, beat), so
 * pausing and jumping about need nothing special. It only runs while it is on screen.
 */

export interface Scene {
  title: string;
  text: string;
  /** How many beats the scene has. The last one is held a little longer. */
  beats: number;
  view: (beat: number) => ReactNode;
}

export const ease = 'transition-all duration-500 ease-out motion-reduce:transition-none';
const BEAT_MS = 1500;
const HOLD_MS = 3200;

export function Walkthrough({ label, scenes }: { label: string; scenes: Scene[] }) {
  const [step, setStep] = useState(0);
  const [beat, setBeat] = useState(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [inView, setInView] = useState(false);
  const frame = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = frame.current;
    if (!el || typeof IntersectionObserver === 'undefined') return setInView(true);
    const seen = new IntersectionObserver(([e]) => setInView(Boolean(e?.isIntersecting)), { threshold: 0.35 });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const last = scenes[step]!.beats - 1;
  useEffect(() => {
    if (!playing || !inView) return;
    const t = setTimeout(
      () => {
        if (beat < last) return setBeat(beat + 1);
        setStep((step + 1) % scenes.length);
        setBeat(0);
      },
      beat < last ? BEAT_MS : HOLD_MS,
    );
    return () => clearTimeout(t);
  }, [step, beat, last, playing, inView, scenes.length]);

  const go = (s: number) => {
    setStep(s);
    // Paused, a scene is shown finished rather than as an empty form.
    setBeat(playing ? 0 : scenes[s]!.beats - 1);
  };

  return (
    <figure ref={frame} className="overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-slate-200" aria-label={label}>
      <div className="grid bg-slate-50">
        {scenes.map((s, i) => (
          <div
            key={s.title}
            aria-hidden={i !== step}
            className={`min-h-[25rem] min-w-0 [grid-area:1/1] ${ease} ${i === step ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
          >
            {s.view(i === step ? beat : i < step ? s.beats - 1 : 0)}
          </div>
        ))}
      </div>
      <figcaption className="border-t border-slate-200 bg-slate-50 px-4 py-3">
        <p className="min-h-[3.75rem] text-sm text-slate-700 sm:min-h-[2.5rem]" aria-live="polite">
          <span className="font-semibold text-slate-900">
            {step + 1}. {scenes[step]!.title}.
          </span>{' '}
          {scenes[step]!.text}
        </p>
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-brand-700 ring-1 ring-inset ring-slate-300 hover:bg-white"
          >
            {playing ? 'Pause' : 'Play'}
          </button>
          <div className="flex flex-1 gap-1.5">
            {scenes.map((s, i) => (
              <button key={s.title} type="button" onClick={() => go(i)} aria-label={`Step ${i + 1}: ${s.title}`} aria-current={i === step ? 'step' : undefined} className="group flex-1 py-2">
                <span className={`block h-1.5 rounded-full ${ease} ${i === step ? 'bg-brand-600' : i < step ? 'bg-brand-200' : 'bg-slate-200 group-hover:bg-slate-300'}`} />
              </button>
            ))}
          </div>
          <span className="text-[11px] text-slate-400">Example</span>
        </div>
      </figcaption>
    </figure>
  );
}

// ---------- pieces the scenes are drawn with ----------

/** Fades and lifts its contents in when `on`. Takes up its room either way, so nothing jumps. */
export const Show = ({ on, children, className = '' }: { on: boolean; children: ReactNode; className?: string }) => (
  <div aria-hidden={!on} className={`${ease} ${on ? 'opacity-100' : 'translate-y-1 opacity-0'} ${className}`}>
    {children}
  </div>
);

/** Several screens in the same place; the one that is `on` shows. */
export const Panes = ({ children }: { children: ReactNode }) => <div className="grid">{children}</div>;
export const Pane = ({ on, children, className = '' }: { on: boolean; children: ReactNode; className?: string }) => (
  <div aria-hidden={!on} className={`min-w-0 [grid-area:1/1] ${ease} ${on ? 'opacity-100' : 'pointer-events-none opacity-0'} ${className}`}>
    {children}
  </div>
);

/** The app's top bar, with the page being looked at. */
export function AppScreen({ tabs, tab, who, children }: { tabs: string[]; tab: string; who: { name: string; photo: string }; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 bg-brand-800 px-3 py-2 text-white">
        <img src="/icon.svg" alt="" className="h-5 w-5 rounded ring-1 ring-white/30" />
        <span className="mr-1 text-xs font-semibold">Demo Rescue</span>
        <div className="flex min-w-0 flex-1 gap-0.5 overflow-hidden">
          {tabs.map((t) => (
            <span key={t} className={`whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium ${t === tab ? 'bg-white/20' : 'text-white/75'}`}>
              {t}
            </span>
          ))}
        </div>
        <img src={who.photo} alt={who.name} className="h-5 w-5 rounded-full object-cover ring-1 ring-white/60" />
      </div>
      <div className="flex-1 p-3 sm:p-4">{children}</div>
    </div>
  );
}

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <div className={`rounded-xl bg-white p-3 ring-1 ring-slate-200 ${className}`}>{children}</div>
);

export const Heading = ({ children }: { children: ReactNode }) => <p className="text-sm font-semibold text-slate-900">{children}</p>;

/** A form field that is empty until `on`. */
export function Field({ label, value, on = true, className = '' }: { label: string; value: ReactNode; on?: boolean; className?: string }) {
  return (
    <div className={className}>
      <p className="text-[11px] text-slate-500">{label}</p>
      <div className={`min-h-[1.75rem] rounded-md bg-white px-2 py-1 text-xs text-slate-800 ring-1 ring-inset ${ease} ${on ? 'ring-slate-300' : 'ring-slate-200'}`}>
        <span className={`${ease} ${on ? 'opacity-100' : 'opacity-0'}`}>{value}</span>
      </div>
    </div>
  );
}

/** A button; `pressed` is the moment it is clicked. */
export const Btn = ({ children, pressed = false, quiet = false, className = '' }: { children: ReactNode; pressed?: boolean; quiet?: boolean; className?: string }) => (
  <span
    className={`inline-block w-fit rounded-md px-2.5 py-1.5 text-xs font-medium ${ease} ${quiet ? 'bg-white text-slate-700 ring-1 ring-inset ring-slate-300' : 'bg-brand-700 text-white'} ${
      pressed ? 'scale-95 ring-4 ring-brand-200' : ''
    } ${className}`}
  >
    {children}
  </span>
);

const tones = {
  slate: 'bg-slate-100 text-slate-600',
  amber: 'bg-amber-100 text-amber-800',
  green: 'bg-emerald-100 text-emerald-800',
  brand: 'bg-brand-100 text-brand-900',
} as const;
export const Tag = ({ tone = 'slate', children }: { tone?: keyof typeof tones; children: ReactNode }) => (
  <span className={`inline-block shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${ease} ${tones[tone]}`}>{children}</span>
);

export const Face = ({ src, className = 'h-6 w-6' }: { src: string; className?: string }) => (
  <img src={src} alt="" loading="lazy" className={`${className} shrink-0 rounded-full bg-slate-200 object-cover ring-1 ring-white`} />
);

/** An email, as it looks in an inbox. */
export function Mail({ from, subject, children }: { from: string; subject: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-md rounded-xl bg-white ring-1 ring-slate-200">
      <div className="border-b border-slate-200 px-3 py-2">
        <p className="text-[11px] text-slate-500">From {from}</p>
        <p className="text-sm font-semibold text-slate-900">{subject}</p>
      </div>
      <div className="space-y-2 px-3 py-3 text-xs leading-relaxed text-slate-700">{children}</div>
    </div>
  );
}

/** A notification, as it arrives on a phone. */
export const Notice = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="flex items-start gap-2 rounded-xl bg-white px-3 py-2 shadow-md ring-1 ring-slate-200">
    <img src="/icon.svg" alt="" className="mt-0.5 h-5 w-5 rounded" />
    <div className="min-w-0">
      <p className="text-xs font-semibold text-slate-900">{title}</p>
      {children && <p className="text-[11px] text-slate-600">{children}</p>}
    </div>
  </div>
);

/**
 * The example route. `legs` is how much of it has been worked out; `mine` picks out one leg;
 * `done` is how many legs are finished; `pet` puts Bruno at a stop.
 */
export function MiniMap({ route = true, legs = true, mine, done = 0, pet, id }: { route?: boolean; legs?: boolean; mine?: number; done?: number; pet?: number; id: string }) {
  const at = pet == null ? null : PLACES[pet]!;
  return (
    <svg viewBox="0 0 400 290" className="block h-auto w-full rounded-xl ring-1 ring-slate-200" role="img" aria-label="Map of the route">
      <defs>
        <clipPath id={id}>
          <circle r="13" />
        </clipPath>
      </defs>
      <rect width="400" height="290" className="fill-slate-100" />
      <path d="M-10 70 C 60 90, 90 40, 170 60 S 300 150, 410 120" className="fill-none stroke-sky-100" strokeWidth="10" strokeLinecap="round" />
      <g className="fill-none stroke-slate-200" strokeWidth="3" strokeLinecap="round">
        <path d="M0 200 C 80 180, 150 250, 250 230 S 360 200, 400 220" />
        <path d="M120 0 C 110 80, 180 120, 170 290" />
        <path d="M300 0 C 320 90, 250 170, 330 290" />
        <path d="M0 110 C 90 130, 200 90, 400 20" />
      </g>
      {LEGS.map((_, i) => {
        const a = PLACES[i]!;
        const b = PLACES[i + 1]!;
        return (
          <g key={i}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="white" strokeWidth="9" strokeLinecap="round" opacity={route ? 0.9 : 0} className={ease} />
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              pathLength={1}
              strokeDasharray={1}
              strokeDashoffset={route ? 0 : 1}
              strokeWidth={mine === i ? 7 : 5}
              strokeLinecap="round"
              style={{ transitionDelay: route ? `${i * 250}ms` : '0ms' }}
              className={`${ease} ${i < done ? 'stroke-emerald-600' : mine === i ? 'stroke-brand-600' : mine == null ? 'stroke-brand-600' : 'stroke-slate-400'}`}
            />
          </g>
        );
      })}
      {PLACES.map((p, i) => {
        const end = i === 0 || i === PLACES.length - 1;
        const show = end ? route : route && legs;
        const left = i >= 3;
        return (
          <g key={p.name} opacity={show ? 1 : 0} style={{ transitionDelay: show && !end ? `${i * 200}ms` : '0ms' }} className={ease}>
            <circle cx={p.x} cy={p.y} r="10" stroke="white" strokeWidth="2.5" className={i === 0 ? 'fill-emerald-600' : end ? 'fill-rose-600' : 'fill-slate-700'} />
            <text x={p.x} y={p.y + 3.5} textAnchor="middle" fontSize="10" fontWeight="700" className={end ? '' : 'fill-slate-50'} fill={end ? 'white' : undefined}>
              {i === 0 ? 'A' : end ? 'B' : i}
            </text>
            <text
              x={left ? p.x - 15 : p.x + 14}
              y={left ? p.y - 8 : p.y + 18}
              textAnchor={left ? 'end' : 'start'}
              fontSize="11"
              fontWeight="600"
              className="fill-slate-800"
              style={{ paintOrder: 'stroke' }}
              stroke="var(--color-slate-100)"
              strokeWidth="3"
            >
              {p.name}
            </text>
          </g>
        );
      })}
      {at && (
        <g style={{ transform: `translate(${at.x}px, ${at.y - 26}px)`, transitionDuration: '1400ms' }} className="transition-all ease-in-out motion-reduce:transition-none">
          <circle r="15" className="fill-none stroke-amber-500 motion-reduce:hidden" strokeWidth="2">
            <animate attributeName="r" values="15;23" dur="1.6s" repeatCount="indefinite" />
            <animate attributeName="opacity" values="0.8;0" dur="1.6s" repeatCount="indefinite" />
          </circle>
          <circle r="15" className="fill-amber-400" />
          <image href={BRUNO} x="-13" y="-13" width="26" height="26" clipPath={`url(#${id})`} preserveAspectRatio="xMidYMid slice" />
        </g>
      )}
    </svg>
  );
}
