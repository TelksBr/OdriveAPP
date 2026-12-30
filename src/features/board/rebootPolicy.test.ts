import { describe, expect, test } from 'bun:test';
import { pathNeedsReboot, pathsNeedReboot } from './rebootPolicy';

describe('rebootPolicy', () => {
  test('does not require reboot for FFB, PSU/ramp, controller, and runtime motor tuning fields', () => {
    expect(pathNeedsReboot('sys.vbusdiv')).toBe(false);
    expect(pathNeedsReboot('axis.range')).toBe(false);
    expect(pathNeedsReboot('config.dc_bus_overvoltage_ramp_start')).toBe(false);
    expect(pathNeedsReboot('config.dc_bus_overvoltage_ramp_end')).toBe(false);
    expect(pathNeedsReboot('config.dc_bus_overvoltage_trip_level')).toBe(false);
    expect(pathNeedsReboot('config.dc_max_negative_current')).toBe(false);
    expect(pathNeedsReboot('axis0.motor.config.current_lim')).toBe(false);
    expect(pathNeedsReboot('axis0.motor.config.current_control_bandwidth')).toBe(false);
    expect(pathNeedsReboot('axis0.controller.config.spinout_electrical_power_threshold')).toBe(false);
    expect(pathNeedsReboot('axis0.encoder.config.bandwidth')).toBe(false);
    expect(
      pathsNeedReboot([
        'sys.vbusdiv',
        'config.dc_bus_overvoltage_ramp_start',
        'axis0.motor.config.current_lim',
      ]),
    ).toBe(false);
  });

  test('requires reboot only for hardware peripheral / DRV8301 / encoder-mode init fields', () => {
    expect(pathNeedsReboot('axis0.motor.config.requested_current_range')).toBe(true);
    expect(pathNeedsReboot('axis0.encoder.config.mode')).toBe(true);
    expect(pathNeedsReboot('axis0.encoder.config.cpr')).toBe(true);
    expect(pathNeedsReboot('axis0.encoder.config.abs_spi_cs_gpio_pin')).toBe(true);
    expect(pathNeedsReboot('config.enable_brake_resistor')).toBe(true);
    expect(
      pathsNeedReboot(['sys.vbusdiv', 'axis0.encoder.config.mode']),
    ).toBe(true);
  });
});
