/**
 * OCR Service
 * Membaca foto nota / struk belanja dengan Tesseract.js lalu menebak
 * total belanja, tanggal, dan nama toko.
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
const PAID_KEYWORDS = /(di\s*bayar|total\s*bayar|yang\s*harus\s*dibayar|harus\s*dibayar|jumlah\s*bayar|grand\s*total|net\s*total|total\s*akhir|total\s*setelah)/i;
const TOTAL_KEYWORDS = /(total\s*belanja|total\s*harga|tagihan|total|jumlah)/i;
const DISCOUNT_KEYWORDS = /(diskon|discount|disc\b|potongan|hemat|voucher|promo)/i;
const SKIP_KEYWORDS = /(sub\s*total|kembali|kembalian|change|tunai|cash|diskon|discount|disc\b|potongan|ppn|pajak|tax|hemat|voucher|item|qty|pembulatan)/i;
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
  const all = lines.filter((l) => !/(tunai|cash|kembali|change)/i.test(l)).flatMap(amountsIn);
  return { total: all.length ? Math.max(...all) : 0, gross: 0, discount: 0 };
}

function guessDate(text) {
  const m = text.match(/(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})/);
  if (!m) return null;
  let [, d, mo, y] = m.map(Number);
  if (y < 100) y += 2000;
  if (mo > 12 || d > 31 || y < 2000 || y > 2100) return null;
  return toISODate(new Date(y, mo - 1, d));
}

function guessStore(lines) {
  const first = lines.find((l) => /[a-z]{3,}/i.test(l) && !/\d{4,}/.test(l));
  return first ? first.replace(/[^\w\s&.-]/g, '').trim().slice(0, 40) : '';
}

/** Ubah teks OCR menjadi {total, gross, discount, date, store, text}. */
export function parseReceipt(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  return { ...guessTotal(lines), date: guessDate(text), store: guessStore(lines), text };
}

export async function scanReceipt(file, onProgress) {
  const image = await resizeImage(file);
  const text = await recognize(image, onProgress);
  return { image, ...parseReceipt(text) };
}
