export type AffiliateFeatureKey =
  | 'pdp_auto'
  | 'related_products'
  | 'price_asc'
  | 'product_compare'
  | 'search_page'
  | 'price_watch';

export interface AffiliateSubIds {
  subId1: string;
  subId2: string;
  subId3: string;
  subId4: string;
  subId5: string;
}

export interface AffiliateSourceConfig {
  feature: AffiliateFeatureKey;
  sourceCode: string;
  subIds: AffiliateSubIds;
  /** True only when the sourceCode is registered and active on the Affiliate Manager server. */
  registeredOnServer: boolean;
}

export interface AffiliateConfigResponse {
  enabled: boolean;
  version?: number;
  sourceRequired?: boolean;
  consentRequired?: boolean;
  affiliateDisclosure?: boolean;
  /** Optional list of registered sourceCodes if the server exposes it in future config versions. */
  sources?: string[];
}

export type AffiliateMatchType = 'same_model' | 'similar' | 'alternative';

export interface AffiliateRecommendationProduct {
  offerId: string;
  shopId: string;
  itemId: string;
  title: string;
  brand?: string;
  model?: string;
  priceMin: number;
  priceMax: number;
  rating: number;
  sold: number;
  imageUrl: string;
  productUrl: string;
  updatedAt?: number;
  similarity: number;
  matchType: string;
  savingsAmount?: number | null;
  affiliateAvailable: boolean;
}

export interface AffiliateRecommendationsRequest {
  feature: AffiliateFeatureKey;
  pageType: 'product' | 'search' | 'watch';
  shopId?: string;
  itemId?: string;
  title: string;
  currentPrice?: number;
  categoryId?: number;
  brand?: string;
  model?: string;
  subId4?: string;
  subId5?: string;
  limit?: number;
}

export type AffiliateRecommendationsStatus =
  | 'ready'
  | 'pending_source'
  | 'pending_link'
  | 'disabled'
  | 'unregistered_source'
  | 'consent_required'
  | 'error';

export interface AffiliateRecommendationsResponse {
  success: boolean;
  source?: string;
  sourceCode: string;
  subIds: AffiliateSubIds;
  status: AffiliateRecommendationsStatus;
  products: AffiliateRecommendationProduct[];
  error?: string;
}

export interface AffiliateOpenOfferRequest {
  offerId: string;
  sourceCode: string;
  userAction: 'open_offer';
}

export interface AffiliateOpenOfferResponse {
  success: boolean;
  url?: string;
  subIds?: AffiliateSubIds;
  error?: string;
}
