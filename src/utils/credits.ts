export const DAILY_FREE_CREDITS = 7;

const CREDITS_STORAGE_KEY = 'sheetline_daily_credits';

export interface DailyCreditUsage {
  date: string;
  used: number;
}

export function getTodayDateString(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDailyCreditUsage(): DailyCreditUsage {
  const today = getTodayDateString();
  try {
    const raw = localStorage.getItem(CREDITS_STORAGE_KEY);
    if (!raw) return { date: today, used: 0 };

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { date: today, used: 0 };
    }

    const record = parsed as Partial<DailyCreditUsage>;
    if (record.date !== today) {
      return { date: today, used: 0 };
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

function saveDailyCreditUsage(usage: DailyCreditUsage): void {
  try {
    localStorage.setItem(CREDITS_STORAGE_KEY, JSON.stringify(usage));
  } catch {
    // Ignore storage write errors (e.g. private browsing or restricted storage).
  }
}

export function getRemainingFreeCredits(): number {
  const { used } = getDailyCreditUsage();
  return Math.max(0, DAILY_FREE_CREDITS - used);
}

export function hasRemainingFreeCredits(hasCustomApiKey = false): boolean {
  if (hasCustomApiKey) return true;
  return getDailyCreditUsage().used < DAILY_FREE_CREDITS;
}

/**
 * Counts 1 credit toward today's free allowance unless a custom BYOK API key is active.
 */
export function consumeFreeCredit(hasCustomApiKey = false): DailyCreditUsage {
  const current = getDailyCreditUsage();
  if (hasCustomApiKey) {
    return current;
  }
  const next: DailyCreditUsage = {
    date: current.date,
    used: current.used + 1,
  };
  saveDailyCreditUsage(next);
  return next;
}

export function getCreditLimitMessage(): string {
  return `Today's ${DAILY_FREE_CREDITS} free credits are used. A Gemini API key is required to continue.`;
}
