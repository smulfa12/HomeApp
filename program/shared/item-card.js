/**
 * Komponen kartu barang (dipakai di beberapa menu inventory).
 */
import { esc } from '../../service/ui.service.js';
import { number } from '../../service/format.service.js';
import { categoryInfo, expiryStatus, stockState } from '../../service/inventory.service.js';

export function stockBadge(item) {
  const st = stockState(item);
  const low = st.min > 0 && st.qty < st.min;
  // jenis barang: merek ini habis tapi merek lain dengan jenis yang sama masih cukup
  if (item.qty <= 0 && st.group && !low && st.qty > 0) return `<span class="badge badge--info">Habis · ada ganti</span>`;
  if (item.qty <= 0) return `<span class="badge badge--danger">Habis</span>`;
  if (low) return `<span class="badge badge--warn">Menipis</span>`;
  return `<span class="badge badge--ok">Aman</span>`;
}

export function expiryBadge(item) {
  const s = expiryStatus(item);
  if (!s || s.level === 'ok') return '';
  const cls = s.level === 'expired' ? 'danger' : s.level === 'soon' ? 'warn' : 'info';
  return `<span class="badge badge--${cls}">⏰ ${esc(s.label)}</span>`;
}

export function itemCard(item, { right = '', showLocation = true, showGroup = true, href } = {}) {
  const cat = categoryInfo(item.category);
  const tag = href ? 'a' : 'div';
  return `
    <${tag} class="item-card" ${href ? `href="${href}"` : ''} data-id="${item.id}">
      <div class="item-card__icon">${esc(cat.emoji)}</div>
      <div class="item-card__body">
        <div class="item-card__title">${esc(item.name)}</div>
        <div class="item-card__meta">
          ${esc(item.category)}${showLocation && item.location ? ` · 📍 ${esc(item.location)}` : ''}
        </div>
        <div class="item-card__badges">${showGroup && item.stockGroup ? `<span class="badge badge--type">🔗 ${esc(item.stockGroup)}</span>` : ''}${stockBadge(item)}${expiryBadge(item)}</div>
      </div>
      <div class="item-card__right">
        ${right || `<div class="qty"><strong>${number(item.qty)}</strong><small>${esc(item.unit)}</small></div>`}
      </div>
    </${tag}>`;
}

/* ---------- Kembali dari edit barang ke posisi semula ---------- */
const FOCUS_KEY = 'inv-focus';
/** Dipanggil form edit sebelum kembali: barang ini disorot di daftar. */
export const markReturn = (id) => id && sessionStorage.setItem(FOCUS_KEY, id);
/** Dipanggil daftar barang setelah render: gulir ke barang yang baru diedit. */
export function focusReturned(root) {
  const id = sessionStorage.getItem(FOCUS_KEY);
  if (!id) return;
  sessionStorage.removeItem(FOCUS_KEY);
  setTimeout(() => {
    const card = root.querySelector(`.item-card[data-id="${CSS.escape(id)}"]`);
    if (!card) return;
    card.scrollIntoView({ block: 'center' });
    card.classList.add('flash');
    setTimeout(() => card.classList.remove('flash'), 1600);
  }, 60); // setelah router menggulir ke atas
}
