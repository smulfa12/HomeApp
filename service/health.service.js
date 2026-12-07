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
  const existing = data.id ? journal.get(data.id) : getJournal(data.date);
  // jam bangun / tidur: tidak dikirim = pakai nilai lama
  ['wakeTime', 'sleepTime'].forEach((k) => {
    const v = data[k] === undefined ? existing?.[k] || '' : String(data[k] || '').trim();
    if (v && !HM.test(v)) throw new Error('Format jam HH:MM');
    clean[k] = v;
  });
  const filled = SCALES.some(({ key }) => clean[key] !== '') || clean.feelings.length || clean.description || clean.note || clean.wakeTime || clean.sleepTime;
  if (!filled) throw new Error('Isi minimal satu hal di jurnal');
  return existing ? journal.update(existing.id, clean) : journal.add(clean);
}
export const deleteJournal = (id) => journal.remove(id);

/* ---------- Realisasi bangun & tidur ---------- */
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (hm) => (HM.test(hm || '') ? Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)) : null);
// jam tidur 00:00–11:59 dianggap lewat tengah malam → dihitung sebagai 24:00+
const bedMin = (hm) => {
  const m = toMin(hm);
  return m == null ? null : m < 12 * 60 ? m + 24 * 60 : m;
};
const fromMin = (m) => {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};
/** "1j 20m" / "15m" */
export const fmtDur = (min) => {
  const a = Math.abs(Math.round(min));
  return `${Math.floor(a / 60) ? `${Math.floor(a / 60)}j ` : ''}${a % 60 || !Math.floor(a / 60) ? `${a % 60}m` : ''}`.trim();
};
/** Catat jam bangun / tidur saja, tanpa mengubah isi jurnal lainnya. */
export function setSleepLog(date, patch) {
  const j = getJournal(date);
  return saveJournal({ ...(j || {}), date, ...patch });
}
const WAKE_RX = /^bangun/i;
const BED_RX = /masuk kasur|^tidur(?! siang)/i;
/** Target dari Activities: kegiatan "Bangun…" & "Masuk kasur / Tidur" di tanggal itu. */
export function sleepTargets(date, tasksForDate) {
  if (!tasksForDate) return { wake: '', bed: '' };
  const tasks = tasksForDate(date).filter((t) => t.time);
  return { wake: tasks.find((t) => WAKE_RX.test(t.title))?.time || '', bed: [...tasks].reverse().find((t) => BED_RX.test(t.title))?.time || '' };
}
/** Selisih realisasi − target dalam menit (+ = lebih lambat). */
export const wakeDiff = (actual, target) => (toMin(actual) != null && toMin(target) != null ? toMin(actual) - toMin(target) : null);
export const bedDiff = (actual, target) => (bedMin(actual) != null && bedMin(target) != null ? bedMin(actual) - bedMin(target) : null);
/** Lama tidur menjelang pagi tanggal ini = jam bangun (tgl ini) − jam tidur (malam sebelumnya). */
export function sleepDuration(date) {
  const wake = toMin(getJournal(date)?.wakeTime);
  const bed = bedMin(getJournal(addDays(date, -1))?.sleepTime);
  if (wake == null || bed == null) return null;
  const d = wake + 24 * 60 - bed;
  return d > 0 && d < 16 * 60 ? d : null;
}
/** Teks selisih: "tepat waktu" / "telat 10m" / "lebih awal 5m" (toleransi 5 menit). */
export const diffText = (d) => (d == null ? '' : Math.abs(d) <= 5 ? 'tepat waktu' : d > 0 ? `telat ${fmtDur(d)}` : `lebih awal ${fmtDur(d)}`);

/** Emoji suasana hati untuk kalender. */
export const moodIcon = (j) => (j && j.mood ? SCALES[0].icons[j.mood - 1] : j ? '📝' : '');

/* ---------- Laporan jurnal (teks untuk di-copy ke AI) ---------- */

