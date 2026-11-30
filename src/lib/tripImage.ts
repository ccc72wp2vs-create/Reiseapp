/**
 * One picture per trip, everywhere the same: own cover → first trip photo →
 * photo of the country (inspiration) → null (callers show a calm surface).
 */
import { COUNTRY_LIST, countryByIso } from '../../shared/countryList';
import { inspirationImage } from '../../shared/inspiration';
import type { TripSummaryDto } from '../../shared/types';
import { photoUrl } from './photos';

export const isoOf = (country: string | null) => countryByIso(country)?.iso ?? COUNTRY_LIST.find((c) => c.name === country)?.iso ?? null;

export function tripImage(trip: Pick<TripSummaryDto, 'id' | 'coverImageUrl' | 'coverPhotoId' | 'destinationCountry'>): string | null {
  return trip.coverImageUrl ?? (trip.coverPhotoId ? photoUrl(trip.id, trip.coverPhotoId) : null) ?? inspirationImage(isoOf(trip.destinationCountry));
}
