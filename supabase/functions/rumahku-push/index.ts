/**
 * Rumahku — Edge Function "rumahku-push" (Web Push)
 *
 * Mengirim pengingat ke HP walau aplikasi ditutup:
 *  📅 tagihan jatuh tempo (hari ini / besok / terlambat)   📜 deposito jatuh tempo
 *  ⏰ kegiatan mulai ±15 menit lagi                         🥫 barang segera kedaluwarsa
 *  🫙 barang dibuka yang harus dihabiskan                   🛒 stok menipis
 * Aturannya sama dengan service/notification.service.js (kunci & judul sama, jadi
 * notifikasi dari HP sendiri dan dari server saling menimpa, tidak dobel).
 * Pengingat harian (selain kegiatan) hanya dikirim jam 07.00–21.59 waktu HP.
 * Data pribadi Calendar (siklus, jurnal, diet, skincare) TIDAK dibaca.
 *
 * Dipanggil oleh:
 *  - jadwal pg_cron tiap 5 menit (header x-rumahku-secret dari Vault)  → kirim pengingat
 *  - aplikasi: GET ?key                                                → kunci publik VAPID
 *  - aplikasi: POST {"run":"test","token":<akses login>}               → notifikasi uji
 *
 * Deploy dengan "Verify JWT" MATI (lihat README → Web Push). Tidak ada kunci
 * yang perlu diisi: kunci VAPID dibuat otomatis & disimpan di tabel push_keys.
 */
import { createClient } from 'npm:@supabase/supabase-js@2.112.4';
import webpush from 'npm:web-push@3.6.7';

/* =================== Aturan pengingat (tanpa database) =================== */

type Row = Record<string, any>;
export type Data = { todos: Row[]; bills: Row[]; txIds: Set<string>; deposits: Row[]; interest: Row[]; items: Row[]; inUse: Row[] };
export type Now = { date: string; month: string; minutes: number; hour: number };
export type Reminder = { key: string; type: string; title: string; body: string; url: string };

