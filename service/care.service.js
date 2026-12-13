/**
 * Care Service — ritual skincare & body care pagi / malam.
 * Langkah rutinitas (bisa hanya di hari tertentu) + centang per tanggal.
 * Data PRIBADI per akun (lihat database/021_ritual_skincare.sql).
 */
import { collection } from './storage.service.js';
import { today } from './format.service.js';

const steps = collection('hlt.careSteps');
const logs = collection('hlt.careLog');

export const SLOTS = [
  { key: 'pagi', label: 'Ritual pagi', icon: '🌅', short: 'Pagi' },
  { key: 'malam', label: 'Ritual malam', icon: '🌙', short: 'Malam' },
];
export const KINDS = [
  { key: 'skin', label: 'Skincare', icon: '🧴' },
  { key: 'body', label: 'Body care', icon: '🛁' },
  { key: 'supp', label: 'Vitamin', icon: '💊' },
];
export const DAY_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

/** Template awal — bisa diubah / dihapus / ditambah sendiri. days kosong = tiap hari. */
export const TEMPLATE = [
  { slot: 'pagi', kind: 'skin', name: 'Cuci muka (facial wash)' },
  { slot: 'pagi', kind: 'skin', name: 'Toner' },
  { slot: 'pagi', kind: 'skin', name: 'Serum (mis. vitamin C)' },
  { slot: 'pagi', kind: 'skin', name: 'Moisturizer' },
  { slot: 'pagi', kind: 'skin', name: 'Sunscreen SPF 30+' },
  { slot: 'pagi', kind: 'body', name: 'Mandi + body wash' },
  { slot: 'pagi', kind: 'body', name: 'Body lotion / body serum' },
  { slot: 'pagi', kind: 'body', name: 'Deodorant' },
  { slot: 'malam', kind: 'skin', name: 'Double cleansing (micellar / cleansing balm)' },
  { slot: 'malam', kind: 'skin', name: 'Cuci muka (facial wash)' },
  { slot: 'malam', kind: 'skin', name: 'Toner' },
  { slot: 'malam', kind: 'skin', name: 'Eksfoliasi AHA/BHA', days: [1, 4] },
  { slot: 'malam', kind: 'skin', name: 'Masker wajah', days: [3, 6] },
  { slot: 'malam', kind: 'skin', name: 'Serum malam (mis. niacinamide)' },
  { slot: 'malam', kind: 'skin', name: 'Night cream / moisturizer' },
  { slot: 'malam', kind: 'skin', name: 'Lip balm' },
  { slot: 'malam', kind: 'body', name: 'Body scrub', days: [3, 6] },
  { slot: 'malam', kind: 'body', name: 'Body lotion' },
  { slot: 'malam', kind: 'body', name: 'Hand cream & foot cream' },
];

const weekday = (date) => new Date(date + 'T00:00:00').getDay();
const cleanDays = (days) => [...new Set((days || []).map(Number).filter((d) => d >= 0 && d <= 6))].sort();
const cleanNights = (n, len) => [...new Set((n || []).map(Number).filter((x) => Number.isInteger(x) && x >= 1 && x <= len))].sort((a, b) => a - b);
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
export const MAX_CYCLE = 31;

/** Malam ke-berapa dalam rotasi (1..cycleLen) di tanggal itu; 0 kalau langkah tidak pakai rotasi. */
export function cycleNight(step, date) {
  const len = Number(step?.cycleLen) || 0;
  if (!len || !isDate(step.cycleStart)) return 0;
  return (((dayDiff(step.cycleStart, date) % len) + len) % len) + 1;
}

/** Apakah langkah berlaku di tanggal itu (periode, rotasi, atau hari dalam seminggu). */
export function appliesOn(step, date) {
  if (isDate(step.startOn) && date < step.startOn) return false;
  if (isDate(step.endOn) && date > step.endOn) return false;
  const n = cycleNight(step, date);
  if (n) return (step.cycleNights || []).map(Number).includes(n);
  return !(step.days || []).length || step.days.map(Number).includes(weekday(date));
}

/* ---------- Langkah rutinitas ---------- */

/** Semua langkah aktif, urut slot → jenis → sort. */
export function listSteps({ slot, kind } = {}) {
  const so = { pagi: 0, malam: 1 };
  const ko = { skin: 0, body: 1, supp: 2 };
  return steps
    .filter((s) => !s.archived && (!slot || s.slot === slot) && (!kind || s.kind === kind))
    .sort((a, b) => so[a.slot] - so[b.slot] || ko[a.kind] - ko[b.kind] || (a.sort || 0) - (b.sort || 0) || String(a.createdAt).localeCompare(String(b.createdAt)));
}
export const hasSetup = () => listSteps().length > 0;
export const getStep = (id) => steps.get(id);

/** Langkah yang berlaku di tanggal & slot tertentu. */
export function stepsFor(date, slot) {
  return listSteps({ slot }).filter((s) => appliesOn(s, date));
}

