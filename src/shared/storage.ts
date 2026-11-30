import { MAX_PRICE_HISTORY_POINTS } from './constants';
import { computeStats } from './stats';
import type {
  ExtensionSettings,
  Locale,
  OrderRecord,
  PriceHistoryPoint,
  PriceHistoryRecord,
  PriceWatchItem,
  ScanCheckpoint,
  SearchIndexItem,
  SpendingStats,
} from './types';

export function detectDefaultLocale(): Locale {
  try {
    const uiLang =
      typeof chrome !== 'undefined' && chrome.i18n?.getUILanguage
        ? chrome.i18n.getUILanguage()
        : navigator.language;
    return uiLang.toLowerCase().startsWith('vi') ? 'vi' : 'en';
  } catch {
    return 'en';
  }
}

export const SETTINGS_DEFAULTS: ExtensionSettings = {
  locale: null,
  theme: 'light',
  monthlyBudget: null,
  budgetAlertState: null,
  periodFilter: { type: 'all' },
  widgetEnabled: true,
  widgetPosition: null,
  widgetCollapsed: false,
  pdpAutoSelectTopVariant: true,
  gridBadgesEnabled: true,
  tutorialSeen: false,
  lastKnownOrderCount: 0,
  priceWatchEnabled: true,
  priceWatchIntervalHours: 6,
  affiliateEnabled: true,
  affiliateConsentAccepted: false,
  affiliateAutoPdpEnabled: true,
  affiliateCompareEnabled: true,
  affiliateRelatedEnabled: true,
};

export async function getSetting<K extends keyof ExtensionSettings>(
  key: K
): Promise<ExtensionSettings[K]> {
  const result = await chrome.storage.local.get(key);
  if (result[key] === undefined || result[key] === null) {
    return SETTINGS_DEFAULTS[key];
  }
  return result[key] as ExtensionSettings[K];
}

export async function getResolvedLocale(): Promise<Locale> {
  const saved = await getSetting('locale');
  return saved ?? detectDefaultLocale();
}

export async function setSetting<K extends keyof ExtensionSettings>(
  key: K,
  value: ExtensionSettings[K]
): Promise<void> {
  if (value === null || value === undefined) {
    await chrome.storage.local.remove(key);
    return;
  }
  await chrome.storage.local.set({ [key]: value });
}

export async function getSettings<K extends keyof ExtensionSettings>(
  keys: K[]
): Promise<Pick<ExtensionSettings, K>> {
  const raw = await chrome.storage.local.get(keys);
  const out = {} as Pick<ExtensionSettings, K>;
  for (const k of keys) {
    out[k] =
      raw[k] === undefined || raw[k] === null
        ? SETTINGS_DEFAULTS[k]
        : (raw[k] as ExtensionSettings[K]);
  }
  return out;
}

export function watchSetting<K extends keyof ExtensionSettings>(
  key: K,
  callback: (newValue: ExtensionSettings[K], oldValue: ExtensionSettings[K]) => void
): () => void {
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    area: string
  ) => {
    if (area !== 'local' || !(key in changes)) return;
    const change = changes[key];
    const nextVal =
      change.newValue === undefined || change.newValue === null
        ? SETTINGS_DEFAULTS[key]
        : (change.newValue as ExtensionSettings[K]);
    const prevVal =
      change.oldValue === undefined || change.oldValue === null
        ? SETTINGS_DEFAULTS[key]
        : (change.oldValue as ExtensionSettings[K]);
    callback(nextVal, prevVal);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

// ---------- IndexedDB Layer ----------

const DB_NAME = 'shopee_statics_db';
const DB_VERSION = 2;
const STORE_ORDERS = 'orders';
const STORE_CACHE = 'cache';
const STORE_PRICE_WATCHES = 'price_watches';
const STORE_PRICE_HISTORY = 'price_history';

const KEY_SCAN_META = 'scan_meta';
const KEY_SCAN_CHECKPOINT = 'scan_checkpoint';
const KEY_SEARCH_INDEX = 'search_index';
const SEARCH_INDEX_SCHEMA = 1;

interface ScanMetaRecord {
  scannedAt: number;
  precomputedStats: SpendingStats;
  accountId: number | null;
}

interface SearchIndexRecord {
  schema: number;
  items: SearchIndexItem[];
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ORDERS)) {
        const os = db.createObjectStore(STORE_ORDERS, { keyPath: 'orderId' });
        os.createIndex('by-listType', 'listType');
        os.createIndex('by-createTime', 'createTime');
      }
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        db.createObjectStore(STORE_CACHE);
      }
      if (!db.objectStoreNames.contains(STORE_PRICE_WATCHES)) {
        db.createObjectStore(STORE_PRICE_WATCHES, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_PRICE_HISTORY)) {
        db.createObjectStore(STORE_PRICE_HISTORY, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Failed to open IndexedDB'));
    };
  });
  return dbPromise;
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IDB transaction error'));
    tx.onabort = () => reject(tx.error ?? new Error('IDB transaction aborted'));
  });
}

