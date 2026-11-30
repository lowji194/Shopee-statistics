import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  CalendarCheck2,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  Clock3,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  Flame,
  Gauge,
  Loader2,
  Package,
  PackageCheck,
  Pencil,
  PieChart,
  PiggyBank,
  Receipt,
  RefreshCw,
  Repeat,
  RotateCcw,
  Share2,
  ShoppingBag,
  Sparkles,
  Square,
  Store,
  Trash2,
  TrendingUp,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  formatDateTime,
  formatRelativeTime,
  formatVnd,
  getFreshness,
  shopeeImageUrl,
  shopeeProductUrl,
  shopeeShopUrl,
} from '../../shared/format';
import { t, type TranslationKey } from '../../shared/i18n';
import { getBuyerInsightsProfile } from '../../shared/stats';
import type {
  ApiErrorCode,
  Locale,
  PeriodFilter,
  ShopStat,
  SpendingStats,
  ThemeMode,
} from '../../shared/types';
import { MonthlySpendChart, ShopDistributionChart } from './Charts';

const DAY_KEYS: TranslationKey[] = [
  'daySun',
  'dayMon',
  'dayTue',
  'dayWed',
  'dayThu',
  'dayFri',
  'daySat',
];

const BUDGET_PRESETS = [
  1_000_000,
  2_000_000,
  3_000_000,
  5_000_000,
  7_000_000,
  10_000_000,
  15_000_000,
  20_000_000,
];

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function mapErrorBannerText(
  locale: Locale,
  errorCode: ApiErrorCode | null,
  fallbackMessage: string,
  loginRequired: boolean
): string {
  if (loginRequired || errorCode === 'LOGIN_REQUIRED') {
    return t(locale, 'errorLoginRequired');
  }
  switch (errorCode) {
    case 'AUTH':
      return t(locale, 'errorAuth');
    case 'NO_SESSION':
      return t(locale, 'errorNoSession');
    case 'FORBIDDEN':
    case 'RATE_LIMIT':
      return t(locale, 'errorForbidden');
    case 'NOT_FOUND':
      return t(locale, 'errorNotFound');
    default:
      return fallbackMessage;
  }
}

