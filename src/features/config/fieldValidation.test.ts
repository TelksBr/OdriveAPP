import { describe, expect, test } from 'bun:test';
import { getFieldByPath } from './fieldCatalog';
import { checkBrakeRampSafety, validateFieldInput } from './fieldValidation';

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

  test('blocks dc_bus_overvoltage_ramp_start at or below live vbus_voltage', () => {
    const rampStart = getFieldByPath('config.dc_bus_overvoltage_ramp_start')!;
    const rampEnd = getFieldByPath('config.dc_bus_overvoltage_ramp_end')!;
    const fv = { vbus_voltage: '36.2', 'config.dc_bus_overvoltage_ramp_start': '38.5' };

    expect(validateFieldInput(rampStart, '35.5', fv)?.kind).toBe('ramp-below-vbus');
    expect(validateFieldInput(rampStart, '36.5', fv)?.kind).toBe('ramp-below-vbus');
    expect(validateFieldInput(rampStart, '38.5', fv)).toBeNull();

    expect(validateFieldInput(rampEnd, '36.0', fv)?.kind).toBe('ramp-below-vbus');
    expect(validateFieldInput(rampEnd, '38.0', fv)?.kind).toBe('ramp-end-below-start');
    expect(validateFieldInput(rampEnd, '41.0', fv)).toBeNull();
  });

  test('checkBrakeRampSafety blocks saving unsafe ramp against live VBUS', () => {
    expect(
      checkBrakeRampSafety({
        vbus_voltage: '36.2',
        'config.dc_bus_overvoltage_ramp_start': '35.5',
        'config.dc_bus_overvoltage_ramp_end': '36.5',
      })?.kind,
    ).toBe('ramp-below-vbus');

    expect(
      checkBrakeRampSafety({
        vbus_voltage: '36.2',
        'config.dc_bus_overvoltage_ramp_start': '38.5',
        'config.dc_bus_overvoltage_ramp_end': '41.0',
      }),
    ).toBeNull();
  });
});
