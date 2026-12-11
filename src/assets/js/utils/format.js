/**
 * Locale-aware formatters. Locale and currency come from `meta` in data.json,
 * so switching the store to e.g. en-US / USD needs no code changes.
 */
const settings = { locale: 'en-IN', currency: 'INR' }

export function configureFormat({ locale, currency } = {}) {
  if (locale) settings.locale = locale
  if (currency) settings.currency = currency
}

export const formatCurrency = (value, { compact = false } = {}) =>
  new Intl.NumberFormat(settings.locale, {
    style: 'currency',
    currency: settings.currency,
    notation: compact ? 'compact' : 'standard',
    maximumFractionDigits: compact ? 1 : 0,
  }).format(value)

export const formatNumber = (value, { compact = false } = {}) =>
  new Intl.NumberFormat(settings.locale, {
    notation: compact ? 'compact' : 'standard',
    maximumFractionDigits: 1,
  }).format(value)

export const formatPercent = (value, digits = 1) =>
  new Intl.NumberFormat(settings.locale, {
    style: 'percent',
    maximumFractionDigits: digits,
    signDisplay: 'exceptZero',
  }).format(value)

export const formatDate = (iso, options = { day: '2-digit', month: 'short', year: 'numeric' }) =>
  new Intl.DateTimeFormat(settings.locale, options).format(new Date(iso))

export const formatDateTime = (iso) =>
  formatDate(iso, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** "5 min ago", "3 days ago" relative to `now`. */
export function timeAgo(iso, now = new Date()) {
  const seconds = Math.round((new Date(iso) - now) / 1000)
  const units = [
    ['year', 31536000], ['month', 2592000], ['week', 604800],
    ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1],
  ]
  const rtf = new Intl.RelativeTimeFormat(settings.locale, { numeric: 'auto' })
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size || unit === 'second') {
      return rtf.format(Math.round(seconds / size), unit)
    }
  }
  return ''
}

export const initials = (name = '') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('')

/** Escape untrusted strings before interpolating them into HTML templates. */
export const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch])
