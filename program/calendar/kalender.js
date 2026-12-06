/**
 * Calendar — siklus menstruasi (catatan & prediksi), jurnal kesehatan harian,
 * dan jadwal olahraga / kegiatan (tersambung ke Activities).
 * Data siklus & jurnal bersifat pribadi per akun.
 */
import { pageHeader, esc, toast, openSheet, confirmDialog } from '../../service/ui.service.js';
import { today, dateLabel, monthLabel, addMonths, thisMonth } from '../../service/format.service.js';
import * as hl from '../../service/health.service.js';
import * as act from '../../service/activity.service.js';
import { can } from '../../service/access.service.js';

const DOW = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
export const EXERCISES = [
  ['🏃', 'Lari'], ['🚶', 'Jalan kaki'], ['🏋️', 'Gym'], ['🧘', 'Yoga'], ['🚴', 'Sepeda'], ['🏊', 'Renang'], ['🤸', 'Senam'], ['⚽', 'Olahraga bola'], ['🏸', 'Badminton'],
];
const EX_ICONS = new Set(EXERCISES.map(([i]) => i.replace(/️/g, '')));
const EX_WORDS = /olahraga|lari|jogging|gym|yoga|senam|renang|sepeda|jalan kaki|workout|fitness|badminton|futsal|pilates|zumba/i;
/** Kegiatan termasuk olahraga? (dari ikon atau judulnya) */
export const isExercise = (t) => EX_ICONS.has(String(t.icon || '').replace(/️/g, '')) || EX_WORDS.test(t.title || '');

const STATUS_TEXT = {
  period: ['🩸', 'Haid'],
  predicted: ['🌸', 'Perkiraan haid'],
  fertile: ['🌱', 'Masa subur (perkiraan)'],
  ovulation: ['🥚', 'Perkiraan ovulasi'],
};

/** Tanggal "YYYY-MM-DD" dari tahun, bulan (1–12), hari (boleh di luar bulan). */
const iso = (y, m, d) => {
  const t = new Date(y, m - 1, d);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};

