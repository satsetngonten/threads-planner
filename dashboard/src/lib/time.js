// Timezone-safe helpers. Everything is based on Intl (no date libraries).

const pad = (n) => String(n).padStart(2, '0');

export function isValidTimeZone(tz) {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const fmtCache = new Map();
function zoneFormatter(tz) {
  if (!fmtCache.has(tz)) {
    fmtCache.set(
      tz,
      new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    );
  }
  return fmtCache.get(tz);
}

/** Wall-clock parts of `date` in `tz` (falls back to the browser zone). */
export function partsInZone(date, tz) {
  if (!isValidTimeZone(tz)) {
    return {
      y: date.getFullYear(),
      mo: date.getMonth() + 1,
      d: date.getDate(),
      h: date.getHours(),
      mi: date.getMinutes(),
      s: date.getSeconds(),
    };
  }
  const p = {};
  for (const { type, value } of zoneFormatter(tz).formatToParts(date)) p[type] = value;
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
}

/** UTC offset (minutes, east positive) of `tz` at instant `date`. */
export function getOffsetMinutes(tz, date = new Date()) {
  if (!isValidTimeZone(tz)) return -date.getTimezoneOffset();
  const p = partsInZone(date, tz);
  const asUTC = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  const instant = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUTC - instant) / 60000);
}

export function formatOffset(minutes) {
  const sign = minutes >= 0 ? '+' : '-';
  const abs = Math.abs(minutes);
  return `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/**
 * `datetime-local` value ("2026-12-31T09:00") interpreted as wall-clock time in
 * the account's timezone → ISO 8601 with explicit offset ("2026-12-31T09:00:00+07:00").
 * DST-safe (re-checks the offset at the resolved instant).
 */
export function localInputToISO(value, tz) {
  if (!value) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(value);
  if (!m) return '';
  const [, y, mo, d, h, mi, s = '00'] = m;
  const wall = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  let offset = getOffsetMinutes(tz, new Date(wall));
  const second = getOffsetMinutes(tz, new Date(wall - offset * 60000));
  if (second !== offset) offset = second;
  return `${y}-${mo}-${d}T${h}:${mi}:${s}${formatOffset(offset)}`;
}

/** ISO string → `datetime-local` value rendered in the account's timezone. */
export function isoToLocalInput(iso, tz) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const p = partsInZone(date, tz);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`;
}

export function dateKeyInZone(date, tz) {
  const p = partsInZone(date, tz);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}`;
}

export const todayKeyInZone = (tz) => dateKeyInZone(new Date(), tz);

export function shiftDateKey(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Normalise an insights `date` to "YYYY-MM-DD" in the account's timezone.
 * Handles plain dates and Apps Script Date cells serialised as UTC ISO strings
 * (e.g. "2026-12-29T17:00:00.000Z" == 30 Dec in Asia/Jakarta).
 */
export function toDateKey(value, tz) {
  if (value == null || value === '') return '';
  const str = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const date = new Date(str);
  if (Number.isNaN(date.getTime())) return str.slice(0, 10);
  return dateKeyInZone(date, tz);
}

export function formatDateTime(iso, tz, opts = { dateStyle: 'medium', timeStyle: 'short' }) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  try {
    return new Intl.DateTimeFormat('id-ID', { ...opts, ...(isValidTimeZone(tz) ? { timeZone: tz } : {}) }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function formatDateKeyShort(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

export function zoneLabel(tz) {
  return `${isValidTimeZone(tz) ? tz : 'Local'} (UTC${formatOffset(getOffsetMinutes(tz))})`;
}
