/**
 * Recipe Service — daftar menu masak, resep, gizi, & keterkaitan dengan
 * Inventory (stok bahan) dan Kegiatan (jadwal masak).
 */
import { collection } from './storage.service.js';
import { today, toISODate } from './format.service.js';
import * as inv from './inventory.service.js';
import * as act from './activity.service.js';

const recipes = collection('rcp.recipes');

export const CATEGORIES = ['Sarapan', 'Makan Siang', 'Makan Malam', 'Lauk', 'Sayur', 'Camilan', 'Kue', 'Minuman', 'Lainnya'];
export const RECIPE_EMOJIS = ['🍳', '🍛', '🍚', '🍜', '🍲', '🥘', '🍗', '🐟', '🥩', '🥚', '🥗', '🥦', '🍤', '🍝', '🥟', '🍰', '🍪', '🥤', '☕', '🍌'];

/** Nama & satuan gizi (per porsi). */
export const NUTRIENTS = [
  { key: 'calories', label: 'Energi', unit: 'kkal' },
  { key: 'protein_g', label: 'Protein', unit: 'g' },
  { key: 'carbs_g', label: 'Karbohidrat', unit: 'g' },
  { key: 'fat_g', label: 'Lemak', unit: 'g' },
  { key: 'fiber_g', label: 'Serat', unit: 'g' },
  { key: 'sugar_g', label: 'Gula', unit: 'g' },
  { key: 'sodium_mg', label: 'Natrium (garam)', unit: 'mg' },
];

const UNITS = ['gram', 'gr', 'g', 'kg', 'ml', 'liter', 'l', 'sdm', 'sdt', 'butir', 'siung', 'buah', 'lembar', 'batang', 'ruas', 'gelas', 'cup', 'ekor', 'potong', 'bungkus', 'sachet', 'ikat', 'genggam', 'secukupnya', 'sejumput'];

/* ---------- CRUD ---------- */

export function listRecipes({ q = '', category = '', favorite = false } = {}) {
  const term = q.trim().toLowerCase();
  return recipes
    .filter((r) => (!category || r.category === category) && (!favorite || r.favorite))
    .filter((r) => !term || r.name.toLowerCase().includes(term) || (r.tags || []).some((t) => t.toLowerCase().includes(term)) || (r.ingredients || []).some((i) => i.name.toLowerCase().includes(term)))
    .sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)) || a.name.localeCompare(b.name));
}

export const getRecipe = (id) => recipes.get(id);

