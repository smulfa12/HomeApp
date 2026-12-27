/**
 * Bagian tampilan khusus gaya Lucu: maskot, strip minggu ini, streak & kebiasaan.
 * Semua data diambil dari service yang sudah ada (tanpa tabel baru).
 */
import * as act from '../../service/activity.service.js';
import { mascotTalk } from '../../service/agenda.service.js';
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

/* ---------- Jurnal: wajah perasaan, pemandangan pagi/malam ---------- */
/** 5 wajah → nilai skala "Suasana hati" (1–5) di jurnal. */
export const MOODS = [
  { v: 5, label: 'Senang', color: '#ffc93c', mouth: 'M14 26q8 8 16 0' },
  { v: 4, label: 'Tenang', color: '#7ed3a8', mouth: 'M15 27q7 4 14 0' },
  { v: 3, label: 'Biasa', color: '#b9b0ff', mouth: 'M15 28h14' },
  { v: 2, label: 'Capek', color: '#ffb3a7', mouth: 'M15 29q7-3 14 0' },
  { v: 1, label: 'Sedih', color: '#9cc8ff', mouth: 'M15 30q7-6 14 0' },
];
export const moodFace = (m, size = 44) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20" fill="${m.color}"/><circle cx="16" cy="19" r="2.4" fill="#2b2118"/><circle cx="28" cy="19" r="2.4" fill="#2b2118"/><path d="${m.mouth}" fill="none" stroke="#2b2118" stroke-width="2.6" stroke-linecap="round"/></svg>`;

export const SCENE_SUN = `<svg class="scene" viewBox="0 0 320 150" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <circle cx="160" cy="70" r="30" fill="#ff9a3d"/>
  <g stroke="#ff9a3d" stroke-width="4" stroke-linecap="round"><path d="M160 22v10M160 108v10M112 70h10M198 70h10M126 36l7 7M187 97l7 7M126 104l7-7M187 43l7-7"/></g>
  <circle cx="150" cy="66" r="3" fill="#2b2118"/><circle cx="170" cy="66" r="3" fill="#2b2118"/>
  <ellipse cx="143" cy="76" rx="5" ry="3" fill="#ff6b5a" opacity=".55"/><ellipse cx="177" cy="76" rx="5" ry="3" fill="#ff6b5a" opacity=".55"/>
  <path d="M153 78q7 6 14 0" fill="none" stroke="#2b2118" stroke-width="3" stroke-linecap="round"/>
  <path d="M0 130q60-40 120-10t120-5 80 0V150H0Z" fill="#8bc34a"/><path d="M0 140q80-30 170-5t150-10V150H0Z" fill="#6ba539"/>
  <path d="M36 128l10-30 10 30Z" fill="#3e7d2a"/><path d="M270 126l9-26 9 26Z" fill="#3e7d2a"/>
  <path d="M60 40q8-6 16 0M80 30q6-5 12 0" fill="none" stroke="#7a6a5c" stroke-width="2.5" stroke-linecap="round"/>
  <ellipse cx="250" cy="40" rx="22" ry="9" fill="#fff" opacity=".9"/><ellipse cx="236" cy="36" rx="12" ry="8" fill="#fff" opacity=".9"/>
</svg>`;

export const SCENE_MOON = `<svg class="scene" viewBox="0 0 320 150" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <g fill="#fff"><circle cx="40" cy="30" r="2"/><circle cx="90" cy="55" r="1.5"/><circle cx="230" cy="24" r="2"/><circle cx="285" cy="60" r="1.5"/><circle cx="200" cy="45" r="1.2"/></g>
  <circle cx="160" cy="66" r="30" fill="#ffe08a"/><circle cx="148" cy="52" r="5" fill="#f5cc5e"/><circle cx="174" cy="82" r="6" fill="#f5cc5e"/>
  <path d="M146 66q5-5 10 0M164 66q5-5 10 0" fill="none" stroke="#2b2350" stroke-width="3" stroke-linecap="round"/>
  <path d="M152 76q8 6 16 0" fill="none" stroke="#2b2350" stroke-width="3" stroke-linecap="round"/>
  <path d="M0 130q60-40 120-10t120-5 80 0V150H0Z" fill="#3b4f7a"/><path d="M0 140q80-30 170-5t150-10V150H0Z" fill="#2d3d63"/>
  <path d="M36 128l10-30 10 30Z" fill="#1f2b47"/><path d="M270 126l9-26 9 26Z" fill="#1f2b47"/>
</svg>`;

/** Jurnal cepat: pertanyaan singkat yang ditambahkan ke isi jurnal. */
export const PROMPTS = [
  { key: 'syukur', tag: '🙏 Bersyukur', title: 'Bersyukur hari ini', q: 'Apa yang bikin kamu senyum?', tone: 'rose', chip: 'Pribadi' },
  { key: 'niat', tag: '🎯 Niat besok', title: 'Niat besok', q: 'Mau fokus ke apa?', tone: 'lavender', chip: 'Diri sendiri' },
  { key: 'cerita', tag: '✨ Cerita kecil', title: 'Cerita kecil', q: 'Momen lucu / berkesan hari ini', tone: 'mint', chip: 'Keluarga' },
];

/* ---------- Agenda: maskot ngobrol ---------- */
export function mascotAgenda(opts, { moreHref = '', doneCount = 0, total = 0, info = '' } = {}) {
  const talk = mascotTalk(opts);
  return `
    <div class="section-head"><h2>Agenda hari ini</h2>${moreHref ? `<a href="${moreHref}">Lihat semua</a>` : ''}</div>
    <section class="talk">
      ${MASCOT_HOUSE}
      <div class="talk__bubble">
        <p>${talk.text}</p>
        ${talk.primary || talk.late.length ? `<div class="talk__actions">
          ${talk.primary ? `<button type="button" class="talk__btn" data-talk="${talk.primary.kind}" data-id="${esc(talk.primary.id || '')}">${talk.primary.label}</button>` : ''}
          ${talk.late.length ? '<button type="button" class="talk__btn talk__btn--late" data-talk="late">Lihat yang kelewat</button>' : ''}
        </div>` : ''}
        ${total ? `<div class="talk__bar" role="img" aria-label="${doneCount} dari ${total} selesai"><span style="width:${Math.round((doneCount / total) * 100)}%"></span></div>` : ''}
      </div>
    </section>
    ${talk.later.length ? `<p class="talk__label">Nanti</p><div class="later-tiles">${talk.later.map((x) => `<button type="button" class="later-tile" data-later="${x.kind}" data-id="${esc(x.id)}"><span>${esc(x.icon)}</span><b>${esc(x.top)}</b><small>${esc(x.label)}</small></button>`).join('')}</div>` : ''}
    ${info ? `<p class="small muted talk__info">${info}</p>` : ''}`;
}
