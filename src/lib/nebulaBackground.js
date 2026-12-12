import { mountDrift } from "../sky/drift/Scene.js";
import { createParticles } from "../sky/Particles.js";
import { createSky } from "../sky/Sky.js";
import { Flow } from "../sky/Flow.js";
import { starTime } from "../sky/Starlight.js";

const root = document.documentElement;

// 阅读区的雾保持安静，活动星点由星流单独绘制。
function quietSky() {
  const surface = document.createElement("div");
  surface.setAttribute("aria-hidden","true");
  surface.className = "quiet-sky";
  document.body.prepend(surface);
  const flow = new Flow();
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const sky = createSky(surface, draw, true);
  function draw() {
    const active = root.dataset.clouds === "on";
    sky.pause(!active || document.hidden || motion.matches);
    if (!active || document.hidden) return;
    sky.paint(flow,0,true,true);
  }
  const size = new ResizeObserver(() => {
    flow.resize(surface.clientWidth,surface.clientHeight);
    draw();
  });
  const settings = new MutationObserver(draw);
  settings.observe(root,{attributes:true,attributeFilter:["data-theme","data-clouds"]});
  size.observe(surface);
  motion.addEventListener("change",draw);
  document.addEventListener("visibilitychange",draw);
  return () => {
    size.disconnect();
    settings.disconnect();
    motion.removeEventListener("change",draw);
    document.removeEventListener("visibilitychange",draw);
    sky.dispose();
    surface.remove();
  };
}

export function initNebulaBackground(constrained = () => false, scene) {
  const hero = document.querySelector(".hero");
  if (!hero) {
    const removeClouds = quietSky(), removeStars = mountDrift();
    return () => { removeStars(); removeClouds(); };
  }
  const journal = document.querySelector(".journal");
  const removeStars = journal && mountDrift(journal, constrained);
  const gallery = hero.querySelector("[data-character-gallery]");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const flow = new Flow();
  const canvas = document.createElement("canvas");
  canvas.className = "nebula-canvas";
  canvas.setAttribute("aria-hidden","true");
  hero.prepend(canvas);
  const stars = createParticles(canvas,flow);
  const sky = createSky(hero, invalidate);
  let enabled = root.dataset.clouds !== "off", dark = root.dataset.theme === "night";
  let visible = true, raf = 0, last = 0, time = 0, dirty = true;
  let turn, spacing = 23, previous = -1, phase = 0;

  // 流萤与星云共用同一张位移网格。沿用画廊的动画进度，不另启定时器。
  if (scene) {
    scene.flow = flow;
    scene.gaze = [.5,.5];
    scene.sync = (progress, fireflies) => {
      const release = fireflies ? .046 : 0, gather = fireflies ? .428 : 1480/4600;
      if (enabled && visible && !document.hidden && !motion.matches && progress < 1) {
        if (previous < release && progress >= release && progress-release < .16) disturb(false);
        if (previous < gather && progress >= gather && progress-gather < .16) disturb(true);
      }
      previous = progress;
    };
  }

  function resize() {
    const box = hero.getBoundingClientRect();
    flow.originX = box.left+scrollX;
    flow.originY = box.top+scrollY;
    flow.resize(box.width,box.height);
    stars?.resize(box.width,box.height);
    invalidate();
  }

  function invalidate() {
    dirty = true;
    if (!raf && visible && !document.hidden) raf = requestAnimationFrame(paint);
  }

  function wake() {
    const paused = document.hidden || !visible;
    canvas.hidden = !enabled;
    sky.pause(paused || motion.matches || !enabled);
    cancelAnimationFrame(raf);
    raf = last = 0;
    phase = motion.matches ? -time : starTime()-time;
    if (paused || motion.matches || !enabled) {
      flow.reset();
      stars?.clear();
      turn = null;
      spacing = 23;
    }
    if (!paused) invalidate();
  }

  // 星点跟随每次屏幕刷新。切图、从后台返回等情况也不追赶已经错过的帧。
  function paint(now) {
    raf = 0;
    const dt = last ? Math.min(.042,(now-last)*.001) : 0;
    last = now;
    time += dt;
    if (turn && now >= turn.gather) {
      disturb(true);
      turn.gather = Infinity;
    }
    if (!motion.matches) flow.step(dt);
    if (scene) {
      scene.gaze[0] = (flow.gazeX+1)*.5;
      scene.gaze[1] = (flow.gazeY+1)*.5;
    }
    sky.paint(flow,time,enabled,dirty,constrained());
    if (enabled) stars?.paint(phase+time,dt,dark,enabled);
    dirty = false;
    if (enabled && !motion.matches) raf = requestAnimationFrame(paint);
  }

  function move(e) {
    if (!enabled || motion.matches || e.isPrimary === false) return;
    const x = e.pageX-flow.originX, y = e.pageY-flow.originY;
    const p = flow.pointer;
    if (p) {
      const dx = x-p.toX, dy = y-p.toY;
      spacing -= Math.hypot(dx,dy);
      if (spacing <= 0) {
        stars?.scatter(x,y,1,24+Math.random()*28);
        spacing = 14 + Math.random()*26;
      }
    }
    flow.move(x,y,enabled);
  }
  function leave(e) {
    if (e.type !== "pointerup" || e.pointerType === "touch") flow.leave();
  }
  function tap(e) {
    if (!enabled || motion.matches || e.button !== 0 || e.target.closest("a,button,input,[role=button]")) return;
    const x = e.pageX-flow.originX, y = e.pageY-flow.originY;
    flow.pulse(x,y,flow.radius*1.55);
    stars?.scatter(x,y,26,flow.radius*.98);
  }
  function disturb(inward) {
    const box = gallery.getBoundingClientRect();
    const x = box.left + scrollX - flow.originX + box.width*.5;
    const y = box.top + scrollY - flow.originY + box.height*.5;
    const radius = Math.max(box.width,box.height)*.68;
    flow.pulse(x,y,radius,inward);
    stars?.scatter(x,y,50,radius,inward);
  }
  const transition = new MutationObserver(() => {
    if (!gallery.classList.contains("is-transitioning")) {
      turn = null;
      previous = -1;
    } else if (scene && gallery.dataset.renderer === "v5") {
      return;
    } else if (enabled && visible && !document.hidden && !motion.matches && !turn) {
      disturb(false);
      turn = {gather:performance.now()+1480};
    }
  });
  transition.observe(gallery,{attributes:true,attributeFilter:["class"]});

  const settings = new MutationObserver(() => {
    enabled = root.dataset.clouds !== "off";
    dark = root.dataset.theme === "night";
    wake();
  });
  settings.observe(root,{attributes:true,attributeFilter:["data-theme","data-clouds"]});
  const view = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  const size = new ResizeObserver(resize);
  const events = new AbortController();
  const passive = {signal:events.signal,passive:true};
  hero.addEventListener("pointermove",move,passive);
  hero.addEventListener("pointerdown",move,passive);
  hero.addEventListener("pointerleave",leave,passive);
  hero.addEventListener("pointerup",leave,passive);
  hero.addEventListener("pointercancel",leave,passive);
  hero.addEventListener("click",tap,passive);
  document.addEventListener("visibilitychange",wake,passive);
  motion.addEventListener("change",wake,passive);
  resize();
  size.observe(hero);
  view.observe(hero);
  return () => {
    cancelAnimationFrame(raf);
    events.abort();
    removeStars?.();
    for (const observer of [transition, settings, view, size]) observer.disconnect();
    sky.dispose();
    canvas.remove();
  };
}
