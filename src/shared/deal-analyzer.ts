import type {
  DealAnalysis,
  DealSignalKind,
  PriceHistoryPoint,
} from './types';

const STOP_WORDS = new Set([
  'freeship',
  'chinh',
  'hang',
  'gia',
  're',
  'cao',
  'cap',
  'sale',
  'hot',
  'new',
  'moi',
  'full',
  'box',
  'nhap',
  'khau',
  'voucher',
  'hcm',
  'hn',
  'san',
  'pham',
  'cho',
  'va',
  'cua',
  'the',
  'and',
  'for',
  'with',
]);

export function cleanProductKeyword(rawTitle: string): string {
  return rawTitle.replace(/\s+/g, ' ').trim();
}

function tokenizeNormalized(text: string): Set<string> {
  const norm = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ');
  const out = new Set<string>();
  for (const tok of norm.split(/\s+/)) {
    if (tok.length >= 2 && !STOP_WORDS.has(tok)) {
      out.add(tok);
    }
  }
  return out;
}

export function scoreTitleSimilarity(baseTitle: string, candidateTitle: string): number {
  const a = tokenizeNormalized(baseTitle);
  const b = tokenizeNormalized(candidateTitle);
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const tok of a) {
    if (b.has(tok)) intersection++;
  }
  const union = a.size + b.size - intersection;
  const jaccard = union > 0 ? intersection / union : 0;
  const containment = intersection / Math.min(a.size, b.size);
  return 0.55 * jaccard + 0.45 * containment;
}

export function analyzeDeal(params: {
  currentPrice: number;
  listedOriginalPrice: number | null;
  historyPoints: PriceHistoryPoint[];
  baselinePrice?: number | null;
  targetPrice?: number | null;
}): DealAnalysis {
  const {
    currentPrice,
    listedOriginalPrice,
    historyPoints,
    baselinePrice,
    targetPrice,
  } = params;

  const prices = historyPoints.map((p) => p.price).filter((p) => p > 0);
  if (!prices.includes(currentPrice) && currentPrice > 0) {
    prices.push(currentPrice);
  }

  const minPrice = prices.length > 0 ? Math.min(...prices) : currentPrice;
  const maxPrice = prices.length > 0 ? Math.max(...prices) : currentPrice;
  const avgPrice =
    prices.length > 0
      ? prices.reduce((acc, p) => acc + p, 0) / prices.length
      : currentPrice;

  const pctVsAvg =
    avgPrice > 0 ? ((currentPrice - avgPrice) / avgPrice) * 100 : 0;

  const baseRef = baselinePrice && baselinePrice > 0 ? baselinePrice : avgPrice;
  const pctVsBaseline =
    baseRef > 0 ? ((currentPrice - baseRef) / baseRef) * 100 : 0;

  const claimedDiscountPct =
    listedOriginalPrice && listedOriginalPrice > currentPrice
      ? Math.round(((listedOriginalPrice - currentPrice) / listedOriginalPrice) * 100)
      : 0;

  const signals: DealSignalKind[] = [];
  if (historyPoints.length <= 1) {
    signals.push('singlePoint');
  } else {
    if (currentPrice <= minPrice) signals.push('atRecordedLow');
    if (pctVsAvg <= -3) signals.push('belowAvg');
    else if (pctVsAvg >= 5) signals.push('aboveAvg');
  }

  if (targetPrice && targetPrice > 0 && currentPrice <= targetPrice) {
    signals.push('targetReached');
  }

  // Detect fake/inflated discount: claims >= 30% discount vs anchor price while
  // recorded history shows anchor price is >25% above recorded max selling price
  // or price has not dropped meaningfully vs recorded average.
  const isFakeDiscount =
    claimedDiscountPct >= 30 &&
    ((historyPoints.length >= 3 &&
      listedOriginalPrice !== null &&
      listedOriginalPrice > maxPrice * 1.25 &&
      currentPrice >= avgPrice * 0.98) ||
      claimedDiscountPct >= 65);

  if (isFakeDiscount) {
    signals.push('possibleFakeDiscount');
  }

  let verdictTone: DealAnalysis['verdictTone'] = 'neutral';
  let verdictKey: DealAnalysis['verdictKey'] = 'dealFair';

  if (historyPoints.length <= 1 && !isFakeDiscount) {
    verdictTone = 'info';
    verdictKey = 'dealNewTrack';
  } else if (isFakeDiscount && pctVsAvg > -3) {
    verdictTone = 'warning';
    verdictKey = 'dealFakeWarning';
  } else if (historyPoints.length >= 2 && currentPrice <= minPrice) {
    verdictTone = 'success';
    verdictKey = 'dealBest';
  } else if (pctVsAvg <= -3) {
    verdictTone = 'success';
    verdictKey = 'dealGood';
  } else if (pctVsAvg >= 5) {
    verdictTone = 'danger';
    verdictKey = 'dealHigh';
  }

  return {
    currentPrice,
    listedOriginalPrice,
    claimedDiscountPct,
    minPrice,
    maxPrice,
    avgPrice,
    pctVsAvg,
    pctVsBaseline,
    pointCount: historyPoints.length,
    verdictTone,
    verdictKey,
    signals,
  };
}
