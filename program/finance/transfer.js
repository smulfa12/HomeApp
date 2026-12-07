/**
 * Transfer antar dompet / rekening.
 * Memindahkan saldo tanpa dihitung sebagai pemasukan / pengeluaran.
 * Bisa juga untuk bayar hutang / kartu kredit atau memakai paylater.
 */
import { pageHeader, esc, bindMoneyInput, toast, confirmDialog, periodFilter, emptyState, openSheet } from '../../service/ui.service.js';
import { accountPicker } from '../shared/account-picker.js';
import { installmentSplit } from './tagihan.js';
import * as loan from '../../service/loan.service.js';
import { rupiah, parseNumber, today, dateLabel } from '../../service/format.service.js';
import * as fin from '../../service/finance.service.js';

/** Semua akun untuk transfer (aset & hutang); akun arsip hanya bila sedang dipakai. */
const transferAccounts = (keep = []) =>
  fin.listAccounts('asset', { includeArchived: true }).concat(fin.listAccounts('liability', { includeArchived: true })).filter((a) => !a.archived || keep.includes(a.id));

export default {
  path: '/finance/transfer',
  title: 'Transfer',
  autoRefresh: false,
  render(el, params) {
    const assets = fin.listAccounts('asset');
    // ?to=ID → dibuka dari tombol "Tambah tabungan" di Target Tabungan
    let toId = params.to && fin.getAccount(params.to) ? params.to : assets[1]?.id || '';
    // asal: bila tujuan dipilih otomatis, ambil rekening lain dengan saldo terbesar
    const others = assets.filter((a) => a.id !== toId);
    const liquid = (a) => (fin.LIQUID_GROUPS.includes(a.group) ? 1 : 0); // kas, bank, e-wallet didahulukan
    if (params.to) others.sort((a, b) => liquid(b) - liquid(a) || fin.accountBalance(b) - fin.accountBalance(a));
    let fromId = others[0]?.id || '';
    let range;

    el.innerHTML = `
      ${pageHeader({ title: 'Transfer', subtitle: 'Pindahkan uang antar dompet & rekening', emoji: '🔁', tone: 'sky', back: '#/finance', eye: true })}

      ${assets.length < 2 ? `<div class="notice tone-butter">💡 Butuh minimal 2 dompet / rekening. <a class="link" href="#/finance/akun">Tambah dompet / rekening</a></div>` : ''}

      <form class="card form" data-tf autocomplete="off">
        <div class="tf-box">
          <div data-from-picker></div>
          <p class="tf-balance" data-from-bal></p>
          <button type="button" class="tf-swap" data-swap aria-label="Tukar asal dan tujuan">⇅</button>
          <div data-to-picker></div>
          <p class="tf-balance" data-to-bal></p>
        </div>
        <div class="tf-kind" data-kind></div>

        <div class="tf-cicilan hidden" data-cicilan>
          <label class="switch-row"><input type="checkbox" name="cicilan" /> <span>🏠 Ini pembayaran <b>cicilan</b> (KPR, kendaraan, pinjaman) — total masuk budget, bunga jadi beban</span></label>
        </div>

        <label class="field"><span data-amount-label>Nominal</span>
          <div class="money tone-sky"><span>Rp</span><input name="amount" inputmode="numeric" placeholder="0" required /></div>
        </label>
        <div class="hidden" data-cicilan-fields>
          <label class="field"><span>Bagian bunga <small class="muted">(dari total cicilan, lihat rincian angsuran)</small></span>
            <div class="money money--sm"><span>Rp</span><input name="interest" inputmode="numeric" placeholder="0" /></div></label>
          <div class="interest-calc" data-split></div>
        </div>
        <div class="grid-2">
          <label class="field"><span>Biaya admin (opsional)</span>
            <div class="money money--sm"><span>Rp</span><input name="fee" inputmode="numeric" placeholder="0" /></div>
          </label>
          <label class="field"><span>Tanggal</span>
            <input class="input" type="date" name="date" value="${today()}" required />
          </label>
        </div>
        <div class="chips chips--wrap" data-fees>
          ${[0, 2500, 6500].map((v) => `<button type="button" class="chip" data-fee="${v}">${v ? `Admin ${rupiah(v)}` : 'Gratis'}</button>`).join('')}
        </div>
        <label class="field"><span>Catatan</span>
          <input class="input" name="note" maxlength="80" placeholder="cth. Isi saldo GoPay, Tarik tunai ATM" />
        </label>
        <button class="btn btn--sky btn--block" type="submit">🔁 Transfer</button>
      </form>

      <section class="card">
        <div class="card__head"><h2>🕘 Riwayat transfer</h2></div>
        <div data-period></div>
        <div data-history></div>
      </section>`;

    const form = el.querySelector('[data-tf]');
    // pilih rekening: dropdown yang bisa diketik; asal & tujuan saling disembunyikan
    const fromPick = accountPicker(el.querySelector('[data-from-picker]'), {
      accounts: transferAccounts([fromId, toId]), selected: fromId, exclude: toId, label: 'Dari',
      onChange: (id) => ((fromId = id), syncSelects()),
    });
    const toPick = accountPicker(el.querySelector('[data-to-picker]'), {
      accounts: transferAccounts([fromId, toId]), selected: toId, exclude: fromId, label: 'Ke',
      onChange: (id) => ((toId = id), syncSelects()),
    });
    bindMoneyInput(form.amount);
    bindMoneyInput(form.fee);
    bindMoneyInput(form.interest);

    /* ---------- Cicilan: tujuan akun hutang ---------- */
    let cicilanFor = ''; // akun hutang yang sedang ditampilkan pilihan cicilannya
    const isCicilan = () => !el.querySelector('[data-cicilan]').classList.contains('hidden') && form.cicilan.checked;
    const drawSplit = () => {
      const on = isCicilan();
      el.querySelector('[data-cicilan-fields]').classList.toggle('hidden', !on);
      el.querySelector('[data-amount-label]').textContent = on ? 'Total cicilan dibayar' : 'Nominal';
      form.querySelector('[type=submit]').textContent = on ? '🏠 Bayar Cicilan' : '🔁 Transfer';
      if (!on) return;
      const total = parseNumber(form.amount.value) || 0;
      const interest = Math.min(total, parseNumber(form.interest.value) || 0);
      el.querySelector('[data-split]').innerHTML = installmentSplit(total, interest, fin.getAccount(toId));
    };
    const syncCicilan = () => {
      const to = fin.getAccount(toId);
      const from = fin.getAccount(fromId);
      const show = to?.type === 'liability' && from?.type === 'asset';
      el.querySelector('[data-cicilan]').classList.toggle('hidden', !show);
      if (show && cicilanFor !== toId) {
        // akun cicilan (KPR, kendaraan, pinjaman) → otomatis dicentang; kartu kredit / paylater tidak
        cicilanFor = toId;
        form.cicilan.checked = to.group === 'Cicilan / Kredit';
        const l = loan.loanForAccount(toId);
        const row = l ? loan.rowFor(l, (form.date.value || today()).slice(0, 7)) : null;
        const last = row ? row.interest : fin.lastInstallmentInterest(toId);
        form.interest.value = last ? last.toLocaleString('id-ID') : '';
        if (row && !parseNumber(form.amount.value)) form.amount.value = row.payment.toLocaleString('id-ID');
      }
      drawSplit();
    };
    form.cicilan.addEventListener('change', drawSplit);
    form.amount.addEventListener('input', drawSplit);
    form.interest.addEventListener('input', drawSplit);

    const balLabel = (id) => {
      const a = fin.getAccount(id);
      if (!a) return '';
      return a.type === 'liability' ? `Sisa hutang ${rupiah(fin.accountBalance(a))}` : `Saldo ${rupiah(fin.accountBalance(a))}`;
    };

    const syncSelects = () => {
      fromPick.set(fromId);
      toPick.set(toId);
      fromPick.setExclude(toId);
      toPick.setExclude(fromId);
      el.querySelector('[data-from-bal]').textContent = balLabel(fromId);
      el.querySelector('[data-to-bal]').textContent = balLabel(toId);
      const kind = fin.transferKind(fin.getAccount(fromId), fin.getAccount(toId));
      const hint = {
        'Bayar hutang': '💸 Bayar hutang: saldo berkurang, sisa hutang ikut berkurang.',
        'Pinjam / pakai limit': '⏳ Pakai limit / pinjam: saldo bertambah, hutang ikut bertambah.',
        'Pindah hutang': '🔀 Pindah hutang dari satu akun ke akun lain.',
        'Pindah saldo': '🔁 Pindah saldo: tidak dihitung sebagai pemasukan / pengeluaran.',
      }[kind];
      el.querySelector('[data-kind]').textContent = hint || '';
      syncCicilan();
    };

    el.querySelector('[data-swap]').addEventListener('click', () => {
      [fromId, toId] = [toId, fromId];
      syncSelects();
    });
    el.querySelectorAll('[data-fee]').forEach((b) =>
      b.addEventListener('click', () => {
        form.fee.value = Number(b.dataset.fee) ? Number(b.dataset.fee).toLocaleString('id-ID') : '';
        el.querySelectorAll('[data-fee]').forEach((x) => x.classList.toggle('chip--on', x === b));
      })
    );

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const amount = parseNumber(form.amount.value);
      const fee = parseNumber(form.fee.value);
      const from = fin.getAccount(fromId);
      if (from?.type === 'asset' && amount + fee > fin.accountBalance(from)) {
        const ok = await confirmDialog(
          `Saldo ${from.name} (${rupiah(fin.accountBalance(from))}) kurang dari ${rupiah(amount + fee)}. Saldo akan jadi minus. Tetap transfer?`,
          { okText: 'Tetap transfer' }
        );
        if (!ok) return;
      }
      try {
        if (isCicilan()) {
          const r = fin.payInstallment({ fromId, loanId: toId, total: amount, interest: parseNumber(form.interest.value), fee, date: form.date.value, note: form.note.value });
          toast(`🏠 Cicilan ${rupiah(r.total)} tercatat · ${fin.getAccount(toId).name} berkurang ${rupiah(r.principal)}`);
        } else {
          fin.addTransfer({ fromId, toId, amount, fee, date: form.date.value, note: form.note.value });
          toast(`✅ ${rupiah(amount)} dipindahkan ke ${fin.getAccount(toId).name}`);
        }
        form.amount.value = '';
        form.fee.value = '';
        form.note.value = '';
        el.querySelectorAll('[data-fee]').forEach((x) => x.classList.remove('chip--on'));
        syncSelects();
        drawHistory();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    const history = el.querySelector('[data-history]');
    const drawHistory = () => {
      if (!range) return;
      const rows = fin.listTransfers(range);
      const name = (id) => {
        const a = fin.getAccount(id);
        return a ? `${fin.accountIcon(a)} ${esc(a.name)}` : '❔ (akun dihapus)';
      };
      history.innerHTML = rows.length
        ? `<ul class="tx-list">${rows
            .map(
              (t) => `
            <li class="tx-list__row" data-edit="${t.id}" role="button" tabindex="0">
              <span class="tx-list__icon tone-sky">🔁</span>
              <div class="grow">
                <div class="tx-list__title tf-route">${name(t.accountId)} → ${name(t.toAccountId)}</div>
                <div class="muted small">${dateLabel(t.date)} · ${t.source === 'cicilan' ? `🏠 Cicilan${t.interest ? ` (+ bunga ${rupiah(t.interest)})` : ''}` : fin.transferKind(fin.getAccount(t.accountId), fin.getAccount(t.toAccountId))}${t.fee ? ` · admin ${rupiah(t.fee)}` : ''}${t.note ? ` · ${esc(t.note)}` : ''}</div>
              </div>
              <div class="tx-list__amt text-sky">${rupiah(t.amount)}</div>
              <span class="tx-list__edit" aria-hidden="true">✏️</span>
            </li>`
            )
            .join('')}</ul>`
        : emptyState('🔁', 'Belum ada transfer', 'Transfer pada periode ini akan muncul di sini.');
      history.querySelectorAll('[data-edit]').forEach((row) => {
        const open = () => editTransfer(rows.find((t) => t.id === row.dataset.edit));
        row.addEventListener('click', open);
        row.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open()));
      });
    };

    const editTransfer = (t) => {
      let eFrom = t.accountId;
      let eTo = t.toAccountId;
      const sheet = openSheet({
        title: 'Edit Transfer',
        body: `
          <form class="form" data-tf-edit autocomplete="off">
            <div data-e-from></div>
            <div data-e-to></div>
            <label class="field"><span>Nominal</span>
              <div class="money tone-sky"><span>Rp</span><input name="amount" inputmode="numeric" required value="${Number(t.amount).toLocaleString('id-ID')}" /></div>
            </label>
            <div class="grid-2">
              <label class="field"><span>Biaya admin</span>
                <div class="money money--sm"><span>Rp</span><input name="fee" inputmode="numeric" placeholder="0" value="${t.fee ? Number(t.fee).toLocaleString('id-ID') : ''}" /></div>
              </label>
              <label class="field"><span>Tanggal</span><input class="input" type="date" name="date" value="${esc(t.date)}" required /></label>
            </div>
            <label class="field"><span>Catatan</span><input class="input" name="note" maxlength="80" value="${esc(t.note || '')}" /></label>
            <button class="btn btn--sky btn--block" type="submit">💾 Simpan Perubahan</button>
            <button class="btn btn--danger-soft btn--block" type="button" data-del>🗑️ Hapus Transfer</button>
          </form>`,
      });
      const f = sheet.el.querySelector('[data-tf-edit]');
      const eAccounts = transferAccounts([eFrom, eTo]);
      const eFromPick = accountPicker(f.querySelector('[data-e-from]'), { accounts: eAccounts, selected: eFrom, exclude: eTo, label: 'Dari', onChange: (id) => ((eFrom = id), eToPick.setExclude(id)) });
      const eToPick = accountPicker(f.querySelector('[data-e-to]'), { accounts: eAccounts, selected: eTo, exclude: eFrom, label: 'Ke', onChange: (id) => ((eTo = id), eFromPick.setExclude(id)) });
      bindMoneyInput(f.amount);
      bindMoneyInput(f.fee);
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          fin.updateTransfer(t.id, { fromId: eFrom, toId: eTo, amount: parseNumber(f.amount.value), fee: parseNumber(f.fee.value), date: f.date.value, note: f.note.value });
          sheet.close();
          toast('✅ Transfer diperbarui');
          syncSelects();
          drawHistory();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
      f.querySelector('[data-del]').addEventListener('click', async () => {
        sheet.close();
        if (!(await confirmDialog('Hapus transfer ini? Saldo kedua akun akan kembali seperti semula.', { okText: 'Hapus', danger: true }))) return;
        fin.deleteTransfer(t.id);
        toast('Transfer dihapus');
        syncSelects();
        drawHistory();
      });
    };

    syncSelects();
    periodFilter(el.querySelector('[data-period]'), (r) => {
      range = r;
      drawHistory();
    }, 'this-month', { startDay: fin.getPeriodStartDay() });
  },
};
