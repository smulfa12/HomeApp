/**
 * Alarm iPhone untuk Activities.
 * Aplikasi web tidak bisa membunyikan alarm HP sendiri, jadi kegiatan yang dipilih
 * dikirim ke app Shortcuts (Pintasan) lewat link shortcuts://. Shortcut "Rumahku Alarm"
 * (dibuat sekali oleh pengguna) membuat alarm asli di app Clock.
 * Format teks yang dikirim: satu alarm per baris → "HH:MM|Nama kegiatan".
 */
import { openSheet, esc, toast } from '../../service/ui.service.js';
import { today, toISODate, dateLabel } from '../../service/format.service.js';

export const SHORTCUT_NAME = 'Rumahku Alarm';
const PICKS = 'alarm-picks'; // pilihan terakhir (per HP), berdasarkan nama kegiatan
const DEFAULT_PICK = /bangun|olahraga|stretching|jalan kaki|berangkat|kasur|tidur/i;

const readPicks = () => {
  try {
    const v = JSON.parse(localStorage.getItem(PICKS));
    return Array.isArray(v) ? new Set(v) : null;
  } catch {
    return null;
  }
};
const savePicks = (titles) => {
  try {
    localStorage.setItem(PICKS, JSON.stringify([...titles]));
  } catch {
    /* mode privat: abaikan */
  }
};

const nowHM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const tomorrow = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return toISODate(d);
};

/** Teks untuk Shortcut: "05:30|Bangun" per baris. */
export const alarmText = (tasks) => tasks.map((t) => `${t.time}|${String(t.title).replace(/[|\n\r]+/g, ' ').trim()}`).join('\n');
export const shortcutUrl = (text) => `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}&input=text&text=${encodeURIComponent(text)}`;

const STEPS = `
  <ol class="alarm-steps">
    <li>Buka app <b>Shortcuts</b> (Pintasan) → ketuk <b>+</b> → beri nama persis <b>${SHORTCUT_NAME}</b>.</li>
    <li>Tambah tindakan <b>Split Text</b> (Pisahkan Teks): pisahkan <b>Shortcut Input</b> (Input Pintasan) dengan <b>New Lines</b> (Baris Baru).</li>
    <li>Tambah <b>Repeat with Each</b> (Ulangi dengan Setiap) untuk hasil Split Text tadi.</li>
    <li>Di dalam Repeat: tambah <b>Split Text</b> lagi, pisahkan <b>Repeat Item</b> (Item Ulangi) dengan <b>Custom</b> → ketik <code>|</code></li>
    <li>Tambah <b>Get Item from List</b> (Dapatkan Item dari Daftar) → <b>First Item</b> dari Split Text langkah 4 (ini jamnya).</li>
    <li>Tambah <b>Get Item from List</b> lagi → <b>Last Item</b> dari Split Text langkah 4 (ini nama kegiatannya).</li>
    <li>Tambah <b>Create Alarm</b> (Buat Alarm, dari app Clock/Jam): Time = item langkah 5, Label = item langkah 6. Matikan <b>Show When Run</b> agar tidak ditanya tiap alarm.</li>
    <li>Selesai. Pertama kali dijalankan, iPhone minta izin — pilih <b>Always Allow</b> (Selalu Izinkan).</li>
  </ol>
  <p class="muted small">Nama menu bisa sedikit beda tergantung bahasa iPhone. Cukup dibuat sekali.</p>`;

