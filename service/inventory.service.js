/**
 * Inventory Service
 * Semua logika data barang rumah: master barang, stok masuk/keluar,
 * stock opname, daftar belanja, dan pengelompokan per lokasi.
 */
import { collection, load, save, migrateOnce } from './storage.service.js';
import { today, daysUntil, safeIcon } from './format.service.js';

const items = collection('inv.items');
const movements = collection('inv.movements');

/* ---------- Master data: kategori & lokasi ---------- */

const DEFAULT_CATEGORIES = [
  { name: 'Makanan', emoji: '🍚', perishable: true },
  { name: 'Minuman', emoji: '🧃', perishable: true },
  { name: 'Bumbu Dapur', emoji: '🧂', perishable: true },
  { name: 'Susu & Bayi', emoji: '🍼', perishable: true },
  { name: 'Obat-obatan', emoji: '💊', perishable: true },
  { name: 'Kebersihan', emoji: '🧽', perishable: false },
  { name: 'Perawatan Diri', emoji: '🧴', perishable: false },
  { name: 'Peralatan Rumah', emoji: '🔧', perishable: false },
  { name: 'Lainnya', emoji: '📦', perishable: false },
];

const DEFAULT_LOCATIONS = ['Dapur', 'Kulkas', 'Freezer', 'Lemari Makan', 'Kamar Mandi', 'Gudang', 'Kamar Tidur'];
const DEFAULT_UNITS = ['pcs', 'bungkus', 'botol', 'kaleng', 'kg', 'gram', 'liter', 'ml', 'pak', 'dus', 'sachet'];

export const getCategories = () => load('inv.categories', DEFAULT_CATEGORIES);
export const getUnits = () => DEFAULT_UNITS;

/* ---------- Lokasi penyimpanan (bisa diatur sendiri) ---------- */
// Satu baris per lokasi di koleksi 'inv.locationRows' (tabel inv_locations).
// Data lama ('inv.locations' + 'inv.locationIcons' di pengaturan) dipindah otomatis sekali.

const DEFAULT_LOCATION_ICONS = { Dapur: '🍳', Kulkas: '🧊', Freezer: '❄️', 'Lemari Makan': '🥫', 'Kamar Mandi': '🛁', Gudang: '📦', 'Kamar Tidur': '🛏️' };
export const LOCATION_EMOJIS = [
  '🍳', '🧊', '❄️', '🥫', '🛁', '📦', '🛏️', '🛋️', '🚪', '🧺', '🧰', '🚗', '🌿', '👕', '💊', '🧸', '📚', '🏠',
];
export const NO_LOCATION = 'Belum ditentukan';
const MIGRATED = 'app.migrated.locations';

const locRows = collection('inv.locationRows');
const sameName = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const locId = (name) => `loc:${String(name).trim().toLowerCase()}`;
const sortedRows = () => locRows.all().sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
const useRows = () => locRows.all().length > 0 || load(MIGRATED, false);

/** Data lama (sebelum pindah ke tabel). */
const legacyNames = () => load('inv.locations', DEFAULT_LOCATIONS);
const legacyIcons = () => ({ ...DEFAULT_LOCATION_ICONS, ...load('inv.locationIcons', {}) });

/** Sebelum menulis: pastikan data lama sudah jadi baris. */
function ensureRows() {
  migrateOnce(MIGRATED, () => {
    if (locRows.all().length) return;
    const icons = legacyIcons();
    legacyNames().forEach((name, sort) => locRows.add({ id: locId(name), name, icon: icons[name] || '', sort }));
  });
}

const savedLocations = () => (useRows() ? sortedRows().map((r) => r.name) : legacyNames());
const locationIcons = () =>
  useRows() ? { ...DEFAULT_LOCATION_ICONS, ...Object.fromEntries(locRows.all().filter((r) => r.icon).map((r) => [r.name, r.icon])) } : legacyIcons();
const rowOf = (name) => locRows.find((r) => r.name === name);

