import { ACCOUNT_STORAGE_KEYS } from '../shared/constants';

(() => {
  const scriptEl = document.currentScript as HTMLScriptElement | null;
  if (!scriptEl) return;
  const nonce = scriptEl.dataset.bridgeNonce;
  if (!nonce) return;
  delete scriptEl.dataset.bridgeNonce;

  const allowedKeys = new Set<string>(ACCOUNT_STORAGE_KEYS);
  let cachedCsrf: string | null = null;
  let csrfUseCount = 0;

  function getCsrfToken(): string {
    if (cachedCsrf === null || csrfUseCount >= 50) {
      cachedCsrf =
        document.cookie.match(/(?:^|;\s*)csrftoken=([^;]*)/)?.[1] ?? '';
      csrfUseCount = 0;
    }
    csrfUseCount++;
    return cachedCsrf;
  }

  function resetCsrf(): void {
    cachedCsrf = null;
    csrfUseCount = 0;
  }

  function lookupPassiveCache(fullUrl: string): unknown | undefined {
    try {
      const sym = Symbol.for('__shopee_statics_net_cache_v1');
      const store = (
        window as unknown as Record<
          symbol,
          Map<string, { ts: number; data: unknown }> | undefined
        >
      )[sym];
      if (!store) return undefined;

      const u = new URL(fullUrl);
      const sid = u.searchParams.get('shop_id') ?? u.searchParams.get('shopid');
      const iid = u.searchParams.get('item_id') ?? u.searchParams.get('itemid');
      const now = Date.now();

      const fresh = (key: string, ttlMs: number) => {
        const hit = store.get(key);
        return hit && now - hit.ts < ttlMs ? hit.data : undefined;
      };

      if (u.pathname === '/api/v4/pdp/get_pc' && sid && iid) {
        return (
          fresh(`pdp:${sid}_${iid}`, 600_000) ??
          fresh(`pdp_rw:${sid}_${iid}`, 600_000) ??
          fresh(`item_get:${sid}_${iid}`, 600_000)
        );
      }
      if (u.pathname === '/api/v4/shop/get_shop_base') {
        const uname = u.searchParams.get('username')?.toLowerCase();
        if (sid) {
          const byId = fresh(`shop:${sid}`, 600_000);
          if (byId !== undefined) return byId;
        }
        if (uname) {
          return fresh(`shop_user:${uname}`, 600_000);
        }
      }
      if (u.pathname === '/api/v2/item/get_ratings' && sid && iid) {
        const limit = u.searchParams.get('limit') ?? '20';
        const offset = u.searchParams.get('offset') ?? '0';
        const filter = u.searchParams.get('filter') ?? '0';
        const type = u.searchParams.get('type') ?? '0';
        return fresh(
          `ratings:${sid}_${iid}:${limit}:${offset}:${filter}:${type}`,
          900_000
        );
      }
      if (u.pathname === '/api/v4/search/search_items') {
        const kw = (u.searchParams.get('keyword') ?? '').trim().toLowerCase();
        const newest = u.searchParams.get('newest') ?? '0';
        if (kw) {
          return fresh(`search:${kw}:${newest}`, 300_000);
        }
      }
    } catch {
      // Ignore URL parsing issues
    }
    return undefined;
  }

  function isCaptchaLikePayload(payload: unknown): boolean {
    if (!payload || typeof payload !== 'object') return false;
    const obj = payload as {
      verify_url?: unknown;
      action_type?: unknown;
      captcha?: unknown;
      error?: unknown;
      error_msg?: unknown;
    };
    if (typeof obj.verify_url === 'string' && obj.verify_url.length > 0) {
      return true;
    }
    if (obj.captcha && typeof obj.captcha === 'object') {
      return true;
    }
    if (obj.action_type === 2 && obj.error && obj.error !== 0) {
      return true;
    }
    if (
      obj.error &&
      obj.error !== 0 &&
      typeof obj.error_msg === 'string' &&
      /captcha|verify|robot|abnormal|suspicious/i.test(obj.error_msg)
    ) {
      return true;
    }
    return false;
  }

  const inflight = new Map<string, AbortController>();

  scriptEl.addEventListener('shopee-api-abort', (ev: Event) => {
    if (!(ev instanceof CustomEvent) || ev.detail?.nonce !== nonce) return;
    for (const ctrl of inflight.values()) {
      ctrl.abort();
    }
    inflight.clear();
  });

  scriptEl.addEventListener('shopee-api-abort-request', (ev: Event) => {
    if (!(ev instanceof CustomEvent) || ev.detail?.nonce !== nonce) return;
    const id = ev.detail?.id as string | undefined;
    if (!id) return;
    const ctrl = inflight.get(id);
    if (ctrl) {
      ctrl.abort();
      inflight.delete(id);
    }
  });

  scriptEl.addEventListener('shopee-localstorage-request', (ev: Event) => {
    if (!(ev instanceof CustomEvent) || ev.detail?.nonce !== nonce) return;
    const { id, keys } = ev.detail as { id: string; keys: string[] };
    const values: Record<string, string | null> = {};
    for (const key of keys) {
      if (!allowedKeys.has(key)) {
        values[key] = null;
        continue;
      }
      try {
        values[key] = window.localStorage.getItem(key);
      } catch {
        values[key] = null;
      }
    }
    scriptEl.dispatchEvent(
      new CustomEvent('shopee-localstorage-response', {
        detail: { id, values },
      })
    );
  });

  scriptEl.addEventListener('shopee-localstorage-clear', (ev: Event) => {
    if (!(ev instanceof CustomEvent) || ev.detail?.nonce !== nonce) return;
    const { id, keys } = ev.detail as { id: string; keys: string[] };
    for (const key of keys) {
      if (!allowedKeys.has(key)) continue;
      try {
        window.localStorage.removeItem(key);
      } catch {
        // ignore
      }
    }
    scriptEl.dispatchEvent(
      new CustomEvent('shopee-localstorage-clear-response', {
        detail: { id },
      })
    );
  });

  scriptEl.addEventListener('shopee-api-request', async (ev: Event) => {
    if (!(ev instanceof CustomEvent) || ev.detail?.nonce !== nonce) return;
    const { id, url, body, method, referrer, cacheOnly } = ev.detail as {
      id: string;
      url: string;
      body?: string;
      method?: string;
      referrer?: string;
      cacheOnly?: boolean;
    };

    const respond = (payload: Record<string, unknown>) => {
      scriptEl.dispatchEvent(
        new CustomEvent('shopee-api-response', { detail: payload })
      );
    };

    const fullUrl = url.startsWith('/') ? `https://shopee.vn${url}` : url;
    if (!fullUrl.startsWith('https://shopee.vn/api/')) {
      respond({
        id,
        ok: false,
        error: 'URL not allowed',
        errorCode: 'UNKNOWN',
      });
      return;
    }

    // Serve passively captured Shopee native API response if fresh
    if (!method || method.toUpperCase() === 'GET') {
      const hitData = lookupPassiveCache(fullUrl);
      if (hitData !== undefined) {
        respond({ id, ok: true, status: 200, fromCache: true, data: hitData });
        return;
      }
      if (cacheOnly) {
        respond({
          id,
          ok: false,
          error: 'Cache miss (passive mode)',
          errorCode: 'NOT_FOUND',
        });
        return;
      }
    }

    const controller = new AbortController();
    inflight.set(id, controller);

    try {
      const csrf = getCsrfToken();
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'X-API-SOURCE': 'pc',
        'X-Shopee-Language': 'vi',
      };
      if (body) {
        headers['Content-Type'] = 'application/json';
      }
      if (csrf) headers['X-CSRFToken'] = csrf;

      const init: RequestInit = {
        method: method ?? 'GET',
        headers,
        credentials: 'include',
        signal: controller.signal,
      };
      if (
        typeof referrer === 'string' &&
        referrer.startsWith('https://shopee.vn/')
      ) {
        init.referrer = referrer;
        init.referrerPolicy = 'strict-origin-when-cross-origin';
      }
      if (body) init.body = body;

      const res = await window.fetch(fullUrl, init);
      if (res.status === 401) {
        resetCsrf();
        await res.body?.cancel().catch(() => {});
        respond({
          id,
          ok: false,
          status: res.status,
          error: 'HTTP 401: Session expired',
          errorCode: 'AUTH',
        });
        return;
      }
      if (res.status === 403) {
        const errPayload = (await res.json().catch(() => null)) as {
          error?: number;
        } | null;
        if (errPayload && isCaptchaLikePayload(errPayload)) {
          respond({
            id,
            ok: false,
            status: res.status,
            error: 'HTTP 403: Blocked by Shopee security check (captcha)',
            errorCode: 'FORBIDDEN',
          });
          return;
        }
        if (errPayload?.error === 90309999) {
          resetCsrf();
          respond({
            id,
            ok: false,
            status: res.status,
            error: 'HTTP 403: Login required',
            errorCode: 'LOGIN_REQUIRED',
          });
          return;
        }
        respond({
          id,
          ok: false,
          status: res.status,
          error: 'HTTP 403: Blocked by Shopee security check',
          errorCode: 'FORBIDDEN',
        });
        return;
      }
      if (res.status === 404) {
        await res.body?.cancel().catch(() => {});
        respond({
          id,
          ok: false,
          status: 404,
          error: 'HTTP 404: Endpoint not found',
          errorCode: 'NOT_FOUND',
        });
        return;
      }
      if (res.status === 429) {
        await res.body?.cancel().catch(() => {});
        respond({
          id,
          ok: false,
          status: 429,
          error: 'HTTP 429: Too many requests',
          errorCode: 'RATE_LIMIT',
        });
        return;
      }
      if (res.status >= 500) {
        await res.body?.cancel().catch(() => {});
        respond({
          id,
          ok: false,
          status: res.status,
          error: `HTTP ${res.status}: Server error`,
          errorCode: 'API_ERROR',
        });
        return;
      }

      const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
      if (contentType && !contentType.includes('json')) {
        await res.body?.cancel().catch(() => {});
        respond({
          id,
          ok: false,
          status: res.status,
          error: 'Blocked by Shopee verification challenge (non-JSON response)',
          errorCode: 'FORBIDDEN',
        });
        return;
      }

      let data: unknown;
      try {
        data = await res.json();
      } catch {
        respond({
          id,
          ok: false,
          status: res.status,
          error: 'Invalid JSON response from Shopee (possible captcha redirect)',
          errorCode: 'FORBIDDEN',
        });
        return;
      }

      if (isCaptchaLikePayload(data)) {
        respond({
          id,
          ok: false,
          status: res.status,
          error: 'Shopee verification / captcha required',
          errorCode: 'FORBIDDEN',
        });
        return;
      }

      respond({ id, ok: true, status: res.status, data });
    } catch (err) {
      if (controller.signal.aborted) return;
      respond({
        id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        errorCode: 'NETWORK',
      });
    } finally {
      inflight.delete(id);
    }
  });
})();
