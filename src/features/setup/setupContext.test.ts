import { describe, expect, test } from 'bun:test';
import { getRecommendationsForStep, suggestedVbusdiv, type SetupContext } from './setupContext';

function ctx(partial: Partial<SetupContext>): SetupContext {
  return {
    probeVbusV: null,
    liveVbusV: null,
    multimeterVbusV: null,
    nominalVbusV: 24,
    vbusdiv: '19',
    firmware: null,
    hardware: null,
    encoderProfile: 'as5047',
    motorCalibrated: false,
    encoderReady: false,
    phaseResistance: null,
    phaseInductance: null,
    motorKt: null,
    motorCurrentLim: null,
    fieldValues: {},
    ...partial,
  };
}

describe('suggestedVbusdiv', () => {
  test('returns null when live already matches the multimeter', () => {
    expect(suggestedVbusdiv({ liveV: 24.05, expectedV: 24, currentDiv: 19 })).toBeNull();
  });

  test('scales the divider toward the measured voltage', () => {
    expect(suggestedVbusdiv({ liveV: 12, expectedV: 24, currentDiv: 19 })).toBe(38);
    expect(suggestedVbusdiv({ liveV: 48, expectedV: 24, currentDiv: 19 })).toBe(10);
  });

  test('clamps to 1–50', () => {
    expect(suggestedVbusdiv({ liveV: 1, expectedV: 48, currentDiv: 19 })).toBe(50);
  });
});

describe('recommendVbusCal', () => {
  test('suggests sys.vbusdiv when live and multimeter disagree', () => {
    const rec = getRecommendationsForStep(
      'vbusCal',
      ctx({ liveVbusV: 12, multimeterVbusV: 24, vbusdiv: '19', nominalVbusV: 24 }),
    );
    expect(rec?.values['sys.vbusdiv']).toBe('38');
    expect(rec?.items).toHaveLength(1);
  });

  test('does not offer a no-op apply when VBUS already matches', () => {
    const rec = getRecommendationsForStep(
      'vbusCal',
      ctx({ liveVbusV: 24, multimeterVbusV: 24, vbusdiv: '19', nominalVbusV: 24 }),
    );
    expect(rec?.values).toEqual({});
    expect(rec?.summaryKey).toBe('setupRecVbusNextPower');
  });
});

describe('recommendPower brake ramp safety margin', () => {
  test('leaves >= 2 V headroom above nominal PSU to prevent idle brake resistor heating', () => {
    for (const v of [24, 36]) {
      const rec = getRecommendationsForStep('power', ctx({ nominalVbusV: v }));
      const rampStart = Number(rec?.values['config.dc_bus_overvoltage_ramp_start']);
      const rampEnd = Number(rec?.values['config.dc_bus_overvoltage_ramp_end']);
      const ov = Number(rec?.values['config.dc_bus_overvoltage_trip_level']);
      expect(rampStart - v).toBeGreaterThanOrEqual(2.0);
      expect(rampEnd - rampStart).toBeGreaterThanOrEqual(2.0);
      expect(ov - rampEnd).toBeGreaterThanOrEqual(1.5);
    }
  });
});