const rupiahFmt = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const rupiah = (n: unknown) => rupiahFmt.format(Math.round(Number(n) || 0));
const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
};
const parts = (iso: string) => iso.split('-').map(Number);
/** Selisih hari b − a (tanggal "YYYY-MM-DD"). */
const diffDays = (a: string, b: string) => {
  const [y1, m1, d1] = parts(a);
  const [y2, m2, d2] = parts(b);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
};
const addDays = (iso: string, n: number) => {
  const [y, m, d] = parts(iso);
  return isoOf(y, m, d + n);
};
const addMonths = (month: string, n: number) => {
  const [y, m] = parts(month);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`;
};
const dayOfWeek = (iso: string) => {
  const [y, m, d] = parts(iso);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};
const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Tanggal, bulan & jam sekarang di zona waktu HP. */
export function nowIn(tz: string, at = new Date()): Now {
  let p: Record<string, string>;
  try {
    p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at).map((x) => [x.type, x.value]));
  } catch {
    return nowIn('Asia/Jakarta', at);
  }
  const hour = Number(p.hour) % 24;
  return { date: `${p.year}-${p.month}-${p.day}`, month: `${p.year}-${p.month}`, minutes: hour * 60 + Number(p.minute), hour };
}

/* --- sama dengan service/activity.service.js --- */
function occursOn(t: Row, date: string) {
  if ((t.skipDates || []).includes(date)) return false;
  if (!t.repeat || t.repeat === 'none') return t.date === date;
  if (date < t.date) return false;
  const dow = dayOfWeek(date);
  if (t.repeat === 'daily') return true;
  if (t.repeat === 'weekdays') return dow >= 1 && dow <= 5;
  if (t.repeat === 'weekly') return (t.days || []).map(Number).includes(dow);
  return false;
}

/* --- sama dengan inv.shoppingList() (service/inventory.service.js) ---
 * Kelompok stok (beda merek, sama kebutuhan): minimum dibandingkan TOTAL stok
 * kelompok dan muncul satu baris dengan nama kelompoknya. */
export function shoppingLow(items: Row[]) {
  const key = (g: unknown) => String(g || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const sorted = [...items].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const groups = new Map<string, Row[]>();
  sorted.forEach((i) => key(i.stockGroup) && groups.set(key(i.stockGroup), [...(groups.get(key(i.stockGroup)) || []), i]));
  const out: Row[] = [];
  const done = new Set<string>();
  sorted.forEach((i) => {
    const members = key(i.stockGroup) ? groups.get(key(i.stockGroup))! : [];
    if (members.length > 1) {
      const k = key(i.stockGroup);
      if (done.has(k)) return;
      done.add(k);
      const qty = members.reduce((t, m) => t + (Number(m.qty) || 0), 0);
      const min = Math.max(0, ...members.map((m) => Number(m.minStock) || 0));
      if (min > 0 && qty < min) out.push({ name: String(i.stockGroup).trim().replace(/\s+/g, ' ').slice(0, 60), sortKey: String(i.stockGroup).trim().replace(/\s+/g, ' ').slice(0, 60) });
      return;
    }
    if (Number(i.minStock) > 0 && Number(i.qty) < Number(i.minStock)) out.push({ name: i.name, sortKey: i.name });
  });
  return out.sort((a, b) => String(a.sortKey).localeCompare(String(b.sortKey)));
}

/* --- sama dengan service/bill.service.js --- */
const monthsBetween = (a: string, b: string) => {
  const [y1, m1] = parts(a);
  const [y2, m2] = parts(b);
  return (y2 - y1) * 12 + (m2 - m1);
};
const isDueIn = (b: Row, month: string) => {
  const diff = monthsBetween(b.startMonth, month);
  return diff >= 0 && diff % (b.intervalMonths || 1) === 0;
};
const dueDate = (b: Row, month: string) => {
  const [y, m] = parts(month);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return isoOf(y, m, Math.min(b.dueDay, last));
};
const isPaid = (b: Row, month: string, txIds: Set<string>) => {
  const p = (b.paid || {})[month];
  if (!p) return false;
  return !p.tx || txIds.has(p.tx);
};

/** Semua id transaksi yang dirujuk catatan bayar tagihan (untuk dicek masih ada). */
export const paidTxIds = (bills: Row[]) => [...new Set(bills.flatMap((b) => Object.values(b.paid || {}).map((p: any) => p?.tx).filter(Boolean)))] as string[];

/** Pengingat yang jatuh pada saat `now` (urutan & kunci sama dengan aplikasi). */
export function reminders(d: Data, now: Now, on: (type: string) => boolean): Reminder[] {
  const out: Reminder[] = [];
  const date = now.date;
  const daily = now.hour >= 7 && now.hour < 22; // jangan bangunkan orang tengah malam

  if (daily && on('bills')) {
    const list: Row[] = [];
    for (let back = 3; back >= -1; back--) {
      const month = addMonths(now.month, -back);
      d.bills
        .filter((b) => !b.archived && isDueIn(b, month))
        .map((b) => ({ bill: b, month, due: dueDate(b, month) }))
        .filter((x) => !isPaid(x.bill, month, d.txIds) && diffDays(date, x.due) <= 1)
        .forEach((x) => list.push(x));
    }
    list.sort((a, b) => a.due.localeCompare(b.due)).forEach((x) => {
      const diff = diffDays(date, x.due);
      const when = diff < 0 ? `terlambat ${-diff} hari` : diff === 0 ? 'jatuh tempo hari ini' : 'jatuh tempo besok';
      out.push({
        key: `bill:${x.bill.id}:${x.month}:${date}`, type: 'bills',
        title: `${x.bill.icon || '📅'} ${x.bill.name} ${when}`,
        body: `${x.bill.loanAccountId ? 'Cicilan' : rupiah(x.bill.amount)} · ketuk untuk bayar`, url: '#/finance/tagihan',
      });
    });
  }

  if (daily && on('deposit')) {
    const limit = addDays(date, 1);
    d.deposits
      .filter((a) => a.type === 'asset' && !a.archived && a.maturityDate && a.maturityDate <= limit)
      .filter((a) => !d.interest.some((t) => t.accountId === a.id && t.date >= addDays(a.maturityDate, -3)))
      .sort((a, b) => a.maturityDate.localeCompare(b.maturityDate))
      .forEach((a) => {
        const days = diffDays(date, a.maturityDate);
        const when = days < 0 ? `lewat ${-days} hari` : days === 0 ? 'hari ini' : 'besok';
        out.push({
          key: `depo:${a.id}:${a.maturityDate}:${date}`, type: 'deposit',
          title: `📜 ${/deposito/i.test(a.name) ? '' : 'Deposito '}${a.name} jatuh tempo ${when}`,
          body: 'Jangan lupa input bunganya · ketuk untuk input', url: `#/finance/bunga?id=${a.id}&kind=deposito&basis=balance`,
        });
      });
  }

  if (on('activity')) {
    d.todos
      .filter((t) => occursOn(t, date) && !(t.doneDates || []).includes(date) && /^\d{2}:\d{2}$/.test(t.time || ''))
      .sort((a, b) => a.time.localeCompare(b.time) || String(a.title).localeCompare(String(b.title)))
      .forEach((t) => {
        const diff = minutesOf(t.time) - now.minutes;
        if (diff >= 0 && diff <= 15) {
          out.push({
            key: `act:${t.id}:${date}`, type: 'activity', title: `${t.icon || '⏰'} ${t.title}`,
            body: diff ? `Mulai ${diff} menit lagi (${t.time})` : `Mulai sekarang (${t.time})`, url: '#/kegiatan',
          });
        }
      });
  }

  const names = (rows: Row[]) => rows.slice(0, 4).map((i) => i.name).join(', ') + (rows.length > 4 ? ', …' : '');
  if (daily && on('expiry')) {
    const soon = d.items
      .filter((i) => i.expiry && Number(i.qty) > 0 && diffDays(date, i.expiry) <= 3)
      .sort((a, b) => a.expiry.localeCompare(b.expiry) || String(a.name).localeCompare(String(b.name)));
    if (soon.length) out.push({ key: `expiry:${date}`, type: 'expiry', title: `🥫 ${soon.length} barang segera kedaluwarsa`, body: names(soon), url: '#/inventory/kedaluwarsa' });
    const opened = d.inUse
      .filter((r) => !r.finishedOn && r.expiry && diffDays(date, r.expiry) <= 1)
      .sort((a, b) => a.expiry.localeCompare(b.expiry) || String(a.name).localeCompare(String(b.name)));
    if (opened.length) out.push({ key: `inuse:${date}`, type: 'expiry', title: `🫙 ${opened.length} barang yang dibuka harus segera dihabiskan`, body: names(opened), url: '#/inventory/kedaluwarsa' });
  }

  if (daily && on('stock')) {
    const low = shoppingLow(d.items);
    if (low.length) out.push({ key: `stock:${date}`, type: 'stock', title: `🛒 ${low.length} barang stoknya menipis`, body: names(low), url: '#/inventory/belanja' });
  }
  return out;
}

