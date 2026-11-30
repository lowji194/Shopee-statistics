import { buildChatGptReviewPrompt } from './review-analyzer';
import type {
  AffiliateConfigResponse,
  AffiliateOpenOfferResponse,
  AffiliateRecommendationsRequest,
  AffiliateRecommendationsResponse,
} from './affiliate-types';
import type {
  AntiCaptchaCooldownState,
  BetterPricesResult,
  CompareSearchMode,
  ConnectionStatus,
  DomProductSnapshot,
  FetchApiRequest,
  FetchApiResponse,
  GridBadgesData,
  Locale,
  PriceHistoryPoint,
  PriceWatchItem,
  ProductInsightsResult,
  ReviewItem,
  ReviewScanOptions,
  ReviewSummaryStats,
  SessionHealthInfo,
  UserProfileResponse,
  WidgetData,
} from './types';

export interface MessagePayloads {
  checkStatus: { req: undefined; res: ConnectionStatus };
  recheckStatus: { req: undefined; res: ConnectionStatus };
  focusShopeeTab: { req: undefined; res: boolean };
  getUserProfile: { req: undefined; res: UserProfileResponse };
  getSessionHealth: { req: undefined; res: SessionHealthInfo };
  getWidgetData: { req: undefined; res: WidgetData };
  startScan: {
    req: { listTypes: number[]; forceFull?: boolean };
    res: { started: boolean; reason?: string };
  };
  abortScan: { req: undefined; res: { ok: boolean } };
  addPriceWatch: {
    req: { url: string; targetPrice?: number | null };
    res: { ok: boolean; watch?: PriceWatchItem; error?: string };
  };
  removePriceWatch: {
    req: { shopId: number; itemId: number };
    res: { ok: boolean };
  };
  listPriceWatches: { req: undefined; res: PriceWatchItem[] };
  getPriceWatch: {
    req: { shopId: number; itemId: number };
    res: PriceWatchItem | null;
  };
  setPriceWatchTarget: {
    req: { shopId: number; itemId: number; targetPrice: number | null };
    res: { ok: boolean; watch?: PriceWatchItem | null };
  };
  getPriceHistory: {
    req: { shopId: number; itemId: number };
    res: PriceHistoryPoint[];
  };
  recheckPriceWatch: {
    req: { shopId: number; itemId: number };
    res: { ok: boolean; watch?: PriceWatchItem; error?: string };
  };
  checkPriceWatchesNow: {
    req: undefined;
    res: { checked: number; drops: number; error?: string };
  };
  getProductInsights: {
    req: { url: string; domSnapshot?: DomProductSnapshot; passiveOnly?: boolean };
    res: ProductInsightsResult;
  };
  findBetterPrices: {
    req: {
      title: string;
      itemId: number;
      shopId?: number;
      currentPrice: number;
      priceMax?: number;
      categoryId?: number;
      brand?: string;
      model?: string;
      mode?: CompareSearchMode;
    };
    res: BetterPricesResult;
  };
  getAffiliateConfig: {
    req: { force?: boolean } | undefined;
    res: AffiliateConfigResponse;
  };
  getAffiliateRecommendations: {
    req: AffiliateRecommendationsRequest;
    res: AffiliateRecommendationsResponse;
  };
  openAffiliateOffer: {
    req: { offerId: string; sourceCode: string };
    res: AffiliateOpenOfferResponse;
  };
  getGridBadgesData: {
    req: undefined;
    res: GridBadgesData;
  };
  startReviewScan: {
    req: ReviewScanOptions;
    res: { started: boolean; reason?: string };
  };
  abortReviewScan: { req: undefined; res: { ok: boolean } };
  fetchAPI: { req: FetchApiRequest; res: FetchApiResponse };
  abortAll: { req: undefined; res: { ok: boolean } };
  getApiSamples: { req: undefined; res: unknown[] };
  getAntiCaptchaState: { req: undefined; res: AntiCaptchaCooldownState };
  clearAntiCaptchaCooldown: { req: undefined; res: AntiCaptchaCooldownState };
  openChatGptReviewAnalysis: {
    req: {
      title: string;
      noteContent: string;
      summaryCountsLine: string;
      fallbackUrl: string;
      truncatedForUrl: boolean;
      locale: Locale;
    };
    res: {
      ok: boolean;
      chatGptUrl: string;
      noteUrl?: string;
      provider: 'direct' | 'anotepad' | 'dpaste' | 'fallback';
      error?: string;
    };
  };
  keepalive: { req: undefined; res: { ok: boolean } };
}

export type MessageType = keyof MessagePayloads;

export interface RuntimeEnvelope<K extends MessageType = MessageType> {
  __shopeeStatics: true;
  type: K;
  data: MessagePayloads[K]['req'];
}

export async function sendMessage<K extends MessageType>(
  type: K,
  data: MessagePayloads[K]['req']
): Promise<MessagePayloads[K]['res']> {
  const envelope: RuntimeEnvelope<K> = {
    __shopeeStatics: true,
    type,
    data,
  };
  const response = (await chrome.runtime.sendMessage(envelope)) as
    | { ok: true; res: MessagePayloads[K]['res'] }
    | { ok: false; error: string }
    | undefined;
  if (!response) {
    throw new Error(`No response for message "${type}"`);
  }
  if (!response.ok) {
    throw new Error(response.error);
  }
  return response.res;
}

/**
 * Shared client helper to open ChatGPT with 100% of review data (auto-uploading
 * long lists to a public temp note via background worker to bypass URL limits).
 */
export async function requestChatGptReviewAnalysis(params: {
  title: string;
  reviews: ReviewItem[];
  summary?: ReviewSummaryStats;
  ratingBreakdown?: number[];
  locale: Locale;
}): Promise<MessagePayloads['openChatGptReviewAnalysis']['res']> {
  const { noteContent, fullPrompt, chatGptUrl, truncatedForUrl, summaryCountsLine } =
    buildChatGptReviewPrompt(params);
  // Fire-and-forget clipboard backup; never await it because Chromium can hang
  // clipboard.writeText() waiting for focus/permission before upload begins.
  try {
    void navigator.clipboard?.writeText(fullPrompt).catch(() => {});
  } catch {
    // ignore clipboard errors in restricted frames
  }
  try {
    return await sendMessage('openChatGptReviewAnalysis', {
      title: params.title,
      noteContent,
      summaryCountsLine,
      fallbackUrl: chatGptUrl,
      truncatedForUrl,
      locale: params.locale,
    });
  } catch (err) {
    if (typeof window !== 'undefined') {
      window.open(chatGptUrl, '_blank', 'noopener,noreferrer');
    }
    return {
      ok: false,
      chatGptUrl,
      provider: 'fallback',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
