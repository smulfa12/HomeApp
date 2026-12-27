/**
 * Calendar — dua tab:
 *  🗓️ Kalender: ringkasan siklus & olahraga hari ini, kalender bulan, lalu
 *     baris ringkas untuk hari terpilih (olahraga, tidur, jurnal, siklus);
 *     ketuk baris → panel detail / form.
 *  🥗 Diet: program diet & monitoring (lihat diet.js).
 * Data siklus, jurnal & diet bersifat pribadi per akun.
 */
import { pageHeader, esc, toast, openSheet, confirmDialog } from '../../service/ui.service.js';
import { today, dateLabel, monthLabel, addMonths, thisMonth } from '../../service/format.service.js';
import * as hl from '../../service/health.service.js';
import * as act from '../../service/activity.service.js';
import { isExercise } from '../../service/activity.service.js';
import { can } from '../../service/access.service.js';
import { dietTab } from './diet.js';
import { exercisesOn, exerciseSheet, editExercise } from './exercise-sheet.js';
import * as care from '../../service/care.service.js';
import { careTile, careRows, careSheet } from './care.js';
import { isLucu, habitCard, MOODS, moodFace, SCENE_SUN, SCENE_MOON, PROMPTS } from '../shared/lucu.js';

const DOW = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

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
const DAY_LONG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const dayTitle = (d) => `${DAY_LONG[new Date(d + 'T00:00:00').getDay()]}, ${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}`;
const dMon = (d) => `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}`;

