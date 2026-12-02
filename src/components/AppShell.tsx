import { Archive, Briefcase, CalendarDays, ChevronLeft, Home, LayoutGrid, Plus, Wallet, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { AssistantAction, AssistantHost } from '../features/assistant/AssistantButton';
import { ROLE_RANK } from '../../shared/constants';
import type { TripSnapshot } from '../../shared/types';
import { t } from '../i18n';
import { useAuth } from '../lib/auth';
import { getSelectedTripId, overviewChosen, tripsList, tripStore, useTrips, useTripState } from '../lib/store';
import { SyncIndicator } from './SyncStatus';
import { QuickAddButton } from './QuickAdd';
import { WhatsNewOnUpdate } from './WhatsNew';
import { cx } from './ui';

const NAV = [
  { to: '/', label: t.nav.home, icon: Home, end: true },
  { to: '/plan', label: t.nav.plan, icon: CalendarDays },
  { to: '+', label: '', icon: Plus },
  { to: '/kasse', label: t.nav.wallet, icon: Wallet },
  { to: '/mehr', label: t.nav.more, icon: LayoutGrid },
];
/** Without a current trip Plan and Kasse would be empty: Reisen instead, "+" = new trip. */
const NAV_NO_TRIP = [
  { to: '/', label: t.nav.home, icon: Home, end: true },
  { to: '/reisen', label: t.nav.trips, icon: Briefcase },
  { to: '+', label: '', icon: Plus },
  { to: '/kasse', label: t.nav.wallet, icon: Wallet },
  { to: '/mehr', label: t.nav.more, icon: LayoutGrid },
];
const NewTripChooser = lazy(() => import('../features/nextplan/NewTripChooser'));

function NewTripPlus() {
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* 46 px visual (≈18 % smaller than the trip "+"), 56 px touch area. */}
      <button type="button" aria-label={t.nav.newTrip} onClick={() => setOpen(true)} className="group mx-auto -mt-4 grid h-14 w-14 place-items-center rounded-full">
        <span className="grid h-[46px] w-[46px] place-items-center rounded-full bg-accent text-accent-ink shadow-[0_6px_16px_-8px_var(--accent)] ring-[3px] ring-bg transition group-active:scale-95">
          <Plus size={23} strokeWidth={2.4} />
        </span>
      </button>
      <Suspense fallback={null}>{open && <NewTripChooser onClose={() => setOpen(false)} />}</Suspense>
    </>
  );
}

/** Picks the most relevant trip: ongoing → next upcoming → most recent. */
export { pickDefaultTrip, bootTrip } from '../../shared/bootTrip';
import { bootTrip, pickDefaultTrip } from '../../shared/bootTrip';

export function AppShell() {
  const { trips } = useTrips();
  const location = useLocation();
  const [booted, setBooted] = useState(false);

  useEffect(() => {
    void (async () => {
      // Fast start: open the trip from the cached list right away (its cached
      // snapshot shows instantly), refresh the list in the background.
      const cached = await tripsList.cached();
      if (cached?.length) {
        const id = bootTrip(cached, getSelectedTripId(), overviewChosen());
        const opening = tripStore.select(id);
        setBooted(true);
        const list = await tripsList.load();
        await opening;
        // Only correct the choice if the user has not switched meanwhile.
        const fresh = bootTrip(list, id, overviewChosen());
        if (tripStore.get().tripId === id && fresh !== id) await tripStore.select(fresh);
        return;
      }
      const list = await tripsList.load();
      await tripStore.select(bootTrip(list, getSelectedTripId(), overviewChosen()));
      setBooted(true);
    })();
  }, []);

  // Keep the selected trip valid when the list changes (e.g. after deletion).
  useEffect(() => {
    if (!booted || !trips) return;
    const cur = tripStore.get().tripId;
    if (cur && !trips.some((x) => x.id === cur)) void tripStore.select(pickDefaultTrip(trips));
    if (!cur && trips.length && !overviewChosen()) void tripStore.select(pickDefaultTrip(trips));
  }, [trips, booted]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl">
      <div className="statusbar-backdrop" aria-hidden />
      <SyncIndicator />
      <main className="pb-nav">
        <TripGuard />
      </main>
      <AssistantHost />
      <ArchivedTripBar />
      <BottomNav />
      <WhatsNewOnUpdate />
    </div>
  );
}

/** Pages that work without an open trip; all others need one. */
const NO_TRIP_PATHS = ['/', '/reisen', '/kasse', '/mehr', '/einstellungen', '/installieren', '/naechste-reise', '/freunde'];

