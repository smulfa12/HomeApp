/**
 * Bagian bersama hasil penyederhanaan menu:
 *  - sectionTabs: strip tab di atas halaman (Finance, Inventory)
 *  - openCatatSheet: satu tombol "Catat" untuk semua input uang
 *  - openScanSheet: satu tombol "Scan" untuk barang masuk / keluar / belanja
 * Halaman lama tetap ada; lembar ini hanya pintu masuk yang lebih sedikit.
 */
import { openSheet } from '../../service/ui.service.js';
import { can } from '../../service/access.service.js';
import { glyph } from '../../style/icons.js';

/** items: [{ key, label, href, badge?, show? }] — show=false disembunyikan. */
export function sectionTabs(items, active) {
  const list = items.filter((t) => t.show !== false);
  if (list.length < 2) return '';
  return `<nav class="sec-tabs" style="--n:${list.length}" aria-label="Bagian">
    ${list.map((t) => `<a href="${t.href}" class="${t.key === active ? 'on' : ''}" ${t.key === active ? 'aria-current="page"' : ''}>${t.label}${t.badge ? `<i class="sec-tabs__badge">${t.badge}</i>` : ''}</a>`).join('')}
  </nav>`;
}

/** Tab Finance: Ringkasan · Transaksi · Laporan · Akun. */
export const financeTabs = (active) =>
  sectionTabs([
    { key: 'ringkasan', label: 'Ringkasan', href: '#/finance' },
    { key: 'transaksi', label: 'Transaksi', href: '#/finance?tab=transaksi' },
    { key: 'laporan', label: 'Laporan', href: '#/finance?tab=laporan' },
    { key: 'akun', label: 'Akun', href: '#/finance?tab=akun' },
  ], active);

/** Tab Inventory: Stok · Belanja · Resep (sesuai akses akun). */
export const inventoryTabs = (active, { lowStock = 0 } = {}) =>
  sectionTabs([
    { key: 'stok', label: 'Stok', href: '#/inventory', show: can('inventory') },
    { key: 'belanja', label: 'Belanja', href: '#/inventory/belanja', show: can('inventory'), badge: lowStock },
    { key: 'resep', label: 'Resep', href: '#/resep', show: can('resep') },
  ], active);

const actionRow = (a) => `
  <a class="act-row tone-${a.tone}" href="${a.href}">
    <span class="act-row__ic">${glyph(a.emoji)}</span>
    <span class="act-row__tx"><b>${a.title}</b><small>${a.desc}</small></span>
    <span class="act-row__go">›</span>
  </a>`;

function actionSheet(title, groups) {
  const body = groups
    .filter((g) => g.items.length)
    .map((g) => `${g.title ? `<h3 class="act-group">${g.title}</h3>` : ''}<div class="act-list">${g.items.map(actionRow).join('')}</div>`)
    .join('');
  const sheet = openSheet({ title, body: body || '<p class="muted small">Akun ini belum diberi akses menu.</p>' });
  // tautan berpindah halaman → tutup lembar
  sheet.el.querySelectorAll('a.act-row').forEach((a) => a.addEventListener('click', () => sheet.close()));
  return sheet;
}

const MONEY = [
  { href: '#/finance/expense', emoji: '🧾', title: 'Keluar', desc: 'Pengeluaran · bisa scan nota', tone: 'peach' },
  { href: '#/finance/income', emoji: '💰', title: 'Masuk', desc: 'Gaji, bonus, pemasukan lain', tone: 'mint' },
  { href: '#/finance/transfer', emoji: '🔁', title: 'Transfer', desc: 'Antar dompet & rekening, bayar hutang', tone: 'sky' },
  { href: '#/finance/import', emoji: '📥', title: 'Import mutasi', desc: 'Upload mutasi bank (PDF/CSV/SS)', tone: 'lavender' },
];
const STOCK = [
  { href: '#/inventory/input', emoji: '📥', title: 'Barang masuk', desc: 'Scan barcode & tambah stok', tone: 'mint' },
  { href: '#/inventory/keluar', emoji: '📤', title: 'Barang keluar', desc: 'Scan saat barang dipakai', tone: 'peach' },
  { href: '#/inventory/mode-belanja', emoji: '🛍️', title: 'Mode belanja', desc: 'Scan saat di supermarket', tone: 'sky' },
];

/** Tombol Catat. withStock: tampilkan juga aksi stok (dipakai di Home). */
export function openCatatSheet({ withStock = false } = {}) {
  return actionSheet('Catat', [
    { title: withStock ? 'Uang' : '', items: can('finance') ? MONEY : [] },
    { title: 'Barang', items: withStock && can('inventory') ? STOCK : [] },
  ]);
}

/** Tombol Scan di Inventory. */
export const openScanSheet = () => actionSheet('Scan barang', [{ title: '', items: can('inventory') ? STOCK : [] }]);
