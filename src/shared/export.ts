import { rawToVnd } from './format';
import { t } from './i18n';
import type {
  Locale,
  OrderRecord,
  ReviewItem,
  ReviewPurchaseAudit,
  ReviewSummaryStats,
  ReviewVariantStat,
  SearchMarketExportRow,
  SpendingStats,
} from './types';

function downloadFile(content: string, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 100);
}

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export function rowsToCSV(rows: string[][]): string {
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')
      )
      .join('\n')
  );
}

export function exportStatsJSON(
  stats: SpendingStats,
  orders: OrderRecord[]
): void {
  downloadFile(
    JSON.stringify({ exportedAt: new Date().toISOString(), ...stats, allOrders: orders }, null, 2),
    'application/json',
    `thong_ke_sop_pe_stats_${todayStamp()}.json`
  );
}

export function exportOrdersCSV(orders: OrderRecord[], locale: Locale): void {
  const localeTag = locale === 'en' ? 'en-US' : 'vi-VN';
  const rows: string[][] = [
    [
      t(locale, 'csvOrderId'),
      t(locale, 'csvDate'),
      t(locale, 'csvStatus'),
      t(locale, 'csvTotal'),
      t(locale, 'csvProducts'),
      t(locale, 'csvShop'),
    ],
  ];
  for (const order of orders) {
    const date = order.createTime
      ? new Date(order.createTime * 1000).toLocaleDateString(localeTag)
      : '';
    const total = Math.round(rawToVnd(order.finalTotal || order.subtotal));
    const shops = [...new Set(order.items.map((i) => i.shopName))].join(', ');
    const products = order.items.map((i) => i.name?.slice(0, 60)).join('; ');
    rows.push([
      String(order.orderId),
      date,
      order.status,
      String(total),
      products,
      shops,
    ]);
  }
  downloadFile(
    rowsToCSV(rows),
    'text/csv;charset=utf-8',
    `thong_ke_sop_pe_orders_${todayStamp()}.csv`
  );
}

export function exportItemsCSV(orders: OrderRecord[], locale: Locale): void {
  const localeTag = locale === 'en' ? 'en-US' : 'vi-VN';
  const rows: string[][] = [
    [
      t(locale, 'csvOrderId'),
      t(locale, 'csvDate'),
      t(locale, 'csvStatus'),
      t(locale, 'csvItemName'),
      t(locale, 'csvModel'),
      t(locale, 'csvUnitPrice'),
      t(locale, 'csvQuantity'),
      t(locale, 'csvSubtotal'),
      t(locale, 'csvShop'),
    ],
  ];
  for (const order of orders) {
    const date = order.createTime
      ? new Date(order.createTime * 1000).toLocaleDateString(localeTag)
      : '';
    for (const item of order.items) {
      const unitPrice = Math.round(rawToVnd(item.price));
      rows.push([
        String(order.orderId),
        date,
        order.status,
        item.name || '',
        item.modelName || '',
        String(unitPrice),
        String(item.qty),
        String(unitPrice * item.qty),
        item.shopName || '',
      ]);
    }
  }
  downloadFile(
    rowsToCSV(rows),
    'text/csv;charset=utf-8',
    `thong_ke_sop_pe_items_${todayStamp()}.csv`
  );
}

export function exportReviewsCSV(
  reviews: ReviewItem[],
  itemId: number,
  locale: Locale
): void {
  const rows: string[][] = [
    [
      t(locale, 'csvReviewId'),
      t(locale, 'csvReviewDate'),
      t(locale, 'csvReviewStar'),
      t(locale, 'csvReviewAuthor'),
      t(locale, 'csvReviewComment'),
      t(locale, 'csvReviewVariant'),
      t(locale, 'csvReviewLikes'),
    ],
  ];
  for (const r of reviews) {
    rows.push([
      String(r.cmtid),
      r.date,
      String(r.ratingStar),
      r.author,
      r.comment,
      r.variant,
      String(r.likeCount),
    ]);
  }
  downloadFile(
    rowsToCSV(rows),
    'text/csv;charset=utf-8',
    `thong_ke_sop_pe_reviews_${itemId}_${todayStamp()}.csv`
  );
}

