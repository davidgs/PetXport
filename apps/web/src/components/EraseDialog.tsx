import { useState, type FormEvent, type ReactNode } from 'react';
import { api, errorMessage } from '../lib/api';
import { Button, ErrorNote, Field, Input, Modal } from './ui';

export interface EraseTarget {
  title: string;
  email: string;
  /** Where the request goes; the address typed is sent along and checked again by the server. */
  path: string;
  button: string;
  done: string;
  children: ReactNode;
}

/** The last step before deleting someone's data for good: says what goes, and asks for their email address to be typed. */
export function EraseDialog({ target, onClose, onDone }: { target: EraseTarget; onClose: () => void; onDone: (message: string) => void }) {
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(target.path, { body: { email: typed } });
      onDone(target.done);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Modal title={target.title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2 text-sm text-slate-700">{target.children}</div>
        <p className="text-sm font-medium text-rose-700">This cannot be undone.</p>
        <Field label={`To confirm, type ${target.email}`}>
          <Input type="text" inputMode="email" name="confirm-email" autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} />
        </Field>
        <ErrorNote error={error} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={busy || typed.trim().toLowerCase() !== target.email}>
            {busy ? 'Deleting…' : target.button}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** What deleting someone from one rescue does, in the words used everywhere it is offered. */
export const fromRescueText = (name: string, rescue: string) => (
  <>
    <p>
      Everything {rescue} holds about {name} is deleted: their driver profile, vehicles, chat messages, offers and place on the team. Legs they had agreed to drive are opened again.
    </p>
    <p>Finished transports stay in the rescue's records without their name. Notes and messages that other people wrote are not changed.</p>
  </>
);
