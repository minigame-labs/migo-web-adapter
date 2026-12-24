// Bytes the page holds -- a data: URL, an object URL -- as a file of the runtime's temporary directory: its fonts and its
// sounds are read by path. A page plays one data: URL again and again (jsfxr makes each effect a WAV in one, and sets it
// on a new Audio for every shot), so a URL's file is written once and kept while an element has it, and a few after that.

const IDLE_FILES = 32;
const held = new Map(); // URL -> { path, uses }
let made = 0;

const host = () => (typeof migo !== "undefined" ? migo : null);
const fileSystem = () => {
  const runtime = host();
  return runtime && typeof runtime.getFileSystemManager === "function" ? runtime.getFileSystemManager() : null;
};

/// `bytes` in a new temporary file, its name ending in `suffix`; its path, or null when it cannot be written.
export function writeTemporaryFile(bytes, name, suffix = "") {
  const fs = fileSystem();
  if (!fs) return null;
  const env = host().env;
  const path = `${(env && (env.TEMP_PATH || env.USER_DATA_PATH)) || "/tmp"}/migo-${name}-${++made}${suffix}`;
  try {
    fs.writeFileSync(path, bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    return path;
  } catch (_) {
    return null;
  }
}

export function removeTemporaryFile(path) {
  try { fileSystem().unlinkSync(path); } catch (_) { /* the directory is the session's and is cleared anyway */ }
}

/// The file of `url`, whose bytes `read` gives when it has none yet; null when there are none. One `releaseFile(url)` is
/// owed for each.
export function holdFile(url, read) {
  let entry = held.get(url);
  if (!entry) {
    const bytes = read();
    const path = bytes ? writeTemporaryFile(bytes, "sound") : null;
    if (!path) return null;
    entry = { path, uses: 0 };
  }
  entry.uses++;
  held.delete(url);
  held.set(url, entry);
  return entry.path;
}

export function releaseFile(url) {
  const entry = held.get(url);
  if (!entry || --entry.uses > 0) return;
  let idle = 0;
  for (const other of held.values()) if (other.uses <= 0) idle++;
  for (const [key, other] of held) {
    if (idle <= IDLE_FILES) break;
    if (other.uses > 0) continue;
    held.delete(key);
    removeTemporaryFile(other.path);
    idle--;
  }
}
