import { useEffect, useState } from 'react';

/**
 * An animated walk-through of one transport, from listing the animal to the record kept
 * afterwards. Drawn rather than recorded so it stays sharp at any size, follows light and dark
 * mode, and weighs almost nothing.
 *
 * Everything on screen is a function of two numbers: `step` (which scene) and, on the day,
 * `pos` (how far the pet has travelled). CSS transitions do the motion, so pausing, jumping to
 * a step and reduced-motion all fall out of the same state.
 *
 * The trip is an illustration: the towns are real and roughly 100 miles apart. The pictures in
 * /public/demo were supplied for this demo; the transport itself never ran.
 */

export const PLACES = [
  { name: 'Charlotte, NC', x: 62, y: 246 },
  { name: 'Greensboro, NC', x: 138, y: 192 },
  { name: 'South Hill, VA', x: 222, y: 152 },
  { name: 'Richmond, VA', x: 288, y: 98 },
  { name: 'Washington, DC', x: 338, y: 44 },
] as const;

export const LEGS = [
  { driver: 'David', photo: '/demo/david.webp', leaves: '8:00 am' },
  { driver: 'Jane', photo: '/demo/jane.webp', leaves: '9:50 am' },
  { driver: 'John', photo: '/demo/john.webp', leaves: '11:40 am' },
  { driver: 'Jill', photo: '/demo/jill.webp', leaves: '1:30 pm' },
] as const;

export const BRUNO = '/demo/bruno.webp';
export const BRUNO_PHOTO = '/demo/bruno-photo.webp';

const STEPS = [
  { title: 'Start with the animal', text: 'Add Bruno to your list, with his picture and notes, as soon as you know he needs a ride.', ms: 3800 },
  { title: 'Start and finish', text: 'Say where he is picked up, where he is going and when he leaves. PetXport works out the driving route.', ms: 4200 },
  { title: 'Split into legs', text: 'The route is cut into legs of about 100 miles, each ending at a place where two drivers can meet.', ms: 4200 },
  { title: 'Ask for volunteers', text: 'Drivers near each leg get a notice and offer to take it. You confirm who drives, and everyone can see who to look for.', ms: 5400 },
  { title: 'On the day', text: 'Drivers share where they are, add a photo at each hand-off, and keep in touch in one chat.', ms: 8200 },
  { title: 'Afterwards', text: 'The transport is kept with its photos, Bruno is counted among the animals you have moved, and every driver has the leg in their history.', ms: 6000 },
] as const;

const LAST = STEPS.length - 1;
const ease = 'transition-all duration-700 ease-out motion-reduce:transition-none';

const Face = ({ src, name, className = 'h-5 w-5' }: { src: string; name: string; className?: string }) => (
  <img src={src} alt={name} loading="lazy" className={`${className} shrink-0 rounded-full bg-slate-200 object-cover ring-1 ring-white`} />
);

