/**
 * Menu Utama Financial Rumah
 */
import { glyph } from '../../style/icons.js';
import { pageHeader, eyeButton } from '../../service/ui.service.js';
import { rupiah, rupiahShort, monthLabel } from '../../service/format.service.js';
import * as fin from '../../service/finance.service.js';

const MENUS = [
  { href: '#/finance/income', emoji: '💰', title: 'Income', desc: 'Catat pemasukan', tone: 'mint' },
  { href: '#/finance/expense', emoji: '🧾', title: 'Expense', desc: 'Scan nota / manual', tone: 'peach' },
  { href: '#/finance/tagihan', emoji: '📅', title: 'Bills', desc: 'Tagihan rutin & jatuh tempo', tone: 'butter' },
  { href: '#/finance/kpr', emoji: '🏠', title: 'Loans', desc: 'Simulasi & jadwal cicilan KPR', tone: 'rose' },
  { href: '#/finance/bunga', emoji: '💹', title: 'Interest & Admin', desc: 'Bunga + pajak, biaya admin bank', tone: 'mint' },
  { href: '#/finance/transfer', emoji: '🔁', title: 'Transfer', desc: 'Antar dompet & rekening', tone: 'sky' },
  { href: '#/finance/target', emoji: '🐷', title: 'Savings Goals', desc: 'Dana darurat & impian', tone: 'rose' },
  { href: '#/finance/neraca', emoji: '⚖️', title: 'Balance Sheet & P&L', desc: 'Kesehatan keuangan', tone: 'lavender' },
  { href: '#/finance/budget', emoji: '🎯', title: 'Budget vs Actual', desc: 'Rencana vs aktual', tone: 'butter' },
  { href: '#/finance/laporan-pemasukan', emoji: '📈', title: 'Income Report', desc: 'Per periode', tone: 'sky' },
  { href: '#/finance/tren', emoji: '📊', title: 'Trends', desc: 'Grafik pengeluaran & harga', tone: 'sky' },
  { href: '#/finance/laporan-pengeluaran', emoji: '📉', title: 'Expense Report', desc: 'Per periode', tone: 'rose' },
  { href: '#/finance/mutasi', emoji: '📜', title: 'Account Statement', desc: 'Mutasi per rekening', tone: 'lavender' },
  { href: '#/finance/import', emoji: '📥', title: 'Import Statement', desc: 'Upload mutasi bank (PDF/CSV/SS)', tone: 'peach' },
  { href: '#/finance/akun', emoji: '💳', title: 'Manage Accounts', desc: 'Tambah / atur tempat uang', tone: 'mint' },
];

export default {
  path: '/finance',
  title: 'Home Finance',
  render(el) {
    const period = fin.currentPeriod(); // mis. 25 Nov – 24 Des = periode Desember
    const month = period.month;
    const s = fin.summary(period);
    const b = fin.budgetVsActual(month);
    const pct = b.totalBudget ? Math.min(Math.round((b.totalSpent / b.totalBudget) * 100), 100) : 0;

    el.innerHTML = `
      ${pageHeader({ title: 'Home Finance', subtitle: `Periode ${period.label}`, emoji: '💰', tone: 'lavender' })}

      <section class="balance-card">
        <div class="balance-card__label"><span>Saldo kas, bank & e-wallet</span>${eyeButton({ light: true })}</div>
        <strong>${rupiah(s.cash)}</strong>
        <div class="balance-card__row">
          <div><small>⬆️ Pemasukan</small><b>${rupiahShort(s.income)}</b></div>
          <div><small>⬇️ Pengeluaran</small><b>${rupiahShort(s.expense)}</b></div>
          <div><small>💫 Selisih</small><b>${rupiahShort(s.net)}</b></div>
        </div>
        ${b.totalBudget ? `
        <div class="balance-card__budget">
          <div class="row between small"><span>Budget ${monthLabel(month)} terpakai</span><span>${pct}%</span></div>
          <div class="bar bar--light"><span style="width:${pct}%"></span></div>
        </div>` : ''}
      </section>

      <section class="menu-grid">
        ${MENUS.map(
          (m) => `
          <a class="menu-tile tone-${m.tone}" href="${m.href}">
            <span class="menu-tile__icon">${glyph(m.emoji)}</span>
            <span class="menu-tile__title">${m.title}</span>
            <span class="menu-tile__desc">${m.desc}</span>
          </a>`
        ).join('')}
      </section>
`;
  },
};
