/**
 * Diet Service — program diet bertahap: target per fase (kalori, protein, karbo,
 * lemak, langkah), checkpoint berat badan per minggu, catatan harian
 * (timbang, langkah, kalori, protein, air, latihan, lingkar tubuh)
 * dan monitoring (rata-rata mingguan vs target, peringatan stuck / terlalu cepat).
 * Data PRIBADI per akun (lihat database/019_program_diet.sql).
 *
 * Minggu ke-1 dimulai di tanggal mulai program. Target berat di minggu ke-n
 * diambil dari garis lurus antar checkpoint (minggu 0 = berat awal, minggu
 * terakhir = berat target). Yang dinilai rata-rata mingguan, bukan angka harian.
 */
import { collection } from './storage.service.js';
import { today } from './format.service.js';
import { addDays, diffDays } from './health.service.js';

const plans = collection('hlt.dietPlan');
const logs = collection('hlt.dietLog');

const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const round1 = (v) => Math.round(v * 10) / 10;
export const kg = (v) => (v == null ? '–' : `${round1(v).toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg`);
export const fmtNum = (v) => (v == null ? '–' : Math.round(v).toLocaleString('id-ID'));

/* ---------- Program ---------- */

export function getPlan() {
  return plans.all().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0] || null;
}

const cleanPhase = (p) => ({
  name: String(p.name || '').trim().slice(0, 40),
  toWeek: Math.round(num(p.toWeek)),
  kcal: Math.round(num(p.kcal)),
  protein: num(p.protein) != null ? Math.round(num(p.protein)) : null,
  carbs: num(p.carbs) != null ? Math.round(num(p.carbs)) : null,
  fat: num(p.fat) != null ? Math.round(num(p.fat)) : null,
  stepsMin: num(p.stepsMin) != null ? Math.round(num(p.stepsMin)) : null,
  stepsMax: num(p.stepsMax) != null ? Math.round(num(p.stepsMax)) : null,
  refeedKcal: num(p.refeedKcal) != null ? Math.round(num(p.refeedKcal)) : null, // hari Sabtu
});

export function savePlan(data) {
  const p = {
    name: String(data.name || 'Program diet').trim().slice(0, 60),
    startDate: data.startDate,
    startWeight: num(data.startWeight),
    targetWeight: num(data.targetWeight),
    heightCm: num(data.heightCm),
    weeks: Math.round(num(data.weeks)),
    minKcal: Math.round(num(data.minKcal) ?? 1200),
    waterMl: Math.round(num(data.waterMl) ?? 2000),
    phases: (data.phases || []).filter((x) => x && (x.name || x.kcal)).map(cleanPhase).sort((a, b) => a.toWeek - b.toWeek),
    checkpoints: (data.checkpoints || [])
      .map((c) => ({ week: Math.round(num(c.week)), weight: num(c.weight) }))
      .filter((c) => c.week > 0 && c.weight > 0)
      .sort((a, b) => a.week - b.week),
    measureTargets: cleanMeasureTargets(data.measureTargets),
    note: String(data.note || '').trim(),
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.startDate || '')) throw new Error('Tanggal mulai tidak valid');
  if (!(p.startWeight >= 25 && p.startWeight <= 300)) throw new Error('Berat awal 25–300 kg');
  if (!(p.targetWeight >= 25 && p.targetWeight <= 300)) throw new Error('Berat target 25–300 kg');
  if (p.heightCm != null && !(p.heightCm >= 100 && p.heightCm <= 230)) throw new Error('Tinggi badan 100–230 cm');
  if (!(p.weeks >= 1 && p.weeks <= 104)) throw new Error('Lama program 1–104 minggu');
  if (!(p.minKcal >= 800 && p.minKcal <= 3000)) throw new Error('Batas kalori minimum 800–3000');
  if (!p.phases.length) throw new Error('Isi minimal satu fase');
  p.phases.forEach((f, i) => {
    if (!f.name) throw new Error(`Nama fase ${i + 1} belum diisi`);
    if (!(f.toWeek >= 1 && f.toWeek <= p.weeks)) throw new Error(`Fase "${f.name}": sampai minggu 1–${p.weeks}`);
    if (!(f.kcal >= p.minKcal && f.kcal <= 5000)) throw new Error(`Fase "${f.name}": kalori minimal ${p.minKcal}`);
    if (f.stepsMin && f.stepsMax && f.stepsMax < f.stepsMin) throw new Error(`Fase "${f.name}": langkah maksimal lebih kecil dari minimal`);
  });
  p.phases[p.phases.length - 1].toWeek = p.weeks; // fase terakhir menutup sampai akhir program
  p.checkpoints = p.checkpoints.filter((c) => c.week < p.weeks);
  const cur = data.id ? plans.get(data.id) : getPlan();
  return cur ? plans.update(cur.id, p) : plans.add(p);
}
export const deletePlan = (id) => plans.remove(id);

