"""博客阅读、写作的真实浏览器回归，仅使用临时本地服务。"""
import base64
import json
from pathlib import Path
import sys
import time
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/"scripts/hero_review"))
from CheckGalleryFailures import Handler, fixture, browser, Page

posts = ROOT/"content/posts"
catalog = json.loads((posts/"index.json").read_text(encoding="utf8"))
sample = "2026-03-30-git-notes.md"
out = ROOT/".artifacts/phase2/writing"
out.mkdir(exist_ok=True, parents=True)


class LocalPosts(Handler):
    def send_json(self, data, status=200):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/content/site-config.json":
            return self.send_json(dict(apiBaseUrl="http://127.0.0.1:"+str(self.server.server_port)))
        if parsed.path == "/content/posts/" + sample and self.server.fault.fail_once:
            self.server.fault.fail_once = False
            return self.send_error(503)
        if parsed.path == "/api/session":
            return self.send_json(dict(login="test", authenticated=self.server.fault.owner, canEdit=self.server.fault.owner, avatarUrl="/assets/SiteIcon.jpg"))
        if parsed.path == "/api/posts":
            if self.server.fault.offline:
                return self.send_json(dict(message="不可用"),503)
            data = dict(posts=catalog, indexSha="index")
            file = parse_qs(parsed.query).get("file", [""])[0]
            if file:
                meta = next(item for item in catalog if item["file"] == file)
                data["post"] = dict(metadata=meta, sha=self.server.fault.sha,
                                    content=(posts/file).read_text(encoding="utf8"))
            return self.send_json(data)
        return super().do_GET()

    def do_PUT(self):
        self.server.fault.writes.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
        if self.server.fault.sha == "new":
            saved = self.server.fault.writes[-1]["post"]
            return self.send_json(dict(posts=catalog, post=dict(**saved,file=sample), commitSha="ok", indexSha="index2"))
        self.server.fault.sha = "new"
        self.send_json(dict(message="本地冲突"), 409)


def shot(key):
    time.sleep(.25)
    assert p.js("document.documentElement.scrollWidth<=innerWidth"),(key,"horizontal overflow")
    (out/(key+".png")).write_bytes(base64.b64decode(p.call("Page.captureScreenshot", dict(format="png"))["data"]))


def click(selector):
    p.js("document.querySelector("+json.dumps(selector)+").click()")


def visit(width, height, theme, query=""):
    p.call("Emulation.setDeviceMetricsOverride", dict(width=width, height=height, deviceScaleFactor=1, mobile=width<780))
    p.call("Page.navigate", dict(url=origin+"/blog.html?theme="+theme+query))
    p.wait("document.querySelector('.catalog-post-btn')", 15)
    if fault.owner:
        p.wait("document.querySelector('#new-post-button:not(.is-hidden)')", 15)
    if p.js("document.documentElement.dataset.theme") != theme:
        click("#theme-toggle")
    p.wait("document.documentElement.dataset.theme==='"+theme+"'",3)
    p.js("document.fonts.ready.then(()=>true)")
    time.sleep(.55)


