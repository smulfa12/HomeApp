/**
 * Tab Diet di Calendar — program diet bertahap & monitoring.
 * Ringkas: berat & target Sabtu ini, progres hari ini + tombol "Catat hari ini",
 * grafik berat vs target + checkpoint, lalu baris-baris yang membuka panel
 * (evaluasi, latihan minggu ini, fase & target makan, ubah program).
 * Data pribadi per akun.
 */
import { esc, toast, openSheet, confirmDialog } from '../../service/ui.service.js';
import { today, dateLabel } from '../../service/format.service.js';
import * as dt from '../../service/diet.service.js';
import { addDays, diffDays } from '../../service/health.service.js';
import { can } from '../../service/access.service.js';
import { weekProgress, exercisesOn } from './exercise-sheet.js';

const { kg, fmtNum } = dt;
/** 1 desimal, koma: 89.5 → "89,5" */
const d1 = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
const n = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const short = (iso) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${d}/${m}`;
};
/** "Sab 19/12" */
const dayShort = (iso) => `${DAYS[new Date(iso + 'T00:00:00').getDay()]} ${short(iso)}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const dMon = (iso) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

/** Halaman lama → tab Diet di Calendar. */
export default {
  path: '/kalender/diet',
  title: 'Diet',
  render() {
    location.replace('#/kalender?tab=diet');
  },
};

