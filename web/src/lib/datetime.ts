/** Phase 5 practice-time helpers (Asia/Kolkata, UTC+05:30, no DST). */

export const PRACTICE_TIMEZONE = 'Asia/Kolkata';

const parts = (value: Date | string) => {
  const list = new Intl.DateTimeFormat('en-GB', {
    timeZone: PRACTICE_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(value));
  const get = (type: string) => list.find((p) => p.type === type)?.value || '';
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour') === '24' ? '00' : get('hour'),
    minute: get('minute'),
  };
};

/** YYYY-MM-DD for a date input; never shifts across the IST midnight. */
export function practiceDateInput(value?: string | Date | null): string {
  if (!value) return '';
  const p = parts(value);
  if (!p.year) return '';
  return `${p.year}-${p.month}-${p.day}`;
}

/** YYYY-MM-DDTHH:mm for a datetime-local input in IST. */
export function practiceDateTimeInput(value?: string | Date | null): string {
  if (!value) return '';
  const p = parts(value);
  if (!p.year) return '';
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

export function formatPracticeDate(value?: string | Date | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-IN', {
    timeZone: PRACTICE_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatPracticeDateTime(value?: string | Date | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-IN', {
    timeZone: PRACTICE_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Day of month / short month in IST, for compact dashboard date tiles. */
export function practiceDayMonth(value?: string | Date | null): { day: string; month: string } {
  if (!value) return { day: '', month: '' };
  const p = parts(value);
  const month = new Date(`${p.year}-${p.month}-${p.day}T12:00:00+05:30`).toLocaleString('en-IN', {
    timeZone: PRACTICE_TIMEZONE,
    month: 'short',
  });
  return { day: String(Number(p.day)), month };
}
