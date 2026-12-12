"""从项目根目录执行 python -B scripts/site_review/TaskBoard.py。只读仓库快照，所有请求均在本机处理。"""
import base64
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
from threading import Thread
import time
from urllib.parse import urlsplit

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / "scripts/hero_review"))
os.environ["NO_PROXY"] = "localhost,127.0.0.1"
from BrowserSession import Page, browser

output = root / ".artifacts/phase2/tasks"


class Site(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(root), **kwargs)

    def log_message(self, *_):
        pass

    def reply(self, data, status=200):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/content/site-config.json":
            self.reply({"apiBaseUrl": self.server.url})
        elif path == "/api/session":
            self.reply(dict(login="qihaichiaki", avatarUrl="/assets/SiteIcon.jpg", authenticated=True,
                            canEdit=True, mode="remote") if self.server.editor else {})
        elif path == "/api/tasks":
            if self.server.unavailable:
                self.reply({"message":"暂时无法读取"},503)
            else:
                self.reply(self.server.board)
        else:
            super().do_GET()

    def do_PUT(self):
        assert self.path == "/api/tasks"
        payload = json.loads(self.rfile.read(int(self.headers["content-length"])))
        self.server.writes.append(payload)
        if self.server.expired:
            self.reply({"message":"请重新连接"},401)
        elif payload.get("baseSha") != self.server.board["sha"]:
            self.reply({"message": "远端任务板已变化"}, 409)
        else:
            self.server.board = dict(board=payload["board"], sha=f"sent-{len(self.server.writes)}")
            self.reply(self.server.board)


def snap(p, name):
    p.js("document.fonts.ready.then(()=>true)")
    time.sleep(.63)
    data = p.call("Page.captureScreenshot", dict(format="jpeg", quality=90))
    (output / f"{name}.jpg").write_bytes(base64.b64decode(data["data"]))
    assert p.js("document.documentElement.scrollWidth <= innerWidth"), name


def visit(p, site, width=1440, night=False, locked=False):
    p.call("Emulation.setDeviceMetricsOverride", dict(width=width,height=844 if width<700 else 900,
                                                     deviceScaleFactor=1,mobile=width<700))
    p.call("Emulation.setEmulatedMedia", dict(features=[dict(name="prefers-color-scheme",value="dark" if night else "light")]))
    theme = "night" if night else "day"
    p.call("Page.navigate", {"url":site.url+"/tasks.html?theme="+theme})
    p.wait("document.readyState === 'complete' && document.querySelector('.task-card')", 10)
    if locked:
        p.wait("document.querySelector('#tasks-alert')?.textContent.includes('另一标签页')",4)
    elif site.editor:
        p.wait("!!document.querySelector('.task-add-btn') && !document.querySelector('#tasks-board-columns').inert",5)
    if p.js("document.documentElement.dataset.theme") != theme:
        p.js("document.querySelector('#theme-toggle').click()")
    p.wait(f"document.documentElement.dataset.theme === '{theme}'", 4)