/** Menu yang dibutuhkan tiap jenis pengingat (sama dengan TYPES di aplikasi). */
export const TYPE_MENU: Record<string, string> = { bills: 'finance', deposit: 'finance', activity: 'kegiatan', expiry: 'inventory', stock: 'inventory' };

/* =================== Server =================== */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const camel = (s: string) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const toJs = (rows: Row[] | null) => (rows || []).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [camel(k), v])));

function db() {
  const url = Deno.env.get('SUPABASE_URL');
  // Otomatis tersedia di Edge Function. Project yang mematikan kunci lama: isi secret RUMAHKU_SECRET_KEY (sb_secret_…).
  const key = Deno.env.get('RUMAHKU_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY tidak tersedia');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
type Db = ReturnType<typeof db>;

async function must<T>(p: PromiseLike<{ data: T; error: any }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message || String(error));
  return data;
}

/** Kunci VAPID: ambil dari push_keys, atau buat sekali bila belum ada. */
async function vapid(c: Db) {
  let row = (await must(c.from('push_keys').select('public_key, private_key').eq('id', 1).maybeSingle())) as Row | null;
  if (!row) {
    const k = webpush.generateVAPIDKeys();
    await c.from('push_keys').upsert({ id: 1, public_key: k.publicKey, private_key: k.privateKey }, { onConflict: 'id', ignoreDuplicates: true });
    row = (await must(c.from('push_keys').select('public_key, private_key').eq('id', 1).single())) as Row;
  }
  const subject = Deno.env.get('SUPABASE_URL') || '';
  webpush.setVapidDetails(subject.startsWith('https://') ? subject : 'mailto:push@rumahku.invalid', row.public_key, row.private_key);
  return row.public_key as string;
}

