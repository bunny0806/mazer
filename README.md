<h1 align="center">ShopPulse Admin</h1>

<p align="center">
An e-commerce admin dashboard built by customising the
<a href="https://github.com/zuramai/mazer">Mazer</a> Bootstrap 5 template (MIT).<br>
Every number, chart, table and list on the store pages is generated from a single
<code>data.json</code> file through an API service layer that can be switched to a real REST backend.
</p>

![Overview page](docs/screenshots/overview.jpg)

| Orders | Order details & status workflow |
|---|---|
| ![Orders](docs/screenshots/orders.jpg) | ![Order modal](docs/screenshots/order-modal.jpg) |
| **Products** | **Add product (Bootstrap validation)** |
| ![Products](docs/screenshots/products.jpg) | ![Product form](docs/screenshots/product-form.jpg) |
| **Dark mode** | **Mobile** |
| ![Dark](docs/screenshots/overview-dark.jpg) | <img src="docs/screenshots/mobile.jpg" width="260" alt="Mobile"> |

---

## Contents

1. [Quick start](#1-quick-start)
2. [What I changed in Mazer](#2-what-i-changed-in-mazer)
3. [Features](#3-features)
4. [How the data binding works](#4-how-the-data-binding-works)
5. [Project structure](#5-project-structure)
6. [The data file and API endpoints](#6-the-data-file-and-api-endpoints)
7. [Testing](#7-testing)
8. [Design decisions and trade-offs](#8-design-decisions-and-trade-offs)

---

## 1. Quick start

You need Node 18+ and Yarn (or npm).

```bash
git clone https://github.com/<your-username>/mazer.git shoppulse
cd shoppulse
yarn install          # or: npm install
yarn dev              # http://localhost:5173  (store pages: index, orders, products)
```

| Command | What it does |
|---|---|
| `yarn dev` | Vite dev server with hot reload |
| `yarn build` | Production build to `dist/` (static, works from any sub-path) |
| `yarn preview` | Serve the production build locally |
| `yarn test` | Unit tests for analytics, query engine and data integrity (Node's built-in test runner) |
| `yarn data:generate` | Re-generate `src/static/data/data.json` (seeded, so the output is always the same) |
| `yarn api` | Serve `data.json` as a real REST API with json-server on port 3001 |

**Demo switches** (add to any store page URL):

- `?simulateError=1` makes every API call fail, so you can see the error states and the **Retry** buttons
- `?latency=2000` simulates a slow network (in ms), so you can see the loading skeletons
- **Reset demo data** in the avatar menu clears saved edits and restores the original `data.json`

**Deployment:** `.github/workflows/deploy.yml` runs the tests, builds the site and publishes it to GitHub Pages on every push to `main`. To turn it on, go to *Settings → Pages → Source: GitHub Actions*.

---

## 2. What I changed in Mazer

The aim was to work with Mazer's existing architecture (Vite, Nunjucks templates, SCSS variables, `sidebar-items.json`) rather than around it.

| Area | Mazer file(s) | Change |
|---|---|---|
| **Theme** | `scss/_variables.scss`, `themes/dark/_variables-dark.scss` | Rebranded from Mazer blue `#435ebe` to teal `#0f766e`. Changed the body background, heading and sidebar colours, the auth gradient and the light theme tints. Because every Bootstrap colour comes from these variables, buttons, alerts, pagination and the rest of the UI kit pages pick up the new brand automatically. |
| **Branding** | `layouts/sidebar.html`, new `scss/components/_brand.scss`, `_mazer.scss` | Replaced the image logo with a CSS wordmark plus icon (works in both themes) and a new favicon. The footer now credits Mazer. `web_title` in `vite.config.js` is set to *ShopPulse Admin*. |
| **Navigation** | `sidebar-items.json`, `layouts/sidebar.html` | Added a **Store** section (Overview / Orders / Products). The original components are kept under *Mazer UI Kit*. I extended the sidebar template with an optional `badgeKey` / `badgeClass`, so menu items can show **live counts** (pending orders, low-stock products) that JavaScript fills in. |
| **Layout** | new `layouts/store.html` | A layout built from Mazer's `vertical-navbar` layout, with a data-bound top bar: global order search, notifications dropdown, profile menu and an API-mode badge. It also adds a skip-to-content link and a `<main>` landmark. |
| **Pages** | `index.html` (rewritten), new `orders.html`, `products.html` | Three data-driven pages, described below. |
| **Styles** | new `scss/pages/store.scss` | Styles for the KPI cards, data table, activity feed, product cards and category tints. They use Bootstrap 5.3 CSS variables (`--bs-body-bg`, `--bs-tertiary-bg`…), so **dark mode works without separate rules**. |
| **JS** | new `assets/js/{services,utils,components,pages}` | About 2,000 lines of ES modules with no new runtime dependencies. They reuse what Mazer already ships: Bootstrap 5 JS (`window.bootstrap`), ApexCharts and Bootstrap Icons. |

Everything else in Mazer (the 70+ UI-kit pages, the dark-mode toggle, the sidebar behaviour and the build pipeline) is unchanged and still works.

---

## 3. Features

### Overview (`index.html`)
- **4 KPI cards** (revenue, orders, average order value, new customers). Each shows the % change against the previous 30 days and a **sparkline** of the daily trend.
- **Revenue and orders combo chart** (area + columns, two y-axes) with a **7D / 30D / 12M** range toggle.
- **Monthly goal** radial chart: month-to-date revenue against the target in `meta`, with a **run-rate projection** and the number of days left.
- **Sales by category** donut, **Top products** with relative bars, and a **Recent activity** timeline.
- **Recent orders** table. Clicking a row opens the order modal.
- A greeting that uses the profile name and the time of day.

### Orders (`orders.html`)
- **Status tabs** with live counts that respect the other filters.
- **Debounced search** (order ID, customer, email, city), plus period and payment-method filters.
- **Sortable columns** (mouse and keyboard, `aria-sort`), pagination with page-size control, and a summary of the filtered revenue.
- **Filter state is kept in the URL** (`?q=&status=&period=&payment=&page=`), so views can be bookmarked and shared. The top-bar search simply opens `orders.html?q=…`.
- **CSV export** of the current filtered view (RFC 4180 quoting).
- **Order details modal** with line items, totals and customer. It also has a **status workflow** that only offers valid next steps (`pending → processing → shipped → delivered → refunded`, with cancellation allowed early on). Saving calls `PATCH /orders/:id`, shows a toast and briefly highlights the updated row.

### Products (`products.html`)
- **Inventory summary cards**. *Low stock* and *Out of stock* are clickable shortcut filters.
- **Category pills** (from `/categories`), search by name or SKU, a stock-level filter and a sort selector.
- **Grid view and list view**. The list view reuses the same `DataTable` component as Orders.
- Units sold and revenue per product are **calculated from the order line items**.
- An **Add / edit product** modal with **Bootstrap 5 validation**: required fields, min/max, a SKU pattern, a **duplicate-SKU check** using `setCustomValidity`, and an auto-suggested SKU. Saving calls `POST /products` or `PATCH /products/:id`.

### Across the app
- **Loading skeletons** (Bootstrap placeholders), **empty states** and **error states with Retry** in every data-driven area.
- **Notifications** dropdown with unread count, mark-one / mark-all-read (optimistic update with rollback on failure).
- **Charts follow the dark-mode toggle**: a `MutationObserver` watches `data-bs-theme` and re-themes every ApexCharts instance live.
- **Responsive**: KPI cards switch to 2 columns, less important table columns are hidden on small screens (status moves under the total on phones), x-axis labels are thinned out on narrow charts and modals go full-screen on phones. Checked at 390 px and 1440 px.
- **Accessibility**: landmarks, a skip link, labelled controls, `aria-sort`, `aria-live` regions, keyboard-operable rows and headers.
- **Locale-aware formatting** with `Intl` (₹ and the Indian lakh grouping by default). Currency and locale come from `meta` in `data.json`, so switching to USD / en-US only needs a data change.
- **XSS-safe rendering**: every value taken from the data passes through `escapeHtml` before it goes into a template.

---

## 4. How the data binding works

```
data.json ──► services/api.js ──► utils/analytics.js ──► components/* ──► DOM
 (or REST)     list/get/update/      pure functions:         render functions,
               create + mock         KPIs, series,           DataTable, charts,
               latency/persistence   breakdowns              modals, toasts
```

1. **`services/api.js`** is the only place that knows where data comes from. Components call `api.list('orders')`, `api.update('orders', id, patch)` and so on.
   - **Mock mode** (default): fetches `data/data.json` once and caches it, simulates latency, and saves writes to `localStorage` so edits survive a reload.
   - **HTTP mode**: if `VITE_API_BASE_URL` is set, the same calls become `GET/PATCH/POST {base}/{resource}`.
   - After every write it sends an `api:change` DOM event, so separate parts of the page (for example the sidebar badges) update themselves.
2. **`loadStore()`** fetches the resources in parallel (`Promise.all`) and **joins** the normalised data (`order.customerId → customer`, `item.productId → product`) into view models.
3. **`utils/analytics.js`** turns the raw records into everything you see on screen: the KPIs and their trends, time series, category and product rankings, status counts, the monthly goal projection and the inventory summary. These are **pure functions with no DOM access**, which is why they can be unit-tested. The dashboard's "now" is `meta.generatedAt`, so the sample data always looks current.
4. **Components** take that data and render Bootstrap markup. `DataTable` is a generic search → filter → sort → paginate component driven by `utils/query.js`.

Because everything is derived, **you can edit `data.json` (or regenerate it) and every KPI, chart, badge and table updates**. No number is hard-coded in the HTML.

---

## 5. Project structure

Only new or changed files are listed. Everything else is stock Mazer.

```
├── .env.example                  VITE_API_BASE_URL switch (mock ↔ real API)
├── .github/workflows/deploy.yml  test → build → GitHub Pages
├── scripts/generate-data.mjs     seeded generator for data.json
├── tests/analytics.test.mjs      11 unit tests (node:test)
├── docs/screenshots/             images used in this README
└── src/
    ├── index.html | orders.html | products.html   store pages (Nunjucks)
    ├── layouts/store.html                        layout with data-bound top bar
    ├── layouts/sidebar.html                      + brand wordmark, + live badges
    ├── sidebar-items.json                        + Store section, badge config
    ├── static/data/data.json                     sample data (served as /data/data.json)
    └── assets/
        ├── scss/_variables.scss                  brand palette
        ├── scss/components/_brand.scss           wordmark
        ├── scss/pages/store.scss                 store page styles (light + dark)
        └── js/
            ├── services/api.js                   API layer (mock + HTTP), relation joins
            ├── utils/analytics.js                pure metrics functions
            ├── utils/query.js                    search/filter/sort/paginate, CSV
            ├── utils/format.js                   Intl formatters, escapeHtml
            ├── utils/dom.js                      skeleton/empty/error states, badges, toast
            ├── components/shell.js               top bar, notifications, sidebar badges
            ├── components/data-table.js          reusable table component
            ├── components/charts.js              theme-aware ApexCharts wrapper
            ├── components/order-modal.js         order details + status workflow
            ├── components/category.js            category icons/tints
            └── pages/{overview,orders,products}.js  page controllers
```

---

## 6. The data file and API endpoints

`src/static/data/data.json` is laid out as top-level *collections*:

| Key | Type | Notes |
|---|---|---|
| `meta` | object | `storeName`, `currency`, `locale`, `generatedAt` (the dashboard's "now"), `monthlyRevenueTarget` |
| `profile` | object | logged-in admin (top bar) |
| `categories` | array | 6 categories |
| `products` | array | 24 products: `sku`, `price`, `stock`, `rating`, `status` (active/draft) |
| `customers` | array | 80 customers: `city`, `joinedAt` |
| `orders` | array | ~700 orders over 12 months: `customerId`, `items[{productId, quantity, price}]`, `subtotal`, `shipping`, `total`, `status`, `paymentMethod` |
| `notifications` | array | unread / read alerts |

The data is **normalised**: orders refer to customers and products by ID, and the client joins them. A unit test checks that every reference resolves and that every order's total equals its line items plus shipping. The generator adds a growth trend, weekend and festive-season peaks and realistic status mixes (recent orders are pending or processing, older ones mostly delivered).

**Endpoints** (identical in mock mode and against json-server):

| Method | Path | Used by |
|---|---|---|
| GET | `/meta`, `/profile` | every page |
| GET | `/orders`, `/customers`, `/products`, `/categories`, `/notifications` | pages, top bar |
| PATCH | `/orders/:id` | order status workflow |
| PATCH | `/notifications/:id` | mark as read |
| POST | `/products` | add product |
| PATCH | `/products/:id` | edit product |

**Using a real API:**

```bash
yarn api                                     # json-server on http://localhost:3001
echo "VITE_API_BASE_URL=http://localhost:3001" > .env
yarn dev                                     # badge in the top bar now says LIVE API
```

---

## 7. Testing

```bash
yarn test
```

The tests cover the logic the UI depends on: percentage change with zero baselines, revenue excluding cancelled and refunded orders, current-versus-previous KPI windows and sparkline arrays, daily and monthly series, category and product aggregation, status counts, the goal projection, inventory thresholds, the query engine (search + filter + nested sort + page clamping), the page-number window, CSV escaping and the integrity of `data.json`.

I checked the UI by hand in Chromium at 1440 px and 390 px, in light and dark mode, in both the dev server and the production build, with no console errors.

---

## 8. Design decisions and trade-offs

- **No framework added.** Mazer is a multi-page Bootstrap template, so the most realistic way to adapt it was plain ES modules that Vite bundles per page. A small, explicit render-function pattern kept the code readable without bringing in React or Vue.
- **Reuse over new dependencies.** I used ApexCharts, Bootstrap's Modal, Toast and Dropdown, and Bootstrap Icons, all of which Mazer already ships. The table is a small custom component instead of `simple-datatables` because it needed to work with data that is fetched asynchronously, run external filters, keep its state in the URL and render rich cells.
- **Pure analytics layer.** Keeping the calculations separate from rendering made them testable and kept the page controllers short.
- **Client-side querying.** With about 700 orders, filtering in the browser is instant. For a large real backend, `applyQuery` maps directly onto server query parameters (`q`, `status`, `_sort`, `_page`), so only `api.js` would change.
- **Mock writes are saved in `localStorage`**, so the demo feels like a real backend. *Reset demo data* puts the original data back.

---

### Credits

Based on **[Mazer](https://github.com/zuramai/mazer)** by Ahmad Saugi (MIT License). The original licence is kept in [`LICENSE`](LICENSE).
