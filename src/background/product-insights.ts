import {
  classifyMatchGroup,
  computeCompositeRelevanceScore,
  isRelevantCandidate,
  normalizeAffiliateOffer,
} from '../shared/affiliate-matcher';
import type {
  AffiliateFeatureKey,
  AffiliateRecommendationsStatus,
} from '../shared/affiliate-types';
import {
  PDP_GET_PC_API,
  SEARCH_ITEMS_API,
  SHOP_BASE_API,
  SHOPEE_PRICE_UNIT,
} from '../shared/constants';
import {
  analyzeDeal,
  cleanProductKeyword,
  scoreTitleSimilarity,
} from '../shared/deal-analyzer';
import { parseProductUrl } from '../shared/format';
import {
  extractParsedSearchItems,
  type RawSearchResponse,
} from '../shared/search-parser';
import {
  appendPriceHistoryPoint,
  getAllOrders,
  getPriceWatch,
  getSettings,
  listAllPriceHistory,
  listPriceWatches,
} from '../shared/storage';
import type {
  BetterPriceOffer,
  BetterPricesResult,
  CompareSearchMode,
  DomProductSnapshot,
  GridBadgesData,
  PdpVariantInfo,
  ProductInsightsResult,
  ShopTrustInfo,
  ShopVoucherInfo,
} from '../shared/types';
import { fetchAffiliateRecommendations } from './affiliate-service';
import { getAntiCaptchaState } from './anti-captcha';
import { fetchApiSmart } from './offscreen-manager';

interface RawPdpModel {
  model_id?: number | null;
  modelid?: number | null;
  name?: string | null;
  price?: number | null;
  price_before_discount?: number | null;
  stock?: number | null;
  normal_stock?: number | null;
  sold?: number | null;
  has_stock?: boolean | null;
  is_clickable?: boolean | null;
  is_grayout?: boolean | null;
  is_lowest_price_at_shopee?: boolean | null;
  extinfo?: {
    tier_index?: number[] | null;
    is_pre_order?: boolean | null;
    estimated_days?: number | null;
    sku_image?: string | null;
  } | null;
}

interface RawPdpTierVariation {
  name?: string | null;
  options?: string[] | null;
  images?: Array<string | null> | null;
}

interface RawPdpResponse {
  error?: number | null;
  data?: {
    item?: {
      item_id?: number | null;
      shop_id?: number | null;
      cat_id?: number | null;
      brand?: string | null;
      categories?: Array<{ catid?: number | null }> | null;
      attributes?: Array<{ name?: string | null; value?: string | null }> | null;
      title?: string | null;
      image?: string | null;
      ctime?: number | null;
      price?: number | null;
      price_max?: number | null;
      price_before_discount?: number | null;
      stock?: number | null;
      normal_stock?: number | null;
      stock_display?: string | null;
      sold?: number | null;
      historical_sold?: number | null;
      item_rating?: {
        rating_star?: number | null;
        rating_count?: number[] | null;
      } | null;
      tier_variations?: RawPdpTierVariation[] | null;
      models?: RawPdpModel[] | null;
    } | null;
    product_review?: {
      rating_star?: number | null;
      rating_count?: number[] | null;
      total_rating_count?: number | null;
      cmt_count?: number | null;
      liked_count?: number | null;
      historical_sold?: number | null;
      historical_sold_display?: string | null;
      sold_count_display?: string | null;
    } | null;
    product_price?: {
      price?: {
        single_value?: number | null;
        range_min?: number | null;
        range_max?: number | null;
      } | null;
      price_before_discount?: {
        single_value?: number | null;
        range_min?: number | null;
        range_max?: number | null;
      } | null;
      final_price_vouchers?: Array<{
        voucher_code?: string | null;
        promotion_id?: number | null;
      }> | null;
    } | null;
    shop_vouchers?: Array<{
      voucher_code?: string | null;
      title?: string | null;
      customised_product_scope_label?: string | null;
    }> | null;
    flash_sale?: {
      end_time?: number | null;
    } | null;
    flash_sale_preview?: {
      end_time?: number | null;
    } | null;
    shop_detailed?: RawShopData | null;
  } | null;
}

