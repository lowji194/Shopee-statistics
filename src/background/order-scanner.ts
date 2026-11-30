import {
  LOGIN_REQUIRED_ERRNO,
  ORDER_LIST_API,
  ORDER_PAGE_LIMIT,
  RETRYABLE_ERROR_CODES,
} from '../shared/constants';
import { computeStats } from '../shared/stats';
import {
  clearCheckpoint,
  saveCheckpoint,
  upsertOrders,
} from '../shared/storage';
import type {
  ApiErrorCode,
  OrderItem,
  OrderRecord,
  ScanCheckpoint,
  ScanProgress,
  ScanResult,
  SpendingStats,
} from '../shared/types';
import { getAntiCaptchaState } from './anti-captcha';
import {
  abortAllOffscreen,
  abortTabBridge,
  beginOffscreenJob,
  endOffscreenJob,
  fetchApiSmart,
  getUserProfile,
} from './offscreen-manager';

const CHECKPOINT_EVERY_PAGES = 10;
const MAX_RETRIES = 4;

interface RawOrderItem {
  name?: string | null;
  order_price?: number | null;
  item_price?: number | null;
  price_before_discount?: number | null;
  amount?: number | null;
  image?: string | null;
  item_id?: number | null;
  model_name?: string | null;
  status?: number | null;
}

interface RawOrderListCard {
  shop_info?: {
    shop_name?: string | null;
    shop_id?: number | null;
    username?: string | null;
  } | null;
  product_info?: {
    item_groups?: Array<{
      items?: RawOrderItem[] | null;
    }> | null;
  } | null;
}

interface RawOrderDetail {
  info_card?: {
    order_id?: number | null;
    order_list_cards?: RawOrderListCard[] | null;
    final_total?: number | null;
    subtotal?: number | null;
    product_count?: number | null;
  } | null;
  shipping?: {
    tracking_info?: { ctime?: number | null } | null;
  } | null;
  status?: {
    status_label?: { text?: string | null } | null;
  } | null;
}

interface RawOrderListResponse {
  error?: number | null;
  data?: {
    details_list?: RawOrderDetail[] | null;
    next_offset?: number | null;
  } | null;
}

function syntheticOrderId(detail: RawOrderDetail): number | null {
  const ctime = detail.shipping?.tracking_info?.ctime ?? 0;
  const firstCard = detail.info_card?.order_list_cards?.[0];
  const shopId = firstCard?.shop_info?.shop_id ?? 0;
  const itemId =
    firstCard?.product_info?.item_groups?.[0]?.items?.[0]?.item_id ?? 0;
  if (ctime === 0 && shopId === 0 && itemId === 0) return null;
  const hash =
    (Math.imul(ctime, 2654435761) ^
      Math.imul(shopId, 2246822507) ^
      Math.imul(itemId, 3266489917)) >>>
    0;
  return -(hash + 1);
}

