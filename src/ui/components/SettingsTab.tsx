import { Bug, CircleHelp, ExternalLink, Globe, MessageCircle, Moon, ShieldCheck, Sun, Trash2 } from 'lucide-react';
import { formatBytes } from '../../shared/format';
import { t } from '../../shared/i18n';
import type { Locale, ThemeMode } from '../../shared/types';

export function SettingsTab({
  locale,
  theme,
  widgetEnabled,
  pdpAutoSelectTopVariant,
  gridBadgesEnabled,
  affiliateEnabled,
  affiliateConsentAccepted,
  affiliateAutoPdpEnabled,
  affiliateCompareEnabled,
  affiliateRelatedEnabled,
  storageUsed,
  storageQuota,
  clearingCache,
  onSetLocale,
  onToggleTheme,
  onToggleWidget,
  onTogglePdpAutoSelect,
  onToggleGridBadges,
  onToggleAffiliateEnabled,
  onToggleAffiliateConsent,
  onToggleAffiliateAutoPdp,
  onToggleAffiliateCompare,
  onToggleAffiliateRelated,
  onClearCache,
  onOpenDebug,
  onOpenTutorial,
}: {
  locale: Locale;
  theme: ThemeMode;
  widgetEnabled: boolean;
  pdpAutoSelectTopVariant: boolean;
  gridBadgesEnabled: boolean;
  affiliateEnabled: boolean;
  affiliateConsentAccepted: boolean;
  affiliateAutoPdpEnabled: boolean;
  affiliateCompareEnabled: boolean;
  affiliateRelatedEnabled: boolean;
  storageUsed: number;
  storageQuota: number;
  clearingCache: boolean;
  onSetLocale: (locale: Locale) => void;
  onToggleTheme: () => void;
  onToggleWidget: () => void;
  onTogglePdpAutoSelect: () => void;
  onToggleGridBadges: () => void;
  onToggleAffiliateEnabled: () => void;
  onToggleAffiliateConsent: () => void;
  onToggleAffiliateAutoPdp: () => void;
  onToggleAffiliateCompare: () => void;
  onToggleAffiliateRelated: () => void;
  onClearCache: () => void;
  onOpenDebug: () => void;
  onOpenTutorial: () => void;
}) {
  const pct =
    storageQuota > 0 ? Math.min(100, (storageUsed / storageQuota) * 100) : 0;

  return (
    <div className="settings-list">
      <div className="setting-card">
        <div className="setting-row">
          <span>{t(locale, 'languageLabel')}</span>
          <div className="locale-switcher" role="radiogroup">
            <button
              type="button"
              className={`locale-btn ${locale === 'vi' ? 'active' : ''}`}
              onClick={() => onSetLocale('vi')}
            >
              VI
            </button>
            <button
              type="button"
              className={`locale-btn ${locale === 'en' ? 'active' : ''}`}
              onClick={() => onSetLocale('en')}
            >
              EN
            </button>
          </div>
        </div>

        <div className="setting-row">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {theme === 'dark' ? <Moon size={14} /> : <Sun size={14} />}
            {t(locale, 'darkMode')}
          </span>
          <button
            type="button"
            className="switch-btn"
            role="switch"
            aria-checked={theme === 'dark'}
            aria-label={t(locale, 'darkModeToggle')}
            onClick={onToggleTheme}
          />
        </div>

        <div className="setting-row">
          <span>{t(locale, 'widgetEnable')}</span>
          <button
            type="button"
            className="switch-btn"
            role="switch"
            aria-checked={widgetEnabled}
            aria-label={t(locale, 'widgetEnable')}
            onClick={onToggleWidget}
          />
        </div>

        <div className="setting-row">
          <span>{t(locale, 'pdpAutoSelectLabel')}</span>
          <button
            type="button"
            className="switch-btn"
            role="switch"
            aria-checked={pdpAutoSelectTopVariant}
            aria-label={t(locale, 'pdpAutoSelectLabel')}
            onClick={onTogglePdpAutoSelect}
          />
        </div>

        <div className="setting-row">
          <span>{t(locale, 'gridBadgesEnable')}</span>
          <button
            type="button"
            className="switch-btn"
            role="switch"
            aria-checked={gridBadgesEnabled}
            aria-label={t(locale, 'gridBadgesEnable')}
            onClick={onToggleGridBadges}
          />
        </div>
      </div>

      <div className="setting-card">
        <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 4 }}>
          {t(locale, 'affSettingsTitle')}
        </div>
        <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginBottom: 8 }}>
          {t(locale, 'affSettingsDesc')}
        </div>

        <div className="setting-row">
          <span>{t(locale, 'affEnableToggle')}</span>
          <button
            type="button"
            className="switch-btn"
            role="switch"
            aria-checked={affiliateEnabled}
            aria-label={t(locale, 'affEnableToggle')}
            onClick={onToggleAffiliateEnabled}
          />
        </div>

        <div className="setting-row">
          <span>{t(locale, 'affAutoPdpToggle')}</span>
          <button
            type="button"
            className="switch-btn"
            role="switch"
            aria-checked={affiliateAutoPdpEnabled}
            aria-label={t(locale, 'affAutoPdpToggle')}
            onClick={onToggleAffiliateAutoPdp}
          />
        </div>

        <div className="setting-row">
          <span>{t(locale, 'affCompareToggle')}</span>
          <button
            type="button"
            className="switch-btn"
            role="switch"
            aria-checked={affiliateCompareEnabled}
            aria-label={t(locale, 'affCompareToggle')}
            onClick={onToggleAffiliateCompare}
          />
        </div>

        <div className="setting-row">
          <span>{t(locale, 'affRelatedToggle')}</span>
          <button
            type="button"
            className="switch-btn"
            role="switch"
            aria-checked={affiliateRelatedEnabled}
            aria-label={t(locale, 'affRelatedToggle')}
            onClick={onToggleAffiliateRelated}
          />
        </div>

        <div className="setting-row">
          <span>{t(locale, 'affConsentToggle')}</span>
          <button
            type="button"
            className="switch-btn"
            role="switch"
            aria-checked={affiliateConsentAccepted}
            aria-label={t(locale, 'affConsentToggle')}
            onClick={onToggleAffiliateConsent}
          />
        </div>
      </div>

      <div className="setting-card">
        <div className="setting-row">
          <span>{t(locale, 'storageUsedLabel')}</span>
          <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
            {formatBytes(storageUsed)} / {formatBytes(storageQuota)} (
            {pct.toFixed(1)}%)
          </span>
        </div>
        <div className="budget-bar">
          <div className="budget-fill" style={{ width: `${pct}%` }} />
        </div>
        <button
          type="button"
          className="btn btn-danger-outline"
          disabled={clearingCache}
          onClick={onClearCache}
        >
          <Trash2 size={13} />
          {clearingCache
            ? t(locale, 'clearingCache')
            : t(locale, 'clearCache')}
        </button>
      </div>

      <div className="setting-card">
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ flex: 1 }}
            onClick={onOpenTutorial}
          >
            <CircleHelp size={13} />
            {t(locale, 'showTutorialBtn')}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ flex: 1 }}
            onClick={onOpenDebug}
          >
            <Bug size={13} />
            {t(locale, 'debugButton')}
          </button>
        </div>
      </div>

      <div className="author-card">
        <div className="author-head">
          <img
            src="icon/48.png"
            alt={t(locale, 'aboutAuthorName')}
            className="author-badge-logo"
          />
          <div>
            <div className="author-name">
              {t(locale, 'aboutAuthorName')}
            </div>
            <div className="author-role">
              {t(locale, 'aboutAuthorRole')} · theloi.io.vn
            </div>
          </div>
        </div>
        <p className="author-bio">{t(locale, 'aboutAuthorBio')}</p>
        <div className="contact-grid">
          <a
            href="https://theloi.io.vn/"
            target="_blank"
            rel="noopener noreferrer"
            className="contact-pill primary"
          >
            <Globe size={12} />
            {t(locale, 'aboutWebsite')}
            <ExternalLink size={10} />
          </a>
          <a
            href="https://zalo.me/0963159294"
            target="_blank"
            rel="noopener noreferrer"
            className="contact-pill"
          >
            <MessageCircle size={12} />
            {t(locale, 'aboutZalo')}
            <ExternalLink size={10} />
          </a>
          <a
            href="https://t.me/theloi194"
            target="_blank"
            rel="noopener noreferrer"
            className="contact-pill"
          >
            {t(locale, 'aboutTelegram')}
            <ExternalLink size={10} />
          </a>
          <a
            href="https://github.com/lowji194"
            target="_blank"
            rel="noopener noreferrer"
            className="contact-pill"
          >
            {t(locale, 'aboutGithub')}
            <ExternalLink size={10} />
          </a>
          <a
            href="https://www.facebook.com/lowji194/"
            target="_blank"
            rel="noopener noreferrer"
            className="contact-pill"
          >
            {t(locale, 'aboutFacebook')}
            <ExternalLink size={10} />
          </a>
          <a
            href="https://blog.theloi.io.vn/"
            target="_blank"
            rel="noopener noreferrer"
            className="contact-pill"
          >
            {t(locale, 'aboutBlog')}
            <ExternalLink size={10} />
          </a>
          <a
            href="https://theloi.io.vn/privacy-policy/"
            target="_blank"
            rel="noopener noreferrer"
            className="contact-pill"
          >
            <ShieldCheck size={12} />
            {t(locale, 'aboutPrivacy')}
            <ExternalLink size={10} />
          </a>
        </div>
      </div>
    </div>
  );
}
