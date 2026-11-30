import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bug,
  CheckCircle2,
  Clock3,
  LayoutDashboard,
  Loader2,
  MessageSquareText,
  Moon,
  PanelRight,
  ReceiptText,
  Settings,
  ShieldCheck,
  Sun,
  TrendingDown,
  UserRound,
  XCircle,
} from 'lucide-react';
import { PORTS } from '../shared/constants';
import {
  exportItemsCSV,
  exportOrdersCSV,
  exportStatsJSON,
} from '../shared/export';
import { formatDateTime, rawToVnd } from '../shared/format';
import { t } from '../shared/i18n';
import { sendMessage } from '../shared/messaging';
import {
  computeStats,
  filterOrdersByPeriod,
  getAvailableYears,
  getCurrentMonthSpend,
} from '../shared/stats';
import {
  clearOrdersAndCache,
  detectDefaultLocale,
  estimateStorage,
  getAllOrders,
  getSettings,
  inspectIdb,
  loadPrecomputedStats,
  setSetting,
  watchSetting,
} from '../shared/storage';
import type {
  AntiCaptchaCooldownState,
  ApiErrorCode,
  Locale,
  OrderRecord,
  PeriodFilter,
  ReviewScanProgress,
  ReviewScanResult,
  RuntimeEvent,
  SessionHealthInfo,
  ShopStat,
  SpendingStats,
  ThemeMode,
} from '../shared/types';
import {
  DebugModal,
  SharePreviewModal,
  ShopOrdersModal,
  TutorialModal,
  type ShopOrderRow,
} from './components/Modals';
import { OrdersTab } from './components/OrdersTab';
import { OverviewTab } from './components/OverviewTab';
import { PriceWatchTab } from './components/PriceWatchTab';
import { ReviewsTab } from './components/ReviewsTab';
import { SettingsTab } from './components/SettingsTab';
import { generateShareCardBlob } from './share-card';

type ActiveTab = 'overview' | 'orders' | 'priceWatch' | 'reviews' | 'settings';

const SYNC_CHANNEL = 'shopee_statics_sync';

function formatRemainingShort(
  expiresAtMs: number | null,
  locale: Locale,
  sessionOnly = false
): string {
  if (sessionOnly) return locale === 'en' ? 'Browser' : 'Phiên';
  if (!expiresAtMs) return t(locale, 'sessionNotPresent');
  const diffMs = expiresAtMs - Date.now();
  if (diffMs <= 0) return locale === 'en' ? 'Expired' : 'Hết hạn';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return locale === 'en' ? `${hrs}h` : `${hrs}g`;
  const days = Math.floor(hrs / 24);
  return locale === 'en' ? `${days}d` : `${days}n`;
}