export default {
  path: '/kalender',
  title: 'Calendar',
  render(el, params) {
    let month = /^\d{4}-\d{2}$/.test(params.m || '') ? params.m : sessionStorage.getItem('cal-month') || thisMonth();
    let selected = /^\d{4}-\d{2}-\d{2}$/.test(params.d || '') ? params.d : today();
    let tab = ['diet', 'kalender', 'jurnal'].includes(params.tab) ? params.tab : sessionStorage.getItem('cal-tab') || 'kalender';
    if (tab === 'jurnal' && !isLucu()) tab = 'kalender';
    const withActs = can('kegiatan');

    const draw = () => {
      sessionStorage.setItem('cal-tab', tab);
      el.innerHTML = `
        ${pageHeader({ title: 'Calendar', subtitle: 'Siklus, jurnal, olahraga & diet', emoji: '🗓️', tone: 'rose', back: '' })}
        <div class="cal-tabs" role="tablist">
          <button role="tab" class="${tab === 'kalender' ? 'on' : ''}" aria-selected="${tab === 'kalender'}" data-tab="kalender">🗓️ Kalender</button>
          ${isLucu() ? `<button role="tab" class="${tab === 'jurnal' ? 'on' : ''}" aria-selected="${tab === 'jurnal'}" data-tab="jurnal">📝 Jurnal</button>` : ''}
          <button role="tab" class="${tab === 'diet' ? 'on' : ''}" aria-selected="${tab === 'diet'}" data-tab="diet">🥗 Diet</button>
        </div>
        <div data-tabbox class="stack"></div>`;
      el.querySelectorAll('[data-tab]').forEach((b) =>
        b.addEventListener('click', () => {
          if (tab === b.dataset.tab) return;
          tab = b.dataset.tab;
          draw();
        })
      );
      const box = el.querySelector('[data-tabbox]');
      if (tab === 'diet') dietTab(box, { redraw: draw });
      else if (tab === 'jurnal') drawJournal(box);
      else drawCalendar(box);
    };

    /* =================== Tab Jurnal (gaya Lucu) =================== */
    const DOWS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    const shiftDay = (d, n) => {
      const x = new Date(`${d}T12:00:00`);
      x.setDate(x.getDate() + n);
      return iso(x.getFullYear(), x.getMonth() + 1, x.getDate());
    };
    const journalStreak = () => {
      let d = hl.getJournal(today()) ? today() : shiftDay(today(), -1);
      let n = 0;
      while (hl.getJournal(d) && n < 365) {
        n++;
        d = shiftDay(d, -1);
      }
      return n;
    };
    const quickSave = (patch) => {
      const j = hl.getJournal(selected);
      hl.saveJournal({ ...(j || {}), id: j?.id, date: selected, ...patch });
    };
    const drawJournal = (box) => {
      if (selected > today()) selected = today();
      const j = hl.getJournal(selected);
      const isToday = selected === today();
      const dow = (new Date(`${selected}T12:00:00`).getDay() + 6) % 7;
      const monday = shiftDay(selected, -dow);
      const week = Array.from({ length: 7 }, (_, i) => shiftDay(monday, i));
      const h = new Date().getHours();
      const night = isToday && h >= 18;
      const [title, sub] = !isToday
        ? [`Jurnal ${dateLabel(selected)}`, j ? 'Sudah diisi. Ketuk untuk lihat atau ubah.' : 'Belum diisi. Masih bisa ditulis sekarang.']
        : j
          ? ['Jurnal hari ini sudah diisi! 🎉', 'Mau menambah cerita? Ketuk tombol di bawah.']
          : h < 11
            ? ['Ayo mulai harimu!', 'Tulis satu hal kecil untuk pagi ini.']
            : night
              ? ['Waktunya refleksi malam', 'Gimana harimu? Ceritakan sedikit ya.']
              : ['Gimana harimu sejauh ini?', 'Tulis satu hal kecil yang kamu rasakan.'];
      const streak = journalStreak();
      const desc = j?.description || '';
      box.innerHTML = `
        <nav class="week-strip week-strip--journal" aria-label="Pilih hari">${week.map((d) => {
          const jj = hl.getJournal(d);
          const future = d > today();
          return `<button type="button" data-jday="${d}" class="${d === selected ? 'on' : ''}" ${future ? 'disabled' : ''} ${d === selected ? 'aria-current="date"' : ''}><small>${DOWS[new Date(`${d}T12:00:00`).getDay()]}</small><b>${Number(d.slice(8))}</b><i>${jj ? hl.moodIcon(jj) : ''}</i></button>`;
        }).join('')}</nav>

        <section class="day-hero ${night ? 'day-hero--night' : ''}">
          <div class="day-hero__tx"><h2>${title}</h2><p>${sub}</p>
            <button type="button" class="day-hero__btn" data-jwrite>${j ? '📖 Lihat / ubah jurnal' : '✏️ Tulis jurnal'}</button></div>
          ${night ? SCENE_MOON : SCENE_SUN}
        </section>

        <section class="card mood-card">
          <h2>Perasaanmu ${isToday ? 'hari ini' : 'hari itu'}?</h2>
          <div class="mood-row" role="radiogroup" aria-label="Suasana hati">${MOODS.map((m) => `
            <button type="button" role="radio" aria-checked="${Number(j?.mood) === m.v}" class="${Number(j?.mood) === m.v ? 'on' : ''}" data-mood="${m.v}">${moodFace(m)}<span>${m.label}</span></button>`).join('')}
          </div>
          ${streak ? `<p class="mood-card__streak">🔥 ${streak} hari berturut-turut nulis jurnal</p>` : ''}
        </section>

        <div class="section-head"><h2>Jurnal cepat</h2><a href="#/kalender/laporan">Laporan</a></div>
        <div class="quick-journal">${PROMPTS.map((p) => {
          const done = desc.includes(`${p.tag}:`);
          return `<button type="button" class="qj tone-${p.tone}" data-prompt="${p.key}"><b>${p.title}</b><small>${p.q}</small><span>${done ? '✓ Sudah diisi' : p.chip}</span></button>`;
        }).join('')}</div>`;

      box.querySelectorAll('[data-jday]').forEach((b) => b.addEventListener('click', () => ((selected = b.dataset.jday), draw())));
      box.querySelector('[data-jwrite]').addEventListener('click', () => (j ? journalSheet(j) : editJournal(null)));
      box.querySelectorAll('[data-mood]').forEach((b) =>
        b.addEventListener('click', () => {
          const v = Number(b.dataset.mood);
          try {
            if (Number(j?.mood) === v && j) {
              // ketuk lagi = batalkan; jurnal yang isinya cuma perasaan ini ikut dihapus
              try {
                quickSave({ mood: '' });
              } catch {
                hl.deleteJournal(j.id);
              }
              toast('Perasaan dibatalkan');
            } else {
              quickSave({ mood: v });
              toast(`${MOODS.find((m) => m.v === v).label}, tercatat di jurnal`);
            }
          } catch (err) {
            toast(err.message, 'error');
          }
          draw();
        })
      );
      box.querySelectorAll('[data-prompt]').forEach((b) =>
        b.addEventListener('click', () => {
          const p = PROMPTS.find((x) => x.key === b.dataset.prompt);
          const line = desc.split('\n').find((l) => l.startsWith(`${p.tag}:`)) || '';
          const sheet = openSheet({
            title: `${p.tag} · ${dateLabel(selected)}`,
            body: `<form class="form" data-qj><label class="field"><span>${esc(p.q)}</span>
              <textarea class="input" name="t" rows="4" maxlength="500" placeholder="Tulis singkat saja…">${esc(line.slice(p.tag.length + 1).trim())}</textarea></label>
              <button class="btn btn--primary btn--block" type="submit">💾 Simpan</button></form>`,
          });
          const f = sheet.el.querySelector('[data-qj]');
          f.t.focus();
          f.addEventListener('submit', (e) => {
            e.preventDefault();
            const text = f.t.value.trim();
            const rest = desc.split('\n').filter((l) => l && !l.startsWith(`${p.tag}:`));
            const next = [...rest, ...(text ? [`${p.tag}: ${text}`] : [])].join('\n');
            try {
              quickSave({ description: next });
              sheet.close();
              toast('📝 Tersimpan di jurnal');
              draw();
            } catch (err) {
              toast(err.message, 'error');
            }
          });
        })
      );
    };

    /* =================== Tab Kalender =================== */
    let careOn = false; // ada langkah ritual skincare
    const drawCalendar = (box) => {
      sessionStorage.setItem('cal-month', month);
      const preds = hl.predictions(8);
      const ct = hl.cycleToday();
      const [y, m] = month.split('-').map(Number);
      const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Senin = kolom pertama
      const cells = Array.from({ length: 42 }, (_, i) => iso(y, m, i - lead + 1));
      const days = cells.slice(35).every((d) => d.slice(0, 7) !== month) ? cells.slice(0, 35) : cells;
      careOn = care.hasSetup();

      box.innerHTML = `
        ${withActs && isLucu() ? habitCard() : ''}
        <section class="cal-tiles ${withActs ? 'cal-tiles--three' : ''}">
          ${cycleTile(ct)}
          ${withActs ? exerciseTile() : ''}
          ${careTile()}
        </section>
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
            <span><i class="lg lg--fertile"></i>Subur</span>
            ${withActs ? '<span><i class="lg lg--ex"></i>Olahraga</span>' : ''}
            ${careOn ? '<span><i class="lg lg--care"></i>Skincare lengkap</span>' : ''}
          </div>
        </section>
        ${dayCard()}
        <section class="cal-more">
          ${withActs ? '<a href="#/kegiatan">✅<span>Semua kegiatan<small>jadwal harian & rutin</small></span></a>' : ''}
          ${withActs ? '<a href="#/kalender/olahraga">📅<span>Jadwal olahraga<small>per minggu</small></span></a>' : ''}
          <a href="#/kalender/skincare">🧴<span>Jadwal skincare<small>${careOn && care.streak() ? `🔥 ${care.streak()} hari beruntun` : 'ritual pagi & malam'}</small></span></a>
          <button type="button" data-history>🩸<span>Riwayat siklus<small>${hl.listPeriods().length ? `${Math.min(hl.listPeriods().length, 12)} catatan terakhir` : 'catat haid sebelumnya'}</small></span></button>
          <a href="#/kalender/laporan" class="cal-more__wide">📋<span>Laporan jurnal<small>copy untuk dianalisa AI</small></span></a>
        </section>
        <p class="muted small center">🔒 Data siklus & jurnal hanya bisa dilihat akun ini. Prediksi hanya perkiraan — bukan alat medis / kontrasepsi.</p>`;

      box.querySelectorAll('[data-mon]').forEach((b) => b.addEventListener('click', () => ((month = addMonths(month, Number(b.dataset.mon))), draw())));
      box.querySelector('[data-today]').addEventListener('click', () => ((month = thisMonth()), (selected = today()), draw()));
      box.querySelectorAll('[data-date]').forEach((c) =>
        c.addEventListener('click', () => {
          selected = c.dataset.date;
          if (selected.slice(0, 7) !== month) month = selected.slice(0, 7);
          draw();
          el.querySelector('[data-daycard]')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        })
      );
      box.querySelector('[data-cycle-tile]').addEventListener('click', () => (ct ? cycleSheet(ct) : setupSheet()));
      box.querySelector('[data-ex-tile]')?.addEventListener('click', () => {
        const t = exercisesOn(today())[0];
        if (t) openExercise(t, today());
        else location.hash = '#/kalender/olahraga';
      });
      box.querySelector('[data-history]').addEventListener('click', historySheet);
      box.querySelector('[data-care-tile]').addEventListener('click', () => {
        if (care.hasSetup()) careSheet(today(), care.currentSlot(), { onChange: draw });
        else location.hash = '#/kalender/skincare';
      });
      box.querySelectorAll('[data-care-open]').forEach((b) => b.addEventListener('click', () => careSheet(selected, b.dataset.careOpen, { onChange: draw })));
      // baris hari terpilih
      box.querySelectorAll('[data-ex-open]').forEach((b) => b.addEventListener('click', () => openExercise(exercisesOn(selected).find((t) => t.id === b.dataset.exOpen), selected)));
      box.querySelectorAll('[data-toggle]').forEach((b) =>
        b.addEventListener('click', () => {
          const done = act.toggleDone(b.dataset.toggle, selected);
          toast(done ? '✅ Selesai' : 'Dibatalkan');
          draw();
        })
      );
      box.querySelector('[data-ex-add]')?.addEventListener('click', () => editExercise(null, { date: selected, onDone: draw }));
      box.querySelector('[data-sleep-open]')?.addEventListener('click', sleepSheet);
      box.querySelector('[data-journal-open]')?.addEventListener('click', () => {
        const j = hl.getJournal(selected);
        if (j) journalSheet(j);
        else editJournal(null);
      });
      box.querySelector('[data-cycle-open]').addEventListener('click', dayCycleSheet);
    };

    /* ---------- Kotak ringkas ---------- */
    const cycleTile = (ct) => {
      if (!ct) {
        return `<button class="cal-tile tone-rose" data-cycle-tile><span class="cal-tile__go">›</span><small>🌸 SIKLUS</small><b>Mulai lacak</b><span>Isi haid terakhir untuk prediksi</span></button>`;
      }
      const next = !ct.next ? '' : ct.late ? `terlambat ${-ct.daysToNext} hari` : ct.daysToNext === 0 ? 'perkiraan mulai hari ini' : `haid ±${ct.daysToNext} hari lagi (${dMon(ct.next.start)})`;
      return `<button class="cal-tile tone-rose" data-cycle-tile><span class="cal-tile__go">›</span>
        <small>${ct.inPeriod ? '🩸 SEDANG HAID' : ct.fertileNow ? '🌱 MASA SUBUR' : '🌸 SIKLUS'}</small>
        <b>Hari ke-${ct.cycleDay}</b><span>${next}</span></button>`;
    };
    const exerciseTile = () => {
      const list = exercisesOn(today());
      const t = list[0];
      return `<button class="cal-tile tone-sky" data-ex-tile><span class="cal-tile__go">›</span>
        <small>🏋️ OLAHRAGA HARI INI</small>
        ${t ? `<b>${esc(t.title.split(' + ')[0])}</b><span>${t.time ? `${t.time} · ` : ''}${t.done ? '✅ selesai' : '○ belum'}${list.length > 1 ? ` · +${list.length - 1} lagi` : ''}</span>` : '<b>Libur</b><span>Lihat jadwal minggu ini</span>'}
      </button>`;
    };

    /* ---------- Sel kalender ---------- */
    const cellHtml = (d, preds) => {
      const st = hl.dayStatus(d, preds);
      const j = hl.getJournal(d);
      const ex = withActs ? exercisesOn(d) : [];
      const cls = ['cal__day', d.slice(0, 7) !== month ? 'is-out' : '', d === today() ? 'is-today' : '', d === selected ? 'is-selected' : '', st ? `st-${st}` : ''].join(' ');
      return `<button class="${cls}" data-date="${d}" aria-label="${dateLabel(d)}${st ? ` · ${STATUS_TEXT[st][1]}` : ''}">
        <span class="cal__num">${Number(d.slice(8))}</span>
        <span class="cal__marks">${j ? `<i class="cal__mood">${hl.moodIcon(j)}</i>` : ''}${ex.length ? `<i class="cal__ex ${ex.every((t) => t.done) ? 'is-done' : ''}"></i>` : ''}${careOn && d <= today() && care.dayProgress(d).all ? '<i class="cal__care"></i>' : ''}</span>
      </button>`;
    };

    /* ---------- Hari terpilih: baris ringkas ---------- */
    const dayCard = () => {
      const st = hl.dayStatus(selected);
      const per = hl.periodOn(selected);
      const j = hl.getJournal(selected);
      const isPast = selected <= today();
      const tasks = withActs ? exercisesOn(selected) : [];
      const others = withActs ? act.tasksForDate(selected).filter((t) => !isExercise(t)) : [];
      const sleepTxt = () => {
        if (!j?.wakeTime && !j?.sleepTime) return ['Bangun & tidur', 'belum dicatat'];
        const tg = hl.sleepTargets(selected, withActs ? act.tasksForDate : null);
        const dw = hl.wakeDiff(j.wakeTime, tg.wake);
        const dur = hl.sleepDuration(selected);
        return [`${j.wakeTime ? `Bangun ${j.wakeTime}` : ''}${j.wakeTime && j.sleepTime ? ' · ' : ''}${j.sleepTime ? `Tidur ${j.sleepTime}` : ''}`, [dw != null ? hl.diffText(dw) : '', dur != null ? `tidur ${hl.fmtDur(dur)}` : ''].filter(Boolean).join(' · ') || 'ketuk untuk lengkapi'];
      };
      const jTxt = j ? [hl.SCALES.map((s) => (j[s.key] ? s.icons[j[s.key] - 1] : '')).join(' ').trim(), (j.feelings || []).slice(0, 3).join(', ')].filter(Boolean).join(' · ') || 'sudah diisi' : '';
      const cycleTxt = per
        ? `Haid hari ke-${hl.diffDays(per.startDate, selected) + 1}${per.endDate ? '' : ' · belum diakhiri'}`
        : st ? STATUS_TEXT[st][1] : isPast ? 'Bukan hari haid · catat haid' : 'Tidak ada perkiraan haid';
      const row = (attr, tone, icon, title, sub, end = '<span class="day-row__go">›</span>') =>
        `<li><button class="day-row" ${attr}><span class="day-row__ic ${tone}">${icon}</span><span class="day-row__tx"><b>${title}</b><small>${sub}</small></span>${end}</button></li>`;
      const [sT, sS] = sleepTxt();
      return `
        <section class="card" data-daycard>
          <div class="card__head"><h2>${dayTitle(selected)}</h2>${withActs ? `<a class="link" href="#/kegiatan?date=${selected}">＋ Kegiatan</a>` : ''}
            ${selected === today() ? '<span class="badge badge--info">Hari ini</span>' : st ? `<span class="badge badge--${st === 'period' ? 'danger' : st === 'predicted' ? 'warn' : 'ok'}">${STATUS_TEXT[st][0]} ${STATUS_TEXT[st][1]}</span>` : ''}</div>
          <ul class="day-rows">
            ${withActs ? others.map((t) => `<li class="day-row ${t.done ? 'is-done' : ''}">
                  <a class="day-row__main" href="#/kegiatan?date=${selected}"><span class="day-row__ic tone-mint">${esc(t.icon || '✅')}</span><span class="day-row__tx"><b>${esc(t.title)}</b><small>${[t.time ? `${t.time}${t.endTime ? '–' + t.endTime : ''}` : 'kapan saja', t.who ? `👤 ${esc(t.who)}` : ''].filter(Boolean).join(' · ')}</small></span></a>
                  <button class="cal-check ${t.done ? 'is-on' : ''}" data-toggle="${t.id}" ${isPast ? '' : 'disabled'} aria-label="Tandai ${esc(t.title)}">${t.done ? '✓' : ''}</button>
                </li>`).join('') : ''}
            ${withActs ? (tasks.length
              ? tasks.map((t) => `<li class="day-row ${t.done ? 'is-done' : ''}">
                  <button class="day-row__main" data-ex-open="${t.id}"><span class="day-row__ic tone-sky">${esc(t.icon || '🏃')}</span><span class="day-row__tx"><b>${esc(t.title)}</b><small>${[t.time ? `${t.time}${t.endTime ? '–' + t.endTime : ''}` : '', stepCount(t.note)].filter(Boolean).join(' · ') || 'ketuk untuk detail'}</small></span></button>
                  <button class="cal-check ${t.done ? 'is-on' : ''}" data-toggle="${t.id}" ${isPast ? '' : 'disabled'} aria-label="Tandai ${esc(t.title)}">${t.done ? '✓' : ''}</button>
                </li>`).join('')
              : row('data-ex-add', 'tone-sky', '🏃', 'Tidak ada olahraga', 'ketuk untuk tambah jadwal', '<span class="day-row__go">＋</span>')) : ''}
            ${careRows(selected, row)}
            ${isPast ? row('data-sleep-open', 'tone-lavender', '😴', sT, sS) : ''}
            ${isPast ? row('data-journal-open', 'tone-butter', '📝', 'Jurnal', j ? esc(jTxt) : `belum diisi — ${selected === today() ? 'gimana perasaanmu hari ini?' : 'tulis jurnal'}`) : ''}
            ${row('data-cycle-open', 'tone-rose', '🩸', 'Siklus', cycleTxt)}
          </ul>
        </section>`;
    };
    const stepCount = (note) => {
      const n = String(note || '').split(' · ').filter((x) => /\d+\s*[×x]\s*\d/.test(x)).length;
      return n > 1 ? `${n} gerakan` : '';
    };

    const openExercise = (t, date) => {
      if (!t) return;
      exerciseSheet(t, { date, onChange: draw, onEdit: (x) => editExercise(act.getTodo(x.id), { date, onDone: draw }) });
    };

    /* ---------- Panel: tidur ---------- */
    const sleepSheet = () => {
      const sheet = openSheet({ title: `😴 Bangun & tidur · ${dateLabel(selected)}`, body: sleepBlock(hl.getJournal(selected)) });
      const saveSleep = (key, value, msg) => run(() => hl.setSleepLog(selected, { [key]: value }), msg);
      sheet.el.querySelectorAll('[data-sleep]').forEach((inp) =>
        inp.addEventListener('change', () => saveSleep(inp.dataset.sleep, inp.value, inp.value ? '✅ Jam tersimpan' : 'Jam dihapus'))
      );
      sheet.el.querySelectorAll('[data-sleep-now]').forEach((b) =>
        b.addEventListener('click', () => {
          const d = new Date();
          const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
          saveSleep(b.dataset.sleepNow, hm, b.dataset.sleepNow === 'wakeTime' ? `🌅 Bangun ${hm} dicatat` : `🌙 Tidur ${hm} dicatat — selamat istirahat`);
          sheet.close();
        })
      );
    };

    /* ---------- Panel: jurnal ---------- */
    const journalSheet = (j) => {
      const sheet = openSheet({
        title: `📝 Jurnal · ${dateLabel(selected)}`,
        body: `${journalView(j)}<button class="btn btn--primary btn--block" data-jedit>✏️ Ubah jurnal</button>`,
      });
      sheet.el.querySelector('[data-jedit]').addEventListener('click', () => {
        sheet.close();
        editJournal(j);
      });
    };

    /* ---------- Panel: siklus di tanggal terpilih ---------- */
    const dayCycleSheet = () => {
      const st = hl.dayStatus(selected);
      const per = hl.periodOn(selected);
      const ongoing = hl.ongoingPeriod();
      const isPast = selected <= today();
      const sheet = openSheet({
        title: `🩸 Siklus · ${dateLabel(selected)}`,
        body: `
          ${st ? `<p><span class="badge badge--${st === 'period' ? 'danger' : st === 'predicted' ? 'warn' : 'ok'}">${STATUS_TEXT[st][0]} ${STATUS_TEXT[st][1]}</span></p>` : ''}
          ${per
            ? `<p class="small">Haid hari ke-${hl.diffDays(per.startDate, selected) + 1} · mulai ${dateLabel(per.startDate)}${per.endDate ? ` s/d ${dateLabel(per.endDate)}` : ' (belum diakhiri)'}</p>
               ${!per.endDate && isPast ? `<button class="btn btn--primary btn--block" data-end="${per.id}">✅ Haid selesai tgl ini</button>` : ''}
               <button class="btn btn--soft btn--block" data-period-edit="${per.id}">✏️ Ubah catatan haid</button>`
            : isPast
              ? `<button class="btn btn--primary btn--block" data-start>🩸 Catat mulai haid tgl ini</button>
                 ${ongoing && selected > ongoing.startDate ? `<button class="btn btn--soft btn--block" data-end="${ongoing.id}">✅ Haid (mulai ${dateLabel(ongoing.startDate)}) selesai tgl ini</button>` : ''}`
              : `<p class="muted small">${st ? STATUS_TEXT[st][1] : 'Tidak ada perkiraan haid di tanggal ini.'}</p>`}`,
      });
      const done = (fn, msg) => {
        sheet.close();
        run(fn, msg);
      };
      sheet.el.querySelector('[data-start]')?.addEventListener('click', () => done(() => hl.startPeriod(selected), '🩸 Haid dicatat'));
      sheet.el.querySelectorAll('[data-end]').forEach((b) => b.addEventListener('click', () => done(() => hl.endPeriod(b.dataset.end, selected), '✅ Haid selesai dicatat')));
      sheet.el.querySelector('[data-period-edit]')?.addEventListener('click', (e) => {
        sheet.close();
        editPeriod(hl.getPeriod(e.currentTarget.dataset.periodEdit));
      });
    };

    /* ---------- Panel: status siklus (dari kotak atas) ---------- */
    const cycleSheet = (ct) => {
      const nextTxt = !ct.next
        ? '-'
        : ct.late
          ? `<b>terlambat ${-ct.daysToNext} hari</b> (perkiraan ${dateLabel(ct.next.start)})`
          : ct.daysToNext === 0 ? '<b>perkiraan mulai hari ini</b>' : `${dateLabel(ct.next.start)} · <b>${ct.daysToNext} hari lagi</b>`;
      const sheet = openSheet({
        title: '🌸 Siklus',
        body: `
          <section class="hero-num tone-rose cal-status">
            <span>${ct.inPeriod ? '🩸 Sedang haid' : ct.fertileNow ? '🌱 Masa subur (perkiraan)' : '🌸 Siklus'}</span>
            <strong>Hari ke-${ct.cycleDay}</strong>
            <small>Haid berikutnya: ${nextTxt}</small>
            ${ct.fertile ? `<small>Masa subur: ${dateLabel(ct.fertile.fertileStart)} – ${dateLabel(ct.fertile.fertileEnd)} · ovulasi ~${dateLabel(ct.fertile.ovulation)}</small>` : ''}
            <small>Rata-rata siklus <b>${ct.cycleLength} hari</b>, haid ${ct.periodLength} hari · ${ct.fromHistory ? `dari ${ct.cycleCount} siklus terakhir` : 'dari pengaturan awal'}</small>
          </section>
          <div class="row gap-sm">
            <button class="btn btn--soft grow" data-hist>📊 Riwayat</button>
            <button class="btn btn--soft grow" data-prof>⚙️ Atur siklus</button>
          </div>
          <p class="muted small">Prediksi hanya perkiraan — bukan alat medis / kontrasepsi.</p>`,
      });
      sheet.el.querySelector('[data-hist]').addEventListener('click', () => (sheet.close(), historySheet()));
      sheet.el.querySelector('[data-prof]').addEventListener('click', () => (sheet.close(), editProfile()));
    };

    const setupSheet = () => {
      const p = hl.getProfile();
      const sheet = openSheet({
        title: '🌸 Mulai lacak siklus',
        body: `
          <form class="form" data-setup autocomplete="off">
            <p class="muted small">Isi haid terakhir & siklus biasanya. Setelah beberapa bulan dicatat, prediksi otomatis memakai rata-rata riwayatmu.</p>
            <label class="field"><span>Haid terakhir mulai tanggal</span><input class="input" type="date" name="start" max="${today()}" required /></label>
            <div class="grid-2">
              <label class="field"><span>Panjang siklus (hari)</span><input class="input" type="number" name="cycle" min="15" max="60" value="${p.cycleLength}" /></label>
              <label class="field"><span>Lama haid (hari)</span><input class="input" type="number" name="len" min="1" max="14" value="${p.periodLength}" /></label>
            </div>
            <button class="btn btn--primary btn--block" type="submit">🌸 Mulai</button>
          </form>`,
      });
      sheet.el.querySelector('[data-setup]').addEventListener('submit', (e) => {
        if (setup(e)) sheet.close();
      });
    };

    /* ---------- Panel: riwayat siklus ---------- */
    const historySheet = () => {
      const list = hl.listPeriods().reverse();
      const s = hl.stats();
      const lenOf = (p) => s.cycles.find((c) => c.start === p.startDate)?.length;
      const sheet = openSheet({
        title: '📊 Riwayat siklus',
        body: `
          ${list.length && s.fromHistory ? `<p class="muted small">Rata-rata ${s.cycleLength} hari (terpendek ${s.shortest}, terpanjang ${s.longest}) · haid ${s.periodLength} hari</p>` : '<p class="muted small">Catat haid bulan-bulan sebelumnya supaya prediksi memakai rata-rata siklusmu.</p>'}
          ${list.length ? `<ul class="mini-list">${list.slice(0, 12).map((p) => `
            <li><button class="link-row" data-period-edit="${p.id}"><span>🩸 ${dateLabel(p.startDate)}${p.endDate ? ` – ${dateLabel(p.endDate)}` : ''}<small>${p.endDate ? `${hl.diffDays(p.startDate, p.endDate) + 1} hari haid` : 'belum diakhiri'}${p.flow ? ` · ${p.flow}` : ''}</small></span>
              <span class="muted small">${lenOf(p) ? `siklus ${lenOf(p)} hari` : ''} ›</span></button></li>`).join('')}</ul>` : ''}
          <button class="btn btn--soft btn--block" data-past>➕ Catat haid sebelumnya</button>`,
      });
      sheet.el.querySelector('[data-past]').addEventListener('click', () => (sheet.close(), editPeriod()));
      sheet.el.querySelectorAll('[data-period-edit]').forEach((b) => b.addEventListener('click', () => (sheet.close(), editPeriod(hl.getPeriod(b.dataset.periodEdit)))));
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
    /* ---------- Realisasi bangun & tidur (dibanding target di Activities) ---------- */
    const sleepBlock = (j) => {
      const tg = hl.sleepTargets(selected, withActs ? act.tasksForDate : null);
      const isToday = selected === today();
      const field = (key, label, actual, target, diff) => {
        const d = hl[diff](actual, target);
        const cls = d == null ? '' : d <= 15 ? 'is-good' : 'is-bad'; // lebih awal = baik
        return `<div class="sleep-field">
          <span class="small"><b>${label}</b></span>
          <div class="row gap-sm">
            <input class="input input--sm grow" type="time" data-sleep="${key}" value="${esc(actual || '')}" aria-label="${label}" />
            ${isToday && !actual ? `<button type="button" class="btn btn--soft btn--sm" data-sleep-now="${key}">Sekarang</button>` : ''}
          </div>
          <small class="muted">${target ? `target ${target}` : 'tanpa target'}${d != null ? ` · <b class="sleep-diff ${cls}">${hl.diffText(d)}</b>` : ''}</small>
        </div>`;
      };
      const dur = hl.sleepDuration(selected);
      return `
        <div class="cal-block">
          <h3>😴 Bangun & tidur</h3>
          <div class="grid-2">
            ${field('wakeTime', '🌅 Bangun', j?.wakeTime, tg.wake, 'wakeDiff')}
            ${field('sleepTime', '🌙 Tidur', j?.sleepTime, tg.bed, 'bedDiff')}
          </div>
          ${dur != null ? `<p class="small muted">💤 Lama tidur semalam: <b>${hl.fmtDur(dur)}</b></p>` : ''}
          ${!tg.wake && !tg.bed && withActs ? '<p class="muted small">Target diambil dari kegiatan “Bangun” & “Masuk kasur / Tidur” di Activities.</p>' : ''}
        </div>`;
    };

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


    /* ---------- Pengaturan & riwayat siklus ---------- */
    const setup = (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        hl.saveProfile({ cycleLength: f.cycle.value, periodLength: f.len.value });
        hl.savePeriod({ startDate: f.start.value, endDate: hl.addDays(f.start.value, Number(f.len.value) - 1) });
        toast('🌸 Siklus mulai dilacak');
        draw();
        return true;
      } catch (err) {
        toast(err.message, 'error');
        return false;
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


    draw();
  },
};