/** Lembar pilih kegiatan → buat alarm di iPhone. */
export function openAlarmSheet(date, tasks) {
  const isToday = date === today();
  const now = nowHM();
  const timed = tasks.filter((t) => t.time && !t.done);
  const past = isToday ? timed.filter((t) => t.time <= now) : [];
  const list = timed.filter((t) => !past.includes(t));
  const saved = readPicks();
  const picked = new Set(list.filter((t) => (saved ? saved.has(t.title) : DEFAULT_PICK.test(t.title))).map((t) => t.id));
  const farAhead = date > tomorrow();

  const sheet = openSheet({
    title: '⏰ Pasang Alarm iPhone',
    body: `
      <div class="form" data-alarm>
        <p class="small">Kegiatan <b>${isToday ? 'hari ini' : date === tomorrow() ? 'besok' : dateLabel(date)}</b> yang dicentang akan dibuat jadi <b>alarm asli</b> di app Clock — tetap bunyi walau HP mode senyap.</p>
        ${farAhead ? '<p class="badge badge--warn">Alarm iPhone berbunyi pada jam itu yang terdekat (≤ 24 jam). Pasang malam sebelumnya ya.</p>' : ''}
        ${list.length
          ? `<div class="row between small"><span class="muted">${list.length} kegiatan berjam</span><span><button type="button" class="link" data-all>Pilih semua</button> · <button type="button" class="link" data-none>Kosongkan</button></span></div>
             <ul class="alarm-list">${list.map((t) => `
               <li><label class="switch-row"><input type="checkbox" data-pick="${t.id}" ${picked.has(t.id) ? 'checked' : ''} />
                 <span><b class="alarm-time">${t.time}</b> ${esc(t.icon || '⏰')} ${esc(t.title)}</span></label></li>`).join('')}</ul>`
          : '<p class="muted small">Tidak ada kegiatan berjam yang tersisa di tanggal ini.</p>'}
        ${past.length ? `<p class="muted small">${past.length} kegiatan yang jamnya sudah lewat tidak ditampilkan.</p>` : ''}
        <button class="btn btn--primary btn--block" data-go ${list.length ? '' : 'disabled'}>⏰ Buat alarm</button>
        <button class="btn btn--soft btn--block" data-copy ${list.length ? '' : 'disabled'}>📋 Copy daftar alarm</button>
        <details class="card alarm-help">
          <summary>📱 Pertama kali? Buat Shortcut "${SHORTCUT_NAME}" dulu</summary>
          ${STEPS}
        </details>
        <p class="muted small">Alarm sekali bunyi (tidak berulang). Pasang tiap malam untuk jadwal besok. Alarm lama bisa dihapus di app Clock.</p>
      </div>`,
  });

  const root = sheet.el.querySelector('[data-alarm]');
  const boxes = () => [...root.querySelectorAll('[data-pick]')];
  const chosen = () => list.filter((t) => boxes().find((b) => b.dataset.pick === t.id)?.checked);
  const refresh = () => {
    const n = chosen().length;
    const go = root.querySelector('[data-go]');
    go.textContent = n ? `⏰ Buat ${n} alarm di iPhone` : '⏰ Pilih kegiatan dulu';
    go.disabled = !n;
    root.querySelector('[data-copy]').disabled = !n;
  };
  boxes().forEach((b) => b.addEventListener('change', refresh));
  root.querySelector('[data-all]')?.addEventListener('click', () => (boxes().forEach((b) => (b.checked = true)), refresh()));
  root.querySelector('[data-none]')?.addEventListener('click', () => (boxes().forEach((b) => (b.checked = false)), refresh()));

  const remember = () => {
    // ingat pilihan per nama kegiatan (berlaku juga untuk hari lain)
    const keep = new Set(saved || []);
    list.forEach((t) => keep.delete(t.title));
    chosen().forEach((t) => keep.add(t.title));
    savePicks(keep);
  };

  root.querySelector('[data-go]').addEventListener('click', () => {
    const sel = chosen();
    if (!sel.length) return;
    remember();
    toast(`⏰ Membuka Shortcuts untuk ${sel.length} alarm…`);
    location.href = shortcutUrl(alarmText(sel));
  });
  root.querySelector('[data-copy]').addEventListener('click', async () => {
    const sel = chosen();
    const text = sel.map((t) => `${t.time} ${t.title}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast('📋 Daftar alarm disalin');
    } catch {
      toast('Gagal menyalin', 'error');
    }
  });
  refresh();
  return sheet;
}