/**
 * Program dari kode JSON yang di-tempel (mis. disiapkan di chat / dibagikan).
 * Terima nama field camelCase seperti savePlan.
 */
export function importPlan(text) {
  let data;
  try {
    data = JSON.parse(String(text).trim().replace(/^```(json)?|```$/g, ''));
  } catch {
    throw new Error('Kode program tidak bisa dibaca (harus format JSON)');
  }
  const cur = getPlan();
  return savePlan({ ...data, id: cur?.id });
}

/* ---------- Minggu, fase, target ---------- */

/** Minggu ke-berapa (1 = minggu pertama). 0 = belum mulai. */
export function weekOf(plan, date = today()) {
  const d = diffDays(plan.startDate, date);
  return d < 0 ? 0 : Math.floor(d / 7) + 1;
}
/** Tanggal mulai & akhir minggu ke-n. */
export const weekRange = (plan, week) => {
  const from = addDays(plan.startDate, (week - 1) * 7);
  return { from, to: addDays(from, 6) };
};
export const endDate = (plan) => addDays(plan.startDate, plan.weeks * 7 - 1);

export function phaseOf(plan, week) {
  const w = Math.min(Math.max(week, 1), plan.weeks);
  const i = plan.phases.findIndex((p) => w <= p.toWeek);
  const idx = i < 0 ? plan.phases.length - 1 : i;
  const fromWeek = idx ? plan.phases[idx - 1].toWeek + 1 : 1;
  return { ...plan.phases[idx], index: idx, fromWeek };
}

/** Titik-titik target: minggu 0 = berat awal, checkpoint, minggu terakhir = target. */
export function targetPoints(plan) {
  return [{ week: 0, weight: plan.startWeight }, ...(plan.checkpoints || []).filter((c) => c.week > 0 && c.week < plan.weeks), { week: plan.weeks, weight: plan.targetWeight }];
}

/** Target berat di minggu (boleh pecahan) — garis lurus antar checkpoint. */
export function targetAt(plan, week) {
  const pts = targetPoints(plan);
  if (week <= 0) return pts[0].weight;
  if (week >= plan.weeks) return plan.targetWeight;
  const j = pts.findIndex((p) => p.week >= week);
  const a = pts[j - 1];
  const b = pts[j];
  return a.weight + ((b.weight - a.weight) * (week - a.week)) / (b.week - a.week);
}

/** Checkpoint garis lurus tiap 4 minggu (untuk isi otomatis di form). */
export function linearCheckpoints({ startWeight, targetWeight, weeks }) {
  const out = [];
  for (let w = 4; w < weeks; w += 4) out.push({ week: w, weight: round1(startWeight + ((targetWeight - startWeight) * w) / weeks) });
  return out;
}

export const bmi = (weight, heightCm) => (weight && heightCm ? weight / (heightCm / 100) ** 2 : null);
export const bmiLabel = (b) => (b == null ? '' : b < 18.5 ? 'kurus' : b < 25 ? 'normal' : b < 30 ? 'overweight' : 'obesitas');

/** Target hari ini dari fase berjalan (Sabtu = refeed bila fase punya refeedKcal). */
export function targetsFor(plan, date = today()) {
  const week = weekOf(plan, date);
  const ph = phaseOf(plan, week || 1);
  const dow = new Date(date + 'T00:00:00').getDay();
  const refeed = Boolean(ph.refeedKcal && dow === 6);
  return { week, phase: ph, refeed, kcal: refeed ? ph.refeedKcal : ph.kcal, protein: ph.protein, carbs: ph.carbs, fat: ph.fat, stepsMin: ph.stepsMin, stepsMax: ph.stepsMax, waterMl: plan.waterMl };
}

/* ---------- Catatan harian ---------- */

export const LOG_FIELDS = ['weight', 'stepCount', 'kcal', 'protein', 'waterMl', 'waist', 'belly', 'lowerBelly', 'hip', 'arm'];

