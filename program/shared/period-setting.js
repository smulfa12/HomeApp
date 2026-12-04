/**
 * Pilihan periode laporan keuangan dengan tanggal mulai yang bisa diatur
 * (mis. tgl 25 → periode tgl 25 s/d tgl 24). Satu pengaturan untuk semua
 * laporan yang memakainya (tersimpan di 'fin.periodStartDay').
 *
 * Dipakai: Account Statement, Balance Sheet & P&L.
 */
import { periodFilter, toast } from '../../service/ui.service.js';
import * as fin from '../../service/finance.service.js';

/**
 * el: wadah · onChange({from, to}) dipanggil saat periode berubah (dan sekali di awal)
 * storageKey: kunci sessionStorage untuk mengingat pilihan (Periode ini / lalu / …)
 */
export function periodWithSetting(el, { onChange, storageKey }) {
  el.innerHTML = '<div class="tax-setting" data-periodset></div><div data-period></div>';
  const setBox = el.querySelector('[data-periodset]');
  let preset = (storageKey && sessionStorage.getItem(storageKey)) || 'this-month';

  const drawPeriod = () => {
    periodFilter(el.querySelector('[data-period]'), onChange, preset, { startDay: fin.getPeriodStartDay() });
    el.querySelectorAll('[data-period] [data-p]').forEach((b) =>
      b.addEventListener('click', () => {
        preset = b.dataset.p;
        if (storageKey) sessionStorage.setItem(storageKey, preset);
      })
    );
  };

  const drawSetting = (editing = false) => {
    const day = fin.getPeriodStartDay();
    setBox.innerHTML = editing
      ? `<span>📅 Periode mulai tgl</span>
         <input class="input input--sm period-day" data-day-in type="number" inputmode="numeric" min="1" max="28" value="${day}" />
         <button class="btn btn--primary btn--sm" data-day-save>Simpan</button>`
      : `<span>📅 Periode: tgl <b>${day}</b> s/d tgl <b>${day > 1 ? day - 1 : 'akhir bulan'}</b></span><button class="link small" data-day-edit>ubah</button>`;
    setBox.querySelector('[data-day-edit]')?.addEventListener('click', () => {
      drawSetting(true);
      setBox.querySelector('[data-day-in]').focus();
    });
    const save = () => {
      try {
        fin.setPeriodStartDay(setBox.querySelector('[data-day-in]').value);
        toast(`📅 Periode mulai tgl ${fin.getPeriodStartDay()}`);
        drawSetting();
        drawPeriod();
      } catch (err) {
        toast(err.message, 'error');
      }
    };
    setBox.querySelector('[data-day-save]')?.addEventListener('click', save);
    setBox.querySelector('[data-day-in]')?.addEventListener('keydown', (e) => e.key === 'Enter' && save());
  };

  drawSetting();
  drawPeriod();
}
