/**
 * Log harian (Home): minum air, makan (kalori & makro), pup, sholat 5 waktu.
 * Data PRIBADI per akun (lihat database/027_log_harian.sql).
 *
 * Gizi makan diambil dari: daftar makanan bawaan (food.data.js), makanan "Punyaku"
 * (ditulis / diubah sendiri), atau resep (gizi per porsi, atau dihitung dari bahannya).
 * Total kalori & protein (dan air) ikut masuk ke catatan harian program Diet bila ada.
 */
import { collection } from './storage.service.js';
import { today } from './format.service.js';
import { FOODS } from './food.data.js';
import { PRAYERS, DEFAULT_CITY, CITIES } from './prayer.service.js';
import * as dt from './diet.service.js';
import * as rcp from './recipe.service.js';

const days = collection('hlt.dayLog');
const mine = collection('hlt.foods');

export const SLOTS = [
  { key: 'pagi', label: 'Sarapan', short: 'Sarapan', emoji: '🍳' },
  { key: 'siang', label: 'Makan siang', short: 'Siang', emoji: '🍛' },
  { key: 'malam', label: 'Makan malam', short: 'Malam', emoji: '🍲' },
  { key: 'camilan', label: 'Camilan', short: 'Camilan', emoji: '🍪' },
];
export const CUPS = [150, 300, 500];
export const MACROS = [
  { key: 'protein', label: 'Protein', color: '#1E9E6A' },
  { key: 'carbs', label: 'Karbo', color: '#E0A000' },
  { key: 'fat', label: 'Lemak', color: '#F0604E' },
  { key: 'fiber', label: 'Serat', color: '#7F6BE8' },
];
const NUTS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];

const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? 0 : Number(v));
const r1 = (v) => Math.round(v * 10) / 10;
const nowHM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const mid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');

/* ---------- Pengaturan (per perangkat) ---------- */
const SET_KEY = 'rumahku-daylog';
const DEFAULTS = { waterTarget: null, show: { water: true, meal: true, poop: true, prayer: true }, city: DEFAULT_CITY };
export function getSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SET_KEY) || '{}');
    return { ...DEFAULTS, ...s, show: { ...DEFAULTS.show, ...(s.show || {}) }, city: CITIES.some((c) => c[0] === s.city) ? s.city : DEFAULT_CITY };
  } catch {
    return { ...DEFAULTS, show: { ...DEFAULTS.show } };
  }
}
export function saveSettings(patch) {
  const s = { ...getSettings(), ...patch };
  if (patch.show) s.show = { ...getSettings().show, ...patch.show };
  localStorage.setItem(SET_KEY, JSON.stringify(s));
  return s;
}

/* ---------- Data per hari ---------- */
const rowOf = (date) => days.filter((r) => r.date === date).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0] || null;

export function getDay(date = today()) {
  const r = rowOf(date);
  return {
    date,
    water: Array.isArray(r?.water) ? r.water : [],
    meals: Array.isArray(r?.meals) ? r.meals : [],
    poop: Array.isArray(r?.poop) ? r.poop : [],
    prayers: Array.isArray(r?.prayers) ? r.prayers : [],
  };
}

function save(date, patch) {
  if (!isDate(date)) throw new Error('Tanggal tidak valid');
  const r = rowOf(date);
  const next = { ...getDay(date), ...patch };
  const empty = !next.water.length && !next.meals.length && !next.poop.length && !next.prayers.length;
  if (empty) {
    if (r) days.remove(r.id);
    return getDay(date);
  }
  const row = { date, water: next.water, meals: next.meals, poop: next.poop, prayers: next.prayers };
  if (r) days.update(r.id, row);
  else days.add(row);
  return getDay(date);
}

/* ---------- Air ---------- */
export const waterTotal = (day) => day.water.reduce((s, w) => s + num(w.ml), 0);
export function waterTarget(date = today()) {
  const s = getSettings();
  if (s.waterTarget) return s.waterTarget;
  const plan = dt.getPlan();
  return plan?.waterMl || 2000;
}
export function addWater(date, ml) {
  ml = Math.round(num(ml));
  if (!(ml > 0 && ml <= 2000)) throw new Error('Jumlah minum tidak wajar');
  const day = save(date, { water: [...getDay(date).water, { ml, at: nowHM() }] });
  syncDiet(date, { water: true });
  return day;
}
export function undoWater(date) {
  const w = getDay(date).water;
  if (!w.length) return getDay(date);
  const day = save(date, { water: w.slice(0, -1) });
  syncDiet(date, { water: true });
  return day;
}

