/**
 * Expiring Items — barang stok & barang yang sudah dibuka (In Use) yang
 * sudah / hampir kedaluwarsa. Tindak lanjut: Pakai, Buang, atau Ubah tanggal.
 * Barang yang dibuang tercatat (jenis 'waste') → terlihat nilai yang terbuang.
 */
import { pageHeader, esc, toast, openSheet, emptyState } from '../../service/ui.service.js';
import { today, dateLabel, daysUntil, number, rupiah, thisMonth, monthLabel } from '../../service/format.service.js';
import * as inv from '../../service/inventory.service.js';
import * as use from '../../service/inuse.service.js';
import { openInUseForm } from './dipakai.js';

const WINDOWS = [
  ['expired', 'Sudah lewat'],
  [3, '≤ 3 hari'],
  [7, '≤ 7 hari'],
  [30, '≤ 30 hari'],
];

function level(days) {
  if (days < 0) return ['expired', 'danger', `⚠️ lewat ${-days} hari`];
  if (days === 0) return ['soon', 'danger', '⏰ hari ini'];
  if (days <= 3) return ['soon', 'warn', `⏳ ${days} hari lagi`];
  return ['near', 'info', `🗓️ ${days} hari lagi`];
}

/** Barang stok + barang dibuka yang punya tanggal kedaluwarsa, urut paling mendesak. */
function collect(win) {
  const stock = inv.listItems()
    .filter((i) => i.expiry && i.qty > 0)
    .map((i) => ({ kind: 'stock', id: i.id, name: i.name, qty: i.qty, unit: i.unit, location: i.location, expiry: i.expiry, price: i.price }));
  const opened = use.listActive()
    .filter((r) => r.expiry)
    .map((r) => ({ kind: 'use', id: r.id, name: r.name, qty: r.qty, unit: r.unit, location: r.location, expiry: r.expiry, openedOn: r.openedOn }));
  return [...stock, ...opened]
    .map((x) => ({ ...x, days: daysUntil(x.expiry) }))
    .filter((x) => (win === 'expired' ? x.days < 0 : x.days <= win))
    .sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
}

