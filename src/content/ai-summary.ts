export interface ThreadSummaryResult {
  text: string;
  source: 'on-device-ai' | 'extractive';
}

interface BuiltinSummarizerSession {
  summarize(input: string, options?: { context?: string }): Promise<string>;
}

interface BuiltinSummarizerApi {
  availability?: () => Promise<string>;
  capabilities?: () => Promise<{ available?: string }>;
  create: (options?: {
    type?: string;
    format?: string;
    length?: string;
  }) => Promise<BuiltinSummarizerSession>;
}

const MAX_CACHE = 60;
const MIN_WORDS_FOR_SINGLE_MSG = 140;
const summaryCache = new Map<string, ThreadSummaryResult>();

const GREETING_RE =
  /^(?:hi|hello|hey|dear|good\s+(?:morning|afternoon|evening)|greetings|thanks?\s+(?:for|everyone)|hope\s+you(?:'re|\s+are)|just\s+a\s+quick)/i;
const FOOTER_RE =
  /\b(unsubscribe|privacy policy|terms of service|all rights reserved|view in browser|confidentiality notice|do not reply|sent from my)\b/i;
const SIGNAL_RE =
  /\b(action required|please|confirm|deadline|due|tomorrow|today|attached|invoice|payment|approved|shipped|arriving|meeting|schedule|update|summary|decision|important|\$\d+|\d{1,2}:\d{2}\s*(?:am|pm)?|\?)\b/i;

function getBuiltinSummarizerApi(): BuiltinSummarizerApi | null {
  const g = globalThis as unknown as {
    Summarizer?: BuiltinSummarizerApi;
    ai?: { summarizer?: BuiltinSummarizerApi };
  };
  if (g.Summarizer && typeof g.Summarizer.create === 'function') {
    return g.Summarizer;
  }
  if (g.ai?.summarizer && typeof g.ai.summarizer.create === 'function') {
    return g.ai.summarizer;
  }
  return null;
}

let cachedSession: BuiltinSummarizerSession | null = null;
let sessionChecked = false;

async function getOnDeviceSession(): Promise<BuiltinSummarizerSession | null> {
  if (sessionChecked) return cachedSession;
  sessionChecked = true;

  const api = getBuiltinSummarizerApi();
  if (!api) return null;

  try {
    if (typeof api.availability === 'function') {
      const avail = await api.availability();
      if (avail === 'unavailable' || avail === 'no') return null;
    } else if (typeof api.capabilities === 'function') {
      const cap = await api.capabilities();
      if (!cap?.available || cap.available === 'no') return null;
    }
    cachedSession = await api.create({
      type: 'tldr',
      format: 'plain-text',
      length: 'short',
    });
    return cachedSession;
  } catch {
    return null;
  }
}

export function resetSummarizerStateForTests(): void {
  summaryCache.clear();
  cachedSession = null;
  sessionChecked = false;
}

/**
 * Clean, zero-dependency extractive 1-line summary fallback for long emails/threads
 * when Chromium's built-in on-device Summarizer API is unavailable.
 */
export function buildExtractiveTldr(plainText: string, maxChars = 175): string {
  const cleaned = plainText
    .replace(/^>.*$/gm, ' ')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  const rawSentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 24 && s.length <= 320);

  if (rawSentences.length === 0) {
    return cleaned.length > maxChars ? `${cleaned.slice(0, maxChars - 1).trimEnd()}…` : cleaned;
  }

  let bestSentence = rawSentences[0];
  let bestScore = -Infinity;

  rawSentences.slice(0, 18).forEach((sentence, idx) => {
    let score = 0;
    if (idx === 0) score += 2;
    if (idx === 1) score += 2.5;
    if (idx <= 4) score += 1;
    if (GREETING_RE.test(sentence)) score -= 5;
    if (FOOTER_RE.test(sentence)) score -= 8;
    if (SIGNAL_RE.test(sentence)) score += 4;
    if (sentence.length >= 45 && sentence.length <= 165) score += 2;

    if (score > bestScore) {
      bestScore = score;
      bestSentence = sentence;
    }
  });

  if (bestSentence.length <= maxChars) return bestSentence;
  return `${bestSentence.slice(0, maxChars - 1).trimEnd()}…`;
}

export function shouldSummarizeThread(plainText: string, messageCount: number): boolean {
  if (messageCount >= 2) return plainText.trim().length >= 80;
  const wordCount = plainText.trim().split(/\s+/).filter(Boolean).length;
  return wordCount >= MIN_WORDS_FOR_SINGLE_MSG;
}

export async function summarizeThread(
  threadId: string,
  subject: string,
  plainText: string,
  messageCount: number,
): Promise<ThreadSummaryResult | null> {
  if (!shouldSummarizeThread(plainText, messageCount)) return null;

  const cached = summaryCache.get(threadId);
  if (cached) return cached;

  const trimmedInput = plainText.replace(/\s+/g, ' ').trim().slice(0, 5000);
  let result: ThreadSummaryResult | null = null;

  const session = await getOnDeviceSession();
  if (session) {
    try {
      const raw = await session.summarize(trimmedInput, {
        context: subject ? `Email subject: ${subject}` : undefined,
      });
      const oneLine = raw.replace(/\s+/g, ' ').replace(/^[-*•]\s*/, '').trim();
      if (oneLine) {
        result = {
          text: oneLine.length > 200 ? `${oneLine.slice(0, 199).trimEnd()}…` : oneLine,
          source: 'on-device-ai',
        };
      }
    } catch {
      // Fall through to extractive summary
    }
  }

  if (!result) {
    const extractive = buildExtractiveTldr(plainText);
    if (!extractive) return null;
    result = { text: extractive, source: 'extractive' };
  }

  if (summaryCache.size >= MAX_CACHE) {
    const oldest = summaryCache.keys().next().value;
    if (oldest) summaryCache.delete(oldest);
  }
  summaryCache.set(threadId, result);
  return result;
}