def exercise(p, site):
    done = ".task-column[data-column-id=done] "
    original = site.board["board"]["columns"][2]["taskIds"].copy()
    for width in (390, 1440):
        for dark in (False, True):
            visit(p,site,width,dark)
            snap(p,f"after-guest-{width}-{'night' if dark else 'day'}")
            if width==390:
                y=p.js("document.querySelector('.task-card h3').getBoundingClientRect().top")
                print("active y",y)
                assert y < 420
    # 已完成的说明支持访客键盘、触屏和整列开关，保持手动排序。
    assert p.js("Array.from(document.querySelectorAll('.is-done'), el=>el.dataset.taskId)")==original
    assert p.js("!document.querySelector('.done-details[open]')")
    p.js("document.querySelector('.done-details summary').focus()")
    key(p,"Enter",13)
    p.wait("document.querySelectorAll('.done-details[open]').length===1",2)
    assert p.js("document.activeElement.matches('.done-details summary')")
    assert p.js("document.querySelector('.done-details[open] .done-note').innerText.includes('更新于')")
    snap(p,"done-open-night")
    click(p,'.done-toggle-all')
    assert p.js("!document.querySelector('.done-details:not([open])') && document.querySelector('.done-toggle-all').innerText.includes('收起全部')")
    click(p,'.done-toggle-all')
    assert p.js("!document.querySelector('.done-details[open]')")
    visit(p,site,390,False)
    p.call("Emulation.setTouchEmulationEnabled",dict(enabled=True,maxTouchPoints=1))
    tap(p,'.done-details summary')
    assert p.js("document.querySelectorAll('.done-details[open]').length===1")
    snap(p,"done-open-mobile")
    p.call("Emulation.setTouchEmulationEnabled",dict(enabled=False))
    assert not site.writes
    site.editor = True
    visit(p,site,1440,True)
    p.js("document.querySelector('[data-action=edit-task]').focus()")
    key(p, "Enter",13)
    p.wait("document.querySelector('.task-title-input')", 4)
    snap(p,"after-editor")
    assert p.js("document.activeElement.matches('.task-title-input')")
    key(p, "Escape",27)
    assert p.js("document.activeElement.dataset.action==='edit-task'")
    active = ".task-column[data-column-id=active] "
    active_id = site.board["board"]["columns"][1]["taskIds"][0]
    # 不动旁边一张草稿的情况下删除、刷新、撤销，再删除、刷新、同步。
    click(p,done + "[data-action=edit-task]")
    fill(p,done + ".task-title-input","未应用的草稿")
    click(p,'.done-toggle-all')
    assert p.js("document.querySelector('.task-title-input').value==='未应用的草稿' && !document.querySelector('.done-details:not([open])')")
    click(p,active+"[data-action=edit-task]")
    assert p.js("!!document.querySelector('.done-details[open]') && !document.querySelector('.done-details:not([open])')")
    click(p,'.done-toggle-all')
    p.js("window.confirm=()=>false")
    click(p,active+"[data-action=delete-task]")
    assert p.js("document.querySelectorAll('.task-title-input').length===2")
    p.js("window.confirm=()=>true")
    click(p,active+"[data-action=delete-task]")
    assert not site.writes
    time.sleep(.13)
    other = Page(p.browser_url)
    try:
        other.call("Network.enable")
        other.call("Network.setBlockedURLs",{"urls":["https://*"]})
        visit(other,site,390,True,locked=True)
        assert other.js("!document.querySelector('.task-add-btn,.task-title-input')")
        assert other.js("!document.querySelector('#task-reload-button').hidden")
    finally:
        other.close()
        p.call("Page.bringToFront")
    visit(p,site)
    p.wait("document.querySelector('[data-undo]') && !document.querySelector('#task-sync-button').disabled",5)
    snap(p,"after-restored-delete")
    click(p,"[data-undo]")
    assert p.js("document.querySelector('.task-title-input').value==='未应用的草稿'")
    assert p.js("document.querySelector('#task-sync-button').hidden")
    click(p,active+"[data-action=edit-task]")
    p.js("window.confirm=()=>true")
    click(p,active+"[data-action=delete-task]")
    time.sleep(.13)
    visit(p,site,390,True)
    snap(p,"after-mobile-editor")
    click(p,"#task-sync-button")
    p.wait("document.querySelector('#tasks-alert').textContent.includes('已同步')",4)
    assert len(site.writes)==1 and site.writes[-1]["baseSha"]=="base"
    assert active_id not in [task["id"] for task in site.board["board"]["tasks"]]
    assert all("未应用" not in task["title"] for task in site.board["board"]["tasks"])
    assert p.js("document.querySelector('.task-title-input').value==='未应用的草稿'")
    # 另一张卡片的移动、应用以及新卡草稿，遇到同卡冲突后刷新。
    visit(p,site,1280,True)
    click(p,done+"[data-action=apply-task]")
    assert p.js("document.activeElement.dataset.action==='edit-task'")
    click(p,'.done-details summary')
    p.js("document.querySelector('.task-drag-handle').focus()")
    key(p,"ArrowDown",40)
    assert p.js("document.activeElement.matches('.task-drag-handle')")
    assert p.js("document.querySelector('.done-details[open]').closest('article').dataset.taskId")==original[0]
    click(p,active + ".task-add-btn")
    fill(p,active+".task-title-input","新卡不提交")
    fill(p,active+".task-desc-input","  说明保留开头空格 ")
    site.board["sha"]="other"
    for task in site.board["board"]["tasks"]:
        if task["id"]==original[0]:
            task["title"]="远端改过的标题"
            task["description"]="同卡未冲突字段"
        if task["id"]==original[-1]:
            task["title"]="独立的远端改动"
    click(p,"#task-sync-button")
    p.wait("document.querySelector('#task-merge')",5)
    assert len(site.writes)==2 and site.writes[-1]["baseSha"]=="sent-1"
    time.sleep(.15)
    visit(p,site,1280)
    p.wait("document.querySelector('#task-merge')",5)
    snap(p,"after-conflict")
    assert p.js("document.querySelector('.task-desc-input').value==='  说明保留开头空格 '")
    assert p.js("document.querySelector('#task-sync-button').hidden")
    assert p.js("document.querySelector('#task-review').textContent.includes('远端改过的标题')")
    click(p,"#task-merge button")
    assert len(site.writes)==2
    click(p,"#task-sync-button")
    p.wait("document.querySelector('#tasks-alert').textContent.includes('已同步')",4)
    assert len(site.writes)==3 and site.writes[-1]["baseSha"]=="other"
    board = site.board["board"]
    assert board["columns"][2]["taskIds"] == [original[1], original[0], *original[2:]]
    titles = [t["title"] for t in board["tasks"]]
    assert "未应用的草稿" in titles and "独立的远端改动" in titles and "新卡不提交" not in titles
    assert next(t for t in board["tasks"] if t["id"]==original[0])["description"]=="同卡未冲突字段"
    # 访客读仓库版本，不可用访客状态覆盖本机草稿。
    time.sleep(.13)
    site.editor = False
    visit(p,site,390,False)
    time.sleep(.25)
    assert p.js("!document.querySelector('.task-title-input,.task-add-btn')")
    site.editor = True
    visit(p,site,390,True)
    assert p.js("document.querySelector('.task-title-input').value==='新卡不提交'")
    click(p,active + "[data-action=apply-task]")
    p.call("Emulation.setTouchEmulationEnabled",dict(enabled=True,maxTouchPoints=1))
    tap(p,active + ".task-drag-handle")
    tap(p,active + "[data-action=ArrowLeft]")
    assert p.js("document.activeElement.closest('article').dataset.columnId==='backlog'")
    p.call("Emulation.setTouchEmulationEnabled",dict(enabled=False))
    # 初次读取失败时不能使用旧基线盲写。权限过期后不把草稿留在访客界面。
    time.sleep(.15)
    site.unavailable = True
    visit(p,site,1280)
    assert p.js("document.querySelector('#task-sync-button').disabled && !document.querySelector('#task-reload-button').hidden")
    site.unavailable = False
    click(p,"#task-reload-button")
    p.wait("!document.querySelector('#task-sync-button').disabled",3)
    site.expired = True
    click(p,"#task-sync-button")
    p.wait("document.querySelector('#tasks-alert').textContent.includes('权限已失效')",3)
    assert p.js("!document.querySelector('.task-add-btn') && !document.body.innerText.includes('新卡不提交')")
    site.expired = False
    visit(p,site,1280)
    assert p.js("document.querySelector('.task-column[data-column-id=backlog] h3').textContent==='新卡不提交'")
    # 桌面拖放到空列，移动后仍可通过键盘访问。
    p.js("""{
      const grip = document.querySelector('.task-drag-handle');
      const target = document.querySelector('.task-column[data-column-id=active] .task-column-body');
      const dataTransfer = new DataTransfer();
      for (const [el,type] of [[grip,'dragstart'],[target,'dragover'],[target,'drop']])
          el.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer}));
    }""")
    assert p.js("document.activeElement.closest('article').dataset.columnId==='active'")
    # 保留本机删除后再撤销，卡片要恢复到新基线，不能把他人刚改过的字段退回。
    p.js("window.confirm=()=>true")
    click(p,"#task-discard-button")
    p.wait("document.querySelector('#task-local').hidden",5)
    click(p,done+"[data-action=edit-task]")
    click(p,done+"[data-action=delete-task]")
    site.board["sha"]="latest"
    changed = next(t for t in site.board["board"]["tasks"] if t["id"]==original[1])
    changed["description"]="撤销时也要保留的新版本"
    click(p,"#task-sync-button")
    p.wait("document.querySelector('#task-merge')",5)
    click(p,"#task-merge button")
    click(p,"[data-undo]")
    assert p.js("document.querySelector('#task-sync-button').hidden")
    assert p.js("document.querySelector('#tasks-board-columns').innerText.includes('撤销时也要保留的新版本')")
    # 两个独立模块模拟不支持 Web Locks 的标签，旧副本不能覆盖刚写入的本地内容。
    stale = p.js("""(async()=>{
      const [a,b]=await Promise.all([import('./src/lib/tasksStore.js?a'),import('./src/lib/tasksStore.js?b')]);
      const base=location.origin+'-store-test';
      const meta={configApiBase:base};
      await Promise.all([a.loadTaskState(base),b.loadTaskState(base)]);
      await a.saveTaskState({board:{title:'kept'},meta});
      try {
        await b.saveTaskState({board:{title:'stale'},meta});
      } catch(error) {
        return [error.message,(await b.loadTaskState(base)).board.title];
      }
    })()""")
    assert stale == ["TASK_BOARD_CHANGED","kept"], stale
    print("passed: completed task details, expand all, restored deletion, undo, mixed draft sync, keyboard, order, 409 review, guest, touch, retry, 401, drop, tab lock, rebase + undo, stale local write")