export function saveRecipe(data) {
  const name = (data.name || '').trim();
  if (!name) throw new Error('Nama masakan wajib diisi');
  const clean = {
    name,
    emoji: data.emoji || '🍳',
    category: CATEGORIES.includes(data.category) ? data.category : 'Lainnya',
    servings: Math.max(1, Math.round(Number(data.servings) || 1)),
    prepMinutes: Math.max(0, Math.round(Number(data.prepMinutes) || 0)),
    cookMinutes: Math.max(0, Math.round(Number(data.cookMinutes) || 0)),
    ingredients: (data.ingredients || []).filter((i) => i.name),
    steps: (data.steps || []).map((s) => s.trim()).filter(Boolean),
    nutrition: cleanNutrition(data.nutrition),
    tags: [...new Set((data.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 8),
    note: (data.note || '').trim(),
    source: data.source || 'manual',
    favorite: Boolean(data.favorite),
  };
  return data.id ? recipes.update(data.id, clean) : recipes.add(clean);
}

function cleanNutrition(n = {}) {
  const out = {};
  NUTRIENTS.forEach(({ key }) => {
    const v = Number(n?.[key]);
    if (Number.isFinite(v) && v >= 0 && n?.[key] !== '' && n?.[key] != null) out[key] = Math.round(v * 10) / 10;
  });
  return out;
}

export const hasNutrition = (r) => Object.keys(r.nutrition || {}).length > 0;

/** Hapus resep; jadwal masak yang terkait tetap ada tapi tautannya dilepas. */
export function deleteRecipe(id) {
  act.unlinkRecipe(id);
  recipes.remove(id);
}

export const toggleFavorite = (id) => {
  const r = recipes.get(id);
  return r ? recipes.update(id, { favorite: !r.favorite }) : null;
};

/* ---------- Teks bahan ⇄ data ---------- */

const fraction = (s) => {
  const map = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
  if (map[s]) return map[s];
  if (/^\d+\/\d+$/.test(s)) {
    const [a, b] = s.split('/').map(Number);
    return b ? a / b : 0;
  }
  return Number(s.replace(',', '.')) || 0;
};

/** "2 siung bawang putih, cincang" → { qty: 2, unit: 'siung', name: 'bawang putih', note: 'cincang' } */
export function parseIngredientLine(line) {
  // buang penanda daftar: "- ", "• ", "1. ", "2) "
  let text = line.trim().replace(/^[-•*]\s*/, '').replace(/^\d+[.)]\s+/, '').trim();
  if (!text) return null;
  let note = '';
  const comma = text.search(/(?<!\d),|,(?!\d)/); // koma desimal "1,5" bukan pemisah catatan
  if (comma > 0) {
    note = text.slice(comma + 1).trim();
    text = text.slice(0, comma).trim();
  }
  const m = text.match(/^([\d.,/½¼¾⅓⅔]+)\s*(.*)$/);
  let qty = 0;
  let rest = text;
  if (m) {
    qty = fraction(m[1]);
    rest = m[2];
  }
  let unit = '';
  const words = rest.split(/\s+/);
  if (words.length > 1 && UNITS.includes(words[0].toLowerCase())) unit = words.shift().toLowerCase();
  if (/secukupnya/i.test(rest)) {
    unit = 'secukupnya';
    rest = rest.replace(/\s*secukupnya\s*/i, ' ');
  } else rest = words.join(' ');
  return { name: rest.trim().toLowerCase(), qty, unit, note };
}

export const parseIngredients = (text) => text.split('\n').map(parseIngredientLine).filter(Boolean);

const fmtQty = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100).replace('.', ','));

export function ingredientText(i, scale = 1) {
  if (i.unit === 'secukupnya' || !i.qty) return `${i.name} ${i.unit === 'secukupnya' ? 'secukupnya' : ''}`.trim() + (i.note ? `, ${i.note}` : '');
  return `${fmtQty(i.qty * scale)}${i.unit ? ` ${i.unit}` : ''} ${i.name}${i.note ? `, ${i.note}` : ''}`;
}

/* ---------- Keterkaitan dengan Inventory ---------- */

const tokens = (s) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3);

/** Cari barang inventory yang cocok dengan nama bahan (mis. "telur" ↔ "Telur Ayam"). */
export function matchItem(ingredientName) {
  const want = tokens(ingredientName);
  if (!want.length) return null;
  const items = inv.listItems();
  return (
    items.find((it) => want.every((w) => it.name.toLowerCase().includes(w))) ||
    items.find((it) => tokens(it.name).length && tokens(it.name).every((w) => ingredientName.toLowerCase().includes(w))) ||
    null
  );
}

/** Status stok tiap bahan: ok (ada), low (di bawah minimum), out (habis), none (tidak dilacak). */
export function ingredientStock(recipe) {
  return (recipe.ingredients || []).map((ing) => {
    const item = matchItem(ing.name);
    let status = 'none';
    if (item) status = inv.stockState(item).qty <= 0 ? 'out' : inv.isLow(item) ? 'low' : 'ok';
    return { ...ing, item, status };
  });
}

/* ---------- Keterkaitan dengan Kegiatan (jadwal masak) ---------- */

/** Buat kegiatan "Masak …" yang tertaut ke resep. */
export function scheduleCooking(recipe, { date, time = '', who = '', repeat = 'none', days = [] }) {
  return act.saveTodo({
    title: `Masak ${recipe.name}`,
    icon: '🍳',
    date: date || today(),
    time,
    endTime: '',
    repeat,
    days,
    who,
    note: '',
    recipeId: recipe.id,
  });
}