/* ---------- Pup ---------- */
export const addPoop = (date) => save(date, { poop: [...getDay(date).poop, nowHM()].slice(-20) });
export const removePoop = (date) => save(date, { poop: getDay(date).poop.slice(0, -1) });

/* ---------- Sholat ---------- */
export function togglePrayer(date, key) {
  if (!PRAYERS.some((p) => p.key === key)) throw new Error('Waktu sholat tidak dikenal');
  const p = getDay(date).prayers;
  const next = p.includes(key) ? p.filter((x) => x !== key) : [...p, key];
  return save(date, { prayers: PRAYERS.map((x) => x.key).filter((k) => next.includes(k)) });
}

/* ---------- Makan ---------- */
export function slotNow(h = new Date().getHours()) {
  if (h >= 4 && h < 10) return 'pagi';
  if (h >= 11 && h < 15) return 'siang';
  if (h >= 17 && h < 22) return 'malam';
  return 'camilan';
}

/** Gizi untuk sekian porsi dari sebuah sumber (makanan / resep), dibulatkan. */
export function scale(src, portion = 1) {
  const out = {};
  NUTS.forEach((k) => (out[k] = k === 'kcal' ? Math.round(num(src[k]) * portion) : r1(num(src[k]) * portion)));
  return out;
}

function cleanMeal(m) {
  const slot = SLOTS.some((s) => s.key === m.slot) ? m.slot : slotNow();
  const name = String(m.name || '').trim().slice(0, 60);
  if (!name) throw new Error('Nama makanan wajib diisi');
  const portion = num(m.portion) > 0 ? r1(num(m.portion)) : 1;
  const out = { id: m.id || mid(), slot, name, emoji: String(m.emoji || '🍽️').slice(0, 8), portion, unit: String(m.unit || '').slice(0, 30), at: /^\d{2}:\d{2}$/.test(m.at || '') ? m.at : nowHM(), source: m.source || 'custom', ref: m.ref || '' };
  NUTS.forEach((k) => {
    const v = num(m[k]);
    if (v < 0 || v > (k === 'kcal' ? 10000 : 1000)) throw new Error('Nilai gizi tidak wajar');
    out[k] = k === 'kcal' ? Math.round(v) : r1(v);
  });
  return out;
}

export function addMeal(date, meal) {
  const m = cleanMeal(meal);
  const day = save(date, { meals: [...getDay(date).meals, m] });
  if (m.source === 'mine' && m.ref) bumpUse(m.ref);
  syncDiet(date, { meals: true });
  return day;
}
export function updateMeal(date, id, patch) {
  const meals = getDay(date).meals.map((m) => (m.id === id ? cleanMeal({ ...m, ...patch, id }) : m));
  const day = save(date, { meals });
  syncDiet(date, { meals: true });
  return day;
}
export function removeMeal(date, id) {
  const day = save(date, { meals: getDay(date).meals.filter((m) => m.id !== id) });
  syncDiet(date, { meals: true, removed: true });
  return day;
}

export function mealTotals(day) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  day.meals.forEach((m) => NUTS.forEach((k) => (t[k] += num(m[k]))));
  NUTS.forEach((k) => (t[k] = k === 'kcal' ? Math.round(t[k]) : r1(t[k])));
  return t;
}
export const mealsIn = (day, slot) => day.meals.filter((m) => m.slot === slot);

/** Target harian: dari program Diet yang sedang berjalan, atau angka umum. */
export function targets(date = today()) {
  const plan = dt.getPlan();
  if (plan) {
    const t = dt.targetsFor(plan, date);
    if (t.week && t.kcal) {
      const carbs = t.carbs || Math.round((t.kcal * 0.5) / 4);
      const fat = t.fat || Math.round((t.kcal * 0.28) / 9);
      return { kcal: t.kcal, protein: t.protein || Math.round((t.kcal * 0.2) / 4), carbs, fat, fiber: 25, fromDiet: true, phase: t.phase?.name || '' };
    }
  }
  return { kcal: 2000, protein: 60, carbs: 275, fat: 65, fiber: 25, fromDiet: false, phase: '' };
}