def tap(p,selector):
    x,y=p.js(f"""(()=>{{
        const e=document.querySelector('{selector}');
        e.scrollIntoView({{block:'center',behavior:'instant'}});
        const r=e.getBoundingClientRect();
        return [r.x+r.width/2,r.y+r.height/2];
    }})()""")
    p.call("Input.dispatchTouchEvent",dict(type="touchStart",touchPoints=[dict(x=x,y=y)]))
    p.call("Input.dispatchTouchEvent",dict(type="touchEnd",touchPoints=[]))
    time.sleep(.12)


def key(p,name,code):
    for action in ("keyDown","keyUp"):
        text = "\r" if action=="keyDown" and name=="Enter" else ""
        p.call("Input.dispatchKeyEvent",dict(type=action,key=name,code=name,windowsVirtualKeyCode=code,text=text))


def click(p,selector):
    p.js(f"document.querySelector('{selector}').click()")


def fill(p,selector,value):
    p.js(f"document.querySelector('{selector}').select()")
    p.call("Input.insertText",dict(text=value))


def main():
    output.mkdir(exist_ok=True, parents=True)
    with ThreadingHTTPServer(("127.0.0.1",0), Site) as site, browser(None, hide_scrollbars=True) as addr:
        site.url = "http://127.0.0.1:"+str(site.server_port)
        site.editor = False
        site.expired = False
        site.unavailable = False
        site.writes = []
        site.board = {"board":json.loads((root/"content/tasks/board.json").read_text(encoding="utf-8")), "sha":"base"}
        Thread(target=site.serve_forever,daemon=True).start()
        page = Page(addr)
        page.call("Network.enable")
        page.call("Network.setBlockedURLs",{"urls":["https://*"]})
        page.call("Page.bringToFront")
        try:
            exercise(page, site)
        finally:
            page.close()
            site.shutdown()


if __name__ == "__main__":
    main()
