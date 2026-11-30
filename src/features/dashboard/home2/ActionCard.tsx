/**
 * Primary: plan a new trip (existing wizard). Secondary, below a hairline:
 * vote together (existing plan feature) – running plans are listed here too.
 */
import { CalendarPlus, ChevronRight, Users } from 'lucide-react';
import { Link } from 'react-router';
import type { TripSummaryDto } from '../../../../shared/types';
import { t } from '../../../i18n';
import { haptic } from '../../../lib/haptics';

export default function ActionCard({ onNew, onVote, plans, disabled }: { onNew: () => void; onVote: () => void; plans: TripSummaryDto[]; disabled: boolean }) {
  const row = 'home2-press flex w-full items-center gap-3.5 px-4 text-left disabled:opacity-50';
  return (
    <section aria-label={t.home2.newTrip} className="overflow-hidden rounded-[20px]" style={{ background: 'var(--h-soft)' }}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          haptic();
          onNew();
        }}
        className={`${row} py-4`}
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px]" style={{ background: 'var(--h-ink)', color: 'var(--h-card)' }}>
          <CalendarPlus size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold">{t.home2.newTrip}</span>
          <span className="block text-[13px]" style={{ color: 'var(--h-ink-2)' }}>
            {t.home2.newTripText}
          </span>
        </span>
        <ChevronRight size={18} style={{ color: 'var(--h-ink-2)' }} />
      </button>
      <div className="mx-4 h-px" style={{ background: 'var(--h-line)' }} />
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          haptic();
          onVote();
        }}
        className={`${row} py-3.5`}
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px]" style={{ background: 'var(--h-card)', color: 'var(--h-accent-ink)' }}>
          <Users size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">{t.home2.vote}</span>
          <span className="block text-[13px]" style={{ color: 'var(--h-ink-2)' }}>
            {t.home2.voteText}
          </span>
        </span>
        <ChevronRight size={18} style={{ color: 'var(--h-ink-2)' }} />
      </button>
      {plans.map((p) => (
        <Link key={p.id} to={`/naechste-reise?reise=${p.id}`} className="home2-press flex items-center gap-3.5 border-t px-4 py-3" style={{ borderColor: 'var(--h-line)' }}>
          <span className="flex w-11 shrink-0 justify-center" aria-hidden>
            <span className="h-2 w-2 rounded-full" style={{ background: 'var(--h-accent)' }} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">{p.name}</span>
            <span className="block text-[12px]" style={{ color: 'var(--h-ink-2)' }}>
              {t.home2.planRow(p.travelerCount)}
            </span>
          </span>
          <span className="text-[13px] font-semibold" style={{ color: 'var(--h-accent-ink)' }}>
            {t.plans.open}
          </span>
        </Link>
      ))}
    </section>
  );
}
