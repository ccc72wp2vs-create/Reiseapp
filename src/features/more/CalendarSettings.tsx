/**
 * Apple Kalender: subscribe to a personal, secret link. Bookings and
 * activities appear in the calendar and update by themselves.
 */
import { CalendarCheck, Copy, Link2Off } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from '../../components/toast';
import { Button, Card, ConfirmDialog } from '../../components/ui';
import { t } from '../../i18n';
import { http } from '../../lib/api';
import { useOnline } from '../../lib/store';

export function CalendarSettings() {
  const online = useOnline();
  const [active, setActive] = useState<boolean | null>(null);
  const [link, setLink] = useState<{ url: string; webcal: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);

  useEffect(() => {
    http
      .get<{ active: boolean }>('/calendar/feed')
      .then((r) => setActive(r.active))
      .catch(() => setActive(false));
  }, []);

  async function subscribe() {
    setBusy(true);
    try {
      const r = await http.post<{ url: string; webcal: string }>('/calendar/feed', {});
      setLink(r);
      setActive(true);
      // iPhone/Mac: opens Kalender's "Abonnieren" dialog directly.
      window.location.href = r.webcal;
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  }
  async function stop() {
    try {
      await http.del('/calendar/feed');
      setActive(false);
      setLink(null);
      setConfirmStop(false);
      toast(t.calendarFeed.stopped);
    } catch (e) {
      toast.error(e);
    }
  }

  return (
    <Card className="space-y-3 p-5">
      <p className="text-[14px] leading-snug text-text-2">{t.calendarFeed.text}</p>
      <p className="text-[12px] text-text-3">{t.calendarFeed.privacy}</p>
      <Button block icon={<CalendarCheck size={17} />} loading={busy} disabled={!online || active === null} onClick={subscribe}>
        {active ? t.calendarFeed.again : t.calendarFeed.subscribe}
      </Button>
      {active && !link && <p className="text-[12px] text-text-3">{t.calendarFeed.activeHint}</p>}
      {link && (
        <Button
          block
          variant="secondary"
          icon={<Copy size={16} />}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link.url);
              toast(t.common.copied);
            } catch {
              toast(t.errors.generic, 'error');
            }
          }}
        >
          {t.calendarFeed.copy}
        </Button>
      )}
      {active && (
        <Button block variant="ghost" icon={<Link2Off size={16} />} disabled={!online} onClick={() => setConfirmStop(true)}>
          {t.calendarFeed.stop}
        </Button>
      )}
      <ConfirmDialog open={confirmStop} title={t.calendarFeed.stopConfirm} message={t.calendarFeed.stopText} confirmLabel={t.calendarFeed.stop} onClose={() => setConfirmStop(false)} onConfirm={stop} />
    </Card>
  );
}
