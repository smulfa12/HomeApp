/**
 * Finance Service
 * Logika keuangan keluarga: akun (aset & hutang), transaksi pemasukan /
 * pengeluaran, laporan per periode, neraca, laba-rugi, dan budget.
 */
import { collection, load, save, migrateOnce } from './storage.service.js';
import { today, toISODate, rupiah, dateLabel, safeIcon } from './format.service.js';

const accounts = collection('fin.accounts');
const transactions = collection('fin.transactions');
const goals = collection('fin.goals');

/* ---------- Master kategori ---------- */

export const INCOME_CATEGORIES = [
  { name: 'Gaji', emoji: '💼' },
  { name: 'Bonus / THR', emoji: '🎁' },
  { name: 'Usaha', emoji: '🏪' },
  { name: 'Investasi', emoji: '📈' },
  { name: 'Hadiah', emoji: '💝' },
  { name: 'Lainnya', emoji: '✨' },
];

export const EXPENSE_CATEGORIES = [
  { name: 'Belanja Dapur', emoji: '🛒' },
  { name: 'Makan di Luar', emoji: '🍜' },
  { name: 'Transportasi', emoji: '🛵' },
  { name: 'Listrik & Air', emoji: '💡' },
  { name: 'Internet & Pulsa', emoji: '📶' },
  { name: 'Pendidikan', emoji: '📚' },
  { name: 'Kesehatan', emoji: '🩺' },
  { name: 'Cicilan & Hutang', emoji: '🏦' },
  { name: 'Rumah Tangga', emoji: '🏠' },
  { name: 'Hiburan', emoji: '🎈' },
  { name: 'Sedekah', emoji: '🤲' },
  { name: 'Biaya Admin', emoji: '🏧' },
  { name: 'Lainnya', emoji: '🧾' },
];

/* ---------- Kategori (bisa diatur sendiri) ---------- */

const DEFAULT_CATEGORIES = { income: INCOME_CATEGORIES, expense: EXPENSE_CATEGORIES };
/** Kategori bawaan yang dipakai sistem: tidak bisa dihapus / diganti nama (ikon tetap bisa). */
const SYSTEM_CATEGORIES = { income: ['Lainnya'], expense: ['Biaya Admin', 'Lainnya'] };
export const CATEGORY_EMOJIS = [
  '🛒', '🍜', '☕', '🛵', '🚗', '⛽', '💡', '💧', '📶', '📱', '📚', '🎓', '🩺', '💊', '🏦', '🏠',
  '🧹', '👕', '💇', '👶', '🍼', '🐱', '🎈', '🎮', '🎬', '✈️', '🤲', '🎁', '🧾', '🏧', '💼', '🏪',
  '📈', '💝', '✨', '🪙',
];

// Satu baris per kategori di koleksi 'fin.categoryRows' (tabel fin_categories).
// Data lama ('fin.categories.income/expense' di pengaturan) dipindah otomatis sekali.
const catRows = collection('fin.categoryRows');
const CAT_MIGRATED = 'app.migrated.categories';
const catKey = (type) => `fin.categories.${type}`;
const catId = (type, name) => `cat:${type}:${String(name).trim().toLowerCase()}`;
const findCat = (list, name) => list.find((c) => c.name.toLowerCase() === String(name).trim().toLowerCase());
export const isSystemCategory = (type, name) => SYSTEM_CATEGORIES[type].includes(name);

const rowsOfType = (type) => catRows.filter((r) => r.type === type).sort((a, b) => a.sort - b.sort);
const legacyCategories = (type) => load(catKey(type), DEFAULT_CATEGORIES[type]);

/** Daftar kategori pemasukan / pengeluaran sesuai urutan yang diatur user. */
export function getCategories(type, { includeHidden = false } = {}) {
  const rows = rowsOfType(type);
  const list = rows.length || load(CAT_MIGRATED, false)
    ? rows.map(({ id, name, emoji, hidden }) => ({ id, name, emoji, ...(hidden ? { hidden: true } : {}) }))
    : legacyCategories(type).map((c) => ({ ...c }));
  return includeHidden ? list : list.filter((c) => !c.hidden);
}

function ensureCategoryRows() {
  migrateOnce(CAT_MIGRATED, () =>
    ['income', 'expense'].forEach((type) => {
      if (rowsOfType(type).length) return;
      legacyCategories(type).forEach((c, sort) => catRows.add({ id: catId(type, c.name), type, name: c.name, emoji: c.emoji, hidden: Boolean(c.hidden), sort }));
    })
  );
}

/** Simpan daftar kategori: hanya baris yang berubah yang dikirim ke database. */
function writeCategories(type, list) {
  ensureCategoryRows();
  const keep = new Set();
  const taken = new Set(list.map((c) => c.id).filter(Boolean));
  list.forEach((c, sort) => {
    // id dari nama; kalau sudah dipakai kategori lain (yang namanya diganti) → beri akhiran
    let id = c.id || catId(type, c.name);
    if (!c.id && taken.has(id)) id = `${id}-${Date.now().toString(36)}`;
    keep.add(id);
    const row = catRows.get(id);
    const next = { type, name: c.name, emoji: c.emoji, hidden: Boolean(c.hidden), sort };
    if (!row) catRows.add({ id, ...next });
    else if (Object.entries(next).some(([k, v]) => row[k] !== v)) catRows.update(id, next);
  });
  rowsOfType(type).filter((r) => !keep.has(r.id)).forEach((r) => catRows.remove(r.id));
}

export function categoryEmoji(type, name) {
  const fallback = type === 'income' ? '✨' : '🧾';
  return safeIcon((findCat(getCategories(type, { includeHidden: true }), name) || {}).emoji, fallback);
}

export const categoryUsage = (type, name) => transactions.filter((t) => t.type === type && t.category === name).length;

export function addCategory(type, { name, emoji }) {
  const clean = (name || '').trim();
  if (!clean) throw new Error('Nama kategori wajib diisi');
  const list = getCategories(type, { includeHidden: true });
  if (findCat(list, clean)) throw new Error(`Kategori "${clean}" sudah ada`);
  // sisipkan sebelum "Lainnya" supaya "Lainnya" tetap di akhir
  const idx = list.findIndex((c) => c.name === 'Lainnya');
  const item = { name: clean, emoji: emoji || '🏷️' };
  idx < 0 ? list.push(item) : list.splice(idx, 0, item);
  writeCategories(type, list);
  return item;
}

