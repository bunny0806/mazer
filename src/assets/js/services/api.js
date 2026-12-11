/**
 * API service layer.
 *
 * Every component talks to data through this module only, never through
 * fetch() directly. That keeps the UI independent of where the data lives:
 *
 *  - Mock mode (default): data is read from `data/data.json` (served from
 *    src/static/data/data.json). Network latency is simulated and any writes
 *    (status updates, new products) are persisted to localStorage so the demo
 *    behaves like a real backend across page reloads.
 *
 *  - HTTP mode: set VITE_API_BASE_URL (see .env.example) and the very same
 *    calls go to a REST API, e.g. `json-server src/static/data/data.json`:
 *      GET    {base}/orders          -> list
 *      GET    {base}/orders/:id      -> one
 *      PATCH  {base}/orders/:id      -> update
 *      POST   {base}/products        -> create
 *
 * Demo switches (query string):
 *   ?simulateError=1   every request fails -> shows error states + retry
 *   ?latency=2000      override the simulated latency in ms
 */

const BASE_URL = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/$/, '')
const MOCK_URL = 'data/data.json'
const STORAGE_PREFIX = 'shoppulse:db:'

const params = new URLSearchParams(window.location.search)
const SIMULATE_ERROR = params.has('simulateError')
const LATENCY = Number(params.get('latency') ?? 450)

export const API_MODE = BASE_URL ? 'http' : 'mock'

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const clone = (value) => (value === undefined ? value : JSON.parse(JSON.stringify(value)))

// ---------------------------------------------------------------------------
// Mock backend
// ---------------------------------------------------------------------------
let dbPromise = null

function loadDb() {
  if (!dbPromise) {
    dbPromise = fetch(MOCK_URL)
      .then((res) => {
        if (!res.ok) throw new ApiError(`Could not load ${MOCK_URL} (${res.status})`, res.status)
        return res.json()
      })
      .then((db) => {
        // Apply locally persisted writes on top of the pristine JSON
        Object.keys(db).forEach((key) => {
          const saved = localStorage.getItem(STORAGE_PREFIX + key)
          if (saved) {
            try { db[key] = JSON.parse(saved) } catch { localStorage.removeItem(STORAGE_PREFIX + key) }
          }
        })
        return db
      })
      .catch((err) => {
        dbPromise = null // allow retry
        throw err instanceof ApiError ? err : new ApiError(err.message)
      })
  }
  return dbPromise
}

function persist(db, resource) {
  try {
    localStorage.setItem(STORAGE_PREFIX + resource, JSON.stringify(db[resource]))
  } catch {
    /* storage full or disabled: keep the change in memory only */
  }
}

async function mockRequest(method, path, body) {
  await sleep(LATENCY + Math.random() * 150)
  if (SIMULATE_ERROR) throw new ApiError('Simulated server error (remove ?simulateError from the URL)', 500)

  const db = await loadDb()
  const [resource, rawId] = path.split('/').filter(Boolean)
  if (!(resource in db)) throw new ApiError(`Unknown resource "${resource}"`, 404)

  const collection = db[resource]
  const findIndex = () => collection.findIndex((item) => String(item.id) === String(rawId))

  switch (method) {
    case 'GET': {
      if (rawId === undefined) return clone(collection)
      const index = findIndex()
      if (index < 0) throw new ApiError(`${resource}/${rawId} not found`, 404)
      return clone(collection[index])
    }
    case 'PATCH': {
      const index = findIndex()
      if (index < 0) throw new ApiError(`${resource}/${rawId} not found`, 404)
      collection[index] = { ...collection[index], ...body }
      persist(db, resource)
      return clone(collection[index])
    }
    case 'POST': {
      const nextId = collection.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1
      const record = { id: nextId, ...body }
      collection.unshift(record)
      persist(db, resource)
      return clone(record)
    }
    default:
      throw new ApiError(`Method ${method} not supported by mock API`, 405)
  }
}

// ---------------------------------------------------------------------------
// Real HTTP backend
// ---------------------------------------------------------------------------
async function httpRequest(method, path, body) {
  let res
  try {
    res = await fetch(`${BASE_URL}/${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch (err) {
    throw new ApiError(`Network error: ${err.message}`)
  }
  if (!res.ok) throw new ApiError(`${method} /${path} failed (${res.status})`, res.status)
  return res.status === 204 ? null : res.json()
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
const request = (method, path, body) =>
  API_MODE === 'http' ? httpRequest(method, path, body) : mockRequest(method, path, body)

/** Emit a DOM event after writes so independent components can refresh. */
const emitChange = (resource, record) =>
  window.dispatchEvent(new CustomEvent('api:change', { detail: { resource, record } }))

export const api = {
  list: (resource) => request('GET', resource),
  get: (resource, id) => request('GET', `${resource}/${id}`),

  async update(resource, id, patch) {
    const record = await request('PATCH', `${resource}/${id}`, patch)
    emitChange(resource, record)
    return record
  },

  async create(resource, data) {
    const record = await request('POST', resource, data)
    emitChange(resource, record)
    return record
  },

  /** Singular resources (meta, profile) are plain objects, not arrays. */
  object: (resource) => request('GET', resource),

  /** Clear locally persisted writes (mock mode) and reload. */
  resetDemoData() {
    Object.keys(localStorage)
      .filter((key) => key.startsWith(STORAGE_PREFIX))
      .forEach((key) => localStorage.removeItem(key))
    dbPromise = null
  },
}

/**
 * Convenience loader used by the pages: fetches several resources in
 * parallel and resolves orders with their customer / product relations.
 */
export async function loadStore(resources = ['meta', 'products', 'customers', 'orders']) {
  const entries = await Promise.all(resources.map(async (r) => [r, await api.list(r)]))
  const store = Object.fromEntries(entries)

  if (store.orders && store.customers && store.products) {
    store.orders = hydrateOrders(store.orders, store.customers, store.products)
  }
  return store
}

/** Join orders with customers and products (normalised data -> view model). */
export function hydrateOrders(orders, customers, products) {
  const customerById = new Map(customers.map((c) => [c.id, c]))
  const productById = new Map(products.map((p) => [p.id, p]))
  return orders.map((order) => ({
    ...order,
    customer: customerById.get(order.customerId) ?? { name: 'Unknown customer', email: '', city: '—' },
    items: order.items.map((item) => ({
      ...item,
      product: productById.get(item.productId) ?? { name: `Product #${item.productId}`, category: 'Unknown' },
    })),
  }))
}
