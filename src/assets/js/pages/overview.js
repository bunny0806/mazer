/**
 * Overview (dashboard) page.
 *
 * Flow: initShell() -> loadStore() (meta, products, customers, orders in
 * parallel) -> pure analytics functions -> one render function per widget.
 * Each widget shows a skeleton while loading and an error block with Retry.
 */
import { loadStore } from '../services/api.js'
import { initShell } from '../components/shell.js'
import { createChart, sparkline, PALETTE } from '../components/charts.js'
import { DataTable } from '../components/data-table.js'
import { openOrderModal } from '../components/order-modal.js'
import { categoryThumb } from '../components/category.js'
import {
  computeKpis, revenueSeries, categoryBreakdown, topProducts, monthlyGoal,
  referenceDate, inLastDays, sumRevenue,
} from '../utils/analytics.js'
import {
  configureFormat, escapeHtml, formatCurrency, formatDate, formatNumber, timeAgo,
} from '../utils/format.js'
import { $, $$, debounce, renderError, skeleton, statusBadge, trendBadge, emptyState } from '../utils/dom.js'

const state = { store: null, now: new Date(), range: '30d' }

const KPI_DEFS = [
  { key: 'revenue', label: 'Revenue', icon: 'currency-rupee', tint: 'tint-books', color: PALETTE[0], format: (v) => formatCurrency(v) },
  { key: 'orders', label: 'Orders', icon: 'bag-check', tint: 'tint-electronics', color: PALETTE[1], format: (v) => formatNumber(v) },
  { key: 'aov', label: 'Avg. order value', icon: 'receipt', tint: 'tint-home-kitchen', color: PALETTE[2], format: (v) => formatCurrency(v) },
  { key: 'customers', label: 'New customers', icon: 'people', tint: 'tint-beauty', color: PALETTE[3], format: (v) => formatNumber(v) },
]

// ---------------------------------------------------------------------------
// Loading / error states
// ---------------------------------------------------------------------------
const WIDGETS = ['#revenue-chart', '#goal-card', '#category-card', '#top-products', '#activity-feed', '#recent-orders']

function showLoading() {
  $('#kpi-cards').innerHTML = KPI_DEFS.map(() => `
    <div class="col-6 col-xl-3"><div class="card kpi-card"><div class="card-body pb-4">${skeleton(3)}</div></div></div>`).join('')
  WIDGETS.forEach((sel) => { $(sel).innerHTML = skeleton(sel === '#revenue-chart' ? 8 : 5, { height: sel === '#revenue-chart' ? '1.6rem' : '1rem' }) })
}

function showError(err) {
  $('#kpi-cards').innerHTML = ''
  WIDGETS.forEach((sel) => { $(sel).innerHTML = emptyState('Unavailable until data loads.', 'cloud-slash') })
  renderError($('#revenue-chart'), err, load)
}

// ---------------------------------------------------------------------------
// Widgets
// ---------------------------------------------------------------------------
function renderKpis() {
  const kpis = computeKpis(state.store, state.now, 30)
  KPI_DEFS[0].icon = state.store.meta.currency === 'INR' ? 'currency-rupee' : 'cash-stack'
  $('#kpi-cards').innerHTML = KPI_DEFS.map((def) => {
    const kpi = kpis[def.key]
    return `<div class="col-6 col-xl-3">
        <div class="card kpi-card">
          <div class="card-body">
            <div class="d-flex justify-content-between align-items-start gap-2">
              <div class="min-w-0">
                <div class="kpi-label">${def.label}</div>
                <div class="kpi-value text-truncate" title="${def.format(kpi.value)}">${def.format(kpi.value)}</div>
                ${trendBadge(kpi.change, { label: `Previous 30 days: ${def.format(kpi.previous)}` })}
                <small class="text-muted d-none d-sm-inline"> vs prev. 30d</small>
              </div>
              <span class="kpi-icon ${def.tint} d-none d-sm-grid"><i class="bi bi-${def.icon}"></i></span>
            </div>
          </div>
          <div class="kpi-spark" data-spark="${def.key}"></div>
        </div>
      </div>`
  }).join('')
  KPI_DEFS.forEach((def) => sparkline($(`[data-spark="${def.key}"]`), kpis[def.key].trend.map((v) => Math.round(v)), def.color))
}

