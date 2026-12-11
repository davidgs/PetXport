import type { ShareResponse, ShareSettings } from '@petxport/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '../lib/api';
import { relativeTime } from '../lib/format';
import { Badge, Button, Card, ErrorNote, Field, Input } from './ui';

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
            <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(s.url)}`} target="_blank" rel="noopener noreferrer">
              <Button small>Share on Facebook</Button>
            </a>
            {typeof navigator.share === 'function' && (
              <Button small variant="secondary" onClick={() => navigator.share({ url: s.url! }).catch(() => undefined)}>
                Share another way…
              </Button>
            )}
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-sm text-brand-700 hover:underline">
              See the page
            </a>
          </div>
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
