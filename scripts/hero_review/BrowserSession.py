"""首页回归与设计预览共用的临时 Chromium 会话。依赖 websocket-client。"""
import contextlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
from urllib.request import Request, urlopen

import websocket


def get_json(url, method="GET"):
    with urlopen(Request(url,method=method),timeout=8) as response:
        return json.load(response)

class Page:
    def __init__(self, browser_url):
        self.browser_url=browser_url
        self.target=get_json(browser_url+"/json/new?about:blank","PUT")
        self.socket=websocket.create_connection(self.target["webSocketDebuggerUrl"],suppress_origin=True,timeout=40)
        self.seq=0
        self.call("Page.enable")
        self.call("Emulation.setDeviceMetricsOverride",dict(width=390,height=844,deviceScaleFactor=2,mobile=True))
    def call(self, method, params=None):
        self.seq+=1
        self.socket.send(json.dumps(dict(id=self.seq,method=method,params=params or {})))
        while True:
            message=json.loads(self.socket.recv())
            if message.get("id")==self.seq:
                if "error" in message: raise RuntimeError(message["error"])
                return message["result"]
    def js(self,exp):
        reply=self.call("Runtime.evaluate",dict(expression=exp,awaitPromise=True,returnByValue=True))
        if "exceptionDetails" in reply:raise RuntimeError(reply["exceptionDetails"])
        return reply["result"].get("value")
    def wait(self,exp,timeout):
        end=time.monotonic()+timeout
        while time.monotonic()<end:
            if self.js("Boolean("+exp+")"):return
            time.sleep(.04)
        raise TimeoutError(exp)
    def close(self):
        self.socket.close()
        with urlopen(self.browser_url+"/json/close/"+self.target["id"],timeout=8):pass

def browser_binary(explicit):
    for candidate in [explicit,shutil.which("chrome"),shutil.which("chromium"),shutil.which("msedge"),
        Path(os.environ.get("ProgramFiles(x86)","."))/"Microsoft/Edge/Application/msedge.exe",
        Path(os.environ.get("ProgramFiles","."))/"Google/Chrome/Application/chrome.exe",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]:
        if candidate and Path(candidate).is_file():return str(candidate)
    raise RuntimeError("请用 --browser 指定 Chrome 或 Edge 可执行文件")

@contextlib.contextmanager
def browser(executable, *, hide_scrollbars=False):
    with tempfile.TemporaryDirectory(prefix="qihai-hero-browser-", ignore_cleanup_errors=True) as profile:
        proc = subprocess.Popen([browser_binary(executable), "--headless=new", "--remote-debugging-port=0",
                                 "--user-data-dir=" + profile, "--disable-extensions", "--no-first-run",
                                 "--no-default-browser-check", *(["--hide-scrollbars"] if hide_scrollbars else []), "about:blank"],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        try:
            port_file = Path(profile) / "DevToolsActivePort"
            for _ in range(200):
                try:
                    port = port_file.read_text().splitlines()[0]
                except (FileNotFoundError, PermissionError, IndexError):
                    port = ""
                if port.isdigit():
                    break
                if proc.poll() is not None:
                    raise RuntimeError("浏览器未启动")
                time.sleep(.08)
            else:
                raise TimeoutError("浏览器调试端口未就绪")
            address = "http://127.0.0.1:" + port
            yield address
        finally:
            if proc.poll() is None:
                try:
                    ws = websocket.create_connection(get_json(address + "/json/version")["webSocketDebuggerUrl"],
                                                     suppress_origin=True, timeout=3)
                    ws.send(json.dumps({"id": 1, "method": "Browser.close"}))
                    ws.close()
                    proc.wait(timeout=4)
                except (OSError, subprocess.TimeoutExpired, UnboundLocalError):
                    proc.terminate()
                    proc.wait(timeout=6)
