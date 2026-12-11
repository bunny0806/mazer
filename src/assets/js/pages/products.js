/**
 * Products page: inventory summary, category pills, search / stock filter /
 * sort, grid <-> list views (the list reuses the DataTable component) and an
 * add / edit form with Bootstrap 5 validation that writes through the API.
 */
import { api, hydrateOrders } from '../services/api.js'
import { initShell } from '../components/shell.js'
import { DataTable } from '../components/data-table.js'
import { categoryClass, categoryIcon, categoryThumb } from '../components/category.js'
import { inventorySummary, isRevenueOrder, stockLevel } from '../utils/analytics.js'
import { applyQuery } from '../utils/query.js'
import { configureFormat, escapeHtml, formatCurrency, formatNumber } from '../utils/format.js'
import { $, $$, debounce, emptyState, renderError, skeleton, stockBadge, toast } from '../utils/dom.js'

const params = new URLSearchParams(window.location.search)
const state = {
  products: [],
  categories: [],
  category: 'all',
  stock: params.get('stock') ?? 'all',
  sort: 'revenue:desc',
  view: 'grid',
}

const modalEl = $('#productModal')
const form = $('#product-form')

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
function renderStats() {
  const s = inventorySummary(state.products)
  const stats = [
    ['Products', formatNumber(s.total), `${s.active} active`, 'box-seam', 'tint-books', null],
    ['Inventory value', formatCurrency(s.inventoryValue, { compact: true }), 'at selling price', 'cash-stack', 'tint-electronics', null],
    ['Low stock', formatNumber(s.lowStock), 'under 10 units', 'exclamation-triangle', 'tint-home-kitchen', 'low'],
    ['Out of stock', formatNumber(s.outOfStock), 'needs restock', 'x-octagon', 'tint-fashion', 'out'],
  ]
  $('#inventory-stats').innerHTML = stats.map(([label, value, hint, icon, tint, filter]) => `
    <div class="col-6 col-xl-3">
      <div class="card kpi-card ${filter ? 'clickable-card' : ''}" ${filter ? `role="button" tabindex="0" data-stock-shortcut="${filter}" title="Show ${label.toLowerCase()} products"` : ''}>
        <div class="card-body pb-4 d-flex justify-content-between align-items-start gap-2">
          <div class="min-w-0">
            <div class="kpi-label">${label}</div>
            <div class="kpi-value">${value}</div>
            <small class="text-muted">${hint}</small>
          </div>
          <span class="kpi-icon ${tint} d-none d-sm-grid"><i class="bi bi-${icon}"></i></span>
        </div>
      </div>
    </div>`).join('')
}

function renderPills() {
  const counts = state.products.reduce((acc, p) => ({ ...acc, [p.category]: (acc[p.category] ?? 0) + 1 }), {})
  const pills = [['all', 'All', state.products.length], ...state.categories.map((c) => [c.name, c.name, counts[c.name] ?? 0])]
  $('#category-pills').innerHTML = pills.map(([value, label, count]) => `
    <button type="button" class="btn btn-sm ${state.category === value ? 'btn-primary' : 'btn-outline-secondary'}" data-category="${escapeHtml(value)}" aria-pressed="${state.category === value}">
      ${value === 'all' ? '' : `<i class="bi bi-${categoryIcon(value)} me-1"></i>`}${escapeHtml(label)} <span class="opacity-75">(${count})</span>
    </button>`).join('')
}

function query() {
  const [key, dir] = state.sort.split(':')
  return applyQuery(state.products, {
    search: $('#product-search').value,
    searchFields: ['name', 'sku'],
    filters: {
      category: state.category,
      stockLevel: state.stock,
    },
    sort: { key, dir },
  })
}

function productCard(p) {
  return `<div class="col-12 col-sm-6 col-lg-4 col-xxl-3">
    <article class="card product-card border mb-0">
      <div class="card-body d-flex flex-column">
        <div class="product-visual ${categoryClass(p.category)} mb-3 position-relative">
          <i class="bi bi-${categoryIcon(p.category)}"></i>
          ${p.status === 'draft' ? '<span class="badge bg-secondary position-absolute top-0 start-0 m-2 fs-7">Draft</span>' : ''}
        </div>
        <div class="d-flex justify-content-between small text-muted mb-1">
          <span>${escapeHtml(p.category)}</span><span>${escapeHtml(p.sku)}</span>
        </div>
        <h5 class="product-name mb-2">${escapeHtml(p.name)}</h5>
        <div class="d-flex justify-content-between align-items-center mb-2">
          <span class="price">${formatCurrency(p.price)}</span>
          <span class="rating" aria-label="${p.rating ? `Rated ${p.rating} out of 5` : 'Not rated yet'}"><i class="bi bi-star-fill"></i> ${p.rating ? p.rating.toFixed(1) : 'New'}</span>
        </div>
        <div class="mb-3">${stockBadge(p.stockLevel, p.stock)}</div>
        <div class="d-flex justify-content-between align-items-center mt-auto pt-2 border-top">
          <small class="text-muted"><strong class="text-body">${formatNumber(p.unitsSold)}</strong> sold · ${formatCurrency(p.revenue, { compact: true })}</small>
          <button type="button" class="btn btn-sm btn-light-primary" data-edit="${p.id}" aria-label="Edit ${escapeHtml(p.name)}"><i class="bi bi-pencil"></i></button>
        </div>
      </div>
    </article>
  </div>`
}

