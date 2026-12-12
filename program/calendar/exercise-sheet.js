/**
 * Olahraga di Calendar: panel detail latihan (gerakan dari catatan kegiatan),
 * form jadwal olahraga (tersimpan di Activities) & minggu jadwal.
 * Dipakai halaman Calendar, Jadwal Olahraga, dan tab Diet.
 */
import { esc, toast, openSheet, confirmDialog } from '../../service/ui.service.js';
import { today, dateLabel } from '../../service/format.service.js';
import * as act from '../../service/activity.service.js';
import { EXERCISES, isExercise } from '../../service/activity.service.js';
import * as dt from '../../service/diet.service.js';
import { addDays, diffDays } from '../../service/health.service.js';

/** Olahraga di tanggal itu (dengan status selesai). */
export const exercisesOn = (date) => act.tasksForDate(date).filter(isExercise);

/**
 * Minggu yang memuat tanggal ini. Bila ada program diet, minggu mengikuti
 * program (mis. Minggu–Sabtu); bila tidak, Senin–Minggu.
 */
export function weekOf(date = today()) {
  const plan = dt.getPlan();
  let from;
  if (plan) {
    const off = ((diffDays(plan.startDate, date) % 7) + 7) % 7;
    from = addDays(date, -off);
  } else {
    const dow = (new Date(date + 'T00:00:00').getDay() + 6) % 7; // Senin = 0
    from = addDays(date, -dow);
  }
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const week = plan ? dt.weekOf(plan, from) : 0;
  return { from, to: days[6], days, plan, week: plan && week >= 1 && week <= plan.weeks ? week : 0 };
}

/** Ringkasan olahraga seminggu: { done, total }. */
export function weekProgress(date = today()) {
  const { days } = weekOf(date);
  let done = 0;
  let total = 0;
  days.forEach((d) =>
    exercisesOn(d).forEach((t) => {
      total++;
      if (t.done) done++;
    })
  );
  return { done, total };
}

/**
 * Pecah catatan kegiatan jadi info & daftar gerakan.
 * "Diet mg 1 · Fase 1. Pemanasan 5 mnt. Goblet squat KB 12 kg 3×10 · Plank 3×20 dtk"
 *  → { meta:'Fase 1 · Mg 1', intro:'Pemanasan 5 mnt.', steps:[{name:'Goblet squat KB 12 kg', dose:'3×10'}, …] }
 */
export function parseNote(note = '') {
  let text = String(note || '').trim();
  let meta = '';
  const m = text.match(/^Diet mg (\d+) · Fase (\d+)\.\s*/);
  if (m) {
    meta = `Fase ${m[2]} · Mg ${m[1]}`;
    text = text.slice(m[0].length);
  }
  const parts = text.split(' · ').map((s) => s.trim()).filter(Boolean);
  let intro = '';
  if (parts.length > 1 && /\.\s/.test(parts[0])) {
    const i = parts[0].lastIndexOf('. ');
    intro = parts[0].slice(0, i + 1);
    parts[0] = parts[0].slice(i + 2);
  }
  const steps = parts.length > 1
    ? parts.map((p) => {
        const d = p.match(/^(.*?)\s+(\d+\s*[×x]\s*[\d–-].*|\d+\s*(?:mnt|menit|dtk|ronde).*)$/);
        return d ? { name: d[1], dose: d[2] } : { name: p, dose: '' };
      })
    : [];
  if (!steps.length && parts.length) intro = [intro, parts[0]].filter(Boolean).join(' ');
  return { meta, intro, steps };
}

/** Panel detail satu latihan. opts: { date, onChange, onEdit } */
export function exerciseSheet(task, { date = today(), onChange = () => {}, onEdit } = {}) {
  const { meta, intro, steps } = parseNote(task.note);
  const canCheck = date <= today();
  const sheet = openSheet({
    title: `${task.icon || '🏃'} ${task.title}`,
    body: `
      <div class="ex-detail">
        <p class="small muted">${dateLabel(date)}${task.time ? ` · ${task.time}${task.endTime ? '–' + task.endTime : ''}` : ''}${meta ? ` · <span class="badge badge--ok">${esc(meta)}</span>` : ''}</p>
        ${intro ? `<p class="small">${esc(intro)}</p>` : ''}
        ${steps.length ? `<ol class="ex-steps">${steps.map((s) => `<li><b>${esc(s.name)}</b>${s.dose ? ` <small>${esc(s.dose)}</small>` : ''}</li>`).join('')}</ol>` : ''}
        ${canCheck ? `<button class="btn ${task.done ? 'btn--soft' : 'btn--primary'} btn--block" data-done>${task.done ? '↩️ Batalkan selesai' : '✅ Tandai selesai'}</button>` : ''}
        <div class="row gap-sm">
          <a class="btn btn--ghost grow" href="#/kalender/olahraga?d=${date}" data-week>📅 Jadwal minggu ini</a>
          ${onEdit ? '<button class="btn btn--ghost" data-edit>✏️ Ubah</button>' : ''}
        </div>
      </div>`,
  });
  sheet.el.querySelector('[data-done]')?.addEventListener('click', () => {
    const done = act.toggleDone(task.id, date);
    toast(done ? '✅ Latihan selesai' : 'Dibatalkan');
    sheet.close();
    onChange();
  });
  sheet.el.querySelector('[data-week]').addEventListener('click', () => sheet.close());
  sheet.el.querySelector('[data-edit]')?.addEventListener('click', () => {
    sheet.close();
    onEdit(task);
  });
  return sheet;
}

