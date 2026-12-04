/**
 * Account Statement — mutasi per rekening / dompet: saldo awal, transaksi
 * masuk & keluar dengan saldo berjalan, saldo akhir. Bisa diunduh (CSV).
 */
import { pageHeader, esc, periodFilter, emptyState, toast } from '../../service/ui.service.js';
import { rupiah, dateLabel } from '../../service/format.service.js';
import * as fin from '../../service/finance.service.js';
import { openTransactionEditor } from '../shared/transaction-form.js';
import { accountPicker } from '../shared/account-picker.js';

/** Judul & keterangan satu baris mutasi dari sudut pandang rekening ini. */
function describe(acc, t) {
  if (t.type === 'transfer') {
    const other = fin.getAccount(t.toAccountId === acc.id ? t.accountId : t.toAccountId);
    const name = other ? `${fin.accountIcon(other)} ${other.name}` : 'akun terhapus';
    return { icon: '🔁', title: t.toAccountId === acc.id ? `Transfer dari ${name}` : `Transfer ke ${name}`, sub: t.note || '' };
  }
  if (t.source === 'bunga-pajak') return { icon: '🧾', title: 'Pajak bunga', sub: t.note || '' };
  if (t.source === 'bunga-admin') return { icon: '🏧', title: 'Biaya admin bank', sub: t.note || '' };
  if (t.refId) return { icon: '🏧', title: 'Biaya admin transfer', sub: t.note || '' };
  const type = t.type === 'income' ? 'income' : 'expense';
  return { icon: fin.categoryEmoji(type, t.category), title: t.category || (type === 'income' ? 'Pemasukan' : 'Pengeluaran'), sub: t.note || '' };
}