let persistedStorageRequested = false;
async function ensurePersistentStorage(): Promise<void> {
  if (persistedStorageRequested) return;
  persistedStorageRequested = true;
  try {
    await navigator.storage?.persist?.();
  } catch {
    // ignore
  }
}

export async function getAllOrders(): Promise<OrderRecord[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_ORDERS, 'readonly');
  const orders = await idbReq(tx.objectStore(STORE_ORDERS).getAll());
  return (orders as OrderRecord[]).sort((a, b) => b.createTime - a.createTime);
}

export async function upsertOrders(orders: OrderRecord[]): Promise<void> {
  if (orders.length === 0) return;
  const db = await openDb();
  const tx = db.transaction(STORE_ORDERS, 'readwrite');
  const store = tx.objectStore(STORE_ORDERS);
  for (const order of orders) {
    store.put(order);
  }
  await txDone(tx);
}

export async function saveScanResult(
  stats: SpendingStats,
  orders: OrderRecord[],
  accountId: number | null
): Promise<{ saved: boolean; error?: string }> {
  try {
    const db = await openDb();
    const tx = db.transaction([STORE_ORDERS, STORE_CACHE], 'readwrite');
    const ordersStore = tx.objectStore(STORE_ORDERS);
    const cacheStore = tx.objectStore(STORE_CACHE);
    for (const order of orders) {
      ordersStore.put(order);
    }
    const meta: ScanMetaRecord = {
      scannedAt: Date.now(),
      precomputedStats: stats,
      accountId,
    };
    cacheStore.put(meta, KEY_SCAN_META);
    cacheStore.delete(KEY_SEARCH_INDEX);
    await txDone(tx);
    void ensurePersistentStorage();
    return { saved: true };
  } catch (err) {
    return {
      saved: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function loadPrecomputedStats(): Promise<{
  stats: SpendingStats;
  scannedAt: number;
  accountId: number | null;
} | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_CACHE, 'readonly');
  const meta = (await idbReq(
    tx.objectStore(STORE_CACHE).get(KEY_SCAN_META)
  )) as ScanMetaRecord | undefined;

  if (meta?.precomputedStats) {
    return {
      stats: meta.precomputedStats,
      scannedAt: meta.scannedAt,
      accountId: meta.accountId ?? null,
    };
  }

  const orders = await getAllOrders();
  if (orders.length === 0) return null;
  const computed = computeStats(orders);
  const scannedAt = meta?.scannedAt ?? Date.now();
  const accountId = meta?.accountId ?? null;

  const writeTx = db.transaction(STORE_CACHE, 'readwrite');
  writeTx.objectStore(STORE_CACHE).put(
    { scannedAt, precomputedStats: computed, accountId } satisfies ScanMetaRecord,
    KEY_SCAN_META
  );
  await txDone(writeTx);

  return { stats: computed, scannedAt, accountId };
}

export async function clearOrdersAndCache(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_ORDERS, STORE_CACHE], 'readwrite');
  tx.objectStore(STORE_ORDERS).clear();
  const cache = tx.objectStore(STORE_CACHE);
  cache.delete(KEY_SCAN_META);
  cache.delete(KEY_SCAN_CHECKPOINT);
  cache.delete(KEY_SEARCH_INDEX);
  await txDone(tx);
}

