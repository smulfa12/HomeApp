/**
 * Statement Service — membaca mutasi rekening (PDF e-statement, CSV,
 * screenshot m-banking lewat OCR, atau teks yang di-tempel) menjadi daftar
 * transaksi { date, desc, amount, dir: 'in'|'out', balance }.
 * Lalu menebak kategori, transfer antar rekening sendiri, dan transaksi yang
 * sudah pernah dicatat, sebelum disimpan sekaligus.
 */
import { loadScript } from './script-loader.service.js';
import { resizeImage, recognize } from './ocr.service.js';
import { today } from './format.service.js';
import * as fin from './finance.service.js';

const PDFJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

/* ---------- Angka & tanggal ---------- */

/**
 * "1.250.000,00" / "1,250,000.00" / "Rp 50.000" / "-50000" / "(75.000)" → angka (rupiah, dibulatkan).
 * null bila bukan nominal.
 */
export function parseMoney(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return null;
  const neg = /^-|^\(.*\)$|-$/.test(s.replace(/\s|rp\.?|idr/gi, ''));
  s = s.replace(/rp\.?|idr|[\s()+-]/gi, '');
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  let int = s;
  if (last >= 0) {
    const tail = s.slice(last + 1);
    // 1–2 digit di belakang pemisah terakhir = sen
    int = tail.length <= 2 ? s.slice(0, last) : s;
  }
  const n = Number(int.replace(/[.,]/g, ''));
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

const MONTHS = { jan: 1, januari: 1, january: 1, feb: 2, peb: 2, februari: 2, february: 2, mar: 3, maret: 3, march: 3, apr: 4, april: 4, mei: 5, may: 5, jun: 6, juni: 6, june: 6, jul: 7, juli: 7, july: 7, agu: 8, agt: 8, agus: 8, agustus: 8, aug: 8, august: 8, sep: 9, sept: 9, september: 9, okt: 10, oktober: 10, oct: 10, october: 10, nov: 11, nop: 11, november: 11, des: 12, desember: 12, dec: 12, december: 12 };
const MONTH_RX = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
const pad = (n) => String(n).padStart(2, '0');

const DATE_PATTERNS = [
  // 2026-12-13
  { rx: /(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/, get: (m) => [+m[3], +m[2], +m[1]] },
  // 13/12/2026 · 13-12-26 · 13.12.2026
  { rx: /(?<![\d/.-])(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?![\d/.-])/, get: (m) => [+m[1], +m[2], +m[3]] },
  // 13 Des 2026 · 13-Dec-2026 · 13 Desember
  { rx: new RegExp(`(?<!\\d)(\\d{1,2})[\\s-]*(${MONTH_RX})\\.?(?:[\\s-]*(\\d{4}|\\d{2}))?(?![a-z\\d])`, 'i'), get: (m) => [+m[1], MONTHS[m[2].toLowerCase()], m[3] ? +m[3] : null] },
  // Dec 13, 2026
  { rx: new RegExp(`(?<![a-z])(${MONTH_RX})\\.?\\s+(\\d{1,2}),?(?:\\s+(\\d{4}))?(?!\\d)`, 'i'), get: (m) => [+m[2], MONTHS[m[1].toLowerCase()], m[3] ? +m[3] : null] },
  // 13/12 (tanpa tahun, format BCA)
  { rx: /(?<![\d/.:,-])(\d{1,2})\/(\d{1,2})(?![\d/.,:])/, get: (m) => [+m[1], +m[2], null] },
];

/** Cari tanggal di teks → { iso, index, length } (tahun kosong diisi `year`). */
export function findDate(text, year = new Date().getFullYear()) {
  let best = null;
  for (const p of DATE_PATTERNS) {
    const m = text.match(p.rx);
    if (!m) continue;
    let [d, mo, y] = p.get(m);
    if (y == null) y = year;
    if (y < 100) y += 2000;
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100)) continue;
    if (!best || m.index < best.index) best = { iso: `${y}-${pad(mo)}-${pad(d)}`, index: m.index, length: m[0].length, noYear: p.get(m)[2] == null };
  }
  return best;
}