export default {
  path: '/inventory/kedaluwarsa',
  title: 'Expiring Items',
  render(el) {
    let win = sessionStorage.getItem('exp-window') || '7';
    win = win === 'expired' ? win : Number(win);

    const draw = () => {
      const list = collect(win);
      const expiredCount = collect('expired').length;
      const month = thisMonth();
      const wasteStock = inv.wastedIn(month);
      // barang dibuka yang dibuang & stoknya dikurangi saat itu sudah tercatat di riwayat stok → jangan dihitung dua kali
      const wasteUse = use.wastedIn(month).filter((r) => r.stockMode !== 'finish');
      const wasteValue = wasteStock.reduce((s, m) => s + m.value, 0);

      el.innerHTML = `
        ${pageHeader({ title: 'Expiring Items', subtitle: 'Pakai dulu sebelum terbuang', emoji: '⏳', tone: 'rose', back: '#/inventory' })}
        <section class="stat-row">
          <div class="stat tone-rose"><span>Sudah lewat</span><strong>${expiredCount}</strong></div>
          <div class="stat tone-butter"><span>Dibuang ${monthLabel(month).split(' ')[0]}</span><strong class="small-num">${wasteStock.length + wasteUse.length} <small>barang</small></strong>${wasteValue ? `<small>≈ ${rupiah(wasteValue)}</small>` : ''}</div>
        </section>
        <div class="chips">${WINDOWS.map(([k, l]) => `<button class="chip ${String(k) === String(win) ? 'chip--on' : ''}" data-win="${k}">${l}</button>`).join('')}</div>
        <section class="card">
          ${list.length
            ? `<ul class="exp-list">${list.map((x) => {
                const [lv, tone, label] = level(x.days);
                return `
                <li class="exp-row exp-row--${lv}" data-kind="${x.kind}" data-id="${x.id}">
                  <div class="exp-row__main">
                    <b>${esc(x.name)} <span class="exp-tag">${x.kind === 'stock' ? '📦 Stok' : '🫙 Dibuka'}</span></b>
                    <small>${number(x.qty)} ${esc(x.unit || '')}${x.location ? ` · 📍 ${esc(x.location)}` : ''}${x.kind === 'use' ? ` · dibuka ${dateLabel(x.openedOn)}` : ''}</small>
                    <span class="badge badge--${tone}">${label} · ${dateLabel(x.expiry)}</span>
                  </div>
                  <div class="exp-row__actions">
                    <button class="btn btn--soft btn--sm" data-act="use">🍳 Pakai</button>
                    <button class="btn btn--danger-soft btn--sm" data-act="waste">🗑️ Buang</button>
                    <button class="btn btn--soft btn--sm" data-act="date" aria-label="Ubah tanggal">📅</button>
                  </div>
                </li>`;
              }).join('')}</ul>`
            : emptyState('🎉', win === 'expired' ? 'Tidak ada yang lewat tanggal' : 'Aman!', win === 'expired' ? 'Semua barang masih dalam masa pakai.' : `Tidak ada barang yang kedaluwarsa dalam ${win} hari.`)}
        </section>
        ${wasteStock.length || wasteUse.length ? `
        <section class="card">
          <h2>🗑️ Dibuang bulan ini</h2>
          <ul class="mini-list">
            ${wasteStock.map((m) => `<li><span>${esc(m.itemName)} <small class="muted">${number(m.qty)} · ${dateLabel(m.date)}</small></span><span class="muted small">${m.value ? `≈ ${rupiah(m.value)}` : ''}</span></li>`).join('')}
            ${wasteUse.map((r) => `<li><span>${esc(r.name)} <small class="muted">🫙 dibuka · ${dateLabel(r.finishedOn)}</small></span><span></span></li>`).join('')}
          </ul>
        </section>` : ''}
        <p class="muted small center">📦 Stok = barang yang disimpan · 🫙 Dibuka = barang di menu In Use.</p>`;

      el.querySelectorAll('[data-win]').forEach((b) =>
        b.addEventListener('click', () => {
          win = b.dataset.win === 'expired' ? 'expired' : Number(b.dataset.win);
          sessionStorage.setItem('exp-window', win);
          draw();
        })
      );
      el.querySelectorAll('[data-act]').forEach((b) =>
        b.addEventListener('click', () => {
          const row = b.closest('[data-kind]');
          const act = b.dataset.act;
          if (row.dataset.kind === 'use') return actOpened(row.dataset.id, act);
          act === 'date' ? editDate(row.dataset.id) : actStock(row.dataset.id, act);
        })
      );
    };

    /* ---------- Barang yang sudah dibuka (In Use) ---------- */
    const actOpened = (id, act) => {
      const r = use.getInUse(id);
      if (!r) return;
      if (act === 'date') return dateSheet(r.name, r.expiry, r.openedOn, (d) => use.updateInUse(id, { expiry: d }));
      const { stock } = use.finish(id, today(), act === 'waste' ? 'wasted' : 'used');
      toast(`${act === 'waste' ? `🗑️ ${r.name} dibuang` : `✅ ${r.name} habis dipakai`}${stock ? ` · stok −${number(stock.qty)} (sisa ${number(stock.item.qty)})` : ''}`);
      draw();
    };

    /* ---------- Barang stok ---------- */
    const actStock = (id, act) => {
      const item = inv.getItem(id);
      const waste = act === 'waste';
      const sheet = openSheet({
        title: `${waste ? '🗑️ Buang' : '🍳 Pakai'} ${item.name}`,
        body: `
          <form class="form" data-act-form autocomplete="off">
            <p class="muted small">Stok ${number(item.qty)} ${esc(item.unit)} · kedaluwarsa ${dateLabel(item.expiry)}</p>
            <label class="field"><span>Jumlah ${waste ? 'dibuang' : 'dipakai'} (${esc(item.unit)})</span>
              <input class="input" name="qty" type="number" inputmode="decimal" min="0" step="any" max="${item.qty}" value="${item.qty}" required /></label>
            ${waste ? '' : `<label class="switch-row"><input type="checkbox" name="inuse" /> <span>🫙 Mulai dibuka — catat di In Use</span></label>`}
            <label class="field hidden" data-rest><span>Kedaluwarsa sisa stok</span>
              <input class="input" type="date" name="restExpiry" value="${item.expiry}" />
              <small class="muted">Ubah bila sisanya dari pembelian lain dengan tanggal berbeda.</small></label>
            <label class="field"><span>Catatan</span><input class="input" name="note" maxlength="80" placeholder="${waste ? 'cth. berjamur, basi' : 'cth. dimasak untuk makan malam'}" /></label>
            <button class="btn ${waste ? 'btn--danger' : 'btn--primary'} btn--block" type="submit">${waste ? '🗑️ Catat Dibuang' : '🍳 Catat Dipakai'}</button>
          </form>`,
      });
      const f = sheet.el.querySelector('[data-act-form]');
      const rest = sheet.el.querySelector('[data-rest]');
      const syncRest = () => rest.classList.toggle('hidden', !(Number(f.qty.value) > 0 && Number(f.qty.value) < item.qty));
      f.qty.addEventListener('input', syncRest);
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          const qty = Number(f.qty.value);
          const note = f.note.value.trim();
          const updated = waste
            ? inv.wasteItem(id, qty, note ? `Dibuang: ${note}` : 'Dibuang (kedaluwarsa)')
            : inv.stockOut(id, qty, note || 'Dipakai (segera kedaluwarsa)');
          if (updated.qty > 0 && f.restExpiry.value !== item.expiry) inv.setExpiry(id, f.restExpiry.value);
          const toUse = !waste && f.inuse.checked;
          sheet.close();
          toast(waste ? `🗑️ ${number(qty)} ${item.unit} ${item.name} dibuang` : `🍳 ${number(qty)} ${item.unit} ${item.name} dipakai`);
          draw();
          if (toUse) openInUseForm({ prefill: { itemId: id, qty, stockDeducted: true }, onSaved: draw });
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    };

    const editDate = (id) => {
      const item = inv.getItem(id);
      dateSheet(item.name, item.expiry, '', (d) => inv.setExpiry(id, d));
    };

    /** Sheet ubah tanggal kedaluwarsa. */
    const dateSheet = (name, current, min, save) => {
      const sheet = openSheet({
        title: `📅 Kedaluwarsa ${name}`,
        body: `
          <form class="form" data-date-form>
            <label class="field"><span>Tanggal kedaluwarsa baru</span><input class="input" type="date" name="expiry" value="${current || ''}" ${min ? `min="${min}"` : ''} /></label>
            <div class="chips chips--wrap">${[[1, '+1 hari'], [3, '+3 hari'], [7, '+1 minggu'], [30, '+1 bulan']].map(([d, l]) => `<button type="button" class="chip" data-plus="${d}">${l}</button>`).join('')}</div>
            <p class="muted small">Kosongkan bila barang tidak punya tanggal kedaluwarsa.</p>
            <button class="btn btn--primary btn--block" type="submit">💾 Simpan Tanggal</button>
          </form>`,
      });
      const f = sheet.el.querySelector('[data-date-form]');
      f.querySelectorAll('[data-plus]').forEach((b) => b.addEventListener('click', () => (f.expiry.value = use.addDays(today(), Number(b.dataset.plus)))));
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          save(f.expiry.value);
          sheet.close();
          toast('📅 Tanggal kedaluwarsa diperbarui');
          draw();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    };

    draw();
  },
};
