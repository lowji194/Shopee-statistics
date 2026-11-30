import {
  AFFILIATE_API_BASE,
  AFFILIATE_CONFIG_CACHE_MS,
  AFFILIATE_RECOMMEND_CACHE_MS,
  AFFILIATE_TIMEOUT_MS,
  getAffiliateSourceConfig,
  isAllowedAffiliateUrl,
} from '../shared/affiliate-config';
import type {
  AffiliateConfigResponse,
  AffiliateOpenOfferResponse,
  AffiliateRecommendationsRequest,
  AffiliateRecommendationsResponse,
} from '../shared/affiliate-types';
import { getSettings } from '../shared/storage';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const configCache: { entry: CacheEntry<AffiliateConfigResponse> | null } = {
  entry: null,
};
let configInFlight: Promise<AffiliateConfigResponse> | null = null;

const recommendCache = new Map<string, CacheEntry<AffiliateRecommendationsResponse>>();
const recommendInFlight = new Map<string, Promise<AffiliateRecommendationsResponse>>();

let backoffUntilMs = 0;
let consecutiveFailures = 0;

function registerFailure(): void {
  consecutiveFailures = Math.min(consecutiveFailures + 1, 4);
  const waitMs = Math.min(60_000, 15_000 * 2 ** (consecutiveFailures - 1));
  backoffUntilMs = Date.now() + waitMs;
}

function resetBackoff(): void {
  consecutiveFailures = 0;
  backoffUntilMs = 0;
}

function buildRecommendCacheKey(req: AffiliateRecommendationsRequest, sourceCode: string, subId2: string): string {
  const normTitle = req.title.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 120);
  return [
    req.feature,
    sourceCode,
    subId2,
    req.pageType,
    req.shopId || '',
    req.itemId || '',
    normTitle,
    req.currentPrice || 0,
    req.categoryId || 0,
    (req.brand || '').toLowerCase(),
    (req.model || '').toLowerCase(),
    req.limit || 8,
  ].join('|');
}

