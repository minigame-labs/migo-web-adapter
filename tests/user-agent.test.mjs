// navigator.userAgent and navigator.platform name the system the host says it is on (src/navigator.js).
import assert from "node:assert/strict";

const on = async (platform, system) => {
  globalThis.migo = { getSystemInfoSync: () => ({ platform, system, version: "8.0.5", language: "en" }) };
  return (await import(`../src/navigator.js?${platform}`)).default;
};
// The tests pages make: lime 8's for a web view without `document.fonts`, and the usual one for a phone.
const lime = (n) => /(iPhone|iPod|iPad).*AppleWebKit(?!.*Version)/i.test(n.userAgent);
const phone = (n) => /Android|iPhone|iPad|iPod|Mobile/i.test(n.userAgent);

const windows = await on("windows", "Windows 11");
assert.equal(windows.platform, "Win32");
assert.match(windows.userAgent, /^Mozilla\/5\.0 \(Windows NT 10\.0; Win64; x64\) AppleWebKit\/.* MiniGame\/8\.0\.5 migo$/);
assert.equal(windows.appVersion, "5.0 (Windows NT 10.0; Win64; x64)");
const mac = await on("mac", "macOS 15");
assert.equal(mac.platform, "MacIntel");
assert.match(mac.userAgent, /\(Macintosh; Intel Mac OS X 10_15_7\)/);
const linux = await on("linux", "Ubuntu 24.04");
assert.equal(linux.platform, "Linux x86_64");
assert.match(linux.userAgent, /\(X11; Linux x86_64\)/);
for (const n of [windows, mac, linux]) assert.deepEqual([lime(n), phone(n)], [false, false], n.userAgent);

const android = await on("android", "Android 10");
assert.equal(android.platform, "android");
assert.equal(/Android\s+([\d.]+)/.exec(android.userAgent)[1], "10");
const ios = await on("ios", "iOS 18.1");
assert.match(ios.userAgent, /\(iPhone; iOS; iOS 18\.1\)/);
for (const n of [android, ios]) assert.equal(phone(n), true);

console.log("user-agent: ok");
