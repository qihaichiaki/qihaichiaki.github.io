"""在正式入口复核自动切图、减少动态及未登记素材。所有素材与 HTTP 夹具仅在本机使用。"""
import argparse
from pathlib import Path
import time

from CheckGalleryFailures import FIRST, SECOND, GALLERY, READY, Handler, Page, browser, click, fixture, name


def check(address, origin):
    page = Page(address)
    try:
        page.call("Page.bringToFront")
        page.call("Emulation.setDeviceMetricsOverride", dict(width=1280,height=850,deviceScaleFactor=1,mobile=False))
        page.call("Page.navigate", {"url": origin + "/?theme=day&start=" + FIRST})
        page.wait(READY, 40)
        pose = "document.getAnimations().find(a=>a.id==='qihai-living-pose')"
        page.wait(pose + "?.playState==='running'", 8)
        start = page.js(pose + ".currentTime")
        time.sleep(.5)
        assert page.js(pose + ".currentTime") > start
        page.wait(GALLERY + ".classList.contains('is-transitioning')", 40)
        page.js("document.querySelector('#theme-toggle').click()")
        page.wait(READY, 15)
        assert name(page) == SECOND and page.js("document.documentElement.dataset.theme==='night'")
        assert not page.js("performance.getEntriesByType('resource').some(e=>new URL(e.name).pathname.includes('/previews/'))")
        print("自然浮动、自动转场中切主题，落定正确，正式入口无预览资源请求", flush=True)

        page.call("Emulation.setEmulatedMedia", {"features":[{"name":"prefers-reduced-motion","value":"reduce"}]})
        page.wait(GALLERY + ".hasAttribute('data-living-paused')", 5)
        page.js("""window.animatedSwap=false; const el=document.querySelector('[data-character-gallery]');
            new MutationObserver(ms=>{if(el.classList.contains('is-transitioning') ||
              ms.some(m=>m.oldValue?.split(' ').includes('is-transitioning')))window.animatedSwap=true})
            .observe(el,{attributes:true,attributeOldValue:true,attributeFilter:['class']})""")
        time.sleep(25)
        assert name(page) == SECOND
        click(page)
        page.wait(READY + " && " + GALLERY + ".querySelector('.is-active').dataset.characterName!=='" + SECOND + "'", 15)
        assert not page.js("window.animatedSwap")
        print("减少动态保留手动下一幅，完整停留期内无自动跳图", flush=True)
    finally:
        page.close()


def check_new_art(address):
    # 通过正式目录发现流程提供两张无登记名的画，不修改 assets/img 或构图参数。
    works = {"Unlisted-A.webp":"Bronzino.webp", "Unlisted-B.webp":"Fuji.webp"}
    class UnlistedArtworkHandler(Handler):
        def do_GET(self):
            path = self.path.partition("?")[0]
            if path == "/assets/img/":
                data = "".join(f'<a href="{key}">{key}</a>' for key in works).encode()
                kind = "text/html"
            elif path.startswith("/assets/img/") and path.removeprefix("/assets/img/") in works:
                data = (Path(__file__).with_name("fixtures") / works[path.rsplit("/",1)[1]]).read_bytes()
                kind = "image/webp"
            else:
                return super().do_GET()
            self.send_response(200)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
    with fixture("discover", UnlistedArtworkHandler) as (_, origin):
        page = Page(address)
        try:
            page.call("Page.bringToFront")
            page.call("Page.navigate", {"url": origin + "/?start=Unlisted-A.webp&theme=night"})
            for i, asset in enumerate(works):
                if i:
                    click(page)
                page.wait(READY + " && " + GALLERY + ".querySelector('.is-active').dataset.characterName==='" + asset + "'", 40)
                assert page.js("document.querySelector('.crisp-original').width>100")
            print("未登记的竖幅肖像与横向风景经目录发现、取景及转场就绪", flush=True)
        finally:
            page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser")
    with browser(parser.parse_args().browser) as address:
        with fixture("normal") as (_, origin):
            check(address, origin)
        check_new_art(address)
