// Synchronous MAIN-world document_start passive observer for Shopee's own
// signed API responses. Uses Proxy wrappers to preserve native function signatures
// and never alters outgoing requests or headers.
(() => {
  const isTop = window === window.top;
  const ancestors = window.location.ancestorOrigins;
  const isOffscreenIframe =
    !isTop &&
    ancestors &&
    ancestors.length > 0 &&
    ancestors[0].startsWith('chrome-extension://');

  if (!isTop && !isOffscreenIframe) return;

  const CACHE_SYM = Symbol.for('__shopee_statics_net_cache_v1');
  const MARKET_SYM = Symbol.for('__shopee_statics_market_batches_v1');
  const win = window as unknown as {
    [CACHE_SYM]?: Map<string, { ts: number; data: unknown }>;
    [MARKET_SYM]?: Array<{
      contextKey: string;
      source: 'search' | 'shop' | 'hot';
      items: unknown[];
    }>;
  };
  if (!win[CACHE_SYM]) {
    win[CACHE_SYM] = new Map();
  }
  if (!win[MARKET_SYM]) {
    win[MARKET_SYM] = [];
  }
  const cache = win[CACHE_SYM]!;
  const marketBatches = win[MARKET_SYM]!;
  const MAX_ENTRIES = 80;
  const MAX_MARKET_BATCHES = 24;

  function resolveCacheKeys(
    rawUrl: string,
    payload?: unknown
  ): {
    primary: string | null;
    extra: string[];
    kind: string;
    marketSource?: 'search' | 'shop' | 'hot';
  } {
    try {
      const u = new URL(rawUrl, location.origin);
      if (u.origin !== 'https://shopee.vn') {
        return { primary: null, extra: [], kind: 'other' };
      }

      const shopIdParam =
        u.searchParams.get('shop_id') ?? u.searchParams.get('shopid');
      const itemIdParam =
        u.searchParams.get('item_id') ?? u.searchParams.get('itemid');

      if (u.pathname === '/api/v4/pdp/get_pc') {
        if (shopIdParam && itemIdParam) {
          return {
            primary: `pdp:${shopIdParam}_${itemIdParam}`,
            extra: [],
            kind: 'pdp',
          };
        }
      }

      if (u.pathname === '/api/v4/pdp/get_rw') {
        if (shopIdParam && itemIdParam) {
          return {
            primary: `pdp_rw:${shopIdParam}_${itemIdParam}`,
            extra: [],
            kind: 'pdp',
          };
        }
      }

      if (u.pathname === '/api/v4/item/get') {
        if (shopIdParam && itemIdParam) {
          return {
            primary: `item_get:${shopIdParam}_${itemIdParam}`,
            extra: [],
            kind: 'pdp',
          };
        }
      }

      if (u.pathname === '/api/v4/shop/get_shop_base') {
        const extra: string[] = [];
        const username = u.searchParams.get('username');
        const jsonShopId = (
          payload as { data?: { shopid?: number | null } | null } | undefined
        )?.data?.shopid;
        const resolvedSid =
          shopIdParam || (typeof jsonShopId === 'number' ? String(jsonShopId) : null);
        if (resolvedSid && username) {
          extra.push(`shop_user:${username.toLowerCase()}`);
        }
        if (resolvedSid) {
          return { primary: `shop:${resolvedSid}`, extra, kind: 'shop' };
        }
        if (username) {
          return {
            primary: `shop_user:${username.toLowerCase()}`,
            extra,
            kind: 'shop',
          };
        }
      }

      if (u.pathname === '/api/v2/item/get_ratings') {
        if (shopIdParam && itemIdParam) {
          const offset = u.searchParams.get('offset') ?? '0';
          const filter = u.searchParams.get('filter') ?? '0';
          const type = u.searchParams.get('type') ?? '0';
          const limit = u.searchParams.get('limit') ?? '20';
          return {
            primary: `ratings:${shopIdParam}_${itemIdParam}:${limit}:${offset}:${filter}:${type}`,
            extra: [],
            kind: 'ratings',
          };
        }
      }

      if (u.pathname === '/api/v4/search/search_items') {
        const kw = (u.searchParams.get('keyword') ?? '').trim().toLowerCase();
        const newest = u.searchParams.get('newest') ?? '0';
        const key = kw ? `search:${kw}:${newest}` : `search_latest:${newest}`;
        return {
          primary: key,
          extra: ['search:latest'],
          kind: 'search',
          marketSource: 'search',
        };
      }

      if (u.pathname === '/api/v4/shop/rcmd_items') {
        const offset = u.searchParams.get('offset') ?? '0';
        return {
          primary: `shop_rcmd:${shopIdParam ?? '0'}:${offset}`,
          extra: [],
          kind: 'market_shop',
          marketSource: 'shop',
        };
      }

      if (u.pathname === '/api/v4/pdp/hot_sales/get_item_cards') {
        return {
          primary: `hot_sales:${shopIdParam ?? '0'}_${itemIdParam ?? '0'}`,
          extra: [],
          kind: 'market_hot',
          marketSource: 'hot',
        };
      }

      return { primary: null, extra: [], kind: 'other' };
    } catch {
      return { primary: null, extra: [], kind: 'other' };
    }
  }

  function currentMarketContextKey(): string {
    try {
      const p = location.pathname || '/';
      if (p.startsWith('/search')) {
        const sp = new URLSearchParams(location.search);
        const kw = (sp.get('keyword') ?? '').trim().toLowerCase();
        return `${p}::${kw}`;
      }
      return p;
    } catch {
      return '/';
    }
  }

  function compactMarketCard(raw: unknown): Record<string, unknown> | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    const basic = (r.item_basic as Record<string, unknown> | null | undefined) ?? null;
    const asset =
      (r.item_card_displayed_asset as Record<string, unknown> | null | undefined) ?? null;
    const idata =
      (r.item_data as Record<string, unknown> | null | undefined) ?? r;

    const itemid = basic?.itemid ?? idata?.itemid ?? r.itemid;
    const shopid = basic?.shopid ?? idata?.shopid ?? r.shopid;
    const title = basic?.name ?? asset?.name;
    if (!itemid || !shopid || !title) return null;

    const trackingStr =
      typeof r.search_item_tracking === 'string' ? r.search_item_tracking : '';
    const isAds =
      (typeof r.adsid === 'number' && r.adsid > 0) ||
      trackingStr.includes('"is_ads":true');

    const compactAsset = asset
      ? {
          name: asset.name ?? null,
          image: asset.image ?? null,
          shop_location: asset.shop_location ?? null,
          seller_flag: asset.seller_flag ?? null,
          in_title_image_flags: asset.in_title_image_flags ?? null,
          promotion_label_list: Array.isArray(asset.promotion_label_list)
            ? asset.promotion_label_list.slice(0, 6)
            : null,
          rating: asset.rating ?? null,
          sold_count: asset.sold_count ?? null,
          display_price: asset.display_price ?? null,
        }
      : null;

    const compactBasic = basic
      ? {
          itemid: basic.itemid ?? null,
          shopid: basic.shopid ?? null,
          name: basic.name ?? null,
          image: basic.image ?? null,
          ctime: basic.ctime ?? null,
          price: basic.price ?? null,
          price_min: basic.price_min ?? null,
          price_before_discount: basic.price_before_discount ?? null,
          historical_sold: basic.historical_sold ?? null,
          sold: basic.sold ?? null,
          is_official_shop: basic.is_official_shop ?? null,
          shopee_verified: basic.shopee_verified ?? null,
          shop_location: basic.shop_location ?? null,
          item_rating: basic.item_rating ?? null,
        }
      : null;

    const compactData = {
      itemid: idata.itemid ?? null,
      shopid: idata.shopid ?? null,
      ctime: idata.ctime ?? null,
      shopee_verified: idata.shopee_verified ?? null,
      is_sold_out: idata.is_sold_out ?? null,
      shop_data: idata.shop_data ?? null,
      item_rating: idata.item_rating ?? null,
      item_card_display_price: idata.item_card_display_price ?? null,
      item_card_display_sold_count: idata.item_card_display_sold_count ?? null,
      voucher_info: idata.voucher_info ?? null,
    };

    return {
      itemid,
      shopid,
      adsid: r.adsid ?? null,
      ads_keyword: r.ads_keyword ?? null,
      search_item_tracking: isAds ? '{"is_ads":true}' : '',
      item_basic: compactBasic,
      item_card_displayed_asset: compactAsset,
      item_data: compactData,
    };
  }

  function recordMarketFeed(
    source: 'search' | 'shop' | 'hot',
    payload: Record<string, unknown>
  ): void {
    const inner = payload.data as Record<string, unknown> | null | undefined;
    const rawList =
      (payload.items as unknown[] | undefined) ??
      (inner?.items as unknown[] | undefined) ??
      ((inner?.centralize_item_card as Record<string, unknown> | undefined)
        ?.item_cards as unknown[] | undefined) ??
      (inner?.item_cards as unknown[] | undefined);

    if (!Array.isArray(rawList) || rawList.length === 0) return;

    const compactItems: unknown[] = [];
    for (const rawItem of rawList) {
      const compact = compactMarketCard(rawItem);
      if (compact) compactItems.push(compact);
    }
    if (compactItems.length === 0) return;

    const batch = {
      contextKey: currentMarketContextKey(),
      source,
      items: compactItems,
    };
    if (marketBatches.length >= MAX_MARKET_BATCHES) {
      marketBatches.shift();
    }
    marketBatches.push(batch);

    try {
      window.dispatchEvent(
        new CustomEvent('shopee-statics-market-items', {
          detail: JSON.stringify(batch),
        })
      );
    } catch {
      // ignore
    }
  }

  function setEntry(key: string, data: unknown): void {
    if (cache.size >= MAX_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
    cache.set(key, { ts: Date.now(), data });
  }

  function putCache(rawUrl: string, data: unknown): void {
    if (!data || typeof data !== 'object') return;
    const obj = data as Record<string, unknown>;
    if (obj.error && obj.error !== 0) return;
    if (!obj.data && !obj.items) return;

    const resolved = resolveCacheKeys(rawUrl, data);
    if (!resolved.primary) return;

    if (resolved.marketSource && isTop) {
      recordMarketFeed(resolved.marketSource, obj);
    }

    // For shop rcmd / hot sales feeds, keep buffer in marketBatches and avoid
    // pushing redundant raw blobs into the PDP/search cache unless useful.
    if (resolved.kind === 'market_shop' || resolved.kind === 'market_hot') {
      return;
    }

    setEntry(resolved.primary, data);
    for (const alias of resolved.extra) {
      setEntry(alias, data);
    }

    try {
      window.dispatchEvent(
        new CustomEvent('shopee-statics-net-captured', {
          detail: { key: resolved.primary, kind: resolved.kind },
        })
      );
    } catch {
      // ignore
    }
  }

  if (isTop) {
    window.addEventListener('__ss_market_dump_req', () => {
      try {
        const ctx = currentMarketContextKey();
        const matching = marketBatches.filter((b) => b.contextKey === ctx);
        window.dispatchEvent(
          new CustomEvent('__ss_market_dump_res', {
            detail: JSON.stringify({ contextKey: ctx, batches: matching }),
          })
        );
      } catch {
        // ignore
      }
    });
  }

  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = new Proxy(origFetch, {
      apply(target, thisArg, argArray) {
        const input = argArray[0] as RequestInfo | URL | undefined;
        const reqUrl =
          typeof input === 'string'
            ? input
            : input instanceof URL
            ? input.href
            : input?.url ?? '';
        const shouldCapture = Boolean(resolveCacheKeys(reqUrl).primary);
        const promise = Reflect.apply(target, thisArg, argArray) as Promise<Response>;
        if (shouldCapture) {
          promise
            .then((res) => {
              if (!res.ok) return;
              const ct = res.headers.get('content-type') ?? '';
              if (ct && !ct.toLowerCase().includes('json')) return;
              res
                .clone()
                .json()
                .then((json) => putCache(reqUrl, json))
                .catch(() => {});
            })
            .catch(() => {});
        }
        return promise;
      },
    });
  }

  const xhrUrlMap = new WeakMap<XMLHttpRequest, string>();
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = new Proxy(origOpen, {
    apply(target, thisArg: XMLHttpRequest, argArray) {
      const url = argArray[1] as string | URL | undefined;
      const urlStr = typeof url === 'string' ? url : url?.href ?? '';
      if (resolveCacheKeys(urlStr).primary) {
        xhrUrlMap.set(thisArg, urlStr);
      } else {
        xhrUrlMap.delete(thisArg);
      }
      return Reflect.apply(target, thisArg, argArray);
    },
  });

  XMLHttpRequest.prototype.send = new Proxy(origSend, {
    apply(target, thisArg: XMLHttpRequest, argArray) {
      const urlStr = xhrUrlMap.get(thisArg);
      if (urlStr) {
        thisArg.addEventListener(
          'load',
          () => {
            if (
              thisArg.status >= 200 &&
              thisArg.status < 300 &&
              typeof thisArg.responseText === 'string'
            ) {
              try {
                putCache(urlStr, JSON.parse(thisArg.responseText));
              } catch {
                // ignore non-JSON
              }
            }
          },
          { once: true }
        );
      }
      return Reflect.apply(target, thisArg, argArray);
    },
  });
})();
