/**
 * Lingkungan browser minimal untuk tes di Node: localStorage & sessionStorage.
 * Dipasang lewat `node --import ./tests/setup.js --test` (lihat package.json).
 */
class MemoryStorage {
  constructor() {
    // method tidak enumerable → Object.keys(localStorage) hanya berisi key data, seperti di browser
    Object.defineProperties(this, {
      getItem: { value: (k) => (Object.prototype.hasOwnProperty.call(this, k) ? this[k] : null) },
      setItem: { value: (k, v) => { this[k] = String(v); } },
      removeItem: { value: (k) => { delete this[k]; } },
      clear: { value: () => Object.keys(this).forEach((k) => delete this[k]) },
      key: { value: (i) => Object.keys(this)[i] ?? null },
      length: { get: () => Object.keys(this).length },
    });
  }
}
globalThis.localStorage = new MemoryStorage();
globalThis.sessionStorage = new MemoryStorage();
