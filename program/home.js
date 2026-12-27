/**
 * Beranda — agenda "Hari ini" (kegiatan, ritual, jurnal), tagihan, ringkasan uang
 * & belanja, dan satu tombol Catat untuk semua input.
 */
import { esc, eyeButton } from '../service/ui.service.js';
import { rupiahShort } from '../service/format.service.js';
import * as inv from '../service/inventory.service.js';
import * as fin from '../service/finance.service.js';
import { syncState, onSyncChange } from '../service/sync.service.js';
import * as act from '../service/activity.service.js';
import { today } from '../service/format.service.js';
import { todoRow } from './shared/todo-row.js';
import { can, isAdmin } from '../service/access.service.js';
import { glyph } from '../style/icons.js';
import * as bill from '../service/bill.service.js';
import * as hl from '../service/health.service.js';
import * as dt from '../service/diet.service.js';
import { billRow, openPaySheet } from './finance/tagihan.js';
import * as care from '../service/care.service.js';
import { careSheet } from './calendar/care.js';
import { openCatatSheet } from './shared/section.js';
import { getStyle } from '../service/theme.service.js';

/** Maskot rumah tersenyum (gaya Lucu). Warna atap ikut warna aksen. */
const MASCOT = `<svg class="mascot" viewBox="0 0 120 120" aria-hidden="true">
  <rect class="m-body" x="24" y="48" width="72" height="56" rx="16" stroke="#2b2118" stroke-width="3"/>
  <path class="m-roof" d="M14 56 60 18l46 38" fill="none" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
  <rect class="m-chim" x="78" y="22" width="12" height="20" rx="3"/>
  <circle class="m-ink" cx="46" cy="72" r="4.5"/><circle class="m-ink" cx="74" cy="72" r="4.5"/>
  <circle cx="47.5" cy="70.5" r="1.4" fill="#fff"/><circle cx="75.5" cy="70.5" r="1.4" fill="#fff"/>
  <ellipse cx="38" cy="82" rx="6" ry="3.5" fill="#ffb3a7"/><ellipse cx="82" cy="82" rx="6" ry="3.5" fill="#ffb3a7"/>
  <path d="M52 84q8 7 16 0" fill="none" stroke="#2b2118" stroke-width="3" stroke-linecap="round"/>
  <path d="M98 30l3-6 3 6 6 3-6 3-3 6-3-6-6-3Z" fill="#ffd25a"/>
</svg>`;

/** Hari beruntun semua kegiatan beres (hari tanpa kegiatan dilewati, maks. 90 hari ke belakang). */
function activityStreak() {
  const d = new Date();
  const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const todayP = act.dayProgress(iso(d));
  let streak = todayP.total && todayP.done === todayP.total ? 1 : 0;
  for (let i = 0; i < 90; i++) {
    d.setDate(d.getDate() - 1);
    const p = act.dayProgress(iso(d));
    if (!p.total) continue;
    if (p.done < p.total) break;
    streak++;
  }
  return streak;
}

function greeting() {
  const h = new Date().getHours();
  if (h < 11) return ['Selamat pagi', '☀️'];
  if (h < 15) return ['Selamat siang', '🌤️'];
  if (h < 18) return ['Selamat sore', '🌇'];
  return ['Selamat malam', '🌙'];
}

const rerender = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

