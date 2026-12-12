import { Flow } from "../Flow.js";
import { starTime } from "../Starlight.js";
import { starField } from "./Stars.js";
import { readingSpace } from "./Space.js";

// 首页仅在近况进入视口后分配星流画布，首屏有自己的插画和风场。
export function mountDrift(journal = null, constrained = () => false) {
  const main = journal || document.querySelector("main");
  const app = document.querySelector("#app");
  if (!main || (!journal && !app)) return () => {};
  const root = document.documentElement;
  const layer = document.createElement("div");
  layer.className = "drift-window sky-drift";
  layer.setAttribute("aria-hidden", "true");
  if (journal) journal.append(layer);
  else app.before(layer);

  let visible = !journal || !window.IntersectionObserver;
  let dispose = null;
  function update() {
    if (visible && !document.hidden && root.dataset.clouds !== "off") {
      dispose ??= animate(layer, main, journal, constrained);
    } else {
      dispose?.();
      dispose = null;
    }
  }
  const view = journal && window.IntersectionObserver && new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  }, {rootMargin:"0px 0px -32px 0px"});
  view?.observe(journal);
  const settings = new MutationObserver(update);
  settings.observe(root, {attributes:true, attributeFilter:["data-clouds"]});
  document.addEventListener("visibilitychange", update);
  update();
  return () => {
    view?.disconnect();
    settings.disconnect();
    document.removeEventListener("visibilitychange", update);
    dispose?.();
    layer.remove();
  };
}

function animate(layer, main, journal, constrained) {
  const canvas = document.createElement("canvas");
  canvas.className = "drift-stars";
  canvas.setAttribute("aria-hidden", "true");
  const flow = new Flow();
  const field = starField(canvas, flow);
  if (!field) return null;
  layer.append(canvas);
  const root = document.documentElement;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const space = readingSpace(main, invalidate);
  // 跨页按同一时钟推进，短时卡顿后跳过积压的时间。
  let t = motion.matches ? 0 : starTime();
  let frame = 0, last = 0, scroll = 0, lastY = scrollY, wakeDistance = 0;
  let night = root.dataset.theme === "night";
  function invalidate() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    flow.resize(w,h);
    field.resize(w,h);
    invalidate();
  }
  function draw(now) {
    frame = 0;
    if (!flow.width) return;
    space.refresh();
    const y = space.scroll;
    if (!motion.matches) {
      invalidate();
      // 两层同时可见且插画转场吃紧时，只让下方的星流降到约 30 Hz。
      if (journal && last && space.start-y>48 && constrained() && now-last<32) return;
    }
    const dt = last ? Math.min(.05,(now-last)*.001) : 0;
    last = now;
    if (!motion.matches) {
      t += dt;
      flow.step(dt);
      // 近处的星点先被滚动带起，停下后缓缓归位。
      const dy = Math.max(-130,Math.min(130,y-lastY));
      scroll = Math.max(-74,Math.min(74,(scroll-dy*.19)*Math.exp(-dt*2.6)));
    }
    lastY = y;
    field.draw(t,dt,night,scroll,space);
  }
  function reset() {
    t = motion.matches ? 0 : starTime();
    flow.reset();
    field.clear();
    last = scroll = wakeDistance = 0;
    lastY = scrollY;
    invalidate();
  }
  function outside(e) {
    return !flow.width || motion.matches || e.target.closest?.(".site-header,.hero,dialog,[role=dialog]");
  }
  function move(e) {
    if (e.isPrimary === false) return;
    if (outside(e)) { leave(); return; }
    const x = e.clientX, y = e.clientY;
    const prev = flow.pointer;
    if (prev) {
      const dx = x-prev.toX, dy = y-prev.toY;
      const d = Math.hypot(dx,dy);
      wakeDistance += d;
      if (wakeDistance>22 && !e.target.closest?.("input,textarea,select,[contenteditable]")) {
        wakeDistance %= 22;
        const k = Math.min(1,36/Math.max(1,d));
        field.trail(x,y,dx*k,dy*k);
      }
    }
    flow.move(x,y,true);
  }
  function leave() {
    if (flow.pointer) flow.leave();
    wakeDistance = 0;
  }
  function tap(e) {
    if (outside(e) || e.button !== 0 || !getSelection()?.isCollapsed) return;
    if (e.target.closest?.("a,button,input,textarea,select,label,summary,[role=button],[contenteditable],.task-column,.blog-article-wrap,.blog-right-stack")) return;
    flow.pulse(e.clientX,e.clientY,flow.radius*1.55);
    field.burst(e.clientX,e.clientY);
  }
  const events = new AbortController();
  const passive = {passive:true,signal:events.signal};
  const eventsRoot = journal || document;
  eventsRoot.addEventListener("pointermove",move,passive);
  eventsRoot.addEventListener("pointerleave",leave,passive);
  eventsRoot.addEventListener("pointercancel",leave,passive);
  eventsRoot.addEventListener("pointerup",e => { if (e.pointerType === "touch") leave(); },passive);
  eventsRoot.addEventListener("click",tap,passive);
  window.addEventListener("blur",leave,passive);
  window.addEventListener("scroll",() => { if (motion.matches) invalidate(); },passive);
  motion.addEventListener("change",reset,passive);
  const settings = new MutationObserver(() => {
    night = root.dataset.theme === "night";
    invalidate();
  });
  settings.observe(root, {attributes:true,attributeFilter:["data-theme"]});
  const size = window.ResizeObserver && new ResizeObserver(resize);
  if (size) size.observe(canvas);
  else window.addEventListener("resize",resize,passive);
  resize();
  return () => {
    cancelAnimationFrame(frame);
    events.abort();
    size?.disconnect();
    space.dispose();
    settings.disconnect();
    canvas.remove();
  };
}
