/**
 * Endabrechnung: per couple (or person) what was paid and used, costs by
 * category and stop, the transfers still open (a suggestion) and those already
 * recorded – to share as text or print/PDF.
 */
import { ArrowRight, Check, Printer, Send, Share2 } from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { hasCouples } from '../../../shared/couples';
import { buildReport } from '../../../shared/report';
import type { TripSnapshot } from '../../../shared/types';
import { PageHeader, useTrip } from '../../components/AppShell';
import { toast } from '../../components/toast';
import { Button, Card, SectionTitle, Segmented, Skeleton, cx } from '../../components/ui';
import { t } from '../../i18n';
import { formatDate, money } from '../../lib/format';
import { buildPdf, PdfWriter } from '../../../shared/pdf';
import type { PayRequest } from './PaySheet';

const PaySheet = lazy(() => import('./PaySheet'));

export default function SettlementReportPage() {
  const { snap } = useTrip();
  if (!snap) return <Skeleton className="m-4 h-64" />;
  return <Report snap={snap} />;
}

function Report({ snap }: { snap: TripSnapshot }) {
  const { canEdit } = useTrip();
  const couples = hasCouples(snap.travelers);
  const [mode, setMode] = useState<'couples' | 'persons'>(couples ? 'couples' : 'persons');
  const report = useMemo(() => buildReport(snap, mode), [snap, mode]);
  const [paying, setPaying] = useState<PayRequest | null>(null);
  const base = report.baseCurrency;
  const name = (id: string) => snap.travelers.find((x) => x.id === id)?.name ?? '?';
  const label = (ids: string[]) => ids.map(name).join(' & ');
  const groupLabel = (key: string) => label(report.groups.find((g) => g.key === key)?.memberIds ?? [key]);
  const signed = (v: number) => `${v > 0 ? '+' : ''}${money(v, base)}`;
  const openSum = report.transfers.reduce((a, x) => a + x.amountMinor, 0);
  // Already recorded transfers (deposit returns are managed with their deposit).
  const done = useMemo(
    () => snap.settlements.filter((s) => !s.depositId).sort((a, b) => b.date.localeCompare(a.date)),
    [snap.settlements],
  );

  function asText() {
    const lines = [
      `${snap.trip.name} – ${t.report.title}`,
      `${t.report.total}: ${money(report.totalMinor, base)} (${t.report.expenses(report.expenseCount)})`,
      '',
      ...report.groups.flatMap((g) => [
        `${label(g.memberIds)}: ${t.report.paid} ${money(g.paidMinor, base)} · ${t.report.used} ${money(g.consumedMinor, base)} · ${t.report.balance} ${signed(g.balanceMinor)}`,
      ]),
      '',
      t.report.transfers + ':',
      ...(report.transfers.length
        ? report.transfers.map(
            (x) => `• ${groupLabel(x.fromKey)} → ${groupLabel(x.toKey)}: ${money(x.amountMinor, base)} (${t.report.suggestion(name(x.fromTravelerId), name(x.toTravelerId))})`,
          )
        : [`• ${snap.expenses.length ? t.wallet.allSettled : t.wallet.noExpensesYet}`]),
      ...(report.transfers.length ? [t.report.openSum(money(openSum, base))] : []),
      ...(done.length
        ? ['', t.report.done + ':', ...done.map((x) => `• ${name(x.fromTravelerId)} → ${name(x.toTravelerId)}: ${money(x.baseAmountMinor, base)} (${t.report.doneRow(formatDate(x.date))})`)]
        : []),
      '',
      t.report.byCategory + ':',
      ...report.byCategory.map((c) => `• ${t.expenseCategories[c.category]}: ${money(c.minor, base)}`),
      '',
      t.report.byStop + ':',
      ...report.byStop.map((s) => `• ${s.name || t.report.noStop}: ${money(s.minor, base)}`),
    ];
    return lines.join('\n');
  }

  /** Real PDF file (window.print does nothing in the installed iPhone app). */
  async function savePdf() {
    const w = new PdfWriter();
    w.text({ x: w.left, text: snap.trip.name.toUpperCase(), size: 9, bold: true, gray: 0.45 });
    w.space(26);
    w.text({ x: w.left, text: t.report.title, size: 24, bold: true });
    w.space(20);
    w.text({ x: w.left, text: `${formatDate(snap.trip.startDate)} – ${formatDate(snap.trip.endDate)} · ${mode === 'couples' ? t.wallet.viewCouples : t.wallet.viewPersons}`, size: 10, gray: 0.45 });
    w.space(30);
    w.row(t.report.total, money(report.totalMinor, base), { size: 14, bold: true });
    w.row(t.report.expenses(report.expenseCount), '', { size: 9, gray: 0.45 });

    w.heading(t.report.transfers);
    if (!report.transfers.length) w.row(snap.expenses.length ? t.wallet.allSettled : t.wallet.noExpensesYet, '');
    for (const x of report.transfers) {
      w.row(`${groupLabel(x.fromKey)} → ${groupLabel(x.toKey)}`, money(x.amountMinor, base), { bold: true });
      w.row(t.report.suggestion(name(x.fromTravelerId), name(x.toTravelerId)), '', { size: 9, gray: 0.45 });
    }
    if (report.transfers.length) w.row(t.report.openSum(money(openSum, base)), '', { size: 9, gray: 0.45 });
    if (done.length) {
      w.heading(t.report.done);
      for (const x of done) {
        w.row(`${name(x.fromTravelerId)} → ${name(x.toTravelerId)}`, money(x.baseAmountMinor, base));
        w.row(t.report.doneRow(formatDate(x.date)), '', { size: 9, gray: 0.45 });
      }
    }

    w.heading(mode === 'couples' ? t.report.perCouple : t.report.perPerson);
    for (const g of report.groups) {
      w.row(label(g.memberIds), `${t.report.balance} ${signed(g.balanceMinor)}`, { bold: true });
      w.row(t.report.paid, money(g.paidMinor, base), { size: 9, indent: 10, gray: 0.3 });
      w.row(t.report.used, money(g.consumedMinor, base), { size: 9, indent: 10, gray: 0.3 });
      if (g.settledOutMinor > 0 || g.settledInMinor > 0)
        w.row(t.report.settled, [g.settledOutMinor > 0 ? `-${money(g.settledOutMinor, base)}` : '', g.settledInMinor > 0 ? `+${money(g.settledInMinor, base)}` : ''].filter(Boolean).join(' '), { size: 9, indent: 10, gray: 0.3 });
      w.rule(6);
    }

    if (report.byCategory.length) {
      w.heading(t.report.byCategory);
      for (const c of report.byCategory) w.row(t.expenseCategories[c.category], money(c.minor, base));
    }
    if (report.byStop.length) {
      w.heading(t.report.byStop);
      for (const s of report.byStop) w.row(`${s.name || t.report.noStop}${s.nights > 0 ? ` (${t.report.perNight(money(Math.round(s.minor / s.nights), base))})` : ''}`, money(s.minor, base));
    }
    w.space(10);
    // simple word wrap for the footnote
    let line = '';
    for (const word of t.report.hint.split(' ')) {
      if ((line + ' ' + word).length > 105) {
        w.row(line, '', { size: 8, gray: 0.5 });
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    if (line) w.row(line, '', { size: 8, gray: 0.5 });

    const fileName = `${snap.trip.name.replace(/[^\p{L}\p{N}]+/gu, '-')}-Endabrechnung.pdf`;
    const file = new File([buildPdf(w.pages, `${snap.trip.name} – ${t.report.title}`)], fileName, { type: 'application/pdf' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `${snap.trip.name} – ${t.report.title}` });
        return;
      }
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return;
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  async function share() {
    const text = asText();
    try {
      if (navigator.share) await navigator.share({ title: `${snap.trip.name} – ${t.report.title}`, text });
      else {
        await navigator.clipboard.writeText(text);
        toast(t.report.copied);
      }
    } catch {
      /* cancelled */
    }
  }

  return (
    <div className="report-print">
      <PageHeader title={t.report.title} eyebrow={snap.trip.name}>
        <div className="mt-3 flex gap-2 print:hidden">
          <Button size="sm" variant="secondary" icon={<Printer size={16} />} onClick={() => void savePdf()}>
            {t.report.pdf}
          </Button>
          <Button size="sm" icon={<Share2 size={16} />} onClick={share}>
            {t.report.share}
          </Button>
        </div>
      </PageHeader>
      <div className="px-safe pb-nav">
        {couples && (
          <div className="mt-4 print:hidden">
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: 'couples', label: t.wallet.viewCouples },
                { value: 'persons', label: t.wallet.viewPersons },
              ]}
            />
          </div>
        )}

        <Card className="mt-4 p-5">
          <p className="text-[13px] text-text-3">{t.report.total}</p>
          <p className="mt-1 font-display text-[40px] font-semibold leading-none tabular">{money(report.totalMinor, base)}</p>
          <p className="mt-2 text-[13px] text-text-3">{t.report.expenses(report.expenseCount)}</p>
        </Card>

        <SectionTitle>{t.report.transfers}</SectionTitle>
        {report.transfers.length > 0 && <p className="-mt-1 mb-3 text-[13px] leading-snug text-text-3">{t.report.transfersHint}</p>}
        {report.transfers.length === 0 ? (
          snap.expenses.length ? (
            <Card className="p-5 text-center font-semibold text-success">{t.wallet.allSettled}</Card>
          ) : (
            <Card className="p-5 text-center text-text-2">{t.wallet.noExpensesYet}</Card>
          )
        ) : (
          <ul className="space-y-2.5">
            {report.transfers.map((x) => (
              <li key={`${x.fromKey}>${x.toKey}`} className="rounded-[1.25rem] border border-line bg-surface p-4">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{groupLabel(x.fromKey)}</span>
                  <ArrowRight size={16} className="shrink-0 text-accent" />
                  <span className="font-semibold">{groupLabel(x.toKey)}</span>
                  <span className="ml-auto font-display text-[19px] font-semibold tabular">{money(x.amountMinor, base)}</span>
                </div>
                <p className="mt-1 text-[13px] text-text-3">{t.report.suggestion(name(x.fromTravelerId), name(x.toTravelerId))}</p>
                <Button
                  className="mt-3 print:hidden"
                  size="sm"
                  icon={<Send size={15} />}
                  onClick={() =>
                    setPaying({ fromTravelerId: x.fromTravelerId, toTravelerId: x.toTravelerId, amountMinor: x.amountMinor, purpose: [t.report.title] })
                  }
                >
                  {t.wallet.payNow}
                </Button>
              </li>
            ))}
            {report.transfers.length > 1 && (
              <li className="px-1 pt-1 text-right text-[13px] font-semibold text-text-2 tabular">{t.report.openSum(money(openSum, base))}</li>
            )}
          </ul>
        )}

        {done.length > 0 && (
          <>
            <SectionTitle>{t.report.done}</SectionTitle>
            <ul className="overflow-hidden rounded-[1.25rem] border border-line bg-surface">
              {done.map((x) => (
                <li key={x.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-success-soft text-success">
                    <Check size={15} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold">
                      {name(x.fromTravelerId)} → {name(x.toTravelerId)}
                    </p>
                    <p className="text-[12px] text-text-3">{t.report.doneRow(formatDate(x.date))}</p>
                  </div>
                  <span className="font-semibold tabular">{money(x.baseAmountMinor, base)}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        <SectionTitle>{mode === 'couples' ? t.report.perCouple : t.report.perPerson}</SectionTitle>
        <div className="space-y-3">
          {report.groups.map((g) => (
            <Card key={g.key} className="p-5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-semibold">{label(g.memberIds)}</p>
                <p
                  className={cx(
                    'font-display text-[20px] font-semibold tabular',
                    g.balanceMinor > 0 ? 'text-success' : g.balanceMinor < 0 ? 'text-danger' : 'text-text-3',
                  )}
                >
                  {signed(g.balanceMinor)}
                </p>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[14px]">
                <dt className="text-text-3">{t.report.paid}</dt>
                <dd className="text-right font-semibold tabular">{money(g.paidMinor, base)}</dd>
                <dt className="text-text-3">{t.report.used}</dt>
                <dd className="text-right font-semibold tabular">{money(g.consumedMinor, base)}</dd>
                {(g.settledOutMinor > 0 || g.settledInMinor > 0) && (
                  <>
                    <dt className="text-text-3">{t.report.settled}</dt>
                    <dd className="text-right tabular">
                      {g.settledOutMinor > 0 && `−${money(g.settledOutMinor, base)}`} {g.settledInMinor > 0 && `+${money(g.settledInMinor, base)}`}
                    </dd>
                  </>
                )}
              </dl>
              {Object.keys(g.byCategory).length > 0 && (
                <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t border-line pt-3 text-[12px] text-text-3">
                  {Object.entries(g.byCategory)
                    .sort((a, b) => b[1] - a[1])
                    .map(([c, v]) => (
                      <span key={c}>
                        {t.expenseCategories[c as keyof typeof t.expenseCategories]} <span className="font-semibold text-text-2 tabular">{money(v, base)}</span>
                      </span>
                    ))}
                </div>
              )}
            </Card>
          ))}
        </div>

        {report.byCategory.length > 0 && <SectionTitle>{t.report.byCategory}</SectionTitle>}
        <Card className={cx('divide-y divide-line', !report.byCategory.length && 'hidden')}>
          {report.byCategory.map((c) => (
            <div key={c.category} className="flex items-center gap-3 p-4">
              <span className="flex-1">{t.expenseCategories[c.category]}</span>
              <span className="w-24 shrink-0">
                <span
                  className="block h-1.5 rounded-full bg-accent"
                  style={{ width: `${Math.max(4, (c.minor / Math.max(1, report.byCategory[0].minor)) * 100)}%` }}
                />
              </span>
              <span className="w-24 shrink-0 text-right font-semibold tabular">{money(c.minor, base)}</span>
            </div>
          ))}
        </Card>

        {report.byStop.length > 0 && <SectionTitle>{t.report.byStop}</SectionTitle>}
        <Card className={cx('divide-y divide-line', !report.byStop.length && 'hidden')}>
          {report.byStop.map((s) => (
            <div key={s.destinationId ?? 'none'} className="flex items-center gap-3 p-4">
              <span className="flex-1">
                {s.name || t.report.noStop}
                {s.nights > 0 && <span className="block text-[12px] text-text-3">{t.report.perNight(money(Math.round(s.minor / s.nights), base))}</span>}
              </span>
              <span className="font-semibold tabular">{money(s.minor, base)}</span>
            </div>
          ))}
        </Card>
        <p className="mt-4 text-[12px] text-text-3">{t.report.hint}</p>
      </div>
      <Suspense fallback={null}>{paying && <PaySheet snap={snap} req={paying} canRecord={canEdit} onClose={() => setPaying(null)} />}</Suspense>
    </div>
  );
}
