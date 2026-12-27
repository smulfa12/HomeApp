/**
 * Log harian — kartu di Home (air, makan, pup, sholat) dan lembar-lembarnya:
 * tambah makan (Menu / Resep / Cepat), atur porsi, tulis sendiri, atur log.
 */
import { esc, toast, openSheet, confirmDialog } from '../../service/ui.service.js';
import { today } from '../../service/format.service.js';
import * as dl from '../../service/daylog.service.js';
import * as rcp from '../../service/recipe.service.js';
import * as dt from '../../service/diet.service.js';
import { PRAYERS, CITIES, nextPrayer } from '../../service/prayer.service.js';

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('id-ID');
const g1 = (n) => {
  const v = Math.round((Number(n) || 0) * 10) / 10;
  return v.toLocaleString('id-ID', { maximumFractionDigits: 1 });
};
const hm = (t) => String(t || '').replace(':', '.');
const nowHour = () => new Date().getHours() + new Date().getMinutes() / 60;
const slotInfo = (key) => dl.SLOTS.find((s) => s.key === key) || dl.SLOTS[3];
const PORTIONS = [0.5, 1, 1.5, 2];
const pLabel = (p) => ({ 0.5: '½', 1: '1', 1.5: '1½', 2: '2' })[p] || g1(p);
const EMOJIS = ['🍽️', '🍚', '🍛', '🍜', '🍲', '🍗', '🥩', '🐟', '🍳', '🥚', '🥗', '🥟', '🍞', '🍰', '🍪', '🍌', '☕', '🥤'];

/* ---------- Gambar kecil ---------- */
export function waterGauge(pct, size = 80) {
  const p = Math.max(0, Math.min(1, pct));
  const y = 8 + (1 - p) * 70;
  return `<svg class="dl-gauge" width="${size}" height="${size}" viewBox="0 0 86 86" role="img" aria-label="${Math.round(p * 100)}% target minum">
    <defs><clipPath id="dl-wc"><circle cx="43" cy="43" r="36"/></clipPath></defs>
    <circle cx="43" cy="43" r="40" fill="#fff" stroke="#BFDDFF" stroke-width="4"/>
    <g clip-path="url(#dl-wc)" class="dl-gauge__water">
      <path d="M-43 ${y.toFixed(1)} q11 -6 21.5 0 t21.5 0 t21.5 0 t21.5 0 t21.5 0 t21.5 0 t21.5 0 t21.5 0 V86 H-43Z" fill="#9CCBFF"/>
      <path d="M-43 ${(y + 4).toFixed(1)} q11 6 21.5 0 t21.5 0 t21.5 0 t21.5 0 t21.5 0 t21.5 0 t21.5 0 t21.5 0 V86 H-43Z" fill="#3D8EF0"/>
    </g>
    <text x="43" y="49" text-anchor="middle" class="dl-gauge__tx">${Math.round(p * 100)}%</text>
  </svg>`;
}

export function kcalRing(eaten, target, size = 92) {
  const sw = 10;
  const r = (size - sw) / 2;
  const c = 2 * Math.PI * r;
  const p = target ? Math.min(eaten / target, 1) : 0;
  const over = target && eaten > target;
  return `<svg class="dl-ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${fmt(eaten)} dari ${fmt(target)} kkal">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--dl-ring-bg)" stroke-width="${sw}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${over ? '#E0483A' : 'var(--dl-ring)'}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="${size / 2 + 1}" text-anchor="middle" class="dl-ring__big">${fmt(eaten)}</text>
    <text x="50%" y="${size / 2 + 15}" text-anchor="middle" class="dl-ring__small">/ ${fmt(target)} kkal</text>
  </svg>`;
}

