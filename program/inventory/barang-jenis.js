/**
 * Barang per Jenis
 * Barang beda merek dengan jenis yang sama (mis. Kantong Sampah merk A & B):
 * total stok vs minimum, merek-mereknya, dan ganti nama jenis (betulkan typo /
 * gabungkan dua jenis). Barang tanpa jenis di bagian akhir.
 */
import { pageHeader, esc, emptyState, openSheet, toast } from '../../service/ui.service.js';
import * as inv from '../../service/inventory.service.js';
import { number } from '../../service/format.service.js';
import { itemCard, focusReturned } from '../shared/item-card.js';

export default {
  path: '/inventory/jenis',
  title: 'Items by Type',
  render(el) {
    const draw = () => {
      const groups = inv.stockGroups().map((name) => ({ name, members: inv.groupMembers(name), st: inv.stockState(inv.groupMembers(name)[0]) }));
      const loose = inv.listItems().filter((i) => !i.stockGroup);
      let query = sessionStorage.getItem('jenis-q') || '';

      el.innerHTML = `
        ${pageHeader({ title: 'Items by Type', subtitle: `${groups.length} jenis barang`, emoji: '🔗', tone: 'lavender', back: '#/inventory' })}
        <p class="muted small">Jenis menghubungkan barang beda merek tapi sama kebutuhan. Minimum stok berlaku untuk total semua merek. Atur jenis di form barang.</p>
        <input class="input" type="search" data-q placeholder="🔍 Cari jenis / barang…" value="${esc(query)}" />
        <div class="card-stack" data-groups></div>`;

      const box = el.querySelector('[data-groups]');
      const drawList = () => {
        const needle = query.trim().toLowerCase();
        const hit = (txt) => !needle || String(txt || '').toLowerCase().includes(needle);
        const order = [];
        const cards = groups
          .filter((g) => hit(g.name) || g.members.some((m) => hit(m.name)))
          .map((g) => {
            const { qty, min } = g.st;
            const low = min > 0 && qty < min;
            const unit = g.members[0]?.unit || '';
            const units = [...new Set(g.members.map((m) => String(m.unit || '').trim().toLowerCase()).filter(Boolean))];
            order.push(...g.members.map((m) => m.id));
            return `
            <section class="card">
              <div class="card__head">
                <h2>🔗 ${esc(g.name)}</h2>
                <button class="link small" data-rename="${esc(g.name)}">✏️ Ganti nama</button>
              </div>
              <div class="type-total ${low ? 'type-total--low' : ''}">
                <span>Total ${g.members.length} merek</span>
                <b>${number(qty)}${min ? ` / min ${number(min)}` : ''} ${esc(unit)}</b>
                <span class="badge badge--${low ? 'warn' : 'ok'}">${low ? 'Perlu beli' : 'Aman'}</span>
              </div>
              ${units.length > 1 ? `<p class="small text-warn">⚠️ Satuan berbeda (${esc(units.join(', '))}). Samakan satuannya supaya total akurat.</p>` : ''}
              <div class="list">${g.members.map((i) => itemCard(i, { showGroup: false, href: `#/inventory/input?id=${i.id}&from=jenis` })).join('')}</div>
            </section>`;
          });
        const rest = loose.filter((i) => hit(i.name));
        order.push(...rest.map((i) => i.id));
        sessionStorage.setItem('jenis-order', JSON.stringify(order));
        box.innerHTML =
          (!groups.length
            ? `<div class="card">${emptyState('🔗', 'Belum ada jenis barang', 'Buka barang lalu isi "Jenis barang", mis. Kantong Sampah untuk merk A & B.')}</div>`
            : cards.join('') || '<p class="muted center">Tidak ada jenis yang cocok.</p>') +
          (rest.length
            ? `<section class="card"><div class="card__head"><h2>Tanpa jenis</h2><span class="muted small">${rest.length} barang</span></div>
                <div class="list">${rest.map((i) => itemCard(i, { showGroup: false, href: `#/inventory/input?id=${i.id}&from=jenis` })).join('')}</div></section>`
            : '');
        box.querySelectorAll('[data-rename]').forEach((b) => b.addEventListener('click', () => rename(b.dataset.rename)));
      };

      el.querySelector('[data-q]').addEventListener('input', (e) => {
        query = e.target.value;
        sessionStorage.setItem('jenis-q', query);
        drawList();
      });
      drawList();
    };

    const rename = (name) => {
      const others = inv.stockGroups().filter((g) => g !== name);
      const sheet = openSheet({
        title: `✏️ Ganti nama ${name}`,
        body: `<form class="form" data-rn autocomplete="off">
            <label class="field"><span>Nama jenis baru</span><input class="input" name="name" maxlength="60" value="${esc(name)}" /></label>
            ${others.length ? `<p class="muted small">Pilih jenis lain untuk <b>menggabungkan</b>:</p>
              <div class="chips chips--wrap">${others.map((g) => `<button type="button" class="chip" data-to="${esc(g)}">${esc(g)}</button>`).join('')}</div>` : ''}
            <p class="muted small">Kosongkan untuk melepas semua merek dari jenis ini.</p>
            <button class="btn btn--primary btn--block" type="submit">💾 Simpan</button>
          </form>`,
      });
      const f = sheet.el.querySelector('[data-rn]');
      f.querySelectorAll('[data-to]').forEach((b) => b.addEventListener('click', () => (f.name.value = b.dataset.to)));
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          const r = inv.renameGroup(name, f.name.value);
          sheet.close();
          toast(!r.name ? `${r.count} barang dilepas dari jenis` : r.merged ? `🔗 Digabung ke ${r.name}` : `✏️ Jenis diganti jadi ${r.name}`);
          draw();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    };

    draw();
    focusReturned(el);
  },
};