def journey(key, width, height, theme):
    visit(width,height,theme)
    shot(key+"-catalog")
    source = '.catalog-post-btn[data-file="' + sample + '"]'
    p.js("document.querySelector("+json.dumps(source)+").scrollIntoView({behavior:'instant',block:'center'})")
    before = p.js("scrollY")
    click(source)
    p.wait("document.querySelector('#blog-content h2')", 8)
    time.sleep(.35)
    print(key, "目录", before, "文章", p.js('scrollY'))
    if label != "before":
        assert p.js("scrollY===0 && document.activeElement.matches('#blog-meta h1')"),"article entry"
        p.js("history.back()")
        p.wait("document.querySelector('#blog-catalog-view:not(.is-hidden)')",5)
        print('返回目录',p.js("[scrollY,document.activeElement.dataset.file,history.state]"))
        assert abs(p.js("scrollY")-before) < 2 and p.js("document.activeElement.dataset.file")==sample,"catalog restoration"
        p.js("history.forward()")
        p.wait("document.querySelector('#blog-detail-view:not(.is-hidden) #blog-content h2')",5)
    p.js("window.scrollTo({top:0,behavior:'instant'})")
    shot(key+"-reader")
    if width < 780:
        click("#toc-bookmark")
        time.sleep(.4)
        shot(key+"-toc")
        if label!="before":
            p.js("document.querySelectorAll('.toc-link')[6].click()")
            p.wait("scrollY>300 && document.querySelector('#blog-right-stack.is-collapsed')",5)
            assert p.js("location.hash && document.activeElement.id===decodeURIComponent(location.hash.slice(1))"),"section navigation"
            anchor = p.js("location.hash")
            visit(width,height,theme,"&post="+sample+anchor)
            p.wait("document.activeElement.id===decodeURIComponent(location.hash.slice(1))",5)
            top = p.js("document.activeElement.getBoundingClientRect().y")
            print("章节位置",top)
            assert 68 <= top < 130,"anchor offset"
            shot(key+"-section")
        else:
            click("#toggle-right-rail")
    if not fault.owner:
        assert p.js("!document.querySelector('#edit-post-button').getClientRects().length"),"visitor"
        return
    click("#edit-post-button")
    p.wait("document.querySelector('#blog-editor-view:not(.is-hidden) #post-content-input:enabled')?.value.length > 20",8)
    print("正文位置",p.js("document.querySelector('#post-content-input').getBoundingClientRect().top"))
    shot(key+"-editor")
    if label=="before":
        return
    if width < 780:
        p.js("document.querySelector('#post-content-input').setSelectionRange(1720,1720);document.querySelector('#post-content-input').scrollTop=650")
        click("#show-preview")
        p.js("document.querySelector('#post-preview-content').scrollTop=430")
        shot(key+"-preview")
        click("#show-source")
        assert p.js("document.querySelector('#post-content-input').selectionStart===1720 && document.querySelector('#post-content-input').scrollTop===650"),"source caret/scroll"
        click("#show-preview")
        assert p.js("document.querySelector('#post-preview-content').scrollTop===430"),"preview scroll"
        click("#show-source")
    else:
        assert p.js("document.querySelector('#post-content-input').getBoundingClientRect().y===document.querySelector('#post-preview-content').getBoundingClientRect().y"),"parallel panes"
    click("#post-image-summary")
    assert p.js("document.querySelectorAll('.post-image-item').length===2"),"two images"
    shot(key+"-images")
    click("#post-image-summary")