// nominal: ada pemisah ribuan / sen, atau diawali Rp
const MONEY_RX = /([+-]\s*)?(rp\.?\s*|idr\s*)?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+[.,]\d{2}(?!\d)|(?<=rp\.?\s*|idr\s*)\d{3,})(\s*(?:db|cr|dr|d|k|debit|debet|kredit|credit)\b)?/gi;

function moneyIn(text) {
  const out = [];
  for (const m of text.matchAll(MONEY_RX)) {
    const v = parseMoney((m[1] || '') + m[3]);
    if (v == null || Math.abs(v) < 1) continue;
    const mark = (m[4] || '').trim().toLowerCase();
    let dir = null;
    if (/^(db|dr|d|debit|debet)$/.test(mark)) dir = 'out';
    else if (/^(cr|k|kredit|credit)$/.test(mark)) dir = 'in';
    else if (m[1]) dir = m[1].includes('-') ? 'out' : 'in';
    // kuat = ada Rp / tanda +/- / penanda DB-CR (bukan nomor toko / referensi)
    out.push({ v: Math.abs(v), dir, strong: Boolean(m[1] || m[2] || mark), index: m.index, length: m[0].length });
  }
  return out;
}

/* ---------- Arah (masuk / keluar) dari kata kunci ---------- */

const IN_WORDS = /(\bcr\b|kredit|credit|masuk|diterima|terima\s*dana|incoming|received|refund|cashback|bunga|interest|setoran|setor\s*tunai|gaji|salary|payroll|dari\s|from\s|trsf.*\bcr\b|top\s*up\s*dari)/i;
const OUT_WORDS = /(\bdb\b|\bdr\b|debit|debet|keluar|bayar|pembayaran|payment|purchase|pembelian|belanja|qris|tarik\s*tunai|penarikan|transfer\s*ke|trf\s*ke|kirim|biaya|admin|pajak|tagihan|top\s*up|isi\s*saldo|virtual\s*account|\bva\b|autodebet|auto\s*debit|\bke\s)/i;

/* ---------- Teks → baris transaksi ---------- */

// baris status bar HP di screenshot (sinyal / baterai)
const STATUS_BAR = /(\b[345]G\b|\bLTE\b|\bull\b|€|%\s*$)/i;
const APP_UI = /(riwayat\s*transaksi|hari\s*terakhir|semua\s*transaksi|tampilkan\s|filter|unduh\s*mutasi|download)/i;
const SUMMARY = /(saldo|total|uang)\s*(keluar|masuk)\s*:|total\s*(pengeluaran|pemasukan)\s*:/i;
const NOISE = /^(saldo\s*awal|saldo\s*akhir|opening|closing|beginning|ending|total|mutasi\s*(debet|kredit|debit)|halaman|page|tanggal\s+keterangan|date\s+description|periode|period|no\.?\s*rek|account\s*(no|number)|nama|name|cabang|branch|mata\s*uang|currency|bersambung|continued)/i;

/**
 * Ubah teks mutasi (dari PDF / OCR / tempel) menjadi daftar transaksi.
 * Baris yang diawali tanggal membuka transaksi baru; baris berikutnya tanpa
 * tanggal menjadi keterangan lanjutan. Tanggal yang berdiri sendiri dianggap
 * judul hari (gaya screenshot m-banking / e-wallet).
 */
