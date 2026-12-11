/**
 * Generates the sample dataset at src/static/data/data.json.
 *
 * The output is deterministic (seeded PRNG), so re-running the script always
 * produces the same file. Run with:  npm run data:generate
 *
 * The file is structured as top-level "collections" so it can also be served
 * as a real REST API with json-server:  npx json-server src/static/data/data.json
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(__dirname, '../src/static/data/data.json')

// ---------------------------------------------------------------------------
// Seeded PRNG (mulberry32) so the dataset is reproducible
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  return function () {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(20261210)
const int = (min, max) => Math.floor(rand() * (max - min + 1)) + min
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
const weighted = (entries) => {
  const total = entries.reduce((s, [, w]) => s + w, 0)
  let r = rand() * total
  for (const [value, w] of entries) {
    if ((r -= w) <= 0) return value
  }
  return entries[entries.length - 1][0]
}
const pad = (n, len = 2) => String(n).padStart(len, '0')
const isoDate = (d) => d.toISOString()

const TODAY = new Date('2026-12-10T18:00:00+05:30')
const DAY = 24 * 60 * 60 * 1000

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------
const catalog = {
  Electronics: [
    ['Wireless Earbuds Pro', 3499], ['Smart Watch S2', 5999], ['Bluetooth Speaker Mini', 1899],
    ['USB-C Fast Charger 65W', 1499], ['Mechanical Keyboard TKL', 4299],
  ],
  Fashion: [
    ['Classic Denim Jacket', 2499], ['Cotton Kurta Set', 1799], ['Running Sneakers', 3199],
    ['Leather Wallet', 899],
  ],
  'Home & Kitchen': [
    ['Ceramic Dinner Set (12 pc)', 2799], ['Air Fryer 4.2L', 6499], ['Steel Water Bottle 1L', 549],
    ['Cotton Bedsheet Queen', 1299],
  ],
  Beauty: [
    ['Vitamin C Face Serum', 699], ['Herbal Hair Oil 200ml', 349], ['Sunscreen SPF 50', 499],
  ],
  Sports: [
    ['Yoga Mat 6mm', 999], ['Adjustable Dumbbells 10kg', 3899], ['Cricket Bat English Willow', 4599],
  ],
  Books: [
    ['Atomic Habits (Paperback)', 499], ['The Psychology of Money', 399], ['Clean Code', 899],
    ['Ikigai', 299], ['Rich Dad Poor Dad', 349],
  ],
}

/** "Home & Kitchen" -> "HK", "Electronics" -> "EL" */
const skuPrefix = (category) => {
  const words = category.match(/[A-Za-z]+/g)
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase()
}

const products = []
let pid = 1
for (const [category, items] of Object.entries(catalog)) {
  for (const [name, price] of items) {
    const prefix = skuPrefix(category)
    products.push({
      id: pid,
      sku: `${prefix}-${pad(pid, 4)}`,
      name,
      category,
      price,
      stock: weighted([[int(0, 0), 1], [int(1, 9), 3], [int(10, 60), 8], [int(61, 250), 6]]),
      rating: Math.round((3.6 + rand() * 1.4) * 10) / 10,
      status: pid % 11 === 0 ? 'draft' : 'active',
      popularity: 0.4 + rand() * 1.6, // used only for generation, removed below
      createdAt: isoDate(new Date(TODAY.getTime() - int(120, 600) * DAY)),
    })
    pid++
  }
}

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------
const firstNames = ['Aarav', 'Vivaan', 'Aditya', 'Ishaan', 'Arjun', 'Sai', 'Reyansh', 'Krishna', 'Rohan', 'Kabir',
  'Ananya', 'Diya', 'Aadhya', 'Saanvi', 'Myra', 'Kiara', 'Isha', 'Meera', 'Riya', 'Priya',
  'Rahul', 'Neha', 'Karthik', 'Divya', 'Siddharth', 'Pooja', 'Varun', 'Sneha', 'Nikhil', 'Lakshmi']
const lastNames = ['Sharma', 'Verma', 'Iyer', 'Reddy', 'Nair', 'Patel', 'Gupta', 'Mehta', 'Rao', 'Das',
  'Kulkarni', 'Joshi', 'Menon', 'Singh', 'Chatterjee', 'Banerjee', 'Pillai', 'Shetty', 'Agarwal', 'Kapoor']
const cities = ['Mumbai', 'Bengaluru', 'Delhi', 'Hyderabad', 'Chennai', 'Pune', 'Kolkata', 'Ahmedabad', 'Jaipur', 'Kochi']

const customers = []
const usedNames = new Set()
for (let i = 1; customers.length < 80; i++) {
  const name = `${pick(firstNames)} ${pick(lastNames)}`
  if (usedNames.has(name)) continue
  usedNames.add(name)
  const [f, l] = name.toLowerCase().split(' ')
  customers.push({
    id: customers.length + 1,
    name,
    email: `${f}.${l}@example.com`,
    city: pick(cities),
    joinedAt: isoDate(new Date(TODAY.getTime() - (rand() < 0.25 ? int(0, 59) : int(60, 720)) * DAY)),
  })
}

