// Home gaya Lucu: isi balon maskot untuk agenda hari ini.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mascotTalk } from '../service/agenda.service.js';
import { today } from '../service/format.service.js';

const at = (hm) => {
  const [h, m] = hm.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d;
};
const T = (id, time, extra = {}) => ({ id, title: `Kegiatan ${id}`, icon: '🎮', time, endTime: '', done: false, ...extra });
const talk = (o, hm) => mascotTalk({ date: today(), now: at(hm), ...o });

test('berikutnya + yang kelewat + nanti', () => {
  const r = talk({ tasks: [T('a', '05:30', { done: true }), T('b', '10:00', { endTime: '12:00' }), T('c', '16:00'), T('d', '21:45')] }, '15:32');
  assert.match(r.text, /Habis ini .*Kegiatan c.* jam <b>16\.00/);
  assert.match(r.text, /1 yang kelewat/);
  assert.deepEqual(r.primary, { kind: 'done', id: 'c', label: '✓ Sudah beres' });
  assert.deepEqual(r.late.map((t) => t.id), ['b']);
  assert.deepEqual(r.later.map((t) => t.id), ['d']); // yang kelewat tidak dobel di "Nanti"
});

test('sedang berlangsung didahulukan', () => {
  const r = talk({ tasks: [T('a', '15:00', { endTime: '17:00' }), T('b', '16:00')] }, '15:32');
  assert.match(r.text, /Sekarang waktunya .*Kegiatan a.*17\.00/);
  assert.equal(r.primary.id, 'a');
  assert.deepEqual(r.later.map((t) => t.id), ['b']);
});

test('hanya yang kelewat tersisa', () => {
  const r = talk({ tasks: [T('a', '08:00')] }, '15:00');
  assert.match(r.text, /^Hari ini ada <b>1 yang kelewat/);
  assert.equal(r.primary, null);
});

test('beres semua, malam: ajak ritual lalu jurnal', () => {
  const tasks = [T('a', '08:00', { done: true })];
  const slots = [{ key: 'malam', label: 'Ritual malam', icon: '🌙', short: 'Malam', p: { done: 2, total: 8 } }];
  assert.equal(talk({ tasks, slots, withCal: true }, '20:00').primary.kind, 'care');
  const j = talk({ tasks, withCal: true }, '20:00');
  assert.equal(j.primary.kind, 'journal');
  assert.equal(j.later.length, 0);
  assert.match(talk({ tasks, withCal: true, journal: { mood: 5 } }, '20:00').text, /beres semua/);
});

test('tanpa kegiatan, dan judul di-escape', () => {
  assert.equal(talk({}, '10:00').primary.kind, 'add');
  assert.equal(talk({ canAdd: false }, '10:00').primary, null);
  assert.ok(!talk({ tasks: [T('x', '', { title: '<img src=x>' })] }, '10:00').text.includes('<img'));
});
