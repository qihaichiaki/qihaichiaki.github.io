"""流萤与星流实屏回归。运行 python -B scripts/site_review/Atmosphere.py，可加 --built 检查已构建的 Pages。"""
import argparse
import base64
import os
from pathlib import Path
import sys
import time

os.environ["NO_PROXY"] = "127.0.0.1,localhost"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"hero_review"))
from CheckGalleryFailures import FIRST, GALLERY, READY, ROOT, SECOND, Page, browser, click, fixture, name, stable_pixels

output = ROOT/".artifacts/atmosphere"
stars = "document.querySelector('canvas.drift-stars')"
plane = "document.querySelector('canvas.firefly-plane')"
visible = "?.checkVisibility({opacityProperty:true,visibilityProperty:true})"
moving = GALLERY + ".classList.contains('is-transitioning')"


def visit(path, ready, theme="night", mobile=False, start=FIRST):
    w, h = (390, 844) if mobile else (1360, 850)
    p.call("Emulation.setDeviceMetricsOverride", dict(width=w, height=h, deviceScaleFactor=1, mobile=mobile))
    p.call("Page.navigate", dict(url=site+path+"?theme="+theme+"&clouds=on&start="+start))
    p.wait(ready, 35)
    p.js("document.fonts.ready.then(()=>true)")
    assert p.js("document.documentElement.dataset.theme") == theme


def verify():
    assert not p.js("faults"), p.js("faults")
    assert p.js("document.documentElement.scrollWidth<=innerWidth")
    assert not p.js("performance.getEntriesByType('resource').some(e=>new URL(e.name).pathname.includes('/previews/'))")


def shot(label):
    verify()
    data = p.call("Page.captureScreenshot", dict(format="jpeg", quality=93))["data"]
    (output/(label+".jpg")).write_bytes(base64.b64decode(data))


def reduce_motion(enabled):
    features = [dict(name="prefers-reduced-motion", value="reduce")] if enabled else []
    p.call("Emulation.setEmulatedMedia", dict(features=features))


def drift(animated=True):
    # 只对星点画布取样，避免把远景云层或控件动效当成粒子运动。
    p.wait(stars+visible, 6)
    assert p.js("document.querySelectorAll('canvas.drift-stars').length===1 && getComputedStyle("+stars+").pointerEvents==='none'")
    sample = """(()=>{
      const b=document.createElement('canvas'); b.width=400; b.height=256;
      const ctx=b.getContext('2d'); ctx.drawImage(document.querySelector('.drift-stars'),0,0,b.width,b.height);
      const rgba=ctx.getImageData(0,0,b.width,b.height).data;
      let hash=0;
      for(let i=3;i<rgba.length;i+=4) hash=Math.imul(hash^rgba[i],16777619);
      return hash;
    })()"""
    time.sleep(.4)
    first = p.js(sample)
    time.sleep(.41)
    second = p.js(sample)
    assert first and second and (first != second) == animated, (p.js("location.href"), first, second)
    verify()


def check_pages():
    visit("/tasks.html", "document.querySelector('.task-card')")
    drift()
    shot("tasks")
    for state in ("off", "on"):
        p.js("document.querySelector('#cloud-toggle').click()")
        p.wait(f"document.documentElement.dataset.clouds==='{state}'", 4)
        if state=="off":
            p.wait("!"+stars+visible, 4)
    drift()
    reduce_motion(True)
    drift(False)
    reduce_motion(False)
    drift()
    visit("/blog.html", "document.querySelector('.catalog-post-btn')", "day", mobile=True)
    drift()
    shot("mobile-catalog")
    p.js("""document.querySelector('.catalog-post-btn[data-file="2026-03-30-git-notes.md"]').click()""")
    p.wait("document.querySelector('#blog-content h2')", 10)
    p.js("scrollTo({top:570,behavior:'instant'})")
    p.wait("scrollY>350", 5)
    drift()
    shot("mobile-reading")
    visit("/admin.html", "document.querySelector('#admin-access')", "day")
    drift()
    shot("admin")
    print("通过任务板开关、低动态、目录、文章滚动与管理页", flush=True)


def settled(expected):
    p.wait(READY+" && !"+moving+" && !"+plane+visible, 18)
    p.wait("document.querySelector('.crisp-original')"+visible+
           " && getComputedStyle(document.querySelector('.living-art')).opacity==='1'", 8)
    assert name(p)==expected, (expected, name(p))
    pixels = stable_pixels(p)
    assert pixels is not None
    verify()
    return pixels


