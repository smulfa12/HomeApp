/**
 * ============================================================
 *  Rumahku — Main App
 *  File ini HANYA mendaftarkan & memanggil modul menu.
 *  Logika data ada di /service, tampilan menu ada di /program,
 *  dan desain ada di /style.
 * ============================================================
 */
import { createRouter } from './service/router.service.js';
import { initData, needsLogin } from './service/sync.service.js';
import { isUserBusy, confirmDialog, toast } from './service/ui.service.js';
import { storageUsage } from './service/storage.service.js';
import { enableAutoUpdate } from './service/update.service.js';
import { canPath, can } from './service/access.service.js';
import { glyph } from './style/icons.js';
import { startNotifications } from './service/notification.service.js';
import './service/theme.service.js'; // tema terang / gelap
import { openCatatSheet } from './program/shared/section.js';

// Login, beranda & pengaturan
import login from './program/login.js';
import home from './program/home.js';
import settings from './program/settings.js';
import configure from './program/configure.js';

// Menu Utama Inventory Rumah
import inventoryMenu from './program/inventory/inventory-menu.js';
import inputBarang from './program/inventory/input-barang.js';
import stockKeluar from './program/inventory/stock-keluar.js';
import stockOpname from './program/inventory/stock-opname.js';
import daftarBelanja from './program/inventory/daftar-belanja.js';
import barangLokasi from './program/inventory/barang-lokasi.js';
import barangJenis from './program/inventory/barang-jenis.js';
import lokasiAtur from './program/inventory/lokasi-atur.js';
import modeBelanja from './program/inventory/mode-belanja.js';
import riwayatBelanja from './program/inventory/riwayat-belanja.js';
import dipakai from './program/inventory/dipakai.js';
import kedaluwarsa from './program/inventory/kedaluwarsa.js';

// Menu Utama Kegiatan
import kegiatan from './program/activity/kegiatan.js';

// Menu Utama Calendar (siklus, jurnal kesehatan, olahraga)
import kalender from './program/calendar/kalender.js';
import laporanJurnal from './program/calendar/laporan-jurnal.js';
import diet from './program/calendar/diet.js';
import olahraga from './program/calendar/olahraga.js';
import skincare from './program/calendar/care.js';
import makan from './program/calendar/makan.js';

// Menu Utama Resep
import resep from './program/recipe/resep.js';
import resepForm from './program/recipe/resep-form.js';
import resepDetail from './program/recipe/resep-detail.js';
import belanjaMingguan from './program/recipe/belanja-mingguan.js';

// Menu Utama Financial Rumah
import financeMenu from './program/finance/finance-menu.js';
import inputIncome from './program/finance/input-income.js';
import inputExpense from './program/finance/input-expense.js';
import laporanPengeluaran from './program/finance/laporan-pengeluaran.js';
import laporanPemasukan from './program/finance/laporan-pemasukan.js';
import neracaLabaRugi from './program/finance/neraca-labarugi.js';
import budget from './program/finance/budget.js';
import akun from './program/finance/akun.js';
import transfer from './program/finance/transfer.js';
import targetTabungan from './program/finance/target-tabungan.js';
import kategori from './program/finance/kategori.js';
import tren from './program/finance/tren.js';
import tagihan from './program/finance/tagihan.js';
import mutasi from './program/finance/mutasi.js';
import importMutasi from './program/finance/import-mutasi.js';
import bunga from './program/finance/bunga.js';
import kpr from './program/finance/kpr.js';

const MODULES = [
  login, home, settings, configure,
  kegiatan,
  kalender, laporanJurnal, diet, olahraga, skincare, makan,
  resep, resepForm, resepDetail, belanjaMingguan,
  inventoryMenu, inputBarang, stockKeluar, stockOpname, daftarBelanja, modeBelanja, riwayatBelanja, dipakai, kedaluwarsa, barangLokasi, barangJenis, lokasiAtur,
  financeMenu, inputIncome, inputExpense, laporanPengeluaran, laporanPemasukan, neracaLabaRugi, budget, akun, transfer, targetTabungan, kategori, tren, tagihan, mutasi, importMutasi, bunga, kpr,
];

