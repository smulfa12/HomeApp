/**
 * Menu Utama Inventory Rumah
 */
import { glyph } from '../../style/icons.js';
import { pageHeader } from '../../service/ui.service.js';
import { sessionCount } from '../../service/shopping.service.js';
import { summary, expiringItems, listItems } from '../../service/inventory.service.js';
import { daysUntil } from '../../service/format.service.js';
import { listActive, expiringSoon } from '../../service/inuse.service.js';
import { itemCard } from '../shared/item-card.js';

const MENUS = [
  { href: '#/inventory/input', emoji: '📥', title: 'Stock In', desc: 'Scan barcode & tambah stok', tone: 'mint' },
  { href: '#/inventory/keluar', emoji: '📤', title: 'Stock Out', desc: 'Scan saat barang dipakai', tone: 'peach' },
  { href: '#/inventory/mode-belanja', emoji: '🛍️', title: 'Shopping Mode', desc: 'Scan saat di supermarket', tone: 'sky', badgeKey: 'cart' },
  { href: '#/inventory/kedaluwarsa', emoji: '⏳', title: 'Expiring Items', desc: 'Pakai / buang sebelum basi', tone: 'rose', badgeKey: 'urgent' },
  { href: '#/inventory/dipakai', emoji: '🫙', title: 'In Use', desc: 'Sudah dibuka & kedaluwarsanya', tone: 'peach', badgeKey: 'inUseSoon' },
  { href: '#/inventory/belanja', emoji: '🛒', title: 'Shopping List', desc: 'Stok di bawah minimum', tone: 'rose', badgeKey: 'lowStock' },
  { href: '#/inventory/opname', emoji: '📋', title: 'Stock Count', desc: 'Hitung stok sebelum belanja', tone: 'lavender' },
  { href: '#/inventory/riwayat-belanja', emoji: '🧾', title: 'Shopping History', desc: 'Log setiap kali belanja', tone: 'butter' },
  { href: '#/inventory/lokasi', emoji: '🗂️', title: 'Items by Location', desc: 'Lihat isi tiap tempat', tone: 'butter' },
  { href: '#/inventory/lokasi-atur', emoji: '📍', title: 'Manage Locations', desc: 'Tambah / ubah tempat simpan', tone: 'mint' },
];

export default {
  path: '/inventory',
  title: 'Home Inventory',
  render(el) {
    // mendesak: stok & barang dibuka yang kedaluwarsa ≤ 3 hari lagi / sudah lewat
    const urgent = listItems().filter((i) => i.expiry && i.qty > 0 && daysUntil(i.expiry) <= 3).length + expiringSoon(3).length;
    const s = { ...summary(), cart: sessionCount(), inUseSoon: expiringSoon(2).length, inUse: listActive().length, urgent };
    const expiring = expiringItems(7).slice(0, 3);
    el.innerHTML = `
      ${pageHeader({ title: 'Home Inventory', subtitle: 'Stok barang rumah tetap terkendali', emoji: '🏠', tone: 'mint' })}
      <section class="stat-row">
        <div class="stat tone-mint"><span>Total barang</span><strong>${s.totalItems}</strong></div>
        <div class="stat tone-rose"><span>Stok menipis</span><strong>${s.lowStock}</strong></div>
        <a class="stat tone-butter" href="#/inventory/kedaluwarsa"><span>Hampir kadaluarsa ›</span><strong>${s.expiring}</strong></a>
      </section>

      <section class="menu-grid">
        ${MENUS.map(
          (m) => `
          <a class="menu-tile tone-${m.tone}" href="${m.href}">
            <span class="menu-tile__icon">${glyph(m.emoji)}</span>
            <span class="menu-tile__title">${m.title}</span>
            <span class="menu-tile__desc">${m.desc}</span>
            ${m.badgeKey && s[m.badgeKey] ? `<span class="menu-tile__badge">${s[m.badgeKey]}</span>` : ''}
          </a>`
        ).join('')}
      </section>

      ${
        expiring.length
          ? `<section class="card">
              <div class="card__head"><h2>⏰ Segera kadaluarsa</h2><a href="#/inventory/kedaluwarsa" class="link">Kelola ›</a></div>
              <div class="list">${expiring.map((i) => itemCard(i, { href: `#/inventory/input?id=${i.id}` })).join('')}</div>
            </section>`
          : ''
      }`;
  },
};
