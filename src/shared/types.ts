import type { AffiliateRecommendationsStatus } from './affiliate-types';

export type Locale = 'en' | 'vi';
export type ThemeMode = 'light' | 'dark';

export type ApiErrorCode =
  | 'AUTH'
  | 'LOGIN_REQUIRED'
  | 'NO_SESSION'
  | 'FORBIDDEN'
  | 'RATE_LIMIT'
  | 'TIMEOUT'
  | 'NETWORK'
  | 'NOT_FOUND'
  | 'API_ERROR'
  | 'UNKNOWN';

export interface FetchApiRequest {
  url: string;
  method?: string;
  body?: string;
  referrer?: string;
  cacheOnly?: boolean;
}

export interface FetchApiResponse<T = unknown> {
  ok: boolean;
  status?: number;
  data?: T;
  fromCache?: boolean;
  error?: string;
  errorCode?: ApiErrorCode;
}

export interface ShopeeAccountInfo {
  userId: number;
  username: string;
  shopId: number | null;
}

export interface SessionCookieEntry {
  name: string;
  role: 'login' | 'session' | 'csrf' | 'security';
  sessionOnly: boolean;
  expiresAtMs: number | null;
  httpOnly: boolean;
}

export interface SessionHealthInfo {
  hasLoginCookie: boolean;
  status: 'active' | 'expiring_soon' | 'missing';
  loginExpiresAtMs: number | null;
  sessionExpiresAtMs: number | null;
  antiBotExpiresAtMs: number | null;
  csrfSessionOnly: boolean;
  checkedAt: number;
  cookies: SessionCookieEntry[];
}

export interface OrderItem {
  name: string;
  /** Raw Shopee price (multiply by 1 / 100_000 for VND) */
  price: number;
  /** Original item_price before order-level vouchers/discounts */
  itemPrice?: number;
  priceBeforeDiscount?: number;
  qty: number;
  shopName: string;
  shopId?: number;
  shopUsername?: string;
  image?: string;
  itemId?: number;
  modelName?: string;
  itemStatus?: number;
}

export interface OrderRecord {
  orderId: number;
  status: string;
  createTime: number;
  listType: number;
  finalTotal: number;
  subtotal: number;
  productCount: number;
  items: OrderItem[];
}

export type PeriodFilter =
  | { type: 'all' }
  | { type: 'year'; year: number }
  | { type: 'last12' }
  | { type: 'custom'; startDate: string; endDate: string };

export interface ShopStat {
  name: string;
  shopId?: number;
  shopUsername?: string;
  orders: number;
  spend: number;
}

export interface TopItemStat {
  name: string;
  count: number;
  image?: string;
  itemId?: number;
  shopId?: number;
}

export interface ExpensiveItemStat {
  name: string;
  price: number;
  qty: number;
  shop: string;
  image?: string;
  itemId?: number;
  shopId?: number;
  orderId: number;
  itemIndex: number;
}

export interface SpendingStats {
  orderCount: number;
  totalSpent: number;
  totalSaved: number;
  refundedCount: number;
  refundedAmount: number;
  refundedItemsAmount: number;
  totalItems: number;
  totalShops: number;
  avgOrderValue: number;
  monthlyAvgSpend: number;
  monthlyAvgOrders: number;
  shopCount: Record<string, number>;
  shopSpend: Record<string, number>;
  monthlySpend: Record<string, number>;
  monthlySorted: Array<[string, number]>;
  topShops: ShopStat[];
  topShopsByOrders: ShopStat[];
  topItems: TopItemStat[];
  expensiveItems: ExpensiveItemStat[];
  lastOrderDate?: string;
  peakMonth?: { month: string; amount: number };
  longestStreak: number;
  spendingVelocity: number;
  favoriteDayOfWeek?: number;
  favoriteHour?: number;
}

export interface SearchIndexItem {
  key: string;
  name: string;
  nameLower: string;
  price: number;
  qty: number;
  shopName: string;
  shopNameLower: string;
  image?: string;
  itemId?: number;
  shopId?: number;
  modelName?: string;
  modelNameLower: string;
  createTime: number;
}

export interface PriceWatchItem {
  key: string;
  itemId: number;
  shopId: number;
  title: string;
  image: string;
  basePrice: number;
  targetPrice?: number | null;
  addedAt: number;
  lastCheckedAt: number;
  lastCheckedPrice: number;
  lastAlertedPrice: number | null;
}

