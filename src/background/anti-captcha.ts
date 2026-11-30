import {
  ANTI_CAPTCHA_COOLDOWN_FORBIDDEN_MS,
  ANTI_CAPTCHA_COOLDOWN_RATELIMIT_MS,
} from '../shared/constants';
import type { AntiCaptchaCooldownState, ApiErrorCode } from '../shared/types';

const COOLDOWN_STORAGE_KEY = 'antiCaptchaCooldown';

interface StoredCooldown {
  untilMs: number;
  reasonCode: ApiErrorCode;
  source: string;
}

export async function getAntiCaptchaState(): Promise<AntiCaptchaCooldownState> {
  try {
    const res = await chrome.storage.local.get(COOLDOWN_STORAGE_KEY);
    const saved = res[COOLDOWN_STORAGE_KEY] as StoredCooldown | undefined;
    if (!saved || typeof saved.untilMs !== 'number') {
      return { active: false, untilMs: null, remainingMs: 0 };
    }
    const remaining = saved.untilMs - Date.now();
    if (remaining <= 0) {
      await chrome.storage.local.remove(COOLDOWN_STORAGE_KEY);
      return { active: false, untilMs: null, remainingMs: 0 };
    }
    return {
      active: true,
      untilMs: saved.untilMs,
      remainingMs: remaining,
      reasonCode: saved.reasonCode,
      source: saved.source,
    };
  } catch {
    return { active: false, untilMs: null, remainingMs: 0 };
  }
}

export async function tripAntiCaptchaCooldown(
  reasonCode: ApiErrorCode,
  source: string
): Promise<AntiCaptchaCooldownState> {
  const duration =
    reasonCode === 'RATE_LIMIT'
      ? ANTI_CAPTCHA_COOLDOWN_RATELIMIT_MS
      : ANTI_CAPTCHA_COOLDOWN_FORBIDDEN_MS;
  const now = Date.now();
  const current = await getAntiCaptchaState();
  const targetUntil = Math.max(current.untilMs ?? 0, now + duration);
  const next: StoredCooldown = {
    untilMs: targetUntil,
    reasonCode,
    source,
  };
  await chrome.storage.local.set({ [COOLDOWN_STORAGE_KEY]: next }).catch(() => {});
  return {
    active: true,
    untilMs: targetUntil,
    remainingMs: Math.max(0, targetUntil - now),
    reasonCode,
    source,
  };
}

export async function clearAntiCaptchaCooldown(): Promise<AntiCaptchaCooldownState> {
  await chrome.storage.local.remove(COOLDOWN_STORAGE_KEY).catch(() => {});
  return { active: false, untilMs: null, remainingMs: 0 };
}
