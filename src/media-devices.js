// `navigator.mediaDevices`, as a browser has it on a device with no camera and no microphone: the adapter captures no
// media. `enumerateDevices()` lists none, and `getUserMedia()` rejects with a `NotFoundError` ("Requested device not
// found"), which a game reads as "no camera found" and carries on from -- where the missing object was a TypeError that
// stopped it (13 js13k games call `navigator.mediaDevices.getUserMedia`, almost none asking first whether it is there).
// A request for neither audio nor video is a TypeError, as in Chromium. `getSupportedConstraints()` names the
// constraints of Media Capture and Streams; `devicechange` never fires.

import EventTarget, { runEventHandler } from "./event-target.js";
import DOMException from "./dom-exception.js";

const CONSTRUCTING = Symbol("MediaDevices");

const SUPPORTED_CONSTRAINTS = [
  "aspectRatio", "autoGainControl", "channelCount", "deviceId", "echoCancellation", "facingMode", "frameRate",
  "groupId", "height", "latency", "noiseSuppression", "resizeMode", "sampleRate", "sampleSize", "width",
];

export class MediaDevices extends EventTarget {
  constructor(key) {
    if (key !== CONSTRUCTING) throw new TypeError("Failed to construct 'MediaDevices': Illegal constructor");
    super();
    this.ondevicechange = null;
  }

  enumerateDevices() {
    return Promise.resolve([]);
  }

  getSupportedConstraints() {
    const constraints = {};
    for (const name of SUPPORTED_CONSTRAINTS) constraints[name] = true;
    return constraints;
  }

  getUserMedia(constraints = {}) {
    // A MediaStreamConstraints dictionary: undefined and null are an empty one, another primitive is no dictionary.
    if (constraints !== null && typeof constraints !== "object" && typeof constraints !== "function") {
      return Promise.reject(new TypeError("Failed to execute 'getUserMedia' on 'MediaDevices': The provided value is not of type 'MediaStreamConstraints'."));
    }
    const requested = (value) => value !== undefined && value !== false;
    if (!constraints || (!requested(constraints.audio) && !requested(constraints.video))) {
      return Promise.reject(new TypeError("Failed to execute 'getUserMedia' on 'MediaDevices': At least one of audio and video must be requested"));
    }
    return Promise.reject(new DOMException("Requested device not found", "NotFoundError"));
  }

  _runHandler(event) {
    runEventHandler(this, event);
  }

  get [Symbol.toStringTag]() { return "MediaDevices"; }
}

export const mediaDevices = new MediaDevices(CONSTRUCTING);