const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const fmtDate = (iso, withDay = false) => {
  const d = parse(iso);
  return `${withDay ? `${DAY_NAMES[d.getDay()]}, ` : ''}${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
const num = (n) => String(Math.round(n * 10) / 10).replace('.', ',');

/** Hari ke-berapa siklus pada tanggal itu (dari haid terakhir sebelum/pada tanggal tsb). */
export function cycleDayOn(date) {
  const last = listPeriods().filter((p) => p.startDate <= date).pop();
  return last ? diffDays(last.startDate, date) + 1 : null;
}

/**
 * Laporan jurnal untuk rentang tanggal, dalam teks biasa (siap di-copy ke AI).
 * opts: { from, to, ai, cycle, exercise, notes, tasksForDate, isExercise }
 *  - tasksForDate / isExercise: dari activity.service (untuk data olahraga)
 */
export function journalReport({ from, to, ai = true, cycle = true, exercise = true, sleep = true, notes = true, tasksForDate, isExercise }) {
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const entries = days.map((d) => ({ date: d, j: getJournal(d) }));
  const filled = entries.filter((e) => e.j);
  const L = [];

  if (ai) {
    L.push(
      'Saya mencatat jurnal kesehatan & perasaan harian. Tolong analisa data di bawah:',
      '1) pola & tren suasana hati, energi emosional, minat beraktivitas, overthinking dan amarah;',
      '2) perasaan / gejala yang sering muncul dan kemungkinan pemicunya;',
      `3) kaitan dengan siklus menstruasi${exercise ? ', olahraga' : ''}${sleep ? ', jam tidur & bangun' : ''} (bila ada datanya);`,
      '4) progres dibanding awal periode, lalu beri saran praktis & ringan untuk minggu depan.',
      'Catatan: ini bukan diagnosis medis. Bila ada tanda yang perlu perhatian profesional, sebutkan dengan lembut.',
      ''
    );
  }

  L.push('LAPORAN JURNAL KESEHATAN', `Periode: ${fmtDate(from)} – ${fmtDate(to)} (${days.length} hari)`, `Jurnal terisi: ${filled.length} dari ${days.length} hari`, '');

  // Ringkasan skala
  L.push('RINGKASAN SKALA (1–5)');
  SCALES.forEach((s) => {
    const vals = filled.map((e) => Number(e.j[s.key])).filter((v) => v >= 1 && v <= 5);
    if (!vals.length) return L.push(`- ${s.label} (${s.ends[0]} → ${s.ends[1]}): belum ada data`);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    let trend = '';
    if (vals.length >= 4) {
      const half = Math.floor(vals.length / 2);
      const a = vals.slice(0, half).reduce((x, y) => x + y, 0) / half;
      const b = vals.slice(-half).reduce((x, y) => x + y, 0) / half;
      const diff = b - a;
      const better = s.good === 'high' ? diff > 0 : diff < 0;
      trend = Math.abs(diff) < 0.5 ? ' · tren: stabil' : ` · tren: ${better ? 'membaik' : 'memburuk'} (awal ${num(a)} → akhir ${num(b)})`;
    }
    L.push(`- ${s.label} (${s.ends[0]} → ${s.ends[1]}): rata-rata ${num(avg)}, terendah ${Math.min(...vals)}, tertinggi ${Math.max(...vals)} (${vals.length} hari)${trend}`);
  });
  L.push('');

  // Perasaan / gejala tersering
  const count = {};
  filled.forEach((e) => (e.j.feelings || []).forEach((f) => (count[f] = (count[f] || 0) + 1)));
  const top = Object.entries(count).sort((a, b) => b[1] - a[1]);
  L.push('PERASAAN / GEJALA YANG MUNCUL');
  L.push(...(top.length ? top.map(([f, n]) => `- ${f}: ${n} hari`) : ['- belum ada']));
  L.push('');

  // Siklus
  if (cycle) {
    const inRange = listPeriods().filter((p) => p.startDate <= to && (p.endDate || addDays(p.startDate, stats().periodLength - 1)) >= from);
    const st = stats();
    L.push('SIKLUS MENSTRUASI');
    if (!listPeriods().length) L.push('- belum ada catatan siklus');
    else {
      L.push(...(inRange.length ? inRange.map((p) => `- Haid: ${fmtDate(p.startDate)} – ${p.endDate ? fmtDate(p.endDate) : 'belum diakhiri'}`) : ['- Tidak ada haid di periode ini']));
      L.push(`- Rata-rata siklus ${st.cycleLength} hari, haid ${st.periodLength} hari (${st.fromHistory ? `dari ${st.cycleCount} siklus terakhir` : 'dari pengaturan awal'})`);
      const next = predictions(3).find((p) => p.start > to);
      if (next) L.push(`- Perkiraan haid berikutnya: ${fmtDate(next.start)}`);
    }
    L.push('');
  }

  // Olahraga
  if (exercise && tasksForDate && isExercise) {
    const ex = {};
    days.forEach((d) =>
      tasksForDate(d).filter(isExercise).forEach((t) => {
        const k = t.title;
        ex[k] = ex[k] || { plan: 0, done: 0 };
        ex[k].plan += 1;
        if (t.done) ex[k].done += 1;
      })
    );
    L.push('OLAHRAGA');
    const rows = Object.entries(ex);
    L.push(...(rows.length ? rows.map(([k, v]) => `- ${k}: selesai ${v.done} dari ${v.plan} jadwal`) : ['- tidak ada jadwal olahraga']));
    L.push('');
  }

  // Tidur & bangun (realisasi vs target dari Activities)
  if (sleep) {
    const rows = entries.map(({ date, j }) => {
      const tg = sleepTargets(date, tasksForDate);
      return { date, wake: j?.wakeTime || '', bed: j?.sleepTime || '', tg, wd: wakeDiff(j?.wakeTime, tg.wake), bd: bedDiff(j?.sleepTime, tg.bed), dur: sleepDuration(date) };
    });
    const wakes = rows.filter((r) => r.wake);
    const beds = rows.filter((r) => r.bed);
    const durs = rows.map((r) => r.dur).filter((d) => d != null);
    const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const onTime = (list, key) => list.filter((r) => r[key] != null);
    L.push('TIDUR & BANGUN');
    if (!wakes.length && !beds.length) L.push('- belum ada catatan jam bangun / tidur');
    else {
      if (wakes.length) {
        const w = onTime(wakes, 'wd');
        L.push(`- Bangun: rata-rata ${fromMin(avg(wakes.map((r) => toMin(r.wake))))} (${wakes.length} hari)${w.length ? ` · sesuai target (±15m) ${w.filter((r) => Math.abs(r.wd) <= 15).length} dari ${w.length} hari · rata-rata ${diffText(avg(w.map((r) => r.wd))) || 'tepat waktu'}` : ''}`);
      }
      if (beds.length) {
        const b = onTime(beds, 'bd');
        L.push(`- Tidur: rata-rata ${fromMin(avg(beds.map((r) => bedMin(r.bed))))} (${beds.length} hari)${b.length ? ` · sesuai target (±15m) ${b.filter((r) => Math.abs(r.bd) <= 15).length} dari ${b.length} hari · rata-rata ${diffText(avg(b.map((r) => r.bd))) || 'tepat waktu'}` : ''}`);
      }
      if (durs.length) L.push(`- Lama tidur: rata-rata ${fmtDur(avg(durs))}, terpendek ${fmtDur(Math.min(...durs))}, terpanjang ${fmtDur(Math.max(...durs))} (${durs.length} malam)`);
    }
    L.push('');
  }

  // Catatan harian
  L.push('CATATAN HARIAN');
  entries.forEach(({ date, j }) => {
    const tags = [];
    if (cycle) {
      if (periodOn(date)) tags.push('haid');
      const cd = cycleDayOn(date);
      if (cd) tags.push(`hari ke-${cd} siklus`);
    }
    if (exercise && tasksForDate && isExercise) {
      const done = tasksForDate(date).filter((t) => isExercise(t) && t.done).map((t) => t.title);
      if (done.length) tags.push(`olahraga: ${done.join(', ')}`);
    }
    L.push(`${fmtDate(date, true)}${tags.length ? ` [${tags.join(' · ')}]` : ''}`);
    if (!j) return L.push('  (tidak mengisi jurnal)');
    if (sleep && (j.wakeTime || j.sleepTime)) {
      const tg = sleepTargets(date, tasksForDate);
      const part = (label, actual, target, diff) => (actual ? `${label} ${actual}${target ? ` (target ${target}, ${diff})` : ''}` : '');
      const dur = sleepDuration(date);
      L.push(`  ${[part('Bangun', j.wakeTime, tg.wake, diffText(wakeDiff(j.wakeTime, tg.wake))), part('Tidur', j.sleepTime, tg.bed, diffText(bedDiff(j.sleepTime, tg.bed))), dur != null ? `lama tidur semalam ${fmtDur(dur)}` : ''].filter(Boolean).join(' · ')}`);
    }
    const sc = SCALES.filter((s) => Number(j[s.key]) >= 1).map((s) => `${s.label} ${j[s.key]}/5`);
    if (sc.length) L.push(`  ${sc.join(' · ')}`);
    if ((j.feelings || []).length) L.push(`  Perasaan: ${j.feelings.join(', ')}`);
    if (j.description) L.push(`  Deskripsi: ${j.description.replace(/\s*\n\s*/g, ' / ')}`);
    if (notes && j.note) L.push(`  Catatan: ${j.note.replace(/\s*\n\s*/g, ' / ')}`);
  });
  return L.join('\n');
}
