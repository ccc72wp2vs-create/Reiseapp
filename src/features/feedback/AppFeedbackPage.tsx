/** Answers to the app questions – only the trip owner can open this. */
import { MessageCircle, MessageSquareHeart, ThumbsUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AppFeedbackDto, AppFeatureKey } from '../../../shared/types';
import { PageHeader, useTrip } from '../../components/AppShell';
import { Card, EmptyState, Skeleton } from '../../components/ui';
import { t } from '../../i18n';
import { errorMessage, http } from '../../lib/api';
import { formatDateTime } from '../../lib/format';

export default function AppFeedbackPage() {
  const { snap, isOwner } = useTrip();
  const [items, setItems] = useState<AppFeedbackDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tripId = snap?.trip.id;
  useEffect(() => {
    if (!tripId || !isOwner) return;
    http
      .get<{ items: AppFeedbackDto[] }>(`/trips/${tripId}/feedback/app`)
      .then((r) => setItems(r.items))
      .catch((e) => setError(errorMessage(e)));
  }, [tripId, isOwner]);
  if (!snap) return <Skeleton className="m-4 h-64" />;
  if (!isOwner) return <EmptyState icon={<MessageSquareHeart size={26} />} title={t.feedback.appOwnerOnly} text="" />;

  const counts = new Map<AppFeatureKey, number>();
  for (const i of items ?? []) for (const k of i.helpful) counts.set(k, (counts.get(k) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1]);
  const again = { yes: 0, maybe: 0, no: 0 };
  for (const i of items ?? []) if (i.again) again[i.again]++;

  return (
    <div>
      <PageHeader title={t.feedback.appTitle} eyebrow={snap.trip.name} />
      <div className="space-y-5 px-safe pb-nav pt-4">
        {error && <p className="text-danger">{error}</p>}
        {!items && !error && <Skeleton className="h-40" />}
        {items && items.length === 0 && <EmptyState icon={<MessageSquareHeart size={26} />} title={t.feedback.appEmpty} text={t.feedback.appEmptyText} />}
        {items && items.length > 0 && (
          <>
            <Card className="space-y-3 p-4">
              <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-text-3">{t.feedback.helpfulQ}</p>
              {top.length ? (
                top.map(([k, n]) => (
                  <div key={k} className="flex items-center gap-3">
                    <span className="flex-1">{t.feedback.features[k]}</span>
                    <span className="font-semibold tabular">{n}×</span>
                  </div>
                ))
              ) : (
                <p className="text-text-3">–</p>
              )}
              <p className="border-t border-line pt-3 text-[14px] text-text-2">{t.feedback.againSummary(again.yes, again.maybe, again.no)}</p>
            </Card>
            <Card className="divide-y divide-line">
              {items.map((i) => (
                <div key={i.userId} className="p-4">
                  <p className="text-[12px] text-text-3">
                    <span className="font-semibold text-text-2">{i.authorName ?? '?'}</span> · {formatDateTime(i.updatedAt)}
                    {i.again ? ` · ${t.feedback.againQ} ${t.feedback.again[i.again]}` : ''}
                  </p>
                  {i.helpful.length > 0 && (
                    <p className="mt-1.5 flex items-start gap-2 text-[14px]">
                      <ThumbsUp size={15} className="mt-0.5 shrink-0 text-accent" /> {i.helpful.map((k) => t.feedback.features[k]).join(', ')}
                    </p>
                  )}
                  {i.missing && (
                    <p className="mt-1.5 flex items-start gap-2 whitespace-pre-wrap text-[14px]">
                      <MessageCircle size={15} className="mt-0.5 shrink-0 text-accent" /> {i.missing}
                    </p>
                  )}
                </div>
              ))}
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