function renderRevenueChart() {
  const series = revenueSeries(state.store.orders, state.now, state.range)
  const monthly = series.granularity === 'month'
  const labels = series.dates.map((d) => formatDate(d, monthly ? { month: 'short', year: '2-digit' } : { day: '2-digit', month: 'short' }))
  const total = series.revenue.reduce((a, b) => a + b, 0)
  const orderCount = series.orders.reduce((a, b) => a + b, 0)
  $('[data-revenue-total]').textContent = `${formatCurrency(total)} from ${formatNumber(orderCount)} orders`

  const el = $('#revenue-chart')
  const narrow = el.clientWidth < 520 // phones: fewer ticks, no axis titles
  // Show every Nth x-label so they never overlap (the tooltip still shows every date)
  const maxLabels = narrow ? 4 : 10
  const step = Math.ceil(labels.length / maxLabels)
  const shown = new Set(labels.filter((_, i) => (labels.length - 1 - i) % step === 0))

  createChart(el, {
    chart: { type: 'line', height: narrow ? 280 : 330, stacked: false },
    series: [
      { name: 'Revenue', type: 'area', data: series.revenue },
      { name: 'Orders', type: 'column', data: series.orders },
    ],
    labels,
    stroke: { width: [3, 0], curve: 'smooth' },
    fill: { type: ['gradient', 'solid'], opacity: [1, 0.35], gradient: { opacityFrom: 0.35, opacityTo: 0.02 } },
    plotOptions: { bar: { columnWidth: monthly ? '45%' : '55%', borderRadius: 3 } },
    dataLabels: { enabled: false },
    xaxis: { tickPlacement: 'on', labels: { rotate: 0, hideOverlappingLabels: false, formatter: (v) => (shown.has(v) ? v : '') }, axisTicks: { show: false } },
    yaxis: [
      { min: 0, title: { text: narrow ? undefined : 'Revenue' }, labels: { formatter: (v) => formatCurrency(v, { compact: true }) } },
      { min: 0, opposite: true, title: { text: narrow ? undefined : 'Orders' }, labels: { formatter: (v) => Math.round(v) } },
    ],
    tooltip: { shared: true, intersect: false, x: { formatter: (v, { dataPointIndex }) => labels[dataPointIndex] ?? v }, y: { formatter: (v, { seriesIndex }) => (seriesIndex === 0 ? formatCurrency(v) : `${v} orders`) } },
    legend: { position: 'top', horizontalAlign: 'left' },
  })
}

