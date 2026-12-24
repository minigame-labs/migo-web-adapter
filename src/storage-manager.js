// `navigator.storage` (Storage Standard): how much a page may keep and does. What it keeps -- localStorage, IndexedDB -- is in
// the game's own storage and user files, which nothing evicts, so it is persistent without asking. The quota is what the
// platform gives a game: its storage's limit and 200 MB of files.
const MAKE = Symbol("storage");
const FILES = 200 * 1024 * 1024;

export class StorageManager {
  constructor(token) { if (token !== MAKE) throw new TypeError("Failed to construct 'StorageManager': Illegal constructor"); }
  async persist() { return true; }
  async persisted() { return true; }
  async estimate() {
    let info = {};
    try { info = globalThis.migo.getStorageInfoSync() || {}; } catch { /* a host without storage */ }
    return { quota: FILES + (Number(info.limitSize) || 0) * 1024, usage: (Number(info.currentSize) || 0) * 1024 };
  }
  get [Symbol.toStringTag]() { return "StorageManager"; }
}
export const storage = new StorageManager(MAKE);
