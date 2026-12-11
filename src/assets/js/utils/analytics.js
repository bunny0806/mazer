/**
 * Pure data-transformation functions used by the dashboard.
 *
 * Nothing in here touches the DOM, so every metric shown on screen is derived
 * from raw records in data.json (and is unit-tested in /tests). Change the
 * data and every KPI, chart and list updates automatically.
 */

export const DAY_MS = 24 * 60 * 60 * 1000

/** Orders that count towards revenue. */
export const NON_REVENUE_STATUSES = ['cancelled', 'refunded']
export const isRevenueOrder = (order) => !NON_REVENUE_STATUSES.includes(order.status)

export const ORDER_STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded']

/**
 * The dashboard's "now". Uses meta.generatedAt when present so the sample
 * data always looks current, otherwise the latest order date.
 */
export function referenceDate(meta, orders = []) {
  if (meta?.generatedAt) return new Date(meta.generatedAt)
  const latest = orders.reduce((max, o) => (o.date > max ? o.date : max), '')
  return latest ? new Date(latest) : new Date()
}

const startOfDay = (date) => {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

/** Inclusive-exclusive window [now - days, now]. */
export function inLastDays(orders, now, days, offsetDays = 0) {
  const end = now.getTime() - offsetDays * DAY_MS
  const start = end - days * DAY_MS
  return orders.filter((o) => {
    const t = new Date(o.date).getTime()
    return t > start && t <= end
  })
}

export const sumRevenue = (orders) =>
  orders.filter(isRevenueOrder).reduce((sum, o) => sum + o.total, 0)

export const percentChange = (current, previous) =>
  previous === 0 ? (current === 0 ? 0 : 1) : (current - previous) / previous

/** Daily buckets for the last `days` days ending at `now`. */
export function dailyBuckets(now, days) {
  const end = startOfDay(now)
  return Array.from({ length: days }, (_, i) => new Date(end.getTime() - (days - 1 - i) * DAY_MS))
}

const dayKey = (date) => {
  const d = new Date(date)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}
const monthKey = (date) => {
  const d = new Date(date)
  return `${d.getFullYear()}-${d.getMonth()}`
}

/**
 * Headline KPIs for the last `days` days compared with the period before.
 * Each KPI includes a daily `trend` array used for sparklines.
 */
export function computeKpis({ orders, customers }, now, days = 30) {
  const current = inLastDays(orders, now, days)
  const previous = inLastDays(orders, now, days, days)

  const revenueNow = sumRevenue(current)
  const revenuePrev = sumRevenue(previous)
  const paidNow = current.filter(isRevenueOrder).length
  const paidPrev = previous.filter(isRevenueOrder).length
  const aovNow = paidNow ? revenueNow / paidNow : 0
  const aovPrev = paidPrev ? revenuePrev / paidPrev : 0

  const joinedIn = (offset) => {
    const end = now.getTime() - offset * DAY_MS
    const start = end - days * DAY_MS
    return customers.filter((c) => {
      const t = new Date(c.joinedAt).getTime()
      return t > start && t <= end
    })
  }
  const newNow = joinedIn(0).length
  const newPrev = joinedIn(days).length

  // Daily trend arrays for sparklines
  const buckets = dailyBuckets(now, days)
  const byDay = new Map(buckets.map((d) => [dayKey(d), { revenue: 0, orders: 0, customers: 0 }]))
  current.forEach((o) => {
    const b = byDay.get(dayKey(o.date))
    if (!b) return
    b.orders += 1
    if (isRevenueOrder(o)) b.revenue += o.total
  })
  joinedIn(0).forEach((c) => {
    const b = byDay.get(dayKey(c.joinedAt))
    if (b) b.customers += 1
  })
  const values = [...byDay.values()]

  return {
    revenue: { value: revenueNow, previous: revenuePrev, change: percentChange(revenueNow, revenuePrev), trend: values.map((v) => v.revenue) },
    orders: { value: current.length, previous: previous.length, change: percentChange(current.length, previous.length), trend: values.map((v) => v.orders) },
    aov: { value: aovNow, previous: aovPrev, change: percentChange(aovNow, aovPrev), trend: values.map((v) => (v.orders ? v.revenue / v.orders : 0)) },
    customers: { value: newNow, previous: newPrev, change: percentChange(newNow, newPrev), trend: values.map((v) => v.customers) },
  }
}

/**
 * Revenue + order count over time.
 * range: '7d' | '30d' (daily buckets) or '12m' (monthly buckets)
 */
export function revenueSeries(orders, now, range = '30d') {
  if (range === '12m') {
    const months = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 11 + i, 1))
    const map = new Map(months.map((m) => [monthKey(m), { revenue: 0, orders: 0 }]))
    orders.forEach((o) => {
      const bucket = map.get(monthKey(o.date))
      if (!bucket) return
      bucket.orders += 1
      if (isRevenueOrder(o)) bucket.revenue += o.total
    })
    return {
      granularity: 'month',
      dates: months.map((m) => m.toISOString()),
      revenue: [...map.values()].map((b) => b.revenue),
      orders: [...map.values()].map((b) => b.orders),
    }
  }

  const days = range === '7d' ? 7 : 30
  const buckets = dailyBuckets(now, days)
  const map = new Map(buckets.map((d) => [dayKey(d), { revenue: 0, orders: 0 }]))
  inLastDays(orders, now, days + 1).forEach((o) => {
    const bucket = map.get(dayKey(o.date))
    if (!bucket) return
    bucket.orders += 1
    if (isRevenueOrder(o)) bucket.revenue += o.total
  })
  return {
    granularity: 'day',
    dates: buckets.map((d) => d.toISOString()),
    revenue: [...map.values()].map((b) => b.revenue),
    orders: [...map.values()].map((b) => b.orders),
  }
}

