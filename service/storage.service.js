/**
 * Storage Service
 * Cache data lokal di HP (localStorage). Semua menu membaca dari sini
 * supaya aplikasi tetap cepat dan bisa dipakai offline.
 *
 * Setiap perubahan dilaporkan lewat "sync hook" — sync.service.js memakai
 * hook ini untuk mengirim perubahan ke database Supabase.
 */
const PREFIX = 'homeapp.';

let syncHook = null;
/** Dipasang oleh sync.service.js. op = {kind:'upsert'|'delete'|'replace'|'clear', key, row?, id?, value?} */
export const setSyncHook = (fn) => (syncHook = fn);
const notify = (op) => syncHook && syncHook(op);

/*
 * Cache di memori: hasil JSON.parse disimpan per key, jadi membaca data yang sama
 * berkali-kali (mis. tiap tanggal di kalender) tidak mem-parse ulang localStorage.
 * Semua tulis lewat file ini, jadi cache selalu ikut diperbarui; perubahan dari tab
 * lain dibuang lewat event "storage".
 * Array / objek dikembalikan sebagai salinan dangkal → push / sort / splice oleh
 * pemanggil tidak mengubah cache. (Isi baris jangan diubah langsung — pakai update().)
 */
const memo = new Map();
const MISSING = Symbol('missing');
const copy = (v) => (Array.isArray(v) ? v.slice() : v && typeof v === 'object' ? { ...v } : v);
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('storage', (e) => {
    if (e.key == null) memo.clear();
    else if (e.key.startsWith(PREFIX)) memo.delete(e.key.slice(PREFIX.length));
  });
}

export function load(key, fallback) {
  let v = memo.get(key);
  if (v === undefined) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      v = raw == null ? MISSING : JSON.parse(raw);
    } catch {
      return fallback;
    }
    memo.set(key, v);
  }
  return v === MISSING ? fallback : copy(v);
}

/* ---------- Memori HP penuh ---------- */

export const QUOTA_CHARS = 5 * 1024 * 1024; // batas umum localStorage (±5 juta karakter)
const isQuotaError = (err) => err && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014);

/** Dipanggil bila penyimpanan HP penuh (perubahan terakhir mungkin tidak tersimpan). */
export function reportStorageFull(err) {
  console.error('Penyimpanan HP penuh', err);
  if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent('rumahku:storage-full'));
}

/** Perkiraan pemakaian localStorage oleh aplikasi: { used, quota, ratio } (dalam karakter). */
export function storageUsage() {
  let used = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    used += k.length + (localStorage.getItem(k) || '').length;
  }
  return { used, quota: QUOTA_CHARS, ratio: used / QUOTA_CHARS };
}

function writeRaw(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    memo.set(key, value === undefined ? MISSING : copy(value));
    return true;
  } catch (err) {
    memo.delete(key);
    if (isQuotaError(err)) reportStorageFull(err);
    else console.error('Gagal menyimpan data', err);
    return false;
  }
}

/** Simpan nilai (pengaturan). `silent` = jangan kirim ke database (dipakai saat menerima data dari server). */
export function save(key, value, { silent = false } = {}) {
  const ok = writeRaw(key, value);
  if (ok && !silent) notify({ kind: 'replace', key, value });
  return ok;
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/**
 * Membuat "tabel" sederhana (array of object) dengan operasi CRUD.
 */
export function collection(name) {
  const read = () => load(name, []);
  const write = (rows) => writeRaw(name, rows);

  return {
    all: () => read(),
    get: (id) => read().find((r) => r.id === id) || null,
    find: (predicate) => read().find(predicate) || null,
    filter: (predicate) => read().filter(predicate),
    add(obj) {
      const rows = read();
      const now = new Date().toISOString();
      const row = { id: uid(), createdAt: now, updatedAt: now, ...obj };
      rows.push(row);
      write(rows);
      notify({ kind: 'upsert', key: name, row });
      return row;
    },
    update(id, patch) {
      const rows = read();
      const idx = rows.findIndex((r) => r.id === id);
      if (idx < 0) return null;
      rows[idx] = { ...rows[idx], ...patch, updatedAt: new Date().toISOString() };
      write(rows);
      notify({ kind: 'upsert', key: name, row: rows[idx] });
      return rows[idx];
    },
    remove(id) {
      write(read().filter((r) => r.id !== id));
      notify({ kind: 'delete', key: name, id });
    },
    replaceAll(rows, { silent = false } = {}) {
      write(rows);
      if (!silent) notify({ kind: 'replace', key: name, value: rows });
    },
    /** Terapkan perubahan dari server tanpa mengirim balik. */
    applyRemote(row, deleted = false) {
      const rows = read().filter((r) => r.id !== row.id);
      if (!deleted) rows.push(row);
      write(rows);
    },
  };
}

/** Semua key milik aplikasi (untuk backup / restore). */
export function exportAll() {
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(PREFIX)) data[k.slice(PREFIX.length)] = load(k.slice(PREFIX.length));
  }
  return { app: 'HomeApp', version: 1, exportedAt: new Date().toISOString(), data };
}

const RESTORE_ORDER = ['inv.locationRows', 'inv.items', 'inv.inUse', 'fin.accounts', 'fin.categoryRows', 'fin.budgetRows', 'fin.loans', 'fin.bills', 'rcp.recipes', 'fin.transactions', 'inv.movements', 'inv.shopping', 'act.todos', 'fin.goals'];

export function importAll(payload) {
  if (!payload || typeof payload.data !== 'object') throw new Error('Format backup tidak dikenali');
  clearAll();
  // data induk dulu (barang, akun, resep, transaksi) supaya relasi di database tidak putus
  const rank = (k) => {
    const i = RESTORE_ORDER.indexOf(k);
    return i < 0 ? RESTORE_ORDER.length : i;
  };
  Object.entries(payload.data)
    .sort(([a], [b]) => rank(a) - rank(b))
    .forEach(([k, v]) => save(k, v));
}

export function clearAll({ silent = false } = {}) {
  Object.keys(localStorage)
    .filter((k) => k.startsWith(PREFIX))
    .forEach((k) => localStorage.removeItem(k));
  memo.clear();
  if (!silent) notify({ kind: 'clear' });
}

/** Hapus satu key dari cache lokal tanpa mengirim ke database. */
export function removeLocal(key) {
  localStorage.removeItem(PREFIX + key);
  memo.delete(key);
}

/** Apakah ada data lokal (untuk migrasi pertama kali ke database). */
export function hasLocalData() {
  return Object.keys(localStorage).some((k) => k.startsWith(PREFIX));
}

/**
 * Pindahkan data lama (satu paket pengaturan) ke koleksi baris — sekali saja.
 * `seed()` menambah baris dari data lama bila koleksinya masih kosong.
 * Penanda `marker` ikut tersinkron supaya HP lain tidak mengulanginya
 * (dan data yang sengaja dihapus semua tidak muncul lagi dari data lama).
 */
export function migrateOnce(marker, seed) {
  if (load(marker, false)) return;
  seed();
  save(marker, true);
}
