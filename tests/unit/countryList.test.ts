import { describe, expect, it } from 'vitest';
import { countryInfo, countryIso } from '../../shared/countries';
import { COUNTRY_LIST, flag, searchCountries } from '../../shared/countryList';
import { isSupportedCurrency } from '../../shared/money';

describe('country picker', () => {
  it('finds by name, alias and accent-insensitive', () => {
    expect(searchCountries('thai')[0].iso).toBe('TH');
    expect(searchCountries('bali')[0].iso).toBe('ID');
    expect(searchCountries('turkei')[0].iso).toBe('TR');
    expect(searchCountries('usa')[0].iso).toBe('US');
    expect(searchCountries('')).toEqual([]);
  });
  it('every entry has a supported currency and maps back to its ISO code', () => {
    for (const c of COUNTRY_LIST) {
      expect(isSupportedCurrency(c.currency), c.name).toBe(true);
      expect(countryIso(c.name), c.name).toBe(c.iso);
    }
    expect(countryInfo('Thailand').lang).toBe('th');
    expect(flag('TH')).toBe('🇹🇭');
  });
});
