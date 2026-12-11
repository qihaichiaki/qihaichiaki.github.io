import { subjects, focusOverrides } from "./Subjects.js";
import { loadArtwork } from "./Artwork.js";

export class ArtworkCache {
  constructor() {
    this.m_entries = new Map();
    this.m_visible = "";
  }
  get(_src) {
    if (!_src) return null;
    const key = new URL(_src, document.baseURI).href;
    let raw = this.m_entries.get(key);
    if (!raw) {
      const name = decodeURIComponent(new URL(key).pathname.split("/").pop());
      const [file, x, y] = subjects[name] ?? [name];
      const image = new Image();
      image.decoding = "async";
      raw = {key, file, image, legacyFraming:Boolean(subjects[name]), focus:Number.isFinite(x) ? [x,y] : focusOverrides[name]};
    }
    this.m_entries.delete(key); this.m_entries.set(key, raw);
    if (this.m_entries.size > 3) {
      const stale = [...this.m_entries.keys()].find(k => k !== this.m_visible && k !== key);
      this.m_entries.get(stale)?.controller?.abort(); this.m_entries.delete(stale);
    }
    return raw;
  }
  load(_src) {
    const raw = this.get(_src);
    if (raw.metadata) return raw.metadata;
    raw.controller = new AbortController();
    const {signal} = raw.controller;
    let timer;
    const onProgress = () => {
      clearTimeout(timer);
      timer = setTimeout(() => raw.controller.abort(new DOMException("插画加载停滞", "TimeoutError")), 12000);
    };
    onProgress();
    raw.metadata = loadArtwork(raw.key, raw.image, signal, onProgress).then(metadata => {
      if (signal.aborted) throw signal.reason;
      raw.decoded = true; return metadata;
    }).catch(error => {
      if (this.contains(raw)) this.m_entries.delete(raw.key);
      raw.image.removeAttribute("src");
      throw signal.aborted ? signal.reason : error;
    }).finally(() => { clearTimeout(timer); raw.controller = null; });
    return raw.metadata;
  }
  contains(_raw) { return this.m_entries.get(_raw.key) === _raw; }
  retain(_raw) { this.m_visible = _raw.key; }
  clear() {
    for (const raw of this.m_entries.values()) raw.controller?.abort();
    this.m_entries.clear();
  }
}
