/**
 * Jadwal Olahraga — tampil per minggu (bukan daftar panjang semua jadwal).
 * Minggu mengikuti program diet bila ada. Ketuk hari → detail gerakan.
 * Jadwal rutin buatan sendiri tampil ringkas di bawahnya.
 */
import { pageHeader, esc, toast } from '../../service/ui.service.js';
import { today, dateLabel } from '../../service/format.service.js';
import * as act from '../../service/activity.service.js';
import { addDays } from '../../service/health.service.js';
import { weekOf, exercisesOn, exerciseSheet, editExercise } from './exercise-sheet.js';

const DAY = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const dm = (iso) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${d}/${m}`;
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const range = (a, b) => {
  const [, ma, da] = a.split('-').map(Number);
  const [, mb, db] = b.split('-').map(Number);
  return ma === mb ? `${da}–${db} ${MONTHS[mb - 1]}` : `${da} ${MONTHS[ma - 1]} – ${db} ${MONTHS[mb - 1]}`;
};

export default {
  path: '/kalender/olahraga',
  title: 'Jadwal Olahraga',
  render(el, params) {
    let anchor = /^\d{4}-\d{2}-\d{2}$/.test(params.d || '') ? params.d : today();

    const draw = () => {
      const w = weekOf(anchor);
      const phase = w.week ? w.plan.phases.find((p) => w.week <= p.toWeek) : null;
      const rows = w.days.flatMap((d) => {
        const list = exercisesOn(d);
        return list.length ? list.map((t) => ({ d, t })) : [{ d, t: null }];
      });
      const total = rows.filter((r) => r.t).length;
      const done = rows.filter((r) => r.t?.done).length;
      const routine = act.listExercises().filter((t) => t.repeat && t.repeat !== 'none');

      el.innerHTML = `
        ${pageHeader({ title: 'Jadwal Olahraga', subtitle: w.plan ? 'Mengikuti program diet' : 'Olahraga per minggu', emoji: '📅', tone: 'sky', back: '#/kalender' })}
        <section class="card">
          <div class="cal__nav">
            <button class="icon-btn icon-btn--sm" data-wk="-7" aria-label="Minggu sebelumnya">‹</button>
            <button class="wk-title" data-now>
              <b>${w.week ? `Minggu ${w.week} · ` : ''}${range(w.from, w.to)}</b>
              <small class="muted">${phase ? `Fase ${w.plan.phases.indexOf(phase) + 1} · ${esc(phase.name)}` : w.days.includes(today()) ? 'Minggu ini' : '&nbsp;'}</small>
            </button>
            <button class="icon-btn icon-btn--sm" data-wk="7" aria-label="Minggu berikutnya">›</button>
          </div>
          <ul class="wk-list">
            ${rows.map(({ d, t }) => {
              const dow = DAY[new Date(d + 'T00:00:00').getDay()];
              const day = `<span class="wk-list__day">${dow}<b>${Number(d.slice(8))}</b></span>`;
              if (!t) return `<li class="wk-list__row is-empty ${d === today() ? 'is-today' : ''}">${day}<span class="grow muted small">Tidak ada jadwal</span></li>`;
              const meta = [t.time, ...(t.note && /timbang/i.test(t.note) ? ['⚖️ timbang'] : [])].filter(Boolean).join(' · ');
              return `<li class="wk-list__row ${d === today() ? 'is-today' : ''} ${t.done ? 'is-done' : ''}">
                ${day}
                <button class="wk-list__text grow" data-open="${t.id}" data-date="${d}"><b>${esc(t.icon || '🏃')} ${esc(t.title)}</b>${meta ? `<small>${esc(meta)}</small>` : ''}</button>
                <button class="cal-check ${t.done ? 'is-on' : ''}" data-toggle="${t.id}" data-date="${d}" ${d <= today() ? '' : 'disabled'} aria-label="Tandai ${esc(t.title)} ${dateLabel(d)}">${t.done ? '✓' : ''}</button>
              </li>`;
            }).join('')}
          </ul>
          <p class="small muted">${total ? `Selesai ${done} dari ${total}` : 'Belum ada jadwal minggu ini'} · ketuk untuk lihat gerakan</p>
        </section>

        ${routine.length ? `
        <section class="card">
          <div class="card__head"><h2>🔁 Jadwal rutin</h2></div>
          <ul class="ex-plan">${routine.map((t) => `
            <li><button type="button" class="ex-plan__row" data-ex-edit="${t.id}">
              <span class="ex-plan__icon">${esc(t.icon || '🏃')}</span>
              <span class="grow"><b>${esc(t.title)}</b><small class="muted">${esc(act.repeatText(t))}${t.time ? ` · ${t.time}` : ''}</small></span>
              <span class="muted" aria-hidden="true">✏️</span>
            </button></li>`).join('')}</ul>
        </section>` : ''}

        <button class="btn btn--soft btn--block" data-add>➕ Tambah jadwal olahraga</button>
        <a class="link-card" href="#/kegiatan">✅ Semua kegiatan di Activities <span>›</span></a>`;

      el.querySelectorAll('[data-wk]').forEach((b) => b.addEventListener('click', () => ((anchor = addDays(anchor, Number(b.dataset.wk))), draw())));
      el.querySelector('[data-now]').addEventListener('click', () => ((anchor = today()), draw()));
      el.querySelectorAll('[data-toggle]').forEach((b) =>
        b.addEventListener('click', () => {
          const ok = act.toggleDone(b.dataset.toggle, b.dataset.date);
          toast(ok ? '✅ Selesai' : 'Dibatalkan');
          draw();
        })
      );
      el.querySelectorAll('[data-open]').forEach((b) =>
        b.addEventListener('click', () => {
          const t = exercisesOn(b.dataset.date).find((x) => x.id === b.dataset.open);
          if (t) exerciseSheet(t, { date: b.dataset.date, onChange: draw, onEdit: (x) => editExercise(act.getTodo(x.id), { date: b.dataset.date, onDone: draw }) });
        })
      );
      el.querySelectorAll('[data-ex-edit]').forEach((b) => b.addEventListener('click', () => editExercise(act.getTodo(b.dataset.exEdit), { date: anchor, onDone: draw })));
      el.querySelector('[data-add]').addEventListener('click', () => editExercise(null, { date: anchor < today() ? today() : anchor, onDone: draw }));
    };

    draw();
  },
};

