/**
 * Advocate Desk uses Asia/Kolkata (UTC+05:30, no DST) as the practice
 * timezone. Timestamps remain UTC in SQLite/Postgres; these helpers only
 * convert day boundaries so "today" and "overdue" do not flip at UTC
 * midnight (05:30 IST) or shift a calendar date.
 */
export const PRACTICE_TIMEZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function istParts(date: Date) {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
  };
}

/** UTC instant for 00:00 Asia/Kolkata on the date containing `date`. */
export function startOfPracticeDay(date: Date = new Date()): Date {
  const { year, month, day } = istParts(date);
  return new Date(Date.UTC(year, month, day) - IST_OFFSET_MS);
}

export function endOfPracticeDay(date: Date = new Date()): Date {
  return new Date(startOfPracticeDay(date).getTime() + 24 * 60 * 60 * 1000);
}

export function addPracticeDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

/** HH:MM (24h) in Asia/Kolkata, usable for lexicographic comparison. */
export function practiceTimeKey(date: Date = new Date()): string {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return `${String(shifted.getUTCHours()).padStart(2, '0')}:${String(shifted.getUTCMinutes()).padStart(2, '0')}`;
}

/**
 * The exact instant a task becomes overdue, in Asia/Kolkata.
 *
 * A task with a due time is due at `dueDate` + `dueTime` wall clock. A task
 * without a due time is not overdue until the practice day finishes, so an
 * untimed task due today is never flagged minutes after midnight.
 */
export function practiceTaskDueAt(
  dueDate: Date | string | null | undefined,
  dueTime?: string | null,
): Date | null {
  const day = parsePracticeDate(dueDate ?? null);
  if (!day) return null;

  const match = /^(\d{1,2}):(\d{2})/.exec(String(dueTime || '').trim());
  if (!match) return endOfPracticeDay(day);

  const hours = Math.min(23, Math.max(0, Number(match[1])));
  const minutes = Math.min(59, Math.max(0, Number(match[2])));
  return new Date(
    startOfPracticeDay(day).getTime() + (hours * 60 + minutes) * 60 * 1000,
  );
}

export function isTaskOverdue(
  task: { dueDate?: Date | string | null; dueTime?: string | null; status?: string | null },
  now: Date = new Date(),
): boolean {
  if (!task.dueDate) return false;
  if (task.status === 'COMPLETED' || task.status === 'CANCELLED') return false;
  const dueAt = practiceTaskDueAt(task.dueDate, task.dueTime);
  return Boolean(dueAt && dueAt.getTime() < now.getTime());
}

/** YYYY-MM-DD in Asia/Kolkata (stable for dedupe keys). */
export function practiceDateKey(date: Date = new Date()): string {
  const { year, month, day } = istParts(date);
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Parse a bare YYYY-MM-DD as an Asia/Kolkata calendar date. */
export function parsePracticeDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  const raw = String(value);
  const bare = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (bare) {
    return new Date(
      Date.UTC(Number(bare[1]), Number(bare[2]) - 1, Number(bare[3])) - IST_OFFSET_MS,
    );
  }
  // `<input type="datetime-local">` sends a wall-clock value with no zone.
  // Interpret it as IST instead of the server's local zone.
  const wallClock = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(raw);
  if (wallClock) {
    return new Date(
      Date.UTC(
        Number(wallClock[1]),
        Number(wallClock[2]) - 1,
        Number(wallClock[3]),
        Number(wallClock[4]),
        Number(wallClock[5]),
        Number(wallClock[6] || 0),
      ) - IST_OFFSET_MS,
    );
  }
  const parsed = new Date(raw);
  return isNaN(parsed.getTime()) ? null : parsed;
}