/** Semua lokasi sesuai urutan yang diatur user (+ lokasi yang terlanjur dipakai barang). */
export function getLocations() {
  const saved = savedLocations();
  const used = items.all().map((i) => i.location).filter(Boolean);
  return [...new Set([...saved, ...used])];
}

export const locationEmoji = (name) => (name === NO_LOCATION ? '❔' : safeIcon(locationIcons()[name], '📍'));
export const locationItemCount = (name) => items.filter((i) => (i.location || NO_LOCATION) === name).length;

/** Tambah baris lokasi di urutan paling akhir (tanpa validasi). */
function addRow(name, icon = '') {
  const max = Math.max(-1, ...locRows.all().map((r) => r.sort));
  const id = locRows.get(locId(name)) ? `${locId(name)}-${Date.now().toString(36)}` : locId(name);
  return locRows.add({ id, name, icon, sort: max + 1 });
}

/** Dipakai saat input barang: lokasi baru otomatis masuk daftar (tanpa validasi). */
export function ensureLocation(name) {
  if (!name) return;
  ensureRows();
  if (!locRows.all().some((r) => sameName(r.name, name))) addRow(name);
}

export function addLocation(name, emoji) {
  const clean = (name || '').trim();
  if (!clean) throw new Error('Nama lokasi wajib diisi');
  if (sameName(clean, NO_LOCATION)) throw new Error('Nama ini dipakai sistem');
  if (getLocations().some((l) => sameName(l, clean))) throw new Error(`Lokasi "${clean}" sudah ada`);
  ensureRows();
  syncUsedLocations();
  addRow(clean, emoji || '');
}

/** Lokasi yang dipakai barang tapi belum ada di daftar → dijadikan baris (supaya urutannya bisa diatur). */
function syncUsedLocations() {
  getLocations().forEach((n) => !rowOf(n) && addRow(n));
}

/** Ganti nama / ikon. Ganti nama → semua barang di lokasi itu ikut pindah. */
export function updateLocation(oldName, { name, emoji }) {
  const newName = (name || '').trim() || oldName;
  const list = getLocations();
  const idx = list.indexOf(oldName);
  if (idx < 0) throw new Error('Lokasi tidak ditemukan');
  if (newName !== oldName) {
    if (sameName(newName, NO_LOCATION)) throw new Error('Nama ini dipakai sistem');
    if (list.some((l, i) => i !== idx && sameName(l, newName))) throw new Error(`Lokasi "${newName}" sudah ada`);
  }
  ensureRows();
  syncUsedLocations();
  const row = rowOf(oldName);
  const patch = {};
  if (newName !== oldName) {
    items.filter((i) => i.location === oldName).forEach((i) => items.update(i.id, { location: newName }));
    patch.name = newName;
    if (!emoji && !row.icon) patch.icon = locationIcons()[oldName] || '';
  }
  if (emoji) patch.icon = emoji;
  if (Object.keys(patch).length) locRows.update(row.id, patch);
}

/** Hapus lokasi. Bila masih ada barang: wajib pilih lokasi tujuan (`moveTo`). */
export function deleteLocation(name, moveTo) {
  const inside = items.filter((i) => i.location === name);
  if (inside.length && !moveTo) throw new Error(`Masih ada ${inside.length} barang di ${name}. Pilih lokasi tujuan dulu.`);
  if (moveTo === name) throw new Error('Lokasi tujuan harus berbeda');
  ensureRows();
  inside.forEach((i) => items.update(i.id, { location: moveTo === NO_LOCATION ? '' : moveTo }));
  if (moveTo && moveTo !== NO_LOCATION) ensureLocation(moveTo);
  locRows.filter((r) => r.name === name).forEach((r) => locRows.remove(r.id));
  return inside.length;
}

export function moveLocation(name, dir) {
  const list = getLocations();
  const i = list.indexOf(name);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  ensureRows();
  syncUsedLocations();
  // hanya baris yang urutannya berubah yang dikirim
  list.forEach((n, sort) => {
    const row = rowOf(n);
    if (row && row.sort !== sort) locRows.update(row.id, { sort });
  });
}

