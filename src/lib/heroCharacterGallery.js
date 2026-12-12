import { getDefaultSiteConfig } from "./siteConfig.js";

const FALLBACK_IMAGE_SOURCES = [
  "./assets/img/1784769503774.jpeg",
  "./assets/img/1784026433667.jpeg",
  "./assets/img/1785285704879.jpeg",
  "./assets/img/1783535286062.png",
  "./assets/img/1784769500284.jpeg",
  "./assets/img/20260828-134422.jpg",
  "./assets/img/20260828-134430.png",
  "./assets/img/20260828-134436.png",
  "./assets/img/20260828-134441.jpg",
  "./assets/img/20260828-134447.png"
];

const IMAGE_DIRECTORY = "assets/img";
const IMAGE_EXTENSION_PATTERN = /\.(?:avif|gif|jpe?g|png|webp)$/i;
const ROTATION_INTERVAL_MS = 30_000;
const TRANSITION_DURATION_MS = 3_200;
const GALLERY_STATE_KEY = "qihai_hero_character_gallery_v1";

const IMAGE_PROFILES = [
  {
    id: "portrait-tall",
    maxRatio: 0.72,
    fit: "cover",
    position: "50% 36%",
    scale: "1.04",
    hoverScale: "1.075",
    inlineInset: "-3%",
    blockInset: "-3%",
    centerX: "52%",
    centerY: "48%",
    clearRadiusX: "44%",
    clearRadiusY: "56%",
    softRadiusX: "58%",
    softRadiusY: "64%"
  },
  {
    id: "portrait",
    maxRatio: 0.92,
    fit: "cover",
    position: "50% 40%",
    scale: "1.025",
    hoverScale: "1.06",
    inlineInset: "-3%",
    blockInset: "-3%",
    centerX: "52%",
    centerY: "50%",
    clearRadiusX: "48%",
    clearRadiusY: "55%",
    softRadiusX: "60%",
    softRadiusY: "63%"
  },
  {
    id: "balanced",
    maxRatio: 1.18,
    fit: "cover",
    position: "50% 48%",
    scale: "1.015",
    hoverScale: "1.05",
    inlineInset: "-3%",
    blockInset: "-3%",
    centerX: "50%",
    centerY: "50%",
    clearRadiusX: "52%",
    clearRadiusY: "52%",
    softRadiusX: "62%",
    softRadiusY: "61%"
  },
  {
    id: "landscape",
    maxRatio: 1.72,
    fit: "cover",
    position: "50% 50%",
    scale: "1.075",
    hoverScale: "1.14",
    inlineInset: "-9%",
    blockInset: "11%",
    centerX: "50%",
    centerY: "50%",
    clearRadiusX: "56%",
    clearRadiusY: "40%",
    softRadiusX: "63%",
    softRadiusY: "53%"
  },
  {
    id: "landscape-wide",
    maxRatio: Number.POSITIVE_INFINITY,
    fit: "cover",
    position: "50% 52%",
    scale: "1.1",
    hoverScale: "1.18",
    inlineInset: "-12%",
    blockInset: "16%",
    centerX: "50%",
    centerY: "52%",
    clearRadiusX: "58%",
    clearRadiusY: "35%",
    softRadiusX: "64%",
    softRadiusY: "49%"
  }
];

const fallbackOrder = new Map(FALLBACK_IMAGE_SOURCES.map((src, index) => [src.toLowerCase(), index]));
const fileNameCollator = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" });
const preloadCache = new Map();

const createAsset = (src, name = "") => ({
  src,
  name: name || src.split("/").pop() || src
});

const FALLBACK_IMAGES = FALLBACK_IMAGE_SOURCES.map((src) => createAsset(src));

const readStoredImageName = (key) => {
  try {
    return window.localStorage.getItem(key) || "";
  } catch {
    return "";
  }
};

const storeImageName = (asset, key) => {
  try {
    window.localStorage.setItem(key, asset?.name || "");
  } catch {
    // 隐私模式或存储空间不可用时，不影响轮播本身。
  }
};

const findImageIndexByName = (images, name) =>
  name ? images.findIndex((asset) => asset.name === name) : -1;

const sortImages = (images) =>
  images.sort((left, right) => {
    const leftOrder = fallbackOrder.get(left.src.toLowerCase());
    const rightOrder = fallbackOrder.get(right.src.toLowerCase());
    if (leftOrder !== undefined || rightOrder !== undefined) {
      return (leftOrder ?? Number.MAX_SAFE_INTEGER) - (rightOrder ?? Number.MAX_SAFE_INTEGER);
    }
    return fileNameCollator.compare(left.name, right.name);
  });

