// Calendar: prediksi siklus dari riwayat.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearAll } from '../service/storage.service.js';
import * as h from '../service/health.service.js';

beforeEach(() => clearAll({ silent: true }));

test('tanpa riwayat: tidak ada prediksi, pakai pengaturan awal', () => {
  assert.deepEqual(h.predictions(), []);
  assert.equal(h.stats().fromHistory, false);
});

test('rata-rata siklus dari riwayat & prediksi berikutnya', () => {
  h.savePeriod({ startDate: '2026-01-01', endDate: '2026-01-05' });
  h.savePeriod({ startDate: '2026-01-29', endDate: '2026-02-02' }); // 28 hari
  h.savePeriod({ startDate: '2026-02-28', endDate: '2026-03-04' }); // 30 hari
  const s = h.stats();
  assert.equal(s.cycleLength, 29);
  assert.equal(s.periodLength, 5);
  assert.equal(s.fromHistory, true);
  const [next] = h.predictions(1);
  assert.equal(next.start, '2026-03-29');
  assert.equal(next.end, '2026-04-02');
  assert.equal(next.ovulation, '2026-03-15');
  assert.equal(h.dayStatus('2026-03-01'), 'period');
  assert.equal(h.dayStatus('2026-03-30'), 'predicted');
  assert.equal(h.dayStatus('2026-03-15'), 'ovulation');
  assert.equal(h.dayStatus('2026-03-12'), 'fertile');
});

test('jarak tidak wajar (< 15 atau > 60 hari) diabaikan', () => {
  h.savePeriod({ startDate: '2026-01-01', endDate: '2026-01-05' });
  h.savePeriod({ startDate: '2026-01-10', endDate: '2026-01-11' }); // 9 hari: bercak, bukan siklus
  assert.equal(h.stats().cycleCount, 0);
});

test('addDays / diffDays melewati akhir bulan & tahun kabisat', () => {
  assert.equal(h.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(h.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(h.diffDays('2026-01-01', '2026-03-01'), 59);
});
