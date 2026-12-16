import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { Button, ErrorNote, Field, Input, Notice } from '../components/ui';
import { api, errorMessage, useMe } from '../lib/api';
import { AuthShell } from './Auth';

const link = 'font-medium text-brand-700 hover:underline';

/** Anyone can ask here for everything held about them to be deleted, with or without an account. */
export function DeleteMyData() {
  const me = useMe();
  const [email, setEmail] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const address = email ?? me.data?.user.email ?? '';
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/data-requests', { body: { email: address } });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const runs = me.data?.orgs.filter((o) => o.role === 'admin' && o.status === 'active') ?? [];
  return (
    <AuthShell title="Delete my data">
      <div className="space-y-4 text-sm text-slate-700">
        {(me.data?.user.isPlatformAdmin || runs.length > 0) && (
          <div className="rounded-lg bg-slate-50 p-3 ring-1 ring-inset ring-slate-200">
            <p className="font-medium text-slate-900">Deleting someone else's data?</p>
            <ul className="mt-1 space-y-1">
              {me.data?.user.isPlatformAdmin && (
                <li>
                  <Link to="/admin#delete-data" className={link}>
                    Platform admin: anyone, in any rescue
                  </Link>
                </li>
              )}
              {runs.map((o) => (
                <li key={o.id}>
                  <Link to={`/o/${o.slug}/settings`} className={link}>
                    {o.name}: Settings, under Team
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {sent ? (
          <Notice>
            If we hold anything about {address}, a link is on its way there. Open it to confirm, and an admin will delete your data.
          </Notice>
        ) : (
          <>
            <p>
              <strong>Have a PetXport account?</strong> You can delete it yourself, at once: log in and choose <em>Delete my account</em> on your{' '}
              <Link to="/account" className={link}>
                Account security page
              </Link>
              .
            </p>
            <p>
              <strong>Cannot log in, or never had an account?</strong> Enter the email address you used. We send a link there to make sure the request is yours, and then an admin deletes everything
              we hold about you.
            </p>
            <form onSubmit={submit} className="space-y-4">
              <Field label="Email">
                <Input type="email" name="email" autoComplete="email" required value={address} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <ErrorNote error={error} />
              <Button type="submit" disabled={busy} className="w-full">
                {busy ? 'Sending…' : 'Ask for my data to be deleted'}
              </Button>
            </form>
          </>
        )}
        <div className="border-t border-slate-200 pt-3 text-xs text-slate-500">
          <p>
            <strong>Deleted:</strong> your account and log-in, profile, phone number and address, pictures of you, vehicles, chat messages, offers, and notices sent to you.
          </p>
          <p className="mt-1.5">
            <strong>Kept by the rescue, without your name:</strong> the record of transports you took part in, including photos taken of the animals on the way.
          </p>
        </div>
      </div>
    </AuthShell>
  );
}

/** The emailed link. It waits for a button, because mail programs open links to check them. */
export function ConfirmDeletion() {
  const { token = '' } = useParams();
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      await api('/data-requests/confirm', { body: { token } });
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell title="Delete my data">
      {done ? (
        <Notice>Thank you. Your request has gone to the people who can delete your data. We will email you when it is done.</Notice>
      ) : (
        <div className="space-y-4 text-sm text-slate-700">
          <p>Confirm that you want everything PetXport holds about you to be deleted, in every rescue you belong to. Once an admin has done it, it cannot be brought back.</p>
          <ErrorNote error={error} />
          <Button variant="danger" className="w-full" disabled={busy} onClick={confirm}>
            {busy ? 'Confirming…' : 'Yes, delete my data'}
          </Button>
        </div>
      )}
    </AuthShell>
  );
}
