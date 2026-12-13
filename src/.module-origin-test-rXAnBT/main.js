import { chunkUrl } from "./chunk.js";
globalThis.seen = { url: import.meta.url, chunkUrl, sound: new URL("ui-select.wav", import.meta.url).href };