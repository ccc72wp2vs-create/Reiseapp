/**
 * Pick a date range by tapping: first tap = start, second tap = end
 * (tapping before the start begins again). Weeks start on Monday.
 */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { t } from '../i18n';
import { cx } from './ui';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

export default function RangeCalendar({
  start,
  end,
  onChange,
  min,
}: {
  start: string | null;
  end: string | null;
  onChange: (start: string | null, end: string | null) => void;
  min?: string;
}) {
  const first = start ?? min ?? new Date().toISOString().slice(0, 10);
  const [view, setView] = useState({ y: Number(first.slice(0, 4)), m: Number(first.slice(5, 7)) - 1 });
  const daysInMonth = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(view.y, view.m, 1)).getUTCDay() + 6) % 7;
  const monthName = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(view.y, view.m, 1)));
  const move = (d: number) => setView((v) => ({ y: v.y + Math.floor((v.m + d) / 12), m: (((v.m + d) % 12) + 12) % 12 }));

  function tap(day: string) {
    if (!start || end || day < start) onChange(day, null);
    else onChange(start, day);
  }

  return (
    <div className="select-none">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label={t.calendar.prev} onClick={() => move(-1)} className="grid h-10 w-10 place-items-center rounded-full text-text-2 active:bg-surface-2">
          <ChevronLeft size={20} />
        </button>
        <p className="font-semibold capitalize">{monthName}</p>
        <button type="button" aria-label={t.calendar.next} onClick={() => move(1)} className="grid h-10 w-10 place-items-center rounded-full text-text-2 active:bg-surface-2">
          <ChevronRight size={20} />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] font-semibold uppercase text-text-3">
        {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => (
          <span key={d} className="py-1">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-1" role="grid" aria-label={monthName}>
        {Array.from({ length: offset }, (_, i) => (
          <span key={`e${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = iso(view.y, view.m, i + 1);
          const isStart = day === start;
          const isEnd = day === end;
          const inRange = !!start && !!end && day > start && day < end;
          const disabled = !!min && day < min;
          return (
            <button
              key={day}
              type="button"
              disabled={disabled}
              aria-pressed={isStart || isEnd}
              aria-label={new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))}
              onClick={() => tap(day)}
              className={cx(
                'h-10 text-[15px] tabular transition disabled:opacity-30',
                inRange && 'bg-accent-soft',
                isStart && end && 'rounded-l-full bg-accent-soft',
                isEnd && 'rounded-r-full bg-accent-soft',
              )}
            >
              <span className={cx('mx-auto grid h-10 w-10 place-items-center rounded-full', (isStart || isEnd) && 'bg-accent font-semibold text-accent-ink')}>{i + 1}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
