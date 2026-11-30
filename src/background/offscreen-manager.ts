import {
  LOGIN_REQUIRED_ERRNO,
  OFFSCREEN_ACTIONS,
  OFFSCREEN_KEY,
  ORDER_LIST_API,
  TIMEOUTS,
} from '../shared/constants';
import type {
  ConnectionStatus,
  FetchApiRequest,
  FetchApiResponse,
  RuntimeEvent,
  SessionCookieEntry,
  SessionHealthInfo,
  ShopeeAccountInfo,
  UserProfileResponse,
} from '../shared/types';
import { getAntiCaptchaState, tripAntiCaptchaCooldown } from './anti-captcha';

const OFFSCREEN_PATH = 'offscreen.html';
const WARMUP_POLL_MS = 300;
const ACCOUNT_POLL_MS = 400;
const CACHED_ACCOUNT_KEY = 'lastShopeeAccount';
const OFFSCREEN_IDLE_CLOSE_MS = 20_000;

interface ApiSample {
  endpoint: string;
  url: string;
  capturedAt: number;
  ok: boolean;
  errorCode?: string;
  error?: string;
  dataShape: unknown;
}

const apiSamples = new Map<string, ApiSample>();
let cooldownListener: ((ev: RuntimeEvent) => void) | null = null;

export function setOffscreenCooldownEmitter(
  emit: ((ev: RuntimeEvent) => void) | null
): void {
  cooldownListener = emit;
}

function classifyEndpoint(url: string): string | null {
  if (url.includes('/api/v4/order/get_order_list')) return 'order_list';
  if (url.includes('/api/v4/pdp/get_pc')) return 'get_pc';
  if (url.includes('/api/v2/item/get_ratings')) return 'get_ratings';
  if (url.includes('/api/v4/search/search_items')) return 'search_items';
  return null;
}

function summarizeShape(val: unknown): unknown {
  if (val === null) return 'null';
  if (Array.isArray(val)) return val.length === 0 ? [] : [summarizeShape(val[0])];
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(val as Record<string, unknown>).slice(0, 20)) {
      out[k] = summarizeShape((val as Record<string, unknown>)[k]);
    }
    return out;
  }
  return typeof val;
}

export function recordApiSample(url: string, res: FetchApiResponse): void {
  const ep = classifyEndpoint(url);
  if (!ep) return;
  const existing = apiSamples.get(ep);
  if (existing && existing.ok && Date.now() - existing.capturedAt < 86_400_000) {
    return;
  }
  apiSamples.set(ep, {
    endpoint: ep,
    url,
    capturedAt: Date.now(),
    ok: res.ok,
    errorCode: res.errorCode,
    error: res.error,
    dataShape: res.ok ? summarizeShape(res.data) : undefined,
  });
}

export function getApiSamples(): ApiSample[] {
  return [...apiSamples.values()];
}

export async function hasOffscreenDocument(): Promise<boolean> {
  try {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    });
    return contexts.length > 0;
  } catch {
    return false;
  }
}

let activeOffscreenOps = 0;
let idleCloseTimer: ReturnType<typeof setTimeout> | null = null;

function cancelOffscreenIdleClose(): void {
  if (idleCloseTimer !== null) {
    clearTimeout(idleCloseTimer);
    idleCloseTimer = null;
  }
}

function scheduleOffscreenIdleClose(delayMs = OFFSCREEN_IDLE_CLOSE_MS): void {
  cancelOffscreenIdleClose();
  if (activeOffscreenOps > 0) return;
  idleCloseTimer = setTimeout(() => {
    idleCloseTimer = null;
    if (activeOffscreenOps > 0) return;
    void hasOffscreenDocument()
      .then((exists) => {
        if (exists && activeOffscreenOps === 0) {
          setupPromise = null;
          return chrome.offscreen.closeDocument();
        }
        return undefined;
      })
      .catch(() => {});
  }, delayMs);
}

export function beginOffscreenJob(): void {
  activeOffscreenOps++;
  cancelOffscreenIdleClose();
}

export function endOffscreenJob(): void {
  activeOffscreenOps = Math.max(0, activeOffscreenOps - 1);
  if (activeOffscreenOps === 0) {
    scheduleOffscreenIdleClose();
  }
}