export function parseStatementText(text) {
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/[ \t ]+/g, ' ').trim())
    .filter(Boolean);
  const year = guessYear(text);
  const rows = [];
  let cur = null; // transaksi yang sedang dibangun
  let dayDate = null; // tanggal judul (screenshot)
  let pending = []; // teks sebelum nominal (nama merchant di screenshot)

  const close = () => {
    if (cur && cur.amount && cur.date) rows.push(cur);
    cur = null;
  };

  for (const line of lines) {
    if (SUMMARY.test(line)) continue; // "Saldo keluar: Rp …" ringkasan bulan
    if (APP_UI.test(line) && !moneyIn(line).some((m) => m.strong)) continue; // tombol / filter di screenshot
    const d = findDate(line, year);
    const hasTime = /(?<!\d)\d{1,2}[:.]\d{2}(?!\d)/.test(d ? line.slice(d.index + d.length) + line.slice(0, d.index) : line);
    let rest = line;
    if (d) rest = (line.slice(0, d.index) + ' ' + line.slice(d.index + d.length)).trim();
    rest = rest.replace(/(?<!\d)\d{1,2}[:.]\d{2}(?::\d{2})?(\s*(wib|wita|wit))?(?!\d)/gi, ' ').trim(); // jam
    const money = moneyIn(rest);
    const words = rest.replace(MONEY_RX, ' ').replace(/\s+/g, ' ').trim()
      .replace(/^(\S|\(?[a-z0-9]{1,2}\))\s+(?=\S{3})/i, ''); // "S Shopee", "8) Pembayaran", "(a) …" → sisa ikon

    if (NOISE.test(words) && (!d || /^(saldo\s*(awal|akhir)|opening|closing|beginning|ending)/i.test(words))) {
      if (/saldo\s*(awal|akhir)|opening|closing|beginning|ending/i.test(words) && money.length) {
        (rows.meta ||= {})[/awal|opening|beginning/i.test(words) ? 'opening' : 'closing'] = money[money.length - 1].v;
      }
      continue;
    }

    if (d && !money.length && words.replace(/[^a-z]/gi, '').length <= 12 && !/[a-z]{4,}/i.test(words.replace(new RegExp(MONTH_RX, 'gi'), ''))) {
      // tanggal + jam di bawah nominal (gaya SeaBank / ShopeePay): milik transaksi di atasnya
      if (hasTime && cur && cur.amount && !cur.own) {
        cur.date = d.iso;
        cur.own = true;
        close();
        pending = [];
        continue;
      }
      // tanggal berdiri sendiri → judul hari
      close();
      dayDate = d.iso;
      pending = [];
      continue;
    }

    if (d) {
      close();
      cur = { date: d.iso, own: true, desc: words, amount: 0, dir: null, balance: null };
      if (money.length) setMoney(cur, money);
      continue;
    }

    // di bawah judul hari (screenshot) hanya nominal "kuat" (Rp / +/-) yang membuka transaksi
    const usable = cur && !cur.amount ? money : money.filter((m) => m.strong);
    if (usable.length) {
      if (cur && !cur.amount) {
        if (words) cur.desc = `${cur.desc} ${words}`.trim();
        setMoney(cur, money);
        continue;
      }
      // baris nominal tanpa tanggal → transaksi baru di bawah judul hari,
      // atau menunggu tanggal yang tertulis di bawahnya
      const date = dayDate || cur?.date || null;
      close();
      cur = { date, desc: [...pending, words].filter(Boolean).join(' '), amount: 0, dir: null, balance: null };
      setMoney(cur, usable);
      pending = [];
      continue;
    }

    // teks saja (termasuk angka "lemah" seperti nomor SPBU)
    const textOnly = money.length ? rest : words;
    if (cur && (!cur.amount || !dayDate)) cur.desc = `${cur.desc} ${textOnly}`.trim();
    else {
      if (cur) close();
      if (/[a-z]{3,}/i.test(textOnly) && !STATUS_BAR.test(textOnly)) pending = [...pending.slice(-1), textOnly]; // abaikan sisa ikon OCR
    }
  }
  close();
  inferDirections(rows, rows.meta?.opening);
  rows.forEach(finishRow);
  return rows;
}

function setMoney(row, money) {
  row.amount = money[0].v;
  row.dir = money[0].dir || money.slice(1).find((m) => m.dir)?.dir || null;
  if (money.length >= 2) row.balance = money[money.length - 1].v;
}

/** Tahun dari periode / tanggal lengkap pertama; kosong → tahun ini. */
function guessYear(text) {
  const m = String(text).match(/(?:periode|period|statement|bulan|tanggal)[^\n]*?((?:19|20)\d{2})/i) || String(text).match(/(?<!\d)(20\d{2})(?!\d)/);
  return m ? Number(m[1]) : new Date().getFullYear();
}

