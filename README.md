# qihaichiaki.github.io

一个用于 GitHub Pages 的个人网站模板，标题固定为 **qihai的世界**。

设计维护见[首页主视觉基准](docs/design/HomeBaseline.md)、[历史版本与预览恢复](docs/design/VisualArchives.md)、[全站 UI/UX 审查](docs/design/SiteAudit.md)、[第二阶段改造与浏览器检查](docs/design/PhaseTwo.md)和[模块路线图](TODO.md)。

## 页面结构

- 首页（`index.html`）
  - [流萤转场与插画维护](src/illustration/README.md)
  - 星流沿近况和目录中的留白流动，阅读长文时退到两侧
  - 顶栏切换日夜，头像菜单可开关星云与晨雾，首页也支持快捷键 `C`
  - 首页展示正在进行的任务和任务板近况
  - 近期参与提交的前三个仓库
  - 最近 Star 的三个仓库
  - 最近添加的三篇博客预览
- 博客页（`blog.html`）
  - 文章分类、搜索和返回目录时的位置恢复
  - 文章目录、阅读进度与快捷导航
  - Markdown 文章完整阅读与实时预览编辑
  - 站长登录后可同步正文、配图、分类和描述
- 任务板页（`tasks.html`）
  - 本地 `IndexedDB` 草稿保存
  - 分开管理草稿与待同步修改，支持撤销删除和处理版本冲突
  - 任务板数据文件为 `content/tasks/board.json`
- 后台管理页（`admin.html`）
  - 入口仅在允许的 GitHub 账号在线校验通过后显示于头像菜单
  - 查看、批量上传和移除 `assets/img/` 中的首页展示图片
  - 每次变更由 Worker 创建 GitHub commit，并进行远端版本冲突检查

## GitHub 数据与缓存

首页 GitHub 模块采用「缓存优先」策略：

1. 先读浏览器本地缓存（减少 API 频繁调用）
2. 缓存过期时后台刷新
3. 网络不可用时保留缓存并标注更新时间，无缓存时提供重试入口

最近提交缓存 1 小时，最近收藏缓存 2 小时。两组数据在 [githubActivity.js](src/lib/githubActivity.js) 中独立刷新。

## 本地 Markdown 博客上传方式

1. 在 `content/posts/` 新增 `.md` 文件
2. 在 `content/posts/index.json` 追加文章元数据：

```json
{
  "title": "文章标题",
  "createdAt": "2026-03-30T00:00:00.000Z",
  "updatedAt": "2026-03-30T00:00:00.000Z",
  "file": "your-post.md",
  "summary": "一句摘要",
  "module": "C++"
}
```

3. 提交并推送后：
- 首页自动显示最近三篇预览
- `blog.html` 自动显示完整文章列表，并按模块筛选

## 新增博客脚手架（推荐）

一键创建文章并自动更新索引：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\new-post.ps1 -Title "我的新文章" -Summary "一句摘要" -Module "Git" -Open
```

可选参数：
- `-Slug`：自定义文件名后缀（默认从标题生成）
- `-Module`：文章模块（默认 `杂记`）
- `-Open`：创建后自动打开 md 文件

## 网页博客编辑

部署 Worker 并连接 GitHub 后，允许的账号可在博客目录中新建文章，也可在阅读页编辑当前文章。编辑器支持：

- 标题、分类和描述；文件名由服务端生成，时间只读展示
- Markdown 正文与实时预览
- PNG、JPEG、GIF、WebP 图片插入、预览、移除与仓库文件删除
- IndexedDB 本地草稿箱、自动保存、恢复和删除
- 正文、图片与 `content/posts/index.json` 单次 commit 同步
- SHA 冲突检测，避免覆盖远端的新版本

编辑时按 `Ctrl + S` 或 `Command + S` 将草稿保存到当前浏览器。点击“同步到 GitHub”成功发布后，对应草稿会自动删除。

新文章首次同步时由 Worker 生成 Markdown 文件名与 `createdAt` / `updatedAt`；再次编辑只更新 `updatedAt`，并保持原文件名及 `createdAt` 不变。旧索引中的 `date` 字段仍可兼容读取。

编辑器插入的图片自动保存到 `content/posts/assets/`，无需手动设置文件名。移除已同步的编辑器图片后，对应资源会在下次同步时从仓库删除；外部图片只移除正文引用。

GitHub App 需要具备仓库 `Contents: Read and write` 权限。Worker 的博客接口为 `GET /api/posts` 与 `PUT /api/posts`。

## 本地自检

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\self-check.ps1
```

可视化预览：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\self-check.ps1 -Preview -KeepServer
```

## 后台展示图片管理

后台入口位于右上角 GitHub 头像的下拉菜单中。未登录、登录账号不匹配，或 Worker 无法在线确认登录态时，入口不会显示；直接访问 `admin.html` 也不会开放管理区。

当前支持 AVIF、GIF、JPEG、PNG 与 WebP，可一次选择多张图片，暂不设置图片大小和数量上限。上传会保留原文件名；为避免误覆盖，仓库中已有同名文件时会要求重新选择文件名。首页至少保留一张展示图片。

展示图片接口为 `GET /api/site-images` 与 `PUT /api/site-images`，两者都会在 Worker 端校验 `GITHUB_ALLOWED_LOGIN` 对应的签名 session。

## 任务板同步配置

- 站点侧配置文件：`content/site-config.json`
- 任务板数据文件：`content/tasks/board.json`
- 首页展示图片目录：`assets/img/`
- Worker 项目目录：`worker/`

首版默认是“本地模式”：

- 如果 `content/site-config.json` 中 `apiBaseUrl` 为空，`tasks.html` 只做本地草稿保存
- 部署好 Cloudflare Worker 后，将 `apiBaseUrl` 改为对应的 `workers.dev` 地址即可启用登录与仓库同步

Worker 本地开发与部署说明见：`worker/README.md`

### 任务板本地联调

可以分两种方式测试：

1. 前端本地预览，直连线上 Worker

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\self-check.ps1 -Preview -KeepServer
```

然后打开本地预览地址中的 `tasks.html` 即可。

2. 前后端都在本地联调

先启动 Worker：

```powershell
cd .\worker
copy .dev.vars.example .dev.vars
npm run dev
```

再启动站点本地预览，并在地址上追加本地 API 参数：

```text
http://127.0.0.1:4173/tasks.html?apiBaseUrl=http://127.0.0.1:8787
```

这样无需改动仓库中的正式 `apiBaseUrl`，只对当前本地浏览器会话生效。

## 发布到 GitHub Pages

本地可用 `python scripts/BuildPages.py` 生成 `.artifacts/pages/`。工作流只上传这一目录，四个正式页面均能在没有本地预览、开发工具或私有服务端配置的情况下加载。

1. 推送到 `main`
2. 在仓库 Settings -> Pages 中选择 `GitHub Actions`
3. Actions 通过后访问：`https://qihaichiaki.github.io/`