/** Revenue per product category (uses hydrated order items). */
export function categoryBreakdown(orders) {
  const totals = new Map()
  orders.filter(isRevenueOrder).forEach((o) => {
    o.items.forEach((item) => {
      const category = item.product?.category ?? 'Other'
      totals.set(category, (totals.get(category) ?? 0) + item.price * item.quantity)
    })
  })
  return [...totals.entries()]
    .map(([category, revenue]) => ({ category, revenue }))
    .sort((a, b) => b.revenue - a.revenue)
}

/** Best-selling products by revenue. */
export function topProducts(orders, limit = 5) {
  const totals = new Map()
  orders.filter(isRevenueOrder).forEach((o) => {
    o.items.forEach((item) => {
      const entry = totals.get(item.productId) ?? { product: item.product, units: 0, revenue: 0 }
      entry.units += item.quantity
      entry.revenue += item.price * item.quantity
      totals.set(item.productId, entry)
    })
  })
  return [...totals.values()].sort((a, b) => b.revenue - a.revenue).slice(0, limit)
}

/** Count of orders per status, in a fixed display order. */
export function statusBreakdown(orders) {
  const counts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0]))
  orders.forEach((o) => { counts[o.status] = (counts[o.status] ?? 0) + 1 })
  return counts
}

/** Month-to-date revenue vs a monthly target, with a linear run-rate projection. */
export function monthlyGoal(orders, now, target) {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const elapsedDays = Math.max(1, (now - monthStart) / DAY_MS)
  const mtd = sumRevenue(orders.filter((o) => {
    const d = new Date(o.date)
    return d >= monthStart && d <= now
  }))
  const projected = (mtd / elapsedDays) * daysInMonth
  return {
    target,
    mtd,
    projected,
    progress: target ? mtd / target : 0,
    projectedProgress: target ? projected / target : 0,
    daysLeft: Math.max(0, Math.ceil(daysInMonth - elapsedDays)),
  }
}

/** Inventory health from the product catalogue. */
export function inventorySummary(products, lowStockThreshold = 10) {
  const active = products.filter((p) => p.status === 'active')
  return {
    total: products.length,
    active: active.length,
    outOfStock: active.filter((p) => p.stock === 0).length,
    lowStock: active.filter((p) => p.stock > 0 && p.stock < lowStockThreshold).length,
    inventoryValue: products.reduce((sum, p) => sum + p.price * p.stock, 0),
  }
}

export const stockLevel = (stock, threshold = 10) =>
  stock === 0 ? 'out' : stock < threshold ? 'low' : 'in'