/** Arah dari selisih saldo berjalan, lalu kata kunci. */
function inferDirections(rows, opening = null) {
  rows.forEach((r, i) => {
    if (r.dir) return;
    const prevBal = i ? rows[i - 1].balance : opening;
    if (r.balance != null && prevBal != null) {
      if (Math.abs(prevBal + r.amount - r.balance) < 1) r.dir = 'in';
      else if (Math.abs(prevBal - r.amount - r.balance) < 1) r.dir = 'out';
    }
    if (!r.dir) r.dir = IN_WORDS.test(r.desc) && !/transfer\s*ke|trf\s*ke|\bke\s/i.test(r.desc) ? 'in' : 'out';
  });
}

function finishRow(r) {
  delete r.own;
  r.desc = r.desc
    .replace(/\s+/g, ' ')
    .replace(/^[-–:|·•\s]+|[-–:|·•\s]+$/g, '')
    .slice(0, 140) || (r.dir === 'in' ? 'Uang masuk' : 'Uang keluar');
  // tanggal tanpa tahun yang jatuh di masa depan → tahun lalu
  if (r.date > today()) {
    const y = Number(r.date.slice(0, 4)) - 1;
    const back = `${y}${r.date.slice(4)}`;
    if (back <= today()) r.date = back;
  }
}

/* ---------- CSV ---------- */

function splitCsvLine(line, sep) {
  const out = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else q = !q;
    } else if (c === sep && !q) {
      out.push(cell.trim());
      cell = '';
    } else cell += c;
  }
  out.push(cell.trim());
  return out;
}

const COLS = {
  date: /^(tanggal|tgl|date|waktu|tanggal\s*transaksi|transaction\s*date|posting\s*date|tgl\.?\s*transaksi|trx\s*date)/i,
  desc: /(keterangan|deskripsi|description|uraian|remark|catatan|detail|narasi|transaksi$|transaction$|merchant)/i,
  debit: /^(debit|debet|keluar|uang\s*keluar|withdrawal|pengeluaran|mutasi\s*debet|db)$/i,
  credit: /^(kredit|credit|masuk|uang\s*masuk|deposit|pemasukan|mutasi\s*kredit|cr)$/i,
  amount: /^(jumlah|nominal|amount|mutasi|nilai|total)/i,
  dc: /^(db\/cr|cr\/db|d\/k|k\/d|dk|tipe|type|jenis|debit\/kredit|dc)$/i,
  balance: /(saldo|balance)/i,
};

/** CSV mutasi → baris transaksi. Header dikenali otomatis; kalau tidak, dibaca sebagai teks. */
export function parseCsv(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (!lines.length) return [];
  const sep = [';', ',', '\t', '|'].map((s) => [s, (lines.slice(0, 15).join('\n').match(new RegExp(`\\${s}`, 'g')) || []).length]).sort((a, b) => b[1] - a[1])[0][0];
  const table = lines.map((l) => splitCsvLine(l, sep));
  const hi = table.findIndex((r) => r.some((c) => COLS.date.test(c)) && r.some((c) => COLS.amount.test(c) || COLS.debit.test(c) || COLS.credit.test(c)));
  if (hi < 0) return parseStatementText(table.map((r) => r.join('  ')).join('\n'));
  const head = table[hi];
  const col = (k, not = []) => head.findIndex((c, i) => COLS[k].test(c) && !not.includes(i));
  const c = { date: col('date') };
  c.debit = col('debit');
  c.credit = col('credit');
  c.dc = col('dc');
  c.balance = col('balance');
  c.amount = col('amount', [c.debit, c.credit, c.balance]);
  c.desc = col('desc', [c.date, c.debit, c.credit, c.amount, c.dc, c.balance]);
  const year = guessYear(text);
  const rows = [];
  for (const r of table.slice(hi + 1)) {
    const d = findDate(r[c.date] || '', year);
    if (!d) continue;
    let amount = 0;
    let dir = null;
    const deb = c.debit >= 0 ? parseMoney(r[c.debit]) : null;
    const cre = c.credit >= 0 ? parseMoney(r[c.credit]) : null;
    if (deb) {
      amount = Math.abs(deb);
      dir = 'out';
    } else if (cre) {
      amount = Math.abs(cre);
      dir = 'in';
    } else if (c.amount >= 0) {
      const m = moneyIn(r[c.amount] || '')[0];
      const v = parseMoney((r[c.amount] || '').replace(/\s*(db|cr|d|k|dr)$/i, ''));
      if (v == null) continue;
      amount = Math.abs(v);
      dir = m?.dir || (v < 0 ? 'out' : null);
      const dc = c.dc >= 0 ? String(r[c.dc] || '') : '';
      if (/^(d|db|dr|debit|debet)/i.test(dc)) dir = 'out';
      else if (/^(k|cr|kredit|credit)/i.test(dc)) dir = 'in';
    }
    if (!amount) continue;
    const desc = c.desc >= 0 ? r[c.desc] : r.filter((_, i) => ![c.date, c.debit, c.credit, c.amount, c.balance, c.dc].includes(i)).join(' ');
    rows.push({ date: d.iso, desc: String(desc || ''), amount, dir, balance: c.balance >= 0 ? parseMoney(r[c.balance]) : null });
  }
  inferDirections(rows);
  rows.forEach(finishRow);
  return rows;
}

