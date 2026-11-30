/**
 * "Reiseinspiration": horizontal 4:5 photo cards. Tap → plan a trip there
 * (existing wizard, country preselected). "Alle entdecken" → all destinations
 * plus the photo credits.
 */
import { useState } from 'react';
import { countryByIso } from '../../../../shared/countryList';
import type { InspirationItem } from '../../../../shared/inspiration';
import { Sheet } from '../../../components/ui';
import { t } from '../../../i18n';
import { haptic } from '../../../lib/haptics';

function PhotoCard({ item, onPick, className }: { item: InspirationItem; onPick: (iso: string) => void; className?: string }) {
  const name = countryByIso(item.iso)?.name ?? item.iso;
  return (
    <button
      type="button"
      onClick={() => {
        haptic();
        onPick(item.iso);
      }}
      aria-label={`${name} – ${item.tagline}`}
      className={`home2-press relative block aspect-[4/5] overflow-hidden rounded-[18px] bg-[var(--h-land)] text-left ${className ?? ''}`}
    >
      <img src={item.image} alt="" loading="lazy" decoding="async" width={640} height={800} className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#0f2335]/80 via-[#0f2335]/10 to-transparent" aria-hidden />
      {item.beenThere && (
        <span className="absolute left-3 top-3 rounded-full bg-white/85 px-2 py-0.5 text-[11px] font-semibold text-[#142d43] backdrop-blur-sm">{t.home2.beenThere}</span>
      )}
      <span className="absolute inset-x-3 bottom-3 text-white">
        <span className="block font-display text-[19px] font-semibold leading-tight">{name}</span>
        <span className="block text-[12px] text-white/80">{item.tagline}</span>
      </span>
    </button>
  );
}

export default function Inspiration({ items, onPick }: { items: InspirationItem[]; onPick: (iso: string) => void }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  return (
    <section aria-label={t.home2.inspiration}>
      <div className="mb-3 flex items-baseline justify-between px-safe">
        <h2 className="text-[20px] font-semibold tracking-[-0.01em]">{t.home2.inspiration}</h2>
        <button type="button" onClick={() => setAll(true)} className="text-[14px] font-semibold" style={{ color: 'var(--h-accent-ink)' }}>
          {t.home2.discoverAll}
        </button>
      </div>
      <div className="home2-carousel flex gap-3 overflow-x-auto px-safe pb-1">
        {items.map((x) => (
          <PhotoCard key={x.iso} item={x} onPick={onPick} className="w-[42%] max-w-[210px] shrink-0 sm:w-[30%]" />
        ))}
        <span className="w-1 shrink-0" aria-hidden />
      </div>
      <Sheet open={all} onClose={() => setAll(false)} title={t.home2.inspirationAll} size="lg">
        <p className="mb-4 text-[14px] text-text-2">{t.home2.inspirationHint}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {items.map((x) => (
            <PhotoCard
              key={x.iso}
              item={x}
              onPick={(iso) => {
                setAll(false);
                onPick(iso);
              }}
            />
          ))}
        </div>
        <details className="mt-6 text-[12px] text-text-3">
          <summary className="cursor-pointer font-semibold">{t.home2.credits}</summary>
          <ul className="mt-2 space-y-1.5">
            {items.map((x) => (
              <li key={x.iso}>
                {countryByIso(x.iso)?.name}: „{x.credit.title}“ – {x.credit.author},{' '}
                {x.credit.licenseUrl ? (
                  <a href={x.credit.licenseUrl} target="_blank" rel="noopener noreferrer" className="underline">
                    {x.credit.license}
                  </a>
                ) : (
                  x.credit.license
                )}
                ,{' '}
                <a href={x.credit.source} target="_blank" rel="noopener noreferrer" className="underline">
                  Wikimedia Commons
                </a>
                . Zugeschnitten und verkleinert.
              </li>
            ))}
          </ul>
        </details>
      </Sheet>
    </section>
  );
}
