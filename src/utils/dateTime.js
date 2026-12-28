
const TIME_ZONE = 'Asia/Bangkok'

/**
 * Parse API timestamps consistently.
 * PostgreSQL timestamp values serialized without an offset are UTC in this app.
 * Date-only values should be handled separately as calendar dates.
 */
export function parseApiDate(value) {
  if (value === null || value === undefined || value === '') return null
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  const text = String(value).trim()
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)
  const isTimestamp = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(text)
  const normalized =
    isTimestamp && !hasTimezone
      ? `${text.replace(' ', 'T')}Z`
      : text

  const date = new Date(normalized)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatThaiDateTime(value, locale = 'th-TH', options = {}) {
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
    ...options,
  }).format(date)
}

export function formatThaiTime(value, locale = 'th-TH') {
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

export function formatThaiDate(value, locale = 'th-TH') {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number)

    const date = new Date(Date.UTC(year, month - 1, day, 12))

    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return '—'
    }

    return new Intl.DateTimeFormat(locale, {
      timeZone: TIME_ZONE,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(date)
  }

  const date = parseApiDate(value)
  if (!date) return '—'

  return new Intl.DateTimeFormat(locale, {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}