export interface PriceHistoryPoint {
  ts: number;
  price: number;
  originalPrice?: number;
}

export interface PriceHistoryRecord {
  key: string;
  shopId: number;
  itemId: number;
  points: PriceHistoryPoint[];
}

export type DealSignalKind =
  | 'atRecordedLow'
  | 'belowAvg'
  | 'aboveAvg'
  | 'possibleFakeDiscount'
  | 'targetReached'
  | 'singlePoint';

export interface DealAnalysis {
  currentPrice: number;
  listedOriginalPrice: number | null;
  claimedDiscountPct: number;
  minPrice: number;
  maxPrice: number;
  avgPrice: number;
  pctVsAvg: number;
  pctVsBaseline: number;
  pointCount: number;
  verdictTone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  verdictKey: 'dealBest' | 'dealGood' | 'dealFair' | 'dealHigh' | 'dealFakeWarning' | 'dealNewTrack';
  signals: DealSignalKind[];
}

export interface ShopTrustInfo {
  shopId: number;
  name: string;
  username?: string;
  isOfficialShop: boolean;
  isPreferredPlus: boolean;
  isPreferred: boolean;
  ratingStar: number;
  ratingGood: number;
  ratingNormal: number;
  ratingBad: number;
  responseRate: number;
  responseTimeSec: number;
  followerCount: number;
  itemCount: number;
  joinedAtSec: number;
  trustScore: number;
  trustTone: 'success' | 'warning' | 'danger' | 'neutral';
}

export type CompareMatchGroup = 'same_model' | 'alternative';
export type CompareSearchMode = 'compare' | 'related' | 'price_asc';

export interface BetterPriceOffer {
  itemId: number;
  shopId: number;
  name: string;
  image: string;
  price: number;
  priceMax?: number;
  priceBeforeDiscount?: number;
  ratingStar: number;
  historicalSold: number;
  isOfficialShop: boolean;
  isPreferred: boolean;
  similarity: number;
  savingsAmount: number;
  savingsPct: number;
  location: string;
  isAffiliate?: boolean;
  affiliateAvailable?: boolean;
  offerId?: string;
  sourceCode?: string;
  matchGroup?: CompareMatchGroup;
  productUrl?: string;
  brand?: string;
  model?: string;
}

export interface DomProductSnapshot {
  title?: string;
  image?: string;
  currentPrice?: number;
  listedOriginalPrice?: number | null;
  ratingStar?: number;
  historicalSold?: number;
  shopName?: string;
}

export interface PdpVariantInfo {
  modelId: number;
  name: string;
  price: number;
  priceBeforeDiscount: number | null;
  discountPct?: number;
  hasStock: boolean;
  stock: number | null;
  sold: number | null;
  isLowestPrice?: boolean;
  isPreOrder?: boolean;
  estimatedDays?: number;
  tierIndex?: number[];
  skuImage?: string;
}

export interface ShopVoucherInfo {
  code: string;
  title: string;
}

export interface ProductInsightsResult {
  ok: boolean;
  partialFromDom?: boolean;
  error?: string;
  errorCode?: ApiErrorCode;
  itemId: number;
  shopId: number;
  title: string;
  image: string;
  currentPrice: number;
  priceMax?: number;
  listedOriginalPrice: number | null;
  historicalSold: number;
  soldDisplay?: string;
  monthlySold: number;
  stock: number;
  stockDisplay?: string;
  ratingStar: number;
  ratingCount: number;
  history: PriceHistoryPoint[];
  deal: DealAnalysis;
  shopTrust: ShopTrustInfo | null;
  ratingBreakdown?: number[];
  commentCount?: number;
  likedCount?: number;
  productCreatedAtSec?: number;
  variants?: PdpVariantInfo[];
  shopVouchers?: ShopVoucherInfo[];
  finalPriceVouchers?: Array<{ code: string; promotionId: number }>;
  flashSaleEndSec?: number;
  categoryId?: number;
  brand?: string;
  model?: string;
}

