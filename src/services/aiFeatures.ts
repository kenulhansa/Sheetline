import type { PaperDocument } from '../types/sheet';
import { formatSheetText } from '../utils/formatSheetText';
import {
  DEFAULT_GEMINI_MODEL,
  getEffectiveApiKey,
  getEnvModel,
  getStoredModel,
  type RetryStatusInfo,
} from './gemini';

export type AIFeatureAction = 'explain_solve' | 'revision_notes' | 'mistake_check';

const BASE_RETRY_DELAY_MS = 1000;
const MAX_TRANSIENT_RETRIES = 3;
const AI_FEATURE_MAX_OUTPUT_TOKENS = 2048;

const SYSTEM_INSTRUCTION = `You are Sheetline AI, a concise Sri Lankan G.C.E. A/L & exam study assistant.
Follow these rules strictly:
1. Language: Match the language of the provided sheet (Sinhala, English, or mixed Sinhala-English). Preserve Sinhala Unicode characters, vowel signs (පිල්ලම්), and conjuncts accurately.
2. Accuracy & Grounding: Use ONLY the provided reconstructed sheet text. Never invent missing numbers, options, diagrams, or facts not supported by the sheet. If a question depends on an un-described diagram placeholder, state briefly that the figure is needed rather than guessing.
3. Formatting & Math:
   - Use clean, structured Markdown with clear section headings (e.g., \`### Q46\`, \`### Q47\`), bold labels (\`**Correct Option:**\`, \`**Steps:**\`), and concise \`- \` bullet points.
   - Use valid LaTeX delimiters: \`$...$\` for inline math and \`$$...$$\` on its own line for key displayed equations/fractions (e.g., \`$$\\frac{E_1}{E_2} = \\frac{3}{2 - 2^{1/3}}$$\`). Always close every \`$\` and \`$$\` delimiter cleanly.
   - Preserve exact chemical formulas, ion charges, Greek/math symbols, and units inside math or clean Unicode (e.g., \`$\\text{SO}_4^{2-}$\`, \`H₂O\`, \`m s⁻¹\`).
4. Tone & Brevity: Verify your algebra/answer silently before writing. Output ONLY the final clean answer — never include self-corrections, drafts, or stray conversational filler (e.g., no "Wait, ...", "Let me recheck...", "Here is...").`;

const ACTION_PROMPTS: Record<AIFeatureAction, string> = {
  explain_solve: `Task: Explain & Solve
Provide concise answers and clear step-by-step reasoning for the MCQs or questions in this sheet.
- Start each question with a heading: \`### Q46\` (use the exact question number from the sheet).
- Separate questions with a blank line.
- For MCQs: start with \`- **Correct Option:** (number/letter)\`, followed by \`- **Solution:**\` and 2–4 crisp bullet steps.
- For structured/calculation questions: show the key formula in \`$$...$$\`, concise working steps, and \`**Answer:**\` with units.
- Never write "Wait, ..." or think aloud; present only the verified final solution.`,

  revision_notes: `Task: Key Revision Notes
Summarize 5 to 8 crisp bullet points covering the essential formulas, definitions, laws, and core concepts tested in this sheet.
- Use \`### Key Concepts\` (or short topic headings) and concise \`- \` bullets.
- Highlight key terms in **bold** and write formulas using valid \`$...$\` or \`$$...$$\`.
- Include exact units, conditions, or standard equations where relevant.
- No intro/outro filler text.`,

  mistake_check: `Task: Mistake Check
Identify the key calculation traps, unit/sign pitfalls, common misconceptions, and A/L marking-scheme tips relevant to the questions in this sheet.
- Group under short \`###\` headings (or question headings like \`### Q46\`).
- Use concise \`- \` bullets with **bold** trap titles.
- Highlight easy-to-lose marks (units, significant figures, state symbols, vector signs, limiting conditions, or distractor options) using clean \`$...$\` math where helpful.
- No intro/outro filler text.`,
};

function getEffectiveModel(): string {
  return getStoredModel() || getEnvModel() || DEFAULT_GEMINI_MODEL;
}

