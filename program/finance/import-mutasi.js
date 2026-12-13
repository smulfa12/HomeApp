/**
 * Import Statement — upload mutasi rekening (PDF e-statement, CSV, screenshot
 * riwayat transaksi, atau teks yang di-tempel), tinjau hasil bacaan, lalu
 * simpan sekaligus sebagai pengeluaran / pemasukan / transfer.
 * Transaksi yang sudah pernah dicatat (nominal sama ±1 hari) tidak dicentang.
 */
import { pageHeader, esc, toast, openSheet } from '../../service/ui.service.js';
import { rupiah, dateLabel } from '../../service/format.service.js';
import * as fin from '../../service/finance.service.js';
import * as st from '../../service/statement.service.js';
import { accountPicker } from '../shared/account-picker.js';

const ACC_KEY = 'imp-account';
const TYPES = [
  ['expense', '💸 Keluar'],
  ['income', '💰 Masuk'],
  ['transfer', '🔁 Transfer'],
  ['skip', '🚫 Lewati'],
];

export default {
  path: '/finance/import',
  title: 'Import Statement',
  autoRefresh: false, // hasil bacaan disimpan di memori halaman
  render(el, params = {}) {
    const accounts = fin.expenseAccounts();
    let accountId = params.acc || (() => {
      try {
        return sessionStorage.getItem(ACC_KEY) || sessionStorage.getItem('mutasi-acc');
      } catch {
        return null;
      }
    })();
    if (!accounts.some((a) => a.id === accountId)) accountId = accounts.find((a) => a.group === 'Bank')?.id || accounts[0]?.id || '';
    let rows = null; // hasil bacaan yang sedang ditinjau
    let meta = null;
    let source = '';
    let lastText = '';
    let done = null; // ringkasan setelah disimpan

    const acc = () => fin.getAccount(accountId);

    const draw = () => {
      el.innerHTML = `
        ${pageHeader({ title: 'Import Statement', subtitle: 'Baca mutasi rekening sekaligus', emoji: '📥', tone: 'peach', back: '#/finance' })}
        <section class="card">
          <div data-acc></div>
          <p class="muted small">Mutasi ini milik rekening di atas. Transaksi akan dicatat di rekening tersebut.</p>
        </section>
        ${done ? doneHtml() : ''}
        ${rows ? reviewHtml() : uploadHtml()}`;

      accountPicker(el.querySelector('[data-acc]'), {
        accounts,
        selected: accountId,
        label: '1️⃣ Rekening',
        onChange: (id) => {
          accountId = id;
          try {
            sessionStorage.setItem(ACC_KEY, id);
          } catch {}
          if (rows) {
            rows = st.prepare(rows, accountId); // cek ulang duplikat & transfer untuk rekening baru
            draw();
          }
        },
      });
      if (rows) bindReview();
      else bindUpload();
      el.querySelector('[data-done-close]')?.addEventListener('click', () => {
        done = null;
        draw();
      });
    };

    /* ---------- Langkah 2: upload ---------- */
    const uploadHtml = () => `
      <section class="card">
        <h2>2️⃣ Upload mutasi</h2>
        <label class="upload tone-peach">
          <input type="file" accept=".pdf,.csv,.txt,application/pdf,text/csv,text/plain,image/*" multiple hidden data-file />
          <span class="upload__emoji">📄</span>
          <strong>Pilih file mutasi</strong>
          <small>PDF e-statement · CSV · screenshot (boleh beberapa)</small>
        </label>
        <button type="button" class="upload upload--small" data-paste-img>📋 Tempel screenshot</button>
        <button type="button" class="upload upload--small" data-paste-text>✍️ Tempel teks mutasi</button>
        <div class="card hidden" data-progress>
          <p class="center">🔎 Membaca mutasi… <strong data-pct></strong></p>
          <div class="bar"><span data-bar style="width:0%"></span></div>
          <p class="muted small center" data-hint>Screenshot butuh internet untuk mengunduh pembaca teks.</p>
        </div>
        <details class="notice tone-sky small">
          <summary><strong>Dari mana dapat file mutasinya?</strong></summary>
          <ul class="paste-steps">
            <li><b>PDF e-statement</b>: dari email bulanan bank, atau menu e-Statement / Mutasi di m-banking → Unduh PDF. Kalau PDF dikunci password, nanti diminta di sini.</li>
            <li><b>CSV</b>: internet banking (mis. KlikBCA → Mutasi Rekening → Download).</li>
            <li><b>Screenshot</b>: halaman Riwayat Transaksi di app bank / e-wallet. Boleh pilih beberapa screenshot sekaligus.</li>
            <li><b>Teks</b>: salin tabel mutasi dari web banking lalu tempel.</li>
          </ul>
          <p class="muted">File hanya dibaca di HP ini, tidak dikirim ke server mana pun.</p>
        </details>
      </section>`;

    const bindUpload = () => {
      const box = el.querySelector('[data-progress]');
      const setPct = (p) => {
        box.querySelector('[data-pct]').textContent = p == null ? '' : `${p}%`;
        box.querySelector('[data-bar]').style.width = `${p ?? 30}%`;
      };
      const run = async (files, password = '') => {
        box.classList.remove('hidden');
        setPct(null);
        try {
          const res = await st.readFiles(files, { password, onProgress: setPct });
          if (!res.rows.length) {
            box.classList.add('hidden');
            lastText = res.text;
            return notFound(res);
          }
          source = `${res.kind}${files.length > 1 ? ` · ${files.length} file` : files[0]?.name ? ` · ${files[0].name}` : ''}`;
          meta = res.meta || res.rows.meta || null;
          rows = st.prepare(res.rows, accountId);
          done = null;
          draw();
        } catch (err) {
          box.classList.add('hidden');
          if (err.needPassword) return askPassword(files, err.message, run);
          toast(err.message || 'Mutasi tidak bisa dibaca', 'error');
        }
      };
      el.querySelector('[data-file]').addEventListener('change', (e) => {
        const files = [...e.target.files];
        e.target.value = '';
        if (files.length) run(files);
      });
      el.querySelector('[data-paste-img]').addEventListener('click', async () => {
        try {
          if (!navigator.clipboard?.read) throw new Error('unsupported');
          const files = [];
          for (const item of await navigator.clipboard.read()) {
            const type = item.types.find((t) => t.startsWith('image/'));
            if (type) files.push(new File([await item.getType(type)], 'screenshot.png', { type }));
          }
          if (files.length) return run(files);
          toast('Belum ada gambar yang disalin. Screenshot → Done → Copy and Delete dulu ya', 'warn');
        } catch (err) {
          if (err?.name === 'NotAllowedError') return;
          toast('Tidak bisa membaca clipboard di browser ini — pakai "Pilih file mutasi"', 'warn');
        }
      });
      el.querySelector('[data-paste-text]').addEventListener('click', () => pasteText());
    };

    function pasteText(prefill = '') {
      const sheet = openSheet({
        title: '✍️ Tempel teks mutasi',
        body: `
          <form class="form" data-txt>
            <p class="muted small">Salin tabel mutasi dari web banking / email, lalu tempel di sini. Satu transaksi per baris, ada tanggal & nominal.</p>
            <textarea class="input" name="text" rows="10" placeholder="02/12 TRSF E-BANKING DB … 50.000,00 DB 4.950.000,00">${esc(prefill)}</textarea>
            <button class="btn btn--primary btn--block" type="submit">🔎 Baca</button>
          </form>`,
      });
      sheet.el.querySelector('[data-txt]').addEventListener('submit', (e) => {
        e.preventDefault();
        const text = e.target.text.value;
        const found = /[;,\t].*[;,\t]/.test(text.split('\n')[0] || '') ? st.parseCsv(text) : st.parseStatementText(text);
        if (!found.length) return toast('Belum ada transaksi yang terbaca — pastikan ada tanggal & nominal', 'warn');
        sheet.close();
        source = 'teks';
        meta = found.meta || null;
        rows = st.prepare(found, accountId);
        done = null;
        draw();
      });
    }

    function askPassword(files, message, run) {
      const sheet = openSheet({
        title: '🔒 PDF dikunci',
        body: `
          <form class="form" data-pw>
            <p class="small">${esc(message)}. Biasanya tanggal lahir (DDMMYY / DDMMYYYY) atau kombinasi yang dijelaskan di email bank.</p>
            <label class="field"><span>Password PDF</span><input class="input" type="password" name="pw" autocomplete="off" required /></label>
            <button class="btn btn--primary btn--block" type="submit">🔓 Buka</button>
            <p class="muted small">Password hanya dipakai untuk membuka file di HP ini, tidak disimpan.</p>
          </form>`,
      });
      const f = sheet.el.querySelector('[data-pw]');
      f.pw.focus();
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const pw = f.pw.value;
        sheet.close();
        run(files, pw);
      });
    }

    function notFound(res) {
      const sheet = openSheet({
        title: '🤔 Belum ada transaksi terbaca',
        body: `
          <p class="small">File terbaca (${esc(res.kind)}), tapi belum ketemu baris bertanggal + nominal. Coba tempel teksnya dan rapikan sedikit, atau pakai CSV / PDF dari bank.</p>
          <button class="btn btn--primary btn--block" data-edit-text>✍️ Lihat & rapikan teks</button>`,
      });
      sheet.el.querySelector('[data-edit-text]').addEventListener('click', () => {
        sheet.close();
        pasteText(lastText);
      });
    }

    /* ---------- Langkah 3: tinjau ---------- */
    const sign = (r) => (r.type === 'income' || (r.type === 'transfer' && r.dir === 'in') ? '+' : '−');
    const rowIcon = (r) => (r.type === 'transfer' ? '🔁' : r.type === 'skip' ? '🚫' : fin.categoryEmoji(r.type, r.category));
    const rowSub = (r) => {
      const other = r.otherId ? fin.getAccount(r.otherId) : null;
      const what =
        r.type === 'transfer'
          ? other
            ? `Transfer ${r.dir === 'in' ? 'dari' : 'ke'} ${other.name}`
            : '⚠️ pilih rekening transfer'
          : r.type === 'skip'
            ? 'dilewati'
            : r.category;
      return `${dateLabel(r.date)} · ${esc(what)}${r.dup ? ` · <span class="text-warn">sudah tercatat</span>` : ''}`;
    };

    const reviewHtml = () => {
      const picked = rows.filter((r) => r.pick && r.type !== 'skip');
      const out = picked.filter((r) => sign(r) === '−').reduce((s, r) => s + r.amount, 0);
      const inn = picked.filter((r) => sign(r) === '+').reduce((s, r) => s + r.amount, 0);
      const dups = rows.filter((r) => r.dup).length;
      const range = rows.length ? `${dateLabel(rows.reduce((a, r) => (r.date < a ? r.date : a), rows[0].date))} – ${dateLabel(rows.reduce((a, r) => (r.date > a ? r.date : a), rows[0].date))}` : '';
      return `
      <section class="card">
        <div class="card__head"><h2>3️⃣ Cek hasil bacaan</h2><button class="link small" data-reset>Ganti file</button></div>
        <p class="muted small">${esc(source)} · ${rows.length} transaksi · ${range}</p>
        <div class="imp-sum">
          <div><small>Dipilih</small><b>${picked.length}</b></div>
          <div><small>Keluar</small><b class="text-danger">${rupiah(out)}</b></div>
          <div><small>Masuk</small><b class="text-mint">${rupiah(inn)}</b></div>
        </div>
        ${dups ? `<p class="notice tone-butter small">🔁 ${dups} transaksi sepertinya sudah pernah dicatat (nominal sama, tanggal ±1 hari) — tidak dicentang. Centang kalau memang beda.</p>` : ''}
        <div class="row gap-sm imp-bulk">
          <button type="button" class="btn btn--ghost btn--sm" data-all>☑️ Pilih semua</button>
          <button type="button" class="btn btn--ghost btn--sm" data-none>⬜ Kosongkan</button>
          <button type="button" class="btn btn--ghost btn--sm" data-newonly>✨ Hanya yang baru</button>
        </div>
        <ul class="tx-list imp-list">
          ${rows.map((r, i) => `
            <li class="imp-row ${r.pick ? '' : 'is-off'} ${r.dup ? 'is-dup' : ''}">
              <input type="checkbox" class="imp-row__pick" data-pick="${i}" ${r.pick ? 'checked' : ''} aria-label="Pilih" />
              <button type="button" class="imp-row__main" data-row="${i}">
                <span class="tx-list__icon tone-${r.type === 'income' ? 'mint' : r.type === 'transfer' ? 'sky' : 'peach'}">${rowIcon(r)}</span>
                <span class="grow imp-row__tx"><span class="tx-list__title">${esc(r.note || r.desc)}</span><small class="muted">${rowSub(r)}</small></span>
                <span class="tx-list__amt ${sign(r) === '+' ? 'text-mint' : ''}">${sign(r)}${rupiah(r.amount)}</span>
              </button>
            </li>`).join('')}
        </ul>
        <button class="btn btn--primary btn--block" data-save ${picked.length ? '' : 'disabled'}>💾 Simpan ${picked.length} transaksi</button>
        <p class="muted small center">Ketuk transaksi untuk ubah jenis, kategori, tanggal, atau catatan.</p>
      </section>`;
    };

    const bindReview = () => {
      el.querySelector('[data-reset]').addEventListener('click', () => {
        rows = null;
        draw();
      });
      el.querySelectorAll('[data-pick]').forEach((c) =>
        c.addEventListener('change', () => {
          rows[c.dataset.pick].pick = c.checked;
          draw();
        }),
      );
      const setAll = (fn) => {
        rows.forEach((r) => (r.pick = fn(r)));
        draw();
      };
      el.querySelector('[data-all]').addEventListener('click', () => setAll(() => true));
      el.querySelector('[data-none]').addEventListener('click', () => setAll(() => false));
      el.querySelector('[data-newonly]').addEventListener('click', () => setAll((r) => !r.dup));
      el.querySelectorAll('[data-row]').forEach((b) => b.addEventListener('click', () => editRow(rows[b.dataset.row])));
      el.querySelector('[data-save]').addEventListener('click', save);
    };

    function editRow(r) {
      const others = accounts.filter((a) => a.id !== accountId);
      const catOpts = (type) => fin.getCategories(type).map((c) => `<option ${c.name === r.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
      const sheet = openSheet({
        title: '✏️ Transaksi',
        body: `
          <form class="form" data-rowf>
            <p class="muted small imp-raw">${esc(r.desc)}</p>
            <div class="segmented imp-types">${TYPES.map(([k, l]) => `<button type="button" data-type="${k}" class="${r.type === k ? 'on' : ''}">${l}</button>`).join('')}</div>
            <div class="grid-2">
              <label class="field"><span>Tanggal</span><input class="input" type="date" name="date" value="${r.date}" /></label>
              <label class="field"><span>Nominal</span><input class="input" type="number" inputmode="numeric" name="amount" value="${r.amount}" /></label>
            </div>
            <label class="field" data-for="expense income"><span>Kategori</span><select class="input" name="category" data-cat></select></label>
            <div data-for="transfer">
              <div class="segmented"><button type="button" data-dir="out" class="${r.dir !== 'in' ? 'on' : ''}">Ke rekening</button><button type="button" data-dir="in" class="${r.dir === 'in' ? 'on' : ''}">Dari rekening</button></div>
              <label class="field"><span>Rekening sendiri</span><select class="input" name="otherId"><option value="">— pilih —</option>${others.map((a) => `<option value="${a.id}" ${a.id === r.otherId ? 'selected' : ''}>${esc(fin.accountIcon(a))} ${esc(a.name)}</option>`).join('')}</select></label>
            </div>
            <label class="field" data-for="expense income transfer"><span>Catatan</span><input class="input" name="note" value="${esc(r.note || '')}" maxlength="120" /></label>
            ${r.dup ? `<p class="notice tone-butter small">Mirip transaksi yang sudah ada: “${esc(r.dup.label)}”.</p>` : ''}
            <button class="btn btn--primary btn--block" type="submit">✔️ Pakai</button>
          </form>`,
      });
      const f = sheet.el.querySelector('[data-rowf]');
      let type = r.type;
      let dir = r.dir;
      const sync = () => {
        f.querySelectorAll('[data-type]').forEach((b) => b.classList.toggle('on', b.dataset.type === type));
        f.querySelectorAll('[data-dir]').forEach((b) => b.classList.toggle('on', b.dataset.dir === (dir === 'in' ? 'in' : 'out')));
        f.querySelectorAll('[data-for]').forEach((x) => x.classList.toggle('hidden', !x.dataset.for.split(' ').includes(type)));
        if (type === 'expense' || type === 'income') {
          const cur = f.category.value || r.category;
          f.category.innerHTML = catOpts(type);
          if ([...f.category.options].some((o) => o.value === cur)) f.category.value = cur;
          else f.category.value = st.guessCategory(r.desc, type);
        }
      };
      f.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => {
        type = b.dataset.type;
        if (type === 'income') dir = 'in';
        if (type === 'expense') dir = 'out';
        sync();
      }));
      f.querySelectorAll('[data-dir]').forEach((b) => b.addEventListener('click', () => {
        dir = b.dataset.dir;
        sync();
      }));
      sync();
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const amount = Number(f.amount.value);
        if (!(amount > 0)) return toast('Nominal harus lebih dari 0', 'error');
        if (type === 'transfer' && !f.otherId.value) return toast('Pilih rekening transfernya', 'warn');
        Object.assign(r, {
          type,
          dir,
          date: f.date.value || r.date,
          amount,
          category: type === 'expense' || type === 'income' ? f.category.value : '',
          otherId: type === 'transfer' ? f.otherId.value : '',
          note: f.note.value,
          pick: type !== 'skip',
        });
        sheet.close();
        draw();
      });
    }

    function save() {
      const a = acc();
      if (!a) return toast('Pilih rekening dulu', 'warn');
      try {
        const last = [...rows].filter((r) => r.balance != null).sort((x, y) => x.date.localeCompare(y.date)).pop();
        const n = st.importRows(rows, accountId);
        const closing = meta?.closing ?? last?.balance ?? null;
        const asOf = rows.reduce((m, r) => (r.date > m ? r.date : m), rows[0].date);
        done = { n, account: a.name, closing, app: fin.accountBalance(a, asOf), asOf };
        rows = null;
        meta = null;
        toast(`💾 ${n} transaksi disimpan`);
        draw();
      } catch (err) {
        toast(err.message, 'error');
      }
    }

    const doneHtml = () => {
      const diff = done.closing != null ? done.app - done.closing : null;
      return `
      <section class="card tone-mint imp-done">
        <div class="card__head"><h2>✅ ${done.n} transaksi disimpan</h2><button class="link small" data-done-close>Tutup</button></div>
        <p class="small">Dicatat di <b>${esc(done.account)}</b>.</p>
        ${done.closing != null
          ? `<p class="small">Saldo akhir di mutasi <b>${rupiah(done.closing)}</b> · di app per ${dateLabel(done.asOf)} <b>${rupiah(done.app)}</b>
              ${Math.abs(diff) < 1 ? '<br>👍 Saldo sudah cocok.' : `<br>⚠️ Selisih ${rupiah(Math.abs(diff))} — mungkin ada transaksi sebelum periode ini yang belum dicatat, atau saldo awal rekening perlu disesuaikan di Manage Accounts.`}</p>`
          : ''}
        <a class="btn btn--ghost btn--block" href="#/finance/mutasi?id=${encodeURIComponent(accountId)}">📜 Lihat Account Statement</a>
      </section>`;
    };

    if (!accounts.length) {
      el.innerHTML = `${pageHeader({ title: 'Import Statement', subtitle: 'Baca mutasi rekening sekaligus', emoji: '📥', tone: 'peach', back: '#/finance' })}
        <section class="card"><p>Belum ada rekening. Tambah dulu di <a class="link" href="#/finance/akun">Manage Accounts</a>.</p></section>`;
      return;
    }
    draw();
  },
};
