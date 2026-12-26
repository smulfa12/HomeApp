// Inventory: stok minimum, jenis barang (beberapa merek = satu kebutuhan), daftar belanja.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearAll } from '../service/storage.service.js';
import * as inv from '../service/inventory.service.js';

beforeEach(() => clearAll({ silent: true }));
const item = (name, qty, extra = {}) => inv.saveItem({ name, qty, unit: 'pcs', category: 'Kebersihan', location: 'Gudang', minStock: 1, ...extra }).item;

test('barang tanpa jenis: masuk daftar belanja bila di bawah minimum', () => {
  item('Sabun A', 0, { minStock: 2 });
  item('Sabun B', 5, { minStock: 2 });
  const list = inv.shoppingList();
  assert.deepEqual(list.map((i) => [i.name, i.needed]), [['Sabun A', 2]]);
});

test('jenis barang: merek A habis tapi merek B masih ada → tidak perlu belanja', () => {
  const a = item('Kantong Sampah A', 0, { stockGroup: 'Kantong sampah' });
  item('Kantong Sampah B', 3, { stockGroup: '  kantong   SAMPAH ' }); // beda huruf & spasi = jenis sama
  assert.equal(inv.shoppingList().length, 0);
  assert.equal(inv.isLow(inv.getItem(a.id)), false);
  assert.equal(inv.groupMembers('KANTONG SAMPAH').length, 2);
});

test('jenis barang habis semua: satu baris, saran merek termurah, min = terbesar', () => {
  item('Deterjen Mahal', 0, { stockGroup: 'Deterjen', price: 40_000, minStock: 1 });
  item('Deterjen Murah', 1, { stockGroup: 'Deterjen', price: 25_000, minStock: 3 });
  const list = inv.shoppingList();
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Deterjen Murah');
  assert.equal(list[0].minStock, 3);
  assert.equal(list[0].needed, 2);
  assert.deepEqual(list[0].alts, ['Deterjen Mahal']);
  assert.equal(list[0].memberIds.length, 2);
});

test('jenis dengan satu anggota diperlakukan seperti barang biasa', () => {
  item('Tisu', 0, { stockGroup: 'Tisu', minStock: 2 });
  const [row] = inv.shoppingList();
  assert.equal(row.name, 'Tisu');
  assert.equal(row.group, undefined);
});

test('renameGroup: menggabungkan ke jenis yang sudah ada', () => {
  item('Sabun 1', 1, { stockGroup: 'Sabun Mandi' });
  item('Sabun 2', 1, { stockGroup: 'Sabun Mandi' });
  item('Sabun 3', 1, { stockGroup: 'Sabun mandii' }); // typo
  inv.renameGroup('Sabun mandii', 'Sabun Mandi');
  assert.equal(inv.groupMembers('sabun mandi').length, 3);
});

test('restock lewat barcode: kedaluwarsa kosong / lebih lama → tanggal lama tetap', () => {
  const it = item('Susu', 1, { barcode: '899001', expiry: '2030-01-10', category: 'Makanan' });
  const r = inv.saveItem({ name: 'Susu', qty: 2, barcode: '899001', category: 'Makanan', expiry: '' });
  assert.equal(r.mode, 'restocked');
  assert.equal(inv.getItem(it.id).qty, 3);
  assert.equal(inv.getItem(it.id).expiry, '2030-01-10');
  inv.saveItem({ name: 'Susu', qty: 1, barcode: '899001', category: 'Makanan', expiry: '2030-06-01' });
  assert.equal(inv.getItem(it.id).expiry, '2030-01-10', 'stok lama lebih dulu basi → tetap diingatkan');
});

test('updateExpiryAfterRestock: stok lama habis → pakai tanggal baru', () => {
  const it = item('Roti', 0, { expiry: '2030-01-10', category: 'Makanan' });
  inv.stockIn(it.id, 1);
  inv.updateExpiryAfterRestock(it.id, '2030-02-01', 0);
  assert.equal(inv.getItem(it.id).expiry, '2030-02-01');
});
