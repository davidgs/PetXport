import type { AdminPerson, DeletionRequest } from '@petxport/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '../lib/api';
import { fmtDate } from '../lib/format';
import { EraseDialog, fromRescueText, type EraseTarget } from './EraseDialog';
import { Badge, Button, Card, ErrorNote, Input, Notice } from './ui';

function everythingText(name: string, rescues: AdminPerson['rescues']) {
  const gone = rescues.filter((r) => r.alone).map((r) => r.name);
  return (
    <>
      <p>
        {name}'s account and everything held about them is deleted{rescues.length > 0 && <>, including in {rescues.map((r) => r.name).join(', ')}</>}. They get an email saying so.
      </p>
      {gone.length > 0 && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-800 ring-1 ring-inset ring-rose-200">
          Nobody else belongs to {gone.join(' and ')}, so {gone.length === 1 ? 'that rescue and all its transports and animals are' : 'those rescues and all their transports and animals are'} deleted too.
        </p>
      )}
      <p>Finished transports stay in the records of other rescues without their name.</p>
    </>
  );
}

/** Platform admin: the requests waiting, and any person, in one rescue or altogether. */
export function DataDeletion() {
  const qc = useQueryClient();
  const requests = useQuery({ queryKey: ['admin-deletion-requests'], queryFn: () => api<DeletionRequest[]>('/admin/deletion-requests') });
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  const people = useQuery({ queryKey: ['admin-people', q], queryFn: () => api<AdminPerson[]>(`/admin/people?q=${encodeURIComponent(q)}`), enabled: q.length >= 2 });
  const [target, setTarget] = useState<EraseTarget | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  // Reached by a link to this section: go there once what is above and in it has been drawn.
  const loaded = requests.isSuccess;
  useEffect(() => {
    if (loaded && window.location.hash === '#delete-data') document.getElementById('delete-data')?.scrollIntoView();
  }, [loaded]);
  const refresh = () => Promise.all(['admin-deletion-requests', 'admin-people', 'admin-orgs'].map((key) => qc.invalidateQueries({ queryKey: [key] })));

  const everything = (email: string, name: string, path: string, rescues: AdminPerson['rescues']) =>
    setTarget({ title: "Delete all of someone's data", email, path, button: 'Delete everything', done: `Everything held about ${email} has been deleted.`, children: everythingText(name, rescues) });

  const answer = async (r: DeletionRequest) => {
    setError('');
    try {
      // Which rescues they belong to, so the warning can say what goes.
      const found = r.name ? (await api<AdminPerson[]>(`/admin/people?q=${encodeURIComponent(r.email)}`)).find((p) => p.email === r.email) : undefined;
      everything(r.email, r.name ?? r.email, `/admin/deletion-requests/${r.id}/erase`, found?.rescues ?? []);
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  const setAside = async (r: DeletionRequest) => {
    if (!window.confirm(`Set aside the request from ${r.email}? Do this only if they told you they changed their mind. Nothing is deleted.`)) return;
    setError('');
    try {
      await api(`/admin/deletion-requests/${r.id}`, { method: 'DELETE' });
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <section id="delete-data" className="scroll-mt-4 space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Delete someone's data</h2>
      {notice && <Notice>{notice}</Notice>}
      <ErrorNote error={error || requests.error} />
      {requests.data && requests.data.length > 0 && (
        <Card className="border-l-4 border-l-amber-400">
          <h3 className="font-semibold">
            Asked to be deleted <Badge tone="amber">{requests.data.length}</Badge>
          </h3>
          <ul className="divide-y divide-slate-100">
            {requests.data.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3 last:pb-0">
                <div className="min-w-0 text-sm">
                  <p className="break-words font-medium">{r.name ?? r.email}</p>
                  <p className="break-words text-slate-500">
                    {r.name ? r.email : 'No account'} · confirmed {fmtDate(r.confirmedAt)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button small variant="danger" onClick={() => answer(r)}>
                    Delete everything…
                  </Button>
                  <Button small variant="ghost" onClick={() => setAside(r)}>
                    Set aside
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card className="space-y-3">
        <p className="text-sm text-slate-600">Find anyone with an account, then delete them from one rescue or delete everything about them.</p>
        <Input type="search" aria-label="Find a person" autoComplete="off" placeholder="Name or email address" value={text} onChange={(e) => setText(e.target.value)} />
        <ErrorNote error={people.error} />
        {people.data?.length === 0 && <p className="text-sm text-slate-500">Nobody matches “{q}”.</p>}
        <ul className="divide-y divide-slate-100">
          {people.data?.map((p) => (
            <li key={p.userId} className="space-y-2 py-3 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 text-sm">
                  <p className="break-words font-medium">{p.name}</p>
                  <p className="break-words text-slate-500">{p.email}</p>
                </div>
                {p.isPlatformAdmin ? (
                  <Badge tone="green">Platform admin</Badge>
                ) : (
                  <Button small variant="danger" onClick={() => everything(p.email, p.name, `/admin/people/${p.userId}/erase`, p.rescues)}>
                    Delete everything…
                  </Button>
                )}
              </div>
              {p.rescues.length === 0 && <p className="text-sm text-slate-500">Not in any rescue.</p>}
              {p.rescues.map((r) => (
                <div key={r.orgId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                  <span>
                    {r.name} <span className="text-slate-500">· {r.role}{r.status === 'invited' ? ', invited' : r.status === 'disabled' ? ', removed' : ''}</span>
                  </span>
                  {r.alone ? (
                    <span className="text-xs text-slate-500">Only member</span>
                  ) : (
                    <Button
                      small
                      variant="secondary"
                      onClick={() =>
                        setTarget({
                          title: `Delete from ${r.name}`,
                          email: p.email,
                          path: `/admin/orgs/${r.orgId}/members/${p.userId}/erase`,
                          button: `Delete from ${r.name}`,
                          done: `${p.name} has been deleted from ${r.name}.`,
                          children: fromRescueText(p.name, r.name),
                        })
                      }
                    >
                      Delete from this rescue…
                    </Button>
                  )}
                </div>
              ))}
            </li>
          ))}
        </ul>
      </Card>
      {target && (
        <EraseDialog
          target={target}
          onClose={() => setTarget(null)}
          onDone={(message) => {
            setTarget(null);
            setNotice(message);
            void refresh();
          }}
        />
      )}
    </section>
  );
}