const listTable = new DataTable($('#product-list'), {
  pageSize: 10,
  columns: [
    { key: 'name', label: 'Product', sortable: true, render: (p) => `<div class="d-flex align-items-center gap-2 top-product">${categoryThumb(p.category)}<div class="min-w-0"><div class="fw-bold text-truncate">${escapeHtml(p.name)}</div><small class="text-muted">${escapeHtml(p.sku)}</small></div></div>` },
    { key: 'category', label: 'Category', sortable: true, headerClass: 'd-none d-md-table-cell', className: 'd-none d-md-table-cell' },
    { key: 'price', label: 'Price', sortable: true, className: 'text-nowrap', render: (p) => formatCurrency(p.price) },
    { key: 'stock', label: 'Stock', sortable: true, render: (p) => stockBadge(p.stockLevel, p.stock) },
    { key: 'unitsSold', label: 'Sold', sortable: true, headerClass: 'd-none d-lg-table-cell', className: 'd-none d-lg-table-cell', render: (p) => formatNumber(p.unitsSold) },
    { key: 'revenue', label: 'Revenue', sortable: true, headerClass: 'd-none d-sm-table-cell', className: 'd-none d-sm-table-cell text-nowrap', render: (p) => formatCurrency(p.revenue) },
    { key: 'actions', label: '', className: 'text-end', render: (p) => `<button type="button" class="btn btn-sm btn-light-primary" data-edit="${p.id}" aria-label="Edit"><i class="bi bi-pencil"></i></button>` },
  ],
})

function renderProducts() {
  const { filtered } = query()
  $('#product-count').textContent = `${filtered.length} of ${state.products.length} products`
  $('#stock-filter').value = state.stock

  if (state.view === 'grid') {
    $('#product-grid').innerHTML = filtered.length
      ? filtered.map(productCard).join('')
      : `<div class="col-12">${emptyState('No products match your filters.', 'search')}</div>`
  } else {
    listTable.setData(filtered)
  }
  $('#product-grid').classList.toggle('d-none', state.view !== 'grid')
  $('#product-list').classList.toggle('d-none', state.view !== 'list')
}

function renderAll() {
  renderStats()
  renderPills()
  renderProducts()
}

// ---------------------------------------------------------------------------
// Add / edit form
// ---------------------------------------------------------------------------
function openForm(product = null) {
  form.reset()
  form.classList.remove('was-validated')
  form.category.innerHTML = '<option value="">Choose…</option>'
    + state.categories.map((c) => `<option>${escapeHtml(c.name)}</option>`).join('')
  $('#productModalTitle').textContent = product ? `Edit ${product.name}` : 'Add product'
  $('[data-submit-label]').textContent = product ? 'Save changes' : 'Add product'

  if (product) {
    form.productId.value = product.id
    form.productName.value = product.name
    form.category.value = product.category
    form.sku.value = product.sku
    form.price.value = product.price
    form.stock.value = product.stock
    form.active.checked = product.status === 'active'
  } else {
    form.productId.value = ''
    form.sku.value = suggestSku()
  }
  window.bootstrap.Modal.getOrCreateInstance(modalEl).show()
}

