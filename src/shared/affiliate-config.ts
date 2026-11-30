import type {
  AffiliateConfigResponse,
  AffiliateFeatureKey,
  AffiliateSourceConfig,
  AffiliateSubIds,
} from './affiliate-types';

export const AFFILIATE_API_BASE = 'https://theloi.io.vn/ajx/affiliate/api/v1';

export const AFFILIATE_CONFIG_CACHE_MS = 15 * 60_000;
export const AFFILIATE_RECOMMEND_CACHE_MS = 20 * 60_000;
export const AFFILIATE_TIMEOUT_MS = 5_000;

const BASE_SOURCES: Record<AffiliateFeatureKey, Omit<AffiliateSourceConfig, 'subIds'> & { subId2: string }> = {
  pdp_auto: {
    feature: 'pdp_auto',
    sourceCode: 'ShopeeStaticsPDP',
    subId2: 'AutoRecommend',
    registeredOnServer: true,
  },
  related_products: {
    feature: 'related_products',
    sourceCode: 'ShopeeStaticsRelated',
    subId2: 'RelatedProducts',
    registeredOnServer: true,
  },
  price_asc: {
    feature: 'price_asc',
    sourceCode: 'ShopeeStaticsPriceAsc',
    subId2: 'PriceAscending',
    registeredOnServer: true,
  },
  product_compare: {
    feature: 'product_compare',
    sourceCode: 'ShopeeStatics',
    subId2: 'ProductCompare',
    registeredOnServer: true,
  },
  search_page: {
    feature: 'search_page',
    sourceCode: 'ShopeeStaticsSearch',
    subId2: 'SearchPage',
    registeredOnServer: true,
  },
  price_watch: {
    feature: 'price_watch',
    sourceCode: 'ShopeeStaticsWatch',
    subId2: 'PriceWatch',
    registeredOnServer: true,
  },
};

export function getAffiliateSourceConfig(
  feature: AffiliateFeatureKey,
  subId4 = '',
  subId5 = '',
  serverConfig?: AffiliateConfigResponse | null
): AffiliateSourceConfig & { isActiveOnServer: boolean } {
  const entry = BASE_SOURCES[feature];
  const subIds: AffiliateSubIds = {
    subId1: 'ShopeeStatics',
    subId2: entry.subId2,
    subId3: 'Chrome',
    subId4: subId4.trim(),
    subId5: subId5.trim(),
  };

  const advertisedOnServer = Array.isArray(serverConfig?.sources)
    ? serverConfig.sources.includes(entry.sourceCode)
    : false;

  return {
    feature: entry.feature,
    sourceCode: entry.sourceCode,
    subIds,
    registeredOnServer: entry.registeredOnServer,
    isActiveOnServer: entry.registeredOnServer || advertisedOnServer,
  };
}

export function isAllowedAffiliateUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return (
      host === 's.shopee.vn' ||
      host === 'shopee.vn' ||
      host.endsWith('.shopee.vn') ||
      host === 'shp.ee'
    );
  } catch {
    return false;
  }
}