export function macroDonut(t, target, size = 150) {
  const sw = 18;
  const r = (size - sw) / 2;
  const c = 2 * Math.PI * r;
  const parts = [
    ['protein', t.protein * 4, '#1E9E6A'],
    ['carbs', t.carbs * 4, '#E0A000'],
    ['fat', t.fat * 9, '#F0604E'],
  ];
  const sum = parts.reduce((s, x) => s + x[1], 0);
  let off = 0;
  const segs = sum
    ? parts
        .map(([, v, col]) => {
          const k = (v / sum) * c;
          const out = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-dasharray="${Math.max(0, k - 3).toFixed(1)} ${c.toFixed(1)}" stroke-dashoffset="${(-off).toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
          off += k;
          return out;
        })
        .join('')
    : '';
  return `<svg class="dl-donut" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${fmt(t.kcal)} dari ${fmt(target)} kkal">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--dl-ring-bg)" stroke-width="${sw}"/>${segs}
    <text x="50%" y="${size / 2 + 6}" text-anchor="middle" class="dl-donut__big">${fmt(t.kcal)}</text>
    <text x="50%" y="${size / 2 + 26}" text-anchor="middle" class="dl-donut__small">dari ${fmt(target)} kkal</text>
  </svg>`;
}

export const macroBars = (t, target, compact = false) =>
  dl.MACROS.map((m) => {
    const p = target[m.key] ? Math.min(t[m.key] / target[m.key], 1) * 100 : 0;
    return `<div class="dl-macro"><span><i style="background:${m.color}"></i>${m.label}<b>${g1(t[m.key])}${compact ? '' : ` / ${fmt(target[m.key])}`} g</b></span><span class="dl-bar"><span style="width:${p.toFixed(0)}%;background:${m.color}"></span></span></div>`;
  }).join('');

/* ---------- Kartu Home ---------- */
export function dayLogCard(date = today()) {
  const s = dl.getSettings();
  const show = s.show;
  if (!show.water && !show.meal && !show.poop && !show.prayer) {
    return `<div class="dl-head"><h2>Log hari ini</h2><button type="button" class="link" data-dl-set>Atur</button></div>`;
  }
  const day = dl.getDay(date);
  const parts = [];
  if (show.water) {
    const total = dl.waterTotal(day);
    const target = dl.waterTarget(date);
    const last = day.water[day.water.length - 1];
    parts.push(`
      <div class="dl-card dl-water dl-full">
        ${waterGauge(total / target)}
        <div class="dl-water__main">
          <div class="dl-row"><b class="dl-title"><span class="dl-strong">${fmt(total)}</span> / ${fmt(target)} ml</b>${day.water.length ? '<button type="button" class="dl-link" data-dl-wundo>↶ Batal</button>' : ''}</div>
          <div class="dl-cups">${dl.CUPS.map((ml, i) => `<button type="button" data-dl-water="${ml}"><span>${['🥛', '🥤', '🧴'][i]}</span><b>+${ml} ml</b></button>`).join('')}</div>
          <small class="dl-sub">💧 ${day.water.length ? `${day.water.length}× minum · terakhir ${hm(last.at)}` : 'Belum minum hari ini'}</small>
        </div>
      </div>`);
  }
  if (show.meal) {
    const t = dl.mealTotals(day);
    const tg = dl.targets(date);
    parts.push(`
      <div class="dl-card dl-meal dl-full">
        <div class="dl-row"><b class="dl-title">🍽️ Makan</b><a class="dl-link" href="#/kalender/makan?d=${date}">Detail ›</a></div>
        <div class="dl-meal__top">${kcalRing(t.kcal, tg.kcal)}<div class="dl-macros">${macroBars(t, tg, true)}</div></div>
        <div class="dl-slots">${dl.SLOTS.map((sl) => {
          const list = dl.mealsIn(day, sl.key);
          const kc = list.reduce((x, m) => x + m.kcal, 0);
          return `<button type="button" class="${list.length ? 'on' : ''}" data-dl-slot="${sl.key}"><span class="dl-slot__ic">${list.length ? esc(list[0].emoji) : '＋'}</span>${sl.short}<small>${list.length ? fmt(kc) : '–'}</small></button>`;
        }).join('')}</div>
      </div>`);
  }
  const half = show.poop && show.prayer ? '' : ' dl-full';
  if (show.poop) {
    parts.push(`
      <div class="dl-card dl-poop${half}">
        <div class="dl-row"><b class="dl-title">💩 Pup</b><small class="dl-sub">${day.poop.length ? hm(day.poop[day.poop.length - 1]) : ''}</small></div>
        <b class="dl-count">${day.poop.length}×</b>
        <div class="dl-pm"><button type="button" data-dl-poop="-" aria-label="Kurangi pup" ${day.poop.length ? '' : 'disabled'}>−</button><button type="button" class="dl-plus" data-dl-poop="+" aria-label="Tambah pup">＋</button></div>
      </div>`);
  }
  if (show.prayer) {
    const next = date === today() ? nextPrayer(date, nowHour(), s.city) : null;
    parts.push(`
      <div class="dl-card dl-pray${half}">
        <div class="dl-row"><b class="dl-title">🕌 Sholat</b><small class="dl-sub">${day.prayers.length}/5</small></div>
        <div class="dl-prayers">${PRAYERS.map((p) => `<button type="button" class="${day.prayers.includes(p.key) ? 'on' : ''}" data-dl-pray="${p.key}" aria-pressed="${day.prayers.includes(p.key)}" aria-label="${p.label}"><span>${day.prayers.includes(p.key) ? '✓' : p.label[0]}</span><small>${p.label}</small></button>`).join('')}</div>
        <small class="dl-sub dl-center">${next ? `${next.label} ${next.time}` : date === today() ? 'Semua waktu sudah lewat' : ''}</small>
      </div>`);
  }
  return `
    <div class="dl-head"><h2>Log hari ini</h2><button type="button" class="link" data-dl-set>Atur</button></div>
    <div class="dl-grid">${parts.join('')}</div>`;
}

