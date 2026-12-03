import { ANIMAL_SIZES, ANIMAL_SIZE_LABELS, type Animal, type AnimalSize } from '@petxport/shared';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '../lib/api';
import { Button, ErrorNote, Field, Input, Select, Textarea } from './ui';

export interface AnimalValues {
  name: string;
  species: string;
  breed: string;
  size: AnimalSize;
  notes: string;
}

export const animalValues = (a?: Animal): AnimalValues => ({ name: a?.name ?? '', species: a?.species ?? 'Dog', breed: a?.breed ?? '', size: a?.size ?? 'medium', notes: a?.notes ?? '' });

/** The details kept about one animal. Used to list a new one and to correct an existing one. */
export function AnimalForm({ initial, submitLabel, onSubmit, onCancel }: { initial?: Animal; submitLabel: string; onSubmit: (v: AnimalValues, picture: File | null) => Promise<void>; onCancel: () => void }) {
  const [v, setV] = useState(() => animalValues(initial));
  const [picture, setPicture] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<AnimalValues>) => setV((old) => ({ ...old, ...patch }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    setError('');
    try {
      await onSubmit(v, picture);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name">
          <Input required maxLength={120} value={v.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Kind of animal">
          <Input maxLength={60} value={v.species} onChange={(e) => set({ species: e.target.value })} placeholder="Dog" />
        </Field>
        <Field label="Breed (optional)">
          <Input maxLength={120} value={v.breed} onChange={(e) => set({ breed: e.target.value })} />
        </Field>
        <Field label="Size">
          <Select value={v.size} onChange={(e) => set({ size: e.target.value as AnimalSize })}>
            {ANIMAL_SIZES.map((s) => (
              <option key={s} value={s}>
                {ANIMAL_SIZE_LABELS[s]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Medical or behaviour notes (optional)">
        <Textarea maxLength={2000} value={v.notes} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
      {!initial && (
        <Field label="Picture (optional)" hint="The middle of the picture is used, as a square.">
          <input type="file" accept="image/*" onChange={(e) => setPicture(e.target.files?.[0] ?? null)} className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand-700" />
        </Field>
      )}
      <ErrorNote error={error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
