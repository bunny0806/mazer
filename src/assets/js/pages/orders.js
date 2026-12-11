/**
 * Orders page: status tabs, search, period / payment filters, sortable and
 * paginated table, CSV export of the current view and an order details modal
 * that updates status through the API.
 *
 * Filter state is mirrored into the URL (?q=&status=&period=&payment=&page=)
 * so a filtered view can be bookmarked or shared, and the top-bar search
 * simply links here with ?q=.
 */
import { loadStore } from '../services/api.js'
import { initShell } from '../components/shell.js'
import { DataTable } from '../components/data-table.js'
import { openOrderModal } from '../components/order-modal.js'
import { ORDER_STATUSES, DAY_MS, referenceDate, statusBreakdown, sumRevenue } from '../utils/analytics.js'
import { configureFormat, escapeHtml, formatCurrency, formatDate, formatNumber } from '../utils/format.js'
import { toCsv } from '../utils/query.js'
import { $, debounce, downloadFile, renderError, skeleton, statusBadge, toast } from '../utils/dom.js'

const params = new URLSearchParams(window.location.search)
const state = {
  orders: [],
  now: new Date(),
  status: params.get('status') ?? 'all',
  period: params.get('period') ?? 'all',
  payment: params.get('payment') ?? 'all',
}

const searchInput = $('#order-search')
const periodSelect = $('#order-period')
const paymentSelect = $('#order-payment')

const table = new DataTable($('#orders-table'), {
  searchFields: ['id', 'customer.name', 'customer.email', 'customer.city'],
  sort: { key: 'date', dir: 'desc' },
  initialQuery: { search: params.get('q') ?? '', page: Number(params.get('page') ?? 1) },
  emptyMessage: 'No orders match these filters. Try clearing them.',
  columns: [
    { key: 'id', label: 'Order', sortable: true, className: 'text-nowrap', render: (o) => `<span class="fw-bold text-primary">${escapeHtml(o.id)}</span>` },
    {
      key: 'customer.name', label: 'Customer', sortable: true,
      render: (o) => `<div class="fw-semibold">${escapeHtml(o.customer.name)}</div>
        <small class="text-muted d-none d-sm-block">${escapeHtml(o.customer.city)}</small>
        <small class="text-muted d-sm-none">${formatDate(o.date, { day: '2-digit', month: 'short' })}</small>`,
    },
    { key: 'date', label: 'Date', sortable: true, headerClass: 'd-none d-sm-table-cell', className: 'd-none d-sm-table-cell text-nowrap', render: (o) => `${formatDate(o.date)}<small class="d-block text-muted">${formatDate(o.date, { hour: '2-digit', minute: '2-digit' })}</small>` },
    { key: 'itemCount', label: 'Items', sortable: true, headerClass: 'd-none d-lg-table-cell', className: 'd-none d-lg-table-cell', render: (o) => o.itemCount },
    { key: 'paymentMethod', label: 'Payment', sortable: true, headerClass: 'd-none d-md-table-cell', className: 'd-none d-md-table-cell text-nowrap', render: (o) => escapeHtml(o.paymentMethod) },
    // On phones the status badge moves under the total and the Status/View columns are hidden
    { key: 'total', label: 'Total', sortable: true, className: 'fw-bold text-nowrap', render: (o) => `${formatCurrency(o.total)}<div class="d-sm-none mt-1 fw-normal">${statusBadge(o.status)}</div>` },
    { key: 'status', label: 'Status', sortable: true, headerClass: 'd-none d-sm-table-cell', className: 'd-none d-sm-table-cell', render: (o) => statusBadge(o.status) },
    { key: 'actions', label: '', headerClass: 'd-none d-sm-table-cell', className: 'd-none d-sm-table-cell text-end', render: () => '<button type="button" class="btn btn-sm btn-light-primary" data-view aria-label="View order"><i class="bi bi-eye"></i></button>' },
  ],
  onRowClick: openDetails,
  onQueryChange: syncUrl,
})

// Rows whose "view" button is clicked (buttons are excluded from row clicks)
$('#orders-table').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-view]')
  if (!btn) return
  const id = btn.closest('tr').dataset.rowId
  openDetails(state.orders.find((o) => o.id === id))
})

function openDetails(order) {
  openOrderModal(order, {
    onUpdated(updated) {
      state.orders = state.orders.map((o) => (o.id === updated.id ? { ...updated, itemCount: o.itemCount } : o))
      refresh()
      table.flash(updated.id)
    },
  })
}

// ---------------------------------------------------------------------------
// Filtering
// ---------------------------------------------------------------------------
function periodFilter() {
  if (state.period === 'all') return null
  const from = state.now.getTime() - Number(state.period) * DAY_MS
  return (o) => new Date(o.date).getTime() > from
}

