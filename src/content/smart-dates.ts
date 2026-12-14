export interface SmartDateMatch {
  raw: string;
  date: Date;
  hasTime: boolean;
  label: string;
  calendarUrl: string;
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseTimePart(rawTime?: string): { hours: number; minutes: number } | null {
  if (!rawTime) return null;
  const lower = rawTime.trim().toLowerCase();
  if (lower === 'morning') return { hours: 9, minutes: 0 };
  if (lower === 'noon') return { hours: 12, minutes: 0 };
  if (lower === 'afternoon') return { hours: 14, minutes: 0 };
  if (lower === 'evening') return { hours: 18, minutes: 0 };
  if (lower === 'night' || lower === 'tonight') return { hours: 19, minutes: 0 };

  const m = lower.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let hours = Number(m[1]);
  const minutes = m[2] ? Number(m[2]) : 0;
  const meridiem = m[3];
  if (minutes > 59 || hours > 23) return null;
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === 'pm' && hours !== 12) hours += 12;
    if (meridiem === 'am' && hours === 12) hours = 0;
  } else if (!m[2]) {
    // Reject bare integers without :mm or am/pm
    return null;
  }
  return { hours, minutes };
}

function formatClockTime(date: Date): string {
  const h = date.getHours();
  const m = date.getMinutes();
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return m === 0 ? `${h12} ${suffix}` : `${h12}:${pad2(m)} ${suffix}`;
}

export function formatSmartDateLabel(date: Date, hasTime: boolean, now = new Date()): string {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfTarget - startOfToday) / 86_400_000);

  let dayPart: string;
  if (diffDays === 0) dayPart = 'Today';
  else if (diffDays === 1) dayPart = 'Tomorrow';
  else dayPart = `${SHORT_DAYS[date.getDay()]} ${SHORT_MONTHS[date.getMonth()]} ${date.getDate()}`;

  return hasTime ? `${dayPart} · ${formatClockTime(date)}` : dayPart;
}

function formatGCalDateTime(d: Date): string {
  return (
    `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}` +
    `T${pad2(d.getHours())}${pad2(d.getMinutes())}00`
  );
}

function formatGCalDateOnly(d: Date): string {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}

export function buildGoogleCalendarUrl(
  title: string,
  date: Date,
  hasTime: boolean,
  details?: string,
): string {
  let datesParam: string;
  if (hasTime) {
    const end = new Date(date.getTime() + 60 * 60 * 1000);
    datesParam = `${formatGCalDateTime(date)}/${formatGCalDateTime(end)}`;
  } else {
    const nextDay = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
    datesParam = `${formatGCalDateOnly(date)}/${formatGCalDateOnly(nextDay)}`;
  }

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title.trim() || 'Event from Gmail',
    dates: datesParam,
  });
  if (details?.trim()) {
    params.set('details', details.trim());
  }
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function computeReminderTime(date: Date, hasTime: boolean, now = new Date()): number {
  if (hasTime) {
    const thirtyMinBefore = date.getTime() - 30 * 60 * 1000;
    return thirtyMinBefore > now.getTime() ? thirtyMinBefore : date.getTime();
  }
  const morning = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 9, 0, 0, 0);
  if (morning.getTime() > now.getTime()) return morning.getTime();
  return now.getTime() + 60 * 60 * 1000;
}

function nextWeekdayDate(now: Date, targetDow: number, forceNextWeek: boolean): Date {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);
  let delta = (targetDow - base.getDay() + 7) % 7;
  if (delta === 0) delta = 7;
  if (forceNextWeek && delta < 7) {
    delta += 7;
  }
  base.setDate(base.getDate() + delta);
  return base;
}

const TIME_FRAGMENT =
  '(?:(?:at|@|,)\\s*)?(\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)|\\d{1,2}:\\d{2}|morning|noon|afternoon|evening|night)';

const RELATIVE_RE = new RegExp(
  `\\b(tomorrow|tonight|today)(?:\\s+${TIME_FRAGMENT})?\\b`,
  'gi',
);

const WEEKDAY_RE = new RegExp(
  `\\b(?:(this|next)\\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:\\s+${TIME_FRAGMENT})?\\b`,
  'gi',
);

const MONTH_NAME_ALT =
  'january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec';

const MONTH_DAY_RE = new RegExp(
  `\\b(${MONTH_NAME_ALT})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?(?:\\s+${TIME_FRAGMENT})?\\b`,
  'gi',
);

const DAY_MONTH_RE = new RegExp(
  `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_NAME_ALT})\\.?(?:,?\\s*(\\d{4}))?(?:\\s+${TIME_FRAGMENT})?\\b`,
  'gi',
);

