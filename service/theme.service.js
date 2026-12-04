/**
 * Theme Service — tampilan terang / gelap / otomatis (ikut pengaturan HP).
 * Pilihan disimpan per HP. Warna diatur di style/theme.css ([data-theme='dark']).
 */
const KEY = 'rumahku-theme';
export const MODES = [
  ['auto', '🌗 Auto'],
  ['light', '☀️ Light'],
  ['dark', '🌙 Dark'],
];
const media = window.matchMedia('(prefers-color-scheme: dark)');

export function getMode() {
  try {
    return localStorage.getItem(KEY) || 'auto';
  } catch {
    return 'auto';
  }
}

/** Terapkan tema ke <html> + warna bilah status HP. */
export function apply(mode = getMode()) {
  const dark = mode === 'dark' || (mode === 'auto' && media.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.style = getStyle();
  const vivid = getStyle() === 'vivid';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? (vivid ? '#14152B' : '#1B1D1B') : vivid ? '#F4F5FB' : '#F6F4EF');
}

/* ---------- Gaya tampilan: Sage & Pasir (bawaan) atau Vivid ---------- */
const STYLE_KEY = 'rumahku-style';
export const STYLES = [
  ['sage', '🌿 Sage & Pasir'],
  ['vivid', '🎨 Vivid'],
];
export function getStyle() {
  try {
    return localStorage.getItem(STYLE_KEY) || 'sage';
  } catch {
    return 'sage';
  }
}
export function setStyle(style) {
  try {
    localStorage.setItem(STYLE_KEY, style);
  } catch { /* mode privat */ }
  document.documentElement.dataset.style = style;
  apply();
}

export function setMode(mode) {
  try {
    localStorage.setItem(KEY, mode);
  } catch { /* mode privat: tetap berlaku sampai ditutup */ }
  apply(mode);
}

// Mode Auto: ikut berubah saat HP berganti terang/gelap
media.addEventListener?.('change', () => getMode() === 'auto' && apply());
apply();
