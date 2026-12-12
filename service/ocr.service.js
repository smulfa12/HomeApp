/**
 * OCR Service
 * Membaca foto nota / struk belanja atau screenshot resi m-banking / e-wallet
 * dengan Tesseract.js lalu menebak total, tanggal, nama toko / penerima,
 * dan rekening yang dipakai membayar.
 */
import { loadScript } from './script-loader.service.js';
import { parseNumber, toISODate } from './format.service.js';

const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';

/** Perkecil foto supaya OCR lebih cepat di HP. */
export function resizeImage(file, maxSize = 1600) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.filter = 'grayscale(1) contrast(1.4)';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error('Gambar tidak dapat dibaca'));
    img.src = URL.createObjectURL(file);
  });
}

export async function recognize(imageDataUrl, onProgress = () => {}) {
  const Tesseract = await loadScript(TESSERACT_URL, 'Tesseract');
  const result = await Tesseract.recognize(imageDataUrl, 'ind+eng', {
    logger: (m) => m.status === 'recognizing text' && onProgress(Math.round(m.progress * 100)),
  });
  return result.data.text || '';
}

// Yang benar-benar dibayar (sudah dipotong diskon) — diutamakan
const PAID_KEYWORDS = /(di\s*bayar|total\s*bayar|total\s*pembayaran|total\s*transaksi|yang\s*harus\s*dibayar|harus\s*dibayar|jumlah\s*bayar|grand\s*total|net\s*total|total\s*akhir|total\s*setelah)/i;
const TOTAL_KEYWORDS = /(total\s*belanja|total\s*harga|tagihan|total|jumlah|nominal)/i;
const DISCOUNT_KEYWORDS = /(diskon|discount|disc\b|potongan|hemat|voucher|promo)/i;
const SKIP_KEYWORDS = /(sub\s*total|kembali|kembalian|change|tunai|cash|diskon|discount|disc\b|potongan|ppn|pajak|tax|hemat|voucher|item|qty|pembulatan|biaya|admin|fee|no\.?\s*(transaksi|referensi|ref)|terminal|saldo)/i;
const AMOUNT = /(\d{1,3}(?:[.,]\d{3})+|\d{4,})(?:[.,]\d{2}(?!\d))?/g;

function amountsIn(line) {
  return [...line.matchAll(AMOUNT)].map((m) => parseNumber(m[1])).filter((n) => n >= 100 && n < 1e9);
}
// angka di baris itu, atau di baris berikutnya bila OCR memisahkan label & angka
const amountAt = (lines, i) => {
  const nums = amountsIn(lines[i]).length ? amountsIn(lines[i]) : amountsIn(lines[i + 1] || '');
  return nums.length ? Math.max(...nums) : 0;
};
// cari dari bawah: baris yang cocok `rx` dan tidak cocok `skip`
function findLine(lines, rx, skip) {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (rx.test(lines[i]) && !(skip && skip.test(lines[i])) && amountAt(lines, i)) return i;
  }
  return -1;
}

/**
 * { total, gross, discount }
 *  total    = yang dibayar (setelah diskon)
 *  gross    = total sebelum diskon (bila terbaca)
 *  discount = diskon struk (bila terbaca)
 */
function guessTotal(lines) {
  const iDisc = findLine(lines, DISCOUNT_KEYWORDS, /(sub\s*total|kembali|tunai|cash)/i);
  const discount = iDisc >= 0 ? amountAt(lines, iDisc) : 0;
  const iTotal = findLine(lines, TOTAL_KEYWORDS, SKIP_KEYWORDS);
  const gross = iTotal >= 0 ? amountAt(lines, iTotal) : 0;

  // 1) Baris "Dibayar / Total Bayar / Grand Total" — sudah termasuk diskon
  const iPaid = findLine(lines, PAID_KEYWORDS, /(kembali|change|tunai|cash)/i);
  if (iPaid >= 0) {
    const total = amountAt(lines, iPaid);
    return { total, gross: gross > total ? gross : 0, discount: gross > total ? discount || gross - total : discount };
  }
  // 2) Baris "Total"; bila diskon dicetak SETELAH total → belum dipotong
  if (iTotal >= 0) {
    if (discount && iDisc > iTotal && discount < gross) return { total: gross - discount, gross, discount };
    return { total: gross, gross: 0, discount: 0 };
  }
  // 3) Fallback: angka terbesar yang bukan baris tunai / kembalian
  const all = lines.filter((l) => !/(tunai|cash|kembali|change|no\.?\s*(transaksi|referensi|ref)|terminal|id\b|saldo)/i.test(l)).flatMap(amountsIn);
  return { total: all.length ? Math.max(...all) : 0, gross: 0, discount: 0 };
}

