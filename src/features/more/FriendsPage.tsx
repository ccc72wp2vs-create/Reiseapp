/**
 * "Freunde einladen": personal single-use app invitation (account only) or
 * an invitation to one of your trips/plans (existing invite flow), plus the
 * list of app invitations with status and revoke.
 */
import { Copy, Share2, UserPlus, Users } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import type { AppInviteDto, TripSnapshot } from '../../../shared/types';
import { PageHeader } from '../../components/AppShell';
import { toast } from '../../components/toast';
import { Badge, Button, Card, Segmented, TextField } from '../../components/ui';
import { t } from '../../i18n';
import { http } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/format';
import { useOnline, useTrips } from '../../lib/store';

const InviteSheet = lazy(() => import('../trips/TripDetailsPage').then((m) => ({ default: m.InviteSheet })));

async function shareLink(text: string, url: string) {
  try {
    if (navigator.share) {
      await navigator.share({ title: 'TRAVIO', text, url });
      return;
    }
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast(t.common.copied);
  } catch {
    /* share sheet cancelled */
  }
}

export default function FriendsPage() {
  const { user } = useAuth();
  const online = useOnline();
  const { trips, plans } = useTrips();
  const [mode, setMode] = useState<'app' | 'trip'>('app');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [invites, setInvites] = useState<AppInviteDto[] | null>(null);
  const [inviteSnap, setInviteSnap] = useState<TripSnapshot | null>(null);
  const own = [...(plans ?? []), ...(trips ?? []).filter((x) => !x.archivedAt && !x.isDemo)].filter((x) => x.role === 'owner');
  const shareText = t.friends.shareText((user?.displayName ?? '').split(' ')[0] || 'Ich');

  useEffect(() => {
    http
      .get<{ invites: AppInviteDto[] }>('/app-invites')
      .then((r) => setInvites(r.invites))
      .catch(() => setInvites([]));
  }, []);

  async function create() {
    setBusy(true);
    try {
      const r = await http.post<{ path: string; invites: AppInviteDto[] }>('/app-invites', { note: note.trim() || null });
      const url = `${window.location.origin}${r.path}`;
      setLink(url);
      setInvites(r.invites);
      setNote('');
      toast(t.friends.created);
      await shareLink(shareText, url);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  }
  async function revoke(id: string) {
    try {
      setInvites((await http.del<{ invites: AppInviteDto[] }>(`/app-invites/${id}`)).invites);
      toast(t.friends.revoked);
    } catch (e) {
      toast.error(e);
    }
  }
  async function openTrip(id: string) {
    try {
      setInviteSnap(await http.get<TripSnapshot>(`/trips/${id}/snapshot`));
    } catch (e) {
      toast.error(e);
    }
  }

  const status = (x: AppInviteDto) =>
    x.status === 'open' ? t.friends.status.open(formatDate(x.expiresAt.slice(0, 10))) : x.status === 'used' ? t.friends.status.used(x.usedByName) : t.friends.status[x.status];

  return (
    <div>
      <PageHeader title={t.friends.title} />
      <div className="space-y-5 px-safe pb-nav pt-4">
        <p className="text-[15px] leading-relaxed text-text-2">{t.friends.intro}</p>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'app', label: t.friends.modeApp },
            { value: 'trip', label: t.friends.modeTrip },
          ]}
        />

        {mode === 'app' ? (
          <Card className="space-y-4 p-5">
            <TextField label={t.friends.noteLabel} optional placeholder={t.friends.notePlaceholder} maxLength={60} value={note} onChange={(e) => setNote(e.target.value)} />
            <Button block icon={<Share2 size={17} />} loading={busy} disabled={!online} onClick={create}>
              {t.friends.create}
            </Button>
            {link && (
              <Button
                block
                variant="secondary"
                icon={<Copy size={16} />}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    toast(t.common.copied);
                  } catch {
                    toast(t.errors.generic, 'error');
                  }
                }}
              >
                {t.friends.copy}
              </Button>
            )}
            <p className="text-[12px] leading-snug text-text-3">{t.friends.privacy}</p>
          </Card>
        ) : (
          <Card className="p-2">
            <p className="px-3 pb-2 pt-3 text-[13px] text-text-2">{t.friends.tripIntro}</p>
            {own.length === 0 ? (
              <p className="px-3 pb-3 text-[14px] text-text-3">{t.friends.tripNone}</p>
            ) : (
              <ul className="divide-y divide-line">
                {own.map((x) => (
                  <li key={x.id}>
                    <button type="button" disabled={!online} onClick={() => void openTrip(x.id)} className="flex w-full items-center gap-3 px-3 py-3 text-left">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">{x.isPlan ? <Users size={18} /> : <UserPlus size={18} />}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{x.name}</span>
                        {!x.isPlan && (
                          <span className="block text-[12px] text-text-3">
                            {formatDate(x.startDate)} – {formatDate(x.endDate)}
                          </span>
                        )}
                      </span>
                      {x.isPlan && <Badge tone="accent">{t.friends.planBadge}</Badge>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        <section>
          <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.14em] text-text-3">{t.friends.listTitle}</p>
          {!invites ? null : invites.length === 0 ? (
            <p className="text-[14px] text-text-3">{t.friends.listEmpty}</p>
          ) : (
            <Card className="divide-y divide-line">
              {invites.map((x) => (
                <div key={x.id} className="flex items-center gap-3 p-4">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{x.note || t.friends.unnamed}</span>
                    <span className={x.status === 'used' ? 'block text-[13px] text-success' : 'block text-[13px] text-text-3'}>{status(x)}</span>
                  </span>
                  {x.status === 'open' && (
                    <Button size="sm" variant="ghost" disabled={!online} onClick={() => void revoke(x.id)}>
                      {t.friends.revoke}
                    </Button>
                  )}
                </div>
              ))}
            </Card>
          )}
        </section>
      </div>
      <Suspense fallback={null}>{inviteSnap && <InviteSheet snap={inviteSnap} onClose={() => setInviteSnap(null)} />}</Suspense>
    </div>
  );
}
