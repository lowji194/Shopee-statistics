import { SHOPEE_PRICE_UNIT } from './constants';
import { scoreTitleSimilarity } from './deal-analyzer';
import type { AffiliateRecommendationProduct } from './affiliate-types';
import type { BetterPriceOffer, CompareMatchGroup } from './types';

const ACCESSORY_KEYWORDS = [
  'grip tape',
  'mieng dan',
  'dan chuot',
  'hop dung',
  'tui dung',
  'bao da',
  'op lung',
  'day sac',
  'cap sac',
  'receiver',
  'dau thu',
  'feet chuot',
  'mouse feet',
  'skate',
  'lot chuot',
  'mousepad',
  'keycap',
  'kinh cuong luc',
  'cuong luc',
  'nap pin',
  'vo chuot',
  'de sac',
  'dock sac',
  'gia do',
  'tui chong soc',
];

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isAccessoryTitle(normTitle: string): boolean {
  return ACCESSORY_KEYWORDS.some((kw) => normTitle.includes(kw));
}

export function extractModelTokens(title: string): string[] {
  const norm = normalizeText(title);
  if (!norm) return [];
  const tokens = norm.split(' ');
  const models: string[] = [];
  for (const tok of tokens) {
    if (tok.length < 2 || tok.length > 14) continue;
    const hasLetter = /[a-z]/.test(tok);
    const hasDigit = /\d/.test(tok);
    if (hasLetter && hasDigit) {
      models.push(tok);
    }
  }
  return Array.from(new Set(models));
}

export function classifyMatchGroup(params: {
  baseTitle: string;
  baseBrand?: string;
  baseModel?: string;
  candidateTitle: string;
  candidateBrand?: string;
  candidateModel?: string;
  serverMatchType?: string;
  similarity: number;
}): CompareMatchGroup {
  if (params.serverMatchType === 'same_model') {
    return 'same_model';
  }

  const baseNorm = normalizeText(params.baseTitle);
  const candNorm = normalizeText(params.candidateTitle);

  if (params.baseModel && params.candidateModel) {
    const bm = normalizeText(params.baseModel);
    const cm = normalizeText(params.candidateModel);
    if (bm && cm && bm === cm) return 'same_model';
  }

  const baseModels = extractModelTokens(baseNorm);
  const candModels = extractModelTokens(candNorm);
  if (baseModels.length > 0 && candModels.length > 0) {
    const overlap = baseModels.filter((m) => candModels.includes(m));
    if (overlap.length > 0 && params.similarity >= 0.4) {
      return 'same_model';
    }
  }

  if (params.baseBrand && params.candidateBrand) {
    const bb = normalizeText(params.baseBrand);
    const cb = normalizeText(params.candidateBrand);
    if (bb && cb && bb === cb && params.similarity >= 0.65) {
      return 'same_model';
    }
  }

  return params.similarity >= 0.72 ? 'same_model' : 'alternative';
}

export function isRelevantCandidate(params: {
  baseTitle: string;
  basePrice: number;
  candidateTitle: string;
  candidatePriceMin: number;
  similarity?: number;
}): { relevant: boolean; similarity: number } {
  const similarity =
    typeof params.similarity === 'number' && params.similarity > 0
      ? params.similarity
      : scoreTitleSimilarity(params.baseTitle, params.candidateTitle);

  const baseNorm = normalizeText(params.baseTitle);
  const candNorm = normalizeText(params.candidateTitle);

  if (!candNorm || similarity < 0.28) {
    return { relevant: false, similarity };
  }

  // Filter out accessories (grip tape, cases, cables) when user is viewing a main device
  if (!isAccessoryTitle(baseNorm) && isAccessoryTitle(candNorm)) {
    return { relevant: false, similarity };
  }

  // Filter out suspiciously cheap unrelated items (< 25% of base product price)
  if (
    params.basePrice > 0 &&
    params.candidatePriceMin > 0 &&
    params.candidatePriceMin < params.basePrice * 0.25
  ) {
    return { relevant: false, similarity };
  }

  return { relevant: true, similarity };
}

export function computeCompositeRelevanceScore(params: {
  similarity: number;
  matchGroup: CompareMatchGroup;
  rating: number;
  sold: number;
  baseBrand?: string;
  candidateBrand?: string;
}): number {
  let score = params.similarity * 100;
  if (params.matchGroup === 'same_model') score += 25;
  if (
    params.baseBrand &&
    params.candidateBrand &&
    normalizeText(params.baseBrand) === normalizeText(params.candidateBrand)
  ) {
    score += 10;
  }
  if (params.rating >= 4.7) score += 6;
  else if (params.rating >= 4.3) score += 3;
  if (params.sold >= 1000) score += 6;
  else if (params.sold >= 100) score += 3;
  return score;
}

export function normalizeAffiliateOffer(params: {
  product: AffiliateRecommendationProduct;
  sourceCode: string;
  baseTitle: string;
  basePrice: number;
  baseBrand?: string;
  baseModel?: string;
}): BetterPriceOffer | null {
  const { product } = params;
  const shopId = Number(product.shopId);
  const itemId = Number(product.itemId);
  if (!Number.isFinite(shopId) || !Number.isFinite(itemId) || shopId <= 0 || itemId <= 0) {
    return null;
  }

  const priceMinVnd = Number(product.priceMin) || 0;
  const priceMaxVnd = Number(product.priceMax) || priceMinVnd;
  if (priceMinVnd <= 0) return null;

  const priceMinRaw = Math.round(priceMinVnd * SHOPEE_PRICE_UNIT);
  const priceMaxRaw = Math.round(priceMaxVnd * SHOPEE_PRICE_UNIT);

  const { relevant, similarity } = isRelevantCandidate({
    baseTitle: params.baseTitle,
    basePrice: params.basePrice,
    candidateTitle: product.title,
    candidatePriceMin: priceMinRaw,
    similarity: product.similarity,
  });
  if (!relevant) return null;

  const matchGroup = classifyMatchGroup({
    baseTitle: params.baseTitle,
    baseBrand: params.baseBrand,
    baseModel: params.baseModel,
    candidateTitle: product.title,
    candidateBrand: product.brand,
    candidateModel: product.model,
    serverMatchType: product.matchType,
    similarity,
  });

  const hasRange = priceMaxRaw > priceMinRaw;
  const isCheaper =
    params.basePrice > 0 &&
    priceMinRaw > 0 &&
    priceMinRaw < params.basePrice;

  const savingsAmount = isCheaper ? params.basePrice - priceMinRaw : 0;
  const savingsPct =
    isCheaper && params.basePrice > 0
      ? Math.round((savingsAmount / params.basePrice) * 100)
      : 0;

  return {
    itemId,
    shopId,
    name: product.title,
    image: product.imageUrl,
    price: priceMinRaw,
    priceMax: hasRange ? priceMaxRaw : undefined,
    ratingStar: Number(product.rating) || 0,
    historicalSold: Number(product.sold) || 0,
    isOfficialShop: false,
    isPreferred: false,
    similarity,
    savingsAmount,
    savingsPct,
    location: '',
    isAffiliate: true,
    affiliateAvailable: Boolean(product.affiliateAvailable),
    offerId: product.offerId,
    sourceCode: params.sourceCode,
    matchGroup,
    productUrl: product.productUrl,
    brand: product.brand || undefined,
    model: product.model || undefined,
  };
}
