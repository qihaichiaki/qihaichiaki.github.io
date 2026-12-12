"""首页插画管理的真实浏览器回归。所有图片接口均由临时本地服务提供，不修改任何图片或远端数据。"""
import os
import base64
import json
from pathlib import Path
import sys
import time
from urllib.parse import urlparse

os.environ['NO_PROXY'] = 'localhost,127.0.0.1'
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts/hero_review'))
from CheckGalleryFailures import Handler, Page, ROOT, browser, fixture

output = ROOT / '.artifacts/phase2/admin'
output.mkdir(parents=True, exist_ok=True)


class Gallery(Handler):
    def reply(self, data, status=200):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlparse(self.path).path
        state = self.server.fault
        if path == '/content/site-config.json':
            return self.reply(dict(apiBaseUrl='http://127.0.0.1:' + str(self.server.server_port),
                                   allowedLogin='owner'))
        if path == '/api/session':
            return self.reply(dict(login=state.login, authenticated=bool(state.login),
                                   canEdit=bool(state.login), avatarUrl='/assets/SiteIcon.jpg'))
        if path == '/test-preview.jpg':
            if state.preview_failed:
                return self.send_error(503)
            self.path = '/assets/SiteIcon.jpg'
        if path == '/api/site-images':
            state.reads += 1
            if state.failed:
                return self.reply(dict(message='暂时无法读取'), 503)
            return self.reply(dict(images=state.images, headSha=state.head))
        return super().do_GET()

    def do_PUT(self):
        assert self.path == '/api/site-images'
        payload = json.loads(self.rfile.read(int(self.headers['content-length'])))
        state = self.server.fault
        state.writes.append(payload)
        if not state.login:
            return self.reply(dict(message='expired'), 401)
        if payload['baseHeadSha'] != state.head:
            return self.reply(dict(message='conflict'), 409)
        if state.failed:
            return self.reply(dict(message='暂时无法读取'), 503)
        for item in payload['upserts']:
            state.images.append(dict(name=item['name'], size=len(base64.b64decode(item['content'])),
                                     url='/assets/SiteIcon.jpg'))
        state.images = [img for img in state.images if img['name'] not in payload['deletes']]
        state.head += '1'
        return self.reply(dict(images=state.images, headSha=state.head))


def open_page(width, theme, login='owner', ready=None):
    state.login = login
    p.call('Emulation.setDeviceMetricsOverride', dict(width=width, height=844 if width<600 else 850,
           deviceScaleFactor=1, mobile=width<600))
    p.call('Emulation.setEmulatedMedia', dict(features=[dict(name='prefers-reduced-motion',
        value='reduce' if width == 320 else 'no-preference')]))
    p.call('Page.navigate', dict(url=f'{origin}/admin.html?theme={theme}'))
    p.wait("document.readyState === 'complete' && document.querySelector('#admin-image-manager')", 15)
    p.js('document.fonts.ready.then(()=>true)')
    if ready:
        p.wait(ready,8)
    elif login=='owner':
        p.wait("document.querySelector('#admin-image-list img')?.naturalWidth > 0",8)
    else:
        p.wait("!document.querySelector('#admin-connect').hidden || document.querySelector('#admin-access-status').textContent.includes('没有图片管理权限')",8)
    assert p.js("document.documentElement.dataset.theme")==theme
    assert p.js("document.documentElement.scrollWidth <= innerWidth")


def shot(label):
    time.sleep(.85)
    data = p.call('Page.captureScreenshot', dict(format='png'))['data']
    (output / f'{label}.png').write_bytes(base64.b64decode(data))
    print(label, p.js("document.querySelector('#admin-image-list img')?.getBoundingClientRect().top"))


def click(selector):
    p.js(f"document.querySelector('{selector}').click()")


def keyboard(key, code):
    for event in ('keyDown', 'keyUp'):
        p.call('Input.dispatchKeyEvent', dict(type=event, code=key, key=key, windowsVirtualKeyCode=code,
               text='\r' if event == 'keyDown' and key == 'Enter' else ''))


