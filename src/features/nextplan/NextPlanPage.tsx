/**
 * "Nächste Reise": plan together from a finished trip – destination ideas
 * with thumbs-up votes and a date poll (everyone enters when they have time,
 * the app shows the periods that suit all). Owner turns an idea into a trip.
 */
import { CalendarCheck, CalendarPlus, Lightbulb, Plane, Plus, ThumbsUp, Trash2, UserPlus, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { commonRanges, normalize } from '../../../shared/availability';
import { COUNTRY_LIST, countryByIso, flag, searchCountries } from '../../../shared/countryList';
import { todayIn } from '../../../shared/trip';
import type { AvailabilityDto, PlanIdeaDto, TripSnapshot } from '../../../shared/types';
import { PageHeader } from '../../components/AppShell';
import RangeCalendar from '../../components/RangeCalendar';
import { toast } from '../../components/toast';
import { Button, Card, ConfirmDialog, ErrorState, IconButton, Input, Sheet, Skeleton, cx } from '../../components/ui';
import { t } from '../../i18n';
import { http } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/format';
import { tripsList, useOnline, useTripState } from '../../lib/store';

const NewTripWizard = lazy(() => import('../trips/NewTripWizard'));
const InviteSheet = lazy(() => import('../trips/TripDetailsPage').then((m) => ({ default: m.InviteSheet })));
const MIN_DAYS = 5;

/** Country from free text ("Vietnam", "Bali" → no match → free text). */
export function ideaCountry(title: string) {
  const exact = COUNTRY_LIST.find((c) => c.name.toLowerCase() === title.trim().toLowerCase());
  return exact ?? (searchCountries(title, 1)[0]?.name.toLowerCase().startsWith(title.trim().toLowerCase()) && title.trim().length >= 4 ? searchCountries(title, 1)[0] : null);
}

export default function NextPlanPage() {
  const [params] = useSearchParams();
  const { tripId: current } = useTripState();
  const tripId = params.get('reise') ?? current;
  const [snap, setSnap] = useState<TripSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => {
    if (!tripId) return;
    setError(null);
    http
      .get<TripSnapshot>(`/trips/${tripId}/snapshot`)
      .then(setSnap)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  };
  useEffect(load, [tripId]);
  if (!tripId) return <ErrorState message={t.noTripGuard.text} />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!snap) return <Skeleton className="m-4 h-64" />;
  return <Plan snap={snap} setSnap={setSnap} />;
}

