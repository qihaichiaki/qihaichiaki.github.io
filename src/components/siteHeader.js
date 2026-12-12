import { icon } from "../lib/icons.js";

const NAV_ITEMS = [
  { id: "tasks", label: "任务板", href: "./tasks.html" },
  { id: "blog", label: "博客", href: "./blog.html" }
];

export function siteHeader({ homeHref = "./index.html#top", currentPage = "home" } = {}) {
  const navHtml = NAV_ITEMS.map((item) => {
    const isCurrent = item.id === currentPage;
    const href = isCurrent ? "#top" : item.href;

    return `<a ${isCurrent ? 'class="is-current" aria-current="page"' : ""} href="${href}">${item.label}</a>`;
  }).join("");

  return `
    <header class="site-header">
      <a class="brand" href="${homeHref}">qihai</a>
      <div class="header-controls">
        <nav class="site-nav" aria-label="主导航">
          ${navHtml}
        </nav>
        <button type="button" class="appearance" id="theme-toggle" aria-label="切换主题">
          ${icon("sun")}${icon("moon")}
        </button>
        <div class="site-user-area">
          <div id="site-user-menu" class="site-user-menu">
            <button
              id="site-user-trigger"
              class="site-user-trigger"
              type="button"
              aria-label="打开站点菜单"
              aria-haspopup="menu"
              aria-controls="site-user-dropdown"
              aria-expanded="false"
            >
              <span id="site-user-fallback" class="site-user-fallback" aria-hidden="true">GH</span>
              <img id="site-user-avatar" class="site-user-avatar is-hidden" alt="" />
              <span id="site-user-status" class="site-user-status" aria-hidden="true"></span>
            </button>
            <div id="site-user-dropdown" class="site-user-dropdown is-hidden" role="menu" aria-label="站点菜单">
              <div class="site-user-summary">
                <strong id="site-user-name">访客模式</strong>
                <span id="site-user-hint"></span>
              </div>
              <button id="cloud-toggle" class="site-menu-item" type="button" role="menuitemcheckbox" aria-checked="true">
                ${icon("spark")}星云与晨雾<span class="appearance-state" aria-hidden="true"></span>
              </button>
              <a id="site-connect-button" class="site-menu-item site-menu-link" href="#" role="menuitem">
                ${icon("link")}连接 GitHub
              </a>
              <a id="site-admin-link" class="site-menu-item site-menu-link is-hidden" href="./admin.html" role="menuitem">
                ${icon("image")}图片管理
              </a>
              <button id="site-logout-button" class="site-menu-item site-menu-item-danger is-hidden" type="button" role="menuitem">
                ${icon("logout")}退出登录
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  `;
}
