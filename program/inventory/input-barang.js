/**
 * 1. Input Barang Inventory
 * Scan barcode → isi jumlah stok, kategori, kadaluarsa (bila makanan),
 * minimum stok, dan lokasi penyimpanan. Barcode yang sudah terdaftar
 * otomatis mengisi form dan stok akan ditambahkan.
 */
import { pageHeader, esc, options, formData, toast, confirmDialog } from '../../service/ui.service.js';
import { scanBarcode } from '../../service/barcode.service.js';
import * as inv from '../../service/inventory.service.js';
import { navigate } from '../../service/router.service.js';
import { number } from '../../service/format.service.js';
import { markReturn } from '../shared/item-card.js';

export default {
  path: '/inventory/input',
  title: 'Stock In',
  autoRefresh: false, // halaman form: jangan di-render ulang saat ada data baru
  render(el, params) {
    const editing = params.id ? inv.getItem(params.id) : null;
    let restockOf = null; // barang yang ditemukan lewat barcode
    // dibuka dari daftar (menu Inventory / Items by Location) → "Simpan & Lanjut" ke barang berikutnya,
    // dan setelah simpan kembali ke daftar asal di posisi barang tadi
    const from = editing ? (['lokasi', 'jenis'].includes(params.from) ? params.from : 'stok') : '';
    const hasList = Boolean(from);
    const order = from ? JSON.parse(sessionStorage.getItem(`${from}-order`) || '[]') : [];
    const pos = order.indexOf(editing?.id);
    const nextItem = pos >= 0 ? order.slice(pos + 1).map((id) => inv.getItem(id)).find(Boolean) : null;
    const backTo = { lokasi: '/inventory/lokasi', jenis: '/inventory/jenis' }[from] || '/inventory';
    const nextUrl = (id) => `/inventory/input?id=${id}&from=${from}`;

    el.innerHTML = `
      ${pageHeader({
        title: editing ? 'Edit Item' : 'Stock In',
        subtitle: editing ? 'Ubah data barang' : 'Scan barcode lalu lengkapi datanya',
        emoji: '📥',
        tone: 'mint',
        back: `#${editing ? backTo : '/inventory'}`,
      })}
      ${hasList && pos >= 0 ? `<p class="muted small center">Barang ${pos + 1} dari ${order.length}</p>` : ''}

      ${editing ? '' : `
      <button class="scan-cta tone-mint" data-scan>
        <span class="scan-cta__icon">📷</span>
        <span><strong>Scan Barcode</strong><small>Ketuk untuk membuka kamera</small></span>
      </button>`}

      <div class="notice tone-sky hidden" data-notice></div>

      <form class="card form" data-form autocomplete="off">
        <label class="field">
          <span>Barcode</span>
          <div class="row gap-sm">
            <input class="input" name="barcode" inputmode="numeric" placeholder="Kode barcode (opsional)" />
            <button type="button" class="btn btn--soft btn--icon" data-scan aria-label="Scan">📷</button>
          </div>
        </label>
        <label class="field">
          <span>Nama barang *</span>
          <input class="input" name="name" required placeholder="cth. Beras Pandan Wangi 5kg" />
        </label>
        <div class="grid-2">
          <label class="field">
            <span data-qty-label>${editing ? 'Jumlah stok' : 'Jumlah stok'} *</span>
            <input class="input" name="qty" type="number" inputmode="decimal" min="0" step="any" required value="1" />
          </label>
          <label class="field">
            <span>Satuan</span>
            <select class="input" name="unit">${options(inv.getUnits(), 'pcs')}</select>
          </label>
        </div>
        <label class="field" data-expiry>
          <span data-expiry-label>Tanggal kedaluwarsa 🍱</span>
          <input class="input" name="expiry" type="date" />
          <small class="muted hidden" data-expiry-old></small>
        </label>
        <label class="field">
          <span>Kategori</span>
          <select class="input" name="category">
            ${options(inv.getCategories(), 'Makanan', { valueKey: 'name', labelKey: (c) => `${c.emoji} ${c.name}` })}
          </select>
        </label>
        <label class="field">
          <span>Jenis barang <small class="muted">(opsional)</small></span>
          <input class="input" name="stockGroup" maxlength="60" placeholder="cth. Sabun Cuci Piring, Kantong Sampah" autocomplete="off" />
        </label>
        <div class="chips chips--wrap group-sugg" data-group-sugg></div>
        <small class="muted group-hint" data-group-hint>Untuk barang beda merek tapi sama kebutuhan. Minimum stok dihitung dari total semua merek dengan jenis yang sama.</small>
        <div class="grid-2">
          <label class="field">
            <span data-min-label>Minimum stok</span>
            <input class="input" name="minStock" type="number" inputmode="decimal" min="0" step="any" value="1" />
          </label>
          <label class="field">
            <span>Harga satuan (Rp)</span>
            <input class="input" name="price" type="number" inputmode="numeric" min="0" placeholder="opsional" />
          </label>
        </div>
        <label class="field">
          <span>Penempatan barang</span>
          <input class="input" name="location" list="loc-list" placeholder="cth. Dapur, Kulkas, Gudang" />
          <datalist id="loc-list">${options(inv.getLocations())}</datalist>
        </label>
        <div class="chips chips--wrap" data-loc-chips>
          ${inv.getLocations().map((l) => `<button type="button" class="chip" data-loc="${esc(l)}">${esc(inv.locationEmoji(l))} ${esc(l)}</button>`).join('')}
          <a class="chip chip--link" href="#/inventory/lokasi-atur?from=input">⚙️ Atur lokasi</a>
        </div>

        ${hasList
          ? `<div class="row gap-sm">
              <button class="btn btn--soft grow" type="submit" data-then="back">💾 Simpan</button>
              ${nextItem ? `<button class="btn btn--primary grow btn--wrap" type="submit" data-then="next">💾 Simpan & Lanjut ›</button>` : ''}
            </div>
            ${nextItem ? `<p class="muted small center">Berikutnya: <b>${esc(nextItem.name)}</b></p>` : '<p class="muted small center">Ini barang terakhir di daftar.</p>'}`
          : '<button class="btn btn--primary btn--block" type="submit">💾 Simpan Barang</button>'}
        ${editing ? `<button class="btn btn--danger-soft btn--block" type="button" data-delete>🗑️ Hapus Barang</button>` : ''}
      </form>`;

    const form = el.querySelector('[data-form]');
    const notice = el.querySelector('[data-notice]');
    const expiryField = el.querySelector('[data-expiry]');
    const qtyLabel = el.querySelector('[data-qty-label]');

    const toggleExpiry = () => expiryField.classList.toggle('hidden', !inv.isPerishable(form.category.value));
    form.category.addEventListener('change', toggleExpiry);

    const fill = (item) => {
      ['barcode', 'name', 'unit', 'category', 'expiry', 'minStock', 'location', 'price', 'stockGroup'].forEach((k) => {
        if (form[k] && item[k] != null) form[k].value = item[k] || '';
      });
      toggleExpiry();
      groupInfo();
    };

    // Info jenis barang: anggota lain, total stok & minimum gabungan
    const hint = el.querySelector('[data-group-hint]');
    const minLabel = el.querySelector('[data-min-label]');
    const defaultHint = hint.textContent;
    const groupInfo = () => {
      const g = form.stockGroup.value.trim();
      const self = editing?.id || restockOf?.id;
      const others = inv.groupMembers(g).filter((m) => m.id !== self);
      minLabel.textContent = others.length ? 'Minimum stok (total jenis)' : 'Minimum stok';
      const hasSugg = drawSugg();
      if (!g || !others.length) return (hint.textContent = !g ? defaultHint : hasSugg ? 'Ketuk jenis di atas bila sama supaya terhubung, atau lanjut ketik untuk jenis baru.' : 'Jenis baru. Pilih jenis yang sama di merek lain supaya terhubung.');
      const total = others.reduce((t, m) => t + (Number(m.qty) || 0), 0);
      hint.textContent = `✓ Terhubung dengan ${others.map((m) => m.name).join(', ')} (stok ${number(total)}). Minimum berlaku untuk total.`;
      if (!editing && !restockOf && form.minStock.value === '1') form.minStock.value = inv.groupMin(g) || 1;
    };

    // Saran jenis yang sudah ada: ketik "s" → muncul jenis berawalan S, lalu yang mengandung / mirip (typo)
    const sugg = el.querySelector('[data-group-sugg]');
    const norm = (v) => String(v || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const distance = (a, b) => {
      const d = Array.from({ length: b.length + 1 }, (_, j) => j);
      for (let i = 1; i <= a.length; i++) {
        let prev = d[0];
        d[0] = i;
        for (let j = 1; j <= b.length; j++) {
          const tmp = d[j];
          d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
          prev = tmp;
        }
      }
      return d[b.length];
    };
    const drawSugg = () => {
      const typed = norm(form.stockGroup.value);
      const all = inv.stockGroups();
      if (all.some((g) => norm(g) === typed) && typed) return (sugg.innerHTML = ''), false;
      const rank = (g) => {
        const n = norm(g);
        if (!typed) return 1;
        if (n.startsWith(typed)) return 0;
        if (n.split(' ').some((w) => w.startsWith(typed)) || n.includes(typed)) return 1;
        if (typed.length < 3) return -1;
        // typo: bandingkan dengan tiap kata & awalan sepanjang ketikan (±1 huruf)
        const limit = typed.length > 5 ? 2 : 1;
        const L = typed.length;
        const parts = [n, ...n.split(' '), ...[L - 1, L, L + 1].map((k) => n.slice(0, k))];
        return parts.some((x) => x && distance(typed, x) <= limit) ? 2 : -1;
      };
      const list = all.map((g) => [g, rank(g)]).filter(([, r]) => r >= 0).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).slice(0, 8);
      sugg.innerHTML = list.length
        ? `<small class="muted">${typed ? 'Jenis yang sudah ada:' : 'Pilih jenis yang sudah ada:'}</small>` +
          list.map(([g, r]) => `<button type="button" class="chip" data-pick-group="${esc(g)}">${r === 2 ? '≈ ' : ''}${esc(g)} <small>${inv.groupMembers(g).length}</small></button>`).join('')
        : '';
      sugg.querySelectorAll('[data-pick-group]').forEach((b) =>
        b.addEventListener('click', () => {
          form.stockGroup.value = b.dataset.pickGroup;
          groupInfo();
        })
      );
      return list.length > 0;
    };
    form.stockGroup.addEventListener('input', groupInfo);
    form.stockGroup.addEventListener('focus', () => {
      drawSugg();
      // geser ke tengah supaya saran tidak tertutup keyboard / tab bawah
      setTimeout(() => form.stockGroup.scrollIntoView({ block: 'center', behavior: 'smooth' }), 250);
    });
    drawSugg();
    // saat simpan: beda huruf besar/kecil atau spasi → pakai ejaan jenis yang sudah ada
    form.stockGroup.addEventListener('change', () => {
      const same = inv.stockGroups().find((g) => norm(g) === norm(form.stockGroup.value));
      if (same) form.stockGroup.value = same;
    });

    if (editing) {
      fill(editing);
      form.qty.value = editing.qty;
    }
    toggleExpiry();

    const lookup = (code) => {
      form.barcode.value = code;
      restockOf = inv.findByBarcode(code);
      if (restockOf) {
        fill(restockOf);
        form.qty.value = 1;
        // tanggal untuk stok yang baru dibeli; kosong = tanggal lama tetap dipakai
        form.expiry.value = '';
        el.querySelector('[data-expiry-label]').textContent = 'Kedaluwarsa stok baru 🍱';
        const old = el.querySelector('[data-expiry-old]');
        old.textContent = restockOf.expiry && restockOf.qty > 0 ? `Stok lama: ${restockOf.expiry.split('-').reverse().join('/')} · kosongkan bila sama` : 'Kosongkan bila tidak ada tanggal';
        old.classList.remove('hidden');
        qtyLabel.textContent = 'Tambah stok sebanyak *';
        notice.innerHTML = `✨ <strong>${esc(restockOf.name)}</strong> sudah terdaftar (stok ${number(restockOf.qty)} ${esc(restockOf.unit)}). Isi jumlah yang ingin ditambahkan.`;
        notice.classList.remove('hidden');
      } else {
        qtyLabel.textContent = 'Jumlah stok *';
        notice.innerHTML = `🆕 Barcode baru. Lengkapi data barangnya ya.`;
        notice.classList.remove('hidden');
        form.name.focus();
      }
    };

    el.querySelectorAll('[data-scan]').forEach((b) =>
      b.addEventListener('click', async () => {
        const code = await scanBarcode({ title: 'Scan Barang Masuk' });
        if (code) lookup(code);
      })
    );
    form.barcode.addEventListener('change', () => !editing && form.barcode.value && lookup(form.barcode.value.trim()));

    el.querySelectorAll('[data-loc]').forEach((c) =>
      c.addEventListener('click', () => {
        form.location.value = c.dataset.loc;
        el.querySelectorAll('[data-loc]').forEach((x) => x.classList.toggle('chip--on', x === c));
      })
    );

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = formData(form);
      if (editing) data.id = editing.id;
      try {
        const { item, mode } = inv.saveItem(data);
        const msg = { created: 'Barang baru tersimpan', restocked: `Stok ${item.name} jadi ${number(item.qty)}`, updated: 'Perubahan tersimpan' }[mode];
        toast(`✅ ${msg}`);
        if (editing && e.submitter?.dataset.then === 'next' && nextItem) navigate(nextUrl(nextItem.id));
        else if (editing) {
          markReturn(editing.id);
          navigate(backTo);
        }
        else {
          form.reset();
          restockOf = null;
          qtyLabel.textContent = 'Jumlah stok *';
          notice.classList.add('hidden');
          el.querySelector('[data-expiry-label]').textContent = 'Tanggal kedaluwarsa 🍱';
          el.querySelector('[data-expiry-old]').classList.add('hidden');
          toggleExpiry();
          groupInfo();
        }
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    el.querySelector('[data-delete]')?.addEventListener('click', async () => {
      if (await confirmDialog(`Hapus "${editing.name}" dari inventory?`, { okText: 'Hapus', danger: true })) {
        inv.deleteItem(editing.id);
        toast('Barang dihapus');
        navigate(nextItem ? nextUrl(nextItem.id) : backTo);
      }
    });
  },
};