async function sendOffscreen<T>(payload: Record<string, unknown>): Promise<T> {
  try {
    return (await chrome.runtime.sendMessage(payload)) as T;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      errorCode: 'UNKNOWN',
    } as T;
  }
}

async function waitForOffscreenReady(): Promise<void> {
  const deadline = Date.now() + TIMEOUTS.SDK_WARMUP;
  while (Date.now() < deadline) {
    const res = await sendOffscreen<{ ok?: boolean }>({
      [OFFSCREEN_KEY]: OFFSCREEN_ACTIONS.PING,
    });
    if (res?.ok) return;
    await new Promise((r) => setTimeout(r, WARMUP_POLL_MS));
  }
  throw new Error('Offscreen iframe did not become ready in time');
}

let setupPromise: Promise<void> | null = null;

export function ensureOffscreen(): Promise<void> {
  cancelOffscreenIdleClose();
  if (setupPromise) return setupPromise;
  const run = (async () => {
    try {
      await chrome.offscreen.createDocument({
        url: OFFSCREEN_PATH,
        reasons: [chrome.offscreen.Reason.IFRAME_SCRIPTING],
        justification:
          'Host hidden shopee.vn iframe for authenticated Shopee API requests.',
      });
    } catch (err) {
      if (!String(err).includes('Only a single offscreen')) {
        throw err;
      }
    }
    await waitForOffscreenReady();
  })().catch((err) => {
    if (setupPromise === run) setupPromise = null;
    throw err;
  });
  setupPromise = run;
  return run;
}

export function reloadOffscreen(): Promise<void> {
  cancelOffscreenIdleClose();
  const run = (async () => {
    if (await hasOffscreenDocument()) {
      await sendOffscreen({ [OFFSCREEN_KEY]: OFFSCREEN_ACTIONS.RELOAD });
    } else {
      await chrome.offscreen.createDocument({
        url: OFFSCREEN_PATH,
        reasons: [chrome.offscreen.Reason.IFRAME_SCRIPTING],
        justification:
          'Host hidden shopee.vn iframe for authenticated Shopee API requests.',
      });
    }
    await waitForOffscreenReady();
  })().catch((err) => {
    if (setupPromise === run) setupPromise = null;
    throw err;
  });
  setupPromise = run;
  return run;
}

async function handleApiResultCooldown<T>(
  url: string,
  res: FetchApiResponse<T>
): Promise<void> {
  if (
    !res.ok &&
    (res.errorCode === 'FORBIDDEN' || res.errorCode === 'RATE_LIMIT')
  ) {
    const state = await tripAntiCaptchaCooldown(res.errorCode, url);
    cooldownListener?.({ kind: 'captcha/cooldown', state });
  }
}

export async function fetchApiViaOffscreen<T = unknown>(
  req: FetchApiRequest
): Promise<FetchApiResponse<T>> {
  if (!req.cacheOnly) {
    const cd = await getAntiCaptchaState();
    if (cd.active) {
      return {
        ok: false,
        error: `Shopee anti-captcha cooldown (${Math.ceil(cd.remainingMs / 60_000)}m remaining)`,
        errorCode: cd.reasonCode ?? 'FORBIDDEN',
      };
    }
  }

  activeOffscreenOps++;
  cancelOffscreenIdleClose();
  try {
    await ensureOffscreen();
    const res = await sendOffscreen<FetchApiResponse<T>>({
      [OFFSCREEN_KEY]: OFFSCREEN_ACTIONS.FETCH_API,
      data: req,
    });
    if (!res || typeof res !== 'object') {
      const fallback: FetchApiResponse<T> = {
        ok: false,
        error: 'No response from offscreen',
        errorCode: 'UNKNOWN',
      };
      recordApiSample(req.url, fallback);
      return fallback;
    }
    recordApiSample(req.url, res);
    if (!req.cacheOnly) {
      await handleApiResultCooldown(req.url, res);
    }
    return res;
  } finally {
    endOffscreenJob();
  }
}

export async function abortAllOffscreen(): Promise<void> {
  if (await hasOffscreenDocument()) {
    await sendOffscreen({ [OFFSCREEN_KEY]: OFFSCREEN_ACTIONS.ABORT_ALL });
  }
}

