# 首页主视觉 · 第一阶段基准

2026-12-11 · 苏醒 V 修正版已集成到[正式入口](../../index.html)。本基准记录仓库的正式版本。线上发布另行进行。

| 固定场景 | 实际浏览器记录 |
|---|---|
| 浅色，薄明花束，1440 × 900 | [完整首屏 PNG](home_phase_01/Formal-Day-Bouquet.png)。看嘴角、下颌和花瓣是否都保住原画线条。|
| 暗色，横幅群像，1440 × 900 | [完整首屏 PNG](home_phase_01/Formal-Night-Group.png)。看左右人物、雾缘，以及原画与靛蓝环境之间的过渡。|
| 浅色，薄明花束，390 × 844 | [完整首屏 PNG](home_phase_01/Formal-Day-Bouquet-Mobile.png)。看窄屏取景、标题与按钮的空间。|
| 暗色，竖图 Ember 切至横图 Station | [正式首页原速实录](home_phase_01/Formal-Night-Transition.gif)。在 1280 × 800 的真实 Edge 视口单击，包含切换前停留、完整档 4.6 秒成像和落定。按浏览器合成时间戳以 720 × 450、10 fps 回放，共 6.9 秒。|

## 后续整修应当守住的表现

稳态原画使用高清裁片和独立轮廓，人物浮动时，雾缘、碎光与局部回光仍与人物同处一个空间。等图、请求失败、取消时保持当前完整画面。切换由局部碎光归位带出图像细节。默认每幅落定后展示 24 秒，转场约 4.6 秒。悬停暂停自动切图，点击可以接手等待中的请求。应保留减少动态、后台暂停和低性能后备路径。

新素材继续经图库管理或 `assets/img/` 的正常流程加入，无需逐张编写动画。取景、轮廓和碎光按原图生成，已有图片可以沿用选定的焦点。详见[素材维护](../../src/illustration/README.md)。V4 对照与当前 V5 修正版已有可独立检出的 Git 标签。各版和馆藏工作台见[历史视觉归档](VisualArchives.md)。

## 复核记录

- 正式页与收尾预览在同一 Edge 下分别复测上表三种稳定场景。三组高清原画层的像素摘要、尺寸、位置与透明度一致。[固定取景及像素记录](home_phase_01/Reference.json)中的 SHA-256 针对解码后的原画层 RGBA，供同环境对照。整页环境光随时间变化，整页截图不要求逐像素相等。同环境下可为 `CheckHomeBaseline.py` 加 `--exact` 比较原画摘要，此项需要 Pillow。
- 12 项真实浏览器网络与操作回归均通过，覆盖首图迟到、截短、停滞、多图失败、全部失败后重试、下一张迟到或失败、Escape、切至后台、无 Canvas 后备、自动等图期间主动单击等情况。在独立的花束画质检查中，浅色首图、等待、503 后、切为暗色四种状态相对原图加轮廓的最大 RGB 偏差均为 0。
- 实际等待自动计时并在转场中换主题，第二张正确落定。启用减少动态后观察超过一个稳定展示期，画面未自动切换，手动仍可换图。额外以本地目录提供未登记名的竖幅肖像和横向风景，正式页自行发现、取景并完成切换，未添加专属参数。
- 验证了本地根路径及模拟 GitHub Pages 子路径，正式入口未请求预览目录。所有视觉记录来自本机 Edge，窄屏为模拟视口。此次没有部署线上，也未在手机真机重测帧率。

在仓库根目录运行以下命令可复查正式入口。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ./scripts/self-check.ps1 -Port 8751
python -B scripts/hero_review/CheckGalleryFailures.py
python -B scripts/hero_review/CheckIllustrationPixels.py
python -B scripts/hero_review/CheckHomeLifecycle.py
python -B scripts/hero_review/CheckHomeBaseline.py
```

浏览器脚本自建本地服务与独立配置，使用 Python 3.10+、`websocket-client` 及 Chromium 浏览器。项目下一阶段见[全站审查](SiteAudit.md)。“星光织梦”、画内成像与更高阶的碎光重组留在[独立艺术待办](../../TODO.md)。
