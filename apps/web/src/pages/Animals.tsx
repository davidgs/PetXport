import { ANIMAL_SIZE_LABELS, type ListedAnimal } from '@petxport/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { AnimalForm } from '../components/AnimalForm';
import { AnimalPicture, AnimalPictureEditor, uploadAnimalPicture } from '../components/AnimalPicture';
import { Button, Card, Empty, ErrorNote, Input, Modal, PageTitle, Spinner, StatusBadge } from '../components/ui';
import { api, errorMessage, useOrgPath } from '../lib/api';
import { fmtDate } from '../lib/format';

const describe = (a: ListedAnimal) => [a.species, a.breed, ANIMAL_SIZE_LABELS[a.size]].filter(Boolean).join(' · ');

/** Every animal the rescue has listed: waiting for a transport, on one, or already moved. */
export function Animals() {
  const { slug, apiBase, base } = useOrgPath();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ['animals', slug], queryFn: () => api<ListedAnimal[]>(`${apiBase}/animals`) });
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ListedAnimal | null>(null);
  const [search, setSearch] = useState('');
  const [actionError, setActionError] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['animals', slug] });

  const q = search.trim().toLowerCase();
  const shown = (data ?? []).filter((a) => !q || [a.name, a.breed, a.species, a.transport?.title, a.transport?.destName].some((f) => f?.toLowerCase().includes(q)));
  const waiting = shown.filter((a) => a.state === 'waiting');
  const planned = shown.filter((a) => a.state === 'planned').sort((a, b) => a.transport!.departAt.localeCompare(b.transport!.departAt));
  const moved = shown.filter((a) => a.state === 'moved').sort((a, b) => b.transport!.departAt.localeCompare(a.transport!.departAt));
  const movedTotal = (data ?? []).filter((a) => a.state === 'moved').length;

  const remove = async (a: ListedAnimal) => {
    if (!window.confirm(`Take ${a.name} off the list? This cannot be undone.`)) return;
    setActionError('');
    try {
      await api(`${apiBase}/animals/${a.id}`, { method: 'DELETE' });
      await refresh();
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const row = (a: ListedAnimal) => (
    <Card key={a.id}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <AnimalPicture name={a.name} photo={a.photo} />
          <div className="min-w-0">
            <p className="font-medium">{a.name}</p>
            <p className="text-sm text-slate-500">{describe(a)}</p>
          </div>
        </div>
        {a.transport && a.state === 'planned' && <StatusBadge status={a.transport.status} />}
      </div>
      {a.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{a.notes}</p>}
      {a.transport ? (
        <p className="mt-2 text-sm text-slate-600">
          {a.state === 'moved' ? 'Moved' : 'Travelling'} {fmtDate(a.transport.departAt)}: {a.transport.originName} <span className="text-slate-400">→</span> {a.transport.destName}
          {' · '}
          <Link to={`${base}/transports/${a.transport.id}`} className="font-medium text-brand-700 hover:underline">
            {a.transport.title}
          </Link>
        </p>
      ) : (
        <p className="mt-2 text-sm text-slate-500">Listed {fmtDate(a.createdAt)} · no transport yet</p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {a.state === 'waiting' && (
          <Link to={`${base}/transports/new?animal=${a.id}`}>
            <Button small>Plan a transport</Button>
          </Link>
        )}
        <Button small variant="secondary" onClick={() => setEditing(a)}>
          Edit
        </Button>
        {a.state === 'waiting' && (
          <Button small variant="ghost" onClick={() => remove(a)}>
            Remove
          </Button>
        )}
      </div>
    </Card>
  );

  const section = (title: string, list: ListedAnimal[]) =>
    list.length > 0 && (
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          {title} ({list.length})
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">{list.map(row)}</div>
      </section>
    );

  return (
    <>
      <PageTitle title="Animals">
        <Button onClick={() => setAdding(true)}>Add an animal</Button>
      </PageTitle>
      {data && data.length > 0 && (
        <p className="mb-3 text-sm text-slate-600">
          <strong>{movedTotal}</strong> {movedTotal === 1 ? 'animal' : 'animals'} moved so far.
        </p>
      )}
      {data && data.length > 5 && (
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, breed or transport" className="mb-4 max-w-md" aria-label="Search animals" />
      )}
      {isLoading && <Spinner />}
      <ErrorNote error={actionError || error} />
      {data && data.length === 0 && (
        <Empty>No animals yet. Add one as soon as you know it needs a ride, then plan its transport when you are ready. Animals you add while planning a transport appear here too.</Empty>
      )}
      {data && data.length > 0 && shown.length === 0 && <Empty>No animals match “{search}”.</Empty>}
      <div className="space-y-6">
        {section('Waiting for a transport', waiting)}
        {section('On a transport', planned)}
        {section('Moved', moved)}
      </div>

      {adding && (
        <Modal title="Add an animal" onClose={() => setAdding(false)} wide>
          <AnimalForm
            submitLabel="Add to the list"
            onCancel={() => setAdding(false)}
            onSubmit={async (v, picture) => {
              const { id } = await api<{ id: string }>(`${apiBase}/animals`, { body: v });
              // The animal is saved either way; a picture that fails can be added again from Edit.
              if (picture) await uploadAnimalPicture(apiBase, id, picture).catch(() => undefined);
              await refresh();
              setAdding(false);
            }}
          />
        </Modal>
      )}
      {editing && (
        <Modal title={editing.name} onClose={() => setEditing(null)} wide>
          <div className="mb-4">
            <AnimalPictureEditor
              animal={data?.find((a) => a.id === editing.id) ?? editing}
              onChanged={() => Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['transport'] })])}
            />
          </div>
          <AnimalForm
            initial={editing}
            submitLabel="Save"
            onCancel={() => setEditing(null)}
            onSubmit={async (v) => {
              await api(`${apiBase}/animals/${editing.id}`, { method: 'PUT', body: v });
              await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['transport'] })]);
              setEditing(null);
            }}
          />
        </Modal>
      )}
    </>
  );
}
