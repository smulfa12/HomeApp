/**
 * Menu Utama Finance — 4 tab menggantikan 15 kotak menu:
 *  Ringkasan : saldo, budget, rencana (Bills · Loans · Savings Goals), transaksi terakhir
 *  Transaksi : semua pemasukan & pengeluaran bulan ini (ketuk untuk ubah)
 *  Laporan   : Budget, Masuk, Keluar, Tren, Neraca — satu pintu
 *  Akun      : saldo tiap akun → mutasinya, plus atur akun & bunga/admin
 * Tombol "Catat" membuka satu lembar: Keluar / Masuk / Transfer / Import mutasi.
 */
import { glyph } from '../../style/icons.js';
import { eyeButton, esc, emptyState } from '../../service/ui.service.js';
import { rupiah, rupiahShort, monthLabel, dateLabel } from '../../service/format.service.js';
import * as fin from '../../service/finance.service.js';
import * as bill from '../../service/bill.service.js';
import { listLoans } from '../../service/loan.service.js';
import { financeTabs, openCatatSheet } from '../shared/section.js';
import { openTransactionEditor } from '../shared/transaction-form.js';
import { isLucu, MASCOT_PIG } from '../shared/lucu.js';

const TABS = ['ringkasan', 'transaksi', 'laporan', 'akun'];

const row = ({ href, emoji, title, desc, tone, end = '' }) => `
  <a class="act-row tone-${tone}" href="${href}">
    <span class="act-row__ic">${glyph(emoji)}</span>
    <span class="act-row__tx"><b>${title}</b><small>${desc}</small></span>
    ${end ? `<span class="act-row__end">${end}</span>` : '<span class="act-row__go">›</span>'}
  </a>`;

/** Daftar transaksi (pemasukan & pengeluaran) dikelompokkan per tanggal. */
function trxList(rows, accounts) {
  let lastDate = '';
  return rows
    .map((t) => {
      const head = t.date !== lastDate ? `<li class="trx-day" aria-hidden="true">${dateLabel(t.date)}</li>` : '';
      lastDate = t.date;
      const inc = t.type === 'income';
      return `${head}<li role="button" tabindex="0" data-edit="${t.id}">
        <span class="trx__ic">${fin.categoryEmoji(t.type, t.category)}</span>
        <span class="trx__tx"><b>${esc(t.note || t.category)}</b><small>${esc(t.category)}${accounts[t.accountId] ? ` · ${esc(accounts[t.accountId])}` : ''}</small></span>
        <span class="trx__amt ${inc ? 'is-in' : ''}">${inc ? '+' : '−'}${rupiah(t.amount)}</span>
      </li>`;
    })
    .join('');
}

