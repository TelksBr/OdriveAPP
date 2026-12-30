import { describe, expect, test } from 'bun:test';
import { getFieldByPath } from './fieldCatalog';

describe('fieldCatalog v1.0.9 firmware compatibility', () => {
  test('allows MT6835 21-bit CPR (2097152)', () => {
    const cpr = getFieldByPath('axis0.encoder.config.cpr');
    expect(cpr).toBeDefined();
    expect(cpr!.max!).toBeGreaterThanOrEqual(2097152);
  });

  test('clamps FFB biquad filter Q fields to firmware 7-bit range (1..127)', () => {
    for (const path of ['fx.filterCfQ', 'fx.filterDaQ', 'fx.filterFrQ', 'fx.filterInQ']) {
      const field = getFieldByPath(path);
      expect(field).toBeDefined();
      expect(field!.min).toBe(1);
      expect(field!.max).toBe(127);
    }
  });

  test('exposes spinout electrical and mechanical power thresholds', () => {
    const elec = getFieldByPath('axis0.controller.config.spinout_electrical_power_threshold');
    const mech = getFieldByPath('axis0.controller.config.spinout_mechanical_power_threshold');
    expect(elec).toBeDefined();
    expect(mech).toBeDefined();
    expect(elec!.protocol).toBe('odrive');
    expect(mech!.protocol).toBe('odrive');
  });
});
