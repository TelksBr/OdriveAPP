import { describe, expect, test } from 'bun:test';
import {
  computeSeriesScale,
  findNearestSample,
  findWindowStartIndex,
} from './chartMath';
import type { TelemetrySample, TelemetrySeries } from './types';

const series: TelemetrySeries[] = [
  { key: 'vbus', label: 'VBUS', unit: 'V', color: '#60a5fa', axis: 'left', visible: true },
  { key: 'ibus', label: 'IBUS', unit: 'A', color: '#f59e0b', axis: 'right', visible: true },
];

describe('chartMath zero-allocation helpers', () => {
  const samples: TelemetrySample[] = [
    { t: 1000, vbus: 24.0, ibus: -2.0 },
    { t: 2000, vbus: 24.5, ibus: 1.0 },
    { t: 3000, vbus: 25.0, ibus: 4.0 },
    { t: 4000, vbus: 24.2, ibus: 0.5 },
  ];

  test('findWindowStartIndex binary-searches the first in-window sample', () => {
    expect(findWindowStartIndex(samples, 2500)).toBe(2);
    expect(findWindowStartIndex(samples, 1000)).toBe(0);
    expect(findWindowStartIndex(samples, 5000)).toBe(4);
    expect(findWindowStartIndex([], 1000)).toBe(0);
  });

  test('computeSeriesScale computes symmetric scale when crossing zero and padded scale otherwise', () => {
    const left = computeSeriesScale(samples, 0, [series[0]]);
    expect(left.min).toBeLessThan(24.0);
    expect(left.max).toBeGreaterThan(25.0);

    const right = computeSeriesScale(samples, 0, [series[1]]);
    expect(right.min).toBeCloseTo(-right.max, 6);
    expect(right.max).toBeGreaterThan(4.0);
  });

  test('findNearestSample binary-searches closest timestamp in window', () => {
    expect(findNearestSample(samples, 0, 2900)?.t).toBe(3000);
    expect(findNearestSample(samples, 2, 2100)?.t).toBe(3000);
    expect(findNearestSample(samples, 0, 1200)?.t).toBe(1000);
  });
});