export interface SearchMarketExportRow {
  itemId: number;
  shopId: number;
  name: string;
  price: number;
  priceBeforeDiscount?: number;
  discountPct?: number;
  ratingStar: number;
  ratingCount?: number;
  ratingCounts?: number[];
  badRatingPct?: number;
  historicalSold: number;
  monthlySold?: number;
  estimatedMonthlyRevenueRaw?: number;
  isOfficialShop: boolean;
  isPreferred: boolean;
  isAds: boolean;
  isSoldOut: boolean;
  shopName?: string;
  location: string;
  shopVoucherLabel?: string;
}

export interface BetterPricesResult {
  ok: boolean;
  offers: BetterPriceOffer[];
  searchKeyword: string;
  fallbackSearchUrl: string;
  mode?: CompareSearchMode;
  affiliateStatus?: AffiliateRecommendationsStatus;
  consentRequired?: boolean;
  error?: string;
}

export interface GridBadgesData {
  purchasedByItemId: Record<string, { count: number; lastPriceVnd: number; lastOrderTime: number }>;
  watchedByItemId: Record<string, { basePrice: number; lastCheckedPrice: number; targetPrice?: number | null }>;
  dealByItemId?: Record<
    string,
    {
      verdictKey: DealAnalysis['verdictKey'];
      verdictTone: DealAnalysis['verdictTone'];
      claimedDiscountPct: number;
      pctVsAvg: number;
    }
  >;
}

export interface ReviewItem {
  cmtid: number;
  ctimeSec?: number;
  date: string;
  ratingStar: number;
  author: string;
  userId?: number;
  anonymous?: boolean;
  comment: string;
  variant: string;
  likeCount: number;
  hasMedia: boolean;
  imageHashes?: string[];
  isRepeatedPurchase?: boolean;
  hasSellerReply?: boolean;
  hasTemplateTag?: boolean;
}

export interface ReviewSummaryStats {
  ratingTotal: number;
  ratingCounts: number[]; // [1star, 2star, 3star, 4star, 5star]
  withContextCount: number;
  withMediaCount: number;
  repeatPurchaseCount: number;
  foldedCount: number;
}

export interface AuditSignal {
  tone: 'success' | 'warning' | 'danger' | 'info';
  key: string;
  params?: Array<string | number>;
}

export interface AuditTopicCount {
  topicKey: string;
  count: number;
  pct: number;
}

export interface AuditReviewQuote {
  ratingStar: number;
  author: string;
  date: string;
  variant: string;
  comment: string;
  likeCount: number;
  hasMedia: boolean;
  reason?: string;
}

export interface ReviewPurchaseAudit {
  overallScore: number; // 0-100 buyworthiness
  verdict: 'buy' | 'caution' | 'avoid';
  verdictTone: 'success' | 'warning' | 'danger';
  scannedCount: number;
  target45Count: number;
  coveragePct: number;
  avgStarOverall: number;
  fourFivePct: number;
  badStarPct: number;
  badStarCount: number;
  repeatBuyerPct: number;
  withContextPct: number;
  withMediaPct: number;
  sellerReplyRatePct: number;
  seedingRiskScore: number; // 0-100 (higher = more suspicious)
  seedingRiskLevel: 'low' | 'moderate' | 'high';
  seedingMetrics: {
    duplicateCommentCount: number;
    duplicateCommentPct: number;
    lowEffortCount: number;
    lowEffortPct: number;
    anonymousPct: number;
    multiReviewUsersCount: number;
    reusedImageCount: number;
    peakDayDate: string | null;
    peakDayCount: number;
    peakDaySharePct: number;
    ratingToSoldRatioPct: number | null;
  };
  signals: AuditSignal[];
  priceSignals: AuditSignal[];
  prosTopics: AuditTopicCount[];
  consTopics: AuditTopicCount[];
  notableReviews: {
    caveats4Star: AuditReviewQuote[];
    suspiciousSamples: AuditReviewQuote[];
    helpfulSamples: AuditReviewQuote[];
  };
}

export interface ReviewVariantStat {
  variant: string;
  count: number;
  percentage: number;
  avgRating: number;
  starCounts: Record<number, number>;
}

export interface ReviewScanOptions {
  url: string;
  starFilter: number;
  needsMedia: boolean;
  needsComment: boolean;
  maxPages?: number;
  starFilters?: number[];
  proAnalyze?: boolean;
}

export interface ReviewScanProgress {
  phase: 'scanning' | 'error';
  fetched: number;
  total: number;
  messageKey?: string;
  messageParams?: Array<string | number>;
  errorCode?: ApiErrorCode;
}

