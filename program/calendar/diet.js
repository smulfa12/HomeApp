/**
 * Diet — program diet bertahap & monitoring.
 * - Target hari ini dari fase berjalan (kalori, protein, karbo, lemak, langkah, air)
 * - Catatan harian: timbang, langkah, kalori, protein, air, latihan, lingkar
 * - Grafik berat vs target checkpoint, rata-rata mingguan, peringatan program
 * Data pribadi per akun.
 */
import { pageHeader, esc, toast, openSheet, confirmDialog } from '../../service/ui.service.js';
import { today, dateLabel } from '../../service/format.service.js';
import * as dt from '../../service/diet.service.js';
import { addDays, diffDays } from '../../service/health.service.js';

const { kg, fmtNum } = dt;
const n = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
/** "Sab 19/12" */
const dayShort = (iso) => `${DAYS[new Date(iso + 'T00:00:00').getDay()]} ${short(iso)}`;
const short = (iso) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${d}/${m}`;
};

export default {
  path: '/kalender/diet',
  title: 'Diet',
  render(el, params) {
    let date = /^\d{4}-\d{2}-\d{2}$/.test(params.d || '') ? params.d : today();

    const draw = () => {
      const plan = dt.getPlan();
      el.innerHTML = `
        ${pageHeader({ title: 'Diet', subtitle: 'Program, target & monitoring berat badan', emoji: '🥗', tone: 'mint', back: '#/kalender' })}
        ${plan ? dashboard(plan) : emptyState()}
        <p class="muted small center">🔒 Hanya bisa dilihat akun ini. Bukan pengganti saran dokter / ahli gizi.</p>`;
      bind(plan);
    };

    /* ---------- Belum ada program ---------- */
    const emptyState = () => `
      <section class="card">
        <h2>Belum ada program diet</h2>
        <p class="muted small">Isi berat awal & target, lalu target tiap fase (kalori, protein, langkah). Checkpoint berat per minggu dipakai untuk grafik & penilaian rata-rata mingguan.</p>
        <button class="btn btn--primary btn--block" data-edit>✍️ Buat program</button>
        <button class="btn btn--ghost btn--block" data-import>📋 Tempel kode program</button>
      </section>`;

    /* ---------- Dashboard ---------- */
    const dashboard = (plan) => {
      const week = dt.weekOf(plan, today());
      const t = dt.targetsFor(plan, date);
      const latest = dt.latestWeight();
      const nowW = latest?.avg7 ?? latest?.weight ?? null;
      const lost = nowW != null ? plan.startWeight - nowW : 0;
      const total = plan.startWeight - plan.targetWeight;
      const pct = total > 0 ? Math.max(0, Math.min(100, (lost / total) * 100)) : 0;
      const tgtNow = dt.targetAt(plan, Math.min(Math.max(week, 0), plan.weeks));
      const b = dt.bmi(nowW ?? plan.startWeight, plan.heightCm);
      const status = week === 0 ? `Mulai ${dateLabel(plan.startDate)}` : week > plan.weeks ? 'Program selesai 🎉' : `Minggu ${week} dari ${plan.weeks} · ${esc(dt.phaseOf(plan, week).name)}`;

      return `
        <section class="card diet-hero tone-mint">
          <div class="card__head"><h2>${esc(plan.name)}</h2><button class="link" data-edit>Ubah</button></div>
          <p class="small"><b>${status}</b></p>
          <div class="stat-row">
            <div class="stat"><span>Berat sekarang</span><strong class="small-num">${kg(nowW)}</strong><small class="muted">${latest ? (latest.avg7 != null ? 'rata-rata 7 hari' : short(latest.date)) : 'belum timbang'}</small></div>
            <div class="stat"><span>Target ${week > 0 && week <= plan.weeks ? dayShort(dt.weekRange(plan, week).to) : 'minggu ini'}</span><strong class="small-num">${kg(tgtNow)}</strong><small class="muted">${nowW != null && week > 0 ? diffText(nowW - tgtNow) : '&nbsp;'}</small></div>
            <div class="stat"><span>BMI</span><strong class="small-num">${b ? b.toFixed(1).replace('.', ',') : '–'}</strong><small class="muted">${dt.bmiLabel(b) || '&nbsp;'}</small></div>
          </div>
          <div class="bar-list__label small"><span>${kg(plan.startWeight)} → ${kg(plan.targetWeight)}</span><span>turun ${kg(Math.max(0, lost))} dari ${kg(total)}</span></div>
          <div class="bar bar--light"><span style="width:${pct.toFixed(0)}%"></span></div>
        </section>

        ${todayCard(plan, t)}

        <section class="card">
          <div class="card__head"><h2>📉 Berat vs target</h2></div>
          <div data-chart class="diet-chart"></div>
          <p class="muted small"><span class="diet-key diet-key--target"></span>target &nbsp; <span class="diet-key diet-key--avg"></span>rata-rata mingguan &nbsp; <span class="diet-key diet-key--dot"></span>timbang</p>
        </section>

        ${alertsCard(plan)}
        ${weeksCard(plan)}
        ${phasesCard(plan, week)}

        <section class="card">
          <button class="btn btn--ghost btn--block" data-import>📋 Tempel kode program</button>
          <button class="btn btn--ghost btn--block text-danger" data-del>🗑️ Hapus program</button>
          <p class="muted small center">Menghapus program tidak menghapus catatan timbang harian.</p>
        </section>`;
    };

    const diffText = (d) => (Math.abs(d) <= 0.2 ? '✅ sesuai target' : d < 0 ? `✅ ${kg(-d)} lebih baik` : `${kg(d)} di atas target`);

    /** Kartu target & catatan untuk tanggal terpilih. */
    const todayCard = (plan, t) => {
      const log = dt.getLog(date) || {};
      const meter = (label, val, target, unit, mode) => {
        const v = n(val);
        if (!target) return '';
        const ratio = v == null ? 0 : v / target;
        const ok = mode === 'max' ? v != null && v <= target * 1.05 : ratio >= 1;
        const tone = v == null ? '' : ok ? 'bar--ok' : mode === 'max' && v > target ? 'bar--danger' : 'bar--warn';
        return `<li><div class="bar-list__label"><span>${label}</span><span><b>${v == null ? '–' : fmtNum(v)}</b> / ${fmtNum(target)} ${unit}</span></div>
          <div class="bar ${tone}"><span style="width:${Math.min(100, ratio * 100).toFixed(0)}%"></span></div></li>`;
      };
      const stepsTxt = t.stepsMin ? `${fmtNum(t.stepsMin)}${t.stepsMax ? '–' + fmtNum(t.stepsMax) : ''}` : '';
      return `
        <section class="card">
          <div class="cal__nav">
            <button class="icon-btn icon-btn--sm" data-day="-1" aria-label="Hari sebelumnya">‹</button>
            <button class="cal__title" data-today>${date === today() ? 'Hari ini' : dateLabel(date)}</button>
            <button class="icon-btn icon-btn--sm" data-day="1" aria-label="Hari berikutnya" ${date >= today() ? 'disabled' : ''}>›</button>
          </div>
          <p class="small muted center">${t.week ? `Minggu ${t.week} · ${esc(t.phase.name)}` : 'Sebelum program mulai'}${t.refeed ? ' · 🍚 <b>Refeed day</b>' : ''}</p>
          <div class="diet-targets">
            <span><b>${fmtNum(t.kcal)}</b> kkal</span>
            ${t.protein ? `<span><b>${t.protein}</b> g protein</span>` : ''}
            ${t.carbs ? `<span><b>${t.carbs}</b> g karbo</span>` : ''}
            ${t.fat ? `<span><b>${t.fat}</b> g lemak</span>` : ''}
            ${stepsTxt ? `<span><b>${stepsTxt}</b> langkah</span>` : ''}
            ${t.waterMl ? `<span><b>${(t.waterMl / 1000).toLocaleString('id-ID')}</b> L air</span>` : ''}
          </div>
          <ul class="bar-list">
            ${meter('🔥 Kalori', log.kcal, t.kcal, 'kkal', 'max')}
            ${meter('🍗 Protein', log.protein, t.protein, 'g')}
            ${meter('👟 Langkah', log.stepCount, t.stepsMin, '')}
            ${meter('💧 Air', log.waterMl, t.waterMl, 'ml')}
          </ul>
          <form class="form diet-log" data-log>
            <div class="grid-2">
              <label class="field"><span>⚖️ Berat (kg)</span><input class="input" type="number" inputmode="decimal" step="0.1" name="weight" value="${esc(log.weight ?? '')}" placeholder="pagi, sebelum makan" /></label>
              <label class="field"><span>👟 Langkah</span><input class="input" type="number" inputmode="numeric" name="stepCount" value="${esc(log.stepCount ?? '')}" /></label>
              <label class="field"><span>🔥 Kalori (kkal)</span><input class="input" type="number" inputmode="numeric" name="kcal" value="${esc(log.kcal ?? '')}" /></label>
              <label class="field"><span>🍗 Protein (g)</span><input class="input" type="number" inputmode="numeric" name="protein" value="${esc(log.protein ?? '')}" /></label>
              <label class="field"><span>💧 Air (ml)</span><input class="input" type="number" inputmode="numeric" step="50" name="waterMl" value="${esc(log.waterMl ?? '')}" /></label>
              <label class="switch-row diet-workout"><input type="checkbox" name="workout" ${log.workout === true ? 'checked' : ''} /> <span>🏋️ Latihan selesai</span></label>
            </div>
            <details ${n(log.waist) != null || n(log.hip) != null ? 'open' : ''}>
              <summary class="small"><b>📏 Lingkar pinggang & panggul</b> <span class="muted">(tiap 2 minggu)</span></summary>
              <div class="grid-2">
                <label class="field"><span>Pinggang (cm)</span><input class="input" type="number" inputmode="decimal" step="0.1" name="waist" value="${esc(log.waist ?? '')}" /></label>
                <label class="field"><span>Panggul (cm)</span><input class="input" type="number" inputmode="decimal" step="0.1" name="hip" value="${esc(log.hip ?? '')}" /></label>
              </div>
            </details>
            <label class="field"><span>Catatan</span><input class="input" name="note" value="${esc(log.note || '')}" placeholder="mis. haid hari ke-2, makan bareng teman" /></label>
            <button class="btn btn--primary btn--block" type="submit">💾 Simpan catatan</button>
          </form>
        </section>`;
    };

    const alertsCard = (plan) => {
      const list = dt.alerts(plan, today());
      if (!list.length) return '';
      return `<section class="card">
        <div class="card__head"><h2>🔔 Evaluasi & saran</h2></div>
        <ul class="diet-alerts">${list.map((a) => `<li class="diet-alert diet-alert--${a.tone}"><span>${a.icon}</span><p>${esc(a.text)}</p></li>`).join('')}</ul>
      </section>`;
    };

    const weeksCard = (plan) => {
      const ws = dt.weeklySummary(plan, today()).reverse();
      if (!ws.length) return '';
      return `<section class="card">
        <div class="card__head"><h2>📅 Per minggu</h2></div>
        <div class="diet-weeks">
          <div class="diet-weeks__row diet-weeks__head"><span>Mg</span><span>Target</span><span>Rata-rata</span><span>Timbang</span><span>Langkah</span></div>
          ${ws.map((w) => `<div class="diet-weeks__row">
            <span><b>${w.week}</b><small>${short(w.from)}</small></span>
            <span>${kg(w.target)}</span>
            <span class="${w.diff == null ? '' : w.diff <= 0.3 ? 'text-ok' : w.diff > 1.5 ? 'text-danger' : 'text-warn'}">${kg(w.average)}${w.diff != null ? `<small>${w.diff > 0 ? '+' : ''}${w.diff.toFixed(1).replace('.', ',')}</small>` : ''}</span>
            <span>${w.weighIns}×${w.workouts ? `<small>🏋️ ${w.workouts}</small>` : ''}</span>
            <span>${w.steps != null ? fmtNum(w.steps) : '–'}</span>
          </div>`).join('')}
        </div>
      </section>`;
    };

    const phasesCard = (plan, week) => `
      <section class="card">
        <div class="card__head"><h2>🎯 Checkpoint berat</h2></div>
        <div class="diet-targets">${dt.targetPoints(plan).slice(1).map((c) => {
          const end = dt.weekRange(plan, c.week).to;
          const w = dt.weeklySummary(plan, today()).find((x) => x.week === c.week);
          const done = w && w.complete && w.average != null;
          return `<span class="${done ? (w.diff <= 0.3 ? 'text-ok' : 'text-warn') : ''}">${dayShort(end)} · <b>${kg(c.weight)}</b>${done ? ` · ${w.diff <= 0.3 ? '✅' : kg(w.average)}` : ''}</span>`;
        }).join('')}</div>
        <p class="muted small">Tiap minggu program ${DAYS[new Date(plan.startDate + 'T00:00:00').getDay()]}–${DAYS[(new Date(plan.startDate + 'T00:00:00').getDay() + 6) % 7]}; checkpoint di hari terakhirnya. Dinilai dari rata-rata timbang minggu itu.</p>
      </section>
      <section class="card">
        <div class="card__head"><h2>🧭 Fase program</h2></div>
        <div class="diet-phases">
          ${plan.phases.map((p, i) => {
            const from = i ? plan.phases[i - 1].toWeek + 1 : 1;
            const on = week >= from && week <= p.toWeek;
            const steps = p.stepsMin ? `${fmtNum(p.stepsMin)}${p.stepsMax ? '–' + fmtNum(p.stepsMax) : ''} langkah` : '';
            return `<div class="diet-phase ${on ? 'is-on' : ''}">
              <div><b>${esc(p.name)}</b> <small class="muted">mg ${from}–${p.toWeek}${on ? ' · sekarang' : ''}</small></div>
              <small>${fmtNum(p.kcal)} kkal${p.protein ? ` · P ${p.protein} g` : ''}${p.carbs ? ` · K ${p.carbs} g` : ''}${p.fat ? ` · L ${p.fat} g` : ''}${steps ? ` · ${steps}` : ''}${p.refeedKcal ? ` · Sabtu refeed ${fmtNum(p.refeedKcal)} kkal` : ''}</small>
              <small class="muted">Target akhir ${dayShort(dt.weekRange(plan, p.toWeek).to)}: <b>${kg(dt.targetAt(plan, p.toWeek))}</b></small>
            </div>`;
          }).join('')}
        </div>
      </section>`;

    /* ---------- Grafik ---------- */
    const chart = (box, plan) => {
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
    const editPlan = (preset) => {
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
          });
          sheet.close();
          toast('🥗 Program disimpan');
          draw();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    };

    const importPlan = () => {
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

    /* ---------- Event ---------- */
    const bind = (plan) => {
      el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => editPlan()));
      el.querySelectorAll('[data-import]').forEach((b) => b.addEventListener('click', importPlan));
      if (!plan) return;
      chart(el.querySelector('[data-chart]'), plan);
      el.querySelectorAll('[data-day]').forEach((b) =>
        b.addEventListener('click', () => {
          const d = addDays(date, Number(b.dataset.day));
          if (d > today()) return;
          date = d;
          draw();
        })
      );
      el.querySelector('[data-today]').addEventListener('click', () => ((date = today()), draw()));
      el.querySelector('[data-log]').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target;
        try {
          const patch = { workout: f.workout.checked, note: f.note.value };
          dt.LOG_FIELDS.forEach((k) => (patch[k] = f[k].value));
          dt.saveLog(date, patch);
          toast('💾 Catatan disimpan');
          draw();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
      el.querySelector('[data-del]').addEventListener('click', async () => {
        if (!(await confirmDialog('Hapus program diet ini? Catatan timbang harian tetap disimpan.', { okText: 'Hapus', danger: true }))) return;
        dt.deletePlan(plan.id);
        toast('Program dihapus');
        draw();
      });
    };

    draw();
  },
};
