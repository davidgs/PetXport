import { ANIMAL_SIZES, ANIMAL_SIZE_LABELS, type AnimalSize, type ListedAnimal, type Place, type TransportDetail } from '@petxport/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { AnimalPicture } from '../components/AnimalPicture';
import { PlaceSearch } from '../components/PlaceSearch';
import { Button, Card, Checkbox, ErrorNote, Field, Input, Notice, PageTitle, Select, Spinner, Textarea } from '../components/ui';
import { api, errorMessage, useOrg, useOrgPath } from '../lib/api';
import { toLocalInput } from '../lib/format';

interface AnimalDraft {
  name: string;
  breed: string;
  size: AnimalSize;
  notes: string;
}
const blankAnimal = (): AnimalDraft => ({ name: '', breed: '', size: 'medium', notes: '' });

export function TransportNew() {
  const { slug, apiBase, base } = useOrgPath();
  const org = useOrg();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [origin, setOrigin] = useState<Place | null>(null);
  const [destination, setDestination] = useState<Place | null>(null);
  const [departAt, setDepartAt] = useState(() => {
    const d = new Date(Date.now() + 7 * 86400_000);
    d.setHours(8, 0, 0, 0);
    return toLocalInput(d.toISOString());
  });
  const [notes, setNotes] = useState('');
  const [animals, setAnimals] = useState<AnimalDraft[]>([blankAnimal()]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // "Plan another like this": start from an earlier transport's route, handoff points and notes.
  const [params] = useSearchParams();
  const fromId = params.get('from');
  const source = useQuery({
    queryKey: ['transport', fromId],
    enabled: Boolean(fromId),
    queryFn: () => api<TransportDetail>(`${apiBase}/transports/${fromId}`),
  });
  const [copied, setCopied] = useState<{ title: string; handoffs: Place[] } | null>(null);
  const [keepHandoffs, setKeepHandoffs] = useState(true);
  useEffect(() => {
    const t = source.data;
    if (!t || copied) return;
    setTitle(t.title);
    setOrigin(t.origin);
    setDestination(t.destination);
    setNotes(t.notes ?? '');
    // Same time of day as before, a week from now. The animals are left for the coordinator: it is rarely the same ones.
    const was = new Date(t.departAt);
    const d = new Date(Date.now() + 7 * 86400_000);
    d.setHours(was.getHours(), was.getMinutes(), 0, 0);
    setDepartAt(toLocalInput(d.toISOString()));
    setCopied({ title: t.title, handoffs: t.legs.slice(0, -1).map((l) => l.end) });
  }, [source.data, copied]);
  // Animals already on the rescue's list and waiting for a ride. One may arrive ticked, from the Animals page.
  const listed = useQuery({ queryKey: ['animals', slug], queryFn: () => api<ListedAnimal[]>(`${apiBase}/animals`) });
  const waiting = (listed.data ?? []).filter((a) => a.state === 'waiting');
  const [chosen, setChosen] = useState<string[]>(() => (params.get('animal') ? [params.get('animal')!] : []));
  const toggle = (id: string, on: boolean) => setChosen((list) => (on ? [...list, id] : list.filter((x) => x !== id)));

  const samePlace = (a: Place | null, b: Place) => Boolean(a) && Math.abs(a!.lat - b.lat) < 1e-6 && Math.abs(a!.lng - b.lng) < 1e-6;
  // The earlier handoff points only make sense while the trip still runs between the same two places.
  const canKeep = Boolean(copied && source.data && copied.handoffs.length > 0 && samePlace(origin, source.data.origin) && samePlace(destination, source.data.destination));

  const setAnimal = (i: number, patch: Partial<AnimalDraft>) => setAnimals((list) => list.map((a, j) => (j === i ? { ...a, ...patch } : a)));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!origin || !destination) {
      setError('Pick the pickup place and the destination from the search results.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { id } = await api<{ id: string }>(`${apiBase}/transports`, {
        body: {
          title,
          origin,
          destination,
          departAt: new Date(departAt).toISOString(),
          notes,
          animals: animals.filter((a) => a.name.trim()),
          animalIds: chosen.filter((id) => waiting.some((a) => a.id === id)),
          ...(canKeep && keepHandoffs ? { handoffs: copied!.handoffs } : {}),
        },
      });
      await Promise.all([qc.invalidateQueries({ queryKey: ['transports'] }), qc.invalidateQueries({ queryKey: ['animals', slug] })]);
      navigate(`${base}/transports/${id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  if (fromId && source.isLoading) return <Spinner />;

  return (
    <form onSubmit={submit} className="mx-auto max-w-2xl space-y-4">
      <PageTitle title="New transport" />
      {fromId && source.error ? <ErrorNote error="That earlier transport could not be opened, so this starts from a blank form." /> : null}
      {copied && (
        <Notice>
          Started from “{copied.title}”: the same route and notes. Choose the date, and add who is travelling this time.
        </Notice>
      )}
      <Card className="space-y-4">
        <Field label="Name for this transport">
          <Input name="title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Biscuit to his foster in Brooklyn" maxLength={200} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Pickup place">
            <PlaceSearch name="origin" value={origin} onChange={setOrigin} />
          </Field>
          <Field label="Destination">
            <PlaceSearch name="destination" value={destination} onChange={setDestination} />
          </Field>
        </div>
        <Field label="Leaves the pickup place at" hint="In your own time zone. Each leg's times are worked out from this.">
          <Input type="datetime-local" required value={departAt} onChange={(e) => setDepartAt(e.target.value)} />
        </Field>
        {canKeep && (
          <Checkbox
            label={`Use the same ${copied!.handoffs.length === 1 ? 'handoff point' : `${copied!.handoffs.length} handoff points`} as last time (${copied!.handoffs.map((h) => h.name).join(', ')})`}
            checked={keepHandoffs}
            onChange={setKeepHandoffs}
          />
        )}
        <Field label="Notes for drivers (optional)">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Paperwork travels in the blue folder. Please send a photo at each handoff." />
        </Field>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-semibold">Who is travelling</h2>
        {waiting.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm text-slate-600">Waiting for a transport:</p>
            {waiting.map((a) => (
              <Checkbox
                key={a.id}
                label={
                  <>
                    <span className="mr-2 inline-block align-middle">
                      <AnimalPicture name={a.name} photo={a.photo} size="sm" />
                    </span>
                    <span className="font-medium">{a.name}</span>
                    <span className="text-slate-500"> · {[a.species, a.breed, ANIMAL_SIZE_LABELS[a.size]].filter(Boolean).join(' · ')}</span>
                  </>
                }
                checked={chosen.includes(a.id)}
                onChange={(on) => toggle(a.id, on)}
              />
            ))}
            <p className="pt-1 text-sm text-slate-600">Or someone new:</p>
          </div>
        )}
        {animals.map((a, i) => (
          <div key={i} className="grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
            <Input aria-label="Name" placeholder="Name" value={a.name} onChange={(e) => setAnimal(i, { name: e.target.value })} />
            <Input aria-label="Breed" placeholder="Breed (optional)" value={a.breed} onChange={(e) => setAnimal(i, { breed: e.target.value })} />
            <Select aria-label="Size" value={a.size} onChange={(e) => setAnimal(i, { size: e.target.value as AnimalSize })}>
              {ANIMAL_SIZES.map((s) => (
                <option key={s} value={s}>
                  {ANIMAL_SIZE_LABELS[s]}
                </option>
              ))}
            </Select>
            <Button variant="ghost" small onClick={() => setAnimals((list) => list.filter((_, j) => j !== i))} aria-label="Remove">
              Remove
            </Button>
            <Input className="sm:col-span-4" aria-label="Notes" placeholder="Medical or behaviour notes (optional)" value={a.notes} onChange={(e) => setAnimal(i, { notes: e.target.value })} />
          </div>
        ))}
        <Button variant="secondary" small onClick={() => setAnimals((list) => [...list, blankAnimal()])}>
          Add another animal
        </Button>
      </Card>

      <ErrorNote error={error} />
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? 'Planning the route…' : 'Plan the route'}
        </Button>
        <p className="text-sm text-slate-500">
          {busy
            ? 'Long routes can take up to a minute.'
            : canKeep && keepHandoffs
              ? 'The legs will be the same as last time. You can adjust the handoff points afterwards.'
              : `The route is split into legs of about ${org.data?.legTargetMiles ?? 100} miles or ${Math.round(((org.data?.legTargetMinutes ?? 120) / 60) * 10) / 10} hours. You can adjust the handoff points afterwards.`}
        </p>
      </div>
    </form>
  );
}
