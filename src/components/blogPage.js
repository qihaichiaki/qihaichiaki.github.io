import { icon } from "../lib/icons.js";

export function blogPage() {
  return `
    <main id="top" class="blog-page-main">
      <div class="blog-reading-zone">
        <div id="blog-catalog-view" class="blog-catalog-view">
          <header class="catalog-head">
            <div>
              <p class="section-tag">BLOG</p>
              <h1 tabindex="-1">文章目录</h1>
            </div>
            <div class="catalog-head-actions">
              <button id="open-drafts-button" class="btn btn-sub blog-owner-action is-hidden" type="button">
                草稿箱 <span id="draft-count" class="draft-count">0</span>
              </button>
              <button id="new-post-button" class="btn btn-main blog-owner-action is-hidden" type="button">${icon("plus")} 新建文章</button>
            </div>
          </header>
          <div class="catalog-tools">
            <p id="blog-catalog-meta" class="catalog-meta" role="status">正在读取…</p>
            <label class="catalog-search">
              ${icon("search")}
              <input id="catalog-search" type="search" aria-label="搜索标题、分类或摘要" placeholder="搜索标题、分类或摘要" />
            </label>
          </div>
          <div id="blog-catalog" class="blog-catalog">
            <p class="loading">正在读取文章目录…</p>
          </div>
        </div>

        <div id="blog-detail-view" class="blog-detail-view is-hidden">
          <div class="blog-detail-toolbar">
            <a id="back-to-catalog" class="blog-back-link" href="./blog.html">${icon("arrowLeft")} 博客目录</a>
            <button id="edit-post-button" class="btn btn-sub blog-owner-action is-hidden" type="button">${icon("edit")} 编辑文章</button>
          </div>

          <div class="blog-reading-layout" id="blog-reading-layout">
            <article class="blog-article-wrap">
              <header id="blog-meta" class="blog-meta"></header>
              <div id="blog-content" class="blog-content"></div>
            </article>

            <div class="blog-rail-column">
              <div id="blog-right-stack" class="blog-right-stack">
                <aside id="blog-right-rail" class="blog-right-rail">
                  <div class="right-rail-head">
                    <div>
                      <p class="rail-title">本篇目录</p>
                      <p id="reading-progress" class="reading-progress">已阅读 0%</p>
                    </div>
                    <button id="toggle-right-rail" class="rail-collapse-btn" type="button" aria-label="收起文章目录" aria-controls="article-toc">${icon("close")}</button>
                  </div>
                  <nav id="article-toc" class="article-toc" aria-label="当前文章目录"></nav>
                </aside>
              </div>
              <button id="toc-bookmark" class="toc-bookmark" type="button" aria-label="展开文章目录" aria-controls="blog-right-stack">
                ${icon("menu")} 目录
              </button>
              <button id="scroll-top-right" class="article-top-button" type="button" aria-label="返回顶部" aria-hidden="true" tabindex="-1">
                ${icon("up")}
              </button>
            </div>
          </div>
        </div>

        <div id="blog-drafts-view" class="blog-drafts-view is-hidden">
          <header class="drafts-head">
            <div>
              <button id="close-drafts-button" class="blog-back-link" type="button">${icon("arrowLeft")} 博客目录</button>
              <p class="section-tag">DRAFTS</p>
              <h1>草稿箱</h1>
            </div>
            <p id="drafts-meta" class="catalog-meta">0 篇草稿</p>
          </header>
          <div id="post-drafts-list" class="post-drafts-list"></div>
        </div>

        <div id="blog-editor-view" class="blog-editor-view is-hidden">
          <header class="blog-editor-head">
            <button id="close-post-editor" class="blog-back-link" type="button">${icon("arrowLeft")} 退出编辑</button>
            <h1 id="post-editor-title" class="sr-only">新建文章</h1>
            <div class="blog-editor-actions">
              <button id="save-local-post" class="save-local" type="button" aria-keyshortcuts="Control+s Meta+s" title="仅保存到本机 (Ctrl / ⌘ + S)">存草稿 <kbd>Ctrl / ⌘ + S</kbd></button>
              <button id="save-post-button" class="btn btn-main" type="button">同步到 GitHub</button>
            </div>
          </header>
          <div class="editor-subhead">
            <button id="toggle-post-info" type="button" aria-expanded="false" aria-controls="post-info">
              分类与描述 ${icon("down")}
            </button>
            <div id="post-editor-status" class="post-editor-status" role="status" aria-live="polite"></div>
          </div>
          <section id="post-recovery" class="post-recovery" hidden>
            <div>
              <span id="recovery-note" role="alert"></span>
              <button id="check-remote" type="button">核对版本</button>
            </div>
            <div id="remote-review" hidden>
              <p id="remote-heading"></p>
              <textarea id="remote-source" readonly aria-label="GitHub 当前版本"></textarea>
              <p>请把需要保留的远端内容合并到下方草稿。确认后仍需手动同步。</p>
              <button id="accept-remote-base" type="button">已核对，以此版本为基础继续编辑</button>
            </div>
          </section>

          <form id="post-editor-form" class="post-editor-form" novalidate>
            <div class="editor-heading">
              <label class="post-field post-field-title">
                <span class="sr-only">标题</span>
                <input id="post-title-input" name="title" type="text" placeholder="文章标题" maxlength="120" autocomplete="off" required />
              </label>
            </div>
            <div id="post-info" class="post-editor-fields" hidden>
              <label class="post-field">
                <span>分类</span>
                <input id="post-module-input" name="module" type="text" maxlength="60" list="post-module-options" autocomplete="off" required />
                <datalist id="post-module-options"></datalist>
              </label>
              <label class="post-field post-field-summary">
                <span>描述</span>
                <input id="post-summary-input" name="summary" type="text" maxlength="300" autocomplete="off" />
              </label>
              <div id="post-editor-version" class="post-editor-version"></div>
              <button id="delete-current-draft" class="post-draft-remove is-hidden" type="button">删除本地草稿</button>
            </div>

            <div class="editor-tools">
              <div class="editor-tabs" role="group" aria-label="切换写作界面">
                <button id="show-source" type="button" aria-pressed="true" aria-controls="post-source">写作</button>
                <button id="show-preview" type="button" aria-pressed="false" aria-controls="post-preview">预览</button>
              </div>
              <span id="post-editor-count">0 字</span>
              <div class="post-image-actions">
                <button id="post-image-summary" type="button" aria-controls="post-image-list" aria-expanded="false" hidden></button>
                <button id="insert-post-image" class="post-image-insert" type="button">${icon("image")} 插入图片</button>
                <input id="post-image-input" type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden />
              </div>
            </div>
            <div id="post-image-list" class="post-image-list" hidden></div>
            <div class="post-editor-workspace">
              <section id="post-source" class="post-editor-pane post-source-pane">
                <header><strong>Markdown</strong></header>
                <label class="sr-only" for="post-content-input">Markdown 正文</label>
                <textarea id="post-content-input" name="content" placeholder="开始写作…" spellcheck="false" required></textarea>
              </section>
              <section id="post-preview" class="post-editor-pane post-preview-pane">
                <header><strong>预览</strong></header>
                <article id="post-preview-content" tabindex="0" aria-label="文章预览" class="blog-content post-preview-content"></article>
              </section>
            </div>
          </form>
        </div>
      </div>
    </main>
  `;
}
