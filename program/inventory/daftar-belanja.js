/**
 * 4. Daftar Belanja
 * Semua barang dengan stok < minimum stok. Centang = masukkan ke keranjang
 * Mode Belanja (stok bertambah & pengeluaran dicatat saat "Selesai & Bayar").
 * Bisa dibagikan via WhatsApp.
 */
import { esc, toast, emptyState, openSheet, bindMoneyInput } from '../../service/ui.service.js';
import * as inv from '../../service/inventory.service.js';
import * as shop from '../../service/shopping.service.js';
import { number, rupiah, dateLabel, today, parseNumber } from '../../service/format.service.js';
import { inventoryTabs, openScanSheet } from '../shared/section.js';

export default {
  path: '/inventory/belanja',
  title: 'Shopping List',
  render(el) {
    const draw = () => {
      const list = inv.shoppingList();
      const cost = (i) => i.needed * (i.price || 0);
      const estimate = list.reduce((s, i) => s + cost(i), 0);
      const noPrice = list.filter((i) => !i.price).length;
      const byCat = {};
      list.forEach((i) => (byCat[i.category] ||= []).push(i));

      el.innerHTML = `
        <header class="page-head tone-mint">
          <div class="page-head__text"><h1>Inventory</h1><p>Belanja: stok di bawah minimum</p></div>
          <button class="head-action" data-scan><b>＋</b>Scan</button>
        </header>
        ${inventoryTabs('belanja', { lowStock: list.length })}
        <div class="row gap-sm">
          <a class="btn btn--primary grow" href="#/inventory/mode-belanja">🛍️ Mulai belanja${shop.sessionCount() ? ` (${shop.sessionCount()})` : ''}</a>
          <a class="btn btn--soft grow" href="#/inventory/riwayat-belanja">🧾 Riwayat</a>
        </div>
        ${
          !list.length
            ? `<div class="card">${emptyState('🎉', 'Semua stok aman!', 'Tidak ada barang di bawah minimum stok.', `<a class="btn btn--soft" href="#/inventory/opname">Lakukan Stock Opname</a>`)}</div>`
            : `
          <section class="stat-row">
            <div class="stat tone-rose"><span>Perlu dibeli</span><strong>${list.length}</strong></div>
            <div class="stat tone-butter"><span>Estimasi biaya</span><strong class="small-num">${estimate ? rupiah(estimate) : '-'}</strong></div>
          </section>
          ${noPrice ? `<p class="muted small">💡 ${noPrice} barang belum ada harganya, jadi belum masuk estimasi. Ketuk <b>+ harga</b> untuk mengisi.</p>` : ''}
          <div class="row gap-sm">
            <button class="btn btn--soft grow" data-share>💬 Kirim ke WhatsApp</button>
            <button class="btn btn--soft grow" data-copy>📋 Salin</button>
          </div>
          ${Object.entries(byCat)
            .map(
              ([cat, rows]) => `
            <section class="card">
              <div class="card__head"><h2>${inv.categoryInfo(cat).emoji} ${esc(cat)}</h2><span class="muted small">${rows.length} barang${rows.some((i) => i.price) ? ` · ≈ ${rupiah(rows.reduce((t, i) => t + cost(i), 0))}` : ''}</span></div>
              <ul class="check-list">
                ${rows
                  .map(
                    (i) => `
                  <li>
                    <button class="check" data-buy="${i.id}" aria-label="Tandai ${esc(i.name)} sudah dibeli"></button>
                    <div class="grow">
                      <div class="item-card__title">${i.group ? `🔗 ${esc(i.group)}` : esc(i.name)}</div>
                      ${i.group ? `<div class="small">Saran: <b>${esc(i.name)}</b>${i.alts.length ? ` <span class="muted">· atau ${esc(i.alts.join(' / '))}</span>` : ''}</div>` : ''}
                      <div class="muted small">${i.group ? 'Total semua merek' : 'Sisa'} ${number(i.qty)} / min ${number(i.minStock)} ${esc(i.unit)}${i.location && !i.group ? ` · 📍${esc(i.location)}` : ''}</div>
                      ${i.price
                        ? `<button class="buy-cost" data-price="${i.id}">≈ <b>${rupiah(cost(i))}</b> <small>(@ ${rupiah(i.price)})</small></button>`
                        : `<button class="buy-cost buy-cost--empty" data-price="${i.id}">+ harga</button>`}
                    </div>
                    <div class="buy-qty"><small>beli</small><strong>${number(i.needed)}</strong><small>${esc(i.unit)}</small></div>
                  </li>`
                  )
                  .join('')}
              </ul>
            </section>`
            )
            .join('')}
          <p class="muted small center">Centang ✓ barang yang sudah diambil → masuk keranjang Shopping Mode. Stok bertambah saat “Selesai & Bayar”.</p>`
        }`;

      const text = () =>
        `🛒 *Shopping List* (${dateLabel(today())})\n\n` +
        list.map((i, n) => `${n + 1}. ${i.group ? `${i.group} (${[i.name, ...i.alts].join(' / ')})` : i.name} — ${number(i.needed)} ${i.unit}${i.price ? ` (≈ ${rupiah(cost(i))})` : ''}`).join('\n') +
        (estimate ? `\n\nEstimasi: ${rupiah(estimate)}` : '');

      el.querySelector('[data-scan]').addEventListener('click', openScanSheet);
      el.querySelector('[data-share]')?.addEventListener('click', () => {
        window.open(`https://wa.me/?text=${encodeURIComponent(text())}`, '_blank');
      });
      el.querySelector('[data-copy]')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(text());
          toast('📋 Daftar belanja disalin');
        } catch {
          toast('Gagal menyalin', 'error');
        }
      });
      // Isi / ubah harga satuan → estimasi langsung diperbarui
      el.querySelectorAll('[data-price]').forEach((b) =>
        b.addEventListener('click', () => {
          const item = list.find((i) => i.id === b.dataset.price);
          const sheet = openSheet({
            title: `🏷️ Harga ${item.name}`,
            body: `<form class="form" data-pf autocomplete="off">
                <label class="field"><span>Harga per ${esc(item.unit)}</span>
                  <div class="money tone-butter"><span>Rp</span><input name="price" inputmode="numeric" placeholder="0" value="${item.price ? Number(item.price).toLocaleString('id-ID') : ''}" /></div>
                </label>
                <p class="muted small">Perlu dibeli ${number(item.needed)} ${esc(item.unit)}.</p>
                <button class="btn btn--primary btn--block" type="submit">💾 Simpan Harga</button>
              </form>`,
          });
          const f = sheet.el.querySelector('[data-pf]');
          bindMoneyInput(f.price);
          f.price.focus();
          f.addEventListener('submit', (e) => {
            e.preventDefault();
            const price = parseNumber(f.price.value);
            if (!(price > 0)) return toast('Isi harganya dulu', 'error');
            inv.updateItemPrice(item.id, price);
            sheet.close();
            toast(`🏷️ Harga ${item.name} disimpan`);
            draw();
          });
        })
      );

      // Centang = masuk / keluar keranjang Mode Belanja
      const inCart = new Set(shop.getSession().items.map((i) => i.itemId));
      const cartId = (item) => (item.memberIds || [item.id]).find((id) => inCart.has(id)); // kelompok: merek mana pun
      el.querySelectorAll('[data-buy]').forEach((b) => {
        const item = list.find((i) => i.id === b.dataset.buy);
        b.classList.toggle('check--on', Boolean(cartId(item)));
        b.addEventListener('click', () => {
          if (cartId(item)) {
            shop.removeFromSession(cartId(item));
            toast(`↩️ ${item.name} dikeluarkan dari keranjang`);
          } else {
            shop.addToSession(item, item.needed);
            toast(`🛒 ${item.name} ×${number(item.needed)} masuk keranjang`);
          }
          draw();
        });
      });

      // Mulai / lanjutkan Mode Belanja
      const s = shop.getSession();
      const bar = document.createElement('div');
      bar.className = 'bottom-bar cart-bar';
      bar.innerHTML = s.items.length
        ? `<div><small class="muted">🛒 ${s.items.length} di keranjang</small><strong>${rupiah(shop.sessionTotal(s))}</strong></div>
           <a class="btn btn--peach" href="#/inventory/mode-belanja">🛍️ Lanjut Belanja</a>`
        : `<div><small class="muted">Sedang di toko?</small><strong>Shopping Mode</strong></div>
           <a class="btn btn--peach" href="#/inventory/mode-belanja">🛍️ Mulai Belanja</a>`;
      el.appendChild(bar);
    };
    draw();
  },
};
