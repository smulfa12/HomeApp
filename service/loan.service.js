/**
 * Loan Service — simulasi & jadwal angsuran pinjaman (KPR, kendaraan, …).
 *
 * Anuitas (umum KPR): cicilan tetap selama suku bunga sama. Saat bunga
 * berubah (floating), cicilan dihitung ulang dari SISA pokok & SISA tenor —
 * cara yang dipakai bank. Flat: pokok dibagi rata, bunga dari pokok awal.
 */
import { collection } from './storage.service.js';
import { thisMonth, addMonths } from './format.service.js';
import * as fin from './finance.service.js';

const loans = collection('fin.loans');

export const METHODS = [
  ['annuity', 'Anuitas (umum KPR)'],
  ['flat', 'Flat'],
];

const monthsBetween = (a, b) => {
  const [y1, m1] = a.split('-').map(Number);
  const [y2, m2] = b.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
};

/* ---------- CRUD ---------- */

export const listLoans = () => loans.all().sort((a, b) => a.name.localeCompare(b.name));
export const getLoan = (id) => loans.get(id);
/** Pinjaman yang ditautkan ke akun hutang ini (untuk Bills & Transfer). */
export const loanForAccount = (accountId) => (accountId ? loans.find((l) => l.accountId === accountId) : null);

/** Rapikan daftar bunga: urut, bulan mulai 1..tenor, bulan pertama selalu ada. */
export function cleanRates(rates, tenor) {
  const list = (rates || [])
    .map((r) => ({ from: Math.round(Number(r.from)), rate: Math.round(Number(String(r.rate).replace(',', '.')) * 1000) / 1000 }))
    .filter((r) => r.from >= 1 && r.from <= tenor && r.rate >= 0 && r.rate < 100)
    .sort((a, b) => a.from - b.from);
  const unique = list.filter((r, i) => i === 0 || r.from !== list[i - 1].from);
  if (unique.length && unique[0].from !== 1) unique[0].from = 1; // bunga pertama berlaku sejak bulan 1
  return unique;
}

export function saveLoan(data) {
  const name = (data.name || '').trim();
  if (!name) throw new Error('Nama pinjaman wajib diisi');
  const principal = Math.round(Number(data.principal) || 0);
  if (principal <= 0) throw new Error('Isi pokok pinjaman');
  const tenor = Math.round(Number(data.tenorMonths) || 0);
  if (!(tenor >= 1 && tenor <= 600)) throw new Error('Jangka waktu 1–600 bulan');
  if (!/^\d{4}-\d{2}$/.test(data.startMonth || '')) throw new Error('Isi bulan mulai cicilan');
  const rates = cleanRates(data.rates, tenor);
  if (!rates.length) throw new Error('Isi suku bunga');
  const clean = {
    name,
    accountId: data.accountId || '',
    principal,
    tenorMonths: tenor,
    startMonth: data.startMonth,
    method: data.method === 'flat' ? 'flat' : 'annuity',
    rates,
    note: (data.note || '').trim(),
  };
  if (clean.accountId) {
    const other = loans.find((l) => l.accountId === clean.accountId && l.id !== data.id);
    if (other) throw new Error(`Akun ini sudah ditautkan ke simulasi "${other.name}"`);
  }
  return data.id ? loans.update(data.id, clean) : loans.add(clean);
}

export const deleteLoan = (id) => loans.remove(id);

/* ---------- Perhitungan ---------- */

/** Bunga per tahun (%) yang berlaku di bulan ke-k. */
export function rateAt(loan, k) {
  let rate = loan.rates?.[0]?.rate ?? 0;
  (loan.rates || []).forEach((r) => k >= r.from && (rate = r.rate));
  return rate;
}

/** Cicilan anuitas untuk sisa pokok B, bunga tahunan `annual` %, sisa n bulan. */
export function annuityPayment(B, annual, n) {
  const r = annual / 12 / 100;
  if (n <= 0) return 0;
  if (r === 0) return B / n;
  return (B * r) / (1 - Math.pow(1 + r, -n));
}

