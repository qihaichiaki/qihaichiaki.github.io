import { initHeroCharacterGallery as initCarousel } from "../lib/heroCharacterGallery.js";

// 没有 Canvas 2D 时让原生 CSS 接手。复用已通过完整性检查的同一 Image，
// 不再以 HTTP 地址重载隐藏的两个 img，也不会把半张 JPEG 作为原生首帧。
export function initNativeGallery(_selector, _gallery, _duration, _options, _store) {
  _gallery.dataset.renderer = "native"; _gallery.dataset.artState = "opening";
  const retry = document.createElement("span"); retry.className = "art-retry";
  retry.textContent = "重新载入插画"; _gallery.append(retry);
  const bind = (asset, layer) => {
    const raw = _store.get(asset.src), old = layer.querySelector("[data-character-image]");
    if (!old || !raw?.decoded) throw new Error("原生画层尚未就绪");
    const img = raw.image;
    if (old !== img) {
      img.className = "hero-character-image"; img.setAttribute("data-character-image", "");
      img.alt = ""; img.draggable = false; old.replaceWith(img);
    }
    return raw;
  };
  _options.presentStill = (asset, layer) => {
    const raw = bind(asset, layer); _store.retain(raw); _gallery.dataset.artState = "ready";
  };
  _options.beforeTransition = (_, asset, signal, layer) => {
    if (!signal?.aborted) bind(asset, layer);
  };
  const stop = initCarousel(_selector, _duration, _options);
  const leave = e => { if (!e.persisted) dispose(); };
  const dispose = () => {
    stop(); _store.clear(); retry.remove(); window.removeEventListener("pagehide", leave);
    delete _gallery.dataset.renderer; delete _gallery.dataset.artState;
  };
  window.addEventListener("pagehide", leave);
  return dispose;
}