function renderGoal() {
  const target = state.store.meta.monthlyRevenueTarget
  const goal = monthlyGoal(state.store.orders, state.now, target)
  const el = $('#goal-card')
  el.innerHTML = `
    <div id="goal-chart"></div>
    <div class="goal-stats mt-2">
      <div><small>Month to date</small><strong>${formatCurrency(goal.mtd)}</strong></div>
      <div><small>Target</small><strong>${formatCurrency(goal.target)}</strong></div>
      <div><small>Projected</small><strong class="${goal.projectedProgress >= 1 ? 'text-success' : 'text-warning-emphasis'}">${formatCurrency(goal.projected)}</strong></div>
      <div><small>Days left</small><strong>${goal.daysLeft}</strong></div>
    </div>
    <p class="small text-muted mt-3 mb-0">
      ${goal.projectedProgress >= 1
        ? '<i class="bi bi-check-circle text-success me-1"></i>On track to hit this month\'s target.'
        : `<i class="bi bi-info-circle text-warning me-1"></i>At the current run-rate you'll reach <strong>${Math.round(goal.projectedProgress * 100)}%</strong> of target.`}
    </p>`

  createChart($('#goal-chart'), {
    chart: { type: 'radialBar', height: 230 },
    series: [Math.min(100, Math.round(goal.progress * 100)), Math.min(100, Math.round(goal.projectedProgress * 100))],
    labels: ['Achieved', 'Projected'],
    colors: [PALETTE[0], PALETTE[1]],
    plotOptions: {
      radialBar: {
        hollow: { size: '48%' },
        track: { margin: 6 },
        dataLabels: {
          name: { fontSize: '13px' },
          value: { fontSize: '20px', fontWeight: 800, formatter: (v) => `${v}%` },
          total: { show: true, label: 'Achieved', formatter: () => `${Math.round(goal.progress * 100)}%` },
        },
      },
    },
    stroke: { lineCap: 'round' },
  })
}

function renderCategories() {
  const last30 = inLastDays(state.store.orders, state.now, 30)
  const data = categoryBreakdown(last30)
  const el = $('#category-card')
  if (!data.length) { el.innerHTML = emptyState('No sales in the last 30 days.'); return }
  el.innerHTML = '<div id="category-chart"></div>'
  createChart($('#category-chart'), {
    chart: { type: 'donut', height: 320 },
    series: data.map((d) => d.revenue),
    labels: data.map((d) => d.category),
    legend: { position: 'bottom' },
    dataLabels: { enabled: false },
    stroke: { width: 2, colors: ['transparent'] },
    plotOptions: {
      pie: {
        donut: {
          size: '68%',
          labels: {
            show: true,
            value: { fontWeight: 800, formatter: (v) => formatCurrency(Number(v), { compact: true }) },
            total: { show: true, label: 'Last 30 days', formatter: () => formatCurrency(sumRevenue(last30), { compact: true }) },
          },
        },
      },
    },
    tooltip: { y: { formatter: (v) => formatCurrency(v) } },
  })
}

function renderTopProducts() {
  const top = topProducts(inLastDays(state.store.orders, state.now, 30), 5)
  const el = $('#top-products')
  if (!top.length) { el.innerHTML = emptyState('No sales yet.'); return }
  const max = top[0].revenue
  el.innerHTML = `<ul class="list-unstyled mb-0 top-product">${top.map((t) => `
    <li class="d-flex align-items-center gap-3 mb-3">
      ${categoryThumb(t.product.category)}
      <div class="flex-grow-1 min-w-0">
        <div class="d-flex justify-content-between gap-2">
          <span class="fw-bold text-truncate">${escapeHtml(t.product.name)}</span>
          <span class="fw-bold text-nowrap">${formatCurrency(t.revenue, { compact: true })}</span>
        </div>
        <div class="d-flex justify-content-between small text-muted mb-1">
          <span>${escapeHtml(t.product.category)}</span><span>${t.units} sold</span>
        </div>
        <div class="progress" role="progressbar" aria-label="${escapeHtml(t.product.name)} share" aria-valuenow="${Math.round((t.revenue / max) * 100)}" aria-valuemin="0" aria-valuemax="100">
          <div class="progress-bar bg-primary" style="width:${(t.revenue / max) * 100}%"></div>
        </div>
      </div>
    </li>`).join('')}</ul>`
}

function renderActivity() {
  const link = (o) => `<a href="orders.html?q=${encodeURIComponent(o.id)}" class="fw-bold">${escapeHtml(o.id)}</a>`
  const who = (o) => `<strong>${escapeHtml(o.customer.name)}</strong>`
  const STATUS_COPY = {
    pending: ['warning', (o) => `${who(o)} placed ${link(o)}`],
    processing: ['info', (o) => `${link(o)} for ${who(o)} is being packed`],
    shipped: ['primary', (o) => `${link(o)} shipped to ${who(o)}`],
    delivered: ['success', (o) => `${link(o)} delivered to ${who(o)}`],
    cancelled: ['secondary', (o) => `${who(o)} cancelled ${link(o)}`],
    refunded: ['danger', (o) => `${link(o)} refunded to ${who(o)}`],
  }
  const latest = state.store.orders.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6)
  $('#activity-feed').innerHTML = `<ul class="activity-feed">${latest.map((o) => {
    const [color, sentence] = STATUS_COPY[o.status]
    return `<li>
        <span class="dot bg-${color}"></span>
        <div class="small">${sentence(o)}</div>
        <div class="text-muted" style="font-size:.75rem">${timeAgo(o.date, state.now)} · ${formatCurrency(o.total)}</div>
      </li>`
  }).join('')}</ul>`
}

let recentTable
function renderRecentOrders() {
  if (!recentTable) {
    recentTable = new DataTable($('#recent-orders'), {
      paginate: false,
      sort: { key: 'date', dir: 'desc' },
      columns: [
        { key: 'id', label: 'Order', className: 'text-nowrap', render: (o) => `<span class="fw-bold">${escapeHtml(o.id)}</span>` },
        { key: 'customer.name', label: 'Customer', render: (o) => escapeHtml(o.customer.name) },
        { key: 'date', label: 'Date', headerClass: 'd-none d-md-table-cell', className: 'd-none d-md-table-cell text-nowrap', render: (o) => formatDate(o.date) },
        { key: 'items', label: 'Items', headerClass: 'd-none d-lg-table-cell', className: 'd-none d-lg-table-cell', render: (o) => o.items.reduce((s, i) => s + i.quantity, 0) },
        { key: 'total', label: 'Total', className: 'fw-bold text-nowrap', render: (o) => formatCurrency(o.total) },
        { key: 'status', label: 'Status', render: (o) => statusBadge(o.status) },
      ],
      onRowClick: (order) => openOrderModal(order, { onUpdated: handleOrderUpdated }),
    })
  }
  recentTable.setData(state.store.orders.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7))
}

function handleOrderUpdated(updated) {
  state.store.orders = state.store.orders.map((o) => (o.id === updated.id ? updated : o))
  renderAll()
  recentTable.flash(updated.id)
}

function renderAll() {
  renderKpis()
  renderRevenueChart()
  renderGoal()
  renderCategories()
  renderTopProducts()
  renderActivity()
  renderRecentOrders()
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------
async function load() {
  showLoading()
  try {
    state.store = await loadStore(['meta', 'products', 'customers', 'orders'])
    configureFormat(state.store.meta)
    state.now = referenceDate(state.store.meta, state.store.orders)
    $('[data-as-of]').textContent = formatDate(state.now, { day: 'numeric', month: 'long', year: 'numeric' })
    renderAll()
  } catch (err) {
    console.error(err)
    showError(err)
  }
}

$$('[data-range-group] input').forEach((input) => input.addEventListener('change', () => {
  state.range = input.value
  if (state.store) renderRevenueChart()
}))

let wasNarrow = window.innerWidth < 576
window.addEventListener('resize', debounce(() => {
  const narrow = window.innerWidth < 576
  if (narrow !== wasNarrow && state.store) renderRevenueChart()
  wasNarrow = narrow
}, 200))

initShell().then(({ profile }) => {
  if (!profile) return
  const hour = new Date().getHours()
  const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'
  $('[data-greeting]').textContent = `Good ${part}, ${profile.name.split(' ')[0]} 👋`
})
load()