/** Ubah nama / ikon. Ganti nama → transaksi & budget lama ikut pindah ke nama baru. */
export function updateCategory(type, oldName, { name, emoji }) {
  const list = getCategories(type, { includeHidden: true });
  const cat = findCat(list, oldName);
  if (!cat) throw new Error('Kategori tidak ditemukan');
  const newName = (name || '').trim() || cat.name;
  if (newName !== cat.name) {
    if (isSystemCategory(type, cat.name)) throw new Error(`"${cat.name}" dipakai sistem, namanya tidak bisa diganti`);
    if (findCat(list.filter((c) => c !== cat), newName)) throw new Error(`Kategori "${newName}" sudah ada`);
    transactions.filter((t) => t.type === type && t.category === cat.name).forEach((t) => transactions.update(t.id, { category: newName }));
    if (type === 'expense') renameBudgetCategory(cat.name, newName);
    cat.name = newName;
  }
  if (emoji) cat.emoji = emoji;
  writeCategories(type, list);
  return cat;
}

export function setCategoryHidden(type, name, hidden) {
  const list = getCategories(type, { includeHidden: true });
  const cat = findCat(list, name);
  if (!cat) return;
  if (hidden && list.filter((c) => !c.hidden).length <= 1) throw new Error('Minimal harus ada 1 kategori aktif');
  cat.hidden = hidden;
  writeCategories(type, list);
}

/** Hapus kategori. Ditolak bila sudah dipakai transaksi (sembunyikan saja). */
export function deleteCategory(type, name) {
  if (isSystemCategory(type, name)) throw new Error(`"${name}" dipakai sistem, tidak bisa dihapus`);
  const n = categoryUsage(type, name);
  if (n) throw new Error(`Dipakai di ${n} transaksi. Sembunyikan saja supaya laporan lama tetap utuh.`);
  const list = getCategories(type, { includeHidden: true }).filter((c) => c.name !== name);
  if (!list.filter((c) => !c.hidden).length) throw new Error('Minimal harus ada 1 kategori aktif');
  writeCategories(type, list);
  if (type === 'expense') removeBudgetCategory(name);
}

/** Geser urutan kategori (dir -1 = naik, 1 = turun), melompati kategori yang disembunyikan. */
export function moveCategory(type, name, dir) {
  const list = getCategories(type, { includeHidden: true });
  const i = list.findIndex((c) => c.name === name);
  if (i < 0) return;
  let j = i + dir;
  while (j >= 0 && j < list.length && list[j].hidden) j += dir;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  writeCategories(type, list);
}

export const resetCategories = (type) => writeCategories(type, DEFAULT_CATEGORIES[type].map((c) => ({ ...c, id: catId(type, c.name) })));

/* ---------- Akun / tempat penyimpanan uang ---------- */

/** Jenis akun beserta ikon bawaannya. */
export const ACCOUNT_GROUPS = {
  asset: [
    { name: 'Kas / Tunai', icon: '👛' },
    { name: 'Bank', icon: '🏦' },
    { name: 'E-Wallet', icon: '📱' },
    { name: 'Tabungan & Investasi', icon: '🐷' },
    { name: 'Emas', icon: '🪙' },
    { name: 'Piutang', icon: '🤝' },
    { name: 'Aset Tetap', icon: '🏠' },
    { name: 'Lainnya', icon: '💼' },
  ],
  liability: [
    { name: 'Hutang', icon: '📌' },
    { name: 'Cicilan / Kredit', icon: '🧾' },
    { name: 'Kartu Kredit', icon: '💳' },
    { name: 'Paylater', icon: '⏳' },
  ],
};
export const ASSET_GROUPS = ACCOUNT_GROUPS.asset.map((g) => g.name);
export const LIABILITY_GROUPS = ACCOUNT_GROUPS.liability.map((g) => g.name);
export const ACCOUNT_ICONS = ['👛', '💵', '🏦', '📱', '💳', '🐷', '📈', '🪙', '🤝', '🏠', '🚗', '💼', '🎁', '🧾', '📌', '⏳'];

/** Jenis akun yang dianggap uang siap pakai (saldo kas di menu Keuangan). */
export const LIQUID_GROUPS = ['Kas / Tunai', 'Bank', 'E-Wallet'];

export function accountIcon(account) {
  if (account.icon) return safeIcon(account.icon, '💼');
  const all = [...ACCOUNT_GROUPS.asset, ...ACCOUNT_GROUPS.liability];
  return (all.find((g) => g.name === account.group) || { icon: '💼' }).icon;
}

function ensureDefaultAccounts() {
  if (accounts.all().length === 0) {
    accounts.add({ name: 'Dompet', type: 'asset', group: 'Kas / Tunai', icon: '👛', opening: 0, archived: false });
    accounts.add({ name: 'Rekening Bank', type: 'asset', group: 'Bank', icon: '🏦', opening: 0, archived: false });
  }
}

const groupOrder = (a) => {
  const list = ACCOUNT_GROUPS[a.type] || [];
  const i = list.findIndex((g) => g.name === a.group);
  return i < 0 ? 99 : i;
};

/**
 * Daftar akun. `type` = 'asset' | 'liability' (opsional).
 * Akun yang diarsipkan disembunyikan kecuali includeArchived = true.
 */
export function listAccounts(type, { includeArchived = false } = {}) {
  ensureDefaultAccounts();
  return accounts
    .all()
    .filter((a) => (!type || a.type === type) && (includeArchived || !a.archived))
    .sort((a, b) => groupOrder(a) - groupOrder(b) || a.name.localeCompare(b.name));
}

export const getAccount = (id) => accounts.get(id);

