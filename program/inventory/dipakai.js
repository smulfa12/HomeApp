/**
 * In Use — katalog barang yang sedang dipakai / sudah dibuka (bukan stok),
 * dengan tanggal dibuka & kedaluwarsa setelah dibuka.
 */
import { pageHeader, esc, toast, openSheet, confirmDialog, emptyState, options } from '../../service/ui.service.js';
import { scanBarcode } from '../../service/barcode.service.js';
import { today, dateLabel, number } from '../../service/format.service.js';
import * as inv from '../../service/inventory.service.js';
import * as use from '../../service/inuse.service.js';

const TONE = { expired: 'danger', soon: 'warn', ok: 'ok', none: 'info' };

/**
 * Form tambah / edit barang yang sedang dipakai.
 * prefill: { itemId, qty } dari Stock Out · row: data yang diedit.
 */
export function openInUseForm({ row = null, prefill = {}, onSaved } = {}) {
  const base = row || { itemId: prefill.itemId || '', qty: prefill.qty || 1, openedOn: today(), expiry: '', note: '' };
  const item = base.itemId ? inv.getItem(base.itemId) : null;
  const sheet = openSheet({
    title: row ? `✏️ ${row.name}` : '🫙 Mulai Dipakai',
    body: `
      <form class="form" data-use autocomplete="off">
        ${prefill.itemId && !row
          ? `<p class="notice tone-mint small">${prefill.stockDeducted ? '✅ Stok sudah dikurangi saat dikeluarkan — tidak dikurangi lagi saat habis.' : '📦 Stok berkurang saat ditandai habis.'}</p>`
          : ''}
        ${row || prefill.itemId
          ? `<label class="field"><span>Nama</span><input class="input" name="name" required maxlength="60" value="${esc(base.name || item?.name || '')}" /></label>`
          : `<label class="field"><span>Barang</span>
              <div class="row gap-sm">
                <input class="input" name="name" maxlength="60" required placeholder="🔍 Ketik nama, mis. susu / kecap…" autocomplete="off" />
                <button type="button" class="btn btn--soft btn--icon" data-scan aria-label="Scan barcode">📷</button>
              </div></label>
            <input type="hidden" name="itemId" value="" />
            <div class="use-suggest" data-suggest></div>
            <p class="muted small hidden" data-picked></p>`}
        <div class="grid-2">
          <label class="field"><span>Jumlah</span><input class="input" name="qty" type="number" inputmode="decimal" min="0" step="any" value="${base.qty || 1}" /></label>
          <label class="field"><span>Satuan</span><input class="input" name="unit" maxlength="20" value="${esc(base.unit || item?.unit || '')}" placeholder="botol, kotak…" /></label>
        </div>
        <div class="grid-2">
          <label class="field"><span>Dibuka / mulai dipakai</span><input class="input" type="date" name="openedOn" value="${base.openedOn || today()}" max="${today()}" required /></label>
          <label class="field"><span>Kedaluwarsa</span><input class="input" type="date" name="expiry" value="${base.expiry || ''}" /></label>
        </div>
        <div class="chips chips--wrap" data-shelf>
          <small class="muted">Habiskan dalam:</small>
          ${use.SHELF_LIFE.map(([d, l]) => `<button type="button" class="chip" data-days="${d}">${l}</button>`).join('')}
          <button type="button" class="chip ${item?.expiry ? '' : 'hidden'}" data-pack>📦 ikut kemasan</button>
        </div>
        <label class="field"><span>Disimpan di</span><input class="input" name="location" list="use-loc" value="${esc(base.location || item?.location || '')}" placeholder="cth. Kulkas" />
          <datalist id="use-loc">${options(inv.getLocations())}</datalist></label>
        <label class="field"><span>Catatan</span><input class="input" name="note" maxlength="80" value="${esc(base.note || '')}" placeholder="opsional, cth. simpan tertutup" /></label>
        <button class="btn btn--primary btn--block" type="submit">💾 Simpan</button>
        ${row ? `<button type="button" class="btn btn--danger-soft btn--block" data-del>🗑️ Hapus dari catatan</button>` : ''}
      </form>`,
  });
  const f = sheet.el.querySelector('[data-use]');
  const current = () => (f.itemId?.value ? inv.getItem(f.itemId.value) : item);

  // cari barang di stok sambil mengetik → pilih → isi satuan, lokasi, tombol "ikut kemasan"
  const suggest = sheet.el.querySelector('[data-suggest]');
  const picked = sheet.el.querySelector('[data-picked]');
  const pick = (it) => {
    f.itemId.value = it ? it.id : '';
    if (it) {
      f.name.value = it.name;
      f.unit.value = it.unit || '';
      f.location.value = it.location || '';
    }
    suggest.innerHTML = '';
    picked.classList.toggle('hidden', !it);
    picked.innerHTML = it ? `📦 Dari stok: <b>${esc(it.name)}</b> · sisa ${number(it.qty)} ${esc(it.unit)}${it.expiry ? ` · kemasan exp ${dateLabel(it.expiry)}` : ''}<br>Stok berkurang saat ditandai habis.` : '';
    sheet.el.querySelector('[data-pack]').classList.toggle('hidden', !it?.expiry);
  };
  const search = () => {
    const q = f.name.value.trim().toLowerCase();
    if (f.itemId.value && inv.getItem(f.itemId.value)?.name !== f.name.value) pick(null); // nama diubah → bukan barang stok lagi
    if (!q || f.itemId.value) return (suggest.innerHTML = '');
    const words = q.split(/\s+/);
    const found = inv.listItems().filter((i) => words.every((w) => `${i.name} ${i.barcode || ''} ${i.location || ''}`.toLowerCase().includes(w))).slice(0, 6);
    suggest.innerHTML = found.length
      ? found.map((i) => `<button type="button" class="pick-row" data-pick="${i.id}"><span>${esc(i.name)}</span><small>${number(i.qty)} ${esc(i.unit)}${i.location ? ` · 📍${esc(i.location)}` : ''}</small></button>`).join('') +
        `<small class="muted">Tidak ada di daftar? Biarkan namanya → dicatat sebagai barang di luar stok.</small>`
      : '<small class="muted">Tidak ada di stok → dicatat sebagai barang di luar stok.</small>';
    suggest.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => pick(inv.getItem(b.dataset.pick))));
  };
  if (f.itemId) {
    f.name.addEventListener('input', search);
    sheet.el.querySelector('[data-scan]').addEventListener('click', async () => {
      const code = await scanBarcode({ title: 'Scan Barang Dipakai' });
      if (!code) return;
      const it = inv.findByBarcode(code);
      it ? pick(it) : toast('Barcode belum terdaftar di stok', 'warn');
    });
    setTimeout(() => f.name.focus(), 150);
  }
  f.querySelectorAll('[data-days]').forEach((b) =>
    b.addEventListener('click', () => {
      f.expiry.value = use.addDays(f.openedOn.value || today(), Number(b.dataset.days));
      f.querySelectorAll('[data-days],[data-pack]').forEach((x) => x.classList.toggle('chip--on', x === b));
    })
  );
  f.querySelector('[data-pack]').addEventListener('click', (e) => {
    f.expiry.value = current()?.expiry || '';
    f.querySelectorAll('[data-days],[data-pack]').forEach((x) => x.classList.toggle('chip--on', x === e.target));
  });

  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = {
      name: f.name.value || current()?.name || '',
      qty: f.qty.value,
      unit: f.unit.value,
      openedOn: f.openedOn.value,
      expiry: f.expiry.value,
      location: f.location.value,
      note: f.note.value,
    };
    try {
      if (row) use.updateInUse(row.id, data);
      else use.startUsing({ ...data, itemId: f.itemId ? f.itemId.value : prefill.itemId || '', stockDeducted: Boolean(prefill.stockDeducted) });
      sheet.close();
      toast(row ? '💾 Perubahan disimpan' : `🫙 ${data.name} dicatat sedang dipakai`);
      onSaved?.();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  sheet.el.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (!(await confirmDialog(`Hapus catatan "${row.name}"? (Stok tidak berubah)`, { okText: 'Hapus', danger: true }))) return;
    use.remove(row.id);
    sheet.close();
    toast('Catatan dihapus');
    onSaved?.();
  });
}

