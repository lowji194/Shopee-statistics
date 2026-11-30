import {
  OFFSCREEN_ACTIONS,
  OFFSCREEN_FRAME_MSG,
  OFFSCREEN_FRAME_RESP,
  OFFSCREEN_KEY,
  TIMEOUTS,
} from '../shared/constants';
import type { FetchApiRequest, FetchApiResponse, ShopeeAccountInfo } from '../shared/types';

const SHOPEE_ORIGIN = 'https://shopee.vn';
const SHOPEE_URL = 'https://shopee.vn/';

const frame = document.getElementById('shopee-frame') as HTMLIFrameElement;

type PendingKind = 'fetch' | 'ping' | 'account' | 'clearAccount';

interface PendingCall {
  kind: PendingKind;
  timer: number;
  resolve: (value: unknown) => void;
}

const pending = new Map<string, PendingCall>();

function fallbackTimeout(kind: PendingKind): unknown {
  if (kind === 'fetch') {
    return {
      ok: false,
      error: 'Offscreen request timed out',
      errorCode: 'TIMEOUT',
    } satisfies FetchApiResponse;
  }
  if (kind === 'ping' || kind === 'clearAccount') {
    return { ok: false };
  }
  return null;
}

function fallbackAborted(kind: PendingKind): unknown {
  if (kind === 'fetch') {
    return {
      ok: false,
      error: 'Aborted',
      errorCode: 'UNKNOWN',
    } satisfies FetchApiResponse;
  }
  if (kind === 'ping' || kind === 'clearAccount') {
    return { ok: false };
  }
  return null;
}

function postToFrame(payload: Record<string, unknown>): boolean {
  if (!frame?.contentWindow) return false;
  frame.contentWindow.postMessage(payload, SHOPEE_ORIGIN);
  return true;
}

function sendFrameCall<T>(
  kind: PendingKind,
  action: string,
  timeoutMs: number,
  data?: unknown
): Promise<T> {
  return new Promise<T>((resolve) => {
    const id = crypto.randomUUID();
    const timer = window.setTimeout(() => {
      if (pending.delete(id)) {
        resolve(fallbackTimeout(kind) as T);
      }
    }, timeoutMs);

    pending.set(id, {
      kind,
      timer,
      resolve: resolve as (v: unknown) => void,
    });

    const sent = postToFrame({
      [OFFSCREEN_FRAME_MSG]: true,
      action,
      id,
      data,
    });

    if (!sent) {
      window.clearTimeout(timer);
      pending.delete(id);
      if (kind === 'fetch') {
        resolve({
          ok: false,
          error: 'Iframe not ready',
          errorCode: 'NO_SESSION',
        } as T);
      } else if (kind === 'ping') {
        resolve({ ok: false } as T);
      } else {
        resolve(null as T);
      }
    }
  });
}

window.addEventListener('message', (ev: MessageEvent) => {
  if (ev.origin !== SHOPEE_ORIGIN) return;
  const msg = ev.data as Record<string, unknown> | undefined;
  if (!msg || msg[OFFSCREEN_FRAME_RESP] !== true) return;
  const id = msg.id;
  if (typeof id !== 'string') return;

  const entry = pending.get(id);
  if (!entry) return;
  window.clearTimeout(entry.timer);
  pending.delete(id);

  if (entry.kind === 'fetch') {
    if (msg.ok) {
      entry.resolve({
        ok: true,
        status: msg.status,
        fromCache: Boolean(msg.fromCache),
        data: msg.data,
      });
    } else {
      entry.resolve({
        ok: false,
        status: msg.status,
        error: typeof msg.error === 'string' ? msg.error : 'Offscreen error',
        errorCode: typeof msg.errorCode === 'string' ? msg.errorCode : 'UNKNOWN',
      });
    }
  } else if (entry.kind === 'ping') {
    const d = msg.data as { url?: string } | undefined;
    entry.resolve({ ok: Boolean(msg.ok), url: d?.url });
  } else if (entry.kind === 'clearAccount') {
    entry.resolve({ ok: Boolean(msg.ok) });
  } else {
    entry.resolve((msg.account as ShopeeAccountInfo | null) ?? null);
  }
});

function abortAllFrame(): void {
  postToFrame({
    [OFFSCREEN_FRAME_MSG]: true,
    action: OFFSCREEN_ACTIONS.ABORT_ALL,
    id: crypto.randomUUID(),
  });
  for (const entry of pending.values()) {
    window.clearTimeout(entry.timer);
    entry.resolve(fallbackAborted(entry.kind));
  }
  pending.clear();
}

function reloadFrame(): Promise<void> {
  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      frame.removeEventListener('load', onLoad);
      window.setTimeout(resolve, TIMEOUTS.POST_LOAD_SETTLE);
    };
    const onLoad = () => finish();
    const timer = window.setTimeout(finish, TIMEOUTS.IFRAME_RELOAD);
    frame.addEventListener('load', onLoad);
    frame.src = SHOPEE_URL;
  });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;
  const msg = message as Record<string, unknown>;
  const action = msg[OFFSCREEN_KEY];
  if (typeof action !== 'string') return false;

  switch (action) {
    case OFFSCREEN_ACTIONS.FETCH_API: {
      if (!msg.data) return false;
      void sendFrameCall<FetchApiResponse>(
        'fetch',
        OFFSCREEN_ACTIONS.FETCH_API,
        TIMEOUTS.FETCH,
        msg.data as FetchApiRequest
      ).then(sendResponse);
      return true;
    }
    case OFFSCREEN_ACTIONS.PING: {
      void sendFrameCall<{ ok: boolean; url?: string }>(
        'ping',
        OFFSCREEN_ACTIONS.PING,
        TIMEOUTS.PING
      ).then(sendResponse);
      return true;
    }
    case OFFSCREEN_ACTIONS.READ_ACCOUNT: {
      void sendFrameCall<ShopeeAccountInfo | null>(
        'account',
        OFFSCREEN_ACTIONS.READ_ACCOUNT,
        TIMEOUTS.READ_ACCOUNT
      ).then(sendResponse);
      return true;
    }
    case OFFSCREEN_ACTIONS.CLEAR_ACCOUNT: {
      void sendFrameCall<{ ok: boolean }>(
        'clearAccount',
        OFFSCREEN_ACTIONS.CLEAR_ACCOUNT,
        TIMEOUTS.CLEAR_ACCOUNT
      ).then(sendResponse);
      return true;
    }
    case OFFSCREEN_ACTIONS.ABORT_ALL: {
      abortAllFrame();
      sendResponse({ ok: true });
      return false;
    }
    case OFFSCREEN_ACTIONS.RELOAD: {
      void reloadFrame().then(() => sendResponse({ ok: true }));
      return true;
    }
    default:
      return false;
  }
});
