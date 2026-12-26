/**
 * 3. Stock Opname
 * Hitung ulang stok fisik sebelum belanja. Selisih otomatis disesuaikan.
 * Dihitung per lokasi: tiap "Simpan" menandai lokasi selesai & pindah ke lokasi
 * berikutnya. Daftar belanja baru dibuka setelah SEMUA lokasi selesai
 * (progres disimpan per hari, jadi boleh ditinggal lalu dilanjutkan).
 */
import { pageHeader, esc, toast, emptyState, bindMoneyInput } from '../../service/ui.service.js';
import { scanBarcode } from '../../service/barcode.service.js';
import * as inv from '../../service/inventory.service.js';
import { dateLabel, number, parseNumber, today } from '../../service/format.service.js';
import { navigate } from '../../service/router.service.js';

const PROGRESS_KEY = 'rumahku-opname-progress';
function readProgress() {
  try {
    const p = JSON.parse(localStorage.getItem(PROGRESS_KEY));
    if (p?.date === today() && Array.isArray(p.done)) return p.done;
  } catch { /* abaikan */ }
  return [];
}
const saveProgress = (done) => localStorage.setItem(PROGRESS_KEY, JSON.stringify({ date: today(), done }));
const clearProgress = () => localStorage.removeItem(PROGRESS_KEY);

