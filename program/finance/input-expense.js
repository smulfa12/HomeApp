/**
 * 2. Input Expense (Pengeluaran)
 * Dua cara: scan foto nota (OCR otomatis membaca total & tanggal) atau
 * input manual.
 */
import { pageHeader, esc, toast } from '../../service/ui.service.js';
import { rupiah, today } from '../../service/format.service.js';
import { scanReceipt } from '../../service/ocr.service.js';
import * as fin from '../../service/finance.service.js';
import { transactionFormHtml, bindTransactionForm } from '../shared/transaction-form.js';

export default {
  path: '/finance/expense',
  title: 'Expense',
  autoRefresh: false, // halaman form: jangan di-render ulang saat ada data baru
  render(el, params) {
    let mode = params.mode === 'manual' ? 'manual' : 'scan';
    let scanned = null;

    const draw = () => {
      el.innerHTML = `
        ${pageHeader({ title: 'Expense', subtitle: 'Catat pengeluaran keluarga', emoji: '🧾', tone: 'peach', back: '#/finance' })}
        <div class="segmented">
          <button class="${mode === 'scan' ? 'on' : ''}" data-mode="scan">📸 Scan Nota</button>
          <button class="${mode === 'manual' ? 'on' : ''}" data-mode="manual">✍️ Manual</button>
        </div>
        <div data-body></div>`;
      el.querySelectorAll('[data-mode]').forEach((b) =>
        b.addEventListener('click', () => {
          mode = b.dataset.mode;
          scanned = null;
          draw();
        })
      );
      const body = el.querySelector('[data-body]');
      if (mode === 'manual' || scanned) renderForm(body);
      else renderScan(body);
    };

    // setelah simpan tetap di menu Expense; tanggal & rekening terakhir dipertahankan
    let last = {};

    // rekening dari resi (mis. "SeaBank") → cocokkan dengan nama akun Bank / E-Wallet
    const ALIAS = { livin: 'mandiri' };
    const payerAccount = (payer) => {
      if (!payer) return null;
      const want = [payer, ALIAS[payer]].filter(Boolean);
      return fin.expenseAccounts().find((a) => ['Bank', 'E-Wallet'].includes(a.group) && want.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(a.name))) || null;
    };

    const renderForm = (body) => {
      const payerAcc = payerAccount(scanned?.payer);
      body.innerHTML = `
        ${scanned?.image ? `
          <div class="receipt-preview card">
            <img src="${scanned.image}" alt="Foto nota" />
            <div class="grow">
              <div class="badge badge--ok">${scanned.kind === 'resi' ? 'Resi terbaca' : 'Nota terbaca'}</div>
              <p class="small">Total dibayar: <strong>${scanned.total ? rupiah(scanned.total) : 'tidak terbaca'}</strong></p>
              ${scanned.discount ? `<p class="small text-mint">🏷️ Diskon ${rupiah(scanned.discount)} sudah dipotong${scanned.gross ? ` (sebelum diskon ${rupiah(scanned.gross)})` : ''}</p>` : ''}
              ${scanned.fee ? `<p class="small muted">Termasuk biaya admin ${rupiah(scanned.fee)}</p>` : ''}
              ${scanned.store ? `<p class="small muted">${scanned.kind === 'resi' ? 'Penerima' : 'Toko'}: ${esc(scanned.store)}</p>` : ''}
              ${scanned.date ? '' : '<p class="small text-rose">Tanggal tidak terbaca — cek kolom tanggal</p>'}
              ${payerAcc ? `<p class="small muted">Dibayar dari: ${esc(payerAcc.name)}</p>` : ''}
              <p class="small muted">Periksa kembali sebelum menyimpan ya 🙏</p>
            </div>
          </div>
          <details class="card ocr-text"><summary>Lihat teks hasil scan</summary><pre>${esc(scanned.text)}</pre></details>` : ''}
        ${transactionFormHtml('expense', {
          amount: scanned?.total ? scanned.total.toLocaleString('id-ID') : '',
          date: scanned?.date || last.date || today(),
          note: scanned?.store ? (scanned.kind === 'resi' ? scanned.store : `Belanja ${scanned.store}`) : '',
          // struk kasir biasanya belanja dapur; resi digital bisa apa saja → pilih sendiri
          category: scanned && scanned.kind !== 'resi' ? 'Belanja Dapur' : undefined,
          accountId: payerAcc?.id || last.accountId,
        })}
        <p class="center small"><a class="link" href="#/finance/laporan-pengeluaran">📊 Lihat laporan pengeluaran</a></p>`;
      bindTransactionForm(body, 'expense', {
        extra: () => ({ source: scanned ? 'scan' : 'manual' }),
        onSaved: (tx) => {
          last = { date: tx?.date, accountId: tx?.accountId };
          scanned = null;
          draw();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
      });
    };

    const renderScan = (body) => {
      body.innerHTML = `
        <label class="upload tone-peach">
          <input type="file" accept="image/*" capture="environment" hidden data-file />
          <span class="upload__emoji">📸</span>
          <strong>Foto nota / struk belanja</strong>
          <small>Total & tanggal akan dibaca otomatis</small>
        </label>
        <label class="upload upload--small">
          <input type="file" accept="image/*" hidden data-file />
          🖼️ Pilih dari galeri
        </label>
        <button type="button" class="upload upload--small" data-paste>📋 Tempel screenshot resi</button>
        <details class="notice tone-sky small">
          <summary><strong>Resi dari m-banking tanpa simpan ke galeri</strong></summary>
          <ol class="paste-steps">
            <li>Screenshot resinya, lalu langsung <b>ketuk gambar kecil</b> di pojok kiri bawah.</li>
            <li>Ketuk <b>Done</b> → pilih <b>Copy and Delete</b>. Screenshot tersalin, tidak tersimpan di Photos.</li>
            <li>Buka Rumahku → Expense → Scan Nota → <b>📋 Tempel screenshot resi</b> → ketuk <b>Paste</b>.</li>
          </ol>
          <p class="muted">Bisa juga: tombol Bagikan resi di aplikasi bank → <b>Copy</b>, lalu tempel di sini.</p>
        </details>
        <div class="card hidden" data-progress>
          <p class="center">🔎 Membaca nota… <strong data-pct>0%</strong></p>
          <div class="bar"><span data-bar style="width:0%"></span></div>
          <p class="muted small center">Pertama kali butuh internet untuk mengunduh pembaca teks.</p>
        </div>
        <div class="notice tone-butter">💡 Tips: foto nota di tempat terang, lurus, dan seluruh bagian total terlihat.</div>`;

      const progress = body.querySelector('[data-progress]');
      const run = async (file) => {
          if (!file) return;
          progress.classList.remove('hidden');
          body.querySelectorAll('.upload').forEach((u) => u.classList.add('hidden'));
          try {
            scanned = await scanReceipt(file, (p) => {
              body.querySelector('[data-pct]').textContent = `${p}%`;
              body.querySelector('[data-bar]').style.width = `${p}%`;
            });
            if (!scanned.total) toast('Total tidak terbaca, isi manual ya', 'warn');
          } catch (err) {
            toast(err.message || 'Gagal membaca nota', 'error');
            scanned = { image: '', total: 0, date: null, store: '', text: '' };
          }
          draw();
      };
      body.querySelectorAll('[data-file]').forEach((input) => input.addEventListener('change', () => run(input.files[0])));

      // tempel gambar dari clipboard (screenshot "Copy and Delete" di iPhone) — tanpa simpan ke galeri
      body.querySelector('[data-paste]').addEventListener('click', async () => {
        try {
          if (!navigator.clipboard?.read) throw new Error('unsupported');
          for (const item of await navigator.clipboard.read()) {
            const type = item.types.find((t) => t.startsWith('image/'));
            if (type) return run(await item.getType(type));
          }
          toast('Belum ada gambar yang disalin. Screenshot → Done → Copy and Delete dulu ya', 'warn');
        } catch (err) {
          if (err?.name === 'NotAllowedError') return; // pengguna menutup tombol "Paste"
          toast('Tidak bisa membaca clipboard di browser ini — pakai "Pilih dari galeri"', 'warn');
        }
      });
    };

    draw();
  },
};
