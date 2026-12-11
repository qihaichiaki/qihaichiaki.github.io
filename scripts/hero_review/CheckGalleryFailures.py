"""正式首页的真实浏览器网络故障回归。需 Python 3.10+、websocket-client 和 Chromium 浏览器。"""
import argparse
import contextlib
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
import threading
import time
from urllib.parse import unquote, urlparse

sys.dont_write_bytecode = True
from BrowserSession import Page, browser, get_json


ROOT = Path(__file__).resolve().parents[2]
FIRST, SECOND, THIRD = "1784769503774.jpeg", "1784026433667.jpeg", "1785285704879.jpeg"
GALLERY = "document.querySelector('[data-character-gallery]')"
READY = GALLERY + "?.dataset.artState==='ready' && !" + GALLERY + ".hasAttribute('aria-busy')"
CASES = ("entry", "truncated", "truncated-next", "failed-first-two", "all-failed", "delayed", "failed-next",
         "escape", "hidden", "stalled-first", "no-canvas", "manual-during-auto")


class Fault:
    def __init__(self, case):
        self.case = case
        self.requested = threading.Event()
        self.release = threading.Event()
        self.recovered = False


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        path = unquote(urlparse(self.path).path)
        name = path.split("/")[-1]
        fault = self.server.fault
        if not path.startswith("/assets/img/") or not name:
            return super().do_GET()
        if ((fault.case == "all-failed" and not fault.recovered) or
                (fault.case == "failed-first-two" and name in (FIRST, SECOND))):
            return self.send_error(503)
        if name == FIRST and fault.case in ("entry", "truncated", "no-canvas"):
            data = (ROOT / "assets/img" / name).read_bytes()
            split = round(len(data) * (.04 if fault.case == "truncated" else .38))
            self.send_response(200)
            self.send_header("Content-Type", "image/jpeg")
            self.send_header("Content-Length", split if fault.case == "truncated" else len(data))
            self.end_headers()
            self.wfile.write(data[:split])
            self.wfile.flush()
            fault.requested.set()
            if fault.case != "truncated":
                fault.release.wait(30)
                self.wfile.write(data[split:])
            return
        if ((name == FIRST and fault.case == "stalled-first") or
                (name == SECOND and fault.case in ("delayed", "failed-next", "truncated-next", "escape", "hidden", "manual-during-auto"))):
            fault.requested.set()
            fault.release.wait(30)
            if fault.case == "failed-next":
                return self.send_error(503)
            if fault.case == "truncated-next":
                data = (ROOT / "assets/img" / name).read_bytes()
                part = data[:round(len(data)*.04)]
                self.send_response(200)
                self.send_header("Content-Type", "image/jpeg")
                self.send_header("Content-Length", str(len(part)))
                self.end_headers()
                self.wfile.write(part)
                return
        return super().do_GET()

    def log_message(self, *_):
        pass

    def handle(self):
        try:
            super().handle()
        except (ConnectionResetError, ConnectionAbortedError, BrokenPipeError):
            pass


@contextlib.contextmanager
def fixture(case, handler_type=Handler):
    fault = Fault(case)
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(handler_type, directory=str(ROOT))) as server:
        server.fault = fault
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield fault, "http://127.0.0.1:" + str(server.server_port)
        finally:
            fault.release.set()
            server.shutdown()
            thread.join()


def click(page, move=False):
    x, y = page.js("(()=>{const r=" + GALLERY +
                   ".getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()")
    if move:
        page.call("Input.dispatchMouseEvent", dict(type="mouseMoved", x=x, y=y))
    for event in ("mousePressed", "mouseReleased"):
        page.call("Input.dispatchMouseEvent", dict(type=event, x=x, y=y, button="left", clickCount=1))


def name(page):
    return page.js(GALLERY + ".querySelector('.is-active').dataset.characterName")


def stable_pixels(page):
    # 比较原画图层。雾与浮动在验证期间继续播放，完整合成画面另用浏览器截图复核。
    return page.js("""(()=>{
      const g=document.querySelector('[data-character-gallery]'), image=g.querySelector('.crisp-original');
      if(!image || image.hidden || getComputedStyle(image).visibility!=='visible' ||
         g.dataset.material!=='stable' || getComputedStyle(g.querySelector('.living-art')).opacity!=='1') return null;
      const c=document.createElement('canvas');c.width=39;c.height=41;const ctx=c.getContext('2d');
      ctx.drawImage(image,0,0,c.width,c.height);let h=2166136261;
      for(const n of ctx.getImageData(0,0,c.width,c.height).data)h=Math.imul(h^n,16777619);
      return h>>>0;
    })()""")


