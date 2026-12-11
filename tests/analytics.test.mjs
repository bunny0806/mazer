import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  computeKpis, revenueSeries, categoryBreakdown, topProducts, statusBreakdown,
  monthlyGoal, inventorySummary, percentChange, sumRevenue, stockLevel, referenceDate,
} from '../src/assets/js/utils/analytics.js'
import { applyQuery, pageWindow, toCsv } from '../src/assets/js/utils/query.js'

const now = new Date('2026-12-10T12:00:00Z')
const iso = (daysAgo) => new Date(now.getTime() - daysAgo * 86400000).toISOString()
const product = (id, category, price) => ({ id, name: `P${id}`, category, price, stock: 5, status: 'active' })
const order = (id, daysAgo, total, status = 'delivered', items = []) => ({ id, date: iso(daysAgo), total, status, items })

test('percentChange handles zero baselines', () => {
  assert.equal(percentChange(150, 100), 0.5)
  assert.equal(percentChange(0, 0), 0)
  assert.equal(percentChange(10, 0), 1)
})

test('cancelled and refunded orders are excluded from revenue', () => {
  const orders = [order(1, 1, 100), order(2, 1, 50, 'cancelled'), order(3, 1, 25, 'refunded'), order(4, 1, 10, 'pending')]
  assert.equal(sumRevenue(orders), 110)
})

test('computeKpis compares the current window with the previous one', () => {
  const orders = [order(1, 2, 200), order(2, 10, 100), order(3, 40, 150), order(4, 45, 50, 'cancelled')]
  const customers = [{ id: 1, joinedAt: iso(3) }, { id: 2, joinedAt: iso(35) }, { id: 3, joinedAt: iso(36) }]
  const k = computeKpis({ orders, customers }, now, 30)
  assert.equal(k.revenue.value, 300)
  assert.equal(k.revenue.previous, 150)
  assert.equal(k.revenue.change, 1)
  assert.equal(k.orders.value, 2)
  assert.equal(k.orders.previous, 2)
  assert.equal(k.aov.value, 150)
  assert.equal(k.customers.value, 1)
  assert.equal(k.customers.previous, 2)
  assert.equal(k.revenue.trend.length, 30)
  assert.equal(k.revenue.trend.reduce((a, b) => a + b, 0), 300)
})

test('revenueSeries returns daily and monthly buckets', () => {
  const orders = [order(1, 0, 100), order(2, 1, 50), order(3, 100, 70)]
  const week = revenueSeries(orders, now, '7d')
  assert.equal(week.dates.length, 7)
  assert.equal(week.revenue.reduce((a, b) => a + b, 0), 150)
  const year = revenueSeries(orders, now, '12m')
  assert.equal(year.dates.length, 12)
  assert.equal(year.revenue.reduce((a, b) => a + b, 0), 220)
})

test('category and product aggregation use line items', () => {
  const a = product(1, 'Books', 100)
  const b = product(2, 'Beauty', 300)
  const orders = [
    order(1, 1, 500, 'delivered', [{ productId: 1, product: a, quantity: 2, price: 100 }, { productId: 2, product: b, quantity: 1, price: 300 }]),
    order(2, 1, 900, 'cancelled', [{ productId: 2, product: b, quantity: 3, price: 300 }]),
  ]
  assert.deepEqual(categoryBreakdown(orders), [{ category: 'Beauty', revenue: 300 }, { category: 'Books', revenue: 200 }])
  const top = topProducts(orders, 1)
  assert.equal(top.length, 1)
  assert.equal(top[0].product.id, 2)
})

test('statusBreakdown counts every status', () => {
  const counts = statusBreakdown([order(1, 1, 1, 'pending'), order(2, 1, 1, 'pending'), order(3, 1, 1, 'shipped')])
  assert.equal(counts.pending, 2)
  assert.equal(counts.shipped, 1)
  assert.equal(counts.delivered, 0)
})

test('monthlyGoal projects the run-rate to month end', () => {
  const goal = monthlyGoal([order(1, 1, 1000)], now, 10000)
  assert.equal(goal.mtd, 1000)
  assert.ok(goal.projected > goal.mtd)
  assert.equal(goal.progress, 0.1)
})

test('inventory helpers', () => {
  const products = [{ ...product(1, 'A', 10), stock: 0 }, { ...product(2, 'A', 10), stock: 3 }, { ...product(3, 'A', 10), stock: 50 }]
  const s = inventorySummary(products)
  assert.deepEqual([s.outOfStock, s.lowStock, s.inventoryValue], [1, 1, 530])
  assert.deepEqual([stockLevel(0), stockLevel(4), stockLevel(40)], ['out', 'low', 'in'])
})

test('applyQuery searches, filters, sorts and paginates', () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({ id: i + 1, name: i % 2 ? 'odd' : 'even', meta: { score: 25 - i } }))
  const r = applyQuery(rows, {
    search: 'od', searchFields: ['name'], filters: { name: 'odd' },
    sort: { key: 'meta.score', dir: 'asc' }, page: 2, pageSize: 5,
  })
  assert.equal(r.total, 12)
  assert.equal(r.pages, 3)
  assert.equal(r.rows.length, 5)
  assert.ok(r.rows[0].meta.score < r.rows[4].meta.score)
  assert.equal(applyQuery(rows, { page: 99, pageSize: 10 }).page, 3)
})

test('pageWindow and toCsv', () => {
  assert.deepEqual(pageWindow(5, 10), [1, '…', 4, 5, 6, '…', 10])
  const csv = toCsv([{ a: 'x,y', b: 'he said "hi"' }], [{ label: 'A', value: 'a' }, { label: 'B', value: 'b' }])
  assert.equal(csv, 'A,B\n"x,y","he said ""hi"""')
})

test('sample data.json is consistent', () => {
  const db = JSON.parse(readFileSync(new URL('../src/static/data/data.json', import.meta.url)))
  const productIds = new Set(db.products.map((p) => p.id))
  const customerIds = new Set(db.customers.map((c) => c.id))
  for (const o of db.orders) {
    assert.ok(customerIds.has(o.customerId), `${o.id} has unknown customer`)
    o.items.forEach((it) => assert.ok(productIds.has(it.productId), `${o.id} has unknown product`))
    const subtotal = o.items.reduce((s, it) => s + it.price * it.quantity, 0)
    assert.equal(o.total, subtotal + o.shipping, `${o.id} total mismatch`)
  }
  assert.equal(referenceDate(db.meta).toISOString(), db.meta.generatedAt)
})
