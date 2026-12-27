/**
 * Service Worker — supaya aplikasi bisa dibuka tanpa internet.
 * Naikkan VERSION setiap kali ada perubahan file agar cache diperbarui.
 */
const VERSION = 'rumahku-v85';
const CORE = [
  './',
  './index.html',
  './app.js',
  './manifest.webmanifest',
  './style/theme.css',
  './style/base.css',
  './style/layout.css',
  './style/components.css',
  './style/pages.css',
  './style/theme-vivid.css',
  './style/theme-lucu.css',
  './style/daylog.css',
  './style/icons.js',
  './style/assets/icon.svg',
  './style/assets/icon-192.png',
  './service/storage.service.js',
  './service/format.service.js',
  './service/inventory.service.js',
  './service/finance.service.js',
  './service/barcode.service.js',
  './service/ocr.service.js',
  './service/ui.service.js',
  './service/router.service.js',
  './service/script-loader.service.js',
  './service/demo.service.js',
  './service/database.service.js',
  './service/sync.service.js',
  './service/supabase.config.js',
  './service/version.service.js',
  './service/update.service.js',
  './program/login.js',
  './program/home.js',
  './program/activity/kegiatan.js',
  './program/calendar/kalender.js',
  './program/calendar/laporan-jurnal.js',
  './program/calendar/diet.js',
  './program/calendar/olahraga.js',
  './program/calendar/exercise-sheet.js',
  './program/calendar/care.js',
  './program/calendar/makan.js',
  './program/shared/daylog.js',
  './service/daylog.service.js',
  './service/agenda.service.js',
  './service/food.data.js',
  './service/prayer.service.js',
  './service/care.service.js',
  './service/diet.service.js',
  './service/health.service.js',
  './program/shared/todo-row.js',
  './service/activity.service.js',
  './service/recipe.service.js',
  './program/recipe/resep.js',
  './program/recipe/resep-form.js',
  './program/recipe/resep-detail.js',
  './program/recipe/belanja-mingguan.js',
  './program/settings.js',
  './program/configure.js',
  './service/access.service.js',
  './program/shared/item-card.js',
  './program/shared/section.js',
  './program/shared/lucu.js',
  './program/shared/transaction-form.js',
  './program/shared/transaction-report.js',
  './program/inventory/inventory-menu.js',
  './program/inventory/input-barang.js',
  './program/inventory/stock-keluar.js',
  './program/inventory/stock-opname.js',
  './program/inventory/daftar-belanja.js',
  './program/inventory/barang-lokasi.js',
  './program/inventory/barang-jenis.js',
  './program/inventory/lokasi-atur.js',
  './program/inventory/mode-belanja.js',
  './program/inventory/riwayat-belanja.js',
  './program/inventory/dipakai.js',
  './program/inventory/kedaluwarsa.js',
  './service/inuse.service.js',
  './service/shopping.service.js',
  './program/finance/finance-menu.js',
  './program/finance/input-income.js',
  './program/finance/input-expense.js',
  './program/finance/laporan-pengeluaran.js',
  './program/finance/laporan-pemasukan.js',
  './program/finance/neraca-labarugi.js',
  './program/finance/budget.js',
  './program/finance/akun.js',
  './program/finance/transfer.js',
  './program/finance/target-tabungan.js',
  './program/finance/kategori.js',
  './program/finance/tren.js',
  './program/finance/tagihan.js',
  './program/finance/mutasi.js',
  './program/finance/import-mutasi.js',
  './service/statement.service.js',
  './program/shared/account-picker.js',
  './program/shared/period-setting.js',
  './program/finance/bunga.js',
  './program/finance/kpr.js',
  './service/loan.service.js',
  './service/bill.service.js',
  './service/notification.service.js',
  './service/theme.service.js',
  './program/shared/chart.js',
  './service/trend.service.js',
];

// Library CDN (Supabase, pdf.js, scanner, OCR) & font: alamatnya memuat nomor versi, jadi
// isinya tidak pernah berubah → disimpan di cache terpisah yang TIDAK dihapus saat aplikasi
// update. Sekali pernah dipakai online, fitur seperti Import Statement PDF jalan offline.
const LIB_CACHE = 'rumahku-lib-v1';
const LIB_HOSTS = /^(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com)$/;

async function libFetch(req) {
  const cache = await caches.open(LIB_CACHE);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  // Minta dengan CORS supaya status respons terbaca: hanya respons sukses (200) yang disimpan,
  // halaman error CDN tidak ikut tersimpan. Semua host di atas mengirim header CORS.
  let res;
  try {
    res = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
  } catch {
    return fetch(req); // CORS ditolak / offline: teruskan permintaan aslinya apa adanya (tidak disimpan)
  }
  if (res.ok) await cache.put(req.url, res.clone());
  return res;
}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== LIB_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

// File aplikasi: cache-first dari cache VERSION ini — semua file versi ini dipasang sekaligus
// saat install (CORE), jadi app langsung terbuka walau sinyal lemah dan versinya tidak pernah
// campur aduk. Versi baru: sw.js berubah (VERSION naik) → cache baru dipasang → aplikasi
// memuat ulang sendiri (update.service.js). File di luar CORE: ambil dari jaringan lalu disimpan.
// Library CDN & font: cache-first.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === location.origin;

  if (sameOrigin) {
    const nav = req.mode === 'navigate';
    e.respondWith(
      (async () => {
        const cache = await caches.open(VERSION);
        const hit = (await cache.match(req, { ignoreSearch: nav })) || (nav && (await cache.match('./index.html')));
        if (hit) return hit;
        try {
          const res = await fetch(nav ? req : new Request(req, { cache: 'no-cache' }));
          // hanya simpan respons yang berhasil — halaman error tidak ikut tersimpan
          if (res.ok) await cache.put(req, res.clone());
          return res;
        } catch (err) {
          const shell = nav && (await cache.match('./index.html'));
          if (shell) return shell;
          throw err;
        }
      })()
    );
  } else if (LIB_HOSTS.test(url.host)) {
    e.respondWith(libFetch(req));
  }
});

// Notifikasi diketuk → buka / fokuskan aplikasi di halaman terkait
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '#/', self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const client = list.find((c) => c.url.startsWith(self.registration.scope));
      if (client) return client.focus().then((c) => c.navigate(url));
      return self.clients.openWindow(url);
    })
  );
});

// Web Push dari server (Edge Function rumahku-push): tampil walau aplikasi ditutup
self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { body: e.data ? e.data.text() : '' };
  }
  e.waitUntil(
    self.registration.showNotification(d.title || '🏡 Rumahku', {
      body: d.body || '',
      tag: d.tag || undefined, // kunci sama dengan pengingat dari aplikasi → saling menimpa, tidak dobel
      icon: 'style/assets/icon-192.png',
      badge: 'style/assets/icon-192.png',
      data: { url: d.url || '#/' },
    })
  );
});

// Alamat push diganti browser → beri tahu aplikasi supaya mendaftar ulang saat dibuka
self.addEventListener('pushsubscriptionchange', () => {
  self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => list.forEach((c) => c.postMessage({ type: 'push-resubscribe' })));
});