const preloadImage = (src) => {
  if (preloadCache.has(src)) return preloadCache.get(src);

  const promise = new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () =>
      resolve({
        src,
        width: image.naturalWidth,
        height: image.naturalHeight,
        ratio: image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : 1
      });
    image.onerror = () => {
      preloadCache.delete(src);
      reject(new Error(`IMAGE_LOAD_FAILED: ${src}`));
    };
    image.src = src;

    if (image.complete && image.naturalWidth > 0) {
      image.onload();
    }
  });

  preloadCache.set(src, promise);
  return promise;
};

const selectImageProfile = (metadata) => {
  const ratio = Number.isFinite(metadata?.ratio) && metadata.ratio > 0 ? metadata.ratio : 0.82;
  return IMAGE_PROFILES.find((profile) => ratio <= profile.maxRatio) || IMAGE_PROFILES.at(-1);
};

const applyProfile = (layer, profile) => {
  layer.dataset.imageProfile = profile.id;
  layer.style.setProperty("--character-position", profile.position);
  layer.style.setProperty("--character-scale", profile.scale);
  layer.style.setProperty("--character-hover-scale", profile.hoverScale);
  layer.style.setProperty("--character-fit", profile.fit);
  layer.style.setProperty("--character-inline-inset", profile.inlineInset);
  layer.style.setProperty("--character-block-inset", profile.blockInset);
  layer.style.setProperty("--contour-x", profile.centerX);
  layer.style.setProperty("--contour-y", profile.centerY);
  layer.style.setProperty("--contour-clear-rx", profile.clearRadiusX);
  layer.style.setProperty("--contour-clear-ry", profile.clearRadiusY);
  layer.style.setProperty("--contour-soft-rx", profile.softRadiusX);
  layer.style.setProperty("--contour-soft-ry", profile.softRadiusY);
};

const applyAsset = (layer, asset, metadata = null, managed = false) => {
  const foreground = layer.querySelector("[data-character-image]");
  const backdrop = layer.querySelector("[data-character-backdrop]");
  if (!foreground || !backdrop) return null;

  if (!managed) {
    foreground.src = asset.src;
    backdrop.src = asset.src;
  }
  layer.dataset.characterSrc = asset.src;
  layer.dataset.characterName = asset.name;
  applyProfile(layer, selectImageProfile(metadata));
  return foreground;
};

const discoverLocalDirectoryImages = async (signal) => {
  const response = await fetch(`./${IMAGE_DIRECTORY}/`, { cache: "no-cache", signal });
  if (!response.ok) {
    throw new Error(`LOCAL_HERO_IMAGE_DISCOVERY_FAILED: HTTP ${response.status}`);
  }

  const documentNode = new DOMParser().parseFromString(await response.text(), "text/html");
  const images = Array.from(documentNode.querySelectorAll("a[href]"))
    .map((link) => {
      const resolvedUrl = new URL(link.getAttribute("href"), response.url);
      if (resolvedUrl.origin !== window.location.origin) return null;

      const encodedName = resolvedUrl.pathname.split("/").pop() || "";
      const name = decodeURIComponent(encodedName);
      if (!IMAGE_EXTENSION_PATTERN.test(name)) return null;
      return createAsset(`./${IMAGE_DIRECTORY}/${encodeURIComponent(name)}`, name);
    })
    .filter(Boolean);

  if (images.length < 1) {
    throw new Error("LOCAL_HERO_IMAGE_DISCOVERY_FAILED: NO_IMAGES");
  }

  return sortImages(images);
};