export function exportReviewsJSON(
  reviews: ReviewItem[],
  variantStats: ReviewVariantStat[],
  itemId: number,
  extra?: { summary?: ReviewSummaryStats; audit?: ReviewPurchaseAudit }
): void {
  downloadFile(
    JSON.stringify(
      {
        itemId,
        exportedAt: new Date().toISOString(),
        count: reviews.length,
        ...(extra?.summary ? { summary: extra.summary } : {}),
        ...(extra?.audit ? { audit: extra.audit } : {}),
        variantStats,
        reviews,
      },
      null,
      2
    ),
    'application/json',
    `thong_ke_sop_pe_reviews_${itemId}_${todayStamp()}.json`
  );
}

export function exportVariantStatsCSV(
  variantStats: ReviewVariantStat[],
  itemId: number,
  locale: Locale
): void {
  const rows: string[][] = [
    [
      t(locale, 'reviewVariantCol'),
      t(locale, 'reviewCountCol'),
      t(locale, 'reviewShareCol'),
      t(locale, 'reviewAvgStarCol'),
    ],
  ];
  for (const v of variantStats) {
    rows.push([
      v.variant,
      String(v.count),
      `${v.percentage.toFixed(1)}%`,
      v.avgRating.toFixed(2),
    ]);
  }
  downloadFile(
    rowsToCSV(rows),
    'text/csv;charset=utf-8',
    `thong_ke_sop_pe_variants_${itemId}_${todayStamp()}.csv`
  );
}

export function exportSearchMarketCSV(
  items: SearchMarketExportRow[],
  contextLabel: string,
  locale: Locale
): void {
  const rows: string[][] = [
    [
      t(locale, 'marketCsvName'),
      t(locale, 'marketCsvPrice'),
      t(locale, 'marketCsvOrigPrice'),
      t(locale, 'marketCsvDiscount'),
      t(locale, 'marketCsvMonthlySold'),
      t(locale, 'marketCsvTotalSold'),
      t(locale, 'marketCsvEstRev'),
      t(locale, 'marketCsvRating'),
      t(locale, 'marketCsvReviews'),
      t(locale, 'marketCsvBadPct'),
      t(locale, 'marketCsvAds'),
      t(locale, 'marketCsvShop'),
      t(locale, 'marketCsvLocation'),
      t(locale, 'marketCsvVoucher'),
      t(locale, 'marketCsvLink'),
    ],
  ];

  for (const item of items) {
    const priceVnd = rawToVnd(item.price);
    const origVnd =
      item.priceBeforeDiscount && item.priceBeforeDiscount > 0
        ? rawToVnd(item.priceBeforeDiscount)
        : 0;
    const estRevVnd =
      item.estimatedMonthlyRevenueRaw && item.estimatedMonthlyRevenueRaw > 0
        ? rawToVnd(item.estimatedMonthlyRevenueRaw)
        : 0;
    rows.push([
      item.name,
      String(priceVnd),
      origVnd > 0 ? String(origVnd) : '',
      item.discountPct ? `${item.discountPct}%` : '',
      typeof item.monthlySold === 'number' ? String(item.monthlySold) : '',
      String(item.historicalSold),
      estRevVnd > 0 ? String(estRevVnd) : '',
      item.ratingStar > 0 ? item.ratingStar.toFixed(2) : '',
      typeof item.ratingCount === 'number' ? String(item.ratingCount) : '',
      typeof item.badRatingPct === 'number' ? `${item.badRatingPct.toFixed(1)}%` : '',
      item.isAds ? t(locale, 'marketYes') : t(locale, 'marketNo'),
      item.shopName ?? '',
      item.location ?? '',
      item.shopVoucherLabel ?? '',
      `https://shopee.vn/product/${item.shopId}/${item.itemId}`,
    ]);
  }

  const safeSlug = contextLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);

  downloadFile(
    rowsToCSV(rows),
    'text/csv;charset=utf-8',
    `thong_ke_sop_pe_market_${safeSlug || 'feed'}_${todayStamp()}.csv`
  );
}