export default {
  path: '/inventory/opname',
  title: 'Stock Count',
  autoRefresh: false, // halaman form: jangan di-render ulang saat ada data baru
  render(el) {
    let items = inv.listItems();
    let counts = {};
    let prices = {}; // harga satuan baru (diisi bila harganya berubah)
    let done = readProgress();
    let filter = 'Semua';
    const last = inv.lastOpnameDate();

    if (!items.length) {
      el.innerHTML = `${pageHeader({ title: 'Stock Count', emoji: '📋', tone: 'sky', back: '#/inventory' })}
        <div class="card">${emptyState('📦', 'Belum ada barang', 'Tambahkan barang dulu sebelum stock opname.', `<a class="btn btn--primary" href="#/inventory/input">Input Barang</a>`)}</div>`;
      return;
    }

    const locations = ['Semua', ...new Set(items.map((i) => i.location || 'Belum ditentukan'))];
    const places = locations.slice(1);
    done = done.filter((l) => places.includes(l));
    const remaining = () => places.filter((l) => !done.includes(l));
    // lebih dari satu lokasi → mulai dari lokasi pertama yang belum dihitung
    if (places.length > 1) filter = remaining()[0] || places[0];

    el.innerHTML = `
      ${pageHeader({ title: 'Stock Count', subtitle: last ? `Terakhir: ${dateLabel(last)}` : 'Hitung stok fisik sebelum belanja', emoji: '📋', tone: 'sky', back: '#/inventory' })}

      <div class="notice tone-sky">💡 Isi jumlah fisik barang. Biarkan kosong jika sama dengan sistem. Harga satuan juga bisa diperbarui sekalian.</div>

      <div class="row gap-sm sticky-tools">
        <button class="btn btn--soft grow" data-scan>📷 Scan untuk cari</button>
      </div>
      <div class="chips" data-filter></div>
      ${places.length > 1 ? `<div class="opname-progress" data-progress></div>` : ''}

      <div class="list" data-list></div>

      <div class="bottom-bar">
        <div><small class="muted">Barang berubah</small><strong data-changed>0</strong> <small class="muted" data-price-changed></small></div>
        <button class="btn btn--sky" data-save>Simpan</button>
      </div>`;

    const list = el.querySelector('[data-list]');
    const changedEl = el.querySelector('[data-changed]');

    const priceChanges = () => Object.entries(prices).filter(([id, v]) => v > 0 && v !== Number(inv.getItem(id)?.price || 0));
    const updateChanged = () => {
      changedEl.textContent = Object.entries(counts).filter(([id, v]) => v !== '' && Number(v) !== inv.getItem(id)?.qty).length;
      const n = priceChanges().length;
      el.querySelector('[data-price-changed]').textContent = n ? `· ${n} harga` : '';
    };

    const drawChips = () => {
      el.querySelector('[data-filter]').innerHTML = locations
        .map((l) => `<button class="chip ${l === filter ? 'chip--on' : ''}" data-loc="${esc(l)}">${done.includes(l) ? '✓ ' : ''}${esc(l)}</button>`)
        .join('');
      el.querySelectorAll('[data-loc]').forEach((c) =>
        c.addEventListener('click', () => {
          filter = c.dataset.loc;
          drawChips();
          renderList();
        })
      );
      const prog = el.querySelector('[data-progress]');
      if (prog) {
        prog.innerHTML = `<span>📍 Lokasi selesai <b>${done.length}/${places.length}</b></span>
          ${done.length ? '<button class="link small" data-finish>Akhiri hitung ›</button>' : ''}`;
        prog.querySelector('[data-finish]')?.addEventListener('click', () => finish(0, 0));
      }
      const left = remaining().filter((l) => l !== filter);
      el.querySelector('[data-save]').textContent = filter === 'Semua' || !left.length ? 'Simpan & Selesai' : `Simpan & lanjut ${left[0]} ›`;
    };

    const finish = (changed, priced) => {
      clearProgress();
      const low = inv.shoppingList().length;
      if (changed || priced) toast(`✅ Stock count selesai (${changed} barang disesuaikan${priced ? `, ${priced} harga diperbarui` : ''})`);
      else toast('✅ Stock count selesai');
      navigate(low ? '/inventory/belanja' : '/inventory');
    };

    const renderList = () => {
      const rows = items.filter((i) => filter === 'Semua' || (i.location || 'Belum ditentukan') === filter);
      list.innerHTML = rows
        .map(
          (i) => `
        <div class="opname-row" data-row="${i.id}">
          <div class="grow">
            <div class="item-card__title">${esc(i.name)}</div>
            <div class="muted small">Sistem: <strong>${number(i.qty)} ${esc(i.unit)}</strong> · min ${number(i.minStock)}${i.location ? ` · 📍${esc(i.location)}` : ''}</div>
          </div>
          <input class="input input--qty" type="number" inputmode="decimal" min="0" step="any" placeholder="${i.qty}"
                 value="${counts[i.id] ?? ''}" data-count="${i.id}" aria-label="Jumlah fisik ${esc(i.name)}" />
          <label class="opname-price"><span>Harga / ${esc(i.unit)}</span>
            <div class="money money--sm"><span>Rp</span><input data-oprice="${i.id}" inputmode="numeric" placeholder="belum ada"
              value="${(prices[i.id] ?? i.price) ? Number(prices[i.id] ?? i.price).toLocaleString('id-ID') : ''}" aria-label="Harga satuan ${esc(i.name)}" /></div>
          </label>
        </div>`
        )
        .join('');
      list.querySelectorAll('[data-count]').forEach((input) =>
        input.addEventListener('input', () => {
          counts[input.dataset.count] = input.value;
          const item = inv.getItem(input.dataset.count);
          input.classList.toggle('input--diff', input.value !== '' && Number(input.value) !== item.qty);
          updateChanged();
        })
      );
      list.querySelectorAll('[data-oprice]').forEach((input) => {
        bindMoneyInput(input);
        input.addEventListener('input', () => {
          const id = input.dataset.oprice;
          prices[id] = parseNumber(input.value);
          input.closest('.money').classList.toggle('money--diff', prices[id] > 0 && prices[id] !== Number(inv.getItem(id)?.price || 0));
          updateChanged();
        });
      });
    };


    el.querySelector('[data-scan]').addEventListener('click', async () => {
      const code = await scanBarcode({ title: 'Scan untuk Opname' });
      if (!code) return;
      const item = inv.findByBarcode(code);
      if (!item) return toast('Barcode belum terdaftar', 'warn');
      filter = item.location || 'Belum ditentukan';
      drawChips();
      renderList();
      const input = list.querySelector(`[data-count="${item.id}"]`);
      input.scrollIntoView({ behavior: 'smooth', block: 'center' });
      input.closest('.opname-row').classList.add('flash');
      input.focus();
    });

    let total = { changed: 0, priced: 0 };
    el.querySelector('[data-save]').addEventListener('click', () => {
      const changed = inv.applyOpname(counts);
      const priced = priceChanges();
      priced.forEach(([id, price]) => inv.updateItemPrice(id, price));
      total = { changed: total.changed + changed, priced: total.priced + priced.length };
      done = filter === 'Semua' ? [...places] : [...new Set([...done, filter])];
      const next = remaining()[0];
      if (!next) return finish(total.changed, total.priced);
      // lokasi ini selesai → lanjut ke lokasi berikutnya (belum ke daftar belanja)
      saveProgress(done);
      toast(`✅ ${filter} selesai${changed ? ` (${changed} disesuaikan)` : ''} · lanjut ${next}`);
      items = inv.listItems();
      counts = {};
      prices = {};
      filter = next;
      updateChanged();
      drawChips();
      renderList();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    drawChips();
    renderList();
  },
};
