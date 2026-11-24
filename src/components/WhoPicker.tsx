/**
 * "Wer ist dabei?": pick the people taking part. An empty selection means
 * everyone (the default, so the plan stays as it was for existing entries).
 */
import type { TravelerDto } from '../../shared/types';
import { t } from '../i18n';
import { cx } from './ui';

export default function WhoPicker({
  travelers,
  value,
  onChange,
  meId,
}: {
  travelers: readonly TravelerDto[];
  value: string[];
  onChange: (ids: string[]) => void;
  meId: string | null;
}) {
  const all = value.length === 0 || value.length === travelers.length;
  const me = travelers.find((x) => x.id === meId);
  const couple = me?.partnerId && travelers.some((x) => x.id === me.partnerId) ? [me.id, me.partnerId] : null;
  const same = (ids: string[]) => !all && ids.length === value.length && ids.every((id) => value.includes(id));
  const toggle = (id: string) => {
    const current = all ? [] : value;
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    onChange(next.length === travelers.length ? [] : next);
  };
  const quick = (label: string, active: boolean, ids: string[]) => (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onChange(ids)}
      className={cx('h-8 rounded-full px-3 text-[13px] font-semibold', active ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-text-2')}
    >
      {label}
    </button>
  );
  if (travelers.length < 2) return null;
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] font-semibold text-text-2">{t.who.title}</legend>
      <div className="mb-2 flex flex-wrap gap-2">
        {quick(t.who.all, all, [])}
        {couple && quick(t.who.us, same(couple), couple)}
        {me && quick(t.who.me, same([me.id]), [me.id])}
      </div>
      <div className="flex flex-wrap gap-2">
        {travelers.map((x) => {
          const on = !all && value.includes(x.id);
          return (
            <button
              key={x.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(x.id)}
              className={cx('inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-[14px] font-semibold', on ? 'border-transparent bg-text text-bg' : 'border-line bg-surface text-text-2')}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.color }} />
              {x.name}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-[12px] text-text-3">{all ? t.who.allHint : t.who.someHint(travelers.filter((x) => value.includes(x.id)).map((x) => x.name).join(', '))}</p>
    </fieldset>
  );
}

/** Small initials for the plan list ("everyone" shows nothing). */
export function WhoDots({ travelers, ids }: { travelers: readonly TravelerDto[]; ids?: string[] | null }) {
  if (!ids?.length || ids.length >= travelers.length) return null;
  const list = travelers.filter((x) => ids.includes(x.id));
  return (
    <span className="inline-flex items-center gap-1" aria-label={t.who.someHint(list.map((x) => x.name).join(', '))}>
      <span className="flex -space-x-1.5">
        {list.map((x) => (
          <span key={x.id} title={x.name} className="grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold text-[#101b33] ring-2 ring-surface" style={{ background: x.color }}>
            {x.name.slice(0, 1).toUpperCase()}
          </span>
        ))}
      </span>
      <span className="text-[12px] text-text-3">{list.map((x) => x.name).join(', ')}</span>
    </span>
  );
}
