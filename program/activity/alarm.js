/**
 * Alarm iPhone untuk Activities.
 * Aplikasi web tidak bisa membunyikan alarm HP sendiri, jadi kegiatan yang dipilih
 * dikirim ke app Shortcuts (Pintasan) lewat link shortcuts://. Shortcut "Rumahku Alarm"
 * (dibuat sekali oleh pengguna) membuat alarm asli di app Clock.
 * Format teks yang dikirim: satu alarm per baris → "HH:MM Nama kegiatan".
 * Shortcut cukup 3 tindakan: Pisahkan Teks (baris baru) → Ulangi dengan Setiap →
 * Buat Alarm (waktu & label = Item Ulangi; iPhone membaca jamnya dari teks).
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

/** Teks untuk Shortcut: "05:30 Bangun" per baris. */
export const alarmText = (tasks) => tasks.map((t) => `${t.time} ${String(t.title).replace(/[\n\r]+/g, ' ').trim()}`).join('\n');
export const shortcutUrl = (text) => `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}&input=text&text=${encodeURIComponent(text)}`;

// Panduan bergambar (tiruan tampilan app Pintasan) — cukup 3 tindakan
const tok = (t) => `<span class="sc-tok">${t}</span>`;
const STEPS = `
  <div class="sc-guide">
    <div class="sc-step"><span class="sc-num">1</span>
      <div><b>Buat pintasan baru</b>
        <p>Buka app <b>Pintasan</b> (Shortcuts) → ketuk <b>+</b> di kanan atas → ketuk judul di atas → <b>Ganti Nama</b> → ketik persis:</p>
        <div class="sc-name">${SHORTCUT_NAME}</div>
      </div></div>

    <div class="sc-step"><span class="sc-num">2</span>
      <div><b>Tambah “Pisahkan Teks”</b>
        <p>Di kotak <b>Cari tindakan</b> (bawah) ketik <i>pisah</i> → pilih <b>Pisahkan Teks</b>. Ketuk kata biru pertama → pilih <b>Input Pintasan</b>.</p>
        <div class="sc-card"><span class="sc-ico sc-ico--y">≡</span><span>Pisahkan ${tok('Input Pintasan')} dengan ${tok('Baris Baru')}</span></div>
      </div></div>

    <div class="sc-step"><span class="sc-num">3</span>
      <div><b>Tambah “Ulangi dengan Setiap”</b>
        <p>Cari <i>ulangi</i> → pilih <b>Ulangi dengan Setiap</b>. Isinya otomatis.</p>
        <div class="sc-card"><span class="sc-ico sc-ico--g">↻</span><span>Ulangi dengan setiap item di ${tok('Teks Terpisah')}</span></div>
        <div class="sc-card sc-card--end">Akhiri Ulangi</div>
      </div></div>

    <div class="sc-step"><span class="sc-num">4</span>
      <div><b>Tambah “Buat Alarm” — di DALAM Ulangi</b>
        <p>Cari <i>alarm</i> → pilih <b>Buat Alarm</b>. Kalau kotaknya muncul di bawah “Akhiri Ulangi”, <b>tahan & geser ke atas</b> sampai berada di antara keduanya (menjorok ke dalam).</p>
        <p>Ketuk <b>waktu</b> → <b>Pilih Variabel</b> → ketuk ${tok('Item Ulangi')}. Ketuk <b>›</b> → <b>Label</b> → ${tok('Item Ulangi')} juga. Matikan <b>Tampilkan Saat Dijalankan</b>.</p>
        <div class="sc-card"><span class="sc-ico sc-ico--g">↻</span><span>Ulangi dengan setiap item di ${tok('Teks Terpisah')}</span></div>
        <div class="sc-card sc-card--in"><span class="sc-ico sc-ico--o">⏰</span><span>Buat alarm pada ${tok('Item Ulangi')} berlabel ${tok('Item Ulangi')}</span></div>
        <div class="sc-card sc-card--end">Akhiri Ulangi</div>
      </div></div>

    <div class="sc-step"><span class="sc-num">5</span>
      <div><b>Selesai → coba</b>
        <p>Ketuk <b>Selesai</b>. Kembali ke Rumahku → <b>⏰ Buat alarm di iPhone</b> → pilih <b>Selalu Izinkan</b> bila ditanya. Cek di app <b>Jam → Alarm</b>.</p>
      </div></div>
    <p class="muted small">Nama menu bisa sedikit beda tergantung bahasa & versi iPhone (Inggris: Split Text · Shortcut Input · Repeat with Each · Repeat Item · Create Alarm).</p>
  </div>`;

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
