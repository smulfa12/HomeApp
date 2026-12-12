/**
 * Journal Report — rangkuman jurnal kesehatan seminggu / sebulan dalam bentuk
 * teks biasa, siap di-copy & di-paste ke AI untuk dianalisa.
 */
import { pageHeader, toast } from '../../service/ui.service.js';
import { today, dateLabel, thisMonth } from '../../service/format.service.js';
import * as hl from '../../service/health.service.js';
import * as act from '../../service/activity.service.js';
import * as dt from '../../service/diet.service.js';
import { can } from '../../service/access.service.js';

const RANGES = [
  ['7', '7 hari'],
  ['14', '14 hari'],
  ['30', '30 hari'],
  ['month', 'Bulan ini'],
  ['custom', 'Pilih tanggal'],
];
const KEY = 'jr-report';

export default {
  path: '/kalender/laporan',
  title: 'Journal Report',
  autoRefresh: false,
  render(el) {
    const withActs = can('kegiatan');
    const withDiet = Boolean(dt.getPlan());
    const saved = (() => {
      try {
        return JSON.parse(sessionStorage.getItem(KEY)) || {};
      } catch {
        return {};
      }
    })();
    const st = { range: '7', from: hl.addDays(today(), -6), to: today(), ai: true, cycle: true, exercise: withActs, sleep: true, notes: true, diet: true, ...saved };
    if (!withActs) st.exercise = false;

    el.innerHTML = `
      ${pageHeader({ title: 'Journal Report', subtitle: 'Rangkuman jurnal untuk dianalisa AI', emoji: '📋', tone: 'rose', back: '#/kalender' })}
      <section class="card">
        <div class="chips chips--wrap" data-ranges>${RANGES.map(([k, l]) => `<button class="chip" data-range="${k}">${l}</button>`).join('')}</div>
        <div class="grid-2 hidden" data-custom>
          <label class="field"><span>Dari</span><input class="input" type="date" data-from max="${today()}" /></label>
          <label class="field"><span>Sampai</span><input class="input" type="date" data-to max="${today()}" /></label>
        </div>
        <p class="muted small" data-caption></p>
        <div class="jr-opts">
          <label class="switch-row"><input type="checkbox" data-opt="ai" /> <span>🤖 Sertakan instruksi untuk AI</span></label>
          <label class="switch-row"><input type="checkbox" data-opt="cycle" /> <span>🩸 Sertakan data siklus</span></label>
          ${withActs ? '<label class="switch-row"><input type="checkbox" data-opt="exercise" /> <span>🏃 Sertakan olahraga</span></label>' : ''}
          ${withDiet ? '<label class="switch-row"><input type="checkbox" data-opt="diet" /> <span>🥗 Sertakan program diet (berat, kalori, langkah)</span></label>' : ''}
          <label class="switch-row"><input type="checkbox" data-opt="sleep" /> <span>😴 Sertakan jam bangun & tidur</span></label>
          <label class="switch-row"><input type="checkbox" data-opt="notes" /> <span>📌 Sertakan catatan pribadi</span></label>
        </div>
      </section>

      <div class="row gap-sm jr-actions">
        <button class="btn btn--primary grow" data-copy>📋 Copy teks</button>
        ${navigator.share ? '<button class="btn btn--soft" data-share>📤 Bagikan</button>' : ''}
      </div>
      <textarea class="input jr-report" data-text readonly rows="18" aria-label="Teks laporan jurnal"></textarea>
      <p class="muted small center">🔒 Teks ini berisi data pribadimu. Periksa dulu sebelum dibagikan; matikan bagian yang tidak ingin disertakan.</p>`;

    const text = el.querySelector('[data-text]');
    const fromIn = el.querySelector('[data-from]');
    const toIn = el.querySelector('[data-to]');

    const rangeDates = () => {
      if (st.range === 'custom') return { from: st.from, to: st.to };
      if (st.range === 'month') return { from: `${thisMonth()}-01`, to: today() };
      return { from: hl.addDays(today(), -(Number(st.range) - 1)), to: today() };
    };

    const build = () => {
      sessionStorage.setItem(KEY, JSON.stringify(st));
      let { from, to } = rangeDates();
      if (from > to) [from, to] = [to, from];
      el.querySelectorAll('[data-range]').forEach((b) => b.classList.toggle('chip--on', b.dataset.range === st.range));
      el.querySelector('[data-custom]').classList.toggle('hidden', st.range !== 'custom');
      fromIn.value = from;
      toIn.value = to;
      el.querySelectorAll('[data-opt]').forEach((c) => (c.checked = Boolean(st[c.dataset.opt])));
      const filled = hl.listJournal(from, to).length;
      el.querySelector('[data-caption]').textContent = `📅 ${dateLabel(from)} – ${dateLabel(to)} · ${filled} jurnal terisi`;
      text.value = hl.journalReport({
        from, to, ai: st.ai, cycle: st.cycle, exercise: st.exercise, sleep: st.sleep !== false, notes: st.notes,
        tasksForDate: withActs ? act.tasksForDate : null, isExercise: act.isExercise,
      }) + (withDiet && st.diet !== false ? '\n\n' + dt.dietReport(from, to).join('\n') : '');
    };

    el.querySelectorAll('[data-range]').forEach((b) =>
      b.addEventListener('click', () => {
        st.range = b.dataset.range;
        if (st.range === 'custom') ({ from: st.from, to: st.to } = { from: fromIn.value || st.from, to: toIn.value || st.to });
        build();
      })
    );
    fromIn.addEventListener('change', () => ((st.from = fromIn.value), build()));
    toIn.addEventListener('change', () => ((st.to = toIn.value), build()));
    el.querySelectorAll('[data-opt]').forEach((c) => c.addEventListener('change', () => ((st[c.dataset.opt] = c.checked), build())));

    el.querySelector('[data-copy]').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(text.value);
      } catch {
        // cadangan untuk browser lama / tanpa izin clipboard
        text.focus();
        text.select();
        document.execCommand('copy');
      }
      toast('📋 Laporan disalin — tinggal paste ke AI');
    });
    el.querySelector('[data-share]')?.addEventListener('click', () => navigator.share({ title: 'Laporan Jurnal Kesehatan', text: text.value }).catch(() => {}));

    build();
  },
};