export function extractSmartDates(
  text: string,
  subject: string,
  now = new Date(),
  detailsUrl?: string,
): SmartDateMatch[] {
  if (!text) return [];
  // Keep scanning bounded for very long newsletters
  const sample = text.slice(0, 6000);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const maxFutureMs = now.getTime() + 366 * 86_400_000;

  const candidates: Array<{ raw: string; date: Date; hasTime: boolean }> = [];

  const pushIfValid = (raw: string, date: Date, hasTime: boolean): void => {
    const ts = date.getTime();
    if (!Number.isFinite(ts)) return;
    if (ts < startOfToday || ts > maxFutureMs) return;
    if (hasTime && ts < now.getTime() - 15 * 60 * 1000) return;
    candidates.push({ raw: raw.trim(), date, hasTime });
  };

  // 1. Relative: tomorrow / tonight / today (+ optional time)
  for (const m of sample.matchAll(RELATIVE_RE)) {
    const keyword = m[1].toLowerCase();
    const parsedTime = parseTimePart(m[2]);
    // Skip bare "today" without a time (too common in normal prose)
    if (keyword === 'today' && !parsedTime) continue;

    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);
    if (keyword === 'tomorrow') d.setDate(d.getDate() + 1);
    if (keyword === 'tonight' && !parsedTime) {
      d.setHours(19, 0, 0, 0);
      pushIfValid(m[0], d, true);
      continue;
    }
    if (parsedTime) {
      d.setHours(parsedTime.hours, parsedTime.minutes, 0, 0);
      pushIfValid(m[0], d, true);
    } else {
      pushIfValid(m[0], d, false);
    }
  }

  // 2. Weekdays: "Thursday at 2pm", "next Monday", "this Friday morning"
  for (const m of sample.matchAll(WEEKDAY_RE)) {
    const modifier = m[1]?.toLowerCase();
    const dayKey = m[2].toLowerCase();
    const parsedTime = parseTimePart(m[3]);
    // Require either an explicit "this/next" modifier OR a time to avoid prose noise
    if (!modifier && !parsedTime) continue;

    const targetDow = WEEKDAY_MAP[dayKey];
    if (targetDow === undefined) continue;
    const d = nextWeekdayDate(now, targetDow, modifier === 'next');
    if (parsedTime) {
      d.setHours(parsedTime.hours, parsedTime.minutes, 0, 0);
      pushIfValid(m[0], d, true);
    } else {
      pushIfValid(m[0], d, false);
    }
  }

  // 3. Explicit Month Day: "Dec 18 at 2:30 PM", "January 5, 2027"
  for (const m of sample.matchAll(MONTH_DAY_RE)) {
    const month = MONTH_MAP[m[1].toLowerCase()];
    const day = Number(m[2]);
    const explicitYear = m[3] ? Number(m[3]) : null;
    const parsedTime = parseTimePart(m[4]);
    if (month === undefined || day < 1 || day > 31) continue;

    let year = explicitYear ?? now.getFullYear();
    const d = new Date(year, month, day, parsedTime ? parsedTime.hours : 9, parsedTime ? parsedTime.minutes : 0, 0, 0);
    if (d.getMonth() !== month) continue; // invalid date like Feb 31
    if (!explicitYear && d.getTime() < startOfToday) {
      year += 1;
      d.setFullYear(year);
    }
    pushIfValid(m[0], d, Boolean(parsedTime));
  }

  // 4. Explicit Day Month: "18 Dec at 3pm"
  for (const m of sample.matchAll(DAY_MONTH_RE)) {
    const day = Number(m[1]);
    const month = MONTH_MAP[m[2].toLowerCase()];
    const explicitYear = m[3] ? Number(m[3]) : null;
    const parsedTime = parseTimePart(m[4]);
    if (month === undefined || day < 1 || day > 31) continue;

    let year = explicitYear ?? now.getFullYear();
    const d = new Date(year, month, day, parsedTime ? parsedTime.hours : 9, parsedTime ? parsedTime.minutes : 0, 0, 0);
    if (d.getMonth() !== month) continue;
    if (!explicitYear && d.getTime() < startOfToday) {
      year += 1;
      d.setFullYear(year);
    }
    pushIfValid(m[0], d, Boolean(parsedTime));
  }

  // Deduplicate by calendar day + hour (prefer matches that include an explicit time)
  const dedup = new Map<string, { raw: string; date: Date; hasTime: boolean }>();
  for (const c of candidates) {
    const dayKey = `${c.date.getFullYear()}-${c.date.getMonth()}-${c.date.getDate()}`;
    const key = c.hasTime ? `${dayKey}-${c.date.getHours()}:${c.date.getMinutes()}` : dayKey;
    if (!dedup.has(key)) {
      dedup.set(key, c);
    }
  }

  // If a day has both a timed and untimed match, keep the timed one
  const timedDays = new Set<string>();
  for (const c of dedup.values()) {
    if (c.hasTime) {
      timedDays.add(`${c.date.getFullYear()}-${c.date.getMonth()}-${c.date.getDate()}`);
    }
  }

  const results: SmartDateMatch[] = [];
  const sorted = Array.from(dedup.values())
    .filter((c) => {
      if (c.hasTime) return true;
      const dayKey = `${c.date.getFullYear()}-${c.date.getMonth()}-${c.date.getDate()}`;
      return !timedDays.has(dayKey);
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, 3);

  for (const c of sorted) {
    results.push({
      raw: c.raw,
      date: c.date,
      hasTime: c.hasTime,
      label: formatSmartDateLabel(c.date, c.hasTime, now),
      calendarUrl: buildGoogleCalendarUrl(subject, c.date, c.hasTime, detailsUrl),
    });
  }

  return results;
}