/* ---------- Baca file ---------- */

/**
 * Worker pdf.js sebagai blob URL dari fetch() biasa — lewat service worker, jadi ikut
 * tersimpan & bisa dipakai offline (worker lintas domain tidak selalu lewat cache).
 */
let workerUrl = null;
async function pdfWorkerUrl() {
  if (workerUrl) return workerUrl;
  try {
    const res = await fetch(PDFJS_WORKER);
    if (!res.ok) throw new Error(String(res.status));
    workerUrl = URL.createObjectURL(new Blob([await res.text()], { type: 'text/javascript' }));
  } catch {
    workerUrl = PDFJS_WORKER; // biar pdf.js sendiri yang mencoba
  }
  return workerUrl;
}

/** Teks dari PDF (per baris, urut posisi). `password` untuk e-statement yang dikunci. */
export async function pdfText(file, password = '') {
  const pdfjs = await loadScript(PDFJS_URL, 'pdfjsLib');
  pdfjs.GlobalWorkerOptions.workerSrc = await pdfWorkerUrl();
  const data = new Uint8Array(await file.arrayBuffer());
  let doc;
  try {
    doc = await pdfjs.getDocument({ data, password }).promise;
  } catch (err) {
    if (err?.name === 'PasswordException') {
      const e = new Error(password ? 'Password PDF salah' : 'PDF ini dikunci password');
      e.needPassword = true;
      throw e;
    }
    throw new Error('PDF tidak bisa dibaca');
  }
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const { items } = await page.getTextContent();
    const rows = [];
    items.filter((it) => it.str.trim()).forEach((it) => {
      const y = it.transform[5];
      const x = it.transform[4];
      let row = rows.find((r) => Math.abs(r.y - y) <= 2.5);
      if (!row) rows.push((row = { y, items: [] }));
      row.items.push({ x, w: it.width, s: it.str });
    });
    rows.sort((a, b) => b.y - a.y);
    rows.forEach((r) => {
      r.items.sort((a, b) => a.x - b.x);
      let line = '';
      let end = null;
      r.items.forEach((it) => {
        line += end == null ? it.s : (it.x - end > 6 ? '   ' : it.x - end > 0.5 ? ' ' : '') + it.s;
        end = it.x + it.w;
      });
      out.push(line.trim());
    });
  }
  if (!out.join('').trim()) throw new Error('PDF ini berupa gambar (hasil scan). Coba screenshot lalu upload sebagai gambar.');
  return out.join('\n');
}

/** Teks dari satu / beberapa screenshot (OCR). */
export async function imagesText(files, onProgress = () => {}) {
  const parts = [];
  for (let i = 0; i < files.length; i++) {
    const img = await resizeImage(files[i], 3000);
    parts.push(await recognize(img, (p) => onProgress(Math.round(((i + p / 100) / files.length) * 100))));
  }
  return parts.join('\n');
}

/**
 * Baca file yang dipilih → { rows, text, kind, meta }.
 * PDF / CSV / TXT / gambar (bisa beberapa screenshot sekaligus).
 */