/** Pasang aksi kartu. onChange dipanggil setelah data berubah (render ulang). */
export function bindDayLog(el, { date = today(), onChange }) {
  const run = (fn, msg) => {
    try {
      fn();
      if (msg) toast(msg);
      onChange?.();
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  el.querySelectorAll('[data-dl-water]').forEach((b) => b.addEventListener('click', () => run(() => dl.addWater(date, Number(b.dataset.dlWater)), `💧 +${b.dataset.dlWater} ml`)));
  el.querySelector('[data-dl-wundo]')?.addEventListener('click', () => run(() => dl.undoWater(date), 'Minum terakhir dibatalkan'));
  el.querySelectorAll('[data-dl-poop]').forEach((b) => b.addEventListener('click', () => run(() => (b.dataset.dlPoop === '+' ? dl.addPoop(date) : dl.removePoop(date)))));
  el.querySelectorAll('[data-dl-pray]').forEach((b) => b.addEventListener('click', () => run(() => dl.togglePrayer(date, b.dataset.dlPray))));
  el.querySelectorAll('[data-dl-slot]').forEach((b) =>
    b.addEventListener('click', () => {
      const list = dl.mealsIn(dl.getDay(date), b.dataset.dlSlot);
      if (list.length) location.hash = `#/kalender/makan?d=${date}`;
      else openAddMeal({ date, slot: b.dataset.dlSlot, onDone: onChange });
    })
  );
  el.querySelector('[data-dl-set]')?.addEventListener('click', () => openLogSettings(onChange));
}

/* ---------- Tambah makan ---------- */
const badge = (f) => (f.mine ? '<span class="dl-badge dl-badge--mine">Punyaku</span>' : f.builtin ? '<span class="dl-badge">Bawaan</span>' : '');
const itemOf = (f) => ({ name: f.name, emoji: f.emoji, unit: f.portion, kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat, fiber: f.fiber, source: f.mine ? 'mine' : 'food', ref: f.id, builtin: Boolean(f.builtin), mine: Boolean(f.mine) });
const recipeItem = (r, n) => ({ name: r.name, emoji: r.emoji || '🍽️', unit: '1 porsi', ...(n || { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }), source: 'recipe', ref: r.id, estimated: Boolean(n?.estimated), noNutrition: !n });

export function openAddMeal({ date = today(), slot = dl.slotNow(), onDone }) {
  const planned = dl.plannedMeals(date);
  let tab = planned.length ? 'menu' : 'cepat';
  let q = '';
  const info = slotInfo(slot);
  const sheet = openSheet({
    title: `${info.emoji} Tambah · ${info.label}`,
    body: `
      <div class="dl-tabs" role="tablist">${[['menu', 'Menu'], ['resep', 'Resep'], ['cepat', 'Cepat']].map(([k, l]) => `<button type="button" role="tab" data-dl-tab="${k}">${l}</button>`).join('')}</div>
      <div class="dl-search" data-dl-searchbox><span>🔍</span><input class="input" type="search" placeholder="Cari makanan… (cth. bakso)" data-dl-q autocomplete="off" /></div>
      <div class="dl-list" data-dl-list></div>`,
  });
  const box = sheet.el;
  const list = box.querySelector('[data-dl-list]');
  const qi = box.querySelector('[data-dl-q]');
  const pick = (item) => {
    sheet.close();
    openPortion({ date, slot, item, onDone });
  };
  const row = (attr, emoji, name, sub, extra = '') =>
    `<button type="button" class="dl-item" ${attr}><span class="dl-item__ic">${esc(emoji)}</span><span class="dl-item__tx"><span><b>${esc(name)}</b>${extra}</span><small>${sub}</small></span><span class="dl-item__go">＋</span></button>`;
  const freqChips = () => {
    const fr = dl.frequent(6, date);
    return fr.length ? `<p class="dl-label">Sering dimakan</p><div class="dl-chips">${fr.map((m, i) => `<button type="button" data-dl-freq="${i}">${esc(m.emoji)} ${esc(m.name)}</button>`).join('')}</div>` : '';
  };
  const bindFreq = () => {
    const fr = dl.frequent(6, date);
    list.querySelectorAll('[data-dl-freq]').forEach((b) =>
      b.addEventListener('click', () => {
        const m = fr[Number(b.dataset.dlFreq)];
        const p = m.portion || 1;
        pick({ name: m.name, emoji: m.emoji, unit: m.unit, kcal: m.kcal / p, protein: m.protein / p, carbs: m.carbs / p, fat: m.fat / p, fiber: m.fiber / p, source: m.source, ref: m.ref, mine: m.source === 'mine' });
      })
    );
  };

  const draw = () => {
    box.querySelectorAll('[data-dl-tab]').forEach((b) => {
      b.classList.toggle('on', b.dataset.dlTab === tab);
      b.setAttribute('aria-selected', b.dataset.dlTab === tab);
    });
    box.querySelector('[data-dl-searchbox]').hidden = tab === 'menu';
    qi.placeholder = tab === 'resep' ? 'Cari resep…' : 'Cari makanan… (cth. bakso)';
    if (tab === 'menu') {
      list.innerHTML = planned.length
        ? `<p class="dl-label">Dari menu mingguan hari ini</p>${planned.map((p, i) => row(`data-dl-plan="${i}"`, p.recipe.emoji || '🍽️', p.recipe.name, p.nutrition ? `${p.nutrition.estimated ? '≈ ' : ''}${fmt(p.nutrition.kcal)} kkal/porsi · P ${g1(p.nutrition.protein)} g${p.time ? ` · ${hm(p.time)}` : ''}` : 'Gizi belum diisi')).join('')}${freqChips()}`
        : `<p class="muted small dl-empty">Belum ada menu yang dijadwalkan hari ini. Jadwalkan dari <b>Recipes → resep → Jadwalkan masak</b>, atau pakai tab Cepat.</p>${freqChips()}`;
      list.querySelectorAll('[data-dl-plan]').forEach((b) => b.addEventListener('click', () => {
        const p = planned[Number(b.dataset.dlPlan)];
        pick(recipeItem(p.recipe, p.nutrition));
      }));
      bindFreq();
    } else if (tab === 'resep') {
      const rs = rcp.listRecipes({ q });
      list.innerHTML = rs.length
        ? rs.slice(0, 40).map((r) => {
            const n = dl.recipeNutrition(r);
            return row(`data-dl-rcp="${r.id}"`, r.emoji || '🍽️', r.name, n ? `${n.estimated ? '≈ ' : ''}${fmt(n.kcal)} kkal/porsi · P ${g1(n.protein)} g` : 'Gizi belum diisi');
          }).join('')
        : `<p class="muted small dl-empty">${q ? 'Resep tidak ditemukan.' : 'Belum ada resep.'}</p>`;
      list.querySelectorAll('[data-dl-rcp]').forEach((b) => b.addEventListener('click', () => {
        const r = rcp.getRecipe(b.dataset.dlRcp);
        pick(recipeItem(r, dl.recipeNutrition(r)));
      }));
    } else {
      const found = dl.searchFoods(q);
      list.innerHTML = `
        ${q ? `<p class="dl-label">Hasil “${esc(q)}”</p>` : found.length ? '<p class="dl-label">Punyaku</p>' : ''}
        ${found.map((f, i) => row(`data-dl-food="${i}"`, f.emoji || '🍽️', f.name, `${esc(f.portion || '1 porsi')} · ${fmt(f.kcal)} kkal · P ${g1(f.protein)} g`, badge(f))).join('')}
        ${q && !found.length ? '<p class="muted small dl-empty">Tidak ketemu di daftar.</p>' : ''}
        <button type="button" class="dl-own" data-dl-own><span>✍️</span><span><b>${q ? 'Tidak ada? Tulis sendiri' : 'Tulis sendiri'}</b><small>Isi nama + kalori, disimpan untuk lain kali</small></span><span>›</span></button>
        ${q ? '' : freqChips()}`;
      list.querySelectorAll('[data-dl-food]').forEach((b) => b.addEventListener('click', () => pick(itemOf(found[Number(b.dataset.dlFood)]))));
      list.querySelector('[data-dl-own]').addEventListener('click', () => {
        sheet.close();
        openWriteOwn({ date, slot, name: q, onDone });
      });
      bindFreq();
    }
  };
  box.querySelectorAll('[data-dl-tab]').forEach((b) => b.addEventListener('click', () => ((tab = b.dataset.dlTab), (q = ''), (qi.value = ''), draw())));
  qi.addEventListener('input', () => ((q = qi.value.trim()), draw()));
  draw();
  if (tab === 'cepat') setTimeout(() => qi.focus(), 250);
}

/* ---------- Atur porsi (tambah / ubah) ---------- */
export function openPortion({ date = today(), slot, item, meal, onDone }) {
  const editing = Boolean(meal);
  const base = editing
    ? { ...meal, kcal: meal.kcal / (meal.portion || 1), protein: meal.protein / (meal.portion || 1), carbs: meal.carbs / (meal.portion || 1), fat: meal.fat / (meal.portion || 1), fiber: meal.fiber / (meal.portion || 1) }
    : { ...item };
  let portion = editing ? meal.portion || 1 : 1;
  let sl = editing ? meal.slot : slot || dl.slotNow();
  let changed = false;
  const fields = [['kcal', '🔥 Energi', 'kkal'], ['protein', 'Protein', 'g'], ['carbs', 'Karbo', 'g'], ['fat', 'Lemak', 'g']];
  const sheet = openSheet({
    title: editing ? 'Ubah makan' : 'Atur porsi',
    body: `
      <form class="form" data-dl-portion autocomplete="off">
        <div class="dl-food-head"><span class="dl-item__ic dl-item__ic--lg">${esc(base.emoji || '🍽️')}</span><span><span class="dl-row-inline"><b>${esc(base.name)}</b>${item ? badge(item) : ''}</span><small class="muted">per ${esc(base.unit || '1 porsi')}${base.estimated ? ' · gizi dihitung dari bahan' : ''}${base.noNutrition ? ' · gizi resep belum diisi' : ''}</small></span></div>
        <div class="field"><span>Porsi</span><div class="dl-seg" data-dl-por>${PORTIONS.map((p) => `<button type="button" data-p="${p}">${pLabel(p)}</button>`).join('')}<input class="input" type="number" min="0.1" max="20" step="0.1" inputmode="decimal" name="portion" aria-label="Porsi lain" value="${portion}" /></div></div>
        <div class="field"><span>Gizi per porsi <small class="muted">(perkiraan, bisa diubah)</small></span>
          <div class="dl-nut">${fields.map(([k, l, u]) => `<label><small>${l}</small><input class="input" type="number" min="0" step="any" inputmode="decimal" name="${k}" value="${Math.round((Number(base[k]) || 0) * 10) / 10}" /><small>${u}</small></label>`).join('')}</div>
        </div>
        <p class="dl-total" data-dl-total></p>
        <div class="field"><span>Waktu makan</span><div class="dl-seg dl-seg--slots" data-dl-sl>${dl.SLOTS.map((s) => `<button type="button" data-s="${s.key}">${s.short}</button>`).join('')}</div></div>
        <label class="field"><span>Jam</span><input class="input" type="time" name="at" value="${esc(editing ? meal.at : '') || new Date().toTimeString().slice(0, 5)}" /></label>
        ${!editing && item?.source !== 'recipe' ? `<label class="dl-check" data-dl-mine-row ${item?.mine ? '' : 'hidden'}><input type="checkbox" name="saveMine" ${item?.mine ? 'checked' : ''} /> ⭐ Simpan perubahan ke “Punyaku”</label>` : ''}
        <button class="btn btn--primary btn--block" type="submit">💾 ${editing ? 'Simpan' : 'Catat makan'}</button>
        ${editing ? '<button type="button" class="btn btn--danger-soft btn--block" data-dl-del>🗑️ Hapus</button>' : ''}
      </form>`,
  });
  const f = sheet.el.querySelector('[data-dl-portion]');
  const val = (k) => Number(f[k].value) || 0;
  const paint = () => {
    f.querySelectorAll('[data-p]').forEach((b) => b.classList.toggle('on', Number(b.dataset.p) === portion));
    f.querySelectorAll('[data-s]').forEach((b) => b.classList.toggle('on', b.dataset.s === sl));
    const d = dl.getDay(date);
    const tg = dl.targets(date);
    const others = dl.mealTotals({ meals: d.meals.filter((m) => m.id !== meal?.id) });
    const kc = Math.round(val('kcal') * portion);
    f.querySelector('[data-dl-total]').innerHTML = `<b>${fmt(kc)} kkal</b> · P ${g1(val('protein') * portion)} g · K ${g1(val('carbs') * portion)} g · L ${g1(val('fat') * portion)} g<br><small class="muted">Total hari ini jadi <b>${fmt(others.kcal + kc)} / ${fmt(tg.kcal)} kkal</b></small>`;
  };
  f.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => ((portion = Number(b.dataset.p)), (f.portion.value = portion), paint())));
  f.portion.addEventListener('input', () => {
    if (Number(f.portion.value) > 0) portion = Number(f.portion.value);
    paint();
  });
  f.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => ((sl = b.dataset.s), paint())));
  fields.forEach(([k]) =>
    f[k].addEventListener('input', () => {
      changed = true;
      const row = f.querySelector('[data-dl-mine-row]');
      if (row && row.hidden) {
        row.hidden = false;
        f.saveMine.checked = true;
      }
      paint();
    })
  );
  paint();
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      const per = { kcal: val('kcal'), protein: val('protein'), carbs: val('carbs'), fat: val('fat'), fiber: Number(base.fiber) || 0 };
      let source = editing ? meal.source : item.source;
      let ref = editing ? meal.ref : item.ref;
      if (!editing && f.saveMine?.checked && (changed || item.mine)) {
        const saved = dl.saveMine({ id: item.mine ? item.ref : undefined, name: base.name, emoji: base.emoji, portion: base.unit, ...per });
        source = 'mine';
        ref = saved.id;
      }
      const data = { slot: sl, name: base.name, emoji: base.emoji, unit: base.unit, portion, at: f.at.value, source, ref, ...dl.scale(per, portion) };
      if (editing) dl.updateMeal(date, meal.id, data);
      else dl.addMeal(date, data);
      sheet.close();
      toast(editing ? '✅ Makan diperbarui' : `🍽️ ${base.name} dicatat`);
      onDone?.();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  f.querySelector('[data-dl-del]')?.addEventListener('click', async () => {
    if (!(await confirmDialog(`Hapus “${meal.name}” dari catatan makan?`, { okText: 'Hapus', danger: true }))) return;
    dl.removeMeal(date, meal.id);
    sheet.close();
    toast('Catatan makan dihapus');
    onDone?.();
  });
}

