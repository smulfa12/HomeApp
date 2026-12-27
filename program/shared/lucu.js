/**
 * Bagian tampilan khusus gaya Lucu: maskot, strip minggu ini, streak & kebiasaan.
 * Semua data diambil dari service yang sudah ada (tanpa tabel baru).
 */
import * as act from '../../service/activity.service.js';
import { esc } from '../../service/ui.service.js';
import { getStyle } from '../../service/theme.service.js';
import { toISODate, today } from '../../service/format.service.js';

export const isLucu = () => getStyle() === 'lucu';

const DAY = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTH = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const shift = (date, n) => {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + n);
  return toISODate(d);
};

/** "Sabtu, 27 Desember" */
export function longDate(date = today()) {
  const d = new Date(`${date}T12:00:00`);
  const full = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  return `${full[d.getDay()]}, ${d.getDate()} ${MONTH[d.getMonth()]}`;
}

/* ---------- Maskot (gambar sendiri, warna atap/aksen ikut tema) ---------- */
export const MASCOT_HOUSE = `<svg class="mascot" viewBox="0 0 120 120" aria-hidden="true">
  <rect class="m-body" x="24" y="48" width="72" height="56" rx="16" stroke="#2b2118" stroke-width="3"/>
  <path class="m-roof" d="M14 56 60 18l46 38" fill="none" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
  <rect class="m-chim" x="78" y="22" width="12" height="20" rx="3"/>
  <circle class="m-ink" cx="46" cy="72" r="4.5"/><circle class="m-ink" cx="74" cy="72" r="4.5"/>
  <circle cx="47.5" cy="70.5" r="1.4" fill="#fff"/><circle cx="75.5" cy="70.5" r="1.4" fill="#fff"/>
  <ellipse cx="38" cy="82" rx="6" ry="3.5" fill="#ffb3a7"/><ellipse cx="82" cy="82" rx="6" ry="3.5" fill="#ffb3a7"/>
  <path d="M52 84q8 7 16 0" fill="none" stroke="#2b2118" stroke-width="3" stroke-linecap="round"/>
  <path d="M98 30l3-6 3 6 6 3-6 3-3 6-3-6-6-3Z" fill="#ffd25a"/>
</svg>`;

export const MASCOT_PIG = `<svg class="mascot mascot--sm" viewBox="0 0 120 120" aria-hidden="true">
  <ellipse cx="60" cy="68" rx="40" ry="32" fill="#ffb3c1" stroke="#2b2118" stroke-width="3"/>
  <path d="M34 44l-4-16 16 8" fill="#ffb3c1" stroke="#2b2118" stroke-width="3" stroke-linejoin="round"/>
  <path d="M86 44l4-16-16 8" fill="#ffb3c1" stroke="#2b2118" stroke-width="3" stroke-linejoin="round"/>
  <rect x="50" y="34" width="20" height="5" rx="2.5" fill="#2b2118"/>
  <ellipse cx="60" cy="76" rx="13" ry="9" fill="#ff8fa5" stroke="#2b2118" stroke-width="3"/>
  <circle cx="55" cy="76" r="2.2" fill="#2b2118"/><circle cx="65" cy="76" r="2.2" fill="#2b2118"/>
  <circle cx="45" cy="60" r="4" fill="#2b2118"/><circle cx="75" cy="60" r="4" fill="#2b2118"/>
  <rect x="38" y="94" width="10" height="12" rx="4" fill="#ff8fa5" stroke="#2b2118" stroke-width="3"/><rect x="72" y="94" width="10" height="12" rx="4" fill="#ff8fa5" stroke="#2b2118" stroke-width="3"/>
  <circle cx="96" cy="22" r="10" fill="#ffd25a" stroke="#b07a00" stroke-width="2.5"/><path d="M96 17v10" stroke="#b07a00" stroke-width="2.5" stroke-linecap="round"/>
</svg>`;

export const MASCOT_BOX = `<svg class="mascot mascot--sm" viewBox="0 0 120 120" aria-hidden="true">
  <path d="M22 40h76v58a6 6 0 0 1-6 6H28a6 6 0 0 1-6-6Z" fill="#f2b872" stroke="#2b2118" stroke-width="3"/>
  <path d="M22 40l12-16h52l12 16Z" fill="#f7cc92" stroke="#2b2118" stroke-width="3" stroke-linejoin="round"/>
  <rect x="52" y="40" width="16" height="22" fill="#e59a4c"/>
  <circle cx="46" cy="76" r="4" fill="#2b2118"/><circle cx="74" cy="76" r="4" fill="#2b2118"/>
  <ellipse cx="38" cy="86" rx="5" ry="3" fill="#ff8f7a" opacity=".6"/><ellipse cx="82" cy="86" rx="5" ry="3" fill="#ff8f7a" opacity=".6"/>
  <path d="M53 86q7 6 14 0" fill="none" stroke="#2b2118" stroke-width="3" stroke-linecap="round"/>
</svg>`;

/* ---------- Streak & strip minggu ini ---------- */
const allDone = (date) => {
  const p = act.dayProgress(date);
  return p.total > 0 && p.done === p.total;
};

