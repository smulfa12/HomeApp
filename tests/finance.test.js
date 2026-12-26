// Finance: saldo akun aset & hutang, transfer, tagihan berulang.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearAll } from '../service/storage.service.js';
import * as fin from '../service/finance.service.js';
import * as bill from '../service/bill.service.js';
import { thisMonth, addMonths } from '../service/format.service.js';

beforeEach(() => clearAll({ silent: true }));

test('saldo aset: saldo awal + pemasukan − pengeluaran ± transfer', () => {
  const bank = fin.saveAccount({ name: 'Bank', type: 'asset', group: 'Bank', opening: 1_000_000 });
  const cash = fin.saveAccount({ name: 'Tunai', type: 'asset', group: 'Kas / Tunai', opening: 0 });
  fin.addTransaction({ type: 'income', amount: 500_000, category: 'Gaji', accountId: bank.id, date: '2026-03-01' });
  fin.addTransaction({ type: 'expense', amount: 200_000, category: 'Makan', accountId: bank.id, date: '2026-03-02' });
  fin.addTransfer({ fromId: bank.id, toId: cash.id, amount: 100_000, date: '2026-03-03' });
  assert.equal(fin.accountBalance(fin.getAccount(bank.id)), 1_200_000);
  assert.equal(fin.accountBalance(fin.getAccount(cash.id)), 100_000);
  assert.equal(fin.accountBalance(fin.getAccount(bank.id), '2026-03-01'), 1_500_000, 'saldo per tanggal');
});

test('saldo hutang: belanja kartu menambah, pembayaran mengurangi', () => {
  const bank = fin.saveAccount({ name: 'Bank', type: 'asset', group: 'Bank', opening: 5_000_000 });
  const cc = fin.saveAccount({ name: 'Kartu Kredit', type: 'liability', group: 'Kartu Kredit', opening: 1_000_000 });
  fin.addTransaction({ type: 'expense', amount: 300_000, category: 'Belanja', accountId: cc.id, date: '2026-03-01' });
  fin.addTransfer({ fromId: bank.id, toId: cc.id, amount: 800_000, date: '2026-03-05' });
  assert.equal(fin.accountBalance(fin.getAccount(cc.id)), 500_000);
  assert.equal(fin.accountBalance(fin.getAccount(bank.id)), 4_200_000);
});

test('tagihan: interval bulan, tanggal 31 di bulan pendek, status lunas', () => {
  const b = { startMonth: '2026-01', intervalMonths: 3, dueDay: 31 };
  assert.deepEqual(['2026-01', '2026-02', '2026-04', '2026-07'].map((m) => bill.isDueIn(b, m)), [true, false, true, true]);
  assert.equal(bill.isDueIn(b, '2025-10'), false, 'sebelum mulai tidak ditagih');
  assert.equal(bill.dueDate(b, '2026-02'), '2026-02-28');
  assert.equal(bill.dueDate(b, '2028-02'), '2028-02-29');

  const bank = fin.saveAccount({ name: 'Bank', type: 'asset', group: 'Bank', opening: 1_000_000 });
  const saved = bill.saveBill({ name: 'Listrik', amount: 300_000, dueDay: 1, startMonth: addMonths(thisMonth(), -1), intervalMonths: 1 });
  const month = thisMonth();
  assert.notEqual(bill.status(bill.getBill(saved.id), month), 'paid');
  bill.pay(saved.id, month, { amount: 300_000, accountId: bank.id, date: `${month}-01` });
  assert.equal(bill.status(bill.getBill(saved.id), month), 'paid');
  assert.equal(fin.accountBalance(fin.getAccount(bank.id)), 700_000);
  // transaksi pembayaran dihapus → tagihan kembali belum lunas
  fin.deleteTransaction(bill.getBill(saved.id).paid[month].tx);
  assert.notEqual(bill.status(bill.getBill(saved.id), month), 'paid');
});
