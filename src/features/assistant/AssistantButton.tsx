import { Sparkles } from 'lucide-react';
import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router';
import { cx } from '../../components/ui';
import { useTripState } from '../../lib/store';

const AssistantSheet = lazy(() => import('./AssistantSheet'));

/** No assistant where no trip is loaded, on maps and in the closing wizard. */
const HIDDEN = ['/route', '/reisen', '/abschluss', '/app-feedback', '/naechste-reise', '/freunde'];

// One sheet for the whole app, opened by the floating button.
let isOpen = false;
const listeners = new Set<() => void>();
const setOpen = (v: boolean) => {
  isOpen = v;
  listeners.forEach((l) => l());
};
const useOpen = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => isOpen,
  );

export function useAssistantAvailable() {
  const { view } = useTripState();
  const { pathname } = useLocation();
  return !!view && !HIDDEN.some((p) => pathname.startsWith(p));
}

/**
 * "Frag TRAVIO": small floating button bottom right above the tab bar (as before
 * 2.34). It slides away while scrolling down and comes back on scrolling up, at
 * the top and at the end of a page.
 */
function AssistantFab() {
  const available = useAssistantAvailable();
  const [hidden, setHidden] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    setHidden(false);
    let last = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const y = window.scrollY;
        const atEnd = window.innerHeight + y >= document.documentElement.scrollHeight - 24;
        if (y < 80 || atEnd) setHidden(false);
        else if (y > last + 6) setHidden(true);
        else if (y < last - 6) setHidden(false);
        last = y;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [pathname]);
  if (!available) return null;
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label="Frag TRAVIO"
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : undefined}
      data-print="hide"
      className={cx(
        'fixed z-30 grid h-12 w-12 place-items-center rounded-full border border-white/10 bg-accent text-accent-ink shadow-[0_10px_28px_-10px_var(--accent)] transition duration-200 active:scale-95 motion-reduce:transition-none',
        hidden && 'pointer-events-none translate-y-4 opacity-0',
      )}
      style={{ right: 'max(1rem, env(safe-area-inset-right))', bottom: 'calc(5.25rem + env(safe-area-inset-bottom))' }}
    >
      <Sparkles size={21} strokeWidth={2.2} />
    </button>
  );
}

/** Mounted once in the app shell: the floating button and the sheet it opens. */
export function AssistantHost() {
  const open = useOpen();
  return (
    <>
      <AssistantFab />
      <Suspense fallback={null}>{open && <AssistantSheet open onClose={() => setOpen(false)} />}</Suspense>
    </>
  );
}
