/**
 * Trip photos: scaled down in the browser (max. 1600 px, JPEG) and stored
 * on the server; the album loads them on demand.
 */
import type { ApiErrorBody, PhotoDto } from '../../shared/types';
import { t } from '../i18n';
import { ApiError } from './api';

const MAX_SIDE = 1600;
const MAX_BYTES = 880_000;

export const photoUrl = (tripId: string, id: string) => `/api/v1/trips/${tripId}/photos/${id}/file`;

async function toJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  try {
    for (const q of [0.82, 0.72, 0.6, 0.5]) {
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', q));
      if (blob && blob.size <= MAX_BYTES) return blob;
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
  throw new ApiError(413, 'payload_too_large', t.photos.tooLarge);
}

export async function uploadPhoto(tripId: string, file: File, meta: { date: string | null; destinationId: string | null }): Promise<PhotoDto> {
  const body = await toJpeg(file);
  const q = new URLSearchParams();
  if (meta.date) q.set('date', meta.date);
  if (meta.destinationId) q.set('destinationId', meta.destinationId);
  let res: Response;
  try {
    res = await fetch(`/api/v1/trips/${tripId}/photos?${q}`, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'X-Travio-Csrf': '1', 'Content-Type': 'image/jpeg', Accept: 'application/json' },
      body,
    });
  } catch {
    throw new ApiError(0, 'network', t.errors.network);
  }
  const json = (await res.json().catch(() => null)) as ({ photo?: PhotoDto } & Partial<ApiErrorBody>) | null;
  if (!res.ok || !json?.photo) throw new ApiError(res.status, json?.error?.code ?? 'network', json?.error?.message ?? t.errors.generic);
  return json.photo;
}
