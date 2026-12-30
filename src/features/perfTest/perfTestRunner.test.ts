import { describe, expect, test } from 'bun:test';
import {
  chooseLaunchDirection,
  parseOdriveDecimalError,
} from './perfTestRunner';

describe('perfTestRunner helpers', () => {
  test('parses ODrive ASCII decimal error codes without hex misinterpretation', () => {
    expect(parseOdriveDecimalError('0')).toBe(0);
    expect(parseOdriveDecimalError('64')).toBe(64);
    expect(parseOdriveDecimalError('256')).toBe(256);
    expect(parseOdriveDecimalError('0x40')).toBe(0x40);
    expect(parseOdriveDecimalError(null)).toBe(0);
  });

  test('chooses launch direction opposite to the endstop reached in Phase 3', () => {
    // Reached +440° with CF +20% -> launch with -1 (opposite sign)
    expect(chooseLaunchDirection(+440, +1)).toBe(-1);
    // Reached -440° with CF +20% (inverted axis) -> still launch with -1 (opposite to push sign)
    expect(chooseLaunchDirection(-440, +1)).toBe(-1);
    // Reached -440° with CF -20% -> launch with +1
    expect(chooseLaunchDirection(-440, -1)).toBe(+1);
  });
});