export async function abortTabBridge(tabId?: number): Promise<void> {
  if (typeof tabId !== 'number' || tabId < 0) return;
  try {
    await chrome.tabs.sendMessage(tabId, { __bridge: 'abortAll' });
  } catch {
    // Tab may have closed or navigated away
  }
}

async function fetchApiViaTabBridge<T = unknown>(
  tabId: number,
  req: FetchApiRequest
): Promise<FetchApiResponse<T> | null> {
  try {
    const res = (await chrome.tabs.sendMessage(tabId, {
      __bridge: 'fetchAPI',
      data: req,
    })) as FetchApiResponse<T> | undefined;
    if (res && typeof res === 'object' && typeof res.ok === 'boolean') {
      return res;
    }
    return null;
  } catch {
    return null;
  }
}

async function resolveShopeeTabId(preferredTabId?: number): Promise<number | null> {
  if (typeof preferredTabId === 'number' && preferredTabId >= 0) {
    return preferredTabId;
  }
  try {
    const tabs = await chrome.tabs.query({ url: 'https://shopee.vn/*' });
    const active = tabs.find((t) => t.active && typeof t.id === 'number');
    if (active?.id !== undefined) return active.id;
    const anyTab = tabs.find((t) => typeof t.id === 'number');
    return anyTab?.id ?? null;
  } catch {
    return null;
  }
}

export async function fetchApiSmart<T = unknown>(
  req: FetchApiRequest,
  preferredTabId?: number
): Promise<FetchApiResponse<T>> {
  const tabId = await resolveShopeeTabId(preferredTabId);

  if (!req.cacheOnly) {
    const cd = await getAntiCaptchaState();
    if (cd.active) {
      // Still allow passive cache hit even during active cooldown
      if (tabId !== null) {
        const cacheHit = await fetchApiViaTabBridge<T>(tabId, {
          ...req,
          cacheOnly: true,
        });
        if (cacheHit?.ok) return cacheHit;
      }
      return {
        ok: false,
        error: `Shopee anti-captcha cooldown (${Math.ceil(cd.remainingMs / 60_000)}m remaining)`,
        errorCode: cd.reasonCode ?? 'FORBIDDEN',
      };
    }
  }

  if (tabId !== null) {
    const tabRes = await fetchApiViaTabBridge<T>(tabId, req);
    if (req.cacheOnly) {
      return (
        tabRes ?? {
          ok: false,
          error: 'Cache miss (passive mode)',
          errorCode: 'NOT_FOUND',
        }
      );
    }
    if (
      tabRes &&
      (tabRes.ok ||
        tabRes.errorCode === 'AUTH' ||
        tabRes.errorCode === 'FORBIDDEN' ||
        tabRes.errorCode === 'LOGIN_REQUIRED' ||
        tabRes.errorCode === 'RATE_LIMIT' ||
        tabRes.errorCode === 'NOT_FOUND')
    ) {
      recordApiSample(req.url, tabRes);
      await handleApiResultCooldown(req.url, tabRes);
      return tabRes;
    }
  }
  if (req.cacheOnly) {
    return {
      ok: false,
      error: 'Cache miss (passive mode)',
      errorCode: 'NOT_FOUND',
    };
  }
  return fetchApiViaOffscreen<T>(req);
}

async function saveCachedAccount(acct: ShopeeAccountInfo | null): Promise<void> {
  try {
    if (acct) {
      await chrome.storage.local.set({ [CACHED_ACCOUNT_KEY]: acct });
    } else {
      await chrome.storage.local.remove(CACHED_ACCOUNT_KEY);
    }
  } catch {
    // ignore
  }
}

async function loadCachedAccount(): Promise<ShopeeAccountInfo | null> {
  try {
    const res = await chrome.storage.local.get(CACHED_ACCOUNT_KEY);
    const val = res[CACHED_ACCOUNT_KEY] as ShopeeAccountInfo | undefined;
    if (val && typeof val.userId === 'number' && Number.isFinite(val.userId)) {
      return val;
    }
  } catch {
    // ignore
  }
  return null;
}

