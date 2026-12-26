/**
 * Notification Service — pengingat di HP:
 *  - 📅 tagihan jatuh tempo hari ini / besok / terlambat
 *  - ⏰ kegiatan yang mulai ±15 menit lagi
 *  - 🥫 barang segera kedaluwarsa (≤ 3 hari)
 *  - 🛒 stok menipis
 *
 * Dua jalur:
 *  1. Di HP: dicek saat aplikasi dibuka, saat kembali ke aplikasi, dan tiap menit
 *     selama aplikasi terbuka.
 *  2. Web Push (SQL 023 + Edge Function supabase/functions/rumahku-push): server
 *     mengecek tiap 5 menit & mengirim walau aplikasi ditutup. Kunci & judulnya sama
 *     dengan jalur 1, jadi notifikasi yang sama saling menimpa (tidak dobel).
 * Pengaturan disimpan per HP; jenis yang dimatikan ikut dikirim ke server.
 */
import { today, rupiah } from './format.service.js';
import { can } from './access.service.js';
import * as inv from './inventory.service.js';
import * as act from './activity.service.js';
import * as bill from './bill.service.js';
import * as use from './inuse.service.js';
import * as fin from './finance.service.js';
import * as db from './database.service.js';

const SETTINGS_KEY = 'rumahku-notify';
const SENT_KEY = 'rumahku-notified';
export const TYPES = [
  { key: 'bills', label: 'Tagihan jatuh tempo', icon: '📅', menu: 'finance' },
  { key: 'deposit', label: 'Deposito jatuh tempo (input bunga)', icon: '📜', menu: 'finance' },
  { key: 'activity', label: 'Kegiatan akan mulai (15 menit sebelumnya)', icon: '⏰', menu: 'kegiatan' },
  { key: 'expiry', label: 'Barang segera kedaluwarsa (stok & yang sudah dibuka)', icon: '🥫', menu: 'inventory' },
  { key: 'stock', label: 'Stok menipis (sekali sehari)', icon: '🛒', menu: 'inventory' },
];

export const isSupported = () => 'Notification' in window;
export const permission = () => (isSupported() ? Notification.permission : 'unsupported');

export function getSettings() {
  try {
    return { enabled: false, types: { bills: true, activity: true, expiry: true, stock: true }, ...JSON.parse(localStorage.getItem(SETTINGS_KEY)) };
  } catch {
    return { enabled: false, types: { bills: true, activity: true, expiry: true, stock: true } };
  }
}
export const saveSettings = (s) => localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));

/** Nyalakan: minta izin ke browser. Mengembalikan true bila diizinkan. */
export async function enable() {
  if (!isSupported()) throw new Error('Browser ini belum mendukung notifikasi');
  const result = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (result !== 'granted') throw new Error('Izin notifikasi ditolak. Buka pengaturan situs di browser untuk mengizinkan.');
  saveSettings({ ...getSettings(), enabled: true });
  check();
  if (pushSupported()) await syncPush({ force: true }).catch(() => {}); // gagal → tetap jalan di HP
  return true;
}

export function disable() {
  saveSettings({ ...getSettings(), enabled: false });
  if (pushSupported()) unsubscribePush().catch(() => {});
}

/** Ubah satu jenis pengingat (ikut dikirim ke server push). */
export function setType(key, on) {
  const cur = getSettings();
  saveSettings({ ...cur, types: { ...cur.types, [key]: on } });
  if (cur.enabled && pushSupported()) syncPush({ force: true }).catch(() => {});
}

/* ---------- Web Push (server) ---------- */

const PUSH_FN = 'rumahku-push';
const PUSH_KEY = 'rumahku-push';
let pushState = { ok: false, error: '', checked: false };
export const pushInfo = () => ({ ...pushState });

export const pushSupported = () => isSupported() && 'serviceWorker' in navigator && 'PushManager' in window && db.isConfigured();

const b64ToBytes = (b64) => {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const sameKey = (buf, b64) => {
  if (!buf) return false;
  const a = new Uint8Array(buf);
  const b = b64ToBytes(b64);
  return a.length === b.length && a.every((x, i) => x === b[i]);
};

async function swReady() {
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, rej) => setTimeout(() => rej(new Error('Service worker belum siap — buka ulang aplikasi')), 8000))]);
  if (!reg?.pushManager) throw new Error('HP ini belum mendukung Web Push');
  return reg;
}