/* ---------- Tulis sendiri ---------- */
export function openWriteOwn({ date = today(), slot, name = '', onDone }) {
  let emoji = '🍽️';
  let sl = slot || dl.slotNow();
  const sheet = openSheet({
    title: '✍️ Tulis sendiri',
    body: `
      <form class="form" data-dl-own-form autocomplete="off">
        <label class="field"><span>Nama makanan</span><input class="input" name="name" maxlength="60" required value="${esc(name)}" placeholder="cth. Martabak telur Bang Udin" /></label>
        <div class="grid-2">
          <label class="field"><span>Porsi</span><input class="input" name="unit" maxlength="30" value="1 porsi" /></label>
          <label class="field"><span>🔥 Kalori (kkal)</span><input class="input" name="kcal" type="number" min="0" max="5000" inputmode="numeric" required /></label>
        </div>
        <div class="field"><span>Emoji</span><div class="dl-emojis">${EMOJIS.map((e) => `<button type="button" data-e="${e}" class="${e === emoji ? 'on' : ''}">${e}</button>`).join('')}</div></div>
        <div class="grid-3">
          <label class="field"><span>Protein (g)</span><input class="input" name="protein" type="number" min="0" step="any" inputmode="decimal" placeholder="opsional" /></label>
          <label class="field"><span>Karbo (g)</span><input class="input" name="carbs" type="number" min="0" step="any" inputmode="decimal" placeholder="opsional" /></label>
          <label class="field"><span>Lemak (g)</span><input class="input" name="fat" type="number" min="0" step="any" inputmode="decimal" placeholder="opsional" /></label>
        </div>
        <p class="dl-hint" data-dl-sim hidden></p>
        <div class="field"><span>Waktu makan</span><div class="dl-seg dl-seg--slots" data-dl-sl>${dl.SLOTS.map((s) => `<button type="button" data-s="${s.key}">${s.short}</button>`).join('')}</div></div>
        <label class="dl-check"><input type="checkbox" name="saveMine" checked /> ⭐ Simpan ke “Punyaku” untuk lain kali</label>
        <button class="btn btn--primary btn--block" type="submit">💾 Catat makan</button>
      </form>`,
  });
  const f = sheet.el.querySelector('[data-dl-own-form]');
  const paintSl = () => f.querySelectorAll('[data-s]').forEach((b) => b.classList.toggle('on', b.dataset.s === sl));
  f.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => ((sl = b.dataset.s), paintSl())));
  paintSl();
  f.querySelectorAll('[data-e]').forEach((b) =>
    b.addEventListener('click', () => {
      emoji = b.dataset.e;
      f.querySelectorAll('[data-e]').forEach((x) => x.classList.toggle('on', x === b));
    })
  );
  const hint = f.querySelector('[data-dl-sim]');
  const suggest = () => {
    const s = f.name.value.trim().length >= 3 ? dl.similarFood(f.name.value) : null;
    hint.hidden = !s;
    if (!s) return;
    hint.innerHTML = `💡 Mirip di daftar: <b>${esc(s.name)}</b> ${esc(s.portion)} ≈ ${fmt(s.kcal)} kkal. <button type="button" class="link" data-dl-use>Pakai angka ini</button>`;
    hint.querySelector('[data-dl-use]').addEventListener('click', () => {
      ['kcal', 'protein', 'carbs', 'fat'].forEach((k) => (f[k].value = s[k]));
      f.unit.value = s.portion;
      emoji = s.emoji;
      f.querySelectorAll('[data-e]').forEach((x) => x.classList.toggle('on', x.dataset.e === emoji));
    });
  };
  f.name.addEventListener('input', suggest);
  suggest();
  setTimeout(() => (name ? f.kcal : f.name).focus(), 250);
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      const per = { kcal: f.kcal.value, protein: f.protein.value, carbs: f.carbs.value, fat: f.fat.value, fiber: 0 };
      let source = 'custom';
      let ref = '';
      if (f.saveMine.checked) {
        const saved = dl.saveMine({ name: f.name.value, emoji, portion: f.unit.value, ...per });
        source = 'mine';
        ref = saved.id;
      }
      dl.addMeal(date, { slot: sl, name: f.name.value, emoji, unit: f.unit.value, portion: 1, source, ref, ...per });
      sheet.close();
      toast(`🍽️ ${f.name.value.trim()} dicatat`);
      onDone?.();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