export function App({ surface }: { surface: 'popup' | 'sidepanel' }) {
  const [locale, setLocaleState] = useState<Locale>(detectDefaultLocale);
  const [theme, setThemeState] = useState<ThemeMode>('light');
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);

  // Connection & Session lifetime
  const [connChecking, setConnChecking] = useState(true);
  const [connected, setConnected] = useState(false);
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [userNickname, setUserNickname] = useState('');
  const [rechecking, setRechecking] = useState(false);
  const [sessionHealth, setSessionHealth] = useState<SessionHealthInfo | null>(null);
  const [sessionPanelOpen, setSessionPanelOpen] = useState(false);
  const [cooldownState, setCooldownState] = useState<AntiCaptchaCooldownState | null>(null);

  // Order scanning
  const [scanning, setScanning] = useState(false);
  const [remoteScanActive, setRemoteScanActive] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [scanIndeterminate, setScanIndeterminate] = useState(true);
  const [progressMessage, setProgressMessage] = useState('');
  const [scanErrorCode, setScanErrorCode] = useState<ApiErrorCode | null>(null);
  const estimatedTotalRef = useRef(0);

  // Orders & Stats
  const [cachedAllStats, setCachedAllStats] = useState<SpendingStats | null>(null);
  const [allOrders, setAllOrders] = useState<OrderRecord[]>([]);
  const [scannedAt, setScannedAt] = useState<number | null>(null);
  const [period, setPeriod] = useState<PeriodFilter>({ type: 'all' });
  const [filteredStats, setFilteredStats] = useState<SpendingStats | null>(null);

  // Budget & Settings
  const [budget, setBudget] = useState<number | null>(null);
  const [widgetEnabled, setWidgetEnabled] = useState(true);
  const [pdpAutoSelect, setPdpAutoSelect] = useState(false);
  const [gridBadgesEnabled, setGridBadgesEnabled] = useState(true);
  const [affiliateEnabled, setAffiliateEnabled] = useState(true);
  const [affiliateConsentAccepted, setAffiliateConsentAccepted] = useState(false);
  const [affiliateAutoPdpEnabled, setAffiliateAutoPdpEnabled] = useState(true);
  const [affiliateCompareEnabled, setAffiliateCompareEnabled] = useState(true);
  const [affiliateRelatedEnabled, setAffiliateRelatedEnabled] = useState(true);
  const [storageUsed, setStorageUsed] = useState(0);
  const [storageQuota, setStorageQuota] = useState(0);
  const [clearingCache, setClearingCache] = useState(false);

  // Price watch & Review scan
  const [priceDropSignal, setPriceDropSignal] = useState(0);
  const [reviewProgress, setReviewProgress] =
    useState<ReviewScanProgress | null>(null);
  const [reviewResult, setReviewResult] = useState<ReviewScanResult | null>(null);

  // Modals
  const [shareBusy, setShareBusy] = useState(false);
  const [shareBlob, setShareBlob] = useState<Blob | null>(null);
  const [shopModal, setShopModal] = useState<{
    open: boolean;
    name: string;
    shopId?: number;
    shopUsername?: string;
  }>({ open: false, name: '' });
  const [debugOpen, setDebugOpen] = useState(false);
  const [debugInfo, setDebugInfo] = useState<unknown>(null);
  const [debugRefreshing, setDebugRefreshing] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const workerReqIdRef = useRef(1);
  const syncChannelRef = useRef<BroadcastChannel | null>(null);
  const ordersLoadedRef = useRef(false);
  const localeRef = useRef<Locale>(locale);
  localeRef.current = locale;

  const canOpenSidebar =
    surface === 'popup' && typeof chrome.sidePanel?.open === 'function';

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const ensureOrdersLoaded = useCallback(async () => {
    if (ordersLoadedRef.current) return;
    ordersLoadedRef.current = true;
    try {
      const list = await getAllOrders();
      setAllOrders(list);
    } catch {
      ordersLoadedRef.current = false;
    }
  }, []);

  const reloadFromCache = useCallback(async () => {
    const cached = await loadPrecomputedStats();
    if (!cached) {
      setCachedAllStats(null);
      setScannedAt(null);
      setAllOrders([]);
      ordersLoadedRef.current = false;
      return { hadCache: false, orderCount: 0 };
    }
    setCachedAllStats(cached.stats);
    setScannedAt(cached.scannedAt);
    const list = await getAllOrders();
    ordersLoadedRef.current = true;
    setAllOrders(list);
    return { hadCache: true, orderCount: cached.stats.orderCount };
  }, []);

  // Compute period-filtered stats via Web Worker (fallback to main thread)
  useEffect(() => {
    if (period.type === 'all') {
      setFilteredStats(cachedAllStats);
      return;
    }
    if (allOrders.length === 0) {
      void ensureOrdersLoaded();
      setFilteredStats(cachedAllStats);
      return;
    }
    const localeTag = locale === 'en' ? 'en-US' : 'vi-VN';
    if (!workerRef.current && typeof Worker !== 'undefined') {
      try {
        workerRef.current = new Worker(
          new URL('./stats-worker.ts', import.meta.url),
          { type: 'module' }
        );
      } catch {
        workerRef.current = null;
      }
    }
    const worker = workerRef.current;
    if (!worker) {
      setFilteredStats(
        computeStats(filterOrdersByPeriod(allOrders, period), localeTag)
      );
      return;
    }

    const reqId = workerReqIdRef.current++;
    let cancelled = false;
    const onMessage = (
      ev: MessageEvent<{ id: number; ok: boolean; stats?: SpendingStats }>
    ) => {
      if (ev.data.id !== reqId || cancelled) return;
      if (ev.data.ok && ev.data.stats) {
        setFilteredStats(ev.data.stats);
      }
    };
    worker.addEventListener('message', onMessage);
    worker.postMessage({
      id: reqId,
      orders: allOrders,
      period,
      localeTag,
    });
    return () => {
      cancelled = true;
      worker.removeEventListener('message', onMessage);
    };
  }, [period, allOrders, cachedAllStats, locale, ensureOrdersLoaded]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const handleStartScan = useCallback(
    async (forceFull = false) => {
      setScanning(true);
      setScanErrorCode(null);
      setProgressPercent(0);
      setProgressMessage('');
      if (forceFull) {
        setCachedAllStats(null);
        setAllOrders([]);
        ordersLoadedRef.current = false;
      }
      const est = cachedAllStats?.orderCount ?? estimatedTotalRef.current;
      estimatedTotalRef.current = est;
      setScanIndeterminate(est <= 0 || forceFull);
      syncChannelRef.current?.postMessage({ type: 'scan-started' });

      const res = await sendMessage('startScan', {
        listTypes: [3],
        forceFull,
      });
      if (!res.started && res.reason !== 'already_scanning') {
        setScanning(false);
        setProgressMessage(res.reason ?? t(locale, 'scanError', ''));
        syncChannelRef.current?.postMessage({ type: 'scan-stopped' });
      }
    },
    [cachedAllStats, locale]
  );

  // Initialize state, runtime port, BroadcastChannel, and settings watchers
  useEffect(() => {
    const channel = new BroadcastChannel(SYNC_CHANNEL);
    syncChannelRef.current = channel;
    channel.onmessage = (ev: MessageEvent<{ type: string }>) => {
      if (ev.data.type === 'scan-started') setRemoteScanActive(true);
      else if (ev.data.type === 'scan-stopped') setRemoteScanActive(false);
      else if (ev.data.type === 'cache-updated') {
        setRemoteScanActive(false);
        void reloadFromCache();
      } else if (ev.data.type === 'cache-cleared') {
        setRemoteScanActive(false);
        setCachedAllStats(null);
        setAllOrders([]);
        setScannedAt(null);
        ordersLoadedRef.current = false;
      }
    };

    const unwatchList = [
      watchSetting('theme', (v) => setThemeState(v)),
      watchSetting('locale', (v) => setLocaleState(v ?? detectDefaultLocale())),
      watchSetting('monthlyBudget', (v) => setBudget(v)),
      watchSetting('periodFilter', (v) => setPeriod(v)),
      watchSetting('widgetEnabled', (v) => setWidgetEnabled(v)),
      watchSetting('pdpAutoSelectTopVariant', (v) => setPdpAutoSelect(v)),
      watchSetting('gridBadgesEnabled', (v) => setGridBadgesEnabled(v)),
      watchSetting('affiliateEnabled', (v) => setAffiliateEnabled(v)),
      watchSetting('affiliateConsentAccepted', (v) => setAffiliateConsentAccepted(v)),
      watchSetting('affiliateAutoPdpEnabled', (v) => setAffiliateAutoPdpEnabled(v)),
      watchSetting('affiliateCompareEnabled', (v) => setAffiliateCompareEnabled(v)),
      watchSetting('affiliateRelatedEnabled', (v) => setAffiliateRelatedEnabled(v)),
    ];

    const port = chrome.runtime.connect({ name: PORTS.EVENTS });
    const onPortMsg = (ev: RuntimeEvent) => {
      const curLocale = localeRef.current;
      if (ev.kind === 'connection/status') {
        setConnChecking(false);
        setConnected(ev.status.connected);
        if (ev.status.connected) {
          void sendMessage('getUserProfile', undefined)
            .then((prof) => {
              if (prof.ok) {
                setLoggedIn(true);
                setUserNickname(prof.nickname);
              } else if (prof.errorCode === 'LOGIN_REQUIRED') {
                setLoggedIn(false);
                setUserNickname('');
              } else {
                setLoggedIn(null);
              }
            })
            .catch(() => {});
          void sendMessage('getSessionHealth', undefined)
            .then((sh) => setSessionHealth(sh))
            .catch(() => {});
        } else {
          setLoggedIn(null);
          setUserNickname('');
        }
      } else if (ev.kind === 'captcha/cooldown') {
        setCooldownState(ev.state);
      } else if (ev.kind === 'scan/state') {
        if (ev.snapshot.active && ev.snapshot.progress) {
          setScanning(true);
          setProgressMessage(ev.snapshot.progress.message);
        } else if (!ev.snapshot.active && ev.snapshot.result) {
          setScanning(false);
        }
      } else if (ev.kind === 'scan/progress') {
        setScanning(true);
        const p = ev.progress;
        const baseMsg = p.messageKey
          ? t(
              curLocale,
              p.messageKey as never,
              ...(p.messageParams ?? [])
            )
          : p.message;
        setProgressMessage(
          p.cachedCount > 0
            ? t(
                curLocale,
                'scanProgressNew',
                baseMsg,
                p.newOrdersScanned,
                p.cachedCount
              )
            : t(curLocale, 'scanProgressTotal', baseMsg, p.scannedOrders)
        );
        if (estimatedTotalRef.current > 0) {
          setProgressPercent(
            Math.min(95, (p.scannedOrders / estimatedTotalRef.current) * 100)
          );
        }
        if (p.errorCode) setScanErrorCode(p.errorCode);
      } else if (ev.kind === 'scan/result') {
        setScanning(false);
        const r = ev.result;
        if (r.phase === 'done') {
          setProgressPercent(100);
          setProgressMessage(
            r.messageKey
              ? t(curLocale, r.messageKey as never, ...(r.messageParams ?? []))
              : r.message
          );
          if (r.orderCount > 0) {
            void setSetting('lastKnownOrderCount', r.orderCount);
          }
        } else if (r.phase === 'error') {
          setScanErrorCode(r.errorCode ?? null);
          setProgressMessage(r.message);
        }
        void reloadFromCache().then((res) => {
          if (res.hadCache) {
            channel.postMessage({ type: 'cache-updated' });
          } else {
            channel.postMessage({ type: 'scan-stopped' });
          }
        });
      } else if (ev.kind === 'priceDrop') {
        setPriceDropSignal((n) => n + 1);
      } else if (ev.kind === 'reviewScan/progress') {
        setReviewProgress(ev.progress);
      } else if (ev.kind === 'reviewScan/result') {
        setReviewProgress(null);
        setReviewResult(ev.result);
      }
    };
    port.onMessage.addListener(onPortMsg);

    void (async () => {
      try {
        // Hydrate local settings + cached stats immediately (<20ms) without waiting on offscreen probe
        const [settings, cached, est] = await Promise.all([
          getSettings([
            'locale',
            'theme',
            'monthlyBudget',
            'periodFilter',
            'widgetEnabled',
            'pdpAutoSelectTopVariant',
            'gridBadgesEnabled',
            'affiliateEnabled',
            'affiliateConsentAccepted',
            'affiliateAutoPdpEnabled',
            'affiliateCompareEnabled',
            'affiliateRelatedEnabled',
            'tutorialSeen',
            'lastKnownOrderCount',
          ]),
          loadPrecomputedStats(),
          estimateStorage(),
        ]);

        setLocaleState(settings.locale ?? detectDefaultLocale());
        setThemeState(settings.theme);
        setBudget(settings.monthlyBudget);
        setPeriod(settings.periodFilter);
        setWidgetEnabled(settings.widgetEnabled);
        setPdpAutoSelect(settings.pdpAutoSelectTopVariant);
        setGridBadgesEnabled(settings.gridBadgesEnabled);
        setAffiliateEnabled(settings.affiliateEnabled);
        setAffiliateConsentAccepted(settings.affiliateConsentAccepted);
        setAffiliateAutoPdpEnabled(settings.affiliateAutoPdpEnabled);
        setAffiliateCompareEnabled(settings.affiliateCompareEnabled);
        setAffiliateRelatedEnabled(settings.affiliateRelatedEnabled);
        setStorageUsed(est.used);
        setStorageQuota(est.quota);

        if (cached) {
          setCachedAllStats(cached.stats);
          setScannedAt(cached.scannedAt);
          estimatedTotalRef.current = cached.stats.orderCount;
        } else {
          estimatedTotalRef.current = settings.lastKnownOrderCount;
          if (!settings.tutorialSeen) {
            setTutorialOpen(true);
          }
        }
        setLoading(false);

        const [conn, profile, sess, cdState] = await Promise.all([
          sendMessage('checkStatus', undefined).catch(() => ({
            connected: false,
          })),
          sendMessage('getUserProfile', undefined).catch(() => null),
          sendMessage('getSessionHealth', undefined).catch(() => null),
          sendMessage('getAntiCaptchaState', undefined).catch(() => null),
        ]);
        if (sess) setSessionHealth(sess);
        if (cdState) setCooldownState(cdState);

        setConnected(conn.connected);
        setConnChecking(false);
        if (conn.connected && profile) {
          if (profile.ok) {
            setLoggedIn(true);
            setUserNickname(profile.nickname);
          } else if (profile.errorCode === 'LOGIN_REQUIRED') {
            setLoggedIn(false);
          } else {
            setLoggedIn(null);
          }
        }

        if (cached && profile?.ok && cached.accountId !== profile.userId) {
          await clearOrdersAndCache();
          setCachedAllStats(null);
          setAllOrders([]);
          setScannedAt(null);
          ordersLoadedRef.current = false;
        }
      } catch (err) {
        setInitError(err instanceof Error ? err.message : String(err));
      } finally {
        setConnChecking(false);
        setLoading(false);
      }
    })();

    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
    });
    return () => {
      port.disconnect();
      channel.close();
      unwatchList.forEach((fn) => fn());
    };
  }, [reloadFromCache]);

  // Escape key closes topmost modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (debugOpen) setDebugOpen(false);
      else if (shareBlob) setShareBlob(null);
      else if (shopModal.open) setShopModal({ open: false, name: '' });
      else if (tutorialOpen) {
        setTutorialOpen(false);
        void setSetting('tutorialSeen', true);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [debugOpen, shareBlob, shopModal.open, tutorialOpen]);

  const handleRecheckLogin = async () => {
    if (rechecking) return;
    setRechecking(true);
    try {
      const status = await sendMessage('recheckStatus', undefined);
      setConnected(status.connected);
      if (status.connected) {
        const [prof, sess] = await Promise.all([
          sendMessage('getUserProfile', undefined).catch(() => null),
          sendMessage('getSessionHealth', undefined).catch(() => null),
        ]);
        if (sess) setSessionHealth(sess);
        if (prof?.ok) {
          setLoggedIn(true);
          setUserNickname(prof.nickname);
        } else if (prof?.errorCode === 'LOGIN_REQUIRED') {
          setLoggedIn(false);
        } else {
          setLoggedIn(null);
        }
      } else {
        setLoggedIn(null);
        setUserNickname('');
      }
    } finally {
      setRechecking(false);
    }
  };

  const handleOpenSidebar = async () => {
    try {
      const win = await chrome.windows.getCurrent();
      if (win.id !== undefined) {
        await chrome.sidePanel.open({ windowId: win.id });
        window.close();
      }
    } catch {
      // ignore
    }
  };

  const handleRefreshDebug = async () => {
    setDebugOpen(true);
    setDebugRefreshing(true);
    try {
      const [idb, conn, profile, samples, est, sess] = await Promise.all([
        inspectIdb(),
        sendMessage('checkStatus', undefined).catch((e) => ({ error: String(e) })),
        sendMessage('getUserProfile', undefined).catch((e) => ({ error: String(e) })),
        sendMessage('getApiSamples', undefined).catch(() => []),
        estimateStorage(),
        sendMessage('getSessionHealth', undefined).catch(() => null),
      ]);
      const manifest = chrome.runtime.getManifest();
      setDebugInfo({
        generatedAt: new Date().toISOString(),
        extension: {
          name: manifest.name,
          version: manifest.version,
          surface,
          locale,
          theme,
        },
        connection: { connected, loggedIn, userNickname },
        sessionHealth: sess,
        idb,
        storage: est,
        probes: { checkStatus: conn, getUserProfile: profile },
        apiSamples: samples,
      });
    } finally {
      setDebugRefreshing(false);
    }
  };

  const availableYears = useMemo(
    () => getAvailableYears(allOrders, cachedAllStats),
    [allOrders, cachedAllStats]
  );

  const currentMonthSpend = useMemo(
    () => getCurrentMonthSpend(filteredStats),
    [filteredStats]
  );

  const shopOrderRows = useMemo<ShopOrderRow[]>(() => {
    if (!shopModal.open) return [];
    const filtered = filterOrdersByPeriod(allOrders, period);
    const rows: ShopOrderRow[] = [];
    for (const order of filtered) {
      const matchedItems = order.items.filter((it) =>
        shopModal.shopId !== undefined
          ? it.shopId === shopModal.shopId
          : it.shopName === shopModal.name
      );
      if (matchedItems.length === 0) continue;
      const subtotalRaw = matchedItems.reduce(
        (sum, it) => sum + it.price * it.qty,
        0
      );
      rows.push({
        orderId: order.orderId,
        createTime: order.createTime,
        status: order.status,
        subtotalVnd: rawToVnd(subtotalRaw),
        items: matchedItems,
      });
    }
    return rows.sort((a, b) => b.createTime - a.createTime);
  }, [shopModal, allOrders, period]);

  const statusTone = connChecking
    ? 'processing'
    : connected
    ? loggedIn === false
      ? 'warning'
      : 'success'
    : 'danger';

  const statusLabel = connChecking
    ? t(locale, 'statusChecking')
    : connected
    ? loggedIn === false
      ? t(locale, 'statusNotLoggedIn')
      : t(locale, 'statusConnected')
    : t(locale, 'statusDisconnected');

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-top">
          <div className="brand">
            <img
              src="icon/32.png"
              alt={t(locale, 'appName')}
              className="brand-icon"
            />
            <div className="brand-meta">
              <span className="brand-name">{t(locale, 'appName')}</span>
              <a
                href="https://theloi.io.vn/"
                target="_blank"
                rel="noopener noreferrer"
                className="brand-sub-link"
              >
                {t(locale, 'brandTagline')} ↗
              </a>
            </div>
          </div>

          <div className="header-actions">
            <div className="locale-switcher" role="radiogroup">
              <button
                type="button"
                className={`locale-btn ${locale === 'vi' ? 'active' : ''}`}
                onClick={() => {
                  setLocaleState('vi');
                  void setSetting('locale', 'vi');
                }}
              >
                VI
              </button>
              <button
                type="button"
                className={`locale-btn ${locale === 'en' ? 'active' : ''}`}
                onClick={() => {
                  setLocaleState('en');
                  void setSetting('locale', 'en');
                }}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              className="icon-btn"
              title={t(locale, 'darkModeToggle')}
              aria-label={t(locale, 'darkModeToggle')}
              onClick={() => {
                const next = theme === 'dark' ? 'light' : 'dark';
                setThemeState(next);
                void setSetting('theme', next);
              }}
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            </button>

            {canOpenSidebar && (
              <button
                type="button"
                className="icon-btn"
                title={t(locale, 'openSidebar')}
                aria-label={t(locale, 'openSidebar')}
                onClick={handleOpenSidebar}
              >
                <PanelRight size={14} />
              </button>
            )}

            <button
              type="button"
              className="icon-btn"
              title={t(locale, 'debugButton')}
              aria-label={t(locale, 'debugButton')}
              onClick={handleRefreshDebug}
            >
              <Bug size={14} />
            </button>
          </div>
        </div>

        <div className="status-bar">
          <span className={`status-pill tone-${statusTone}`}>
            {connChecking ? (
              <Loader2 size={12} className="spin" />
            ) : connected && loggedIn !== false ? (
              <CheckCircle2 size={12} />
            ) : (
              <XCircle size={12} />
            )}
            {statusLabel}
          </span>

          <div className="status-right">
            {sessionHealth && sessionHealth.hasLoginCookie && (
              <button
                type="button"
                className={`session-chip ${
                  sessionHealth.status === 'expiring_soon'
                    ? 'tone-warning'
                    : 'tone-success'
                }`}
                title={t(locale, 'sessionExpiryBtnTitle')}
                onClick={() => setSessionPanelOpen((v) => !v)}
              >
                <Clock3 size={11} />
                <span>
                  {t(
                    locale,
                    'sessionExpiryChip',
                    formatRemainingShort(sessionHealth.sessionExpiresAtMs, locale),
                    formatRemainingShort(sessionHealth.loginExpiresAtMs, locale)
                  )}
                </span>
              </button>
            )}

            {userNickname && (
              <span className="user-chip">
                <UserRound size={12} />
                {userNickname}
              </span>
            )}
          </div>
        </div>

        {sessionPanelOpen && sessionHealth && (
          <div className="session-panel">
            <div className="session-panel-head">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <ShieldCheck size={13} style={{ color: 'var(--tone-info-fg)' }} />
                {t(locale, 'sessionPanelTitle')}
              </span>
              <span
                className={`badge ${
                  sessionHealth.status === 'active'
                    ? 'tone-success'
                    : sessionHealth.status === 'expiring_soon'
                    ? 'tone-warning'
                    : 'tone-danger'
                }`}
              >
                {sessionHealth.status === 'active'
                  ? t(locale, 'sessionStatusActive')
                  : sessionHealth.status === 'expiring_soon'
                  ? t(locale, 'sessionStatusExpiring')
                  : t(locale, 'sessionStatusMissing')}
              </span>
            </div>
            <div className="session-row">
              <span>{t(locale, 'sessionLoginCookie')}</span>
              <strong>
                {sessionHealth.loginExpiresAtMs
                  ? `${formatRemainingShort(sessionHealth.loginExpiresAtMs, locale)} · ${formatDateTime(
                      sessionHealth.loginExpiresAtMs,
                      locale
                    )}`
                  : t(locale, 'sessionNotPresent')}
              </strong>
            </div>
            <div className="session-row">
              <span>{t(locale, 'sessionRotateCookie')}</span>
              <strong>
                {sessionHealth.sessionExpiresAtMs
                  ? `${formatRemainingShort(sessionHealth.sessionExpiresAtMs, locale)} · ${formatDateTime(
                      sessionHealth.sessionExpiresAtMs,
                      locale
                    )}`
                  : t(locale, 'sessionNotPresent')}
              </strong>
            </div>
            <div className="session-row">
              <span>{t(locale, 'sessionAntiBotCookie')}</span>
              <strong>
                {sessionHealth.antiBotExpiresAtMs
                  ? `${formatRemainingShort(sessionHealth.antiBotExpiresAtMs, locale)} · ${formatDateTime(
                      sessionHealth.antiBotExpiresAtMs,
                      locale
                    )}`
                  : t(locale, 'sessionNotPresent')}
              </strong>
            </div>
            <div className="session-row">
              <span>{t(locale, 'sessionCsrfCookie')}</span>
              <strong>
                {!sessionHealth.cookies.some((c) => c.role === 'csrf')
                  ? t(locale, 'sessionNotPresent')
                  : sessionHealth.csrfSessionOnly
                  ? t(locale, 'sessionBrowserSession')
                  : t(locale, 'sessionStatusActive')}
              </strong>
            </div>
            <div className="session-note">{t(locale, 'sessionPrivacyHint')}</div>
          </div>
        )}

        {cooldownState?.active && (
          <div
            className="banner tone-warning"
            style={{
              margin: '0 12px 8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flex: 1 }}>
              <AlertTriangle size={14} style={{ flexShrink: 0 }} />
              {t(
                locale,
                'captchaCooldownBanner',
                Math.max(1, Math.ceil(cooldownState.remainingMs / 60_000))
              )}
            </span>
            <div style={{ display: 'inline-flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ fontSize: 11, padding: '3px 8px' }}
                onClick={() => void sendMessage('focusShopeeTab', undefined)}
              >
                {t(locale, 'captchaOpenShopeeBtn')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ fontSize: 11, padding: '3px 8px' }}
                onClick={() =>
                  void sendMessage('clearAntiCaptchaCooldown', undefined).then((st) =>
                    setCooldownState(st)
                  )
                }
              >
                {t(locale, 'captchaClearBtn')}
              </button>
            </div>
          </div>
        )}

        <nav className="nav-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'overview'}
            className={`nav-tab ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            <LayoutDashboard size={14} />
            <span>{t(locale, 'tabOverview')}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'orders'}
            className={`nav-tab ${activeTab === 'orders' ? 'active' : ''}`}
            onClick={() => setActiveTab('orders')}
          >
            <ReceiptText size={14} />
            <span>{t(locale, 'tabOrders')}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'priceWatch'}
            className={`nav-tab ${activeTab === 'priceWatch' ? 'active' : ''}`}
            onClick={() => setActiveTab('priceWatch')}
          >
            <TrendingDown size={14} />
            <span>{t(locale, 'tabPriceWatch')}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'reviews'}
            className={`nav-tab ${activeTab === 'reviews' ? 'active' : ''}`}
            onClick={() => setActiveTab('reviews')}
          >
            <MessageSquareText size={14} />
            <span>{t(locale, 'tabReviews')}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'settings'}
            className={`nav-tab ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <Settings size={14} />
            <span>{t(locale, 'tabSettings')}</span>
          </button>
        </nav>
      </header>

      <main className="main-content">
        {activeTab === 'overview' && (
          <OverviewTab
            locale={locale}
            theme={theme}
            loading={loading}
            initError={initError}
            connected={connected}
            loggedIn={loggedIn}
            rechecking={rechecking}
            scanning={scanning}
            remoteScanActive={remoteScanActive}
            progressPercent={progressPercent}
            scanIndeterminate={scanIndeterminate}
            progressMessage={progressMessage}
            scanErrorCode={scanErrorCode}
            stats={filteredStats}
            scannedAt={scannedAt}
            period={period}
            availableYears={availableYears}
            currentMonthSpend={currentMonthSpend}
            budget={budget}
            shareBusy={shareBusy}
            onStartScan={handleStartScan}
            onStopScan={() => void sendMessage('abortScan', undefined)}
            onRecheckLogin={handleRecheckLogin}
            onFocusShopee={() => {
              void sendMessage('focusShopeeTab', undefined).then((opened) => {
                if (opened && surface === 'popup') window.close();
              });
            }}
            onChangePeriod={(p) => {
              setPeriod(p);
              void setSetting('periodFilter', p);
            }}
            onSetBudget={(val) => {
              setBudget(val);
              void setSetting('monthlyBudget', val);
            }}
            onShareCard={async () => {
              if (!filteredStats || shareBusy) return;
              setShareBusy(true);
              try {
                const blob = await generateShareCardBlob(
                  filteredStats,
                  locale,
                  theme
                );
                if (blob) setShareBlob(blob);
              } finally {
                setShareBusy(false);
              }
            }}
            onShopClick={(shop) => {
              void ensureOrdersLoaded();
              setShopModal({
                open: true,
                name: shop.name,
                shopId: shop.shopId,
                shopUsername: shop.shopUsername,
              });
            }}
            onExportJSON={async () => {
              if (!filteredStats) return;
              await ensureOrdersLoaded();
              const latest = await getAllOrders();
              exportStatsJSON(filteredStats, latest);
            }}
            onExportOrdersCSV={async () => {
              await ensureOrdersLoaded();
              const latest = await getAllOrders();
              exportOrdersCSV(latest, locale);
            }}
            onExportItemsCSV={async () => {
              await ensureOrdersLoaded();
              const latest = await getAllOrders();
              exportItemsCSV(latest, locale);
            }}
            onClearAndReload={async () => {
              await clearOrdersAndCache();
              location.reload();
            }}
          />
        )}

        {activeTab === 'orders' && (
          <OrdersTab
            orders={allOrders}
            locale={locale}
            onEnsureOrders={ensureOrdersLoaded}
          />
        )}

        {activeTab === 'priceWatch' && (
          <PriceWatchTab
            locale={locale}
            theme={theme}
            refreshSignal={priceDropSignal}
          />
        )}

        {activeTab === 'reviews' && (
          <ReviewsTab
            locale={locale}
            reviewProgress={reviewProgress}
            reviewResult={reviewResult}
            onClearResult={() => setReviewResult(null)}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            locale={locale}
            theme={theme}
            widgetEnabled={widgetEnabled}
            pdpAutoSelectTopVariant={pdpAutoSelect}
            gridBadgesEnabled={gridBadgesEnabled}
            affiliateEnabled={affiliateEnabled}
            affiliateConsentAccepted={affiliateConsentAccepted}
            affiliateAutoPdpEnabled={affiliateAutoPdpEnabled}
            affiliateCompareEnabled={affiliateCompareEnabled}
            affiliateRelatedEnabled={affiliateRelatedEnabled}
            storageUsed={storageUsed}
            storageQuota={storageQuota}
            clearingCache={clearingCache}
            onSetLocale={(next) => {
              setLocaleState(next);
              void setSetting('locale', next);
            }}
            onToggleTheme={() => {
              const next = theme === 'dark' ? 'light' : 'dark';
              setThemeState(next);
              void setSetting('theme', next);
            }}
            onToggleWidget={() => {
              const next = !widgetEnabled;
              setWidgetEnabled(next);
              void setSetting('widgetEnabled', next);
            }}
            onTogglePdpAutoSelect={() => {
              const next = !pdpAutoSelect;
              setPdpAutoSelect(next);
              void setSetting('pdpAutoSelectTopVariant', next);
            }}
            onToggleGridBadges={() => {
              const next = !gridBadgesEnabled;
              setGridBadgesEnabled(next);
              void setSetting('gridBadgesEnabled', next);
            }}
            onToggleAffiliateEnabled={() => {
              const next = !affiliateEnabled;
              setAffiliateEnabled(next);
              void setSetting('affiliateEnabled', next);
            }}
            onToggleAffiliateConsent={() => {
              const next = !affiliateConsentAccepted;
              setAffiliateConsentAccepted(next);
              void setSetting('affiliateConsentAccepted', next);
            }}
            onToggleAffiliateAutoPdp={() => {
              const next = !affiliateAutoPdpEnabled;
              setAffiliateAutoPdpEnabled(next);
              void setSetting('affiliateAutoPdpEnabled', next);
            }}
            onToggleAffiliateCompare={() => {
              const next = !affiliateCompareEnabled;
              setAffiliateCompareEnabled(next);
              void setSetting('affiliateCompareEnabled', next);
            }}
            onToggleAffiliateRelated={() => {
              const next = !affiliateRelatedEnabled;
              setAffiliateRelatedEnabled(next);
              void setSetting('affiliateRelatedEnabled', next);
            }}
            onClearCache={async () => {
              setClearingCache(true);
              try {
                await clearOrdersAndCache();
                setCachedAllStats(null);
                setAllOrders([]);
                setScannedAt(null);
                ordersLoadedRef.current = false;
                syncChannelRef.current?.postMessage({ type: 'cache-cleared' });
                const est = await estimateStorage();
                setStorageUsed(est.used);
                setStorageQuota(est.quota);
              } finally {
                setClearingCache(false);
              }
            }}
            onOpenDebug={handleRefreshDebug}
            onOpenTutorial={() => setTutorialOpen(true)}
          />
        )}
      </main>

      <ShopOrdersModal
        open={shopModal.open}
        shopName={shopModal.name}
        shopId={shopModal.shopId}
        shopUsername={shopModal.shopUsername}
        rows={shopOrderRows}
        locale={locale}
        onClose={() => setShopModal({ open: false, name: '' })}
      />

      <SharePreviewModal
        blob={shareBlob}
        locale={locale}
        onClose={() => setShareBlob(null)}
      />

      <DebugModal
        open={debugOpen}
        info={debugInfo}
        refreshing={debugRefreshing}
        locale={locale}
        onRefresh={handleRefreshDebug}
        onClose={() => setDebugOpen(false)}
      />

      <TutorialModal
        open={tutorialOpen}
        locale={locale}
        canOpenSidebar={canOpenSidebar}
        onOpenSidebar={handleOpenSidebar}
        onClose={() => {
          setTutorialOpen(false);
          void setSetting('tutorialSeen', true);
        }}
      />

    </div>
  );
}