export function saveAccount(data) {
  const name = (data.name || '').trim();
  if (!name) throw new Error('Nama akun wajib diisi');
  const dup = accounts.find((a) => a.id !== data.id && a.type === data.type && a.name.toLowerCase() === name.toLowerCase());
  if (dup) throw new Error(`Akun "${name}" sudah ada`);
  const clean = {
    name,
    type: data.type,
    group: data.group,
    icon: data.icon || '',
    number: (data.number || '').trim(),
    note: (data.note || '').trim(),
    opening: Number(data.opening) || 0,
    archived: Boolean(data.archived),
  };
  // info deposito (migrasi 013): hanya untuk rekening aset
  const prev = data.id ? accounts.get(data.id) : null;
  const maturity = data.type === 'asset' ? data.maturityDate || '' : '';
  if (maturity || prev?.maturityDate) {
    if (maturity && !/^\d{4}-\d{2}-\d{2}$/.test(maturity)) throw new Error('Tanggal jatuh tempo tidak valid');
    clean.maturityDate = maturity;
    clean.tenorMonths = maturity && TENORS.some(([k]) => k === Number(data.tenorMonths)) ? Number(data.tenorMonths) : 0;
  }
  return data.id ? accounts.update(data.id, clean) : accounts.add(clean);
}

export const transactionCount = (accountId) =>
  transactions.filter((t) => t.accountId === accountId || t.toAccountId === accountId).length;

/** Hapus akun. Ditolak bila akun sudah dipakai transaksi (arsipkan saja). */
export function deleteAccount(id) {
  const n = transactionCount(id);
  if (n) throw new Error(`Akun ini dipakai di ${n} transaksi. Arsipkan saja supaya riwayat tetap utuh.`);
  accounts.remove(id);
  // lepaskan akun dari target tabungan yang memakainya
  goals.filter((g) => (g.accountIds || []).includes(id)).forEach((g) => goals.update(g.id, { accountIds: g.accountIds.filter((x) => x !== id) }));
}

export const setArchived = (id, archived) => accounts.update(id, { archived });

/** Sumber pengeluaran: dompet/rekening + kartu kredit / paylater (akun hutang). */
export const expenseAccounts = () => listAccounts('asset').concat(listAccounts('liability'));

/**
 * Saldo akun sampai tanggal `asOf`.
 *  - Aset   : saldo awal + pemasukan − pengeluaran + transfer masuk − transfer keluar
 *  - Hutang : sisa awal − pembayaran (transfer masuk ke akun hutang)
 *             + pemakaian (transfer keluar dari akun hutang, mis. paylater)
 *             + belanja pakai kartu (pengeluaran) − pengembalian dana (pemasukan)
 */
export function accountBalance(account, asOf = '9999-12-31') {
  return transactions
    .filter((t) => t.date <= asOf && (t.accountId === account.id || t.toAccountId === account.id))
    .reduce((sum, t) => sum + accountEffect(account, t), Number(account.opening) || 0);
}

/** Pengaruh satu transaksi terhadap saldo akun (+ menambah, − mengurangi; untuk hutang: + = hutang bertambah). */
export function accountEffect(account, t) {
  const sign = account.type === 'liability' ? -1 : 1;
  if (t.type === 'transfer') {
    if (t.toAccountId === account.id) return sign * t.amount;
    if (t.accountId === account.id) return -sign * t.amount;
    return 0;
  }
  if (t.accountId !== account.id) return 0;
  // kartu kredit / paylater: belanja menambah hutang, pengembalian dana menguranginya
  if (account.type === 'liability') return t.type === 'expense' ? t.amount : -t.amount;
  return t.type === 'income' ? t.amount : -t.amount;
}

/**
 * Mutasi rekening: saldo awal, daftar transaksi + saldo berjalan, saldo akhir.
 * rows: [{ tx, delta, balance }] urut tanggal (lama → baru).
 */
export function accountStatement(accountId, { from = '0000-01-01', to = '9999-12-31' } = {}) {
  const account = accounts.get(accountId);
  if (!account) return null;
  const [y, m, d] = from.split('-').map(Number);
  const opening = from <= '0000-01-01' ? Number(account.opening) || 0 : accountBalance(account, toISODate(new Date(y, m - 1, d - 1)));
  const rows = transactions
    .filter((t) => (t.accountId === accountId || t.toAccountId === accountId) && t.date >= from && t.date <= to)
    .map((tx) => ({ tx, delta: accountEffect(account, tx) }))
    .filter((r) => r.delta !== 0)
    .sort((a, b) => a.tx.date.localeCompare(b.tx.date) || String(a.tx.createdAt || '').localeCompare(String(b.tx.createdAt || '')));
  let balance = opening;
  rows.forEach((r) => (r.balance = balance += r.delta));
  return {
    account,
    opening,
    closing: balance,
    totalIn: rows.filter((r) => r.delta > 0).reduce((s, r) => s + r.delta, 0),
    totalOut: rows.filter((r) => r.delta < 0).reduce((s, r) => s - r.delta, 0),
    rows,
  };
}

/* ---------- Transaksi ---------- */

export function addTransaction({ type, amount, category, accountId, date, note, source = 'manual' }) {
  const n = Number(amount);
  if (!n || n <= 0) throw new Error('Nominal harus lebih dari 0');
  return transactions.add({
    type,
    amount: n,
    category: category || 'Lainnya',
    accountId: accountId || listAccounts('asset')[0]?.id || null,
    date: date || today(),
    note: (note || '').trim(),
    source,
  });
}

export const deleteTransaction = (id) => transactions.remove(id);
export const getTransaction = (id) => transactions.get(id);

/** Ubah pemasukan / pengeluaran (nominal, kategori, akun, tanggal, catatan). */
export function updateTransaction(id, { amount, category, accountId, date, note }) {
  const tx = transactions.get(id);
  if (!tx) throw new Error('Transaksi tidak ditemukan');
  if (tx.type === 'transfer') throw new Error('Ubah transfer lewat menu Transfer');
  if (isBankPosting(tx)) throw new Error('Bunga, pajak & biaya admin bank diubah lewat menu Interest & Admin');
  if (tx.refId) throw new Error('Ini biaya admin transfer — ubah lewat menu Transfer');
  const n = Number(amount);
  if (!n || n <= 0) throw new Error('Nominal harus lebih dari 0');
  return transactions.update(id, {
    amount: n,
    category: category || tx.category,
    accountId: accountId || tx.accountId,
    date: date || tx.date,
    note: (note || '').trim(),
  });
}