export function categoryInfo(name) {
  const c = getCategories().find((x) => x.name === name) || { name: name || 'Lainnya', emoji: '📦', perishable: false };
  return { ...c, emoji: safeIcon(c.emoji, '📦') };
}

export const isPerishable = (category) => categoryInfo(category).perishable;

/* ---------- Barang ---------- */

export const listItems = () => items.all().sort((a, b) => a.name.localeCompare(b.name));
export const getItem = (id) => items.get(id);
export const findByBarcode = (code) => (code ? items.find((i) => i.barcode === String(code).trim()) : null);

function logMovement(item, type, qty, before, after, note = '') {
  movements.add({ itemId: item.id, itemName: item.name, type, qty, before, after, date: today(), note });
}

/**
 * Simpan barang. Jika `id` ada → update data barang.
 * Jika barcode sudah terdaftar → stok ditambahkan ke barang tersebut.
 */
export function saveItem(data) {
  const clean = {
    name: data.name.trim(),
    barcode: (data.barcode || '').trim(),
    category: data.category || 'Lainnya',
    unit: data.unit || 'pcs',
    minStock: Number(data.minStock) || 0,
    location: (data.location || '').trim(),
    expiry: isPerishable(data.category) ? data.expiry || '' : '',
    price: Number(data.price) || 0,
    stockGroup: cleanGroup(data.stockGroup),
  };
  if (clean.location) ensureLocation(clean.location);

  if (data.id) {
    const prev = items.get(data.id);
    const qty = Number(data.qty) || 0;
    const updated = items.update(data.id, { ...clean, qty });
    if (prev && prev.qty !== qty) logMovement(updated, 'adjust', qty - prev.qty, prev.qty, qty, 'Edit barang');
    syncGroupMin(updated);
    return { item: updated, mode: 'updated' };
  }

  const existing = findByBarcode(clean.barcode);
  const addQty = Number(data.qty) || 0;
  if (existing) {
    const after = existing.qty + addQty;
    // kedaluwarsa: kosong = tetap tanggal lama; stok lama yang lebih dulu basi tetap diingatkan
    const keepOld = !clean.expiry || (existing.qty > 0 && existing.expiry && existing.expiry < clean.expiry);
    const updated = items.update(existing.id, { ...clean, expiry: keepOld ? existing.expiry || '' : clean.expiry, qty: after });
    logMovement(updated, 'in', addQty, existing.qty, after, 'Tambah stok');
    syncGroupMin(updated);
    return { item: updated, mode: 'restocked' };
  }

  const created = items.add({ ...clean, qty: addQty });
  logMovement(created, 'in', addQty, 0, addQty, 'Barang baru');
  syncGroupMin(created);
  return { item: created, mode: 'created' };
}

/* ---------- Kelompok stok ----------
 * Barang beda merek tapi sama kebutuhan (mis. kantong sampah merk A & B) diberi
 * nama kelompok yang sama. Minimum stok berlaku untuk TOTAL stok kelompok, jadi
 * merk A habis tidak masuk daftar belanja selama merk B masih cukup.
 */
const cleanGroup = (g) => String(g || '').trim().replace(/\s+/g, ' ').slice(0, 60);
const groupKey = (g) => cleanGroup(g).toLowerCase();