/**
 * Jadwal angsuran lengkap.
 * [{ no, month: 'YYYY-MM', rate, payment, principal, interest, balance }]
 * Semua angka dibulatkan ke rupiah; bulan terakhir melunasi sisa pokok.
 */
export function schedule(loan) {
  const n = loan.tenorMonths;
  const rows = [];
  let balance = loan.principal;
  let payment = 0;
  let lastRate = null;
  for (let k = 1; k <= n; k++) {
    const rate = rateAt(loan, k);
    let interest;
    let principal;
    if (loan.method === 'flat') {
      interest = Math.round((loan.principal * rate) / 12 / 100);
      principal = k === n ? balance : Math.round(loan.principal / n);
    } else {
      // hitung ulang cicilan di awal & setiap kali bunga berubah
      if (rate !== lastRate) payment = annuityPayment(balance, rate, n - k + 1);
      interest = Math.round((balance * rate) / 12 / 100);
      principal = k === n ? balance : Math.min(balance, Math.round(payment) - interest);
    }
    lastRate = rate;
    balance = Math.max(0, balance - principal);
    rows.push({ no: k, month: addMonths(loan.startMonth, k - 1), rate, payment: principal + interest, principal, interest, balance });
  }
  return rows;
}

/** Bulan ke-berapa untuk "YYYY-MM" (1 = angsuran pertama). */
export const monthIndex = (loan, month = thisMonth()) => monthsBetween(loan.startMonth, month) + 1;

/** Baris jadwal untuk bulan "YYYY-MM" (null bila di luar masa cicilan). */
export function rowFor(loan, month = thisMonth()) {
  const k = monthIndex(loan, month);
  if (k < 1 || k > loan.tenorMonths) return null;
  return schedule(loan)[k - 1];
}

/** Bulan-bulan yang sudah dibayar (cicilan tercatat ke akun hutangnya). */
export function paidMonths(loan) {
  if (!loan.accountId) return new Set();
  return new Set(
    fin.listTransfers().filter((t) => t.source === 'cicilan' && t.toAccountId === loan.accountId).map((t) => t.date.slice(0, 7))
  );
}

/** Ringkasan posisi pinjaman saat ini. */
export function summary(loan, month = thisMonth()) {
  const rows = schedule(loan);
  const k = monthIndex(loan, month);
  const current = k >= 1 && k <= rows.length ? rows[k - 1] : null;
  const done = rows.filter((r) => r.no < Math.max(1, k)); // bulan-bulan sebelum bulan ini
  const paid = paidMonths(loan);
  const account = loan.accountId ? fin.getAccount(loan.accountId) : null;
  return {
    rows,
    k,
    status: k < 1 ? 'belum' : k > rows.length ? 'lunas' : 'berjalan',
    current,
    scheduledBalance: k < 1 ? loan.principal : k > rows.length ? 0 : current.balance + current.principal, // sisa pokok di awal bulan ini
    recordedBalance: account ? fin.accountBalance(account) : null,
    paidCount: rows.filter((r) => paid.has(r.month)).length,
    paid,
    principalPaidSchedule: done.reduce((s, r) => s + r.principal, 0),
    totalInterest: rows.reduce((s, r) => s + r.interest, 0),
    totalPayment: rows.reduce((s, r) => s + r.payment, 0),
    endMonth: rows[rows.length - 1]?.month,
    account,
  };
}

/** Teks periode bunga: "Bln 1–36: 7,5% · Bln 37–240: 11%". */
export function rateText(loan) {
  const r = loan.rates || [];
  return r
    .map((x, i) => `Bln ${x.from}–${i + 1 < r.length ? r[i + 1].from - 1 : loan.tenorMonths}: ${String(x.rate).replace('.', ',')}%`)
    .join(' · ');
}
