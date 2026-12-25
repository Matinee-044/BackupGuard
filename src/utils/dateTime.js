
const TIME_ZONE = 'Asia/Bangkok'

/**
 * Convert API timestamp to a valid Date.
 * - Timestamp with Z or UTC offset: preserve its timezone.
 * - Timestamp without timezone: interpret as UTC.
 */
function parseApiDate(value) {
  if (!value) return null

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  const text = String(value).trim()

  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)

  const normalized =
    !hasTimezone && /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(text)
      ? `${text.replace(' ', 'T')}Z`
      : text

  const date = new Date(normalized)

  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * Format date and time using Thailand timezone.
 */
export function formatThaiDateTime(value, locale = 'en-GB') {
  const date = parseApiDate(value)

  if (!date) return '—'

  return new Intl.DateTimeFormat(locale, {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date)
}

/**
 * Format time only using Thailand timezone.
 */
export function formatThaiTime(value, locale = 'en-GB') {
  const date = parseApiDate(value)

  if (!date) return '—'

  return new Intl.DateTimeFormat(locale, {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date)
}

/**
 * Format date only using Thailand timezone.
 */
export function formatThaiDate(value, locale = 'en-GB') {
  const date = parseApiDate(value)

  if (!date) return '—'

  return new Intl.DateTimeFormat(locale, {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}