interface RawShopData {
  shopid?: number | null;
  name?: string | null;
  account?: {
    username?: string | null;
    total_avg_star?: number | null;
  } | null;
  is_official_shop?: boolean | null;
  is_preferred_plus_seller?: boolean | null;
  is_shopee_verified?: boolean | null;
  rating_star?: number | null;
  rating_good?: number | null;
  rating_normal?: number | null;
  rating_bad?: number | null;
  response_rate?: number | null;
  response_time?: number | null;
  follower_count?: number | null;
  item_count?: number | null;
  ctime?: number | null;
}

interface RawShopBaseResponse {
  error?: number | null;
  data?: RawShopData | null;
}

function parseSoldDisplayCount(raw?: string | null): number {
  if (!raw) return 0;
  const cleaned = raw.trim().toLowerCase().replace(/\+/g, '').replace(/\s+/g, '');
  if (!cleaned) return 0;
  if (cleaned.endsWith('tr') || cleaned.endsWith('m')) {
    const numStr = cleaned.replace(/(tr|m)$/, '').replace(',', '.');
    const val = Number(numStr);
    return Number.isFinite(val) ? Math.round(val * 1_000_000) : 0;
  }
  if (cleaned.endsWith('k')) {
    const numStr = cleaned.replace(/k$/, '').replace(',', '.');
    const val = Number(numStr);
    return Number.isFinite(val) ? Math.round(val * 1_000) : 0;
  }
  const digits = cleaned.replace(/[.,]/g, '');
  const val = Number(digits);
  return Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
}

function resolvePdpPrices(data: NonNullable<RawPdpResponse['data']>): {
  currentPrice: number | null;
  priceMax?: number;
  originalPrice: number | null;
} {
  const pp = data.product_price;
  const item = data.item;

  let currentPrice: number | null =
    pp?.price?.single_value ?? pp?.price?.range_min ?? null;
  let priceMax: number | undefined = pp?.price?.range_max ?? item?.price_max ?? undefined;

  if (!currentPrice || currentPrice <= 0) {
    const models = (item?.models ?? []).filter(
      (m) =>
        typeof m.price === 'number' &&
        m.price > 0 &&
        m.is_grayout !== true &&
        m.is_clickable !== false
    );
    if (models.length > 0) {
      currentPrice = Math.min(...models.map((m) => m.price!));
      priceMax = Math.max(...models.map((m) => m.price!));
    } else if (typeof item?.price === 'number' && item.price > 0) {
      currentPrice = item.price;
    }
  }

  let originalPrice: number | null =
    pp?.price_before_discount?.single_value ??
    pp?.price_before_discount?.range_max ??
    item?.price_before_discount ??
    null;

  if (!originalPrice || originalPrice <= 0) {
    const modelOriginals = (item?.models ?? [])
      .map((m) => m.price_before_discount)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    if (modelOriginals.length > 0) {
      originalPrice = Math.max(...modelOriginals);
    } else {
      originalPrice = null;
    }
  }

  return { currentPrice, priceMax, originalPrice };
}

