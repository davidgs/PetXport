import { useState } from 'react';
import { api, errorMessage, useOrgPath } from '../lib/api';
import { preparePhoto } from '../lib/photo';
import { Button, ErrorNote } from './ui';

const SIZES = { sm: 'h-10 w-10', md: 'h-16 w-16', lg: 'h-28 w-28' } as const;

/** An animal's picture, or a paw where there is none yet. */
export function AnimalPicture({ name, photo, size = 'md' }: { name: string; photo: string | null | undefined; size?: keyof typeof SIZES }) {
  const [broken, setBroken] = useState<string | null>(null);
  const box = `${SIZES[size]} shrink-0 rounded-xl ring-1 ring-slate-200`;
  if (photo && broken !== photo) {
    return <img src={photo} alt={`Picture of ${name}`} loading="lazy" onError={() => setBroken(photo)} className={`${box} bg-slate-100 object-cover`} />;
  }
  return (
    <span aria-hidden className={`${box} inline-flex items-center justify-center bg-brand-100 text-brand-700`}>
      <svg viewBox="0 0 24 24" className="h-1/2 w-1/2" fill="currentColor">
        <ellipse cx="6" cy="10" rx="2" ry="2.6" />
        <ellipse cx="10" cy="6" rx="2" ry="2.6" />
        <ellipse cx="14" cy="6" rx="2" ry="2.6" />
        <ellipse cx="18" cy="10" rx="2" ry="2.6" />
        <path d="M12 11c-3 0-5.5 3-5.5 5.6 0 1.700 1.300 2.400 2.800 2.400 1 0 1.800-.5 2.700-.5s1.700.5 2.700.5c1.500 0 2.800-.7 2.800-2.400C17.500 14 15 11 12 11z" />
      </svg>
    </span>
  );
}

/** Uploads an animal's picture: the middle square of whatever is chosen. */
export async function uploadAnimalPicture(apiBase: string, animalId: string, file: File): Promise<void> {
  await api(`${apiBase}/animals/${animalId}/photo`, { method: 'PUT', body: { data: await preparePhoto(file) } });
}

/** The picture with buttons to add, change or remove it. Changes are saved at once. */
export function AnimalPictureEditor({ animal, onChanged }: { animal: { id: string; name: string; photo: string | null }; onChanged: () => Promise<unknown> }) {
  const { apiBase } = useOrgPath();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      await onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-4">
        <AnimalPicture name={animal.name} photo={animal.photo} size="lg" />
        <div className="flex flex-wrap gap-2">
          <label className={`inline-flex cursor-pointer items-center rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-800 ${busy ? 'pointer-events-none opacity-50' : ''}`}>
            {busy ? 'Working…' : animal.photo ? 'Change picture' : 'Add a picture'}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void run(() => uploadAnimalPicture(apiBase, animal.id, file));
              }}
            />
          </label>
          {animal.photo && (
            <Button variant="secondary" disabled={busy} onClick={() => run(() => api(`${apiBase}/animals/${animal.id}/photo`, { method: 'DELETE' }))}>
              Remove picture
            </Button>
          )}
        </div>
      </div>
      <ErrorNote error={error} />
    </div>
  );
}