/** Pesan error yang mudah dipahami. */
function pushError(err) {
  const m = String(err?.message || err || '');
  if (err?.template || err?.status >= 500) return 'Isi fungsi "rumahku-push" belum diganti — tempel seluruh isi supabase/functions/rumahku-push/index.ts lalu Deploy';
  if (err?.status === 404 || /not found|404/i.test(m)) return 'Fungsi server "rumahku-push" belum di-deploy';
  if (/push_subscribe|PGRST202|does not exist|schema cache/i.test(m)) return 'Database perlu SQL 023 (Web Push)';
  if (err?.status === 401 || /JWT|Invalid token/i.test(m)) return 'Matikan "Verify JWT" di fungsi rumahku-push';
  if (/Failed to fetch|NetworkError|Load failed|fetch/i.test(m)) {
    // Browser hanya bilang "Load failed" bila server menolak / tidak ada: biasanya fungsi belum di-deploy atau Verify JWT masih nyala
    return navigator.onLine === false ? 'Tidak ada internet' : 'Fungsi server "rumahku-push" tidak bisa dihubungi — pastikan sudah di-deploy & "Verify JWT" dimatikan';
  }
  if (/permission denied|NotAllowed/i.test(m)) return 'Browser menolak pendaftaran push — cek izin notifikasi situs ini';
  if (/push service|AbortError|not available/i.test(m)) return 'Layanan push browser tidak tersedia — coba Chrome atau buka dari Home Screen';
  return m || 'Gagal mendaftar push';
}

/**
 * Daftarkan HP ini ke server push (dan perbarui jenis pengingat & zona waktu).
 * Dipanggil saat notifikasi dinyalakan, saat jenis diubah, dan saat aplikasi dibuka (maks. 2× sehari).
 */
export async function syncPush({ force = false } = {}) {
  if (!pushSupported()) return pushInfo();
  const last = JSON.parse(localStorage.getItem(PUSH_KEY) || 'null');
  if (!force && last?.at && Date.now() - last.at < 12 * 3600000) {
    pushState = { ok: true, error: '', checked: true };
    return pushInfo();
  }
  try {
    const reg = await swReady();
    const { publicKey } = await db.callFunction(PUSH_FN, { query: '?key' });
    if (!publicKey) throw Object.assign(new Error('template'), { template: true });
    let sub = await reg.pushManager.getSubscription();
    if (sub && !sameKey(sub.options?.applicationServerKey, publicKey)) {
      await sub.unsubscribe(); // kunci server berganti → daftar ulang
      sub = null;
    }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
    const j = sub.toJSON();
    const off = Object.fromEntries(Object.entries(getSettings().types).filter(([, v]) => v === false));
    await db.rpc('push_subscribe', {
      p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_types: off,
      p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta', p_user_agent: navigator.userAgent,
    });
    localStorage.setItem(PUSH_KEY, JSON.stringify({ endpoint: j.endpoint, at: Date.now() }));
    pushState = { ok: true, error: '', checked: true };
  } catch (err) {
    localStorage.removeItem(PUSH_KEY);
    pushState = { ok: false, error: pushError(err), checked: true };
  }
  return pushInfo();
}

export async function unsubscribePush() {
  localStorage.removeItem(PUSH_KEY);
  pushState = { ok: false, error: '', checked: true };
  const reg = await swReady();
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  await db.rpc('push_unsubscribe', { p_endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
}

/** Status di server: { registered, lastOk, failCount } atau null. */
export async function pushStatus() {
  const reg = await swReady();
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return null;
  const [row] = (await db.rpc('push_status', { p_endpoint: sub.endpoint })) || [];
  if (!row) return null;
  const st = {
    registered: row.registered, lastOk: row.last_ok, failCount: row.fail_count,
    // SQL 025: hasil pengecekan otomatis terakhir di server (undefined = SQL 025 belum dijalankan)
    serverLastRun: row.server_last_run, serverOk: row.server_ok, serverErrors: row.server_errors || [], hasRunInfo: 'server_last_run' in row,
  };
  serverHealth = { at: Date.now(), healthy: serverHealthy(st) };
  return st;
}

/** Server mengecek otomatis dalam 15 menit terakhir tanpa error & HP ini terdaftar. */
export const serverHealthy = (st) =>
  Boolean(st?.registered && st.serverOk && st.serverLastRun && Date.now() - new Date(st.serverLastRun).getTime() < 15 * 60000);

// Bila server push sehat, notifikasi dikirim server saja (iPhone tidak menggabungkan
// notifikasi sama dari aplikasi & server → muncul dobel). Dicek ulang tiap 10 menit.
let serverHealth = { at: 0, healthy: false };
function refreshServerHealth() {
  if (!pushSupported() || !localStorage.getItem(PUSH_KEY) || Date.now() - serverHealth.at < 10 * 60000) return;
  serverHealth.at = Date.now();
  pushStatus().catch(() => (serverHealth = { at: Date.now(), healthy: false }));
}

/** Notifikasi uji lewat server (bukti push jalan walau aplikasi ditutup). */
export async function sendPushTest() {
  const reg = await swReady();
  const sub = await reg.pushManager.getSubscription();
  if (!sub) throw new Error('HP ini belum terdaftar ke server push');
  const r = await db.callFunction(PUSH_FN, { body: { run: 'test', token: await db.accessToken(), endpoint: sub.endpoint } });
  if (!r.sent) throw new Error('Server belum bisa mengirim ke HP ini — coba matikan & nyalakan notifikasi');
  return r;
}

/** Tampilkan satu notifikasi (lewat service worker supaya bisa diketuk membuka halaman). */
export async function show(title, body, { tag, url = '#/' } = {}) {
  const opts = { body, tag, icon: 'style/assets/icon-192.png', badge: 'style/assets/icon-192.png', data: { url } };
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg) return await reg.showNotification(title, opts);
  } catch { /* lanjut cara biasa */ }
  new Notification(title, opts);
}

