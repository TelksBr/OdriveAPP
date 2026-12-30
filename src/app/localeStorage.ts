import type { Locale } from '../i18n/messages';
import { APP_STORAGE_PREFIX } from './brand';

export function parseStoredLocale(value: string | null): Locale | null {
  return value === 'pt' || value === 'en' || value === 'es' ? value : null;
}

export function readStoredLocale(): Locale | null {
  if (typeof localStorage === 'undefined') {
    return null;
  }
  const value =
    localStorage.getItem(`${APP_STORAGE_PREFIX}-locale`) ??
    localStorage.getItem('odrive-wheel-locale');
  return parseStoredLocale(value);
}
