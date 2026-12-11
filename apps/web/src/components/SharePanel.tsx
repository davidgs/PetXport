import { formatMiles, type PublicTransport, type ShareResponse, type ShareSettings } from '@petxport/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '../lib/api';
import { relativeTime } from '../lib/format';
import { Badge, Button, Card, ErrorNote, Field, Input, Modal } from './ui';

/**
 * What to say in the post. A social network's own preview of the link has room for a title, a
 * line or two and a picture, so the legs go in the words of the post itself.
 */
export function postText(t: PublicTransport, url: string): string {
  const names = t.animals.map((a) => a.name);
  const who = names.length === 0 ? 'A pet' : names.length <= 2 ? names.join(' and ') : `${names[0]} and ${names.length - 1} friends`;
  const day = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: t.timezone }).format(new Date(t.departAt));
  const time = (iso: string, zone = false) =>
    new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: t.timezone, ...(zone ? { timeZoneName: 'short' } : {}) }).format(new Date(iso));
  const mins = (s: number) => {
    const m = Math.round(s / 60);
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
  };
  const open = t.legs.filter((l) => l.open).length;
  return [
    `${who} ${names.length > 1 ? 'need' : 'needs'} a ride: ${t.origin} to ${t.destination}, ${day}.`,
    `${t.orgName} is looking for ${open === 1 ? 'a volunteer driver for 1 leg' : `volunteer drivers for ${open} legs`}. The trip is a relay: each volunteer drives one leg and hands over to the next driver.`,
    '',
    ...t.legs.map((l) => `Leg ${l.seq}: ${l.from} → ${l.to}\n${time(l.departAt)} to ${time(l.arriveAt, true)} · ${formatMiles(l.distanceM)} · about ${mins(l.durationS)} · ${l.open ? 'DRIVER NEEDED' : 'covered'}`),
    '',
    `Can you help? Offer here: ${url}`,
  ].join('\n');
}

const STATE_NOTE = {
  open: 'The page is asking for drivers.',
  filled: 'Every leg has a driver, so the page says so and takes no more offers. It asks again if a leg opens up.',
  closed: 'The transport is over, so the page says it is no longer looking for drivers.',
} as const;

/**
 * Coordinators' controls for a transport's public "drivers needed" page: switch it on or off,
 * copy or post the link, and decide about the people who answer it.
 */