async function readAccountViaTabBridge(
  preferredTabId?: number
): Promise<ShopeeAccountInfo | null> {
  const tabId = await resolveShopeeTabId(preferredTabId);
  if (tabId === null) return null;
  try {
    const res = (await chrome.tabs.sendMessage(tabId, {
      __bridge: 'readAccount',
    })) as ShopeeAccountInfo | null | undefined;
    if (res && typeof res === 'object' && typeof res.userId === 'number') {
      return res;
    }
    return null;
  } catch {
    return null;
  }
}

export async function readShopeeAccount(
  allowOffscreenFallback = false,
  preferredTabId?: number
): Promise<ShopeeAccountInfo | null> {
  // 1. Live visible shopee.vn tab first (zero hidden iframe)
  const tabAcct = await readAccountViaTabBridge(preferredTabId);
  if (tabAcct) {
    await saveCachedAccount(tabAcct);
    return tabAcct;
  }

  // 2. Cookie metadata check (existence + expiry only, never touches values)
  const sess = await inspectShopeeCookies();
  if (!sess.hasLoginCookie) {
    await saveCachedAccount(null);
    return null;
  }

  // 3. Cached profile when logged in without active Shopee tab
  const cached = await loadCachedAccount();
  if (cached) {
    return cached;
  }

  // 4. Only launch offscreen when explicitly allowed (e.g., starting an actual scan)
  if (!allowOffscreenFallback && !(await hasOffscreenDocument())) {
    return null;
  }

  activeOffscreenOps++;
  cancelOffscreenIdleClose();
  try {
    await ensureOffscreen();
    const res = await sendOffscreen<ShopeeAccountInfo | null>({
      [OFFSCREEN_KEY]: OFFSCREEN_ACTIONS.READ_ACCOUNT,
    });
    if (!res || typeof res !== 'object' || typeof res.userId !== 'number') {
      return null;
    }
    await saveCachedAccount(res);
    return res;
  } finally {
    endOffscreenJob();
  }
}

export async function waitForAccount(
  timeoutMs = 4000,
  allowOffscreenFallback = true
): Promise<ShopeeAccountInfo | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const acct = await readShopeeAccount(allowOffscreenFallback);
    if (acct) return acct;
    await new Promise((r) => setTimeout(r, ACCOUNT_POLL_MS));
  }
  return null;
}

export async function clearShopeeAccount(): Promise<void> {
  await saveCachedAccount(null);
  if (await hasOffscreenDocument()) {
    await sendOffscreen({ [OFFSCREEN_KEY]: OFFSCREEN_ACTIONS.CLEAR_ACCOUNT });
  }
}

export async function probeSessionViaOrderApi(): Promise<boolean> {
  const res = await fetchApiSmart<{ error?: number }>({
    url: `${ORDER_LIST_API}?_oft=0&limit=1&list_type=3&offset=0`,
  });
  if (!res.ok || !res.data) return false;
  const err = res.data.error;
  if (err === undefined || err === 0) return true;
  return err !== LOGIN_REQUIRED_ERRNO;
}

export async function checkConnectionStatus(): Promise<ConnectionStatus> {
  const [sess, tabId] = await Promise.all([
    inspectShopeeCookies(),
    resolveShopeeTabId(),
  ]);
  return {
    connected: sess.hasLoginCookie || tabId !== null,
    url: 'https://shopee.vn/',
  };
}

export async function getUserProfile(
  allowOffscreenFallback = false,
  preferredTabId?: number
): Promise<UserProfileResponse> {
  const acct = await readShopeeAccount(allowOffscreenFallback, preferredTabId);
  if (!acct) {
    const sess = await inspectShopeeCookies();
    if (sess.hasLoginCookie && !allowOffscreenFallback) {
      return { ok: false, errorCode: 'NO_SESSION' };
    }
    return { ok: false, errorCode: 'LOGIN_REQUIRED' };
  }
  return {
    ok: true,
    userId: acct.userId,
    nickname: acct.username || `#${acct.userId}`,
    username: acct.username,
    shopId: acct.shopId,
  };
}

