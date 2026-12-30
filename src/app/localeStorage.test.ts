import { describe, expect, test } from 'bun:test';
import { parseStoredLocale } from './localeStorage';

describe('parseStoredLocale', () => {
  test('accepts pt, en, and es locales', () => {
    expect(parseStoredLocale('pt')).toBe('pt');
    expect(parseStoredLocale('en')).toBe('en');
    expect(parseStoredLocale('es')).toBe('es');
  });

  test('returns null for unsupported or empty values', () => {
    expect(parseStoredLocale(null)).toBeNull();
    expect(parseStoredLocale('')).toBeNull();
    expect(parseStoredLocale('fr')).toBeNull();
  });
});
