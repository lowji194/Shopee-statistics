import { REFUNDED_ITEM_STATUS, SHOPEE_PRICE_UNIT } from './constants';
import { monthKeyFromDate, rawToVnd } from './format';
import type {
  ExpensiveItemStat,
  Locale,
  OrderRecord,
  PeriodFilter,
  ReviewItem,
  ReviewVariantStat,
  ShopStat,
  SpendingStats,
  TopItemStat,
} from './types';

const TOP_EXPENSIVE_LIMIT = 10;
const TOP_ITEMS_LIMIT = 10;
const TOP_SHOPS_LIMIT = 15;
const SECONDS_PER_DAY = 86_400;

function isValidTimestamp(ts: number): boolean {
  return ts > 0 && Number.isFinite(ts);
}

function parseIsoDate(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

function filterByTimestampRange(
  orders: OrderRecord[],
  startSec: number,
  endSecExclusive: number
): OrderRecord[] {
  return orders.filter((o) => {
    const t = Number(o.createTime);
    return isValidTimestamp(t) && t >= startSec && t < endSecExclusive;
  });
}

export function filterOrdersByPeriod(
  orders: OrderRecord[],
  period: PeriodFilter
): OrderRecord[] {
  if (period.type === 'all') return orders;
  if (period.type === 'year') {
    const start = new Date(period.year, 0, 1).getTime() / 1000;
    const end = new Date(period.year + 1, 0, 1).getTime() / 1000;
    return filterByTimestampRange(orders, start, end);
  }
  if (period.type === 'last12') {
    const now = new Date();
    const start =
      new Date(
        now.getFullYear(),
        now.getMonth() - 12,
        now.getDate(),
        now.getHours(),
        now.getMinutes(),
        now.getSeconds()
      ).getTime() / 1000;
    return filterByTimestampRange(orders, start, now.getTime() / 1000 + 1);
  }
  const start = parseIsoDate(period.startDate);
  const end = parseIsoDate(period.endDate);
  if (!start || !end) return orders;
  const [from, to] = start <= end ? [start, end] : [end, start];
  const toExclusive = new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1);
  return filterByTimestampRange(orders, from.getTime() / 1000, toExclusive.getTime() / 1000);
}

