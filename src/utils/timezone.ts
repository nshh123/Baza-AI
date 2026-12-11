/** Validates that a string is a real IANA timezone name Node/Intl recognizes. */
export function isValidTimezone(timezone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/** Human-readable current local time in the given timezone, for prompting Gemini. */
export function getLocalTimeString(timezone: string): string {
  try {
    return new Date().toLocaleString('en-US', { timeZone: timezone, dateStyle: 'full', timeStyle: 'long' });
  } catch {
    return new Date().toISOString() + ' (UTC)';
  }
}

/** Local YYYY-MM-DD date string in the given timezone. */
export function getLocalDateString(timezone: string, refDate: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(refDate);
  } catch {
    return refDate.toISOString().slice(0, 10);
  }
}

/**
 * Current local date (YYYY-MM-DD), hour (0-23), and HH:MM string in the given timezone.
 */
export function getLocalDateAndHour(timezone: string, refDate: Date = new Date()): {
  date: string;
  hour: number;
  minute: number;
  hhmm: string;
} {
  try {
    const date = getLocalDateString(timezone, refDate);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(refDate);

    const hourStr = parts.find((p) => p.type === 'hour')?.value || '00';
    const minStr = parts.find((p) => p.type === 'minute')?.value || '00';
    return {
      date,
      hour: Number(hourStr),
      minute: Number(minStr),
      hhmm: `${hourStr.padStart(2, '0')}:${minStr.padStart(2, '0')}`,
    };
  } catch {
    const iso = refDate.toISOString();
    return {
      date: iso.slice(0, 10),
      hour: refDate.getUTCHours(),
      minute: refDate.getUTCMinutes(),
      hhmm: iso.slice(11, 16),
    };
  }
}

/**
 * Exact UTC ISO timestamps for 00:00:00.000 and 23:59:59.999 of the current local day
 * in `timezone` (e.g. Africa/Kigali UTC+2 -> 22:00Z previous day through 21:59:59.999Z).
 */
export function getLocalDayBoundsUTC(timezone: string, refDate: Date = new Date()): { startUTC: string; endUTC: string } {
  try {
    const localDate = getLocalDateString(timezone, refDate);
    const [year, month, day] = localDate.split('-').map(Number);

    // Probe offset at local noon to avoid any midnight DST transition edge cases
    const noonUTC = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(noonUTC);

    const getPart = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
    const zonedAsUTC = Date.UTC(
      getPart('year'),
      getPart('month') - 1,
      getPart('day'),
      getPart('hour'),
      getPart('minute'),
      getPart('second')
    );

    const offsetMs = zonedAsUTC - noonUTC.getTime();
    const startMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0) - offsetMs;
    const endMs = Date.UTC(year, month - 1, day, 23, 59, 59, 999) - offsetMs;

    return {
      startUTC: new Date(startMs).toISOString(),
      endUTC: new Date(endMs).toISOString(),
    };
  } catch {
    const d = refDate.toISOString().slice(0, 10);
    return {
      startUTC: `${d}T00:00:00.000Z`,
      endUTC: `${d}T23:59:59.999Z`,
    };
  }
}
