import { ArtworkCache } from "./ArtworkCache.js";
import { initNativeGallery } from "./NativeGallery.js";
import { initHeroCharacterGallery as initCarousel } from "../lib/heroCharacterGallery.js";
import { warmFormation } from "./Formation.js";
import { Pigments } from "./Pigments.js";
import { frameAsset } from "./Framing.js";
import { CrispReveal } from "./CrispReveal.js";
import { withEfficientReveal } from "./EfficientReveal.js";
import { setAmbientBudget } from "./Ambient.js";
import { LivingLight } from "./LivingLight.js";
import { createWeave } from "./fireflies/Weave.js";

const duration = 4600, hold = 24000;
const HomeReveal = withEfficientReveal(CrispReveal);
const idle = window.requestIdleCallback?.bind(window) || (run => setTimeout(() => run({timeRemaining: () => 8}), 20));
const cancelIdle = window.cancelIdleCallback?.bind(window) || clearTimeout;

export function initHeroCharacterGallery(_selector = "[data-character-gallery]", _settings = {}) {
  const gallery = document.querySelector(_selector);
  if (!gallery) return () => {};
  const { start = new URLSearchParams(location.search).get("start"), images, storageKey, inspect, measure, sky } = _settings;
  const options = { stillDurationMs: hold, start, images, storageKey };
  gallery.style.setProperty("--character-transition-duration", duration + "ms");
  const stage = gallery.querySelector(".hero-character-stage"), art = document.createElement("span");
  const planes = ["back","body","paint","front","light"].map(depth => {
    const c = document.createElement("canvas");
    c.className = "home-art-plane"; c.dataset.depth = depth;
    return c;
  });
  if (!stage) return () => {};
  const store = new ArtworkCache(), resource = src => store.get(src);
  options.loadImage = src => store.load(src);
  if (planes.some(canvas => !canvas.getContext("2d"))) return initNativeGallery(_selector, gallery, duration, options, store);
  gallery.dataset.artState = "opening";
  art.className = "living-art"; art.setAttribute("aria-hidden", "true");
  art.append(...planes); stage.append(art);
  const retry = document.createElement("span");
  retry.className = "art-retry"; retry.textContent = "重新载入插画";
  gallery.append(retry);
  const reveal = new HomeReveal(planes[1], planes[2], Boolean(measure || inspect != null)), pigments = new Pigments(planes[3], planes[0]);
  const light = new LivingLight(planes[4]), reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const jobs = new Map(), prepared = new WeakSet(), drafted = new WeakSet();
  let raf = 0, ticket = 0, compact = false, economize = false, costlySlices = 0;
  let ended = false, visible = true, entered = 0, following = null, clip = null;
  let lastLight = 0, previousLightTheme = null, previousLightPlate = null, pressing = false;
  let lastTick = 0, lateFrames = 0;
  let cancelTicket = () => {};
  function scheduleWork() {
    if (ticket || pressing || !jobs.size || gallery.hasAttribute("aria-busy")) return;
    ticket = idle(work, {timeout: 45});
    cancelTicket = () => cancelIdle(ticket);
  }

  const framed = asset => frameAsset(asset, stage.clientWidth / Math.max(1, stage.clientHeight));
  let canWeave = Boolean(sky?.flow) && inspect == null, weave = null, warmTicket = 0;
  function stopWarmup() {
    if (warmTicket) cancelIdle(warmTicket);
    warmTicket = 0;
  }
  function retireWeave(error) {
    canWeave = false;
    weave?.dispose();
    weave = null;
    compact = true;
    if (error) console.warn("流萤暂不可用，切回苏醒转场", error);
  }
  function prepareWeave(from, to) {
    if (!canWeave) return false;
    try {
      weave ??= createWeave(art, reveal, () => {
        retireWeave();
        sync();
      });
      if (weave) {
        weave.prepare(from, to);
        return true;
      }
      retireWeave();
    } catch (error) { retireWeave(error); }
    return false;
  }

  function plateFor(layer) {
    const raw = resource(layer?.dataset.characterSrc);
    if (raw?.decoded && layer.classList.contains("is-active")) store.retain(raw);
    return raw?.decoded ? framed(raw) : null;
  }


  // 只保存当前、前后邻近画片。图版、纹理束、晶光分开准备，点得早时继续已有工作。
  function* prepare(plate) {
    reveal.prepare(plate, false); yield;
    if (economize) { reveal.prime(plate); drafted.add(plate); return false; }
    yield* warmFormation(plate);
    pigments.prepare(plate);
    return true;
  }
  function observeCost(ms) {
    if (!economize && ms > 45 && (innerWidth < 680 || navigator.hardwareConcurrency <= 4)) {
      if (++costlySlices >= 2) {
        economize = true;
        for (const [p,pending] of jobs) pending.iterator = prepare(p);
      }
    }
  }
  function work(deadline) {
    ticket = 0;
    if (ended || !visible || document.hidden || reduced.matches) {
      for (const job of jobs.values()) job.resolve();
      jobs.clear();
      return;
    }
    if (!jobs.size) return;
    const [plate, job] = jobs.entries().next().value, until = performance.now() + 7;
    try {
      do {
        const start = performance.now(), result = job.iterator.next();
        if (result.done) {
          if (result.value) prepared.add(plate);
          jobs.delete(plate); job.resolve(); break;
        }
        observeCost(performance.now()-start);
      } while (deadline.timeRemaining() > 2 && performance.now() < until);
    } catch (error) {
      jobs.delete(plate); job.resolve(); console.warn("插画空闲预处理未完成", error);
    }
    // 两张画交替预热，让新画先拿到颜色场，再为旧画完成最后一束高清纹理。
    if (jobs.get(plate) === job) { jobs.delete(plate); jobs.set(plate, job); }
    scheduleWork();
  }
  async function prewarm(raw) {
    if (!raw || ended || pressing || gallery.hasAttribute("aria-busy") || !visible || document.hidden || reduced.matches) return;
    if (!raw.decoded) {
      try { await options.loadImage(raw.key); } catch { return; }
    }
    if (ended || pressing || gallery.hasAttribute("aria-busy") || !visible || document.hidden || reduced.matches || !store.contains(raw)) return;
    const plate = framed(raw);
    if (prepared.has(plate) || (economize && drafted.has(plate))) return;
    if (!jobs.has(plate)) {
      let resolve;
      const done = new Promise(r => { resolve = r; });
      jobs.set(plate, {raw, iterator: prepare(plate), done, resolve});
    }
    scheduleWork();
    return jobs.get(plate).done;
  }
  options.onFollowing = asset => {
    following = asset;
    if (!gallery.classList.contains("is-transitioning")) {
      const active = gallery.querySelector(".hero-character-layer.is-active");
      const old = resource(active?.dataset.characterSrc), next = resource(asset.src);
      for (const [plate,job] of jobs) {
        if (job.raw !== old && job.raw !== next) { jobs.delete(plate); job.resolve(); }
      }
      // 只为即将使用的渲染器备图。尚未到空闲时就点击，则在转场时钟启动前准备。
      if (!canWeave) { prewarm(old); prewarm(next); return; }
      stopWarmup();
      if (pressing || !old?.decoded || !next?.decoded) return;
      warmTicket = idle(() => {
        warmTicket = 0;
        if (ended || !visible || document.hidden || reduced.matches || pressing ||
            gallery.hasAttribute("aria-busy") || !store.contains(old) || !store.contains(next)) return;
        if (!prepareWeave(framed(old), framed(next))) { prewarm(old); prewarm(next); }
      }, {timeout: 1250});
    }
  };
  let committedPair = null, resumeAfterPress = 0;
  options.onRequest = () => {
    clearTimeout(resumeAfterPress); pressing = false;
    stopWarmup();
    if (ticket) { cancelTicket(); ticket = 0; }
  };
  options.beforeTransition = async (old, next, signal) => {
    const pair = [old, next].map(asset => framed(resource(asset.src)));
    if (prepareWeave(...pair)) { committedPair = pair; return; }
    compact = economize || !pair.every(plate => prepared.has(plate));
    if (compact) {
      for (const plate of pair) {
        if (!drafted.has(plate)) {
          // 让当前高清画留在屏幕上，分两个任务备好原与目标的笔束。此刻转场钟尚未开始。
          await new Promise(resolve => setTimeout(resolve, 0));
          if (ended || signal?.aborted) return;
          if (!reveal.prime(plate)) throw new Error("未能准备插画笔束");
          drafted.add(plate);
        }
      }
    }
    if (!ended && !signal?.aborted) committedPair = pair;
  };
  const beginPress = event => {
    if (!event.isPrimary || event.button !== 0 || gallery.hasAttribute("aria-busy")) return;
    clearTimeout(resumeAfterPress);
    pressing = true;
    stopWarmup();
    if (ticket) { cancelTicket(); ticket = 0; }
  };
  const endPress = () => {
    if (!pressing) return;
    // 触屏的兼容 click 可能晚于 pointerup。松手到 click 之间不能抢先做一整块纹理。
    clearTimeout(resumeAfterPress);
    resumeAfterPress = setTimeout(() => {
      pressing = false;
      if (following && !ended) options.onFollowing(following);
      scheduleWork();
    }, 160);
  };
  gallery.addEventListener("pointerdown", beginPress, {passive:true});
  window.addEventListener("pointerup", endPress, {passive:true});
  window.addEventListener("pointercancel", endPress, {passive:true});
  window.addEventListener("blur", endPress);

  let pair = null, previousStill = null, pendingSync = 0;
  function sync() {
    if (!ended && !pendingSync) pendingSync = requestAnimationFrame(() => { pendingSync = 0; refresh(); });
  }
  function refresh() {
    cancelAnimationFrame(raf); raf = 0;
    if (ended || !visible || document.hidden || gallery.dataset.artState !== "ready") return;
    const active = gallery.querySelector(".hero-character-layer.is-active"), next = gallery.querySelector(".hero-character-layer.is-entering");
    // 转场中锁定已准备好的画对。若此时改变窗口大小，舞台重排，但笔束仍来自同一对原画。
    const [from, to] = next && committedPair ? committedPair : [plateFor(active), plateFor(next)];
    if (!next) committedPair = null;
    if (!from || (next && !to)) return;
    const dark = document.documentElement.dataset.theme === "night";
    // 图片的两层 DOM 和 ResizeObserver 会一起发来事件。静止底图只在实际输入变化时绘制一次。
    const still = !next && [from, dark, reduced.matches, stage.clientWidth, stage.clientHeight, devicePixelRatio];
    if (still && previousStill && still.every((v,i) => v === previousStill[i])) return;
    previousStill = still;
    pair = {from,to,next,dark};
    paint();
  }
  function paint(_stamp, firstPaint = false) {
    raf = 0;
    if (!pair || ended || (!firstPaint && (!visible || document.hidden))) return;
    const {from,to,next,dark} = pair;
    let progress = 0;
    if (next) {
      if (!entered) {
        entered = performance.now();
        clip = next.getAnimations().find(a => a.animationName === "characterMaterializeIn");
      }
      progress = reduced.matches ? 1 : Math.min(1, (clip?.currentTime ?? performance.now() - entered) / duration);
    } else { entered = 0; clip = null; }
    const frame = {from, to, progress, dark};
    const beforePaint = performance.now();
    if (next && lastTick && beforePaint-lastTick > 28) lateFrames++;
    if (!next) lateFrames = 0;
    lastTick = next ? beforePaint : 0;
    setAmbientBudget(economize || lateFrames >= 3, !!next);

    // 只在飞行中的帧接管原画。失去图形上下文时沿原时间轴继续，端点仍交给高清画片。
    let flying = !!next && progress < 1 && !!weave;
    if (next) sky?.sync?.(progress, flying);
    if (flying) {
      try {
        weave.prepare(from, to);
        weave.canvas.hidden = false;
        weave.draw(progress, dark, sky.gaze, sky);
      } catch (error) { retireWeave(error); flying = false; }
    }
    if (!flying) {
      weave?.rest();
      if (next && (!prepared.has(from) || !prepared.has(to))) compact = true;
      reveal.setCompact(!!next && compact);
      reveal.render(frame);
      if (!next && !reduced.matches) observeCost(performance.now()-beforePaint);
      if (!next || !compact) pigments.render(frame);
    }
    const material = flying ? "fireflies" : next && progress < 1 ? (compact ? "sketch" : "full") : "stable";
    if (gallery.dataset.material !== material) gallery.dataset.material = material;
    const now = performance.now();
    if (!next || (!flying && !compact) || reduced.matches || previousLightPlate !== to || previousLightTheme !== frame.dark || now-lastLight > 65) {
      light.set({...frame, reduced: reduced.matches});
      if (!next && !reduced.matches) observeCost(performance.now()-now);
      lastLight = now; previousLightTheme = frame.dark; previousLightPlate = to;
    }
    if (gallery.dataset.renderer !== "v5") gallery.dataset.renderer = "v5";
    if (next && !reduced.matches && progress < 1) raf = requestAnimationFrame(paint);
  }
  options.presentStill = asset => {
    const raw = resource(asset.src);
    if (!raw.decoded || ended) throw new Error("原画尚未完成解码");
    const dark = document.documentElement.dataset.theme === "night", first = gallery.dataset.artState !== "ready";
    cancelAnimationFrame(raf); raf = 0;
    const from = framed(raw);
    previousStill = [from, dark, reduced.matches, stage.clientWidth, stage.clientHeight, devicePixelRatio];
    committedPair = null; pair = {from, to:null, next:null, dark};
    paint(0, true);
    store.retain(raw); gallery.dataset.artState = "ready";
    if (first && !reduced.matches) art.animate([{opacity:0},{opacity:1}], {duration:280,easing:"ease-out"});
  };
  const stopCarousel = initCarousel(_selector, duration, options);
  const layers = new MutationObserver(sync), theme = new MutationObserver(sync);
  const size = new ResizeObserver(() => { weave?.resize(); sync(); });
  const wake = () => {
    gallery.toggleAttribute("data-living-paused", !visible || document.hidden || reduced.matches);
    if (!visible || document.hidden || reduced.matches) {
      setAmbientBudget(economize, false);
      stopWarmup();
      if (ticket) cancelTicket();
      ticket = 0;
      for (const job of jobs.values()) job.resolve();
      jobs.clear();
    } else if (following) options.onFollowing(following);
    sync();
  };
  const view = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); });
  for (const l of gallery.querySelectorAll("[data-character-layer]")) layers.observe(l, {attributes:true, attributeFilter:["class","data-character-name"]});
  theme.observe(document.documentElement, {attributes:true, attributeFilter:["data-theme"]});
  size.observe(stage); view.observe(stage);
  gallery.addEventListener("load", sync, true); document.addEventListener("visibilitychange", wake);
  reduced.addEventListener("change", wake);
  sync();
  const togglePaint = e => {
    if (e.code === "KeyP" && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && !e.target?.closest?.("input,textarea,[contenteditable=true]"))
      gallery.toggleAttribute("data-hide-paint");
  };
  if (inspect != null) {
    if (inspect === "mist") gallery.setAttribute("data-hide-paint", "");
    window.addEventListener("keydown", togglePaint);
  }
  function dispose() {
    if (ended) return;
    ended = true; clearTimeout(resumeAfterPress); cancelAnimationFrame(raf); cancelAnimationFrame(pendingSync); setAmbientBudget(false, false);
    if (ticket) cancelTicket();
    for (const job of jobs.values()) job.resolve();
    jobs.clear();
    stopWarmup();
    weave?.dispose();
    store.clear();
    layers.disconnect(); theme.disconnect(); size.disconnect(); view.disconnect();
    gallery.removeEventListener("load", sync, true); document.removeEventListener("visibilitychange", wake);
    gallery.removeEventListener("pointerdown", beginPress); window.removeEventListener("pointerup", endPress);
    window.removeEventListener("pointercancel", endPress); window.removeEventListener("blur", endPress);
    reduced.removeEventListener("change", wake); window.removeEventListener("keydown", togglePaint);
    window.removeEventListener("pagehide", leave); light.destroy(); reveal.destroy?.(); stopCarousel();
    delete gallery.dataset.renderer; delete gallery.dataset.artState; delete gallery.dataset.material;
    art.remove(); retry.remove();
  }
  function leave(event) {
    dispose();
    if (event.persisted) window.addEventListener("pageshow", () => {
      if (!gallery.isConnected) return;
      gallery.classList.remove("is-transitioning"); gallery.removeAttribute("aria-busy");
      gallery.querySelectorAll("[data-character-layer]").forEach((layer,i) => {
        layer.classList.remove("is-entering","is-leaving"); layer.classList.toggle("is-active", i === 0);
      });
      initHeroCharacterGallery(_selector, _settings);
    }, {once:true});
  }
  window.addEventListener("pagehide", leave, {once:true});
  return dispose;
}