function computeShopTrust(
  shopId: number,
  raw: RawShopData | null | undefined
): ShopTrustInfo | null {
  if (!raw) return null;

  const isOfficialShop = Boolean(raw.is_official_shop);
  const isPreferredPlus = Boolean(raw.is_preferred_plus_seller);
  const isPreferred = Boolean(raw.is_shopee_verified);
  const ratingStar =
    typeof raw.rating_star === 'number'
      ? raw.rating_star
      : typeof raw.account?.total_avg_star === 'number'
      ? raw.account.total_avg_star
      : 0;
  const ratingGood = raw.rating_good ?? 0;
  const ratingNormal = raw.rating_normal ?? 0;
  const ratingBad = raw.rating_bad ?? 0;
  const responseRate = raw.response_rate ?? 0;
  const responseTimeSec = raw.response_time ?? 0;
  const followerCount = raw.follower_count ?? 0;
  const itemCount = raw.item_count ?? 0;
  const joinedAtSec = raw.ctime ?? 0;

  let score = 50;
  if (isOfficialShop) score += 25;
  else if (isPreferredPlus) score += 18;
  else if (isPreferred) score += 12;

  if (ratingStar >= 4.8) score += 15;
  else if (ratingStar >= 4.5) score += 10;
  else if (ratingStar > 0 && ratingStar < 4.2) score -= 15;

  if (responseRate >= 90) score += 10;
  else if (responseRate >= 75) score += 5;
  else if (responseRate > 0 && responseRate < 50) score -= 10;

  const totalRatings = ratingGood + ratingNormal + ratingBad;
  if (totalRatings > 20 && ratingBad / totalRatings > 0.05) {
    score -= 12;
  }

  const trustScore = Math.max(0, Math.min(100, Math.round(score)));
  const trustTone: ShopTrustInfo['trustTone'] =
    trustScore >= 80
      ? 'success'
      : trustScore >= 60
      ? 'warning'
      : trustScore > 0
      ? 'danger'
      : 'neutral';

  return {
    shopId: raw.shopid ?? shopId,
    name: raw.name || `Shop #${shopId}`,
    username: raw.account?.username ?? undefined,
    isOfficialShop,
    isPreferredPlus,
    isPreferred,
    ratingStar,
    ratingGood,
    ratingNormal,
    ratingBad,
    responseRate,
    responseTimeSec,
    followerCount,
    itemCount,
    joinedAtSec,
    trustScore,
    trustTone,
  };
}

