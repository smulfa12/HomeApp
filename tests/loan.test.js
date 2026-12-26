// Loans: jadwal angsuran anuitas, flat & bunga berjenjang.
import test from 'node:test';
import assert from 'node:assert/strict';
import { schedule, annuityPayment, rateAt, rowFor } from '../service/loan.service.js';

const base = { principal: 120_000_000, tenorMonths: 12, startMonth: '2026-01' };
const sum = (rows, k) => rows.reduce((s, r) => s + r[k], 0);

test('annuityPayment: rumus anuitas & bunga 0%', () => {
  assert.equal(Math.round(annuityPayment(120_000_000, 12, 12)), 10_661_855);
  assert.equal(annuityPayment(1_200_000, 0, 12), 100_000);
  assert.equal(annuityPayment(1_000, 10, 0), 0);
});

test('anuitas: cicilan rata, pokok lunas tepat, saldo akhir 0', () => {
  const rows = schedule({ ...base, method: 'annuity', rates: [{ from: 1, rate: 12 }] });
  assert.equal(rows.length, 12);
  assert.equal(rows[0].interest, 1_200_000);
  assert.equal(rows[0].payment, 10_661_855);
  assert.equal(sum(rows, 'principal'), base.principal);
  assert.equal(rows.at(-1).balance, 0);
  assert.ok(rows.every((r) => Math.abs(r.payment - 10_661_855) <= 5), 'selisih pembulatan maks. beberapa rupiah');
  assert.deepEqual([rows[0].month, rows.at(-1).month], ['2026-01', '2026-12']);
});

test('flat: bunga tetap dari pokok awal', () => {
  const rows = schedule({ ...base, method: 'flat', rates: [{ from: 1, rate: 6 }] });
  assert.ok(rows.every((r) => r.interest === 600_000));
  assert.equal(sum(rows, 'principal'), base.principal);
  assert.equal(rows.at(-1).balance, 0);
});

test('bunga berjenjang (fix lalu floating): cicilan dihitung ulang saat bunga berubah', () => {
  const loan = { ...base, method: 'annuity', rates: [{ from: 1, rate: 5 }, { from: 7, rate: 11 }] };
  assert.equal(rateAt(loan, 6), 5);
  assert.equal(rateAt(loan, 7), 11);
  const rows = schedule(loan);
  assert.ok(rows[6].payment > rows[5].payment, 'cicilan naik setelah bunga naik');
  assert.equal(sum(rows, 'principal'), base.principal);
  assert.equal(rows.at(-1).balance, 0);
});

test('rowFor: di luar masa cicilan → null', () => {
  const loan = { ...base, method: 'annuity', rates: [{ from: 1, rate: 12 }] };
  assert.equal(rowFor(loan, '2025-12'), null);
  assert.equal(rowFor(loan, '2026-03').no, 3);
  assert.equal(rowFor(loan, '2027-01'), null);
});
