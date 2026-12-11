"""实屏稳态原画回归。运行环境与 CheckGalleryFailures.py 相同。"""
import argparse

from CheckGalleryFailures import FIRST, GALLERY, READY, browser, click, fixture
from BrowserSession import Page


# 从源文件按相同取景重建参照。与页面不共享画片缓存，也不复制它已经合成的 RGB。
CHECK = """(async () => {
  const gallery = document.querySelector('[data-character-gallery]');
  const stage = gallery.querySelector('.hero-character-stage');
  const actual = gallery.querySelector('.crisp-original');
  const src = gallery.querySelector('.is-active').dataset.characterSrc;
  const {ArtworkCache} = await import('/src/illustration/ArtworkCache.js');
  const {frameAsset} = await import('/src/illustration/Framing.js');
  const {getField} = await import('/src/illustration/Field.js');
  const store = new ArtworkCache();
  try {
    await store.load(src);
    const asset = frameAsset(store.get(src), stage.clientWidth / stage.clientHeight);
    const f = getField(asset);
    const canvas = (w,h) => Object.assign(document.createElement('canvas'), {width:w,height:h});
    const mask = canvas(f.width,f.height), mc = mask.getContext('2d');
    const alpha = mc.createImageData(f.width,f.height);
    f.edge.forEach((v,i) => {alpha.data[i*4+3] = Math.round(v*255)});
    mc.putImageData(alpha,0,0);
    const {width:w,height:h} = actual, ref = canvas(w,h), c = ref.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(asset.image,0,0,w,h);
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(mask,0,0,w,h);
    // 在不透明的白底合成后比较，透明边缘不会因逆预乘时的舍入被夸大。
    function sample(layer) {
      const target = canvas(w,h).getContext('2d',{willReadFrequently:true});
      target.fillStyle = 'white'; target.fillRect(0,0,w,h); target.drawImage(layer,0,0);
      return target.getImageData(0,0,w,h).data;
    }
    const a = sample(actual), b = sample(ref);
    let changed = 0, max = 0;
    for(let i=0;i<a.length;i+=4) {
      const d = Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
      if(d>2) changed++;
      max = Math.max(max,d);
    }
    return {width:w,height:h,changed,max,visible:!actual.hidden && gallery.dataset.material==='stable'};
  } finally { store.clear(); }
})()"""


def verify(page, label):
    result = page.js(CHECK)
    assert result["visible"] and result["changed"] == 0, (label, result)
    print(label, result, flush=True)


def run(address):
    with fixture("failed-next") as (fault, origin):
        page = Page(address)
        try:
            page.call("Emulation.setDeviceMetricsOverride", dict(width=1440,height=900,deviceScaleFactor=1.5,mobile=False))
            page.call("Page.bringToFront")
            page.call("Page.navigate", {"url": origin + "/?theme=day&start=" + FIRST})
            page.wait(READY, 35)
            verify(page, "浅色首图")
            click(page, move=True)
            assert fault.requested.wait(8)
            page.wait(GALLERY + ".hasAttribute('aria-busy')", 5)
            verify(page, "单击等待")
            fault.release.set()
            page.wait(READY, 10)
            verify(page, "目标图 503 后")
            page.js("document.querySelector('#theme-toggle').click()")
            page.wait("document.documentElement.dataset.theme==='night' && " + GALLERY +
                      ".querySelector('.crisp-original').style.opacity==='0.935'", 8)
            verify(page, "原地切换暗色")
        finally:
            fault.release.set()
            page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", help="Chromium、Chrome 或 Edge 可执行文件")
    with browser(parser.parse_args().browser) as address:
        run(address)
