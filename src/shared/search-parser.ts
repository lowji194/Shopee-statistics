import type { SearchMarketExportRow } from './types';

export interface RawMarketPromoLabel {
  type?: string | null;
  label_text?: string | null;
  data?: {
    voucher_code?: string | null;
    promotion_id?: number | null;
  } | null;
}

export interface RawSearchItemCardFields {
  itemid?: number | null;
  shopid?: number | null;
  ctime?: number | null;
  shopee_verified?: boolean | null;
  is_sold_out?: boolean | null;
  shop_data?: {
    shop_name?: string | null;
    shop_location?: string | null;
  } | null;
  item_rating?: {
    rating_star?: number | null;
    rating_count?: number[] | null;
  } | null;
  item_card_display_price?: {
    price?: number | null;
    original_price?: number | null;
    strikethrough_price?: number | null;
    applied_product_promo_price?: number | null;
    discount?: number | null;
  } | null;
  item_card_display_sold_count?: {
    historical_sold_count?: number | null;
    monthly_sold_count?: number | null;
  } | null;
  voucher_info?: {
    voucher_code?: string | null;
    label?: string | null;
  } | null;
}

export interface RawSearchItemWrapper extends RawSearchItemCardFields {
  adsid?: number | null;
  ads_keyword?: string | null;
  search_item_tracking?: string | null;
  item_basic?: {
    itemid?: number | null;
    shopid?: number | null;
    name?: string | null;
    image?: string | null;
    ctime?: number | null;
    price?: number | null;
    price_min?: number | null;
    price_before_discount?: number | null;
    historical_sold?: number | null;
    sold?: number | null;
    is_official_shop?: boolean | null;
    shopee_verified?: boolean | null;
    shop_location?: string | null;
    item_rating?: {
      rating_star?: number | null;
      rating_count?: number[] | null;
    } | null;
  } | null;
  item_card_displayed_asset?: {
    name?: string | null;
    image?: string | null;
    shop_location?: string | null;
    seller_flag?: { name?: string | null } | null;
    in_title_image_flags?: Array<{ name?: string | null }> | null;
    promotion_label_list?: RawMarketPromoLabel[] | null;
    rating?: { rating_text?: string | null } | null;
    sold_count?: { text?: string | null } | null;
    display_price?: {
      price?: number | null;
      strikethrough_price?: number | null;
    } | null;
  } | null;
  item_data?: RawSearchItemCardFields | null;
}

export interface RawSearchResponse {
  error?: number | null;
  total_count?: number | null;
  nomore?: boolean | null;
  items?: RawSearchItemWrapper[] | null;
  data?: {
    items?: RawSearchItemWrapper[] | null;
    item_cards?: RawSearchItemWrapper[] | null;
    centralize_item_card?: {
      item_cards?: RawSearchItemWrapper[] | null;
    } | null;
    total_count?: number | null;
  } | null;
}

export interface ParsedSearchItem extends SearchMarketExportRow {
  image: string;
  ctimeSec?: number;
  adsKeyword?: string;
}

/**
 * Normalizes a single Shopee search / shop / hot-sales item entry across legacy (`item_basic`),
 * Search BFF (`item_data` + `item_card_displayed_asset`), and Shop `rcmd_items` flat cards.
 */
