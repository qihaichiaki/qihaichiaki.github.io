"""生成与 GitHub Pages 工作流相同的静态站点，或用 --check 复查已有产物。"""
import argparse
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import shutil
import tempfile
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / ".artifacts" / "pages"
ENTRIES = ("index.html", "blog.html", "tasks.html", "admin.html")
# 文章、文章附件和原画的文件名可由站点维护者添加，不在这里逐个登记。
PUBLIC_TREES = ("assets", "content", "src")
MODULE = re.compile(r"""(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["']([^"'\n]+)["']""")
CSS_URL = re.compile(r"""(?:url\(\s*["']?|@import\s+["'])([^\s'")]+)""")
# 也检查按需加载的纹理、fetch 等直接写入代码的本地预览路径。
PREVIEW_PATH = re.compile(r"""["'`](?:\.{1,2}/|/)*previews(?:/|["'`])""")


def public_files():
    files = {Path(name) for name in ENTRIES}
    for name in PUBLIC_TREES:
        for source in (ROOT / name).rglob("*"):
            relative = source.relative_to(ROOT)
            if any(part.startswith(".") for part in relative.parts):
                continue
            if source.resolve() != source or source.is_symlink():
                raise ValueError(f"公开资源不可通过链接指向其他目录：{relative}")
            if source.is_file() and (name != "src" or source.suffix in (".js", ".css", ".mjs")):
                files.add(relative)
    return files


class PageReferences(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = []

    def handle_starttag(self, tag, attrs):
        self.urls.extend(value for key, value in attrs if key in ("src", "href") and value)


def check(site, expected):
    actual = {p.relative_to(site) for p in site.rglob("*") if p.is_file()}
    if actual != expected:
        raise ValueError(f"发布文件不符，多出 {actual - expected}，缺少 {expected - actual}")

    def require_local(base, url):
        ref = urlsplit(url)
        if ref.scheme or ref.netloc or not ref.path:
            return
        path = unquote(ref.path)
        target = (base / path).resolve()
        if path.startswith("/") or not target.is_relative_to(site) or not target.is_file():
            raise ValueError(f"发布目录中无法解析 {base.relative_to(site)}/{url}")

    def read_runtime(file):
        text = file.read_text(encoding="utf-8")
        if PREVIEW_PATH.search(text):
            raise ValueError(f"正式入口含本地预览路径：{file.relative_to(site)}")
        return text

    for name in ENTRIES:
        parser = PageReferences()
        parser.feed(read_runtime(site / name))
        for url in parser.urls:
            require_local(site, url)
    for file in (site / "src").rglob("*"):
        if not file.is_file():
            continue
        pattern = CSS_URL if file.suffix == ".css" else MODULE
        for url in pattern.findall(read_runtime(file)):
            require_local(file.parent, url)

    for name in ("content/site-config.json", "content/tasks/board.json", "content/posts/index.json"):
        require_local(site, name)
    posts = site / "content" / "posts"
    for post in json.loads((posts / "index.json").read_text(encoding="utf-8")):
        require_local(posts, post["file"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="只验证已有的 .artifacts/pages/")
    args = parser.parse_args()
    if OUTPUT.resolve() != OUTPUT or OUTPUT.is_symlink():
        raise ValueError(f"发布目录不能经过符号链接或目录联接：{OUTPUT}")
    files = public_files()
    if args.check:
        check(OUTPUT, files)
    else:
        OUTPUT.parent.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=OUTPUT.parent, prefix="pages-build-") as temporary:
            stage = Path(temporary) / "site"
            for relative in files:
                target = stage / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(ROOT / relative, target)
            check(stage, files)
            # 仅替换固定的生成目录，构建或校验失败时保留上一份可运行的产物。
            if OUTPUT.exists():
                shutil.rmtree(OUTPUT)
            stage.rename(OUTPUT)
    print(f"Pages 已验证，共 {len(files)} 个公开文件，目录 {OUTPUT}")


if __name__ == "__main__":
    main()
