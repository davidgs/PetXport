import type { PublicRescue } from '@petxport/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { AskToJoin, RescueName } from '../components/JoinRescue';
import { ErrorNote, Spinner } from '../components/ui';
import { api, useMe } from '../lib/api';
import { AuthShell } from './Auth';

/** Where a rescue's own "join us" link leads. Someone without an account signs up first, with the rescue already chosen. */
export function Join() {
  const { slug = '' } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const rescue = useQuery({ queryKey: ['rescue', slug], queryFn: () => api<PublicRescue>(`/public/rescues/${encodeURIComponent(slug)}`) });
  if (me.isLoading || rescue.isLoading) return <Spinner />;
  const yours = (
    <Link to="/app?choose" className="font-medium text-brand-700 hover:underline">
      Your rescues
    </Link>
  );
  if (!rescue.data) {
    return (
      <AuthShell title="Join a rescue" footer={me.data && yours}>
        <ErrorNote error={rescue.error} />
      </AuthShell>
    );
  }
  if (me.data?.orgs.some((o) => o.slug === rescue.data.slug && o.status === 'active')) return <Navigate to={`/o/${rescue.data.slug}`} replace />;
  if (!me.data) return <Navigate to={`/signup?rescue=${encodeURIComponent(rescue.data.slug)}`} replace />;
  return (
    <AuthShell title="Join as a volunteer driver" footer={yours}>
      <div className="mb-4">
        <RescueName rescue={rescue.data} />
      </div>
      <AskToJoin rescue={rescue.data} onSent={() => navigate('/app?choose', { replace: true })} />
    </AuthShell>
  );
}