export function Demo() {
  const [step, setStep] = useState(0);
  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // Move to the next scene, and start over after the last one.
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => setStep((s) => (s + 1) % STEPS.length), STEPS[step]!.ms);
    return () => clearTimeout(t);
  }, [step, playing]);

  // On the day the pet travels one leg at a time; afterwards he has arrived.
  useEffect(() => {
    if (step < 4) return setPos(0);
    if (step > 4) return setPos(LEGS.length);
    if (!playing || pos >= LEGS.length) return;
    const t = setTimeout(() => setPos((p) => p + 1), pos === 0 ? 900 : 1500);
    return () => clearTimeout(t);
  }, [step, pos, playing]);

  const go = (s: number) => {
    setStep(s);
    setPos(s > 4 ? LEGS.length : 0);
  };
  const pet = PLACES[Math.min(pos, PLACES.length - 1)]!;
  const arrived = pos >= LEGS.length;
  const status = step === 0 ? 'Waiting' : step < 3 ? 'Draft' : step === 3 ? 'Drivers needed' : step === LAST ? 'Completed' : arrived ? 'Done' : 'On the road';
  const hasRoute = step >= 1;
  const hasLegs = step >= 2;
  const hasDrivers = step >= 3;
  const underWay = step >= 4;

  return (
    <figure className="overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-slate-200" aria-label="Animated example of planning a transport">
      {/* Title bar, as on a transport's page in the app */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <img src={BRUNO} alt="Bruno, a Rottweiler" className="h-10 w-10 shrink-0 rounded-xl bg-slate-200 object-cover ring-1 ring-slate-200" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{step === 0 ? 'Bruno needs a ride' : 'Bruno to his new home'}</p>
            <p className="truncate text-xs text-slate-500">{step === 0 ? 'Rottweiler · large · on your list of animals' : 'Charlotte, NC → Washington, DC · Saturday'}</p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${ease} ${
            step < 3 ? 'bg-slate-100 text-slate-600' : step === 3 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
          }`}
        >
          {status}
        </span>
      </div>

      <div className="grid sm:grid-cols-5">
        {/* The map */}
        <div className="sm:col-span-3">
          <svg viewBox="0 0 400 290" className="block h-auto w-full" role="img" aria-label="Map of the route with its hand-off places">
            <defs>
              <clipPath id="demo-face">
                <circle r="7" />
              </clipPath>
              <clipPath id="demo-pet">
                <circle r="13" />
              </clipPath>
            </defs>
            <rect width="400" height="290" className="fill-slate-100" />
            {/* Countryside: a river and a few other roads, so it reads as a map */}
            <path d="M-10 70 C 60 90, 90 40, 170 60 S 300 150, 410 120" className="fill-none stroke-sky-100" strokeWidth="10" strokeLinecap="round" />
            <g className="fill-none stroke-slate-200" strokeWidth="3" strokeLinecap="round">
              <path d="M0 200 C 80 180, 150 250, 250 230 S 360 200, 400 220" />
              <path d="M120 0 C 110 80, 180 120, 170 290" />
              <path d="M300 0 C 320 90, 250 170, 330 290" />
              <path d="M0 110 C 90 130, 200 90, 400 20" />
            </g>

            {/* The route, one piece per leg */}
            {LEGS.map((_, i) => {
              const a = PLACES[i]!;
              const b = PLACES[i + 1]!;
              const done = underWay && pos > i;
              return (
                <g key={i}>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="white" strokeWidth="9" strokeLinecap="round" opacity={hasRoute ? 0.9 : 0} className={ease} />
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    pathLength={1}
                    strokeDasharray={1}
                    strokeDashoffset={hasRoute ? 0 : 1}
                    strokeWidth="5"
                    strokeLinecap="round"
                    style={{ transitionDelay: step === 1 ? `${900 + i * 450}ms` : '0ms' }}
                    className={`${ease} ${done ? 'stroke-emerald-600' : hasDrivers ? 'stroke-brand-600' : 'stroke-slate-500'}`}
                  />
                </g>
              );
            })}

            {/* Who is driving each leg, with the face to look for */}
            {LEGS.map((leg, i) => {
              const a = PLACES[i]!;
              const b = PLACES[i + 1]!;
              // Name tags sit on the opposite side of the road from the town names.
              const width = leg.driver.length * 6.4 + 30;
              const at = i < 2 ? { x: (a.x + b.x) / 2 - width - 8, y: (a.y + b.y) / 2 - 16 } : { x: (a.x + b.x) / 2 + 18, y: (a.y + b.y) / 2 + 16 };
              return (
                <g
                  key={leg.driver}
                  transform={`translate(${at.x} ${at.y})`}
                  opacity={hasDrivers ? 1 : 0}
                  style={{ transitionDelay: step === 3 ? `${700 + i * 800}ms` : '0ms' }}
                  className={ease}
                >
                  <rect x="-4" y="-11" width={width} height="20" rx="10" className="fill-brand-700" />
                  <g transform="translate(7 -1)">
                    <circle r="8" fill="white" />
                    <image href={leg.photo} x="-7" y="-7" width="14" height="14" clipPath="url(#demo-face)" preserveAspectRatio="xMidYMid slice" />
                  </g>
                  <text x="20" y="3" fontSize="10" fontWeight="600" fill="white">
                    {leg.driver}
                  </text>
                </g>
              );
            })}

            {/* Start, hand-offs and finish */}
            {PLACES.map((p, i) => {
              const end = i === 0 || i === PLACES.length - 1;
              const show = end ? hasRoute : hasLegs;
              const left = i >= 3;
              const delay = step === 2 && !end ? `${i * 350}ms` : step === 1 && end ? `${i === 0 ? 300 : 600}ms` : '0ms';
              return (
                <g key={p.name} opacity={show ? 1 : 0} style={{ transitionDelay: delay }} className={ease}>
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={show ? 10 : 2}
                    stroke="white"
                    strokeWidth="2.5"
                    style={{ transitionDelay: delay }}
                    className={`${ease} ${i === 0 ? 'fill-emerald-600' : i === PLACES.length - 1 ? 'fill-rose-600' : 'fill-slate-700'}`}
                  />
                  <text x={p.x} y={p.y + 3.5} textAnchor="middle" fontSize="10" fontWeight="700" className={end ? '' : 'fill-slate-50'} fill={end ? 'white' : undefined}>
                    {i === 0 ? 'A' : i === PLACES.length - 1 ? 'B' : i}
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

            {/* Bruno, travelling. The ring pulses while a driver is sharing where they are. */}
            <g
              style={{ transform: `translate(${pet.x}px, ${pet.y - 26}px)`, transitionDuration: '1400ms' }}
              opacity={underWay ? 1 : 0}
              className="transition-all ease-in-out motion-reduce:transition-none"
            >
              {step === 4 && !arrived && (
                <circle r="15" className="fill-none stroke-amber-500 motion-reduce:hidden" strokeWidth="2">
                  <animate attributeName="r" values="15;23" dur="1.6s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.8;0" dur="1.6s" repeatCount="indefinite" />
                </circle>
              )}
              <circle r="15" className="fill-amber-400" />
              <image href={BRUNO} x="-13" y="-13" width="26" height="26" clipPath="url(#demo-pet)" preserveAspectRatio="xMidYMid slice" />
            </g>

            {/* Before any of it: just the animal, waiting */}
            <g opacity={step === 0 ? 1 : 0} className={ease} aria-hidden={step !== 0}>
              <text x="200" y="150" textAnchor="middle" fontSize="12" fontWeight="600" className="fill-slate-500">
                No transport planned yet
              </text>
            </g>
          </svg>
        </div>

        {/* The side panel: the animal, then the form, then the legs, then the record */}
        <div className="relative flex min-h-[17rem] flex-col gap-2 border-t border-slate-200 p-3 sm:col-span-2 sm:border-l sm:border-t-0">
          {/* The animal on the rescue's list */}
          <div className={`absolute inset-0 space-y-2 p-3 ${ease} ${step === 0 ? 'opacity-100' : 'pointer-events-none opacity-0'}`} aria-hidden={step !== 0}>
            <p className="text-xs font-semibold text-slate-800">Animals · waiting for a transport</p>
            <div className="rounded-lg p-2.5 ring-1 ring-slate-200">
              <div className="flex items-center gap-3">
                <img src={BRUNO} alt="" className="h-16 w-16 shrink-0 rounded-xl bg-slate-200 object-cover ring-1 ring-slate-200" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">Bruno</p>
                  <p className="text-xs text-slate-500">Dog · Rottweiler · Large (50–90 lb)</p>
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-700">Gentle giant. Loves his pink toy; bring it along.</p>
              <p className="mt-1 text-[11px] text-slate-500">Listed today · no transport yet</p>
              <p className="mt-2 w-fit rounded-md bg-brand-700 px-2.5 py-1.5 text-xs font-medium text-white">Plan a transport</p>
            </div>
          </div>

          {/* The few things a coordinator types in */}
          <div className={`absolute inset-0 space-y-2 p-3 ${ease} ${step === 1 ? 'opacity-100' : 'pointer-events-none opacity-0'}`} aria-hidden={step !== 1}>
            <p className="text-xs font-semibold text-slate-800">New transport</p>
            {[
              ['Pickup place', 'Charlotte, NC'],
              ['Destination', 'Washington, DC'],
              ['Leaves the pickup place at', 'Saturday, 8:00 am'],
            ].map(([label, value]) => (
              <div key={label}>
                <p className="text-[11px] text-slate-500">{label}</p>
                <p className="rounded-md px-2 py-1 text-xs text-slate-800 ring-1 ring-inset ring-slate-300">{value}</p>
              </div>
            ))}
            <div>
              <p className="text-[11px] text-slate-500">Who is travelling</p>
              <p className="flex items-center gap-2 rounded-md px-2 py-1 text-xs text-slate-800 ring-1 ring-inset ring-slate-300">
                <span className="text-brand-700">☑</span>
                <img src={BRUNO} alt="" className="h-5 w-5 rounded bg-slate-200 object-cover" />
                Bruno · Rottweiler · large
              </p>
            </div>
            <p className="rounded-md bg-brand-700 px-2 py-1.5 text-center text-xs font-medium text-white">Finding the route…</p>
          </div>

          {/* The legs, as the coordinator sees them */}
          <ul className={`space-y-1.5 ${ease} ${step === LAST ? 'opacity-0' : 'opacity-100'}`} aria-hidden={!hasLegs || step === LAST}>
            {LEGS.map((leg, i) => {
              const done = underWay && pos > i;
              const now = step === 4 && pos === i;
              return (
                <li
                  key={leg.driver}
                  style={{ transitionDelay: step === 2 ? `${300 + i * 350}ms` : '0ms' }}
                  className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 ring-1 ${ease} ${hasLegs ? 'opacity-100' : 'translate-y-1 opacity-0'} ${
                    now ? 'bg-brand-50 ring-brand-200' : 'ring-slate-200'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-800">
                      Leg {i + 1} · {PLACES[i]!.name.split(',')[0]} → {PLACES[i + 1]!.name.split(',')[0]}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      about 100 mi · leaves {leg.leaves}
                      {now && <span className="font-medium text-amber-700"> · sharing location</span>}
                    </p>
                  </div>
                  <span
                    style={{ transitionDelay: step === 3 ? `${700 + i * 800}ms` : '0ms' }}
                    className={`flex shrink-0 items-center gap-1 rounded-full py-0.5 pl-0.5 pr-2 text-[11px] font-medium ${ease} ${
                      done ? 'bg-emerald-100 text-emerald-800' : hasDrivers ? 'bg-brand-100 text-brand-900' : 'bg-amber-100 pl-2 text-amber-800'
                    }`}
                  >
                    {hasDrivers && <Face src={leg.photo} name="" />}
                    {done ? '✓ Done' : hasDrivers ? leg.driver : 'Open'}
                  </span>
                </li>
              );
            })}
          </ul>

          {/* A hand-off photo, and the group chat */}
          <div className={`mt-auto space-y-1.5 pt-1 ${ease} ${step === 4 ? 'opacity-100' : 'opacity-0'}`} aria-hidden={step !== 4}>
            <div className={`flex w-fit max-w-full items-center gap-2 rounded-xl bg-amber-50 py-1 pl-1 pr-3 ring-1 ring-amber-200 ${ease} ${pos >= 1 ? 'opacity-100' : 'translate-y-1 opacity-0'}`}>
              <img src={BRUNO_PHOTO} alt="" className="h-9 w-12 rounded-lg bg-slate-200 object-cover" />
              <p className="text-xs text-amber-800">
                <span className="font-semibold">David</span> added a hand-off photo
              </p>
            </div>
            <p className={`ml-auto flex w-fit max-w-[92%] items-center gap-1.5 rounded-2xl rounded-br-sm bg-brand-700 py-1.5 pl-1.5 pr-3 text-xs text-white ${ease} ${pos >= 2 ? 'opacity-100' : 'translate-y-1 opacity-0'}`}>
              <Face src={LEGS[1].photo} name="" />
              <span>
                <span className="font-semibold">Jane:</span> Got him! Heading north.
              </span>
            </p>
          </div>

          {/* What is kept once it is over */}
          <div className={`absolute inset-0 space-y-2 p-3 ${ease} ${step === LAST ? 'opacity-100' : 'pointer-events-none opacity-0'}`} aria-hidden={step !== LAST}>
            <p className="text-xs font-semibold text-slate-800">Kept on record</p>
            <div className="flex items-center gap-2.5 rounded-lg p-2 ring-1 ring-slate-200">
              <img src={BRUNO} alt="" className="h-10 w-10 shrink-0 rounded-lg bg-slate-200 object-cover" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900">Bruno · moved Saturday</p>
                <p className="truncate text-[11px] text-slate-500">Charlotte → Washington · on your list for good</p>
              </div>
            </div>
            <div className="rounded-lg p-2 ring-1 ring-slate-200">
              <p className="text-[11px] text-slate-500">Hand-off photos</p>
              <div className="mt-1 flex gap-1.5">
                {[0, 1, 2, 3].map((i) => (
                  <img
                    key={i}
                    src={BRUNO_PHOTO}
                    alt=""
                    style={{ objectPosition: `${20 + i * 20}% ${30 + (i % 2) * 30}%`, transitionDelay: step === LAST ? `${300 + i * 200}ms` : '0ms' }}
                    className={`h-9 w-9 rounded-md bg-slate-200 object-cover ${ease} ${step === LAST ? 'opacity-100' : 'scale-75 opacity-0'}`}
                  />
                ))}
              </div>
            </div>
            <div className="rounded-lg p-2 ring-1 ring-slate-200">
              <p className="text-[11px] text-slate-500">Driving history</p>
              <ul className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1">
                {LEGS.map((leg) => (
                  <li key={leg.driver} className="flex items-center gap-1.5 text-[11px] text-slate-700">
                    <Face src={leg.photo} name="" />
                    <span className="truncate">
                      <span className="font-semibold text-slate-900">{leg.driver}</span> · 1 leg
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <p className="w-fit rounded-md bg-brand-700 px-2.5 py-1.5 text-xs font-medium text-white">Plan another like this</p>
          </div>
        </div>
      </div>

      {/* What is happening, and controls */}
      <figcaption className="border-t border-slate-200 bg-slate-50 px-4 py-3">
        <p className="min-h-[3.75rem] text-sm text-slate-700 sm:min-h-[2.5rem]" aria-live="polite">
          <span className="font-semibold text-slate-900">
            {step + 1}. {STEPS[step]!.title}.
          </span>{' '}
          {STEPS[step]!.text}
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
            {STEPS.map((s, i) => (
              <button
                key={s.title}
                type="button"
                onClick={() => go(i)}
                aria-label={`Step ${i + 1}: ${s.title}`}
                aria-current={i === step ? 'step' : undefined}
                className="group flex-1 py-2"
              >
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
