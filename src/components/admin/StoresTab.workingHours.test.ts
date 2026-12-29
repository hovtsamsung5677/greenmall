import { describe, expect, it } from 'vitest';
import { emptyWorkingHours, parseWorkingHours, serializeWorkingHours } from './storesTabHelpers';

const dayKeys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

describe('parseWorkingHours', () => {
  it('keeps all days open when no stored value exists', () => {
    const form = parseWorkingHours(null);

    expect(dayKeys.every((key) => form[key].open)).toBe(true);
  });

  it('marks days missing from the stored value as closed', () => {
    const form = parseWorkingHours({
      mon: { start: '10:00', end: '22:00' },
      tue: { start: '10:00', end: '22:00' },
      wed: { start: '10:00', end: '22:00' },
      thu: { start: '10:00', end: '22:00' },
    });

    expect(form.mon.open).toBe(true);
    expect(form.thu.open).toBe(true);
    expect(form.fri.open).toBe(false);
    expect(form.sat.open).toBe(false);
    expect(form.sun.open).toBe(false);
  });

  it('accepts a JSON string payload', () => {
    const form = parseWorkingHours(
      JSON.stringify({ mon: { from: '09:00', to: '21:00' } }),
    );

    expect(form.mon).toEqual({ open: true, from: '09:00', to: '21:00' });
    expect(form.tue.open).toBe(false);
  });

  it('closes a day whose entry has no time range', () => {
    const form = parseWorkingHours({ mon: { start: '10:00' } });

    expect(form.mon.open).toBe(false);
    expect(form.mon.from).toBe('10:00');
  });

  it('ignores malformed entries', () => {
    const form = parseWorkingHours({ mon: 'not-an-object', tue: [1, 2] });

    expect(form.mon.open).toBe(false);
    expect(form.tue.open).toBe(false);
  });
});

describe('serializeWorkingHours', () => {
  it('omits closed days so the stored payload matches the selection', () => {
    const form = emptyWorkingHours();
    form.fri.open = false;
    form.sat.open = false;
    form.sun.open = false;

    const serialized = serializeWorkingHours(form);

    expect(Object.keys(serialized ?? {}).sort()).toEqual(['mon', 'thu', 'tue', 'wed']);
  });

  it('returns undefined when no day is open', () => {
    const form = emptyWorkingHours();
    for (const key of dayKeys) form[key].open = false;

    expect(serializeWorkingHours(form)).toBeUndefined();
  });

  it('round-trips a Mon-Thu selection without reopening the weekend', () => {
    const form = emptyWorkingHours();
    form.fri.open = false;
    form.sat.open = false;
    form.sun.open = false;

    const reloaded = parseWorkingHours(serializeWorkingHours(form));

    expect(reloaded.fri.open).toBe(false);
    expect(reloaded.sat.open).toBe(false);
    expect(reloaded.sun.open).toBe(false);
    expect(reloaded.mon.open).toBe(true);
  });
});