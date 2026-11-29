/**
 * "Erst gemeinsam planen": name the plan and pick people you already
 * travelled with (others are invited by link afterwards).
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import type { CoTravelerDto, TripDto } from '../../../shared/types';
import { toast } from '../../components/toast';
import { Button, Sheet, Skeleton, TextField, cx } from '../../components/ui';
import { t } from '../../i18n';
import { http } from '../../lib/api';
import { tripsList, useOnline, useTrips } from '../../lib/store';

export default function PlanCreateSheet({ onClose, preselect = [], fromTripId }: { onClose: () => void; preselect?: string[]; fromTripId?: string }) {
  const navigate = useNavigate();
  const online = useOnline();
  const { trips } = useTrips();
  const [name, setName] = useState('');
  const [people, setPeople] = useState<CoTravelerDto[] | null>(null);
  const [chosen, setChosen] = useState<string[]>(preselect);
  const [busy, setBusy] = useState(false);
  const base = [...(trips ?? [])].sort((a, b) => b.endDate.localeCompare(a.endDate))[0]?.baseCurrency ?? 'EUR';

  useEffect(() => {
    http
      .get<{ people: CoTravelerDto[] }>('/trips/people')
      .then((r) => setPeople(r.people))
      .catch(() => setPeople([]));
  }, []);

  async function create() {
    setBusy(true);
    try {
      const { trip } = await http.post<{ trip: TripDto }>('/trips/plans', { name: name.trim() || t.plans.defaultName, userIds: chosen, baseCurrency: base, fromTripId: fromTripId ?? null });
      await tripsList.load();
      toast(t.plans.created);
      onClose();
      navigate(`/naechste-reise?reise=${trip.id}`);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t.plans.createTitle}
      footer={
        <>
          <Button variant="secondary" block onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button block loading={busy} disabled={!online} onClick={create}>
            {t.plans.create}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <TextField label={t.plans.nameLabel} placeholder={t.plans.namePlaceholder} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <div>
          <p className="mb-1 text-[13px] font-semibold text-text-2">{t.plans.who}</p>
          <p className="mb-3 text-[12px] text-text-3">{t.plans.whoHint}</p>
          {!people ? (
            <Skeleton className="h-10" />
          ) : people.length === 0 ? (
            <p className="text-[14px] text-text-3">{t.plans.nobody}</p>
          ) : (
            <ul className="space-y-2">
              {people.map((p) => {
                const on = chosen.includes(p.userId);
                return (
                  <li key={p.userId}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => setChosen((c) => (on ? c.filter((x) => x !== p.userId) : [...c, p.userId]))}
                      className={cx('flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition', on ? 'border-accent bg-accent-soft' : 'border-line bg-surface')}
                    >
                      <span className={cx('grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 text-[13px] font-bold', on ? 'border-accent bg-accent text-accent-ink' : 'border-line-strong')}>{on ? '✓' : ''}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{p.displayName}</span>
                        {p.trips.length > 0 && <span className="block truncate text-[12px] text-text-3">{t.plans.together(p.trips.slice(0, 2).join(', '))}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Sheet>
  );
}