/** Hari beruntun semua kegiatan beres (hari tanpa kegiatan dilewati, maks. 90 hari). */
export function activityStreak() {
  const t = today();
  let streak = allDone(t) ? 1 : 0;
  let d = t;
  for (let i = 0; i < 90; i++) {
    d = shift(d, -1);
    const p = act.dayProgress(d);
    if (!p.total) continue;
    if (p.done < p.total) break;
    streak++;
  }
  return streak;
}

/** Senin–Minggu minggu ini; titik hijau = semua kegiatan hari itu beres. */
export function weekStrip({ withDots = true } = {}) {
  const t = today();
  const dow = (new Date(`${t}T12:00:00`).getDay() + 6) % 7;
  const monday = shift(t, -dow);
  const days = Array.from({ length: 7 }, (_, i) => shift(monday, i));
  return `<nav class="week-strip" aria-label="Minggu ini">${days
    .map((d) => {
      const wd = DAY[new Date(`${d}T12:00:00`).getDay()];
      const on = d === t;
      const dot = withDots && d <= t && allDone(d);
      return `<a href="#/kalender?d=${d}" class="${on ? 'on' : ''}" ${on ? 'aria-current="date"' : ''}><small>${wd}</small><b>${Number(d.slice(8))}</b><i class="${dot ? 'is-done' : ''}" ${dot ? 'title="semua beres"' : ''}></i></a>`;
    })
    .join('')}</nav>`;
}

/* ---------- Kebiasaan: kegiatan rutin, 5 hari terakhir ---------- */
const TONES = ['lavender', 'mint', 'butter', 'sky', 'rose', 'peach'];

export function habitStats(days = 5) {
  const t = today();
  const seen = new Map();
  for (let i = 0; i < 21; i++) act.tasksForDate(shift(t, -i)).forEach((x) => x.repeat && x.repeat !== 'none' && !seen.has(x.id) && seen.set(x.id, x));
  const range = Array.from({ length: days }, (_, i) => shift(t, i - days + 1));
  let planned = 0;
  let doneCount = 0;
  const rows = [...seen.values()].map((h) => {
    const done = new Set(h.doneDates || []);
    const cells = range.map((d) => {
      if (!act.occursOn(h, d)) return 'off';
      if (d === t && !done.has(d)) return 'todo';
      planned++;
      if (done.has(d)) doneCount++;
      return done.has(d) ? 'done' : 'miss';
    });
    let streak = 0;
    let d = t;
    for (let i = 0; i < 120; i++, d = shift(d, -1)) {
      if (!act.occursOn(h, d)) continue;
      if (done.has(d)) streak++;
      else if (d !== t) break;
    }
    return { id: h.id, title: h.title, icon: h.icon, cells, streak };
  });
  rows.sort((a, b) => b.streak - a.streak || a.title.localeCompare(b.title));
  return { range, rows, pct: planned ? Math.round((doneCount / planned) * 100) : 0, planned, doneCount };
}

export function habitCard() {
  const s = habitStats(5);
  if (!s.rows.length) return '';
  const head = s.range.map((d) => `<span class="${d === today() ? 'on' : ''}">${DAY[new Date(`${d}T12:00:00`).getDay()]}</span>`).join('');
  const circ = 2 * Math.PI * 38;
  const msg = s.pct >= 80 ? 'Keren banget!' : s.pct >= 50 ? 'Mantap, lanjutkan!' : s.planned ? 'Pelan-pelan, yang penting konsisten' : 'Ayo mulai!';
  return `
    <section class="habit-ring">
      <div class="habit-ring__ring" role="img" aria-label="${s.pct}% kebiasaan tercapai">
        <svg viewBox="0 0 92 92" aria-hidden="true"><circle cx="46" cy="46" r="38"/><circle cx="46" cy="46" r="38" class="on" stroke-dasharray="${((s.pct / 100) * circ).toFixed(1)} ${circ.toFixed(1)}"/></svg>
        <b>${s.pct}%</b>
      </div>
      <div><h2>${msg}</h2><p>${s.doneCount} dari ${s.planned} kebiasaan tercapai dalam 5 hari terakhir.</p></div>
    </section>
    <section class="card habits">
      <div class="habits__head"><h2>Kebiasaan</h2><span class="habits__days">${head}</span></div>
      ${s.rows.slice(0, 8).map((h, i) => `
        <div class="habit tone-${TONES[i % TONES.length]}">
          <span class="habit__ic">${esc(h.icon || '✅')}</span>
          <span class="habit__tx"><b>${esc(h.title)}</b><small>${h.streak ? `🔥 ${h.streak} kali beruntun` : 'belum ada streak'}</small></span>
          <span class="habits__days">${h.cells.map((c) => `<i class="hb hb--${c}" title="${{ done: 'selesai', miss: 'terlewat', off: 'tidak dijadwalkan', todo: 'hari ini' }[c]}"></i>`).join('')}</span>
        </div>`).join('')}
    </section>`;
}
