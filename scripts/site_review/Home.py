"""本地浏览器验证首页、外观偏好、键盘导航与 GitHub 的独立数据源。"""
import base64
import os
from pathlib import Path
import sys
import time

os.environ["NO_PROXY"] = "localhost,127.0.0.1"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"hero_review"))
from CheckGalleryFailures import Page, READY, ROOT, browser, fixture

output = ROOT/".artifacts/phase2/home"
output.mkdir(parents=True, exist_ok=True)

# 只拦截网络边界。文章与任务快照、插画和应用代码使用完整正式入口。
MOCK = """
window.errors=[];
addEventListener('error',e=>errors.push(e.message));
addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
const realFetch=window.fetch.bind(window);
let mode=new URLSearchParams(location.search).get('case');
window.fetch=async(input,options)=>{
  const u=new URL(input,location.href);
  if(u.pathname==='/content/site-config.json') return Response.json({apiBaseUrl:mode==='success'?location.origin:""});
  if(u.pathname==='/api/session') return Response.json({authenticated:false});
  if(u.pathname==='/api/tasks') return Response.json({});
  if(u.hostname!=='api.github.com') return realFetch(input,options);
  const stars=u.pathname.endsWith('/starred');
  if((mode==='single'&&stars)||mode==='both'||mode==='stale') {
    return Response.json({message:'rate limit exceeded'},{status:403});
  }
  const names=['milky-way','garden','study'];
  return Response.json(names.map((name,i)=>stars?
    {full_name:'demo/'+name,stargazers_count:3+i,description:'用于排版检查的模拟仓库'}:
    {type:'PushEvent',created_at:'2026-11-15',repo:{name:'demo/'+name},payload:{size:i+1}}));
};
for(const kind of ['commits','stars']){
  const key='qihai_cache_'+kind+'_v1';
  if(mode==='stale') localStorage.setItem(key,JSON.stringify({savedAt:'2020-04-01',items:[{name:'demo/stale',text:'cached'}]}));
  else localStorage.removeItem(key);
}
"""


def key(p, code, n):
    for phase in ("keyDown", "keyUp"):
        p.call("Input.dispatchKeyEvent",dict(type=phase,key=code,code=code,windowsVirtualKeyCode=n,
               text="\r" if phase=="keyDown" and code=="Enter" else ""))


def run(p, origin, width, height, theme, case):
    p.call("Emulation.setDeviceMetricsOverride",dict(width=width,height=height,deviceScaleFactor=1,mobile=width<600))
    p.call("Page.navigate",{"url":origin+f"/?theme={theme}&case={case}&clouds=on"})
    p.wait(READY+" && !!document.querySelector('.clouds.ready')",35)
    p.wait("document.querySelectorAll('.writing-row').length===3 && !!document.querySelector('.in-focus')",8)
    p.js("document.fonts.ready.then(()=>true)")
    assert p.js("document.documentElement.scrollWidth<=innerWidth")
    assert p.js("document.querySelector('#read-notes').href.includes('blog.html')")
    assert not p.js("performance.getEntriesByType('resource').some(e=>new URL(e.name).pathname.includes('/previews/'))")

    def snap(label):
        time.sleep(.64)
        dest=output/f"{width}-{theme}-{case}-{label}.jpg"
        dest.write_bytes(base64.b64decode(p.call("Page.captureScreenshot",dict(format="jpeg",quality=90))["data"]))

    p.js("document.querySelector('#site-user-trigger').focus()")
    key(p,"ArrowDown",40)
    assert p.js("document.activeElement.id==='cloud-toggle'")
    key(p,"Enter",13)
    p.wait("document.documentElement.dataset.clouds==='off'",2)
    key(p,"Enter",13)
    key(p,"ArrowDown",40)
    assert p.js("document.activeElement.id")==("site-connect-button" if case=="success" else "cloud-toggle")
    if case=="success":
        snap("menu")
        key(p,"ArrowUp",38)
        assert p.js("document.activeElement.id==='cloud-toggle'")
    key(p,"Escape",27)
    assert p.js("document.activeElement.id==='site-user-trigger'")
    p.js("document.querySelector('#theme-toggle').focus()")
    for expected in ["night" if theme=="day" else "day",theme]:
        key(p,"Enter",13)
        p.wait("document.documentElement.dataset.theme==='"+expected+"'",2)
    p.js("document.activeElement.blur()")
    snap("hero")
    p.js("scrollTo(0,document.querySelector('.hero').offsetHeight-40)")
    snap("below")
    p.js("document.querySelector('#works').scrollIntoView()")
    snap("activity")
    assert p.js("document.querySelector('#works').getBoundingClientRect().top >= document.querySelector('.site-header').offsetHeight-1")
    if case=="both":
        assert p.js("!document.querySelector('#activity-notice').hidden && document.querySelectorAll('.activity section[hidden]').length===2")
        assert p.js("document.querySelector('#activity-notice').textContent.includes('限制')")
        p.js("mode='success';document.querySelector('#activity-notice button').click()")
    if case=="single":
        assert p.js("document.querySelectorAll('#recent-works a').length===3 && !!document.querySelector('#recent-stars button')")
        p.js("mode='success';document.querySelector('#recent-stars button').click()")
    if case=="stale":
        assert p.js("document.querySelectorAll('.source-time').length===2 && document.querySelector('.source-time').textContent.includes('未能更新')")
    else:
        p.wait("document.querySelectorAll('.activity-row').length===6",5)
    assert not p.js("errors"),p.js("errors")
    print("通过",width,theme,case,flush=True)


if __name__ == "__main__":
    with browser(None,hide_scrollbars=True) as address, fixture("normal") as (_,origin):
        p=Page(address)
        try:
            p.call("Page.addScriptToEvaluateOnNewDocument",{"source":MOCK})
            p.call("Page.bringToFront")
            for case in [(1360,850,"night","success"),(390,844,"day","single"),
                         (1360,850,"day","both"),(390,844,"night","stale"),
                         (320,568,"night","success")]:
                run(p,origin,*case)
        finally:
            p.close()
