/**
 * App shell shared by every store page: top-bar profile, notifications
 * dropdown, API-mode badge and the live sidebar badges (pending orders,
 * low-stock products).
 */
import { api, API_MODE } from '../services/api.js'
import { configureFormat, escapeHtml, initials, timeAgo } from '../utils/format.js'
import { inventorySummary, referenceDate } from '../utils/analytics.js'
import { $, $$, toast } from '../utils/dom.js'

const NOTIFICATION_STYLES = {
  order: ['primary', 'bag-check'],
  stock: ['warning', 'exclamation-triangle'],
  review: ['success', 'star'],
  payout: ['info', 'bank'],
}

let notifications = []
let now = new Date()

function renderNotifications() {
  const list = $('[data-notification-list]')
  const counter = $('[data-notification-count]')
  if (!list) return

  const unread = notifications.filter((n) => !n.read).length
  counter.textContent = unread
  counter.classList.toggle('d-none', unread === 0)

  list.innerHTML = notifications.length
    ? notifications.map((n) => {
      const [color, icon] = NOTIFICATION_STYLES[n.type] ?? ['secondary', 'bell']
      return `<button type="button" class="dropdown-item notification-item d-flex gap-3 py-2 ${n.read ? '' : 'unread'}" data-notification-id="${n.id}">
          <span class="notification-icon bg-${color}"><i class="bi bi-${icon}"></i></span>
          <span class="flex-grow-1">
            <span class="d-block fw-bold small">${escapeHtml(n.title)}</span>
            <span class="d-block small text-muted">${escapeHtml(n.message)}</span>
            <span class="d-block text-muted" style="font-size:.7rem">${timeAgo(n.createdAt, now)}</span>
          </span>
        </button>`
    }).join('')
    : '<p class="text-center text-muted small py-4 mb-0">You\'re all caught up 🎉</p>'
}

async function markRead(ids) {
  const targets = notifications.filter((n) => ids.includes(n.id) && !n.read)
  targets.forEach((n) => { n.read = true }) // optimistic update
  renderNotifications()
  try {
    await Promise.all(targets.map((n) => api.update('notifications', n.id, { read: true })))
  } catch (err) {
    targets.forEach((n) => { n.read = false }) // roll back
    renderNotifications()
    toast(`Couldn't update notifications: ${err.message}`, { variant: 'danger', icon: 'x-octagon-fill' })
  }
}

async function refreshSidebarBadges() {
  try {
    const [orders, products] = await Promise.all([api.list('orders'), api.list('products')])
    const counts = {
      pendingOrders: orders.filter((o) => o.status === 'pending' || o.status === 'processing').length,
      lowStock: (() => { const s = inventorySummary(products); return s.lowStock + s.outOfStock })(),
    }
    $$('[data-sidebar-badge]').forEach((el) => {
      const value = counts[el.dataset.sidebarBadge] ?? 0
      el.textContent = value
      el.classList.toggle('d-none', value === 0)
      el.title = el.dataset.sidebarBadge === 'pendingOrders' ? 'Orders awaiting fulfilment' : 'Products low or out of stock'
    })
  } catch {
    /* badges are non-critical */
  }
}

export async function initShell() {
  const modeBadge = $('[data-api-mode]')
  if (modeBadge) {
    modeBadge.textContent = API_MODE === 'http' ? 'LIVE API' : 'MOCK API'
    modeBadge.className += API_MODE === 'http' ? ' bg-success' : ' bg-secondary-subtle text-secondary-emphasis border'
    modeBadge.title = API_MODE === 'http' ? `Data from ${import.meta.env.VITE_API_BASE_URL}` : 'Data from data/data.json (see README)'
  }

  $('[data-reset-demo]')?.addEventListener('click', () => {
    api.resetDemoData()
    window.location.reload()
  })

  $('[data-mark-all-read]')?.addEventListener('click', () => markRead(notifications.map((n) => n.id)))
  $('[data-notification-list]')?.addEventListener('click', (e) => {
    const item = e.target.closest('[data-notification-id]')
    if (item) markRead([Number(item.dataset.notificationId)])
  })

  window.addEventListener('api:change', (e) => {
    if (['orders', 'products'].includes(e.detail.resource)) refreshSidebarBadges()
  })

  try {
    const [meta, profile, list] = await Promise.all([api.object('meta'), api.object('profile'), api.list('notifications')])
    configureFormat(meta)
    now = referenceDate(meta)
    $('[data-profile-name]').textContent = profile.name
    $('[data-profile-role]').textContent = profile.role
    $('[data-profile-email]').textContent = profile.email
    $('[data-profile-initials]').textContent = initials(profile.name)
    notifications = list
    renderNotifications()
    refreshSidebarBadges()
    return { meta, profile }
  } catch (err) {
    const list = $('[data-notification-list]')
    if (list) list.innerHTML = `<p class="text-center text-danger small py-4 mb-0">${escapeHtml(err.message)}</p>`
    return {}
  }
}