export async function getProductInsights(
  url: string,
  preferredTabId?: number,
  domSnapshot?: DomProductSnapshot,
  passiveOnly = false
): Promise<ProductInsightsResult> {
  const parsed = parseProductUrl(url);
  if (!parsed) {
    return {
      ok: false,
      error: 'INVALID_URL',
      itemId: 0,
      shopId: 0,
      title: '',
      image: '',
      currentPrice: 0,
      listedOriginalPrice: null,
      historicalSold: 0,
      monthlySold: 0,
      stock: 0,
      ratingStar: 0,
      ratingCount: 0,
      history: [],
      deal: analyzeDeal({
        currentPrice: 0,
        listedOriginalPrice: null,
        historyPoints: [],
      }),
      shopTrust: null,
    };
  }

  const { shopId, itemId } = parsed;
  const cd = !passiveOnly ? await getAntiCaptchaState() : null;
  const effectivePassiveOnly = passiveOnly || Boolean(cd?.active);
  const pdpRes = await fetchApiSmart<RawPdpResponse>(
    {
      url: `${PDP_GET_PC_API}?item_id=${itemId}&shop_id=${shopId}&detail_level=0&tz_offset_in_minutes=420`,
      referrer: url,
      cacheOnly: effectivePassiveOnly,
    },
    preferredTabId
  );

  const rawInner = pdpRes.data?.data as
    | (NonNullable<RawPdpResponse['data']> & {
        itemid?: number | null;
        name?: string | null;
        title?: string | null;
        image?: string | null;
        price?: number | null;
        price_max?: number | null;
        price_before_discount?: number | null;
        stock?: number | null;
        normal_stock?: number | null;
        sold?: number | null;
        historical_sold?: number | null;
        item_rating?: { rating_star?: number | null; rating_count?: number[] | null } | null;
        tier_variations?: RawPdpTierVariation[] | null;
        models?: RawPdpModel[] | null;
      })
    | undefined;

  const normalizedData: NonNullable<RawPdpResponse['data']> | null =
    rawInner?.item
      ? rawInner
      : rawInner && typeof rawInner.itemid === 'number'
      ? {
          item: {
            item_id: rawInner.itemid,
            shop_id: shopId,
            title: rawInner.title ?? rawInner.name ?? null,
            image: rawInner.image ?? null,
            price: rawInner.price ?? null,
            price_max: rawInner.price_max ?? null,
            price_before_discount: rawInner.price_before_discount ?? null,
            stock: rawInner.stock ?? null,
            normal_stock: rawInner.normal_stock ?? null,
            sold: rawInner.sold ?? null,
            historical_sold: rawInner.historical_sold ?? null,
            item_rating: rawInner.item_rating ?? null,
            models: rawInner.models ?? null,
          },
          shop_detailed: rawInner.shop_detailed ?? null,
        }
      : null;

  if (!pdpRes.ok || !normalizedData?.item) {
    // Fallback gracefully to live DOM snapshot if PDP API returned 403/anti-bot or passive miss
    if (domSnapshot && domSnapshot.currentPrice && domSnapshot.currentPrice > 0) {
      const effectivePrice = domSnapshot.currentPrice;
      const origPrice = domSnapshot.listedOriginalPrice ?? null;
      const [history, watch, shopRes] = await Promise.all([
        appendPriceHistoryPoint(shopId, itemId, effectivePrice, origPrice),
        getPriceWatch(shopId, itemId),
        fetchApiSmart<RawShopBaseResponse>(
          {
            url: `${SHOP_BASE_API}?shopid=${shopId}`,
            referrer: url,
            cacheOnly: effectivePassiveOnly,
          },
          preferredTabId
        ).catch(() => null),
      ]);
      const deal = analyzeDeal({
        currentPrice: effectivePrice,
        listedOriginalPrice: origPrice,
        historyPoints: history,
        baselinePrice: watch?.basePrice ?? null,
        targetPrice: watch?.targetPrice ?? null,
      });
      return {
        ok: true,
        partialFromDom: true,
        itemId,
        shopId,
        title: domSnapshot.title || `#${itemId}`,
        image: domSnapshot.image || '',
        currentPrice: effectivePrice,
        listedOriginalPrice: origPrice,
        historicalSold: domSnapshot.historicalSold ?? 0,
        monthlySold: 0,
        stock: 0,
        ratingStar: domSnapshot.ratingStar ?? 0,
        ratingCount: 0,
        history,
        deal,
        shopTrust: computeShopTrust(shopId, shopRes?.ok ? shopRes.data?.data : null),
      };
    }

    return {
      ok: false,
      error: pdpRes.error ?? 'Failed to fetch product details',
      errorCode: cd?.active ? cd.reasonCode ?? 'FORBIDDEN' : pdpRes.errorCode,
      itemId,
      shopId,
      title: '',
      image: '',
      currentPrice: 0,
      listedOriginalPrice: null,
      historicalSold: 0,
      monthlySold: 0,
      stock: 0,
      ratingStar: 0,
      ratingCount: 0,
      history: [],
      deal: analyzeDeal({
        currentPrice: 0,
        listedOriginalPrice: null,
        historyPoints: [],
      }),
      shopTrust: null,
    };
  }

  const data = normalizedData;
  const item = data.item!;
  const { currentPrice, priceMax, originalPrice } = resolvePdpPrices(data);
  const effectivePrice = currentPrice ?? 0;

  let shopData = data.shop_detailed ?? null;
  if (!shopData) {
    const shopRes = await fetchApiSmart<RawShopBaseResponse>(
      {
        url: `${SHOP_BASE_API}?shopid=${shopId}`,
        referrer: url,
        cacheOnly: effectivePassiveOnly,
      },
      preferredTabId
    ).catch(() => null);
    if (shopRes?.ok && shopRes.data?.data) {
      shopData = shopRes.data.data;
    }
  }

  const [history, watch] = await Promise.all([
    appendPriceHistoryPoint(shopId, itemId, effectivePrice, originalPrice),
    getPriceWatch(shopId, itemId),
  ]);

  const deal = analyzeDeal({
    currentPrice: effectivePrice,
    listedOriginalPrice: originalPrice,
    historyPoints: history,
    baselinePrice: watch?.basePrice ?? null,
    targetPrice: watch?.targetPrice ?? null,
  });

  const pr = data.product_review;
  const ratingCounts = pr?.rating_count ?? item.item_rating?.rating_count ?? [];
  const ratingCount = pr?.total_rating_count ?? ratingCounts[0] ?? 0;
  const ratingStar = pr?.rating_star ?? item.item_rating?.rating_star ?? 0;
  const stock =
    typeof item.stock === 'number'
      ? item.stock
      : typeof item.normal_stock === 'number'
      ? item.normal_stock
      : (item.models ?? []).reduce(
          (sum, m) => sum + (m.stock ?? m.normal_stock ?? 0),
          0
        );
  const stockDisplay = item.stock_display || undefined;
  const soldDisplay =
    pr?.historical_sold_display ?? pr?.sold_count_display ?? undefined;

  const tiers = item.tier_variations ?? [];
  const variants: PdpVariantInfo[] = (item.models ?? []).map((m, idx) => {
    const tierIdx = Array.isArray(m.extinfo?.tier_index)
      ? m.extinfo.tier_index
      : undefined;
    let resolvedName = (m.name ?? '').trim();
    if (!resolvedName && tierIdx && tiers.length > 0) {
      resolvedName = tierIdx
        .map((optIdx, tierPos) => tiers[tierPos]?.options?.[optIdx] ?? '')
        .filter(Boolean)
        .join(' / ');
    }
    let skuImage = m.extinfo?.sku_image?.trim() || undefined;
    if (!skuImage && tierIdx && tiers[0]?.images) {
      const firstTierImg = tiers[0].images[tierIdx[0] ?? -1];
      if (firstTierImg) skuImage = firstTierImg;
    }
    const vPrice = typeof m.price === 'number' && m.price > 0 ? m.price : 0;
    const vOrig =
      typeof m.price_before_discount === 'number' && m.price_before_discount > 0
        ? m.price_before_discount
        : null;
    const discountPct =
      vOrig && vPrice > 0 && vOrig > vPrice
        ? Math.round(((vOrig - vPrice) / vOrig) * 100)
        : undefined;
    const numericStock =
      typeof m.stock === 'number'
        ? m.stock
        : typeof m.normal_stock === 'number'
        ? m.normal_stock
        : null;
    const hasStock =
      typeof m.has_stock === 'boolean'
        ? m.has_stock
        : numericStock !== null
        ? numericStock > 0
        : m.is_grayout !== true && m.is_clickable !== false;

    return {
      modelId: m.model_id ?? m.modelid ?? idx,
      name: resolvedName || `#${idx + 1}`,
      price: vPrice,
      priceBeforeDiscount: vOrig,
      discountPct,
      hasStock,
      stock: numericStock,
      sold: typeof m.sold === 'number' ? m.sold : null,
      isLowestPrice: Boolean(m.is_lowest_price_at_shopee),
      isPreOrder: Boolean(m.extinfo?.is_pre_order),
      estimatedDays:
        typeof m.extinfo?.estimated_days === 'number'
          ? m.extinfo.estimated_days
          : undefined,
      tierIndex: tierIdx,
      skuImage,
    };
  });

  const shopVouchers: ShopVoucherInfo[] = [];
  for (const sv of data.shop_vouchers ?? []) {
    const code = (sv.voucher_code ?? '').trim();
    const title = (sv.customised_product_scope_label ?? sv.title ?? code).trim();
    if (code || title) {
      shopVouchers.push({ code: code || title, title: title || code });
    }
  }

  const finalPriceVouchers = (data.product_price?.final_price_vouchers ?? [])
    .filter((v) => v?.voucher_code)
    .map((v) => ({
      code: String(v.voucher_code),
      promotionId: Number(v.promotion_id ?? 0),
    }));

  const ratingBreakdown =
    Array.isArray(ratingCounts) && ratingCounts.length >= 6
      ? ratingCounts.slice(0, 6).map((n) => (typeof n === 'number' ? n : 0))
      : undefined;

  const parsedSold = parseSoldDisplayCount(soldDisplay);
  const resolvedHistoricalSold =
    (typeof item.historical_sold === 'number' && item.historical_sold > 0
      ? item.historical_sold
      : typeof pr?.historical_sold === 'number' && pr.historical_sold > 0
      ? pr.historical_sold
      : parsedSold > 0
      ? parsedSold
      : item.sold) ?? 0;

  const categoryId =
    typeof item.cat_id === 'number' && item.cat_id > 0
      ? item.cat_id
      : Array.isArray(item.categories) && item.categories.length > 0
      ? item.categories[item.categories.length - 1]?.catid ?? undefined
      : undefined;
  const brandAttr = (item.attributes ?? []).find((a) =>
    /thương hiệu|brand/i.test(a.name ?? '')
  )?.value;
  const brand = (item.brand || brandAttr || '').trim() || undefined;
  const modelAttr = (item.attributes ?? []).find((a) =>
    /\bmodel\b|mã sản phẩm|kiểu mẫu/i.test(a.name ?? '')
  )?.value;
  const model = (modelAttr || '').trim() || undefined;

  return {
    ok: true,
    itemId,
    shopId,
    title: item.title || `#${itemId}`,
    image: item.image || '',
    currentPrice: effectivePrice,
    priceMax,
    listedOriginalPrice: originalPrice,
    historicalSold: resolvedHistoricalSold,
    soldDisplay,
    monthlySold: item.sold ?? 0,
    stock,
    stockDisplay,
    ratingStar,
    ratingCount,
    history,
    deal,
    shopTrust: computeShopTrust(shopId, shopData),
    ratingBreakdown,
    commentCount:
      typeof pr?.cmt_count === 'number' ? pr.cmt_count : undefined,
    likedCount:
      typeof pr?.liked_count === 'number' ? pr.liked_count : undefined,
    productCreatedAtSec:
      typeof item.ctime === 'number' && item.ctime > 0 ? item.ctime : undefined,
    variants: variants.length > 0 ? variants : undefined,
    shopVouchers: shopVouchers.length > 0 ? shopVouchers : undefined,
    finalPriceVouchers:
      finalPriceVouchers.length > 0 ? finalPriceVouchers : undefined,
    flashSaleEndSec:
      data.flash_sale?.end_time ?? data.flash_sale_preview?.end_time ?? undefined,
    categoryId: typeof categoryId === 'number' && categoryId > 0 ? categoryId : undefined,
    brand,
    model,
  };
}

