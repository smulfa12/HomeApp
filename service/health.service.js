/**
 * Health Service — siklus menstruasi, prediksi, masa subur & jurnal kesehatan.
 * Data PRIBADI per akun (lihat database/017_kalender_kesehatan.sql).
 *
 * Prediksi: rata-rata panjang siklus & lama haid dari riwayat (maks. 6 siklus
 * terakhir). Bila riwayat belum ada / kurang, pakai pengaturan awal (siklus 28
 * hari, haid 5 hari). Ovulasi ≈ 14 hari sebelum haid berikutnya; masa subur
 * ≈ 5 hari sebelum s/d 1 hari setelah ovulasi. Hanya perkiraan — bukan alat
 * medis atau kontrasepsi.
 */
import { collection, uid } from './storage.service.js';
import { today, toISODate } from './format.service.js';

const periods = collection('hlt.periods');
const journal = collection('hlt.journal');
const profiles = collection('hlt.profile');

const MAX_HISTORY = 6;

/* ---------- Tanggal ---------- */
const parse = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (iso, n) => {
  const d = parse(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
};
export const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 86400000); // b − a

/* ---------- Pengaturan siklus ---------- */
export function getProfile() {
  const p = profiles.all().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
  return { cycleLength: Number(p?.cycleLength) || 28, periodLength: Number(p?.periodLength) || 5, id: p?.id || '' };
}
export function saveProfile({ cycleLength, periodLength }) {
  const c = Math.round(Number(cycleLength));
  const l = Math.round(Number(periodLength));
  if (!(c >= 15 && c <= 60)) throw new Error('Panjang siklus 15–60 hari');
  if (!(l >= 1 && l <= 14)) throw new Error('Lama haid 1–14 hari');
  const cur = getProfile();
  return cur.id ? profiles.update(cur.id, { cycleLength: c, periodLength: l }) : profiles.add({ id: uid(), cycleLength: c, periodLength: l });
}

/* ---------- Catatan haid ---------- */
export const listPeriods = () => periods.all().sort((a, b) => a.startDate.localeCompare(b.startDate));
export const getPeriod = (id) => periods.get(id);

/** Haid yang mencakup tanggal ini (yang belum diberi tanggal selesai dianggap = lama haid rata-rata). */
export function periodOn(date) {
  const len = stats().periodLength;
  return listPeriods().find((p) => date >= p.startDate && date <= (p.endDate || addDays(p.startDate, len - 1))) || null;
}

/** Haid yang sedang berlangsung: belum diakhiri & dimulai ≤ 14 hari lalu (yang lebih lama dianggap lupa diakhiri). */
export const ongoingPeriod = (date = today()) =>
  listPeriods().filter((p) => !p.endDate && p.startDate <= date && diffDays(p.startDate, date) < 14).pop() || null;

export function startPeriod(date = today(), note = '') {
  if (listPeriods().some((p) => p.startDate === date)) throw new Error('Haid di tanggal ini sudah dicatat');
  const near = periodOn(date);
  if (near) throw new Error(`Tanggal ini masih termasuk haid yang mulai ${near.startDate}`);
  return periods.add({ startDate: date, endDate: '', flow: '', note: note.trim() });
}

export function endPeriod(id, date = today()) {
  const p = periods.get(id);
  if (!p) throw new Error('Catatan haid tidak ditemukan');
  if (date < p.startDate) throw new Error('Tanggal selesai tidak boleh sebelum tanggal mulai');
  return periods.update(id, { endDate: date });
}

export function savePeriod({ id, startDate, endDate = '', flow = '', note = '' }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate || '')) throw new Error('Isi tanggal mulai');
  if (endDate && endDate < startDate) throw new Error('Tanggal selesai tidak boleh sebelum tanggal mulai');
  const clean = { startDate, endDate: endDate || '', flow: ['ringan', 'sedang', 'banyak'].includes(flow) ? flow : '', note: (note || '').trim() };
  return id ? periods.update(id, clean) : periods.add(clean);
}
export const deletePeriod = (id) => periods.remove(id);

/* ---------- Statistik & prediksi ---------- */

/**
 * Rata-rata dari riwayat (maks. 6 siklus terakhir), selain itu pengaturan awal.
 * { cycleLength, periodLength, fromHistory, cycles: [{start, length, periodDays}] }
 */
export function stats() {
  const prof = getProfile();
  const list = periods.all().sort((a, b) => a.startDate.localeCompare(b.startDate));
  const cycles = [];
  for (let i = 1; i < list.length; i++) {
    const length = diffDays(list[i - 1].startDate, list[i].startDate);
    if (length >= 15 && length <= 60) cycles.push({ start: list[i - 1].startDate, length, periodDays: list[i - 1].endDate ? diffDays(list[i - 1].startDate, list[i - 1].endDate) + 1 : null });
  }
  const recent = cycles.slice(-MAX_HISTORY);
  const lens = list.filter((p) => p.endDate).slice(-MAX_HISTORY).map((p) => diffDays(p.startDate, p.endDate) + 1).filter((n) => n >= 1 && n <= 14);
  const avg = (arr) => Math.round(arr.reduce((s, n) => s + n, 0) / arr.length);
  return {
    cycleLength: recent.length ? avg(recent.map((c) => c.length)) : prof.cycleLength,
    periodLength: lens.length ? avg(lens) : prof.periodLength,
    fromHistory: recent.length > 0,
    cycleCount: recent.length,
    cycles: cycles.reverse(), // terbaru dulu
    shortest: recent.length ? Math.min(...recent.map((c) => c.length)) : null,
    longest: recent.length ? Math.max(...recent.map((c) => c.length)) : null,
  };
}

