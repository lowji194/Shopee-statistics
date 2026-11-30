import { formatVnd } from '../shared/format';
import { t } from '../shared/i18n';
import { getBuyerInsightsProfile } from '../shared/stats';
import type { Locale, SpendingStats, ThemeMode } from '../shared/types';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function loadIconImage(): Promise<HTMLImageElement | null> {
  try {
    const img = new Image();
    img.src = chrome.runtime.getURL('icon/96.png');
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('icon load failed'));
    });
    return img;
  } catch {
    return null;
  }
}

export async function generateShareCardBlob(
  stats: SpendingStats,
  locale: Locale,
  theme: ThemeMode
): Promise<Blob | null> {
  const profile = getBuyerInsightsProfile(stats, locale);
  const headlineProbeCanvas = document.createElement('canvas');
  const probeCtx = headlineProbeCanvas.getContext('2d');
  let lineCount = 1;
  if (probeCtx) {
    probeCtx.font = '500 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    lineCount = Math.min(2, wrapText(probeCtx, profile.headline, 712 - 72).length || 1);
  }
  const heroExtraH = lineCount > 1 ? 20 : 0;
  const width = 800;
  const height = (stats.totalSaved > 0 ? 806 : 680) + heroExtraH;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const isDark = theme === 'dark';
  const colors = isDark
    ? {
        bg: '#160d0a',
        card: '#231611',
        border: '#43281f',
        primary: '#ff6347',
        coral: '#fb923c',
        text: '#fff7ed',
        muted: '#cbd5e1',
        savedBg: '#0f2922',
        savedBorder: '#155e4b',
        savedText: '#34d399',
      }
    : {
        bg: '#fff8f5',
        card: '#ffffff',
        border: '#fed7aa',
        primary: '#ee4d2d',
        coral: '#ea580c',
        text: '#1c1917',
        muted: '#78716c',
        savedBg: '#ecfdf5',
        savedBorder: '#a7f3d0',
        savedText: '#047857',
      };

  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, width, height);

  const pad = 44;
  const contentW = width - pad * 2;
  let y = 38;

  // Signature Shopee Terracotta -> Coral-Orange Header Banner
  const headerGrad = ctx.createLinearGradient(pad, y, pad + contentW, y + 124);
  headerGrad.addColorStop(0, '#431407');
  headerGrad.addColorStop(0.5, '#c2410c');
  headerGrad.addColorStop(1, '#ee4d2d');

  drawRoundedRect(ctx, pad, y, contentW, 124, 20);
  ctx.fillStyle = headerGrad;
  ctx.fill();

  const icon = await loadIconImage();
  if (icon) {
    ctx.drawImage(icon, pad + 24, y + 32, 60, 60);
  }
  const textLeft = icon ? pad + 102 : pad + 26;

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(t(locale, 'shareImageTitle'), textLeft, y + 54);

  ctx.fillStyle = '#fde68a';
  ctx.font = '600 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(
    `${profile.tierBadge}  ·  ${t(locale, 'brandTagline')}`,
    textLeft,
    y + 84
  );

  if (stats.lastOrderDate) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.84)';
    ctx.font = '500 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(
      `${t(locale, 'statLastOrder')}: ${stats.lastOrderDate}`,
      pad + contentW - 24,
      y + 52
    );
    ctx.textAlign = 'left';
  }
  y += 146;

  // Hero Total Spend Card
  const headlineLines = wrapText(ctx, profile.headline, contentW - 72).slice(0, 2);
  const heroBoxH = headlineLines.length > 1 ? 168 : 148;
  drawRoundedRect(ctx, pad, y, contentW, heroBoxH, 18);
  ctx.fillStyle = colors.card;
  ctx.fill();
  ctx.strokeStyle = colors.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = colors.muted;
  ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(t(locale, 'statTotalSpent').toUpperCase(), width / 2, y + 38);

  ctx.fillStyle = colors.primary;
  ctx.font = '800 48px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(formatVnd(stats.totalSpent, locale), width / 2, y + 94);

  ctx.fillStyle = colors.muted;
  ctx.font = '500 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  headlineLines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, y + 124 + idx * 22);
  });
  y += heroBoxH + 18;

  // Voucher Savings & Efficiency Card
  if (stats.totalSaved > 0) {
    drawRoundedRect(ctx, pad, y, contentW, 108, 16);
    ctx.fillStyle = colors.savedBg;
    ctx.fill();
    ctx.strokeStyle = colors.savedBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = colors.savedText;
    ctx.font = '800 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(formatVnd(stats.totalSaved, locale), width / 2, y + 44);

    ctx.fillStyle = colors.muted;
    ctx.font = '600 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(
      `${t(locale, 'statSaved')} · ${t(
        locale,
        'shareVoucherSavedPct',
        profile.savingsRatePct.toFixed(1)
      )}`,
      width / 2,
      y + 74
    );

    const barW = contentW - 88;
    const barX = pad + 44;
    const barY = y + 88;
    drawRoundedRect(ctx, barX, barY, barW, 8, 4);
    ctx.fillStyle = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(4,120,87,0.16)';
    ctx.fill();
    const fillW = Math.max(
      14,
      (barW * Math.min(100, profile.savingsRatePct)) / 100
    );
    drawRoundedRect(ctx, barX, barY, fillW, 8, 4);
    ctx.fillStyle = colors.savedText;
    ctx.fill();

    y += 126;
  }

  // 3 Summary Columns
  drawRoundedRect(ctx, pad, y, contentW, 120, 16);
  ctx.fillStyle = colors.card;
  ctx.fill();
  ctx.strokeStyle = colors.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  const cols = [
    { value: String(stats.orderCount), label: t(locale, 'statOrders') },
    { value: String(stats.totalItems), label: t(locale, 'statProducts') },
    {
      value: formatVnd(stats.avgOrderValue, locale),
      label: t(locale, 'statAvgOrder'),
    },
  ];
  const colW = contentW / 3;
  cols.forEach((col, idx) => {
    const cx = pad + colW * idx + colW / 2;
    ctx.fillStyle = idx === 2 ? colors.coral : colors.text;
    ctx.font = '800 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(col.value, cx, y + 54);
    ctx.fillStyle = colors.muted;
    ctx.font = '500 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(col.label, cx, y + 88);
  });
  y += 140;

  // Focus Highlights Row
  drawRoundedRect(ctx, pad, y, contentW, 108, 16);
  ctx.fillStyle = colors.card;
  ctx.fill();
  ctx.strokeStyle = colors.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  const col2W = contentW / 2;
  const subCols = [
    {
      label: t(locale, 'telemetryAvgPerItem'),
      value: formatVnd(profile.avgItemValue, locale),
    },
    {
      label: `${t(locale, 'telemetryTopShop')} (${profile.topShopSharePct.toFixed(0)}%)`,
      value:
        profile.topShopName.length > 22
          ? `${profile.topShopName.slice(0, 20)}…`
          : profile.topShopName,
    },
  ];
  subCols.forEach((item, idx) => {
    const cx = pad + col2W * idx + col2W / 2;
    ctx.fillStyle = colors.muted;
    ctx.font = '600 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(item.label, cx, y + 38);
    ctx.fillStyle = colors.text;
    ctx.font = '700 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(item.value, cx, y + 74);
  });

  // Footer Credit Bar
  ctx.fillStyle = colors.muted;
  ctx.font = '600 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(t(locale, 'shareFooter'), width / 2, height - 30);
  ctx.textAlign = 'left';

  return new Promise<Blob | null>((resolve) =>
    canvas.toBlob((blob) => resolve(blob), 'image/png')
  );
}