/** Isi catatan Diet harian dari log (bila ada program). Kolom yang diisi manual tidak ditimpa dengan kosong. */
function syncDiet(date, { meals = false, water = false, removed = false } = {}) {
  if (!dt.getPlan()) return;
  const day = getDay(date);
  const patch = {};
  if (meals && (day.meals.length || removed)) {
    const t = mealTotals(day);
    patch.kcal = day.meals.length ? t.kcal : '';
    patch.protein = day.meals.length ? Math.round(t.protein) : '';
  }
  if (water) patch.waterMl = waterTotal(day) || '';
  if (!Object.keys(patch).length) return;
  try {
    dt.saveLog(date, patch);
  } catch {
    /* catatan Diet menolak (di luar batas) → log harian tetap tersimpan */
  }
}

/* ---------- Daftar makanan ---------- */
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

export const listMine = () => mine.all().map((f) => ({ ...f, mine: true })).sort((a, b) => num(b.uses) - num(a.uses) || a.name.localeCompare(b.name));
export const getMine = (id) => mine.get(id);

export function saveMine(data) {
  const name = String(data.name || '').trim().slice(0, 60);
  if (!name) throw new Error('Nama makanan wajib diisi');
  const row = { name, emoji: String(data.emoji || '🍽️').slice(0, 8), portion: String(data.portion || '1 porsi').trim().slice(0, 30) || '1 porsi' };
  NUTS.forEach((k) => {
    const v = num(data[k]);
    if (v < 0 || v > (k === 'kcal' ? 5000 : 500)) throw new Error('Nilai gizi tidak wajar');
    row[k] = k === 'kcal' ? Math.round(v) : r1(v);
  });
  const same = data.id ? mine.get(data.id) : mine.all().find((f) => norm(f.name) === norm(name));
  return same ? mine.update(same.id, row) : mine.add({ ...row, uses: 0 });
}
export const deleteMine = (id) => mine.remove(id);
function bumpUse(id) {
  const f = mine.get(id);
  if (f) mine.update(id, { uses: num(f.uses) + 1 });
}

/** Cari makanan: "Punyaku" dulu, lalu bawaan. Kosong = yang sering dipakai. */
export function searchFoods(q, { limit = 30, includeRaw = false } = {}) {
  const query = norm(q);
  const pool = [...listMine(), ...FOODS.filter((f) => includeRaw || !f.raw)];
  if (!query) return listMine().slice(0, limit);
  const words = query.split(' ');
  const scored = pool
    .map((f) => {
      const hay = [norm(f.name), ...(f.alias || []).map(norm)];
      if (!words.every((w) => hay.some((h) => h.includes(w)))) return null;
      let s = f.mine ? 100 : 0; // makanan sendiri selalu di atas
      if (hay.some((h) => h === query)) s += 50;
      if (hay.some((h) => h.startsWith(query))) s += 20;
      if (hay.some((h) => h.split(' ').some((t) => t.startsWith(words[0])))) s += 10;
      return { f, s: s - norm(f.name).length / 100 };
    })
    .filter(Boolean)
    .sort((a, b) => b.s - a.s);
  return scored.slice(0, limit).map((x) => x.f);
}

/** Makanan yang paling sering dicatat 30 hari terakhir (nama unik). */
export function frequent(limit = 6, upTo = today()) {
  const from = new Date(`${upTo}T12:00:00`);
  from.setDate(from.getDate() - 30);
  const fromIso = from.toISOString().slice(0, 10);
  const count = new Map();
  days.filter((r) => r.date >= fromIso && r.date <= upTo).forEach((r) =>
    (r.meals || []).forEach((m) => {
      const k = norm(m.name);
      const c = count.get(k) || { n: 0, meal: m };
      c.n += 1;
      count.set(k, c);
    })
  );
  return [...count.values()].sort((a, b) => b.n - a.n).slice(0, limit).map((c) => c.meal);
}

/** Makanan bawaan paling mirip dengan nama (untuk saran angka saat menulis sendiri). */
export function similarFood(name) {
  const words = norm(name).split(' ').filter((w) => w.length >= 3);
  let best = null;
  FOODS.filter((f) => !f.raw).forEach((f) => {
    const hay = [norm(f.name), ...f.alias.map(norm)].join(' ');
    const hits = words.filter((w) => hay.includes(w)).length;
    if (hits && (!best || hits > best.hits || (hits === best.hits && f.name.length < best.f.name.length))) best = { f, hits };
  });
  return best?.f || null;
}

/* ---------- Resep & menu mingguan ---------- */
const N_MAP = { kcal: 'calories', protein: 'protein_g', carbs: 'carbs_g', fat: 'fat_g', fiber: 'fiber_g' };