def check_home():
    visit("/index.html", READY)
    initial = settled(FIRST)
    assert not p.js(stars+visible)
    p.js("document.querySelector('#cloud-toggle').click()")
    p.wait("document.documentElement.dataset.clouds==='off' && !document.querySelector('.hero .nebula-canvas')"+visible, 4)
    p.js("document.querySelector('#cloud-toggle').click()")
    p.wait("document.documentElement.dataset.clouds==='on' && document.querySelector('.hero .nebula-canvas')"+visible, 4)
    click(p, move=True)
    p.wait(moving+" && "+plane+visible, 15)
    click(p)
    click(p)
    time.sleep(.72)
    shot("release")
    for x in range(760,1060,30):
        p.call("Input.dispatchMouseEvent", dict(type="mouseMoved",x=x,y=385))
    # 在两次截屏之间独立采集帧间隔，不用每台设备都达到同一个刷新率。
    result = p.js("""new Promise(resolve=>{
      let start,last; const gaps=[];
      function sample(t) {
        if(last!=null) gaps.push(t-last); else start=t;
        last=t;
        if(t-start<1900) return requestAnimationFrame(sample);
        gaps.sort((a,b)=>a-b);
        resolve([Math.round(gaps.length*1000/(t-start)),+gaps[Math.floor(gaps.length*.95)].toFixed(1)]);
      }
      requestAnimationFrame(sample);
    })""")
    print("流萤 rAF/s、p95 帧间隔 ms", result, flush=True)
    assert p.js(plane+visible+" && "+plane+".getContext('webgl2').getError()===0")
    shot("return")
    assert settled(SECOND)!=initial
    shot("landed")
    p.js("document.querySelector('#works').scrollIntoView({behavior:'instant'})")
    drift()
    shot("journal")
    p.js("scrollTo({top:0,behavior:'instant'})")
    p.wait("scrollY===0 && !"+stars+visible, 6)
    settled(SECOND)
    print("通过快速连点、消散、凝聚、高清端点与首页上下交接", flush=True)


def check_handoff():
    # 海边这幅画的浅色远景最容易暴露底光迟到。只移动转场时钟，仍让轮播自行落定。
    visit("/index.html", READY, start="20260828-134441.jpg")
    settled("20260828-134441.jpg")
    click(p)
    p.wait(moving+" && "+plane+visible, 15)
    samples = p.js("""(async()=>{
      const g=document.querySelector('[data-character-gallery]');
      const clip=g.querySelector('.is-entering').getAnimations().find(a=>a.animationName==='characterMaterializeIn');
      const next=()=>new Promise(requestAnimationFrame);
      const opacity=selector=>{
        const c=g.querySelector(selector);
        return c.checkVisibility({visibilityProperty:true})?Number(getComputedStyle(c).opacity):0;
      };
      const frames=[];
      clip.pause();
      for (const t of [.45,.75,.90,.95,.999]) {
        clip.currentTime=clip.effect.getTiming().duration*t;
        await next(); await next();
        frames.push(['[data-depth=body]','.crisp-original','.firefly-plane'].map(opacity));
      }
      return frames;
    })()""")
    dark, rising, arrived, blend, final = samples
    assert dark[0] < rising[0] < arrived[0] == blend[0] == final[0] == 1, samples
    assert arrived[1] == 0 < blend[1] < final[1] and arrived[2] == 1 > blend[2] > final[2] == 0, samples
    assert abs(blend[1]/final[1]+blend[2]-1)<.01, samples
    settled("20260828-134447.png")
    assert float(p.js("getComputedStyle(document.querySelector('.crisp-original')).opacity"))==final[1]
    print("通过海边插画底光、高清细节与最后一帧交接", flush=True)


def check_fallback():
    visit("/index.html", READY, "day", mobile=True)
    settled(FIRST)
    click(p)
    p.wait(moving+" && "+plane+visible, 15)
    time.sleep(.76)
    shot("mobile-release")
    lost = p.js("(()=>{const ext="+plane+".getContext('webgl2').getExtension('WEBGL_lose_context');"
                "ext?.loseContext();return !!ext})()")
    if lost:
        p.wait("!"+plane+visible, 5)
    settled(SECOND)
    print("通过转场中丢失上下文" if lost else "浏览器不支持模拟上下文丢失，跳过该项", flush=True)
    p.call("Page.addScriptToEvaluateOnNewDocument", dict(source="""
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(kind,...args) {
        return kind==='webgl2'?null:get.call(this,kind,...args);
      };"""))
    visit("/index.html", READY, "day")
    settled(FIRST)
    click(p)
    p.wait(moving, 15)
    assert not p.js(plane+visible)
    assert p.js(GALLERY+".dataset.renderer")== "v5"
    settled(SECOND)
    print("通过无 WebGL 2 时的苏醒 V 换图", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--built", action="store_true")
    parser.add_argument("--browser")
    args = parser.parse_args()
    output.mkdir(exist_ok=True, parents=True)
    with browser(args.browser, hide_scrollbars=True) as address, fixture("normal") as (_, origin):
        site = origin+("/.artifacts/pages" if args.built else "")
        p = Page(address)
        try:
            p.call("Network.enable")
            p.call("Network.setBlockedURLs", dict(urls=["https://*"]))
            p.call("Page.addScriptToEvaluateOnNewDocument", dict(source="""
              window.faults=[];
              addEventListener('error',e=>e.message&&faults.push(e.message));
              addEventListener('unhandledrejection',e=>faults.push(String(e.reason)));"""))
            p.call("Page.bringToFront")
            check_pages()
            check_home()
            check_handoff()
            check_fallback()
        finally:
            p.close()