export async function saveCheckpoint(cp: ScanCheckpoint): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_CACHE, 'readwrite');
  tx.objectStore(STORE_CACHE).put(cp, KEY_SCAN_CHECKPOINT);
  await txDone(tx);
}

export async function loadCheckpoint(): Promise<ScanCheckpoint | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_CACHE, 'readonly');
  const cp = await idbReq(tx.objectStore(STORE_CACHE).get(KEY_SCAN_CHECKPOINT));
  return (cp as ScanCheckpoint | undefined) ?? null;
}

export async function clearCheckpoint(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_CACHE, 'readwrite');
  tx.objectStore(STORE_CACHE).delete(KEY_SCAN_CHECKPOINT);
  await txDone(tx);
}

export async function loadSearchIndex(): Promise<SearchIndexItem[] | null> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_CACHE, 'readonly');
    const rec = (await idbReq(
      tx.objectStore(STORE_CACHE).get(KEY_SEARCH_INDEX)
    )) as SearchIndexRecord | undefined;
    if (!rec || rec.schema !== SEARCH_INDEX_SCHEMA) return null;
    return rec.items;
  } catch {
    return null;
  }
}

export async function saveSearchIndex(items: SearchIndexItem[]): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_CACHE, 'readwrite');
    tx.objectStore(STORE_CACHE).put(
      { schema: SEARCH_INDEX_SCHEMA, items } satisfies SearchIndexRecord,
      KEY_SEARCH_INDEX
    );
    await txDone(tx);
  } catch {
    // ignore
  }
}

export function priceWatchKey(shopId: number, itemId: number): string {
  return `${shopId}_${itemId}`;
}

export async function putPriceWatch(item: PriceWatchItem): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PRICE_WATCHES, 'readwrite');
  tx.objectStore(STORE_PRICE_WATCHES).put(item);
  await txDone(tx);
}

export async function putPriceWatches(items: PriceWatchItem[]): Promise<void> {
  if (items.length === 0) return;
  const db = await openDb();
  const tx = db.transaction(STORE_PRICE_WATCHES, 'readwrite');
  const store = tx.objectStore(STORE_PRICE_WATCHES);
  for (const item of items) store.put(item);
  await txDone(tx);
}

export async function deletePriceWatch(shopId: number, itemId: number): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PRICE_WATCHES, 'readwrite');
  tx.objectStore(STORE_PRICE_WATCHES).delete(priceWatchKey(shopId, itemId));
  await txDone(tx);
}

export async function getPriceWatch(
  shopId: number,
  itemId: number
): Promise<PriceWatchItem | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_PRICE_WATCHES, 'readonly');
  const res = await idbReq(
    tx.objectStore(STORE_PRICE_WATCHES).get(priceWatchKey(shopId, itemId))
  );
  return (res as PriceWatchItem | undefined) ?? null;
}

export async function listPriceWatches(): Promise<PriceWatchItem[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_PRICE_WATCHES, 'readonly');
  const all = (await idbReq(
    tx.objectStore(STORE_PRICE_WATCHES).getAll()
  )) as PriceWatchItem[];
  return all.sort((a, b) => b.addedAt - a.addedAt);
}

export async function updatePriceWatchTarget(
  shopId: number,
  itemId: number,
  targetPrice: number | null
): Promise<PriceWatchItem | null> {
  const existing = await getPriceWatch(shopId, itemId);
  if (!existing) return null;
  const updated: PriceWatchItem = {
    ...existing,
    targetPrice,
  };
  await putPriceWatch(updated);
  return updated;
}

// ---------- Local Price History ----------

const DEDUPE_WINDOW_MS = 60 * 60 * 1000; // 1 hour

export async function getPriceHistory(
  shopId: number,
  itemId: number
): Promise<PriceHistoryPoint[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_PRICE_HISTORY, 'readonly');
    const rec = (await idbReq(
      tx.objectStore(STORE_PRICE_HISTORY).get(priceWatchKey(shopId, itemId))
    )) as PriceHistoryRecord | undefined;
    return rec?.points ?? [];
  } catch {
    return [];
  }
}

