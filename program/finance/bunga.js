/**
 * Interest & Admin — catat bunga tabungan / deposito (kena pajak) dan
 * biaya admin bank (tanpa pajak), sendiri-sendiri atau sekaligus.
 * Persentase pajak bawaan diatur di halaman ini juga (satu baris kecil).
 */
import { pageHeader, esc, toast, options, bindMoneyInput, confirmDialog, emptyState, periodFilter } from '../../service/ui.service.js';
import { rupiah, parseNumber, today, dateLabel } from '../../service/format.service.js';
import * as fin from '../../service/finance.service.js';

const fmtRate = (r) => String(r).replace('.', ',');

export default {
  path: '/finance/bunga',
  title: 'Interest & Admin',
  autoRefresh: false, // ada form
  render(el, params) {
    const accounts = fin.listAccounts('asset');
    // deposito / tabungan diutamakan di daftar rekening
    const rank = (a) => (/tabungan|investasi|deposito/i.test(`${a.group} ${a.name}`) ? 0 : a.group === 'Bank' ? 1 : 2);
    accounts.sort((a, b) => rank(a) - rank(b));
    let kind = params.kind === 'deposito' ? 'deposito' : 'tabungan';
    let basis = ['net', 'balance'].includes(params.basis) ? params.basis : 'gross';
    let range = null;

    el.innerHTML = `
      ${pageHeader({ title: 'Interest & Admin', subtitle: 'Bunga + pajak, dan biaya admin bank', emoji: '💹', tone: 'mint', back: '#/finance?tab=akun', eye: true })}

      <div data-due></div>

      <div class="tax-setting" data-taxset></div>

      <form class="card form" data-form autocomplete="off">
        <div class="segmented" role="radiogroup" aria-label="Jenis bunga">
          ${Object.entries(fin.INTEREST_KINDS).map(([k, v]) => `<button type="button" data-kind="${k}">${v.emoji} ${v.label.replace('Bunga ', '')}</button>`).join('')}
        </div>
        <label class="field"><span>Rekening</span>
          <select class="input" name="accountId">${options(accounts, params.id || accounts[0]?.id, { valueKey: 'id', labelKey: (a) => `${fin.accountIcon(a)} ${a.name}` })}</select></label>
        <p class="muted acc-info" data-accinfo></p>
        <div class="chips chips--wrap">
          <button type="button" class="chip" data-basis="gross">Isi bunga kotor</button>
          <button type="button" class="chip" data-basis="net">Isi bunga bersih</button>
          <button type="button" class="chip" data-basis="balance">Isi saldo baru</button>
        </div>
        <div class="grid-2 grid-2--wide">
          <label class="field"><span data-amount-label>Bunga kotor</span>
            <div class="money tone-mint"><span>Rp</span><input name="amount" inputmode="numeric" placeholder="0" /></div></label>
          <label class="field"><span>Pajak</span>
            <div class="pct-input"><input class="input" name="rate" inputmode="decimal" /><span>%</span></div></label>
        </div>
        <label class="field"><span>🏧 Biaya admin bank <small class="muted">(tanpa pajak, opsional)</small></span>
          <div class="money tone-peach"><span>Rp</span><input name="admin" inputmode="numeric" placeholder="0" /></div></label>
        <div class="interest-calc" data-calc></div>
        <div class="grid-2">
          <label class="field"><span>Tanggal</span><input class="input" type="date" name="date" value="${today()}" required /></label>
          <label class="field"><span>Catatan</span><input class="input" name="note" maxlength="60" placeholder="cth. deposito 3 bln" /></label>
        </div>
        <button class="btn btn--primary btn--block" type="submit">💾 Simpan</button>
      </form>

      <div data-period></div>
      <div data-history></div>`;

    const form = el.querySelector('[data-form]');
    const calcBox = el.querySelector('[data-calc]');
    bindMoneyInput(form.amount);
    bindMoneyInput(form.admin);

    /* ---------- Pengaturan pajak (satu baris) ---------- */
    const taxBox = el.querySelector('[data-taxset]');
    const drawTax = (editing = false) => {
      const r = fin.getInterestTaxRate();
      taxBox.innerHTML = editing
        ? `<span>⚙️ Pajak bunga</span>
           <div class="pct-input pct-input--sm"><input class="input input--sm" data-rate-in inputmode="decimal" value="${fmtRate(r)}" /><span>%</span></div>
           <button class="btn btn--primary btn--sm" data-rate-save>Simpan</button>`
        : `<span>⚙️ Pajak bunga default <b>${fmtRate(r)}%</b></span><button class="link small" data-rate-edit>ubah</button>`;
      taxBox.querySelector('[data-rate-edit]')?.addEventListener('click', () => {
        drawTax(true);
        const inp = taxBox.querySelector('[data-rate-in]');
        inp.focus();
        inp.select();
      });
      const saveRate = () => {
        try {
          fin.setInterestTaxRate(taxBox.querySelector('[data-rate-in]').value);
          form.rate.value = fmtRate(fin.getInterestTaxRate());
          toast(`⚙️ Pajak bunga ${fmtRate(fin.getInterestTaxRate())}%`);
          drawTax();
          calc();
        } catch (err) {
          toast(err.message, 'error');
        }
      };
      taxBox.querySelector('[data-rate-save]')?.addEventListener('click', saveRate);
      taxBox.querySelector('[data-rate-in]')?.addEventListener('keydown', (e) => e.key === 'Enter' && saveRate());
    };
    drawTax();
    form.rate.value = fmtRate(fin.getInterestTaxRate());

    /* ---------- Hitung otomatis ---------- */
    const rateOf = () => Number(String(form.rate.value).replace(',', '.'));
    const calc = () => {
      const admin = parseNumber(form.admin.value) || 0;
      const amount = parseNumber(form.amount.value);
      let head = '';
      let c;
      if (basis === 'balance') {
        // saldo baru − saldo tercatat (+ admin yang ikut terpotong) = bunga bersih
        const b = fin.interestFromBalance(form.accountId.value, amount, { adminFee: admin, date: form.date.value || today() });
        c = fin.calcInterest(Math.max(0, b.net), rateOf(), 'net');
        head = `
          <div class="kv"><span>Saldo tercatat</span><strong>${rupiah(b.current)}</strong></div>
          <div class="kv"><span>Saldo baru</span><strong>${rupiah(amount)}</strong></div>
          ${amount && b.net <= 0 ? '<p class="small text-danger">Saldo baru harus lebih besar dari saldo tercatat.</p>' : ''}
          <div class="kv interest-calc__net"><span>Selisih${admin ? ' + admin' : ''} = bunga bersih</span><strong>${rupiah(Math.max(0, b.net))}</strong></div>`;
      } else c = fin.calcInterest(amount, rateOf(), basis);
      const change = c.net - admin;
      calcBox.innerHTML = `${head}
        <div class="kv"><span>Bunga kotor</span><strong>${rupiah(c.gross)}</strong></div>
        <div class="kv"><span>Pajak bunga ${fmtRate(rateOf() || 0)}%</span><strong class="text-danger">−${rupiah(c.tax)}</strong></div>
        <div class="kv"><span>Biaya admin</span><strong class="text-danger">−${rupiah(admin)}</strong></div>
        <div class="kv interest-calc__net"><span>Saldo rekening ${change < 0 ? 'berkurang' : 'bertambah'}</span><strong class="text-${change < 0 ? 'danger' : 'ok'}">${change < 0 ? '−' : '+'}${rupiah(Math.abs(change))}</strong></div>`;
    };
    const setKind = (k) => {
      kind = k;
      el.querySelectorAll('[data-kind]').forEach((b) => b.classList.toggle('on', b.dataset.kind === k));
      if (form.accountId) accInfo?.();
    };
    const setBasis = (b) => {
      basis = b;
      el.querySelectorAll('[data-basis]').forEach((x) => x.classList.toggle('chip--on', x.dataset.basis === b));
      el.querySelector('[data-amount-label]').textContent = { gross: 'Bunga kotor', net: 'Bunga bersih', balance: 'Saldo baru rekening' }[b];
      calc();
    };
    /** Info rekening terpilih: saldo & jatuh tempo deposito. */
    const accInfo = () => {
      const a = fin.getAccount(form.accountId.value);
      const box = el.querySelector('[data-accinfo]');
      if (!a) return (box.textContent = '');
      const tenor = fin.TENORS.find(([k]) => k === (a.tenorMonths || 0))?.[1];
      box.innerHTML = `Saldo tercatat ${rupiah(fin.accountBalance(a))}${a.maturityDate ? ` · 📜 jatuh tempo <b>${dateLabel(a.maturityDate)}</b> · ${esc(tenor)}` : kind === 'deposito' ? ' · <a class="link" href="#/finance/akun">atur jatuh tempo ›</a>' : ''}`;
    };
    form.accountId.addEventListener('change', () => {
      accInfo();
      calc();
    });
    form.date.addEventListener('change', calc);

    /* ---------- Deposito jatuh tempo ---------- */
    const drawDue = () => {
      const due = fin.depositsDue();
      el.querySelector('[data-due]').innerHTML = due.length
        ? `<section class="card card--alert due-banner">
            <h2>📜 Deposito jatuh tempo</h2>
            ${due.map((x) => `<div class="due-row"><span><b>${esc(x.account.name)}</b><small class="text-${x.days < 0 ? 'danger' : 'warn'}">${x.days < 0 ? `lewat ${-x.days} hari` : x.days === 0 ? 'hari ini' : `${x.days} hari lagi`} · ${dateLabel(x.maturityDate)}</small></span>
              <button type="button" class="btn btn--primary btn--sm" data-due-acc="${x.account.id}">Input bunga</button></div>`).join('')}
          </section>`
        : '';
      el.querySelectorAll('[data-due-acc]').forEach((b) =>
        b.addEventListener('click', () => {
          setKind('deposito');
          form.accountId.value = b.dataset.dueAcc;
          accInfo();
          setBasis('balance');
          form.scrollIntoView({ behavior: 'smooth', block: 'start' });
          form.amount.focus();
        })
      );
    };
    el.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => setKind(b.dataset.kind)));
    el.querySelectorAll('[data-basis]').forEach((b) => b.addEventListener('click', () => setBasis(b.dataset.basis)));
    form.amount.addEventListener('input', calc);
    form.admin.addEventListener('input', calc);
    form.rate.addEventListener('input', calc);
    setKind(kind);
    setBasis(basis);
    accInfo();
    drawDue();

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        const r = fin.addInterest({
          kind, basis, accountId: form.accountId.value, amount: parseNumber(form.amount.value),
          rate: rateOf(), adminFee: parseNumber(form.admin.value), date: form.date.value, note: form.note.value,
        });
        const parts = [r.gross ? `bunga ${rupiah(r.net)}${r.tax ? ` (pajak ${rupiah(r.tax)})` : ''}` : '', r.admin ? `admin ${rupiah(r.admin)}` : ''].filter(Boolean);
        toast(`💹 Tersimpan: ${parts.join(' · ')}`);
        drawDue();
        accInfo();
        form.amount.value = '';
        form.admin.value = '';
        form.note.value = '';
        form.rate.value = fmtRate(fin.getInterestTaxRate());
        calc();
        drawHistory();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    /* ---------- Riwayat ---------- */
    const box = el.querySelector('[data-history]');
    const drawHistory = () => {
      const list = fin.listInterest(range);
      const sum = list.reduce((s, x) => ({ gross: s.gross + x.gross, tax: s.tax + x.tax, admin: s.admin + x.admin, change: s.change + x.change }), { gross: 0, tax: 0, admin: 0, change: 0 });
      box.innerHTML = `
        <section class="card">
          <div class="card__head"><h2>🧾 Riwayat</h2><span class="muted small">${list.length} catatan</span></div>
          ${list.length ? `
            <div class="kv"><span>Total bunga kotor</span><strong>${rupiah(sum.gross)}</strong></div>
            <div class="kv"><span>Total pajak bunga</span><strong class="text-danger">−${rupiah(sum.tax)}</strong></div>
            <div class="kv"><span>Total biaya admin</span><strong class="text-danger">−${rupiah(sum.admin)}</strong></div>
            <div class="kv interest-calc__net"><span>Hasil bersih</span><strong class="text-${sum.change < 0 ? 'danger' : 'ok'}">${sum.change < 0 ? '−' : '+'}${rupiah(Math.abs(sum.change))}</strong></div>
            <ul class="statement__list">${list.map((x) => {
              const acc = fin.getAccount(x.tx.accountId);
              const k = x.kind === 'admin' ? { emoji: '🏧', label: 'Biaya admin bank' } : fin.INTEREST_KINDS[x.kind];
              const note = x.kind === 'admin' ? x.tx.note.replace(/^Biaya admin bank( · )?/, '') : x.tx.note !== k.label ? x.tx.note : '';
              const detail = x.kind === 'admin' ? 'tanpa pajak' : `${rupiah(x.gross)} − pajak ${fmtRate(x.rate)}%${x.admin ? ` − admin ${rupiah(x.admin)}` : ''}`;
              return `<li>
                <span class="statement__icon">${k.emoji}</span>
                <span class="statement__main"><b>${esc(k.label)}${x.kind !== 'admin' && x.admin ? ' + admin' : ''}</b><small>${dateLabel(x.tx.date)}${acc ? ` · ${esc(acc.name)}` : ''}${note ? ` · ${esc(note)}` : ''}</small></span>
                <span class="statement__amt"><b class="text-${x.change < 0 ? 'danger' : 'ok'}">${x.change < 0 ? '−' : '+'}${rupiah(Math.abs(x.change))}</b><small>${detail}</small></span>
                <button class="icon-btn icon-btn--plain icon-btn--sm" data-del="${x.tx.id}" aria-label="Hapus">🗑️</button>
              </li>`;
            }).join('')}</ul>`
            : emptyState('💹', 'Belum ada catatan', 'Bunga & biaya admin bank yang dicatat pada periode ini akan muncul di sini.')}
        </section>`;
      box.querySelectorAll('[data-del]').forEach((b) =>
        b.addEventListener('click', async () => {
          if (!(await confirmDialog('Hapus catatan ini (bunga, pajak & biaya adminnya)? Saldo rekening ikut menyesuaikan.', { okText: 'Hapus', danger: true }))) return;
          fin.deleteInterest(b.dataset.del);
          toast('Catatan dihapus');
          drawHistory();
        })
      );
    };
    periodFilter(el.querySelector('[data-period]'), (r) => {
      range = r;
      drawHistory();
    }, 'this-year', { startDay: fin.getPeriodStartDay() });
  },
};
