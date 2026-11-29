/** "In Planung": the plans the user is part of, as compact cards. */
import { ArrowRight, Users } from 'lucide-react';
import { Link } from 'react-router';
import { t } from '../../i18n';
import { useTrips } from '../../lib/store';
import { cx } from '../../components/ui';

export function PlanCards({ className }: { className?: string }) {
  const { plans } = useTrips();
  if (!plans.length) return null;
  return (
    <section className={className} aria-label={t.plans.section}>
      <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.14em] text-text-3">{t.plans.section}</p>
      <ul className="space-y-2">
        {plans.map((p) => (
          <li key={p.id}>
            <Link to={`/naechste-reise?reise=${p.id}`} className={cx('flex items-center gap-3 rounded-[1.25rem] border border-accent/30 bg-accent-soft p-4')}>
              <Users size={20} className="shrink-0 text-accent" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px] font-semibold">{p.name}</span>
                <span className="block text-[13px] text-text-2">{t.plans.cardMeta(p.travelerCount)}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent">
                {t.plans.open} <ArrowRight size={16} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
