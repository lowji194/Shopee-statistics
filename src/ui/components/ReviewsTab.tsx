import { useCallback, useEffect, useState } from 'react';
import {
  FileJson,
  FileSpreadsheet,
  Loader2,
  MessageSquareText,
  Search,
  ShieldAlert,
  Sparkles,
  Square,
  Star,
} from 'lucide-react';
import {
  exportReviewsCSV,
  exportReviewsJSON,
  exportVariantStatsCSV,
} from '../../shared/export';
import { formatDate, parseProductUrl } from '../../shared/format';
import { t, type TranslationKey } from '../../shared/i18n';
import { requestChatGptReviewAnalysis, sendMessage } from '../../shared/messaging';
import type {
  Locale,
  ReviewPurchaseAudit,
  ReviewScanProgress,
  ReviewScanResult,
} from '../../shared/types';

function AuditSummaryCard({
  audit,
  locale,
}: {
  audit: ReviewPurchaseAudit;
  locale: Locale;
}) {
  const verdictLabel =
    audit.verdict === 'buy'
      ? t(locale, 'auditVerdictBuy')
      : audit.verdict === 'avoid'
      ? t(locale, 'auditVerdictAvoid')
      : t(locale, 'auditVerdictCaution');

  const seedingLabel =
    audit.seedingRiskLevel === 'high'
      ? t(locale, 'auditSeedingHigh', audit.seedingRiskScore)
      : audit.seedingRiskLevel === 'moderate'
      ? t(locale, 'auditSeedingModerate', audit.seedingRiskScore)
      : t(locale, 'auditSeedingLow', audit.seedingRiskScore);

  const seedingTone =
    audit.seedingRiskLevel === 'high'
      ? 'danger'
      : audit.seedingRiskLevel === 'moderate'
      ? 'warning'
      : 'success';

  const ringColor =
    audit.verdictTone === 'success'
      ? '#16a34a'
      : audit.verdictTone === 'danger'
      ? '#dc2626'
      : '#d97706';

  const maxTopicCount = Math.max(
    1,
    ...audit.prosTopics.map((x) => x.count),
    ...audit.consTopics.map((x) => x.count)
  );

  return (
    <div className="audit-card">
      <div className={`audit-hero tone-${audit.verdictTone}`}>
        <div
          className="audit-ring-outer"
          style={{
            background: `conic-gradient(${ringColor} ${
              audit.overallScore * 3.6
            }deg, var(--color-border) 0deg)`,
          }}
        >
          <div className="audit-ring-inner" style={{ color: ringColor }}>
            <span>{audit.overallScore}</span>
            <span style={{ fontSize: 9, fontWeight: 600, color: 'var(--color-text-muted)' }}>
              /100
            </span>
          </div>
        </div>
        <div className="audit-hero-meta">
          <div className="audit-hero-badges">
            <span className={`audit-badge-solid tone-${audit.verdictTone}`}>
              {verdictLabel}
            </span>
            <span className={`badge tone-${seedingTone}`}>{seedingLabel}</span>
            {audit.avgStarOverall > 0 && (
              <span className="badge tone-info">
                {audit.avgStarOverall.toFixed(2)}★ · {audit.badStarPct}% 1-2★
              </span>
            )}
          </div>
          <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
            {t(
              locale,
              'auditCoverageLabel',
              audit.scannedCount.toLocaleString(),
              audit.target45Count.toLocaleString(),
              audit.coveragePct
            )}
          </div>
        </div>
      </div>

      <div className="audit-grid">
        <div className="audit-tile">
          <div className="audit-tile-lbl">{t(locale, 'auditMetricDup')}</div>
          <div
            className={`audit-tile-val ${
              audit.seedingMetrics.duplicateCommentCount === 0
                ? 'tone-success'
                : audit.seedingMetrics.duplicateCommentPct >= 15
                ? 'tone-danger'
                : 'tone-warning'
            }`}
          >
            {audit.seedingMetrics.duplicateCommentCount} ({audit.seedingMetrics.duplicateCommentPct}%)
          </div>
        </div>
        <div className="audit-tile">
          <div className="audit-tile-lbl">{t(locale, 'auditMetricLowEffort')}</div>
          <div
            className={`audit-tile-val ${
              audit.seedingMetrics.lowEffortPct >= 65
                ? 'tone-danger'
                : audit.seedingMetrics.lowEffortPct >= 35
                ? 'tone-warning'
                : ''
            }`}
          >
            {audit.seedingMetrics.lowEffortPct}%
          </div>
        </div>
        <div className="audit-tile">
          <div className="audit-tile-lbl">{t(locale, 'auditMetricBurst')}</div>
          <div
            className={`audit-tile-val ${
              audit.seedingMetrics.peakDaySharePct >= 28 && audit.scannedCount >= 20
                ? 'tone-danger'
                : ''
            }`}
          >
            {audit.seedingMetrics.peakDayCount} ({audit.seedingMetrics.peakDaySharePct}%)
          </div>
        </div>
        <div className="audit-tile">
          <div className="audit-tile-lbl">{t(locale, 'auditMetricMedia')}</div>
          <div
            className={`audit-tile-val ${
              audit.withMediaPct >= 15 ? 'tone-success' : 'tone-warning'
            }`}
          >
            {audit.withMediaPct}%
          </div>
        </div>
        <div className="audit-tile">
          <div className="audit-tile-lbl">{t(locale, 'auditMetricImagesDup')}</div>
          <div
            className={`audit-tile-val ${
              audit.seedingMetrics.reusedImageCount > 0 ? 'tone-danger' : 'tone-success'
            }`}
          >
            {audit.seedingMetrics.reusedImageCount}
          </div>
        </div>
        <div className="audit-tile">
          <div className="audit-tile-lbl">{t(locale, 'auditMetricReply')}</div>
          <div
            className={`audit-tile-val ${
              audit.sellerReplyRatePct >= 40 ? 'tone-success' : ''
            }`}
          >
            {audit.sellerReplyRatePct}%
          </div>
        </div>
      </div>

      <div className="audit-signals">
        {[...audit.priceSignals, ...audit.signals].map((sig, idx) => (
          <div key={idx} className={`audit-sig tone-${sig.tone}`}>
            {t(locale, sig.key as TranslationKey, ...(sig.params ?? []))}
          </div>
        ))}
      </div>

      {(audit.prosTopics.length > 0 || audit.consTopics.length > 0) && (
        <div className="audit-topics-cols">
          <div className="audit-topic-box pros">
            <div className="audit-topic-title" style={{ color: 'var(--tone-success-fg)' }}>
              {t(locale, 'auditProsTitle')}
            </div>
            <div className="audit-topic-chips">
              {audit.prosTopics.length === 0 ? (
                <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>—</span>
              ) : (
                audit.prosTopics.map((tp) => (
                  <div key={tp.topicKey} style={{ fontSize: 11 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                      <span>{t(locale, tp.topicKey as TranslationKey)}</span>
                      <span style={{ color: 'var(--tone-success-fg)' }}>{tp.count}</span>
                    </div>
                    <div className="variant-bar-bg">
                      <div
                        className="variant-bar-fill"
                        style={{
                          width: `${Math.max(8, Math.round((tp.count / maxTopicCount) * 100))}%`,
                          background: '#16a34a',
                        }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="audit-topic-box cons">
            <div className="audit-topic-title" style={{ color: 'var(--tone-danger-fg)' }}>
              {t(locale, 'auditConsTitle')}
            </div>
            <div className="audit-topic-chips">
              {audit.consTopics.length === 0 ? (
                <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>—</span>
              ) : (
                audit.consTopics.map((tp) => (
                  <div key={tp.topicKey} style={{ fontSize: 11 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                      <span>{t(locale, tp.topicKey as TranslationKey)}</span>
                      <span style={{ color: 'var(--tone-danger-fg)' }}>{tp.count}</span>
                    </div>
                    <div className="variant-bar-bg">
                      <div
                        className="variant-bar-fill"
                        style={{
                          width: `${Math.max(8, Math.round((tp.count / maxTopicCount) * 100))}%`,
                          background: '#dc2626',
                        }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {audit.notableReviews.caveats4Star.length > 0 && (
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4, color: 'var(--tone-warning-fg)' }}>
            {t(locale, 'auditQuotes4Title')}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {audit.notableReviews.caveats4Star.slice(0, 3).map((q, idx) => (
              <div key={idx} className="audit-quote">
                <div className="audit-quote-meta">
                  {q.ratingStar}★ · {q.author} {q.variant ? `· ${q.variant}` : ''}{' '}
                  {q.date ? `· ${formatDate(Math.floor(new Date(q.date).getTime() / 1000), locale)}` : ''}
                </div>
                <div style={{ whiteSpace: 'pre-line' }}>{q.comment}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {audit.notableReviews.suspiciousSamples.length > 0 && (
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4, color: 'var(--tone-danger-fg)' }}>
            {t(locale, 'auditQuotesSusTitle')}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {audit.notableReviews.suspiciousSamples.slice(0, 2).map((q, idx) => (
              <div key={idx} className="audit-quote danger">
                <div className="audit-quote-meta">
                  {q.ratingStar}★ · {q.reason}
                </div>
                <div style={{ whiteSpace: 'pre-line' }}>{q.comment}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ReviewsTab({
  locale,
  reviewProgress,
  reviewResult,
  onClearResult,
}: {
  locale: Locale;
  reviewProgress: ReviewScanProgress | null;
  reviewResult: ReviewScanResult | null;
  onClearResult: () => void;
}) {
  const [urlInput, setUrlInput] = useState('');
  const [starFilter, setStarFilter] = useState(0);
  const [needsMedia, setNeedsMedia] = useState(false);
  const [needsComment, setNeedsComment] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [aiCopiedMsg, setAiCopiedMsg] = useState('');
  const [aiNoteUrl, setAiNoteUrl] = useState('');
  const [aiLaunching, setAiLaunching] = useState(false);
  const [activeTabUrl, setActiveTabUrl] = useState<string | null>(null);

  const queryActiveTab = useCallback(async () => {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const u = tabs[0]?.url ?? null;
      setActiveTabUrl(u && parseProductUrl(u) ? u : null);
    } catch {
      setActiveTabUrl(null);
    }
  }, []);

  useEffect(() => {
    void queryActiveTab();
  }, [queryActiveTab]);

  useEffect(() => {
    if (!reviewResult) return;
    setScanning(false);
    if (reviewResult.phase === 'error') {
      if (reviewResult.errorCode === 'LOGIN_REQUIRED') {
        setErrorMsg(t(locale, 'errorLoginRequired'));
      } else if (
        reviewResult.errorCode === 'FORBIDDEN' ||
        reviewResult.errorCode === 'RATE_LIMIT'
      ) {
        setErrorMsg(t(locale, 'errorForbidden'));
      } else {
        setErrorMsg(
          t(
            locale,
            'reviewExportFailed',
            reviewResult.errorMessage ?? reviewResult.errorCode ?? ''
          )
        );
      }
    }
  }, [reviewResult, locale]);

  const effectiveUrl = urlInput.trim() || activeTabUrl || '';
  const isValidUrl = parseProductUrl(urlInput) !== null;
  const canRunEffective = parseProductUrl(effectiveUrl) !== null;

  const handleStart = async (fullAuditMode = false) => {
    const targetUrl = fullAuditMode ? effectiveUrl : urlInput.trim();
    if (scanning || parseProductUrl(targetUrl) === null) return;
    if (fullAuditMode && !urlInput.trim() && activeTabUrl) {
      setUrlInput(activeTabUrl);
    }
    setErrorMsg('');
    setAiCopiedMsg('');
    onClearResult();
    setScanning(true);
    const res = await sendMessage('startReviewScan', {
      url: targetUrl,
      starFilter: fullAuditMode ? 5 : starFilter,
      needsMedia: fullAuditMode ? false : needsMedia,
      needsComment: fullAuditMode ? false : needsComment,
      ...(fullAuditMode ? { starFilters: [1, 2, 3, 4, 5], proAnalyze: true } : {}),
    });
    if (!res.started) {
      setScanning(false);
      setErrorMsg(
        res.reason === 'invalid_url'
          ? t(locale, 'reviewExportInvalidUrl')
          : t(locale, 'reviewExportFailed', res.reason ?? '')
      );
    }
  };

  const handleStop = async () => {
    if (!scanning) return;
    await sendMessage('abortReviewScan', undefined);
  };

  const progressPct =
    reviewProgress && reviewProgress.total > 0
      ? Math.min(100, Math.round((reviewProgress.fetched / reviewProgress.total) * 100))
      : 0;

  return (
    <div>
      <p
        style={{
          fontSize: 12,
          color: 'var(--color-text-secondary)',
          marginBottom: 10,
        }}
      >
        {t(locale, 'reviewExportDesc')}
      </p>

      <div className="input-row">
        <input
          type="url"
          className="input-sm"
          placeholder={t(locale, 'reviewExportUrlPlaceholder')}
          value={urlInput}
          disabled={scanning}
          onChange={(e) => setUrlInput(e.target.value)}
        />
        <button
          type="button"
          className="btn btn-ghost"
          disabled={!activeTabUrl || scanning}
          title={
            activeTabUrl
              ? t(locale, 'reviewExportUseActiveTab')
              : t(locale, 'reviewExportActiveTabNotPdp')
          }
          onClick={() => activeTabUrl && setUrlInput(activeTabUrl)}
        >
          {t(locale, 'reviewExportUseActiveTab')}
        </button>
      </div>

      <div className="filter-row">
        <label className="check-label">
          <span>{t(locale, 'reviewExportFilterStar')}</span>
          <select
            className="select-sm"
            disabled={scanning}
            value={starFilter}
            onChange={(e) => setStarFilter(Number(e.target.value))}
          >
            <option value={0}>{t(locale, 'reviewExportFilterAll')}</option>
            <option value={5}>{t(locale, 'reviewExportFilterStarN', 5)}</option>
            <option value={4}>{t(locale, 'reviewExportFilterStarN', 4)}</option>
            <option value={3}>{t(locale, 'reviewExportFilterStarN', 3)}</option>
            <option value={2}>{t(locale, 'reviewExportFilterStarN', 2)}</option>
            <option value={1}>{t(locale, 'reviewExportFilterStarN', 1)}</option>
          </select>
        </label>

        <label className="check-label">
          <input
            type="checkbox"
            disabled={scanning}
            checked={needsMedia}
            onChange={(e) => setNeedsMedia(e.target.checked)}
          />
          <span>{t(locale, 'reviewExportOnlyMedia')}</span>
        </label>

        <label className="check-label">
          <input
            type="checkbox"
            disabled={scanning}
            checked={needsComment}
            onChange={(e) => setNeedsComment(e.target.checked)}
          />
          <span>{t(locale, 'reviewExportOnlyComment')}</span>
        </label>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
        {scanning ? (
          <button
            type="button"
            className="btn btn-danger btn-block"
            onClick={handleStop}
          >
            <Square size={13} />
            {t(locale, 'auditBtnStop')}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={!canRunEffective}
              onClick={() => void handleStart(true)}
            >
              <ShieldAlert size={14} />
              {t(locale, 'auditBtnRunFull45')}
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-block"
              disabled={!isValidUrl}
              onClick={() => void handleStart(false)}
            >
              <Search size={14} />
              {t(locale, 'reviewExportStart')}
            </button>
          </>
        )}
      </div>

      {scanning && reviewProgress && (
        <div className="progress-box">
          <div className="progress-bar">
            <div
              className={`progress-fill ${
                reviewProgress.total > 0 ? '' : 'indeterminate'
              }`}
              style={
                reviewProgress.total > 0
                  ? { width: `${progressPct}%` }
                  : undefined
              }
            />
          </div>
          <div className="progress-text">
            <Loader2 size={13} className="spin" />
            <span>
              {reviewProgress.total > 0
                ? t(
                    locale,
                    'reviewExportProgress',
                    reviewProgress.fetched,
                    reviewProgress.total
                  )
                : t(
                    locale,
                    'reviewExportProgressUnknown',
                    reviewProgress.fetched
                  )}
            </span>
          </div>
        </div>
      )}

      {errorMsg && <div className="banner tone-danger">{errorMsg}</div>}

      {!scanning && reviewResult && reviewResult.phase !== 'error' && (
        <div>
          <div className="banner tone-info" style={{ marginBottom: 10 }}>
            <div className="banner-row">
              <MessageSquareText size={15} />
              <strong>
                {reviewResult.phase === 'aborted'
                  ? t(locale, 'reviewExportAborted', reviewResult.reviews.length)
                  : t(locale, 'reviewExportDone', reviewResult.reviews.length)}
              </strong>
            </div>
          </div>

          {reviewResult.audit && (
            <AuditSummaryCard audit={reviewResult.audit} locale={locale} />
          )}

          {reviewResult.reviews.length === 0 ? (
            <div className="empty-state">{t(locale, 'reviewExportEmpty')}</div>
          ) : (
            <>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 6,
                  marginBottom: 12,
                }}
              >
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ fontSize: 11, padding: '6px 8px' }}
                  onClick={() =>
                    exportReviewsCSV(
                      reviewResult.reviews,
                      reviewResult.itemId,
                      locale
                    )
                  }
                >
                  <FileSpreadsheet size={13} />
                  {t(locale, 'reviewExportCsv')}
                </button>
                {reviewResult.audit ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={aiLaunching}
                    style={{
                      fontSize: 11,
                      padding: '6px 8px',
                      background: 'linear-gradient(135deg, #6366f1, #0ea5e9)',
                      color: '#fff',
                      borderColor: 'transparent',
                      opacity: aiLaunching ? 0.72 : 1,
                    }}
                    onClick={() => {
                      if (aiLaunching) return;
                      const title =
                        reviewResult.productTitle || `Shopee Item #${reviewResult.itemId}`;
                      setAiLaunching(true);
                      setAiNoteUrl('');
                      setAiCopiedMsg(t(locale, 'auditAiUploading'));
                      void requestChatGptReviewAnalysis({
                        title,
                        reviews: reviewResult.reviews,
                        summary: reviewResult.summary,
                        locale,
                      })
                        .then((res) => {
                          if (res.noteUrl) {
                            setAiNoteUrl(res.noteUrl);
                            setAiCopiedMsg(t(locale, 'auditAiNoteReady'));
                          } else if (res.provider === 'fallback') {
                            setAiCopiedMsg(t(locale, 'auditAiCopiedToast'));
                          } else {
                            setAiCopiedMsg('');
                          }
                        })
                        .finally(() => {
                          setAiLaunching(false);
                        });
                    }}
                  >
                    <Sparkles size={13} />
                    {aiLaunching ? t(locale, 'auditAiUploading') : t(locale, 'auditAiAnalyzeBtn')}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: 11, padding: '6px 8px' }}
                    onClick={() =>
                      exportReviewsJSON(
                        reviewResult.reviews,
                        reviewResult.variantStats,
                        reviewResult.itemId,
                        {
                          summary: reviewResult.summary,
                          audit: reviewResult.audit,
                        }
                      )
                    }
                  >
                    <FileJson size={13} />
                    {t(locale, 'reviewExportJson')}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ fontSize: 11, padding: '6px 8px' }}
                  disabled={reviewResult.variantStats.length === 0}
                  onClick={() =>
                    exportVariantStatsCSV(
                      reviewResult.variantStats,
                      reviewResult.itemId,
                      locale
                    )
                  }
                >
                  <FileSpreadsheet size={13} />
                  {t(locale, 'reviewExportVariantsCsv')}
                </button>
              </div>

              {aiCopiedMsg && (
                <div className="banner tone-info" style={{ marginBottom: 10 }}>
                  <div>{aiCopiedMsg}</div>
                  {aiNoteUrl && (
                    <a
                      href={aiNoteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'inherit', wordBreak: 'break-all', fontWeight: 600 }}
                    >
                      {aiNoteUrl}
                    </a>
                  )}
                </div>
              )}

              <div className="section-card">
                <div className="section-header">
                  <span className="section-title-group">
                    <Star size={14} />
                    {t(locale, 'reviewVariantStatsTitle')} (
                    {reviewResult.variantStats.length})
                  </span>
                </div>
                {reviewResult.variantStats.length === 0 ? (
                  <div className="empty-state">
                    {t(locale, 'reviewVariantEmpty')}
                  </div>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t(locale, 'reviewVariantCol')}</th>
                        <th>{t(locale, 'reviewAvgStarCol')}</th>
                        <th>{t(locale, 'reviewCountCol')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reviewResult.variantStats.map((row, idx) => (
                        <tr key={row.variant}>
                          <td>
                            <div style={{ fontWeight: idx === 0 ? 700 : 500 }}>
                              {row.variant}{' '}
                              {idx === 0 && (
                                <span
                                  className="badge tone-success"
                                  style={{ marginLeft: 4 }}
                                >
                                  {t(locale, 'reviewVariantTopBadge')}
                                </span>
                              )}
                            </div>
                            <div className="variant-bar-bg">
                              <div
                                className="variant-bar-fill"
                                style={{
                                  width: `${Math.min(100, row.percentage)}%`,
                                }}
                              />
                            </div>
                          </td>
                          <td>{row.avgRating.toFixed(1)}★</td>
                          <td>
                            <strong>{row.count}</strong>{' '}
                            <span
                              style={{
                                fontSize: 11,
                                color: 'var(--color-text-muted)',
                                fontWeight: 400,
                              }}
                            >
                              ({row.percentage.toFixed(1)}%)
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
