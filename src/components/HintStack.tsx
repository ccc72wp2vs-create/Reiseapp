/**
 * "Jetzt wichtig": hints in order of urgency, only the first `max` visible,
 * the rest behind "N weitere Hinweise". Children may render nothing – empty
 * slots are skipped, so each hint keeps its own show/hide logic.
 */
import { ChevronDown } from 'lucide-react';
import { Children, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';
import { cx } from './ui';

export function HintStack({ children, max = 2, className }: { children: ReactNode; max?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [total, setTotal] = useState(0);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const apply = () => {
      let n = 0;
      for (const el of Array.from(root.children) as HTMLElement[]) {
        if (!el.dataset.hint) continue;
        const filled = el.childElementCount > 0;
        el.hidden = !filled || (!expanded && n >= max);
        if (filled) n++;
      }
      setTotal(n);
    };
    apply();
    // Hints can hide themselves (e.g. dismissed) without this component re-rendering.
    const mo = new MutationObserver(apply);
    for (const el of Array.from(root.children)) mo.observe(el, { childList: true });
    return () => mo.disconnect();
  });

  return (
    <div ref={ref} className={cx('hint-stack', total === 0 && 'hidden', className)} aria-label={t.home.nowTitle} role="region">
      {Children.toArray(children).map((c, i) => (
        <div key={i} data-hint="1">
          {c}
        </div>
      ))}
      {total > max && (
        <button type="button" onClick={() => setExpanded(!expanded)} className="mx-auto flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-text-2">
          {expanded ? t.home.nowLess : t.home.nowMore(total - max)}
          <ChevronDown size={15} className={cx('transition', expanded && 'rotate-180')} />
        </button>
      )}
    </div>
  );
}
