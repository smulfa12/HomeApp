/**
 * In Use Service — katalog barang yang SEDANG DIPAKAI (sudah dibuka),
 * terpisah dari stok. Tiap barang punya tanggal dibuka & kedaluwarsanya
 * sendiri (mis. susu dibuka → habiskan dalam 3 hari).
 */
import { collection } from './storage.service.js';
import { today, toISODate, daysUntil } from './format.service.js';
import * as inv from './inventory.service.js';

const rows = collection('inv.inUse');

/** Pilihan cepat "habiskan dalam …" setelah dibuka. */
export const SHELF_LIFE = [
  [1, '1 hari'],
  [3, '3 hari'],
  [7, '1 minggu'],
  [14, '2 minggu'],
  [30, '1 bulan'],
  [90, '3 bulan'],
];

export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return toISODate(new Date(y, m - 1, d + n));
}

/** Sedang dipakai (belum habis), yang paling cepat kedaluwarsa di atas. */
export const listActive = () =>
  rows
    .filter((r) => !r.finishedOn)
    .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999') || a.name.localeCompare(b.name));

/** Sudah habis / dibuang, terbaru di atas. */
export const listFinished = (limit = 30) =>
  rows
    .filter((r) => r.finishedOn)
    .sort((a, b) => b.finishedOn.localeCompare(a.finishedOn))
    .slice(0, limit);

export const getInUse = (id) => rows.get(id);

/** Status kedaluwarsa: expired · soon (≤ 2 hari) · ok · none (tanpa tanggal). */
export function status(row) {
  if (!row.expiry) return { level: 'none', days: null, label: 'tanpa tanggal' };
  const d = daysUntil(row.expiry);
  if (d < 0) return { level: 'expired', days: d, label: `lewat ${-d} hari` };
  if (d === 0) return { level: 'soon', days: 0, label: 'hari ini terakhir' };
  if (d <= 2) return { level: 'soon', days: d, label: `${d} hari lagi` };
  return { level: 'ok', days: d, label: `${d} hari lagi` };
}

/** Yang perlu segera dihabiskan (≤ `days` hari lagi atau sudah lewat). */
export const expiringSoon = (days = 2) => listActive().filter((r) => r.expiry && daysUntil(r.expiry) <= days);

/** Mulai dipakai. `itemId` boleh kosong (barang yang tidak dicatat di stok). */
export function startUsing({ itemId = '', name, qty = 1, unit = '', openedOn, expiry = '', location = '', note = '' }) {
  const item = itemId ? inv.getItem(itemId) : null;
  const clean = {
    itemId: item ? item.id : '',
    name: (name || item?.name || '').trim(),
    qty: Number(qty) > 0 ? Number(qty) : 1,
    unit: unit || item?.unit || '',
    openedOn: openedOn || today(),
    expiry: expiry || '',
    location: (location || item?.location || '').trim(),
    note: (note || '').trim(),
    finishedOn: '',
  };
  validate(clean);
  return rows.add(clean);
}

export function updateInUse(id, patch) {
  const cur = rows.get(id);
  if (!cur) throw new Error('Data tidak ditemukan');
  const next = { ...cur, ...patch, name: (patch.name ?? cur.name).trim() };
  validate(next);
  return rows.update(id, { name: next.name, qty: Number(next.qty) || 1, unit: next.unit, openedOn: next.openedOn, expiry: next.expiry || '', location: next.location || '', note: next.note || '' });
}

function validate(r) {
  if (!r.name) throw new Error('Nama barang wajib diisi');
  if (r.expiry && r.expiry < r.openedOn) throw new Error('Kedaluwarsa tidak boleh sebelum tanggal dibuka');
}

/** Tandai selesai: reason 'used' (habis dipakai) atau 'wasted' (dibuang). */
export const finish = (id, date = today(), reason = 'used') => {
  const cur = rows.get(id);
  return rows.update(id, { finishedOn: cur && date < cur.openedOn ? cur.openedOn : date, finishReason: reason === 'wasted' ? 'wasted' : 'used' });
};
/** Batal selesai (ternyata masih dipakai). */
export const reopen = (id) => rows.update(id, { finishedOn: '', finishReason: '' });

/** Yang dibuang pada bulan "YYYY-MM". */
export const wastedIn = (month) => rows.filter((r) => r.finishReason === 'wasted' && (r.finishedOn || '').startsWith(month));
export const remove = (id) => rows.remove(id);
