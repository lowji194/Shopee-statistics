import { useEffect, useRef } from 'react';
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Filler,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import { formatRawVnd, formatVnd } from '../../shared/format';
import { t } from '../../shared/i18n';
import type { Locale, PriceHistoryPoint, ThemeMode } from '../../shared/types';

Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  DoughnutController,
  ArcElement,
  LineController,
  LineElement,
  PointElement,
  Filler,
  Tooltip
);

function cssVar(name: string, fallback: string): string {
  const val = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return val || fallback;
}

export function MonthlySpendChart({
  data,
  locale,
  theme,
}: {
  data: Array<[string, number]>;
  locale: Locale;
  theme: ThemeMode;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.length === 0) return;

    const labels = data.map(([ym]) => {
      const [y, m] = ym.split('-');
      return `${m}/${y.slice(2)}`;
    });
    const values = data.map(([, v]) => v);
    const maxVal = values.reduce((a, b) => (b > a ? b : a), 0);

    const primaryStrong = cssVar('--color-primary-strong', 'rgba(238,77,45,0.92)');
    const primaryLight = cssVar('--color-primary-light', 'rgba(238,77,45,0.5)');
    const tooltipBg = cssVar('--color-tooltip', '#1e293b');
    const hintColor = cssVar('--color-text-hint', '#94a3b8');
    const gridColor = cssVar('--color-bg-hover', '#e2e8f0');
    const millionSuffix = t(locale, 'chartMillionSuffix');
    const thousandSuffix = t(locale, 'chartThousandSuffix');

    chartRef.current?.destroy();
    chartRef.current = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: values.map((v) =>
              v === maxVal ? primaryStrong : primaryLight
            ),
            borderRadius: 4,
            barPercentage: 0.8,
            categoryPercentage: 0.85,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          tooltip: {
            backgroundColor: tooltipBg,
            padding: 8,
            cornerRadius: 6,
            callbacks: {
              label: (ctx) => formatVnd(ctx.parsed.y ?? 0, locale),
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { size: 10 }, color: hintColor },
            border: { display: false },
          },
          y: {
            grid: { color: gridColor },
            border: { display: false },
            ticks: {
              font: { size: 10 },
              color: hintColor,
              maxTicksLimit: 5,
              callback: (val) => {
                const n = Number(val);
                if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(0)}${millionSuffix}`;
                if (n >= 1_000) return `${(n / 1_000).toFixed(0)}${thousandSuffix}`;
                return String(n);
              },
            },
          },
        },
        animation: { duration: 350 },
      },
    });

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [data, locale, theme]);

  return (
    <div className="chart-wrap">
      <canvas ref={canvasRef} />
    </div>
  );
}

const DOUGHNUT_PALETTE = [
  '#ee4d2d',
  '#f97316',
  '#f59e0b',
  '#10b981',
  '#0d9488',
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#64748b',
];

export function ShopDistributionChart({
  data,
  locale,
  theme,
}: {
  data: Array<[string, number]>;
  locale: Locale;
  theme: ThemeMode;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.length === 0) return;

    const top8 = data.slice(0, 8);
    const rest = data.slice(8);

    const labels = top8.map(([name]) =>
      name.length > 26 ? `${name.slice(0, 24)}…` : name
    );
    const values = top8.map(([, val]) => val);
    const colors = top8.map((_, idx) => DOUGHNUT_PALETTE[idx]);

    if (rest.length > 0) {
      labels.push(t(locale, 'chartOthers'));
      values.push(rest.reduce((acc, [, v]) => acc + v, 0));
      colors.push(DOUGHNUT_PALETTE[8]);
    }

    const tooltipBg = cssVar('--color-tooltip', '#1e293b');
    const borderColor = cssVar('--color-chart-border', '#ffffff');

    chartRef.current?.destroy();
    chartRef.current = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: colors,
            borderWidth: 2,
            borderColor,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '56%',
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: tooltipBg,
            padding: 8,
            cornerRadius: 6,
            callbacks: {
              label: (ctx) => {
                const val = Number(ctx.parsed);
                const sum = (ctx.dataset.data as number[]).reduce(
                  (a, b) => a + b,
                  0
                );
                const pct = sum > 0 ? ((val / sum) * 100).toFixed(1) : '0';
                return `${formatVnd(val, locale)} (${pct}%)`;
              },
            },
          },
        },
        animation: { duration: 350 },
      },
    });

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [data, locale, theme]);

  return (
    <div className="chart-wrap doughnut">
      <canvas ref={canvasRef} />
    </div>
  );
}

export function PriceHistoryChart({
  points,
  locale,
  theme,
}: {
  points: PriceHistoryPoint[];
  locale: Locale;
  theme: ThemeMode;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || points.length === 0) return;

    const localeTag = locale === 'en' ? 'en-US' : 'vi-VN';
    const labels = points.map((p) =>
      new Date(p.ts).toLocaleDateString(localeTag, {
        day: '2-digit',
        month: '2-digit',
      })
    );
    const values = points.map((p) => Math.round(p.price / 100_000));
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);

    const primary = cssVar('--color-primary', '#ee4d2d');
    const primarySoft = cssVar('--color-primary-soft', 'rgba(238,77,45,0.12)');
    const tooltipBg = cssVar('--color-tooltip', '#1e293b');
    const hintColor = cssVar('--color-text-hint', '#94a3b8');
    const gridColor = cssVar('--color-bg-hover', '#e2e8f0');
    const successColor = cssVar('--tone-success-bar', '#16a34a');
    const dangerColor = cssVar('--tone-danger-bar', '#dc2626');
    const millionSuffix = t(locale, 'chartMillionSuffix');
    const thousandSuffix = t(locale, 'chartThousandSuffix');

    const pointColors = values.map((v) =>
      v === minVal && minVal !== maxVal
        ? successColor
        : v === maxVal && minVal !== maxVal
        ? dangerColor
        : primary
    );

    chartRef.current?.destroy();
    chartRef.current = new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            data: values,
            borderColor: primary,
            backgroundColor: primarySoft,
            fill: true,
            tension: 0.25,
            borderWidth: 2,
            pointRadius: values.length <= 25 ? 4 : 2.5,
            pointHoverRadius: 5,
            pointBackgroundColor: pointColors,
            pointBorderColor: pointColors,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          tooltip: {
            backgroundColor: tooltipBg,
            padding: 8,
            cornerRadius: 6,
            callbacks: {
              label: (ctx) => {
                const rawPt = points[ctx.dataIndex];
                return formatRawVnd(rawPt?.price ?? 0, locale);
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { size: 9 }, color: hintColor, maxTicksLimit: 6 },
            border: { display: false },
          },
          y: {
            grid: { color: gridColor },
            border: { display: false },
            ticks: {
              font: { size: 9 },
              color: hintColor,
              maxTicksLimit: 4,
              callback: (val) => {
                const n = Number(val);
                if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}${millionSuffix}`;
                if (n >= 1_000) return `${(n / 1_000).toFixed(0)}${thousandSuffix}`;
                return String(n);
              },
            },
          },
        },
        animation: { duration: 250 },
      },
    });

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [points, locale, theme]);

  return (
    <div className="chart-wrap" style={{ height: 130 }}>
      <canvas ref={canvasRef} />
    </div>
  );
}