const MONTHS = { jan: 1, januari: 1, january: 1, feb: 2, februari: 2, february: 2, mar: 3, maret: 3, march: 3, apr: 4, april: 4, mei: 5, may: 5, jun: 6, juni: 6, june: 6, jul: 7, juli: 7, july: 7, agu: 8, agt: 8, agus: 8, agustus: 8, aug: 8, august: 8, sep: 9, sept: 9, september: 9, okt: 10, oktober: 10, oct: 10, october: 10, nov: 11, november: 11, des: 12, desember: 12, dec: 12, december: 12 };
const MONTH_RX = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
const validDate = (d, mo, y) => {
  if (y < 100) y += 2000;
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100)) return null;
  return toISODate(new Date(y, mo - 1, d));
};
/** Tanggal dari "09/12/2026", "11 Des 2026", "11 Desember 2026", "Dec 11, 2026". Baris "Waktu/Tanggal" diutamakan. */
function guessDate(text) {
  const lines = text.split('\n');
  const ordered = [...lines.filter((l) => /(waktu|tanggal|tgl|date|time)/i.test(l)), ...lines];
  for (const l of ordered) {
    let m = l.match(new RegExp(`\\b(\\d{1,2})\\s*(${MONTH_RX})\\.?\\s*(\\d{4})\\b`, 'i'));
    if (m) {
      const r = validDate(Number(m[1]), MONTHS[m[2].toLowerCase()], Number(m[3]));
      if (r) return r;
    }
    m = l.match(new RegExp(`\\b(${MONTH_RX})\\.?\\s*(\\d{1,2}),?\\s*(\\d{4})\\b`, 'i'));
    if (m) {
      const r = validDate(Number(m[2]), MONTHS[m[1].toLowerCase()], Number(m[3]));
      if (r) return r;
    }
    m = l.match(/(?<!\d)(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})(?!\d)/);
    if (m) {
      const r = validDate(Number(m[1]), Number(m[2]), Number(m[3]));
      if (r) return r;
    }
  }
  return null;
}

