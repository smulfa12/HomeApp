// Log harian: air, makan, pup, sholat, daftar makanan, gizi resep, jadwal sholat.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearAll } from '../service/storage.service.js';
import * as dl from '../service/daylog.service.js';
import * as dt from '../service/diet.service.js';
import * as rcp from '../service/recipe.service.js';
import { prayerTimes, hm, nextPrayer } from '../service/prayer.service.js';

const D = '2026-12-27';
beforeEach(() => {
  clearAll({ silent: true });
  localStorage.removeItem('rumahku-daylog');
});

test('air: tambah, total, batal terakhir; hari kosong tidak menyimpan baris', () => {
  dl.addWater(D, 300);
  dl.addWater(D, 500);
  assert.equal(dl.waterTotal(dl.getDay(D)), 800);
  dl.undoWater(D);
  assert.equal(dl.waterTotal(dl.getDay(D)), 300);
  dl.undoWater(D);
  assert.deepEqual(dl.getDay(D).water, []);
  assert.throws(() => dl.addWater(D, 0));
  assert.equal(dl.waterTarget(D), 2000);
  dl.saveSettings({ waterTarget: 2500 });
  assert.equal(dl.waterTarget(D), 2500);
});

test('pup & sholat', () => {
  dl.addPoop(D);
  dl.addPoop(D);
  assert.equal(dl.getDay(D).poop.length, 2);
  dl.removePoop(D);
  assert.equal(dl.getDay(D).poop.length, 1);
  dl.togglePrayer(D, 'isya');
  dl.togglePrayer(D, 'subuh');
  assert.deepEqual(dl.getDay(D).prayers, ['subuh', 'isya']); // urut waktu
  dl.togglePrayer(D, 'isya');
  assert.deepEqual(dl.getDay(D).prayers, ['subuh']);
  assert.throws(() => dl.togglePrayer(D, 'tahajud'));
});

test('makan: total gizi, ubah porsi, hapus', () => {
  const bakso = dl.searchFoods('bakso')[0];
  assert.equal(bakso.name, 'Bakso kuah');
  dl.addMeal(D, { slot: 'malam', name: bakso.name, ...dl.scale(bakso, 1.5), portion: 1.5 });
  dl.addMeal(D, { slot: 'pagi', name: 'Telur rebus', kcal: 75, protein: 6.5 });
  let t = dl.mealTotals(dl.getDay(D));
  assert.equal(t.kcal, 570 + 75);
  assert.equal(t.protein, 33 + 6.5);
  const id = dl.mealsIn(dl.getDay(D), 'malam')[0].id;
  dl.updateMeal(D, id, { kcal: 380, portion: 1 });
  t = dl.mealTotals(dl.getDay(D));
  assert.equal(t.kcal, 455);
  dl.removeMeal(D, id);
  assert.equal(dl.getDay(D).meals.length, 1);
  assert.throws(() => dl.addMeal(D, { name: '', kcal: 10 }));
  assert.throws(() => dl.addMeal(D, { name: 'x', kcal: -5 }));
});

test('makan & air masuk ke catatan Diet bila ada program', () => {
  dt.savePlan({ name: 'P', startDate: '2026-12-01', startWeight: 80, targetWeight: 70, weeks: 12, waterMl: 2500, phases: [{ name: 'Fase 1', toWeek: 12, kcal: 1800, protein: 100 }] });
  dl.addMeal(D, { name: 'Nasi putih', kcal: 195, protein: 3.6 });
  dl.addWater(D, 300);
  assert.equal(dt.getLog(D).kcal, 195);
  assert.equal(dt.getLog(D).protein, 4);
  assert.equal(dt.getLog(D).waterMl, 300);
  assert.equal(dl.waterTarget(D), 2500); // ikut program Diet
  const tg = dl.targets(D);
  assert.equal(tg.kcal, 1800);
  assert.equal(tg.fromDiet, true);
  dl.removeMeal(D, dl.getDay(D).meals[0].id);
  assert.equal(dt.getLog(D).kcal, '');
});

test('Punyaku: tersimpan, muncul duluan di pencarian, dihitung pemakaiannya', () => {
  const f = dl.saveMine({ name: 'Bakso urat Pak Kumis', emoji: '🍜', portion: '1 mangkuk', kcal: 450, protein: 25 });
  const res = dl.searchFoods('bakso');
  assert.equal(res[0].id, f.id);
  assert.equal(res[0].mine, true);
  dl.addMeal(D, { name: f.name, kcal: 450, source: 'mine', ref: f.id });
  assert.equal(dl.getMine(f.id).uses, 1);
  // nama sama = memperbarui, bukan dobel
  dl.saveMine({ name: 'bakso urat pak kumis', kcal: 470 });
  assert.equal(dl.listMine().length, 1);
  assert.equal(dl.listMine()[0].kcal, 470);
  assert.equal(dl.frequent(3, D)[0].name, f.name);
});

test('saran makanan mirip', () => {
  assert.equal(dl.similarFood('Martabak telur Bang Udin').name, 'Martabak telur');
  assert.equal(dl.similarFood('xyzabc'), null);
});

test('gizi resep dari bahan: gram, butir, sdm, tidak dikenali', () => {
  const ings = rcp.parseIngredients('800 g paha ayam\n2 butir telur\n2 sdm minyak goreng\n2 sdm bumbu racik bu rudy\ngaram secukupnya');
  const e = dl.estimateRecipe(ings, 4);
  const by = Object.fromEntries(e.rows.map((r) => [r.name, r]));
  assert.equal(by['paha ayam'].kcal, 1680);
  assert.equal(by['telur'].kcal, 150);
  assert.equal(by['minyak goreng'].kcal, 240);
  assert.equal(by['bumbu racik bu rudy'].status, 'no');
  assert.equal(by['garam'].status, 'none');
  assert.equal(e.perServing.calories, Math.round((1680 + 150 + 240) / 4));
  assert.equal(e.unknown, 1);
  // resep tanpa isian gizi → dihitung dari bahan
  const r = rcp.saveRecipe({ name: 'Ayam goreng', category: 'Lauk', servings: 4, ingredients: ings, steps: ['goreng'], nutrition: {} });
  const n = dl.recipeNutrition(r);
  assert.equal(n.estimated, true);
  assert.equal(n.kcal, 518);
});

test('jadwal sholat Jakarta mendekati jadwal Kemenag', () => {
  const t = prayerTimes('2026-12-27', 'Jakarta');
  const near = (h, want) => Math.abs(h * 60 - (Number(want.slice(0, 2)) * 60 + Number(want.slice(3)))) <= 4;
  assert.ok(near(t.subuh, '04.13'), hm(t.subuh));
  assert.ok(near(t.dzuhur, '11.55'), hm(t.dzuhur));
  assert.ok(near(t.ashar, '15.21'), hm(t.ashar));
  assert.ok(near(t.maghrib, '18.10'), hm(t.maghrib));
  assert.ok(near(t.isya, '19.25'), hm(t.isya));
  assert.equal(nextPrayer('2026-12-27', 13, 'Jakarta').key, 'ashar');
  assert.equal(nextPrayer('2026-12-27', 21, 'Jakarta'), null);
});
