# 首页动态插画

[正式首页](../../index.html)通过 [Experience.js](Experience.js) 装配插画、星空与共享轮播。此目录是第一阶段正式实现，不需要预览代码或预先生成逐图资源。初代工作台、V4 对照、V5 馆藏及诊断工具的恢复方式见[历史视觉归档](../../docs/design/VisualArchives.md)。

## 添加一幅画

使用后台的「展示图片」上传，或将原图加入 `assets/img/` 并按现有流程发布。正常情况下无需改动代码。正式站通过仓库目录发现文件，本地预览优先读取静态服务器的目录列表。当目录服务不可用时，[轮播控制器](../lib/heroCharacterGallery.js)保留随站发布的图片清单作为后备。

[Framing.js](Framing.js) 自动取景；[Field.js](Field.js) 生成轮廓和局部显现数据；[Formation.js](Formation.js) 和 [LivingLight.js](LivingLight.js) 从同一幅画生成笔束与光影。已有插画保留原先的构图。特殊素材若需要人工指定视线中心，可在 [Subjects.js](Subjects.js) 的 `focusOverrides` 中填写一对归一化坐标。

## 回归

从完整首屏检查悬浮、手动切换、主题、窄屏、减少动态和加载异常。稳态原画仅叠加轮廓，不再从低分辨率光影图回填暗色。转场约 4.6 秒，结束后重新计 24 秒。鼠标悬停会暂停自动轮播，人工点击可以接手仍在等图的请求。

本地运行时可用 `?theme=day&start=1784769503774.jpeg` 复看花束，也可改为 `theme=night`。正常站点导航无需参数。