function suggestSku(category = form.category.value) {
  const words = (category || 'Product').match(/[A-Za-z]+/g)
  const prefix = (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase()
  const next = state.products.reduce((max, p) => Math.max(max, Number(p.id) || 0), 0) + 1
  return `${prefix}-${String(next).padStart(4, '0')}`
}

form.category.addEventListener('change', () => {
  if (!form.productId.value) form.sku.value = suggestSku()
})

form.sku.addEventListener('input', () => {
  const sku = form.sku.value.toUpperCase()
  const clash = state.products.some((p) => p.sku === sku && String(p.id) !== form.productId.value)
  form.sku.setCustomValidity(clash ? 'SKU already exists' : '')
  form.sku.nextElementSibling.textContent = clash ? 'This SKU is already used by another product.' : 'Format: two letters, dash, four digits.'
})

form.addEventListener('submit', async (e) => {
  e.preventDefault()
  form.sku.dispatchEvent(new Event('input'))
  form.classList.add('was-validated')
  if (!form.checkValidity()) {
    form.querySelector(':invalid')?.focus()
    return
  }

  const payload = {
    name: form.productName.value.trim(),
    category: form.category.value,
    sku: form.sku.value.toUpperCase(),
    price: Number(form.price.value),
    stock: Number(form.stock.value),
    status: form.active.checked ? 'active' : 'draft',
  }
  const submit = form.querySelector('[type=submit]')
  submit.disabled = true
  submit.querySelector('.spinner-border').classList.remove('d-none')

  try {
    const id = form.productId.value
    if (id) {
      const saved = await api.update('products', id, payload)
      state.products = state.products.map((p) => (String(p.id) === id ? decorate(saved, p) : p))
      toast(`${saved.name} updated`)
    } else {
      const saved = await api.create('products', { ...payload, rating: 0, createdAt: new Date().toISOString() })
      state.products = [decorate(saved), ...state.products]
      state.sort = 'createdAt:desc'
      $('#product-sort').value = state.sort
      toast(`${saved.name} added to the catalogue`)
    }
    window.bootstrap.Modal.getOrCreateInstance(modalEl).hide()
    renderAll()
  } catch (err) {
    toast(`Save failed: ${err.message}`, { variant: 'danger', icon: 'x-octagon-fill' })
  } finally {
    submit.disabled = false
    submit.querySelector('.spinner-border').classList.add('d-none')
  }
})

/** Attach derived fields (stock level, sales) to a product record. */
function decorate(product, previous = { unitsSold: 0, revenue: 0 }) {
  return { ...product, stockLevel: stockLevel(product.stock), unitsSold: previous.unitsSold, revenue: previous.revenue }
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
$('#add-product').addEventListener('click', () => openForm())
$('#product-search').addEventListener('input', debounce(renderProducts, 200))
$('#stock-filter').addEventListener('change', (e) => { state.stock = e.target.value; renderProducts() })
$('#product-sort').addEventListener('change', (e) => { state.sort = e.target.value; renderProducts() })
$$('input[name=view]').forEach((r) => r.addEventListener('change', () => { state.view = r.value; renderProducts() }))

$('#category-pills').addEventListener('click', (e) => {
  const pill = e.target.closest('[data-category]')
  if (!pill) return
  state.category = pill.dataset.category
  renderPills()
  renderProducts()
})

document.addEventListener('click', (e) => {
  const edit = e.target.closest('[data-edit]')
  if (edit) openForm(state.products.find((p) => String(p.id) === edit.dataset.edit))

  const shortcut = e.target.closest('[data-stock-shortcut]')
  if (shortcut) {
    state.stock = state.stock === shortcut.dataset.stockShortcut ? 'all' : shortcut.dataset.stockShortcut
    renderProducts()
  }
})
$('#inventory-stats').addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-stock-shortcut]')) {
    e.preventDefault()
    e.target.click()
  }
})

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------
async function load() {
  $('#product-grid').innerHTML = Array.from({ length: 8 }, () =>
    `<div class="col-12 col-sm-6 col-lg-4 col-xxl-3"><div class="card border mb-0"><div class="card-body">${skeleton(6, { height: '1.1rem' })}</div></div></div>`).join('')
  try {
    const [meta, categories, products, customers, orders] = await Promise.all(
      ['meta', 'categories', 'products', 'customers', 'orders'].map((r) => api.list(r)),
    )
    configureFormat(meta)
    $('[data-currency-symbol]').textContent = formatCurrency(0).replace(/[\d.,\s]/g, '')

    // Sales per product (all time, excluding cancelled/refunded)
    const sales = new Map()
    hydrateOrders(orders, customers, products).filter(isRevenueOrder).forEach((o) => {
      o.items.forEach((it) => {
        const s = sales.get(it.productId) ?? { unitsSold: 0, revenue: 0 }
        s.unitsSold += it.quantity
        s.revenue += it.quantity * it.price
        sales.set(it.productId, s)
      })
    })

    state.categories = categories
    state.products = products.map((p) => decorate(p, sales.get(p.id)))
    renderAll()
  } catch (err) {
    console.error(err)
    $('#product-grid').innerHTML = '<div class="col-12" id="product-error"></div>'
    renderError($('#product-error'), err, load)
  }
}

initShell()
load()