export function saveStep(data) {
  const name = String(data.name || '').trim().slice(0, 60);
  if (!name) throw new Error('Nama langkah belum diisi');
  if (!SLOTS.some((s) => s.key === data.slot)) throw new Error('Pilih pagi / malam');
  if (!KINDS.some((k) => k.key === data.kind)) throw new Error('Pilih skincare / body care / vitamin');
  const len = Math.round(Number(data.cycleLen) || 0);
  if (len && (len < 2 || len > MAX_CYCLE)) throw new Error(`Rotasi 2–${MAX_CYCLE} malam`);
  const nights = len ? cleanNights(data.cycleNights, len) : [];
  if (len && !nights.length) throw new Error('Pilih malam ke-berapa saja di rotasi');
  if (len && !isDate(data.cycleStart)) throw new Error('Isi tanggal malam ke-1 rotasi');
  const startOn = isDate(data.startOn) ? data.startOn : '';
  const endOn = isDate(data.endOn) ? data.endOn : '';
  if (startOn && endOn && endOn < startOn) throw new Error('Tanggal "sampai" sebelum tanggal mulai');
  const row = {
    slot: data.slot, kind: data.kind, name,
    product: String(data.product || '').trim().slice(0, 60),
    note: String(data.note || '').trim().slice(0, 200),
    days: len ? [] : cleanDays(data.days),
    cycleLen: len, cycleStart: len ? data.cycleStart : '', cycleNights: nights,
    startOn, endOn,
  };
  const cur = data.id ? steps.get(data.id) : null;
  if (cur) {
    // pindah slot / jenis → taruh di paling bawah kelompok barunya
    if (cur.slot !== row.slot || cur.kind !== row.kind) row.sort = nextSort(row.slot, row.kind);
    return steps.update(cur.id, row);
  }
  return steps.add({ ...row, sort: nextSort(row.slot, row.kind), archived: false });
}
const nextSort = (slot, kind) => Math.max(0, ...listSteps({ slot, kind }).map((s) => s.sort || 0)) + 1;

export const deleteStep = (id) => steps.remove(id);

/** Geser urutan langkah di kelompoknya (dir −1 naik, +1 turun). */
export function moveStep(id, dir) {
  const s = steps.get(id);
  if (!s) return;
  const list = listSteps({ slot: s.slot, kind: s.kind });
  const i = list.findIndex((x) => x.id === id);
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  list.forEach((x, k) => x.sort !== k + 1 && steps.update(x.id, { sort: k + 1 }));
}

/** Pasang template (hanya yang namanya belum ada di slot+jenis yang sama). */
export function installTemplate() {
  let n = 0;
  TEMPLATE.forEach((t) => {
    if (listSteps({ slot: t.slot, kind: t.kind }).some((s) => s.name.toLowerCase() === t.name.toLowerCase())) return;
    saveStep(t);
    n++;
  });
  return n;
}

export function daysText(days) {
  const d = cleanDays(days);
  if (!d.length || d.length === 7) return 'Tiap hari';
  return [1, 2, 3, 4, 5, 6, 0].filter((x) => d.includes(x)).map((x) => DAY_SHORT[x]).join(', ');
}

const shortDate = (d) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

/** Teks jadwal lengkap satu langkah: hari / rotasi + periode. */
export function scheduleText(step) {
  const len = Number(step.cycleLen) || 0;
  const base = len ? `🔁 Rotasi ${len} malam: ${(step.cycleNights || []).join(', ')}` : daysText(step.days);
  const per = [isDate(step.startOn) ? `mulai ${shortDate(step.startOn)}` : '', isDate(step.endOn) ? `s/d ${shortDate(step.endOn)}` : ''].filter(Boolean).join(' ');
  return per ? `${base} · ${per}` : base;
}

/** Info rotasi di tanggal itu untuk slot (dari langkah rotasi pertama), mis. { night: 3, len: 16 }. */
export function cycleInfo(date, slot) {
  const s = listSteps({ slot }).find((x) => Number(x.cycleLen) && isDate(x.cycleStart));
  return s ? { night: cycleNight(s, date), len: Number(s.cycleLen) } : null;
}

/* ---------- Centang per hari ---------- */

export const getLog = (date) => logs.find((l) => l.date === date) || null;
const doneSet = (date) => new Set(getLog(date)?.done || []);
export const isDone = (date, stepId) => doneSet(date).has(stepId);

function writeDone(date, set) {
  const cur = getLog(date);
  const done = [...set];
  if (!done.length) {
    if (cur) logs.remove(cur.id);
    return;
  }
  if (cur) logs.update(cur.id, { done });
  else logs.add({ date, done });
}

/** Centang / batal satu langkah. Kembalikan status baru. */
export function toggleStep(date, stepId) {
  if (date > today()) throw new Error('Belum bisa dicentang — tanggalnya belum lewat');
  const set = doneSet(date);
  const on = !set.has(stepId);
  if (on) set.add(stepId);
  else set.delete(stepId);
  writeDone(date, set);
  return on;
}

/** Tandai semua langkah slot itu selesai (on) atau kosongkan. */
export function setSlot(date, slot, on) {
  if (date > today()) throw new Error('Belum bisa dicentang — tanggalnya belum lewat');
  const set = doneSet(date);
  stepsFor(date, slot).forEach((s) => (on ? set.add(s.id) : set.delete(s.id)));
  writeDone(date, set);
}

/** { done, total } untuk satu slot. */
export function progress(date, slot) {
  const list = stepsFor(date, slot);
  const set = doneSet(date);
  return { done: list.filter((s) => set.has(s.id)).length, total: list.length };
}

/** Ringkasan hari: { pagi: {done,total}, malam: {done,total}, all: bool } */
export function dayProgress(date) {
  const pagi = progress(date, 'pagi');
  const malam = progress(date, 'malam');
  return { pagi, malam, all: pagi.total + malam.total > 0 && pagi.done === pagi.total && malam.done === malam.total };
}

/** Slot yang relevan sekarang: pagi sebelum jam 15, malam sesudahnya. */
export const currentSlot = (d = new Date()) => (d.getHours() < 15 ? 'pagi' : 'malam');

/** Berapa hari berturut-turut (sampai kemarin / hari ini) semua ritual selesai. */
export function streak(upTo = today()) {
  let n = 0;
  let d = new Date(upTo + 'T00:00:00');
  const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  // hari ini boleh belum selesai
  if (!dayProgress(iso(d)).all) d.setDate(d.getDate() - 1);
  for (let i = 0; i < 366; i++) {
    if (!dayProgress(iso(d)).all) break;
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
