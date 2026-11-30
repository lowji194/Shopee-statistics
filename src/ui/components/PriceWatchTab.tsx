import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Award,
  BarChart2,
  BarChart3,
  Bell,
  CheckCircle2,
  ExternalLink,
  History,
  Loader2,
  MessageCircle,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Trash2,
  TrendingDown,
  Users,
} from 'lucide-react';
import { isAllowedAffiliateUrl } from '../../shared/affiliate-config';
import { SHOPEE_PRICE_UNIT } from '../../shared/constants';
import { analyzeDeal, cleanProductKeyword } from '../../shared/deal-analyzer';
import {
  calcDiscountPercent,
  formatRawVnd,
  formatVnd,
  parseProductUrl,
  shopeeImageUrl,
  shopeeProductUrl,
  shopeeShopUrl,
} from '../../shared/format';
import { t } from '../../shared/i18n';
import { sendMessage } from '../../shared/messaging';
import { getSettings, setSetting } from '../../shared/storage';
import type {
  BetterPriceOffer,
  BetterPricesResult,
  CompareSearchMode,
  Locale,
  PriceHistoryPoint,
  PriceWatchItem,
  ProductInsightsResult,
  ThemeMode,
} from '../../shared/types';
import { PriceHistoryChart } from './Charts';

type RangeKey = '7d' | '1m' | '3m' | 'all';

function filterHistoryRange(
  points: PriceHistoryPoint[],
  range: RangeKey
): PriceHistoryPoint[] {
  if (range === 'all' || points.length <= 1) return points;
  const days = range === '7d' ? 7 : range === '1m' ? 30 : 90;
  const cutoff = Date.now() - days * 86_400_000;
  const filtered = points.filter((p) => p.ts >= cutoff);
  return filtered.length > 0 ? filtered : points.slice(-1);
}