const discoverRepositoryImages = async (signal) => {
  const { owner, repo } = getDefaultSiteConfig();
  const url = new URL(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${IMAGE_DIRECTORY}`
  );
  const response = await fetch(url, {
    cache: "no-cache",
    headers: { Accept: "application/vnd.github+json" },
    signal
  });

  if (!response.ok) {
    throw new Error(`HERO_IMAGE_DISCOVERY_FAILED: HTTP ${response.status}`);
  }

  const contents = await response.json();
  if (!Array.isArray(contents)) {
    throw new Error("HERO_IMAGE_DISCOVERY_FAILED: INVALID_RESPONSE");
  }

  const images = contents
    .filter((item) => item?.type === "file" && IMAGE_EXTENSION_PATTERN.test(String(item.name || "")))
    .map((item) => createAsset(`./${IMAGE_DIRECTORY}/${encodeURIComponent(item.name)}`, String(item.name)));

  return images.length ? sortImages(images) : FALLBACK_IMAGES;
};

const discoverCharacterImages = async (signal) => {
  const isLocalPreview = ["127.0.0.1", "localhost"].includes(window.location.hostname);
  if (isLocalPreview) {
    try {
      return await discoverLocalDirectoryImages(signal);
    } catch {
      // 本地服务器未开启目录索引时继续尝试 GitHub Contents API。
    }
  }

  return discoverRepositoryImages(signal);
};

export const initHeroCharacterGallery = (selector = "[data-character-gallery]", transitionDurationMs = TRANSITION_DURATION_MS, options = {}) => {
  const loadImage = options.loadImage ?? preloadImage;
  const root = document.querySelector(selector);
  if (!root) return () => {};

  const layers = Array.from(root.querySelectorAll("[data-character-layer]"));
  const initialImages = options.images ?? FALLBACK_IMAGES;
  if (layers.length !== 2 || !initialImages.length) return () => {};

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const discoveryController = new AbortController();
  const storageKey = options.storageKey ?? GALLERY_STATE_KEY;
  // 尊重显式选图和上次停留的位置。新访客夜间从晚霞群像开始。
  const storedImageName = options.start || readStoredImageName(storageKey) ||
    (document.documentElement.dataset.theme === "night" ? "1783535286062.png" : "");
  let characterImages = [...initialImages];
  let discoveredWhileBusy;
  let currentIndex = Math.max(0, findImageIndexByName(characterImages, storedImageName));
  let activeLayerIndex = 0;
  let rotationTimer = 0;
  let transitionTimer = 0;
  let inView = true;
  let isPointerOver = false;
  let transitioning = false;
  let destroyed = false;
  let hasAdvanced = false;
  let finishNow = null;
  // 正式渲染器在 presentStill 提交首张成画，历史对照仍使用原生 img 入场。
  const managed = typeof options.presentStill === "function";
  let firstVisible = !managed, opening = false, openingSrc = "", openingId = 0;
  let pending = null, skipOnce = "";
  let manualRequest = false;

  const nextIndexFor = () => {
    let index = (Math.max(0, currentIndex) + 1) % characterImages.length;
    if (characterImages.length > 2 && characterImages[index].src === skipOnce) index = (index + 1) % characterImages.length;
    return index;
  };

  const updateAccessibleLabel = () => {
    const currentPosition = Math.max(0, currentIndex) + 1;
    root.setAttribute(
      "aria-label",
      `切换下一张插画，当前第 ${currentPosition} 张，共 ${characterImages.length} 张`
    );
  };

  const initialAsset = characterImages[currentIndex];
  if (!managed) {
    const initialForeground = applyAsset(layers[0], initialAsset);
    updateAccessibleLabel();
    loadImage(initialAsset.src).then(metadata => {
      if (!destroyed && layers[0].dataset.characterName === initialAsset.name) applyProfile(layers[0], selectImageProfile(metadata));
    }).catch(() => {});
    initialForeground?.decode().catch(() => {});
    window.requestAnimationFrame(() => root.classList.add("is-ready"));
  }

  async function openFirst(index = currentIndex) {
    const id = ++openingId, choices = [...characterImages.slice(index), ...characterImages.slice(0, index)];
    const active = layers[activeLayerIndex];
    const previous = firstVisible && {name:active.dataset.characterName, src:active.dataset.characterSrc};
    opening = true;
    if (!firstVisible) {
      root.dataset.artState = "opening";
      root.classList.remove("is-ready");
      root.setAttribute("aria-busy", "true"); root.setAttribute("aria-disabled", "true");
      root.setAttribute("aria-label", "插画载入中");
    }
    for (const asset of choices) {
      openingSrc = asset.src;
      try {
        const metadata = await loadImage(asset.src);
        if (destroyed || id !== openingId) return;
        const position = characterImages.findIndex(item => item.src === asset.src);
        if (position < 0) continue;
        // 首图的字节已验证，可让下一份网络传输与首图排版重叠。未开始任何退场或绘制。
        if (!document.hidden && inView && !reducedMotion.matches && characterImages.length > 1)
          loadImage(characterImages[(position + 1) % characterImages.length].src).catch(() => {});
        // 先把原画、轮廓与光层画完整，再在同一次提交里恢复点击和计时。
        options.presentStill(asset, layers[activeLayerIndex]);
        applyAsset(layers[activeLayerIndex], asset, metadata, true);
        currentIndex = position; firstVisible = true; opening = false; openingSrc = "";
        root.classList.add("is-ready"); root.removeAttribute("aria-busy"); root.removeAttribute("aria-disabled");
        updateAccessibleLabel(); syncRotation(); return;
      } catch (error) {
        if (destroyed || id !== openingId) return;
        // 慢网有数据到达时继续等。一整段无进展或设备离线时交还重试，避免依次空等整个图库。
        if (error?.name === "TimeoutError" || !navigator.onLine) {
          if (!firstVisible && navigator.onLine) {
            const failed = characterImages.findIndex(item => item.src === asset.src);
            currentIndex = (failed + 1) % characterImages.length;
          }
          break;
        }
      }
    }
    opening = false; openingSrc = ""; root.removeAttribute("aria-busy"); root.removeAttribute("aria-disabled");
    if (previous) {
      // 目录更新时仍可能显示上个清单的成画。替代图都不可用时，保留它作为真正的当前项。
      if (!characterImages.some(item => item.src === previous.src)) characterImages.push(previous);
      currentIndex = characterImages.findIndex(item => item.src === previous.src);
      updateAccessibleLabel(); syncRotation();
    }
    else {
      root.dataset.artState = "unavailable";
      root.setAttribute("aria-label", "插画暂未载入，点击重试");
    }
  }

  const clearRotationTimer = () => {
    window.clearTimeout(rotationTimer);
    rotationTimer = 0;
  };

  const canRotate = () =>
    !destroyed && firstVisible && !opening &&
    inView &&
    !isPointerOver &&
    !(window.matchMedia("(hover: hover)").matches && root.matches(":hover")) &&
    !document.hidden &&
    !reducedMotion.matches;

  const preloadFollowingImage = () => {
    if (!firstVisible || opening || destroyed || !inView || document.hidden || reducedMotion.matches || characterImages.length < 2) return;
    const followingIndex = nextIndexFor();
    const following = characterImages[followingIndex];
    loadImage(following.src).then(() => {
      if (!destroyed && inView && !document.hidden && !reducedMotion.matches && characterImages[nextIndexFor()]?.src === following.src) options.onFollowing?.(following);
    }).catch(() => {});
  };

  const scheduleRotation = (delay = options.stillDurationMs ?? ROTATION_INTERVAL_MS) => {
    clearRotationTimer();
    if (!canRotate() || transitioning || characterImages.length < 2) return;
    rotationTimer = window.setTimeout(showNextImage, delay);
  };

  const finishTransition = (currentLayer, nextLayer, nextIndex, nextLayerIndex) => {
    finishNow = null;
    currentLayer.classList.remove("is-active", "is-leaving");
    nextLayer.classList.remove("is-entering");
    nextLayer.classList.add("is-active");
    root.classList.remove("is-transitioning");
    root.removeAttribute("aria-busy");

    currentIndex = nextIndex;
    activeLayerIndex = nextLayerIndex;
    transitioning = false;
    hasAdvanced = true; skipOnce = "";
    storeImageName(characterImages[currentIndex], storageKey);
    updateAccessibleLabel();
    if (discoveredWhileBusy) {
      const pending = discoveredWhileBusy;
      discoveredWhileBusy = null;
      applyDiscovered(pending).catch(() => scheduleRotation());
      return;
    }
    preloadFollowingImage();
    scheduleRotation();
  };

  async function showNextImage({ manual = false } = {}) {
    if (destroyed || !firstVisible || opening || characterImages.length < 2) return;
    if (transitioning) {
      // 悬停会暂停自动轮播。若画面还在等待素材，单击可接手同一次请求；
      // 已开始成像时，点击不再追加第二次切换。
      if (manual && !root.classList.contains("is-transitioning")) manualRequest = true;
      return;
    }
    if (!manual && !canRotate()) return;

    const nextIndex = nextIndexFor();
    const nextAsset = characterImages[nextIndex];
    const nextLayerIndex = activeLayerIndex === 0 ? 1 : 0;
    const currentLayer = layers[activeLayerIndex];
    const nextLayer = layers[nextLayerIndex];

    transitioning = true;
    manualRequest = manual;
    const request = managed ? new AbortController() : null;
    pending = request;
    clearRotationTimer();
    root.setAttribute("aria-busy", "true");
    try {
      options.onRequest?.(characterImages[currentIndex], nextAsset);
      const metadata = await loadImage(nextAsset.src);
      if (destroyed || request?.signal.aborted) return;
      if (!manualRequest && !canRotate()) {
        pending = null; transitioning = false;
        root.removeAttribute("aria-busy");
        syncRotation();
        return;
      }

      const foreground = applyAsset(nextLayer, nextAsset, metadata, managed);
      try {
        if (!managed && !options.usesDecodedCanvas?.()) await foreground?.decode();
      } catch {
        // 已预载的图片即使 decode 不可用也可以正常显示。
      }

      if (!reducedMotion.matches) await options.beforeTransition?.(characterImages[currentIndex], nextAsset, request?.signal, nextLayer);
      if (destroyed || request?.signal.aborted) return;
      pending = null;
      if ((!manualRequest && !canRotate()) || document.hidden) {
        transitioning = false;
        root.removeAttribute("aria-busy");
        syncRotation();
        return;
      }
      if (managed && reducedMotion.matches) {
        options.presentStill(nextAsset, nextLayer); finishTransition(currentLayer, nextLayer, nextIndex, nextLayerIndex); return;
      }
      root.classList.add("is-transitioning");
      currentLayer.classList.add("is-leaving");
      nextLayer.classList.add("is-entering");

      window.clearTimeout(transitionTimer);
      finishNow = () => finishTransition(currentLayer, nextLayer, nextIndex, nextLayerIndex);
      transitionTimer = window.setTimeout(finishNow, reducedMotion.matches ? 80 : transitionDurationMs);
    } catch {
      if (destroyed || request?.signal.aborted) return;
      pending = null; transitioning = false;
      root.removeAttribute("aria-busy");
      if (managed) {
        // 网络失败不会使作品永久离开图库。有其他素材时下次先试另一幅，两图时仍可重试。
        skipOnce = nextAsset.src;
        restoreSchedule(); return;
      }
      // 本次会话跳过不能解码的文件。继续以仍在显示的插画作为下一次离场的原画。
      characterImages = characterImages.filter(asset => asset.src !== nextAsset.src);
      currentIndex = Math.max(0, findImageIndexByName(characterImages, currentLayer.dataset.characterName));
      updateAccessibleLabel();
      scheduleRotation(4_000);
    }
  }

  function restoreSchedule() {
    if (discoveredWhileBusy) {
      const list = discoveredWhileBusy; discoveredWhileBusy = null;
      applyDiscovered(list).catch(() => syncRotation());
    } else syncRotation();
  }

  function cancelPending() {
    if (!pending) return;
    pending.abort(); pending = null; transitioning = false;
    root.removeAttribute("aria-busy");
    restoreSchedule();
  }

  const handleManualAdvance = () => {
    if (managed && !firstVisible && !opening) { openFirst(); return; }
    showNextImage({ manual: true });
  };
  const handleEscape = event => { if (event.key === "Escape") cancelPending(); };
  const retryOnline = () => { if (!firstVisible && !opening && !destroyed) openFirst(); };

  const updatePointerPosition = (event) => {
    if (reducedMotion.matches || event.pointerType === "touch") return;

    const bounds = root.getBoundingClientRect();
    const pointerX = (event.clientX - bounds.left) / bounds.width - 0.5;
    const pointerY = (event.clientY - bounds.top) / bounds.height - 0.5;
    root.style.setProperty("--gallery-shift-x", `${(pointerX * 10).toFixed(2)}px`);
    root.style.setProperty("--gallery-shift-y", `${(pointerY * 8).toFixed(2)}px`);
    root.style.setProperty("--gallery-pointer-x", `${((pointerX + 0.5) * 100).toFixed(1)}%`);
    root.style.setProperty("--gallery-pointer-y", `${((pointerY + 0.5) * 100).toFixed(1)}%`);
  };

  const resetPointerPosition = () => {
    root.style.setProperty("--gallery-shift-x", "0px");
    root.style.setProperty("--gallery-shift-y", "0px");
    root.style.setProperty("--gallery-pointer-x", "50%");
    root.style.setProperty("--gallery-pointer-y", "50%");
  };

  const handlePointerEnter = (event) => {
    if (event.pointerType === "touch") return;
    isPointerOver = true;
    clearRotationTimer();
  };

  const handlePointerLeave = () => {
    isPointerOver = false;
    resetPointerPosition();
    syncRotation();
  };

  const syncRotation = () => {
    if (pending && (!inView || document.hidden)) { cancelPending(); return; }
    // 悬停只暂停自动轮播，保留下一幅的预载，供主动点击使用。
    if (managed && !transitioning) preloadFollowingImage();
    if (canRotate()) {
      if (!managed) preloadFollowingImage();
      scheduleRotation();
    } else {
      clearRotationTimer();
    }
  };

  const applyDiscovered = async (discoveredImages) => {
    if (transitioning) {
      discoveredWhileBusy = discoveredImages;
      return;
    }
    const layer = layers[activeLayerIndex];
    const restore = !hasAdvanced && !initialImages.some(asset => asset.name === storedImageName) &&
      discoveredImages.some(asset => asset.name === storedImageName);
    characterImages = discoveredImages;
    if (managed && !firstVisible) {
      currentIndex = Math.max(0, findImageIndexByName(characterImages, storedImageName));
      if (!opening || !characterImages.some(image => image.src === openingSrc) ||
          (restore && characterImages[currentIndex].src !== openingSrc)) openFirst();
      return;
    }
    currentIndex = Math.max(0, findImageIndexByName(characterImages, restore ? storedImageName : layer.dataset.characterName));
    const activeAsset = characterImages[currentIndex];
    if (activeAsset.name !== layer.dataset.characterName) {
      if (managed) { openFirst(); return; }
      applyAsset(layer, activeAsset);
      loadImage(activeAsset.src).then(metadata => {
        if (!destroyed && layer.dataset.characterName === activeAsset.name) applyProfile(layer, selectImageProfile(metadata));
      }).catch(() => {});
    }
    updateAccessibleLabel();
    preloadFollowingImage();
    scheduleRotation();
  };

  const refreshCharacterImages = async () => {
    try {
      const discoveredImages = await discoverCharacterImages(discoveryController.signal);
      if (!destroyed) await applyDiscovered(discoveredImages);
    } catch {
      // GitHub API 不可用时继续使用随站点发布的兜底图片列表。
    }
  };

  const visibilityObserver = new IntersectionObserver(
    ([entry]) => {
      inView = Boolean(entry?.isIntersecting);
      syncRotation();
    },
    { threshold: 0.08 }
  );

  const motionChanged = () => {
    if (reducedMotion.matches && finishNow) {
      window.clearTimeout(transitionTimer);
      finishNow();
    }
    syncRotation();
  };

  const pageHide = (event) => {
    if (event.persisted) clearRotationTimer();
    else destroy();
  };
  const pageShow = (event) => { if (event.persisted) syncRotation(); };

  const destroy = () => {
    destroyed = true;
    pending?.abort(); pending = null; ++openingId;
    window.removeEventListener("keydown", handleEscape); window.removeEventListener("online", retryOnline);
    discoveryController.abort();
    clearRotationTimer();
    window.clearTimeout(transitionTimer);
    visibilityObserver.disconnect();
    root.removeEventListener("click", handleManualAdvance);
    root.removeEventListener("pointerenter", handlePointerEnter);
    root.removeEventListener("pointermove", updatePointerPosition);
    root.removeEventListener("pointerleave", handlePointerLeave);
    reducedMotion.removeEventListener("change", motionChanged);
    document.removeEventListener("visibilitychange", syncRotation);
    window.removeEventListener("pagehide", pageHide);
    window.removeEventListener("pageshow", pageShow);
  };

  visibilityObserver.observe(root);
  root.addEventListener("click", handleManualAdvance);
  root.addEventListener("pointerenter", handlePointerEnter);
  root.addEventListener("pointermove", updatePointerPosition);
  root.addEventListener("pointerleave", handlePointerLeave);
  reducedMotion.addEventListener("change", motionChanged);
  document.addEventListener("visibilitychange", syncRotation);
  window.addEventListener("pagehide", pageHide);
  window.addEventListener("pageshow", pageShow);
  if (managed) {
    window.addEventListener("keydown", handleEscape); window.addEventListener("online", retryOnline);
    openFirst();
  } else syncRotation();
  if (!options.images) refreshCharacterImages();

  return destroy;
};
