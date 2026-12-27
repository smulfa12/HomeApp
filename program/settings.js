/**
 * Pengaturan — status database, backup / restore, data contoh, reset.
 */
import { pageHeader, toast, confirmDialog, confirmTyped, esc } from '../service/ui.service.js';
import { exportAll, importAll, clearAll, storageUsage } from '../service/storage.service.js';
import { loadDemoData } from '../service/demo.service.js';
import { today } from '../service/format.service.js';
import { syncState, onSyncChange, syncNow, logout } from '../service/sync.service.js';
import { navigate } from '../service/router.service.js';
import { APP_VERSION } from '../service/version.service.js';
import { can, isAdmin, isManaged } from '../service/access.service.js';
import * as notif from '../service/notification.service.js';
import { glyph } from '../style/icons.js';
import * as theme from '../service/theme.service.js';

const STATUS = {
  synced: ['ok', '✅ Tersinkron'],
  syncing: ['info', '🔄 Menyinkronkan…'],
  offline: ['warn', '📴 Offline — tersimpan di HP'],
  error: ['danger', '⚠️ Gagal sinkron'],
  idle: ['info', '☁️ Terhubung'],
};

function timeLabel(iso) {
  if (!iso) return 'belum pernah';
  const d = new Date(iso);
  return d.toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function dbCard(s) {
  if (s.mode === 'local') {
    return `
      <section class="card">
        <div class="card__head"><h2>🗄️ Database</h2><span class="badge badge--warn">Mode lokal</span></div>
        <p class="small muted">Data hanya tersimpan di HP ini. Hubungkan ke Supabase agar data aman di cloud dan bisa dipakai bersama keluarga
        (isi <code>service/supabase.config.js</code>, lihat README).</p>
      </section>`;
  }
  const [cls, label] = STATUS[s.status] || STATUS.idle;
  return `
    <section class="card">
      <div class="card__head"><h2>🗄️ Database Supabase</h2><span class="badge badge--${cls}">${label}</span></div>
      <div class="kv"><span>Akun</span><strong>${esc(s.user?.email || '-')}</strong></div>
      ${isManaged() ? `<div class="kv"><span>Role</span><strong>${isAdmin() ? '👑 Admin' : '🙂 User'}</strong></div>` : ''}
      <div class="kv"><span>Sinkron terakhir</span><strong>${timeLabel(s.lastSync)}</strong></div>
      <div class="kv"><span>Menunggu dikirim</span><strong>${s.pending} perubahan</strong></div>
      ${s.error && s.status === 'error' ? `<p class="small text-rose">${esc(s.error)}</p>` : ''}
      <div class="row gap-sm">
        <button class="btn btn--soft grow" data-sync>🔄 Sinkron sekarang</button>
        <button class="btn btn--ghost grow" data-logout>🚪 Keluar</button>
      </div>
    </section>`;
}

export default {
  path: '/settings',
  title: 'Settings',
  render(el) {
    const cloud = syncState().mode === 'cloud';
    const admin = isAdmin();
    const use = storageUsage();
    const usePct = Math.min(100, Math.round(use.ratio * 100));
    const useTxt = `Memori HP terpakai ${(use.used / 1048576).toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB dari ±5 MB (${usePct}%)`;
    const rows = [
      admin && isManaged() && '<a class="setting-row" href="#/configure"><span>' + glyph('🔐') + '</span><div><strong>Configure</strong><small>Role admin / user & menu yang boleh dibuka tiap akun</small></div></a>',
      can('finance') && '<a class="setting-row" href="#/finance/akun?from=settings"><span>' + glyph('💳') + '</span><div><strong>Accounts</strong><small>Tambah / atur tempat penyimpanan uang & hutang</small></div></a>',
      can('inventory') && '<a class="setting-row" href="#/inventory/lokasi-atur?from=settings"><span>' + glyph('📍') + '</span><div><strong>Inventory Locations</strong><small>Atur tempat penyimpanan barang</small></div></a>',
      can('finance') && '<a class="setting-row" href="#/finance/kategori?from=settings"><span>' + glyph('🗂️') + '</span><div><strong>Budget Categories</strong><small>Atur kategori pengeluaran & pemasukan sendiri</small></div></a>',
      `<button class="setting-row" data-export><span>${glyph('💾')}</span><div><strong>Backup</strong><small>Unduh file cadangan (.json)</small><small class="${usePct >= 80 ? 'storage-warn' : 'muted'}" data-storage>${usePct >= 80 ? '⚠️ ' : ''}${useTxt}</small></div></button>`,
      admin && `<label class="setting-row"><input type="file" accept="application/json" hidden data-import /><span>${glyph('📂')}</span><div><strong>Restore</strong><small>Dari file backup${cloud ? ' (menggantikan data di database)' : ''}</small></div></label>`,
      admin && '<button class="setting-row" data-demo><span>' + glyph('🧸') + '</span><div><strong>Load Sample Data</strong><small>Untuk mencoba semua fitur</small></div></button>',
      admin && `<button class="setting-row setting-row--danger" data-reset><span>${glyph('🗑️')}</span><div><strong>Delete All Data</strong><small>${cloud ? 'Termasuk di database, untuk semua anggota keluarga' : 'Tidak bisa dibatalkan'}</small></div></button>`,
    ].filter(Boolean);
    el.innerHTML = `
      ${pageHeader({ title: 'Settings', subtitle: cloud ? 'Data tersimpan di database Supabase' : 'Data tersimpan di HP ini', emoji: '⚙️', tone: 'sky' })}
      <div data-db>${dbCard(syncState())}</div>
      <section class="card settings">
        ${rows.join('')}
      </section>
      <section class="card" data-notif></section>
      <section class="card">
        <h2>🎨 Appearance</h2>
        <div class="segmented" role="radiogroup" aria-label="Gaya tampilan">
          ${theme.STYLES.map(([k, l]) => `<button type="button" data-style-pick="${k}" class="${theme.getStyle() === k ? 'on' : ''}">${l}</button>`).join('')}
        </div>
        <div class="accent-pick" data-accent-row role="radiogroup" aria-label="Warna tema" ${theme.getStyle() === 'lucu' ? '' : 'hidden'}>
          ${theme.ACCENTS.map(([k, l, c]) => `<button type="button" role="radio" aria-checked="${theme.getAccent() === k}" data-accent-pick="${k}" class="${theme.getAccent() === k ? 'on' : ''}"><span style="--c:${c}"></span>${l}</button>`).join('')}
        </div>
        <div class="segmented" role="radiogroup" aria-label="Tema">
          ${theme.MODES.map(([k, l]) => `<button type="button" data-theme-mode="${k}" class="${theme.getMode() === k ? 'on' : ''}">${l}</button>`).join('')}
        </div>
        <p class="muted small">Auto mengikuti pengaturan gelap/terang HP.</p>
      </section>
      <section class="card">
        <h2>📱 Install on Phone</h2>
        <p class="small muted">Android (Chrome): menu ⋮ → <b>Tambahkan ke layar utama</b>.<br/>iPhone (Safari): tombol Bagikan → <b>Add to Home Screen</b>.</p>
      </section>
      <p class="muted small center">Rumahku ${APP_VERSION} · dibuat dengan 🤍</p>`;

    const dbBox = el.querySelector('[data-db]');
    const bindDb = () => {
      dbBox.querySelector('[data-sync]')?.addEventListener('click', async () => {
        const ok = await syncNow();
        toast(ok ? '✅ Data tersinkron' : 'Belum bisa sinkron, coba lagi nanti', ok ? 'ok' : 'warn');
      });
      dbBox.querySelector('[data-logout]')?.addEventListener('click', async () => {
        const { pending } = syncState();
        const msg = pending
          ? `Masih ada ${pending} perubahan yang belum terkirim ke database dan akan hilang. Tetap keluar?`
          : 'Keluar dari akun? Data di HP ini akan dibersihkan (tetap aman di database).';
        if (!(await confirmDialog(msg, { okText: 'Keluar', danger: pending > 0 }))) return;
        await logout();
        navigate('/login');
      });
    };
    bindDb();
    const stop = onSyncChange((s) => {
      dbBox.innerHTML = dbCard(s);
      bindDb();
    });

    /** Unduh backup JSON. Dipanggil manual & otomatis sebelum tindakan berbahaya. */
    const downloadBackup = (suffix = '') => {
      const blob = new Blob([JSON.stringify(exportAll(), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `rumahku-backup-${today()}${suffix}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    const who = cloud ? ' untuk SEMUA anggota keluarga (di database)' : ' di HP ini';
    const AUTO_BACKUP = 'Sebelum dilanjutkan, file backup data sekarang otomatis diunduh — simpan baik-baik untuk jaga-jaga.';

    el.querySelector('[data-export]').addEventListener('click', () => {
      downloadBackup();
      toast('💾 Backup diunduh');
    });

    el.querySelector('[data-import]')?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const payload = JSON.parse(await file.text());
        if (!payload || typeof payload.data !== 'object') throw new Error('Format backup tidak dikenali');
        const ok = await confirmTyped(`Semua data sekarang akan DIGANTI dengan isi file backup${who}.`, 'PULIHKAN', { okText: 'Pulihkan', detail: AUTO_BACKUP });
        e.target.value = '';
        if (!ok) return;
        downloadBackup('-sebelum-pulihkan');
        importAll(payload);
        toast('✅ Data dipulihkan');
        navigate('/');
      } catch (err) {
        toast(err.message || 'File tidak valid', 'error');
      }
    });

    el.querySelector('[data-demo]')?.addEventListener('click', async () => {
      const ok = await confirmTyped(`Data contoh akan MENGGANTIKAN semua data barang & keuangan${who}. Data asli kamu akan hilang.`, 'CONTOH', {
        okText: 'Isi Data Contoh',
        detail: AUTO_BACKUP,
      });
      if (!ok) return;
      downloadBackup('-sebelum-data-contoh');
      loadDemoData();
      toast('🧸 Data contoh dimuat');
      navigate('/');
    });

    el.querySelector('[data-reset]')?.addEventListener('click', async () => {
      const ok = await confirmTyped(`Semua data inventory & keuangan akan DIHAPUS PERMANEN${who}.`, 'HAPUS', {
        okText: 'Hapus Semua',
        detail: AUTO_BACKUP,
      });
      if (!ok) return;
      downloadBackup('-sebelum-hapus');
      clearAll();
      toast('Semua data dihapus');
      navigate('/');
    });

    /* ---------- Gaya & tema ---------- */
    el.querySelectorAll('[data-style-pick]').forEach((b) =>
      b.addEventListener('click', () => {
        theme.setStyle(b.dataset.stylePick);
        el.querySelectorAll('[data-style-pick]').forEach((x) => x.classList.toggle('on', x === b));
        el.querySelector('[data-accent-row]').hidden = b.dataset.stylePick !== 'lucu';
      })
    );
    el.querySelectorAll('[data-accent-pick]').forEach((b) =>
      b.addEventListener('click', () => {
        theme.setAccent(b.dataset.accentPick);
        el.querySelectorAll('[data-accent-pick]').forEach((x) => {
          x.classList.toggle('on', x === b);
          x.setAttribute('aria-checked', String(x === b));
        });
      })
    );
    el.querySelectorAll('[data-theme-mode]').forEach((b) =>
      b.addEventListener('click', () => {
        theme.setMode(b.dataset.themeMode);
        el.querySelectorAll('[data-theme-mode]').forEach((x) => x.classList.toggle('on', x === b));
      })
    );

    /* ---------- Notifikasi ---------- */
    const notifBox = el.querySelector('[data-notif]');
    const drawNotif = () => {
      const s = notif.getSettings();
      const perm = notif.permission();
      const on = s.enabled && perm === 'granted';
      const types = notif.TYPES.filter((t) => can(t.menu));
      notifBox.innerHTML = `
        <div class="card__head"><h2>🔔 Notifications</h2>
          ${perm === 'unsupported' ? '<span class="badge badge--info">tidak didukung</span>' : `<label class="toggle"><input type="checkbox" data-notif-on ${on ? 'checked' : ''} /><span></span></label>`}
        </div>
        ${perm === 'unsupported'
          ? '<p class="small muted">Browser ini belum mendukung notifikasi. Di iPhone: pasang aplikasi ke layar utama dulu (iOS 16.4+).</p>'
          : perm === 'denied'
            ? '<p class="small text-danger">Izin notifikasi diblokir. Buka pengaturan situs di browser → Notifikasi → Izinkan.</p>'
            : ''}
        ${on ? `
          <div class="notif-types">${types.map((t) => `<label class="switch-row"><input type="checkbox" data-notif-type="${t.key}" ${s.types[t.key] !== false ? 'checked' : ''} /> <span>${t.icon} ${t.label}</span></label>`).join('')}</div>
          <div class="push-status" data-push>${pushLine()}</div>
          <button class="btn btn--soft btn--block" data-notif-test>🔔 Kirim notifikasi uji</button>` : ''}
        <p class="small muted">${notif.pushSupported()
          ? 'Dengan server push aktif, pengingat tetap datang walau aplikasi ditutup (tagihan, stok & kedaluwarsa jam 07.00–22.00; kegiatan 15 menit sebelumnya).'
          : 'Pengingat muncul selama aplikasi terbuka atau berjalan di latar belakang. Bila aplikasi ditutup penuh, pengingat dikirim saat aplikasi dibuka lagi.'} Pengaturan ini khusus HP ini.</p>`;

      notifBox.querySelector('[data-notif-on]')?.addEventListener('change', async (e) => {
        try {
          if (e.target.checked) {
            await notif.enable();
            toast('🔔 Notifikasi aktif');
          } else notif.disable();
        } catch (err) {
          toast(err.message, 'error');
        }
        drawNotif();
      });
      notifBox.querySelectorAll('[data-notif-type]').forEach((c) =>
        c.addEventListener('change', () => notif.setType(c.dataset.notifType, c.checked))
      );
      notifBox.querySelector('[data-notif-test]')?.addEventListener('click', async () => {
        if (notif.pushInfo().ok) {
          try {
            await notif.sendPushTest();
            toast('Terkirim dari server — cek bilah notifikasi HP');
          } catch (err) {
            toast(err.message, 'error');
          }
          return;
        }
        notif.show('🏡 Rumahku', 'Notifikasi berhasil! Pengingat akan muncul seperti ini.', { tag: 'test' }).then(() => toast('Terkirim — cek bilah notifikasi HP'));
      });
      notifBox.querySelector('[data-push-retry]')?.addEventListener('click', async () => {
        notifBox.querySelector('[data-push]').innerHTML = '<span class="muted">⏳ Mendaftar ke server push…</span>';
        await notif.syncPush({ force: true });
        drawNotif();
      });
      if (on && notif.pushSupported() && !notif.pushInfo().checked) notif.syncPush().then(drawNotif);
      // status pengecekan otomatis di server
      const srv = notifBox.querySelector('[data-push-server]');
      if (srv && notif.pushInfo().ok) {
        notif.pushStatus().then((st) => (srv.innerHTML = serverLine(st))).catch(() => (srv.textContent = ''));
      }
    };
    const ago = (iso) => {
      const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
      return m < 1 ? 'baru saja' : m < 60 ? `${m} menit lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : `${Math.round(m / 1440)} hari lalu`;
    };
    const serverLine = (st) => {
      if (!st) return '';
      if (!st.hasRunInfo) return `<small class="muted">${isAdmin() ? 'Admin: jalankan SQL 025 untuk melihat status pengecekan server.' : ''}</small>`;
      if (!st.serverLastRun) return '<small class="text-warn">⏳ Server belum pernah mengecek otomatis. Tunggu ±5 menit.</small>';
      if (!st.serverOk) {
        const err = (st.serverErrors || []).slice(0, 2).join(' · ');
        return `<small class="text-warn">⚠️ Pengecekan server gagal (${ago(st.serverLastRun)})${err ? `: ${esc(err)}` : ''}${isAdmin() ? '. Admin: jalankan SQL 025.' : ''}</small>`;
      }
      const stale = Date.now() - new Date(st.serverLastRun).getTime() > 15 * 60000;
      return `<small class="${stale ? 'text-warn' : 'muted'}">${stale ? '⚠️' : '🕒'} Server terakhir mengecek ${ago(st.serverLastRun)}${st.lastOk ? ` · terakhir kirim ke HP ini ${ago(st.lastOk)}` : ''}</small>`;
    };
    // Baris status server push
    const pushLine = () => {
      if (!notif.pushSupported()) return cloudPushHint();
      const p = notif.pushInfo();
      if (!p.checked) return '<span class="muted">⏳ Memeriksa server push…</span>';
      if (p.ok) return '<span class="text-ok">✅ Server push aktif — pengingat datang walau aplikasi ditutup</span><span data-push-server></span>';
      return `<span class="text-warn">⚠️ Server push belum aktif: ${esc(p.error)}</span>
        ${isAdmin() ? '<small class="muted">Admin: jalankan SQL 023 & deploy fungsi rumahku-push (README → Web Push).</small>' : ''}
        <button class="btn btn--ghost btn--sm" data-push-retry>Coba lagi</button>`;
    };
    const cloudPushHint = () => (cloud ? '<span class="muted">📵 HP / browser ini belum mendukung server push. Di iPhone: pasang Rumahku ke Home Screen (iOS 16.4+).</span>' : '');
    drawNotif();

    return stop;
  },
};