export default {
  path: '/kalender',
  title: 'Calendar',
  render(el, params) {
    let month = /^\d{4}-\d{2}$/.test(params.m || '') ? params.m : sessionStorage.getItem('cal-month') || thisMonth();
    let selected = /^\d{4}-\d{2}-\d{2}$/.test(params.d || '') ? params.d : today();
    const withActs = can('kegiatan');

    const draw = () => {
      sessionStorage.setItem('cal-month', month);
      const preds = hl.predictions(8);
      const ct = hl.cycleToday();
      const [y, m] = month.split('-').map(Number);
      const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Senin = kolom pertama
      const cells = Array.from({ length: 42 }, (_, i) => iso(y, m, i - lead + 1));
      const days = cells.slice(35).every((d) => d.slice(0, 7) !== month) ? cells.slice(0, 35) : cells;

      el.innerHTML = `
        ${pageHeader({ title: 'Calendar', subtitle: 'Siklus, jurnal kesehatan & olahraga', emoji: '🗓️', tone: 'rose', back: '#/' })}
        ${statusCard(ct)}
        <section class="card cal">
          <div class="cal__nav">
            <button class="icon-btn icon-btn--sm" data-mon="-1" aria-label="Bulan sebelumnya">‹</button>
            <button class="cal__title" data-today title="Kembali ke hari ini">${monthLabel(month)}</button>
            <button class="icon-btn icon-btn--sm" data-mon="1" aria-label="Bulan berikutnya">›</button>
          </div>
          <div class="cal__grid">
            ${DOW.map((d) => `<span class="cal__dow">${d}</span>`).join('')}
            ${days.map((d) => cellHtml(d, preds)).join('')}
          </div>
          <div class="cal__legend">
            <span><i class="lg lg--period"></i>Haid</span><span><i class="lg lg--predicted"></i>Perkiraan</span>
            <span><i class="lg lg--fertile"></i>Masa subur</span><span><i class="lg lg--ovulation"></i>Ovulasi</span>
            ${withActs ? '<span><i class="lg lg--ex"></i>Olahraga</span>' : ''}
          </div>
        </section>
        <div data-day></div>
        ${historyCard()}
        <p class="muted small center">🔒 Data siklus & jurnal hanya bisa dilihat akun ini. Prediksi hanya perkiraan — bukan alat medis / kontrasepsi.</p>`;

      el.querySelectorAll('[data-mon]').forEach((b) => b.addEventListener('click', () => ((month = addMonths(month, Number(b.dataset.mon))), draw())));
      el.querySelector('[data-today]').addEventListener('click', () => ((month = thisMonth()), (selected = today()), draw()));
      el.querySelectorAll('[data-date]').forEach((c) =>
        c.addEventListener('click', () => {
          selected = c.dataset.date;
          if (selected.slice(0, 7) !== month) month = selected.slice(0, 7);
          draw();
          el.querySelector('[data-day]').scrollIntoView({ behavior: 'smooth', block: 'start' });
        })
      );
      el.querySelector('[data-setup]')?.addEventListener('submit', setup);
      el.querySelector('[data-profile]')?.addEventListener('click', editProfile);
      el.querySelector('[data-past]')?.addEventListener('click', () => editPeriod());
      el.querySelectorAll('.card [data-period-edit]').forEach((b) => b.addEventListener('click', () => editPeriod(hl.getPeriod(b.dataset.periodEdit))));
      drawDay();
    };

    /* ---------- Kartu status siklus ---------- */
    const statusCard = (ct) => {
      if (!ct) {
        const p = hl.getProfile();
        return `
          <form class="card cal-setup" data-setup autocomplete="off">
            <h2>🌸 Mulai lacak siklus</h2>
            <p class="muted small">Isi haid terakhir & siklus biasanya. Setelah beberapa bulan dicatat, prediksi otomatis memakai rata-rata riwayatmu.</p>
            <label class="field"><span>Haid terakhir mulai tanggal</span><input class="input" type="date" name="start" max="${today()}" required /></label>
            <div class="grid-2">
              <label class="field"><span>Panjang siklus (hari)</span><input class="input" type="number" name="cycle" min="15" max="60" value="${p.cycleLength}" /></label>
              <label class="field"><span>Lama haid (hari)</span><input class="input" type="number" name="len" min="1" max="14" value="${p.periodLength}" /></label>
            </div>
            <button class="btn btn--primary btn--block" type="submit">🌸 Mulai</button>
          </form>`;
      }
      const nextTxt = !ct.next
        ? '-'
        : ct.late
          ? `<b>terlambat ${-ct.daysToNext} hari</b> (perkiraan ${dateLabel(ct.next.start)})`
          : ct.daysToNext === 0 ? '<b>perkiraan mulai hari ini</b>' : `${dateLabel(ct.next.start)} · <b>${ct.daysToNext} hari lagi</b>`;
      return `
        <section class="hero-num tone-rose cal-status">
          <span>${ct.inPeriod ? '🩸 Sedang haid' : ct.fertileNow ? '🌱 Masa subur (perkiraan)' : '🌸 Siklus'}</span>
          <strong>Hari ke-${ct.cycleDay}</strong>
          <small>Haid berikutnya: ${nextTxt}</small>
          ${ct.fertile ? `<small>Masa subur: ${dateLabel(ct.fertile.fertileStart)} – ${dateLabel(ct.fertile.fertileEnd)} · ovulasi ~${dateLabel(ct.fertile.ovulation)}</small>` : ''}
          <small>Rata-rata siklus <b>${ct.cycleLength} hari</b>, haid ${ct.periodLength} hari · ${ct.fromHistory ? `dari ${ct.cycleCount} siklus terakhir` : 'dari pengaturan awal'} · <button type="button" class="link link--light" data-profile>⚙️ atur</button></small>
        </section>`;
    };

    /* ---------- Sel kalender ---------- */
    const cellHtml = (d, preds) => {
      const st = hl.dayStatus(d, preds);
      const j = hl.getJournal(d);
      const tasks = withActs ? act.tasksForDate(d) : [];
      const ex = tasks.filter(isExercise);
      const cls = ['cal__day', d.slice(0, 7) !== month ? 'is-out' : '', d === today() ? 'is-today' : '', d === selected ? 'is-selected' : '', st ? `st-${st}` : ''].join(' ');
      return `<button class="${cls}" data-date="${d}" aria-label="${dateLabel(d)}${st ? ` · ${STATUS_TEXT[st][1]}` : ''}">
        <span class="cal__num">${Number(d.slice(8))}</span>
        <span class="cal__marks">${j ? `<i class="cal__mood">${hl.moodIcon(j)}</i>` : ''}${ex.length ? `<i class="cal__ex ${ex.some((t) => t.done) ? 'is-done' : ''}"></i>` : ''}${tasks.length > ex.length ? '<i class="cal__act"></i>' : ''}</span>
      </button>`;
    };

    /* ---------- Detail hari terpilih ---------- */
    const drawDay = () => {
      const box = el.querySelector('[data-day]');
      const st = hl.dayStatus(selected);
      const per = hl.periodOn(selected);
      const ongoing = hl.ongoingPeriod();
      const j = hl.getJournal(selected);
      const tasks = withActs ? act.tasksForDate(selected) : [];
      const isPast = selected <= today();

      box.innerHTML = `
        <section class="card cal-dayc">
          <div class="card__head"><h2>${selected === today() ? 'Hari ini' : dateLabel(selected)}</h2>
            ${st ? `<span class="badge badge--${st === 'period' ? 'danger' : st === 'predicted' ? 'warn' : 'ok'}">${STATUS_TEXT[st][0]} ${STATUS_TEXT[st][1]}</span>` : ''}</div>

          <div class="cal-block">
            <h3>🩸 Siklus</h3>
            ${per
              ? `<p class="small">Haid hari ke-${hl.diffDays(per.startDate, selected) + 1} · mulai ${dateLabel(per.startDate)}${per.endDate ? ` s/d ${dateLabel(per.endDate)}` : ' (belum diakhiri)'}</p>
                 <div class="row gap-sm">
                   ${!per.endDate && isPast ? `<button class="btn btn--soft grow" data-end="${per.id}">✅ Haid selesai tgl ini</button>` : ''}
                   <button class="btn btn--soft" data-period-edit="${per.id}">✏️ Ubah</button>
                 </div>`
              : isPast
                ? `<button class="btn btn--soft btn--block" data-start>🩸 Catat mulai haid tgl ini</button>
                   ${ongoing && selected > ongoing.startDate ? `<button class="btn btn--soft btn--block" data-end="${ongoing.id}">✅ Haid (mulai ${dateLabel(ongoing.startDate)}) selesai tgl ini</button>` : ''}`
                : `<p class="muted small">${st ? STATUS_TEXT[st][1] : 'Tidak ada perkiraan haid di tanggal ini.'}</p>`}
          </div>

          <div class="cal-block">
            <div class="card__head"><h3>📝 Jurnal kesehatan</h3>${j ? '<button class="link small" data-journal>✏️ Ubah</button>' : ''}</div>
            ${j ? journalView(j) : isPast ? `<button class="btn btn--primary btn--block" data-journal>✍️ Tulis jurnal ${selected === today() ? 'hari ini' : 'tanggal ini'}</button>` : '<p class="muted small">Jurnal bisa diisi pada hari itu.</p>'}
          </div>

          ${withActs ? `
          <div class="cal-block">
            <div class="card__head"><h3>🏃 Olahraga & kegiatan</h3><a class="link small" href="#/kegiatan">Activities ›</a></div>
            ${tasks.length
              ? `<ul class="cal-tasks">${tasks.map((t) => `
                  <li class="${t.done ? 'is-done' : ''} ${isExercise(t) ? 'is-ex' : ''}">
                    <button class="cal-check" data-toggle="${t.id}" ${isPast ? '' : 'disabled'} aria-label="Tandai ${esc(t.title)}">${t.done ? '✓' : ''}</button>
                    <span>${esc(t.icon || '✅')} <b>${esc(t.title)}</b>${t.time ? ` <small class="muted">${t.time}</small>` : ''}${isExercise(t) ? ' <span class="badge badge--ok">olahraga</span>' : ''}${t.note ? `<small class="muted"> · ${esc(t.note)}</small>` : ''}</span>
                  </li>`).join('')}</ul>`
              : '<p class="muted small">Belum ada kegiatan di tanggal ini.</p>'}
            <button class="btn btn--soft btn--block" data-exercise>➕ Jadwal olahraga</button>
          </div>` : ''}
        </section>`;

      box.querySelector('[data-start]')?.addEventListener('click', () => run(() => hl.startPeriod(selected), '🩸 Haid dicatat'));
      box.querySelectorAll('[data-end]').forEach((b) => b.addEventListener('click', () => run(() => hl.endPeriod(b.dataset.end, selected), '✅ Haid selesai dicatat')));
      box.querySelectorAll('[data-period-edit]').forEach((b) => b.addEventListener('click', () => editPeriod(hl.getPeriod(b.dataset.periodEdit))));
      box.querySelectorAll('[data-journal]').forEach((b) => b.addEventListener('click', () => editJournal(j)));
      box.querySelectorAll('[data-toggle]').forEach((b) =>
        b.addEventListener('click', () => {
          const done = act.toggleDone(b.dataset.toggle, selected);
          toast(done ? '✅ Selesai' : 'Dibatalkan');
          draw();
        })
      );
      box.querySelector('[data-exercise]')?.addEventListener('click', addExercise);
    };

    const run = (fn, msg) => {
      try {
        fn();
        toast(msg);
        draw();
      } catch (err) {
        toast(err.message, 'error');
      }
    };

    /* ---------- Tampilan jurnal ---------- */
    const journalView = (j) => {
      const scales = hl.SCALES.filter((s) => j[s.key] !== '' && j[s.key] != null);
      return `
        ${scales.length ? `<div class="jr-scales">${scales.map((s) => {
          const v = Number(j[s.key]);
          const good = s.good === 'high' ? v >= 4 : v <= 2;
          const bad = s.good === 'high' ? v <= 2 : v >= 4;
          return `<div class="jr-scale ${good ? 'is-good' : bad ? 'is-bad' : ''}"><span>${s.icons[v - 1]}</span><small>${s.label}</small><b>${v}/5</b></div>`;
        }).join('')}</div>` : ''}
        ${(j.feelings || []).length ? `<div class="chips chips--wrap">${j.feelings.map((f) => `<span class="chip">${(hl.FEELINGS.find(([, n]) => n === f) || ['•'])[0]} ${esc(f)}</span>`).join('')}</div>` : ''}
        ${j.description ? `<p class="small jr-text">${esc(j.description)}</p>` : ''}
        ${j.note ? `<p class="small muted">📌 ${esc(j.note)}</p>` : ''}`;
    };

    /* ---------- Form jurnal ---------- */
    const editJournal = (j) => {
      const val = { ...(j || {}), feelings: [...(j?.feelings || [])] };
      const sheet = openSheet({
        title: `📝 Jurnal · ${dateLabel(selected)}`,
        body: `
          <form class="form" data-jr autocomplete="off">
            <div class="field"><span>Apa yang kamu rasakan hari ini?</span>
              <div class="chips chips--wrap">${hl.FEELINGS.map(([i, n]) => `<button type="button" class="chip ${val.feelings.includes(n) ? 'chip--on' : ''}" data-feel="${esc(n)}">${i} ${esc(n)}</button>`).join('')}</div>
            </div>
            ${hl.SCALES.map((s) => `
              <div class="field jr-field"><span>${s.label}</span>
                <div class="jr-pick" data-scale="${s.key}">
                  ${s.icons.map((ic, i) => `<button type="button" class="${Number(val[s.key]) === i + 1 ? 'on' : ''}" data-v="${i + 1}" aria-label="${s.label} ${i + 1}">${ic}<small>${i + 1}</small></button>`).join('')}
                </div>
                <small class="muted jr-ends"><span>${s.ends[0]}</span><span>${s.ends[1]}</span></small>
              </div>`).join('')}
            <label class="field"><span>Gimana rasanya hari ini?</span><textarea class="input" name="description" rows="3" maxlength="1000" placeholder="Ceritakan singkat yang kamu rasakan…">${esc(val.description || '')}</textarea></label>
            <label class="field"><span>Catatan</span><textarea class="input" name="note" rows="2" maxlength="500" placeholder="cth. minum obat, tidur jam berapa, pemicu…">${esc(val.note || '')}</textarea></label>
            <button class="btn btn--primary btn--block" type="submit">💾 Simpan Jurnal</button>
            ${j ? '<button type="button" class="btn btn--danger-soft btn--block" data-jdel>🗑️ Hapus Jurnal</button>' : ''}
          </form>`,
      });
      const f = sheet.el.querySelector('[data-jr]');
      f.querySelectorAll('[data-feel]').forEach((b) =>
        b.addEventListener('click', () => {
          const n = b.dataset.feel;
          val.feelings = val.feelings.includes(n) ? val.feelings.filter((x) => x !== n) : [...val.feelings, n];
          b.classList.toggle('chip--on', val.feelings.includes(n));
        })
      );
      f.querySelectorAll('[data-scale]').forEach((row) =>
        row.querySelectorAll('[data-v]').forEach((b) =>
          b.addEventListener('click', () => {
            const key = row.dataset.scale;
            val[key] = Number(val[key]) === Number(b.dataset.v) ? '' : Number(b.dataset.v); // ketuk lagi = kosongkan
            row.querySelectorAll('[data-v]').forEach((x) => x.classList.toggle('on', Number(x.dataset.v) === Number(val[key])));
          })
        )
      );
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          hl.saveJournal({ ...val, id: j?.id, date: selected, description: f.description.value, note: f.note.value });
          sheet.close();
          toast('📝 Jurnal disimpan');
          draw();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
      f.querySelector('[data-jdel]')?.addEventListener('click', async () => {
        if (!(await confirmDialog('Hapus jurnal tanggal ini?', { okText: 'Hapus', danger: true }))) return;
        hl.deleteJournal(j.id);
        sheet.close();
        toast('Jurnal dihapus');
        draw();
      });
    };

    /* ---------- Jadwal olahraga → Activities ---------- */
    const addExercise = () => {
      const [yy, mm, dd] = selected.split('-').map(Number);
      let kind = EXERCISES[0];
      let days = [new Date(yy, mm - 1, dd).getDay()];
      const sheet = openSheet({
        title: '🏃 Jadwal Olahraga',
        body: `
          <form class="form" data-ex autocomplete="off">
            <div class="chips chips--wrap">${EXERCISES.map(([i, n], k) => `<button type="button" class="chip ${k === 0 ? 'chip--on' : ''}" data-kind="${k}">${i} ${n}</button>`).join('')}</div>
            <div class="grid-2">
              <label class="field"><span>Jam</span><input class="input" type="time" name="time" value="06:00" /></label>
              <label class="field"><span>Durasi / target</span><input class="input" name="note" maxlength="60" placeholder="cth. 30 menit, 5 km" /></label>
            </div>
            <label class="switch-row"><input type="checkbox" name="repeat" checked /> <span>Rutin setiap minggu (mulai ${dateLabel(selected)})</span></label>
            <div class="chips chips--wrap" data-days>${act.DAY_SHORT.map((d, i) => `<button type="button" class="chip ${days.includes(i) ? 'chip--on' : ''}" data-day="${i}">${d}</button>`).join('')}</div>
            <p class="muted small">Masuk ke Activities sebagai kegiatan dengan checklist harian.</p>
            <button class="btn btn--primary btn--block" type="submit">💾 Simpan Jadwal</button>
          </form>`,
      });
      const f = sheet.el.querySelector('[data-ex]');
      f.querySelectorAll('[data-kind]').forEach((b) =>
        b.addEventListener('click', () => {
          kind = EXERCISES[Number(b.dataset.kind)];
          f.querySelectorAll('[data-kind]').forEach((x) => x.classList.toggle('chip--on', x === b));
        })
      );
      f.querySelectorAll('[data-day]').forEach((b) =>
        b.addEventListener('click', () => {
          const d = Number(b.dataset.day);
          days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
          b.classList.toggle('chip--on', days.includes(d));
        })
      );
      f.repeat.addEventListener('change', () => f.querySelector('[data-days]').classList.toggle('hidden', !f.repeat.checked));
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          act.saveTodo({ title: kind[1], icon: kind[0], time: f.time.value, date: selected, repeat: f.repeat.checked ? 'weekly' : 'none', days, note: f.note.value });
          sheet.close();
          toast(`🏃 Jadwal ${kind[1]} masuk ke Activities`);
          draw();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    };

    /* ---------- Pengaturan & riwayat siklus ---------- */
    const setup = (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        hl.saveProfile({ cycleLength: f.cycle.value, periodLength: f.len.value });
        hl.savePeriod({ startDate: f.start.value, endDate: hl.addDays(f.start.value, Number(f.len.value) - 1) });
        toast('🌸 Siklus mulai dilacak');
        draw();
      } catch (err) {
        toast(err.message, 'error');
      }
    };

    const editProfile = () => {
      const p = hl.getProfile();
      const sheet = openSheet({
        title: '⚙️ Pengaturan siklus',
        body: `
          <form class="form" data-prof>
            <p class="muted small">Dipakai bila riwayat belum cukup. Setelah ada riwayat, prediksi memakai rata-rata 6 siklus terakhir.</p>
            <div class="grid-2">
              <label class="field"><span>Panjang siklus (hari)</span><input class="input" type="number" name="cycle" min="15" max="60" value="${p.cycleLength}" /></label>
              <label class="field"><span>Lama haid (hari)</span><input class="input" type="number" name="len" min="1" max="14" value="${p.periodLength}" /></label>
            </div>
            <button class="btn btn--primary btn--block" type="submit">💾 Simpan</button>
          </form>`,
      });
      sheet.el.querySelector('[data-prof]').addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          hl.saveProfile({ cycleLength: e.target.cycle.value, periodLength: e.target.len.value });
          sheet.close();
          toast('⚙️ Disimpan');
          draw();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    };

    const editPeriod = (p = null) => {
      const sheet = openSheet({
        title: p ? '✏️ Ubah catatan haid' : '🩸 Catat haid sebelumnya',
        body: `
          <form class="form" data-per autocomplete="off">
            <div class="grid-2">
              <label class="field"><span>Mulai</span><input class="input" type="date" name="start" value="${p?.startDate || ''}" max="${today()}" required /></label>
              <label class="field"><span>Selesai</span><input class="input" type="date" name="end" value="${p?.endDate || ''}" max="${today()}" /></label>
            </div>
            <div class="segmented" data-flow>${['ringan', 'sedang', 'banyak'].map((fl) => `<button type="button" data-f="${fl}" class="${p?.flow === fl ? 'on' : ''}">${fl === 'ringan' ? '💧' : fl === 'sedang' ? '💧💧' : '💧💧💧'} ${fl}</button>`).join('')}</div>
            <label class="field"><span>Catatan</span><input class="input" name="note" maxlength="100" value="${esc(p?.note || '')}" placeholder="cth. nyeri hari pertama" /></label>
            <button class="btn btn--primary btn--block" type="submit">💾 Simpan</button>
            ${p ? '<button type="button" class="btn btn--danger-soft btn--block" data-pdel>🗑️ Hapus</button>' : ''}
          </form>`,
      });
      const f = sheet.el.querySelector('[data-per]');
      let flow = p?.flow || '';
      f.querySelectorAll('[data-f]').forEach((b) =>
        b.addEventListener('click', () => {
          flow = flow === b.dataset.f ? '' : b.dataset.f;
          f.querySelectorAll('[data-f]').forEach((x) => x.classList.toggle('on', x.dataset.f === flow));
        })
      );
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          hl.savePeriod({ id: p?.id, startDate: f.start.value, endDate: f.end.value, flow, note: f.note.value });
          sheet.close();
          toast('🩸 Disimpan');
          draw();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
      f.querySelector('[data-pdel]')?.addEventListener('click', async () => {
        if (!(await confirmDialog('Hapus catatan haid ini?', { okText: 'Hapus', danger: true }))) return;
        hl.deletePeriod(p.id);
        sheet.close();
        toast('Catatan dihapus');
        draw();
      });
    };

    const historyCard = () => {
      const list = hl.listPeriods().reverse();
      if (!list.length) return '';
      const s = hl.stats();
      const lenOf = (p) => s.cycles.find((c) => c.start === p.startDate)?.length;
      return `
        <section class="card">
          <div class="card__head"><h2>📊 Riwayat siklus</h2><button class="link small" data-past>➕ Catat haid sebelumnya</button></div>
          ${s.fromHistory ? `<p class="muted small">Rata-rata ${s.cycleLength} hari (terpendek ${s.shortest}, terpanjang ${s.longest}) · haid ${s.periodLength} hari</p>` : '<p class="muted small">Catat haid bulan-bulan sebelumnya supaya prediksi memakai rata-rata siklusmu.</p>'}
          <ul class="mini-list">${list.slice(0, 12).map((p) => `
            <li><button class="link-row" data-period-edit="${p.id}"><span>🩸 ${dateLabel(p.startDate)}${p.endDate ? ` – ${dateLabel(p.endDate)}` : ''}<small>${p.endDate ? `${hl.diffDays(p.startDate, p.endDate) + 1} hari haid` : 'belum diakhiri'}${p.flow ? ` · ${p.flow}` : ''}</small></span>
              <span class="muted small">${lenOf(p) ? `siklus ${lenOf(p)} hari` : ''} ›</span></button></li>`).join('')}</ul>
        </section>`;
    };

    draw();
  },
};