/**
 * Prediksi haid berikutnya (sampai `count` siklus ke depan).
 * [{ start, end, ovulation, fertileStart, fertileEnd }]
 * Haid yang "terlambat" (perkiraan sudah lewat tapi belum dicatat) tetap jadi prediksi pertama.
 */
export function predictions(count = 6) {
  const last = listPeriods().pop();
  if (!last) return [];
  const { cycleLength, periodLength } = stats();
  const out = [];
  for (let k = 1; k <= count; k++) {
    const start = addDays(last.startDate, cycleLength * k);
    const ovulation = addDays(start, -14);
    out.push({ start, end: addDays(start, periodLength - 1), ovulation, fertileStart: addDays(ovulation, -5), fertileEnd: addDays(ovulation, 1) });
  }
  return out;
}

/** Status satu tanggal untuk kalender: period | predicted | ovulation | fertile | null */
export function dayStatus(date, preds = predictions()) {
  if (periodOn(date)) return 'period';
  for (const p of preds) {
    if (date >= p.start && date <= p.end) return 'predicted';
    if (date === p.ovulation) return 'ovulation';
    if (date >= p.fertileStart && date <= p.fertileEnd) return 'fertile';
  }
  return null;
}

/** Ringkasan siklus hari ini. */
export function cycleToday(date = today()) {
  const last = listPeriods().filter((p) => p.startDate <= date).pop();
  if (!last) return null;
  const s = stats();
  const next = predictions(3).find((p) => p.start > last.startDate);
  const cycleDay = diffDays(last.startDate, date) + 1;
  const daysToNext = next ? diffDays(date, next.start) : null;
  const fertile = predictions(3).find((p) => date <= p.fertileEnd);
  return {
    cycleDay,
    inPeriod: Boolean(periodOn(date)),
    next,
    daysToNext, // negatif = terlambat
    late: daysToNext !== null && daysToNext < 0,
    fertileNow: fertile ? date >= fertile.fertileStart && date <= fertile.fertileEnd : false,
    fertile,
    ...s,
  };
}

/* ---------- Jurnal kesehatan ---------- */

export const FEELINGS = [
  ['😊', 'Bahagia'], ['😌', 'Tenang'], ['🙏', 'Bersyukur'], ['🤩', 'Bersemangat'], ['💪', 'Produktif'],
  ['😴', 'Lelah'], ['😟', 'Cemas'], ['😢', 'Sedih'], ['🥺', 'Kesepian'], ['😣', 'Stres'], ['😤', 'Mudah tersinggung'], ['😶', 'Hampa'],
  ['🤕', 'Sakit kepala'], ['😖', 'Kram perut'], ['🎈', 'Kembung'], ['🤢', 'Mual'], ['💢', 'Nyeri badan'], ['🔴', 'Jerawat'], ['🍫', 'Ngidam'], ['🌙', 'Susah tidur'],
];

/** Skala 1–5 di jurnal. `good`: arah yang baik (tinggi / rendah) untuk pewarnaan. */
export const SCALES = [
  { key: 'mood', label: 'Suasana hati', icons: ['😞', '😕', '😐', '🙂', '😄'], ends: ['buruk', 'sangat baik'], good: 'high' },
  { key: 'energy', label: 'Energi emosional', icons: ['🪫', '😮‍💨', '😐', '🙂', '🔋'], ends: ['habis', 'penuh'], good: 'high' },
  { key: 'interest', label: 'Ketertarikan menikmati aktivitas', icons: ['🫥', '😑', '😐', '🙂', '🤩'], ends: ['tidak tertarik', 'sangat menikmati'], good: 'high' },
  { key: 'overthinking', label: 'Overthinking', icons: ['🧘', '🙂', '🤔', '😵‍💫', '🌀'], ends: ['tidak ada', 'sangat'], good: 'low' },
  { key: 'anger', label: 'Amarah', icons: ['😇', '🙂', '😠', '😡', '🤬'], ends: ['tidak ada', 'sangat'], good: 'low' },
];

/** Jurnal tanggal ini (yang terbaru bila ada lebih dari satu). */
export const getJournal = (date) =>
  journal.filter((j) => j.date === date).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0] || null;
export const listJournal = (from = '0000-01-01', to = '9999-12-31') => journal.filter((j) => j.date >= from && j.date <= to).sort((a, b) => b.date.localeCompare(a.date));

export function saveJournal(data) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date || '')) throw new Error('Tanggal tidak valid');
  const clean = { date: data.date, feelings: [...new Set((data.feelings || []).filter(Boolean))], description: (data.description || '').trim(), note: (data.note || '').trim() };
  SCALES.forEach(({ key }) => {
    const v = Math.round(Number(data[key]));
    clean[key] = v >= 1 && v <= 5 ? v : '';
  });
  const filled = SCALES.some(({ key }) => clean[key] !== '') || clean.feelings.length || clean.description || clean.note;
  if (!filled) throw new Error('Isi minimal satu hal di jurnal');
  const existing = data.id ? journal.get(data.id) : getJournal(data.date);
  return existing ? journal.update(existing.id, clean) : journal.add(clean);
}
export const deleteJournal = (id) => journal.remove(id);

/** Emoji suasana hati untuk kalender. */
export const moodIcon = (j) => (j && j.mood ? SCALES[0].icons[j.mood - 1] : j ? '📝' : '');