export async function getAffiliateConfig(force = false): Promise<AffiliateConfigResponse> {
  const now = Date.now();
  if (!force && configCache.entry && configCache.entry.expiresAt > now) {
    return configCache.entry.value;
  }
  if (configInFlight) return configInFlight;

  configInFlight = (async () => {
    try {
      const res = await fetch(`${AFFILIATE_API_BASE}/config`, {
        method: 'GET',
        signal: AbortSignal.timeout(AFFILIATE_TIMEOUT_MS),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = (await res.json()) as Partial<AffiliateConfigResponse>;
      const normalized: AffiliateConfigResponse = {
        enabled: Boolean(json.enabled),
        version: typeof json.version === 'number' ? json.version : undefined,
        sourceRequired: json.sourceRequired,
        consentRequired: json.consentRequired,
        affiliateDisclosure: json.affiliateDisclosure,
        sources: Array.isArray(json.sources) ? json.sources : undefined,
      };
      configCache.entry = {
        value: normalized,
        expiresAt: Date.now() + AFFILIATE_CONFIG_CACHE_MS,
      };
      resetBackoff();
      return normalized;
    } catch {
      return configCache.entry?.value ?? { enabled: false };
    } finally {
      configInFlight = null;
    }
  })();

  return configInFlight;
}

export async function fetchAffiliateRecommendations(
  req: AffiliateRecommendationsRequest
): Promise<AffiliateRecommendationsResponse> {
  const settings = await getSettings([
    'affiliateEnabled',
    'affiliateConsentAccepted',
    'affiliateAutoPdpEnabled',
    'affiliateCompareEnabled',
    'affiliateRelatedEnabled',
  ]);

  const fallbackSource = getAffiliateSourceConfig(req.feature, req.subId4, req.subId5);

  if (!settings.affiliateEnabled) {
    return {
      success: false,
      sourceCode: fallbackSource.sourceCode,
      subIds: fallbackSource.subIds,
      status: 'disabled',
      products: [],
    };
  }

  if (
    (req.feature === 'pdp_auto' && !settings.affiliateAutoPdpEnabled) ||
    (req.feature === 'product_compare' && !settings.affiliateCompareEnabled) ||
    (req.feature === 'related_products' && !settings.affiliateRelatedEnabled)
  ) {
    return {
      success: false,
      sourceCode: fallbackSource.sourceCode,
      subIds: fallbackSource.subIds,
      status: 'disabled',
      products: [],
    };
  }

  if (!settings.affiliateConsentAccepted) {
    return {
      success: false,
      sourceCode: fallbackSource.sourceCode,
      subIds: fallbackSource.subIds,
      status: 'consent_required',
      products: [],
    };
  }

  const serverConfig = await getAffiliateConfig();
  if (!serverConfig.enabled) {
    return {
      success: false,
      sourceCode: fallbackSource.sourceCode,
      subIds: fallbackSource.subIds,
      status: 'disabled',
      products: [],
    };
  }

  const sourceCfg = getAffiliateSourceConfig(
    req.feature,
    req.subId4,
    req.subId5,
    serverConfig
  );

  // Never send an unregistered sourceCode to the backend
  if (!sourceCfg.isActiveOnServer) {
    return {
      success: false,
      sourceCode: sourceCfg.sourceCode,
      subIds: sourceCfg.subIds,
      status: 'unregistered_source',
      products: [],
    };
  }

  const cacheKey = buildRecommendCacheKey(
    req,
    sourceCfg.sourceCode,
    sourceCfg.subIds.subId2
  );
  const now = Date.now();
  const cached = recommendCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const existingPromise = recommendInFlight.get(cacheKey);
  if (existingPromise) {
    return existingPromise;
  }

  if (now < backoffUntilMs) {
    return {
      success: false,
      sourceCode: sourceCfg.sourceCode,
      subIds: sourceCfg.subIds,
      status: 'error',
      products: [],
      error: 'backoff_active',
    };
  }

  const job = (async (): Promise<AffiliateRecommendationsResponse> => {
    try {
      const payload: Record<string, unknown> = {
        pageType: req.pageType,
        title: req.title.trim(),
        sourceCode: sourceCfg.sourceCode,
        subIds: sourceCfg.subIds,
        limit: req.limit ?? 8,
      };
      if (req.shopId) payload.shopId = req.shopId;
      if (req.itemId) payload.itemId = req.itemId;
      if (typeof req.currentPrice === 'number' && req.currentPrice > 0) {
        payload.currentPrice = Math.round(req.currentPrice);
      }
      if (typeof req.categoryId === 'number' && req.categoryId > 0) {
        payload.categoryId = req.categoryId;
      }
      if (req.brand?.trim()) payload.brand = req.brand.trim();
      if (req.model?.trim()) payload.model = req.model.trim();

      const res = await fetch(`${AFFILIATE_API_BASE}/recommendations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(AFFILIATE_TIMEOUT_MS),
      });

      const json = (await res.json()) as Partial<AffiliateRecommendationsResponse>;
      if (!res.ok || json.success === false) {
        if (res.status >= 500) registerFailure();
        return {
          success: false,
          sourceCode: sourceCfg.sourceCode,
          subIds: sourceCfg.subIds,
          status: 'error',
          products: [],
          error: json.error || `HTTP ${res.status}`,
        };
      }

      resetBackoff();
      const status =
        json.status === 'ready' ||
        json.status === 'pending_source' ||
        json.status === 'pending_link'
          ? json.status
          : 'ready';

      const result: AffiliateRecommendationsResponse = {
        success: true,
        source: json.source,
        sourceCode: json.sourceCode || sourceCfg.sourceCode,
        subIds: json.subIds ?? sourceCfg.subIds,
        status,
        products: Array.isArray(json.products) ? json.products : [],
      };

      // Cache ready, pending_source, and pending_link so we never poll repeatedly
      recommendCache.set(cacheKey, {
        value: result,
        expiresAt: Date.now() + AFFILIATE_RECOMMEND_CACHE_MS,
      });

      return result;
    } catch (err) {
      registerFailure();
      return {
        success: false,
        sourceCode: sourceCfg.sourceCode,
        subIds: sourceCfg.subIds,
        status: 'error',
        products: [],
        error: err instanceof Error ? err.message : 'network_error',
      };
    } finally {
      recommendInFlight.delete(cacheKey);
    }
  })();

  recommendInFlight.set(cacheKey, job);
  return job;
}

export async function openAffiliateOfferLink(params: {
  offerId: string;
  sourceCode: string;
}): Promise<AffiliateOpenOfferResponse> {
  if (!params.offerId || !params.sourceCode) {
    return { success: false, error: 'invalid_offer' };
  }

  try {
    const res = await fetch(`${AFFILIATE_API_BASE}/offers/link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        offerId: params.offerId,
        sourceCode: params.sourceCode,
        userAction: 'open_offer',
      }),
      signal: AbortSignal.timeout(AFFILIATE_TIMEOUT_MS),
    });

    const json = (await res.json()) as AffiliateOpenOfferResponse;
    if (!res.ok || !json.success || !json.url) {
      return { success: false, error: json.error || `HTTP ${res.status}` };
    }

    if (!isAllowedAffiliateUrl(json.url)) {
      return { success: false, error: 'blocked_url' };
    }

    return {
      success: true,
      url: json.url,
      subIds: json.subIds,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'network_error',
    };
  }
}
