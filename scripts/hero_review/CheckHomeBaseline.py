"""复查已冻结的正式首页取景，可在相同渲染环境中追加原画 RGBA 摘要检查。"""
import argparse
import base64
import hashlib
from io import BytesIO
import json

from CheckGalleryFailures import GALLERY, READY, ROOT, Page, browser, fixture


def run(address, origin, exact):
    reference = json.loads((ROOT / "docs/design/home_phase_01/Reference.json").read_text(encoding="utf-8"))
    if exact:
        from PIL import Image
    for title, expected in reference["samples"].items():
        page = Page(address)
        try:
            w, h = expected["viewport"]
            page.call("Emulation.setDeviceMetricsOverride", dict(width=w,height=h,
                      deviceScaleFactor=reference["deviceScaleFactor"],mobile=w<600))
            page.call("Page.bringToFront")
            page.call("Page.navigate", {"url": origin + "/?theme=" + expected["theme"] + "&start=" + expected["art"]})
            page.wait(READY + " && " + GALLERY + ".querySelector('.is-active').dataset.characterName===" +
                      json.dumps(expected["art"]), 40)
            measured = page.js("""(()=>{
                const {width,height,style} = document.querySelector('.crisp-original');
                return {size:[width,height],theme:document.documentElement.dataset.theme,
                        placement:[style.left,style.top,style.width,style.height,style.opacity]};
            })()""")
            assert measured == {key:expected[key] for key in measured}, (title, measured)
            if exact:
                encoded = page.js("document.querySelector('.crisp-original').toDataURL()").split(",",1)[1]
                with Image.open(BytesIO(base64.b64decode(encoded))) as image:
                    digest = hashlib.sha256(image.convert("RGBA").tobytes()).hexdigest()
                assert digest == expected["sha"], (title, digest, reference["browser"])
            print("通过", title, flush=True)
        finally:
            page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser")
    parser.add_argument("--exact", action="store_true", help="额外比对原画摘要，需 Pillow 及相同渲染环境")
    args = parser.parse_args()
    with browser(args.browser) as address, fixture("normal") as (_, origin):
        run(address, origin, args.exact)
