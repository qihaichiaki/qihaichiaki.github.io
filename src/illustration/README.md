# 首页动态插画

[正式首页](../../index.html)通过 [Experience.js](Experience.js) 装配插画、星空与共享轮播。站点直接使用此目录的代码和原画。初代工作台、V4 对照、V5 馆藏及诊断工具的恢复方式见[历史视觉归档](../../docs/design/VisualArchives.md)。

## 添加一幅画

使用后台的「展示图片」上传，或将原图加入 `assets/img/` 并按现有流程发布。正常情况下无需改动代码。正式站通过仓库目录发现文件，本地预览优先读取静态服务器的目录列表。当目录服务不可用时，[轮播控制器](../lib/heroCharacterGallery.js)保留随站发布的图片清单作为后备。

[Framing.js](Framing.js) 自动取景；[Field.js](Field.js) 生成轮廓和局部显现数据；[Formation.js](Formation.js) 和 [LivingLight.js](LivingLight.js) 从同一幅画生成笔束与光影。已有插画保留原先的构图。特殊素材若需要人工指定视线中心，可在 [Subjects.js](Subjects.js) 的 `focusOverrides` 中填写一对归一化坐标。

## 流萤与星流

[流萤](fireflies/Weave.js)与星云共用[风场](../sky/Flow.js)和[星色](../sky/Starlight.js)。消散时，原画的显隐和粒子的离开共用一张时间图。凝聚时，按落点累积局部覆盖率，再逐步显出新画的细节。画廊在空闲时预备相邻两张图，切图过程中沿用同一对裁片。WebGL 2 不可用或中途失去上下文时，苏醒 V 接管转场。

[星流](../sky/drift/Scene.js)在近况进入视口时启动，回到首屏后释放画布。任务板与目录按文字范围减光，正文和编辑器按整个版面避让。星云开关同时控制各页的环境粒子。系统开启减少动态效果时，背景保持静止，首页可以手动切换原画。

## 回归

从完整首屏检查悬浮、手动切换、主题、窄屏、减少动态和加载异常。稳态原画仅叠加轮廓，不再从低分辨率光影图回填暗色。转场约 4.6 秒，结束后重新计 24 秒。鼠标悬停会暂停自动轮播，人工点击可以接手仍在等图的请求。

本地运行时可用 `?theme=day&start=1784769503774.jpeg` 复看花束，也可改为 `theme=night`。正常站点导航无需参数。

运行 `python -B scripts/BuildPages.py` 和 `python -B scripts/site_review/Atmosphere.py --built` 可在独立的发布目录检查消散、凝聚、原画、星流与降级。截图在 `.artifacts/atmosphere/`。

本地全站对照页为 `/previews/fusion/`，按 `1` 载入整合前的版本，按 `2` 载入当前版本。旧版来自 `.artifacts/archives/Drift-20261212.zip` 解压到同目录的 `check-Drift-20261212/`。整合版快照名为 `Fusion-20261212.zip`。恢复时可先解压到独立目录，核对对应的 `.sha256`，再按需取回源文件。预览页和快照都不随站点发布。
