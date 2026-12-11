import { ANIMAL_SIZE_LABELS, formatMiles, type PublicTransport } from '@petxport/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { AnimalPicture } from '../components/AnimalPicture';
import { ThemeToggle } from '../components/ThemeToggle';
import { Badge, Button, Card, Checkbox, ErrorNote, Field, Input, Notice, Spinner, Textarea } from '../components/ui';
import { ApiError, api, errorMessage } from '../lib/api';
import { LegalLinks } from './Legal';

const hours = (s: number) => {
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim();
};

/**
 * A transport's public "drivers needed" page: what a rescue posts on Facebook. Anyone with the
 * link can read it and offer to help; only the rescue's coordinators see who offered.
 */
export function Share() {
  const { slug = '', token = '' } = useParams();
  const base = `/public/s/${slug}/${token}`;
  const { data: t, isLoading, error } = useQuery({ queryKey: ['share', slug, token], queryFn: () => api<PublicTransport>(base), retry: false });

  // Times are shown in the rescue's own time zone, whoever is reading.
  const zone = t?.timezone;
  const day = (iso: string) => new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: zone }).format(new Date(iso));
  const time = (iso: string) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: zone, timeZoneName: 'short' }).format(new Date(iso));

  const [chosen, setChosen] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState('');

  const names = t?.animals.map((a) => a.name) ?? [];
  const who = names.length === 0 ? 'A pet' : names.length <= 2 ? names.join(' and ') : `${names[0]} and ${names.length - 1} friends`;
  useEffect(() => {
    if (t) document.title = t.state === 'open' ? `${who} ${names.length > 1 ? 'need' : 'needs'} a ride · PetXport` : `${t.title} · PetXport`;
  }, [t, who, names.length]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError('');
    try {
      await api(`${base}/offers`, { body: { name, email, phone, message, legIds: chosen, website } });
      setSent(true);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const shell = (children: React.ReactNode) => (
    <div className="min-h-full bg-slate-50">
      <header className="bg-brand-800 text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <Link to="/" className="flex items-center gap-2" aria-label="PetXport home page">
            <img src="/icon.svg" alt="" className="h-8 w-8 rounded-lg ring-1 ring-white/30" />
            <span className="font-semibold">PetXport</span>
          </Link>
          <ThemeToggle className="ml-auto text-white/90 hover:bg-white/10" />
        </div>
      </header>
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
        {children}
        <LegalLinks className="pt-4 text-center" />
      </main>
    </div>
  );

  if (isLoading) return shell(<Spinner />);
  if (!t) {
    const gone = error instanceof ApiError && error.status === 404;
    return shell(
      <Card className="text-center">
        <h1 className="text-lg font-semibold">This link is no longer active</h1>
        <p className="mt-2 text-sm text-slate-600">{gone ? 'The rescue has stopped sharing this transport. Thank you for wanting to help.' : errorMessage(error)}</p>
      </Card>,
    );
  }

  const open = t.legs.filter((l) => l.open);
  return shell(
    <>
      <div>
        <p className="text-sm font-medium text-brand-700">{t.orgName}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
          {t.state === 'open' ? `${who} ${names.length > 1 ? 'need' : 'needs'} a ride` : t.title}
        </h1>
        <p className="mt-1 text-slate-600">
          {t.origin} <span className="text-slate-400">→</span> {t.destination} · {day(t.departAt)}
        </p>
      </div>

      {t.state === 'filled' && <Notice>Every leg of this transport now has a driver. Thank you to everyone who offered.</Notice>}
      {t.state === 'closed' && <Notice>This transport is no longer looking for drivers. Thank you for wanting to help.</Notice>}

      {t.animals.length > 0 && (
        <Card>
          <h2 className="mb-3 font-semibold">Who is travelling</h2>
          <ul className="space-y-3">
            {t.animals.map((a, i) => (
              <li key={i} className="flex items-center gap-3">
                <AnimalPicture name={a.name} photo={a.photo} size="lg" />
                <div>
                  <p className="font-medium">{a.name}</p>
                  <p className="text-sm text-slate-500">{[a.species, a.breed, ANIMAL_SIZE_LABELS[a.size]].filter(Boolean).join(' · ')}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {t.legs.length > 0 && (
        <Card>
          <h2 className="font-semibold">The trip, leg by leg</h2>
          <p className="mb-3 mt-1 text-sm text-slate-600">
            The trip is a relay. Each volunteer drives one leg and hands over to the next driver at an agreed meeting place.
          </p>
          <ul className="space-y-2">
            {t.legs.map((l) => (
              <li key={l.id} className={`rounded-lg px-3 py-2 ring-1 ${l.open ? 'bg-amber-50 ring-amber-200' : 'ring-slate-200'}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-sm font-medium text-slate-900">
                    Leg {l.seq}: {l.from} <span className="text-slate-400">→</span> {l.to}
                  </p>
                  {l.open ? <Badge tone="amber">Driver needed</Badge> : <Badge tone="green">Covered</Badge>}
                </div>
                <p className="mt-0.5 text-sm text-slate-600">
                  {time(l.departAt)} to {time(l.arriveAt)} · {formatMiles(l.distanceM)} · about {hours(l.durationS)}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {t.state === 'open' &&
        (sent ? (
          <Card>
            <h2 className="font-semibold">Thank you!</h2>
            <p className="mt-2 text-sm text-slate-700">
              Your offer has gone to the coordinator at {t.orgName}. If they can use your help they will email you an invitation to join their team on
              PetXport, where you will see the exact meeting places and times.
            </p>
          </Card>
        ) : (
          <Card>
            <form onSubmit={submit} className="space-y-4">
              <div>
                <h2 className="font-semibold">Can you help?</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Tell {t.orgName} which {open.length === 1 ? 'leg' : 'legs'} you could drive. A coordinator will get in touch; nothing is confirmed until they do.
                </p>
              </div>
              {open.length > 0 && (
                <div className="space-y-1.5">
                  {open.map((l) => (
                    <Checkbox
                      key={l.id}
                      label={`Leg ${l.seq}: ${l.from} → ${l.to}, leaving ${time(l.departAt)}`}
                      checked={chosen.includes(l.id)}
                      onChange={(on) => setChosen((list) => (on ? [...list, l.id] : list.filter((x) => x !== l.id)))}
                    />
                  ))}
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Your name">
                  <Input name="name" autoComplete="name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
                </Field>
                <Field label="Email">
                  <Input name="email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
                </Field>
                <Field label="Phone (optional)">
                  <Input name="tel" type="tel" autoComplete="tel" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} />
                </Field>
              </div>
              <Field label="Anything the coordinator should know (optional)">
                <Textarea maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Your car, how many crates fit, any limits on timing." />
              </Field>
              {/* Not for people: hidden from view and from screen readers. Scripts that fill in every field give themselves away. */}
              <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <label>
                  Website
                  <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                </label>
              </div>
              <ErrorNote error={formError} />
              <Button type="submit" disabled={busy}>
                {busy ? 'Sending…' : 'Offer to help'}
              </Button>
              <p className="text-xs text-slate-500">
                Your name, email, phone and message are sent to the coordinators of {t.orgName} and to nobody else. See the{' '}
                <Link to="/privacy" className="text-brand-700 hover:underline">
                  Privacy Policy
                </Link>
                .
              </p>
            </form>
          </Card>
        ))}
    </>,
  );
}
