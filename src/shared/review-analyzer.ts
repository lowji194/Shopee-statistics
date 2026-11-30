import { rawToVnd, shopeeImageUrl } from './format';
import type {
  AuditReviewQuote,
  AuditSignal,
  AuditTopicCount,
  Locale,
  ProductInsightsResult,
  ProductTimelineAnalysis,
  ReviewItem,
  ReviewPurchaseAudit,
  ReviewSummaryStats,
  TimelineMonthStat,
} from './types';

// Prefixes Shopee automatically inserts at top of template reviews.
const TEMPLATE_LINE_RE =
  /^(chat lieu|mau sac|dung voi mo ta|tinh nang noi bat|cong dung|huong vi|kich thuoc|kieu dang|doi tuong|bao hanh|mua kem)\s*:/i;

const COIN_FARMING_PHRASES = [
  'nhan xu',
  'lay xu',
  'mang tinh chat nhan xu',
  'hinh anh chi mang tinh',
  'anh chi mang tinh chat',
  'anh mang tinh chat',
  'video mang tinh chat',
  'chua dung thu',
  'mua ho',
  'ngai chup',
];

const GENERIC_FILLERS = new Set([
  'ok',
  'oke',
  'okela',
  'tot',
  'dep',
  'hay',
  'on',
  'tam on',
  'tam duoc',
  'duoc',
  'good',
  'nice',
  'great',
  'giao nhanh',
  'hang dep',
  'san pham tot',
  'san pham ok',
  'chat luong tot',
  'dung nhu hinh',
  'rat tot',
  'rat dep',
  'rat hai long',
  'hai long',
  'uy tin',
  'shop nhiet tinh',
]);

interface TopicDef {
  topicKey: string;
  patterns: RegExp[];
  negationGuard?: RegExp;
}

const PRO_TOPICS: TopicDef[] = [
  {
    topicKey: 'auditTopicQuality',
    patterns: [
      /\b(ben|chac chan|cung cap|xin|chat luong|muot|nhay|manh|em|mat|min|day dan)\b/,
      /\b(good quality|durable|solid|sturdy|smooth)\b/,
    ],
    negationGuard: /\b(khong|ko|k|chua|kem|do)\s+(ben|chac|xin|tot|on|muot|nhay)\b/,
  },
  {
    topicKey: 'auditTopicMatchDesc',
    patterns: [
      /\b(dung mo ta|giong hinh|y hinh|chuan|chinh hang|auth|nhu quang cao)\b/,
      /\b(as described|matches photo|authentic|genuine)\b/,
    ],
    negationGuard: /\b(khong|ko|k|khac)\s+(dung mo ta|giong hinh|y hinh|giong)\b/,
  },
  {
    topicKey: 'auditTopicShipping',
    patterns: [
      /\b(giao nhanh|ship nhanh|dong goi ky|goi ky|boc ky|chong soc|than thien|nhiet tinh)\b/,
      /\b(fast shipping|well packed|careful packaging)\b/,
    ],
    negationGuard: /\b(giao cham|giao lau|dong goi so sai|mop|rach)\b/,
  },
  {
    topicKey: 'auditTopicValue',
    patterns: [
      /\b(dang tien|gia re|hop ly|phai chang|vua tui tien|san sale|gia hoi)\b/,
      /\b(worth it|good value|affordable|reasonable price)\b/,
    ],
    negationGuard: /\b(dat|mac|khong dang|phi tien)\b/,
  },
];

const CON_TOPICS: TopicDef[] = [
  {
    topicKey: 'auditConQuality',
    patterns: [
      /\b(hong|loi|op ep|nhua mong|yeu|mau het pin|nhanh het pin|re|nhao|lung lay|long leo)\b/,
      /\b(kem chat luong|khong ben|chua ben|tam chap nhan|hoi yeu|hoi mong|hoi cung|hoi on)\b/,
      /\b(broken|defective|flimsy|cheap plastic|poor quality|doesnt work|stopped working)\b/,
    ],
    negationGuard: /\b(khong bi loi|khong loi|khong hong|khong he mong|khong op ep)\b/,
  },
  {
    topicKey: 'auditConMismatch',
    patterns: [
      /\b(khac hinh|khong giong|giao sai|giao nham|thieu hang|thieu phu kien|sai mau|sai size|nham mau)\b/,
      /\b(wrong item|wrong color|missing|not as described|different from)\b/,
    ],
    negationGuard: /\b(khong bi nham|khong thieu|khong sai)\b/,
  },
  {
    topicKey: 'auditConPackaging',
    patterns: [
      /\b(giao cham|giao lau|mop meo|be vo|vo nat|tray xuoc|bong troc|rach|dong goi so sai|ho|ban|cu)\b/,
      /\b(slow delivery|damaged box|scratched|dented|poor packaging)\b/,
    ],
    negationGuard: /\b(khong bi mop|khong tray|khong bi vo|khong bi rach|khong bi xuoc)\b/,
  },
  {
    topicKey: 'auditConCaveat',
    patterns: [
      /\b(tru 1 sao|tru mot sao|chi tiec|co dieu|nhung ma|hoi bat tien|kho dung|nhanh nong)\b/,
    ],
  },
];

