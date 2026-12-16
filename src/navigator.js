// navigator stub — fields engines probe at startup. Where we can fill from
// migo.getDeviceInfo() / getSystemInfoSync(), we do; the rest fall back to
// browser-default-ish values.

import { getGamepads } from "./gamepad.js";
import { userActivation } from "./user-activation.js";
import { vibrate } from "./vibration.js";
import { mediaDevices } from "./media-devices.js";
import { clipboard } from "./clipboard.js";

let _info = {};
try { if (typeof migo.getSystemInfoSync === "function") _info = migo.getSystemInfoSync() || {}; } catch {}

const platform = (_info.platform || "ios").toLowerCase();
const system = _info.system || "";
const version = _info.version || "1.0.0";

const navigator = {
  platform,
  language: _info.language || "zh-CN",
  languages: [_info.language || "zh-CN"],
  appVersion: `5.0 (${platform === "android" ? `Linux; ${system}` : `iPhone; ${system}`})`,
  userAgent: `Mozilla/5.0 (${platform === "android" ? "Linux; Android" : "iPhone; iOS"}; ${system}) AppleWebKit/605.1.15 (KHTML, like Gecko) MiniGame/${version} migo`,
  vendor: "",
  // What every browser answers, for the old sniffing code that asks.
  appName: "Netscape",
  appCodeName: "Mozilla",
  product: "Gecko",
  productSub: "20030107",
  cookieEnabled: false,
  onLine: true,
  hardwareConcurrency: 4,
  maxTouchPoints: 5,

  // Polled every frame by content; see gamepad.js for why this forwards
  // straight to the runtime instead of wrapping what it returns.
  getGamepads,

  // Whether the player has interacted with the page (user-activation.js), what vibrate() asks.
  userActivation,
  vibrate,
  // No camera or microphone (media-devices.js); the platform's clipboard for text (clipboard.js).
  mediaDevices,
  clipboard,

  // Stubs for APIs the runtime doesn't bridge yet.
  geolocation: {
    getCurrentPosition: () => {},
    watchPosition: () => 0,
    clearWatch: () => {},
  },
};

export default navigator;
