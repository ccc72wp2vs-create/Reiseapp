/**
 * Diary: one short note per person and day. On the home screen in the
 * evening during the trip ("Wie war dein Tag?"), in the recap as a timeline.
 */
import { ArrowRight, BookOpen, PenLine } from 'lucide-react';
import { useState } from 'react';
import { destinationOn } from '../../../shared/trip';
import type { DiaryDto, TripSnapshot } from '../../../shared/types';
import { toast } from '../../components/toast';
import { Button, Card, Sheet, Textarea } from '../../components/ui';
import { t } from '../../i18n';
import { http } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { tripStore, useOnline } from '../../lib/store';

export function DiarySheet({ snap, date, userId, onClose }: { snap: TripSnapshot; date: string; userId: string | null; onClose: () => void }) {
  const online = useOnline();
  const own = (snap.diary ?? []).find((d) => d.userId === userId && d.date === date);
  const [text, setText] = useState(own?.text ?? '');
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      await tripStore.mutate(() => http.put(`/trips/${snap.trip.id}/diary`, { date, text }));
      toast(t.diary.saved);
      onClose();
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
      title={`${t.diary.title} · ${formatDate(date)}`}
      footer={
        <>
          <Button variant="secondary" block onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button block loading={busy} disabled={!online || (!text.trim() && !own)} onClick={save}>
            {t.common.save}
          </Button>
        </>
      }
    >
      <Textarea autoFocus rows={6} maxLength={2000} aria-label={t.diary.title} placeholder={t.diary.placeholder} value={text} onChange={(e) => setText(e.target.value)} className="w-full" />
      <p className="mt-2 text-[12px] text-text-3">{t.diary.visible}</p>
    </Sheet>
  );
}

/** Home, during the trip from 17:00 local time until the note is written. */
export function DiaryPrompt({ snap, today, userId, timeZone }: { snap: TripSnapshot; today: string; userId: string | null; timeZone: string }) {
  const [open, setOpen] = useState(false);
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone }).format(new Date()));
  const written = (snap.diary ?? []).some((d) => d.userId === userId && d.date === today);
  if (!userId || written || hour < 17) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="mt-3 flex w-full items-center gap-3 rounded-[1.25rem] border border-line bg-surface p-4 text-left shadow-card">
        <PenLine size={20} className="shrink-0 text-accent" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">{t.diary.prompt}</span>
          <span className="block text-[13px] text-text-2">{t.diary.promptHint}</span>
        </span>
        <ArrowRight size={18} className="shrink-0 text-text-3" />
      </button>
      {open && <DiarySheet snap={snap} date={today} userId={userId} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Recap: all notes by day with the station. */
export function DiaryTimeline({ snap, userId, today }: { snap: TripSnapshot; userId: string | null; today: string }) {
  const [edit, setEdit] = useState<string | null>(null);
  const entries = snap.diary ?? [];
  const byDate = new Map<string, DiaryDto[]>();
  for (const e of entries) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
  const dates = [...byDate.keys()].sort();
  const lastDay = today < snap.trip.endDate ? today : snap.trip.endDate;
  return (
    <div>
      {dates.length === 0 ? (
        <p className="text-[14px] text-text-3">{t.diary.empty}</p>
      ) : (
        <Card className="divide-y divide-line">
          {dates.map((d) => {
            const stop = destinationOn(snap.destinations, d).current;
            return (
              <div key={d} className="p-4">
                <p className="mb-1.5 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-text-3">
                  <BookOpen size={13} /> {formatDate(d)}
                  {stop && ` · ${stop.name}`}
                </p>
                {byDate.get(d)!.map((e) => (
                  <button key={e.userId} type="button" disabled={e.userId !== userId} onClick={() => setEdit(d)} className="block w-full py-1 text-left">
                    <span className="text-[13px] font-semibold text-text-2">{(e.authorName ?? '?').split(' ')[0]}: </span>
                    <span className="whitespace-pre-line text-[15px] leading-snug">{e.text}</span>
                  </button>
                ))}
              </div>
            );
          })}
        </Card>
      )}
      {userId && today >= snap.trip.startDate && (
        <Button size="sm" variant="secondary" className="mt-3" icon={<PenLine size={15} />} onClick={() => setEdit(lastDay)}>
          {t.diary.write}
        </Button>
      )}
      {edit && <DiarySheet snap={snap} date={edit} userId={userId} onClose={() => setEdit(null)} />}
    </div>
  );
}
