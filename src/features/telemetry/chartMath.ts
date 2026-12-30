import type { TelemetrySample, TelemetrySeries } from './types';

/** Binary search the first sample index whose timestamp >= minTime. */
export function findWindowStartIndex(samples: readonly TelemetrySample[], minTime: number): number {
  let lo = 0;
  let hi = samples.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (samples[mid].t < minTime) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/** Zero-allocation min/max scale computation across visible series in [startIdx, samples.length). */
export function computeSeriesScale(
  samples: readonly TelemetrySample[],
  startIdx: number,
  series: readonly TelemetrySeries[],
): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  const n = samples.length;
  for (let s = 0; s < series.length; s += 1) {
    const key = series[s].key;
    for (let i = startIdx; i < n; i += 1) {
      const value = samples[i][key];
      if (typeof value === 'number' && Number.isFinite(value)) {
        if (value < min) min = value;
        if (value > max) max = value;
      }
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return { min: -1, max: 1 };
  }
  if (min < 0 && max > 0) {
    const abs = Math.max(Math.abs(min), Math.abs(max), 0.5) * 1.1;
    return { min: -abs, max: abs };
  }
  const pad = Math.max((max - min) * 0.12, 0.5);
  min -= pad;
  max += pad;
  if (min === max) {
    min -= 1;
    max += 1;
  }
  return { min, max };
}

/** Binary search the sample nearest to targetT in [startIdx, samples.length). */
export function findNearestSample(
  samples: readonly TelemetrySample[],
  startIdx: number,
  targetT: number,
): TelemetrySample | null {
  const n = samples.length;
  if (startIdx >= n) {
    return null;
  }
  let lo = startIdx;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (samples[mid].t < targetT) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  if (lo > startIdx) {
    const prev = samples[lo - 1];
    const curr = samples[lo];
    return Math.abs(prev.t - targetT) <= Math.abs(curr.t - targetT) ? prev : curr;
  }
  return samples[lo];
}
