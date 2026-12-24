// navigator stub — fields engines probe at startup. Where we can fill from
// migo.getDeviceInfo() / getSystemInfoSync(), we do; the rest fall back to
// browser-default-ish values.

import { getGamepads } from "./gamepad.js";
import { userActivation } from "./user-activation.js";
import { vibrate } from "./vibration.js";
import { mediaDevices } from "./media-devices.js";
import { clipboard } from "./clipboard.js";
import { sendBeacon } from "./beacon.js";
import { permissions } from "./permissions.js";
import { storage } from "./storage-manager.js";
import { wakeLock } from "./wake-lock.js";
import { mimeTypes, plugins } from "./plugins.js";

let _info = {};
try { if (typeof migo.getSystemInfoSync === "function") _info = migo.getSystemInfoSync() || {}; } catch {}

const platform = (_info.platform || "ios").toLowerCase();
const system = _info.system || "";
const version = _info.version || "1.0.0";

// The desktops name themselves as a browser on them does: a page reads which one it is on from these tokens, and a desktop's
// mouse is a mouse here (index.js). They were all said to be an iPhone, so a page on one took its way round for iOS --
// lime (OpenFL, HaxeFlixel) did without `document.fonts` and measured, one demo left for its mobile page and never began.
const DESKTOPS = {
  windows: { platform: "Win32", comment: "Windows NT 10.0; Win64; x64" },
  mac: { platform: "MacIntel", comment: "Macintosh; Intel Mac OS X 10_15_7" },
  linux: { platform: "Linux x86_64", comment: "X11; Linux x86_64" },
};
const desktop = Object.prototype.hasOwnProperty.call(DESKTOPS, platform) ? DESKTOPS[platform] : null;
const comment = desktop ? desktop.comment : `${platform === "android" ? "Linux; Android" : "iPhone; iOS"}; ${system}`;

/// The interface of `navigator`, which has its members (interface-members.js).
export class Navigator {
  constructor() { throw new TypeError("Illegal constructor"); }
}

const navigator = {
  platform: desktop ? desktop.platform : platform,
  language: _info.language || "zh-CN",
  languages: [_info.language || "zh-CN"],
  appVersion: `5.0 (${desktop ? desktop.comment : platform === "android" ? `Linux; ${system}` : `iPhone; ${system}`})`,
  userAgent: `Mozilla/5.0 (${comment}) AppleWebKit/605.1.15 (KHTML, like Gecko) MiniGame/${version} migo`,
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
  sendBeacon,
  permissions,
  storage,
  wakeLock,
  // No plugins, no Java, no viewer of PDFs: what the old sniffing code asks for by name.
  plugins,
  mimeTypes,
  javaEnabled: () => false,
  pdfViewerEnabled: false,
  webdriver: false,
  doNotTrack: null,

  // Stubs for APIs the runtime doesn't bridge yet.
  geolocation: {
    getCurrentPosition: () => {},
    watchPosition: () => 0,
    clearWatch: () => {},
  },
};

Object.setPrototypeOf(navigator, Navigator.prototype);

export default navigator;