// ---------------------------------------------------------------------------
// Orders — 12 months, with growth trend + festive-season (Oct/Nov) spike
// ---------------------------------------------------------------------------
const paymentMethods = [['UPI', 50], ['Card', 25], ['Cash on Delivery', 15], ['Net Banking', 10]]
const orders = []
let oid = 10001
for (let daysAgo = 364; daysAgo >= 0; daysAgo--) {
  const day = new Date(TODAY.getTime() - daysAgo * DAY)
  const month = day.getMonth()
  const growth = 1 + (364 - daysAgo) / 364 * 0.6
  // Festive season (Oct) and a year-end sale (Dec) drive demand peaks
  const festive = month === 9 ? 1.35 : month === 10 ? 1.25 : month === 11 ? 1.9 : 1
  const weekend = [0, 6].includes(day.getDay()) ? 1.25 : 1
  const count = Math.round((0.7 + rand() * 1.1) * growth * festive * weekend)

  for (let n = 0; n < count; n++) {
    const customer = pick(customers)
    const lineCount = weighted([[1, 6], [2, 3], [3, 1]])
    const items = []
    const chosen = new Set()
    while (items.length < lineCount) {
      const p = weighted(products.filter((x) => x.status === 'active').map((x) => [x, x.popularity]))
      if (chosen.has(p.id)) continue
      chosen.add(p.id)
      items.push({ productId: p.id, quantity: weighted([[1, 8], [2, 2], [3, 1]]), price: p.price })
    }
    const subtotal = items.reduce((s, it) => s + it.price * it.quantity, 0)
    const shipping = subtotal >= 999 ? 0 : 49

    let status
    if (daysAgo <= 1) status = weighted([['pending', 5], ['processing', 4], ['cancelled', 1]])
    else if (daysAgo <= 5) status = weighted([['processing', 3], ['shipped', 6], ['cancelled', 1]])
    else status = weighted([['delivered', 88], ['cancelled', 7], ['refunded', 5]])

    const placed = new Date(day)
    placed.setHours(int(8, 23), int(0, 59), int(0, 59))
    if (placed > TODAY) placed.setTime(TODAY.getTime() - int(10, 300) * 60 * 1000)

    orders.push({
      id: `ORD-${oid++}`,
      customerId: customer.id,
      date: isoDate(placed),
      items,
      subtotal,
      shipping,
      total: subtotal + shipping,
      status,
      paymentMethod: weighted(paymentMethods),
    })
  }
}
orders.sort((a, b) => b.date.localeCompare(a.date))

// Remove generation-only fields
products.forEach((p) => delete p.popularity)

// ---------------------------------------------------------------------------
// Notifications + misc
// ---------------------------------------------------------------------------
const lowStock = products.filter((p) => p.stock < 10 && p.status === 'active')
const notifications = [
  ...orders.filter((o) => o.status === 'pending').slice(0, 3).map((o, i) => ({
    id: i + 1, type: 'order', title: `New order ${o.id}`,
    message: `${customers.find((c) => c.id === o.customerId).name} placed an order of ₹${o.total.toLocaleString('en-IN')}`,
    createdAt: o.date, read: false,
  })),
  ...lowStock.slice(0, 3).map((p, i) => ({
    id: 10 + i, type: 'stock', title: p.stock === 0 ? 'Out of stock' : 'Low stock',
    message: `${p.name} has ${p.stock} unit${p.stock === 1 ? '' : 's'} left`,
    createdAt: isoDate(new Date(TODAY.getTime() - int(2, 30) * 60 * 60 * 1000)), read: false,
  })),
  {
    id: 20, type: 'review', title: 'New 5★ review',
    message: 'Wireless Earbuds Pro received a 5-star review', createdAt: isoDate(new Date(TODAY.getTime() - 26 * 60 * 60 * 1000)), read: true,
  },
  {
    id: 21, type: 'payout', title: 'Payout settled',
    message: 'Weekly payout has been credited to your bank account', createdAt: isoDate(new Date(TODAY.getTime() - 3 * DAY)), read: true,
  },
].sort((a, b) => b.createdAt.localeCompare(a.createdAt))

const data = {
  meta: {
    storeName: 'ShopPulse',
    currency: 'INR',
    locale: 'en-IN',
    generatedAt: isoDate(TODAY),
    monthlyRevenueTarget: 500000,
  },
  profile: {
    id: 1,
    name: 'Ananya Rao',
    role: 'Store Admin',
    email: 'ananya.rao@shoppulse.example',
  },
  categories: Object.keys(catalog).map((name, i) => ({ id: i + 1, name })),
  products,
  customers,
  orders,
  notifications,
}

mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(data, null, 2) + '\n')
console.log(`Wrote ${OUT}`)
console.log(`  products: ${products.length}, customers: ${customers.length}, orders: ${orders.length}, notifications: ${notifications.length}`)