/* ---------- Sekali kirim per hari / per kejadian ---------- */

function sentLog() {
  try {
    return JSON.parse(localStorage.getItem(SENT_KEY)) || {};
  } catch {
    return {};
  }
}
function once(key) {
  const log = sentLog();
  if (log[key]) return false;
  log[key] = today();
  // buang catatan lebih dari 7 hari
  const week = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  Object.keys(log).forEach((k) => log[k] < week && delete log[k]);
  localStorage.setItem(SENT_KEY, JSON.stringify(log));
  return true;
}

const minutesOf = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Daftar pengingat yang perlu dikirim sekarang (tanpa mengirim). */
export function pending(now = new Date()) {
  const s = getSettings();
  const date = today();
  const out = [];
  const on = (type) => s.types[type] !== false && can(TYPES.find((t) => t.key === type).menu);

  if (on('bills')) {
    bill.dueSoon(1).forEach((x) => {
      const [y, m, d] = x.due.split('-').map(Number);
      const diff = Math.round((new Date(y, m - 1, d) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
      const when = diff < 0 ? `terlambat ${-diff} hari` : diff === 0 ? 'jatuh tempo hari ini' : 'jatuh tempo besok';
      out.push({ key: `bill:${x.bill.id}:${x.month}:${date}`, title: `${x.bill.icon || '📅'} ${x.bill.name} ${when}`, body: `${rupiah(x.amount)} · ketuk untuk bayar`, url: '#/finance/tagihan' });
    });
  }

  if (on('deposit')) {
    fin.depositsDue(1).forEach((x) => {
      const when = x.days < 0 ? `lewat ${-x.days} hari` : x.days === 0 ? 'hari ini' : 'besok';
      out.push({ key: `depo:${x.account.id}:${x.maturityDate}:${date}`, title: `📜 ${/deposito/i.test(x.account.name) ? '' : 'Deposito '}${x.account.name} jatuh tempo ${when}`, body: 'Jangan lupa input bunganya · ketuk untuk input', url: `#/finance/bunga?id=${x.account.id}&kind=deposito&basis=balance` });
    });
  }

  if (on('activity')) {
    const nowMin = now.getHours() * 60 + now.getMinutes();
    act.tasksForDate(date)
      .filter((t) => !t.done && t.time && /^\d{2}:\d{2}$/.test(t.time))
      .forEach((t) => {
        const diff = minutesOf(t.time) - nowMin;
        if (diff >= 0 && diff <= 15) {
          out.push({ key: `act:${t.id}:${date}`, title: `${t.icon || '⏰'} ${t.title}`, body: diff ? `Mulai ${diff} menit lagi (${t.time})` : `Mulai sekarang (${t.time})`, url: '#/kegiatan' });
        }
      });
  }

  if (on('expiry')) {
    const soon = inv.expiringItems(3);
    if (soon.length) {
      out.push({ key: `expiry:${date}`, title: `🥫 ${soon.length} barang segera kedaluwarsa`, body: soon.slice(0, 4).map((i) => i.name).join(', ') + (soon.length > 4 ? ', …' : ''), url: '#/inventory/kedaluwarsa' });
    }
    // barang yang sudah dibuka (In Use): ≤ 1 hari lagi / sudah lewat
    const opened = use.expiringSoon(1);
    if (opened.length) {
      out.push({ key: `inuse:${date}`, title: `🫙 ${opened.length} barang yang dibuka harus segera dihabiskan`, body: opened.slice(0, 4).map((r) => r.name).join(', ') + (opened.length > 4 ? ', …' : ''), url: '#/inventory/kedaluwarsa' });
    }
  }

  if (on('stock')) {
    const low = inv.shoppingList();
    if (low.length) {
      out.push({ key: `stock:${date}`, title: `🛒 ${low.length} barang stoknya menipis`, body: low.slice(0, 4).map((i) => i.group || i.name).join(', ') + (low.length > 4 ? ', …' : ''), url: '#/inventory/belanja' });
    }
  }
  return out;
}

/** Kirim pengingat yang belum pernah dikirim. */
export function check() {
  if (!getSettings().enabled || permission() !== 'granted') return [];
  refreshServerHealth();
  if (serverHealth.healthy && localStorage.getItem(PUSH_KEY)) return []; // server yang mengirim
  const sent = pending().filter((n) => once(n.key));
  sent.forEach((n) => show(n.title, n.body, { tag: n.key, url: n.url }).catch(() => {}));
  return sent;
}

let timer = null;
/** Dipanggil sekali oleh app.js. */
export function startNotifications() {
  if (!isSupported()) return;
  check();
  if (getSettings().enabled && permission() === 'granted' && pushSupported()) {
    syncPush().catch(() => {});
    navigator.serviceWorker.addEventListener('message', (e) => e.data?.type === 'push-resubscribe' && syncPush({ force: true }).catch(() => {}));
  }
  clearInterval(timer);
  timer = setInterval(check, 60000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
}
