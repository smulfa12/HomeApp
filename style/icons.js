/**
 * Ikon garis (SVG) untuk gaya Vivid.
 * glyph('💰') → emoji (gaya Sage & Pasir) + ikon garis (gaya Vivid);
 * CSS (theme-vivid.css) menentukan mana yang tampil. Emoji tanpa
 * pasangan ikon tetap tampil sebagai emoji di kedua gaya.
 * Semua ikon: viewBox 24×24, garis 2px, ujung membulat, warna = currentColor.
 */
const P = {
  home: '<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9v10.5h13V9"/><path d="M10 19.5v-5h4v5"/>',
  box: '<path d="M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="m3.5 7.5 8.5 4 8.5-4"/><path d="M12 11.5v9"/>',
  wallet: '<path d="M4 7.5h14a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 7.5V6.5a2 2 0 0 1 2-2h10"/><path d="M15.5 14h2"/>',
  check: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8.5 12.3 2.5 2.5 4.6-5.1"/>',
  utensils: '<path d="M7 3v18"/><path d="M4.5 3v4.5a2.5 2.5 0 0 0 5 0V3"/><path d="M17 21V3c-2.2 1.6-3 4.4-3 7.5V13h3"/>',
  sliders: '<path d="M4 6h9"/><path d="M17 6h3"/><circle cx="15" cy="6" r="2"/><path d="M4 12h3"/><path d="M11 12h9"/><circle cx="9" cy="12" r="2"/><path d="M4 18h11"/><path d="M19 18h1"/><circle cx="17" cy="18" r="2"/>',
  income: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v8"/><path d="m8.5 12.5 3.5 3.5 3.5-3.5"/>',
  receipt: '<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2z"/><path d="M9 8.5h6"/><path d="M9 12h6"/><path d="M9 15.5h3"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17"/><path d="M8 3v4"/><path d="M16 3v4"/>',
  trending: '<path d="m3.5 17 6-6 4 4 7-7"/><path d="M15 8h5.5v5.5"/>',
  repeat: '<path d="M4 9h14"/><path d="m15 5.5 3.5 3.5-3.5 3.5"/><path d="M20 15H6"/><path d="M9 11.5 5.5 15 9 18.5"/>',
  flag: '<path d="M5.5 21V4"/><path d="M5.5 4.5h11l-2 4 2 4h-11"/>',
  scale: '<path d="M12 4v16"/><path d="M8 20h8"/><path d="M5 7h14"/><path d="m5 7-2.5 6a2.5 2.5 0 0 0 5 0z"/><path d="m19 7-2.5 6a2.5 2.5 0 0 0 5 0z"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="0.8"/>',
  barUp: '<path d="M4 20h16"/><path d="M7 16.5v-4"/><path d="M12 16.5v-8"/><path d="M17 16.5v-12"/>',
  barDown: '<path d="M4 20h16"/><path d="M7 16.5v-12"/><path d="M12 16.5v-8"/><path d="M17 16.5v-4"/>',
  chart: '<path d="M4 20h16"/><path d="M7 17v-5"/><path d="M11 17V8"/><path d="M15 17v-7"/><path d="M19 17V5"/>',
  file: '<path d="M7 3.5h7l4.5 4.5v12.5H7z"/><path d="M14 3.5V8h4.5"/><path d="M10 12.5h5.5"/><path d="M10 16h5.5"/>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M3 10h18"/><path d="M7 15h3"/>',
  inboxIn: '<path d="M4 13v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/><path d="M12 3.5V14"/><path d="m8 10 4 4 4-4"/>',
  inboxOut: '<path d="M4 13v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/><path d="M12 14V3.5"/><path d="m8 7.5 4-4 4 4"/>',
  bag: '<path d="M5.5 8h13l-1 12.5h-11z"/><path d="M9 8V7a3 3 0 0 1 6 0v1"/>',
  hourglass: '<path d="M6.5 3.5h11"/><path d="M6.5 20.5h11"/><path d="M8 3.5c0 5 8 5 8 8.5s-8 3.5-8 8.5"/><path d="M16 3.5c0 5-8 5-8 8.5s8 3.5 8 8.5"/>',
  jar: '<path d="M8.5 3.5h7"/><path d="M7.5 6.5h9"/><path d="M7.5 6.5v11a3 3 0 0 0 3 3h3a3 3 0 0 0 3-3v-11"/><path d="M7.5 11h9"/>',
  cart: '<path d="M3 4h2.2l2.3 10.5h10l2.3-7H6.3"/><circle cx="9" cy="19" r="1.4"/><circle cx="16.5" cy="19" r="1.4"/>',
  clipboard: '<rect x="5" y="4.5" width="14" height="16" rx="2.5"/><path d="M9 4.5V3h6v1.5"/><path d="m9 13 2 2 4-4.2"/>',
  folder: '<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  pin: '<path d="M12 21s-6-5.4-6-11a6 6 0 0 1 12 0c0 5.6-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
  lock: '<rect x="5" y="11" width="14" height="9.5" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  download: '<path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M5 20h14"/>',
  trash: '<path d="M4.5 7h15"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7l1 13h9l1-13"/><path d="M10.5 11v5.5"/><path d="M13.5 11v5.5"/>',
};

/** Emoji yang dipakai aplikasi → nama ikon garis. */
const MAP = {
  '🏡': 'home', '🏠': 'home', '📦': 'box', '💰': 'wallet', '✅': 'check', '🍳': 'utensils', '⚙': 'sliders',
  '🧾': 'receipt', '📅': 'calendar', '🗓': 'calendar', '💹': 'trending', '🔁': 'repeat', '🐷': 'flag', '⚖': 'scale',
  '🎯': 'target', '📈': 'barUp', '📉': 'barDown', '📊': 'chart', '📜': 'file', '💳': 'card',
  '📥': 'inboxIn', '📤': 'inboxOut', '🛍': 'bag', '⏳': 'hourglass', '🫙': 'jar', '🛒': 'cart', '📋': 'clipboard',
  '🗂': 'folder', '📍': 'pin', '🔐': 'lock', '💾': 'download', '📂': 'folder', '🗑': 'trash',
};

const svg = (name) =>
  `<svg class="glyph__line" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name]}</svg>`;

/** Emoji + ikon garis (bila ada). Teks emoji tetap ada untuk gaya Sage & Pasir. */
export function glyph(emoji) {
  const e = String(emoji || '').replace(/[<>&"'`]/g, ''); // emoji saja, tanpa karakter HTML
  const name = MAP[e.replace(/️/g, '')];
  return name ? `<span class="glyph glyph--svg"><span class="glyph__emoji">${e}</span>${svg(name)}</span>` : `<span class="glyph">${e}</span>`;
}
