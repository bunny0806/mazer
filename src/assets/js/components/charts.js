/**
 * Theme-aware ApexCharts wrapper.
 *
 * Mazer's dark-mode toggle only flips `data-bs-theme` on <html>; charts don't
 * know about it. `createChart` merges brand defaults (font, palette, grid,
 * tooltip theme) into every chart and re-applies them whenever the theme
 * attribute changes, so charts stay readable in both modes.
 */
import ApexCharts from 'apexcharts'

export const PALETTE = ['#0f766e', '#0ea5e9', '#f59e0b', '#a855f7', '#ec4899', '#22c55e', '#64748b']

const isDark = () => document.documentElement.getAttribute('data-bs-theme') === 'dark'

function themeOptions() {
  const dark = isDark()
  return {
    chart: {
      fontFamily: 'Nunito, system-ui, sans-serif',
      foreColor: dark ? '#9ca3af' : '#6b7280',
      background: 'transparent',
      toolbar: { show: false },
      zoom: { enabled: false },
    },
    theme: { mode: dark ? 'dark' : 'light' },
    grid: { borderColor: dark ? 'rgba(255,255,255,.08)' : '#eef1f4', strokeDashArray: 4 },
    tooltip: { theme: dark ? 'dark' : 'light' },
    legend: { labels: { colors: dark ? '#d1d5db' : '#374151' } },
  }
}

const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v)
function merge(target, source) {
  const out = { ...target }
  Object.entries(source).forEach(([key, value]) => {
    out[key] = isObject(value) && isObject(out[key]) ? merge(out[key], value) : value
  })
  return out
}

const registry = new Set()

new MutationObserver(() => {
  registry.forEach((chart) => chart.updateOptions(themeOptions(), false, false))
}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-bs-theme'] })

/** Create (or replace) a chart inside `el`. Returns the ApexCharts instance. */
export function createChart(el, options) {
  if (el._chart) {
    registry.delete(el._chart)
    el._chart.destroy()
  }
  el.innerHTML = ''
  const chart = new ApexCharts(el, merge(merge({ colors: PALETTE }, options), themeOptions()))
  chart.render()
  registry.add(chart)
  el._chart = chart
  return chart
}

/** Tiny area sparkline for KPI cards. */
export function sparkline(el, data, color = PALETTE[0]) {
  return createChart(el, {
    chart: { type: 'area', height: 48, sparkline: { enabled: true }, animations: { enabled: false } },
    series: [{ data }],
    stroke: { curve: 'smooth', width: 2 },
    fill: { type: 'gradient', gradient: { opacityFrom: 0.35, opacityTo: 0 } },
    colors: [color],
    tooltip: { enabled: false },
  })
}
