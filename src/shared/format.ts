import { SHOPEE_PRICE_UNIT } from './constants';
import type { Locale } from './types';

const vndFormatterVi = new Intl.NumberFormat('vi-VN');
const vndFormatterEn = new Intl.NumberFormat('en-US');

export function formatVnd(amount: number, locale: Locale = 'vi'): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const formatted = (locale === 'en' ? vndFormatterEn : vndFormatterVi).format(safe);
  return `${formatted} ₫`;
}

export function formatRawVnd(rawAmount: number, locale: Locale = 'vi'): string {
  return formatVnd(rawToVnd(rawAmount), locale);
}

export function rawToVnd(rawAmount: number | undefined | null): number {
  return typeof rawAmount === 'number' && Number.isFinite(rawAmount)
    ? rawAmount / SHOPEE_PRICE_UNIT
    : 0;
}

export function formatDate(timestampSec: number, locale: Locale): string {
  if (!timestampSec || !Number.isFinite(timestampSec)) return '';
  return new Date(timestampSec * 1000).toLocaleDateString(
    locale === 'en' ? 'en-US' : 'vi-VN',
    { day: '2-digit', month: '2-digit', year: 'numeric' }
  );
}

export function formatDateTime(timestampMs: number, locale: Locale): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return '';
  return new Date(timestampMs).toLocaleString(
    locale === 'en' ? 'en-US' : 'vi-VN',
    {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }
  );
}

export function formatRelativeTime(
  timestampMs: number,
  locale: Locale,
  now = Date.now()
): string {
  const diff = Math.max(0, now - timestampMs);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return locale === 'en' ? 'Just now' : 'Vừa xong';
  if (mins < 60) {
    return locale === 'en' ? `${mins} min ago` : `${mins} phút trước`;
  }
  const hours = Math.floor(diff / 3_600_000);
  if (hours < 24) {
    return locale === 'en' ? `${hours} hr ago` : `${hours} giờ trước`;
  }
  const days = Math.floor(diff / 86_400_000);
  return locale === 'en' ? `${days} days ago` : `${days} ngày trước`;
}

export function getFreshness(timestampMs: number): 'fresh' | 'warning' | 'stale' {
  const days = (Date.now() - timestampMs) / 86_400_000;
  if (days > 2) return 'stale';
  if (days > 1) return 'warning';
  return 'fresh';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function shopeeImageUrl(imageHash: string): string {
  if (!imageHash) return '';
  return imageHash.startsWith('http')
    ? imageHash
    : `https://down-vn.img.susercontent.com/file/${imageHash}`;
}

export function shopeeProductUrl(shopId: number, itemId: number): string {
  return `https://shopee.vn/product/${shopId}/${itemId}`;
}

export function shopeeShopUrl(shopId?: number, username?: string): string {
  if (username) return `https://shopee.vn/${encodeURIComponent(username)}`;
  if (shopId) return `https://shopee.vn/shop/${shopId}`;
  return 'https://shopee.vn/';
}

export function parseProductUrl(
  url: string
): { shopId: number; itemId: number } | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  const slugMatch = /-i\.(\d+)\.(\d+)/.exec(trimmed);
  if (slugMatch) {
    const shopId = Number(slugMatch[1]);
    const itemId = Number(slugMatch[2]);
    if (Number.isFinite(shopId) && Number.isFinite(itemId)) {
      return { shopId, itemId };
    }
  }
  const pathMatch = /\/product\/(\d+)\/(\d+)/.exec(trimmed);
  if (pathMatch) {
    const shopId = Number(pathMatch[1]);
    const itemId = Number(pathMatch[2]);
    if (Number.isFinite(shopId) && Number.isFinite(itemId)) {
      return { shopId, itemId };
    }
  }
  return null;
}

export function calcDiscountPercent(basePrice: number, currentPrice: number): string {
  if (basePrice <= 0 || currentPrice >= basePrice) return '';
  const pct = Math.round(((basePrice - currentPrice) / basePrice) * 100);
  return pct > 0 ? `-${pct}%` : '';
}

export function monthKeyFromDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