/** Rencana menu: jadwal masak (kegiatan bertaut resep) untuk N hari ke depan. */
export function mealPlan(days = 7, from = today()) {
  const [y, m, d] = from.split('-').map(Number);
  const out = [];
  for (let i = 0; i < days; i++) {
    const date = toISODate(new Date(y, m - 1, d + i));
    const meals = act.tasksForDate(date).filter((t) => t.recipeId && recipes.get(t.recipeId));
    out.push({ date, meals: meals.map((t) => ({ ...t, recipe: recipes.get(t.recipeId) })) });
  }
  return out;
}

export const schedulesFor = (recipeId, days = 30) =>
  mealPlan(days).flatMap((d) => d.meals.filter((m) => m.recipeId === recipeId).map((m) => ({ ...m, date: d.date })));

/* ---------- Belanja mingguan dari rencana menu ---------- */

/** Satuan bahan resep → satuan barang (kg ↔ gram, liter ↔ ml) supaya bisa dibandingkan dengan stok. */
const UNIT_BASE = { g: ['g', 1], gr: ['g', 1], gram: ['g', 1], kg: ['g', 1000], ml: ['ml', 1], l: ['ml', 1000], liter: ['ml', 1000] };

/**
 * Kumpulkan bahan semua masakan yang dijadwalkan `days` hari ke depan (yang belum dimasak).
 * Hasil: { meals, buy: [...], untracked: [...], ok: [...] }
 *  - buy       : barang di Inventory yang stoknya habis / menipis / kurang dari kebutuhan
 *  - untracked : bahan yang belum ada di Inventory
 *  - ok        : stok cukup
 */
export function weeklyShopping(days = 7, from = today()) {
  const meals = mealPlan(days, from).flatMap((d) => d.meals.filter((m) => !m.done).map((m) => ({ ...m, date: d.date })));
  const groups = new Map();
  meals.forEach((meal) =>
    (meal.recipe.ingredients || []).forEach((ing) => {
      const item = matchItem(ing.name);
      const key = item ? `item:${item.id}` : `name:${ing.name.trim().toLowerCase()}`;
      if (!groups.has(key)) groups.set(key, { key, name: item ? item.name : ing.name, item, amounts: {}, recipes: new Set() });
      const g = groups.get(key);
      g.recipes.add(meal.recipe.name);
      if (ing.qty > 0 && ing.unit !== 'secukupnya') {
        const [unit, mult] = UNIT_BASE[ing.unit] || [ing.unit || 'pcs', 1];
        g.amounts[unit] = (g.amounts[unit] || 0) + ing.qty * mult;
      }
    })
  );

  const buy = [];
  const untracked = [];
  const ok = [];
  groups.forEach((g) => {
    const out = { ...g, recipes: [...g.recipes], need: Object.entries(g.amounts).map(([unit, qty]) => ({ unit, qty })) };
    if (!g.item) return untracked.push(out);
    // kebutuhan dibandingkan dengan stok bila satuannya bisa disamakan
    const [stockUnit, mult] = UNIT_BASE[(g.item.unit || '').toLowerCase()] || [(g.item.unit || '').toLowerCase(), 1];
    const needSame = g.amounts[stockUnit];
    const st = inv.stockState(g.item); // kelompok stok: merek lain ikut dihitung
    const stock = st.qty * mult;
    out.short = needSame != null && needSame > stock ? Math.ceil((needSame - stock) / mult) : 0;
    out.status = st.qty <= 0 ? 'out' : st.min > 0 && st.qty < st.min ? 'low' : out.short > 0 ? 'short' : 'ok';
    // jumlah beli yang disarankan (dalam satuan barang)
    out.suggest = Math.max(1, out.short, st.min > st.qty ? st.min - st.qty : 0);
    (out.status === 'ok' ? ok : buy).push(out);
  });
  const byName = (a, b) => a.name.localeCompare(b.name);
  return { meals, buy: buy.sort(byName), untracked: untracked.sort(byName), ok: ok.sort(byName) };
}

/** Teks kebutuhan: "750 g + 3 butir" */
export const needText = (need) =>
  need.map(({ unit, qty }) => (unit === 'g' && qty >= 1000 ? `${fmtQty(qty / 1000)} kg` : unit === 'ml' && qty >= 1000 ? `${fmtQty(qty / 1000)} liter` : `${fmtQty(qty)} ${unit}`)).join(' + ');
