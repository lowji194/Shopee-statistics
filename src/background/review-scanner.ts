import {
  LOGIN_REQUIRED_ERRNO,
  RATINGS_API,
  RETRYABLE_ERROR_CODES,
  REVIEW_PAGE_LIMIT,
} from '../shared/constants';
import { analyzeReviewsAndDeal } from '../shared/review-analyzer';
import { computeReviewVariantStats } from '../shared/stats';
import type {
  ApiErrorCode,
  ReviewItem,
  ReviewPurchaseAudit,
  ReviewScanProgress,
  ReviewScanResult,
  ReviewSummaryStats,
} from '../shared/types';
import { getAntiCaptchaState } from './anti-captcha';
import {
  abortAllOffscreen,
  abortTabBridge,
  fetchApiSmart,
} from './offscreen-manager';
import { getProductInsights } from './product-insights';

const MAX_RETRIES = 2;

interface RawRating {
  cmtid?: number | null;
  ctime?: number | null;
  userid?: number | null;
  rating_star?: number | null;
  comment?: string | null;
  author_username?: string | null;
  anonymous?: boolean | null;
  images?: string[] | null;
  videos?: unknown[] | null;
  like_count?: number | null;
  is_repeated_purchase?: boolean | null;
  has_template_tag?: boolean | null;
  ItemRatingReply?: {
    is_hidden?: boolean | null;
    comment?: string | null;
  } | null;
  product_items?: Array<{
    name?: string | null;
    model_name?: string | null;
    options?: string[] | null;
  }> | null;
  original_item_info?: {
    name?: string | null;
  } | null;
}

interface RawRatingsResponse {
  error?: number | null;
  error_msg?: string | null;
  data?: {
    ratings?: RawRating[] | null;
    has_more?: boolean | null;
    item_rating_summary?: {
      rating_total?: number | null;
      rating_count?: number[] | null;
      rcount_with_context?: number | null;
      rcount_with_media?: number | null;
      rcount_with_image?: number | null;
      rcount_repeat_purchase?: number | null;
      rcount_folded?: number | null;
    } | null;
    item_rating_count?: number | null;
  } | null;
}

function buildRatingsUrl(params: {
  shopId: number;
  itemId: number;
  offset: number;
  limit: number;
  starFilter: number;
  needsMedia: boolean;
  needsComment: boolean;
}): string {
  const filter = params.needsMedia ? 3 : params.needsComment ? 1 : 0;
  if (filter === 0 && params.starFilter === 0) {
    const simpleQs = new URLSearchParams({
      filter: '0',
      flag: '1',
      itemid: String(params.itemId),
      limit: String(params.limit),
      offset: String(params.offset),
      shopid: String(params.shopId),
      type: '0',
    });
    return `${RATINGS_API}?${simpleQs.toString()}`;
  }

  const qs = new URLSearchParams({
    filter: String(filter),
    flag: '1',
    limit: String(params.limit),
    offset: String(params.offset),
    type: String(params.starFilter),
    shopid: String(params.shopId),
    itemid: String(params.itemId),
  });
  return `${RATINGS_API}?${qs.toString()}`;
}

function extractVariant(rating: RawRating): string {
  const items = rating.product_items ?? [];
  const parts: string[] = [];
  for (const item of items) {
    const opts = item?.options ?? [];
    if (opts.length > 0) {
      parts.push(opts.join(' / '));
      continue;
    }
    if (typeof item?.model_name === 'string' && item.model_name.trim()) {
      parts.push(item.model_name.trim());
    }
  }
  return parts.join(' | ');
}

function normalizeRating(raw: RawRating): ReviewItem {
  const author = (raw.author_username ?? '').trim();
  const ctime = typeof raw.ctime === 'number' ? raw.ctime : 0;
  const dateObj = ctime > 0 ? new Date(ctime * 1000) : null;
  const imageHashes = Array.isArray(raw.images)
    ? raw.images.filter((s): s is string => typeof s === 'string' && s.length > 0).slice(0, 6)
    : undefined;
  const hasMedia =
    Boolean(imageHashes && imageHashes.length > 0) ||
    (Array.isArray(raw.videos) && raw.videos.length > 0);
  return {
    cmtid: typeof raw.cmtid === 'number' ? raw.cmtid : 0,
    ctimeSec: ctime > 0 ? ctime : undefined,
    date: dateObj && !Number.isNaN(dateObj.getTime()) ? dateObj.toISOString() : '',
    ratingStar: typeof raw.rating_star === 'number' ? raw.rating_star : 0,
    author: author || (raw.anonymous ? '(anonymous)' : ''),
    userId: typeof raw.userid === 'number' && raw.userid > 0 ? raw.userid : undefined,
    anonymous: Boolean(raw.anonymous),
    comment: (raw.comment ?? '').trim(),
    variant: extractVariant(raw),
    likeCount: typeof raw.like_count === 'number' ? raw.like_count : 0,
    hasMedia,
    imageHashes: imageHashes && imageHashes.length > 0 ? imageHashes : undefined,
    isRepeatedPurchase: Boolean(raw.is_repeated_purchase),
    hasSellerReply: Boolean(raw.ItemRatingReply && !raw.ItemRatingReply.is_hidden),
    hasTemplateTag: Boolean(raw.has_template_tag),
  };
}

