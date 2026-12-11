/**
 * Order details modal (Bootstrap 5 Modal) with a status workflow.
 * Only valid next statuses are offered, e.g. a delivered order can be
 * refunded but can't go back to "pending".
 */
import { api } from '../services/api.js'
import { escapeHtml, formatCurrency, formatDateTime, initials } from '../utils/format.js'
import { statusBadge, toast } from '../utils/dom.js'
import { categoryThumb } from './category.js'

export const STATUS_TRANSITIONS = {
  pending: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: ['refunded'],
  cancelled: [],
  refunded: [],
}

let modalEl = null
let modal = null

function ensureModal() {
  if (modalEl) return
  modalEl = document.createElement('div')
  modalEl.className = 'modal fade'
  modalEl.id = 'orderModal'
  modalEl.tabIndex = -1
  modalEl.setAttribute('aria-labelledby', 'orderModalTitle')
  modalEl.setAttribute('aria-hidden', 'true')
  modalEl.innerHTML = `<div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable modal-fullscreen-sm-down">
      <div class="modal-content"></div>
    </div>`
  document.body.appendChild(modalEl)
  modal = window.bootstrap.Modal.getOrCreateInstance(modalEl)
}

/**
 * @param {object} order hydrated order (with customer + items[].product)
 * @param {object} opts
 * @param {(updated: object) => void} [opts.onUpdated]
 */
export function openOrderModal(order, { onUpdated } = {}) {
  ensureModal()
  const next = STATUS_TRANSITIONS[order.status] ?? []
  const content = modalEl.querySelector('.modal-content')

  content.innerHTML = `
    <div class="modal-header">
      <div>
        <h5 class="modal-title mb-1" id="orderModalTitle">Order ${escapeHtml(order.id)}</h5>
        <small class="text-muted">${formatDateTime(order.date)} · ${escapeHtml(order.paymentMethod)}</small>
      </div>
      <span class="ms-auto me-3" data-modal-status>${statusBadge(order.status)}</span>
      <button type="button" class="btn-close ms-0" data-bs-dismiss="modal" aria-label="Close"></button>
    </div>
    <div class="modal-body">
      <div class="row g-4">
        <div class="col-md-7">
          <h6 class="text-muted text-uppercase small mb-3">Items</h6>
          <ul class="list-unstyled mb-0 top-product">
            ${order.items.map((it) => `
              <li class="d-flex align-items-center gap-3 mb-3">
                ${categoryThumb(it.product.category)}
                <div class="flex-grow-1 min-w-0">
                  <div class="fw-bold text-truncate">${escapeHtml(it.product.name)}</div>
                  <small class="text-muted">${it.quantity} × ${formatCurrency(it.price)}</small>
                </div>
                <div class="fw-bold">${formatCurrency(it.price * it.quantity)}</div>
              </li>`).join('')}
          </ul>
          <hr>
          <dl class="row mb-0 small">
            <dt class="col-6 fw-normal text-muted">Subtotal</dt><dd class="col-6 text-end mb-1">${formatCurrency(order.subtotal)}</dd>
            <dt class="col-6 fw-normal text-muted">Shipping</dt><dd class="col-6 text-end mb-1">${order.shipping ? formatCurrency(order.shipping) : 'Free'}</dd>
            <dt class="col-6">Total</dt><dd class="col-6 text-end fw-bold fs-6 mb-0">${formatCurrency(order.total)}</dd>
          </dl>
        </div>
        <div class="col-md-5">
          <h6 class="text-muted text-uppercase small mb-3">Customer</h6>
          <div class="d-flex align-items-center gap-3 mb-4">
            <span class="avatar avatar-lg bg-primary"><span class="avatar-content">${initials(order.customer.name)}</span></span>
            <div class="min-w-0">
              <div class="fw-bold">${escapeHtml(order.customer.name)}</div>
              <small class="text-muted d-block text-truncate">${escapeHtml(order.customer.email)}</small>
              <small class="text-muted"><i class="bi bi-geo-alt me-1"></i>${escapeHtml(order.customer.city)}</small>
            </div>
          </div>
          <h6 class="text-muted text-uppercase small mb-2">Update status</h6>
          ${next.length ? `
            <form data-status-form class="d-flex gap-2">
              <select class="form-select" name="status" aria-label="New status">
                ${next.map((s) => `<option value="${s}">${s.charAt(0).toUpperCase() + s.slice(1)}</option>`).join('')}
              </select>
              <button type="submit" class="btn btn-primary text-nowrap">
                <span class="spinner-border spinner-border-sm me-1 d-none" aria-hidden="true"></span>Update
              </button>
            </form>
            <small class="text-muted d-block mt-2">Allowed next steps for a <strong>${order.status}</strong> order.</small>`
            : `<p class="small text-muted mb-0"><i class="bi bi-lock me-1"></i>This order is <strong>${order.status}</strong>; no further changes are allowed.</p>`}
        </div>
      </div>
    </div>`

  content.querySelector('[data-status-form]')?.addEventListener('submit', async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const status = form.status.value
    const button = form.querySelector('button')
    button.disabled = true
    button.querySelector('.spinner-border').classList.remove('d-none')
    try {
      const updated = await api.update('orders', order.id, { status })
      const merged = { ...order, status: updated.status }
      toast(`Order ${order.id} marked as ${status}`)
      onUpdated?.(merged)
      modal.hide()
    } catch (err) {
      toast(`Update failed: ${err.message}`, { variant: 'danger', icon: 'x-octagon-fill' })
      button.disabled = false
      button.querySelector('.spinner-border').classList.add('d-none')
    }
  })

  modal.show()
}
