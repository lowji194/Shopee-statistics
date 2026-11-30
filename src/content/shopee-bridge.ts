import {
  ACCOUNT_STORAGE_KEYS,
  OFFSCREEN_ACTIONS,
  OFFSCREEN_FRAME_MSG,
  OFFSCREEN_FRAME_RESP,
  TIMEOUTS,
} from '../shared/constants';
import type {
  FetchApiRequest,
  FetchApiResponse,
  ShopeeAccountInfo,
} from '../shared/types';

function parseJson(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function parseAccountInfo(
  values: Record<string, string | null>
): ShopeeAccountInfo | null {
  const miniSession = parseJson(values['mini-session']);
  const userObj = miniSession?.user as Record<string, unknown> | undefined;
  const userId = userObj?.id;
  if (typeof userId !== 'number' || !Number.isFinite(userId)) {
    return null;
  }
  const basicInfo = parseJson(values['@shopee/account-basic-info']);
  const basicUsername =
    typeof basicInfo?.username === 'string' ? basicInfo.username : '';
  const miniUsername = typeof userObj?.name === 'string' ? userObj.name : '';
  const shopObj = miniSession?.shop as Record<string, unknown> | undefined;
  const shopId =
    typeof shopObj?.id === 'number' && Number.isFinite(shopObj.id)
      ? shopObj.id
      : null;

  return {
    userId,
    username: basicUsername || miniUsername,
    shopId,
  };
}

function initBridge(): void {
  const isTop = window === window.top;
  const ancestorOrigins = window.location.ancestorOrigins;
  const isOffscreenIframe =
    !isTop &&
    ancestorOrigins &&
    ancestorOrigins.length > 0 &&
    ancestorOrigins[0].startsWith('chrome-extension://');

  if (!isTop && !isOffscreenIframe) return;

  const nonce = crypto.randomUUID();
  const scriptEl = document.createElement('script');
  scriptEl.src = chrome.runtime.getURL('shopee-main-world.js');
  scriptEl.dataset.bridgeNonce = nonce;

  const pendingApi = new Map<
    string,
    { timer: number; resolve: (res: FetchApiResponse) => void }
  >();
  const pendingStorage = new Map<
    string,
    { timer: number; resolve: (values: Record<string, string | null>) => void }
  >();
  const pendingClear = new Map<string, { timer: number; resolve: () => void }>();

  scriptEl.addEventListener('shopee-api-response', (ev: Event) => {
    if (!(ev instanceof CustomEvent) || !ev.detail) return;
    const detail = ev.detail as FetchApiResponse & { id: string };
    const entry = pendingApi.get(detail.id);
    if (!entry) return;
    window.clearTimeout(entry.timer);
    pendingApi.delete(detail.id);
    entry.resolve(
      detail.ok
        ? {
            ok: true,
            status: detail.status,
            fromCache: Boolean((detail as { fromCache?: boolean }).fromCache),
            data: detail.data,
          }
        : {
            ok: false,
            status: detail.status,
            error: detail.error,
            errorCode: detail.errorCode ?? 'UNKNOWN',
          }
    );
  });

  scriptEl.addEventListener('shopee-localstorage-response', (ev: Event) => {
    if (!(ev instanceof CustomEvent) || !ev.detail) return;
    const { id, values } = ev.detail as {
      id: string;
      values: Record<string, string | null>;
    };
    const entry = pendingStorage.get(id);
    if (!entry) return;
    window.clearTimeout(entry.timer);
    pendingStorage.delete(id);
    entry.resolve(values);
  });

  scriptEl.addEventListener(
    'shopee-localstorage-clear-response',
    (ev: Event) => {
      if (!(ev instanceof CustomEvent) || !ev.detail) return;
      const { id } = ev.detail as { id: string };
      const entry = pendingClear.get(id);
      if (!entry) return;
      window.clearTimeout(entry.timer);
      pendingClear.delete(id);
      entry.resolve();
    }
  );

  let scriptLoaded = false;
  const loadPromise = new Promise<void>((resolve, reject) => {
    scriptEl.addEventListener(
      'load',
      () => {
        scriptLoaded = true;
        resolve();
      },
      { once: true }
    );
    scriptEl.addEventListener(
      'error',
      () => reject(new Error('Failed to inject shopee-main-world.js')),
      { once: true }
    );
  });

  (document.head ?? document.documentElement).appendChild(scriptEl);

  async function ensureLoaded(): Promise<boolean> {
    if (scriptLoaded) return true;
    try {
      await loadPromise;
      return true;
    } catch {
      return false;
    }
  }

  async function callApi(req: FetchApiRequest): Promise<FetchApiResponse> {
    const ready = await ensureLoaded();
    if (!ready) {
      return {
        ok: false,
        error: 'Main world bridge unavailable',
        errorCode: 'NO_SESSION',
      };
    }
    if (pendingApi.size >= 100) {
      return {
        ok: false,
        error: 'Too many pending requests',
        errorCode: 'TIMEOUT',
      };
    }
    return new Promise<FetchApiResponse>((resolve) => {
      const id = crypto.randomUUID();
      const timer = window.setTimeout(() => {
        if (!pendingApi.delete(id)) return;
        scriptEl.dispatchEvent(
          new CustomEvent('shopee-api-abort-request', { detail: { id, nonce } })
        );
        resolve({
          ok: false,
          error: 'Request timed out',
          errorCode: 'TIMEOUT',
        });
      }, TIMEOUTS.FETCH);

      pendingApi.set(id, { timer, resolve });
      scriptEl.dispatchEvent(
        new CustomEvent('shopee-api-request', {
          detail: { id, nonce, ...req },
        })
      );
    });
  }

  async function readLocalStorage(
    keys: readonly string[]
  ): Promise<Record<string, string | null>> {
    const ready = await ensureLoaded();
    if (!ready) return {};
    return new Promise((resolve) => {
      const id = crypto.randomUUID();
      const timer = window.setTimeout(() => {
        if (pendingStorage.delete(id)) resolve({});
      }, 2000);
      pendingStorage.set(id, { timer, resolve });
      scriptEl.dispatchEvent(
        new CustomEvent('shopee-localstorage-request', {
          detail: { id, nonce, keys: [...keys] },
        })
      );
    });
  }

  async function clearLocalStorage(keys: readonly string[]): Promise<void> {
    const ready = await ensureLoaded();
    if (!ready) return;
    return new Promise((resolve) => {
      const id = crypto.randomUUID();
      const timer = window.setTimeout(() => {
        if (pendingClear.delete(id)) resolve();
      }, 2000);
      pendingClear.set(id, { timer, resolve });
      scriptEl.dispatchEvent(
        new CustomEvent('shopee-localstorage-clear', {
          detail: { id, nonce, keys: [...keys] },
        })
      );
    });
  }

  function abortAll(): void {
    scriptEl.dispatchEvent(
      new CustomEvent('shopee-api-abort', { detail: { nonce } })
    );
    for (const entry of pendingApi.values()) {
      window.clearTimeout(entry.timer);
      entry.resolve({
        ok: false,
        error: 'Aborted',
        errorCode: 'UNKNOWN',
      });
    }
    pendingApi.clear();
  }

  if (isOffscreenIframe) {
    window.addEventListener('message', async (ev: MessageEvent) => {
      if (ev.source !== window.parent) return;
      const msg = ev.data as
        | {
            [OFFSCREEN_FRAME_MSG]?: boolean;
            action?: string;
            id?: string;
            data?: FetchApiRequest;
          }
        | undefined;
      if (!msg || msg[OFFSCREEN_FRAME_MSG] !== true || typeof msg.id !== 'string') {
        return;
      }

      const reply = (payload: Record<string, unknown>) => {
        window.parent.postMessage(
          { [OFFSCREEN_FRAME_RESP]: true, id: msg.id, ...payload },
          ev.origin
        );
      };

      switch (msg.action) {
        case OFFSCREEN_ACTIONS.PING: {
          await ensureLoaded();
          reply({ ok: true, data: { url: window.location.href } });
          break;
        }
        case OFFSCREEN_ACTIONS.READ_ACCOUNT: {
          const vals = await readLocalStorage(ACCOUNT_STORAGE_KEYS);
          reply({ ok: true, account: parseAccountInfo(vals) });
          break;
        }
        case OFFSCREEN_ACTIONS.CLEAR_ACCOUNT: {
          await clearLocalStorage(ACCOUNT_STORAGE_KEYS);
          reply({ ok: true });
          break;
        }
        case OFFSCREEN_ACTIONS.ABORT_ALL: {
          abortAll();
          reply({ ok: true });
          break;
        }
        case OFFSCREEN_ACTIONS.FETCH_API: {
          if (!msg.data) {
            reply({ ok: false, error: 'Missing request', errorCode: 'UNKNOWN' });
            return;
          }
          const result = await callApi(msg.data);
          reply(result as unknown as Record<string, unknown>);
          break;
        }
      }
    });
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false;
    const env = message as { __bridge?: string; data?: unknown };
    if (env.__bridge === 'fetchAPI' && env.data) {
      void callApi(env.data as FetchApiRequest).then(sendResponse);
      return true;
    }
    if (env.__bridge === 'readAccount') {
      void readLocalStorage(ACCOUNT_STORAGE_KEYS)
        .then((vals) => sendResponse(parseAccountInfo(vals)))
        .catch(() => sendResponse(null));
      return true;
    }
    if (env.__bridge === 'abortAll') {
      abortAll();
      sendResponse({ ok: true });
      return false;
    }
    return false;
  });
}

initBridge();