function extractItems(detail: RawOrderDetail): OrderItem[] {
  const cards = detail.info_card?.order_list_cards ?? [];
  const items: OrderItem[] = [];
  for (const card of cards) {
    const shopName = card.shop_info?.shop_name || 'Unknown';
    const shopId = card.shop_info?.shop_id ?? undefined;
    const shopUsername = card.shop_info?.username ?? undefined;
    for (const group of card.product_info?.item_groups ?? []) {
      for (const raw of group.items ?? []) {
        items.push({
          name: raw.name ?? '',
          price: raw.order_price ?? raw.item_price ?? 0,
          itemPrice: raw.item_price ?? undefined,
          priceBeforeDiscount: raw.price_before_discount ?? undefined,
          qty: raw.amount || 1,
          shopName,
          shopId,
          shopUsername,
          image: raw.image ?? undefined,
          itemId: raw.item_id ?? undefined,
          modelName: raw.model_name ?? undefined,
          itemStatus: raw.status ?? undefined,
        });
      }
    }
  }
  return items;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface OrderScanController {
  abort: () => void;
}

export function startOrderScanJob(params: {
  listTypes: number[];
  cachedOrders: OrderRecord[];
  resumeFrom?: { startListTypeIndex: number; startOffset: number };
  onProgress: (progress: ScanProgress) => void;
  onComplete: (
    result: ScanResult,
    stats: SpendingStats | null,
    orders: OrderRecord[]
  ) => void;
}): OrderScanController {
  const controller = new AbortController();

  void runOrderScan({
    ...params,
    signal: controller.signal,
  }).then(({ result, stats, orders }) => {
    params.onComplete(result, stats, orders);
  });

  return {
    abort: () => controller.abort(),
  };
}

async function runOrderScan(params: {
  listTypes: number[];
  cachedOrders: OrderRecord[];
  resumeFrom?: { startListTypeIndex: number; startOffset: number };
  signal: AbortSignal;
  onProgress: (progress: ScanProgress) => void;
}): Promise<{
  result: ScanResult;
  stats: SpendingStats | null;
  orders: OrderRecord[];
}> {
  const { listTypes, cachedOrders, resumeFrom, signal, onProgress } = params;
  const scanned: OrderRecord[] = [];
  const cachedIds = new Set(cachedOrders.map((o) => o.orderId));
  const cachedCount = cachedIds.size;
  let hitCachedOverlap = false;
  let errorCode: ApiErrorCode | undefined;
  let errorMsg = '';
  let messageKey: string | undefined;
  let messageParams: Array<string | number> | undefined;
  let pagesFetched = 0;
  let flushedCount = 0;

  async function flushNewOrders(): Promise<void> {
    if (flushedCount >= scanned.length) return;
    const batch = scanned.slice(flushedCount);
    flushedCount = scanned.length;
    await upsertOrders(batch);
  }

  signal.addEventListener(
    'abort',
    () => {
      void abortTabBridge();
      void abortAllOffscreen();
    },
    { once: true }
  );

  const cd = await getAntiCaptchaState();
  if (cd.active) {
    errorCode = cd.reasonCode ?? 'FORBIDDEN';
    messageKey = 'scanNonRetryable';
    messageParams = [errorCode];
    errorMsg = `Shopee anti-captcha cooldown (${Math.ceil(cd.remainingMs / 60_000)}m)`;
    return {
      stats: null,
      orders: [],
      result: {
        phase: 'error',
        message: errorMsg,
        messageKey,
        messageParams,
        orderCount: cachedCount,
        errorCode,
        scannedAt: Date.now(),
      },
    };
  }

  const startIdx = resumeFrom?.startListTypeIndex ?? 0;
  const startOffset = resumeFrom?.startOffset ?? 0;
  let lastListTypeIdx = startIdx;
  let lastOffset = startOffset;

  beginOffscreenJob();
  try {
    if (!signal.aborted && !resumeFrom) {
      const profile = await getUserProfile(true);
      if (!profile.ok && profile.errorCode === 'LOGIN_REQUIRED') {
        errorCode = 'LOGIN_REQUIRED';
        messageKey = 'errorLoginRequired';
        errorMsg = 'Not signed in to shopee.vn';
        onProgress({
          phase: 'error',
          message: errorMsg,
          messageKey,
          scannedOrders: cachedCount,
          newOrdersScanned: 0,
          cachedCount,
          currentOffset: 0,
          errorCode,
        });
        return {
          stats: null,
          orders: [],
          result: {
            phase: 'error',
            message: errorMsg,
            messageKey,
            orderCount: cachedCount,
            errorCode,
            scannedAt: Date.now(),
          },
        };
      }
    }

  for (let idx = startIdx; idx < listTypes.length; idx++) {
    const listType = listTypes[idx];
    if (signal.aborted) break;

    let offset = idx === startIdx ? startOffset : 0;
    let hasMore = true;
    let retries = 0;

    while (hasMore && !signal.aborted) {
      onProgress({
        phase: 'scanning',
        message: 'Analyzing orders...',
        messageKey: 'scanningOrders',
        scannedOrders: scanned.length + cachedCount,
        newOrdersScanned: scanned.length,
        cachedCount,
        currentOffset: offset,
      });

      const url = `${ORDER_LIST_API}?_oft=0&limit=${ORDER_PAGE_LIMIT}&list_type=${listType}&offset=${offset}`;
      const res = await fetchApiSmart<RawOrderListResponse>({ url });

      if (!res.ok) {
        const code = res.errorCode ?? 'UNKNOWN';
        if (!RETRYABLE_ERROR_CODES.has(code)) {
          errorCode = code;
          errorMsg = res.error ?? `Non-retryable error (${code})`;
          messageKey = 'scanNonRetryable';
          messageParams = [code];
          onProgress({
            phase: 'error',
            message: errorMsg,
            messageKey,
            messageParams,
            scannedOrders: scanned.length + cachedCount,
            newOrdersScanned: scanned.length,
            cachedCount,
            currentOffset: offset,
            errorCode: code,
          });
          break;
        }
        retries++;
        if (retries > MAX_RETRIES) {
          errorCode = code;
          errorMsg = res.error ?? `Retry limit exceeded (${code})`;
          break;
        }
        const waitMs = 5000 * retries;
        onProgress({
          phase: 'scanning',
          message: `Retrying ${retries}/${MAX_RETRIES}...`,
          messageKey: 'scanRetry',
          messageParams: [retries, MAX_RETRIES, waitMs / 1000],
          scannedOrders: scanned.length + cachedCount,
          newOrdersScanned: scanned.length,
          cachedCount,
          currentOffset: offset,
        });
        await sleep(waitMs);
        continue;
      }

      const payload = res.data;
      if (!payload || typeof payload !== 'object' || !payload.data) {
        errorCode = 'UNKNOWN';
        messageKey = 'scanApiSchemaChanged';
        errorMsg = 'Unexpected Shopee order response structure';
        onProgress({
          phase: 'error',
          message: errorMsg,
          messageKey,
          scannedOrders: scanned.length + cachedCount,
          newOrdersScanned: scanned.length,
          cachedCount,
          currentOffset: offset,
          errorCode,
        });
        break;
      }

      const apiErr = payload.error;
      if (apiErr && apiErr !== 0) {
        if (apiErr === LOGIN_REQUIRED_ERRNO) {
          errorCode = 'LOGIN_REQUIRED';
          messageKey = 'errorLoginRequired';
          errorMsg = 'Not signed in to shopee.vn';
          onProgress({
            phase: 'error',
            message: errorMsg,
            messageKey,
            scannedOrders: scanned.length + cachedCount,
            newOrdersScanned: scanned.length,
            cachedCount,
            currentOffset: offset,
            errorCode,
          });
          break;
        }
        retries++;
        if (retries > MAX_RETRIES) {
          errorCode = 'API_ERROR';
          errorMsg = `Shopee API error ${apiErr}`;
          break;
        }
        onProgress({
          phase: 'scanning',
          message: `API error ${apiErr}, retrying ${retries}/${MAX_RETRIES}...`,
          messageKey: 'scanApiError',
          messageParams: [apiErr, retries, MAX_RETRIES],
          scannedOrders: scanned.length + cachedCount,
          newOrdersScanned: scanned.length,
          cachedCount,
          currentOffset: offset,
        });
        await sleep(5000 * retries);
        continue;
      }

      retries = 0;
      pagesFetched++;

      const list = payload.data.details_list ?? [];
      if (!Array.isArray(list) || list.length === 0) break;

      for (const raw of list) {
        const orderId = raw.info_card?.order_id ?? syntheticOrderId(raw);
        if (orderId === null) continue;
        if (cachedIds.size > 0 && cachedIds.has(orderId)) {
          hitCachedOverlap = true;
          hasMore = false;
          break;
        }
        scanned.push({
          orderId,
          status: raw.status?.status_label?.text || '',
          createTime: raw.shipping?.tracking_info?.ctime || 0,
          listType,
          finalTotal: raw.info_card?.final_total || 0,
          subtotal: raw.info_card?.subtotal || 0,
          productCount: raw.info_card?.product_count || 0,
          items: extractItems(raw),
        });
      }

      if (pagesFetched % CHECKPOINT_EVERY_PAGES === 0 && scanned.length > 0) {
        await flushNewOrders().catch(() => {});
        const cp: ScanCheckpoint = {
          listTypes,
          currentListTypeIndex: idx,
          currentOffset: offset,
          savedAt: Date.now(),
        };
        await saveCheckpoint(cp).catch(() => {});
      }

      const nextOffset = payload.data.next_offset ?? -1;
      if (nextOffset < 0) {
        hasMore = false;
      } else {
        offset = nextOffset;
      }
      lastListTypeIdx = idx;
      lastOffset = offset;
      if (hasMore && !signal.aborted && !res.fromCache) {
        await sleep(280 + Math.floor(Math.random() * 200));
      }
    }
  }
  } finally {
    endOffscreenJob();
  }

  if (signal.aborted) {
    if (scanned.length > 0) {
      await flushNewOrders().catch(() => {});
      await saveCheckpoint({
        listTypes,
        currentListTypeIndex: lastListTypeIdx,
        currentOffset: lastOffset,
        savedAt: Date.now(),
      }).catch(() => {});
    }
    return {
      stats: null,
      orders: [],
      result: {
        phase: 'aborted',
        message: 'Scan stopped.',
        messageKey: 'scanStopping',
        orderCount: scanned.length + cachedCount,
        scannedAt: Date.now(),
      },
    };
  }

  const combinedOrders =
    hitCachedOverlap && cachedOrders.length > 0
      ? scanned.concat(cachedOrders)
      : scanned.length > 0 || cachedOrders.length === 0
      ? scanned
      : cachedOrders;

  const stats = computeStats(combinedOrders);
  await clearCheckpoint().catch(() => {});

  if (errorCode) {
    return {
      stats: combinedOrders.length > 0 ? stats : null,
      orders: combinedOrders,
      result: {
        phase: 'error',
        message: errorMsg,
        messageKey,
        messageParams,
        orderCount: combinedOrders.length,
        errorCode,
        scannedAt: Date.now(),
      },
    };
  }

  return {
    stats,
    orders: combinedOrders,
    result: {
      phase: 'done',
      message: `Done! ${combinedOrders.length} orders.`,
      messageKey: 'scanComplete',
      messageParams: [combinedOrders.length],
      orderCount: combinedOrders.length,
      scannedAt: Date.now(),
    },
  };
}