/** Ukuran lingkar tubuh (cm) — urutan tampil dari atas ke bawah badan. */
export const MEASURES = [
  // perKg: perkiraan kasar cm turun per 1 kg berat turun (untuk isi target otomatis)
  { key: 'waist', label: 'Pinggang', how: 'bagian terkecil di atas pusar', perKg: 1 },
  { key: 'belly', label: 'Perut', how: 'tepat sejajar pusar', perKg: 1.1 },
  { key: 'lowerBelly', label: 'Perut bawah', how: '± 2 jari (5 cm) di bawah pusar', perKg: 1 },
  { key: 'hip', label: 'Panggul', how: 'bagian bokong paling lebar', perKg: 0.8 },
  { key: 'arm', label: 'Lengan atas', how: 'tengah antara bahu & siku, lengan lemas', perKg: 0.3 },
];
export const MEASURE_KEYS = MEASURES.map((m) => m.key);

/** Target lingkar {waist: 78, …} — hanya angka wajar yang disimpan. */
function cleanMeasureTargets(obj) {
  const out = {};
  MEASURE_KEYS.forEach((k) => {
    const v = num(obj?.[k]);
    if (v != null && v >= (k === 'arm' ? 10 : 30) && v <= (k === 'arm' ? 80 : 250)) out[k] = round1(v);
  });
  return out;
}

/** Ukuran terakhir per bagian tubuh: {waist: {v, date}, …}. */
export function latestMeasures(upTo = today()) {
  const out = {};
  listLogs('0000-01-01', upTo).forEach((r) => MEASURE_KEYS.forEach((k) => num(r[k]) != null && (out[k] = { v: num(r[k]), date: r.date })));
  return out;
}

/**
 * Perkiraan target lingkar dari ukuran terakhir & sisa kg yang mau diturunkan.
 * Kasar saja (± 1 cm pinggang per 1 kg) — boleh diubah sendiri.
 */
export function suggestMeasureTargets(plan, kgLeft) {
  const last = latestMeasures();
  const out = {};
  MEASURES.forEach((m) => {
    if (last[m.key]) out[m.key] = Math.round(Math.max(m.key === 'arm' ? 15 : 50, last[m.key].v - Math.max(0, kgLeft) * m.perKg));
  });
  return out;
}

/** Ambang sehat pinggang perempuan Asia (WHO Asia-Pasifik). */
export const WAIST_HEALTHY = 80;

export const getLog = (date) => logs.filter((l) => l.date === date).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0] || null;
export const listLogs = (from = '0000-01-01', to = '9999-12-31') => logs.filter((l) => l.date >= from && l.date <= to).sort((a, b) => a.date.localeCompare(b.date));

const LIMITS = { weight: [25, 300], stepCount: [0, 100000], kcal: [0, 10000], protein: [0, 500], waterMl: [0, 10000], waist: [30, 250], belly: [30, 250], lowerBelly: [30, 250], hip: [30, 250], arm: [10, 80] };

/** Simpan sebagian kolom catatan harian; kolom yang tidak dikirim tetap. Kosong = hapus nilai. */
export function saveLog(date, patch) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('Tanggal tidak valid');
  const existing = getLog(date);
  const row = { date };
  LOG_FIELDS.forEach((k) => {
    if (!(k in patch)) return;
    const v = num(patch[k]);
    if (v != null && !(v >= LIMITS[k][0] && v <= LIMITS[k][1])) throw new Error(`Nilai ${k} di luar batas wajar`);
    row[k] = v == null ? '' : (k === 'weight' || MEASURE_KEYS.includes(k)) ? round1(v) : Math.round(v);
  });
  if ('workout' in patch) row.workout = Boolean(patch.workout);
  if ('note' in patch) row.note = String(patch.note || '').trim();
  const merged = { ...(existing || {}), ...row };
  const empty = LOG_FIELDS.every((k) => num(merged[k]) == null) && !merged.workout && !merged.note;
  if (empty) {
    if (existing) logs.remove(existing.id);
    return null;
  }
  return existing ? logs.update(existing.id, row) : logs.add(row);
}

const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