def tap_image():
    p.call('Emulation.setTouchEmulationEnabled', dict(enabled=True, maxTouchPoints=1))
    x, y = p.js("""(() => {
        const box = document.querySelector('.admin-thumbnail').getBoundingClientRect();
        return [box.left + box.width / 2, box.top + box.height / 2]
    })()""")
    p.call('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[dict(x=x,y=y)]))
    p.call('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
    p.wait("document.querySelector('dialog').open", 4)


def choose(*files):
    root = p.call("DOM.getDocument")["root"]["nodeId"]
    field = p.call("DOM.querySelector", dict(nodeId=root, selector="#admin-image-input"))["nodeId"]
    p.call("DOM.setFileInputFiles", dict(nodeId=field, files=[str(ROOT / f) for f in files]))


with browser(None,hide_scrollbars=True) as addr, fixture('normal',Gallery) as (state,origin):
    state.images = [dict(name=f.name,size=f.stat().st_size,url='/assets/img/'+f.name)
                    for f in sorted((ROOT / 'assets/img').glob('*.*'))]
    state.head, state.reads, state.writes, state.failed = 'A', 0, [], False
    p = Page(addr)

    p.call('Page.bringToFront')

    for width, theme in ((390, 'day'), (390, 'night'), (1280, 'day'), (1280, 'night'), (320, 'night')):
        open_page(width, theme)
        shot(f'after-{width}-{theme}')
        if width < 600:
            assert p.js("document.querySelector('.admin-image-item').offsetWidth < innerWidth/2")
            assert p.js("document.querySelector('.admin-thumbnail').getBoundingClientRect().top < 300")
    reads = state.reads
    open_page(390, 'night', '')
    assert p.js("document.querySelector('#admin-connect').href === document.querySelector('#site-connect-button').href")
    assert p.js("document.querySelector('#admin-verify').offsetWidth === 0")
    shot('after-guest')
    open_page(1280, 'day', '')
    shot('after-guest-desktop')
    open_page(1280, 'day', 'reader')
    assert p.js("document.querySelector('#admin-upload-button').offsetWidth === 0")
    assert state.reads == reads

    state.failed = True
    open_page(390, 'night', ready="document.querySelector('#admin-retry').offsetWidth > 0")
    assert p.js("document.querySelector('#admin-upload-button').disabled")
    state.failed = False
    click('#admin-retry')
    p.wait("!document.querySelector('#admin-upload-button').disabled", 5)

    choose('DESIGN.md')
    p.wait("document.querySelector('#admin-message').textContent.includes('格式')", 5)
    choose('assets/img/' + state.images[0]['name'])
    p.wait("document.querySelector('#admin-message').textContent.includes('同名')", 5)
    assert not state.writes
    state.failed = True
    choose('assets/SiteIcon.jpg')
    p.wait("document.querySelector('#admin-retry').textContent==='重新上传'", 8)
    state.failed = False
    click('#admin-retry')
    p.wait("document.querySelector('#admin-message').textContent.includes('已上传')", 8)
    assert len(state.writes) == 2 and state.images[-1]['name'] == 'SiteIcon.jpg'

    p.js("document.querySelector('.admin-image-item').focus()")
    keyboard('Enter', 13)
    p.wait("document.querySelector('dialog').open", 3)
    shot('after-modal')
    keyboard('Escape', 27)
    p.wait("document.activeElement === document.querySelector('.admin-image-item')", 3)
    tap_image()
    p.js("window.confirm = prompt => {window.promptText=prompt;return false}")
    click('#admin-remove')
    name = state.images[0]['name']
    assert len(state.writes) == 2 and name in p.js('window.promptText')

    state.head = 'changed'
    p.js('window.confirm = () => true')
    click('#admin-remove')
    p.wait("!document.querySelector('#admin-detail-refresh').hidden", 5)
    assert p.js("document.querySelector('#admin-upload-button').disabled")
    assert state.images[0]['name'] == name
    assert state.writes[-1]['baseHeadSha'] != state.head
    shot('conflict')
    click('#admin-detail-refresh')
    p.wait("!document.querySelector('#admin-upload-button').disabled", 5)
    assert len(state.writes) == 3
    assert p.js("document.activeElement === document.querySelector('.admin-image-item')")
    click('.admin-image-item')
    click('#admin-remove')
    p.wait("document.querySelector('#admin-message').textContent.includes('已移除')",5)
    assert len(state.writes) == 4 and state.writes[-1]['baseHeadSha'] == 'changed'
    assert state.writes[-1]['deletes'] == [name] and all(i['name'] != name for i in state.images)

    state.images = state.images[-1:]
    state.images[0]['name'] = 'landscape-' + 'x' * 92 + '-134422.jpg'
    open_page(320, 'day')
    click('.admin-image-item')
    assert p.js("document.querySelector('#admin-remove').hidden")
    assert p.js("document.querySelector('#admin-detail').scrollWidth<=document.querySelector('#admin-detail').clientWidth")
    assert p.js("document.querySelector('#admin-image-name').textContent") == state.images[0]['name']
    shot('long-name')

    state.images[0]['url'] = '/test-preview.jpg'
    state.preview_failed = True
    open_page(390, 'day', ready="document.querySelector('.admin-image-item')")
    click('.admin-image-item')
    p.wait("!document.querySelector('#admin-image-failure').hidden", 5)
    state.preview_failed = False
    click('#admin-preview-retry')
    p.wait("document.querySelector('#admin-full-image').naturalWidth > 0", 5)
    click('#admin-close')
    state.login = ''
    choose('assets/SiteIcon.jpg')
    p.wait("!document.querySelector('#admin-verify').hidden", 5)
    assert p.js("document.querySelector('#admin-image-manager').hidden && !document.querySelector('.admin-image-item')")
    assert len(state.writes) == 5 and len(state.images) == 1
    p.close()
    print('Guest, owner, upload retry, keyboard, cancel, conflict, removal, last image, preview retry and expiry passed.')
