import { icon } from "../lib/icons.js";

export function adminPage() {
  return `
    <main id="top" class="admin-page-main">
      <section class="admin-shell" aria-labelledby="admin-title">
        <header class="admin-shell-head">
          <div>
            <p class="section-tag" lang="en">HOME GALLERY</p>
            <h1 id="admin-title">首页插画<span id="admin-image-summary"></span></h1>
          </div>
          <div id="admin-upload" hidden>
            <input id="admin-image-input" type="file" hidden multiple
              accept="image/avif,image/gif,image/jpeg,image/png,image/webp" />
            <button id="admin-upload-button" class="btn btn-main" type="button" disabled
              aria-describedby="admin-write-note">${icon("upload")}选择并上传</button>
          </div>
          <p id="admin-write-note" hidden>可多选。选好后将直接提交到 GitHub 仓库。</p>
        </header>

        <div id="admin-access">
          <p id="admin-access-status" role="status">正在确认管理权限…</p>
          <div class="admin-access-actions">
            <a id="admin-connect" class="btn btn-main" hidden>${icon("link")}连接 GitHub</a>
            <button id="admin-verify" class="btn btn-main" type="button" hidden>${icon("refresh")}重新验证</button>
            <a class="admin-link" href="./index.html">返回首页 ${icon("arrowRight")}</a>
          </div>
        </div>

        <div id="admin-image-manager" hidden>
          <div class="admin-feedback">
            <span id="admin-message" role="status"></span>
            <button type="button" class="admin-link" id="admin-retry" hidden></button>
          </div>
          <div id="admin-image-list"></div>
        </div>
      </section>

      <dialog id="admin-detail" aria-labelledby="admin-image-name">
        <div class="admin-detail-head">
          <div>
            <h2 id="admin-image-name"></h2>
            <span id="admin-image-size"></span>
          </div>
          <button id="admin-close" type="button" aria-label="关闭预览" autofocus>${icon("close")}</button>
        </div>
        <img id="admin-full-image" alt="" />
        <div id="admin-image-failure" hidden>
          <span role="status">暂时无法预览这张图片。</span>
          <button type="button" class="admin-link" id="admin-preview-retry">${icon("refresh")}重新载入</button>
        </div>
        <div class="admin-detail-actions">
          <span id="admin-detail-status" role="status"></span>
          <button type="button" class="admin-link" id="admin-detail-refresh" hidden>${icon("refresh")}刷新图库</button>
          <button type="button" class="admin-link" id="admin-remove" data-admin-image-action="remove">
            ${icon("trash")}移除图片
          </button>
        </div>
      </dialog>
    </main>
  `;
}
