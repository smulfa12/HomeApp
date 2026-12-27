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
  document.documentElement.dataset.accent = getAccent();
  const lucu = { oranye: '#FFF1E3', mint: '#E6F8EE', ungu: '#EDE9FF', pink: '#FFE9EF', biru: '#E5F1FF' }[getAccent()];
  const bar = { sage: ['#F6F4EF', '#1B1D1B'], vivid: ['#F4F5FB', '#14152B'], lucu: [lucu, '#1E1712'] }[getStyle()] || ['#F6F4EF', '#1B1D1B'];
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? bar[1] : bar[0]);
}

/* ---------- Gaya tampilan: Lucu (bawaan), Sage & Pasir, atau Vivid ---------- */
const STYLE_KEY = 'rumahku-style';
export const STYLES = [
  ['lucu', '🧡 Lucu'],
  ['sage', '🌿 Sage'],
  ['vivid', '🎨 Vivid'],
];
export function getStyle() {
  try {
    const s = localStorage.getItem(STYLE_KEY);
    return STYLES.some(([k]) => k === s) ? s : 'lucu';
  } catch {
    return 'lucu';
  }
}

/* ---------- Warna aksen gaya Lucu ---------- */
const ACCENT_KEY = 'rumahku-accent';
export const ACCENTS = [
  ['oranye', 'Oranye', '#FF7A1A'],
  ['mint', 'Mint', '#1FAA6B'],
  ['ungu', 'Ungu', '#7B61FF'],
  ['pink', 'Pink', '#FF5C8A'],
  ['biru', 'Biru', '#2F8CFF'],
];
export function getAccent() {
  try {
    const a = localStorage.getItem(ACCENT_KEY);
    return ACCENTS.some(([k]) => k === a) ? a : 'oranye';
  } catch {
    return 'oranye';
  }
}
export function setAccent(accent) {
  try {
    localStorage.setItem(ACCENT_KEY, accent);
  } catch { /* mode privat */ }
  apply();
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
