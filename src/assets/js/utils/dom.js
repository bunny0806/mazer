/**
 * Small DOM helpers shared by all components: loading skeletons, empty and
 * error states, status badges and Bootstrap toasts.
 */
import { escapeHtml } from './format.js'

export const $ = (selector, root = document) => root.querySelector(selector)
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)]

/** Bootstrap 5 placeholder skeleton. */
export function skeleton(lines = 3, { height = '1rem' } = {}) {
  const widths = [100, 85, 92, 70, 95, 60]
  return `<div class="placeholder-glow" aria-hidden="true">${Array.from({ length: lines }, (_, i) =>
    `<span class="placeholder rounded d-block mb-2 col-12" style="height:${height};width:${widths[i % widths.length]}%"></span>`,
  ).join('')}</div><span class="visually-hidden">Loading…</span>`
}

export function emptyState(message = 'Nothing to show yet.', icon = 'inbox') {
  return `<div class="state-block text-center text-muted py-5">
      <i class="bi bi-${icon} fs-1 d-block mb-2 opacity-50"></i>
      <p class="mb-0">${escapeHtml(message)}</p>
    </div>`
}

/**
 * Render an error block with a Retry button into `container`.
 * `onRetry` is called when the user clicks Retry.
 */
export function renderError(container, error, onRetry) {
  container.innerHTML = `<div class="state-block text-center py-4" role="alert">
      <i class="bi bi-exclamation-octagon fs-1 text-danger d-block mb-2"></i>
      <p class="fw-bold mb-1">Couldn't load this section</p>
      <p class="text-muted small mb-3">${escapeHtml(error?.message ?? 'Unknown error')}</p>
      ${onRetry ? '<button type="button" class="btn btn-sm btn-outline-primary" data-retry><i class="bi bi-arrow-clockwise me-1"></i>Retry</button>' : ''}
    </div>`
  container.querySelector('[data-retry]')?.addEventListener('click', onRetry)
}

const STATUS_STYLES = {
  pending: ['warning', 'hourglass-split'],
  processing: ['info', 'gear'],
  shipped: ['primary', 'truck'],
  delivered: ['success', 'check2-circle'],
  cancelled: ['secondary', 'x-circle'],
  refunded: ['danger', 'arrow-counterclockwise'],
}

export const statusColor = (status) => STATUS_STYLES[status]?.[0] ?? 'secondary'

export function statusBadge(status) {
  const [color, icon] = STATUS_STYLES[status] ?? ['secondary', 'circle']
  return `<span class="badge status-badge bg-${color}-subtle text-${color}-emphasis border border-${color}-subtle">
      <i class="bi bi-${icon} me-1"></i>${escapeHtml(status.charAt(0).toUpperCase() + status.slice(1))}
    </span>`
}

export function stockBadge(level, stock) {
  const map = {
    out: ['danger', 'Out of stock'],
    low: ['warning', `Low · ${stock} left`],
    in: ['success', `In stock · ${stock}`],
  }
  const [color, label] = map[level]
  return `<span class="badge bg-${color}-subtle text-${color}-emphasis border border-${color}-subtle">${label}</span>`
}

/** Trend pill: ▲ 12.4% (green) or ▼ 3.1% (red). `invert` for metrics where down is good. */
export function trendBadge(change, { invert = false, label } = {}) {
  const up = change >= 0
  const good = invert ? !up : up
  const pct = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(Math.abs(change))
  return `<span class="trend-badge ${good ? 'text-success' : 'text-danger'}" title="${label ?? 'vs previous period'}">
      <i class="bi bi-arrow-${up ? 'up' : 'down'}-right"></i> ${pct}
    </span>`
}

/** Show a Bootstrap toast (container is created on first use). */
export function toast(message, { variant = 'success', icon = 'check-circle-fill', delay = 3500 } = {}) {
  let host = document.getElementById('toast-host')
  if (!host) {
    host = document.createElement('div')
    host.id = 'toast-host'
    host.className = 'toast-container position-fixed bottom-0 end-0 p-3'
    host.setAttribute('aria-live', 'polite')
    document.body.appendChild(host)
  }
  const el = document.createElement('div')
  el.className = `toast align-items-center text-bg-${variant} border-0`
  el.setAttribute('role', 'status')
  el.innerHTML = `<div class="d-flex">
      <div class="toast-body"><i class="bi bi-${icon} me-2"></i>${escapeHtml(message)}</div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
    </div>`
  host.appendChild(el)
  const instance = window.bootstrap.Toast.getOrCreateInstance(el, { delay })
  el.addEventListener('hidden.bs.toast', () => el.remove())
  instance.show()
}

/** Trigger a client-side file download. */
export function downloadFile(filename, content, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

/** Debounce helper for search inputs. */
export function debounce(fn, wait = 250) {
  let t
  return (...args) => {
    clearTimeout(t)
    t = setTimeout(() => fn(...args), wait)
  }
}