async function sha(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Kirim satu notifikasi. Alamat yang sudah tidak berlaku (404/410) dihapus. */
async function send(c: Db, sub: Row, payload: Row) {
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 6 * 3600, urgency: 'high' });
    await c.from('push_subscriptions').update({ last_ok: new Date().toISOString(), fail_count: 0 }).eq('endpoint', sub.endpoint);
    return true;
  } catch (err: any) {
    const code = err?.statusCode;
    if (code === 404 || code === 410) await c.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    else await c.from('push_subscriptions').update({ fail_count: (sub.fail_count || 0) + 1 }).eq('endpoint', sub.endpoint);
    console.error('push gagal', code || '', err?.body || err?.message || err);
    return false;
  }
}

/**
 * Baca data pengingat. Satu tabel gagal (mis. izin belum diberi, SQL 025) tidak
 * menggagalkan yang lain; pesannya dicatat di `errors`. Data yang tidak lengkap
 * tidak dipakai supaya tidak ada pengingat palsu (mis. tagihan tanpa transaksi
 * akan terlihat belum dibayar).
 */
async function loadData(c: Db, errors: string[]): Promise<Data> {
  const safe = async (name: string, p: PromiseLike<{ data: unknown; error: any }>) => {
    const { data, error } = await p;
    if (error) {
      errors.push(`${name}: ${error.message || error}`);
      return null;
    }
    return (data as Row[]) || [];
  };
  const [todos, bills, deposits, items, inUse] = await Promise.all([
    safe('act_todos', c.from('act_todos').select('*')),
    safe('fin_bills', c.from('fin_bills').select('*')),
    safe('fin_accounts', c.from('fin_accounts').select('*').not('maturity_date', 'is', null)),
    safe('inv_items', c.from('inv_items').select('*')), // * : kolom baru (mis. stock_group) boleh belum ada
    safe('inv_in_use', c.from('inv_in_use').select('*').is('finished_on', null)),
  ]);
  let B = toJs(bills || []);
  let D = toJs(deposits || []);
  const ids = paidTxIds(B);
  const [found, interest] = await Promise.all([
    ids.length ? safe('fin_transactions', c.from('fin_transactions').select('id').in('id', ids)) : Promise.resolve([] as Row[]),
    D.length ? safe('fin_transactions', c.from('fin_transactions').select('account_id, date').eq('source', 'bunga').in('account_id', D.map((a) => a.id))) : Promise.resolve([] as Row[]),
  ]);
  if (found === null) B = []; // status bayar tidak bisa dicek → jangan ingatkan tagihan
  if (interest === null) D = [];
  return { todos: toJs(todos || []), bills: B, deposits: D, items: toJs(items || []), inUse: toJs(inUse || []), txIds: new Set((found || []).map((t) => t.id)), interest: toJs(interest || []) };
}

/**
 * Akses menu tiap akun (tabel app_users dari SQL 008).
 * Tabel belum ada → semua boleh. Gagal dibaca karena hal lain (mis. izin) → tidak
 * ada yang boleh, supaya pengingat menu terbatas tidak bocor.
 */