/* ---------- Atur log ---------- */
export function openLogSettings(onChange) {
  const s = dl.getSettings();
  const plan = dt.getPlan();
  const opts = [1500, 2000, 2500, 3000];
  const rows = [['water', '💧 Air putih'], ['meal', '🍽️ Makan (kalori & gizi)'], ['poop', '💩 Pup'], ['prayer', '🕌 Sholat 5 waktu']];
  const sheet = openSheet({
    title: 'Atur log harian',
    body: `
      <form class="form" data-dl-set-form>
        <div class="field"><span>💧 Target minum per hari</span>
          <div class="dl-chips dl-chips--pick">
            ${plan ? `<button type="button" data-w="" class="${!s.waterTarget ? 'on' : ''}">Ikut program Diet (${fmt(plan.waterMl || 2000)} ml)</button>` : ''}
            ${opts.map((v) => `<button type="button" data-w="${v}" class="${s.waterTarget === v || (!plan && !s.waterTarget && v === 2000) ? 'on' : ''}">${(v / 1000).toLocaleString('id-ID')} L</button>`).join('')}
          </div>
        </div>
        <div class="field"><span>Tampilkan di Home</span>
          <div class="dl-switches">${rows.map(([k, l]) => `<label class="dl-switch"><span>${l}</span><input type="checkbox" name="${k}" ${s.show[k] ? 'checked' : ''} /></label>`).join('')}</div>
        </div>
        <label class="field"><span>🕌 Kota untuk jadwal sholat</span><select class="input" name="city">${CITIES.map((c) => `<option ${c[0] === s.city ? 'selected' : ''}>${c[0]}</option>`).join('')}</select>
          <small class="muted">Dihitung di aplikasi (cara Kemenag), tanpa internet.</small></label>
        <p class="muted small">🔒 Log harian hanya bisa dilihat akun ini.</p>
        <button class="btn btn--primary btn--block" type="submit">💾 Simpan</button>
      </form>`,
  });
  const f = sheet.el.querySelector('[data-dl-set-form]');
  let water = s.waterTarget;
  f.querySelectorAll('[data-w]').forEach((b) =>
    b.addEventListener('click', () => {
      water = b.dataset.w ? Number(b.dataset.w) : null;
      f.querySelectorAll('[data-w]').forEach((x) => x.classList.toggle('on', x === b));
    })
  );
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    dl.saveSettings({ waterTarget: water, city: f.city.value, show: Object.fromEntries(rows.map(([k]) => [k, f[k].checked])) });
    sheet.close();
    toast('✅ Log harian diatur');
    onChange?.();
  });
}