/** Form jadwal olahraga (tambah / ubah / hapus) → tersimpan di Activities. */
export function editExercise(ex = null, { date = today(), onDone = () => {} } = {}) {
  const [yy, mm, dd] = date.split('-').map(Number);
  const presetIdx = ex ? EXERCISES.findIndex(([, n]) => n === ex.title) : 0;
  let kind = ex ? [ex.icon || '🏃', ex.title] : EXERCISES[0];
  let days = ex
    ? ex.repeat === 'weekly' ? (ex.days || []).map(Number)
      : ex.repeat === 'daily' ? [0, 1, 2, 3, 4, 5, 6]
      : ex.repeat === 'weekdays' ? [1, 2, 3, 4, 5]
      : [new Date(yy, mm - 1, dd).getDay()]
    : [new Date(yy, mm - 1, dd).getDay()];
  const weekly = ex ? ex.repeat !== 'none' : true;
  const sheet = openSheet({
    title: ex ? '🏃 Ubah Jadwal Olahraga' : '🏃 Jadwal Olahraga',
    body: `
      <form class="form" data-ex autocomplete="off">
        <div class="field"><span>Olahraga</span>
          <div class="chips chips--wrap">${EXERCISES.map(([i, n], k) => `<button type="button" class="chip ${k === presetIdx ? 'chip--on' : ''}" data-kind="${k}">${i} ${n}</button>`).join('')}</div>
        </div>
        <label class="field"><span>Atau tulis sendiri</span><input class="input" name="custom" maxlength="60" placeholder="cth. Pilates, Zumba" value="${ex && presetIdx < 0 ? esc(ex.title) : ''}" /></label>
        <label class="switch-row"><input type="checkbox" name="repeat" ${weekly ? 'checked' : ''} /> <span>Rutin setiap minggu</span></label>
        <div class="field ${weekly ? '' : 'hidden'}" data-days-box><span>Hari</span>
          <div class="chips chips--wrap" data-days>${[1, 2, 3, 4, 5, 6, 0].map((i) => `<button type="button" class="chip ${days.includes(i) ? 'chip--on' : ''}" data-day="${i}">${act.DAY_SHORT[i]}</button>`).join('')}</div>
        </div>
        <div class="grid-2">
          <label class="field"><span>Jam</span><input class="input" type="time" name="time" value="${ex ? ex.time || '' : '06:00'}" /></label>
          <label class="field"><span>Durasi / target</span><input class="input" name="note" maxlength="600" placeholder="cth. 30 menit, 5 km" value="${esc(ex?.note || '')}" /></label>
        </div>
        <p class="muted small">${weekly ? '' : `Sekali saja pada ${dateLabel(ex?.date || date)}. `}Tersimpan di Activities sebagai kegiatan dengan checklist harian.</p>
        <button class="btn btn--primary btn--block" type="submit">💾 Simpan Jadwal</button>
        ${ex ? '<button class="btn btn--danger-soft btn--block" type="button" data-ex-del>🗑️ Hapus Jadwal</button>' : ''}
      </form>`,
  });
  const f = sheet.el.querySelector('[data-ex]');
  f.querySelectorAll('[data-kind]').forEach((b) =>
    b.addEventListener('click', () => {
      kind = EXERCISES[Number(b.dataset.kind)];
      f.custom.value = '';
      f.querySelectorAll('[data-kind]').forEach((x) => x.classList.toggle('chip--on', x === b));
    })
  );
  f.custom.addEventListener('input', () => f.custom.value.trim() && f.querySelectorAll('[data-kind]').forEach((x) => x.classList.remove('chip--on')));
  f.querySelectorAll('[data-day]').forEach((b) =>
    b.addEventListener('click', () => {
      const d = Number(b.dataset.day);
      days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
      b.classList.toggle('chip--on', days.includes(d));
    })
  );
  f.repeat.addEventListener('change', () => f.querySelector('[data-days-box]').classList.toggle('hidden', !f.repeat.checked));
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const custom = f.custom.value.trim();
    const title = custom || kind[1];
    const icon = custom ? (ex && presetIdx < 0 ? ex.icon : '🏃') : kind[0];
    try {
      act.saveTodo({
        ...(ex || {}),
        title,
        // nama bebas tetap dikenali sebagai olahraga lewat ikonnya
        icon: icon || '🏃',
        time: f.time.value,
        date: f.repeat.checked ? (ex && ex.repeat !== 'none' ? ex.date : today() > date ? today() : date) : ex && ex.repeat === 'none' ? ex.date : date,
        repeat: f.repeat.checked ? (days.length === 7 ? 'daily' : 'weekly') : 'none',
        days,
        note: f.note.value,
      });
      sheet.close();
      toast(ex ? `✅ Jadwal ${title} diperbarui` : `🏃 Jadwal ${title} masuk ke Activities`);
      onDone();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  f.querySelector('[data-ex-del]')?.addEventListener('click', async () => {
    if (!(await confirmDialog(`Hapus jadwal ${ex.title}? Kegiatan ini juga hilang dari Activities.`, { okText: 'Hapus', danger: true }))) return;
    act.deleteTodo(ex.id);
    sheet.close();
    toast('Jadwal olahraga dihapus');
    onDone();
  });
}
