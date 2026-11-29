/**
 * Entry for "+ Neue Reise": know where & when already → wizard;
 * otherwise plan together first (ideas, votes, dates).
 */
import { ArrowRight, CalendarPlus, Users } from 'lucide-react';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import type { TripSnapshot } from '../../../shared/types';
import { Sheet } from '../../components/ui';
import { t } from '../../i18n';
import { useAuth } from '../../lib/auth';
import PlanCreateSheet from './PlanCreateSheet';

const NewTripWizard = lazy(() => import('../trips/NewTripWizard'));

export default function NewTripChooser({ onClose, source, canCopy = false }: { onClose: () => void; /** Finished trip: preselect its group. */ source?: TripSnapshot; canCopy?: boolean }) {
  const { user } = useAuth();
  const [mode, setMode] = useState<'choose' | 'know' | 'plan'>('choose');
  if (mode === 'know')
    return (
      <Suspense fallback={null}>
        <NewTripWizard source={canCopy ? source : undefined} onClose={onClose} />
      </Suspense>
    );
  if (mode === 'plan') {
    const preselect = (source?.members ?? []).map((m) => m.userId).filter((id) => id !== user?.id);
    return <PlanCreateSheet onClose={onClose} preselect={preselect} fromTripId={source?.trip.id} />;
  }
  const option = (icon: ReactNode, title: string, text: string, onClick: () => void) => (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-[1.25rem] border border-line bg-surface p-4 text-left">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold">{title}</span>
        <span className="block text-[13px] leading-snug text-text-2">{text}</span>
      </span>
      <ArrowRight size={18} className="shrink-0 text-text-3" />
    </button>
  );
  return (
    <Sheet open onClose={onClose} title={t.plans.chooseTitle}>
      <div className="space-y-3">
        {option(<CalendarPlus size={20} />, t.plans.knowTitle, t.plans.knowText, () => setMode('know'))}
        {option(<Users size={20} />, t.plans.planTitle, t.plans.planText, () => setMode('plan'))}
      </div>
    </Sheet>
  );
}