def draft_changes():
    # 用本站已有小图测试插图流程，全部存储在浏览器临时配置中。
    node = p.call("DOM.querySelector",dict(nodeId=p.call("DOM.getDocument")["root"]["nodeId"], selector="#post-image-input"))["nodeId"]
    p.call("DOM.setFileInputFiles",dict(nodeId=node,files=[str(ROOT/"assets/SiteIcon.jpg")]))
    p.wait("document.querySelector('#post-image-summary').textContent.includes('待上传')",5)
    click("#post-image-summary")
    shot("new-image")
    click("#post-image-summary")
    p.js("document.querySelector('#post-content-input').focus()")
    p.call("Input.insertText",dict(text="测试草稿"))
    p.call("Input.dispatchKeyEvent",dict(type="keyDown",modifiers=2,key="s",code="KeyS"))
    p.call("Input.dispatchKeyEvent",dict(type="keyUp",key="s",code="KeyS"))
    p.wait("document.querySelector('#post-editor-status').textContent.includes('已存本机')",4)
    assert len(fault.writes)==0,"Ctrl+S should save locally"
    click("#close-post-editor")
    click("#edit-post-button")
    p.wait("document.querySelector('#blog-editor-view:not(.is-hidden) #post-content-input:enabled')?.value.includes('测试草稿')",6)
    click("#save-post-button")
    p.wait("!document.querySelector('#post-recovery').hidden && !document.querySelector('#close-post-editor').disabled",6)
    assert len(fault.writes)==1 and fault.writes[0]["base"]["postSha"]=="old","explicit sync"
    assert len(fault.writes[0]["assets"]["upserts"])==1,"pending image survived reopening"
    shot("conflict")
    p.js("document.querySelector('#post-content-input').focus()")
    p.call("Input.insertText",dict(text="仍可继续写作"))
    click("#close-post-editor")
    p.wait("document.querySelector('#blog-editor-view').classList.contains('is-hidden')",5)
    visit(390,844,"day")
    click("#open-drafts-button")
    p.wait("document.querySelector('.post-draft-open')",4)
    shot("local-draft")
    fault.offline=True
    click(".post-draft-open")
    p.wait("document.querySelector('#post-content-input:enabled')?.value.includes('仍可继续写作') && !document.querySelector('#post-recovery').hidden",4)
    assert p.js("document.querySelector('#save-post-button').disabled"),"offline sync blocked"
    fault.offline=False
    click("#check-remote")
    p.wait("!document.querySelector('#remote-review').hidden",5)
    shot("review")
    click("#accept-remote-base")
    p.wait("!document.querySelector('#save-post-button').disabled",5)
    assert len(fault.writes)==1,"review doesn't sync"
    click("#save-post-button")
    p.wait("document.querySelector('#blog-sync-toast')",6)
    assert len(fault.writes)==2 and fault.writes[-1]["base"]["postSha"]=="new","accepted version"
    assert all(text in fault.writes[-1]["post"]["content"] for text in ["测试草稿","仍可继续写作"]),"retained user edits"
    assert len(fault.writes[-1]["assets"]["upserts"])==1,"pending image survived conflict"
    print("本地存稿、重开、409 保留、离线草稿、核对版本和手动同步通过")


def retry_reading():
    p.call("Network.enable")
    p.call("Network.setCacheDisabled",dict(cacheDisabled=True))
    visit(320,568,"night")
    p.js("document.querySelector('#catalog-search').focus()")
    p.call("Input.insertText",dict(text="Git"))
    target = '.catalog-post-btn[data-file="' + sample + '"]'
    assert p.js("document.querySelector('"+target+"').href.includes('post="+sample+"')"),"real article link"
    fault.fail_once = True
    click(target)
    p.wait("document.querySelector('#blog-content [role=alert]')",5)
    shot("failed-article")
    click("#blog-content button")
    p.wait("document.querySelector('#blog-content h2')",5)
    shot("retried-article")
    click("#back-to-catalog")
    p.wait("document.querySelector('#blog-catalog-view:not(.is-hidden)')",5)
    assert p.js("document.querySelector('#catalog-search').value==='Git' && document.activeElement.dataset.file==='"+sample+"'")
    print("窄屏搜索、文章读取失败、重试、带筛选返回通过")


if __name__ == "__main__":
    label = sys.argv[1] if len(sys.argv)>1 else "after"
    with fixture("normal",LocalPosts) as (fault,origin), browser(None,hide_scrollbars=True) as addr:
        fault.sha = "old"
        fault.writes = []
        fault.owner = True
        fault.offline = False
        fault.fail_once = False
        p = Page(addr)
        p.call("Page.bringToFront")
        try:
            if label != "visitor":
                journey(label+"-day",1280,850,"day")
                journey(label+"-night",390,844,"night")
            if label not in ["before","visitor"]:
                draft_changes()
            if label != "before":
                fault.owner = False
                p.call("Emulation.setEmulatedMedia",dict(features=[dict(name="prefers-reduced-motion",value="reduce")]))
                journey("visitor-night",1440,900,"night")
                journey("visitor-day",390,844,"day")
                retry_reading()
        finally:
            p.close()
