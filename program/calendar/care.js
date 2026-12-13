/**
 * Ritual skincare & body care (pagi / malam).
 * - careSheet(): checklist per tanggal — ketuk langkah untuk tandai selesai
 * - careTile(): kotak ringkas di Calendar (samping Olahraga)
 * - halaman Jadwal Skincare (#/kalender/skincare): per minggu + atur langkah
 */
import { pageHeader, esc, toast, openSheet, confirmDialog } from '../../service/ui.service.js';
import { today, dateLabel } from '../../service/format.service.js';
import { addDays } from '../../service/health.service.js';
import * as care from '../../service/care.service.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const slotOf = (k) => care.SLOTS.find((s) => s.key === k);
const stepSub = (s) => {
  const parts = [s.product ? esc(s.product) : '', s.note ? esc(s.note) : '', (s.days || []).length && !Number(s.cycleLen) ? `📅 ${care.daysText(s.days)}` : ''].filter(Boolean);
  return parts.length ? `<small>${parts.join(' · ')}</small>` : '';
};
const pill = (p) => `<span class="care-pill ${p.total && p.done === p.total ? 'is-done' : p.done ? 'is-part' : ''}">${p.total && p.done === p.total ? '✓ ' : ''}${p.done}/${p.total}</span>`;

/* ---------- Checklist per tanggal ---------- */

/** Panel checklist ritual. slot: 'pagi' | 'malam'. onChange dipanggil setelah ada perubahan. */
export function careSheet(date, slot = care.currentSlot(), { onChange } = {}) {
  let cur = slot;
  let changed = false;
  const future = date > today();
  const sheet = openSheet({
    title: `🧴 Ritual · ${dateLabel(date)}`,
    body: '<div data-care-body></div>',
    onClose: () => {
      sheet.close();
      if (changed) onChange?.();
    },
  });
  const box = sheet.el.querySelector('[data-care-body]');

  const render = () => {
    const list = care.stepsFor(date, cur);
    const p = care.progress(date, cur);
    const other = care.progress(date, cur === 'pagi' ? 'malam' : 'pagi');
    const cyc = care.cycleInfo(date, cur);
    box.innerHTML = `
      <div class="segmented care-seg">
        ${care.SLOTS.map((s) => `<button type="button" data-slot="${s.key}" class="${s.key === cur ? 'on' : ''}">${s.icon} ${s.short} ${s.key === cur ? '' : `<small>${other.done}/${other.total}</small>`}</button>`).join('')}
      </div>
      ${!care.hasSetup()
        ? `<p class="small">Belum ada langkah ritual. Pakai template (bisa diubah nanti) atau atur sendiri.</p>
           <button class="btn btn--primary btn--block" data-tpl>✨ Pakai template</button>
           <a class="btn btn--ghost btn--block" href="#/kalender/skincare">⚙️ Atur sendiri</a>`
        : `
      ${cyc ? `<p class="care-cyc">🔁 Malam ke-<b>${cyc.night}</b> dari ${cyc.len}${cyc.len % 2 === 0 ? ` · Siklus ${cyc.night <= cyc.len / 2 ? 'A' : 'B'} malam ${((cyc.night - 1) % (cyc.len / 2)) + 1}` : ''}</p>` : ''}
      <div class="care-progress"><div class="bar ${p.done === p.total && p.total ? 'bar--ok' : ''}"><span style="width:${p.total ? Math.round((p.done / p.total) * 100) : 0}%"></span></div><b>${p.done}/${p.total}</b></div>
      ${future ? '<p class="small muted">Tanggal ini belum lewat — bisa dilihat, centang nanti ya.</p>' : ''}
      ${care.KINDS.map((k) => {
        const items = list.filter((s) => s.kind === k.key);
        if (!items.length) return '';
        return `<h3 class="care-h">${k.icon} ${k.label} <small>${items.filter((s) => care.isDone(date, s.id)).length}/${items.length}</small></h3>
          <ul class="care-list">${items.map((s) => {
            const on = care.isDone(date, s.id);
            return `<li><button type="button" class="care-step ${on ? 'is-done' : ''}" data-step="${s.id}" ${future ? 'disabled' : ''}>
              <span class="cal-check ${on ? 'is-on' : ''}" aria-hidden="true">${on ? '✓' : ''}</span>
              <span class="care-step__tx"><b>${esc(s.name)}</b>${stepSub(s)}</span>
            </button></li>`;
          }).join('')}</ul>`;
      }).join('')}
      ${list.length ? '' : '<p class="muted small">Tidak ada langkah untuk hari ini.</p>'}
      ${list.length && !future ? `<button class="btn btn--${p.done === p.total ? 'ghost' : 'primary'} btn--block" data-all>${p.done === p.total ? '↩️ Kosongkan centang' : `✅ Tandai semua ${slotOf(cur).short.toLowerCase()} selesai`}</button>` : ''}
      <a class="btn btn--ghost btn--block" href="#/kalender/skincare">⚙️ Atur langkah & jadwal</a>`}`;

    box.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => ((cur = b.dataset.slot), render())));
    box.querySelectorAll('[data-step]').forEach((b) =>
      b.addEventListener('click', () => {
        try {
          care.toggleStep(date, b.dataset.step);
          changed = true;
          const q = care.progress(date, cur);
          if (q.total && q.done === q.total) toast(`✨ ${slotOf(cur).label} selesai!`);
          render();
        } catch (err) {
          toast(err.message, 'warn');
        }
      }),
    );
    box.querySelector('[data-all]')?.addEventListener('click', () => {
      const q = care.progress(date, cur);
      care.setSlot(date, cur, q.done !== q.total);
      changed = true;
      if (q.done !== q.total) toast(`✨ ${slotOf(cur).label} selesai!`);
      render();
    });
    box.querySelector('[data-tpl]')?.addEventListener('click', () => {
      const n = care.installTemplate();
      changed = true;
      toast(`✨ ${n} langkah dipasang`);
      render();
    });
    // pindah halaman lewat tautan → tutup panel
    box.querySelectorAll('a[href^="#/"]').forEach((a) => a.addEventListener('click', () => sheet.close()));
  };
  render();
  return sheet;
}