export default {
  path: '/finance',
  title: 'Finance',
  render(el, params) {
    const tab = TABS.includes(params.tab) ? params.tab : 'ringkasan';
    const period = fin.currentPeriod(); // mis. 25 Nov – 24 Des = periode Desember
    const accounts = Object.fromEntries(fin.listAccounts(null, { includeArchived: true }).map((a) => [a.id, a.name]));
    const moneyRows = (range) => [...fin.listTransactions({ type: 'income', ...range }), ...fin.listTransactions({ type: 'expense', ...range })]
      .sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)));

    let body = '';
    if (tab === 'ringkasan') {
      const s = fin.summary(period);
      const b = fin.budgetVsActual(period.month);
      const pct = b.totalBudget ? Math.min(Math.round((b.totalSpent / b.totalBudget) * 100), 100) : 0;
      const bs = bill.monthSummary();
      const due = bill.dueSoon(7).length;
      const loans = listLoans();
      const goals = fin.listGoals();
      const recent = moneyRows({}).slice(0, 5);
      const lucu = isLucu();
      let top;
      if (lucu) {
        // Sisa bulan ini + target tabungan (celengan) + pengeluaran per kategori
        const goal = goals.map((g) => ({ g, p: fin.goalProgress(g) })).find((x) => x.p.pct < 100) || (goals[0] && { g: goals[0], p: fin.goalProgress(goals[0]) });
        const cats = b.rows.filter((r) => r.spent > 0).sort((x, y) => y.spent - x.spent).slice(0, 4);
        const maxSpent = Math.max(...cats.map((r) => r.spent), 1);
        const tones = ['butter', 'sky', 'mint', 'rose'];
        const mood = s.income === 0 && s.expense === 0 ? 'Belum ada catatan bulan ini' : s.net >= 0 ? (b.totalBudget && b.totalSpent > b.totalBudget ? 'Masih untung, tapi budget kelewat' : 'Masih aman! Pertahankan ya') : 'Pengeluaran lebih besar dari pemasukan';
        top = `
        <section class="balance-card balance-card--lucu">
          <div class="balance-card__label"><span>Sisa bulan ini</span>${eyeButton({ light: true })}</div>
          <strong>${rupiah(s.net)}</strong>
          <span class="balance-card__mood">${mood}</span>
          <div class="balance-card__row">
            <div><small>Saldo kas</small><b>${rupiahShort(s.cash)}</b></div>
            <div><small>Masuk</small><b>${rupiahShort(s.income)}</b></div>
            <div><small>Keluar</small><b>${rupiahShort(s.expense)}</b></div>
          </div>
          ${b.totalBudget ? `
          <a class="balance-card__budget" href="#/finance/budget">
            <div class="row between small"><span>Budget ${monthLabel(period.month)} terpakai</span><span>${pct}%</span></div>
            <div class="bar bar--light"><span style="width:${pct}%"></span></div>
          </a>` : ''}
        </section>

        <a class="goal-hero" href="#/finance/target">
          ${MASCOT_PIG}
          ${goal ? `<span class="goal-hero__tx"><b>${esc(goal.g.name)}</b><small>${rupiahShort(goal.p.saved)} dari ${rupiahShort(goal.g.targetAmount)}</small>
            <span class="bar"><span style="width:${Math.min(goal.p.pct, 100)}%"></span></span>
            <em>${goal.p.pct >= 100 ? 'Target tercapai! 🎉' : goal.p.monthsLeft ? `Tinggal ${goal.p.monthsLeft} bulan lagi, semangat!` : `Sudah ${goal.p.pct}%, semangat!`}</em></span>`
          : '<span class="goal-hero__tx"><b>Target tabungan</b><small>Bikin target dana darurat atau impian keluarga</small><em>Ketuk untuk mulai ›</em></span>'}
        </a>

        ${cats.length ? `
        <section class="card">
          <div class="card__head"><h2>Pengeluaran per kategori</h2><a class="link" href="#/finance/laporan-pengeluaran">Detail</a></div>
          <ul class="cat-bars">${cats.map((r, i) => `
            <li class="tone-${tones[i]}"><span class="cat-bars__ic">${fin.categoryEmoji('expense', r.category)}</span>
              <span class="cat-bars__tx"><span><b>${esc(r.category)}</b><b>${rupiahShort(r.spent)}</b></span>
              <span class="bar"><span style="width:${Math.round((r.budget ? Math.min(r.spent / r.budget, 1) : r.spent / maxSpent) * 100)}%"></span></span>
              ${r.budget ? `<small>${r.pct}% dari budget ${rupiahShort(r.budget)}</small>` : ''}</span></li>`).join('')}
          </ul>
        </section>` : ''}
`;
      } else {
        top = `
        <section class="balance-card">
          <div class="balance-card__label"><span>Saldo kas, bank & e-wallet</span>${eyeButton({ light: true })}</div>
          <strong>${rupiah(s.cash)}</strong>
          <div class="balance-card__row">
            <div><small>⬆️ Masuk</small><b>${rupiahShort(s.income)}</b></div>
            <div><small>⬇️ Keluar</small><b>${rupiahShort(s.expense)}</b></div>
            <div><small>💫 Selisih</small><b>${rupiahShort(s.net)}</b></div>
          </div>
          ${b.totalBudget ? `
          <a class="balance-card__budget" href="#/finance/budget">
            <div class="row between small"><span>Budget ${monthLabel(period.month)} terpakai</span><span>${pct}%</span></div>
            <div class="bar bar--light"><span style="width:${pct}%"></span></div>
          </a>` : ''}
        </section>
`;
      }
      body = `
        ${top}
        <section class="card">
          <div class="card__head"><h2>Rencana</h2></div>
          ${row({ href: '#/finance/tagihan', emoji: '📅', title: 'Tagihan', tone: 'butter',
            desc: bs.count ? `${bs.paidCount}/${bs.count} lunas bulan ini${due ? ` · <b class="text-warn">${due} jatuh tempo</b>` : ''}` : 'Tagihan rutin & jatuh tempo' })}
          ${row({ href: '#/finance/kpr', emoji: '🏠', title: 'Pinjaman & KPR', tone: 'rose', desc: loans.length ? `${loans.length} pinjaman · jadwal cicilan` : 'Simulasi & jadwal cicilan' })}
          ${row({ href: '#/finance/target', emoji: '🐷', title: 'Target tabungan', tone: 'mint',
            desc: goals.length ? goals.slice(0, 2).map((g) => `${esc(g.name)} ${fin.goalProgress(g).pct}%`).join(' · ') : 'Dana darurat & impian' })}
        </section>

        <section class="card">
          <div class="card__head"><h2>Transaksi terakhir</h2>${recent.length ? '<a class="link" href="#/finance?tab=transaksi">Semua ›</a>' : ''}</div>
          ${recent.length ? `<ul class="trx-list">${trxList(recent, accounts)}</ul>` : '<p class="muted small">Belum ada transaksi. Ketuk <b>Catat</b> untuk mulai.</p>'}
        </section>`;
    } else if (tab === 'transaksi') {
      const rows = moneyRows({ from: period.from, to: period.to });
      body = `
        <p class="muted small">Periode ${esc(period.label)} · ${rows.length} transaksi · ketuk untuk ubah</p>
        ${rows.length
          ? `<section class="card"><ul class="trx-list">${trxList(rows, accounts)}</ul></section>`
          : `<div class="card">${emptyState('🧾', 'Belum ada transaksi', 'Belum ada pemasukan / pengeluaran di periode ini.')}</div>`}
        <div class="link-row"><a href="#/finance/laporan-pengeluaran">Periode lain: Keluar ›</a><a href="#/finance/laporan-pemasukan">Masuk ›</a><a href="#/finance/transfer">Riwayat transfer ›</a></div>`;
    } else if (tab === 'laporan') {
      body = `
        <section class="card">
          ${row({ href: '#/finance/budget', emoji: '🎯', title: 'Budget vs Actual', desc: 'Rencana vs pengeluaran nyata', tone: 'butter' })}
          ${row({ href: '#/finance/laporan-pengeluaran', emoji: '📉', title: 'Pengeluaran', desc: 'Per kategori & periode', tone: 'rose' })}
          ${row({ href: '#/finance/laporan-pemasukan', emoji: '📈', title: 'Pemasukan', desc: 'Per kategori & periode', tone: 'sky' })}
          ${row({ href: '#/finance/tren', emoji: '📊', title: 'Tren', desc: 'Grafik pengeluaran & harga', tone: 'sky' })}
          ${row({ href: '#/finance/neraca', emoji: '⚖️', title: 'Neraca & Laba Rugi', desc: 'Kesehatan keuangan keluarga', tone: 'lavender' })}
        </section>
        <div class="link-row"><a href="#/finance/kategori">Atur kategori budget ›</a></div>`;
    } else {
      const groups = [
        ['Aset', fin.listAccounts('asset')],
        ['Hutang', fin.listAccounts('liability')],
      ].filter(([, list]) => list.length);
      body = `
        ${groups.length
          ? groups.map(([label, list]) => `
            <section class="card">
              <div class="card__head"><h2>${label}</h2><span class="muted small">ketuk = mutasi</span></div>
              ${list.map((a) => row({ href: `#/finance/mutasi?id=${a.id}`, emoji: fin.accountIcon(a), title: esc(a.name), desc: esc(a.group || ''), tone: label === 'Aset' ? 'mint' : 'rose', end: rupiah(fin.accountBalance(a)) })).join('')}
            </section>`).join('')
          : `<div class="card">${emptyState('💳', 'Belum ada akun', 'Tambah dompet, rekening atau e-wallet dulu.')}</div>`}
        <section class="card">
          ${row({ href: '#/finance/akun', emoji: '💳', title: 'Atur akun', desc: 'Tambah / ubah / arsipkan tempat uang', tone: 'mint' })}
          ${row({ href: '#/finance/bunga', emoji: '💹', title: 'Bunga & admin bank', desc: 'Bunga + pajak, biaya admin', tone: 'mint' })}
          ${row({ href: '#/finance/transfer', emoji: '🔁', title: 'Transfer', desc: 'Antar akun & bayar hutang', tone: 'sky' })}
        </section>`;
    }

    el.innerHTML = `
      <header class="page-head tone-lavender">
        <div class="page-head__text"><h1>Finance</h1><p>Periode ${esc(period.label)}</p></div>
        <button class="head-action" data-catat><b>＋</b>Catat</button>
      </header>
      ${financeTabs(tab)}
      ${body}`;

    el.querySelector('[data-catat]').addEventListener('click', () => openCatatSheet());
    el.querySelectorAll('[data-edit]').forEach((r) => {
      const open = () => openTransactionEditor(r.dataset.edit, { onDone: () => window.dispatchEvent(new HashChangeEvent('hashchange')) });
      r.addEventListener('click', open);
      r.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open()));
    });
  },
};
