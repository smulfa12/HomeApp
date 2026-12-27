/**
 * Jadwal sholat — dihitung di aplikasi (tanpa internet) dengan parameter Kemenag RI:
 * Subuh sudut matahari −20°, Isya −18°, Ashar bayangan 1× (Syafi'i),
 * ihtiyat +2 menit. Selisih dengan jadwal resmi biasanya ≤ 2–3 menit.
 */
export const PRAYERS = [
  { key: 'subuh', label: 'Subuh' },
  { key: 'dzuhur', label: 'Dzuhur' },
  { key: 'ashar', label: 'Ashar' },
  { key: 'maghrib', label: 'Maghrib' },
  { key: 'isya', label: 'Isya' },
];

/** Kota: [nama, lintang, bujur, zona waktu (jam dari UTC)] */
export const CITIES = [
  ['Jakarta', -6.2088, 106.8456, 7], ['Bogor', -6.595, 106.8166, 7], ['Depok', -6.4025, 106.7942, 7], ['Tangerang', -6.1783, 106.6319, 7],
  ['Bekasi', -6.2383, 106.9756, 7], ['Bandung', -6.9175, 107.6191, 7], ['Cirebon', -6.732, 108.5523, 7], ['Semarang', -6.9667, 110.4167, 7],
  ['Yogyakarta', -7.7956, 110.3695, 7], ['Solo', -7.5755, 110.8243, 7], ['Surabaya', -7.2575, 112.7521, 7], ['Malang', -7.9666, 112.6326, 7],
  ['Serang', -6.1201, 106.1503, 7], ['Medan', 3.5952, 98.6722, 7], ['Padang', -0.9471, 100.4172, 7], ['Pekanbaru', 0.5071, 101.4478, 7],
  ['Palembang', -2.9761, 104.7754, 7], ['Lampung', -5.3971, 105.2668, 7], ['Banda Aceh', 5.5483, 95.3238, 7], ['Batam', 1.0456, 104.0305, 7],
  ['Pontianak', -0.0263, 109.3425, 7], ['Denpasar', -8.6705, 115.2126, 8], ['Mataram', -8.5833, 116.1167, 8], ['Banjarmasin', -3.3194, 114.5908, 8],
  ['Balikpapan', -1.2379, 116.8529, 8], ['Samarinda', -0.5022, 117.1536, 8], ['Makassar', -5.1477, 119.4327, 8], ['Manado', 1.4748, 124.8421, 8],
  ['Kupang', -10.1772, 123.607, 8], ['Ambon', -3.6954, 128.1814, 9], ['Jayapura', -2.5337, 140.718, 9],
];
export const DEFAULT_CITY = 'Jakarta';
export const cityInfo = (name) => CITIES.find((c) => c[0] === name) || CITIES[0];

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const fix = (a, b) => ((a % b) + b) % b;

function julian(y, m, d) {
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}

function sun(jd) {
  const D = jd - 2451545.0;
  const g = fix(357.529 + 0.98560028 * D, 360);
  const q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * Math.sin(rad(g)) + 0.02 * Math.sin(rad(2 * g)), 360);
  const e = 23.439 - 0.00000036 * D;
  const RA = fix(deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(L)), Math.cos(rad(L)))) / 15, 24);
  return { decl: deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(L)))), eqt: q / 15 - RA };
}

/** Jam (desimal, waktu lokal) untuk tanggal ISO di kota tertentu. */
export function prayerTimes(date, city = DEFAULT_CITY) {
  const [, lat, lng, tz] = cityInfo(city);
  const [y, m, d] = date.split('-').map(Number);
  const jd = julian(y, m, d) - lng / 360;
  const { decl, eqt } = sun(jd + 0.5);
  let eq = eqt;
  if (eq > 12) eq -= 24;
  if (eq < -12) eq += 24;
  const noon = 12 - eq + tz - lng / 15;
  const hourAngle = (angle) => {
    const c = (-Math.sin(rad(angle)) - Math.sin(rad(decl)) * Math.sin(rad(lat))) / (Math.cos(rad(decl)) * Math.cos(rad(lat)));
    return deg(Math.acos(Math.min(1, Math.max(-1, c)))) / 15;
  };
  const asrAngle = -deg(Math.atan(1 / (1 + Math.tan(rad(Math.abs(lat - decl))))));
  const ihtiyat = 2 / 60;
  return {
    subuh: noon - hourAngle(20) + ihtiyat,
    terbit: noon - hourAngle(0.833),
    dzuhur: noon + ihtiyat,
    ashar: noon + hourAngle(asrAngle) + ihtiyat,
    maghrib: noon + hourAngle(0.833) + ihtiyat,
    isya: noon + hourAngle(18) + ihtiyat,
  };
}

/** 15.2 → "15.12" */
export function hm(h) {
  const t = Math.round(h * 60);
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}.${String(t % 60).padStart(2, '0')}`;
}

/** Sholat berikutnya dari jam sekarang (desimal), atau null setelah Isya. */
export function nextPrayer(date, nowHour, city = DEFAULT_CITY) {
  const t = prayerTimes(date, city);
  const p = PRAYERS.find((x) => t[x.key] > nowHour);
  return p ? { ...p, time: hm(t[p.key]) } : null;
}