/** Instead of an endless skeleton on trip pages when no trip is open. */
function TripGuard() {
  const { tripId } = useTripState();
  const { trips } = useTrips();
  const { pathname } = useLocation();
  if (!trips || tripId || NO_TRIP_PATHS.includes(pathname))
    return (
      // Keyed by path: each page fades in softly (query changes on the same page do not).
      <div key={pathname} className="animate-page">
        <Outlet />
      </div>
    );
  return (
    <div className="px-safe pt-safe">
      <div className="mx-auto max-w-sm pt-24 text-center">
        <p className="font-display text-[26px] font-semibold">{t.noTripGuard.title}</p>
        <p className="mt-2 text-[15px] leading-snug text-text-2">{t.noTripGuard.text}</p>
        <div className="mt-6 flex justify-center gap-2">
          <NavLink to="/" className="inline-flex h-11 items-center rounded-full bg-accent px-5 font-semibold text-accent-ink">
            {t.noTripGuard.home}
          </NavLink>
          <NavLink to="/reisen" className="inline-flex h-11 items-center rounded-full border border-line bg-surface px-5 font-semibold">
            {t.noTripGuard.pick}
          </NavLink>
        </div>
      </div>
    </div>
  );
}

/**
 * Looking into an archived trip (e.g. its recap): a small bar above the tab
 * bar leads back out to the home screen without a trip.
 */
function ArchivedTripBar() {
  const { tripId, view } = useTripState();
  const navigate = useNavigate();
  const trip = (view as TripSnapshot | null)?.trip;
  if (!tripId || !trip?.archivedAt) return null;
  return (
    <div
      data-print="hide"
      className="glass fixed z-30 flex h-11 items-center gap-2 rounded-full border border-line pl-4 pr-1 shadow-card animate-fade"
      style={{ left: 'max(1rem, env(safe-area-inset-left))', bottom: 'calc(5.5rem + env(safe-area-inset-bottom))', maxWidth: 'calc(100% - 6rem)' }}
    >
      <Archive size={16} className="shrink-0 text-text-3" />
      <span className="min-w-0 truncate text-[13px] text-text-2">{t.archivedBar.text}</span>
      <button
        type="button"
        onClick={() => {
          // Navigate first: once the trip is closed this bar unmounts and could not navigate any more.
          navigate('/');
          void tripStore.showOverview();
        }}
        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-accent-soft px-3 text-[13px] font-semibold text-accent"
      >
        <X size={14} /> {t.archivedBar.close}
      </button>
    </div>
  );
}

function BottomNav() {
  const { tripId } = useTripState();
  const { trips } = useTrips();
  const noTrip = !!trips && !tripId;
  const items = noTrip ? NAV_NO_TRIP : NAV;
  return (
    <nav aria-label={t.nav.main} className={cx('fixed inset-x-0 bottom-0 z-40 border-t border-line', noTrip ? 'nav-calm' : 'glass')}>
      <ul className="mx-auto flex max-w-3xl items-stretch justify-around px-2 pt-1.5" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 0.5rem)' }}>
        {items.map(({ to, label, icon: Icon, end }) =>
          to === '+' ? (
            <li key="plus" className="flex flex-1 items-start justify-center">
              {noTrip ? <NewTripPlus /> : <QuickAddButton />}
            </li>
          ) : (
          <li key={to} className="flex-1">
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                cx(
                  'group flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl text-[11px] font-semibold tracking-wide transition',
                  isActive ? 'text-accent' : 'text-text-3 hover:text-text-2',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className={cx('grid h-8 w-12 place-items-center rounded-full transition', isActive && 'bg-accent-soft')}>
                    <Icon size={21} strokeWidth={isActive ? 2.4 : 2} />
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          </li>
          ),
        )}
      </ul>
    </nav>
  );
}

/** Convenience hook for pages that need the current trip. */
export function useTrip() {
  const state = useTripState();
  const { user } = useAuth();
  const snap = state.view as TripSnapshot | null;
  const role = snap?.trip.role ?? 'viewer';
  const me = snap?.travelers.find((x) => x.userId === user?.id) ?? null;
  return {
    state,
    snap,
    user,
    canEdit: ROLE_RANK[role] >= ROLE_RANK.editor,
    isOwner: role === 'owner',
    me,
  };
}

/** Tab roots have no back arrow; every other page leads back. */
const ROOT_PATHS = ['/', '/plan', '/kasse', '/mehr', '/reisen'];

export function PageHeader({ title, eyebrow, action, children }: { title: string; eyebrow?: ReactNode; action?: ReactNode; children?: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const sub = !ROOT_PATHS.includes(pathname);
  const back = () => {
    // Deep link without history: back to "Mehr", where the sub pages live.
    if (window.history.length > 1 && (window.history.state as { idx?: number } | null)?.idx) navigate(-1);
    else navigate('/mehr');
  };
  return (
    <header className="px-safe pt-safe">
      {/* utility row: back · eyebrow · Frag TRAVIO */}
      <div className="flex min-h-10 items-center gap-1 pt-1">
        {sub && (
          <button type="button" onClick={back} aria-label={t.common.back} data-print="hide" className="-ml-2.5 grid h-10 w-10 shrink-0 place-items-center rounded-full text-text-2 active:bg-surface-2">
            <ChevronLeft size={22} />
          </button>
        )}
        <div className="min-w-0 flex-1 truncate text-[13px] font-semibold uppercase tracking-[0.14em] text-text-3">{eyebrow}</div>
        <AssistantAction />
      </div>
      <div className="flex items-end justify-between gap-3 pt-1">
        <h1 className="min-w-0 font-display text-[32px] font-semibold leading-[1.08]">{title}</h1>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </div>
      {children}
    </header>
  );
}
