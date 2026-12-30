/**
 * Hardware-init ODrive parameters that only take effect during boot (`main()`,
 * `Motor::setup()`, `Encoder::setup()`, `HAL_GPIO_Init()`).
 *
 * All other parameters — FFB/OpenFFBoard, PSU voltage/ramp/current limits,
 * controller/spinout gains, motor current_lim/bandwidth/deadband, encoder
 * bandwidth/index_offset, FET thermistor — persist directly to Flash via
 * `sys.save!` + `sys.savenvm!` WITHOUT rebooting.
 */
export const REBOOT_REQUIRED_PATHS: ReadonlySet<string> = new Set([
  'config.enable_brake_resistor',
  'axis0.motor.config.requested_current_range',
  'axis0.motor.config.motor_type',
  'axis0.motor.config.pole_pairs',
  'axis0.encoder.config.mode',
  'axis0.encoder.config.cpr',
  'axis0.encoder.config.use_index',
  'axis0.encoder.config.abs_spi_cs_gpio_pin',
  'axis0.motor.motor_thermistor.config.enabled',
  'axis0.motor.motor_thermistor.config.gpio_pin',
  'axis0.motor.motor_thermistor.config.poly_coefficient_0',
  'axis0.motor.motor_thermistor.config.poly_coefficient_1',
  'axis0.motor.motor_thermistor.config.poly_coefficient_2',
  'axis0.motor.motor_thermistor.config.poly_coefficient_3',
]);

export function pathNeedsReboot(path: string): boolean {
  return REBOOT_REQUIRED_PATHS.has(path);
}

export function pathsNeedReboot(paths: Iterable<string>): boolean {
  for (const path of paths) {
    if (REBOOT_REQUIRED_PATHS.has(path)) {
      return true;
    }
  }
  return false;
}