export function OverviewTab({
  locale,
  theme,
  loading,
  initError,
  connected,
  loggedIn,
  rechecking,
  scanning,
  remoteScanActive,
  progressPercent,
  scanIndeterminate,
  progressMessage,
  scanErrorCode,
  stats,
  scannedAt,
  period,
  availableYears,
  currentMonthSpend,
  budget,
  shareBusy,
  onStartScan,
  onStopScan,
  onRecheckLogin,
  onFocusShopee,
  onChangePeriod,
  onSetBudget,
  onShareCard,
  onShopClick,
  onExportJSON,
  onExportOrdersCSV,
  onExportItemsCSV,
  onClearAndReload,
}: {
  locale: Locale;
  theme: ThemeMode;
  loading: boolean;
  initError: string | null;
  connected: boolean;
  loggedIn: boolean | null;
  rechecking: boolean;
  scanning: boolean;
  remoteScanActive: boolean;
  progressPercent: number;
  scanIndeterminate: boolean;
  progressMessage: string;
  scanErrorCode: ApiErrorCode | null;
  stats: SpendingStats | null;
  scannedAt: number | null;
  period: PeriodFilter;
  availableYears: number[];
  currentMonthSpend: number;
  budget: number | null;
  shareBusy: boolean;
  onStartScan: (forceFull?: boolean) => void;
  onStopScan: () => void;
  onRecheckLogin: () => void;
  onFocusShopee: () => void;
  onChangePeriod: (p: PeriodFilter) => void;
  onSetBudget: (val: number | null) => void;
  onShareCard: () => void;
  onShopClick: (shop: ShopStat) => void;
  onExportJSON: () => void;
  onExportOrdersCSV: () => void;
  onExportItemsCSV: () => void;
  onClearAndReload: () => void;
}) {
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState('');
  const [shopSortBy, setShopSortBy] = useState<'spend' | 'orders'>('spend');

  const isLoginRequired = connected && loggedIn === false;
  const showErrorBanner = !scanning && (Boolean(scanErrorCode) || isLoginRequired);

  const commitBudget = () => {
    const parsed = Math.min(
      Number(budgetDraft.replace(/[^0-9]/g, '')),
      10_000_000_000
    );
    if (parsed > 0) {
      onSetBudget(parsed);
      setEditingBudget(false);
    }
  };

  if (loading && !stats && !scanning) {
    return (
      <div className="skeleton-grid">
        <div className="skeleton-box hero" />
        <div className="skeleton-box" />
        <div className="skeleton-box" />
        <div className="skeleton-box" />
        <div className="skeleton-box" />
      </div>
    );
  }

  if (initError) {
    return (
      <div className="banner tone-danger">
        <div className="banner-row">
          <XCircle size={18} />
          <strong>{t(locale, 'initErrorTitle')}</strong>
        </div>
        <p>{t(locale, 'initErrorDesc')}</p>
        <div className="banner-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={onClearAndReload}
          >
            <Trash2 size={14} />
            {t(locale, 'initErrorAction')}
          </button>
        </div>
      </div>
    );
  }

  const budgetPct = budget && budget > 0 ? (currentMonthSpend / budget) * 100 : 0;
  const budgetExceeded = budget !== null && currentMonthSpend > budget;
  const budgetWarning = budget !== null && budgetPct > 75 && !budgetExceeded;
  const budgetRemaining = budget === null ? 0 : budget - currentMonthSpend;

  const sortedShops =
    stats && shopSortBy === 'orders'
      ? stats.topShopsByOrders
      : stats?.topShops ?? [];

  const profile = stats ? getBuyerInsightsProfile(stats, locale) : null;

  return (
    <div>
      {scanning && (
        <div className="progress-box">
          <div className="progress-bar">
            <div
              className={`progress-fill ${scanIndeterminate ? 'indeterminate' : ''}`}
              style={scanIndeterminate ? undefined : { width: `${progressPercent}%` }}
            />
          </div>
          <div className="progress-text">
            <Loader2 size={14} className="spin" />
            <span>{progressMessage || t(locale, 'scanningOrders')}</span>
          </div>
          <p className="progress-hint">{t(locale, 'scanBackgroundHint')}</p>
          <button
            type="button"
            className="btn btn-danger btn-block"
            onClick={onStopScan}
          >
            <Square size={13} />
            {t(locale, 'stopButton')}
          </button>
        </div>
      )}

      {showErrorBanner && (
        <div
          className={`banner ${
            scanErrorCode === 'AUTH' || isLoginRequired
              ? 'tone-warning'
              : 'tone-danger'
          }`}
        >
          <div className="banner-row">
            <AlertTriangle size={16} />
            <span>
              {mapErrorBannerText(
                locale,
                scanErrorCode,
                progressMessage,
                isLoginRequired
              )}
            </span>
          </div>
          <div className="banner-actions">
            {(isLoginRequired || scanErrorCode === 'LOGIN_REQUIRED') && (
              <>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={rechecking}
                  onClick={onRecheckLogin}
                >
                  <RefreshCw size={13} className={rechecking ? 'spin' : ''} />
                  {rechecking
                    ? t(locale, 'statusChecking')
                    : t(locale, 'errorRecheckLogin')}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onFocusShopee}
                >
                  <ExternalLink size={13} />
                  {t(locale, 'errorLoginRequiredCta')}
                </button>
              </>
            )}
            {scanErrorCode === 'AUTH' && (
              <a
                href="https://shopee.vn/"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-ghost"
              >
                <ExternalLink size={13} />
                {t(locale, 'openShopee')}
              </a>
            )}
          </div>
        </div>
      )}

      {!stats && !scanning && (
        <div className="onboarding-card">
          <div className="onboarding-icon-wrap">
            <BarChart3 size={28} />
          </div>
          <div className="onboarding-title">{t(locale, 'onboardingTitle')}</div>
          <p className="onboarding-desc">{t(locale, 'onboardingDesc')}</p>
          <button
            type="button"
            className="btn btn-primary btn-block"
            disabled={!connected || remoteScanActive || loggedIn === false}
            onClick={() => onStartScan(false)}
          >
            <RefreshCw size={14} />
            {remoteScanActive
              ? t(locale, 'scanRemoteActive')
              : t(locale, 'scanButton')}
          </button>
          {!connected && (
            <>
              <p style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
                {t(locale, 'onboardingHintBefore')}
                <a
                  href="https://shopee.vn/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="item-link"
                  style={{ display: 'inline' }}
                >
                  shopee.vn
                </a>
                {t(locale, 'onboardingHintAfter')}
              </p>
              <button
                type="button"
                className="btn btn-secondary btn-block"
                disabled={rechecking}
                onClick={onRecheckLogin}
              >
                <RefreshCw size={13} className={rechecking ? 'spin' : ''} />
                {rechecking
                  ? t(locale, 'statusChecking')
                  : t(locale, 'errorRecheckLogin')}
              </button>
            </>
          )}
        </div>
      )}

      {stats && (
        <>
          {/* Period Filter */}
          <div className="period-bar">
            <div className="period-row">
              <span className="period-label">{t(locale, 'periodLabel')}</span>
              <div className="period-pills" role="radiogroup">
                <button
                  type="button"
                  className={`period-btn ${period.type === 'all' ? 'active' : ''}`}
                  onClick={() => onChangePeriod({ type: 'all' })}
                >
                  {t(locale, 'periodAll')}
                </button>
                <button
                  type="button"
                  className={`period-btn ${period.type === 'year' ? 'active' : ''}`}
                  disabled={availableYears.length === 0}
                  onClick={() =>
                    onChangePeriod({
                      type: 'year',
                      year: availableYears[0] ?? new Date().getFullYear(),
                    })
                  }
                >
                  {t(locale, 'periodYear')}
                </button>
                <button
                  type="button"
                  className={`period-btn ${
                    period.type === 'last12' ? 'active' : ''
                  }`}
                  onClick={() => onChangePeriod({ type: 'last12' })}
                >
                  {t(locale, 'periodLast12')}
                </button>
                <button
                  type="button"
                  className={`period-btn ${
                    period.type === 'custom' ? 'active' : ''
                  }`}
                  onClick={() =>
                    onChangePeriod({
                      type: 'custom',
                      startDate: daysAgoIso(30),
                      endDate: todayIso(),
                    })
                  }
                >
                  {t(locale, 'periodCustom')}
                </button>
              </div>
            </div>

            {period.type === 'year' && availableYears.length > 0 && (
              <div className="period-detail">
                <select
                  className="select-sm"
                  value={period.year}
                  onChange={(e) =>
                    onChangePeriod({
                      type: 'year',
                      year: Number(e.target.value),
                    })
                  }
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {period.type === 'custom' && (
              <div className="period-detail">
                <label style={{ fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                  <span>{t(locale, 'periodStartDate')}</span>
                  <input
                    type="date"
                    className="input-sm"
                    value={period.startDate}
                    onChange={(e) =>
                      e.target.value &&
                      onChangePeriod({
                        type: 'custom',
                        startDate: e.target.value,
                        endDate: period.endDate,
                      })
                    }
                  />
                </label>
                <label style={{ fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                  <span>{t(locale, 'periodEndDate')}</span>
                  <input
                    type="date"
                    className="input-sm"
                    value={period.endDate}
                    onChange={(e) =>
                      e.target.value &&
                      onChangePeriod({
                        type: 'custom',
                        startDate: period.startDate,
                        endDate: e.target.value,
                      })
                    }
                  />
                </label>
              </div>
            )}
          </div>

          {/* Executive Buyer Telemetry Hero */}
          {stats.totalSpent > 0 && profile && (
            <div className="telemetry-hero">
              <div className="telemetry-top">
                <span className="telemetry-tier-pill">
                  <Sparkles size={12} />
                  {profile.tierBadge}
                </span>
                {profile.savingsRatePct > 0 && (
                  <span className="telemetry-rate-chip">
                    {t(
                      locale,
                      'telemetrySavingsRate',
                      profile.savingsRatePct.toFixed(1)
                    )}
                  </span>
                )}
              </div>
              <div className="telemetry-headline">{profile.headline}</div>
              {stats.totalSaved > 0 && (
                <div className="telemetry-track-wrap">
                  <div className="telemetry-track">
                    <div
                      className="telemetry-track-fill"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(4, Math.round(profile.savingsRatePct))
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="telemetry-track-meta">
                    <span>
                      {t(
                        locale,
                        'telemetryGrossLabel',
                        formatVnd(profile.grossBeforeDiscount, locale)
                      )}
                    </span>
                    <span>
                      -{formatVnd(stats.totalSaved, locale)}
                    </span>
                  </div>
                </div>
              )}
              <div className="telemetry-pills">
                <div className="telemetry-chip">
                  <span className="telemetry-chip-lbl">
                    {t(locale, 'telemetryAvgPerItem')}
                  </span>
                  <span className="telemetry-chip-val">
                    {formatVnd(profile.avgItemValue, locale)}
                  </span>
                </div>
                <div className="telemetry-chip">
                  <span className="telemetry-chip-lbl">
                    {t(locale, 'telemetryEfficiencyLabel')}
                  </span>
                  <span className="telemetry-chip-val">
                    {profile.efficiencyLabel}
                  </span>
                </div>
                <div className="telemetry-chip">
                  <span className="telemetry-chip-lbl">
                    {t(locale, 'telemetryTopShop')} ({profile.topShopSharePct.toFixed(0)}%)
                  </span>
                  <span className="telemetry-chip-val" title={profile.topShopName}>
                    {profile.topShopName}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* KPI Grid */}
          <div className="stats-grid">
            <div className="stat-card stat-card-hero">
              <div className="stat-card-head">
                <span className="stat-icon-pill ic-orange">
                  <Wallet size={13} />
                </span>
                <span>{t(locale, 'statTotalSpent')}</span>
              </div>
              <div className="stat-value">
                {formatVnd(stats.totalSpent, locale)}
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-card-head">
                <span className="stat-icon-pill ic-green">
                  <PackageCheck size={13} />
                </span>
                <span>{t(locale, 'statOrders')}</span>
              </div>
              <div className="stat-value">{stats.orderCount}</div>
            </div>

            <div className="stat-card">
              <div className="stat-card-head">
                <span className="stat-icon-pill ic-indigo">
                  <ShoppingBag size={13} />
                </span>
                <span>{t(locale, 'statProducts')}</span>
              </div>
              <div className="stat-value">{stats.totalItems}</div>
            </div>

            <div className="stat-card">
              <div className="stat-card-head">
                <span className="stat-icon-pill ic-sky">
                  <Store size={13} />
                </span>
                <span>{t(locale, 'statShops')}</span>
              </div>
              <div className="stat-value">{stats.totalShops}</div>
            </div>

            {stats.lastOrderDate && (
              <div className="stat-card">
                <div className="stat-card-head">
                  <span className="stat-icon-pill ic-teal">
                    <CalendarCheck2 size={13} />
                  </span>
                  <span>{t(locale, 'statLastOrder')}</span>
                </div>
                <div className="stat-value">{stats.lastOrderDate}</div>
              </div>
            )}

            <div className="stat-card">
              <div className="stat-card-head">
                <span className="stat-icon-pill ic-violet">
                  <Receipt size={13} />
                </span>
                <span>{t(locale, 'statAvgOrder')}</span>
              </div>
              <div className="stat-value">
                {formatVnd(stats.avgOrderValue, locale)}
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-card-head">
                <span className="stat-icon-pill ic-blue">
                  <CalendarRange size={13} />
                </span>
                <span>{t(locale, 'statAvgMonth')}</span>
              </div>
              <div className="stat-value">
                {formatVnd(stats.monthlyAvgSpend, locale)}
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-card-head">
                <span className="stat-icon-pill ic-cyan">
                  <Repeat size={13} />
                </span>
                <span>{t(locale, 'statOrdersPerMonth')}</span>
              </div>
              <div className="stat-value">
                {Math.round(stats.monthlyAvgOrders)}
              </div>
            </div>

            {stats.peakMonth && (
              <div className="stat-card">
                <div className="stat-card-head">
                  <span className="stat-icon-pill ic-rose">
                    <TrendingUp size={13} />
                  </span>
                  <span>
                    {t(
                      locale,
                      'statPeakMonth',
                      formatVnd(stats.peakMonth.amount, locale)
                    )}
                  </span>
                </div>
                <div className="stat-value">
                  {stats.peakMonth.month.split('-').reverse().join('/')}
                </div>
              </div>
            )}

            {stats.totalSaved > 0 && (
              <div className="stat-card tone-success">
                <div className="stat-card-head">
                  <span className="stat-icon-pill ic-green">
                    <PiggyBank size={13} />
                  </span>
                  <span>{t(locale, 'statSaved')}</span>
                </div>
                <div className="stat-value tone-success">
                  {formatVnd(stats.totalSaved, locale)}
                </div>
              </div>
            )}

            {(stats.refundedCount > 0 || stats.refundedItemsAmount > 0) && (
              <div className="stat-card tone-warning">
                <div className="stat-card-head">
                  <span className="stat-icon-pill ic-amber">
                    <RotateCcw size={13} />
                  </span>
                  <span>{t(locale, 'statRefunded')}</span>
                </div>
                <div className="stat-value tone-warning">
                  {formatVnd(
                    stats.refundedAmount + stats.refundedItemsAmount,
                    locale
                  )}
                </div>
                {stats.refundedCount > 0 && (
                  <div className="stat-sub">
                    {t(locale, 'statRefundedCount', stats.refundedCount)}
                  </div>
                )}
              </div>
            )}

            {stats.favoriteDayOfWeek !== undefined && (
              <div className="stat-card">
                <div className="stat-card-head">
                  <span className="stat-icon-pill ic-fuchsia">
                    <CalendarDays size={13} />
                  </span>
                  <span>{t(locale, 'statFavDay')}</span>
                </div>
                <div className="stat-value">
                  {t(locale, DAY_KEYS[stats.favoriteDayOfWeek])}
                </div>
              </div>
            )}

            {stats.favoriteHour !== undefined && (
              <div className="stat-card">
                <div className="stat-card-head">
                  <span className="stat-icon-pill ic-amber">
                    <Clock3 size={13} />
                  </span>
                  <span>{t(locale, 'statFavHour')}</span>
                </div>
                <div className="stat-value">
                  {stats.favoriteHour}:00 – {stats.favoriteHour + 1}:00
                </div>
              </div>
            )}

            {stats.longestStreak > 1 && (
              <div className="stat-card">
                <div className="stat-card-head">
                  <span className="stat-icon-pill ic-orange">
                    <Flame size={13} />
                  </span>
                  <span>{t(locale, 'statStreak')}</span>
                </div>
                <div className="stat-value">
                  {t(locale, 'statStreakMonths', stats.longestStreak)}
                </div>
              </div>
            )}

            {stats.spendingVelocity > 0 && (
              <div className="stat-card">
                <div className="stat-card-head">
                  <span className="stat-icon-pill ic-indigo">
                    <Gauge size={13} />
                  </span>
                  <span>{t(locale, 'statVelocity')}</span>
                </div>
                <div className="stat-value">
                  {t(
                    locale,
                    'statVelocityPerDay',
                    formatVnd(stats.spendingVelocity, locale)
                  )}
                </div>
              </div>
            )}
          </div>

          {stats.totalSpent > 0 && (
            <button
              type="button"
              className="btn btn-primary btn-block"
              style={{ marginBottom: 10 }}
              disabled={shareBusy}
              onClick={onShareCard}
            >
              <Share2 size={14} />
              {shareBusy ? t(locale, 'shareCreating') : t(locale, 'shareButton')}
            </button>
          )}

          {/* Monthly Budget */}
          <div className="budget-card">
            <div className="budget-head">
              <span className="budget-title">
                <Wallet size={14} />
                {t(locale, 'budgetTitle')}
              </span>
              {budget !== null && !editingBudget && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="sort-btn"
                    style={{ fontSize: 11 }}
                    onClick={() => {
                      setBudgetDraft(String(budget));
                      setEditingBudget(true);
                    }}
                  >
                    <Pencil size={11} style={{ marginRight: 3, verticalAlign: 'middle' }} />
                    {t(locale, 'budgetEdit')}
                  </button>
                  <button
                    type="button"
                    className="sort-btn"
                    style={{ fontSize: 11, color: 'var(--tone-danger-fg)' }}
                    onClick={() => {
                      onSetBudget(null);
                      setEditingBudget(false);
                    }}
                  >
                    {t(locale, 'budgetRemove')}
                  </button>
                </div>
              )}
            </div>

            {editingBudget ? (
              <div>
                <div className="input-row" style={{ marginBottom: 4 }}>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="input-sm"
                    placeholder={t(locale, 'budgetPlaceholder')}
                    value={budgetDraft}
                    onChange={(e) => setBudgetDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitBudget();
                      if (e.key === 'Escape') setEditingBudget(false);
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onClick={commitBudget}
                  >
                    OK
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setEditingBudget(false)}
                  >
                    ✕
                  </button>
                </div>
                <div className="budget-presets">
                  {BUDGET_PRESETS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      className="preset-chip"
                      onClick={() => setBudgetDraft(String(val))}
                    >
                      {val >= 1_000_000
                        ? `${val / 1_000_000}${t(locale, 'chartMillionSuffix')}`
                        : `${val / 1_000}${t(locale, 'chartThousandSuffix')}`}
                    </button>
                  ))}
                </div>
              </div>
            ) : budget === null ? (
              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={() => {
                  setBudgetDraft('');
                  setEditingBudget(true);
                }}
              >
                {t(locale, 'budgetSet')}
              </button>
            ) : (
              <div>
                <div className="budget-bar">
                  <div
                    className={`budget-fill ${
                      budgetExceeded
                        ? 'exceeded'
                        : budgetWarning
                        ? 'warning'
                        : ''
                    }`}
                    style={{ width: `${Math.min(budgetPct, 100)}%` }}
                  />
                </div>
                <div className="budget-meta">
                  <span>
                    {t(
                      locale,
                      'budgetSpent',
                      formatVnd(currentMonthSpend, locale),
                      formatVnd(budget, locale)
                    )}
                  </span>
                  <span
                    style={{
                      fontWeight: 600,
                      color: budgetExceeded
                        ? 'var(--tone-danger-fg)'
                        : budgetWarning
                        ? 'var(--tone-warning-fg)'
                        : 'var(--tone-success-fg)',
                    }}
                  >
                    {budgetExceeded
                      ? t(locale, 'budgetExceeded')
                      : t(
                          locale,
                          'budgetRemaining',
                          formatVnd(budgetRemaining, locale)
                        )}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Monthly Spend Bar Chart */}
          {stats.monthlySorted.length > 0 && (
            <div className="section-card">
              <div className="section-header">
                <span className="section-title-group">
                  <BarChart3 size={14} />
                  {t(locale, 'monthlySpendChart')}
                </span>
              </div>
              <div className="chart-body">
                <MonthlySpendChart
                  data={stats.monthlySorted}
                  locale={locale}
                  theme={theme}
                />
              </div>
            </div>
          )}

          {/* Monthly Spend Table */}
          <details className="section-card">
            <summary>
              <span className="section-title-group">
                <CalendarDays size={14} />
                {t(locale, 'monthlySpendTable')} ({stats.monthlySorted.length})
              </span>
              <ChevronDown size={14} />
            </summary>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t(locale, 'headerMonth')}</th>
                  <th>{t(locale, 'headerAmount')}</th>
                </tr>
              </thead>
              <tbody>
                {stats.monthlySorted.map(([month, amt]) => (
                  <tr key={month}>
                    <td>{month}</td>
                    <td>{formatVnd(amt, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>

          {/* Shop Distribution Chart */}
          {stats.topShops.length > 0 && (
            <div className="section-card">
              <div className="section-header">
                <span className="section-title-group">
                  <PieChart size={14} />
                  {t(locale, 'shopDistribution')}
                </span>
              </div>
              <div className="chart-body">
                <ShopDistributionChart
                  data={stats.topShops.map((s) => [s.name, s.spend])}
                  locale={locale}
                  theme={theme}
                />
                <div className="chart-hint">
                  {t(locale, 'shopDistributionHint')}
                </div>
              </div>
            </div>
          )}

          {/* Top Shops Table */}
          <details className="section-card" open>
            <summary>
              <span className="section-title-group">
                <Store size={14} />
                {t(locale, 'topShops')} ({sortedShops.length})
              </span>
              <ChevronDown size={14} />
            </summary>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t(locale, 'headerShop')}</th>
                  <th>
                    <button
                      type="button"
                      className={`sort-btn ${
                        shopSortBy === 'orders' ? 'active' : ''
                      }`}
                      title={t(locale, 'sortByHint')}
                      onClick={() => setShopSortBy('orders')}
                    >
                      {t(locale, 'headerOrders')}
                      {shopSortBy === 'orders' ? ' ↓' : ''}
                    </button>
                  </th>
                  <th>
                    <button
                      type="button"
                      className={`sort-btn ${
                        shopSortBy === 'spend' ? 'active' : ''
                      }`}
                      title={t(locale, 'sortByHint')}
                      onClick={() => setShopSortBy('spend')}
                    >
                      {t(locale, 'headerAmount')}
                      {shopSortBy === 'spend' ? ' ↓' : ''}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedShops.map((shop) => (
                  <tr key={shop.name}>
                    <td>
                      {shop.shopId || shop.shopUsername ? (
                        <a
                          href={shopeeShopUrl(shop.shopId, shop.shopUsername)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="item-link"
                        >
                          {shop.name.slice(0, 38)}
                        </a>
                      ) : (
                        shop.name.slice(0, 38)
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="text-link-btn"
                        title={t(locale, 'viewShopOrdersHint')}
                        onClick={() => onShopClick(shop)}
                      >
                        {shop.orders}
                      </button>
                    </td>
                    <td>{formatVnd(shop.spend, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>

          {/* Top Products */}
          <details className="section-card">
            <summary>
              <span className="section-title-group">
                <Package size={14} />
                {t(locale, 'topProducts')} ({stats.topItems.length})
              </span>
              <ChevronDown size={14} />
            </summary>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t(locale, 'headerProduct')}</th>
                  <th>{t(locale, 'headerQuantity')}</th>
                </tr>
              </thead>
              <tbody>
                {stats.topItems.map((item, idx) => (
                  <tr key={idx}>
                    <td>
                      <div className="item-cell">
                        {item.image && (
                          <img
                            className="item-thumb"
                            src={shopeeImageUrl(item.image)}
                            alt={item.name}
                            loading="lazy"
                          />
                        )}
                        {item.itemId && item.shopId ? (
                          <a
                            className="item-link"
                            href={shopeeProductUrl(item.shopId, item.itemId)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {item.name}
                          </a>
                        ) : (
                          <span>{item.name}</span>
                        )}
                      </div>
                    </td>
                    <td>{item.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>

          {/* Expensive Products */}
          <details className="section-card">
            <summary>
              <span className="section-title-group">
                <Award size={14} />
                {t(locale, 'expensiveProducts')} ({stats.expensiveItems.length})
              </span>
              <ChevronDown size={14} />
            </summary>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t(locale, 'headerProduct')}</th>
                  <th>{t(locale, 'headerPrice')}</th>
                </tr>
              </thead>
              <tbody>
                {stats.expensiveItems.map((item) => (
                  <tr key={`${item.orderId}-${item.itemIndex}`}>
                    <td>
                      <div className="item-cell">
                        {item.image && (
                          <img
                            className="item-thumb"
                            src={shopeeImageUrl(item.image)}
                            alt={item.name}
                            loading="lazy"
                          />
                        )}
                        {item.itemId && item.shopId ? (
                          <a
                            className="item-link"
                            href={shopeeProductUrl(item.shopId, item.itemId)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {item.name}
                          </a>
                        ) : (
                          <span>{item.name}</span>
                        )}
                      </div>
                    </td>
                    <td>{formatVnd(item.price * item.qty, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>

          {/* Action Buttons */}
          <div className="action-grid">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!connected || remoteScanActive || scanning}
              onClick={() => onStartScan(false)}
            >
              <RefreshCw size={13} />
              {remoteScanActive
                ? t(locale, 'scanRemoteActive')
                : t(locale, 'scanSyncButton')}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!connected || remoteScanActive || scanning}
              onClick={() => onStartScan(true)}
            >
              <RotateCcw size={13} />
              {t(locale, 'scanFullButton')}
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 6,
              marginTop: 8,
            }}
          >
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onExportJSON}
            >
              <FileJson size={12} />
              {t(locale, 'exportJSON')}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onExportOrdersCSV}
            >
              <FileSpreadsheet size={12} />
              {t(locale, 'exportCSV')}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onExportItemsCSV}
            >
              <FileSpreadsheet size={12} />
              {t(locale, 'exportItemCSV')}
            </button>
          </div>

          {scannedAt && (
            <div className={`scan-timestamp ${getFreshness(scannedAt)}`}>
              {t(locale, 'lastScanned')} {formatDateTime(scannedAt, locale)} (
              {formatRelativeTime(scannedAt, locale)})
            </div>
          )}

          <div
            style={{
              textAlign: 'center',
              marginTop: 8,
              fontSize: 11,
              color: 'var(--color-text-muted)',
            }}
          >
            {t(locale, 'footerAuthorPrefix')}{' '}
            <a
              href="https://theloi.io.vn/"
              target="_blank"
              rel="noopener noreferrer"
              className="item-link"
              style={{ display: 'inline', fontWeight: 600 }}
            >
              https://theloi.io.vn/
            </a>
          </div>
        </>
      )}
    </div>
  );
}
