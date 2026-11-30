import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatDateTime,
  formatVnd,
  rawToVnd,
  shopeeImageUrl,
  shopeeProductUrl,
  shopeeShopUrl,
} from '../../shared/format';
import { getOrderStatusView, t } from '../../shared/i18n';
import { sendMessage } from '../../shared/messaging';
import type {
  Locale,
  OrderItem,
} from '../../shared/types';

export interface ShopOrderRow {
  orderId: number;
  createTime: number;
  status: string;
  subtotalVnd: number;
  items: OrderItem[];
}

export function ShopOrdersModal({
  open,
  shopName,
  shopId,
  shopUsername,
  rows,
  locale,
  onClose,
}: {
  open: boolean;
  shopName: string;
  shopId?: number;
  shopUsername?: string;
  rows: ShopOrderRow[];
  locale: Locale;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <div className="modal-title">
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
                shopName
              )}
            </div>
            <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
              {t(locale, 'shopOrdersCount', rows.length)}
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label={t(locale, 'closeModal')}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {rows.length === 0 ? (
            <div className="empty-state">{t(locale, 'shopOrdersEmpty')}</div>
          ) : (
            rows.map((row) => {
              const statusView = getOrderStatusView(row.status, locale);
              return (
                <div key={row.orderId} className="order-card">
                  <div className="order-card-head">
                    <span className="order-card-id">#{row.orderId}</span>
                    <span className={`badge tone-${statusView.tone}`}>
                      {statusView.label}
                    </span>
                  </div>
                  <div className="order-card-meta">
                    <span>{formatDateTime(row.createTime * 1000, locale)}</span>
                  </div>
                  <ul className="order-items-list">
                    {row.items.map((item, idx) => (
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
                          <div>×{item.qty}</div>
                          <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
                            {formatVnd(rawToVnd(item.price), locale)}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="order-card-foot">
                    <span>{t(locale, 'shopOrdersSubtotal')}</span>
                    <strong>{formatVnd(row.subtotalVnd, locale)}</strong>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export function SharePreviewModal({
  blob,
  locale,
  onClose,
}: {
  blob: Blob | null;
  locale: Locale;
  onClose: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');

  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const objUrl = URL.createObjectURL(blob);
    setUrl(objUrl);
    setCopyState('idle');
    return () => URL.revokeObjectURL(objUrl);
  }, [blob]);

  if (!blob || !url) return null;

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = url;
    a.download = `thong_ke_sop_pe_${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
    onClose();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': blob }),
      ]);
      setCopyState('copied');
      setTimeout(() => setCopyState('idle'), 2000);
    } catch {
      setCopyState('error');
      setTimeout(() => setCopyState('idle'), 2000);
    }
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card" style={{ maxWidth: 380 }}>
        <div className="modal-header">
          <div className="modal-title">{t(locale, 'sharePreviewTitle')}</div>
          <button
            type="button"
            className="icon-btn"
            aria-label={t(locale, 'closeModal')}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <img
            src={url}
            alt={t(locale, 'sharePreviewTitle')}
            style={{
              width: '100%',
              borderRadius: 8,
              border: '1px solid var(--color-border)',
              marginBottom: 12,
            }}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={handleDownload}
            >
              <Download size={14} />
              {t(locale, 'shareDownload')}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ flex: 1 }}
              onClick={handleCopy}
            >
              {copyState === 'copied' ? <Check size={14} /> : <Copy size={14} />}
              {copyState === 'copied'
                ? t(locale, 'shareCopied')
                : copyState === 'error'
                ? t(locale, 'shareCopyError')
                : t(locale, 'shareCopy')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function DebugModal({
  open,
  info,
  refreshing,
  locale,
  onRefresh,
  onClose,
}: {
  open: boolean;
  info: unknown;
  refreshing: boolean;
  locale: Locale;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const formatted = info ? JSON.stringify(info, null, 2) : '';

  const copyJson = async () => {
    if (!formatted) return;
    try {
      await navigator.clipboard.writeText(formatted);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <div className="modal-title">{t(locale, 'debugTitle')}</div>
          <button
            type="button"
            className="icon-btn"
            aria-label={t(locale, 'closeModal')}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <p
            style={{
              fontSize: 12,
              color: 'var(--color-text-secondary)',
              marginBottom: 10,
            }}
          >
            {t(locale, 'debugIntro')}
          </p>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ flex: 1 }}
              disabled={!formatted}
              onClick={copyJson}
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? t(locale, 'debugCopied') : t(locale, 'debugCopy')}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ flex: 1 }}
              disabled={refreshing}
              onClick={onRefresh}
            >
              <RefreshCw size={13} className={refreshing ? 'spin' : ''} />
              {refreshing ? t(locale, 'statusChecking') : t(locale, 'debugRefresh')}
            </button>
          </div>
          <pre className="debug-pre">
            {formatted || t(locale, 'statusChecking')}
          </pre>
        </div>
      </div>
    </div>
  );
}

export function TutorialModal({
  open,
  locale,
  canOpenSidebar,
  onOpenSidebar,
  onClose,
}: {
  open: boolean;
  locale: Locale;
  canOpenSidebar: boolean;
  onOpenSidebar: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  if (!open) return null;

  const steps = [
    {
      title: t(locale, 'tutorialStep1Title'),
      desc: t(locale, 'tutorialStep1Desc'),
    },
    {
      title: t(locale, 'tutorialStep2Title'),
      desc: t(locale, 'tutorialStep2Desc'),
    },
    {
      title: t(locale, 'tutorialStep3Title'),
      desc: t(locale, 'tutorialStep3Desc'),
    },
    ...(canOpenSidebar
      ? [
          {
            title: t(locale, 'tutorialStep4Title'),
            desc: t(locale, 'tutorialStep4Desc'),
          },
        ]
      : []),
  ];

  const current = steps[step] ?? steps[0];
  const isLast = step === steps.length - 1;

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card" style={{ maxWidth: 340 }}>
        <div className="modal-header">
          <div className="modal-title">{t(locale, 'tutorialTitle')}</div>
          <button
            type="button"
            className="icon-btn"
            aria-label={t(locale, 'tutorialSkip')}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>
        <div className="modal-body" style={{ textAlign: 'center' }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: '50%',
              background: 'var(--color-primary)',
              color: '#fff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: 16,
              marginBottom: 10,
            }}
          >
            {step + 1}
          </div>
          <h3 style={{ fontSize: 15, marginBottom: 6 }}>{current.title}</h3>
          <p
            style={{
              fontSize: 12,
              color: 'var(--color-text-secondary)',
              marginBottom: 16,
            }}
          >
            {current.desc}
          </p>
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              gap: 6,
              marginBottom: 14,
            }}
          >
            {steps.map((_, idx) => (
              <span
                key={idx}
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background:
                    idx === step
                      ? 'var(--color-primary)'
                      : 'var(--color-border-medium)',
                }}
              />
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
            {step > 0 && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setStep((s) => s - 1)}
              >
                {t(locale, 'tutorialBack')}
              </button>
            )}
            {isLast && canOpenSidebar ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  onClose();
                  onOpenSidebar();
                }}
              >
                {t(locale, 'openSidebar')}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (isLast) onClose();
                  else setStep((s) => s + 1);
                }}
              >
                {isLast ? t(locale, 'tutorialStart') : t(locale, 'tutorialNext')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
