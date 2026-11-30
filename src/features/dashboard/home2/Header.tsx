/** Calm navy header: logo, greeting by local time, title, four stats. */
import { Logo } from '../../../components/CoverArt';
import { t } from '../../../i18n';

export interface HomeStats {
  trips: number;
  days: number;
  stops: number;
  /** null while the trips' routes are still loading. */
  km: number | null;
}

export function greetingFor(hour: number, first: string) {
  if (hour >= 5 && hour < 11) return t.home2.morning(first);
  if (hour >= 11 && hour < 18) return t.home2.day(first);
  return t.home2.evening(first);
}

export default function Header({ first, stats }: { first: string; stats: HomeStats }) {
  const nf = new Intl.NumberFormat('de-DE');
  const cells: [string, string][] = [
    [nf.format(stats.trips), t.home2.statTrips(stats.trips)],
    [nf.format(stats.days), t.home2.statDays],
    [nf.format(stats.stops), t.home2.statStops],
    [stats.km == null ? '–' : nf.format(stats.km), t.home2.statKm],
  ];
  return (
    <header
      className="relative overflow-hidden rounded-b-[28px] px-safe pb-6 text-white"
      style={{ background: 'linear-gradient(165deg, #1d4060 0%, #142d43 52%, #0f2335 100%)' }}
    >
      <div className="pt-[calc(max(env(safe-area-inset-top),0.75rem)+0.5rem)]">
        <Logo size={26} className="text-white/95 [&>span]:text-[18px]" />
      </div>
      <p className="mt-5 text-[15px] font-medium text-white/75">{greetingFor(new Date().getHours(), first)}</p>
      <h1 className="mt-1 max-w-[20ch] font-display text-[28px] font-semibold leading-[1.12] tracking-[-0.01em]">{t.home2.title}</h1>
      <dl className="mt-6 grid grid-cols-[auto_auto_auto_auto] justify-between gap-x-3">
        {cells.map(([value, label]) => (
          <div key={label} className="min-w-0">
            <dt className="sr-only">{label}</dt>
            <dd className="whitespace-nowrap text-[clamp(17px,5.6vw,22px)] font-semibold leading-none tabular tracking-[-0.02em]">{value}</dd>
            <p className="mt-1.5 whitespace-nowrap text-[clamp(9px,2.7vw,11px)] font-medium uppercase tracking-[0.05em] text-white/55" aria-hidden>
              {label}
            </p>
          </div>
        ))}
      </dl>
    </header>
  );
}
