import { formatMiles, type DriverHistory as History } from '@petxport/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api, useOrgPath } from '../lib/api';
import { fmtDate } from '../lib/format';
import { Badge, ErrorNote, Spinner } from './ui';

/** What one person has driven for this rescue: totals, then their legs, newest first. */
export function DriverHistory({ userId, own = false }: { userId: string; own?: boolean }) {
  const { slug, apiBase, base } = useOrgPath();
  const { data, isLoading, error } = useQuery({
    queryKey: ['driver-history', slug, userId],
    queryFn: () => api<History>(`${apiBase}/drivers/${userId}/history`),
  });
  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorNote error={error} />;
  if (data.legs.length === 0) {
    return <p className="text-sm text-slate-500">{own ? 'You have not driven a leg yet. Legs you sign up for will be listed here.' : 'No legs yet.'}</p>;
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-700">
        {data.legsDriven === 0 ? (
          'No finished legs yet.'
        ) : (
          <>
            <strong>{data.legsDriven}</strong> {data.legsDriven === 1 ? 'leg' : 'legs'} driven on <strong>{data.transportsDriven}</strong>{' '}
            {data.transportsDriven === 1 ? 'transport' : 'transports'} · <strong>{formatMiles(data.metersDriven)}</strong>
            {data.lastDroveAt && <> · last drove {fmtDate(data.lastDroveAt)}</>}
          </>
        )}
      </p>
      <ul className="divide-y divide-slate-100 text-sm">
        {data.legs.map((l) => (
          <li key={l.legId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
            <div className="min-w-0">
              <Link to={`${base}/transports/${l.transportId}`} className="font-medium text-brand-700 hover:underline">
                {l.transportTitle}
              </Link>
              <p className="text-slate-600">
                Leg {l.seq} of {l.legCount}: {l.startName} <span className="text-slate-400">→</span> {l.endName}
              </p>
              <p className="text-slate-500">
                {fmtDate(l.departAt)} · {formatMiles(l.distanceM)}
              </p>
            </div>
            {l.status === 'done' ? <Badge tone="green">Driven</Badge> : l.status === 'in_progress' ? <Badge tone="amber">On the road</Badge> : <Badge>Coming up</Badge>}
          </li>
        ))}
      </ul>
      {data.legs.length === 100 && <p className="text-xs text-slate-500">Showing the latest 100 legs. The totals count all of them.</p>}
    </div>
  );
}
