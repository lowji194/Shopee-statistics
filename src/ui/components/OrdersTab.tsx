import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, ReceiptText, Search, Store, X } from 'lucide-react';
import {
  formatDateTime,
  formatVnd,
  rawToVnd,
  shopeeImageUrl,
  shopeeProductUrl,
  shopeeShopUrl,
} from '../../shared/format';
import { getOrderStatusView, t } from '../../shared/i18n';
import { getOrderItemEffectivePrices } from '../../shared/stats';
import type { Locale, OrderRecord } from '../../shared/types';

const PAGE_SIZE = 40;

export function OrdersTab({
  orders,
  locale,
  onEnsureOrders,
}: {
  orders: OrderRecord[];
  locale: Locale;
  onEnsureOrders: () => void;
}) {
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'orders' | 'items'>('orders');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    onEnsureOrders();
  }, [onEnsureOrders]);

  useEffect(() => {
    setLimit(PAGE_SIZE);
  }, [query, viewMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (inputRef.current) {
        e.preventDefault();
        inputRef.current.focus();
        inputRef.current.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const lowerQuery = query.trim().toLowerCase();

  const filteredOrders = useMemo(() => {
    if (!lowerQuery) return orders;
    return orders.filter((order) => {
      if (String(order.orderId).includes(lowerQuery)) return true;
      return order.items.some(
        (item) =>
          item.name.toLowerCase().includes(lowerQuery) ||
          (item.modelName?.toLowerCase().includes(lowerQuery) ?? false) ||
          item.shopName.toLowerCase().includes(lowerQuery)
      );
    });
  }, [orders, lowerQuery]);

  const flatItems = useMemo(() => {
    const rows: Array<{
      key: string;
      orderId: number;
      createTime: number;
      name: string;
      modelName?: string;
      shopName: string;
      shopId?: number;
      shopUsername?: string;
      itemId?: number;
      image?: string;
      qty: number;
      totalVnd: number;
    }> = [];
    for (const order of orders) {
      const effectivePrices = getOrderItemEffectivePrices(order);
      for (let i = 0; i < order.items.length; i++) {
        const item = order.items[i];
        if (lowerQuery) {
          const match =
            String(order.orderId).includes(lowerQuery) ||
            item.name.toLowerCase().includes(lowerQuery) ||
            (item.modelName?.toLowerCase().includes(lowerQuery) ?? false) ||
            item.shopName.toLowerCase().includes(lowerQuery);
          if (!match) continue;
        }
        rows.push({
          key: `${order.orderId}-${i}`,
          orderId: order.orderId,
          createTime: order.createTime,
          name: item.name,
          modelName: item.modelName,
          shopName: item.shopName,
          shopId: item.shopId,
          shopUsername: item.shopUsername,
          itemId: item.itemId,
          image: item.image,
          qty: item.qty,
          totalVnd: rawToVnd(effectivePrices[i]) * item.qty,
        });
      }
    }
    return rows;
  }, [orders, lowerQuery]);

  if (orders.length === 0) {
    return (
      <div className="empty-state">
        <ReceiptText size={28} style={{ opacity: 0.45, marginBottom: 8 }} />
        <div>{t(locale, 'ordersNoData')}</div>
      </div>
    );
  }

  const visibleOrders = filteredOrders.slice(0, limit);
  const visibleItems = flatItems.slice(0, limit);
  const remaining =
    viewMode === 'orders'
      ? Math.max(0, filteredOrders.length - visibleOrders.length)
      : Math.max(0, flatItems.length - visibleItems.length);

  return (
    <div>
      <div className="search-box">
        <Search size={14} className="search-icon" />
        <input
          ref={inputRef}
          type="text"
          className="search-input"
          placeholder={t(locale, 'ordersSearchPlaceholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="search-clear-btn"
            aria-label="Clear"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>

      <div className="segmented" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'orders'}
          className={`segmented-btn ${viewMode === 'orders' ? 'active' : ''}`}
          onClick={() => setViewMode('orders')}
        >
          {t(locale, 'ordersViewModeOrders', filteredOrders.length)}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'items'}
          className={`segmented-btn ${viewMode === 'items' ? 'active' : ''}`}
          onClick={() => setViewMode('items')}
        >
          {t(locale, 'ordersViewModeItems', flatItems.length)}
        </button>
      </div>

      {viewMode === 'orders' ? (
        visibleOrders.length === 0 ? (
          <div className="empty-state">{t(locale, 'ordersNoResults')}</div>
        ) : (
          visibleOrders.map((order) => {
            const firstItem = order.items[0];
            const shopName = firstItem?.shopName || 'Shopee';
            const shopId = firstItem?.shopId;
            const shopUsername = firstItem?.shopUsername;
            const statusView = getOrderStatusView(order.status, locale);
            const totalVnd = rawToVnd(order.finalTotal || order.subtotal);

            return (
              <div key={order.orderId} className="order-card">
                <div className="order-card-head">
                  <span className="order-card-id">
                    {t(locale, 'ordersOrderCode', order.orderId)}
                  </span>
                  <span className={`badge tone-${statusView.tone}`}>
                    {statusView.label}
                  </span>
                </div>

                <div className="order-card-meta">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Store size={12} />
                    {shopId || shopUsername ? (
                      <a
                        href={shopeeShopUrl(shopId, shopUsername)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="item-link"
                      >
                        {shopName}
                      </a>
                    ) : (
                      <span>{shopName}</span>
                    )}
                  </span>
                  <span>
                    {order.createTime
                      ? formatDateTime(order.createTime * 1000, locale)
                      : ''}
                  </span>
                </div>

                <ul className="order-items-list">
                  {order.items.map((item, idx) => (
                    <li key={idx} className="order-item-row">
                      {item.image && (
                        <img
                          className="item-thumb"
                          src={shopeeImageUrl(item.image)}
                          alt={item.name}
                          loading="lazy"
                        />
                      )}
                      <div className="order-item-body">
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
                          <div>{item.name}</div>
                        )}
                        {item.modelName && (
                          <div className="order-item-model">{item.modelName}</div>
                        )}
                      </div>
                      <div className="order-item-right">
                        <div style={{ fontWeight: 600 }}>×{item.qty}</div>
                        <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
                          {formatVnd(rawToVnd(item.price), locale)}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="order-card-foot">
                  <span style={{ color: 'var(--color-text-muted)' }}>
                    {t(locale, 'ordersItemsCount', order.items.length)}
                  </span>
                  <span>
                    {t(locale, 'ordersTotalPaid')}:{' '}
                    <strong style={{ color: 'var(--color-primary)' }}>
                      {formatVnd(totalVnd, locale)}
                    </strong>
                  </span>
                </div>
              </div>
            );
          })
        )
      ) : visibleItems.length === 0 ? (
        <div className="empty-state">{t(locale, 'ordersNoResults')}</div>
      ) : (
        visibleItems.map((row) => (
          <div
            key={row.key}
            className="order-card"
            style={{ flexDirection: 'row', alignItems: 'center' }}
          >
            {row.image && (
              <img
                className="item-thumb"
                style={{ width: 38, height: 38 }}
                src={shopeeImageUrl(row.image)}
                alt={row.name}
                loading="lazy"
              />
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              {row.itemId && row.shopId ? (
                <a
                  className="item-link"
                  style={{ fontWeight: 600 }}
                  href={shopeeProductUrl(row.shopId, row.itemId)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {row.name}
                  <ExternalLink
                    size={11}
                    style={{ marginLeft: 4, verticalAlign: 'middle' }}
                  />
                </a>
              ) : (
                <div style={{ fontWeight: 600 }}>{row.name}</div>
              )}
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--color-text-muted)',
                  marginTop: 2,
                }}
              >
                {row.modelName ? `${row.modelName} · ` : ''}
                {row.shopName} ·{' '}
                {row.createTime
                  ? formatDateTime(row.createTime * 1000, locale)
                  : ''}
              </div>
            </div>
            <div className="order-item-right">
              <div style={{ color: 'var(--color-primary)', fontWeight: 700 }}>
                {formatVnd(row.totalVnd, locale)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
                ×{row.qty}
              </div>
            </div>
          </div>
        ))
      )}

      {remaining > 0 && (
        <button
          type="button"
          className="btn btn-ghost btn-block"
          style={{ marginTop: 6 }}
          onClick={() => setLimit((l) => l + PAGE_SIZE)}
        >
          {t(locale, 'ordersLoadMore', remaining)}
        </button>
      )}
    </div>
  );
}