const clean = (s) => s.replace(/^[^\p{L}\d]+/u, '').replace(/[^\p{L}\d\s&.'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40);
/** Resi digital (m-banking / e-wallet / QRIS), bukan struk kasir. */
const isEReceipt = (text) => /(bukti\s*transaksi|transaksi\s*berhasil|transfer\s*berhasil|pembayaran\s*berhasil|no\.?\s*referensi|no\.?\s*transaksi|nama\s*acquirer|merchant|sumber\s*dana|metode\s*pembayaran|transaction\s*(details?|id|time)|detail\s*transaksi|source\s*of\s*(account|fund)|purchase\s*with|\bidr\s*\d)/i.test(text)
  // struk kasir cetak (ada qty "1 X 15,000" atau "Kembali") bukan resi, walau dibayar pakai QRIS
  && !/(\d\s*x\s*[\d.,]{3,}|kembali(an)?\s*:|terima\s*kasih\s*atas\s*kunjungan)/i.test(text);

const HEADER = /(transaction\s*details?|detail\s*transaksi|rincian|receipt|bukti|amount|jumlah|nominal|total|berhasil|success|purchase\s*with|^by\b|\bidr\b|\brp\b)/i;

/** Toko / penerima. Resi digital: baris "Ke / Penerima / Merchant / Tujuan"; struk: baris teks pertama. */
function guessStore(lines) {
  const LABEL = /^(ke|kepada|penerima|nama\s*penerima|merchant|nama\s*merchant|tujuan|dibayar\s*ke|to)\b[\s:]*/i;
  for (let i = 0; i < lines.length; i++) {
    if (!LABEL.test(lines[i])) continue;
    const rest = clean(lines[i].replace(LABEL, ''));
    if (rest.length >= 3 && !/\d{6,}/.test(rest)) return rest;
    const next = clean(lines[i + 1] || '');
    if (next.length >= 3 && !/\d{6,}/.test(next)) return next;
  }
  // baris teks pertama yang bukan judul layar, logo bank, nominal, atau nama rekening
  const first = lines.find((l) => /\p{L}{4,}/u.test(l) && !/\d{4,}/.test(l) && !HEADER.test(l) && !brandsIn(l).length);
  return first ? clean(first) : '';
}

/** Nama bank / e-wallet pembayar, dari baris "Dari / Sumber dana / Metode pembayaran". */
const PAYERS = ['seabank', 'bca', 'mandiri', 'livin', 'bri', 'bni', 'btn', 'cimb', 'permata', 'danamon', 'jago', 'blu', 'jenius', 'ocbc', 'mega', 'bsi', 'gopay', 'ovo', 'dana', 'shopeepay', 'linkaja', 'flip', 'allo', 'neo'];
function guessPayer(lines) {
  const idx = lines.findIndex((l) => /^(dari|sumber\s*dana|rekening\s*sumber|metode\s*pembayaran|dibayar\s*dengan|bayar\s*pakai|from)\b/i.test(l));
  const pool = idx >= 0 ? lines.slice(idx, idx + 3) : [];
  for (const raw of pool) {
    // buang label-nya dulu supaya "Sumber Dana" tidak terbaca sebagai e-wallet DANA
    const l = raw.replace(/^(sumber\s*dana|rekening\s*sumber|metode\s*pembayaran|dibayar\s*dengan|bayar\s*pakai|dari|from)\b[\s:]*/i, '');
    const hit = PAYERS.find((p) => new RegExp(`\\b${p}\\b`, 'i').test(l));
    if (hit) return hit;
  }
  return '';
}

/**
 * Kata khas tiap bank / e-wallet (huruf kecil, tanpa spasi). Mis. "Main Pocket" = kantong utama Bank Jago,
 * "OCTO Pay" = CIMB Niaga.
 */
const BRANDS = {
  jago: ['bankjago', 'jago', 'mainpocket', 'kantongutama'],
  octo: ['octopay', 'octo', 'cimbniaga', 'cimb'],
  seabank: ['seabank'],
  mandiri: ['mandiri', 'livin'],
  bca: ['mybca', 'klikbca', 'bca'],
  blu: ['blubybca', 'blu'],
  bri: ['brimo', 'bri'],
  bni: ['wondr', 'bni'],
  jenius: ['jenius'],
  gopay: ['gopay'],
  ovo: ['ovo'],
  dana: ['dana'],
  shopeepay: ['shopeepay', 'spay'],
  linkaja: ['linkaja'],
};
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
// kata pendek (bca, bri, dana, …) harus berdiri sendiri; "Sumber Dana" bukan e-wallet DANA
const keyIn = (line, key) => key.length > 4
  ? norm(line).includes(key)
  : new RegExp(`(^|[^a-z])${key}([^a-z]|$)`, 'i').test(line.replace(/sumber\s*dana|dana\s*darurat/gi, ''));
const brandsIn = (line) => Object.keys(BRANDS).filter((b) => BRANDS[b].some((k) => keyIn(line, k)));
// baris tujuan pembayaran (acquirer/merchant/penerima) bukan sumber dana
const NOT_SOURCE = /(acquirer|merchant|penerima|kepada|tujuan|^ke\b|^to\b)/i;

/**
 * Pilih rekening pembayar dari daftar akun.
 * 1) nama akun persis muncul di resi ("OCTO Pay" ↔ akun "OctoPay"),
 * 2) bank dari label "Dari / Sumber dana",
 * 3) kata khas bank di resi ("Main Pocket" → akun yang namanya memuat "Jago").
 * "Sumber Dana" / "Dana Darurat" tidak dianggap e-wallet DANA.
 */
export function matchAccount(scan, accounts) {
  if (!scan?.text || !accounts?.length) return null;
  const lines = scan.text.split('\n').map((l) => l.trim()).filter(Boolean)
    .filter((l, i, all) => !NOT_SOURCE.test(l) && !NOT_SOURCE.test(all[i - 1] || ''));
  const body = norm(lines.join(' '));
  const exact = accounts.filter((a) => norm(a.name).length >= 3 && body.includes(norm(a.name)))
    .sort((a, b) => norm(b.name).length - norm(a.name).length)[0];
  if (exact) return exact;
  const payGroups = ['Bank', 'E-Wallet', 'Kartu Kredit', 'Paylater'];
  // utamakan Bank / E-Wallet / kartu; akun grup lain tetap boleh (mis. "Jago" dimasukkan ke Tabungan)
  const candidates = [...accounts.filter((a) => payGroups.includes(a.group)), ...accounts.filter((a) => !payGroups.includes(a.group))];
  const ofBrand = (b) => candidates.find((a) => BRANDS[b].some((k) => keyIn(a.name, k)));
  const fromLabel = scan.payer && Object.keys(BRANDS).find((b) => b === scan.payer || BRANDS[b].includes(scan.payer));
  if (fromLabel && ofBrand(fromLabel)) return ofBrand(fromLabel);
  for (const l of lines) for (const b of brandsIn(l)) if (ofBrand(b)) return ofBrand(b);
  return null;
}

/** Biaya admin / transfer yang tercetak (info saja). */
function guessFee(lines) {
  const i = lines.findIndex((l) => /(biaya\s*(admin|transfer|layanan|transaksi)|admin\s*fee)/i.test(l));
  if (i < 0) return 0;
  const n = amountsIn(lines[i]);
  return n.length ? Math.max(...n) : 0;
}

/** Ubah teks OCR menjadi {total, gross, discount, fee, date, store, payer, kind, text}. */
export function parseReceipt(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const kind = isEReceipt(text) ? 'resi' : 'struk';
  return { ...guessTotal(lines), fee: guessFee(lines), date: guessDate(text), store: guessStore(lines), payer: guessPayer(lines), kind, text };
}

export async function scanReceipt(file, onProgress) {
  const image = await resizeImage(file);
  const text = await recognize(image, onProgress);
  return { image, ...parseReceipt(text) };
}
