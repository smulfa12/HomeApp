// Import Statement: membaca nominal, tanggal, CSV & teks mutasi bank.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, findDate, parseCsv, parseStatementText } from '../service/statement.service.js';

test('parseMoney: format rupiah, ribuan, sen & tanda minus', () => {
  assert.equal(parseMoney('Rp 1.250.000'), 1250000);
  assert.equal(parseMoney('1,250,000.00'), 1250000);
  assert.equal(parseMoney('12.345,67'), 12345); // sen dibuang
  assert.equal(parseMoney('-50.000'), -50000);
  assert.equal(parseMoney('(75.000)'), -75000);
  assert.equal(parseMoney('abc'), null);
  assert.equal(parseMoney(''), null);
});

test('findDate: berbagai format tanggal', () => {
  assert.equal(findDate('05/03/2026').iso, '2026-03-05');
  assert.equal(findDate('5 Mar 2026').iso, '2026-03-05');
  const noYear = findDate('12 Jan', 2025);
  assert.equal(noYear.iso, '2025-01-12');
  assert.equal(noYear.noYear, true);
  assert.equal(findDate('tidak ada tanggal'), null);
});

test('parseCsv: kolom Debet / Kredit dikenali otomatis', () => {
  const rows = parseCsv('Tanggal;Keterangan;Debet;Kredit;Saldo\n01/03/2026;Indomaret;25.000;;1.000.000\n02/03/2026;Gaji;;5.000.000;6.000.000');
  assert.deepEqual(rows, [
    { date: '2026-03-01', desc: 'Indomaret', amount: 25000, dir: 'out', balance: 1000000 },
    { date: '2026-03-02', desc: 'Gaji', amount: 5000000, dir: 'in', balance: 6000000 },
  ]);
});

test('parseStatementText: keterangan lanjutan & DB/CR', () => {
  const rows = parseStatementText('03/03/2026 TRSF E-BANKING DB\nKE ANDI\n150.000,00 DB\n04/03/2026 SETORAN TUNAI 200.000,00 CR');
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].date, rows[0].amount, rows[0].dir], ['2026-03-03', 150000, 'out']);
  assert.match(rows[0].desc, /KE ANDI/);
  assert.deepEqual([rows[1].date, rows[1].amount, rows[1].dir], ['2026-03-04', 200000, 'in']);
});
