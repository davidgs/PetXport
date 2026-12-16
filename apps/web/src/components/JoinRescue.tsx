import type { MyJoinRequest, PublicRescue } from '@petxport/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../lib/api';
import { relativeTime } from '../lib/format';
import { Button, Card, ErrorNote, Field, Input, Textarea } from './ui';

export function RescueName({ rescue }: { rescue: PublicRescue }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <img src={rescue.logo ?? '/icon.svg'} alt="" className="h-9 w-9 shrink-0 rounded-lg bg-white object-contain ring-1 ring-slate-200" />
      <span className="min-w-0 truncate font-medium text-slate-900">{rescue.name}</span>
    </span>
  );
}

/** Finds a rescue by name, among those that chose to be listed, and holds the one picked. */
export function RescuePicker({ label, value, onChange }: { label: string; value: PublicRescue | null; onChange: (r: PublicRescue | null) => void }) {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  const found = useQuery({
    queryKey: ['rescues', q],
    queryFn: () => api<PublicRescue[]>(`/public/rescues?q=${encodeURIComponent(q)}`),
    enabled: q.length >= 2 && !value,
  });
  if (value) {
    return (
      <div>
        <p className="mb-1 text-sm font-medium text-slate-700">{label}</p>
        <div className="flex items-center justify-between gap-2 rounded-lg bg-brand-50 px-3 py-2 ring-1 ring-inset ring-brand-200">
          <RescueName rescue={value} />
          <Button small variant="ghost" onClick={() => onChange(null)}>
            Change
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div>
      <Field label={label}>
        <Input
          type="search"
          name="rescue"
          autoComplete="off"
          placeholder="Type the rescue's name"
          value={text}
          onChange={(e) => setText(e.target.value)}
          // Enter looks for a rescue; it must not send the form around it half-filled.
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              setQ(text.trim());
            }
          }}
        />
      </Field>
      <div aria-live="polite">
        {found.error && <ErrorNote error={found.error} />}
        {found.data && found.data.length > 0 && (
          <ul className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-lg bg-white ring-1 ring-slate-200">
            {found.data.map((r) => (
              <li key={r.slug}>
                <button type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => onChange(r)}>
                  <RescueName rescue={r} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {found.data && found.data.length === 0 && (
          <p className="mt-2 text-xs text-slate-500">No rescue by that name is listed. Not every rescue is; ask yours for an invitation or its join link.</p>
        )}
      </div>
    </div>
  );
}

export const JoinMessage = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <Field label="Message to the rescue (optional)">
    <Textarea name="join-message" rows={2} maxLength={500} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Where you live, how you know them, when you can drive" />
  </Field>
);

/** For someone logged in: choose a rescue (or use the one from its link) and ask to join it. */
export function AskToJoin({ rescue, onSent }: { rescue?: PublicRescue; onSent?: () => void }) {
  const qc = useQueryClient();
  const [picked, setPicked] = useState<PublicRescue | null>(rescue ?? null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!picked) return;
    setBusy(true);
    setError('');
    try {
      await api('/join-requests', { body: { slug: picked.slug, message } });
      await qc.invalidateQueries({ queryKey: ['join-requests'] });
      setPicked(null);
      setMessage('');
      onSent?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={send} className="space-y-4">
      {!rescue && <RescuePicker label="Which rescue do you want to drive for?" value={picked} onChange={setPicked} />}
      {picked && (
        <>
          <JoinMessage value={message} onChange={setMessage} />
          <p className="text-xs text-slate-500">{picked.name}'s coordinators will see your name, email address and phone number, and decide whether to add you as a driver.</p>
          <Button type="submit" disabled={busy}>
            {busy ? 'Sending…' : 'Ask to join'}
          </Button>
        </>
      )}
      <ErrorNote error={error} />
    </form>
  );
}

/** The requests this person is waiting to hear about. */
export function WaitingRequests() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ['join-requests'], queryFn: () => api<MyJoinRequest[]>('/join-requests') });
  const [error, setError] = useState('');
  const withdraw = async (slug: string) => {
    setError('');
    try {
      await api(`/join-requests/${slug}`, { method: 'DELETE' });
      await qc.invalidateQueries({ queryKey: ['join-requests'] });
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  return (
    <>
      {data.map((r) => (
        <Card key={r.slug} className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-medium">{r.orgName}</p>
            <p className="text-sm text-slate-500">Waiting for them to reply. You asked {relativeTime(r.createdAt)}; we will email you when they answer.</p>
          </div>
          <Button small variant="ghost" onClick={() => withdraw(r.slug)}>
            Withdraw
          </Button>
        </Card>
      ))}
      <ErrorNote error={error} />
    </>
  );
}
