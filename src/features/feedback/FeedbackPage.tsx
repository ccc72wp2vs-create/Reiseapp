/**
 * "Reise abschließen": four short steps – trip rating, stops, highlights &
 * awards, and three questions about the app (only the trip owner sees those).
 * Every step is optional; answers can be changed later.
 */
import { ArrowLeft, ArrowRight, Check, Star } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { sortDestinations } from '../../../shared/trip';
import { APP_FEATURE_KEYS, AWARD_KEYS, type AppFeatureKey, type AwardKey, type StayVerdict, type TripSnapshot } from '../../../shared/types';
import { PageHeader, useTrip } from '../../components/AppShell';
import { toast } from '../../components/toast';
import { Button, Card, Chip, Segmented, SelectField, Skeleton, TextAreaField, TextField, cx } from '../../components/ui';
import { t } from '../../i18n';
import { http } from '../../lib/api';
import { tripStore, useOnline } from '../../lib/store';

export function Stars({ value, onChange, label, size = 30 }: { value: number | null; onChange: (v: number | null) => void; label: string; size?: number }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={t.feedback.starsLabel(n)}
          onClick={() => onChange(value === n ? null : n)}
          className="p-0.5 transition active:scale-90"
        >
          <Star size={size} className={value != null && n <= value ? 'text-warn' : 'text-text-3'} fill={value != null && n <= value ? 'currentColor' : 'none'} />
        </button>
      ))}
    </div>
  );
}

export default function FeedbackPage() {
  const { snap } = useTrip();
  if (!snap) return <Skeleton className="m-4 h-64" />;
  return <Feedback snap={snap} />;
}

const STEPS = 4;