/* ---------- Kotak ringkas di Calendar ---------- */

export function careTile() {
  if (!care.hasSetup()) {
    return `<button class="cal-tile tone-lavender" data-care-tile><span class="cal-tile__go">›</span><small>🧴 SKINCARE</small><b>Atur ritual</b><span>pagi & malam</span></button>`;
  }
  const d = care.dayProgress(today());
  const slot = care.currentSlot();
  const cur = d[slot];
  const s = slotOf(slot);
  const other = slot === 'pagi' ? d.malam : d.pagi;
  const done = (p) => p.total && p.done === p.total;
  return `<button class="cal-tile tone-lavender" data-care-tile><span class="cal-tile__go">›</span>
    <small>🧴 SKINCARE</small>
    <b>${d.all ? '✨ Beres' : done(cur) ? `${s.icon} ${s.short} ✓` : `${s.icon} ${cur.done}/${cur.total}`}</b>
    <span>${d.all ? 'pagi & malam selesai' : `${slot === 'pagi' ? 'malam' : 'pagi'} ${done(other) ? '✓' : `${other.done}/${other.total}`}`}</span></button>`;
}

/** Baris ritual untuk kartu hari di Calendar. */
export function careRows(date, row) {
  if (!care.hasSetup()) return row('data-care-open="pagi"', 'tone-lavender', '🧴', 'Ritual skincare', 'atur langkah pagi & malam', '<span class="day-row__go">＋</span>');
  return care.SLOTS.map((s) => {
    const p = care.progress(date, s.key);
    if (!p.total) return '';
    const sub = care.KINDS.map((k) => {
      const items = care.stepsFor(date, s.key).filter((x) => x.kind === k.key);
      return items.length ? `${k.label.toLowerCase()} ${items.filter((x) => care.isDone(date, x.id)).length}/${items.length}` : '';
    }).filter(Boolean).join(' · ');
    return row(`data-care-open="${s.key}"`, 'tone-lavender', s.icon, s.label, sub, pill(p));
  }).join('');
}

/* ---------- Form langkah ---------- */

