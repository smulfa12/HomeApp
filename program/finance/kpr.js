/**
 * Loans — simulasi & jadwal angsuran KPR / kendaraan / pinjaman.
 * Pokok, bunga bertahap (floating), jangka waktu, mulai cicilan →
 * jadwal per bulan (pokok, bunga, sisa), posisi bulan ini, tautan ke Bills.
 */
import { pageHeader, esc, toast, openSheet, bindMoneyInput, confirmDialog, emptyState, options } from '../../service/ui.service.js';
import { rupiah, rupiahShort, parseNumber, thisMonth, monthLabel, number } from '../../service/format.service.js';
import * as fin from '../../service/finance.service.js';
import * as loan from '../../service/loan.service.js';
import * as bill from '../../service/bill.service.js';
import { navigate } from '../../service/router.service.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const monShort = (ym) => `${MON[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const pct = (n) => `${String(n).replace('.', ',')}%`;
const billFor = (l) => (l.accountId ? bill.listBills({ includeArchived: true }).find((b) => b.loanAccountId === l.accountId) : null);

export default {
  path: '/finance/kpr',
  title: 'Loans',
  render(el, params) {
    const openYears = new Set();

    const draw = () => {
      const l = params.id ? loan.getLoan(params.id) : null;
      if (l) return drawDetail(l);
      const list = loan.listLoans();
      el.innerHTML = `
        ${pageHeader({ title: 'Loans', subtitle: 'Simulasi & jadwal cicilan KPR', emoji: '🏠', tone: 'lavender', back: '#/finance', eye: true })}
        <button class="btn btn--primary btn--block" data-add>➕ Tambah Simulasi Pinjaman</button>
        ${list.length
          ? list.map((x) => {
              const s = loan.summary(x);
              const progress = Math.round((s.principalPaidSchedule / x.principal) * 100);
              return `
              <a class="card loan-card" href="#/finance/kpr?id=${x.id}">
                <div class="card__head"><h2>🏠 ${esc(x.name)}</h2><span class="badge badge--${s.status === 'lunas' ? 'ok' : s.status === 'belum' ? 'info' : 'warn'}">${s.status === 'berjalan' ? `bulan ke-${s.k} / ${x.tenorMonths}` : s.status === 'lunas' ? 'lunas' : `mulai ${monShort(x.startMonth)}`}</span></div>
                <div class="bar"><span style="width:${Math.min(100, progress)}%"></span></div>
                <div class="kv"><span>Cicilan bulan ini</span><strong>${s.current ? rupiah(s.current.payment) : '-'}</strong></div>
                ${s.current ? `<p class="muted small">Pokok ${rupiah(s.current.principal)} · bunga ${rupiah(s.current.interest)} (${pct(s.current.rate)})</p>` : ''}
                <div class="kv"><span>Sisa pokok (jadwal)</span><strong>${rupiah(s.scheduledBalance)}</strong></div>
              </a>`;
            }).join('')
          : `<section class="card">${emptyState('🏠', 'Belum ada simulasi', 'Masukkan pokok, bunga (bisa bertahap untuk floating), jangka waktu & bulan mulai — jadwal angsuran langsung terhitung.')}</section>`}`;
      el.querySelector('[data-add]').addEventListener('click', () => openForm());
    };

    /* ---------- Detail pinjaman ---------- */
    const drawDetail = (l) => {
      const s = loan.summary(l);
      const b = billFor(l);
      const progress = Math.round((s.principalPaidSchedule / l.principal) * 100);
      const years = [...new Set(s.rows.map((r) => r.month.slice(0, 4)))];
      if (!openYears.size) openYears.add((s.current?.month || s.rows[0].month).slice(0, 4));

      el.innerHTML = `
        ${pageHeader({ title: l.name, subtitle: s.status === 'berjalan' ? `Bulan ke-${s.k} dari ${l.tenorMonths}` : s.status === 'lunas' ? 'Sudah lunas' : `Mulai ${monthLabel(l.startMonth)}`, emoji: '🏠', tone: 'lavender', back: '#/finance/kpr', eye: true })}

        <section class="hero-num tone-lavender">
          <span>${s.current ? `Cicilan ${monthLabel(s.current.month)}` : s.status === 'lunas' ? 'Pinjaman lunas 🎉' : 'Cicilan pertama'}</span>
          <strong>${rupiah((s.current || s.rows[0]).payment)}</strong>
          <small>Pokok ${rupiah((s.current || s.rows[0]).principal)} · bunga ${rupiah((s.current || s.rows[0]).interest)} · ${pct((s.current || s.rows[0]).rate)}/thn</small>
          <div class="bar"><span style="width:${Math.min(100, progress)}%"></span></div>
          <small>${progress}% pokok terbayar sesuai jadwal</small>
        </section>

        <section class="card">
          <div class="kv"><span>Pokok pinjaman</span><strong>${rupiah(l.principal)}</strong></div>
          <div class="kv"><span>Sisa pokok (jadwal, awal bulan ini)</span><strong>${rupiah(s.scheduledBalance)}</strong></div>
          ${s.account ? `<div class="kv"><span>Sisa hutang tercatat (${esc(s.account.name)})</span><strong>${rupiah(s.recordedBalance)}</strong></div>` : ''}
          <div class="kv"><span>Jangka waktu</span><strong>${l.tenorMonths} bulan (${number(l.tenorMonths / 12)} th)</strong></div>
          <div class="kv"><span>Mulai – lunas</span><strong>${monShort(l.startMonth)} – ${monShort(s.endMonth)}</strong></div>
          <div class="kv"><span>Total bunga s/d lunas</span><strong class="text-danger">${rupiah(s.totalInterest)}</strong></div>
          <div class="kv"><span>Total dibayar</span><strong>${rupiah(s.totalPayment)}</strong></div>
          ${s.account ? `<div class="kv"><span>Cicilan tercatat</span><strong>${s.paidCount} bulan</strong></div>` : ''}
          <p class="muted small">📈 ${esc(loan.rateText(l))} · ${l.method === 'flat' ? 'Flat' : 'Anuitas'}</p>
          <div class="row gap-sm">
            <button class="btn btn--soft grow" data-edit>✏️ Ubah</button>
            <button class="btn btn--danger-soft grow" data-del>🗑️ Hapus</button>
          </div>
        </section>

        <section class="card">
          <h2>📅 Bills</h2>
          ${!l.accountId
            ? '<p class="muted small">Tautkan ke akun hutang (✏️ Ubah) supaya bisa dibuatkan tagihan bulanan di Bills & cicilan yang dibayar ikut tercatat.</p>'
            : b
              ? `<p class="small">Tertaut ke tagihan <b>${esc(b.name)}</b> (tgl ${b.dueDay}). Saat bayar, total & bunga terisi otomatis sesuai jadwal bulan itu.</p>
                 <a class="btn btn--soft btn--block" href="#/finance/tagihan">Buka Bills ›</a>`
              : `<p class="muted small">Belum ada tagihan bulanan untuk pinjaman ini.</p>
                 <div class="row gap-sm"><label class="field grow"><span>Jatuh tempo tgl</span><input class="input" type="number" min="1" max="31" value="25" data-due /></label>
                 <button class="btn btn--primary" data-mkbill>📅 Buat tagihan</button></div>`}
        </section>

        <section class="card">
          <div class="card__head"><h2>🧾 Jadwal angsuran</h2><span class="muted small">${l.tenorMonths} bulan</span></div>
          ${years.map((y) => {
            const rows = s.rows.filter((r) => r.month.startsWith(y));
            const open = openYears.has(y);
            const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
            return `
            <div class="loan-year ${open ? 'is-open' : ''}">
              <button class="loan-year__head" data-year="${y}">
                <span><b>${y}</b> <small class="muted">bln ${rows[0].no}–${rows[rows.length - 1].no}</small></span>
                <span class="loan-year__sum"><small>pokok ${rupiahShort(sum('principal'))} · bunga ${rupiahShort(sum('interest'))}</small> ${open ? '▲' : '▼'}</span>
              </button>
              ${open ? `<ul class="loan-rows">${rows.map((r) => {
                const isNow = r.month === thisMonth();
                const paid = s.paid.has(r.month);
                return `<li class="${isNow ? 'is-now' : ''} ${paid ? 'is-paid' : ''}">
                  <span class="loan-rows__no">${paid ? '✅' : isNow ? '▶' : r.no}</span>
                  <span class="loan-rows__main"><b>${monShort(r.month)}</b><small>bln ${r.no} · ${pct(r.rate)}</small></span>
                  <span class="loan-rows__amt"><b>${rupiah(r.payment)}</b><small>pokok ${rupiahShort(r.principal)} · bunga ${rupiahShort(r.interest)}</small><small>sisa ${rupiahShort(r.balance)}</small></span>
                </li>`;
              }).join('')}</ul>` : ''}
            </div>`;
          }).join('')}
        </section>`;

      el.querySelectorAll('[data-year]').forEach((btn) =>
        btn.addEventListener('click', () => {
          const y = btn.dataset.year;
          openYears.has(y) ? openYears.delete(y) : openYears.add(y);
          drawDetail(l);
        })
      );
      el.querySelector('[data-edit]').addEventListener('click', () => openForm(l));
      el.querySelector('[data-del]').addEventListener('click', async () => {
        if (!(await confirmDialog(`Hapus simulasi "${l.name}"? Transaksi & tagihan yang sudah tercatat tidak ikut terhapus.`, { okText: 'Hapus', danger: true }))) return;
        loan.deleteLoan(l.id);
        toast('Simulasi dihapus');
        navigate('/finance/kpr');
      });
      el.querySelector('[data-mkbill]')?.addEventListener('click', () => {
        try {
          bill.saveBill({
            name: `Cicilan ${l.name}`, icon: '🏠', amount: (s.current || s.rows[0]).payment, category: fin.INSTALLMENT_CATEGORY.name,
            accountId: '', loanAccountId: l.accountId, dueDay: el.querySelector('[data-due]').value, intervalMonths: 1,
            startMonth: s.current ? thisMonth() : l.startMonth,
          });
          toast('📅 Tagihan cicilan dibuat di Bills');
          drawDetail(l);
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    };

    /* ---------- Form tambah / ubah ---------- */
    const openForm = (l = null) => {
      const loans = fin.listAccounts('liability');
      let rates = l?.rates?.length ? l.rates.map((r) => ({ ...r })) : [{ from: 1, rate: '' }];
      const sheet = openSheet({
        title: l ? `✏️ ${l.name}` : '🏠 Simulasi Pinjaman',
        body: `
          <form class="form" data-loanform autocomplete="off">
            <label class="field"><span>Nama</span><input class="input" name="name" maxlength="40" required placeholder="cth. KPR Rumah" value="${esc(l?.name || '')}" /></label>
            <label class="field"><span>Akun hutang <small class="muted">(opsional — untuk tautan ke Bills & cicilan tercatat)</small></span>
              <select class="input" name="accountId"><option value="">— simulasi saja —</option>${options(loans, l?.accountId, { valueKey: 'id', labelKey: (a) => `${fin.accountIcon(a)} ${a.name}` })}</select></label>
            <label class="field"><span>Pokok pinjaman</span>
              <div class="money tone-lavender"><span>Rp</span><input name="principal" inputmode="numeric" placeholder="0" value="${l ? l.principal.toLocaleString('id-ID') : ''}" /></div></label>
            <div class="grid-2">
              <label class="field"><span>Jangka waktu</span>
                <div class="row gap-sm"><input class="input" name="tenor" type="number" min="1" inputmode="numeric" value="${l ? (l.tenorMonths % 12 === 0 ? l.tenorMonths / 12 : l.tenorMonths) : ''}" placeholder="20" />
                <select class="input" name="unit"><option value="12" ${!l || l.tenorMonths % 12 === 0 ? 'selected' : ''}>tahun</option><option value="1" ${l && l.tenorMonths % 12 !== 0 ? 'selected' : ''}>bulan</option></select></div></label>
              <label class="field"><span>Cicilan pertama</span><input class="input" type="month" name="startMonth" value="${l?.startMonth || thisMonth()}" required /></label>
            </div>
            <label class="field"><span>Metode</span><select class="input" name="method">${loan.METHODS.map(([k, t]) => `<option value="${k}" ${k === (l?.method || 'annuity') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
            <div class="field"><span>Suku bunga per tahun <small class="muted">(floating: tambah baris untuk bulan berikutnya)</small></span>
              <div class="rate-rows" data-rates></div>
              <button type="button" class="btn btn--soft btn--sm" data-addrate>➕ Tambah perubahan bunga</button>
            </div>
            <div class="interest-calc" data-preview></div>
            <button class="btn btn--primary btn--block" type="submit">💾 Simpan & Lihat Jadwal</button>
          </form>`,
      });
      const f = sheet.el.querySelector('[data-loanform]');
      bindMoneyInput(f.principal);
      const tenorMonths = () => Math.round((Number(f.tenor.value) || 0) * Number(f.unit.value));
      const ratesBox = f.querySelector('[data-rates]');
      const draft = () => ({
        id: l?.id, name: f.name.value, accountId: f.accountId.value, principal: parseNumber(f.principal.value),
        tenorMonths: tenorMonths(), startMonth: f.startMonth.value, method: f.method.value, rates,
      });
      const preview = () => {
        const d = draft();
        const box = f.querySelector('[data-preview]');
        const cleaned = loan.cleanRates(d.rates, d.tenorMonths || 1);
        if (!(d.principal > 0) || !(d.tenorMonths > 0) || !cleaned.length || !/^\d{4}-\d{2}$/.test(d.startMonth)) {
          box.innerHTML = '<p class="muted small">Isi pokok, jangka waktu & bunga untuk melihat perkiraan cicilan.</p>';
          return;
        }
        const rows = loan.schedule({ ...d, rates: cleaned });
        const changes = cleaned.map((r) => rows[r.from - 1]).filter(Boolean);
        box.innerHTML = `
          ${changes.map((r) => `<div class="kv"><span>Cicilan mulai bln ${r.no} (${pct(r.rate)})</span><strong>${rupiah(r.payment)}</strong></div>`).join('')}
          <div class="kv"><span>Total bunga</span><strong class="text-danger">${rupiah(rows.reduce((t, r) => t + r.interest, 0))}</strong></div>
          <div class="kv interest-calc__net"><span>Lunas</span><strong>${monShort(rows[rows.length - 1].month)}</strong></div>`;
      };
      const drawRates = () => {
        ratesBox.innerHTML = rates
          .map((r, i) => `
            <div class="rate-row">
              <label><small>mulai bulan ke</small><input class="input input--sm" type="number" min="1" data-rfrom="${i}" value="${i === 0 ? 1 : r.from}" ${i === 0 ? 'disabled' : ''} /></label>
              <label><small>bunga %/thn</small><input class="input input--sm" inputmode="decimal" data-rrate="${i}" value="${r.rate === '' ? '' : String(r.rate).replace('.', ',')}" placeholder="cth. 7,5" /></label>
              ${i ? `<button type="button" class="icon-btn icon-btn--plain icon-btn--sm" data-rdel="${i}" aria-label="Hapus">✕</button>` : '<span class="rate-row__fixed">awal</span>'}
            </div>`)
          .join('');
        ratesBox.querySelectorAll('[data-rfrom]').forEach((inp) => inp.addEventListener('input', () => ((rates[inp.dataset.rfrom].from = inp.value), preview())));
        ratesBox.querySelectorAll('[data-rrate]').forEach((inp) => inp.addEventListener('input', () => ((rates[inp.dataset.rrate].rate = inp.value), preview())));
        ratesBox.querySelectorAll('[data-rdel]').forEach((btn) => btn.addEventListener('click', () => (rates.splice(Number(btn.dataset.rdel), 1), drawRates(), preview())));
      };
      f.querySelector('[data-addrate]').addEventListener('click', () => {
        const last = rates[rates.length - 1];
        rates.push({ from: (Number(last.from) || 1) + 36, rate: '' });
        drawRates();
      });
      ['input', 'change'].forEach((ev) => f.addEventListener(ev, (e) => !e.target.matches('[data-rfrom],[data-rrate]') && preview()));
      drawRates();
      preview();
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          const saved = loan.saveLoan(draft());
          sheet.close();
          toast('💾 Simulasi disimpan');
          if (params.id === saved.id) draw();
          else navigate(`/finance/kpr?id=${saved.id}`);
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    };

    draw();
  },
};