export default {
  path: '/inventory/dipakai',
  title: 'In Use',
  render(el) {
    let showHistory = false;
    let q = '';
    const draw = () => {
      const all = use.listActive();
      const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const active = all.filter((r) => words.every((w) => `${r.name} ${r.location || ''} ${r.note || ''}`.toLowerCase().includes(w)));
      const soon = use.expiringSoon(2).length;
      const done = use.listFinished(20);
      el.innerHTML = `
        ${pageHeader({ title: 'In Use', subtitle: 'Barang yang sedang dipakai / sudah dibuka', emoji: '🫙', tone: 'rose', back: '#/inventory' })}
        <button class="btn btn--primary btn--block" data-add>➕ Catat Barang Dipakai</button>
        ${all.length ? `
        <section class="stat-row">
          <div class="stat tone-mint"><span>Sedang dipakai</span><strong>${all.length}</strong></div>
          <div class="stat tone-rose"><span>Segera habiskan</span><strong>${soon}</strong></div>
        </section>` : ''}
        ${all.length > 3 ? `<input class="input" data-q placeholder="🔍 Cari barang yang dipakai…" value="${esc(q)}" />` : ''}
        <section class="card">
          ${active.length
            ? `<ul class="use-list">${active.map((r) => {
                const s = use.status(r);
                return `
                <li class="use-row use-row--${s.level}">
                  <button class="use-row__main" data-edit="${r.id}">
                    <b>${esc(r.name)} <small class="muted">${number(r.qty)} ${esc(r.unit || '')}</small></b>
                    <small>dibuka ${dateLabel(r.openedOn)}${r.location ? ` · 📍 ${esc(r.location)}` : ''}${r.itemId ? (r.stockMode ? ' · stok sudah dikurangi' : ` · 📦 stok −${number(r.qty)} saat habis`) : ''}</small>
                    <span class="badge badge--${TONE[s.level]}">${s.level === 'expired' ? '⚠️' : s.level === 'soon' ? '⏳' : r.expiry ? '🗓️' : '❔'} ${r.expiry ? `${dateLabel(r.expiry)} · ${s.label}` : 'kedaluwarsa belum diisi'}</span>
                  </button>
                  <button class="btn btn--soft btn--sm" data-finish="${r.id}">✅ Habis</button>
                </li>`;
              }).join('')}</ul>`
            : q ? `<p class="muted center">Tidak ada yang cocok dengan "${esc(q)}".</p>` : emptyState('🫙', 'Belum ada yang dicatat', 'Catat barang yang baru dibuka (susu, kecap, selai, obat sirup…) supaya ingat kapan harus dihabiskan. Bisa juga langsung dari Stock Out.')}
        </section>
        ${done.length ? `
        <section class="card">
          <button class="card__head link-row" data-history><h2>🕘 Sudah habis</h2><span class="muted small">${done.length} ${showHistory ? '▲' : '▼'}</span></button>
          ${showHistory ? `<ul class="mini-list">${done.map((r) => `<li><span>${r.finishReason === 'wasted' ? '🗑️' : '✅'} ${esc(r.name)}<small class="muted"> · ${dateLabel(r.openedOn)} → ${dateLabel(r.finishedOn)}${r.finishReason === 'wasted' ? ' · dibuang' : ''}</small></span><button class="link small" data-reopen="${r.id}">pakai lagi</button></li>`).join('')}</ul>` : ''}
        </section>` : ''}
        <p class="muted small center">Catatan ini terpisah dari stok: tidak menambah / mengurangi jumlah stok.</p>`;

      el.querySelector('[data-add]').addEventListener('click', () => openInUseForm({ onSaved: draw }));
      const qInput = el.querySelector('[data-q]');
      qInput?.addEventListener('input', () => {
        q = qInput.value;
        const pos = qInput.selectionStart;
        draw();
        const again = el.querySelector('[data-q]');
        again.focus();
        again.setSelectionRange(pos, pos); // tetap mengetik tanpa keyboard tertutup
      });
      el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => openInUseForm({ row: use.getInUse(b.dataset.edit), onSaved: draw })));
      el.querySelectorAll('[data-finish]').forEach((b) =>
        b.addEventListener('click', () => {
          const r = use.getInUse(b.dataset.finish);
          const { stock } = use.finish(r.id);
          toast(`✅ ${r.name} habis${stock ? ` · stok −${number(stock.qty)} (sisa ${number(stock.item.qty)} ${stock.item.unit})` : ''}`);
          draw();
        })
      );
      el.querySelector('[data-history]')?.addEventListener('click', () => {
        showHistory = !showHistory;
        draw();
      });
      el.querySelectorAll('[data-reopen]').forEach((b) =>
        b.addEventListener('click', () => {
          const before = use.getInUse(b.dataset.reopen);
          const gaveBack = before?.stockMode === 'finish' ? before.stockQty : 0;
          use.reopen(b.dataset.reopen);
          toast(`↩️ Kembali ke daftar sedang dipakai${gaveBack ? ` · stok +${number(gaveBack)} dikembalikan` : ''}`);
          draw();
        })
      );
    };
    draw();
  },
};