export function stepSheet(step, { slot = 'pagi', kind = 'skin', onDone } = {}) {
  const s = step || { slot, kind, name: '', product: '', note: '', days: [], cycleLen: 0, cycleStart: '', cycleNights: [], startOn: '', endOn: '' };
  let days = (s.days || []).map(Number);
  let sl = s.slot;
  let kd = s.kind;
  let len = Number(s.cycleLen) || 0;
  let nights = (s.cycleNights || []).map(Number);
  let mode = len ? 'cycle' : days.length ? 'days' : 'all';
  const sheet = openSheet({
    title: step ? '✏️ Ubah langkah' : '➕ Langkah baru',
    body: `
      <form class="form" data-stepf>
        <label class="field"><span>Nama langkah</span><input class="input" name="name" value="${esc(s.name)}" maxlength="60" placeholder="mis. Sunscreen SPF 50" required /></label>
        <label class="field"><span>Produk (opsional)</span><input class="input" name="product" value="${esc(s.product || '')}" maxlength="60" placeholder="mis. Azarine Hydrasoothe" /></label>
        <label class="field"><span>Takaran / catatan (opsional)</span><input class="input" name="note" value="${esc(s.note || '')}" maxlength="200" placeholder="mis. ¼ sdt, ulangi tiap 2–3 jam" /></label>
        <div class="segmented" data-sl>${care.SLOTS.map((x) => `<button type="button" data-v="${x.key}" class="${x.key === sl ? 'on' : ''}">${x.icon} ${x.short}</button>`).join('')}</div>
        <div class="segmented" data-kd>${care.KINDS.map((x) => `<button type="button" data-v="${x.key}" class="${x.key === kd ? 'on' : ''}">${x.icon} ${x.label}</button>`).join('')}</div>
        <div class="field"><span>Jadwal <small class="muted" data-days-txt></small></span>
          <div class="segmented" data-mode>
            <button type="button" data-v="all">Tiap hari</button><button type="button" data-v="days">Hari tertentu</button><button type="button" data-v="cycle">🔁 Rotasi</button>
          </div>
        </div>
        <div class="field" data-pane="days">
          <div class="chips chips--wrap" data-days>${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button type="button" class="chip" data-d="${d}">${care.DAY_SHORT[d]}</button>`).join('')}</div>
          <small class="muted">Untuk perawatan mingguan (keramas, lulur, scrub).</small>
        </div>
        <div class="field" data-pane="cycle">
          <div class="care-cyc-row">
            <label class="field"><span>Panjang rotasi</span><input class="input" name="len" type="number" inputmode="numeric" min="2" max="${care.MAX_CYCLE}" value="${len || 8}" /></label>
            <label class="field"><span>Malam ke-1 tanggal</span><input class="input" name="cstart" type="date" value="${esc(s.cycleStart || today())}" /></label>
          </div>
          <span class="small">Dipakai di malam ke-</span>
          <div class="chips chips--wrap care-nights" data-nights></div>
          <small class="muted">Mis. skin cycling: glycolic malam 1, retinol malam 3. Rotasi berulang terus dari tanggal malam ke-1.</small>
        </div>
        <details class="care-per" ${s.startOn || s.endOn ? 'open' : ''}><summary class="small">📆 Periode pakai (opsional)</summary>
          <div class="care-cyc-row">
            <label class="field"><span>Mulai</span><input class="input" name="startOn" type="date" value="${esc(s.startOn || '')}" /></label>
            <label class="field"><span>Sampai</span><input class="input" name="endOn" type="date" value="${esc(s.endOn || '')}" /></label>
          </div>
          <small class="muted">Untuk mulai bertahap (produk baru mulai minggu ke-sekian) atau yang hanya sementara.</small>
        </details>
        <button class="btn btn--primary btn--block" type="submit">💾 Simpan</button>
        ${step ? '<button type="button" class="btn btn--danger-soft btn--block" data-del>🗑️ Hapus langkah</button>' : ''}
      </form>`,
  });
  const f = sheet.el.querySelector('[data-stepf]');
  const curLen = () => Math.min(care.MAX_CYCLE, Math.max(2, Math.round(Number(f.len.value) || 8)));
  const drawNights = () => {
    const n = curLen();
    nights = nights.filter((x) => x <= n);
    f.querySelector('[data-nights]').innerHTML = Array.from({ length: n }, (_, i) => `<button type="button" class="chip ${nights.includes(i + 1) ? 'chip--on' : ''}" data-n="${i + 1}">${i + 1}</button>`).join('');
  };
  const sync = () => {
    f.querySelectorAll('[data-sl] [data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === sl));
    f.querySelectorAll('[data-kd] [data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === kd));
    f.querySelectorAll('[data-mode] [data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === mode));
    f.querySelectorAll('[data-pane]').forEach((p) => (p.style.display = p.dataset.pane === mode ? '' : 'none'));
    f.querySelectorAll('[data-d]').forEach((b) => b.classList.toggle('chip--on', days.includes(Number(b.dataset.d))));
    f.querySelector('[data-days-txt]').textContent =
      mode === 'cycle' ? `· malam ${nights.join(', ') || '—'} dari ${curLen()}` : `· ${care.daysText(mode === 'days' ? days : [])}`;
  };
  f.querySelectorAll('[data-sl] [data-v]').forEach((b) => b.addEventListener('click', () => ((sl = b.dataset.v), sync())));
  f.querySelectorAll('[data-kd] [data-v]').forEach((b) => b.addEventListener('click', () => ((kd = b.dataset.v), sync())));
  f.querySelectorAll('[data-mode] [data-v]').forEach((b) => b.addEventListener('click', () => ((mode = b.dataset.v), sync())));
  f.querySelectorAll('[data-d]').forEach((b) =>
    b.addEventListener('click', () => {
      const d = Number(b.dataset.d);
      days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
      sync();
    }),
  );
  f.querySelector('[data-nights]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-n]');
    if (!b) return;
    const n = Number(b.dataset.n);
    nights = nights.includes(n) ? nights.filter((x) => x !== n) : [...nights, n].sort((a, b2) => a - b2);
    b.classList.toggle('chip--on', nights.includes(n));
    sync();
  });
  f.len.addEventListener('input', () => (drawNights(), sync()));
  drawNights();
  sync();
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      care.saveStep({
        id: step?.id, name: f.name.value, product: f.product.value, note: f.note.value, slot: sl, kind: kd,
        days: mode === 'days' ? days : [],
        cycleLen: mode === 'cycle' ? curLen() : 0, cycleStart: f.cstart.value, cycleNights: nights,
        startOn: f.startOn.value, endOn: f.endOn.value,
      });
      sheet.close();
      toast('💾 Langkah disimpan');
      onDone?.();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  f.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (!(await confirmDialog(`Hapus langkah “${s.name}”?`, { okText: 'Hapus', danger: true }))) return;
    care.deleteStep(step.id);
    sheet.close();
    toast('Langkah dihapus');
    onDone?.();
  });
}

/* ---------- Halaman Jadwal Skincare ---------- */

const mondayOf = (d) => addDays(d, -((new Date(d + 'T00:00:00').getDay() + 6) % 7));
const range = (a, b) => {
  const [, ma, da] = a.split('-').map(Number);
  const [, mb, db] = b.split('-').map(Number);
  return ma === mb ? `${da}–${db} ${MONTHS[mb - 1]}` : `${da} ${MONTHS[ma - 1]} – ${db} ${MONTHS[mb - 1]}`;
};

export default {
  path: '/kalender/skincare',
  title: 'Jadwal Skincare',
  render(el, params) {
    let anchor = /^\d{4}-\d{2}-\d{2}$/.test(params.d || '') ? params.d : today();

    const draw = () => {
      const from = mondayOf(anchor);
      const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
      const setup = care.hasSetup();
      const st = setup ? care.streak() : 0;
      const week = days.filter((d) => d <= today()).map((d) => care.dayProgress(d));
      const full = week.filter((p) => p.all).length;

      el.innerHTML = `
        ${pageHeader({ title: 'Jadwal Skincare', subtitle: 'Ritual pagi & malam · skincare, body care & vitamin', emoji: '🧴', tone: 'lavender', back: '#/kalender' })}
        ${setup ? `
        <section class="card">
          <div class="cal__nav">
            <button class="icon-btn icon-btn--sm" data-wk="-7" aria-label="Minggu sebelumnya">‹</button>
            <button class="wk-title" data-now><b>${range(days[0], days[6])}</b><small class="muted">${full}/${week.length || 0} hari lengkap${st ? ` · 🔥 ${st} hari beruntun` : ''}</small></button>
            <button class="icon-btn icon-btn--sm" data-wk="7" aria-label="Minggu berikutnya">›</button>
          </div>
          <ul class="wk-list">
            ${days.map((d) => {
              const p = care.dayProgress(d);
              return `<li class="wk-list__row ${d === today() ? 'is-today' : ''} ${p.all ? 'is-done' : ''}">
                <span class="wk-list__day">${care.DAY_SHORT[new Date(d + 'T00:00:00').getDay()]}<b>${Number(d.slice(8))}</b>${(() => { const c = care.cycleInfo(d, 'malam'); return c ? `<em class="care-n">🔁${c.night}</em>` : ''; })()}</span>
                <span class="care-chips">
                  ${care.SLOTS.map((s) => `<button type="button" class="care-chip ${p[s.key].total && p[s.key].done === p[s.key].total ? 'is-done' : p[s.key].done ? 'is-part' : ''}" data-open="${d}|${s.key}">${s.icon} ${p[s.key].done}/${p[s.key].total}</button>`).join('')}
                </span>
              </li>`;
            }).join('')}
          </ul>
          <p class="muted small center">Ketuk 🌅 / 🌙 untuk centang langkah yang sudah selesai.</p>
        </section>` : `
        <section class="card">
          <h2>✨ Mulai ritual skincare</h2>
          <p class="small">Pakai template rutinitas umum (bisa diubah, dihapus, ditambah), atau buat sendiri dari nol.</p>
          <ul class="small care-tpl">
            <li>🌅 <b>Pagi</b>: cuci muka, toner, serum, moisturizer, sunscreen · mandi, body lotion, deodorant</li>
            <li>🌙 <b>Malam</b>: double cleansing, cuci muka, toner, serum, night cream, lip balm · body lotion, hand & foot cream</li>
            <li>📅 <b>Mingguan</b>: eksfoliasi (Sen, Kam), masker & body scrub (Rab, Sab)</li>
          </ul>
          <button class="btn btn--primary btn--block" data-tpl>✨ Pakai template</button>
          <button class="btn btn--ghost btn--block" data-add="pagi|skin">➕ Buat sendiri</button>
        </section>`}

        ${setup ? care.SLOTS.map((s) => `
        <section class="card">
          <div class="card__head"><h2>${s.icon} ${s.label}</h2><button class="link small" data-add="${s.key}|skin">+ Langkah</button></div>
          ${care.KINDS.map((k) => {
            const items = care.listSteps({ slot: s.key, kind: k.key });
            return `<h3 class="care-h">${k.icon} ${k.label}</h3>
              ${items.length ? `<ol class="care-edit">${items.map((x, i) => `
                <li>
                  <button type="button" class="care-edit__main" data-edit="${x.id}"><b>${esc(x.name)}</b><small>${[esc(x.product || ''), esc(x.note || ''), care.scheduleText(x)].filter(Boolean).join(' · ')}</small></button>
                  <span class="care-edit__mv">
                    <button type="button" class="icon-btn icon-btn--sm" data-mv="${x.id}|-1" ${i ? '' : 'disabled'} aria-label="Naik">↑</button>
                    <button type="button" class="icon-btn icon-btn--sm" data-mv="${x.id}|1" ${i < items.length - 1 ? '' : 'disabled'} aria-label="Turun">↓</button>
                  </span>
                </li>`).join('')}</ol>` : `<p class="muted small">Belum ada. <button class="link small" data-add="${s.key}|${k.key}">+ Tambah</button></p>`}`;
          }).join('')}
        </section>`).join('') : ''}
        ${setup ? '<button class="btn btn--ghost btn--block" data-tpl>✨ Tambah langkah dari template</button>' : ''}
        <p class="muted small center">🔒 Hanya bisa dilihat akun ini.</p>`;

      el.querySelectorAll('[data-wk]').forEach((b) => b.addEventListener('click', () => ((anchor = addDays(anchor, Number(b.dataset.wk))), draw())));
      el.querySelector('[data-now]')?.addEventListener('click', () => ((anchor = today()), draw()));
      el.querySelectorAll('[data-open]').forEach((b) =>
        b.addEventListener('click', () => {
          const [d, slot] = b.dataset.open.split('|');
          careSheet(d, slot, { onChange: draw });
        }),
      );
      el.querySelectorAll('[data-tpl]').forEach((b) =>
        b.addEventListener('click', () => {
          const n = care.installTemplate();
          toast(n ? `✨ ${n} langkah ditambahkan` : 'Semua langkah template sudah ada');
          draw();
        }),
      );
      el.querySelectorAll('[data-add]').forEach((b) =>
        b.addEventListener('click', () => {
          const [slot, kind] = b.dataset.add.split('|');
          stepSheet(null, { slot, kind, onDone: draw });
        }),
      );
      el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => stepSheet(care.getStep(b.dataset.edit), { onDone: draw })));
      el.querySelectorAll('[data-mv]').forEach((b) =>
        b.addEventListener('click', () => {
          const [id, dir] = b.dataset.mv.split('|');
          care.moveStep(id, Number(dir));
          draw();
        }),
      );
    };
    draw();
  },
};
