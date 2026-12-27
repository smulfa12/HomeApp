/**
 * Makan hari ini — donut kalori & makro, catatan makan per waktu makan
 * (dengan saran dari menu mingguan), dan air putih.
 */
import { pageHeader, esc } from '../../service/ui.service.js';
import { today, dateLabel } from '../../service/format.service.js';
import * as dl from '../../service/daylog.service.js';
import { addDays } from '../../service/health.service.js';
import { macroDonut, openAddMeal, openPortion } from '../shared/daylog.js';

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('id-ID');
const g1 = (n) => (Math.round((Number(n) || 0) * 10) / 10).toLocaleString('id-ID', { maximumFractionDigits: 1 });
const hm = (t) => String(t || '').replace(':', '.');

export default {
  path: '/kalender/makan',
  title: 'Makan hari ini',
  render(el, params) {
    let date = /^\d{4}-\d{2}-\d{2}$/.test(params.d || '') ? params.d : today();

    const draw = () => {
      const day = dl.getDay(date);
      const t = dl.mealTotals(day);
      const tg = dl.targets(date);
      const planned = dl.plannedMeals(date).filter((p) => !day.meals.some((m) => m.source === 'recipe' && m.ref === p.recipe.id));
      const left = tg.kcal - t.kcal;
      const water = dl.waterTotal(day);
      const wt = dl.waterTarget(date);
      el.innerHTML = `
        ${pageHeader({ title: date === today() ? 'Makan hari ini' : 'Catatan makan', subtitle: 'Kalori, gizi & air putih', emoji: '🍽️', tone: 'mint', back: '#/' })}
        <div class="dl-datenav">
          <button type="button" class="icon-btn icon-btn--plain" data-prev aria-label="Hari sebelumnya">‹</button>
          <b>📅 ${date === today() ? 'Hari ini, ' : ''}${dateLabel(date)}</b>
          <button type="button" class="icon-btn icon-btn--plain" data-next aria-label="Hari berikutnya" ${date >= today() ? 'disabled' : ''}>›</button>
        </div>

        <section class="card dl-sum">
          ${macroDonut(t, tg.kcal)}
          <div class="dl-legend">${dl.MACROS.map((m) => `<div><i style="background:${m.color}"></i><span>${m.label}</span><b>${g1(t[m.key])}</b><small>/ ${fmt(tg[m.key])} g</small></div>`).join('')}</div>
        </section>
        <p class="dl-note">🎯 ${tg.fromDiet ? `Target dari program Diet${tg.phase ? ` (${esc(tg.phase)})` : ''}` : 'Target umum 2.000 kkal (buat program Diet untuk target pribadi)'} · ${left >= 0 ? `sisa <b>${fmt(left)} kkal</b>` : `lebih <b class="neg">${fmt(-left)} kkal</b>`}</p>

        <div class="dl-head"><h2>Catatan makan</h2><a class="link" href="#/resep/belanja">Menu mingguan</a></div>
        ${dl.SLOTS.map((s) => {
          const list = dl.mealsIn(day, s.key);
          const sug = planned.filter((p) => p.slot === s.key);
          const kc = list.reduce((x, m) => x + m.kcal, 0);
          return `
            <section class="dl-slot-card">
              <div class="dl-row"><b class="dl-title">${s.emoji} ${s.label}</b>${list.length ? `<small class="dl-sub">${fmt(kc)} kkal</small>` : ''}<button type="button" class="dl-addbtn" data-add="${s.key}" aria-label="Tambah ${s.label}">＋</button></div>
              ${list.map((m) => `<button type="button" class="dl-item dl-item--done" data-meal="${m.id}"><span class="dl-item__ic">${esc(m.emoji)}</span><span class="dl-item__tx"><b>${esc(m.name)}${m.portion !== 1 ? ` <small>× ${g1(m.portion)}</small>` : ''}</b><small>${fmt(m.kcal)} kkal · P ${g1(m.protein)} g · ${hm(m.at)}</small></span><span class="dl-item__go">›</span></button>`).join('')}
              ${sug.map((p) => `<button type="button" class="dl-item dl-item--sug" data-sug="${p.recipe.id}"><span class="dl-item__ic">${esc(p.recipe.emoji || '🍽️')}</span><span class="dl-item__tx"><b>${esc(p.recipe.name)} <span class="dl-badge dl-badge--sug">saran</span></b><small>${p.nutrition ? `${p.nutrition.estimated ? '≈ ' : ''}${fmt(p.nutrition.kcal)} kkal · ` : ''}menu mingguan${p.time ? ` ${hm(p.time)}` : ''}</small></span><span class="dl-item__go">＋</span></button>`).join('')}
              ${!list.length && !sug.length ? '<p class="muted small">Belum dicatat</p>' : ''}
            </section>`;
        }).join('')}

        <section class="dl-card dl-water dl-water--row">
          <span class="dl-water__ic">💧</span>
          <div class="dl-water__main"><b>Air putih</b><small class="dl-sub">${fmt(water)} / ${fmt(wt)} ml${day.water.length ? ` · ${day.water.length}× minum` : ''}</small><span class="dl-bar"><span style="width:${Math.min(100, (water / wt) * 100).toFixed(0)}%;background:#2F7BD9"></span></span></div>
          <div class="dl-cups dl-cups--mini">${dl.CUPS.map((ml) => `<button type="button" data-water="${ml}">+${ml}</button>`).join('')}</div>
        </section>`;

      el.querySelector('[data-prev]').addEventListener('click', () => ((date = addDays(date, -1)), draw()));
      el.querySelector('[data-next]').addEventListener('click', () => ((date = addDays(date, 1)), draw()));
      el.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => openAddMeal({ date, slot: b.dataset.add, onDone: draw })));
      el.querySelectorAll('[data-meal]').forEach((b) =>
        b.addEventListener('click', () => {
          const meal = dl.getDay(date).meals.find((m) => m.id === b.dataset.meal);
          if (meal) openPortion({ date, meal, onDone: draw });
        })
      );
      el.querySelectorAll('[data-sug]').forEach((b) =>
        b.addEventListener('click', () => {
          const p = planned.find((x) => x.recipe.id === b.dataset.sug);
          const n = p.nutrition || { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
          openPortion({ date, slot: p.slot, item: { name: p.recipe.name, emoji: p.recipe.emoji || '🍽️', unit: '1 porsi', ...n, source: 'recipe', ref: p.recipe.id, estimated: Boolean(p.nutrition?.estimated), noNutrition: !p.nutrition }, onDone: draw });
        })
      );
      el.querySelectorAll('[data-water]').forEach((b) => b.addEventListener('click', () => (dl.addWater(date, Number(b.dataset.water)), draw())));
    };
    draw();
  },
};