export function PriceWatchTab({
  locale,
  theme,
  refreshSignal,
}: {
  locale: Locale;
  theme: ThemeMode;
  refreshSignal: number;
}) {
  const [subTab, setSubTab] = useState<'watchlist' | 'deal'>('watchlist');

  // Watchlist state
  const [items, setItems] = useState<PriceWatchItem[]>([]);
  const [urlInput, setUrlInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [checkingAll, setCheckingAll] = useState(false);
  const [refreshingKey, setRefreshingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [intervalHours, setIntervalHours] = useState<1 | 6 | 24>(6);
  const [activeTabUrl, setActiveTabUrl] = useState<string | null>(null);

  // Per-item target price editor & price history chart
  const [editingTargetKey, setEditingTargetKey] = useState<string | null>(null);
  const [targetDraft, setTargetDraft] = useState('');
  const [expandedHistoryKey, setExpandedHistoryKey] = useState<string | null>(null);
  const [historyMap, setHistoryMap] = useState<Record<string, PriceHistoryPoint[]>>({});
  const [historyRange, setHistoryRange] = useState<RangeKey>('1m');

  // Deal & Compare state
  const [dealUrl, setDealUrl] = useState('');
  const [analyzingDeal, setAnalyzingDeal] = useState(false);
  const [insights, setInsights] = useState<ProductInsightsResult | null>(null);
  const [searchingCompare, setSearchingCompare] = useState(false);
  const [compareMode, setCompareMode] = useState<CompareSearchMode>('compare');
  const [compareResult, setCompareResult] = useState<BetterPricesResult | null>(null);
  const [openingOfferKey, setOpeningOfferKey] = useState<string | null>(null);
  const [offerMsg, setOfferMsg] = useState('');

  const loadList = useCallback(async () => {
    try {
      const list = await sendMessage('listPriceWatches', undefined);
      setItems(list);
    } catch {
      // ignore
    }
  }, []);

  const queryActiveTab = useCallback(async () => {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const u = tabs[0]?.url ?? null;
      const valid = u && parseProductUrl(u) ? u : null;
      setActiveTabUrl(valid);
      if (valid) {
        setDealUrl((prev) => prev || valid);
      }
    } catch {
      setActiveTabUrl(null);
    }
  }, []);

  useEffect(() => {
    void getSettings(['priceWatchEnabled', 'priceWatchIntervalHours']).then(
      (s) => {
        setEnabled(s.priceWatchEnabled);
        setIntervalHours(s.priceWatchIntervalHours);
      }
    );
    void queryActiveTab();
  }, [queryActiveTab]);

  useEffect(() => {
    void loadList();
  }, [loadList, refreshSignal]);

  const toggleHistory = async (item: PriceWatchItem) => {
    if (expandedHistoryKey === item.key) {
      setExpandedHistoryKey(null);
      return;
    }
    setExpandedHistoryKey(item.key);
    const pts = await sendMessage('getPriceHistory', {
      shopId: item.shopId,
      itemId: item.itemId,
    }).catch(() => []);
    setHistoryMap((prev) => ({
      ...prev,
      [item.key]:
        pts.length > 0
          ? pts
          : [{ ts: item.lastCheckedAt, price: item.lastCheckedPrice }],
    }));
  };

  const handleSaveTarget = async (item: PriceWatchItem) => {
    const rawNum = Number(targetDraft.replace(/[^0-9]/g, ''));
    const nextTarget = rawNum > 0 ? rawNum * SHOPEE_PRICE_UNIT : null;
    await sendMessage('setPriceWatchTarget', {
      shopId: item.shopId,
      itemId: item.itemId,
      targetPrice: nextTarget,
    });
    setEditingTargetKey(null);
    await loadList();
  };

  const handleAdd = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed || adding) return;
    setErrorMsg('');
    setInfoMsg('');
    setAdding(true);
    try {
      const res = await sendMessage('addPriceWatch', { url: trimmed });
      if (res.ok && res.watch) {
        setUrlInput('');
        await loadList();
      } else {
        setErrorMsg(
          res.error === 'INVALID_URL'
            ? t(locale, 'priceWatchInvalidUrl')
            : t(locale, 'priceWatchAddFailed', res.error ?? '')
        );
      }
    } catch (err) {
      setErrorMsg(
        t(
          locale,
          'priceWatchAddFailed',
          err instanceof Error ? err.message : String(err)
        )
      );
    } finally {
      setAdding(false);
    }
  };

  const handleCheckNow = async () => {
    if (checkingAll) return;
    setErrorMsg('');
    setInfoMsg('');
    setCheckingAll(true);
    try {
      const res = await sendMessage('checkPriceWatchesNow', undefined);
      if (res.error === 'NO_SESSION') {
        setErrorMsg(t(locale, 'errorNoSession'));
      } else if (res.error === 'FORBIDDEN' || res.error === 'RATE_LIMIT') {
        setErrorMsg(t(locale, 'errorForbidden'));
      } else {
        setInfoMsg(t(locale, 'priceWatchCheckResult', res.checked, res.drops));
      }
      await loadList();
    } finally {
      setCheckingAll(false);
    }
  };

  const handleRecheck = async (item: PriceWatchItem) => {
    if (refreshingKey) return;
    setRefreshingKey(item.key);
    setErrorMsg('');
    try {
      const res = await sendMessage('recheckPriceWatch', {
        shopId: item.shopId,
        itemId: item.itemId,
      });
      if (res.ok) {
        await loadList();
        if (expandedHistoryKey === item.key) {
          const pts = await sendMessage('getPriceHistory', {
            shopId: item.shopId,
            itemId: item.itemId,
          }).catch(() => []);
          setHistoryMap((prev) => ({ ...prev, [item.key]: pts }));
        }
      } else if (res.error === 'NO_SESSION') {
        setErrorMsg(t(locale, 'errorNoSession'));
      }
    } finally {
      setRefreshingKey(null);
    }
  };

  const handleRemove = async (item: PriceWatchItem) => {
    await sendMessage('removePriceWatch', {
      shopId: item.shopId,
      itemId: item.itemId,
    });
    await loadList();
  };

  const handleAnalyzeDeal = async () => {
    if (analyzingDeal || !parseProductUrl(dealUrl)) return;
    setAnalyzingDeal(true);
    setInsights(null);
    setCompareResult(null);
    try {
      const res = await sendMessage('getProductInsights', {
        url: dealUrl.trim(),
      });
      setInsights(res);
    } finally {
      setAnalyzingDeal(false);
    }
  };

  const handleComparePrices = async (modeOverride?: CompareSearchMode) => {
    if (!insights?.ok || searchingCompare) return;
    const activeMode = modeOverride ?? compareMode;
    if (modeOverride) setCompareMode(modeOverride);
    setSearchingCompare(true);
    setOfferMsg('');
    try {
      const res = await sendMessage('findBetterPrices', {
        title: insights.title,
        itemId: insights.itemId,
        shopId: insights.shopId,
        currentPrice: insights.currentPrice,
        priceMax: insights.priceMax,
        categoryId: insights.categoryId,
        brand: insights.brand,
        model: insights.model,
        mode: activeMode,
      });
      setCompareResult(res);
    } finally {
      setSearchingCompare(false);
    }
  };

  const handleOpenAffiliateOffer = async (offer: BetterPriceOffer) => {
    if (!offer.offerId || !offer.sourceCode || openingOfferKey) return;
    const key = `${offer.shopId}:${offer.itemId}`;
    setOpeningOfferKey(key);
    setOfferMsg('');
    try {
      const res = await sendMessage('openAffiliateOffer', {
        offerId: offer.offerId,
        sourceCode: offer.sourceCode,
      });
      if (res.success && res.url && isAllowedAffiliateUrl(res.url)) {
        window.open(res.url, '_blank', 'noopener,noreferrer');
      } else {
        setOfferMsg(t(locale, 'affOfferUnavailable'));
      }
    } catch {
      setOfferMsg(t(locale, 'affOfferUnavailable'));
    } finally {
      setOpeningOfferKey(null);
    }
  };

  const handleAcceptConsent = async () => {
    await setSetting('affiliateConsentAccepted', true);
    await handleComparePrices(compareMode);
  };

  return (
    <div>
      <div className="segmented" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'watchlist'}
          className={`segmented-btn ${subTab === 'watchlist' ? 'active' : ''}`}
          onClick={() => setSubTab('watchlist')}
        >
          {t(locale, 'pwSubTabWatchlist')} ({items.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'deal'}
          className={`segmented-btn ${subTab === 'deal' ? 'active' : ''}`}
          onClick={() => setSubTab('deal')}
        >
          {t(locale, 'pwSubTabDealCheck')}
        </button>
      </div>

      {subTab === 'watchlist' ? (
        <div>
          <div className="input-row">
            <input
              type="url"
              className="input-sm"
              placeholder={t(locale, 'priceWatchUrlPlaceholder')}
              value={urlInput}
              disabled={adding}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && parseProductUrl(urlInput)) {
                  void handleAdd();
                }
              }}
            />
            {activeTabUrl && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setUrlInput(activeTabUrl)}
              >
                {t(locale, 'priceWatchUseActiveTab')}
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              disabled={adding || !parseProductUrl(urlInput)}
              onClick={handleAdd}
            >
              <Plus size={14} />
              {adding ? t(locale, 'priceWatchAdding') : t(locale, 'priceWatchAdd')}
            </button>
          </div>

          {errorMsg && <div className="banner tone-danger">{errorMsg}</div>}
          {infoMsg && <div className="banner tone-info">{infoMsg}</div>}

          <div className="filter-row">
            <label className="check-label">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => {
                  const next = e.target.checked;
                  setEnabled(next);
                  void setSetting('priceWatchEnabled', next);
                }}
              />
              <span>{t(locale, 'priceWatchEnabled')}</span>
            </label>

            <label className="check-label">
              <span>{t(locale, 'priceWatchInterval')}</span>
              <select
                className="select-sm"
                disabled={!enabled}
                value={intervalHours}
                onChange={(e) => {
                  const next = Number(e.target.value) as 1 | 6 | 24;
                  setIntervalHours(next);
                  void setSetting('priceWatchIntervalHours', next);
                }}
              >
                <option value={1}>{t(locale, 'priceWatchInterval1h')}</option>
                <option value={6}>{t(locale, 'priceWatchInterval6h')}</option>
                <option value={24}>{t(locale, 'priceWatchInterval24h')}</option>
              </select>
            </label>

            <button
              type="button"
              className="btn btn-ghost"
              style={{ marginLeft: 'auto' }}
              disabled={checkingAll || items.length === 0}
              onClick={handleCheckNow}
            >
              <RefreshCw size={12} className={checkingAll ? 'spin' : ''} />
              {checkingAll
                ? t(locale, 'priceWatchChecking')
                : t(locale, 'priceWatchCheckNow')}
            </button>
          </div>

          {items.length === 0 ? (
            <div className="empty-state">
              <TrendingDown size={28} style={{ opacity: 0.45, marginBottom: 8 }} />
              <div>{t(locale, 'priceWatchEmpty')}</div>
            </div>
          ) : (
            items.map((item) => {
              const currentPrice = item.lastCheckedPrice ?? item.basePrice;
              const dropped = currentPrice < item.basePrice;
              const targetHit =
                typeof item.targetPrice === 'number' &&
                item.targetPrice > 0 &&
                currentPrice <= item.targetPrice;
              const discount = calcDiscountPercent(item.basePrice, currentPrice);
              const isRefreshing = refreshingKey === item.key;
              const isExpanded = expandedHistoryKey === item.key;
              const rawPts = historyMap[item.key] ?? [];
              const rangedPts = filterHistoryRange(rawPts, historyRange);
              const deal = isExpanded
                ? analyzeDeal({
                    currentPrice,
                    listedOriginalPrice: null,
                    historyPoints: rangedPts,
                    baselinePrice: item.basePrice,
                    targetPrice: item.targetPrice,
                  })
                : null;

              return (
                <div
                  key={item.key}
                  className={`pw-item ${dropped || targetHit ? 'dropped' : ''}`}
                  style={{ flexDirection: 'column', alignItems: 'stretch' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {item.image && (
                      <img
                        className="pw-thumb"
                        src={shopeeImageUrl(item.image)}
                        alt={item.title}
                        loading="lazy"
                      />
                    )}
                    <div className="pw-meta">
                      <a
                        className="item-link"
                        style={{ fontWeight: 600 }}
                        href={shopeeProductUrl(item.shopId, item.itemId)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {item.title}
                        <ExternalLink
                          size={11}
                          style={{ marginLeft: 4, verticalAlign: 'middle' }}
                        />
                      </a>
                      <div className="pw-prices">
                        <span style={{ color: 'var(--color-text-muted)' }}>
                          {t(locale, 'priceWatchBasePrice')}{' '}
                          {formatRawVnd(item.basePrice, locale)}
                        </span>
                        <span>→</span>
                        <strong
                          style={{
                            color:
                              dropped || targetHit
                                ? 'var(--tone-success-fg)'
                                : 'var(--color-text)',
                          }}
                        >
                          {formatRawVnd(currentPrice, locale)}
                        </strong>
                        {discount && (
                          <span className="badge tone-success">{discount}</span>
                        )}
                        {targetHit && (
                          <span className="badge tone-success">
                            <Bell size={10} />
                            {t(locale, 'pwTargetHit')}
                          </span>
                        )}
                      </div>

                      {/* Target price row */}
                      {editingTargetKey === item.key ? (
                        <div className="input-row" style={{ marginTop: 4, marginBottom: 0 }}>
                          <input
                            type="text"
                            inputMode="numeric"
                            className="input-sm"
                            placeholder={t(locale, 'pwTargetPlaceholder')}
                            value={targetDraft}
                            onChange={(e) => setTargetDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleSaveTarget(item);
                              if (e.key === 'Escape') setEditingTargetKey(null);
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn-primary"
                            style={{ padding: '4px 8px', fontSize: 11 }}
                            onClick={() => void handleSaveTarget(item)}
                          >
                            OK
                          </button>
                          {item.targetPrice && (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              onClick={async () => {
                                await sendMessage('setPriceWatchTarget', {
                                  shopId: item.shopId,
                                  itemId: item.itemId,
                                  targetPrice: null,
                                });
                                setEditingTargetKey(null);
                                await loadList();
                              }}
                            >
                              {t(locale, 'pwTargetClear')}
                            </button>
                          )}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 2 }}>
                          <button
                            type="button"
                            className="sort-btn"
                            style={{ fontSize: 11, color: 'var(--color-primary)' }}
                            onClick={() => {
                              setEditingTargetKey(item.key);
                              setTargetDraft(
                                item.targetPrice
                                  ? String(Math.round(item.targetPrice / SHOPEE_PRICE_UNIT))
                                  : ''
                              );
                            }}
                          >
                            <Bell size={11} style={{ marginRight: 3, verticalAlign: 'middle' }} />
                            {item.targetPrice
                              ? `${t(locale, 'pwTargetLabel')} ${formatRawVnd(
                                  item.targetPrice,
                                  locale
                                )}`
                              : t(locale, 'pwTargetSet')}
                          </button>
                          <button
                            type="button"
                            className="sort-btn"
                            style={{ fontSize: 11 }}
                            onClick={() => void toggleHistory(item)}
                          >
                            <History size={11} style={{ marginRight: 3, verticalAlign: 'middle' }} />
                            {t(locale, 'pwHistoryBtn')}
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="pw-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        title={t(locale, 'priceWatchRecheck')}
                        aria-label={t(locale, 'priceWatchRecheck')}
                        disabled={isRefreshing}
                        onClick={() => handleRecheck(item)}
                      >
                        <RefreshCw
                          size={13}
                          className={isRefreshing ? 'spin' : ''}
                        />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title={t(locale, 'priceWatchRemove')}
                        aria-label={t(locale, 'priceWatchRemove')}
                        onClick={() => handleRemove(item)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {isExpanded && deal && (
                    <div
                      style={{
                        marginTop: 8,
                        paddingTop: 8,
                        borderTop: '1px solid var(--color-border)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: 6,
                          gap: 6,
                          flexWrap: 'wrap',
                        }}
                      >
                        <span style={{ fontSize: 11, fontWeight: 600 }}>
                          {t(locale, 'pwHistoryTitle')}
                        </span>
                        <div className="period-pills">
                          {(['7d', '1m', '3m', 'all'] as RangeKey[]).map((rk) => (
                            <button
                              key={rk}
                              type="button"
                              className={`period-btn ${
                                historyRange === rk ? 'active' : ''
                              }`}
                              onClick={() => setHistoryRange(rk)}
                            >
                              {t(
                                locale,
                                rk === '7d'
                                  ? 'pwRange7d'
                                  : rk === '1m'
                                  ? 'pwRange1m'
                                  : rk === '3m'
                                  ? 'pwRange3m'
                                  : 'pwRangeAll'
                              )}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(3, 1fr)',
                          gap: 6,
                          marginBottom: 8,
                          fontSize: 11,
                        }}
                      >
                        <div className="stat-card" style={{ padding: 6 }}>
                          <span style={{ color: 'var(--color-text-muted)' }}>
                            {t(locale, 'dealMin')}
                          </span>
                          <strong style={{ color: 'var(--tone-success-fg)' }}>
                            {formatRawVnd(deal.minPrice, locale)}
                          </strong>
                        </div>
                        <div className="stat-card" style={{ padding: 6 }}>
                          <span style={{ color: 'var(--color-text-muted)' }}>
                            {t(locale, 'dealAvg')}
                          </span>
                          <strong>{formatRawVnd(deal.avgPrice, locale)}</strong>
                        </div>
                        <div className="stat-card" style={{ padding: 6 }}>
                          <span style={{ color: 'var(--color-text-muted)' }}>
                            {t(locale, 'dealMax')}
                          </span>
                          <strong style={{ color: 'var(--tone-danger-fg)' }}>
                            {formatRawVnd(deal.maxPrice, locale)}
                          </strong>
                        </div>
                      </div>

                      {rangedPts.length <= 1 ? (
                        <div
                          style={{
                            fontSize: 11,
                            color: 'var(--color-text-muted)',
                            textAlign: 'center',
                            padding: '8px 4px',
                          }}
                        >
                          {t(locale, 'pwHistoryEmpty')}
                        </div>
                      ) : (
                        <PriceHistoryChart
                          points={rangedPts}
                          locale={locale}
                          theme={theme}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* Deal Analysis & Compare Sub-tab */
        <div>
          <div className="input-row">
            <input
              type="url"
              className="input-sm"
              placeholder={t(locale, 'dealUrlPlaceholder')}
              value={dealUrl}
              disabled={analyzingDeal}
              onChange={(e) => setDealUrl(e.target.value)}
            />
            {activeTabUrl && (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={analyzingDeal}
                onClick={() => setDealUrl(activeTabUrl)}
              >
                {t(locale, 'priceWatchUseActiveTab')}
              </button>
            )}
          </div>

          <button
            type="button"
            className="btn btn-primary btn-block"
            style={{ marginBottom: 10 }}
            disabled={analyzingDeal || !parseProductUrl(dealUrl)}
            onClick={handleAnalyzeDeal}
          >
            {analyzingDeal ? (
              <Loader2 size={14} className="spin" />
            ) : (
              <BarChart3 size={14} />
            )}
            {analyzingDeal
              ? t(locale, 'dealAnalyzing')
              : t(locale, 'dealAnalyzeBtn')}
          </button>

          {insights && !insights.ok && (
            <div className="banner tone-danger">
              {insights.error || t(locale, 'errorNotFound')}
            </div>
          )}

          {insights && insights.ok && (
            <>
              {/* Product Summary + Deal Verdict */}
              <div className="section-card" style={{ padding: 10 }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
                  {insights.image && (
                    <img
                      className="pw-thumb"
                      src={shopeeImageUrl(insights.image)}
                      alt={insights.title}
                    />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <a
                      href={shopeeProductUrl(insights.shopId, insights.itemId)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="item-link"
                      style={{ fontWeight: 700 }}
                    >
                      {insights.title}
                    </a>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
                      <strong style={{ color: 'var(--color-primary)', fontSize: 15 }}>
                        {formatRawVnd(insights.currentPrice, locale)}
                      </strong>
                      {insights.listedOriginalPrice &&
                        insights.listedOriginalPrice > insights.currentPrice && (
                          <span
                            style={{
                              fontSize: 11,
                              color: 'var(--color-text-hint)',
                              textDecoration: 'line-through',
                            }}
                          >
                            {formatRawVnd(insights.listedOriginalPrice, locale)}
                          </span>
                        )}
                    </div>
                  </div>
                </div>

                <div
                  className={`banner tone-${insights.deal.verdictTone}`}
                  style={{ marginBottom: 8 }}
                >
                  <div className="banner-row">
                    {insights.deal.verdictTone === 'warning' ||
                    insights.deal.verdictTone === 'danger' ? (
                      <AlertTriangle size={15} />
                    ) : (
                      <CheckCircle2 size={15} />
                    )}
                    <span>
                      {t(
                        locale,
                        insights.deal.verdictKey,
                        Math.abs(Math.round(insights.deal.pctVsAvg))
                      )}
                    </span>
                  </div>
                </div>

                {insights.deal.signals.includes('possibleFakeDiscount') && (
                  <div className="banner tone-warning" style={{ marginBottom: 8 }}>
                    {t(
                      locale,
                      'dealFakeDiscountLabel',
                      insights.deal.claimedDiscountPct
                    )}
                  </div>
                )}

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: 6,
                    fontSize: 11,
                    marginBottom: 8,
                  }}
                >
                  <div className="stat-card" style={{ padding: 6 }}>
                    <div className="stat-card-head">
                      <span className="stat-icon-pill sm ic-green">
                        <ArrowDownCircle size={12} />
                      </span>
                      <span>{t(locale, 'dealMin')}</span>
                    </div>
                    <strong style={{ color: 'var(--tone-success-fg)' }}>
                      {formatRawVnd(insights.deal.minPrice, locale)}
                    </strong>
                  </div>
                  <div className="stat-card" style={{ padding: 6 }}>
                    <div className="stat-card-head">
                      <span className="stat-icon-pill sm ic-blue">
                        <BarChart2 size={12} />
                      </span>
                      <span>{t(locale, 'dealAvg')}</span>
                    </div>
                    <strong>{formatRawVnd(insights.deal.avgPrice, locale)}</strong>
                  </div>
                  <div className="stat-card" style={{ padding: 6 }}>
                    <div className="stat-card-head">
                      <span className="stat-icon-pill sm ic-rose">
                        <ArrowUpCircle size={12} />
                      </span>
                      <span>{t(locale, 'dealMax')}</span>
                    </div>
                    <strong style={{ color: 'var(--tone-danger-fg)' }}>
                      {formatRawVnd(insights.deal.maxPrice, locale)}
                    </strong>
                  </div>
                </div>

                {insights.history.length > 1 && (
                  <PriceHistoryChart
                    points={insights.history}
                    locale={locale}
                    theme={theme}
                  />
                )}

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: 6,
                    marginTop: 8,
                    fontSize: 11,
                  }}
                >
                  <div className="stat-card" style={{ padding: 6 }}>
                    <div className="stat-card-head">
                      <span className="stat-icon-pill sm ic-indigo">
                        <ShoppingBag size={12} />
                      </span>
                      <span>{t(locale, 'productSoldLabel')}</span>
                    </div>
                    <strong>
                      {insights.soldDisplay || insights.historicalSold.toLocaleString()}
                    </strong>
                  </div>
                  <div className="stat-card" style={{ padding: 6 }}>
                    <div className="stat-card-head">
                      <span className="stat-icon-pill sm ic-amber">
                        <Star size={12} />
                      </span>
                      <span>{t(locale, 'productRatingLabel')}</span>
                    </div>
                    <strong>
                      {insights.ratingStar.toFixed(1)}★ ({insights.ratingCount.toLocaleString()})
                    </strong>
                  </div>
                  <div className="stat-card" style={{ padding: 6 }}>
                    <div className="stat-card-head">
                      <span className="stat-icon-pill sm ic-teal">
                        <Package size={12} />
                      </span>
                      <span>{t(locale, 'productStockLabel')}</span>
                    </div>
                    <strong>
                      {insights.stock > 0
                        ? insights.stock.toLocaleString()
                        : insights.stockDisplay || '—'}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Shop Trust Card */}
              {insights.shopTrust && (
                <div className="section-card">
                  <div className="section-header">
                    <span className="section-title-group">
                      <ShieldCheck size={14} />
                      {t(locale, 'shopTrustTitle')}
                    </span>
                    <span className={`badge tone-${insights.shopTrust.trustTone}`}>
                      {insights.shopTrust.trustScore}/100
                    </span>
                  </div>
                  <div style={{ padding: 10 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 8,
                        gap: 8,
                      }}
                    >
                      <a
                        href={shopeeShopUrl(
                          insights.shopTrust.shopId,
                          insights.shopTrust.username
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="item-link"
                        style={{ fontWeight: 700 }}
                      >
                        <Store size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                        {insights.shopTrust.name}
                      </a>
                      <span
                        className={`badge ${
                          insights.shopTrust.isOfficialShop
                            ? 'tone-danger'
                            : insights.shopTrust.isPreferredPlus ||
                              insights.shopTrust.isPreferred
                            ? 'tone-warning'
                            : 'tone-neutral'
                        }`}
                      >
                        {insights.shopTrust.isOfficialShop
                          ? t(locale, 'shopBadgeMall')
                          : insights.shopTrust.isPreferredPlus
                          ? t(locale, 'shopBadgePreferredPlus')
                          : insights.shopTrust.isPreferred
                          ? t(locale, 'shopBadgePreferred')
                          : t(locale, 'shopBadgeStandard')}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, 1fr)',
                        gap: 6,
                        fontSize: 11,
                      }}
                    >
                      <div className="stat-card" style={{ padding: 6 }}>
                        <div className="stat-card-head">
                          <span className="stat-icon-pill sm ic-amber">
                            <Award size={12} />
                          </span>
                          <span>{t(locale, 'shopRatingLabel')}</span>
                        </div>
                        <strong>{insights.shopTrust.ratingStar.toFixed(1)}★</strong>
                      </div>
                      <div className="stat-card" style={{ padding: 6 }}>
                        <div className="stat-card-head">
                          <span className="stat-icon-pill sm ic-green">
                            <MessageCircle size={12} />
                          </span>
                          <span>{t(locale, 'shopResponseLabel')}</span>
                        </div>
                        <strong>{insights.shopTrust.responseRate}%</strong>
                      </div>
                      <div className="stat-card" style={{ padding: 6 }}>
                        <div className="stat-card-head">
                          <span className="stat-icon-pill sm ic-violet">
                            <Users size={12} />
                          </span>
                          <span>{t(locale, 'shopFollowersLabel')}</span>
                        </div>
                        <strong>
                          {insights.shopTrust.followerCount.toLocaleString()}
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Better-Price Finder */}
              <div className="section-card">
                <div className="section-header">
                  <span className="section-title-group">
                    <Search size={14} />
                    {t(locale, 'compareTitle')}
                  </span>
                </div>
                <div style={{ padding: 10 }}>
                  <div className="segmented" style={{ marginBottom: 8 }}>
                    {(['compare', 'related', 'price_asc'] as CompareSearchMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`segmented-btn ${compareMode === m ? 'active' : ''}`}
                        disabled={searchingCompare}
                        onClick={() => void handleComparePrices(m)}
                      >
                        {m === 'compare'
                          ? t(locale, 'compareModeCompare')
                          : m === 'related'
                          ? t(locale, 'compareModeRelated')
                          : t(locale, 'compareModePriceAsc')}
                      </button>
                    ))}
                  </div>

                  <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1 }}
                      disabled={searchingCompare}
                      onClick={() => void handleComparePrices(compareMode)}
                    >
                      {searchingCompare ? (
                        <Loader2 size={13} className="spin" />
                      ) : (
                        <Search size={13} />
                      )}
                      {searchingCompare
                        ? t(locale, 'compareSearching')
                        : t(locale, 'compareFindBtn')}
                    </button>
                    <a
                      href={`https://shopee.vn/search?keyword=${encodeURIComponent(
                        cleanProductKeyword(insights.title)
                      )}&order=asc&sortBy=price`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-ghost"
                    >
                      <ExternalLink size={12} />
                      {t(locale, 'compareOpenSearch')}
                    </a>
                  </div>

                  {compareResult?.consentRequired && (
                    <div
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid var(--color-border)',
                        background: 'var(--color-bg-subtle, rgba(15,23,42,0.03))',
                        marginBottom: 8,
                        fontSize: 11,
                      }}
                    >
                      <div style={{ fontWeight: 700, marginBottom: 3 }}>
                        {t(locale, 'affConsentTitle')}
                      </div>
                      <div style={{ color: 'var(--color-text-muted)', marginBottom: 6 }}>
                        {t(locale, 'affConsentDesc')}
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ fontSize: 11, padding: '4px 10px' }}
                        onClick={() => void handleAcceptConsent()}
                      >
                        {t(locale, 'affConsentAccept')}
                      </button>
                    </div>
                  )}

                  {offerMsg && (
                    <div style={{ fontSize: 11, color: 'var(--color-danger, #dc2626)', marginBottom: 6 }}>
                      {offerMsg}
                    </div>
                  )}

                  {compareResult &&
                    (compareResult.offers.length === 0 ? (
                      <div className="empty-state" style={{ padding: 12 }}>
                        {t(locale, 'compareEmpty')}
                      </div>
                    ) : (
                      <>
                        {compareResult.offers.map((offer) => {
                          const offerKey = `${offer.shopId}:${offer.itemId}`;
                          const priceLabel =
                            offer.priceMax && offer.priceMax > offer.price
                              ? `${formatRawVnd(offer.price, locale)} - ${formatRawVnd(offer.priceMax, locale)}`
                              : formatRawVnd(offer.price, locale);
                          return (
                            <div key={offerKey} className={offer.isAffiliate ? 'pw-item is-affiliate' : 'pw-item'}>
                              {offer.image && (
                                <img
                                  className="pw-thumb"
                                  src={shopeeImageUrl(offer.image)}
                                  alt={offer.name}
                                  loading="lazy"
                                />
                              )}
                              <div className="pw-meta">
                                <a
                                  href={offer.productUrl || shopeeProductUrl(offer.shopId, offer.itemId)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="item-link"
                                  style={{ fontWeight: 600 }}
                                >
                                  {offer.name}
                                </a>
                                <div className="pw-prices" style={{ flexWrap: 'wrap', gap: 4 }}>
                                  <strong style={{ color: 'var(--color-primary)' }}>
                                    {priceLabel}
                                  </strong>
                                  {offer.matchGroup && (
                                    <span className={`badge ${offer.matchGroup === 'same_model' ? 'tone-info' : 'tone-neutral'}`}>
                                      {offer.matchGroup === 'same_model'
                                        ? t(locale, 'affSameModelBadge')
                                        : t(locale, 'affSimilarBadge')}
                                    </span>
                                  )}
                                  {offer.savingsAmount > 0 && (
                                    <span className="badge tone-success">
                                      {t(
                                        locale,
                                        'compareSaveBadge',
                                        formatVnd(offer.savingsAmount / SHOPEE_PRICE_UNIT, locale)
                                      )}
                                    </span>
                                  )}
                                  {offer.isAffiliate && (
                                    <span className="badge tone-warning">
                                      {t(locale, 'affBadgeLabel')}
                                    </span>
                                  )}
                                  <span style={{ color: 'var(--color-text-muted)' }}>
                                    <Star size={10} style={{ verticalAlign: 'middle' }} />{' '}
                                    {offer.ratingStar.toFixed(1)} · {offer.historicalSold}
                                  </span>
                                </div>
                                {offer.isAffiliate && offer.affiliateAvailable && offer.offerId && offer.sourceCode && (
                                  <div style={{ marginTop: 4 }}>
                                    <button
                                      type="button"
                                      className="btn btn-primary"
                                      style={{ fontSize: 11, padding: '3px 9px' }}
                                      disabled={openingOfferKey === offerKey}
                                      onClick={() => void handleOpenAffiliateOffer(offer)}
                                    >
                                      <ExternalLink size={11} />
                                      {openingOfferKey === offerKey
                                        ? t(locale, 'affOpeningOffer')
                                        : t(locale, 'affOpenOfferBtn')}
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </>
                    ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
