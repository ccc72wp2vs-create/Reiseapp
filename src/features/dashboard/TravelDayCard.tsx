/**
 * Compact travel-day card (today or tomorrow): check-out → departure →
 * arrival → check-in, plus what is still open. Taps lead to the bookings.
 */
import { AlertTriangle, AlarmClock, BedDouble, CheckCircle2, LogOut, MapPin } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { departurePlan, type TravelDay } from '../../../shared/travelday';
import type { BookingDto } from '../../../shared/types';
import { http } from '../../lib/api';
import { useOnline } from '../../lib/store';
import { ModeIcon } from '../../components/status';
import { cx } from '../../components/ui';
import { t } from '../../i18n';
import { formatDate, formatTime } from '../../lib/format';

function Step({ icon, label, title, time, bookingId, field }: { icon: ReactNode; label: string; title: string; time: string | null; bookingId?: string; field?: 'startTime' | 'endTime' }) {
  const inner = (
    <>

      <span className="relative shrink-0 rounded-full bg-surface">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-accent-soft text-accent">{icon}</span>
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-text-3">{label}</p>
        <p className="line-clamp-2 text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]">{title}</p>
      </div>
      <span className={cx('shrink-0 pt-1 text-[14px] tabular', time ? 'font-semibold' : 'text-accent')}>{time ?? t.home.tdTimeOpen}</span>
    </>
  );
  return (
    <li className="relative pb-3.5 last:pb-0">
      {bookingId ? (
        // One tap opens exactly this booking (e.g. to fill in the check-in time).
        <Link to={`/buchungen?id=${bookingId}${!time && field ? `&feld=${field}` : ''}`} className="flex gap-3 rounded-2xl active:bg-surface-2">
          {inner}
        </Link>
      ) : (
        <div className="flex gap-3">{inner}</div>
      )}
    </li>
  );
}

interface DriveInfo {
  available: boolean;
  durationSec?: number;
  to?: string;
}

/** Travel time to the departure point – asked once per booking and half day (map credits). */
function useDrive(tripId: string, b: BookingDto | null, enabled: boolean): DriveInfo | null {
  const online = useOnline();
  const key = b ? `travio.drive.${b.id}.${b.fromLocation ?? ''}` : '';
  const [info, setInfo] = useState<DriveInfo | null>(() => {
    try {
      const v = key ? (JSON.parse(localStorage.getItem(key) ?? 'null') as { at: number; info: DriveInfo } | null) : null;
      return v && Date.now() - v.at < 12 * 3600_000 ? v.info : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (!b || !enabled || info || !online || !b.fromLocation) return;
    let alive = true;
    http
      .post<DriveInfo>(`/trips/${tripId}/maps/departure`, { bookingId: b.id })
      .then((r) => {
        if (!alive) return;
        setInfo(r);
        try {
          localStorage.setItem(key, JSON.stringify({ at: Date.now(), info: r }));
        } catch {
          /* ignore */
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [b, enabled, info, online, tripId, key]);
  return info;
}

export function TravelDayCard({ day, tripId }: { day: TravelDay; tripId: string }) {
  const { leg, checkout, checkin, issues } = day;
  const b = leg.booking;
  const international = leg.from.kind === 'home' || leg.to.kind === 'home';
  const drive = useDrive(tripId, b, !!b?.startTime && b.type !== 'car');
  const plan = b ? departurePlan(b, international, drive?.available ? (drive.durationSec ?? null) : null) : null;
  const hotelTime = (list: typeof checkout, which: 'start' | 'end') => {
    const v = list.map((x) => (which === 'start' ? x.startTime : x.endTime)).find(Boolean);
    return v ? formatTime(v) : null;
  };
  const steps: { icon: ReactNode; label: string; title: string; time: string | null; bookingId?: string; field?: 'startTime' | 'endTime' }[] = [];
  if (checkout.length)
    steps.push({ icon: <LogOut size={15} />, label: t.home.tdCheckout, title: checkout.map((x) => x.title).join(' · '), time: hotelTime(checkout, 'end'), bookingId: checkout[0].id, field: 'endTime' });
  if (plan) {
    const place = b!.type === 'flight' ? t.home.tdAirport : t.home.tdStation;
    if (plan.leaveBy)
      steps.push({ icon: <AlarmClock size={15} />, label: t.home.tdLeaveBy, title: t.home.tdDrive(plan.travelMin!, drive?.to ?? place), time: formatTime(plan.leaveBy) });
    steps.push({ icon: <MapPin size={15} />, label: t.home.tdBeThere(place), title: `${b!.fromLocation ?? place} · ${t.home.tdBuffer(plan.bufferMin)}`, time: formatTime(plan.beThereBy) });
  }
  steps.push({
    icon: <ModeIcon mode={leg.mode} />,
    label: t.home.tdDeparture,
    title: b ? b.title : `${leg.from.name} → ${leg.to.name}`,
    time: b?.startTime ? formatTime(b.startTime) : null,
    bookingId: b?.id,
    field: 'startTime',
  });
  if (b?.endTime) steps.push({ icon: <MapPin size={15} />, label: t.home.tdArrival, title: leg.to.name, time: formatTime(b.endTime), bookingId: b.id });
  if (checkin.length || day.to?.accommodationName)
    steps.push({ icon: <BedDouble size={15} />, label: t.home.tdCheckin, title: checkin.length ? checkin.map((x) => x.title).join(' · ') : day.to!.accommodationName!, time: hotelTime(checkin, 'start'), bookingId: checkin[0]?.id, field: 'startTime' });

  return (
    <section aria-label={t.home.travelDayTitle(day.inDays)} className="mt-5 rounded-[1.5rem] border border-accent/30 bg-surface p-4 shadow-card">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent">{t.home.travelDayTitle(day.inDays)}</p>
        <p className="text-[12px] text-text-3">{formatDate(day.date)}</p>
      </div>
      <p className="mt-1 font-display text-[22px] font-semibold leading-tight">
        {leg.from.name} <span className="text-accent">→</span> {leg.to.name}
      </p>
      <ol className="relative mt-4">
        <span className="absolute bottom-4 left-[15px] top-4 w-px bg-line" aria-hidden />
        {steps.map((s, i) => (
          <Step key={i} {...s} />
        ))}
      </ol>
      <div className="mt-4 border-t border-line pt-3">
        {issues.length === 0 ? (
          <p className="flex items-center gap-2 text-[14px] font-semibold text-success">
            <CheckCircle2 size={16} /> {t.home.tdAllSet}
          </p>
        ) : (
          <>
            <p className="mb-2 text-[13px] font-semibold text-warn">{t.home.tdOpen(issues.length)}</p>
            <div className="flex flex-wrap gap-2">
              {issues.map((x, i) => (
                <Link
                  key={i}
                  to={
                    x.kind === 'transport_time_missing'
                      ? `/buchungen?id=${x.booking.id}&feld=startTime`
                      : x.kind === 'transport_unconfirmed'
                        ? `/buchungen?id=${x.booking.id}&feld=bookingStatus`
                        : 'booking' in x
                          ? `/buchungen?klaeren=${x.booking.id}`
                          : '/buchungen'
                  }
                  className="inline-flex items-center gap-1.5 rounded-full bg-warn-soft px-3 py-1.5 text-[13px] font-semibold text-warn"
                >
                  <AlertTriangle size={14} /> {t.home.tdIssue[x.kind]}
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