export function getAvailableYears(
  orders: OrderRecord[],
  stats?: SpendingStats | null
): number[] {
  const years = new Set<number>();
  if (orders.length > 0) {
    for (const o of orders) {
      const ts = Number(o.createTime);
      if (isValidTimestamp(ts)) {
        years.add(new Date(ts * 1000).getFullYear());
      }
    }
  } else if (stats) {
    for (const month of Object.keys(stats.monthlySpend)) {
      const y = Number(month.slice(0, 4));
      if (Number.isFinite(y) && y > 0) years.add(y);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}

export function getCurrentMonthSpend(stats: SpendingStats | null): number {
  return stats?.monthlySpend[monthKeyFromDate(new Date())] ?? 0;
}

export function getOrderItemEffectivePrices(order: OrderRecord): number[] {
  const total = order.finalTotal ?? order.subtotal;
  const rawLineTotals = order.items.map((item) => item.price * item.qty);
  const sumRaw = rawLineTotals.reduce((acc, v) => acc + v, 0);
  if (sumRaw <= 0 || !Number.isFinite(total)) {
    return order.items.map((item) => item.price);
  }
  return order.items.map((item, idx) =>
    item.qty <= 0 ? item.price : ((rawLineTotals[idx] / sumRaw) * total) / item.qty
  );
}

function pushTopN<T>(
  list: T[],
  candidate: T,
  scoreFn: (item: T) => number,
  limit: number
): void {
  if (list.length < limit) {
    list.push(candidate);
    return;
  }
  let minIdx = 0;
  let minScore = scoreFn(list[0]);
  for (let i = 1; i < limit; i++) {
    const s = scoreFn(list[i]);
    if (s < minScore) {
      minScore = s;
      minIdx = i;
    }
  }
  if (scoreFn(candidate) > minScore) {
    list[minIdx] = candidate;
  }
}

export function computeStats(
  orders: OrderRecord[],
  localeTag = 'vi-VN'
): SpendingStats {
  let refundedCount = 0;
  let refundedAmount = 0;
  let totalSpent = 0;
  let totalBeforeDiscount = 0;
  let totalItems = 0;
  let refundedItemsAmount = 0;
  let orderCount = 0;
  let firstOrder: OrderRecord | undefined;
  let lastOrder: OrderRecord | undefined;

  const shopCount: Record<string, number> = {};
  const shopSpend: Record<string, number> = {};
  const shopIds: Record<string, number> = {};
  const shopUsernames: Record<string, string> = {};
  const monthlySpend: Record<string, number> = {};
  const itemCounts: Record<string, TopItemStat> = {};
  const expensiveItems: ExpensiveItemStat[] = [];
  const dayOfWeekCounts = Array<number>(7).fill(0);
  const hourCounts = Array<number>(24).fill(0);

  const lineSpend = (e: ExpensiveItemStat) => e.price * e.qty;

  for (const order of orders) {
    const items = order.items;
    const len = items.length;
    let allRefunded = len > 0;
    let rawOrderSum = 0;
    let activeVndSum = 0;
    let refundedVndSum = 0;
    const orderShopVnd: Record<string, number> = {};

    for (let i = 0; i < len; i++) {
      const item = items[i];
      const lineRaw = item.price * item.qty;
      const lineVnd = lineRaw / SHOPEE_PRICE_UNIT;
      rawOrderSum += lineRaw;

      if (item.itemStatus === REFUNDED_ITEM_STATUS) {
        refundedVndSum += lineVnd;
        continue;
      }

      allRefunded = false;
      const shopName = item.shopName || 'Unknown';
      orderShopVnd[shopName] = (orderShopVnd[shopName] || 0) + lineVnd;
      activeVndSum += lineVnd;

      if (item.shopId && !shopIds[shopName]) {
        shopIds[shopName] = item.shopId;
      }
      if (item.shopUsername && !shopUsernames[shopName]) {
        shopUsernames[shopName] = item.shopUsername;
      }

      totalItems += item.qty;
      totalBeforeDiscount +=
        rawToVnd(item.priceBeforeDiscount ?? item.itemPrice ?? item.price) * item.qty;

      const shortName = item.name?.slice(0, 80) || 'Unknown';
      const itemKey = `${shortName}\0${item.modelName ?? ''}`;
      if (!itemCounts[itemKey]) {
        itemCounts[itemKey] = {
          name: item.modelName ? `${shortName} — ${item.modelName}` : shortName,
          count: 0,
          image: item.image,
          itemId: item.itemId,
          shopId: item.shopId,
        };
      }
      itemCounts[itemKey].count += item.qty;
    }

    if (allRefunded) {
      refundedCount++;
      refundedAmount += rawToVnd(order.finalTotal ?? order.subtotal);
      continue;
    }

    orderCount++;
    const orderNetVnd = rawToVnd(order.finalTotal ?? order.subtotal);
    const totalLineVnd = activeVndSum + refundedVndSum;
    const activeNetVnd =
      totalLineVnd > 0 ? (activeVndSum / totalLineVnd) * orderNetVnd : orderNetVnd;

    refundedItemsAmount += orderNetVnd - activeNetVnd;
    totalSpent += activeNetVnd;

    const ts = Number(order.createTime);
    if (isValidTimestamp(ts)) {
      if (!firstOrder || ts < firstOrder.createTime) firstOrder = order;
      if (!lastOrder || ts > lastOrder.createTime) lastOrder = order;
      const date = new Date(ts * 1000);
      const monthKey = monthKeyFromDate(date);
      monthlySpend[monthKey] = (monthlySpend[monthKey] || 0) + activeNetVnd;
      dayOfWeekCounts[date.getDay()]++;
      hourCounts[date.getHours()]++;
    }

    const orderTotalRaw = order.finalTotal ?? order.subtotal;
    const canScale = rawOrderSum > 0 && Number.isFinite(orderTotalRaw);
    const ratio = canScale ? orderTotalRaw / rawOrderSum : 0;

    for (let i = 0; i < len; i++) {
      const item = items[i];
      if (item.itemStatus === REFUNDED_ITEM_STATUS) continue;
      const scaledUnitRaw =
        canScale && item.qty > 0 ? item.price * ratio : item.price;
      pushTopN(
        expensiveItems,
        {
          name: item.name,
          price: rawToVnd(scaledUnitRaw),
          qty: item.qty,
          shop: item.shopName || 'Unknown',
          image: item.image,
          itemId: item.itemId,
          shopId: item.shopId,
          orderId: order.orderId,
          itemIndex: i,
        },
        lineSpend,
        TOP_EXPENSIVE_LIMIT
      );
    }

    for (const [shopName, shopVnd] of Object.entries(orderShopVnd)) {
      shopCount[shopName] = (shopCount[shopName] || 0) + 1;
      const allocatedSpend =
        activeVndSum > 0 ? (shopVnd / activeVndSum) * activeNetVnd : 0;
      shopSpend[shopName] = (shopSpend[shopName] || 0) + allocatedSpend;
    }
  }

  const allShops: ShopStat[] = Object.entries(shopCount).map(([name, count]) => ({
    name,
    shopId: shopIds[name],
    shopUsername: shopUsernames[name],
    orders: count,
    spend: shopSpend[name] || 0,
  }));

  const topShops = [...allShops]
    .sort((a, b) => b.spend - a.spend)
    .slice(0, TOP_SHOPS_LIMIT);
  const topShopsByOrders = [...allShops]
    .sort((a, b) => b.orders - a.orders || b.spend - a.spend)
    .slice(0, TOP_SHOPS_LIMIT);
  const topItems = Object.values(itemCounts)
    .sort((a, b) => b.count - a.count)
    .slice(0, TOP_ITEMS_LIMIT);
  expensiveItems.sort((a, b) => lineSpend(b) - lineSpend(a));

  const monthlySorted = Object.entries(monthlySpend).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  const monthsCount = monthlySorted.length;
  const peakMonth = monthlySorted.reduce(
    (best, [month, amount]) => (amount > best.amount ? { month, amount } : best),
    { month: '', amount: 0 }
  );

  let longestStreak = 0;
  if (monthlySorted.length > 0) {
    let streak = 1;
    for (let i = 1; i < monthlySorted.length; i++) {
      const [prevY, prevM] = monthlySorted[i - 1][0].split('-').map(Number);
      const [curY, curM] = monthlySorted[i][0].split('-').map(Number);
      if (curY * 12 + curM - (prevY * 12 + prevM) === 1) {
        streak++;
      } else {
        if (streak > longestStreak) longestStreak = streak;
        streak = 1;
      }
    }
    if (streak > longestStreak) longestStreak = streak;
  }

  let spendingVelocity = 0;
  if (firstOrder && lastOrder && firstOrder !== lastOrder) {
    const spanDays = (lastOrder.createTime - firstOrder.createTime) / SECONDS_PER_DAY;
    if (spanDays > 0) spendingVelocity = totalSpent / spanDays;
  }

  const maxDay = Math.max(...dayOfWeekCounts);
  const favoriteDayOfWeek =
    maxDay > 0 ? dayOfWeekCounts.indexOf(maxDay) : undefined;
  const maxHour = Math.max(...hourCounts);
  const favoriteHour = maxHour > 0 ? hourCounts.indexOf(maxHour) : undefined;

  return {
    orderCount,
    totalSpent,
    totalSaved: Math.max(0, totalBeforeDiscount - totalSpent),
    refundedCount,
    refundedAmount,
    refundedItemsAmount,
    totalItems,
    totalShops: Object.keys(shopCount).length,
    avgOrderValue: orderCount > 0 ? totalSpent / orderCount : 0,
    monthlyAvgSpend: monthsCount > 0 ? totalSpent / monthsCount : 0,
    monthlyAvgOrders: monthsCount > 0 ? orderCount / monthsCount : 0,
    shopCount,
    shopSpend,
    monthlySpend,
    monthlySorted,
    topShops,
    topShopsByOrders,
    topItems,
    expensiveItems,
    lastOrderDate: lastOrder
      ? new Date(lastOrder.createTime * 1000).toLocaleDateString(localeTag, {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        })
      : undefined,
    peakMonth: peakMonth.month ? peakMonth : undefined,
    longestStreak,
    spendingVelocity,
    favoriteDayOfWeek,
    favoriteHour,
  };
}

export function computeReviewVariantStats(
  reviews: ReviewItem[]
): ReviewVariantStat[] {
  const map = new Map<
    string,
    { count: number; starSum: number; starCounts: Record<number, number> }
  >();
  let totalWithVariant = 0;

  for (const r of reviews) {
    const variant = r.variant?.trim();
    if (!variant) continue;
    totalWithVariant++;
    let entry = map.get(variant);
    if (!entry) {
      entry = { count: 0, starSum: 0, starCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
      map.set(variant, entry);
    }
    entry.count++;
    const star = Math.min(5, Math.max(1, Math.round(r.ratingStar || 0)));
    entry.starSum += star;
    entry.starCounts[star] = (entry.starCounts[star] || 0) + 1;
  }

  return Array.from(map.entries())
    .map(([variant, entry]) => ({
      variant,
      count: entry.count,
      percentage: totalWithVariant > 0 ? (entry.count / totalWithVariant) * 100 : 0,
      avgRating: entry.count > 0 ? entry.starSum / entry.count : 0,
      starCounts: entry.starCounts,
    }))
    .sort((a, b) => b.count - a.count || b.avgRating - a.avgRating);
}

export interface BuyerInsightsProfile {
  tierBadge: string;
  headline: string;
  efficiencyLabel: string;
  savingsRatePct: number;
  grossBeforeDiscount: number;
  avgItemValue: number;
  topShopName: string;
  topShopSharePct: number;
}

export function getBuyerInsightsProfile(
  stats: SpendingStats,
  locale: Locale
): BuyerInsightsProfile {
  const grossBeforeDiscount = stats.totalSpent + stats.totalSaved;
  const savingsRatePct =
    grossBeforeDiscount > 0
      ? (stats.totalSaved / grossBeforeDiscount) * 100
      : 0;
  const avgItemValue =
    stats.totalItems > 0 ? stats.totalSpent / stats.totalItems : 0;
  const topShop = stats.topShops[0];
  const topShopName = topShop?.name ?? 'Shopee';
  const topShopSharePct =
    topShop && stats.totalSpent > 0
      ? (topShop.spend / stats.totalSpent) * 100
      : 0;

  if (savingsRatePct >= 18) {
    return {
      tierBadge: locale === 'en' ? 'Deal Strategist' : 'Bậc Thầy Săn Voucher',
      headline:
        locale === 'en'
          ? 'Exceptional checkout discipline & voucher savings efficiency'
          : 'Khả năng săn voucher và tối ưu giá thanh toán vượt trội',
      efficiencyLabel: locale === 'en' ? 'Exceptional' : 'Tối ưu cao',
      savingsRatePct,
      grossBeforeDiscount,
      avgItemValue,
      topShopName,
      topShopSharePct,
    };
  }

  if (savingsRatePct >= 10) {
    return {
      tierBadge: locale === 'en' ? 'Smart Buyer' : 'Người Mua Thông Minh',
      headline:
        locale === 'en'
          ? 'Balanced order pace paired with consistent discount gains'
          : 'Cân bằng tốt giữa tần suất đặt đơn và tỷ lệ tiết kiệm voucher',
      efficiencyLabel: locale === 'en' ? 'Strong' : 'Hiệu quả tốt',
      savingsRatePct,
      grossBeforeDiscount,
      avgItemValue,
      topShopName,
      topShopSharePct,
    };
  }

  if (stats.orderCount >= 80 || stats.totalSpent >= 40_000_000) {
    return {
      tierBadge: locale === 'en' ? 'Active Shopper' : 'Nhịp Mua Sắm Cao',
      headline:
        locale === 'en'
          ? 'High order cadence — pair with Deal Radar to catch real drops'
          : 'Tần suất đặt đơn cao — kết hợp Soi Deal để tránh khuyến mại ảo',
      efficiencyLabel: locale === 'en' ? 'Moderate' : 'Cần soi giá',
      savingsRatePct,
      grossBeforeDiscount,
      avgItemValue,
      topShopName,
      topShopSharePct,
    };
  }

  return {
    tierBadge: locale === 'en' ? 'Mindful Buyer' : 'Chi Tiêu Có Kiểm Soát',
    headline:
      locale === 'en'
        ? 'Measured purchasing rhythm focused on practical needs'
        : 'Nhịp chi tiêu gọn gàng và tập trung đúng nhu cầu thực tế',
    efficiencyLabel: locale === 'en' ? 'Steady' : 'Ổn định',
    savingsRatePct,
    grossBeforeDiscount,
    avgItemValue,
    topShopName,
    topShopSharePct,
  };
}
