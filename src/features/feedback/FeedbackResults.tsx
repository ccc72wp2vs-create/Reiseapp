/** "Eure Bewertung" in the recap: rating, stop ranking, awards, highlights. */
import { Star, Trophy } from 'lucide-react';
import { Link } from 'react-router';
import { summarizeFeedback } from '../../../shared/feedbackSummary';
import type { TripSnapshot } from '../../../shared/types';
import { Card } from '../../components/ui';
import { t } from '../../i18n';

export default function FeedbackResults({ snap, userId }: { snap: TripSnapshot; userId: string | null }) {
  const list = snap.feedback ?? [];
  const s = summarizeFeedback(snap, list);
  const name = (id: string) => snap.travelers.find((x) => x.id === id)?.name ?? '?';
  const mine = list.some((f) => f.userId === userId);
  const title = (txt: string) => <h2 className="mb-3 mt-8 font-display text-[22px] font-semibold">{txt}</h2>;
  return (
    <>
      {title(t.feedback.resultsTitle)}
      <Card className="flex items-center gap-4 p-4">
        <div className="text-center">
          <p className="font-display text-[34px] font-semibold leading-none tabular">{s.avgRating != null ? s.avgRating.toLocaleString('de-DE') : '–'}</p>
          <Star size={16} className="mx-auto mt-1 text-warn" fill="currentColor" />
        </div>
        <div className="min-w-0 flex-1 text-[14px] text-text-2">
          <p>{t.feedback.answered(s.count, snap.members.length)}</p>
          <Link to="/abschluss" className="mt-1 inline-block font-semibold text-accent">
            {mine ? t.feedback.edit : t.feedback.start}
          </Link>
        </div>
      </Card>

      {s.comments.length > 0 && (
        <Card className="mt-3 divide-y divide-line">
          {s.comments.map((c, i) => (
            <div key={i} className="p-4">
              <p className="whitespace-pre-wrap text-[15px]">„{c.text}“</p>
              <p className="mt-1 text-[12px] text-text-3">
                {c.author ?? '?'}
                {c.rating ? ` · ${'★'.repeat(c.rating)}` : ''}
              </p>
            </div>
          ))}
        </Card>
      )}

      {s.stops.length > 0 && (
        <>
          {title(t.feedback.stopsRanking)}
          <Card className="divide-y divide-line">
            {s.stops.map((d, i) => (
              <div key={d.id} className="flex items-center gap-3 p-4">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent-soft text-[14px] font-bold text-accent">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{d.name}</span>
                  <span className="block text-[12px] text-text-3">
                    {[d.stay.longer ? t.feedback.stayCount.longer(d.stay.longer) : null, d.stay.shorter ? t.feedback.stayCount.shorter(d.stay.shorter) : null].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 font-semibold tabular">
                  {d.avg.toLocaleString('de-DE')} <Star size={14} className="text-warn" fill="currentColor" />
                </span>
              </div>
            ))}
          </Card>
        </>
      )}

      {s.awards.length > 0 && (
        <>
          {title(t.feedback.awardsTitle)}
          <Card className="divide-y divide-line">
            {s.awards.map((a) => (
              <div key={a.key} className="flex items-center gap-3 p-4">
                <Trophy size={18} className="shrink-0 text-accent" />
                <span className="min-w-0 flex-1 text-[14px] text-text-2">{t.feedback.awards[a.key]}</span>
                <span className="font-semibold">{a.winners.map(name).join(' & ')}</span>
              </div>
            ))}
          </Card>
        </>
      )}

      {(s.highlights.food.length > 0 || s.highlights.moment.length > 0 || s.highlights.never.length > 0) && (
        <>
          {title(t.feedback.highlightsTitle)}
          <Card className="divide-y divide-line">
            {(['moment', 'food', 'never'] as const)
              .filter((k) => s.highlights[k].length)
              .map((k) => (
                <div key={k} className="p-4">
                  <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-text-3">{t.feedback.highlights[k]}</p>
                  <ul className="mt-1 space-y-0.5">
                    {s.highlights[k].map((h, i) => (
                      <li key={i} className="text-[15px]">
                        {h}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
          </Card>
        </>
      )}
    </>
  );
}
