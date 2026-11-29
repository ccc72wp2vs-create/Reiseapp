/**
 * Trip album: photos grouped by station. Editors add photos (scaled down on
 * the device), tap a photo to view it large, change caption/station or delete.
 */
import { ImagePlus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { destinationOn, sortDestinations } from '../../../shared/trip';
import type { PhotoDto, TripSnapshot } from '../../../shared/types';
import { toast } from '../../components/toast';
import { Button, SelectField, Sheet, TextField } from '../../components/ui';
import { t } from '../../i18n';
import { http } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { photoUrl, uploadPhoto } from '../../lib/photos';
import { tripStore, useOnline } from '../../lib/store';

/** Local date of a picture (file date) – inside the trip, else null. */
function fileDate(f: File, start: string, end: string): string | null {
  if (!f.lastModified) return null;
  const d = new Date(f.lastModified);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return iso >= start && iso <= end ? iso : null;
}

export function firstPhotoUrl(snap: TripSnapshot | null | undefined): string | null {
  const p = snap?.photos?.[0];
  return p && snap ? photoUrl(snap.trip.id, p.id) : null;
}

export default function PhotoAlbum({ snap, canEdit, today }: { snap: TripSnapshot; canEdit: boolean; today: string }) {
  const online = useOnline();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; all: number } | null>(null);
  const [open, setOpen] = useState<PhotoDto | null>(null);
  const photos = snap.photos ?? [];
  const tripId = snap.trip.id;
  const stops = sortDestinations(snap.destinations);
  const groups = [
    ...stops.map((d) => ({ key: d.id, name: d.name, items: photos.filter((p) => p.destinationId === d.id) })),
    { key: 'none', name: t.photos.noStation, items: photos.filter((p) => !p.destinationId || !stops.some((d) => d.id === p.destinationId)) },
  ].filter((g) => g.items.length);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files].slice(0, 30);
    setProgress({ done: 0, all: list.length });
    let ok = 0;
    for (const f of list) {
      try {
        const date = fileDate(f, snap.trip.startDate, snap.trip.endDate) ?? (today >= snap.trip.startDate && today <= snap.trip.endDate ? today : null);
        const dest = date ? (destinationOn(snap.destinations, date).current ?? destinationOn(snap.destinations, date).leaving) : null;
        await uploadPhoto(tripId, f, { date, destinationId: dest?.id ?? null });
        ok++;
      } catch (e) {
        toast.error(e);
      }
      setProgress({ done: ok, all: list.length });
    }
    setProgress(null);
    if (input.current) input.current.value = '';
    if (ok) toast(t.photos.uploaded(ok));
    await tripStore.refresh({ quiet: true });
  }

  return (
    <div>
      {photos.length === 0 && <p className="text-[14px] text-text-3">{t.photos.empty}</p>}
      {groups.map((g) => (
        <div key={g.key} className="mb-4">
          <p className="mb-2 text-[13px] font-semibold text-text-2">
            {g.name} <span className="font-normal text-text-3">· {t.photos.count(g.items.length)}</span>
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {g.items.map((p) => (
              <button key={p.id} type="button" onClick={() => setOpen(p)} className="relative aspect-square overflow-hidden rounded-xl bg-surface-2">
                <img src={photoUrl(tripId, p.id)} alt={p.caption ?? ''} loading="lazy" decoding="async" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      ))}
      {canEdit && (
        <>
          <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => void add(e.target.files)} />
          <Button variant="secondary" size="sm" icon={<ImagePlus size={16} />} loading={!!progress} disabled={!online || !!progress} onClick={() => input.current?.click()}>
            {progress ? t.photos.uploading(progress.done, progress.all) : t.photos.add}
          </Button>
          <p className="mt-2 text-[12px] text-text-3">{t.photos.hint}</p>
        </>
      )}
      {open && <PhotoSheet snap={snap} photo={open} canEdit={canEdit} onClose={() => setOpen(null)} />}
    </div>
  );
}

function PhotoSheet({ snap, photo, canEdit, onClose }: { snap: TripSnapshot; photo: PhotoDto; canEdit: boolean; onClose: () => void }) {
  const online = useOnline();
  const [caption, setCaption] = useState(photo.caption ?? '');
  const [dest, setDest] = useState(photo.destinationId ?? '');
  const [busy, setBusy] = useState(false);
  const tripId = snap.trip.id;
  const changed = caption !== (photo.caption ?? '') || dest !== (photo.destinationId ?? '');
  async function save() {
    setBusy(true);
    try {
      await tripStore.mutate(() => http.patch(`/trips/${tripId}/photos/${photo.id}`, { caption: caption.trim() || null, destinationId: dest || null }));
      onClose();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    try {
      await tripStore.mutate(() => http.del(`/trips/${tripId}/photos/${photo.id}`));
      toast(t.photos.deleted);
      onClose();
    } catch (e) {
      toast.error(e);
    }
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={photo.caption || t.photos.title}
      size="lg"
      footer={
        canEdit && changed ? (
          <Button block loading={busy} disabled={!online} onClick={save}>
            {t.common.save}
          </Button>
        ) : undefined
      }
    >
      <img src={photoUrl(tripId, photo.id)} alt={photo.caption ?? ''} className="max-h-[60dvh] w-full rounded-2xl bg-surface-2 object-contain" />
      <p className="mt-2 text-[13px] text-text-3">{t.photos.by(photo.authorName ?? '?', formatDate(photo.date ?? photo.createdAt.slice(0, 10)))}</p>
      {canEdit && (
        <div className="mt-4 space-y-3">
          <TextField label={t.photos.caption} optional maxLength={200} value={caption} onChange={(e) => setCaption(e.target.value)} />
          <SelectField label={t.photos.station} value={dest} onChange={(e) => setDest(e.target.value)}>
            <option value="">{t.photos.noStation}</option>
            {sortDestinations(snap.destinations).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </SelectField>
          <Button variant="ghost" icon={<Trash2 size={16} />} disabled={!online} onClick={remove}>
            {t.photos.delete}
          </Button>
        </div>
      )}
    </Sheet>
  );
}
