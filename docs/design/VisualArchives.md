# 首页视觉归档与本地预览

第一阶段采用苏醒 V 修正版。[正式首页](../../index.html)从 [src/illustration](../../src/illustration/README.md)加载插画，不需要实验目录。两个历史标签分别指向独立的归档提交，可以直接检出。它们不在 `main` 的提交链里，也没有部署工作流。

| 标签 | 归档提交 | 打开根页面时看到的版本 |
|---|---|---|
| `hero/awakening-v4` | `9fae8c39ee81` | V4 的轮廓与碎光成像。包含 V2、V3 的实际依赖、V4 对照入口，以及原有 GIF、关键帧与首屏。|
| `hero/awakening-v5-finish` | `e58cee4be9c3` | 已通过验收的 V5 修正版。包含两档渲染、稳定态浮动、异常修复、全部十幅原图、早期历史预览、六幅馆藏样本和可选性能对照工具。|

整理前，Git 历史没有收录这两版代码。V4 标签冻结的是整理时仍可运行的 V4 渲染器及其共享首页外壳，不能据此还原早期开发的每一步。为便于离线对照，两个标签都固定了原字体、字重、许可和来源。正式站的字体加载策略没有改动。GitHub 活动和已登录操作仍取决于外部服务，不随视觉标签冻结。

## 在新目录复看

在有相应标签的仓库中运行下列命令。使用单独的工作树可以保住当前目录里尚未纳入 Git 的实验。

```powershell
git worktree add --detach ../qihai-hero-v4 hero/awakening-v4
git worktree add --detach ../qihai-hero-v5 hero/awakening-v5-finish
python -m http.server 8754 --bind 127.0.0.1 --directory ../qihai-hero-v4
```

在浏览器打开 [V4 根页面](http://127.0.0.1:8754/)。另开终端运行 `python -m http.server 8755 --bind 127.0.0.1 --directory ../qihai-hero-v5`，即可查看 [V5 根页面](http://127.0.0.1:8755/) 或 [V5 暗色馆藏](http://127.0.0.1:8755/previews/awakening_v5_finish/?theme=night&collection=study&start=Heron.webp)。各版本的参照图在检出目录的 `reference/`。

本次还生成了独立备份 `.artifacts/archives/HeroPhase01.bundle`。它包含两个标签及全部归档对象，不随 `main` 或站点分发。在目标机器上，从备份所在目录运行以下命令即可还原。

```powershell
git clone --branch hero/awakening-v5-finish ./HeroPhase01.bundle ./qihai-hero-v5
git -C ./qihai-hero-v5 worktree add --detach ../qihai-hero-v4 hero/awakening-v4
```

## 哪些文件进入正式站

| 位置 | 用途 | 进入 Pages |
|---|---|---|
| 四个根 HTML、`src/` 的运行脚本和样式、`assets/`、`content/` | 网站、插画、文章和公开配置 | 是 |
| `worker/` | 独立的后端服务 | 否 |
| `scripts/`、`docs/design/` | 本地工具、自动回归、已选定的长期视觉基准 | 否 |
| `previews/` | 工作台与尚未验收的设计实验，本地忽略 | 否 |
| `.artifacts/` | 录制原料、临时验收包、归档备份及本地 Pages 产物，Git 忽略 | 仅上传在其中单独构建的 `pages/` 的内容 |

本地运行 `python scripts/BuildPages.py` 即可生成与工作流一致的站点。用 `python scripts/BuildPages.py --check` 复查产物，再以 `python -m http.server 8760 --bind 127.0.0.1 --directory .artifacts/pages` 从纯发布目录验收。首页回归和测试素材位于 `scripts/hero_review/`，不依赖旧工作台。

## 下一轮设计

全站 UI 整修及后续“星光织梦”继续在本地独立入口试验。准备保留一项实验时可以建立单独的设计分支或标签，记录源码、依赖和少量代表性实屏。通过模块验收后，将必要实现移入正式代码，更新长期基准，再从纯发布目录重跑对应流程。实验目录本身不需要并入 `main`。