/** Gambar tab Diet ke `box`. `redraw`: gambar ulang seluruh halaman Calendar. */
export function dietTab(box, { redraw }) {
    const draw = redraw;
    const plan = dt.getPlan();

    if (!plan) {
      box.innerHTML = `
        <section class="card">
          <h2>🥗 Belum ada program diet</h2>
          <p class="muted small">Isi berat awal & target, lalu target tiap fase (kalori, protein, langkah). Checkpoint berat per minggu dipakai untuk grafik & penilaian rata-rata mingguan.</p>
          <button class="btn btn--primary btn--block" data-edit>✍️ Buat program</button>
          <button class="btn btn--ghost btn--block" data-import>📋 Tempel kode program</button>
        </section>
        <p class="muted small center">🔒 Hanya bisa dilihat akun ini. Bukan pengganti saran dokter / ahli gizi.</p>`;
      box.querySelector('[data-edit]').addEventListener('click', () => editPlan());
      box.querySelector('[data-import]').addEventListener('click', importPlan);
      return;
    }

    /* ---------- Ringkasan ---------- */
    const week = dt.weekOf(plan, today());
    const inProgram = week >= 1 && week <= plan.weeks;
    const ph = dt.phaseOf(plan, week || 1);
    const latest = dt.latestWeight();
    const nowW = latest?.avg7 ?? latest?.weight ?? null;
    const lost = nowW != null ? Math.max(0, plan.startWeight - nowW) : 0;
    const total = plan.startWeight - plan.targetWeight;
    const pct = total > 0 ? Math.min(1, lost / total) : 0;
    const wkEnd = inProgram ? dt.weekRange(plan, week).to : null;
    const tgtWeek = inProgram ? dt.targetAt(plan, week) : null;
    const b = dt.bmi(nowW ?? plan.startWeight, plan.heightCm);
    const toGo = nowW != null && tgtWeek != null ? nowW - tgtWeek : null;
    const stage = week === 0 ? `MULAI ${dayShort(plan.startDate).toUpperCase()}` : week > plan.weeks ? 'PROGRAM SELESAI 🎉' : `MINGGU ${week} DARI ${plan.weeks} · ${esc(ph.name).toUpperCase()}`;

    const R = 48;
    const C = 2 * Math.PI * R;
    const ring = `<svg class="diet-ring" viewBox="0 0 118 118" role="img" aria-label="Turun ${kg(lost)} dari ${kg(total)}">
      <circle cx="59" cy="59" r="${R}" class="diet-ring__bg"/>
      <circle cx="59" cy="59" r="${R}" class="diet-ring__fg" stroke-dasharray="${(C * Math.max(pct, 0.02)).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 59 59)"/>
      <text x="59" y="57" text-anchor="middle" class="diet-ring__num">${kg(lost)}</text>
      <text x="59" y="75" text-anchor="middle" class="diet-ring__sub">dari ${kg(total)}</text></svg>`;

    /* ---------- Hari ini ---------- */
    const t = dt.targetsFor(plan, today());
    const log = dt.getLog(today()) || {};
    const meter = (label, val, target, unit, mode) => {
      if (!target) return '';
      const v = n(val);
      const ratio = v == null ? 0 : v / target;
      const ok = mode === 'max' ? v != null && v <= target * 1.05 : ratio >= 1;
      const tone = v == null ? '' : ok ? 'bar--ok' : mode === 'max' ? 'bar--danger' : 'bar--warn';
      return `<div class="diet-meter"><span>${label}</span><div class="bar ${tone}"><span style="width:${Math.min(100, ratio * 100).toFixed(0)}%"></span></div><span><b>${v == null ? '–' : fmtNum(v)}</b> / ${fmtNum(target)}${unit}</span></div>`;
    };
    const hasLog = LOG_KEYS.some((k) => n(log[k]) != null);

    /* ---------- Checkpoint ---------- */
    const ws = dt.weeklySummary(plan, today());
    const cps = dt.targetPoints(plan).slice(1).map((c) => {
      const end = dt.weekRange(plan, c.week).to;
      const w = ws.find((x) => x.week === c.week);
      const done = w && w.complete && w.average != null;
      return { ...c, end, done, ok: done && w.diff <= 0.3, avg: w?.average };
    });
    // checkpoint Sabtu minggu ini (bila minggu ini bukan checkpoint) di depan
    if (inProgram && !cps.some((c) => c.week === week)) cps.unshift({ week, weight: Math.round(tgtWeek * 10) / 10, end: wkEnd, now: true });
    const alerts = dt.alerts(plan, today());
    let mode = 'w';
    try {
      mode = sessionStorage.getItem('diet-chart') === 'm' ? 'm' : 'w';
    } catch {}
    const measures = dt.listLogs('0000-01-01', today()).filter((r) => dt.MEASURE_KEYS.some((k) => n(r[k]) != null));
    const exw = can('kegiatan') ? weekProgress(today()) : null;
    const exToday = can('kegiatan') ? exercisesOn(today())[0] : null;

    box.innerHTML = `
      <section class="card diet-hero tone-mint">
        <div class="diet-hero__grid">
          <div>
            <small class="diet-hero__stage">${stage}</small>
            <div class="diet-hero__big">${kg(nowW)}</div>
            <small class="muted">${latest ? (latest.avg7 != null ? 'rata-rata 7 hari' : `timbang ${short(latest.date)}`) : 'belum timbang'}</small>
            ${inProgram ? `<p class="small diet-hero__goal">🎯 ${dayShort(wkEnd)}: <b>${kg(tgtWeek)}</b><br><span class="muted">${toGo == null ? 'timbang untuk mulai memantau' : toGo <= 0.05 ? '✅ sudah di bawah target' : `${kg(toGo)} lagi minggu ini`}</span></p>` : ''}
          </div>
          ${ring}
        </div>
        <div class="diet-kv">
          <div><small>BMI</small><b>${b ? b.toFixed(1).replace('.', ',') : '–'}</b><small>${dt.bmiLabel(b)}</small></div>
          <div><small>Target akhir</small><b>${kg(plan.targetWeight)}</b></div>
          <div><small>Selesai</small><b>${dMon(dt.endDate(plan))}</b></div>
        </div>
      </section>

      <section class="card">
        <div class="card__head"><h2>Hari ini</h2><span class="badge badge--info">${t.refeed ? '🍚 Refeed · ' : ''}${fmtNum(t.kcal)} kkal${t.protein ? ` · P ${t.protein} g` : ''}</span></div>
        <div class="diet-meters">
          ${meter('🔥 Kalori', log.kcal, t.kcal, '', 'max')}
          ${meter('🍗 Protein', log.protein, t.protein, ' g')}
          ${meter('👟 Langkah', log.stepCount, t.stepsMin, '')}
          ${meter('💧 Air', log.waterMl, t.waterMl, ' ml')}
        </div>
        <button class="btn btn--primary btn--block" data-log>⚖️ ${hasLog ? 'Ubah catatan hari ini' : 'Catat hari ini'}</button>
        <p class="small muted center">${n(log.weight) != null ? `Berat hari ini ${kg(n(log.weight))}` : 'berat · kalori · protein · langkah · air · lingkar'}</p>
      </section>

      <section class="card">
        <div class="card__head"><h2>${mode === 'w' ? '📉 Berat vs target' : '📏 Lingkar tubuh'}</h2><button class="link small" data-weeks>Per minggu ›</button></div>
        <div class="segmented diet-seg" data-mode>
          <button type="button" data-m="w" class="${mode === 'w' ? 'on' : ''}">⚖️ Berat</button>
          <button type="button" data-m="m" class="${mode === 'm' ? 'on' : ''}">📏 Lingkar</button>
        </div>
        <div data-chart class="diet-chart"></div>
        ${mode === 'w'
          ? `<div class="diet-cps">${cps.map((c) => `<span class="${c.week === week ? 'is-now' : ''} ${c.done ? (c.ok ? 'is-ok' : 'is-off') : ''}">${dayShort(c.end)}<b>${kg(c.weight).replace(' kg', '')}</b>${c.done ? (c.ok ? '✅' : kg(c.avg)) : c.week === plan.weeks ? '🏁' : `mg ${c.week}`}</span>`).join('')}</div>`
          : measureChips()}
        <div class="diet-measure-btns ${mode === 'm' ? 'is-two' : ''}">
          <button class="btn btn--ghost btn--block" data-measure>📏 ${mode === 'm' ? 'Ukur' : 'Timbang & ukur lingkar'}</button>
          ${mode === 'm' ? '<button class="btn btn--ghost btn--block" data-mtargets>🎯 Target lingkar</button>' : ''}
        </div>
      </section>

      <section class="card">
        <ul class="day-rows">
          <li><button class="day-row" data-alerts><span class="day-row__ic tone-butter">🔔</span><span class="day-row__tx"><b>Evaluasi & saran</b><small>${alerts.length ? esc(alerts.map((a) => a.text.split(/[.:—]/)[0]).slice(0, 2).join(' · ')) : 'Belum ada catatan'}</small></span>${alerts.length ? `<span class="badge badge--${alerts.some((a) => a.tone === 'bad') ? 'danger' : 'warn'}">${alerts.length}</span>` : '<span class="day-row__go">›</span>'}</button></li>
          ${exw ? `<li><a class="day-row" href="#/kalender/olahraga"><span class="day-row__ic tone-sky">🏋️</span><span class="day-row__tx"><b>Latihan minggu ini</b><small>${exw.total ? `${exw.done} dari ${exw.total} selesai` : 'Belum ada jadwal'}${exToday ? ` · hari ini ${esc(exToday.title)}` : ''}</small></span><span class="day-row__go">›</span></a></li>` : ''}
          <li><button class="day-row" data-phases><span class="day-row__ic tone-lavender">🧭</span><span class="day-row__tx"><b>Fase & target makan</b><small>${plan.phases.map((p, i) => `${esc(p.name)}${i ? ` (${dMon(dt.weekRange(plan, plan.phases[i - 1].toWeek + 1).from)})` : ''}`).join(' → ')}</small></span><span class="day-row__go">›</span></button></li>
          <li><button class="day-row" data-edit><span class="day-row__ic tone-mint">⚙️</span><span class="day-row__tx"><b>Ubah program</b><small>${kg(plan.startWeight)} → ${kg(plan.targetWeight)} · ${plan.weeks} minggu</small></span><span class="day-row__go">›</span></button></li>
        </ul>
      </section>
      <p class="muted small center">🔒 Hanya bisa dilihat akun ini. Bukan pengganti saran dokter / ahli gizi.</p>`;

    if (mode === 'w') chart(box.querySelector('[data-chart]'), plan);
    else measureChart(box.querySelector('[data-chart]'), plan);
    box.querySelectorAll('[data-mode] [data-m]').forEach((btn) =>
      btn.addEventListener('click', () => {
        try {
          sessionStorage.setItem('diet-chart', btn.dataset.m);
        } catch {}
        draw();
      }),
    );
    box.querySelector('[data-measure]').addEventListener('click', () => measureSheet(today()));
    box.querySelector('[data-mtargets]')?.addEventListener('click', measureTargetsSheet);
    box.querySelector('[data-log]').addEventListener('click', () => logSheet(today()));
    box.querySelector('[data-weeks]').addEventListener('click', weeksSheet);
    box.querySelector('[data-alerts]').addEventListener('click', alertsSheet);
    box.querySelector('[data-phases]').addEventListener('click', phasesSheet);
    box.querySelector('[data-edit]').addEventListener('click', () => editPlan());

    /* ---------- Panel: catat harian ---------- */
    function logSheet(date) {
      const lg = dt.getLog(date) || {};
      const tt = dt.targetsFor(plan, date);
      const sheet = openSheet({
        title: '⚖️ Catatan diet',
        body: `
          <form class="form diet-log" data-logf>
            <label class="field"><span>Tanggal</span><input class="input" type="date" name="date" value="${date}" max="${today()}" /></label>
            <p class="small muted">${tt.week ? `Minggu ${tt.week} · ${esc(tt.phase.name)} · target ${fmtNum(tt.kcal)} kkal${tt.protein ? `, protein ${tt.protein} g` : ''}${tt.stepsMin ? `, ${fmtNum(tt.stepsMin)}+ langkah` : ''}` : 'Sebelum program mulai'}</p>
            <div class="grid-2">
              <label class="field"><span>⚖️ Berat (kg)</span><input class="input" type="number" inputmode="decimal" step="0.1" name="weight" value="${esc(lg.weight ?? '')}" placeholder="pagi, sebelum makan" /></label>
              <label class="field"><span>👟 Langkah</span><input class="input" type="number" inputmode="numeric" name="stepCount" value="${esc(lg.stepCount ?? '')}" /></label>
              <label class="field"><span>🔥 Kalori (kkal)</span><input class="input" type="number" inputmode="numeric" name="kcal" value="${esc(lg.kcal ?? '')}" /></label>
              <label class="field"><span>🍗 Protein (g)</span><input class="input" type="number" inputmode="numeric" name="protein" value="${esc(lg.protein ?? '')}" /></label>
              <label class="field"><span>💧 Air (ml)</span><input class="input" type="number" inputmode="numeric" step="50" name="waterMl" value="${esc(lg.waterMl ?? '')}" /></label>
              <label class="switch-row diet-workout"><input type="checkbox" name="workout" ${lg.workout === true ? 'checked' : ''} /> <span>🏋️ Latihan selesai</span></label>
            </div>
            <details ${dt.MEASURE_KEYS.some((k) => n(lg[k]) != null) ? 'open' : ''}>
              <summary class="small"><b>📏 Lingkar tubuh (cm)</b> <span class="muted">(tiap 2 minggu)</span></summary>
              <div class="grid-2">
                ${dt.MEASURES.map((m) => `<label class="field"><span>${m.label}</span><input class="input" type="number" inputmode="decimal" step="0.1" name="${m.key}" value="${esc(lg[m.key] ?? '')}" /></label>`).join('')}
              </div>
            </details>
            <label class="field"><span>Catatan</span><input class="input" name="note" value="${esc(lg.note || '')}" placeholder="mis. haid hari ke-2, makan bareng teman" /></label>
            <button class="btn btn--primary btn--block" type="submit">💾 Simpan catatan</button>
          </form>`,
      });
      const f = sheet.el.querySelector('[data-logf]');
      f.date.addEventListener('change', () => {
        if (!f.date.value || f.date.value > today()) return;
        sheet.close();
        logSheet(f.date.value);
      });
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          const patch = { workout: f.workout.checked, note: f.note.value };
          dt.LOG_FIELDS.forEach((k) => (patch[k] = f[k].value));
          dt.saveLog(f.date.value || date, patch);
          sheet.close();
          toast('💾 Catatan disimpan');
          draw();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    }

    /* ---------- Panel: per minggu ---------- */
    function weeksSheet() {
      const list = dt.weeklySummary(plan, today()).reverse();
      openSheet({
        title: '📅 Per minggu',
        body: list.length
          ? `<div class="diet-weeks">
              <div class="diet-weeks__row diet-weeks__head"><span>Mg</span><span>Target</span><span>Rata-rata</span><span>Timbang</span><span>Langkah</span></div>
              ${list.map((w) => `<div class="diet-weeks__row">
                <span><b>${w.week}</b><small>${short(w.from)}–${short(w.to)}</small></span>
                <span>${kg(w.target)}</span>
                <span class="${w.diff == null ? '' : w.diff <= 0.3 ? 'text-ok' : w.diff > 1.5 ? 'text-danger' : 'text-warn'}">${kg(w.average)}${w.diff != null ? `<small>${w.diff > 0 ? '+' : ''}${w.diff.toFixed(1).replace('.', ',')}</small>` : ''}</span>
                <span>${w.weighIns}×${w.workouts ? `<small>🏋️ ${w.workouts}</small>` : ''}</span>
                <span>${w.steps != null ? fmtNum(w.steps) : '–'}</span>
              </div>`).join('')}
            </div>
            <p class="muted small">Target = checkpoint di akhir minggu. Yang dinilai rata-rata timbang seminggu, bukan angka harian.</p>`
          : '<p class="muted">Belum ada minggu yang berjalan.</p>',
      });
    }

    /* ---------- Panel: evaluasi ---------- */
    function alertsSheet() {
      const sheet = openSheet({
        title: '🔔 Evaluasi & saran',
        body: alerts.length
          ? `<ul class="diet-alerts">${alerts.map((a) => `<li class="diet-alert diet-alert--${a.tone}"><span>${a.icon}</span><p>${esc(a.text)}${a.icon === '📏' ? '<br><button type="button" class="btn btn--primary btn--sm" data-go-measure>📏 Ukur sekarang</button>' : ''}</p></li>`).join('')}</ul>`
          : '<p class="muted">Belum ada catatan. Timbang 3× seminggu supaya evaluasi bisa dihitung.</p>',
      });
      sheet.el.querySelector('[data-go-measure]')?.addEventListener('click', () => {
        sheet.close();
        measureSheet(today());
      });
    }

    /* ---------- Panel: timbang & ukur lingkar ---------- */
    function measureSheet(date) {
      const lg = dt.getLog(date) || {};
      const prev = measures.filter((r) => r.date < date);
      const last = (k) => [...prev].reverse().find((r) => n(r[k]) != null);
      const lastW = dt.listLogs('0000-01-01', addDays(date, -1)).filter((r) => n(r.weight) != null).pop();
      const mt = plan.measureTargets || {};
      const hint = (r, k, unit) => (r ? `terakhir ${d1(n(r[k]))} ${unit} · ${short(r.date)}` : 'belum pernah');
      const sheet = openSheet({
        title: '📏 Timbang & ukur lingkar',
        body: `
          <form class="form" data-measuref>
            <label class="field"><span>Tanggal</span><input class="input" type="date" name="date" value="${date}" max="${today()}" /></label>
            <label class="field"><span>⚖️ Berat badan (kg)</span><input class="input" type="number" inputmode="decimal" step="0.1" name="weight" value="${esc(lg.weight ?? '')}" placeholder="pagi, sesudah ke toilet, sebelum makan" /><small class="muted">${hint(lastW, 'weight', 'kg')}</small></label>
            <div class="diet-mfields">
              ${dt.MEASURES.map((m) => `<label class="field diet-mfield"><span><i class="diet-dot is-${m.key}"></i>${m.label} (cm)</span><small class="muted">📐 ${m.how}</small><input class="input" type="number" inputmode="decimal" step="0.1" name="${m.key}" value="${esc(lg[m.key] ?? '')}" /><small class="muted">${hint(last(m.key), m.key, 'cm')}${mt[m.key] ? ` · 🎯 ${d1(mt[m.key])}` : ''}</small></label>`).join('')}
            </div>
            <p class="small muted">Pita pas di kulit, tidak menekan, buang napas biasa. Ukur di sisi yang sama (lengan kanan), pagi hari, tiap 2 minggu. Boleh diisi sebagian.</p>
            <button class="btn btn--primary btn--block" type="submit">💾 Simpan</button>
          </form>`,
      });
      const f = sheet.el.querySelector('[data-measuref]');
      f.date.addEventListener('change', () => {
        if (!f.date.value || f.date.value > today()) return;
        sheet.close();
        measureSheet(f.date.value);
      });
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const keys = ['weight', ...dt.MEASURE_KEYS];
        if (!keys.some((k) => f[k].value !== '') && !dt.getLog(f.date.value)) return toast('Isi berat atau lingkar dulu', 'error');
        try {
          const patch = {};
          keys.forEach((k) => (patch[k] = f[k].value));
          dt.saveLog(f.date.value || date, patch);
          sheet.close();
          toast('💾 Ukuran disimpan');
          if (dt.MEASURE_KEYS.some((k) => f[k].value !== '')) {
            try {
              sessionStorage.setItem('diet-chart', 'm');
            } catch {}
          }
          draw();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    }

    /* ---------- Panel: target lingkar ---------- */
    function measureTargetsSheet() {
      const mt = plan.measureTargets || {};
      const last = dt.latestMeasures();
      const nowKg = latest?.avg7 ?? latest?.weight ?? plan.startWeight;
      const kgLeft = Math.max(0, nowKg - plan.targetWeight);
      const sheet = openSheet({
        title: '🎯 Target lingkar',
        body: `
          <form class="form" data-mtf>
            <p class="small muted">Target di akhir program (${dMon(dt.endDate(plan))}). Kosongkan kalau tidak mau pasang target.</p>
            <div class="diet-mfields">
              ${dt.MEASURES.map((m) => `<label class="field diet-mfield"><span><i class="diet-dot is-${m.key}"></i>${m.label} (cm)</span><small class="muted">${last[m.key] ? `sekarang ${d1(last[m.key].v)} cm` : 'belum diukur'}${m.key === 'waist' ? ` · sehat &lt; ${dt.WAIST_HEALTHY}` : ''}</small><input class="input" type="number" inputmode="decimal" step="0.5" name="${m.key}" value="${esc(mt[m.key] ?? '')}" /></label>`).join('')}
            </div>
            <button type="button" class="btn btn--ghost btn--block" data-suggest>✨ Isi perkiraan (sisa ${kg(kgLeft)})</button>
            <p class="small muted">Perkiraan kasar dari ukuran terakhir: ± 1 cm pinggang & perut, 0,8 cm panggul, 0,3 cm lengan per 1 kg turun. Batas sehat pinggang perempuan Asia &lt; ${dt.WAIST_HEALTHY} cm, rasio pinggang/panggul ≤ 0,85.</p>
            <button class="btn btn--primary btn--block" type="submit">💾 Simpan target</button>
          </form>`,
      });
      const f = sheet.el.querySelector('[data-mtf]');
      f.querySelector('[data-suggest]').addEventListener('click', () => {
        const sug = dt.suggestMeasureTargets(plan, kgLeft);
        if (!Object.keys(sug).length) return toast('Ukur lingkar dulu supaya bisa diperkirakan', 'warn');
        Object.entries(sug).forEach(([k, v]) => (f[k].value = v));
      });
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          const targets = {};
          dt.MEASURE_KEYS.forEach((k) => (targets[k] = f[k].value));
          dt.savePlan({ ...plan, measureTargets: targets });
          sheet.close();
          toast('🎯 Target lingkar disimpan');
          draw();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    }

    /** Riwayat satu ukuran: [{date, v}] urut tanggal. */
    function seriesOf(k) {
      return measures.filter((r) => n(r[k]) != null).map((r) => ({ date: r.date, v: n(r[k]) }));
    }

    /* ---------- Ringkasan lingkar (di bawah grafik lingkar) ---------- */
    function measureChips() {
      if (!measures.length) return '<p class="small muted center">Belum ada ukuran lingkar. Ukur pinggang, perut, panggul & lengan sebagai patokan awal.</p>';
      const chip = (m) => {
        const rows = seriesOf(m.key);
        if (!rows.length) return '';
        const cur = rows[rows.length - 1].v;
        const d = cur - rows[0].v;
        const tg = n((plan.measureTargets || {})[m.key]);
        const left = tg != null ? cur - tg : null;
        return `<span class="${rows.length > 1 && d < 0 ? 'is-ok' : ''}"><i class="diet-dot is-${m.key}"></i>${m.label}<b>${d1(cur)}</b>${rows.length > 1 ? `${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d).toFixed(1).replace('.', ',')} cm` : 'awal'}${tg != null ? `<small class="diet-cps__tg">🎯 ${d1(tg)}${left > 0.05 ? ` · ${d1(left)} lagi` : ' ✅'}</small>` : ''}</span>`;
      };
      const lastBoth = [...measures].reverse().find((r) => n(r.waist) != null && n(r.hip) != null);
      const ratio = lastBoth ? n(lastBoth.waist) / n(lastBoth.hip) : null;
      const lastD = measures[measures.length - 1].date;
      return `<div class="diet-cps">
        ${dt.MEASURES.map(chip).join('')}
        ${ratio ? `<span class="${ratio <= 0.85 ? 'is-ok' : ''}">Pinggang/panggul<b>${ratio.toFixed(2).replace('.', ',')}</b>${ratio <= 0.85 ? 'sehat ≤ 0,85' : 'target ≤ 0,85'}</span>` : ''}
        <span>Terakhir<b>${short(lastD)}</b>${((x) => (x ? `${x} hari lalu` : 'hari ini'))(diffDays(lastD, today()))}</span>
      </div>`;
    }

    /* ---------- Grafik lingkar: perubahan (cm) dibanding ukuran pertama ---------- */
    function measureChart(box, plan) {
      if (!measures.length) {
        box.innerHTML = '<div class="diet-chart__empty">📏<span>Grafik lingkar tubuh muncul setelah ukuran pertama.</span></div>';
        return;
      }
      const w = Math.max(280, box.clientWidth || 320);
      const H = 200;
      const P = { t: 14, r: 12, b: 24, l: 34 };
      const wkOfDate = (d) => diffDays(plan.startDate, d) / 7;
      const minWk = Math.min(0, ...measures.map((r) => wkOfDate(r.date)));
      const X = (wk) => P.l + ((Math.min(plan.weeks, wk) - minWk) / (plan.weeks - minWk)) * (w - P.l - P.r);
      const all = dt.MEASURES.map((m) => {
        const rows = seriesOf(m.key);
        return { ...m, rows: rows.map((r) => ({ ...r, d: r.v - rows[0].v })) };
      }).filter((m) => m.rows.length);
      const mt = plan.measureTargets || {};
      all.forEach((m) => (m.tgt = n(mt[m.key]) != null ? n(mt[m.key]) - m.rows[0].v : null));
      const deltas = all.flatMap((m) => [...m.rows.map((r) => r.d), ...(m.tgt != null ? [m.tgt] : [])]);
      const lo = Math.floor(Math.min(0, ...deltas) - 1);
      const hi = Math.ceil(Math.max(0, ...deltas) + 1);
      const Y = (v) => P.t + ((hi - v) / (hi - lo)) * (H - P.t - P.b);
      const step = hi - lo > 16 ? 5 : hi - lo > 7 ? 2 : 1;
      const grid = [];
      for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) grid.push(`<line class="${v === 0 ? 'chart__base' : 'chart__grid'}" x1="${P.l}" x2="${w - P.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="chart__axis" x="${P.l - 6}" y="${Y(v) + 4}" text-anchor="end">${v > 0 ? '+' + v : v < 0 ? '−' + -v : 0}</text>`);
      const tline = (m) =>
        m.tgt == null
          ? ''
          : `<line class="diet-mchart__tgt is-${m.key}" x1="${X(wkOfDate(m.rows[0].date))}" y1="${Y(0)}" x2="${X(plan.weeks)}" y2="${Y(m.tgt)}"/><circle class="diet-mchart__tdot is-${m.key}" cx="${X(plan.weeks)}" cy="${Y(m.tgt)}" r="3.5"/>`;
      const series = (m) => {
        const pts = m.rows.map((r) => [X(wkOfDate(r.date)), Y(r.d)]);
        return `${pts.length > 1 ? `<path class="diet-mchart__line is-${m.key}" d="${pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')}"/>` : ''}
          ${pts.map((p) => `<circle class="diet-mchart__dot is-${m.key}" cx="${p[0]}" cy="${p[1]}" r="3.5"/>`).join('')}`;
      };
      const phaseLines = plan.phases.slice(0, -1).map((p) => `<line class="diet-chart__phase" x1="${X(p.toWeek)}" x2="${X(p.toWeek)}" y1="${P.t}" y2="${H - P.b}"/>`).join('');
      const nowWk = wkOfDate(today());
      const now = nowWk >= minWk && nowWk <= plan.weeks ? `<line class="diet-chart__now" x1="${X(nowWk)}" x2="${X(nowWk)}" y1="${P.t}" y2="${H - P.b}"/>` : '';
      const xl = [0, ...plan.phases.map((p) => p.toWeek)].map((wk) => `<text class="chart__axis" x="${X(wk)}" y="${H - 6}" text-anchor="${wk === 0 && minWk === 0 ? 'start' : wk === plan.weeks ? 'end' : 'middle'}">Mg ${wk}</text>`).join('');
      box.innerHTML = `<svg width="${w}" height="${H}" role="img" aria-label="Grafik perubahan lingkar tubuh">
          ${grid.join('')}${phaseLines}${now}${all.map(tline).join('')}${all.map(series).join('')}${xl}</svg>
        <p class="small muted diet-mkey">Perubahan (cm) sejak ukuran pertama · di bawah 0 = mengecil${all.some((m) => m.tgt != null) ? ' · garis putus-putus = menuju target' : ''}</p>`;
    }

    /* ---------- Panel: fase ---------- */
    function phasesSheet() {
      openSheet({
        title: '🧭 Fase & target makan',
        body: `<div class="diet-phases">
          ${plan.phases.map((p, i) => {
            const from = i ? plan.phases[i - 1].toWeek + 1 : 1;
            const on = week >= from && week <= p.toWeek;
            const steps = p.stepsMin ? `${d1(p.stepsMin)}${p.stepsMax ? '–' + d1(p.stepsMax) : ''} langkah` : '';
            return `<div class="diet-phase ${on ? 'is-on' : ''}">
              <div><b>${esc(p.name)}</b> <small class="muted">mg ${from}–${p.toWeek} · ${dMon(dt.weekRange(plan, from).from)} – ${dMon(dt.weekRange(plan, p.toWeek).to)}${on ? ' · sekarang' : ''}</small></div>
              <small>${d1(p.kcal)} kkal${p.protein ? ` · P ${p.protein} g` : ''}${p.carbs ? ` · K ${p.carbs} g` : ''}${p.fat ? ` · L ${p.fat} g` : ''}${steps ? ` · ${steps}` : ''}${p.refeedKcal ? ` · Sabtu refeed ${d1(p.refeedKcal)} kkal` : ''}</small>
              <small class="muted">Target akhir ${dayShort(dt.weekRange(plan, p.toWeek).to)}: <b>${kg(dt.targetAt(plan, p.toWeek))}</b></small>
            </div>`;
          }).join('')}
        </div>
        <p class="muted small">Minimal ${d1(plan.minKcal)} kkal/hari · air ${d1(plan.waterMl)} ml/hari.</p>`,
      });
    }

    /* ---------- Grafik ---------- */
    function chart(box, plan) {
      const w = Math.max(280, box.clientWidth || 320);
      const H = 210;
      const P = { t: 14, r: 12, b: 24, l: 34 };
      const pts = dt.targetPoints(plan);
      const logs = dt.listLogs(addDays(plan.startDate, -7), dt.endDate(plan)).filter((r) => n(r.weight) != null);
      const ws = dt.weeklySummary(plan, today()).filter((x) => x.average != null);
      const vals = [...pts.map((p) => p.weight), ...logs.map((r) => n(r.weight))];
      const lo = Math.floor(Math.min(...vals) - 1);
      const hi = Math.ceil(Math.max(...vals) + 1);
      const X = (wk) => P.l + (Math.max(-0.5, Math.min(plan.weeks, wk)) / plan.weeks) * (w - P.l - P.r);
      const Y = (v) => P.t + ((hi - v) / (hi - lo)) * (H - P.t - P.b);
      const wkOfDate = (d) => diffDays(plan.startDate, d) / 7;
      const step = hi - lo > 12 ? 5 : hi - lo > 6 ? 2 : 1;
      const grid = [];
      for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) grid.push(`<line class="chart__grid" x1="${P.l}" x2="${w - P.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="chart__axis" x="${P.l - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`);
      const phaseLines = plan.phases.slice(0, -1).map((p) => `<line class="diet-chart__phase" x1="${X(p.toWeek)}" x2="${X(p.toWeek)}" y1="${P.t}" y2="${H - P.b}"/>`).join('');
      const target = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.week).toFixed(1)},${Y(p.weight).toFixed(1)}`).join(' ');
      const tdots = pts.map((p) => `<circle class="diet-chart__cp" cx="${X(p.week)}" cy="${Y(p.weight)}" r="3.5"/><text class="chart__axis" x="${X(p.week)}" y="${Y(p.weight) - 7}" text-anchor="middle">${String(p.weight).replace('.', ',')}</text>`).join('');
      const avgPath = ws.map((x, i) => `${i ? 'L' : 'M'}${X(x.week - 0.5).toFixed(1)},${Y(x.average).toFixed(1)}`).join(' ');
      const dots = logs.map((r) => `<circle class="diet-chart__dot" cx="${X(wkOfDate(r.date))}" cy="${Y(n(r.weight))}" r="2.6"/>`).join('');
      const nowWk = wkOfDate(today());
      const now = nowWk >= 0 && nowWk <= plan.weeks ? `<line class="diet-chart__now" x1="${X(nowWk)}" x2="${X(nowWk)}" y1="${P.t}" y2="${H - P.b}"/>` : '';
      const xl = [0, ...plan.phases.map((p) => p.toWeek)].map((wk) => `<text class="chart__axis" x="${X(wk)}" y="${H - 6}" text-anchor="${wk === 0 ? 'start' : wk === plan.weeks ? 'end' : 'middle'}">Mg ${wk}</text>`).join('');
      box.innerHTML = `<svg width="${w}" height="${H}" role="img" aria-label="Grafik berat badan dibanding target">
        ${grid.join('')}${phaseLines}${now}
        <path class="diet-chart__target" d="${target}"/>${tdots}
        ${ws.length > 1 ? `<path class="diet-chart__avg" d="${avgPath}"/>` : ''}
        ${ws.map((x) => `<circle class="diet-chart__avgdot" cx="${X(x.week - 0.5)}" cy="${Y(x.average)}" r="3.5"/>`).join('')}
        ${dots}${xl}</svg>`;
    };

    /* ---------- Form program ---------- */
    function editPlan(preset) {
      const p = preset || dt.getPlan() || { name: 'Program diet', startDate: today(), weeks: 12, minKcal: 1200, waterMl: 2000, phases: [{ name: 'Fase 1', toWeek: 12 }], checkpoints: [] };
      const phaseRow = (f = {}) => `
        <div class="diet-phase-form" data-phase>
          <div class="grid-2">
            <label class="field"><span>Nama fase</span><input class="input" name="pname" value="${esc(f.name || '')}" placeholder="Adaptasi" /></label>
            <label class="field"><span>Sampai minggu ke-</span><input class="input" type="number" name="ptoWeek" value="${esc(f.toWeek ?? '')}" /></label>
            <label class="field"><span>Kalori / hari</span><input class="input" type="number" name="pkcal" value="${esc(f.kcal ?? '')}" /></label>
            <label class="field"><span>Protein (g)</span><input class="input" type="number" name="pprotein" value="${esc(f.protein ?? '')}" /></label>
            <label class="field"><span>Karbo (g)</span><input class="input" type="number" name="pcarbs" value="${esc(f.carbs ?? '')}" /></label>
            <label class="field"><span>Lemak (g)</span><input class="input" type="number" name="pfat" value="${esc(f.fat ?? '')}" /></label>
            <label class="field"><span>Langkah min</span><input class="input" type="number" name="pstepsMin" value="${esc(f.stepsMin ?? '')}" /></label>
            <label class="field"><span>Langkah maks</span><input class="input" type="number" name="pstepsMax" value="${esc(f.stepsMax ?? '')}" /></label>
            <label class="field"><span>Refeed Sabtu (kkal)</span><input class="input" type="number" name="prefeedKcal" value="${esc(f.refeedKcal ?? '')}" placeholder="kosong = tidak ada" /></label>
            <button type="button" class="btn btn--ghost btn--sm text-danger" data-rm>Hapus fase</button>
          </div>
        </div>`;
      const cpRow = (c = {}) => `
        <div class="grid-2" data-cp>
          <label class="field"><span>Akhir minggu ke-</span><input class="input" type="number" name="cweek" value="${esc(c.week ?? '')}" /></label>
          <label class="field"><span>Target (kg)</span><input class="input" type="number" step="0.1" name="cweight" value="${esc(c.weight ?? '')}" /></label>
        </div>`;
      const sheet = openSheet({
        title: '🥗 Program diet',
        body: `
          <form class="form" data-plan>
            <label class="field"><span>Nama program</span><input class="input" name="name" value="${esc(p.name || '')}" /></label>
            <div class="grid-2">
              <label class="field"><span>Mulai tanggal</span><input class="input" type="date" name="startDate" value="${esc(p.startDate || '')}" required /></label>
              <label class="field"><span>Lama (minggu)</span><input class="input" type="number" name="weeks" value="${esc(p.weeks ?? '')}" required /></label>
              <label class="field"><span>Berat awal (kg)</span><input class="input" type="number" step="0.1" name="startWeight" value="${esc(p.startWeight ?? '')}" required /></label>
              <label class="field"><span>Berat target (kg)</span><input class="input" type="number" step="0.1" name="targetWeight" value="${esc(p.targetWeight ?? '')}" required /></label>
              <label class="field"><span>Tinggi (cm)</span><input class="input" type="number" step="0.1" name="heightCm" value="${esc(p.heightCm ?? '')}" /></label>
              <label class="field"><span>Air / hari (ml)</span><input class="input" type="number" name="waterMl" value="${esc(p.waterMl ?? '')}" /></label>
              <label class="field"><span>Kalori minimum</span><input class="input" type="number" name="minKcal" value="${esc(p.minKcal ?? 1200)}" /></label>
            </div>
            <h3>Fase</h3>
            <div data-phases>${(p.phases || []).map(phaseRow).join('')}</div>
            <button type="button" class="btn btn--ghost btn--sm" data-add-phase>+ Tambah fase</button>
            <h3>Checkpoint berat</h3>
            <p class="muted small">Target berat di akhir minggu tertentu. Di antara checkpoint dihitung garis lurus. Minggu terakhir = berat target.</p>
            <div data-cps>${(p.checkpoints || []).map(cpRow).join('')}</div>
            <div class="row gap-sm">
              <button type="button" class="btn btn--ghost btn--sm" data-add-cp>+ Checkpoint</button>
              <button type="button" class="btn btn--ghost btn--sm" data-auto-cp>Isi otomatis (tiap 4 mg)</button>
            </div>
            <button class="btn btn--primary btn--block" type="submit">💾 Simpan program</button>
            <button type="button" class="btn btn--ghost btn--block" data-imp-open>📋 Tempel kode program</button>
            ${p.id ? '<button type="button" class="btn btn--danger-soft btn--block" data-del>🗑️ Hapus program</button><p class="muted small center">Menghapus program tidak menghapus catatan timbang harian.</p>' : ''}
          </form>`,
      });
      const f = sheet.el.querySelector('[data-plan]');
      const bindRm = () => f.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => b.closest('[data-phase]').remove()));
      bindRm();
      f.querySelector('[data-add-phase]').addEventListener('click', () => {
        f.querySelector('[data-phases]').insertAdjacentHTML('beforeend', phaseRow());
        bindRm();
      });
      f.querySelector('[data-add-cp]').addEventListener('click', () => f.querySelector('[data-cps]').insertAdjacentHTML('beforeend', cpRow()));
      f.querySelector('[data-auto-cp]').addEventListener('click', () => {
        const s = n(f.startWeight.value);
        const t = n(f.targetWeight.value);
        const wk = n(f.weeks.value);
        if (!s || !t || !wk) return toast('Isi berat awal, target & lama program dulu', 'warn');
        f.querySelector('[data-cps]').innerHTML = dt.linearCheckpoints({ startWeight: s, targetWeight: t, weeks: wk }).map(cpRow).join('');
      });
      f.querySelector('[data-imp-open]').addEventListener('click', () => {
        sheet.close();
        importPlan();
      });
      f.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!(await confirmDialog('Hapus program diet ini? Catatan timbang harian tetap disimpan.', { okText: 'Hapus', danger: true }))) return;
        dt.deletePlan(p.id);
        sheet.close();
        toast('Program dihapus');
        draw();
      });
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const val = (row, k) => row.querySelector(`[name=${k}]`).value;
        try {
          dt.savePlan({
            id: preset ? undefined : p.id,
            name: f.name.value, startDate: f.startDate.value, weeks: f.weeks.value,
            startWeight: f.startWeight.value, targetWeight: f.targetWeight.value, heightCm: f.heightCm.value,
            waterMl: f.waterMl.value, minKcal: f.minKcal.value,
            phases: [...f.querySelectorAll('[data-phase]')].map((r) => ({
              name: val(r, 'pname'), toWeek: val(r, 'ptoWeek'), kcal: val(r, 'pkcal'), protein: val(r, 'pprotein'), carbs: val(r, 'pcarbs'), fat: val(r, 'pfat'),
              stepsMin: val(r, 'pstepsMin'), stepsMax: val(r, 'pstepsMax'), refeedKcal: val(r, 'prefeedKcal'),
            })),
            checkpoints: [...f.querySelectorAll('[data-cp]')].map((r) => ({ week: val(r, 'cweek'), weight: val(r, 'cweight') })),
            measureTargets: p.measureTargets,
          });
          sheet.close();
          toast('🥗 Program disimpan');
          draw();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    };

    function importPlan() {
      const sheet = openSheet({
        title: '📋 Tempel kode program',
        body: `
          <form class="form" data-imp>
            <p class="muted small">Tempel kode program (format JSON) yang sudah disiapkan. Program lama akan diganti; catatan harian tetap.</p>
            <textarea class="input" name="code" rows="8" placeholder='{"name":"…","startDate":"2026-12-14", …}'></textarea>
            <button class="btn btn--primary btn--block" type="submit">Pakai program ini</button>
          </form>`,
      });
      sheet.el.querySelector('[data-imp]').addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          dt.importPlan(e.target.code.value);
          sheet.close();
          toast('🥗 Program dipasang');
          draw();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    };

}

const LOG_KEYS = ['weight', 'kcal', 'protein', 'stepCount', 'waterMl', ...dt.MEASURE_KEYS];
