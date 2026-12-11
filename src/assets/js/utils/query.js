/**
 * Generic client-side query engine: search -> filter -> sort -> paginate.
 * Used by the reusable DataTable component (and unit-tested).
 */

/** Read a (possibly nested) value with a "a.b.c" path or accessor function. */
export const getValue = (row, key) =>
  typeof key === 'function' ? key(row) : String(key).split('.').reduce((obj, k) => obj?.[k], row)

/**
 * @param {object[]} rows
 * @param {object}   q
 * @param {string}   [q.search]        free-text search term
 * @param {Array}    [q.searchFields]  keys/accessors searched by q.search
 * @param {object}   [q.filters]       { key: value | (row) => boolean }; empty values are ignored
 * @param {object}   [q.sort]          { key, dir: 'asc' | 'desc' }
 * @param {number}   [q.page]          1-based page number
 * @param {number}   [q.pageSize]      rows per page (0 = no paging)
 */
export function applyQuery(rows, q = {}) {
  const { search = '', searchFields = [], filters = {}, sort, page = 1, pageSize = 0 } = q
  let result = rows

  const term = search.trim().toLowerCase()
  if (term) {
    result = result.filter((row) =>
      searchFields.some((field) => String(getValue(row, field) ?? '').toLowerCase().includes(term)),
    )
  }

  Object.entries(filters).forEach(([key, value]) => {
    if (value === '' || value === null || value === undefined || value === 'all') return
    result = typeof value === 'function'
      ? result.filter(value)
      : result.filter((row) => String(getValue(row, key)) === String(value))
  })

  if (sort?.key) {
    const dir = sort.dir === 'desc' ? -1 : 1
    result = [...result].sort((a, b) => {
      const va = getValue(a, sort.key)
      const vb = getValue(b, sort.key)
      if (va === vb) return 0
      if (va === undefined || va === null) return 1
      if (vb === undefined || vb === null) return -1
      return (typeof va === 'number' && typeof vb === 'number'
        ? va - vb
        : String(va).localeCompare(String(vb), undefined, { numeric: true })) * dir
    })
  }

  const total = result.length
  const pages = pageSize ? Math.max(1, Math.ceil(total / pageSize)) : 1
  const current = Math.min(Math.max(1, page), pages)
  const paged = pageSize ? result.slice((current - 1) * pageSize, current * pageSize) : result

  return { rows: paged, filtered: result, total, pages, page: current }
}

/** Compact page list with ellipses, e.g. [1, '…', 4, 5, 6, '…', 20]. */
export function pageWindow(current, pages, span = 1) {
  const list = []
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - current) <= span) list.push(p)
    else if (list[list.length - 1] !== '…') list.push('…')
  }
  return list
}

/** Convert rows to CSV text (RFC 4180 quoting). */
export function toCsv(rows, columns) {
  const escape = (v) => {
    const s = String(v ?? '')
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const header = columns.map((c) => escape(c.label)).join(',')
  const body = rows.map((row) => columns.map((c) => escape(getValue(row, c.value))).join(','))
  return [header, ...body].join('\n')
}
