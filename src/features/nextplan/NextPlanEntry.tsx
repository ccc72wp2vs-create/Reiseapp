/** Link card to "Nächste Reise" (ideas + date poll) for a finished trip. */
import { ArrowRight, Lightbulb } from 'lucide-react';
import { Link } from 'react-router';
import type { TripSnapshot } from '../../../shared/types';
import { t } from '../../i18n';

export function NextPlanEntry({ tripId, snap }: { tripId: string; snap?: TripSnapshot | null }) {
  const ideas = snap?.planIdeas?.length ?? 0;
  const people = snap?.availability?.filter((a) => a.ranges.length).length ?? 0;
  const counts = t.nextPlan.entryCount(ideas, people);
  return (
    <Link to={`/naechste-reise?reise=${tripId}`} className="flex w-full items-center gap-3 rounded-[1.25rem] border border-line bg-surface p-4 text-left shadow-card">
      <Lightbulb size={20} className="shrink-0 text-accent" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">{t.nextPlan.entry}</span>
        <span className="block text-[13px] text-text-2">{counts || t.nextPlan.entryHint}</span>
      </span>
      <ArrowRight size={18} className="shrink-0 text-text-3" />
    </Link>
  );
}
