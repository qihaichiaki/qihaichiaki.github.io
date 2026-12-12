# 第二阶段 · 全站整修

2026-12-12 本地验收记录。起点见[全站实屏审查](SiteAudit.md)，插画取景沿用[第一阶段基准](HomeBaseline.md)。四个正式入口直接加载 `src/`，无需历史预览目录。

## 建议体验顺序

1. 打开 [夜景](../../index.html?theme=night&start=1783535286062.png) 和 [日景](../../index.html?theme=day&start=1784769503774.jpeg)。沿星带移动鼠标，点击空白处，切换插画，再滚到近况。原有星点保留空间纵深，星云和星尘共同响应移动、点按与切图。首屏离开视口后暂停绘制。后续的星流整合让近况、任务板、目录和管理页的星点随指针、点按和滚动响应。阅读和写作时，星流移到正文两侧。
2. 从顶栏切换主题，用头像菜单或首页的 `C` 开关星云。主题与星云偏好跨页保留。支持键盘方向键、Escape、系统减少动态效果设置及 WebGL 不可用时的分层背景。
3. 在 [任务板](../../tasks.html) 删除一张卡，给另一张卡留下草稿，再刷新。检查被删除项能否单独撤销、应用或同步。遇到冲突时，核对远端修改，再决定如何处理本地修改。支持 Web Locks 的浏览器只允许一个同源标签页编辑，同时校验本地存储版本。
4. 在 [博客](../../blog.html) 搜索并打开长文，跳转章节，再通过浏览器后退返回。目录应保留筛选、滚动位置与焦点。手机写作时切换预览可保留正文位置。`Ctrl + S` 或 `Command + S` 保存到当前浏览器，点击「同步到 GitHub」才提交。
5. 从头像菜单进入[图片管理](../../admin.html)。访客和未通过在线校验的账号无法管理图片。检查原图预览、长文件名、重名、上传失败重试、取消与版本冲突。

## 实屏对照

Edge 的 390 × 844 模拟视口。数值为相同内容下目标元素顶边距视口顶部的 CSS 像素，用于复查布局变化。

| 场景 | 整修前 | 第二阶段 |
|---|---:|---:|
| 访客任务板中第一条进行中任务的标题 | 618 | 354 |
| 两张配图的《Git 命令代码整理》正文编辑区 | 853 | 268 |
| 图片管理中的第一张缩略图 | 487 | 224 |

流萤整合前，首页粒子层在本机 Edge、1280 × 800、DPR 1、约 160 Hz 环境下测得，连续移动指针时每秒重绘约 159 次，插画切换期间约 151 次。计数取自粒子画布重绘，不能据此推断屏幕实际呈现帧率或移动设备表现。

## 本地复查

从仓库根目录运行。需要 Node.js、Python 3.10 以上、Chromium 系浏览器及 Python 的 `websocket-client`。同一渲染环境下可安装 Pillow 并为 `CheckHomeBaseline.py` 加 `--exact` 比对原画像素。

```powershell
$env:NO_PROXY = 'localhost,127.0.0.1'
./scripts/self-check.ps1
python -B scripts/site_review/Home.py
python -B scripts/site_review/TaskBoard.py
python -B scripts/site_review/Writing.py
python -B scripts/site_review/Admin.py
python -B scripts/hero_review/CheckHomeBaseline.py
python -B scripts/hero_review/CheckHomeLifecycle.py
python -B scripts/hero_review/CheckGalleryFailures.py
python -B scripts/BuildPages.py
python -B scripts/BuildPages.py --check
python -B scripts/site_review/Atmosphere.py --built
```

专项脚本在临时浏览器中访问正式页面，模拟登录、GitHub 读写和网络异常。截图位于本地 `.artifacts/phase2/`，不随 Pages 发布。构建后另在 1440、768 和 390 像素宽度检查过四个页面，没有横向溢出、资源 404 或对预览目录的引用。本轮未验证真实账号的线上写入，也未发布。
