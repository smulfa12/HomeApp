/**
 * Agenda Home (gaya Lucu): menentukan apa yang "diucapkan" maskot.
 * Hanya logika, tanpa DOM, supaya bisa dites.
 */
import * as act from './activity.service.js';
import { today } from './format.service.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dot = (t) => String(t || '').replace(':', '.');
const nowHM = (now) => `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

/**
 * Isi balon maskot untuk agenda hari ini:
 * kegiatan yang sedang / akan berlangsung, yang terlewat, lalu sisanya di "Nanti".
 * slots = ritual [{key, label, icon, short, p:{done,total}}], journal = jurnal hari ini (atau null).
 */
export function mascotTalk({ tasks = [], slots = [], journal = null, withCal = false, canAdd = true, streak = 0, date = today(), now = new Date() }) {
  const hh = nowHM(now);
  const status = (t) => act.timeStatus(t, date, now);
  const open = tasks.filter((t) => !t.done);
  const late = open.filter((t) => status(t) === 'late');
  const current = open.find((t) => status(t) === 'now');
  const next = open.find((t) => t.time && t.time > hh);
  const anytime = open.filter((t) => !t.time);
  const care = slots.filter((s) => s.p.done < s.p.total);
  const slotNow = now.getHours() < 12 ? 'pagi' : now.getHours() >= 17 ? 'malam' : '';
  const careNow = care.find((s) => s.key === slotNow);
  const name = (t) => `<b>${esc(t.icon || '✅')} ${esc(t.title)}</b>`;

  let text;
  let primary = null;
  let featured = null;
  if (current) {
    featured = current;
    text = `Sekarang waktunya ${name(current)}${current.endTime ? ` sampai <b>${dot(current.endTime)}</b>` : ''}. Semangat!`;
  } else if (next) {
    featured = next;
    text = `Habis ini ${name(next)} jam <b>${dot(next.time)}</b> ya!`;
  } else if (anytime.length) {
    featured = anytime[0];
    text = `Masih ada ${name(anytime[0])}${anytime.length > 1 ? ` dan ${anytime.length - 1} lainnya` : ''} yang bisa dikerjakan kapan saja.`;
  }
  if (featured) primary = { kind: 'done', id: featured.id, label: '✓ Sudah beres' };
  else if (careNow) {
    text = `Tinggal <b>${careNow.icon} ${esc(careNow.label)}</b> nih, ${careNow.p.done} dari ${careNow.p.total} langkah.`;
    primary = { kind: 'care', id: careNow.key, label: '✨ Mulai ritual' };
  } else if (withCal && !journal && now.getHours() >= 17) {
    text = `${!late.length && tasks.length ? 'Hari ini beres semua! 🎉 ' : ''}Gimana harimu? Yuk tulis jurnal sebentar.`;
    primary = { kind: 'journal', label: '📝 Tulis jurnal' };
  } else if (!late.length) {
    text = tasks.length ? 'Hari ini beres semua! 🎉 Istirahat yang cukup ya.' : canAdd ? 'Belum ada kegiatan hari ini. Santai dulu, atau tambah kegiatan baru.' : 'Semua sudah beres. Santai dulu ya!';
    if (!tasks.length && canAdd) primary = { kind: 'add', label: '＋ Tambah kegiatan' };
  } else {
    text = '';
  }

  if (late.length) text = `${text} ${text ? 'Tadi ada' : 'Hari ini ada'} <b>${late.length} yang kelewat</b>, mau dicentang?`.trim();
  else if (featured && streak > 1) text += ` 🔥 ${streak} hari beruntun, lanjutkan!`;

  const later = [
    ...open.filter((t) => t !== featured && t.time && status(t) !== 'late').map((t) => ({ kind: 'task', id: t.id, icon: t.icon || '✅', top: dot(t.time), label: t.title })),
    ...open.filter((t) => t !== featured && !t.time).map((t) => ({ kind: 'task', id: t.id, icon: t.icon || '✅', top: 'Bebas', label: t.title })),
    ...care.filter((s) => s !== careNow || featured).map((s) => ({ kind: 'care', id: s.key, icon: s.icon, top: s.short, label: `Ritual ${s.p.done}/${s.p.total}` })),
    ...(withCal && !journal && primary?.kind !== 'journal' ? [{ kind: 'journal', id: '', icon: '📝', top: 'Jurnal', label: 'belum diisi' }] : []),
  ];
  return { text, primary, late, later };
}