def run_case(address, case, entry="/"):
    with fixture(case) as (fault, origin):
        page, other = Page(address), None
        try:
            page.call("Network.enable")
            page.call("Network.setCacheDisabled", {"cacheDisabled": True})
            page.call("Emulation.setDeviceMetricsOverride",
                      dict(width=1024, height=740, deviceScaleFactor=1, mobile=False))
            page.call("Page.bringToFront")
            setup = """window.faults=[];addEventListener('error',e=>e.message&&faults.push(e.message));
                       addEventListener('unhandledrejection',e=>faults.push(String(e.reason)));"""
            if case == "no-canvas":
                setup += "HTMLCanvasElement.prototype.getContext=()=>null;"
            page.call("Page.addScriptToEvaluateOnNewDocument", {"source": setup})
            page.call("Page.navigate", {"url": origin + entry + "?theme=day&start=" + FIRST})
            page.wait(GALLERY, 30)
            if case in ("entry", "no-canvas"):
                assert fault.requested.wait(8)
                click(page)
                assert page.js(GALLERY + ".dataset.artState==='opening' && !" + GALLERY +
                               ".classList.contains('is-transitioning') && !" + GALLERY + ".classList.contains('is-ready')")
                fault.release.set()
                page.wait(READY, 35)
                assert name(page) == FIRST
                if case == "no-canvas":
                    assert page.js(GALLERY + ".dataset.renderer==='native' && " + GALLERY +
                                   ".querySelector('.is-active [data-character-image]').naturalWidth>0")
                    click(page)
                    page.wait(GALLERY + ".querySelector('.is-active').dataset.characterName===" + json.dumps(SECOND), 20)
            elif case in ("truncated", "failed-first-two", "all-failed", "stalled-first"):
                if case in ("all-failed", "stalled-first"):
                    page.wait(GALLERY + ".dataset.artState==='unavailable'", 30)
                    assert page.js("getComputedStyle(" + GALLERY + ".querySelector('.art-retry')).display!=='none'")
                    fault.recovered = True
                    fault.release.set()
                    click(page)
                page.wait(READY, 35)
                assert name(page) == (THIRD if case == "failed-first-two" else FIRST if case == "all-failed" else SECOND)
            elif case == "manual-during-auto":
                page.wait(READY, 35)
                # 让真实的 24 秒自动计时开始请求，再把鼠标移进按钮；只有 hover 时应暂停。
                page.wait(GALLERY + ".hasAttribute('aria-busy')", 34)
                assert fault.requested.is_set() and name(page) == FIRST
                assert not page.js(GALLERY + ".classList.contains('is-transitioning')")
                click(page, move=True)
                click(page)
                fault.release.set()
                page.wait(GALLERY + ".classList.contains('is-transitioning')", 15)
                click(page)
                page.wait(READY, 15)
                assert name(page) == SECOND
                time.sleep(.35)
                assert not page.js(GALLERY + ".hasAttribute('aria-busy')")
            else:
                page.wait(READY, 35)
                page.wait("getComputedStyle(" + GALLERY + ".querySelector('.living-art')).opacity==='1'", 6)
                old = stable_pixels(page)
                assert old is not None
                click(page)
                assert fault.requested.wait(8)
                page.wait(GALLERY + ".hasAttribute('aria-busy')", 5)
                time.sleep(.35)
                assert stable_pixels(page) == old and not page.js(GALLERY + ".classList.contains('is-transitioning')")
                if case == "escape":
                    for event in ("keyDown", "keyUp"):
                        page.call("Input.dispatchKeyEvent", dict(type=event, key="Escape", code="Escape", windowsVirtualKeyCode=27))
                elif case == "hidden":
                    other = Page(address)
                    other.call("Page.bringToFront")
                    page.wait("document.hidden && !" + GALLERY + ".hasAttribute('aria-busy')", 6)
                    page.call("Page.bringToFront")
                fault.release.set()
                if case == "delayed":
                    page.wait(GALLERY + ".classList.contains('is-transitioning')", 20)
                    page.wait(READY, 15)
                    assert name(page) == SECOND
                else:
                    # 等完一个完整转场窗口，检出迟到响应重启了旧请求的情况。
                    page.wait(READY, 15)
                    time.sleep(4.8 if case in ("escape", "hidden") else .45)
                    assert name(page) == FIRST and stable_pixels(page) == old
                    if case in ("failed-next", "truncated-next"):
                        click(page)
                        page.wait(GALLERY + ".querySelector('.is-active').dataset.characterName===" + json.dumps(THIRD), 30)
            assert not page.js("faults"), page.js("faults")
        finally:
            fault.release.set()
            if other:
                other.close()
            page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", help="Chromium、Chrome 或 Edge 可执行文件")
    parser.add_argument("--case", nargs="+", choices=CASES, default=CASES)
    parser.add_argument("--entry", default="/", help="本地服务中的入口路径，默认检查正式首页")
    args = parser.parse_args()
    if not args.entry.startswith("/") or args.entry.startswith("//") or "?" in args.entry or "#" in args.entry:
        parser.error("--entry 必须是以 / 开头且不含查询参数或片段的本地路径")
    with browser(args.browser) as address:
        print(get_json(address + "/json/version")["Browser"], flush=True)
        for case in args.case:
            run_case(address, case, args.entry)
            print("通过", case, flush=True)
