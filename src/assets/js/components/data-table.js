/**
 * Reusable, dependency-free DataTable built on Bootstrap 5 table markup.
 *
 * Features: sortable headers (mouse + keyboard, aria-sort), external search /
 * filters, pagination with page-size selector, clickable rows, empty state
 * and a "flash" highlight for rows that were just updated.
 *
 *   const table = new DataTable(el, {
 *     columns: [{ key: 'id', label: 'Order', sortable: true, render: (row) => ... }],
 *     searchFields: ['id', 'customer.name'],
 *     onRowClick: (row) => ...,
 *   })
 *   table.setData(rows)
 *   table.setQuery({ search: 'abc', filters: { status: 'pending' } })
 */
import { applyQuery, pageWindow } from '../utils/query.js'
import { emptyState } from '../utils/dom.js'
import { escapeHtml } from '../utils/format.js'

const PAGE_SIZES = [10, 25, 50]

export class DataTable {
  constructor(container, options) {
    this.el = container
    this.options = {
      rowId: (row) => row.id,
      pageSize: 10,
      paginate: true,
      emptyMessage: 'No records match your filters.',
      onQueryChange: () => {},
      ...options,
    }
    this.rows = []
    this.query = {
      search: '',
      filters: {},
      sort: options.sort ?? null,
      page: 1,
      pageSize: this.options.paginate ? this.options.pageSize : 0,
      ...options.initialQuery,
    }
    this.result = null
    this.bindEvents()
  }

  setData(rows) {
    this.rows = rows
    this.render()
  }

  /** Merge query changes; any change other than paging resets to page 1. */
  setQuery(partial) {
    const resetsPage = Object.keys(partial).some((k) => k !== 'page')
    this.query = { ...this.query, ...partial, ...(resetsPage && !('page' in partial) ? { page: 1 } : {}) }
    this.render()
    this.options.onQueryChange(this.query)
  }

  /** All rows matching the current search/filters (ignores paging). */
  getFiltered() {
    return this.result?.filtered ?? []
  }

  /** Briefly highlight a row (e.g. after it was edited). */
  flash(id) {
    const tr = this.el.querySelector(`tr[data-row-id="${CSS.escape(String(id))}"]`)
    if (!tr) return
    tr.classList.remove('row-flash')
    void tr.offsetWidth // restart animation
    tr.classList.add('row-flash')
  }

  render() {
    const { columns, searchFields, rowId, onRowClick, paginate, emptyMessage } = this.options
    this.result = applyQuery(this.rows, { ...this.query, searchFields })
    const { rows, total, pages, page } = this.result
    this.query.page = page

    const sortState = (col) => {
      if (!col.sortable) return ''
      const active = this.query.sort?.key === (col.sortKey ?? col.key)
      const dir = active ? this.query.sort.dir : null
      const aria = active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'
      const icon = !active ? 'arrow-down-up' : dir === 'asc' ? 'sort-up' : 'sort-down'
      return { aria, icon }
    }

    const head = columns.map((col) => {
      const s = sortState(col)
      return col.sortable
        ? `<th scope="col" class="sortable ${col.headerClass ?? ''}" tabindex="0" data-sort-key="${col.sortKey ?? col.key}" aria-sort="${s.aria}">
             ${escapeHtml(col.label)} <i class="bi bi-${s.icon} sort-icon ms-1"></i></th>`
        : `<th scope="col" class="${col.headerClass ?? ''}">${escapeHtml(col.label)}</th>`
    }).join('')

    const body = rows.map((row) => `<tr data-row-id="${escapeHtml(rowId(row))}" ${onRowClick ? 'class="clickable" tabindex="0"' : ''}>
        ${columns.map((col) => `<td class="${col.className ?? ''}">${col.render ? col.render(row) : escapeHtml(row[col.key])}</td>`).join('')}
      </tr>`).join('')

    const from = total ? (page - 1) * (this.query.pageSize || total) + 1 : 0
    const to = this.query.pageSize ? Math.min(page * this.query.pageSize, total) : total

    this.el.innerHTML = `
      <div class="table-responsive">
        <table class="table table-hover data-table mb-0">
          <thead><tr>${head}</tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
      ${total === 0 ? emptyState(emptyMessage, 'search') : ''}
      ${paginate && total > 0 ? `
      <div class="table-footer pt-3">
        <div class="d-flex align-items-center gap-2 small text-muted">
          <span>Showing <strong>${from}–${to}</strong> of <strong>${total}</strong></span>
          <select class="form-select form-select-sm w-auto" data-page-size aria-label="Rows per page">
            ${PAGE_SIZES.map((n) => `<option value="${n}" ${n === this.query.pageSize ? 'selected' : ''}>${n} / page</option>`).join('')}
          </select>
        </div>
        <nav aria-label="Table pagination">
          <ul class="pagination pagination-primary pagination-sm">
            <li class="page-item ${page === 1 ? 'disabled' : ''}"><button class="page-link" data-page="${page - 1}" aria-label="Previous"><i class="bi bi-chevron-left"></i></button></li>
            ${pageWindow(page, pages).map((p) => p === '…'
              ? '<li class="page-item disabled"><span class="page-link">…</span></li>'
              : `<li class="page-item ${p === page ? 'active' : ''}" ${p === page ? 'aria-current="page"' : ''}><button class="page-link" data-page="${p}">${p}</button></li>`).join('')}
            <li class="page-item ${page === pages ? 'disabled' : ''}"><button class="page-link" data-page="${page + 1}" aria-label="Next"><i class="bi bi-chevron-right"></i></button></li>
          </ul>
        </nav>
      </div>` : ''}`
  }

  bindEvents() {
    const toggleSort = (th) => {
      const key = th.dataset.sortKey
      const current = this.query.sort
      const dir = current?.key === key && current.dir === 'asc' ? 'desc' : 'asc'
      this.setQuery({ sort: { key, dir }, page: this.query.page })
    }
    const rowFor = (tr) => this.result.rows.find((r) => String(this.options.rowId(r)) === tr.dataset.rowId)

    this.el.addEventListener('click', (e) => {
      const th = e.target.closest('th.sortable')
      if (th) return toggleSort(th)

      const pageBtn = e.target.closest('[data-page]')
      if (pageBtn) {
        this.setQuery({ page: Number(pageBtn.dataset.page) })
        this.el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        return
      }

      const tr = e.target.closest('tbody tr[data-row-id]')
      if (tr && this.options.onRowClick && !e.target.closest('a, button, select, input')) {
        this.options.onRowClick(rowFor(tr))
      }
    })

    this.el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      const th = e.target.closest('th.sortable')
      if (th) { e.preventDefault(); return toggleSort(th) }
      const tr = e.target.closest('tbody tr.clickable')
      if (tr && e.target === tr) { e.preventDefault(); this.options.onRowClick(rowFor(tr)) }
    })

    this.el.addEventListener('change', (e) => {
      if (e.target.matches('[data-page-size]')) this.setQuery({ pageSize: Number(e.target.value) })
    })
  }
}