export async function readFiles(files, { password = '', onProgress } = {}) {
  const list = [...files];
  if (!list.length) throw new Error('Pilih file dulu');
  const images = list.filter((f) => f.type.startsWith('image/'));
  if (images.length) {
    const text = await imagesText(images, onProgress);
    return { kind: 'gambar', text, rows: parseStatementText(text) };
  }
  const f = list[0];
  const name = f.name.toLowerCase();
  if (f.type === 'application/pdf' || name.endsWith('.pdf')) {
    const text = await pdfText(f, password);
    const rows = parseStatementText(text);
    return { kind: 'PDF', text, rows, meta: rows.meta };
  }
  if (/\.(xlsx?|ods)$/.test(name)) throw new Error('File Excel belum didukung — simpan / ekspor sebagai CSV dulu');
  const text = await f.text();
  if (name.endsWith('.csv') || /[;,\t].*[;,\t]/.test(text.split('\n')[0] || '')) return { kind: 'CSV', text, rows: parseCsv(text) };
  return { kind: 'teks', text, rows: parseStatementText(text) };
}

/* ---------- Kategori, transfer, duplikat ---------- */

const KEYWORDS = {
  expense: [
    ['Biaya Admin', /(biaya\s*adm|\badm\b|admin|biaya\s*transfer|biaya\s*layanan|bi[-\s]?fast\s*fee|pajak|tax|materai|biaya\s*kartu|iuran\s*bulanan)/i],
    ['Belanja Dapur', /(indomaret|alfamart|alfamidi|superindo|hypermart|transmart|lotte\s*mart|giant|hero\s|ranch\s*market|grand\s*lucky|foodhall|farmers|pasar|sayur|buah|segari|astro|sayurbox|happyfresh|tukang)/i],
    ['Makan di Luar', /(gofood|go-food|grabfood|grab\s*food|shopeefood|resto|restoran|restaurant|cafe|caf[eé]|kopi|coffee|starbucks|mcd|mcdonald|kfc|warung|bakso|sate|pizza|janji\s*jiwa|kenangan|chatime|hokben|solaria|burger|bakery|roti|mixue|richeese)/i],
    ['Transportasi', /(gojek|go-?ride|go-?car|grab(?!\s*food)|maxim|blue\s*bird|taksi|taxi|\btol\b|e-?toll|parkir|parking|pertamina|shell|spbu|bensin|krl|\bmrt\b|\blrt\b|\bkai\b|commuter|transjakarta|flazz|tapcash|brizzi)/i],
    ['Listrik & Air', /(\bpln\b|listrik|token|pdam|palyja|aetra|air\s*minum)/i],
    ['Internet & Pulsa', /(telkomsel|indosat|\bxl\b|axis|smartfren|\btri\b|\bim3\b|pulsa|paket\s*data|indihome|biznet|first\s*media|myrepublic|iconnet|internet|by\.u)/i],
    ['Pendidikan', /(sekolah|\bspp\b|kursus|\bles\b|universitas|kampus|gramedia|buku|ruangguru|zenius)/i],
    ['Kesehatan', /(apotek|apotik|kimia\s*farma|\bk-?24\b|century|guardian|watsons|rumah\s*sakit|\brs\s|klinik|dokter|halodoc|alodokter|prodia|\blab\b|bpjs)/i],
    ['Cicilan & Hutang', /(cicilan|angsuran|\bkpr\b|paylater|kartu\s*kredit|credit\s*card|leasing|adira|\bfif\b|home\s*credit|akulaku|kredivo|spaylater|pinjaman)/i],
    ['Rumah Tangga', /(ikea|ace\s*hardware|informa|mr\.?\s*diy|laundry|elpiji|lpg|galon|\bipl\b|iuran|kebersihan|keamanan|\bart\b|pembantu)/i],
    ['Hiburan', /(netflix|spotify|youtube|disney|vidio|bioskop|\bcgv\b|\bxxi\b|cinema|steam|playstation|tiket\.com|traveloka|agoda|klook)/i],
    ['Sedekah', /(zakat|infaq|infak|sedekah|shodaqoh|donasi|kitabisa|masjid|baznas|wakaf|dompet\s*dhuafa)/i],
  ],
  income: [
    ['Gaji', /(gaji|salary|payroll|honor)/i],
    ['Bonus / THR', /(bonus|\bthr\b|insentif|incentive)/i],
    ['Investasi', /(bunga|interest|dividen|dividend|bibit|reksa\s*dana|deposito|kupon|sbn|\bori\b)/i],
  ],
};