function Plan({ snap, setSnap }: { snap: TripSnapshot; setSnap: (s: TripSnapshot) => void }) {
  const { user } = useAuth();
  const online = useOnline();
  const navigate = useNavigate();
  const tripId = snap.trip.id;
  const isPlan = !!snap.trip.isPlan;
  const [inviting, setInviting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const isOwner = snap.trip.role === 'owner';
  const ideas = snap.planIdeas ?? [];
  const avail = useMemo(() => snap.availability ?? [], [snap.availability]);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [wizard, setWizard] = useState<{ iso?: string; name?: string; start?: string; end?: string } | null>(null);
  const today = todayIn('Europe/Berlin');
  const firstName = (n: string | null | undefined) => (n ?? '?').split(' ')[0];

  const sorted = [...ideas].sort((a, b) => b.votes.length - a.votes.length || a.createdAt.localeCompare(b.createdAt));
  const mine = avail.find((a) => a.userId === user?.id)?.ranges ?? [];
  const entered = snap.members.filter((m) => avail.some((a) => a.userId === m.userId && a.ranges.length));
  const missing = snap.members.filter((m) => !entered.includes(m));
  const common = useMemo(() => (entered.length >= 2 ? commonRanges(avail.filter((a) => a.ranges.length).map((a) => a.ranges), MIN_DAYS, today) : []), [avail, entered.length, today]);
  const topIdea = sorted[0];
  // The period the "Als Reise anlegen" actions hand to the wizard – and the
  // preview shows exactly this one. A plan with only one person uses that
  // person's own longest free period (there is nobody to agree with).
  const solo = snap.members.length === 1;
  const proposal = common[0] ?? (solo && mine.length ? commonRanges([mine], MIN_DAYS, today)[0] : undefined);
  const rangeNote = proposal
    ? t.plans.toTripRange(`${formatDate(proposal.from)} – ${formatDate(proposal.to)}`, common[0] ? 'common' : 'solo')
    : solo
      ? t.plans.toTripNoRangeSolo(MIN_DAYS)
      : entered.length < 2
        ? t.plans.toTripNoRangeWaiting
        : t.plans.toTripNoRangeNoOverlap(MIN_DAYS);
  // Existing rule: most votes; with a tie the earlier suggestion comes first.
  const tie = sorted.length > 1 && sorted[1].votes.length === topIdea.votes.length;
  const [ideaToDelete, setIdeaToDelete] = useState<PlanIdeaDto | null>(null);

  const setIdeas = (planIdeas: PlanIdeaDto[]) => setSnap({ ...snap, planIdeas });
  const setAvail = (availability: AvailabilityDto[]) => setSnap({ ...snap, availability });

  async function addIdea() {
    const v = title.trim();
    if (!v) return;
    setBusy(true);
    try {
      const c = ideaCountry(v);
      const { ideas: list } = await http.post<{ ideas: PlanIdeaDto[] }>(`/trips/${tripId}/plan-ideas`, { title: c?.name ?? v, countryIso: c?.iso ?? null });
      setIdeas(list);
      setTitle('');
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  }
  async function vote(i: PlanIdeaDto) {
    const on = !i.votes.includes(user?.id ?? '');
    try {
      setIdeas((await http.put<{ ideas: PlanIdeaDto[] }>(`/trips/${tripId}/plan-ideas/${i.id}/vote`, { on })).ideas);
    } catch (e) {
      toast.error(e);
    }
  }
  async function removeIdea(i: PlanIdeaDto) {
    try {
      setIdeas((await http.del<{ ideas: PlanIdeaDto[] }>(`/trips/${tripId}/plan-ideas/${i.id}`)).ideas);
    } catch (e) {
      toast.error(e);
    }
  }
  async function saveRanges(ranges: { from: string; to: string }[]) {
    try {
      setAvail((await http.put<{ availability: AvailabilityDto[] }>(`/trips/${tripId}/availability`, { ranges: normalize(ranges) })).availability);
    } catch (e) {
      toast.error(e);
    }
  }
  const createFrom = (i?: PlanIdeaDto, r?: { from: string; to: string }) => {
    const idea = i ?? topIdea;
    setWizard({ iso: idea?.countryIso ?? undefined, name: idea && !idea.countryIso ? idea.title : undefined, start: r?.from, end: r?.to });
  };
  async function reload() {
    setSnap(await http.get<TripSnapshot>(`/trips/${tripId}/snapshot`));
  }
  async function removePlan() {
    try {
      await http.del(`/trips/${tripId}`);
      await tripsList.load();
      toast(t.plans.deleted);
      navigate('/reisen');
    } catch (e) {
      toast.error(e);
    }
  }

  return (
    <div>
      <PageHeader title={isPlan ? snap.trip.name : t.nextPlan.title} eyebrow={isPlan ? t.plans.eyebrow : t.nextPlan.eyebrow(snap.trip.name)} />
      <div className="space-y-6 px-safe pb-nav pt-4">
        {!online && <p className="rounded-2xl bg-warn-soft px-4 py-3 text-[14px] text-warn">{t.nextPlan.offline}</p>}

        {/* ------------------------------------------------------------ people */}
        {isPlan && (
          <Card className="p-4">
            <p className="mb-2 text-[13px] font-semibold text-text-2">{t.plans.members}</p>
            <div className="flex flex-wrap gap-2">
              {snap.travelers.map((x) => (
                <span key={x.id} className="inline-flex h-9 items-center gap-2 rounded-full bg-surface-2 px-3 text-[14px] font-semibold">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.color }} />
                  {x.name}
                </span>
              ))}
            </div>
            {isOwner && (
              <Button size="sm" variant="secondary" className="mt-3" icon={<UserPlus size={15} />} disabled={!online} onClick={() => setInviting(true)}>
                {t.plans.invite}
              </Button>
            )}
          </Card>
        )}

        {/* ------------------------------------------------------------ ideas */}
        <section>
          <h2 className="flex items-center gap-2 font-display text-[22px] font-semibold">
            <Lightbulb size={20} className="text-accent" /> {t.nextPlan.ideasTitle}
          </h2>
          <p className="mb-3 mt-1 text-[14px] text-text-2">{t.nextPlan.ideasText}</p>
          <form
            className="mb-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void addIdea();
            }}
          >
            <Input aria-label={t.nextPlan.ideaAdd} placeholder={t.nextPlan.ideaPlaceholder} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className="h-12 min-w-0 flex-1" />
            <IconButton label={t.nextPlan.ideaAdd} variant="primary" type="submit" disabled={!title.trim() || !online || busy} className="h-12 w-12">
              <Plus size={20} />
            </IconButton>
          </form>
          {sorted.length === 0 ? (
            <p className="py-3 text-center text-[14px] text-text-3">{t.nextPlan.ideaEmpty}</p>
          ) : (
            <Card className="divide-y divide-line">
              {sorted.map((i, idx) => {
                const voted = i.votes.includes(user?.id ?? '');
                const voters = i.votes.map((u) => firstName(snap.members.find((m) => m.userId === u)?.displayName)).join(', ');
                const c = countryByIso(i.countryIso);
                return (
                  <div key={i.id} className="flex items-center gap-3 p-4">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-surface-2 text-[20px] leading-none">{c ? flag(c.iso) : <Lightbulb size={18} className="text-text-3" />}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-snug">
                        {i.title}
                        {idx === 0 && i.votes.length > 1 && !tie && <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">{t.nextPlan.fav}</span>}
                      </p>
                      <p className="text-[13px] text-text-3">
                        {t.nextPlan.votes(i.votes.length)}
                        {voters && ` · ${voters}`}
                      </p>
                      {isOwner && (
                        <button type="button" disabled={!online} onClick={() => createFrom(i, proposal)} className="mt-1 text-[13px] font-semibold text-accent disabled:opacity-50">
                          {t.nextPlan.createTripWith}
                        </button>
                      )}
                    </div>
                    {(i.createdBy === user?.id || isOwner) && (
                      <IconButton label={t.nextPlan.deleteIdea} variant="ghost" disabled={!online} onClick={() => (i.votes.some((v) => v !== user?.id) ? setIdeaToDelete(i) : removeIdea(i))}>
                        <Trash2 size={16} />
                      </IconButton>
                    )}
                    <button
                      type="button"
                      aria-label={voted ? t.nextPlan.unvote : t.nextPlan.vote}
                      aria-pressed={voted}
                      disabled={!online}
                      onClick={() => vote(i)}
                      className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-full border transition', voted ? 'border-accent bg-accent text-accent-ink' : 'border-line text-text-2')}
                    >
                      <ThumbsUp size={18} />
                    </button>
                  </div>
                );
              })}
            </Card>
          )}
          {!isOwner && sorted.length > 0 && <p className="mt-2 text-[12px] text-text-3">{t.nextPlan.ownerOnly}</p>}
        </section>

        {/* ------------------------------------------------------------ dates */}
        <section>
          <h2 className="flex items-center gap-2 font-display text-[22px] font-semibold">
            <CalendarCheck size={20} className="text-accent" /> {t.nextPlan.datesTitle}
          </h2>
          <p className="mb-3 mt-1 text-[14px] text-text-2">{t.nextPlan.datesText}</p>
          <Card className="p-4">
            <p className="mb-2 text-[13px] font-semibold text-text-2">{t.nextPlan.mine}</p>
            {mine.length === 0 ? (
              <p className="text-[14px] text-text-3">{t.nextPlan.noRanges}</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {mine.map((r, i) => (
                  <li key={`${r.from}-${r.to}`} className="inline-flex h-9 items-center gap-1 rounded-full bg-accent-soft pl-3 pr-1 text-[13px] font-semibold text-accent">
                    {formatDate(r.from)} – {formatDate(r.to)}
                    <button type="button" aria-label={t.nextPlan.removeRange} disabled={!online} onClick={() => saveRanges(mine.filter((_, j) => j !== i))} className="grid h-7 w-7 place-items-center rounded-full">
                      <X size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Button size="sm" variant="secondary" className="mt-3" icon={<Plus size={15} />} disabled={!online || mine.length >= 20} onClick={() => setRangeOpen(true)}>
              {t.nextPlan.addRange}
            </Button>
            <p className="mt-4 border-t border-line pt-3 text-[13px] text-text-3">
              {t.nextPlan.status(entered.length, snap.members.length)}
              {missing.length > 0 && entered.length > 0 && ` · ${t.nextPlan.waiting(missing.map((m) => firstName(m.displayName)).join(', '))}`}
            </p>
          </Card>

          {entered.length >= 2 && (
            <Card className="mt-3 p-4">
              <p className="mb-2 font-semibold">{t.nextPlan.common}</p>
              {common.length === 0 ? (
                <p className="text-[14px] text-text-3">{t.nextPlan.commonNone}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {common.slice(0, 4).map((r) => (
                    <li key={r.from} className="flex items-center gap-3 py-2.5">
                      <CalendarCheck size={18} className="shrink-0 text-success" />
                      <span className="flex-1 text-[15px]">
                        {formatDate(r.from)} – {formatDate(r.to)}
                        <span className="block text-[12px] text-text-3">{t.nextPlan.days(r.days)}</span>
                      </span>
                      {isOwner && (
                        <Button size="sm" variant="secondary" icon={<CalendarPlus size={15} />} disabled={!online} onClick={() => createFrom(undefined, r)}>
                          {t.nextPlan.useRange}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </section>

        {isPlan && isOwner && (
          <section className="space-y-3">
            <Button block icon={<Plane size={17} />} disabled={!online} onClick={() => createFrom(undefined, proposal)}>
              {t.plans.toTrip}
            </Button>
            <p className="text-center text-[12px] leading-snug text-text-3">
              {topIdea ? t.plans.toTripIdea(topIdea.title, tie) : t.plans.toTripNoIdea}{' '}
              {rangeNote}{' '}
              {t.plans.toTripReview}
            </p>
            <Button block variant="ghost" icon={<Trash2 size={16} />} disabled={!online} onClick={() => setDeleting(true)}>
              {t.plans.deletePlan}
            </Button>
          </section>
        )}
      </div>

      <ConfirmDialog
        open={!!ideaToDelete}
        title={t.nextPlan.deleteIdeaConfirm}
        message={ideaToDelete ? t.nextPlan.deleteIdeaText(ideaToDelete.title, ideaToDelete.votes.length) : ''}
        onClose={() => setIdeaToDelete(null)}
        onConfirm={() => {
          const i = ideaToDelete;
          setIdeaToDelete(null);
          if (i) void removeIdea(i);
        }}
      />
      <ConfirmDialog open={deleting} title={t.plans.deleteConfirm} message={t.plans.deleteText} onClose={() => setDeleting(false)} onConfirm={removePlan} />
      <Suspense fallback={null}>{inviting && <InviteSheet snap={snap} onClose={() => setInviting(false)} onCreated={() => void reload()} />}</Suspense>
      {rangeOpen && <RangeSheet onClose={() => setRangeOpen(false)} onSave={(r) => saveRanges([...mine, r])} today={today} />}
      <Suspense fallback={null}>
        {wizard && <NewTripWizard source={isPlan ? undefined : snap} plan={isPlan ? snap : undefined} initialIso={wizard.iso} initialName={wizard.name} initialStart={wizard.start} initialEnd={wizard.end} onClose={() => setWizard(null)} />}
      </Suspense>
    </div>
  );
}

function RangeSheet({ onClose, onSave, today }: { onClose: () => void; onSave: (r: { from: string; to: string }) => Promise<void>; today: string }) {
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      open
      onClose={onClose}
      title={t.nextPlan.rangeSheet}
      footer={
        <>
          <Button variant="secondary" block onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button
            block
            loading={busy}
            disabled={!start || !end}
            onClick={async () => {
              setBusy(true);
              await onSave({ from: start!, to: end! });
              setBusy(false);
              onClose();
            }}
          >
            {t.common.save}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-[14px] text-text-2">{t.nextPlan.rangeHint}</p>
      <RangeCalendar
        start={start}
        end={end}
        min={today}
        onChange={(s, e) => {
          setStart(s);
          setEnd(e);
        }}
      />
      {start && <p className="mt-3 text-center text-[14px] font-semibold">{end ? `${formatDate(start)} – ${formatDate(end)}` : formatDate(start)}</p>}
    </Sheet>
  );
}