export async function openShopeeLoginTab(): Promise<boolean> {
  try {
    const tabs = await chrome.tabs.query({ url: 'https://shopee.vn/*' });
    if (tabs.length > 0 && tabs[0].id !== undefined) {
      await chrome.tabs.update(tabs[0].id, { active: true });
      if (tabs[0].windowId !== undefined) {
        await chrome.windows.update(tabs[0].windowId, { focused: true });
      }
      return true;
    }
    await chrome.tabs.create({
      url: 'https://shopee.vn/buyer/login',
      active: true,
    });
    return true;
  } catch {
    return false;
  }
}

const LOGIN_COOKIE_NAMES = new Set([
  'SPC_ST',
  'SPC_U',
  'SPC_T_ID',
  'SPC_R_T_ID',
  'SPC_EC',
]);
const SESSION_COOKIE_NAMES = new Set(['SPC_SI', 'SPC_SEC_SI', 'SPC_IA']);
const SECURITY_COOKIE_NAMES = new Set(['AC_CERT_D']);
const CSRF_COOKIE_NAMES = new Set(['csrftoken']);

export async function inspectShopeeCookies(): Promise<SessionHealthInfo> {
  const checkedAt = Date.now();
  try {
    const raw = await chrome.cookies.getAll({ url: 'https://shopee.vn/' });
    const cookies: SessionCookieEntry[] = [];

    let hasLoginCookie = false;
    let loginExpiresAtMs: number | null = null;
    let sessionExpiresAtMs: number | null = null;
    let antiBotExpiresAtMs: number | null = null;
    let csrfSessionOnly = false;

    for (const c of raw) {
      let role: SessionCookieEntry['role'] | null = null;
      if (LOGIN_COOKIE_NAMES.has(c.name)) role = 'login';
      else if (SESSION_COOKIE_NAMES.has(c.name)) role = 'session';
      else if (SECURITY_COOKIE_NAMES.has(c.name)) role = 'security';
      else if (CSRF_COOKIE_NAMES.has(c.name)) role = 'csrf';
      if (!role) continue;

      const expiresAtMs =
        !c.session && typeof c.expirationDate === 'number' && c.expirationDate > 0
          ? Math.round(c.expirationDate * 1000)
          : null;

      cookies.push({
        name: c.name,
        role,
        sessionOnly: Boolean(c.session),
        expiresAtMs,
        httpOnly: Boolean(c.httpOnly),
      });

      if (role === 'login') {
        hasLoginCookie = true;
        if (
          expiresAtMs !== null &&
          (loginExpiresAtMs === null || expiresAtMs < loginExpiresAtMs)
        ) {
          loginExpiresAtMs = expiresAtMs;
        }
      } else if (role === 'session') {
        if (
          expiresAtMs !== null &&
          (sessionExpiresAtMs === null || expiresAtMs < sessionExpiresAtMs)
        ) {
          sessionExpiresAtMs = expiresAtMs;
        }
      } else if (role === 'security') {
        if (
          expiresAtMs !== null &&
          (antiBotExpiresAtMs === null || expiresAtMs < antiBotExpiresAtMs)
        ) {
          antiBotExpiresAtMs = expiresAtMs;
        }
      } else if (role === 'csrf') {
        csrfSessionOnly = Boolean(c.session);
      }
    }

    let status: SessionHealthInfo['status'] = 'missing';
    if (hasLoginCookie) {
      const loginSoon =
        loginExpiresAtMs !== null && loginExpiresAtMs - checkedAt < 3 * 86_400_000;
      const sessionSoon =
        sessionExpiresAtMs !== null && sessionExpiresAtMs - checkedAt < 2 * 3_600_000;
      status = loginSoon || sessionSoon ? 'expiring_soon' : 'active';
    }

    return {
      hasLoginCookie,
      status,
      loginExpiresAtMs,
      sessionExpiresAtMs,
      antiBotExpiresAtMs,
      csrfSessionOnly,
      checkedAt,
      cookies,
    };
  } catch {
    return {
      hasLoginCookie: false,
      status: 'missing',
      loginExpiresAtMs: null,
      sessionExpiresAtMs: null,
      antiBotExpiresAtMs: null,
      csrfSessionOnly: false,
      checkedAt,
      cookies: [],
    };
  }
}