export function listTransactions({ type, from = '0000-01-01', to = '9999-12-31' } = {}) {
  return transactions
    .filter((t) => (!type || t.type === type) && t.date >= from && t.date <= to)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

export function sumByCategory(rows) {
  const map = {};
  rows.forEach((t) => (map[t.category] = (map[t.category] || 0) + t.amount));
  return Object.entries(map)
    .map(([category, total]) => ({ category, total }))
    .sort((a, b) => b.total - a.total);
}

export const total = (rows) => rows.reduce((s, t) => s + t.amount, 0);

/* ---------- Transfer antar akun ---------- */

/**
 * Pindahkan uang antar akun. Transfer tidak dihitung sebagai pemasukan /
 * pengeluaran. Biaya admin (opsional) dicatat sebagai pengeluaran terpisah
 * yang terhubung ke transfer lewat refId.
 */
export function addTransfer({ fromId, toId, amount, fee = 0, date, note = '' }) {
  const n = Number(amount);
  const f = Number(fee) || 0;
  if (!fromId || !toId) throw new Error('Pilih akun asal dan tujuan');
  if (fromId === toId) throw new Error('Akun asal dan tujuan tidak boleh sama');
  if (!n || n <= 0) throw new Error('Nominal harus lebih dari 0');
  if (f < 0) throw new Error('Biaya admin tidak valid');
  const from = accounts.get(fromId);
  const to = accounts.get(toId);
  if (!from || !to) throw new Error('Akun tidak ditemukan');

  const transfer = transactions.add({
    type: 'transfer',
    amount: n,
    category: 'Transfer',
    accountId: fromId,
    toAccountId: toId,
    date: date || today(),
    note: note.trim(),
    source: 'manual',
    refId: '',
  });
  if (f > 0) {
    transactions.add({
      type: 'expense',
      amount: f,
      category: 'Biaya Admin',
      accountId: fromId,
      toAccountId: '',
      date: transfer.date,
      note: `Biaya transfer ke ${to.name}`,
      source: 'transfer',
      refId: transfer.id,
    });
  }
  return transfer;
}

export function listTransfers({ from = '0000-01-01', to = '9999-12-31' } = {}) {
  const all = transactions.all();
  return all
    .filter((t) => t.type === 'transfer' && t.date >= from && t.date <= to)
    .map((t) => ({
      ...t,
      fee: all.filter((x) => x.refId === t.id && x.source !== 'cicilan-bunga').reduce((s, x) => s + x.amount, 0),
      interest: all.filter((x) => x.refId === t.id && x.source === 'cicilan-bunga').reduce((s, x) => s + x.amount, 0),
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

/** Ubah transfer; biaya admin ikut disesuaikan (dibuat / diubah / dihapus). */
export function updateTransfer(id, { fromId, toId, amount, fee = 0, date, note = '' }) {
  const tf = transactions.get(id);
  if (!tf || tf.type !== 'transfer') throw new Error('Transfer tidak ditemukan');
  const n = Number(amount);
  const f = Number(fee) || 0;
  if (!fromId || !toId) throw new Error('Pilih akun asal dan tujuan');
  if (fromId === toId) throw new Error('Akun asal dan tujuan tidak boleh sama');
  if (!n || n <= 0) throw new Error('Nominal harus lebih dari 0');
  if (f < 0) throw new Error('Biaya admin tidak valid');
  const to = accounts.get(toId);
  if (!accounts.get(fromId) || !to) throw new Error('Akun tidak ditemukan');

  const updated = transactions.update(id, { amount: n, accountId: fromId, toAccountId: toId, date: date || tf.date, note: note.trim() });
  const fees = transactions.filter((t) => t.refId === id && t.source !== 'cicilan-bunga');
  if (f > 0) {
    const patch = { amount: f, accountId: fromId, date: updated.date, note: `Biaya transfer ke ${to.name}` };
    if (fees.length) {
      transactions.update(fees[0].id, patch);
      fees.slice(1).forEach((t) => transactions.remove(t.id));
    } else {
      transactions.add({ type: 'expense', category: 'Biaya Admin', toAccountId: '', source: 'transfer', refId: id, ...patch });
    }
  } else {
    fees.forEach((t) => transactions.remove(t.id));
  }
  return updated;
}

/** Hapus transfer beserta biaya adminnya. */
export function deleteTransfer(id) {
  transactions.filter((t) => t.refId === id).forEach((t) => transactions.remove(t.id));
  transactions.remove(id);
}

/** Jenis transfer, untuk label yang mudah dipahami. */
export function transferKind(from, to) {
  if (!from || !to) return 'Transfer';
  if (from.type === 'asset' && to.type === 'liability') return 'Bayar hutang';
  if (from.type === 'liability' && to.type === 'asset') return 'Pinjam / pakai limit';
  if (from.type === 'liability' && to.type === 'liability') return 'Pindah hutang';
  return 'Pindah saldo';
}

/* ---------- Target tabungan ---------- */

export const GOAL_ICONS = ['🛟', '🏠', '🎓', '🕋', '✈️', '🚗', '💍', '👶', '🏥', '📱', '🎁', '🐷'];
export const GOAL_MILESTONES = [25, 50, 75, 100];

export const listGoals = ({ includeArchived = false } = {}) =>
  goals
    .all()
    .filter((g) => includeArchived || !g.archived)
    .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999') || a.name.localeCompare(b.name));
export const getGoal = (id) => goals.get(id);

export function saveGoal(data) {
  const name = (data.name || '').trim();
  const target = Number(data.targetAmount) || 0;
  const ids = [...new Set(data.accountIds || [])];
  if (!name) throw new Error('Nama target wajib diisi');
  if (target <= 0) throw new Error('Nominal target harus lebih dari 0');
  if (!ids.length) throw new Error('Pilih minimal 1 rekening tempat menyimpan');
  const clean = {
    name,
    icon: data.icon || '🐷',
    targetAmount: target,
    accountIds: ids,
    deadline: data.deadline || '',
    note: (data.note || '').trim(),
    archived: Boolean(data.archived),
  };
  return data.id ? goals.update(data.id, clean) : goals.add({ ...clean, milestone: 0 });
}

export const deleteGoal = (id) => goals.remove(id);
export const setGoalArchived = (id, archived) => goals.update(id, { archived });

/** Target lain yang juga memakai akun ini (saldonya terhitung ganda). */
export const goalsUsingAccount = (accountId, exceptGoalId) =>
  listGoals().filter((g) => g.id !== exceptGoalId && (g.accountIds || []).includes(accountId));

function monthsBetween(fromISO, toISO) {
  const [fy, fm] = fromISO.split('-').map(Number);
  const [ty, tm] = toISO.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

function addMonthsISO(iso, n) {
  const [y, m] = iso.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

/**
 * Progres target: jumlah saldo semua akun terkait.
 * Juga menghitung kebutuhan nabung per bulan (bila ada tenggat) dan
 * perkiraan tercapai berdasarkan rata-rata kenaikan saldo 3 bulan terakhir.
 */
export function goalProgress(goal) {
  const linked = (goal.accountIds || []).map((id) => accounts.get(id)).filter(Boolean);
  const parts = linked.map((a) => ({ account: a, balance: accountBalance(a), shared: goalsUsingAccount(a.id, goal.id) }));
  const saved = parts.reduce((s, p) => s + p.balance, 0);
  const target = Number(goal.targetAmount) || 0;
  const remaining = Math.max(target - saved, 0);
  const pct = target ? Math.max(0, Math.round((saved / target) * 100)) : 0;
  const now = today();

  let monthlyNeeded = null;
  let monthsLeft = null;
  if (goal.deadline && remaining > 0) {
    monthsLeft = Math.max(monthsBetween(now, goal.deadline), 0);
    monthlyNeeded = monthsLeft > 0 ? Math.ceil(remaining / monthsLeft) : remaining;
  }

  // laju: kenaikan saldo dalam 90 hari terakhir → per bulan
  const past = new Date();
  past.setDate(past.getDate() - 90);
  const pastISO = toISODate(past);
  const savedThen = linked.reduce((s, a) => s + accountBalance(a, pastISO), 0);
  const monthlyPace = Math.round((saved - savedThen) / 3);
  let eta = null;
  if (remaining > 0 && monthlyPace > 0) eta = addMonthsISO(now, Math.ceil(remaining / monthlyPace));

  return {
    saved,
    target,
    remaining,
    pct,
    done: target > 0 && saved >= target,
    parts,
    monthsLeft,
    monthlyNeeded,
    monthlyPace,
    eta,
    onTrack: goal.deadline ? (eta ? eta.slice(0, 7) <= goal.deadline.slice(0, 7) : remaining === 0) : null,
  };
}

/**
 * Cek apakah target melewati milestone baru (25/50/75/100%).
 * Mengembalikan angka milestone yang baru tercapai (untuk dirayakan) atau null.
 */
export function checkMilestone(goal) {
  const { pct } = goalProgress(goal);
  const reached = GOAL_MILESTONES.filter((m) => pct >= m).pop() || 0;
  if (reached > (Number(goal.milestone) || 0)) {
    goals.update(goal.id, { milestone: reached });
    return reached;
  }
  return null;
}

/** Saran dana darurat: 6 × rata-rata pengeluaran 3 bulan penuh terakhir. */
export function suggestEmergencyFund(multiplier = 6) {
  const now = new Date();
  const from = toISODate(new Date(now.getFullYear(), now.getMonth() - 3, 1));
  const to = toISODate(new Date(now.getFullYear(), now.getMonth(), 0));
  const spent = total(listTransactions({ type: 'expense', from, to }));
  if (!spent) return null;
  const monthly = Math.round(spent / 3);
  return { monthly, suggested: Math.ceil((monthly * multiplier) / 100000) * 100000, multiplier };
}

/* ---------- Laporan: laba rugi & neraca ---------- */

export function profitLoss(from, to) {
  const income = listTransactions({ type: 'income', from, to });
  const expense = listTransactions({ type: 'expense', from, to });
  const totalIncome = total(income);
  const totalExpense = total(expense);
  return {
    income: sumByCategory(income),
    expense: sumByCategory(expense),
    totalIncome,
    totalExpense,
    net: totalIncome - totalExpense,
    savingRate: totalIncome ? Math.round(((totalIncome - totalExpense) / totalIncome) * 100) : 0,
  };
}

export function balanceSheet(asOf = today()) {
  const assets = listAccounts('asset', { includeArchived: true }).filter((a) => !a.archived || accountBalance(a, asOf) !== 0).map((a) => ({ ...a, balance: accountBalance(a, asOf) }));
  const liabilities = listAccounts('liability', { includeArchived: true }).filter((a) => !a.archived || accountBalance(a, asOf) !== 0).map((a) => ({ ...a, balance: accountBalance(a, asOf) }));
  const totalAssets = assets.reduce((s, a) => s + a.balance, 0);
  const totalLiabilities = liabilities.reduce((s, a) => s + a.balance, 0);
  return { assets, liabilities, totalAssets, totalLiabilities, equity: totalAssets - totalLiabilities };
}

/* ---------- Budget ---------- */

// Satu baris per (bulan, kategori) di koleksi 'fin.budgetRows' (tabel fin_budgets).
// Data lama ('fin.budgets' di pengaturan) dipindah otomatis sekali.
const budRows = collection('fin.budgetRows');
const BUD_MIGRATED = 'app.migrated.budgets';
const budId = (month, category) => `bud:${month}:${String(category).trim().toLowerCase()}`;

function budgetStore() {
  if (!budRows.all().length && !load(BUD_MIGRATED, false)) return load('fin.budgets', {});
  const all = {};
  budRows.all().forEach((r) => ((all[r.month] ||= {})[r.category] = r.amount));
  return all;
}

function ensureBudgetRows() {
  migrateOnce(BUD_MIGRATED, () => {
    if (budRows.all().length) return;
    Object.entries(load('fin.budgets', {})).forEach(([month, cats]) =>
      Object.entries(cats || {}).forEach(([category, amount]) => Number(amount) > 0 && budRows.add({ id: budId(month, category), month, category, amount: Number(amount) }))
    );
  });
}

const budRow = (month, category) => budRows.find((r) => r.month === month && r.category === category);

export const getBudget = (month) => budgetStore()[month] || {};

export function setBudget(month, category, amount) {
  ensureBudgetRows();
  const row = budRow(month, category);
  const n = Number(amount);
  if (n > 0) row ? row.amount !== n && budRows.update(row.id, { amount: n }) : budRows.add({ id: budId(month, category), month, category, amount: n });
  else if (row) budRows.remove(row.id);
}

export function copyBudget(fromMonth, toMonth) {
  ensureBudgetRows();
  const from = getBudget(fromMonth);
  budRows.filter((r) => r.month === toMonth && !(r.category in from)).forEach((r) => budRows.remove(r.id));
  Object.entries(from).forEach(([category, amount]) => setBudget(toMonth, category, amount));
}

/** Ganti seluruh budget (dipakai data contoh). map: { 'YYYY-MM': { kategori: jumlah } } */
export function replaceBudgets(map) {
  ensureBudgetRows();
  budRows.all().forEach((r) => budRows.remove(r.id));
  Object.entries(map).forEach(([month, cats]) => Object.entries(cats).forEach(([category, amount]) => setBudget(month, category, amount)));
}

/** Kategori diganti nama → budget ikut pindah (dijumlahkan bila nama baru sudah punya budget). */
function renameBudgetCategory(oldName, newName) {
  ensureBudgetRows();
  budRows.filter((r) => r.category === oldName).forEach((r) => {
    const target = budRow(r.month, newName);
    budRows.remove(r.id);
    setBudget(r.month, newName, (target?.amount || 0) + r.amount);
  });
}

function removeBudgetCategory(name) {
  ensureBudgetRows();
  budRows.filter((r) => r.category === name).forEach((r) => budRows.remove(r.id));
}

/** Budget vs realisasi untuk bulan periode "YYYY-MM" (mis. Desember = 25 Nov – 24 Des). */
export function budgetVsActual(month) {
  const plan = getBudget(month);
  // pengeluaran + pokok cicilan (transfer ke akun hutang yang ditandai cicilan) → total cicilan masuk budget
  const { from, to } = monthPeriod(month);
  const principal = transactions.filter((t) => t.type === 'transfer' && t.source === 'cicilan' && t.date >= from && t.date <= to);
  const actual = sumByCategory([...listTransactions({ type: 'expense', from, to }), ...principal]);
  const actualMap = Object.fromEntries(actual.map((a) => [a.category, a.total]));
  const cats = [...new Set([...Object.keys(plan), ...Object.keys(actualMap)])];
  const rows = cats
    .map((category) => {
      const budget = plan[category] || 0;
      const spent = actualMap[category] || 0;
      return { category, budget, spent, remaining: budget - spent, pct: budget ? Math.round((spent / budget) * 100) : spent ? 999 : 0 };
    })
    .sort((a, b) => b.pct - a.pct);
  const totalBudget = rows.reduce((s, r) => s + r.budget, 0);
  const totalSpent = rows.reduce((s, r) => s + r.spent, 0);
  return { rows, totalBudget, totalSpent, remaining: totalBudget - totalSpent };
}

/** month 'YYYY-MM' atau rentang { from, to } (mis. periode tgl 25 s/d 24) */
export function summary(month) {
  const { from, to } = typeof month === 'object' ? month : monthPeriod(month);
  const pl = profitLoss(from, to);
  const bs = balanceSheet();
  const cash = bs.assets.filter((a) => LIQUID_GROUPS.includes(a.group)).reduce((s, a) => s + a.balance, 0);
  return { income: pl.totalIncome, expense: pl.totalExpense, net: pl.net, netWorth: bs.equity, cash };
}

/* ---------- Bunga tabungan / deposito + pajak ---------- */
// Dicatat sebagai 2 transaksi: pemasukan bunga KOTOR (source 'bunga') dan
// pengeluaran pajak (source 'bunga-pajak', refId → bunganya). Saldo rekening
// bertambah sebesar bunga bersih; laporan tetap memisahkan bunga & pajak.

export const INTEREST_KINDS = {
  tabungan: { label: 'Bunga Tabungan', emoji: '🏦' },
  deposito: { label: 'Bunga Deposito', emoji: '📜' },
};
export const INTEREST_TAX_CATEGORY = { name: 'Pajak Bunga', emoji: '🧾' };
const TAX_KEY = 'fin.interestTax';

/** Persentase pajak bunga bawaan (PPh final bunga di Indonesia: 20%). */
export const getInterestTaxRate = () => {
  const v = Number(load(TAX_KEY, 20));
  return Number.isFinite(v) ? v : 20;
};

export function setInterestTaxRate(rate) {
  const r = Number(String(rate).replace(',', '.'));
  if (!(r >= 0 && r < 100)) throw new Error('Persentase pajak 0–99');
  save(TAX_KEY, Math.round(r * 100) / 100);
}

/** Hitung bunga kotor, pajak, bersih. basis 'gross' = yang diisi bunga kotor; 'net' = bunga bersih (yang masuk rekening). */
export function calcInterest(amount, rate, basis = 'gross') {
  const n = Number(amount) || 0;
  const r = Math.max(0, Number(rate) || 0);
  if (basis === 'net') {
    if (r >= 100) return { gross: 0, tax: 0, net: n };
    const gross = Math.round(n / (1 - r / 100));
    return { gross, tax: gross - n, net: n };
  }
  const tax = Math.round((n * r) / 100);
  return { gross: n, tax, net: n - tax };
}

function ensureCategory(type, { name, emoji }) {
  if (!findCat(getCategories(type, { includeHidden: true }), name)) addCategory(type, { name, emoji });
}

const POSTING_SOURCES = ['bunga', 'bunga-pajak', 'bunga-admin'];
export const isBankPosting = (t) => POSTING_SOURCES.includes(t?.source);

/**
 * Catat bunga (kena pajak) dan/atau biaya admin bank (tanpa pajak) sekaligus.
 *  - bunga  : pemasukan bunga kotor (source 'bunga') + pengeluaran "Pajak Bunga" (refId → bunga)
 *  - admin  : pengeluaran "Biaya Admin" (source 'bunga-admin', refId → bunga bila ada)
 */
export function addInterest({ kind = 'tabungan', accountId, amount = 0, basis = 'gross', rate = getInterestTaxRate(), adminFee = 0, date, note = '' }) {
  const k = INTEREST_KINDS[kind] || INTEREST_KINDS.tabungan;
  if (!accountId || !accounts.get(accountId)) throw new Error('Pilih rekening');
  const r = Number(rate);
  if (!(r >= 0 && r < 100)) throw new Error('Persentase pajak 0–99');
  const admin = Math.max(0, Math.round(Number(adminFee) || 0));
  let c;
  if (basis === 'balance') {
    // saldo baru diisi → bunga bersih = saldo baru − saldo tercatat + biaya admin
    const { current, net } = interestFromBalance(accountId, amount, { adminFee: admin, date: date || today() });
    if (!(Number(amount) > 0)) throw new Error('Isi saldo baru');
    if (net <= 0) throw new Error(`Saldo baru harus lebih besar dari saldo tercatat (${rupiah(current)})`);
    c = calcInterest(net, r, 'net');
  } else c = Number(amount) > 0 ? calcInterest(amount, r, basis) : { gross: 0, tax: 0, net: 0 };
  if (!(c.gross > 0) && !admin) throw new Error('Isi jumlah bunga atau biaya admin');
  const extra = (note || '').trim();
  let income = null;
  if (c.gross > 0) {
    ensureCategory('income', { name: k.label, emoji: k.emoji });
    income = addTransaction({ type: 'income', amount: c.gross, category: k.label, accountId, date, note: extra || k.label, source: 'bunga' });
    if (c.tax > 0) {
      ensureCategory('expense', INTEREST_TAX_CATEGORY);
      transactions.add({
        type: 'expense', amount: c.tax, category: INTEREST_TAX_CATEGORY.name, accountId, toAccountId: '', date: income.date,
        note: `Pajak ${r}% ${k.label}${extra ? ` · ${extra}` : ''}`, source: 'bunga-pajak', refId: income.id,
      });
    }
  }
  let adminTx = null;
  if (admin) {
    ensureCategory('expense', { name: 'Biaya Admin', emoji: '🏧' });
    adminTx = transactions.add({
      type: 'expense', amount: admin, category: 'Biaya Admin', accountId, toAccountId: '', date: income?.date || date || today(),
      note: `Biaya admin bank${extra ? ` · ${extra}` : ''}`, source: 'bunga-admin', refId: income?.id || '',
    });
  }
  if (income && kind === 'deposito') rollDeposit(accountId, income.date);
  return { income, adminTx, ...c, admin, change: c.net - admin };
}

/**
 * Riwayat bunga & biaya admin (terbaru dulu).
 * { tx (transaksi utama), kind ('tabungan'|'deposito'|'admin'), gross, tax, net, admin, rate, change }
 */
export function listInterest({ from = '0000-01-01', to = '9999-12-31' } = {}) {
  const inRange = (t) => t.date >= from && t.date <= to;
  const withInterest = transactions
    .filter((t) => t.source === 'bunga' && inRange(t))
    .map((t) => {
      const kids = transactions.filter((x) => x.refId === t.id);
      const tax = kids.filter((x) => x.source === 'bunga-pajak').reduce((s, x) => s + x.amount, 0);
      const admin = kids.filter((x) => x.source === 'bunga-admin').reduce((s, x) => s + x.amount, 0);
      const kind = Object.keys(INTEREST_KINDS).find((k) => INTEREST_KINDS[k].label === t.category) || 'tabungan';
      return { tx: t, kind, gross: t.amount, tax, net: t.amount - tax, admin, rate: t.amount ? Math.round((tax / t.amount) * 10000) / 100 : 0, change: t.amount - tax - admin };
    });
  const adminOnly = transactions
    .filter((t) => t.source === 'bunga-admin' && !t.refId && inRange(t))
    .map((t) => ({ tx: t, kind: 'admin', gross: 0, tax: 0, net: 0, admin: t.amount, rate: 0, change: -t.amount }));
  return [...withInterest, ...adminOnly].sort((a, b) => b.tx.date.localeCompare(a.tx.date) || String(b.tx.createdAt).localeCompare(String(a.tx.createdAt)));
}

/** Hapus catatan (bunga beserta pajak & biaya adminnya, atau biaya admin saja). */
export function deleteInterest(id) {
  transactions.filter((t) => t.refId === id && isBankPosting(t)).forEach((t) => transactions.remove(t.id));
  transactions.remove(id);
}

/* ---------- Deposito: jatuh tempo & pengingat input bunga ---------- */

/** Perpanjangan otomatis (ARO). 0 = tidak diperpanjang. */
export const TENORS = [
  [0, 'Tidak diperpanjang'],
  [1, 'ARO tiap 1 bulan'],
  [3, 'ARO tiap 3 bulan'],
  [6, 'ARO tiap 6 bulan'],
  [12, 'ARO tiap 12 bulan'],
];
const REMIND_DAYS = 3; // pengingat mulai 3 hari sebelum jatuh tempo

const shiftDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return toISODate(new Date(y, m - 1, d + n));
};
const shiftMonths = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(y, m - 1 + n + 1, 0).getDate();
  return toISODate(new Date(y, m - 1 + n, Math.min(d, last)));
};

/** Bunga deposito yang sudah dicatat untuk jatuh tempo ini (≥ 3 hari sebelum jatuh tempo). */
const interestRecordedFor = (acc) =>
  Boolean(transactions.find((t) => t.source === 'bunga' && t.accountId === acc.id && t.date >= shiftDays(acc.maturityDate, -REMIND_DAYS)));

/** Deposito yang jatuh tempo ≤ `days` hari lagi / sudah lewat dan bunganya belum diinput. */
export function depositsDue(days = REMIND_DAYS) {
  const limit = shiftDays(today(), days);
  return listAccounts('asset')
    .filter((a) => a.maturityDate && a.maturityDate <= limit && !interestRecordedFor(a))
    .map((a) => {
      const [y, m, d] = a.maturityDate.split('-').map(Number);
      const [ty, tm, td] = today().split('-').map(Number);
      return { account: a, maturityDate: a.maturityDate, days: Math.round((new Date(y, m - 1, d) - new Date(ty, tm - 1, td)) / 86400000) };
    })
    .sort((a, b) => a.maturityDate.localeCompare(b.maturityDate));
}

/** Setelah bunga deposito dicatat: ARO → jatuh tempo maju ke periode berikutnya. */
function rollDeposit(accountId, interestDate) {
  const acc = accounts.get(accountId);
  if (!acc?.maturityDate || !(acc.tenorMonths > 0)) return;
  const limit = shiftDays(interestDate, REMIND_DAYS);
  if (acc.maturityDate > limit) return; // bunga dicatat jauh sebelum jatuh tempo → bukan periode ini
  let next = acc.maturityDate;
  while (next <= limit) next = shiftMonths(next, acc.tenorMonths);
  accounts.update(accountId, { maturityDate: next });
}

/** Mode "saldo baru": selisih saldo baru − saldo tercatat (+ biaya admin) = bunga bersih. */
export function interestFromBalance(accountId, newBalance, { adminFee = 0, date = today() } = {}) {
  const acc = accounts.get(accountId);
  const current = acc ? accountBalance(acc, date) : 0;
  const net = Math.round((Number(newBalance) || 0) - current + (Number(adminFee) || 0));
  return { current, net };
}

/* ---------- Periode laporan (tanggal mulai, mis. tanggal gajian) ---------- */
const PERIOD_KEY = 'fin.periodStartDay';
/** Tanggal mulai periode untuk mutasi rekening: 25 → tgl 25 s/d tgl 24. 1 = bulan kalender. */
export const getPeriodStartDay = () => {
  const v = Math.round(Number(load(PERIOD_KEY, 25)));
  return v >= 1 && v <= 28 ? v : 25;
};
/**
 * Periode keuangan diberi nama bulan tempat periode itu BERAKHIR:
 * mulai tgl 25 → "Desember 2026" = 25 Nov 2026 s/d 24 Des 2026.
 * Budget, Trends & dashboard memakai aturan ini. Mulai tgl 1 = bulan kalender.
 */
export function monthPeriod(month) {
  const sd = getPeriodStartDay();
  const [y, m] = month.split('-').map(Number);
  if (sd === 1) return { from: `${month}-01`, to: toISODate(new Date(y, m, 0)) };
  return { from: toISODate(new Date(y, m - 2, sd)), to: toISODate(new Date(y, m - 1, sd - 1)) };
}
/** Bulan periode ('YYYY-MM') yang memuat tanggal ini. */
export function periodMonthOf(date = today()) {
  const sd = getPeriodStartDay();
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  const dt = sd > 1 && d >= sd ? new Date(y, m, 1) : new Date(y, m - 1, 1);
  return toISODate(dt).slice(0, 7);
}
/** Label rentang singkat: "25 Nov – 24 Des 2026". */
export function periodLabel({ from, to }) {
  const a = dateLabel(from);
  const b = dateLabel(to);
  return from.slice(0, 4) === to.slice(0, 4) ? `${a.replace(/ \d{4}$/, '')} – ${b}` : `${a} – ${b}`;
}
/** Periode berjalan sesuai pengaturan + nama bulannya, untuk dashboard. */
export function currentPeriod() {
  const month = periodMonthOf();
  const r = monthPeriod(month);
  return { ...r, month, label: periodLabel(r) };
}
export function setPeriodStartDay(day) {
  const d = Math.round(Number(day));
  if (!(d >= 1 && d <= 28)) throw new Error('Tanggal mulai periode 1–28');
  save(PERIOD_KEY, d);
}

/* ---------- Bayar cicilan (KPR, kendaraan, paylater, …) ---------- */
// Total cicilan = POKOK + BUNGA.
//  - pokok : transfer rekening → akun hutang (source 'cicilan'), mengurangi saldo & hutang.
//            Bukan beban (kekayaan bersih tetap), tapi IKUT budget di kategorinya.
//  - bunga : pengeluaran (source 'cicilan-bunga', refId → transfer pokok) = beban di P&L & budget.
export const INSTALLMENT_CATEGORY = { name: 'Cicilan & Hutang', emoji: '🏦' };

export function payInstallment({ fromId, loanId, total, interest = 0, fee = 0, date, note = '', category = INSTALLMENT_CATEGORY.name }) {
  const loan = accounts.get(loanId);
  const from = accounts.get(fromId);
  if (!from) throw new Error('Pilih rekening pembayar');
  if (!loan || loan.type !== 'liability') throw new Error('Pilih akun hutang / cicilan');
  const sum = Math.round(Number(total) || 0);
  const bunga = Math.round(Number(interest) || 0);
  if (sum <= 0) throw new Error('Isi total cicilan');
  if (bunga < 0 || bunga > sum) throw new Error('Bagian bunga tidak boleh lebih dari total cicilan');
  const pokok = sum - bunga;
  const day = date || today();
  const cat = category || INSTALLMENT_CATEGORY.name;
  if (!findCat(getCategories('expense', { includeHidden: true }), cat)) addCategory('expense', { name: cat, emoji: INSTALLMENT_CATEGORY.emoji });
  const text = (note || '').trim() || `Cicilan ${loan.name}`;

  let transfer = null;
  if (pokok > 0) {
    transfer = addTransfer({ fromId, toId: loanId, amount: pokok, fee, date: day, note: text });
    transfer = transactions.update(transfer.id, { source: 'cicilan', category: cat });
  }
  let interestTx = null;
  if (bunga > 0) {
    interestTx = transactions.add({
      type: 'expense', amount: bunga, category: cat, accountId: fromId, toAccountId: '', date: day,
      note: `Bunga ${text}`, source: 'cicilan-bunga', refId: transfer?.id || '',
    });
  }
  return { transfer, interestTx, principal: pokok, interest: bunga, total: sum, main: transfer || interestTx };
}

/** Bunga cicilan terakhir untuk akun hutang ini (untuk isian awal). */
export function lastInstallmentInterest(loanId) {
  const last = transactions
    .filter((t) => t.type === 'transfer' && t.source === 'cicilan' && t.toAccountId === loanId)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!last) return 0;
  return transactions.filter((x) => x.refId === last.id && x.source === 'cicilan-bunga').reduce((s, x) => s + x.amount, 0);
}

/** Hapus catatan cicilan (pokok + bunga + biaya admin). */
export function deleteInstallment(mainId) {
  const t = transactions.get(mainId);
  if (!t) return;
  if (t.type === 'transfer') deleteTransfer(mainId);
  else transactions.remove(mainId);
}
