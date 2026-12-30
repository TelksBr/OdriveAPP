import { describe, expect, test } from 'bun:test';
import { getFieldByPath } from './fieldCatalog';
import { validateFieldInput } from './fieldValidation';

describe('validateFieldInput', () => {
  test('accepts valid numeric values within min/max', () => {
    const cpr = getFieldByPath('axis0.encoder.config.cpr')!;
    expect(validateFieldInput(cpr, '16384')).toBeNull();
    expect(validateFieldInput(cpr, '2097152')).toBeNull();

    const q = getFieldByPath('fx.filterCfQ')!;
    expect(validateFieldInput(q, '70')).toBeNull();
  });

  test('rejects out-of-range or non-numeric values for numeric fields', () => {
    const q = getFieldByPath('fx.filterCfQ')!;
    expect(validateFieldInput(q, '0')).not.toBeNull();
    expect(validateFieldInput(q, '128')).not.toBeNull();
    expect(validateFieldInput(q, 'abc')).not.toBeNull();
    expect(validateFieldInput(q, '70.5')).not.toBeNull();
  });

  test('allows empty string (not yet edited) and non-numeric field types', () => {
    const q = getFieldByPath('fx.filterCfQ')!;
    expect(validateFieldInput(q, '')).toBeNull();

    const mode = getFieldByPath('axis0.encoder.config.mode')!;
    expect(validateFieldInput(mode, '257')).toBeNull();
  });
});