export async function findBetterPrices(params: {
  title: string;
  itemId: number;
  shopId?: number;
  currentPrice: number;
  priceMax?: number;
  categoryId?: number;
  brand?: string;
  model?: string;
  mode?: CompareSearchMode;
  preferredTabId?: number;
}): Promise<BetterPricesResult> {
  const mode: CompareSearchMode = params.mode ?? 'compare';
  const compareBasePrice =
    params.priceMax && params.priceMax > params.currentPrice
      ? params.priceMax
      : params.currentPrice;
  const keyword = cleanProductKeyword(params.title);
  const fallbackSearchUrl = `https://shopee.vn/search?keyword=${encodeURIComponent(
    keyword
  )}&order=asc&sortBy=price`;

  if (!keyword) {
    return {
      ok: false,
      offers: [],
      searchKeyword: '',
      fallbackSearchUrl,
      mode,
      error: 'Empty keyword',
    };
  }

  const feature: AffiliateFeatureKey =
    mode === 'related'
      ? 'related_products'
      : mode === 'price_asc'
      ? 'price_asc'
      : 'product_compare';

  const qs = new URLSearchParams({
    by: mode === 'price_asc' ? 'price' : 'relevancy',
    keyword,
    limit: '25',
    newest: '0',
    order: mode === 'price_asc' ? 'asc' : 'desc',
    page_type: 'search',
    scenario: 'PAGE_GLOBAL_SEARCH',
    version: '2',
  });

  const [shopeeSettled, affiliateSettled, affSettings] = await Promise.all([
    fetchApiSmart<RawSearchResponse>(
      {
        url: `${SEARCH_ITEMS_API}?${qs.toString()}`,
        referrer: `https://shopee.vn/search?keyword=${encodeURIComponent(keyword)}`,
      },
      params.preferredTabId
    ).catch((err) => ({ ok: false as const, data: undefined, error: String(err) })),
    fetchAffiliateRecommendations({
      feature,
      pageType: 'product',
      shopId: params.shopId && params.shopId > 0 ? String(params.shopId) : undefined,
      itemId: params.itemId > 0 ? String(params.itemId) : undefined,
      title: params.title,
      currentPrice:
        params.currentPrice > 0
          ? Math.round(params.currentPrice / SHOPEE_PRICE_UNIT)
          : undefined,
      categoryId: params.categoryId,
      brand: params.brand,
      model: params.model,
      limit: 8,
    }).catch(() => null),
    getSettings(['affiliateEnabled', 'affiliateConsentAccepted']),
  ]);

  const shopeeOk = Boolean(shopeeSettled?.ok && shopeeSettled.data);
  const parsedItems = shopeeOk ? extractParsedSearchItems(shopeeSettled.data!) : [];

  const deduped = new Map<string, BetterPriceOffer>();
  const currentKey =
    params.shopId && params.shopId > 0 ? `${params.shopId}:${params.itemId}` : null;

  for (const item of parsedItems) {
    if (item.itemId === params.itemId || item.isSoldOut) continue;
    const key = `${item.shopId}:${item.itemId}`;
    if (currentKey && key === currentKey) continue;

    const price = item.price;
    if (!price || price <= 0) continue;
    if (mode === 'compare' && params.currentPrice > 0 && price > params.currentPrice) {
      continue;
    }

    const { relevant, similarity } = isRelevantCandidate({
      baseTitle: params.title,
      basePrice: params.currentPrice,
      candidateTitle: item.name,
      candidatePriceMin: price,
    });
    if (!relevant) continue;

    const matchGroup = classifyMatchGroup({
      baseTitle: params.title,
      baseBrand: params.brand,
      baseModel: params.model,
      candidateTitle: item.name,
      similarity,
    });

    const savingsAmount =
      matchGroup === 'same_model' && compareBasePrice > price
        ? compareBasePrice - price
        : 0;
    const savingsPct =
      savingsAmount > 0 && compareBasePrice > 0
        ? Math.round((savingsAmount / compareBasePrice) * 100)
        : 0;

    deduped.set(key, {
      itemId: item.itemId,
      shopId: item.shopId,
      name: item.name,
      image: item.image,
      price,
      priceBeforeDiscount: item.priceBeforeDiscount,
      ratingStar: item.ratingStar,
      historicalSold: item.historicalSold,
      isOfficialShop: item.isOfficialShop,
      isPreferred: item.isPreferred,
      similarity,
      savingsAmount,
      savingsPct,
      location: item.location,
      isAffiliate: false,
      matchGroup,
    });
  }

  let affiliateStatus: AffiliateRecommendationsStatus | undefined = affiliateSettled?.status;
  if (affiliateSettled?.success && affiliateSettled.status === 'ready') {
    for (const prod of affiliateSettled.products) {
      if (!prod.affiliateAvailable) continue;
      const normalized = normalizeAffiliateOffer({
        product: prod,
        sourceCode: affiliateSettled.sourceCode,
        baseTitle: params.title,
        basePrice: compareBasePrice,
        baseBrand: params.brand,
        baseModel: params.model,
      });
      if (!normalized) continue;
      if (normalized.itemId === params.itemId) continue;
      const key = `${normalized.shopId}:${normalized.itemId}`;
      if (currentKey && key === currentKey) continue;
      const existing = deduped.get(key);
      if (existing) {
        if (normalized.affiliateAvailable && normalized.offerId && normalized.sourceCode) {
          existing.isAffiliate = true;
          existing.affiliateAvailable = true;
          existing.offerId = normalized.offerId;
          existing.sourceCode = normalized.sourceCode;
          if (!existing.productUrl && normalized.productUrl) {
            existing.productUrl = normalized.productUrl;
          }
        }
      } else {
        deduped.set(key, normalized);
      }
    }
  }

  const offers = Array.from(deduped.values());
  if (mode === 'price_asc') {
    // Strictly preserve ascending price order (never break order by commission)
    offers.sort((a, b) => a.price - b.price || b.similarity - a.similarity);
  } else if (mode === 'related') {
    offers.sort((a, b) => {
      const affA = a.isAffiliate ? 0 : 1;
      const affB = b.isAffiliate ? 0 : 1;
      if (affA !== affB) return affA - affB;
      const scoreB = computeCompositeRelevanceScore({
        similarity: b.similarity,
        matchGroup: b.matchGroup ?? 'alternative',
        rating: b.ratingStar,
        sold: b.historicalSold,
        baseBrand: params.brand,
        candidateBrand: b.brand,
      });
      const scoreA = computeCompositeRelevanceScore({
        similarity: a.similarity,
        matchGroup: a.matchGroup ?? 'alternative',
        rating: a.ratingStar,
        sold: a.historicalSold,
        baseBrand: params.brand,
        candidateBrand: a.brand,
      });
      return scoreB - scoreA || a.price - b.price;
    });
  } else {
    offers.sort((a, b) => {
      const affA = a.isAffiliate && a.affiliateAvailable ? 0 : 1;
      const affB = b.isAffiliate && b.affiliateAvailable ? 0 : 1;
      if (affA !== affB) return affA - affB;
      const groupRankA = a.matchGroup === 'same_model' ? 0 : 1;
      const groupRankB = b.matchGroup === 'same_model' ? 0 : 1;
      if (groupRankA !== groupRankB) return groupRankA - groupRankB;
      return b.similarity - a.similarity || a.price - b.price;
    });
  }

  const ok = shopeeOk || Boolean(affiliateSettled?.success && offers.length > 0);
  const consentRequired =
    affSettings.affiliateEnabled && !affSettings.affiliateConsentAccepted;

  return {
    ok,
    offers: offers.slice(0, 12),
    searchKeyword: keyword,
    fallbackSearchUrl,
    mode,
    affiliateStatus,
    consentRequired,
    error: ok ? undefined : shopeeSettled?.error ?? 'Search API unavailable',
  };
}