export default {
  path: '/',
  title: 'Home',
  render(el) {
    const [hello, icon] = greeting();
    const is = inv.summary();
    const finPeriod = fin.currentPeriod(); // periode tgl 25 s/d 24 (sesuai pengaturan)
    const fs = fin.summary(finPeriod);
    const low = inv.shoppingList().slice(0, 3);
    const empty = isAdmin() && is.totalItems === 0 && fs.income === 0 && fs.expense === 0;
    const sync = syncState();
    const pillHtml = (st) =>
      st.mode === 'cloud' ? `${SYNC_LABEL[st.status] || SYNC_LABEL.idle}${st.pending ? ` · ${st.pending} antri` : ''}` : '';
    const SYNC_LABEL = { synced: '☁️ Tersinkron', syncing: '🔄 Sinkron…', offline: '📴 Offline', error: '⚠️ Gagal sinkron', idle: '☁️ Online' };

    // Agenda hari ini: kegiatan + ritual skincare + jurnal (gabungan Activities & Calendar)
    const tasks = can('kegiatan') ? act.tasksForDate(today()) : [];
    const ordered = [...tasks.filter((t) => !t.done), ...tasks.filter((t) => t.done)];
    const withCal = can('kalender');
    const slots = withCal && care.hasSetup() ? care.SLOTS.map((s) => ({ ...s, p: care.progress(today(), s.key) })).filter((s) => s.p.total) : [];
    const jr = withCal ? hl.getJournal(today()) : null;
    const total = tasks.length + slots.length + (withCal ? 1 : 0);
    const done = tasks.filter((t) => t.done).length + slots.filter((s) => s.p.done === s.p.total).length + (jr ? 1 : 0);
    const extraRow = (attr, icon, title, sub, end) =>
      `<li><button class="day-row" ${attr}><span class="day-row__ic tone-lavender">${icon}</span><span class="day-row__tx"><b>${title}</b><small>${sub}</small></span>${end}</button></li>`;
    let infoLine = '';
    if (withCal) {
      const ct = hl.cycleToday();
      const dietPlan = dt.getPlan();
      infoLine = [
        ct ? (ct.inPeriod ? `🩸 Haid hari ke-${ct.cycleDay}` : ct.late ? `🌸 Haid terlambat ${-ct.daysToNext} hari` : `🌸 Haid ±${ct.daysToNext} hari lagi${ct.fertileNow ? ' · 🌱 masa subur' : ''}`) : '',
        dietPlan ? `🥗 ${esc(dt.homeLine(dietPlan))}` : '',
      ].filter(Boolean).join(' · ');
    }
    let heroHtml = '';
    if (total && getStyle() === 'lucu') {
      const left = total - done;
      const streak = can('kegiatan') ? activityStreak() : 0;
      const title = !left ? 'Hari ini beres semua! 🎉' : done === 0 ? 'Yuk, mulai hari ini!' : `${left} lagi, hari ini beres!`;
      heroHtml = `<section class="mascot-hero">
        <div class="mascot-hero__tx">
          <h2>${title}</h2>
          <div class="bar"><span style="width:${Math.round((done / total) * 100)}%"></span></div>
          ${streak ? `<span class="mascot-hero__chip">🔥 ${streak} hari beruntun</span>` : `<span class="mascot-hero__chip"><b>${done}/${total}</b> selesai</span>`}
        </div>
        ${MASCOT}
      </section>`;
    }
    const agendaHtml = !total ? '' : `
      <section class="card agenda todo-home">
        <div class="card__head">
          <h2>Hari ini</h2>
          <span class="muted small">${done} dari ${total} selesai</span>
        </div>
        <div class="bar"><span style="width:${total ? Math.round((done / total) * 100) : 0}%"></span></div>
        ${ordered.length ? `<ul class="todo-list">${ordered.slice(0, 6).map((t) => todoRow(t, today(), { compact: true })).join('')}</ul>` : ''}
        ${withCal ? `<ul class="agenda-extra day-rows">
          ${slots.map((s) => extraRow(`data-care="${s.key}"`, s.icon, s.label, `${s.p.done}/${s.p.total} langkah`, `<span class="badge badge--${s.p.done === s.p.total ? 'ok' : 'info'}">${s.p.done === s.p.total ? '✓' : `${s.p.done}/${s.p.total}`}</span>`)).join('')}
          ${extraRow('data-journal', jr ? hl.moodIcon(jr) : '📝', 'Jurnal hari ini', jr ? 'sudah diisi' : 'gimana perasaanmu hari ini?', '<span class="day-row__go">›</span>')}
        </ul>` : ''}
        ${infoLine ? `<p class="small muted">${infoLine}</p>` : ''}
        <div class="link-row">
          ${can('kegiatan') ? `<a href="#/kegiatan">${tasks.length > 6 ? `Semua ${tasks.length} kegiatan` : 'Atur kegiatan'} ›</a>` : ''}
          ${withCal ? '<a href="#/kalender">Calendar ›</a>' : ''}
        </div>
      </section>`;

    // Tagihan yang jatuh tempo ≤ 7 hari lagi / terlambat
    const dueBills = can('finance') ? bill.dueSoon(7) : [];
    const billsHtml = dueBills.length
      ? `<section class="card">
          <div class="card__head"><h2>📅 Bills Due</h2><a class="link" href="#/finance/tagihan">Semua ›</a></div>
          <ul class="bill-list">${dueBills.slice(0, 4).map((x) => billRow(x)).join('')}</ul>
        </section>`
      : '';

    // Deposito jatuh tempo → pengingat input bunga
    const deposits = can('finance') ? fin.depositsDue() : [];
    const depositHtml = deposits.length
      ? `<section class="card">
          <div class="card__head"><h2>📜 Deposits Due</h2><a class="link" href="#/finance/bunga">Interest ›</a></div>
          <div class="due-banner">${deposits.map((x) => `<div class="due-row"><span><b>${esc(x.account.name)}</b><small class="text-${x.days < 0 ? 'danger' : 'warn'}">jatuh tempo ${x.days < 0 ? `lewat ${-x.days} hari` : x.days === 0 ? 'hari ini' : `${x.days} hari lagi`} · input bunganya</small></span>
            <a class="btn btn--primary btn--sm" href="#/finance/bunga?id=${x.account.id}&kind=deposito&basis=balance">Input bunga</a></div>`).join('')}</div>
        </section>`
      : '';

    const menuCount = ['inventory', 'finance', 'kegiatan', 'kalender', 'resep'].filter(can).length;
    const tiles = [
      can('finance') && `<a class="home-tile tone-lavender" href="#/finance"><small>UANG BULAN INI</small><b>${rupiahShort(fs.net)}</b><span>masuk ${rupiahShort(fs.income)} · keluar ${rupiahShort(fs.expense)}</span></a>`,
      can('inventory') && `<a class="home-tile tone-mint" href="#/inventory/belanja"><small>PERLU DIBELI</small><b>${is.lowStock} barang</b><span>${low.length ? esc(low.slice(0, 2).map((i) => i.name).join(', ')) + (is.lowStock > 2 ? ', …' : '') : 'stok aman'}${is.expiring ? ` · ${is.expiring} hampir kedaluwarsa` : ''}</span></a>`,
    ].filter(Boolean);
    const showFab = can('finance') || can('inventory');

    el.innerHTML = `
      <header class="home-head">
        <div>
          <p class="muted">${hello} ${icon}</p>
          <h1>Rumah<span class="accent-word">ku</span></h1>
          ${sync.mode === 'cloud' ? `<a class="sync-pill sync-pill--${sync.status}" href="#/settings" data-sync-pill>${pillHtml(sync)}</a>` : ''}
        </div>
        <div class="row gap-sm">${can('finance') ? eyeButton() : ''}<a class="icon-btn" href="#/settings" aria-label="Settings">${glyph('⚙️')}</a></div>
      </header>

      ${empty ? `
      <div class="notice tone-lavender">
        👋 Data masih kosong. <a class="link" href="#/settings">Load Sample Data</a> untuk mencoba, atau langsung mulai input.
      </div>` : ''}

      ${heroHtml}

      ${agendaHtml}

      ${billsHtml}

      ${depositHtml}

      ${tiles.length ? `<div class="home-tiles">${tiles.join('')}</div>` : ''}

      ${menuCount ? '' : `<div class="notice tone-lavender">🔒 Akun ini belum diberi akses menu. Minta admin membuka menu lewat <b>Settings → Configure</b>.</div>`}

      ${showFab ? `<button class="fab" data-catat aria-label="Catat"><b>＋</b>Catat</button>` : ''}`;

    el.querySelector('[data-catat]')?.addEventListener('click', () => openCatatSheet({ withStock: true }));
    el.querySelectorAll('[data-care]').forEach((b) => b.addEventListener('click', () => careSheet(today(), b.dataset.care, { onChange: rerender })));
    el.querySelector('[data-journal]')?.addEventListener('click', () => (location.hash = `#/kalender?d=${today()}`));

    el.querySelectorAll('[data-pay]').forEach((b) =>
      b.addEventListener('click', () => openPaySheet(b.dataset.pay, b.dataset.month, () => rerender()))
    );

    el.querySelectorAll('[data-toggle]').forEach((b) =>
      b.addEventListener('click', () => {
        act.toggleDone(b.dataset.toggle, today());
        rerender(); // render ulang lewat router (listener lama dibersihkan)
      })
    );

    const pill = el.querySelector('[data-sync-pill]');
    return onSyncChange((st) => {
      if (!pill) return;
      pill.className = `sync-pill sync-pill--${st.status}`;
      pill.textContent = pillHtml(st);
    });
  },
};