function Feedback({ snap }: { snap: TripSnapshot }) {
  const { user, isOwner } = useTrip();
  const online = useOnline();
  const navigate = useNavigate();
  const mine = (snap.feedback ?? []).find((f) => f.userId === user?.id);
  const stops = sortDestinations(snap.destinations);
  const owner = snap.members.find((m) => m.role === 'owner');
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState<number | null>(mine?.rating ?? null);
  const [comment, setComment] = useState(mine?.comment ?? '');
  const [stopAnswers, setStopAnswers] = useState<Record<string, { stars: number | null; stay: StayVerdict | null }>>(mine?.stops ?? {});
  const [highlights, setHighlights] = useState({ food: mine?.highlights.food ?? '', moment: mine?.highlights.moment ?? '', never: mine?.highlights.never ?? '' });
  const [awards, setAwards] = useState<Partial<Record<AwardKey, string>>>(mine?.awards ?? {});
  const [helpful, setHelpful] = useState<AppFeatureKey[]>([]);
  const [missing, setMissing] = useState('');
  const [again, setAgain] = useState<'yes' | 'maybe' | 'no' | ''>('');
  const appTouched = helpful.length > 0 || missing.trim() !== '' || again !== '';
  // A step without any answer is skipped – the button says so instead of "Weiter".
  const stepEmpty = [
    rating == null && !comment.trim(),
    !Object.values(stopAnswers).some((v) => v.stars != null || v.stay != null),
    !Object.values(highlights).some((v) => v.trim()) && !Object.values(awards).some(Boolean),
    !appTouched,
  ][step];
  const nothingAnswered = rating == null && !comment.trim() && !Object.values(stopAnswers).some((v) => v.stars != null || v.stay != null) && !Object.values(highlights).some((v) => v.trim()) && !Object.values(awards).some(Boolean) && !appTouched;

  const setStop = (id: string, patch: Partial<{ stars: number | null; stay: StayVerdict | null }>) =>
    setStopAnswers((s) => ({ ...s, [id]: { stars: s[id]?.stars ?? null, stay: s[id]?.stay ?? null, ...patch } }));

  async function save() {
    setBusy(true);
    try {
      const cleanStops = Object.fromEntries(Object.entries(stopAnswers).filter(([id, v]) => stops.some((d) => d.id === id) && (v.stars != null || v.stay != null)));
      const cleanAwards = Object.fromEntries(Object.entries(awards).filter(([, v]) => v));
      await tripStore.mutate(() =>
        http.put(`/trips/${snap.trip.id}/feedback`, {
          rating,
          comment: comment.trim() || null,
          stops: cleanStops,
          highlights: Object.fromEntries(Object.entries(highlights).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)),
          awards: cleanAwards,
          ...(appTouched ? { app: { helpful, missing: missing.trim() || null, again: again || null } } : {}),
        }),
      );
      toast(nothingAnswered ? t.feedback.thanksEmpty : t.feedback.thanks);
      navigate('/rueckblick');
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader title={t.feedback.title} eyebrow={t.feedback.step(step + 1, STEPS)} />
      <div className="px-safe pb-nav pt-4">
        <div className="mb-5 flex gap-1.5" aria-hidden>
          {Array.from({ length: STEPS }, (_, i) => (
            <span key={i} className={cx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-accent' : 'bg-line')} />
          ))}
        </div>

        {step === 0 && (
          <section className="space-y-5">
            <h2 className="font-display text-[24px] font-semibold leading-tight">{t.feedback.overallQ(snap.trip.name)}</h2>
            <Stars value={rating} onChange={setRating} label={t.feedback.overall} size={40} />
            <TextAreaField label={t.feedback.comment} optional placeholder={t.feedback.commentHint} value={comment} onChange={(e) => setComment(e.target.value)} />
          </section>
        )}

        {step === 1 && (
          <section className="space-y-3">
            <h2 className="font-display text-[24px] font-semibold leading-tight">{t.feedback.stopsQ}</h2>
            {stops.map((d) => (
              <Card key={d.id} className="space-y-3 p-4">
                <p className="font-semibold">{d.name}</p>
                <Stars value={stopAnswers[d.id]?.stars ?? null} onChange={(v) => setStop(d.id, { stars: v })} label={d.name} size={26} />
                <p className="-mb-1 text-[13px] text-text-2">{t.feedback.stayLong}</p>
                <Segmented
                  label={t.feedback.stayQ}
                  value={stopAnswers[d.id]?.stay ?? ''}
                  onChange={(v) => setStop(d.id, { stay: (v || null) as StayVerdict | null })}
                  options={[
                    { value: 'shorter', label: t.feedback.stay.shorter },
                    { value: 'right', label: t.feedback.stay.right },
                    { value: 'longer', label: t.feedback.stay.longer },
                  ]}
                />
              </Card>
            ))}
          </section>
        )}

        {step === 2 && (
          <section className="space-y-4">
            <h2 className="font-display text-[24px] font-semibold leading-tight">{t.feedback.highlightsQ}</h2>
            <TextField label={t.feedback.highlights.food} optional value={highlights.food} maxLength={300} onChange={(e) => setHighlights({ ...highlights, food: e.target.value })} />
            <TextField label={t.feedback.highlights.moment} optional value={highlights.moment} maxLength={300} onChange={(e) => setHighlights({ ...highlights, moment: e.target.value })} />
            <TextField label={t.feedback.highlights.never} optional value={highlights.never} maxLength={300} onChange={(e) => setHighlights({ ...highlights, never: e.target.value })} />
            <p className="pt-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-text-3">{t.feedback.awardsTitle}</p>
            {AWARD_KEYS.map((k) => (
              <SelectField key={k} label={t.feedback.awards[k]} optional value={awards[k] ?? ''} onChange={(e) => setAwards({ ...awards, [k]: e.target.value || undefined })}>
                <option value="">–</option>
                {snap.travelers.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </SelectField>
            ))}
          </section>
        )}

        {step === 3 && (
          <section className="space-y-4">
            <h2 className="font-display text-[24px] font-semibold leading-tight">{t.feedback.appQ}</h2>
            <p className="text-[13px] text-text-3">{isOwner ? t.feedback.appPrivacyOwner : t.feedback.appPrivacy(owner?.displayName ?? t.feedback.ownerFallback)}</p>
            <div>
              <p className="mb-2 text-[14px] font-semibold">{t.feedback.helpfulQ}</p>
              <div className="flex flex-wrap gap-2">
                {APP_FEATURE_KEYS.map((k) => (
                  <Chip
                    key={k}
                    active={helpful.includes(k)}
                    disabled={!helpful.includes(k) && helpful.length >= 3}
                    onClick={() => setHelpful((h) => (h.includes(k) ? h.filter((x) => x !== k) : h.length < 3 ? [...h, k] : h))}
                  >
                    {t.feedback.features[k]}
                  </Chip>
                ))}
              </div>
            </div>
            <TextAreaField label={t.feedback.missingQ} optional placeholder={t.feedback.missingHint} value={missing} onChange={(e) => setMissing(e.target.value)} />
            <p className="text-[14px] font-semibold leading-snug">{t.feedback.againLong}</p>
            <Segmented
              label={t.feedback.againQ}
              value={again}
              onChange={(v) => setAgain(v as typeof again)}
              options={[
                { value: 'yes', label: t.feedback.again.yes },
                { value: 'maybe', label: t.feedback.again.maybe },
                { value: 'no', label: t.feedback.again.no },
              ]}
            />
            {mine?.answeredApp && !appTouched && <p className="text-[12px] text-text-3">{t.feedback.appAnswered}</p>}
          </section>
        )}

        {/* Stays above the tab bar (and its "+") so the buttons are never covered. */}
        <div
          className="sticky z-30 -mx-4 mt-8 flex gap-2 bg-bg px-4 pb-8 pt-3"
          style={{ bottom: 'calc(max(env(safe-area-inset-bottom), 0.5rem) + 3.4rem)' }}
        >
          {step > 0 && (
            <Button variant="secondary" icon={<ArrowLeft size={17} />} onClick={() => setStep(step - 1)}>
              {t.feedback.back}
            </Button>
          )}
          {step < STEPS - 1 ? (
            <Button block variant={stepEmpty ? 'secondary' : 'primary'} icon={<ArrowRight size={17} />} onClick={() => setStep(step + 1)}>
              {stepEmpty ? t.feedback.skip : t.feedback.next}
            </Button>
          ) : (
            <Button block icon={<Check size={17} />} loading={busy} disabled={!online} onClick={save}>
              {nothingAnswered && !mine ? t.feedback.finishEmpty : t.feedback.finish}
            </Button>
          )}
        </div>
        {step < STEPS - 1 && <p className="mt-3 text-center text-[12px] text-text-3">{t.feedback.optional}</p>}
      </div>
    </div>
  );
}