/** Gizi per porsi resep: isian resep, atau dihitung dari bahan bila kosong. */
export function recipeNutrition(recipe) {
  const n = recipe.nutrition || {};
  if (num(n.calories) > 0) {
    const out = { estimated: false };
    NUTS.forEach((k) => (out[k] = num(n[N_MAP[k]])));
    return out;
  }
  const est = estimateRecipe(recipe.ingredients || [], recipe.servings);
  if (!est.matched) return null;
  const out = { estimated: true };
  NUTS.forEach((k) => (out[k] = num(est.perServing[N_MAP[k]])));
  return out;
}

/** Resep yang dijadwalkan masak di tanggal ini (menu mingguan). */
export function plannedMeals(date = today()) {
  const [d] = rcp.mealPlan(1, date);
  return (d?.meals || []).map((t) => {
    const h = Number(String(t.time || '').slice(0, 2));
    const slot = t.time ? (h < 10 ? 'pagi' : h < 16 ? 'siang' : 'malam') : t.recipe.category === 'Sarapan' ? 'pagi' : t.recipe.category === 'Makan Malam' ? 'malam' : 'siang';
    return { recipe: t.recipe, time: t.time || '', slot, nutrition: recipeNutrition(t.recipe) };
  });
}

/* ---------- Gizi resep dari bahan ---------- */
const UNIT_G = { g: 1, gr: 1, gram: 1, kg: 1000, ml: 1, l: 1000, liter: 1000, sdm: 15, sdt: 5, gelas: 200, cup: 240, genggam: 30 };
const COUNT_G = { butir: 55, siung: 4, buah: 100, lembar: 30, batang: 30, ruas: 10, ekor: 150, potong: 75, bungkus: 80, sachet: 10, ikat: 200 };

function matchFood(name) {
  const n = ` ${norm(name)} `;
  let best = null;
  FOODS.forEach((f) => {
    [f.name, ...f.alias].forEach((term) => {
      const t = norm(term);
      if (t && n.includes(` ${t} `)) {
        const s = t.length + (f.raw ? 0.5 : 0);
        if (!best || s > best.s) best = { f, s };
      }
    });
  });
  return best?.f || null;
}

/** Satuan porsi makanan bawaan: "1 butir" → "butir". */
const portionUnit = (f) => norm(f.portion).replace(/^[\d.½ ]+/, '').split(' ')[0];

/**
 * Hitung gizi dari daftar bahan (hasil parseIngredientLine).
 * status: ok (dikenali), est (dikenali, jumlah diperkirakan), none (tanpa takaran, dihitung 0), no (tidak dikenali)
 */
export function estimateRecipe(ingredients, servings = 1) {
  const total = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  const rows = (ingredients || []).map((ing) => {
    const food = matchFood(ing.name);
    if (!food) return { ...ing, food: null, status: 'no', kcal: 0 };
    if (ing.unit === 'secukupnya' || !(num(ing.qty) > 0)) return { ...ing, food, status: 'none', kcal: 0 };
    const unit = (ing.unit || '').toLowerCase();
    let grams;
    let status = 'ok';
    const pu = portionUnit(food);
    const mass = ['g', 'gr', 'gram', 'kg', 'ml', 'l', 'liter'];
    if (unit && pu === unit && !mass.includes(unit)) grams = ing.qty * food.grams; // "2 butir telur", "1 sdm minyak"
    else if (UNIT_G[unit]) grams = ing.qty * UNIT_G[unit];
    else if (!unit && food.portion !== '100 g' && !/ml$/.test(food.portion)) grams = ing.qty * food.grams;
    else {
      grams = ing.qty * (COUNT_G[unit] || 100);
      status = 'est';
    }
    const k = grams / food.grams;
    const part = scale(food, k);
    NUTS.forEach((x) => (total[x] += part[x]));
    return { ...ing, food, status, grams: Math.round(grams), ...part };
  });
  const s = Math.max(1, num(servings) || 1);
  const perServing = {};
  NUTS.forEach((k) => (perServing[N_MAP[k]] = k === 'kcal' ? Math.round(total[k] / s) : r1(total[k] / s)));
  return {
    rows,
    total: scale(total, 1),
    perServing,
    matched: rows.filter((r) => r.status !== 'no').length,
    unknown: rows.filter((r) => r.status === 'no').length,
  };
}