export function normalizeSearchItem(
  wrapper: RawSearchItemWrapper | null | undefined
): ParsedSearchItem | null {
  if (!wrapper) return null;
  const basic = wrapper.item_basic;
  const asset = wrapper.item_card_displayed_asset;
  // Shop rcmd_items places card fields directly on wrapper without an inner `item_data` key.
  const idata: RawSearchItemCardFields = wrapper.item_data ?? wrapper;
  const dprice = idata?.item_card_display_price;
  const aprice = asset?.display_price;

  const itemId = basic?.itemid ?? idata?.itemid ?? wrapper.itemid ?? 0;
  const shopId = basic?.shopid ?? idata?.shopid ?? wrapper.shopid ?? 0;
  const name = (basic?.name ?? asset?.name ?? '').trim();
  if (!itemId || !shopId || !name) return null;

  const rawPrice =
    basic?.price_min ??
    basic?.price ??
    dprice?.price ??
    aprice?.price ??
    dprice?.applied_product_promo_price ??
    0;
  const price = typeof rawPrice === 'number' && rawPrice > 0 ? rawPrice : 0;

  const rawOrig =
    basic?.price_before_discount ??
    dprice?.original_price ??
    dprice?.strikethrough_price ??
    aprice?.strikethrough_price ??
    undefined;
  const priceBeforeDiscount =
    typeof rawOrig === 'number' && rawOrig > 0 ? rawOrig : undefined;

  const discountPct =
    typeof dprice?.discount === 'number' && dprice.discount > 0
      ? dprice.discount
      : priceBeforeDiscount && price > 0 && priceBeforeDiscount > price
      ? Math.round(((priceBeforeDiscount - price) / priceBeforeDiscount) * 100)
      : undefined;

  const parsedRatingText = asset?.rating?.rating_text
    ? Number(asset.rating.rating_text)
    : 0;
  const ratingObj = basic?.item_rating ?? idata?.item_rating ?? wrapper.item_rating;
  const ratingStar =
    ratingObj?.rating_star ?? (Number.isFinite(parsedRatingText) ? parsedRatingText : 0);

  const rawRatingCounts = Array.isArray(ratingObj?.rating_count)
    ? ratingObj.rating_count.map((n) => (typeof n === 'number' && Number.isFinite(n) ? n : 0))
    : undefined;
  const ratingCounts =
    rawRatingCounts && rawRatingCounts.length >= 6 ? rawRatingCounts : undefined;
  const ratingCount = rawRatingCounts?.[0] ?? undefined;
  let badRatingPct: number | undefined;
  if (ratingCounts && ratingCounts[0] >= 5) {
    const bad = (ratingCounts[1] ?? 0) + (ratingCounts[2] ?? 0);
    badRatingPct = Math.round((bad / ratingCounts[0]) * 1000) / 10;
  }

  const isOfficialShop =
    Boolean(basic?.is_official_shop) ||
    asset?.seller_flag?.name === 'OFFICIAL_SHOP' ||
    Boolean(asset?.in_title_image_flags?.some((f) => f?.name === 'OFFICIAL_SHOP'));

  const isPreferred =
    Boolean(basic?.shopee_verified) ||
    Boolean(idata?.shopee_verified) ||
    asset?.seller_flag?.name === 'PREFERRED';

  const isAds =
    (typeof wrapper.adsid === 'number' && wrapper.adsid > 0) ||
    (typeof wrapper.search_item_tracking === 'string' &&
      wrapper.search_item_tracking.includes('"is_ads":true'));

  const monthlySold =
    idata?.item_card_display_sold_count?.monthly_sold_count ??
    basic?.sold ??
    undefined;

  const estimatedMonthlyRevenueRaw =
    typeof monthlySold === 'number' && monthlySold > 0 && price > 0
      ? monthlySold * price
      : undefined;

  let shopVoucherLabel: string | undefined =
    idata?.voucher_info?.label?.trim() ||
    idata?.voucher_info?.voucher_code?.trim() ||
    undefined;
  if (!shopVoucherLabel && Array.isArray(asset?.promotion_label_list)) {
    const voucherPromo = asset.promotion_label_list.find(
      (p) =>
        p?.data?.voucher_code ||
        (typeof p?.type === 'string' && p.type.toUpperCase().includes('VOUCHER'))
    );
    const labelText = voucherPromo?.label_text?.trim() || voucherPromo?.data?.voucher_code?.trim();
    if (labelText) shopVoucherLabel = labelText;
  }

  const ctimeCandidate = basic?.ctime ?? idata?.ctime ?? wrapper.ctime;
  const ctimeSec =
    typeof ctimeCandidate === 'number' && ctimeCandidate > 0 ? ctimeCandidate : undefined;

  return {
    itemId,
    shopId,
    name,
    image: basic?.image ?? asset?.image ?? '',
    price,
    priceBeforeDiscount,
    discountPct,
    ratingStar: typeof ratingStar === 'number' ? ratingStar : 0,
    ratingCount,
    ratingCounts,
    badRatingPct,
    historicalSold:
      basic?.historical_sold ??
      idata?.item_card_display_sold_count?.historical_sold_count ??
      basic?.sold ??
      0,
    monthlySold: typeof monthlySold === 'number' ? monthlySold : undefined,
    estimatedMonthlyRevenueRaw,
    isOfficialShop,
    isPreferred,
    isAds,
    isSoldOut: Boolean(idata?.is_sold_out),
    shopName: idata?.shop_data?.shop_name ?? undefined,
    location:
      basic?.shop_location ??
      asset?.shop_location ??
      idata?.shop_data?.shop_location ??
      '',
    ctimeSec,
    adsKeyword: wrapper.ads_keyword?.trim() || undefined,
    shopVoucherLabel,
  };
}

export function extractParsedSearchItems(
  payload: RawSearchResponse | null | undefined
): ParsedSearchItem[] {
  const rawItems =
    payload?.items ??
    payload?.data?.items ??
    payload?.data?.centralize_item_card?.item_cards ??
    payload?.data?.item_cards ??
    [];
  if (!Array.isArray(rawItems)) return [];
  const out: ParsedSearchItem[] = [];
  for (const wrapper of rawItems) {
    const parsed = normalizeSearchItem(wrapper);
    if (parsed) out.push(parsed);
  }
  return out;
}