export async function getGridBadgesData(): Promise<GridBadgesData> {
  const [orders, watches, histories] = await Promise.all([
    getAllOrders().catch(() => []),
    listPriceWatches().catch(() => []),
    listAllPriceHistory().catch(() => []),
  ]);

  const purchasedByItemId: GridBadgesData['purchasedByItemId'] = {};
  for (const order of orders) {
    for (const item of order.items) {
      if (!item.itemId) continue;
      const key = String(item.itemId);
      const unitVnd = Math.round(item.price / SHOPEE_PRICE_UNIT);
      const existing = purchasedByItemId[key];
      if (!existing) {
        purchasedByItemId[key] = {
          count: item.qty,
          lastPriceVnd: unitVnd,
          lastOrderTime: order.createTime,
        };
      } else {
        existing.count += item.qty;
        if (order.createTime > existing.lastOrderTime) {
          existing.lastOrderTime = order.createTime;
          existing.lastPriceVnd = unitVnd;
        }
      }
    }
  }

  const watchedByItemId: GridBadgesData['watchedByItemId'] = {};
  for (const w of watches) {
    watchedByItemId[String(w.itemId)] = {
      basePrice: w.basePrice,
      lastCheckedPrice: w.lastCheckedPrice,
      targetPrice: w.targetPrice ?? null,
    };
  }

  const dealByItemId: NonNullable<GridBadgesData['dealByItemId']> = {};
  for (const rec of histories) {
    if (!rec.points || rec.points.length < 2) continue;
    const latest = rec.points[rec.points.length - 1];
    const w = watchedByItemId[String(rec.itemId)];
    const analysis = analyzeDeal({
      currentPrice: latest.price,
      listedOriginalPrice: latest.originalPrice ?? null,
      historyPoints: rec.points,
      baselinePrice: w?.basePrice ?? null,
      targetPrice: w?.targetPrice ?? null,
    });
    dealByItemId[String(rec.itemId)] = {
      verdictKey: analysis.verdictKey,
      verdictTone: analysis.verdictTone,
      claimedDiscountPct: analysis.claimedDiscountPct,
      pctVsAvg: analysis.pctVsAvg,
    };
  }

  return { purchasedByItemId, watchedByItemId, dealByItemId };
}
