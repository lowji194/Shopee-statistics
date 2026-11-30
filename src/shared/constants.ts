export const SHOPEE_PRICE_UNIT = 100_000;
export const REFUNDED_ITEM_STATUS = 3;
export const ORDER_LIST_TYPE_COMPLETED = 3;
export const ORDER_PAGE_LIMIT = 20;
export const REVIEW_PAGE_LIMIT = 50;
export const LOGIN_REQUIRED_ERRNO = 90309999;

export const ORDER_LIST_API = '/api/v4/order/get_order_list';
export const PDP_GET_PC_API = '/api/v4/pdp/get_pc';
export const SHOP_BASE_API = '/api/v4/shop/get_shop_base';
export const SEARCH_ITEMS_API = '/api/v4/search/search_items';
export const RATINGS_API = 'https://shopee.vn/api/v2/item/get_ratings';

export const OFFSCREEN_KEY = '__offscreen';
export const OFFSCREEN_FRAME_MSG = '__shopee_offscreen';
export const OFFSCREEN_FRAME_RESP = '__shopee_offscreen_resp';

export const OFFSCREEN_ACTIONS = {
  FETCH_API: 'fetchAPI',
  PING: 'ping',
  READ_ACCOUNT: 'readShopeeAccount',
  CLEAR_ACCOUNT: 'clearShopeeAccount',
  ABORT_ALL: 'abortAll',
  RELOAD: 'reload',
} as const;

export const TIMEOUTS = {
  FETCH: 30_000,
  PING: 3_000,
  READ_ACCOUNT: 5_000,
  CLEAR_ACCOUNT: 3_000,
  SDK_WARMUP: 10_000,
  IFRAME_RELOAD: 8_000,
  POST_LOAD_SETTLE: 150,
} as const;

export const PORTS = {
  EVENTS: 'events',
} as const;

export const ACCOUNT_STORAGE_KEYS = [
  '@shopee/account-basic-info',
  'mini-session',
] as const;

export const RETRYABLE_ERROR_CODES = new Set([
  'RATE_LIMIT',
  'TIMEOUT',
  'NETWORK',
  'API_ERROR',
]);

export const PRICE_WATCH_ALARM = 'shopee-statics-price-watch';
export const MAX_PRICE_WATCH_ITEMS = 50;
export const PRICE_WATCH_BATCH_LIMIT = 15;
export const MAX_PRICE_HISTORY_POINTS = 365;
export const ANTI_CAPTCHA_COOLDOWN_FORBIDDEN_MS = 10 * 60 * 1000;
export const ANTI_CAPTCHA_COOLDOWN_RATELIMIT_MS = 5 * 60 * 1000;