/** Nama-nama kelompok yang sudah dipakai. */
export function stockGroups() {
  const seen = new Map();
  items.all().forEach((i) => i.stockGroup && !seen.has(groupKey(i.stockGroup)) && seen.set(groupKey(i.stockGroup), cleanGroup(i.stockGroup)));
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

/** Anggota satu kelompok (urut nama). */
export const groupMembers = (group) => (group ? listItems().filter((i) => groupKey(i.stockGroup) === groupKey(group)) : []);

/** Minimum kelompok = minimum terbesar di antara anggotanya. */
export const groupMin = (group) => Math.max(0, ...groupMembers(group).map((i) => Number(i.minStock) || 0));

/**
 * Ganti nama jenis untuk semua anggotanya (mis. betulkan typo).
 * Nama baru = jenis lain yang sudah ada → digabung, minimum disamakan (ambil yang terbesar).
 */
export function renameGroup(oldName, newName) {
  const name = cleanGroup(newName);
  const members = groupMembers(oldName);
  if (!members.length) throw new Error('Jenis tidak ditemukan');
  const target = name ? groupMembers(name).filter((m) => !members.includes(m)) : [];
  const finalName = target[0]?.stockGroup ? cleanGroup(target[0].stockGroup) : name;
  members.forEach((m) => items.update(m.id, { stockGroup: finalName }));
  if (finalName) {
    const min = groupMin(finalName);
    groupMembers(finalName).forEach((m) => m.minStock !== min && items.update(m.id, { minStock: min }));
  }
  return { count: members.length, merged: target.length > 0, name: finalName };
}

/** Samakan minimum stok semua anggota kelompok dengan barang yang baru disimpan. */
function syncGroupMin(item) {
  if (!item?.stockGroup) return;
  groupMembers(item.stockGroup).forEach((m) => m.id !== item.id && m.minStock !== item.minStock && items.update(m.id, { minStock: item.minStock }));
}

/** Stok efektif barang: barang berkelompok memakai total kelompok. */
export function stockState(item) {
  const members = item.stockGroup ? groupMembers(item.stockGroup) : [];
  if (members.length > 1) {
    const qty = members.reduce((t, m) => t + (Number(m.qty) || 0), 0);
    return { qty, min: groupMin(item.stockGroup), group: cleanGroup(item.stockGroup), members };
  }
  return { qty: Number(item.qty) || 0, min: Number(item.minStock) || 0, group: '', members: [item] };
}

/** Perlu dibeli? (stok / total kelompok di bawah minimum) */
export function isLow(item) {
  const st = stockState(item);
  return st.min > 0 && st.qty < st.min;
}

export function deleteItem(id) {
  items.remove(id);
}

export function stockIn(id, qty, note = 'Restock') {
  const item = items.get(id);
  if (!item) throw new Error('Barang tidak ditemukan');
  const after = item.qty + Number(qty);
  const updated = items.update(id, { qty: after });
  logMovement(updated, 'in', Number(qty), item.qty, after, note);
  return updated;
}

export function stockOut(id, qty, note = 'Pemakaian', type = 'out') {
  const item = items.get(id);
  if (!item) throw new Error('Barang tidak ditemukan');
  const n = Number(qty);
  if (n <= 0) throw new Error('Jumlah harus lebih dari 0');
  if (n > item.qty) throw new Error(`Stok tidak cukup (sisa ${item.qty} ${item.unit})`);
  const after = item.qty - n;
  const updated = items.update(id, { qty: after });
  logMovement(updated, type, n, item.qty, after, note);
  return updated;
}

/** Buang barang (mis. kedaluwarsa): stok berkurang, tercatat sebagai 'waste'. */
export const wasteItem = (id, qty, note = 'Dibuang (kedaluwarsa)') => stockOut(id, qty, note, 'waste');

/** Ubah tanggal kedaluwarsa (kosong = tanpa tanggal). */
export function setExpiry(id, expiry) {
  if (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) throw new Error('Tanggal tidak valid');
  return items.update(id, { expiry: expiry || '' });
}

/** Barang stok yang dibuang pada bulan "YYYY-MM" (dari riwayat), dengan perkiraan nilainya. */
export function wastedIn(month) {
  return movements
    .filter((m) => m.type === 'waste' && (m.date || '').startsWith(month))
    .map((m) => ({ ...m, value: m.qty * (Number(items.get(m.itemId)?.price) || 0) }));
}

/** Stock opname: `counts` = { [itemId]: jumlahFisik } */
export function applyOpname(counts) {
  let changed = 0;
  Object.entries(counts).forEach(([id, actual]) => {
    const item = items.get(id);
    if (!item || actual === '' || actual == null) return;
    const n = Number(actual);
    if (n !== item.qty) {
      items.update(id, { qty: n });
      logMovement(item, 'opname', n - item.qty, item.qty, n, 'Stock opname');
      changed++;
    }
  });
  save('inv.lastOpname', today());
  return changed;
}

export const lastOpnameDate = () => load('inv.lastOpname', null);

export function recentMovements(limit = 20, type) {
  return movements
    .all()
    .filter((m) => !type || m.type === type)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

/* ---------- Turunan: belanja, lokasi, kadaluarsa ---------- */

/**
 * Barang dengan stok di bawah minimum (qty < minStock).
 * Kelompok stok muncul SATU baris: dibandingkan total stoknya, barang yang
 * disarankan = anggota termurah (yang ada harganya), `alts` = merek lain.
 */
export function shoppingList() {
  const out = [];
  const done = new Set();
  listItems().forEach((i) => {
    const st = stockState(i);
    if (st.group) {
      const key = groupKey(st.group);
      if (done.has(key)) return;
      done.add(key);
      if (!(st.min > 0 && st.qty < st.min)) return;
      const priced = st.members.filter((m) => Number(m.price) > 0).sort((a, b) => a.price - b.price);
      const pick = priced[0] || st.members[0];
      out.push({ ...pick, qty: st.qty, minStock: st.min, needed: Math.max(st.min - st.qty, 1), group: st.group, memberIds: st.members.map((m) => m.id), alts: st.members.filter((m) => m.id !== pick.id).map((m) => m.name) });
      return;
    }
    if (i.minStock > 0 && i.qty < i.minStock) out.push({ ...i, needed: Math.max(i.minStock - i.qty, 1), memberIds: [i.id] });
  });
  return out.sort((a, b) => (a.group || a.name).localeCompare(b.group || b.name));
}

export function groupByLocation() {
  const groups = {};
  listItems().forEach((i) => {
    const key = i.location || NO_LOCATION;
    (groups[key] ||= []).push(i);
  });
  return groups;
}

export function expiryStatus(item) {
  if (!item.expiry) return null;
  const d = daysUntil(item.expiry);
  if (d < 0) return { level: 'expired', days: d, label: `Kadaluarsa ${-d} hari lalu` };
  if (d === 0) return { level: 'expired', days: d, label: 'Kadaluarsa hari ini' };
  if (d <= 7) return { level: 'soon', days: d, label: `${d} hari lagi` };
  if (d <= 30) return { level: 'near', days: d, label: `${d} hari lagi` };
  return { level: 'ok', days: d, label: `${d} hari lagi` };
}

export function expiringItems(withinDays = 7) {
  return listItems()
    .filter((i) => i.expiry && i.qty > 0 && daysUntil(i.expiry) <= withinDays)
    .sort((a, b) => a.expiry.localeCompare(b.expiry));
}

export function summary() {
  const all = listItems();
  return {
    totalItems: all.length,
    lowStock: shoppingList().length,
    expiring: expiringItems(7).length,
    locations: Object.keys(groupByLocation()).length,
  };
}

/** Simpan harga satuan terbaru (dari struk belanja) untuk estimasi berikutnya. */
/**
 * Kedaluwarsa setelah beli stok baru.
 * Stok lama masih ada & kedaluwarsa lebih cepat → tanggal lama dipertahankan
 * (yang lebih dulu basi tetap diingatkan). Selain itu pakai tanggal baru.
 */
export function updateExpiryAfterRestock(id, expiry, qtyBefore) {
  const item = items.get(id);
  if (!item || !/^\d{4}-\d{2}-\d{2}$/.test(expiry || '')) return item;
  const keepOld = qtyBefore > 0 && item.expiry && item.expiry < expiry;
  if (keepOld || item.expiry === expiry) return item;
  return items.update(id, { expiry });
}

export function updateItemPrice(id, price) {
  const item = items.get(id);
  if (item && Number(price) > 0 && Number(price) !== Number(item.price)) items.update(id, { price: Number(price) });
}