/**
 * Tab bawah: Home · Finance · Inventory · Calendar.
 * Recipes ada di dalam Inventory, Activities di dalam Calendar, Settings lewat ikon ⚙️.
 * Tab tampil bila akun boleh membuka salah satu menu di dalamnya.
 */
const TAB_SECTIONS = [
  { tab: 'finance', prefixes: ['/finance'], menus: [['finance', '#/finance']] },
  { tab: 'inventory', prefixes: ['/inventory', '/resep'], menus: [['inventory', '#/inventory'], ['resep', '#/resep']] },
  { tab: 'kalender', prefixes: ['/kalender', '/kegiatan'], menus: [['kalender', '#/kalender'], ['kegiatan', '#/kegiatan']] },
];
function highlightNav(path) {
  document.body.classList.toggle('auth-page', path === '/login');
  const hit = (p) => path === p || path.startsWith(p + '/');
  const section = TAB_SECTIONS.find((s) => s.prefixes.some(hit))?.tab || (path === '/' ? 'home' : '');
  document.querySelectorAll('.tabbar a').forEach((a) => {
    a.classList.toggle('on', a.dataset.tab === section);
    const sec = TAB_SECTIONS.find((s) => s.tab === a.dataset.tab);
    if (!sec) return;
    // sembunyikan tab yang tak satu pun menunya boleh diakses; arahkan ke menu yang boleh
    const allowed = sec.menus.find(([key]) => can(key));
    a.classList.toggle('hidden', !allowed);
    if (allowed) a.setAttribute('href', allowed[1]);
  });
  // Tombol + Catat di tengah tab bar (gaya Lucu): hanya untuk akun yang boleh mencatat
  const catat = document.querySelector('[data-tab-catat]');
  if (catat) catat.hidden = path === '/login' || !(can('finance') || can('inventory'));
}
document.querySelector('[data-tab-catat]')?.addEventListener('click', () => openCatatSheet({ withStock: can('inventory') }));

const router = createRouter({
  outlet: document.getElementById('app'),
  onNavigate: highlightNav,
  guard: (path) => {
    if (needsLogin()) return path === '/login' ? null : '/login';
    if (path === '/login') return '/';
    return canPath(path) ? null : '/'; // menu tanpa akses → kembali ke Home
  },
});
MODULES.forEach((m) => router.register(m));

// Tab bar: emoji + ikon garis (gaya Vivid memakai ikon garis)
document.querySelectorAll('.tabbar a > span').forEach((s) => (s.innerHTML = glyph(s.textContent.trim())));

// Tombol 👁 (sembunyikan nominal) → gambar ulang halaman yang sedang dibuka
window.addEventListener('rumahku:rerender', () => router.rerender());

// Siapkan database (Supabase) lalu tampilkan halaman pertama
await initData({ onRemoteChange: () => router.refreshInBackground(isUserBusy) });
router.start();

// Memori HP penuh → jangan diam saja: beri tahu & arahkan ke Backup
let fullWarnedAt = 0;
window.addEventListener('rumahku:storage-full', async () => {
  if (Date.now() - fullWarnedAt < 60000) return;
  fullWarnedAt = Date.now();
  const ok = await confirmDialog('⚠️ Memori Rumahku di HP ini penuh — perubahan terakhir mungkin tidak tersimpan di HP. Unduh Backup sekarang, lalu hapus data lama yang tidak dipakai.', { okText: 'Buka Settings' });
  if (ok) location.hash = '#/settings';
});
try {
  const { ratio } = storageUsage();
  const day = new Date().toDateString();
  if (ratio > 0.8 && localStorage.getItem('rumahku-storage-warned') !== day) {
    localStorage.setItem('rumahku-storage-warned', day);
    toast(`⚠️ Memori HP untuk Rumahku sudah ${Math.round(ratio * 100)}% — unduh Backup di Settings`, 'warn');
  }
} catch { /* abaikan */ }

// Mode offline + update otomatis ke versi terbaru
enableAutoUpdate();

// Pengingat (tagihan, kegiatan, kedaluwarsa, stok) — bila diaktifkan di Settings
startNotifications();
