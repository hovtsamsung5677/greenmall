import { describe, expect, it } from 'vitest';
import {
  isoToLocalDateTimeInput,
  isValidOptionalCtaUrl,
  isValidOptionalEmail,
  localDateTimeInputToIso,
  normalizeWebsite,
  parseOptionalSortOrder,
  parseSortOrderInput,
  slugify,
} from './adminValidation';

describe('adminValidation', () => {
  it('validates optional email addresses', () => {
    expect(isValidOptionalEmail('')).toBe(true);
    expect(isValidOptionalEmail('manager@example.com')).toBe(true);
    expect(isValidOptionalEmail('not-an-email')).toBe(false);
  });

  it('validates CTA urls', () => {
    expect(isValidOptionalCtaUrl('')).toBe(true);
    expect(isValidOptionalCtaUrl('/stores/cafe')).toBe(true);
    expect(isValidOptionalCtaUrl('https://example.com/sale')).toBe(true);
    expect(isValidOptionalCtaUrl('javascript:alert(1)')).toBe(false);
  });

  it('parses sortOrder strictly', () => {
    expect(parseSortOrderInput('10')).toBe(10);
    expect(parseSortOrderInput('0')).toBe(0);
    expect(parseSortOrderInput('')).toBeNull();
    expect(parseSortOrderInput('-1')).toBeNull();
    expect(parseSortOrderInput('1.5')).toBeNull();
    expect(parseSortOrderInput('1000001')).toBeNull();
  });

  it('treats empty optional sort order as zero', () => {
    expect(parseOptionalSortOrder('')).toBe(0);
    expect(parseOptionalSortOrder('  ')).toBe(0);
    expect(parseOptionalSortOrder('42')).toBe(42);
    expect(parseOptionalSortOrder('-1')).toBeNull();
    expect(parseOptionalSortOrder('abc')).toBeNull();
  });

  it('generates transliterated slugs from Russian names', () => {
    expect(slugify('Одежда и обувь')).toBe('odezhda-i-obuv');
    expect(slugify('  GREEN Coffee  ')).toBe('green-coffee');
    expect(slugify('!!!')).toBe('');
  });

  it('normalizes websites and rejects unsafe values', () => {
    expect(normalizeWebsite('')).toBe('');
    expect(normalizeWebsite('example.com')).toBe('https://example.com');
    expect(normalizeWebsite('https://example.com/shop')).toBe('https://example.com/shop');
    expect(normalizeWebsite('javascript:alert(1)')).toBeNull();
    expect(normalizeWebsite('just text')).toBeNull();
  });

  it('round-trips local datetime input and ISO string', () => {
    const iso = '2026-07-20T07:00:00.000Z';
    const local = isoToLocalDateTimeInput(iso);
    expect(localDateTimeInputToIso(local)).toBe(iso);
  });

  it('returns empty string for invalid iso value', () => {
    expect(isoToLocalDateTimeInput('not-a-date')).toBe('');
    expect(localDateTimeInputToIso('')).toBeNull();
  });
});