export default {
  path: '/finance/mutasi',
  title: 'Account Statement',
  render(el, params) {
    const accounts = fin.listAccounts('asset').concat(fin.listAccounts('liability'));
    let accId = (params.id && fin.getAccount(params.id) ? params.id : sessionStorage.getItem('mutasi-acc')) || accounts[0]?.id;
    if (!fin.getAccount(accId)) accId = accounts[0]?.id;
    let range = null;
    let q = '';

    el.innerHTML = `
      ${pageHeader({ title: 'Account Statement', subtitle: 'Mutasi per rekening & dompet', emoji: '📜', tone: 'sky', back: '#/finance', eye: true })}
      ${accounts.length ? `
      <div data-picker></div>
      <div class="tax-setting" data-periodset></div>
      <div data-period></div>
      <div data-body></div>` : `<section class="card">${emptyState('💳', 'Belum ada rekening', 'Tambahkan dompet / rekening dulu.', '<a class="btn btn--primary" href="#/finance/akun">Manage Accounts</a>')}</section>`}`;
    if (!accounts.length) return;
    const body = el.querySelector('[data-body]');

    const draw = () => {
      const st = fin.accountStatement(accId, range);
      const acc = st.account;
      const debt = acc.type === 'liability';
      const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const rows = [...st.rows].reverse().filter(({ tx }) => {
        const d = describe(acc, tx);
        return words.every((w) => `${d.title} ${d.sub} ${tx.amount}`.toLowerCase().includes(w));
      });
      // kelompokkan per tanggal (terbaru di atas)
      const byDate = [];
      rows.forEach((r) => {
        const last = byDate[byDate.length - 1];
        last && last.date === r.tx.date ? last.rows.push(r) : byDate.push({ date: r.tx.date, rows: [r] });
      });

      body.innerHTML = `
        <section class="card statement">
          <div class="card__head"><h2>${fin.accountIcon(acc)} ${esc(acc.name)}</h2><span class="muted small">${esc(acc.group || '')}${acc.number ? ` · ${esc(acc.number)}` : ''}</span></div>
          <div class="kv"><span>${debt ? 'Sisa hutang awal' : 'Saldo awal'} <small class="muted">${dateLabel(range.from)}</small></span><strong>${rupiah(st.opening)}</strong></div>
          <div class="kv"><span>${debt ? '➕ Pemakaian' : '⬆️ Masuk'}</span><strong class="text-${debt ? 'danger' : 'ok'}">+${rupiah(st.totalIn)}</strong></div>
          <div class="kv"><span>${debt ? '➖ Pembayaran' : '⬇️ Keluar'}</span><strong class="text-${debt ? 'ok' : 'danger'}">−${rupiah(st.totalOut)}</strong></div>
          <div class="kv statement__close"><span>${debt ? 'Sisa hutang akhir' : 'Saldo akhir'} <small class="muted">${dateLabel(range.to)}</small></span><strong>${rupiah(st.closing)}</strong></div>
          ${range.to < '9999' ? `<p class="muted small">Saldo sekarang: <b>${rupiah(fin.accountBalance(acc))}</b></p>` : ''}
        </section>
        ${st.rows.length ? `
        <div class="row gap-sm">
          <input class="input grow" data-q placeholder="🔍 Cari keterangan / kategori / jumlah…" value="${esc(q)}" />
          <button class="btn btn--soft" data-csv>⬇️ CSV</button>
        </div>` : ''}
        <section class="card">
          ${byDate.length
            ? byDate.map((g) => `
              <h3 class="statement__date">${dateLabel(g.date)}</h3>
              <ul class="statement__list">${g.rows.map(({ tx, delta, balance }) => {
                const d = describe(acc, tx);
                return `<li data-tx="${tx.id}" role="button" tabindex="0">
                  <span class="statement__icon">${esc(d.icon)}</span>
                  <span class="statement__main"><b>${esc(d.title)}</b>${d.sub ? `<small>${esc(d.sub)}</small>` : ''}</span>
                  <span class="statement__amt"><b class="text-${(delta > 0) !== debt ? 'ok' : 'danger'}">${delta > 0 ? '+' : '−'}${rupiah(Math.abs(delta))}</b><small>saldo ${rupiah(balance)}</small></span>
                </li>`;
              }).join('')}</ul>`).join('')
            : q ? `<p class="muted center">Tidak ada mutasi yang cocok.</p>` : emptyState('📜', 'Belum ada mutasi', 'Tidak ada transaksi di rekening ini pada periode tersebut.')}
        </section>`;

      body.querySelectorAll('[data-tx]').forEach((row) =>
        row.addEventListener('click', () => {
          const tx = fin.getTransaction(row.dataset.tx);
          if (tx?.type === 'transfer') {
            toast('Transfer diubah lewat menu Transfer', 'warn');
            location.hash = '#/finance/transfer';
          } else openTransactionEditor(row.dataset.tx, { onDone: draw });
        })
      );
      const qInput = body.querySelector('[data-q]');
      qInput?.addEventListener('input', () => {
        q = qInput.value;
        const pos = qInput.selectionStart;
        draw();
        const again = body.querySelector('[data-q]');
        again.focus();
        again.setSelectionRange(pos, pos);
      });
      body.querySelector('[data-csv]')?.addEventListener('click', () => {
        const cell = (v) => `"${String(v).replace(/"/g, '""')}"`;
        const lines = [
          ['Tanggal', 'Keterangan', 'Catatan', 'Masuk', 'Keluar', 'Saldo'],
          [range.from, 'Saldo awal', '', '', '', st.opening],
          ...st.rows.map(({ tx, delta, balance }) => {
            const d = describe(acc, tx);
            return [tx.date, d.title, d.sub, delta > 0 ? delta : '', delta < 0 ? -delta : '', balance];
          }),
          [range.to, 'Saldo akhir', '', st.totalIn, st.totalOut, st.closing],
        ];
        const blob = new Blob(['﻿' + lines.map((l) => l.map(cell).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `mutasi-${acc.name.replace(/[^\w-]+/g, '-').toLowerCase()}-${range.from}_${range.to}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        toast('⬇️ Mutasi diunduh');
      });
    };

    // pilih rekening: dropdown yang bisa dicari (ketik 1 huruf langsung tersaring)
    accountPicker(el.querySelector('[data-picker]'), {
      accounts,
      selected: accId,
      onChange: (id) => {
        accId = id;
        sessionStorage.setItem('mutasi-acc', accId);
        q = '';
        draw();
      },
    });

    // periode: tgl mulai (default 25 → 25 s/d 24), bisa diubah di baris kecil ini
    let preset = sessionStorage.getItem('mutasi-preset') || 'this-month';
    const drawPeriod = () => {
      const day = fin.getPeriodStartDay();
      periodFilter(el.querySelector('[data-period]'), (r) => {
        range = r;
        draw();
      }, preset, { startDay: day });
      el.querySelectorAll('[data-period] [data-p]').forEach((b) => b.addEventListener('click', () => {
        preset = b.dataset.p;
        sessionStorage.setItem('mutasi-preset', preset);
      }));
    };
    const setBox = el.querySelector('[data-periodset]');
    const drawSetting = (editing = false) => {
      const day = fin.getPeriodStartDay();
      setBox.innerHTML = editing
        ? `<span>📅 Periode mulai tgl</span>
           <input class="input input--sm period-day" data-day-in type="number" inputmode="numeric" min="1" max="28" value="${day}" />
           <button class="btn btn--primary btn--sm" data-day-save>Simpan</button>`
        : `<span>📅 Periode: tgl <b>${day}</b> s/d tgl <b>${day > 1 ? day - 1 : 'akhir bulan'}</b></span><button class="link small" data-day-edit>ubah</button>`;
      setBox.querySelector('[data-day-edit]')?.addEventListener('click', () => {
        drawSetting(true);
        setBox.querySelector('[data-day-in]').focus();
      });
      const save = () => {
        try {
          fin.setPeriodStartDay(setBox.querySelector('[data-day-in]').value);
          toast(`📅 Periode mulai tgl ${fin.getPeriodStartDay()}`);
          drawSetting();
          drawPeriod();
        } catch (err) {
          toast(err.message, 'error');
        }
      };
      setBox.querySelector('[data-day-save]')?.addEventListener('click', save);
      setBox.querySelector('[data-day-in]')?.addEventListener('keydown', (e) => e.key === 'Enter' && save());
    };
    drawSetting();
    drawPeriod();
  },
};