export function SharePanel({ url, live, readOnly, onChanged }: { url: string; live: boolean; readOnly: boolean; onChanged: () => Promise<unknown> }) {
  const qc = useQueryClient();
  const key = ['share-settings', url];
  const { data: s } = useQuery({ queryKey: key, queryFn: () => api<ShareSettings>(url), refetchInterval: 60_000 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [textCopied, setTextCopied] = useState(false);
  const [posting, setPosting] = useState(false);
  // What the public sees, to write the post from. Its address is the link's, under /api/public.
  const publicPath = s?.enabled && s.url ? `/public${new URL(s.url).pathname}` : null;
  const shown = useQuery({ queryKey: ['share-public', publicPath], queryFn: () => api<PublicTransport>(publicPath!), enabled: Boolean(publicPath), refetchInterval: 60_000 });
  const text = shown.data && s?.url && shown.data.state === 'open' ? postText(shown.data, s.url) : null;
  const copyText = async () => {
    if (!text) return;
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setTextCopied(true);
    setTimeout(() => setTextCopied(false), 6000);
  };
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [said, setSaid] = useState('');

  useEffect(() => {
    setOrigin(s?.origin ?? '');
    setDestination(s?.destination ?? '');
  }, [s?.origin, s?.destination]);

  if (!s) return null;
  // Nothing to offer once a transport is over, unless there are answers still to look at.
  if (!live && !s.enabled && s.responses.length === 0) return null;

  const run = async (fn: () => Promise<unknown>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError('');
    setSaid('');
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: key });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const save = (enabled: boolean, names = false) =>
    run(() => api(url, { method: 'PUT', body: { enabled, ...(names && origin.trim() && destination.trim() ? { origin, destination } : {}) } }));

  const invite = (r: ShareResponse) =>
    run(
      async () => {
        const res = await api<{ alreadyOnTeam: boolean }>(`${url}/responses/${r.id}/invite`, { body: {} });
        setSaid(
          res.alreadyOnTeam
            ? `${r.name} is already on your team, and has now been asked about this transport.`
            : `${r.name} has been added to your drivers and emailed an invitation. Once they join they will see this transport's open legs.`,
        );
        await onChanged();
      },
      `Invite ${r.name} to join your team as a driver? They will be emailed a link, and once they join they will see this transport, its meeting places and the rest of the team.`,
    );

  const waiting = s.responses.filter((r) => r.status === 'new').length;
  const namesChanged = origin.trim() !== (s.origin ?? '') || destination.trim() !== (s.destination ?? '');

  return (
    <Card className="no-print">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 font-semibold">
            Public “drivers needed” page
            {s.enabled ? <Badge tone={s.state === 'open' ? 'green' : 'slate'}>{s.state === 'open' ? 'On' : s.state === 'filled' ? 'On · all legs covered' : 'On · finished'}</Badge> : <Badge>Off</Badge>}
            {waiting > 0 && <Badge tone="amber">{waiting === 1 ? '1 new offer' : `${waiting} new offers`}</Badge>}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {s.enabled
              ? STATE_NOTE[s.state]
              : 'A page anyone can open, for posting on Facebook and elsewhere. It shows the animals’ names and pictures, the towns, the date and which legs need a driver. It never shows addresses, phone numbers, drivers’ names, notes or the chat.'}
          </p>
        </div>
        {!readOnly &&
          (s.enabled ? (
            <Button variant="secondary" disabled={busy} onClick={() => save(false)}>
              Stop sharing
            </Button>
          ) : (
            live && (
              <Button disabled={busy} onClick={() => save(true)}>
                {busy ? 'Working…' : s.url ? 'Share again' : 'Create public page'}
              </Button>
            )
          ))}
      </div>

      {s.enabled && s.url && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input readOnly value={s.url} aria-label="Public link" onFocus={(e) => e.target.select()} className="min-w-0 flex-1 sm:max-w-md" />
            <Button
              small
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(s.url!);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? 'Copied' : 'Copy link'}
            </Button>
            {/* Facebook gives other sites no way to fill in the words of a post, so they are copied and the coordinator is told to paste them. */}
            {text ? (
              <Button
                small
                onClick={() => {
                  void copyText();
                  setPosting(true);
                }}
              >
                Share on Facebook
              </Button>
            ) : (
              <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(s.url)}`} target="_blank" rel="noopener noreferrer">
                <Button small>Share on Facebook</Button>
              </a>
            )}
            {typeof navigator.share === 'function' && (
              <Button small variant="secondary" onClick={() => navigator.share(text ? { text } : { url: s.url! }).catch(() => undefined)}>
                Share another way…
              </Button>
            )}
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-sm text-brand-700 hover:underline">
              See the page
            </a>
          </div>
          {text && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-slate-700">Words for your post, with every leg</p>
                <Button small variant="secondary" onClick={() => void copyText()}>
                  {textCopied ? 'Copied' : 'Copy post text'}
                </Button>
              </div>
              <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-700 ring-1 ring-slate-200">{text}</pre>
              <p className={`mt-1 text-xs ${textCopied ? 'font-medium text-brand-700' : 'text-slate-500'}`}>
                {textCopied
                  ? 'Copied. Paste it into your post (Ctrl+V, or ⌘V on a Mac).'
                  : 'Facebook starts a post empty, with only the link’s picture and title. “Share on Facebook” copies these words and reminds you to paste them in.'}
              </p>
            </div>
          )}
          {!readOnly && (
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Pickup shown as" hint="Town only. The address stays private.">
                <Input value={origin} maxLength={120} onChange={(e) => setOrigin(e.target.value)} />
              </Field>
              <Field label="Destination shown as" hint="Town only.">
                <Input value={destination} maxLength={120} onChange={(e) => setDestination(e.target.value)} />
              </Field>
              {namesChanged && origin.trim() && destination.trim() && (
                <Button small disabled={busy} onClick={() => save(true, true)} className="mb-6">
                  Save names
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {posting && text && s.url && (
        <Modal title="Post it on Facebook" onClose={() => setPosting(false)} wide>
          <div className="space-y-4">
            <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
              <li>
                <span className="font-medium text-slate-900">The words for your post have been copied.</span> Facebook does not let another site fill them in for you.
              </li>
              <li>
                Choose <span className="font-medium text-slate-900">Open Facebook</span>. A new post opens with the link’s picture and title, and an empty box.
              </li>
              <li>
                Click in the box that says <span className="font-medium text-slate-900">“What’s on your mind?”</span> and paste:{' '}
                <kbd className="rounded bg-slate-100 px-1.5 py-0.5 text-xs ring-1 ring-slate-300">⌘V</kbd> on a Mac, <kbd className="rounded bg-slate-100 px-1.5 py-0.5 text-xs ring-1 ring-slate-300">Ctrl+V</kbd> on
                Windows, or press and hold on a phone.
              </li>
            </ol>
            <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-700 ring-1 ring-slate-200">{text}</pre>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button variant="ghost" onClick={() => void copyText()}>
                {textCopied ? 'Copied' : 'Copy again'}
              </Button>
              <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(s.url)}`} target="_blank" rel="noopener noreferrer" onClick={() => setPosting(false)}>
                <Button>Open Facebook</Button>
              </a>
            </div>
          </div>
        </Modal>
      )}
      <ErrorNote error={error} />
      {said && <p className="mt-3 text-sm text-brand-700">{said}</p>}

      {s.responses.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold">People who offered to help</h3>
          <p className="text-xs text-slate-500">They are not on your team and can see nothing more until you invite them.</p>
          <ul className="mt-2 divide-y divide-slate-200">
            {s.responses.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-2.5">
                <div className="min-w-0 text-sm">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                    {r.name}
                    {r.status === 'invited' && <Badge tone="green">Invited</Badge>}
                    {r.status === 'dismissed' && <Badge>Not this time</Badge>}
                  </p>
                  <p className="text-slate-600">
                    <a href={`mailto:${r.email}`} className="text-brand-700 hover:underline">
                      {r.email}
                    </a>
                    {r.phone && (
                      <>
                        {' · '}
                        <a href={`tel:${r.phone}`} className="text-brand-700 hover:underline">
                          {r.phone}
                        </a>
                      </>
                    )}
                  </p>
                  <p className="text-slate-500">
                    {r.legSeqs.length > 0 ? `Offered for leg ${r.legSeqs.join(', ')}` : 'No particular leg'} · {relativeTime(r.createdAt)}
                  </p>
                  {r.message && <p className="mt-1 whitespace-pre-wrap text-slate-700">{r.message}</p>}
                </div>
                {!readOnly && (
                  <div className="flex flex-wrap gap-2">
                    {r.status !== 'invited' && (
                      <Button small disabled={busy} onClick={() => invite(r)}>
                        Invite to the team
                      </Button>
                    )}
                    {r.status === 'new' && (
                      <Button small variant="secondary" disabled={busy} onClick={() => run(() => api(`${url}/responses/${r.id}/dismiss`, { body: {} }))}>
                        Not this time
                      </Button>
                    )}
                    <Button
                      small
                      variant="ghost"
                      disabled={busy}
                      onClick={() => run(() => api(`${url}/responses/${r.id}`, { method: 'DELETE' }), `Delete ${r.name}'s offer and contact details? This cannot be undone.`)}
                    >
                      Delete
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