const GENERIC = /\b(trsf|trf|transfer|e-?banking|pembayaran|payment|bayar|qris|debit|debet|kredit|credit|db|cr|ke|dari|from|to|bi-?fast|online|mobile|m-?banking|via|ref|no|id|pt|tbk|cv|sukses|berhasil)\b|\d+/gi;
const keyOf = (desc) => String(desc || '').toLowerCase().replace(GENERIC, ' ').replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length >= 3).slice(0, 2).join(' ');

/** Kategori dari riwayat (keterangan mirip) lalu kata kunci. */
export function guessCategory(desc, type, history = fin.listTransactions({ type })) {
  const key = keyOf(desc);
  if (key) {
    const prev = history.find((t) => t.note && keyOf(t.note) === key);
    if (prev) return prev.category;
  }
  const hit = KEYWORDS[type].find(([, rx]) => rx.test(desc));
  const names = fin.getCategories(type).map((c) => c.name);
  if (hit && names.includes(hit[0])) return hit[0];
  return 'Lainnya';
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Rekening sendiri yang namanya disebut di keterangan (calon transfer). */
export function transferTarget(desc, accounts, selfId) {
  const body = norm(desc);
  const named = accounts
    .filter((a) => a.id !== selfId && norm(a.name).length >= 3 && body.includes(norm(a.name)))
    .sort((a, b) => norm(b.name).length - norm(a.name).length)[0];
  if (named) return named;
  // tarik tunai / setor tunai → dompet Kas / Tunai
  if (/(tarik(an)?\s*(tunai|atm)|penarikan\s*tunai|setor(an)?\s*tunai|cash\s*withdrawal)/i.test(desc)) return accounts.find((a) => a.id !== selfId && a.group === 'Kas / Tunai') || null;
  return null;
}

/** Transaksi di rekening ini dengan nominal sama ±1 hari → sudah tercatat. */
export function findExisting(row, accountId, pool) {
  const near = (d) => Math.abs((new Date(d) - new Date(row.date)) / 864e5) <= 1;
  return pool.find((t) => !t._used && t.amount === row.amount && near(t.date) && (t.accountId === accountId || t.toAccountId === accountId)) || null;
}

/**
 * Siapkan baris untuk ditinjau: tipe, kategori, transfer, duplikat.
 * Tipe: 'expense' | 'income' | 'transfer' | 'skip'
 */
export function prepare(rows, accountId) {
  const accounts = fin.listAccounts('asset').concat(fin.listAccounts('liability'));
  const pool = fin.listTransactions().map((t) => ({ ...t }));
  const hist = { expense: fin.listTransactions({ type: 'expense' }), income: fin.listTransactions({ type: 'income' }) };
  return rows.map((r, i) => {
    const other = transferTarget(r.desc, accounts, accountId);
    const type = other ? 'transfer' : r.dir === 'in' ? 'income' : 'expense';
    const dup = findExisting(r, accountId, pool);
    if (dup) dup._used = true;
    return {
      i,
      ...r,
      type,
      otherId: other?.id || '',
      category: type === 'transfer' ? '' : guessCategory(r.desc, type, hist[type]),
      note: r.desc,
      dup: dup ? { id: dup.id, label: dup.note || dup.category || 'transaksi' } : null,
      pick: !dup,
    };
  });
}

/** Simpan baris yang dicentang. Kembalikan jumlah yang tersimpan. */
export function importRows(rows, accountId) {
  let n = 0;
  rows.filter((r) => r.pick && r.type !== 'skip').forEach((r) => {
    const note = String(r.note || '').trim().slice(0, 120);
    if (r.type === 'transfer') {
      if (!r.otherId) throw new Error(`Pilih rekening tujuan transfer: ${note}`);
      fin.addTransfer(r.dir === 'in' ? { fromId: r.otherId, toId: accountId, amount: r.amount, date: r.date, note } : { fromId: accountId, toId: r.otherId, amount: r.amount, date: r.date, note });
    } else {
      fin.addTransaction({ type: r.type, amount: r.amount, category: r.category, accountId, date: r.date, note, source: 'mutasi' });
    }
    n++;
  });
  return n;
}