function extractSummaryStats(
  rawSummary: NonNullable<RawRatingsResponse['data']>['item_rating_summary']
): ReviewSummaryStats | undefined {
  if (!rawSummary) return undefined;
  const rawCounts = Array.isArray(rawSummary.rating_count)
    ? rawSummary.rating_count.map((n) => (typeof n === 'number' && n > 0 ? n : 0))
    : [];
  return {
    ratingTotal: rawSummary.rating_total ?? 0,
    ratingCounts: rawCounts.length >= 5 ? rawCounts.slice(0, 5) : [0, 0, 0, 0, 0],
    withContextCount: rawSummary.rcount_with_context ?? 0,
    withMediaCount:
      rawSummary.rcount_with_media ?? rawSummary.rcount_with_image ?? 0,
    repeatPurchaseCount: rawSummary.rcount_repeat_purchase ?? 0,
    foldedCount: rawSummary.rcount_folded ?? 0,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface ReviewScanController {
  abort: () => void;
}

export function startReviewScanJob(params: {
  shopId: number;
  itemId: number;
  starFilter: number;
  needsMedia: boolean;
  needsComment: boolean;
  maxPages?: number;
  starFilters?: number[];
  proAnalyze?: boolean;
  pageUrl?: string;
  preferredTabId?: number;
  onProgress: (progress: ReviewScanProgress) => void;
  onComplete: (result: ReviewScanResult) => void;
}): ReviewScanController {
  const controller = new AbortController();

  void runReviewScan({
    ...params,
    signal: controller.signal,
  })
    .then(params.onComplete)
    .catch((err) => {
      params.onComplete({
        phase: 'error',
        reviews: [],
        variantStats: [],
        total: 0,
        shopId: params.shopId,
        itemId: params.itemId,
        errorCode: 'UNKNOWN',
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    });

  return {
    abort: () => controller.abort(),
  };
}

async function runReviewScan(params: {
  shopId: number;
  itemId: number;
  starFilter: number;
  needsMedia: boolean;
  needsComment: boolean;
  maxPages?: number;
  starFilters?: number[];
  proAnalyze?: boolean;
  pageUrl?: string;
  preferredTabId?: number;
  signal: AbortSignal;
  onProgress: (progress: ReviewScanProgress) => void;
}): Promise<ReviewScanResult> {
  const {
    shopId,
    itemId,
    starFilter,
    needsMedia,
    needsComment,
    maxPages,
    starFilters,
    proAnalyze,
    pageUrl,
    preferredTabId,
    signal,
    onProgress,
  } = params;

  const referrer =
    pageUrl && pageUrl.startsWith('https://shopee.vn/')
      ? pageUrl
      : `https://shopee.vn/product-i.${shopId}.${itemId}`;

  signal.addEventListener(
    'abort',
    () => {
      void abortTabBridge(preferredTabId);
      void abortAllOffscreen();
    },
    { once: true }
  );

  const filtersToRun =
    Array.isArray(starFilters) && starFilters.length > 0
      ? [...new Set(starFilters)]
      : [starFilter];

  const reviews: ReviewItem[] = [];
  const seenIds = new Set<number>();
  let productTitle = '';
  let summary: ReviewSummaryStats | undefined;
  let total = 0;
  let totalPagesScanned = 0;
  let retries = 0;
  let errorCode: ApiErrorCode | undefined;
  let errorMessage = '';

  const cd = await getAntiCaptchaState();
  if (cd.active) {
    return {
      phase: 'error',
      reviews: [],
      variantStats: [],
      total: 0,
      shopId,
      itemId,
      errorCode: cd.reasonCode ?? 'FORBIDDEN',
      errorMessage: `Shopee anti-captcha cooldown (${Math.ceil(cd.remainingMs / 60_000)}m remaining)`,
    };
  }

  for (const activeStarFilter of filtersToRun) {
    if (signal.aborted || errorCode) break;
    let offset = 0;

    while (!signal.aborted) {
      if (maxPages && totalPagesScanned >= maxPages) break;

      const midCd = await getAntiCaptchaState();
      if (midCd.active) {
        errorCode = midCd.reasonCode ?? 'FORBIDDEN';
        errorMessage = `Shopee anti-captcha cooldown (${Math.ceil(midCd.remainingMs / 60_000)}m remaining)`;
        break;
      }

      const url = buildRatingsUrl({
        shopId,
        itemId,
        offset,
        limit: REVIEW_PAGE_LIMIT,
        starFilter: activeStarFilter,
        needsMedia,
        needsComment,
      });

      const res = await fetchApiSmart<RawRatingsResponse>(
        { url, referrer },
        preferredTabId
      );
      if (!res.ok) {
        const code = res.errorCode ?? 'UNKNOWN';
        if (!RETRYABLE_ERROR_CODES.has(code) || code === 'RATE_LIMIT') {
          errorCode = code;
          errorMessage = res.error ?? `Non-retryable error (${code})`;
          onProgress({
            phase: 'error',
            fetched: reviews.length,
            total,
            errorCode: code,
          });
          break;
        }
        retries++;
        if (retries > MAX_RETRIES) {
          errorCode = code;
          errorMessage = res.error ?? `Retry limit exceeded (${code})`;
          onProgress({
            phase: 'error',
            fetched: reviews.length,
            total,
            errorCode: code,
          });
          break;
        }
        onProgress({
          phase: 'scanning',
          fetched: reviews.length,
          total,
          messageKey: 'scanRetry',
          messageParams: [retries, MAX_RETRIES, 5 * retries],
        });
        await sleep(2000 * retries);
        continue;
      }

      const payload = res.data;
      if (!payload || typeof payload !== 'object') {
        errorCode = 'UNKNOWN';
        errorMessage = 'Invalid review API response';
        onProgress({
          phase: 'error',
          fetched: reviews.length,
          total,
          errorCode,
          messageKey: 'scanApiSchemaChanged',
        });
        break;
      }

      const apiErr = payload.error;
      if (apiErr && apiErr !== 0) {
        if (apiErr === LOGIN_REQUIRED_ERRNO) {
          errorCode = 'LOGIN_REQUIRED';
          errorMessage = 'Not signed in to shopee.vn';
          onProgress({
            phase: 'error',
            fetched: reviews.length,
            total,
            errorCode,
            messageKey: 'errorLoginRequired',
          });
          break;
        }
        retries++;
        if (retries > MAX_RETRIES) {
          errorCode = 'API_ERROR';
          errorMessage = `Shopee API error ${apiErr}`;
          onProgress({
            phase: 'error',
            fetched: reviews.length,
            total,
            errorCode,
          });
          break;
        }
        onProgress({
          phase: 'scanning',
          fetched: reviews.length,
          total,
          messageKey: 'scanApiError',
          messageParams: [apiErr, retries, MAX_RETRIES],
        });
        await sleep(2000 * retries);
        continue;
      }

      retries = 0;
      totalPagesScanned++;
      const data = payload.data;

      if (!summary) {
        summary = extractSummaryStats(data?.item_rating_summary);
      }

      if (total === 0) {
        if (summary && !needsMedia && !needsComment) {
          const targetedSum = filtersToRun.reduce((acc, s) => {
            if (s >= 1 && s <= 5) return acc + (summary!.ratingCounts[s - 1] ?? 0);
            return acc + summary!.ratingTotal;
          }, 0);
          total = targetedSum > 0 ? targetedSum : summary.ratingTotal;
        } else {
          total =
            data?.item_rating_summary?.rating_total ??
            data?.item_rating_count ??
            0;
        }
      }

      const batch = data?.ratings ?? [];
      if (!Array.isArray(batch) || batch.length === 0) break;

      let addedThisPage = 0;
      for (const raw of batch) {
        if (!productTitle) {
          productTitle =
            raw.original_item_info?.name?.trim() ||
            raw.product_items?.[0]?.name?.trim() ||
            '';
        }
        const cmtid = typeof raw.cmtid === 'number' ? raw.cmtid : 0;
        if (cmtid && seenIds.has(cmtid)) continue;
        if (cmtid) seenIds.add(cmtid);
        reviews.push(normalizeRating(raw));
        addedThisPage++;
      }

      onProgress({
        phase: 'scanning',
        fetched: reviews.length,
        total,
      });

      if (data?.has_more === false || addedThisPage === 0) break;
      offset += batch.length;
      if (!res.fromCache) {
        const baseDelay =
          totalPagesScanned > 0 && totalPagesScanned % 10 === 0 ? 2800 : 900;
        const jitter = Math.floor(Math.random() * 700);
        await sleep(baseDelay + jitter);
      } else {
        await sleep(40);
      }
    }
  }

  const variantStats = computeReviewVariantStats(reviews);

  let audit: ReviewPurchaseAudit | undefined;
  const shouldAudit = Boolean(
    proAnalyze || (Array.isArray(starFilters) && starFilters.length > 0)
  );
  if (shouldAudit && reviews.length > 0) {
    const insights = await getProductInsights(
      referrer,
      preferredTabId,
      undefined,
      true
    ).catch(() => null);
    if (!productTitle && insights?.ok && insights.title) {
      productTitle = insights.title;
    }
    audit = analyzeReviewsAndDeal({
      reviews,
      summary,
      insights: insights?.ok ? insights : null,
    });
  }

  if (signal.aborted) {
    return {
      phase: 'aborted',
      productTitle: productTitle || undefined,
      reviews,
      variantStats,
      total,
      shopId,
      itemId,
      summary,
      audit,
    };
  }

  if (errorCode && reviews.length === 0) {
    return {
      phase: 'error',
      productTitle: productTitle || undefined,
      reviews,
      variantStats,
      total,
      shopId,
      itemId,
      summary,
      errorCode,
      errorMessage,
    };
  }

  return {
    phase: 'done',
    productTitle: productTitle || undefined,
    reviews,
    variantStats,
    total,
    shopId,
    itemId,
    summary,
    audit,
    ...(errorCode ? { errorCode, errorMessage } : {}),
  };
}