export async function appendPriceHistoryPoint(
  shopId: number,
  itemId: number,
  price: number,
  originalPrice?: number | null
): Promise<PriceHistoryPoint[]> {
  if (!price || !Number.isFinite(price) || price <= 0) {
    return getPriceHistory(shopId, itemId);
  }
  const key = priceWatchKey(shopId, itemId);
  const db = await openDb();
  const readTx = db.transaction(STORE_PRICE_HISTORY, 'readonly');
  const existing = (await idbReq(
    readTx.objectStore(STORE_PRICE_HISTORY).get(key)
  )) as PriceHistoryRecord | undefined;

  const now = Date.now();
  const points = existing?.points ? [...existing.points] : [];
  const last = points[points.length - 1];

  const point: PriceHistoryPoint = {
    ts: now,
    price,
    ...(originalPrice && originalPrice > 0 ? { originalPrice } : {}),
  };

  if (last && last.price === price && now - last.ts < DEDUPE_WINDOW_MS) {
    points[points.length - 1] = point;
  } else {
    points.push(point);
  }

  const trimmed =
    points.length > MAX_PRICE_HISTORY_POINTS
      ? points.slice(points.length - MAX_PRICE_HISTORY_POINTS)
      : points;

  const writeTx = db.transaction(STORE_PRICE_HISTORY, 'readwrite');
  writeTx.objectStore(STORE_PRICE_HISTORY).put({
    key,
    shopId,
    itemId,
    points: trimmed,
  } satisfies PriceHistoryRecord);
  await txDone(writeTx);

  return trimmed;
}

export async function listAllPriceHistory(): Promise<PriceHistoryRecord[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_PRICE_HISTORY, 'readonly');
  return (await idbReq(tx.objectStore(STORE_PRICE_HISTORY).getAll())) as PriceHistoryRecord[];
}

export async function estimateStorage(): Promise<{ used: number; quota: number }> {
  try {
    const est = await navigator.storage.estimate();
    return { used: est.usage ?? 0, quota: est.quota ?? 0 };
  } catch {
    return { used: 0, quota: 0 };
  }
}

export async function inspectIdb(): Promise<{
  dbVersion: number;
  ordersCount: number;
  priceWatchesCount: number;
  priceHistoryCount: number;
  hasMeta: boolean;
  hasCheckpoint: boolean;
  hasSearchIndex: boolean;
  metaAccountId: number | null;
  metaScannedAt: number | null;
  orderCount: number | null;
  totalSpent: number | null;
  error?: string;
}> {
  try {
    const db = await openDb();
    const tx = db.transaction(
      [STORE_ORDERS, STORE_CACHE, STORE_PRICE_WATCHES, STORE_PRICE_HISTORY],
      'readonly'
    );
    const [ordersCount, priceWatchesCount, priceHistoryCount, meta, cp, searchIdx] =
      await Promise.all([
        idbReq(tx.objectStore(STORE_ORDERS).count()),
        idbReq(tx.objectStore(STORE_PRICE_WATCHES).count()),
        idbReq(tx.objectStore(STORE_PRICE_HISTORY).count()),
        idbReq(tx.objectStore(STORE_CACHE).get(KEY_SCAN_META)),
        idbReq(tx.objectStore(STORE_CACHE).get(KEY_SCAN_CHECKPOINT)),
        idbReq(tx.objectStore(STORE_CACHE).get(KEY_SEARCH_INDEX)),
      ]);
    const typedMeta = meta as ScanMetaRecord | undefined;
    return {
      dbVersion: DB_VERSION,
      ordersCount,
      priceWatchesCount,
      priceHistoryCount,
      hasMeta: typedMeta !== undefined,
      hasCheckpoint: cp !== undefined,
      hasSearchIndex: searchIdx !== undefined,
      metaAccountId: typedMeta?.accountId ?? null,
      metaScannedAt: typedMeta?.scannedAt ?? null,
      orderCount: typedMeta?.precomputedStats?.orderCount ?? null,
      totalSpent: typedMeta?.precomputedStats?.totalSpent ?? null,
    };
  } catch (err) {
    return {
      dbVersion: DB_VERSION,
      ordersCount: 0,
      priceWatchesCount: 0,
      priceHistoryCount: 0,
      hasMeta: false,
      hasCheckpoint: false,
      hasSearchIndex: false,
      metaAccountId: null,
      metaScannedAt: null,
      orderCount: null,
      totalSpent: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