function applyFilters() {
  table.setQuery({
    search: searchInput.value,
    filters: {
      status: state.status,
      paymentMethod: state.payment,
      period: periodFilter(),
    },
  })
}

function renderTabs() {
  // Tab counts respect the period/payment filters but not the status itself
  const base = state.orders.filter((o) => (state.payment === 'all' || o.paymentMethod === state.payment)
    && (!periodFilter() || periodFilter()(o)))
  const counts = statusBreakdown(base)
  const tabs = [['all', 'All', base.length], ...ORDER_STATUSES.map((s) => [s, s.charAt(0).toUpperCase() + s.slice(1), counts[s]])]
  $('#status-tabs').innerHTML = tabs.map(([value, label, count]) => `
    <li class="nav-item" role="presentation">
      <button class="nav-link ${state.status === value ? 'active' : ''}" type="button" role="tab" data-status="${value}" aria-selected="${state.status === value}">
        ${label} <span class="badge rounded-pill ${state.status === value ? 'bg-primary' : 'bg-secondary-subtle text-secondary-emphasis'} ms-1">${formatNumber(count)}</span>
      </button>
    </li>`).join('')
}

function renderSummary() {
  const rows = table.getFiltered()
  $('#filter-summary').innerHTML = rows.length
    ? `<strong>${formatNumber(rows.length)}</strong> orders · <strong>${formatCurrency(sumRevenue(rows))}</strong> revenue (excl. cancelled &amp; refunded)`
    : ''
}

function refresh() {
  renderTabs()
  applyFilters()
  renderSummary()
}

function syncUrl(query) {
  const next = new URLSearchParams()
  if (query.search) next.set('q', query.search)
  if (state.status !== 'all') next.set('status', state.status)
  if (state.period !== 'all') next.set('period', state.period)
  if (state.payment !== 'all') next.set('payment', state.payment)
  if (query.page > 1) next.set('page', query.page)
  const qs = next.toString()
  window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname)
  renderSummary()
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
$('#status-tabs').addEventListener('click', (e) => {
  const tab = e.target.closest('[data-status]')
  if (!tab) return
  state.status = tab.dataset.status
  refresh()
})

searchInput.addEventListener('input', debounce(applyFilters, 200))
periodSelect.addEventListener('change', () => { state.period = periodSelect.value; refresh() })
paymentSelect.addEventListener('change', () => { state.payment = paymentSelect.value; refresh() })

$('#clear-filters').addEventListener('click', () => {
  Object.assign(state, { status: 'all', period: 'all', payment: 'all' })
  searchInput.value = ''
  periodSelect.value = 'all'
  paymentSelect.value = 'all'
  refresh()
})

$('#export-csv').addEventListener('click', () => {
  const rows = table.getFiltered()
  if (!rows.length) return toast('Nothing to export for the current filters', { variant: 'warning', icon: 'exclamation-triangle-fill' })
  const csv = toCsv(rows, [
    { label: 'Order ID', value: 'id' },
    { label: 'Date', value: (o) => new Date(o.date).toISOString() },
    { label: 'Customer', value: 'customer.name' },
    { label: 'Email', value: 'customer.email' },
    { label: 'City', value: 'customer.city' },
    { label: 'Items', value: 'itemCount' },
    { label: 'Payment', value: 'paymentMethod' },
    { label: 'Status', value: 'status' },
    { label: 'Subtotal', value: 'subtotal' },
    { label: 'Shipping', value: 'shipping' },
    { label: 'Total', value: 'total' },
  ])
  downloadFile(`orders-${new Date().toISOString().slice(0, 10)}.csv`, csv)
  toast(`Exported ${rows.length} orders`)
})

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------
async function load() {
  $('#orders-table').innerHTML = skeleton(10, { height: '1.75rem' })
  try {
    const store = await loadStore(['meta', 'products', 'customers', 'orders'])
    configureFormat(store.meta)
    state.now = referenceDate(store.meta, store.orders)
    state.orders = store.orders.map((o) => ({ ...o, itemCount: o.items.reduce((s, i) => s + i.quantity, 0) }))

    const methods = [...new Set(state.orders.map((o) => o.paymentMethod))].sort()
    paymentSelect.innerHTML = '<option value="all">All payments</option>'
      + methods.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('')

    searchInput.value = params.get('q') ?? ''
    periodSelect.value = state.period
    paymentSelect.value = state.payment
    table.setData(state.orders)
    refresh()
    if (params.get('page')) table.setQuery({ page: Number(params.get('page')) })
  } catch (err) {
    console.error(err)
    renderError($('#orders-table'), err, load)
  }
}

initShell()
load()