function buildGenerateContentEndpoint(model: string): string {
  const safeModel = model.trim() || DEFAULT_GEMINI_MODEL;
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent`;
}

function computeRetryDelayMs(retryIndex: number): number {
  const exponentialMs = BASE_RETRY_DELAY_MS * 2 ** retryIndex;
  const jitterMs = Math.round(Math.random() * Math.min(500, exponentialMs * 0.25));
  return exponentialMs + jitterMs;
}

function isModelNotFoundError(status: number, apiStatus: string, message: string): boolean {
  if (status === 404) return true;
  if (apiStatus.toUpperCase() === 'NOT_FOUND') return true;
  return /\bnot[_\s-]?found\b|model.*not\s+found|is\s+not\s+found\s+for\s+api\s+version|does\s+not\s+exist/i.test(
    message
  );
}

function formatModelNotFoundError(model: string): string {
  const safeModel = model.trim() || DEFAULT_GEMINI_MODEL;
  return `Model "${safeModel}" was not found (404). Check the model name or your Gemini API key in Settings.`;
}

function isTransientHttpStatus(status: number): boolean {
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

function isTransientErrorMessage(apiStatus: string, message: string): boolean {
  const normalizedStatus = apiStatus.toUpperCase();
  if (normalizedStatus === 'UNAVAILABLE' || normalizedStatus === 'RESOURCE_EXHAUSTED') {
    return true;
  }
  return /unavailable|high demand|overloaded|rate limit|quota|resource_exhausted|try again|temporar|timeout|timed out|network|failed to fetch/i.test(
    message
  );
}

function shouldFallbackToDefaultModel(status: number, message: string): boolean {
  if (status === 400 && /model|unsupported/i.test(message) && !/not[_\s-]?found/i.test(message)) {
    return true;
  }
  return false;
}

function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  return err instanceof DOMException && err.name === 'AbortError';
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      window.clearTimeout(timerId);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timerId = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function readApiErrorInfo(
  response: Response
): Promise<{ message: string; apiStatus: string }> {
  let message = `Gemini API error (${response.status})`;
  let apiStatus = '';
  try {
    const errJson = (await response.clone().json()) as {
      error?: { message?: string; status?: string };
    };
    if (errJson?.error?.status) {
      apiStatus = errJson.error.status;
    }
    if (errJson?.error?.message) {
      message = errJson.error.message;
    } else if (apiStatus) {
      message = `${apiStatus} (${response.status})`;
    }
  } catch {
    // Keep default status message when error body is not JSON.
  }
  return { message, apiStatus };
}

function formatFinalApiError(status: number, apiStatus: string, message: string): string {
  const normalizedStatus = apiStatus.toUpperCase();
  if (
    status === 503 ||
    normalizedStatus === 'UNAVAILABLE' ||
    /unavailable|high demand|overloaded/i.test(message)
  ) {
    return 'Gemini is experiencing temporary high demand (503). Please retry in a moment or use your own API key.';
  }
  if (
    status === 429 ||
    normalizedStatus === 'RESOURCE_EXHAUSTED' ||
    /rate limit|quota|resource_exhausted/i.test(message)
  ) {
    return 'API rate limit reached (429). Please retry in a moment or use your own API key.';
  }
  return message;
}

async function postAIFeatureRequest(
  endpoint: string,
  apiKey: string,
  userPrompt: string,
  signal?: AbortSignal,
  maxOutputTokens: number | null = AI_FEATURE_MAX_OUTPUT_TOKENS
): Promise<Response> {
  const generationConfig: Record<string, unknown> = {
    temperature: 0.2,
  };
  if (maxOutputTokens !== null) {
    generationConfig.maxOutputTokens = maxOutputTokens;
  }

  return fetch(`${endpoint}?key=${encodeURIComponent(apiKey.trim())}`, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: SYSTEM_INSTRUCTION }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig,
    }),
  });
}

async function requestWithTransientRetry(
  model: string,
  endpoint: string,
  apiKey: string,
  userPrompt: string,
  signal?: AbortSignal,
  maxOutputTokens: number | null = AI_FEATURE_MAX_OUTPUT_TOKENS,
  onRetryStatus?: (info: RetryStatusInfo) => void
): Promise<{ response: Response; errorMessage: string }> {
  for (let retryIdx = 0; retryIdx <= MAX_TRANSIENT_RETRIES; retryIdx += 1) {
    let response: Response;
    try {
      response = await postAIFeatureRequest(
        endpoint,
        apiKey,
        userPrompt,
        signal,
        maxOutputTokens
      );
    } catch (err) {
      if (isAbortError(err, signal)) {
        throw err;
      }
      if (retryIdx < MAX_TRANSIENT_RETRIES) {
        const delayMs = computeRetryDelayMs(retryIdx);
        onRetryStatus?.({
          attempt: retryIdx + 1,
          maxRetries: MAX_TRANSIENT_RETRIES,
          delayMs,
        });
        await sleepWithAbort(delayMs, signal);
        continue;
      }
      throw new Error(
        'Network connection interrupted while contacting Gemini. Please retry or check your connection.'
      );
    }

    if (response.ok) {
      return { response, errorMessage: '' };
    }

    const { message: errorMessage, apiStatus } = await readApiErrorInfo(response);

    // Do not retry 404 / NOT_FOUND / model-not-found errors.
    if (isModelNotFoundError(response.status, apiStatus, errorMessage)) {
      throw new Error(formatModelNotFoundError(model));
    }

    const isTransient =
      isTransientHttpStatus(response.status) || isTransientErrorMessage(apiStatus, errorMessage);

    if (isTransient && retryIdx < MAX_TRANSIENT_RETRIES) {
      const delayMs = computeRetryDelayMs(retryIdx);
      onRetryStatus?.({
        attempt: retryIdx + 1,
        maxRetries: MAX_TRANSIENT_RETRIES,
        delayMs,
      });
      await sleepWithAbort(delayMs, signal);
      continue;
    }

    return {
      response,
      errorMessage: isTransient
        ? formatFinalApiError(response.status, apiStatus, errorMessage)
        : errorMessage,
    };
  }

  throw new Error('Gemini request failed after retries.');
}

function buildSheetPrompt(action: AIFeatureAction, doc: PaperDocument): string {
  const sheetText = formatSheetText(doc).trim();
  if (!sheetText) {
    throw new Error('The reconstructed sheet is empty. Add or extract content before running AI.');
  }

  return `${ACTION_PROMPTS[action]}

--- RECONSTRUCTED SHEET ---
${sheetText}`;
}

/**
 * Runs one of the three A/L study assistant actions strictly against the
 * already-reconstructed sheet text (never re-sending the paper image).
 */
export async function runSheetAIFeature(
  action: AIFeatureAction,
  doc: PaperDocument,
  options?: {
    apiKey?: string;
    model?: string;
    signal?: AbortSignal;
    onRetryStatus?: (info: RetryStatusInfo) => void;
  }
): Promise<string> {
  const resolvedKey = options?.apiKey?.trim() || getEffectiveApiKey();
  if (!resolvedKey) {
    throw new Error('Gemini API key is missing. Add your API key in Settings to continue.');
  }

  const userPrompt = buildSheetPrompt(action, doc);
  const primaryModel = options?.model?.trim() || getEffectiveModel();
  const candidateModels =
    primaryModel !== DEFAULT_GEMINI_MODEL
      ? [primaryModel, DEFAULT_GEMINI_MODEL]
      : [DEFAULT_GEMINI_MODEL];

  let response: Response | null = null;
  let lastErrorMessage = 'Gemini API error';

  for (let idx = 0; idx < candidateModels.length; idx += 1) {
    const model = candidateModels[idx];
    const endpoint = buildGenerateContentEndpoint(model);
    let { response: attempt, errorMessage } = await requestWithTransientRetry(
      model,
      endpoint,
      resolvedKey,
      userPrompt,
      options?.signal,
      AI_FEATURE_MAX_OUTPUT_TOKENS,
      options?.onRetryStatus
    );

    if (
      !attempt.ok &&
      attempt.status === 400 &&
      /maxOutputTokens|max_output_tokens/i.test(errorMessage)
    ) {
      const retryResult = await requestWithTransientRetry(
        model,
        endpoint,
        resolvedKey,
        userPrompt,
        options?.signal,
        null,
        options?.onRetryStatus
      );
      attempt = retryResult.response;
      errorMessage = retryResult.errorMessage;
    }

    if (attempt.ok) {
      response = attempt;
      break;
    }

    lastErrorMessage = errorMessage || `Gemini API error (${attempt.status})`;
    const hasFallback = idx < candidateModels.length - 1;
    if (!hasFallback || !shouldFallbackToDefaultModel(attempt.status, lastErrorMessage)) {
      throw new Error(lastErrorMessage);
    }
  }

  if (!response) {
    throw new Error(lastErrorMessage);
  }

  const payload = (await response.json()) as {
    candidates?: Array<{
      finishReason?: string;
      content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    }>;
    promptFeedback?: { blockReason?: string };
  };

  if (payload.promptFeedback?.blockReason) {
    throw new Error(`Gemini blocked this request (${payload.promptFeedback.blockReason}).`);
  }

  const candidate = payload.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  const textParts = parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text ?? '');
  const fallbackParts =
    textParts.length > 0
      ? textParts
      : parts.filter((p) => typeof p.text === 'string').map((p) => p.text ?? '');

  const output = fallbackParts.join('').trim();
  if (!output) {
    throw new Error('Gemini returned an empty response. Please try again.');
  }

  return output;
}
