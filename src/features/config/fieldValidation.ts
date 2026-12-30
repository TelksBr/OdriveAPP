import type { ConfigField } from './fieldCatalog';

export const RAMP_VBUS_MIN_MARGIN_V = 0.5;
export const RAMP_VBUS_RECOMMENDED_MARGIN_V = 1.0;

export type FieldValidationError =
  | { kind: 'not-a-number' }
  | { kind: 'not-an-integer' }
  | { kind: 'below-min'; min: number }
  | { kind: 'above-max'; max: number }
  | { kind: 'ramp-below-vbus'; vbusV: number; minSafeV: number }
  | { kind: 'ramp-end-below-start'; rampStartV: number };

function parseNum(raw: string | undefined): number {
  if (!raw) return NaN;
  const n = Number(raw.trim().split(/\s+/)[0]);
  return Number.isFinite(n) ? n : NaN;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function validateFieldInput(
  field: ConfigField,
  rawValue: string,
  fieldValues?: Record<string, string>,
): FieldValidationError | null {
  if (field.type !== 'int' && field.type !== 'float') {
    return null;
  }
  const trimmed = rawValue.trim();
  if (trimmed === '') {
    return null;
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    return { kind: 'not-a-number' };
  }
  if (field.type === 'int' && !Number.isInteger(num)) {
    return { kind: 'not-an-integer' };
  }
  if (field.min !== undefined && num < field.min) {
    return { kind: 'below-min', min: field.min };
  }
  if (field.max !== undefined && num > field.max) {
    return { kind: 'above-max', max: field.max };
  }

  // Live VBUS safety: refuse brake overvoltage ramp thresholds at or below live PSU voltage
  if (fieldValues) {
    const vbusV = parseNum(fieldValues['vbus_voltage']);
    if (Number.isFinite(vbusV) && vbusV > 5.0) {
      const minSafeV = round1(vbusV + RAMP_VBUS_RECOMMENDED_MARGIN_V);
      if (
        field.path === 'config.dc_bus_overvoltage_ramp_start' &&
        num <= vbusV + RAMP_VBUS_MIN_MARGIN_V
      ) {
        return { kind: 'ramp-below-vbus', vbusV: round1(vbusV), minSafeV };
      }
      if (field.path === 'config.dc_bus_overvoltage_ramp_end') {
        if (num <= vbusV + RAMP_VBUS_MIN_MARGIN_V) {
          return { kind: 'ramp-below-vbus', vbusV: round1(vbusV), minSafeV };
        }
        const rampStart = parseNum(fieldValues['config.dc_bus_overvoltage_ramp_start']);
        if (Number.isFinite(rampStart) && num <= rampStart) {
          return { kind: 'ramp-end-below-start', rampStartV: round1(rampStart) };
        }
      }
    }
  }

  return null;
}

/** Global save check: blocks saving a brake overvoltage ramp at/below live VBUS. */
export function checkBrakeRampSafety(fieldValues: Record<string, string>): FieldValidationError | null {
  const vbusV = parseNum(fieldValues['vbus_voltage']);
  if (!Number.isFinite(vbusV) || vbusV <= 5.0) {
    return null;
  }
  const rampStart = parseNum(fieldValues['config.dc_bus_overvoltage_ramp_start']);
  const rampEnd = parseNum(fieldValues['config.dc_bus_overvoltage_ramp_end']);
  const rampEnabledRaw = (fieldValues['config.enable_dc_bus_overvoltage_ramp'] ?? '').trim().toLowerCase();
  const rampEnabled = rampEnabledRaw === '' || rampEnabledRaw === 'true' || rampEnabledRaw === '1';

  if (!rampEnabled) {
    return null;
  }
  if (Number.isFinite(rampStart) && rampStart <= vbusV + RAMP_VBUS_MIN_MARGIN_V) {
    return {
      kind: 'ramp-below-vbus',
      vbusV: round1(vbusV),
      minSafeV: round1(vbusV + RAMP_VBUS_RECOMMENDED_MARGIN_V),
    };
  }
  if (Number.isFinite(rampStart) && Number.isFinite(rampEnd) && rampEnd <= rampStart) {
    return { kind: 'ramp-end-below-start', rampStartV: round1(rampStart) };
  }
  return null;
}

export function formatFieldValidationError(error: FieldValidationError): string {
  switch (error.kind) {
    case 'not-a-number':
      return 'Invalid number';
    case 'not-an-integer':
      return 'Must be an integer';
    case 'below-min':
      return `Min: ${error.min}`;
    case 'above-max':
      return `Max: ${error.max}`;
    case 'ramp-below-vbus':
      return `Must be > VBUS (${error.vbusV.toFixed(1)} V) — min ${error.minSafeV.toFixed(1)} V`;
    case 'ramp-end-below-start':
      return `Must be > ramp_start (${error.rampStartV.toFixed(1)} V)`;
  }
}