/** Rata-rata & jumlah timbang per minggu sampai minggu berjalan. */
export function weeklySummary(plan, upTo = today()) {
  const cur = Math.min(Math.max(weekOf(plan, upTo), 0), plan.weeks);
  const out = [];
  for (let w = 1; w <= cur; w++) {
    const { from, to } = weekRange(plan, w);
    const rows = listLogs(from, to);
    const weights = rows.map((r) => num(r.weight)).filter((v) => v != null);
    const steps = rows.map((r) => num(r.stepCount)).filter((v) => v != null);
    const kcals = rows.map((r) => num(r.kcal)).filter((v) => v != null);
    const proteins = rows.map((r) => num(r.protein)).filter((v) => v != null);
    const average = avg(weights);
    const target = targetAt(plan, w);
    out.push({
      week: w, from, to, target, average,
      diff: average == null ? null : average - target,
      weighIns: weights.length,
      steps: avg(steps), kcal: avg(kcals), protein: avg(proteins),
      workouts: rows.filter((r) => r.workout === true || r.workout === 'true').length,
      lowKcalDays: kcals.filter((k) => k > 0 && k < plan.minKcal).length,
      complete: to < upTo,
    });
  }
  return out;
}

/** Berat terakhir yang dicatat & rata-rata 7 hari terakhir. */
export function latestWeight(upTo = today()) {
  const rows = listLogs('0000-01-01', upTo).filter((r) => num(r.weight) != null);
  if (!rows.length) return null;
  const last = rows[rows.length - 1];
  const recent = rows.filter((r) => r.date > addDays(upTo, -7)).map((r) => num(r.weight));
  return { date: last.date, weight: num(last.weight), avg7: recent.length ? avg(recent) : null };
}

export function lastMeasure(upTo = today()) {
  const rows = listLogs('0000-01-01', upTo).filter((r) => MEASURE_KEYS.some((k) => num(r[k]) != null));
  return rows.length ? rows[rows.length - 1] : null;
}

/**
 * Peringatan & saran sesuai aturan program:
 * - rata-rata mingguan tidak turun 2 minggu berturut-turut → cek porsi, +2.000 langkah, baru −100 kkal
 * - turun > 1,2 kg/minggu 3 minggu berturut-turut (setelah fase 1) → naikkan 100–150 kkal
 * - ada hari < kalori minimum
 * - timbang < 3× minggu ini, ukur lingkar tiap 2 minggu, foto tiap 4 minggu
 * Setiap item: { tone: 'good'|'warn'|'bad'|'info', icon, text }
 */
export function alerts(plan, upTo = today()) {
  const out = [];
  const week = weekOf(plan, upTo);
  if (week === 0) {
    out.push({ tone: 'info', icon: '🗓️', text: `Program mulai ${plan.startDate.split('-').reverse().join('/')} — ${diffDays(upTo, plan.startDate)} hari lagi. Timbang berat awal di pagi hari pertama.` });
    return out;
  }
  if (week > plan.weeks) {
    out.push({ tone: 'info', icon: '🏁', text: 'Program selesai. Lanjut reverse diet: naikkan 100–150 kkal per minggu sampai berat stabil.' });
  }
  const ws = weeklySummary(plan, upTo);
  const done = ws.filter((w) => w.complete && w.average != null);
  const drops = done.slice(1).map((w, i) => ({ week: w.week, drop: done[i].average - w.average }));
  const last2 = drops.slice(-2);
  if (last2.length === 2 && last2.every((d) => d.drop < 0.2)) {
    out.push({ tone: 'bad', icon: '⏸️', text: 'Rata-rata berat 2 minggu terakhir tidak turun (kalau bukan karena haid): 1) cek ulang porsi, minyak, saus & minuman; 2) tambah 2.000 langkah/hari; 3) baru turunkan 100 kkal — jangan di bawah ' + fmtNum(plan.minKcal) + ' kkal.' });
  }
  const p1 = plan.phases[0]?.toWeek || 4;
  const fast = drops.filter((d) => d.week > p1).slice(-3);
  if (fast.length === 3 && fast.every((d) => d.drop > 1.2)) {
    out.push({ tone: 'warn', icon: '⚡', text: 'Turun lebih dari 1,2 kg/minggu selama 3 minggu. Naikkan 100–150 kkal supaya otot tidak ikut hilang.' });
  }
  const cur = ws[ws.length - 1];
  if (cur?.lowKcalDays) out.push({ tone: 'bad', icon: '🍽️', text: `Minggu ini ada ${cur.lowKcalDays} hari makan di bawah ${fmtNum(plan.minKcal)} kkal. Jangan terlalu sedikit — pelankan laju kalau pusing, rambut rontok, haid telat, atau tenaga anjlok.` });
  const lastDone = done[done.length - 1];
  if (lastDone && lastDone.diff != null) {
    if (lastDone.diff <= 0.3) out.push({ tone: 'good', icon: '🎯', text: `Minggu ${lastDone.week}: rata-rata ${kg(lastDone.average)}, ${lastDone.diff <= 0 ? 'sesuai / lebih baik dari' : 'hampir pas dengan'} target ${kg(lastDone.target)}.` });
    else out.push({ tone: lastDone.diff > 1.5 ? 'warn' : 'info', icon: '📈', text: `Minggu ${lastDone.week}: rata-rata ${kg(lastDone.average)}, ${kg(lastDone.diff)} di atas target ${kg(lastDone.target)}. Tetap konsisten — yang dinilai tren, bukan angka harian.` });
  }
  if (week <= plan.weeks) {
    const dayOfWeek = diffDays(plan.startDate, upTo) % 7; // 0 = hari pertama minggu program
    if (cur && cur.weighIns < 3 && dayOfWeek >= 3) out.push({ tone: 'info', icon: '⚖️', text: `Baru timbang ${cur.weighIns}× minggu ini. Target 3× seminggu, pagi setelah buang air & sebelum makan.` });
    const m = lastMeasure(upTo);
    if (!m || diffDays(m.date, upTo) >= 14) out.push({ tone: 'info', icon: '📏', text: m ? `Sudah ${diffDays(m.date, upTo)} hari belum ukur lingkar tubuh (tiap 2 minggu).` : 'Ukur lingkar tubuh (pinggang, perut, panggul, lengan) sebagai patokan awal (lalu tiap 2 minggu).' });
    const dayInProgram = diffDays(plan.startDate, upTo);
    if (dayInProgram % 28 < 7) out.push({ tone: 'info', icon: '📸', text: 'Minggu foto progres: foto depan & samping (tiap 4 minggu).' });
  }
  return out;
}

