import { Sparkles } from 'lucide-react';
import { lazy, Suspense, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router';
import { cx } from '../../components/ui';
import { useTripState } from '../../lib/store';

const AssistantSheet = lazy(() => import('./AssistantSheet'));

/** No assistant where no trip is loaded, on maps and in the closing wizard. */
const HIDDEN = ['/route', '/reisen', '/abschluss', '/app-feedback', '/naechste-reise', '/freunde'];

// One sheet for the whole app; the header actions only open it.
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
 * "Frag TRAVIO" as a compact action in the page header (it used to float
 * above the tab bar, where it competed with the "+" and covered content).
 */
export function AssistantAction({ tone = 'default', className }: { tone?: 'default' | 'hero'; className?: string }) {
  const available = useAssistantAvailable();
  if (!available) return null;
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label="Frag TRAVIO"
      data-print="hide"
      className={cx(
        'grid h-10 w-10 shrink-0 place-items-center rounded-full transition active:scale-95',
        tone === 'hero' ? 'glass border border-white/15 text-text' : 'bg-accent-soft text-accent',
        className,
      )}
    >
      <Sparkles size={18} strokeWidth={2.2} />
    </button>
  );
}

/** Mounted once in the app shell. */
export function AssistantHost() {
  const open = useOpen();
  return <Suspense fallback={null}>{open && <AssistantSheet open onClose={() => setOpen(false)} />}</Suspense>;
}
