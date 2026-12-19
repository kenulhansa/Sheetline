import { getApiKeySource } from '../services/gemini';

export const DAILY_FREE_CREDITS = 7;

const CREDITS_STORAGE_KEY = 'sheetline_daily_credits';

export interface CreditState {
  date: string;
  used: number;
}

export function getTodayDateString(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function saveCreditState(state: CreditState): void {
  try {
    localStorage.setItem(CREDITS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage write errors (e.g. private browsing or restricted storage).
  }
}

export function getCreditState(): CreditState {
  const today = getTodayDateString();
  try {
    const raw = localStorage.getItem(CREDITS_STORAGE_KEY);
    if (!raw) return { date: today, used: 0 };

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      const resetState = { date: today, used: 0 };
      saveCreditState(resetState);
      return resetState;
    }

    const record = parsed as Partial<CreditState>;
    if (record.date !== today) {
      const resetState = { date: today, used: 0 };
      saveCreditState(resetState);
      return resetState;
    }

    const used =
      typeof record.used === 'number' && Number.isFinite(record.used) && record.used >= 0
        ? Math.floor(record.used)
        : 0;
    return { date: today, used };
  } catch {
    return { date: today, used: 0 };
  }
}

export function getRemainingCredits(): number {
  const { used } = getCreditState();
  return Math.max(0, DAILY_FREE_CREDITS - used);
}

export function hasRemainingCredits(
  hasCustomApiKey: boolean = getApiKeySource() === 'byok'
): boolean {
  if (hasCustomApiKey) return true;
  return getCreditState().used < DAILY_FREE_CREDITS;
}

/**
 * Counts 1 credit toward today's free allowance unless a custom BYOK API key is active.
 */
export function consumeCredit(
  hasCustomApiKey: boolean = getApiKeySource() === 'byok'
): CreditState {
  const current = getCreditState();
  if (hasCustomApiKey) {
    return current;
  }
  const next: CreditState = {
    date: current.date,
    used: current.used + 1,
  };
  saveCreditState(next);
  return next;
}

export function getCreditLimitMessage(): string {
  return `Today's ${DAILY_FREE_CREDITS} free credits are used. Enter your Gemini API key to continue.`;
}
