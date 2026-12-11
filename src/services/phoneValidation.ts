import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js';

export interface CountryOption {
  code: CountryCode;
  name: string;
  dialCode: string;
}

const PRIORITY_COUNTRIES: CountryCode[] = ['IN', 'US', 'GB', 'AU', 'AE', 'SG', 'CA'];

let cachedCountryOptions: CountryOption[] | null = null;

export function getCountryOptions(): CountryOption[] {
  if (cachedCountryOptions) {
    return cachedCountryOptions;
  }

  const displayNames =
    typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
      ? new Intl.DisplayNames(['en'], { type: 'region' })
      : null;

  const all = getCountries().map((code) => ({
    code,
    name: displayNames?.of(code) ?? code,
    dialCode: `+${getCountryCallingCode(code)}`,
  }));

  const priorityIndex = new Map<CountryCode, number>(
    PRIORITY_COUNTRIES.map((code, idx) => [code, idx]),
  );

  all.sort((a, b) => {
    const pa = priorityIndex.get(a.code);
    const pb = priorityIndex.get(b.code);
    if (pa !== undefined && pb !== undefined) return pa - pb;
    if (pa !== undefined) return -1;
    if (pb !== undefined) return 1;
    return a.name.localeCompare(b.name);
  });

  cachedCountryOptions = all;
  return cachedCountryOptions;
}

export function validateAndNormalizePhone(
  rawPhone: string,
  countryCode: CountryCode = 'IN',
): { ok: true; e164: string } | { ok: false; message: string } {
  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return { ok: false, message: 'Phone number is required.' };
  }

  const parsed = parsePhoneNumberFromString(trimmed, countryCode);
  if (!parsed || !parsed.isValid()) {
    return {
      ok: false,
      message: 'Please enter a valid phone number for the selected country.',
    };
  }

  return { ok: true, e164: parsed.number };
}

export function splitE164ToCountryAndNational(
  e164OrRaw: string,
  fallbackCountry: CountryCode = 'IN',
): { countryCode: CountryCode; nationalNumber: string } {
  const trimmed = e164OrRaw.trim();
  if (!trimmed) {
    return { countryCode: fallbackCountry, nationalNumber: '' };
  }

  const parsed = parsePhoneNumberFromString(trimmed, fallbackCountry);
  if (parsed) {
    return {
      countryCode: parsed.country ?? fallbackCountry,
      nationalNumber: parsed.nationalNumber,
    };
  }

  return { countryCode: fallbackCountry, nationalNumber: trimmed };
}
