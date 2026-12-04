/**
 * Pilih rekening: kolom seperti dropdown yang bisa dicari.
 * Ketuk → semua rekening tampil; ketik (mulai 1 huruf) → langsung tersaring
 * berdasarkan nama, jenis, atau nomor rekening. Enter = pilih yang teratas.
 */
import { esc } from '../../service/ui.service.js';
import { rupiah } from '../../service/format.service.js';
import * as fin from '../../service/finance.service.js';

/**
 * el: wadah · accounts: daftar akun · selected: id terpilih
 * onChange(id) dipanggil saat rekening dipilih.
 * name: nama kolom tersembunyi (untuk dibaca form) · exclude: id yang disembunyikan
 */
export function accountPicker(el, { accounts, selected, onChange, label = 'Rekening', name = '', exclude = '' }) {
  let current = selected;
  let excluded = exclude;
  let active = 0; // baris yang disorot (keyboard)
  const nameOf = (id) => accounts.find((a) => a.id === id);

  el.innerHTML = `
    <div class="picker">
      <label class="field"><span>${esc(label)}</span>
        <div class="picker__box">
          <span class="picker__icon" data-icon></span>
          <input class="input picker__input" data-input role="combobox" aria-expanded="false" aria-autocomplete="list" autocomplete="off" placeholder="🔍 Ketik nama rekening…" />
          <span class="picker__caret" aria-hidden="true">▾</span>
        </div>
      </label>
      ${name ? `<input type="hidden" name="${esc(name)}" data-value />` : ''}
      <ul class="picker__list hidden" role="listbox" data-list></ul>
    </div>`;
  const input = el.querySelector('[data-input]');
  const list = el.querySelector('[data-list]');
  const icon = el.querySelector('[data-icon]');

  const hidden = el.querySelector('[data-value]');
  const showSelected = () => {
    if (hidden) hidden.value = current || '';
    const a = nameOf(current);
    input.value = a ? a.name : '';
    icon.textContent = a ? fin.accountIcon(a) : '💳';
  };

  const matches = (q) => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const found = accounts.filter((a) => a.id !== excluded).filter((a) => words.every((w) => `${a.name} ${a.group || ''} ${a.number || ''} ${a.type === 'liability' ? 'hutang' : ''}`.toLowerCase().includes(w)));
    if (!words.length) return found;
    // urutkan: nama diawali kata kunci → ada kata di nama yang diawali kata kunci → lainnya
    const rank = (a) => {
      const n = a.name.toLowerCase();
      if (n.startsWith(words[0])) return 0;
      if (n.split(/\s+/).some((x) => x.startsWith(words[0]))) return 1;
      return 2;
    };
    return found.map((a, i) => [rank(a), i, a]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map((x) => x[2]);
  };

  const render = (q = '') => {
    const found = matches(q);
    active = Math.min(active, Math.max(0, found.length - 1));
    list.innerHTML = found.length
      ? found
          .map(
            (a, i) => `<li role="option" aria-selected="${a.id === current}" class="picker__opt ${i === active ? 'is-active' : ''} ${a.id === current ? 'is-current' : ''}" data-id="${a.id}">
              <span class="picker__opt-icon">${fin.accountIcon(a)}</span>
              <span class="picker__opt-main"><b>${esc(a.name)}</b><small>${esc(a.group || '')}${a.type === 'liability' ? ' · hutang' : ''}</small></span>
              <small class="picker__opt-bal">${rupiah(fin.accountBalance(a))}</small>
            </li>`
          )
          .join('')
      : '<li class="picker__empty muted small">Tidak ada rekening yang cocok</li>';
    list.querySelectorAll('[data-id]').forEach((li) =>
      // pointerdown supaya terpilih sebelum input kehilangan fokus
      li.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        choose(li.dataset.id);
      })
    );
    return found;
  };

  const open = () => {
    list.classList.remove('hidden');
    input.setAttribute('aria-expanded', 'true');
    active = Math.max(0, accounts.findIndex((a) => a.id === current));
    render('');
  };
  const close = () => {
    list.classList.add('hidden');
    input.setAttribute('aria-expanded', 'false');
    showSelected();
  };
  const choose = (id) => {
    const changed = id !== current;
    current = id;
    close();
    input.blur();
    if (changed) onChange?.(id);
  };

  input.addEventListener('focus', () => {
    open();
    input.select(); // langsung bisa mengetik untuk mencari
  });
  input.addEventListener('input', () => {
    active = 0;
    list.classList.remove('hidden');
    render(input.value);
  });
  input.addEventListener('keydown', (e) => {
    const found = matches(list.classList.contains('hidden') ? '' : input.value === nameOf(current)?.name ? '' : input.value);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % Math.max(1, found.length);
      render(input.value === nameOf(current)?.name ? '' : input.value);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (found[active]) choose(found[active].id);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      input.blur();
    }
  });
  input.addEventListener('blur', () => setTimeout(close, 120));

  showSelected();
  return {
    get value() {
      return current;
    },
    set(id) {
      current = id;
      showSelected();
    },
    /** Sembunyikan satu rekening dari pilihan (mis. asal transfer di kolom tujuan). */
    setExclude(id) {
      excluded = id;
    },
  };
}
