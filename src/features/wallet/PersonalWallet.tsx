/**
 * "Meine Kasse" without a current trip: what the trips cost the person using
 * the app (or their couple) – open transfers first, the total, categories and
 * one card per trip. Numbers come from the final report of each trip.
 */
import { ArrowRight, Download, Send } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { personalTotals, personalTrip, type PersonalTrip } from '../../../shared/personalWallet';
import { buildPdf, PdfWriter } from '../../../shared/pdf';
import type { TripSnapshot } from '../../../shared/types';
import { PageHeader } from '../../components/AppShell';
import { toast } from '../../components/toast';
import { Button, Card, EmptyState, Segmented, Skeleton, cx } from '../../components/ui';
import { t } from '../../i18n';
import { http } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate, money } from '../../lib/format';
import { tripStore, useTrips } from '../../lib/store';
import type { PayRequest } from './PaySheet';

const PaySheet = lazy(() => import('./PaySheet'));

export default function PersonalWallet() {
  const { trips } = useTrips();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [snaps, setSnaps] = useState<TripSnapshot[] | null>(null);
  const [mode, setMode] = useState<'me' | 'couple'>('me');
  const [paying, setPaying] = useState<{ snap: TripSnapshot; req: PayRequest } | null>(null);
  const list = useMemo(() => (trips ?? []).filter((x) => !x.isDemo), [trips]);

  useEffect(() => {
    let alive = true;
    void Promise.all(list.map((x) => http.get<TripSnapshot>(`/trips/${x.id}/snapshot`).catch(() => null))).then(
      (r) => alive && setSnaps(r.filter(Boolean) as TripSnapshot[]),
    );
    return () => {
      alive = false;
    };
  }, [list]);

  const rows = useMemo(
    () =>
      (snaps ?? [])
        .map((s) => ({ snap: s, p: user ? personalTrip(s, user.id, mode) : null }))
        .filter((x): x is { snap: TripSnapshot; p: PersonalTrip } => !!x.p)
        .sort((a, b) => b.p.startDate.localeCompare(a.p.startDate)),
    [snaps, user, mode],
  );
  const hasPartner = (snaps ?? []).some((s) => s.travelers.some((x) => x.userId === user?.id && x.partnerId));
  const totals = personalTotals(rows.map((r) => r.p));
  const name = (s: TripSnapshot, id: string) => s.travelers.find((x) => x.id === id)?.name ?? '?';
  const open = rows.flatMap((r) => r.p.transfers.map((x) => ({ ...x, row: r })));

  async function openReport(id: string) {
    await tripStore.select(id);
    navigate('/abrechnung');
  }

  async function exportPdf() {
    const w = new PdfWriter();
    w.text({ x: w.left, text: (user?.displayName ?? '').toUpperCase(), size: 9, bold: true, gray: 0.45 });
    w.space(26);
    w.text({ x: w.left, text: t.myWallet.pdfTitle, size: 24, bold: true });
    w.space(30);
    for (const x of totals.totals) w.row(t.myWallet.total, money(x.minor, x.currency), { size: 14, bold: true });
    w.heading(t.myWallet.perTrip);
    for (const { p } of rows) {
      w.row(`${p.name} (${formatDate(p.startDate)} – ${formatDate(p.endDate)})`, money(p.consumedMinor, p.currency), { bold: true });
      w.row(t.myWallet.paid, money(p.paidMinor, p.currency), { size: 9, indent: 10, gray: 0.3 });
      w.row(t.myWallet.balance, `${p.balanceMinor > 0 ? '+' : ''}${money(p.balanceMinor, p.currency)}`, { size: 9, indent: 10, gray: 0.3 });
      w.rule(6);
    }
    if (totals.byCategory.length) {
      w.heading(t.myWallet.categories);
      for (const c of totals.byCategory) w.row(`${t.expenseCategories[c.category]} (${c.share} %)`, money(c.minor, c.currency));
    }
    const file = new File([buildPdf(w.pages, t.myWallet.pdfTitle)], 'TRAVIO-Meine-Reisekosten.pdf', { type: 'application/pdf' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: t.myWallet.pdfTitle });
        return;
      }
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return;
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    toast(t.success.saved);
  }

  return (
    <div>
      <PageHeader title={t.myWallet.title} eyebrow={mode === 'couple' ? t.myWallet.eyebrowCouple : t.myWallet.eyebrow}>
        {hasPartner && (
          <Segmented
            className="mt-5"
            value={mode}
            onChange={setMode}
            label={t.myWallet.title}
            options={[
              { value: 'me', label: t.myWallet.me },
              { value: 'couple', label: t.myWallet.couple },
            ]}
          />
        )}
      </PageHeader>
      <div className="space-y-3 px-safe pb-nav pt-4">
        {!snaps ? (
          <Skeleton className="h-40" />
        ) : rows.length === 0 ? (
          <EmptyState icon={<Send size={24} />} title={t.myWallet.empty} text={t.myWallet.emptyText} />
        ) : (
          <>
            {/* open amounts first */}
            {open.map((x) => (
              <div key={`${x.row.p.tripId}-${x.fromKey}-${x.toKey}`} className="rounded-[1.25rem] border border-warn/35 bg-warn-soft p-4">
                <p className="text-[15px] font-semibold">
                  {x.direction === 'pay'
                    ? t.myWallet.youOwe(name(x.row.snap, x.toTravelerId), money(x.amountMinor, x.row.p.currency))
                    : t.myWallet.youGet(name(x.row.snap, x.fromTravelerId), money(x.amountMinor, x.row.p.currency))}
                </p>
                <p className="mt-0.5 text-[13px] text-text-2">
                  {x.row.p.name} · {t.wallet.coupleTransfer(name(x.row.snap, x.fromTravelerId), name(x.row.snap, x.toTravelerId))}
                </p>
                {x.direction === 'pay' && (
                  <Button
                    className="mt-3"
                    size="sm"
                    icon={<Send size={15} />}
                    onClick={() => setPaying({ snap: x.row.snap, req: { fromTravelerId: x.fromTravelerId, toTravelerId: x.toTravelerId, amountMinor: x.amountMinor, purpose: [t.report.title] } })}
                  >
                    {t.wallet.payNow}
                  </Button>
                )}
              </div>
            ))}

            {/* total */}
            <Card className="p-5">
              <p className="text-[13px] text-text-3">{mode === 'couple' ? t.myWallet.totalCouple : t.myWallet.total}</p>
              {totals.totals.map((x) => (
                <div key={x.currency}>
                  <p className="mt-1 font-display text-[38px] font-semibold leading-none tabular">{money(x.minor, x.currency)}</p>
                  <p className="mt-2 text-[13px] text-text-3">{t.myWallet.summary(rows.length, x.days ? money(Math.round(x.minor / x.days), x.currency) : '–')}</p>
                </div>
              ))}
              <p className="mt-3 text-[12px] leading-snug text-text-3">{t.myWallet.hint}</p>
            </Card>

            {/* categories over all trips */}
            {totals.byCategory.length > 0 && (
              <Card className="p-4">
                <p className="mb-3 text-[13px] font-semibold text-text-2">{t.myWallet.categories}</p>
                <div className="space-y-2.5">
                  {totals.byCategory.slice(0, 6).map((c) => (
                    <div key={`${c.currency}-${c.category}`} className="flex items-center gap-3 text-[14px]">
                      <span className="w-28 shrink-0 truncate">{t.expenseCategories[c.category]}</span>
                      <span className="h-1.5 min-w-0 flex-1 rounded-full bg-surface-2">
                        <span className="block h-1.5 rounded-full bg-accent" style={{ width: `${Math.max(4, c.share)}%` }} />
                      </span>
                      <span className="w-10 shrink-0 text-right text-text-3 tabular">{c.share} %</span>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* one card per trip */}
            <p className="pt-2 text-[12px] font-semibold uppercase tracking-[0.14em] text-text-3">{t.myWallet.perTrip}</p>
            {rows.map(({ p }) => {
              const catSum = Object.values(p.byCategory).reduce((a, b) => a + (b ?? 0), 0) || 1;
              return (
                <button key={p.tripId} type="button" onClick={() => void openReport(p.tripId)} className="block w-full rounded-[1.25rem] border border-line bg-surface p-4 text-left">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{p.name}</span>
                      <span className="block text-[12px] text-text-3">
                        {formatDate(p.startDate)} – {formatDate(p.endDate)}
                      </span>
                    </span>
                    <span className="font-display text-[20px] font-semibold tabular">{money(p.consumedMinor, p.currency)}</span>
                  </div>
                  <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                    {Object.entries(p.byCategory)
                      .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
                      .map(([k, v], i) => (
                        <span key={k} className={cx('h-2', ['bg-accent', 'bg-accent/70', 'bg-accent/45', 'bg-accent/30', 'bg-accent/20', 'bg-accent/10'][i] ?? 'bg-accent/10')} style={{ width: `${((v ?? 0) / catSum) * 100}%` }} />
                      ))}
                  </div>
                  <p className="mt-2 flex items-center gap-1 text-[13px] text-text-2">
                    <span className="flex-1">
                      {t.myWallet.paid} {money(p.paidMinor, p.currency)} · {t.myWallet.balance} {p.balanceMinor > 0 ? '+' : ''}
                      {money(p.balanceMinor, p.currency)} · {p.transfers.length ? t.myWallet.openState : t.myWallet.settled}
                    </span>
                    <ArrowRight size={15} className="shrink-0 text-text-3" />
                  </p>
                </button>
              );
            })}

            <Button variant="secondary" block icon={<Download size={17} />} onClick={() => void exportPdf()}>
              {t.myWallet.pdf}
            </Button>
          </>
        )}
      </div>
      <Suspense fallback={null}>{paying && <PaySheet snap={paying.snap} req={paying.req} canRecord={paying.snap.trip.role !== 'viewer'} onClose={() => setPaying(null)} />}</Suspense>
    </div>
  );
}
