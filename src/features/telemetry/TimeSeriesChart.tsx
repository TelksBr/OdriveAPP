import { memo, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useAppLocale } from '../../app/AppState';
import { translate } from '../../i18n/messages';
import type { Locale } from '../../i18n/messages';
import { computeSeriesScale, findNearestSample, findWindowStartIndex } from './chartMath';
import type { TelemetrySample, TelemetrySeries } from './types';

interface TimeSeriesChartProps {
  title: string;
  samples: TelemetrySample[];
  series: TelemetrySeries[];
  windowMs?: number;
  height?: number;
  compact?: boolean;
  locale?: Locale;
  /** Canvas repaint cap — matches chart Hz in observe mode. */
  drawHz?: number;
  onToggleSeries?: (key: keyof TelemetrySample) => void;
}

interface ChartLayout {
  width: number;
  height: number;
  padL: number;
  padR: number;
  padT: number;
  padB: number;
  plotW: number;
  plotH: number;
}

interface ChartHover {
  sample: TelemetrySample;
  x: number;
  offsetMs: number;
}

export const TimeSeriesChart = memo(function TimeSeriesChart({
  title,
  samples,
  series,
  windowMs = 60_000,
  height = 280,
  compact = false,
  locale: localeProp,
  drawHz = 20,
  onToggleSeries,
}: TimeSeriesChartProps) {
  const locale = useAppLocale(localeProp);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [localSeries, setLocalSeries] = useState<TelemetrySeries[]>(series);
  const [hover, setHover] = useState<ChartHover | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ left: number; top: number } | null>(null);
  const hoverRef = useRef<ChartHover | null>(null);
  const samplesRef = useRef(samples);
  const localSeriesRef = useRef(localSeries);
  const drawPendingRef = useRef(false);
  const hoverRafRef = useRef<number | null>(null);
  const pendingPointerRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const lastDrawRef = useRef(0);

  hoverRef.current = hover;
  samplesRef.current = samples;
  localSeriesRef.current = localSeries;

  useEffect(() => {
    setLocalSeries(series);
  }, [series]);

  const paintNow = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const layout = getChartLayout(canvas, compact);
    const currentSamples = samplesRef.current;
    const currentSeries = localSeriesRef.current;
    const now = currentSamples.at(-1)?.t ?? performance.now();
    const startIdx = findWindowStartIndex(currentSamples, now - windowMs);
    const visible = currentSeries.filter((item) => item.visible);
    const leftSeries = visible.filter((item) => item.axis === 'left');
    const rightSeries = visible.filter((item) => item.axis === 'right');
    const leftScale = computeSeriesScale(currentSamples, startIdx, leftSeries);
    const rightScale = computeSeriesScale(currentSamples, startIdx, rightSeries);
    drawChart(
      canvas,
      currentSamples,
      startIdx,
      visible,
      now,
      windowMs,
      compact,
      locale,
      layout,
      leftScale,
      rightScale,
      hoverRef.current,
    );
    lastDrawRef.current = performance.now();
  }, [compact, locale, windowMs]);

  // Repaint cleanly whenever the chart container resizes (sidebar/window resize)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    let rafId = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(paintNow);
    });
    observer.observe(stage);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [paintNow]);

  const sampleTick = samples.length > 0 ? `${samples.length}:${samples[samples.length - 1]?.t ?? 0}` : '0';

  useEffect(() => {
    if (!canvasRef.current) {
      return undefined;
    }

    const DRAW_INTERVAL_MS = 1000 / Math.max(drawHz, 1);

    function paint() {
      drawPendingRef.current = false;
      paintNow();
    }

    let timerId = 0;
    let rafId = 0;
    if (!drawPendingRef.current) {
      drawPendingRef.current = true;
      const elapsed = performance.now() - lastDrawRef.current;
      const delay = Math.max(0, DRAW_INTERVAL_MS - elapsed);
      timerId = window.setTimeout(() => {
        rafId = requestAnimationFrame(paint);
      }, delay);
    }

    return () => {
      if (timerId) window.clearTimeout(timerId);
      if (rafId) cancelAnimationFrame(rafId);
      drawPendingRef.current = false;
    };
  }, [drawHz, localSeries, paintNow, sampleTick]);

  useEffect(() => {
    return () => {
      if (hoverRafRef.current !== null) {
        cancelAnimationFrame(hoverRafRef.current);
      }
    };
  }, []);

  function toggle(key: keyof TelemetrySample) {
    setLocalSeries((prev) =>
      prev.map((item) => (item.key === key ? { ...item, visible: !item.visible } : item)),
    );
    onToggleSeries?.(key);
  }

  function handleMouseMove(event: MouseEvent<HTMLCanvasElement>) {
    pendingPointerRef.current = { clientX: event.clientX, clientY: event.clientY };
    if (hoverRafRef.current !== null) {
      return;
    }
    hoverRafRef.current = requestAnimationFrame(() => {
      hoverRafRef.current = null;
      const pointer = pendingPointerRef.current;
      const canvas = canvasRef.current;
      const stage = stageRef.current;
      const currentSamples = samplesRef.current;
      if (!pointer || !canvas || !stage || currentSamples.length < 2) {
        hoverRef.current = null;
        setHover(null);
        setTooltipPos(null);
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const x = pointer.clientX - rect.left;
      const layout = getChartLayout(canvas, compact);
      if (x < layout.padL || x > layout.padL + layout.plotW) {
        hoverRef.current = null;
        setHover(null);
        setTooltipPos(null);
        paintNow();
        return;
      }

      const now = currentSamples.at(-1)?.t ?? performance.now();
      const startIdx = findWindowStartIndex(currentSamples, now - windowMs);
      const fraction = (x - layout.padL) / layout.plotW;
      const targetT = now - windowMs * (1 - fraction);
      const sample = findNearestSample(currentSamples, startIdx, targetT);
      if (!sample) {
        hoverRef.current = null;
        setHover(null);
        setTooltipPos(null);
        paintNow();
        return;
      }

      const nextHover: ChartHover = { sample, x, offsetMs: now - sample.t };
      hoverRef.current = nextHover;
      setHover(nextHover);

      const stageRect = stage.getBoundingClientRect();
      const tooltipW = 168;
      const tooltipH = 96;
      let left = pointer.clientX - stageRect.left + 14;
      let top = pointer.clientY - stageRect.top - 12;
      if (left + tooltipW > stageRect.width - 4) {
        left = pointer.clientX - stageRect.left - tooltipW - 14;
      }
      if (top + tooltipH > stageRect.height - 4) {
        top = stageRect.height - tooltipH - 4;
      }
      if (top < 4) {
        top = 4;
      }
      setTooltipPos({ left, top });
      paintNow();
    });
  }

  function handleMouseLeave() {
    pendingPointerRef.current = null;
    if (hoverRafRef.current !== null) {
      cancelAnimationFrame(hoverRafRef.current);
      hoverRafRef.current = null;
    }
    hoverRef.current = null;
    setHover(null);
    setTooltipPos(null);
    paintNow();
  }

  const windowLabel = windowMs >= 60_000
    ? `${windowMs / 60_000} min`
    : `${windowMs / 1000} s`;

  const visibleSeries = useMemo(() => localSeries.filter((item) => item.visible), [localSeries]);

  return (
    <section className={compact ? 'chart-card compact' : 'chart-card'}>
      <header>
        <h3>{title}</h3>
        {!compact && (
          <span style={{ color: 'var(--muted-2)', fontSize: 11, marginLeft: 6 }}>
            {windowLabel}
          </span>
        )}
        <div className="chart-legend">
          {localSeries.map((item) => {
            const latest = latestValue(samples, item.key);
            return (
              <button
                key={String(item.key)}
                type="button"
                onClick={() => toggle(item.key)}
                title={item.visible ? translate(locale, 'chartHideSeries') : translate(locale, 'chartShowSeries')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  background: 'transparent',
                  border: 'none',
                  padding: '2px 4px',
                  borderRadius: 4,
                  cursor: 'pointer',
                  color: item.visible ? item.color : 'var(--muted-2)',
                  fontSize: compact ? 10 : 11,
                  textDecoration: item.visible ? 'none' : 'line-through',
                  opacity: item.visible ? 1 : 0.5,
                }}
              >
                <span
                  style={{
                    display: 'inline-block',
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: item.visible ? item.color : 'var(--muted-2)',
                    flexShrink: 0,
                  }}
                />
                {item.label}
                {item.visible && latest !== null && (
                  <span style={{ color: 'var(--muted)', fontFamily: 'var(--mono)' }}>
                    {formatValue(latest, item.unit)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      <div className="chart-stage" ref={stageRef}>
        <canvas
          ref={canvasRef}
          style={{ height }}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
        />
        {hover && tooltipPos && (
          <div className="chart-tooltip" style={{ left: tooltipPos.left, top: tooltipPos.top }}>
            <div className="chart-tooltip-time">
              {formatHoverTime(hover.offsetMs, locale)}
            </div>
            {visibleSeries.map((item) => {
              const value = hover.sample[item.key];
              if (typeof value !== 'number' || !Number.isFinite(value)) {
                return null;
              }
              return (
                <div key={String(item.key)} className="chart-tooltip-row">
                  <span className="chart-tooltip-dot" style={{ background: item.color }} />
                  <span className="chart-tooltip-label">{item.label}</span>
                  <span className="chart-tooltip-value">{formatValue(value, item.unit)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
});

function getChartLayout(canvas: HTMLCanvasElement, compact: boolean): ChartLayout {
  const width = canvas.clientWidth || 800;
  const height = canvas.clientHeight || 280;
  const padL = compact ? 52 : 68;
  const padR = compact ? 52 : 68;
  const padT = compact ? 14 : 20;
  const padB = compact ? 18 : 26;
  return {
    width,
    height,
    padL,
    padR,
    padT,
    padB,
    plotW: width - padL - padR,
    plotH: height - padT - padB,
  };
}

function drawChart(
  canvas: HTMLCanvasElement,
  samples: readonly TelemetrySample[],
  startIdx: number,
  visible: readonly TelemetrySeries[],
  now: number,
  windowMs: number,
  compact: boolean,
  locale: import('../../i18n/messages').Locale,
  layout: ChartLayout,
  leftScale: { min: number; max: number },
  rightScale: { min: number; max: number },
  hover: ChartHover | null,
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const { width, height, padL, padT, plotW, plotH } = layout;
  const targetW = Math.round(width * dpr);
  const targetH = Math.round(height * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  if (plotW <= 0 || plotH <= 0) {
    return;
  }

  const leftUnit = axisUnit(visible, 'left');
  const rightUnit = axisUnit(visible, 'right');

  drawGrid(ctx, layout, leftScale, rightScale, compact, windowMs, leftUnit, rightUnit, locale);

  for (const scale of [leftScale, rightScale]) {
    if (scale.min < 0 && scale.max > 0) {
      const y = padT + plotH - ((-scale.min) / (scale.max - scale.min)) * plotH;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.restore();
      break;
    }
  }

  const inWindowCount = samples.length - startIdx;
  for (let s = 0; s < visible.length; s += 1) {
    const item = visible[s];
    const scale = item.axis === 'left' ? leftScale : rightScale;
    drawSeries(ctx, samples, startIdx, item, scale, now, windowMs, padL, padT, plotW, plotH);
  }

  if (hover) {
    drawHover(ctx, hover, visible, leftScale, rightScale, padT, plotH);
  }

  if (inWindowCount < 2) {
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.font = compact ? '11px ui-sans-serif, sans-serif' : '13px ui-sans-serif, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(translate(locale, 'chartWaitingSamples'), padL + plotW / 2, padT + plotH / 2);
  }
}

function axisUnit(series: readonly TelemetrySeries[], axis: 'left' | 'right'): string | null {
  const units: string[] = [];
  for (let i = 0; i < series.length; i += 1) {
    if (series[i].axis === axis && !units.includes(series[i].unit)) {
      units.push(series[i].unit);
    }
  }
  if (units.length === 0) {
    return null;
  }
  return units.length === 1 ? units[0] : units.join('/');
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  layout: ChartLayout,
  leftScale: { min: number; max: number },
  rightScale: { min: number; max: number },
  compact: boolean,
  windowMs: number,
  leftUnit: string | null,
  rightUnit: string | null,
  locale: import('../../i18n/messages').Locale,
) {
  const { width, height, padL, padR, padT, plotW, plotH } = layout;
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1;
  ctx.font = compact ? '10px ui-monospace, monospace' : '11px ui-monospace, monospace';
  ctx.textBaseline = 'middle';

  const gridLines = compact ? 3 : 4;
  for (let i = 0; i <= gridLines; i += 1) {
    const y = padT + (plotH * i) / gridLines;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();

    const leftValue = leftScale.max - ((leftScale.max - leftScale.min) * i) / gridLines;
    const rightValue = rightScale.max - ((rightScale.max - rightScale.min) * i) / gridLines;
    ctx.fillStyle = '#888896';
    ctx.textAlign = 'right';
    ctx.fillText(formatTick(leftValue, leftUnit), padL - 6, y);
    ctx.textAlign = 'left';
    ctx.fillText(formatTick(rightValue, rightUnit), width - padR + 6, y);
  }

  if (leftUnit) {
    ctx.fillStyle = '#a0a0ac';
    ctx.font = compact ? 'bold 10px ui-monospace, monospace' : 'bold 11px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(formatAxisUnit(leftUnit), padL, padT - 4);
  }
  if (rightUnit) {
    ctx.fillStyle = '#a0a0ac';
    ctx.font = compact ? 'bold 10px ui-monospace, monospace' : 'bold 11px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(formatAxisUnit(rightUnit), width - padR, padT - 4);
  }

  const windowLabel = windowMs >= 60_000 ? `-${windowMs / 60_000}m` : `-${windowMs / 1000}s`;
  ctx.fillStyle = '#55555f';
  ctx.font = compact ? '10px ui-monospace, monospace' : '11px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(windowLabel, padL, height - 6);
  ctx.textAlign = 'right';
  ctx.fillText(translate(locale, 'chartAxisNow'), width - padR, height - 6);
}

function drawSeries(
  ctx: CanvasRenderingContext2D,
  samples: readonly TelemetrySample[],
  startIdx: number,
  item: TelemetrySeries,
  scale: { min: number; max: number },
  now: number,
  windowMs: number,
  padL: number,
  padT: number,
  plotW: number,
  plotH: number,
) {
  const n = samples.length;
  const key = item.key;
  const scaleSpan = scale.max - scale.min;
  if (scaleSpan === 0) return;

  let drawn = 0;
  ctx.strokeStyle = item.color;
  ctx.lineWidth = 1.7;
  ctx.lineJoin = 'round';
  ctx.beginPath();

  for (let i = startIdx; i < n; i += 1) {
    const s = samples[i];
    const value = s[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      continue;
    }
    const x = padL + plotW - ((now - s.t) / windowMs) * plotW;
    const y = padT + plotH - ((value - scale.min) / scaleSpan) * plotH;
    if (drawn === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
    drawn += 1;
  }

  if (drawn >= 2) {
    ctx.stroke();
  }
}

function drawHover(
  ctx: CanvasRenderingContext2D,
  hover: ChartHover,
  visible: readonly TelemetrySeries[],
  leftScale: { min: number; max: number },
  rightScale: { min: number; max: number },
  padT: number,
  plotH: number,
) {
  const x = hover.x;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(x, padT);
  ctx.lineTo(x, padT + plotH);
  ctx.stroke();
  ctx.restore();

  for (let i = 0; i < visible.length; i += 1) {
    const item = visible[i];
    const value = hover.sample[item.key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      continue;
    }
    const scale = item.axis === 'left' ? leftScale : rightScale;
    const y = padT + plotH - ((value - scale.min) / (scale.max - scale.min)) * plotH;
    ctx.beginPath();
    ctx.fillStyle = item.color;
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function formatAxisUnit(unit: string): string {
  if (unit === 'deg') {
    return '°';
  }
  return unit;
}

function formatTick(value: number, unit: string | null): string {
  if (!unit) {
    return value.toFixed(1);
  }
  if (unit === 'Nm') {
    return `${value.toFixed(2)} Nm`;
  }
  if (unit === 'deg') {
    return `${value.toFixed(1)}°`;
  }
  return `${value.toFixed(1)} ${unit}`;
}

function formatValue(value: number, unit: string): string {
  if (unit === 'V') {
    return `${value.toFixed(1)} V`;
  }
  if (unit === 'Nm') {
    return `${value.toFixed(2)} Nm`;
  }
  if (unit === 'deg') {
    return `${value.toFixed(1)}°`;
  }
  return `${value.toFixed(2)} ${unit}`;
}

function formatHoverTime(offsetMs: number, locale: import('../../i18n/messages').Locale): string {
  if (offsetMs < 500) {
    return translate(locale, 'chartHoverNow');
  }
  if (offsetMs < 60_000) {
    return translate(locale, 'chartHoverSeconds', { s: (offsetMs / 1000).toFixed(1) });
  }
  return translate(locale, 'chartHoverMinutes', { m: (offsetMs / 60_000).toFixed(1) });
}

function latestValue(samples: TelemetrySample[], key: keyof TelemetrySample): number | null {
  for (let i = samples.length - 1; i >= 0; i--) {
    const value = samples[i][key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
  }
  return null;
}
