/**
 * Menu Utama Inventory — tab Stok · Belanja · Resep, menggantikan 10 kotak menu.
 * Tab Stok: tombol Scan (masuk / keluar / mode belanja), "Perlu perhatian"
 * (Expiring Items + In Use digabung), lalu daftar barang dengan cari & filter lokasi
 * (pengganti Items by Location). Hitung stok, Per lokasi & Atur lokasi di atas
 * (tanpa harus scroll melewati semua barang).
 */
import { esc, emptyState } from '../../service/ui.service.js';
import * as inv from '../../service/inventory.service.js';
import { listActive, expiringSoon, status as inUseStatus } from '../../service/inuse.service.js';
import { itemCard, focusReturned } from '../shared/item-card.js';
import { inventoryTabs, openScanSheet } from '../shared/section.js';

export default {
  path: '/inventory',
  title: 'Inventory',
  render(el) {
    let q = sessionStorage.getItem('inv-q') || '';
    let loc = sessionStorage.getItem('inv-loc') || '';
    const s = inv.summary();
    const expiring = inv.expiringItems(3);
    const opened = expiringSoon(2);
    const inUse = listActive().length;
    const locations = inv.getLocations().filter((n) => inv.locationItemCount(n) > 0);
    if (loc && !locations.includes(loc)) loc = '';

    const attn = [
      ...expiring.map((i) => ({ name: i.name, sub: inv.expiryStatus(i).label, href: '#/inventory/kedaluwarsa', btn: 'Kelola' })),
      ...opened.map((r) => ({ name: `${r.name} (dibuka)`, sub: inUseStatus(r).label, href: '#/inventory/dipakai', btn: 'Pakai' })),
    ];

    el.innerHTML = `
      <header class="page-head tone-mint">
        <div class="page-head__text"><h1>Inventory</h1><p>${s.totalItems} barang · ${s.locations} lokasi</p></div>
        <button class="head-action" data-scan><b>＋</b>Scan</button>
      </header>
      ${inventoryTabs('stok', { lowStock: s.lowStock })}
      <div class="quick-links">
        <a href="#/inventory/opname"><span>📋</span>Hitung stok</a>
        <a href="#/inventory/lokasi"><span>🗂️</span>Per lokasi</a>
        <a href="#/inventory/jenis"><span>🔗</span>Per jenis</a>
        <a href="#/inventory/lokasi-atur"><span>📍</span>Atur lokasi</a>
      </div>

      <section class="card">
        <div class="card__head"><h2>Perlu perhatian</h2><span class="muted small">${attn.length ? `${attn.length} barang` : 'semua aman'}</span></div>
        ${attn.slice(0, 4).map((a) => `
          <div class="attn-row"><div><b>${esc(a.name)}</b><small class="text-warn">${esc(a.sub)}</small></div>
            <a class="btn btn--soft btn--sm" href="${a.href}">${a.btn}</a></div>`).join('')}
        ${attn.length ? '' : '<p class="muted small">Tidak ada yang hampir kedaluwarsa. 👍</p>'}
        <div class="link-row">
          <a href="#/inventory/kedaluwarsa">Kedaluwarsa (${s.expiring}) ›</a>
          <a href="#/inventory/dipakai">Sedang dipakai (${inUse}) ›</a>
        </div>
      </section>

      <input class="input" type="search" data-q placeholder="🔍 Cari barang / jenis…" value="${esc(q)}" aria-label="Cari barang" />
      ${locations.length > 1 ? `<div class="chips" data-locs>
        <button class="chip ${!loc ? 'chip--on' : ''}" data-loc="">Semua</button>
        ${locations.map((n) => `<button class="chip ${loc === n ? 'chip--on' : ''}" data-loc="${esc(n)}">${inv.locationEmoji(n)} ${esc(n)}</button>`).join('')}
      </div>` : ''}
      <div class="list" data-list></div>`;

    const drawList = () => {
      const needle = q.trim().toLowerCase();
      const rows = inv.listItems().filter((i) =>
        (!loc || (i.location || inv.NO_LOCATION) === loc) &&
        (!needle || [i.name, i.category, i.location, i.barcode, i.stockGroup].some((v) => String(v || '').toLowerCase().includes(needle)))
      );
      // urutan yang tampil → tombol "Simpan & Lanjut" di form edit
      sessionStorage.setItem('stok-order', JSON.stringify(rows.map((i) => i.id)));
      el.querySelector('[data-list]').innerHTML = rows.length
        ? rows.map((i) => itemCard(i, { href: `#/inventory/input?id=${i.id}&from=stok`, showLocation: !loc })).join('')
        : s.totalItems
          ? `<p class="muted small center">Tidak ada barang yang cocok.</p>`
          : `<div class="card">${emptyState('📦', 'Belum ada barang', 'Ketuk Scan untuk menambah barang pertama.')}</div>`;
    };
    drawList();
    focusReturned(el);

    el.querySelector('[data-scan]').addEventListener('click', openScanSheet);
    el.querySelector('[data-q]').addEventListener('input', (e) => {
      q = e.target.value;
      sessionStorage.setItem('inv-q', q);
      drawList();
    });
    el.querySelectorAll('[data-loc]').forEach((b) =>
      b.addEventListener('click', () => {
        loc = b.dataset.loc;
        sessionStorage.setItem('inv-loc', loc);
        el.querySelectorAll('[data-loc]').forEach((x) => x.classList.toggle('chip--on', x === b));
        drawList();
      })
    );
  },
};