export interface TimelineMonthStat {
  monthKey: string; // YYYY-MM
  label: string; // MM/YY
  reviewCount: number;
  estOrders: number | null;
  isSpike: boolean;
  ratioVsAvg: number;
}

export interface ProductTimelineAnalysis {
  monthsActive: number;
  avgMonthlyOrdersEst: number | null;
  recentMonthlySold: number | null;
  totalTimelineReviews: number;
  avgReviewsPerMonth: number;
  months: TimelineMonthStat[];
  spikeMonths: TimelineMonthStat[];
  peakWindow: {
    startDate: string;
    endDate: string;
    count: number;
    sharePct: number;
  } | null;
}

export interface ReviewScanResult {
  phase: 'done' | 'aborted' | 'error';
  productTitle?: string;
  reviews: ReviewItem[];
  variantStats: ReviewVariantStat[];
  total: number;
  shopId: number;
  itemId: number;
  summary?: ReviewSummaryStats;
  audit?: ReviewPurchaseAudit;
  errorCode?: ApiErrorCode;
  errorMessage?: string;
}

export interface ScanProgress {
  phase: 'scanning' | 'error';
  message: string;
  messageKey?: string;
  messageParams?: Array<string | number>;
  scannedOrders: number;
  newOrdersScanned: number;
  cachedCount: number;
  currentOffset: number;
  errorCode?: ApiErrorCode;
}

export interface ScanResult {
  phase: 'done' | 'aborted' | 'error';
  message: string;
  messageKey?: string;
  messageParams?: Array<string | number>;
  orderCount: number;
  errorCode?: ApiErrorCode;
  scannedAt: number;
}

export interface ScanCheckpoint {
  listTypes: number[];
  currentListTypeIndex: number;
  currentOffset: number;
  savedAt: number;
}

export interface ConnectionStatus {
  connected: boolean;
  url?: string;
}

export type UserProfileResponse =
  | {
      ok: true;
      userId: number;
      nickname: string;
      username: string;
      shopId: number | null;
    }
  | {
      ok: false;
      errorCode: 'LOGIN_REQUIRED' | 'NO_SESSION';
    };

export interface WidgetData {
  monthlySpend: number;
  budget: number | null;
  scannedAt: number | null;
  hasData: boolean;
}

export interface BudgetAlertState {
  monthKey: string;
  firedThresholds: number[];
}

export interface ExtensionSettings {
  locale: Locale | null;
  theme: ThemeMode;
  monthlyBudget: number | null;
  budgetAlertState: BudgetAlertState | null;
  periodFilter: PeriodFilter;
  widgetEnabled: boolean;
  widgetPosition: { x: number; y: number } | null;
  widgetCollapsed: boolean;
  pdpAutoSelectTopVariant: boolean;
  gridBadgesEnabled: boolean;
  tutorialSeen: boolean;
  lastKnownOrderCount: number;
  priceWatchEnabled: boolean;
  priceWatchIntervalHours: 1 | 6 | 24;
  affiliateEnabled: boolean;
  affiliateConsentAccepted: boolean;
  affiliateAutoPdpEnabled: boolean;
  affiliateCompareEnabled: boolean;
  affiliateRelatedEnabled: boolean;
}

export type RuntimeEvent =
  | {
      kind: 'scan/state';
      snapshot: {
        active: boolean;
        progress: ScanProgress | null;
        result: ScanResult | null;
      };
    }
  | { kind: 'scan/progress'; progress: ScanProgress }
  | { kind: 'scan/result'; result: ScanResult }
  | { kind: 'connection/status'; status: ConnectionStatus }
  | {
      kind: 'budgetAlert';
      alert: {
        threshold: number;
        spent: number;
        budget: number;
        monthKey: string;
      };
    }
  | {
      kind: 'priceDrop';
      drop: {
        itemId: number;
        shopId: number;
        oldPrice: number;
        newPrice: number;
        detectedAt: number;
      };
    }
  | { kind: 'reviewScan/progress'; progress: ReviewScanProgress }
  | { kind: 'reviewScan/result'; result: ReviewScanResult }
  | { kind: 'captcha/cooldown'; state: AntiCaptchaCooldownState };

export interface AntiCaptchaCooldownState {
  active: boolean;
  untilMs: number | null;
  remainingMs: number;
  reasonCode?: ApiErrorCode;
  source?: string;
}