/** Teks ringkas untuk Laporan jurnal (copy ke AI). */
export function dietReport(from, to) {
  const plan = getPlan();
  if (!plan) return [];
  const L = ['PROGRAM DIET'];
  L.push(`- ${plan.name}: ${kg(plan.startWeight)} → ${kg(plan.targetWeight)} dalam ${plan.weeks} minggu (mulai ${plan.startDate})`);
  const rows = listLogs(from, to);
  if (!rows.length) return [...L, '- belum ada catatan di periode ini', ''];
  rows.forEach((r) => {
    const t = targetsFor(plan, r.date);
    const bits = [];
    if (num(r.weight) != null) bits.push(`BB ${kg(num(r.weight))} (target mg ${t.week}: ${kg(targetAt(plan, t.week))})`);
    if (num(r.kcal) != null) bits.push(`${fmtNum(num(r.kcal))}/${fmtNum(t.kcal)} kkal`);
    if (num(r.protein) != null) bits.push(`protein ${fmtNum(num(r.protein))}/${fmtNum(t.protein)} g`);
    if (num(r.stepCount) != null) bits.push(`${fmtNum(num(r.stepCount))} langkah`);
    if (num(r.waterMl) != null) bits.push(`air ${fmtNum(num(r.waterMl))} ml`);
    if (r.workout === true) bits.push('latihan ✓');
    MEASURES.forEach((m) => num(r[m.key]) != null && bits.push(`${m.label.toLowerCase()} ${num(r[m.key])} cm`));
    L.push(`- ${r.date}: ${bits.join(', ') || r.note || '-'}`);
  });
  L.push('');
  return L;
}

/** Satu baris status untuk Home / Calendar. */
export function homeLine(plan, date = today()) {
  const week = weekOf(plan, date);
  if (week === 0) return `Diet mulai ${diffDays(date, plan.startDate)} hari lagi · target ${kg(plan.targetWeight)}`;
  if (week > plan.weeks) return `Program diet selesai · target ${kg(plan.targetWeight)}`;
  const t = targetsFor(plan, date);
  const log = getLog(date);
  const bits = [`Diet mg ${week}/${plan.weeks}`, `target ${kg(targetAt(plan, week))}`, `${fmtNum(t.kcal)} kkal`];
  if (!log || num(log.weight) == null) {
    const ws = weeklySummary(plan, date);
    if ((ws[ws.length - 1]?.weighIns || 0) < 3) bits.push('⚖️ belum timbang');
  }
  return bits.join(' · ');
}