async function accessMap(c: Db, errors: string[]) {
  const { data, error } = await c.from('app_users').select('user_id, role, menus');
  if (error && (error.code === '42P01' || /does not exist|schema cache/i.test(error.message || ''))) return null;
  if (error) {
    errors.push(`app_users: ${error.message || error}`);
    return new Map<string, Row>();
  }
  return new Map((data as Row[]).map((u) => [u.user_id, u]));
}

async function runReminders(c: Db) {
  await vapid(c);
  const subs = (await must(c.from('push_subscriptions').select('*'))) as Row[];
  const errors: string[] = [];
  if (!subs.length) return { subscriptions: 0, sent: 0, errors };
  const [data, access] = await Promise.all([loadData(c, errors), accessMap(c, errors)]);
  let sent = 0;
  for (const sub of subs) {
    const u = access?.get(sub.user_id);
    const can = (menu: string) => !access || (u && (u.role === 'admin' || (u.menus || []).includes(menu)));
    const types = sub.types || {};
    const list = reminders(data, nowIn(sub.tz || 'Asia/Jakarta'), (t) => types[t] !== false && Boolean(can(TYPE_MENU[t])));
    if (!list.length) continue;
    const prefix = await sha(sub.endpoint);
    const keys = list.map((r) => `${prefix}|${r.key}`);
    const done = new Set(((await must(c.from('push_sent').select('key').in('key', keys))) as Row[]).map((r) => r.key));
    for (const r of list) {
      const key = `${prefix}|${r.key}`;
      if (done.has(key)) continue;
      if (await send(c, sub, { title: r.title, body: r.body, tag: r.key, url: r.url })) {
        await c.from('push_sent').upsert({ key }, { onConflict: 'key', ignoreDuplicates: true });
        sent++;
      } else break; // alamat bermasalah → coba lagi di jadwal berikutnya
    }
  }
  return { subscriptions: subs.length, sent, errors };
}

/** Catat hasil pengecekan terakhir (dibaca Settings lewat push_status, SQL 025). */
async function recordRun(c: Db, result: Row) {
  await c.from('push_keys').update({ last_run: new Date().toISOString(), last_result: result }).eq('id', 1).then(() => {}, () => {});
}

export async function handle(req: Request) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const c = db();
  const url = new URL(req.url);

  // Aplikasi meminta kunci publik → sekalian pastikan jadwal tiap 5 menit terpasang
  if (url.searchParams.has('key')) {
    const publicKey = await vapid(c);
    const cron = await c.rpc('push_ensure_cron', { p_url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/rumahku-push` });
    return json({ publicKey, cron: cron.error ? cron.error.message : 'ok' });
  }

  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};

  // Notifikasi uji dari Settings: hanya ke HP milik akun yang login
  if (body.run === 'test') {
    const { data, error } = await c.auth.getUser(String(body.token || ''));
    if (error || !data?.user) return json({ error: 'Harus login' }, 401);
    await vapid(c);
    const subs = (await must(c.from('push_subscriptions').select('*').eq('user_id', data.user.id))) as Row[];
    const only = body.endpoint ? subs.filter((s) => s.endpoint === body.endpoint) : subs;
    let sent = 0;
    for (const s of only) if (await send(c, s, { title: '🏡 Rumahku', body: 'Notifikasi dari server berhasil! Pengingat tetap datang walau aplikasi ditutup.', tag: 'push-test', url: '#/settings' })) sent++;
    return json({ sent, total: only.length });
  }

  // Jadwal pg_cron
  const secret = req.headers.get('x-rumahku-secret') || '';
  const { data: expected } = await c.rpc('push_cron_secret');
  if (!secret || !expected || secret !== expected) return json({ error: 'forbidden' }, 403);
  try {
    const r = await runReminders(c);
    await recordRun(c, { ok: !r.errors.length, ...r });
    return json(r);
  } catch (err: any) {
    await recordRun(c, { ok: false, errors: [err?.message || String(err)] });
    throw err;
  }
}

if (!Deno.env.get('RUMAHKU_TEST')) {
  Deno.serve(async (req) => {
    try {
      return await handle(req);
    } catch (err: any) {
      console.error(err);
      return json({ error: err?.message || String(err) }, 500);
    }
  });
}