function stripVietnameseTones(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function stripTemplateBoilerplate(rawComment: string): string {
  const lines = rawComment
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const kept: string[] = [];
  for (const line of lines) {
    const plain = stripVietnameseTones(line);
    if (TEMPLATE_LINE_RE.test(plain)) continue;
    kept.push(line);
  }
  return kept.join(' ').trim();
}

function normalizeForComparison(text: string): string {
  return stripVietnameseTones(text)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isLowEffortOrCoinFarming(commentBody: string): boolean {
  const norm = normalizeForComparison(commentBody);
  if (!norm || norm.length <= 12) return true;
  if (GENERIC_FILLERS.has(norm)) return true;
  for (const phrase of COIN_FARMING_PHRASES) {
    if (norm.includes(phrase)) return true;
  }
  const words = norm.split(' ').filter(Boolean);
  if (words.length <= 3 && !norm.includes('nhung') && !norm.includes('hoi')) {
    return true;
  }
  return false;
}

function dayKeyFromSec(ctimeSec: number): string {
  const d = new Date(ctimeSec * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function toQuote(r: ReviewItem, reason?: string): AuditReviewQuote {
  return {
    ratingStar: r.ratingStar,
    author: r.author || '(anonymous)',
    date: r.date,
    variant: r.variant,
    comment: r.comment,
    likeCount: r.likeCount,
    hasMedia: r.hasMedia,
    reason,
  };
}

export function analyzeReviewsAndDeal(params: {
  reviews: ReviewItem[];
  summary?: ReviewSummaryStats;
  insights?: ProductInsightsResult | null;
}): ReviewPurchaseAudit {
  const { reviews, summary, insights } = params;
  const scannedCount = reviews.length;

  // Star breakdown baseline from summary or insights
  const counts =
    summary?.ratingCounts && summary.ratingCounts.length >= 5
      ? summary.ratingCounts
      : insights?.ratingBreakdown && insights.ratingBreakdown.length >= 6
      ? insights.ratingBreakdown.slice(1, 6)
      : [0, 0, 0, 0, 0];

  const c1 = counts[0] ?? 0;
  const c2 = counts[1] ?? 0;
  const c3 = counts[2] ?? 0;
  const c4 = counts[3] ?? 0;
  const c5 = counts[4] ?? 0;
  const sumFromStars = c1 + c2 + c3 + c4 + c5;
  const ratingTotal =
    summary?.ratingTotal && summary.ratingTotal > 0
      ? summary.ratingTotal
      : sumFromStars > 0
      ? sumFromStars
      : insights?.ratingCount ?? scannedCount;

  const includesLowStars =
    reviews.some((r) => r.ratingStar > 0 && r.ratingStar <= 3) ||
    scannedCount > c4 + c5;

  const target45Count = includesLowStars
    ? ratingTotal
    : c4 + c5 > 0
    ? c4 + c5
    : reviews.filter((r) => r.ratingStar >= 4).length;

  const coveragePct =
    target45Count > 0
      ? Math.min(100, Math.round((scannedCount / target45Count) * 1000) / 10)
      : scannedCount > 0
      ? 100
      : 0;

  const avgStarOverall =
    sumFromStars > 0
      ? Math.round(
          ((c1 * 1 + c2 * 2 + c3 * 3 + c4 * 4 + c5 * 5) / sumFromStars) * 100
        ) / 100
      : insights?.ratingStar && insights.ratingStar > 0
      ? Math.round(insights.ratingStar * 100) / 100
      : scannedCount > 0
      ? Math.round(
          (reviews.reduce((a, r) => a + r.ratingStar, 0) / scannedCount) * 100
        ) / 100
      : 0;

  const badStarCount = c1 + c2;
  const badStarPct =
    ratingTotal > 0 ? Math.round((badStarCount / ratingTotal) * 1000) / 10 : 0;
  const fourFivePct =
    ratingTotal > 0
      ? Math.round(((c4 + c5) / ratingTotal) * 1000) / 10
      : scannedCount > 0
      ? 100
      : 0;

  const withContextPct =
    summary && ratingTotal > 0
      ? Math.round((summary.withContextCount / ratingTotal) * 1000) / 10
      : scannedCount > 0
      ? Math.round(
          (reviews.filter((r) => r.comment.trim().length > 0).length /
            scannedCount) *
            1000
        ) / 10
      : 0;

  const withMediaPct =
    summary && ratingTotal > 0
      ? Math.round((summary.withMediaCount / ratingTotal) * 1000) / 10
      : scannedCount > 0
      ? Math.round(
          (reviews.filter((r) => r.hasMedia).length / scannedCount) * 1000
        ) / 10
      : 0;

  const repeatCountSample = reviews.filter((r) => r.isRepeatedPurchase).length;
  const repeatBuyerPct =
    summary && summary.repeatPurchaseCount > 0 && ratingTotal > 0
      ? Math.round((summary.repeatPurchaseCount / ratingTotal) * 1000) / 10
      : scannedCount > 0
      ? Math.round((repeatCountSample / scannedCount) * 1000) / 10
      : 0;

  const sellerReplyCount = reviews.filter((r) => r.hasSellerReply).length;
  const sellerReplyRatePct =
    scannedCount > 0
      ? Math.round((sellerReplyCount / scannedCount) * 1000) / 10
      : 0;

  // ---- Seeding Analysis on Positive (4-5★) Reviews & Defects Across 1-5★ ----
  const commentFreq = new Map<string, ReviewItem[]>();
  const dayBuckets = new Map<string, ReviewItem[]>();
  const userPostList = new Map<number, Array<{ ctimeSec: number; variant: string }>>();
  const imageOwners = new Map<string, Set<string>>();

  let positiveScannedCount = 0;
  let positiveTextCount = 0;
  let lowEffortCount = 0;
  let anonymousCount = 0;

  const proCounts = new Map<string, number>();
  const conCounts = new Map<string, number>();
  const caveats4Star: AuditReviewQuote[] = [];
  const helpfulSamples: AuditReviewQuote[] = [];
  const suspiciousSamples: AuditReviewQuote[] = [];

  for (const r of reviews) {
    if (r.anonymous) anonymousCount++;
    const isPositive = r.ratingStar >= 4 || r.ratingStar === 0;
    if (isPositive) positiveScannedCount++;

    if (typeof r.userId === 'number' && r.userId > 0 && !r.isRepeatedPurchase) {
      const entry = { ctimeSec: r.ctimeSec ?? 0, variant: r.variant.trim().toLowerCase() };
      const arr = userPostList.get(r.userId);
      if (arr) arr.push(entry);
      else userPostList.set(r.userId, [entry]);
    }

    if (Array.isArray(r.imageHashes) && r.imageHashes.length > 0) {
      const ownerKey =
        typeof r.userId === 'number' && r.userId > 0
          ? `u:${r.userId}`
          : r.author
          ? `a:${r.author}`
          : `c:${r.cmtid}`;
      for (const h of r.imageHashes) {
        if (!h) continue;
        let set = imageOwners.get(h);
        if (!set) {
          set = new Set();
          imageOwners.set(h, set);
        }
        set.add(ownerKey);
      }
    }

    if (r.ctimeSec && r.ctimeSec > 0) {
      const dayKey = dayKeyFromSec(r.ctimeSec);
      const arr = dayBuckets.get(dayKey);
      if (arr) arr.push(r);
      else dayBuckets.set(dayKey, [r]);
    }

    const stripped = stripTemplateBoilerplate(r.comment);
    const normBody = normalizeForComparison(stripped);
    if (normBody.length > 0 && isPositive) {
      positiveTextCount++;
      if (isLowEffortOrCoinFarming(stripped)) {
        lowEffortCount++;
      }
    }

    if (normBody.length >= 12 && isPositive) {
      const group = commentFreq.get(normBody);
      if (group) group.push(r);
      else commentFreq.set(normBody, [r]);
    }

    // Topic & Sentiment Mining across 1-5★
    if (normBody.length > 2) {
      for (const def of PRO_TOPICS) {
        if (def.negationGuard?.test(normBody)) continue;
        if (def.patterns.some((re) => re.test(normBody))) {
          proCounts.set(def.topicKey, (proCounts.get(def.topicKey) ?? 0) + 1);
        }
      }
      let matchedCon = false;
      for (const def of CON_TOPICS) {
        if (def.negationGuard?.test(normBody)) continue;
        if (def.patterns.some((re) => re.test(normBody))) {
          conCounts.set(def.topicKey, (conCounts.get(def.topicKey) ?? 0) + 1);
          matchedCon = true;
        }
      }
      if (
        (r.ratingStar >= 1 && r.ratingStar <= 3 && normBody.length >= 8) ||
        (r.ratingStar === 4 &&
          (matchedCon || normBody.includes('nhung') || normBody.includes('hoi ')))
      ) {
        caveats4Star.push(toQuote(r));
      }
    }
  }

  let duplicateCommentCount = 0;
  for (const [, list] of commentFreq.entries()) {
    if (list.length >= 2) {
      duplicateCommentCount += list.length;
      if (suspiciousSamples.length < 4) {
        suspiciousSamples.push(toQuote(list[0], `×${list.length}`));
      }
    }
  }

  let multiReviewUsersCount = 0;
  for (const [, posts] of userPostList.entries()) {
    if (posts.length < 2) continue;
    const seenVariants = new Set(posts.map((p) => p.variant));
    const times = posts.map((p) => p.ctimeSec).filter((t) => t > 0);
    const spanSec = times.length >= 2 ? Math.max(...times) - Math.min(...times) : 0;
    // Buying 2-3 variants inside 1 cart posts within minutes for different variants;
    // flag when same variant repeats, spread > 4h, or 4+ posts.
    if (seenVariants.size < posts.length || spanSec > 14_400 || posts.length >= 4) {
      multiReviewUsersCount++;
    }
  }

  let reusedImageCount = 0;
  for (const [, owners] of imageOwners.entries()) {
    if (owners.size >= 2) reusedImageCount++;
  }

  let peakDayDate: string | null = null;
  let peakDayCount = 0;
  for (const [day, list] of dayBuckets.entries()) {
    if (list.length > peakDayCount) {
      peakDayCount = list.length;
      peakDayDate = day;
    }
  }

  const posBase = positiveScannedCount > 0 ? positiveScannedCount : scannedCount;
  const duplicateCommentPct =
    posBase > 0
      ? Math.round((duplicateCommentCount / posBase) * 1000) / 10
      : 0;
  const lowEffortPct =
    positiveTextCount > 0
      ? Math.round((lowEffortCount / positiveTextCount) * 1000) / 10
      : 0;
  const anonymousPct =
    scannedCount > 0
      ? Math.round((anonymousCount / scannedCount) * 1000) / 10
      : 0;
  const peakDaySharePct =
    scannedCount > 0
      ? Math.round((peakDayCount / scannedCount) * 1000) / 10
      : 0;

  const historicalSold = insights?.historicalSold ?? 0;
  const ratingToSoldRatioPct =
    historicalSold > 0 && ratingTotal > 0
      ? Math.round((ratingTotal / historicalSold) * 1000) / 10
      : null;

  // Calculate Seeding Risk Score (0-100) + Transparent Evidence Signals
  let riskScore = 8;
  const signals: AuditSignal[] = [];

  if (reusedImageCount > 0) {
    riskScore += Math.min(30, reusedImageCount * 15);
    signals.push({
      tone: 'danger',
      key: 'auditSigReusedImage',
      params: [reusedImageCount],
    });
  }

  if (duplicateCommentCount >= 3 && duplicateCommentPct >= 8) {
    riskScore += Math.min(28, Math.round(duplicateCommentPct * 1.1));
    signals.push({
      tone: duplicateCommentPct >= 20 ? 'danger' : 'warning',
      key: 'auditSigDupComments',
      params: [duplicateCommentCount, duplicateCommentPct],
    });
  }

  if (multiReviewUsersCount >= 2) {
    riskScore += Math.min(20, multiReviewUsersCount * 6);
    signals.push({
      tone: 'warning',
      key: 'auditSigMultiUser',
      params: [multiReviewUsersCount],
    });
  }

  if (scannedCount >= 20 && peakDayCount >= 12 && peakDaySharePct >= 28) {
    riskScore += peakDaySharePct >= 45 ? 22 : 14;
    signals.push({
      tone: peakDaySharePct >= 45 ? 'danger' : 'warning',
      key: 'auditSigBurstDay',
      params: [peakDayCount, scannedCount, peakDayDate ?? '', peakDaySharePct],
    });
  }

  if (positiveTextCount >= 10 && lowEffortPct >= 65) {
    riskScore += 14;
    signals.push({
      tone: 'warning',
      key: 'auditSigLowEffort',
      params: [lowEffortPct],
    });
  } else if (scannedCount >= 15 && withMediaPct >= 15 && duplicateCommentPct < 5) {
    riskScore -= 5;
    signals.push({
      tone: 'success',
      key: 'auditSigAuthenticMedia',
      params: [withMediaPct, withContextPct],
    });
  }

  if (anonymousPct >= 65 && scannedCount >= 20) {
    riskScore += 10;
    signals.push({
      tone: 'warning',
      key: 'auditSigHighAnon',
      params: [anonymousPct],
    });
  }

  if (summary && summary.foldedCount >= 5) {
    const foldedPct =
      ratingTotal > 0 ? Math.round((summary.foldedCount / ratingTotal) * 100) : 0;
    if (summary.foldedCount >= 10 || foldedPct >= 5) {
      riskScore += 12;
      signals.push({
        tone: 'warning',
        key: 'auditSigFolded',
        params: [summary.foldedCount],
      });
    }
  }

  if (ratingToSoldRatioPct !== null && ratingTotal >= 20 && ratingToSoldRatioPct > 85) {
    riskScore += 14;
    signals.push({
      tone: 'danger',
      key: 'auditSigRatingSoldSkew',
      params: [ratingTotal, historicalSold, ratingToSoldRatioPct],
    });
  }

  if (repeatBuyerPct >= 2) {
    riskScore -= Math.min(10, Math.round(repeatBuyerPct * 1.5));
    signals.push({
      tone: 'success',
      key: 'auditSigRepeatBuyers',
      params: [repeatBuyerPct],
    });
  }

  if (badStarPct >= 10 && ratingTotal >= 10) {
    signals.push({
      tone: 'danger',
      key: 'auditSigBadStarsHigh',
      params: [badStarCount, badStarPct],
    });
  } else if (badStarCount > 0 && badStarPct <= 3.5 && ratingTotal >= 30) {
    signals.push({
      tone: 'success',
      key: 'auditSigBadStarsLow',
      params: [badStarPct],
    });
  }

  if (signals.length === 0) {
    signals.push({
      tone: 'info',
      key: 'auditSigNeutral',
      params: [scannedCount],
    });
  }

  const seedingRiskScore = clamp(Math.round(riskScore), 0, 100);
  const seedingRiskLevel: ReviewPurchaseAudit['seedingRiskLevel'] =
    seedingRiskScore >= 55
      ? 'high'
      : seedingRiskScore >= 30
      ? 'moderate'
      : 'low';

  // ---- Price & Trust Signals ----
  const priceSignals: AuditSignal[] = [];
  let pricePoints = 11; // Out of 15 baseline
  if (insights?.ok) {
    const deal = insights.deal;
    const isFake = deal.signals.includes('possibleFakeDiscount');
    if (isFake) {
      pricePoints -= 6;
      priceSignals.push({
        tone: 'warning',
        key: 'auditPriceFakeDiscount',
        params: [deal.claimedDiscountPct],
      });
    } else if (deal.verdictKey === 'dealBest' || deal.verdictKey === 'dealGood') {
      pricePoints += 4;
      priceSignals.push({
        tone: 'success',
        key: 'auditPriceGoodDeal',
        params: [
          insights.currentPrice > 0 ? `${rawToVnd(insights.currentPrice).toLocaleString()}₫` : '',
          Math.abs(Math.round(deal.pctVsAvg)),
        ],
      });
    } else if (deal.verdictKey === 'dealHigh') {
      pricePoints -= 4;
      priceSignals.push({
        tone: 'warning',
        key: 'auditPriceAboveAvg',
        params: [Math.round(deal.pctVsAvg)],
      });
    } else if (deal.pointCount <= 1) {
      priceSignals.push({
        tone: 'info',
        key: 'auditPriceSinglePoint',
        params: [
          insights.currentPrice > 0 ? `${rawToVnd(insights.currentPrice).toLocaleString()}₫` : '',
        ],
      });
    }

    if (insights.shopTrust) {
      const st = insights.shopTrust;
      if (st.isOfficialShop || st.trustScore >= 85) {
        priceSignals.push({
          tone: 'success',
          key: 'auditShopTrusted',
          params: [st.trustScore, st.responseRate],
        });
      } else if (st.trustScore > 0 && st.trustScore < 60) {
        priceSignals.push({
          tone: 'danger',
          key: 'auditShopWeak',
          params: [st.trustScore, st.responseRate],
        });
      }
    }
  }

  // ---- Overall Buyworthiness Score (0-100) ----
  // 1) Rating health (0-40)
  const starScore =
    avgStarOverall > 0
      ? clamp((avgStarOverall - 3.0) * 18, 0, 34) +
        (badStarPct <= 3 ? 6 : badStarPct >= 10 ? -8 : 0)
      : 24;
  // 2) Review authenticity (0-30)
  const authScore = Math.round(30 * (1 - seedingRiskScore / 100));
  // 3) Price fairness (0-15)
  const fairPriceScore = clamp(pricePoints, 0, 15);
  // 4) Shop trust & engagement (0-15)
  const shopBase = insights?.shopTrust?.trustScore ?? 65;
  const shopScore = clamp(
    Math.round((shopBase / 100) * 12) + (sellerReplyRatePct >= 25 ? 3 : 0),
    0,
    15
  );

  const overallScore = clamp(
    Math.round(starScore + authScore + fairPriceScore + shopScore),
    0,
    100
  );

  let verdict: ReviewPurchaseAudit['verdict'] = 'caution';
  let verdictTone: ReviewPurchaseAudit['verdictTone'] = 'warning';
  if (overallScore >= 74 && seedingRiskLevel !== 'high' && badStarPct < 12) {
    verdict = 'buy';
    verdictTone = 'success';
  } else if (overallScore < 48 || seedingRiskLevel === 'high' || badStarPct >= 20) {
    verdict = 'avoid';
    verdictTone = 'danger';
  }

  // Format Topics
  const prosTopics: AuditTopicCount[] = Array.from(proCounts.entries())
    .map(([topicKey, count]) => ({
      topicKey,
      count,
      pct: scannedCount > 0 ? Math.round((count / scannedCount) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  const consTopics: AuditTopicCount[] = Array.from(conCounts.entries())
    .map(([topicKey, count]) => ({
      topicKey,
      count,
      pct: scannedCount > 0 ? Math.round((count / scannedCount) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  // Pick helpful reviews (long insightful comments with likes/media)
  const sortedHelpful = [...reviews]
    .filter((r) => stripTemplateBoilerplate(r.comment).length >= 25)
    .sort((a, b) => b.likeCount - a.likeCount || b.comment.length - a.comment.length)
    .slice(0, 3);
  for (const r of sortedHelpful) {
    helpfulSamples.push(toQuote(r));
  }

  const sortedCaveats = caveats4Star
    .sort(
      (a, b) =>
        (b.ratingStar <= 3 ? 10 : 0) +
        b.likeCount -
        ((a.ratingStar <= 3 ? 10 : 0) + a.likeCount) ||
        b.comment.length - a.comment.length
    )
    .slice(0, 4);

  return {
    overallScore,
    verdict,
    verdictTone,
    scannedCount,
    target45Count,
    coveragePct,
    avgStarOverall,
    fourFivePct,
    badStarPct,
    badStarCount,
    repeatBuyerPct,
    withContextPct,
    withMediaPct,
    sellerReplyRatePct,
    seedingRiskScore,
    seedingRiskLevel,
    seedingMetrics: {
      duplicateCommentCount,
      duplicateCommentPct,
      lowEffortCount,
      lowEffortPct,
      anonymousPct,
      multiReviewUsersCount,
      reusedImageCount,
      peakDayDate,
      peakDayCount,
      peakDaySharePct,
      ratingToSoldRatioPct,
    },
    signals,
    priceSignals,
    prosTopics,
    consTopics,
    notableReviews: {
      caveats4Star: sortedCaveats,
      suspiciousSamples,
      helpfulSamples,
    },
  };
}

function buildConcisePromptInstructions(params: {
  title: string;
  summaryCountsLine: string;
  noteUrl?: string;
  locale: Locale;
}): string {
  const { title, summaryCountsLine, noteUrl, locale } = params;
  if (locale === 'en') {
    const lead = noteUrl
      ? `Read all 1–5★ customer reviews and inspect the review image links provided in the Note:\n${noteUrl}`
      : 'Read all 1–5★ customer reviews and inspect the review image links provided below:';
    return [
      lead,
      '',
      `Product: ${title}`,
      `Rating statistics: ${summaryCountsLine}`,
      '',
      'ANALYSIS GUIDELINES:',
      '- Read the entire Note before drawing conclusions. Do not rely solely on star ratings.',
      '- Prioritize real user experiences, product quality, durability, functionality, and accuracy of advertised claims.',
      '- Identify recurring defects, their severity, and the number of reported cases.',
      '- Distinguish product defects from shipping issues and seller-related complaints.',
      '- Give less weight to generic, reward-incentivized, duplicated, or potentially manipulated reviews.',
      '- Never speculate or fabricate information.',
      '',
      'PRESENT THE RESULTS IN FOUR SECTIONS:',
      '',
      '📊 1. Review Overview',
      '- Quality score: XX/100.',
      '- Verdict: 🟢 RECOMMENDED / 🟠 CONSIDER CAREFULLY / 🔴 NOT RECOMMENDED.',
      '- Average star rating and total review count.',
      '- Confidence level: High / Medium / Low.',
      '- Display a circular score indicator and horizontal 1–5★ rating distribution bars with percentages if supported by the interface.',
      '',
      '🔍 2. Actual Product Quality',
      '- Use a two-column table: ✅ Pros | ❌ Cons.',
      '- Include a maximum of 3 key points per column.',
      '- Highlight serious defects in bold and include the number of reported cases when available.',
      '- Include supporting image links only if verified.',
      '',
      '🛡️ 3. Review Authenticity',
      '- Status: MANIPULATION DETECTED / SUSPICIOUS / NO SIGNS DETECTED.',
      '- Provide a maximum of 2 key pieces of evidence.',
      '- Briefly state whether review images could be verified.',
      '- Do not claim fake orders or review manipulation without sufficient evidence.',
      '',
      '🎯 4. Buying Recommendation',
      '- Best for: Suitable buyers or use cases.',
      '- Warning: The most important risk to consider before purchasing.',
      '',
      'SCORING CRITERIA:',
      '- Actual quality and functionality: 35 points.',
      '- Durability and reliability: 30 points.',
      '- Accuracy of advertised claims: 20 points.',
      '- Review authenticity and reliability: 15 points.',
      '- 80–100: RECOMMENDED.',
      '- 60–79: CONSIDER CAREFULLY.',
      '- Below 60: NOT RECOMMENDED.',
      '- Prioritize warnings when serious defects or safety risks are identified.',
      '- Mark the score as provisional if important information is missing.',
      '- If the Note cannot be accessed, do not assign a score.',
      '',
      'PRESENTATION REQUIREMENTS:',
      '- Professional, modern, visually appealing report style.',
      '- Use charts, scorecards, tables, icons, and status colors when supported.',
      '- Maintain a clear visual hierarchy and easy-to-scan layout.',
      '- Limit written commentary to 150 words maximum.',
      '- Avoid lengthy paragraphs and unnecessary explanations.',
      '- Do not repeat the product name or redundant information.',
      '- Do not explain the analysis process.',
      '- No introductory greetings, follow-up questions, or offers for further analysis.',
      '- Respond in English.',
    ].join('\n');
  }

  const lead = noteUrl
    ? `Đọc toàn bộ nội dung đánh giá 1–5★ và kiểm tra các link ảnh thực tế tại Note:\n${noteUrl}`
    : 'Đọc toàn bộ nội dung đánh giá 1–5★ và kiểm tra các link ảnh thực tế dưới đây:';
  return [
    lead,
    '',
    `Sản phẩm: ${title}`,
    `Thống kê đánh giá: ${summaryCountsLine}`,
    '',
    'NGUYÊN TẮC PHÂN TÍCH:',
    '- Đọc toàn bộ nội dung Note trước khi kết luận, không chỉ dựa vào tỷ lệ sao.',
    '- Ưu tiên trải nghiệm sử dụng thực tế, chất lượng, độ bền, công năng và mức độ đúng với quảng cáo.',
    '- Xác định các lỗi phổ biến, mức độ nghiêm trọng và số lượt phản ánh.',
    '- Phân biệt lỗi sản phẩm với lỗi vận chuyển và dịch vụ người bán.',
    '- Giảm trọng số đánh giá sáo rỗng, nhận xu, sao chép hoặc nghi vấn seeding.',
    '- Không suy diễn hoặc bịa đặt thông tin.',
    '',
    'TRÌNH BÀY KẾT QUẢ THEO 4 MỤC:',
    '',
    '📊 1. Tổng quan đánh giá',
    '- Điểm chất lượng: XX/100.',
    '- Kết luận: 🟢 NÊN MUA / 🟠 CÂN NHẮC / 🔴 KHÔNG NÊN MUA.',
    '- Điểm sao trung bình và tổng số đánh giá.',
    '- Độ tin cậy: Cao / Trung bình / Thấp.',
    '- Sử dụng biểu đồ vòng điểm và thanh phân bố 1–5★ kèm tỷ lệ phần trăm nếu giao diện hỗ trợ.',
    '',
    '🔍 2. Chất lượng thực tế',
    '- Trình bày bảng hai cột: ✅ Ưu điểm | ❌ Nhược điểm.',
    '- Mỗi cột tối đa 3 ý quan trọng nhất.',
    '- In đậm lỗi nghiêm trọng, ghi số lượt phản ánh nếu xác định được.',
    '- Kèm link ảnh minh chứng nếu đã xác minh.',
    '',
    '🛡️ 3. Độ tin cậy của đánh giá',
    '- Trạng thái: CÓ DẤU HIỆU / NGHI NGỜ / CHƯA PHÁT HIỆN seeding hoặc đơn ảo.',
    '- Nêu tối đa 2 bằng chứng nổi bật nhất.',
    '- Ghi ngắn gọn tình trạng xác minh hình ảnh.',
    '- Không khẳng định đơn ảo khi chưa đủ bằng chứng.',
    '',
    '🎯 4. Khuyến nghị mua hàng',
    '- Phù hợp: Đối tượng nên mua.',
    '- Cảnh báo: Rủi ro lớn nhất trước khi đặt hàng.',
    '',
    'QUY TẮC CHẤM ĐIỂM:',
    '- Chất lượng và công năng thực tế: 35 điểm.',
    '- Độ bền và độ ổn định: 30 điểm.',
    '- Mức độ đúng với quảng cáo: 20 điểm.',
    '- Độ tin cậy của đánh giá: 15 điểm.',
    '- 80–100: NÊN MUA.',
    '- 60–79: CÂN NHẮC.',
    '- Dưới 60: KHÔNG NÊN MUA.',
    '- Ưu tiên cảnh báo nếu phát hiện lỗi nghiêm trọng hoặc nguy cơ mất an toàn.',
    '- Nếu thiếu dữ liệu quan trọng, ghi rõ điểm tạm tính.',
    '- Nếu không truy cập được Note, không tự ý chấm điểm.',
    '',
    'YÊU CẦU TRÌNH BÀY:',
    '- Phong cách báo cáo chuyên nghiệp, hiện đại, trực quan.',
    '- Tận dụng biểu đồ, thẻ điểm, bảng, biểu tượng và màu sắc trạng thái nếu được hỗ trợ.',
    '- Phân cấp thông tin rõ ràng, dễ đọc lướt.',
    '- Tổng nội dung nhận xét tối đa 150 từ.',
    '- Không viết đoạn văn dài, không lan man.',
    '- Không lặp lại tên sản phẩm hoặc thông tin không cần thiết.',
    '- Không diễn giải quá trình phân tích.',
    '- Không mở đầu xã giao, không hỏi lại, không đề xuất phân tích thêm.',
    '- Trả lời bằng tiếng Việt.',
  ].join('\n');
}

export function buildChatGptReviewPrompt(params: {
  title: string;
  reviews: ReviewItem[];
  summary?: ReviewSummaryStats;
  ratingBreakdown?: number[];
  locale?: Locale;
}): {
  noteContent: string;
  fullPrompt: string;
  chatGptUrl: string;
  truncatedForUrl: boolean;
  summaryCountsLine: string;
} {
  const { title, reviews, summary, ratingBreakdown, locale = 'vi' } = params;

  const counts =
    summary?.ratingCounts && summary.ratingCounts.length >= 5
      ? summary.ratingCounts
      : ratingBreakdown && ratingBreakdown.length >= 6
      ? ratingBreakdown.slice(1, 6)
      : [0, 0, 0, 0, 0];

  const c1 = counts[0] ?? 0;
  const c2 = counts[1] ?? 0;
  const c3 = counts[2] ?? 0;
  const c4 = counts[3] ?? 0;
  const c5 = counts[4] ?? 0;
  const total1to4 = c1 + c2 + c3 + c4;
  const sumStars = c1 + c2 + c3 + c4 + c5;
  const ratingTotal =
    summary?.ratingTotal && summary.ratingTotal > 0 ? summary.ratingTotal : sumStars;
  const avgStar =
    sumStars > 0
      ? ((c1 * 1 + c2 * 2 + c3 * 3 + c4 * 4 + c5 * 5) / sumStars).toFixed(2)
      : null;

  // Sort 1★ -> 5★ so critical low-star defects sit at the very top of the data list
  const orderedReviews = [...reviews].sort(
    (a, b) => a.ratingStar - b.ratingStar || (b.ctimeSec ?? 0) - (a.ctimeSec ?? 0)
  );

  const reviewLines: string[] = [];
  let silentCount = 0;

  for (const r of orderedReviews) {
    const cleanComment = r.comment.replace(/\r?\n/g, ' | ').trim();
    const imgUrls = (r.imageHashes ?? [])
      .filter(Boolean)
      .map((h) => shopeeImageUrl(h));

    if (!cleanComment && imgUrls.length === 0) {
      silentCount++;
      continue;
    }

    const meta = [
      `${r.ratingStar}★`,
      r.variant ? r.variant : '',
      r.date ? r.date.slice(0, 10) : '',
    ]
      .filter(Boolean)
      .join(' · ');

    const body = cleanComment || '(không viết chữ)';
    const mediaPart = imgUrls.length > 0 ? ` | Ảnh: ${imgUrls.join(' ')}` : '';
    reviewLines.push(`- [${meta}] ${body}${mediaPart}`);
  }

  const summaryCountsLine =
    locale === 'en'
      ? `${ratingTotal} total (${avgStar ? `Avg ${avgStar}★ · ` : ''}1★: ${c1} | 2★: ${c2} | 3★: ${c3} | 4★: ${c4} | 5★: ${c5} | 1-4★ subtotal: ${total1to4})`
      : `Tổng ${ratingTotal} (${avgStar ? `TB ${avgStar}★ · ` : ''}1★: ${c1} | 2★: ${c2} | 3★: ${c3} | 4★: ${c4} | 5★: ${c5} | Tổng 1-4★: ${total1to4})`;

  // Notepad strictly holds pure review data (zero ChatGPT prompt instructions inside)
  const noteHeader =
    locale === 'en'
      ? [
          `Product: ${title}`,
          `Rating statistics: ${summaryCountsLine}`,
          `Reviews 1–5★ with text/photos (${reviewLines.length}${
            silentCount > 0 ? `, plus ${silentCount} star-only ratings` : ''
          }):`,
        ]
      : [
          `Sản phẩm: ${title}`,
          `Thống kê đánh giá: ${summaryCountsLine}`,
          `Toàn bộ nội dung đánh giá 1–5★ kèm link ảnh (${reviewLines.length} đánh giá có chữ/ảnh${
            silentCount > 0 ? `, thêm ${silentCount} lượt chỉ chấm sao` : ''
          }):`,
        ];

  const dataBlock =
    reviewLines.length > 0
      ? reviewLines.join('\n')
      : locale === 'en'
      ? `(Only ${silentCount} silent star-only ratings without text/photos)`
      : `(Chỉ có ${silentCount} lượt chấm sao không kèm chữ/ảnh)`;

  const noteContent = `${noteHeader.join('\n')}\n\n${dataBlock}`;

  const directPromptHeader = buildConcisePromptInstructions({
    title,
    summaryCountsLine,
    locale,
  });
  const directDataHeader =
    locale === 'en'
      ? `\n\n1–5★ Review Data (${reviewLines.length} with text/photos, +${silentCount} star-only):\n`
      : `\n\nDữ liệu đánh giá 1–5★ (${reviewLines.length} có chữ/ảnh, +${silentCount} chấm sao):\n`;
  const fullPrompt = `${directPromptHeader}${directDataHeader}${dataBlock}`;

  const MAX_ENCODED_LEN = 11_500;
  if (encodeURIComponent(fullPrompt).length <= MAX_ENCODED_LEN) {
    return {
      noteContent,
      fullPrompt,
      chatGptUrl: `https://chatgpt.com/?q=${encodeURIComponent(fullPrompt)}`,
      truncatedForUrl: false,
      summaryCountsLine,
    };
  }

  const suffixNote =
    locale === 'en'
      ? '\n\n[Truncated in URL — FULL list was copied to Clipboard, paste Ctrl+V if needed]'
      : '\n\n[Danh sách quá dài cho URL nên phần còn lại đã COPY SẴN vào Clipboard — bấm Ctrl+V nếu cần]';

  let urlAcc = `${directPromptHeader}${directDataHeader.trimEnd()}`;
  for (const line of reviewLines) {
    const candidate = `${urlAcc}\n${line}`;
    if (encodeURIComponent(candidate + suffixNote).length > MAX_ENCODED_LEN) {
      break;
    }
    urlAcc = candidate;
  }
  const urlPrompt = urlAcc + suffixNote;
  return {
    noteContent,
    fullPrompt,
    chatGptUrl: `https://chatgpt.com/?q=${encodeURIComponent(urlPrompt)}`,
    truncatedForUrl: true,
    summaryCountsLine,
  };
}

/**
 * Builds a concise ChatGPT prompt URL outside the note, pointing to an
 * uploaded temp note URL that holds strictly pure 1-5★ review content.
 */
export function buildChatGptNoteUrl(params: {
  title: string;
  summaryCountsLine: string;
  noteUrl: string;
  locale?: Locale;
}): string {
  return `https://chatgpt.com/?q=${encodeURIComponent(
    buildConcisePromptInstructions({
      title: params.title,
      summaryCountsLine: params.summaryCountsLine,
      noteUrl: params.noteUrl,
      locale: params.locale ?? 'vi',
    })
  )}`;
}

function monthKeyFromSec(sec: number): { key: string; label: string } {
  const d = new Date(sec * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return { key: `${y}-${m}`, label: `${m}/${String(y).slice(-2)}` };
}

function formatShortDay(sec: number, locale: Locale): string {
  return new Date(sec * 1000).toLocaleDateString(
    locale === 'en' ? 'en-US' : 'vi-VN',
    { day: '2-digit', month: '2-digit', year: 'numeric' }
  );
}

export function analyzeProductTimeline(params: {
  reviews: ReviewItem[];
  productCreatedAtSec?: number;
  historicalSold?: number;
  monthlySold?: number;
  locale?: Locale;
}): ProductTimelineAnalysis {
  const {
    reviews,
    productCreatedAtSec,
    historicalSold = 0,
    monthlySold = 0,
    locale = 'vi',
  } = params;

  const nowSec = Math.floor(Date.now() / 1000);
  const ageSec =
    productCreatedAtSec && productCreatedAtSec > 0 && nowSec > productCreatedAtSec
      ? nowSec - productCreatedAtSec
      : 0;
  const monthsActive = ageSec > 0 ? Math.max(1, Math.round((ageSec / 86_400 / 30.4) * 10) / 10) : 0;

  const avgMonthlyOrdersEst =
    historicalSold > 0 && monthsActive > 0
      ? Math.round((historicalSold / Math.max(1, monthsActive)) * 10) / 10
      : null;

  const monthMap = new Map<string, { label: string; count: number }>();
  const sortedTimes: number[] = [];

  for (const r of reviews) {
    if (!r.ctimeSec || r.ctimeSec <= 0) continue;
    sortedTimes.push(r.ctimeSec);
    const { key, label } = monthKeyFromSec(r.ctimeSec);
    const cur = monthMap.get(key);
    if (cur) cur.count++;
    else monthMap.set(key, { label, count: 1 });
  }

  sortedTimes.sort((a, b) => a - b);
  const totalTimelineReviews = sortedTimes.length;
  const monthEntries = Array.from(monthMap.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  );

  // Use recent up-to-12 active months so chart stays readable
  const displayEntries = monthEntries.slice(-12);
  const avgReviewsPerMonth =
    monthEntries.length > 0
      ? Math.round((totalTimelineReviews / monthEntries.length) * 10) / 10
      : 0;

  const months: TimelineMonthStat[] = displayEntries.map(([monthKey, val]) => {
    const ratioVsAvg =
      avgReviewsPerMonth > 0
        ? Math.round((val.count / avgReviewsPerMonth) * 10) / 10
        : 1;
    const isSpike =
      monthEntries.length >= 2 &&
      val.count >= 6 &&
      ratioVsAvg >= 1.8;
    const estOrders =
      historicalSold > 0 && totalTimelineReviews > 0
        ? Math.round((val.count / totalTimelineReviews) * historicalSold)
        : null;
    return {
      monthKey,
      label: val.label,
      reviewCount: val.count,
      estOrders,
      isSpike,
      ratioVsAvg,
    };
  });

  const spikeMonths = [...months]
    .filter((m) => m.isSpike)
    .sort((a, b) => b.reviewCount - a.reviewCount)
    .slice(0, 3);

  // Sliding 7-day window across sorted review timestamps to locate sharpest burst
  let peakWindow: ProductTimelineAnalysis['peakWindow'] = null;
  if (sortedTimes.length >= 8) {
    const SEVEN_DAYS = 7 * 86_400;
    let bestCount = 0;
    let bestStart = 0;
    let bestEnd = 0;
    let left = 0;
    for (let right = 0; right < sortedTimes.length; right++) {
      while (sortedTimes[right] - sortedTimes[left] > SEVEN_DAYS) {
        left++;
      }
      const winCount = right - left + 1;
      if (winCount > bestCount) {
        bestCount = winCount;
        bestStart = sortedTimes[left];
        bestEnd = sortedTimes[right];
      }
    }
    const sharePct = Math.round((bestCount / sortedTimes.length) * 1000) / 10;
    if (bestCount >= 6 && sharePct >= 8) {
      peakWindow = {
        startDate: formatShortDay(bestStart, locale),
        endDate: formatShortDay(bestEnd, locale),
        count: bestCount,
        sharePct,
      };
    }
  }

  return {
    monthsActive,
    avgMonthlyOrdersEst,
    recentMonthlySold: monthlySold > 0 ? monthlySold : null,
    totalTimelineReviews,
    avgReviewsPerMonth,
    months,
    spikeMonths,
    peakWindow,
  };
}
