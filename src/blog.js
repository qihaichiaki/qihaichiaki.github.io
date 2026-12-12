import { blogPage } from "./components/blogPage.js";
import { siteHeader } from "./components/siteHeader.js";
import { icon } from "./lib/icons.js";
import { parseMarkdown } from "./lib/markdown.js";
import { initNebulaBackground } from "./lib/nebulaBackground.js";
import { fetchRemotePosts, pushRemotePost } from "./lib/postsApi.js";
import { deletePostDraft, listPostDrafts, savePostDraft } from "./lib/postDraftsStore.js";
import { initSiteHeaderAuth } from "./lib/siteHeaderAuth.js";

document.querySelector("#app").innerHTML = siteHeader({currentPage: "blog"}) + blogPage();
document.body.classList.add("blog-page");
initNebulaBackground();

const narrow = matchMedia("(max-width: 780px)");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const search = document.querySelector("#catalog-search");
const instantTop = (top = 0) => window.scrollTo({ top, behavior: "instant" });
const plainClick = (e) => !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.button;
history.scrollRestoration = "manual";
const urlParams = new URLSearchParams(window.location.search);
const state = {
  posts: [],
  activeFile: urlParams.get("post") || "",
  activeMarkdown: "",
  view: urlParams.get("post") ? "detail" : "catalog",
  previousView: "catalog",
  tocCollapsed: window.matchMedia("(max-width: 1160px)").matches,
  tocObserver: null,
  previewRaf: 0,
  draftSaveTimer: 0,
  drafts: [],
  draftsLoaded: false,
  editor: {
    mode: "new",
    originalFile: "",
    createdAt: "",
    updatedAt: "",
    currentDraftId: "",
    draftCreatedAt: "",
    draftPending: false,
    draftVersion: 0,
    indexSha: "",
    postSha: "",
    dirty: false,
    loading: false,
    loadFailed: false,
    draftConflict: false,
    saving: false,
    imageBusy: false,
    assetUpserts: [],
    assetDeletes: []
  },
  auth: {
    config: null,
    session: null
  }
};

const escapeText = (value) =>
  String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const getModuleOf = (post) => post.module || "杂记";

const getCreatedAtOf = (post) => String(post?.createdAt || post?.date || "");
const getUpdatedAtOf = (post) => String(post?.updatedAt || getCreatedAtOf(post));

const POST_IMAGE_TYPES = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/gif", "gif"],
  ["image/webp", "webp"]
]);
const MAX_POST_IMAGE_SIZE = 6 * 1024 * 1024;
const MAX_POST_IMAGE_TOTAL_SIZE = 20 * 1024 * 1024;
const MAX_POST_IMAGE_COUNT = 12;
const POST_IMAGE_PATTERN = /!\[([^\]]*)\]\((\S+?)(?:\s+["'][^"']*["'])?\)/g;

const normalizeManagedImagePath = (source) => {
  const value = String(source || "").trim().split(/[?#]/, 1)[0];
  if (/^\.\/content\/posts\/assets\//i.test(value)) {
    return value.slice("./content/posts/".length);
  }
  if (/^\/content\/posts\/assets\//i.test(value)) {
    return value.slice("/content/posts/".length);
  }
  if (/^\.\/assets\//i.test(value)) {
    return value.slice(2);
  }
  return "";
};

const extractMarkdownImages = (markdown) => {
  const images = [];
  String(markdown || "").replace(POST_IMAGE_PATTERN, (raw, alt, source, offset) => {
    images.push({ raw, alt: String(alt || ""), source: String(source || ""), offset });
    return raw;
  });
  return images;
};

const formatPostTimestamp = (value, { short = false } = {}) => {
  const source = String(value || "").trim();
  if (!source) return "";
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(source) ? `${source}T00:00:00` : source);
  if (Number.isNaN(date.getTime())) return source;

  const includeTime = !short && source.includes("T") && !/T00:00:00(?:\.000)?(?:Z|[+-]\d{2}:?\d{2})?$/.test(source);
  return date.toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {})
  });
};

const calcReadMinutes = (markdown) => {
  const chars = String(markdown || "").replace(/\s/g, "").length;
  return Math.max(1, Math.round(chars / 480));
};

const groupPostsByModule = (posts) => {
  const map = new Map();
  posts.forEach((post) => {
    const module = getModuleOf(post);
    if (!map.has(module)) {
      map.set(module, []);
    }
    map.get(module).push(post);
  });
  return Array.from(map.entries());
};

const canEditPosts = () => Boolean(state.auth.session?.authenticated && state.auth.session?.canEdit && state.auth.config?.apiBaseUrl);

const syncOwnerActions = () => {
  document.querySelectorAll(".blog-owner-action").forEach((element) => {
    element.classList.toggle("is-hidden", !canEditPosts());
  });

  if (!canEditPosts() && state.view === "editor") {
    closeEditor({ force: true });
  }
  if (!canEditPosts() && state.view === "drafts") {
    showCatalog();
  }
};

const blogUrl = (post) => {
  const url = new URL(window.location.href);
  url.hash = "";
  if (post) {
    url.searchParams.set("post", post.file);
    url.searchParams.set("module", getModuleOf(post));
  } else {
    url.searchParams.delete("post");
    url.searchParams.delete("module");
  }
  return url.href;
};

const setView = (view) => {
  const views = {
    catalog: document.querySelector("#blog-catalog-view"),
    detail: document.querySelector("#blog-detail-view"),
    drafts: document.querySelector("#blog-drafts-view"),
    editor: document.querySelector("#blog-editor-view")
  };
  if (!views.catalog || !views.detail || !views.drafts || !views.editor) return;

  state.view = view;
  document.querySelector(".blog-page-main").dataset.view = view;
  Object.entries(views).forEach(([name, element]) => {
    element.classList.toggle("is-hidden", name !== view);
  });

  if (view === "catalog") {
    document.title = "qihai的世界 | Blog";
  } else if (view === "drafts") {
    document.title = "草稿箱 | qihai的世界";
  }

  syncTocBookmark();
  syncArticleTopButton();
};

const syncTocBookmark = () => {
  const bookmark = document.querySelector("#toc-bookmark");
  if (!bookmark) return;
  bookmark.classList.toggle("is-visible", state.view === "detail" && state.tocCollapsed);
  bookmark.inert = !state.tocCollapsed;
  bookmark.setAttribute("aria-expanded", String(!state.tocCollapsed));
};

const setTocCollapsed = (collapsed) => {
  const layout = document.querySelector("#blog-reading-layout");
  const stack = document.querySelector("#blog-right-stack");
  const rail = document.querySelector("#blog-right-rail");
  const toggle = document.querySelector("#toggle-right-rail");
  if (!layout || !stack || !rail || !toggle) return;

  state.tocCollapsed = Boolean(collapsed);
  layout.classList.toggle("is-rail-collapsed", state.tocCollapsed);
  stack.classList.toggle("is-collapsed", state.tocCollapsed);
  rail.classList.toggle("is-collapsed", state.tocCollapsed);
  toggle.classList.toggle("is-collapsed", state.tocCollapsed);
  toggle.setAttribute("aria-label", state.tocCollapsed ? "展开文章目录" : "收起文章目录");
  toggle.setAttribute("aria-expanded", String(!state.tocCollapsed));

  stack.inert = state.tocCollapsed;
  syncTocBookmark();
};

const syncArticleTopButton = () => {
  const button = document.querySelector("#scroll-top-right");
  if (!button) return;

  const visible = state.view === "detail" && window.scrollY > 320;
  button.classList.toggle("is-visible", visible);
  button.setAttribute("aria-hidden", String(!visible));
  button.tabIndex = visible ? 0 : -1;
};

const clearTocObserver = () => {
  if (state.tocObserver) {
    state.tocObserver.disconnect();
    state.tocObserver = null;
  }
};

const renderPostMeta = (post, minutes) => {
  const meta = document.querySelector("#blog-meta");
  if (!meta) return;

  meta.innerHTML = `
    <p class="meta-kicker">${escapeText(getModuleOf(post).toUpperCase())}</p>
    <h1 tabindex="-1">${escapeText(post.title)}</h1>
    <div class="meta-row">
      <span>发布于 ${escapeText(formatPostTimestamp(getCreatedAtOf(post), { short:true }))}</span>
      ${getUpdatedAtOf(post) !== getCreatedAtOf(post) ? `<span>更新于 ${escapeText(formatPostTimestamp(getUpdatedAtOf(post), { short:true }))}</span>` : ""}
      <span>${icon("clock")} ${minutes} 分钟</span>
    </div>
    ${post.summary ? `<p class="meta-summary">${escapeText(post.summary)}</p>` : ""}
  `;
};

const renderArticleToc = (headings) => {
  const tocRoot = document.querySelector("#article-toc");
  if (!tocRoot) return;

  const visible = headings.filter((item) => item.level <= 3);
  if (!visible.length) {
    tocRoot.innerHTML = '<p class="toc-empty">本文没有标题层级。</p>';
    clearTocObserver();
    return;
  }

  tocRoot.innerHTML = visible
    .map(
      (item) => `
        <a class="toc-link toc-level-${item.level}" href="#${item.id}" data-id="${item.id}">
          ${escapeText(item.text)}
        </a>
      `
    )
    .join("");

  tocRoot.querySelectorAll(".toc-link").forEach((link) => {
    link.addEventListener("click", (event) => {
      if (!plainClick(event)) return;
      event.preventDefault();
      const target = document.querySelector("#blog-content #" + CSS.escape(link.dataset.id));
      if (!target) return;
      history.replaceState(history.state, "", link.href);
      if (narrow.matches) setTocCollapsed(true);
      jumpToHeading(target);
    });
  });
};

const bindArticleTocObserver = () => {
  clearTocObserver();
  const headings = Array.from(document.querySelectorAll("#blog-content h1[id], #blog-content h2[id], #blog-content h3[id]"));
  const links = Array.from(document.querySelectorAll("#article-toc .toc-link"));
  if (!headings.length || !links.length) return;

  const setActive = (id) => {
    links.forEach((link) => {
      const active = link.dataset.id === id;
      link.classList.toggle("is-active", active);
      if (active) {
        link.setAttribute("aria-current", "location");
        // 仅在目录内部滚动，避免把正文带离读者的位置。
        const list = link.parentElement;
        const item = link.getBoundingClientRect();
        const panel = list.getBoundingClientRect();
        if (item.top < panel.top) list.scrollTop += item.top-panel.top;
        else if (item.bottom > panel.bottom) list.scrollTop += item.bottom-panel.bottom;
      } else {
        link.removeAttribute("aria-current");
      }
    });
  };

  setActive(headings[0].id);
  state.tocObserver = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible.length) {
        setActive(visible[0].target.id);
        return;
      }

      const passed = headings.filter((heading) => heading.getBoundingClientRect().top <= 130);
      if (passed.length) {
        setActive(passed[passed.length - 1].id);
      }
    },
    {
      rootMargin: "-90px 0px -68% 0px",
      threshold: [0, 0.2, 1]
    }
  );
  headings.forEach((heading) => state.tocObserver.observe(heading));
};

const syncReadingProgress = () => {
  syncArticleTopButton();
  const progress = document.querySelector("#reading-progress");
  const article = document.querySelector("#blog-content");
  if (!progress || !article || state.view !== "detail") return;

  const articleTop = article.getBoundingClientRect().top + window.scrollY;
  const start = Math.max(0,articleTop-120);
  const readableHeight = Math.max(document.documentElement.scrollHeight-innerHeight-start, 1);
  const percent = Math.min(100, Math.max(0, Math.round(((window.scrollY-start) / readableHeight) * 100)));
  const label = `已阅读 ${percent}%`;
  if (progress.textContent !== label) progress.textContent = label;
};

const markCatalogActive = () => {
  document.querySelectorAll(".catalog-post-btn").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.file === state.activeFile);
  });
};

const renderCatalog = () => {
  const root = document.querySelector("#blog-catalog");
  const meta = document.querySelector("#blog-catalog-meta");
  if (!root) return;

  if (!state.posts.length) {
    root.innerHTML = '<p class="empty">暂无文章。</p>';
    if (meta) meta.textContent = "0 篇";
    return;
  }

  const query = search.value.trim().toLowerCase();
  const matches = state.posts.filter(post => [post.title, getModuleOf(post), post.summary]
    .some(value => value?.toLowerCase().includes(query)));
  const groupedPosts = groupPostsByModule(matches);
  if (meta) {
    meta.textContent = `${matches.length} 篇 · ${groupedPosts.length} 个分类`;
  }
  if (!matches.length) {
    root.innerHTML = '<p class="empty">没有找到相关文章，试试其他关键词。</p>';
    return;
  }

  root.innerHTML = groupedPosts
    .map(
      ([module, posts]) => `
        <section class="catalog-module">
          <header class="catalog-module-head">
            <h3>${escapeText(module)}</h3>
            <span>${posts.length} 篇</span>
          </header>
          <div class="catalog-module-list">
            ${posts
              .map(
                (post) => `
                  <a href="${escapeText(blogUrl(post))}" class="catalog-post-btn ${post.file === state.activeFile ? "is-active" : ""}" data-file="${escapeText(post.file)}">
                    <span class="catalog-post-main">
                      <strong>${escapeText(post.title)}</strong>
                      ${post.summary ? `<em>${escapeText(post.summary)}</em>` : ""}
                    </span>
                    <time datetime="${escapeText(getUpdatedAtOf(post))}">${escapeText(formatPostTimestamp(getUpdatedAtOf(post), { short: true }))}</time>
                    <span class="catalog-post-arrow">${icon("arrowRight")}</span>
                  </a>
                `
              )
              .join("")}
          </div>
        </section>
      `
    )
    .join("");
};

const jumpToHeading = (heading) => {
  heading.tabIndex = -1;
  heading.focus({preventScroll:true});
  heading.scrollIntoView({ behavior: reduced.matches ? "instant" : "smooth", block: "start" });
};

// 延迟加载的图片会推移下方章节，直达链接需等前面的图像排版完成后再校准一次。
const locateSection = async (article) => {
  if (!location.hash) return;
  let id;
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
  const target = article.querySelector("#" + CSS.escape(id));
  if (!target) return;
  const cancel = new AbortController();
  const stop = () => cancel.abort();
  for (const type of ["wheel","pointerdown","keydown","touchstart"]) {
    window.addEventListener(type,stop,{once:true, passive:true, signal:cancel.signal});
  }
  const align = () => target.scrollIntoView({behavior:"instant",block:"start"});
  target.tabIndex = -1;
  target.focus({preventScroll:true});
  align();
  const earlier = [...article.querySelectorAll("img")].filter(img =>
    !img.complete && img.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING);
  await Promise.allSettled([document.fonts.ready,...earlier.map(img => {
    img.loading = "eager";
    return img.decode();
  })]);
  if (target.isConnected && state.view === "detail" && !cancel.signal.aborted) align();
  stop();
};

let reading;
const renderPostContent = async (post, providedMarkdown = null) => {
  const contentRoot = document.querySelector("#blog-content");
  if (!contentRoot) return;
  reading?.abort();
  reading = new AbortController();
  const { signal } = reading;
  clearTocObserver();
  state.activeFile = post.file;
  state.activeMarkdown = "";
  markCatalogActive();
  setView("detail");
  instantTop();
  document.title = `${post.title} | qihai的世界`;
  document.querySelector("#back-to-catalog").href = blogUrl();
  document.querySelector("#blog-meta").innerHTML = '<p class="loading" role="status">正在读取文章…</p>';
  document.querySelector("#article-toc").replaceChildren();
  contentRoot.replaceChildren();
  try {
    let markdown = providedMarkdown;
    if (typeof markdown !== "string") {
      const response = await fetch(`./content/posts/${post.file}`, { signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      markdown = await response.text();
    }

    if (signal.aborted) return;
    const rendered = parseMarkdown(markdown);
    contentRoot.innerHTML = rendered.html;
    renderPostMeta(post, calcReadMinutes(markdown));
    renderArticleToc(rendered.headings);
    bindArticleTocObserver();

    state.activeMarkdown = markdown;
    if (state.view === "detail") {
      document.querySelector("#blog-meta h1").focus({preventScroll:true});
      locateSection(contentRoot);
    }
    window.requestAnimationFrame(syncReadingProgress);
  } catch {
    if (signal.aborted) return;
    document.querySelector("#blog-meta").textContent = post.title;
    contentRoot.innerHTML = '<p class="empty" role="alert">文章加载失败。</p><button type="button" class="btn btn-sub">重新加载</button>';
    contentRoot.querySelector("button").onclick = () => renderPostContent(post);
    renderArticleToc([]);
  }
};

const openPost = async (file) => {
  const post = state.posts.find((item) => item.file === file);
  if (!post) return;
  if (window.matchMedia("(max-width: 1160px)").matches) {
    setTocCollapsed(true);
  }
  await renderPostContent(post);
};

const showCatalog = () => {
  reading?.abort();
  clearTocObserver();
  setView("catalog");
  const current = history.state;
  if (current?.catalog) {
    search.value = current.query || "";
    renderCatalog();
    const link = [...document.querySelectorAll(".catalog-post-btn")].find(el => el.dataset.file === current.file);
    link?.focus({preventScroll:true});
    instantTop(current.y);
    if (link && (link.getBoundingClientRect().top < 70 || link.getBoundingClientRect().bottom > innerHeight)) {
      link.scrollIntoView({block:"center", behavior:"instant"});
    }
  } else instantTop();
};

const visitPost = (post, markdown) => {
  const fromCatalog = !new URL(location.href).searchParams.has("post");
  if (fromCatalog) {
    history.replaceState({catalog:true, file:post.file, y:scrollY, query:search.value}, "", blogUrl());
    history.pushState({fromCatalog:true}, "", blogUrl(post));
  } else {
    history.replaceState(history.state, "", blogUrl(post));
  }
  if (matchMedia("(max-width: 1160px)").matches) setTocCollapsed(true);
  return renderPostContent(post, markdown);
};

const backToCatalog = async (event) => {
  if (!plainClick(event)) return;
  event.preventDefault();
  if (state.view === "editor" && !(await closeEditor())) return;
  if (history.state?.fromCatalog) {
    history.back();
  } else {
    history.replaceState(null,"",blogUrl());
    showCatalog();
    document.querySelector("#blog-catalog-view h1").focus({preventScroll:true});
  }
};

const formatDraftTime = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
};

const syncDraftCount = () => {
  const count = document.querySelector("#draft-count");
  if (count) count.textContent = String(state.drafts.length);
};

const renderDrafts = () => {
  const root = document.querySelector("#post-drafts-list");
  const meta = document.querySelector("#drafts-meta");
  if (!root) return;

  syncDraftCount();
  if (meta) meta.textContent = `${state.drafts.length} 篇草稿`;
  if (!state.drafts.length) {
    root.innerHTML = '<p class="empty">暂无草稿。</p>';
    return;
  }

  root.innerHTML = state.drafts
    .map((draft) => {
      const post = draft.post && typeof draft.post === "object" ? draft.post : {};
      const title = String(post.title || "").trim() || "未命名草稿";
      const type = draft.mode === "edit" ? "编辑文章" : "新文章";
      return `
        <article class="post-draft-row" data-draft-id="${escapeText(draft.id)}">
          <button class="post-draft-open" type="button" data-draft-action="open">
            <strong>${escapeText(title)}</strong>
            <span class="post-draft-meta">
              <span>${type}</span>
              <span>${escapeText(post.module || "杂记")}</span>
              ${getUpdatedAtOf(post) ? `<time datetime="${escapeText(getUpdatedAtOf(post))}">${escapeText(formatPostTimestamp(getUpdatedAtOf(post), { short: true }))}</time>` : ""}
              <span>${escapeText(formatDraftTime(draft.updatedAt))}</span>
            </span>
            ${post.summary ? `<p class="post-draft-summary">${escapeText(post.summary)}</p>` : ""}
          </button>
          <button class="post-draft-remove" type="button" data-draft-action="delete" aria-label="删除草稿：${escapeText(title)}">删除</button>
        </article>
      `;
    })
    .join("");
};

const refreshDrafts = async () => {
  state.drafts = await listPostDrafts();
  state.draftsLoaded = true;
  renderDrafts();
};

const showDrafts = async () => {
  if (!canEditPosts()) return;
  setView("drafts");
  instantTop();
  document.querySelector("#close-drafts-button").focus({ preventScroll:true });
  await refreshDrafts();
};

const createDraftId = () => {
  const id = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `new:${id}`;
};

const setEditorStatus = (message, tone = "") => {
  const status = document.querySelector("#post-editor-status");
  if (!status) return;
  status.textContent = message;
  status.className = `post-editor-status${tone ? ` is-${tone}` : ""}`;
};

const renderEditorVersion = () => {
  const root = document.querySelector("#post-editor-version");
  if (!root) return;
  if (!state.editor.createdAt) {
    root.textContent = "提交时间将在首次同步后生成";
    return;
  }

  root.innerHTML = `
    <span>提交 ${escapeText(formatPostTimestamp(state.editor.createdAt))}</span>
    <span>更新 ${escapeText(formatPostTimestamp(state.editor.updatedAt || state.editor.createdAt))}</span>
  `;
};

const syncEditorBusy = () => {
  const form = document.querySelector("#post-editor-form");
  const saveButton = document.querySelector("#save-post-button");
  const deleteDraftButton = document.querySelector("#delete-current-draft");
  const insertImageButton = document.querySelector("#insert-post-image");
  const busy = state.editor.loading || state.editor.saving || state.editor.imageBusy;
  const unavailable = busy || !canEditPosts();
  if (form) {
    form.setAttribute("aria-busy", String(busy));
    form.querySelectorAll("input, textarea, [data-image-action]").forEach((control) => {
      control.disabled = unavailable;
    });
  }
  document.querySelector("#save-local-post").disabled = unavailable;
  document.querySelector("#close-post-editor").disabled = state.editor.saving || state.editor.imageBusy;
  document.querySelector("#check-remote").disabled = unavailable;
  document.querySelector("#accept-remote-base").disabled = unavailable;
  if (saveButton) {
    saveButton.disabled = unavailable || state.editor.draftConflict || state.editor.loadFailed;
    saveButton.textContent = state.editor.saving ? "正在同步…" : "同步到 GitHub";
  }
  if (deleteDraftButton) {
    const hasSavedDraft = state.drafts.some((draft) => draft.id === state.editor.currentDraftId);
    deleteDraftButton.classList.toggle("is-hidden", !hasSavedDraft);
    deleteDraftButton.disabled = busy;
  }
  if (insertImageButton) {
    insertImageButton.disabled = unavailable;
    insertImageButton.innerHTML = icon("image") + (state.editor.imageBusy ? "处理中…" : "插入图片");
  }
};

const switchPane = (preview, focus = false) => {
  const workspace = document.querySelector(".post-editor-workspace");
  const source = document.querySelector("#post-content-input");
  const output = document.querySelector("#post-preview-content");
  const prior = preview ? source : output;
  const next = preview ? output : source;
  if (focus && workspace.classList.contains("show-preview") === preview) {
    next.focus({preventScroll:true});
    return;
  }
  if (focus) prior.dataset.scroll = prior.scrollTop;
  workspace.classList.toggle("show-preview", preview);
  document.querySelector("#show-preview").setAttribute("aria-pressed", String(preview));
  document.querySelector("#show-source").setAttribute("aria-pressed", String(!preview));
  if (focus) {
    next.focus({preventScroll:true});
    next.scrollTop = Number(next.dataset.scroll || 0);
  }
};

const expand = (id, open) => {
  const control = document.getElementById(id);
  const panel = document.getElementById(control.getAttribute("aria-controls"));
  panel.hidden = !open;
  control.setAttribute("aria-expanded", String(open));
};

// 冲突说明与本地保存结果分开放置，继续输入不会冲掉需要核对的提示。
const showRecovery = (message) => {
  document.querySelector("#post-recovery").hidden = !message;
  document.querySelector("#recovery-note").textContent = message || "";
  document.querySelector("#remote-review").hidden = true;
  state.editor.review = null;
};

const checkRemote = async () => {
  const editor = state.editor;
  if (!canEditPosts() || editor.loading || editor.saving || editor.imageBusy) return;
  const check = document.querySelector("#check-remote");
  check.disabled = true;
  showRecovery("正在核对 GitHub 版本…");
  try {
    const remote = await fetchRemotePosts(state.auth.config, editor.originalFile);
    if (state.view !== "editor" || state.editor !== editor) return;
    const post = remote.post;
    if (!editor.originalFile) {
      editor.indexSha = remote.indexSha;
      editor.loadFailed = editor.draftConflict = false;
      showRecovery();
      setEditorStatus("已更新文章目录，可以继续写作。");
    } else {
      editor.review = remote;
      const meta = post.metadata || remote.posts.find(p => p.file === editor.originalFile) || {};
      document.querySelector("#recovery-note").textContent = "已读取 GitHub 当前版本。你的本地草稿保持不变。";
      document.querySelector("#remote-heading").textContent = [meta.title,meta.module,meta.summary].filter(Boolean).join(" · ");
      document.querySelector("#remote-source").value = post.content;
      document.querySelector("#remote-review").hidden = false;
    }
  } catch {
    if (state.editor === editor) showRecovery("暂时无法核对远端。可以继续写作并保存在本机，稍后再试。");
  } finally {
    if (state.editor === editor) syncEditorBusy();
  }
};

const acceptRemoteBase = () => {
  const editor = state.editor;
  const remote = editor.review;
  if (!remote?.post || !canEditPosts()) return;
  editor.indexSha = remote.indexSha;
  editor.postSha = remote.post.sha;
  editor.loadFailed = editor.draftConflict = false;
  showRecovery();
  markEditorChanged({preview:false});
  syncEditorBusy();
  saveCurrentDraft();
};

const fillModuleOptions = () => {
  const options = document.querySelector("#post-module-options");
  if (!options) return;
  const modules = [...new Set(state.posts.map(getModuleOf))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  options.innerHTML = modules.map((module) => `<option value="${escapeText(module)}"></option>`).join("");
};

const renderEditorPreview = () => {
  const source = document.querySelector("#post-content-input");
  const preview = document.querySelector("#post-preview-content");
  const count = document.querySelector("#post-editor-count");
  if (!source || !preview || !count) return;

  const markdown = source.value;
  count.textContent = `${markdown.replace(/\s/g, "").length} 字`;
  const imageSources = state.editor.assetUpserts.reduce((result, asset) => {
    const sourceUrl = getPostImagePreviewUrl("", asset);
    result[`./content/posts/${asset.path}`] = sourceUrl;
    result[`/content/posts/${asset.path}`] = sourceUrl;
    result[`./${asset.path}`] = sourceUrl;
    result[asset.path] = sourceUrl;
    return result;
  }, {});
  const scroll = preview.scrollTop;
  preview.innerHTML = markdown.trim()
    ? parseMarkdown(markdown, { imageSources }).html
    : '<p class="post-preview-empty">预览将在这里显示。</p>';
  preview.scrollTop = scroll;
};

const scheduleEditorPreview = () => {
  if (state.previewRaf) return;
  state.previewRaf = window.requestAnimationFrame(() => {
    state.previewRaf = 0;
    renderEditorPreview();
  });
};

const getPostImagePreviewUrl = (source, asset = null) => {
  if (asset) {
    if (asset.previewUrl) return asset.previewUrl;
    try {
      const binary = atob(String(asset.content || ""));
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      asset.previewUrl = URL.createObjectURL(new Blob([bytes], { type: asset.mimeType }));
      return asset.previewUrl;
    } catch {
      return "";
    }
  }
  const value = String(source || "").trim();
  if (/^\.\/assets\//i.test(value)) return `./content/posts/${value.slice(2)}`;
  if (/^(?:https?:|\/|\.\/|\.\.\/)/i.test(value) || /^data:image\/(?:png|gif|jpeg|webp);base64,/i.test(value)) return value;
  return "";
};

const releaseEditorImageUrls = () => {
  state.editor.assetUpserts?.forEach((asset) => {
    if (String(asset.previewUrl || "").startsWith("blob:")) URL.revokeObjectURL(asset.previewUrl);
    delete asset.previewUrl;
  });
};

const normalizeAssetDelete = (item) => {
  if (typeof item === "string") return { path: item, markdown: "", alt: "" };
  return {
    path: String(item?.path || ""),
    markdown: String(item?.markdown || ""),
    alt: String(item?.alt || "")
  };
};

const renderEditorImages = () => {
  const root = document.querySelector("#post-image-list");
  const summary = document.querySelector("#post-image-summary");
  const content = document.querySelector("#post-content-input")?.value || "";
  if (!root || !summary) return;

  const images = extractMarkdownImages(content);
  const referencedPaths = new Set(images.map((image) => normalizeManagedImagePath(image.source)).filter(Boolean));
  state.editor.assetDeletes = state.editor.assetDeletes
    .map(normalizeAssetDelete)
    .filter((item) => item.path && !referencedPaths.has(item.path));

  const rows = images.map((image, index) => {
    const path = normalizeManagedImagePath(image.source);
    const asset = path ? state.editor.assetUpserts.find((item) => item.path === path) : null;
    const previewUrl = getPostImagePreviewUrl(image.source, asset);
    const name = image.alt.trim() || image.source.split("/").pop() || "图片";
    const status = asset ? "待上传" : path ? "仓库图片" : /^https?:/i.test(image.source) ? "外部图片" : "文内引用";
    return `
      <div class="post-image-item" data-image-index="${index}">
        ${previewUrl ? `<img src="${escapeText(previewUrl)}" alt="" />` : '<span class="post-image-placeholder">IMG</span>'}
        <span class="post-image-item-copy">
          <strong>${escapeText(name)}</strong>
          <span>${status}</span>
        </span>
        <button class="post-image-remove" type="button" data-image-action="remove" aria-label="移除图片：${escapeText(name)}">移除</button>
      </div>
    `;
  });

  state.editor.assetUpserts.forEach((asset, index) => {
    if (referencedPaths.has(asset.path)) return;
    const name = String(asset.alt || asset.path.split("/").pop() || "图片");
    rows.push(`
      <div class="post-image-item">
        <img src="${escapeText(getPostImagePreviewUrl("", asset))}" alt="" />
        <span class="post-image-item-copy">
          <strong>${escapeText(name)}</strong>
          <span>未插入</span>
        </span>
        <span class="post-image-item-buttons">
          <button class="post-image-restore" type="button" data-image-action="insert-pending" data-asset-index="${index}">插入</button>
          <button class="post-image-remove" type="button" data-image-action="remove-pending" data-asset-index="${index}">移除</button>
        </span>
      </div>
    `);
  });

  state.editor.assetDeletes.forEach((item, index) => {
    const name = item.alt.trim() || item.path.split("/").pop() || "图片";
    rows.push(`
      <div class="post-image-item is-deleted">
        <span class="post-image-placeholder">IMG</span>
        <span class="post-image-item-copy">
          <strong>${escapeText(name)}</strong>
          <span>待删除</span>
        </span>
        <button class="post-image-restore" type="button" data-image-action="restore" data-delete-index="${index}">撤销</button>
      </div>
    `);
  });

  const pendingCount = state.editor.assetUpserts.length;
  const deleteCount = state.editor.assetDeletes.length;
  summary.hidden = !rows.length;
  summary.textContent = `配图 ${images.length}${pendingCount ? ` · ${pendingCount} 待上传` : ""}${deleteCount ? ` · ${deleteCount} 待删除` : ""}`;
  if (!rows.length) expand("post-image-summary", false);
  const next = rows.join("");
  if (state.editor.imageRows !== next) {
    root.innerHTML = next;
    state.editor.imageRows = next;
  }
};

const markEditorChanged = ({ preview = true } = {}) => {
  state.editor.dirty = true;
  state.editor.draftPending = true;
  state.editor.draftVersion += 1;
  if (preview) scheduleEditorPreview();
  renderEditorImages();
  setEditorStatus("正在保存本地草稿…");
  scheduleDraftSave();
};

const insertMarkdownAtCursor = (markdown) => {
  const textarea = document.querySelector("#post-content-input");
  if (!textarea) return;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const prefix = start > 0 && textarea.value[start - 1] !== "\n" ? "\n\n" : "";
  const suffix = end < textarea.value.length && textarea.value[end] !== "\n" ? "\n\n" : "\n";
  const insertion = `${prefix}${markdown}${suffix}`;
  textarea.setRangeText(insertion, start, end, "end");
  textarea.focus();
};

const readPostImage = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error("图片读取失败。"));
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const separator = dataUrl.indexOf(",");
      if (separator < 0) {
        reject(new Error("图片内容无效。"));
        return;
      }
      resolve(dataUrl.slice(separator + 1));
    };
    reader.readAsDataURL(file);
  });

const createPostImagePath = (mimeType) => {
  const extension = POST_IMAGE_TYPES.get(mimeType);
  const id = typeof crypto.randomUUID === "function"
    ? crypto.randomUUID().replaceAll("-", "").slice(0, 18)
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `assets/${new Date().toISOString().slice(0, 10)}-${id}.${extension}`;
};

const preparePostImage = async (file) => {
  const mimeType = String(file?.type || "").toLowerCase();
  if (!POST_IMAGE_TYPES.has(mimeType)) throw new Error("仅支持 PNG、JPEG、GIF 和 WebP。");
  if (!file.size || file.size > MAX_POST_IMAGE_SIZE) throw new Error("单张图片不能超过 6 MB。");
  const alt = String(file.name || "图片")
    .replace(/\.[^.]+$/, "")
    .replace(/[\[\]\r\n]/g, " ")
    .trim()
    .slice(0, 80) || "图片";
  return {
    path: createPostImagePath(mimeType),
    mimeType,
    content: await readPostImage(file),
    size: Number(file.size || 0),
    alt
  };
};

const handlePostImageSelection = async (files) => {
  const selected = Array.from(files || []);
  if (!selected.length || state.editor.imageBusy) return;

  const currentTotal = state.editor.assetUpserts.reduce((total, asset) => total + Number(asset.size || 0), 0);
  const selectedTotal = selected.reduce((total, file) => total + Number(file.size || 0), 0);
  if (state.editor.assetUpserts.length + selected.length > MAX_POST_IMAGE_COUNT) {
    setEditorStatus(`每次同步最多上传 ${MAX_POST_IMAGE_COUNT} 张图片。`, "error");
    return;
  }
  if (currentTotal + selectedTotal > MAX_POST_IMAGE_TOTAL_SIZE) {
    setEditorStatus("待上传图片总大小不能超过 20 MB。", "error");
    return;
  }

  state.editor.imageBusy = true;
  setEditorStatus("正在处理图片...");
  syncEditorBusy();
  try {
    const assets = await Promise.all(selected.map(preparePostImage));
    switchPane(false);
    state.editor.assetUpserts.push(...assets);
    const markdown = assets.map((asset) => `![${asset.alt}](./content/posts/${asset.path})`).join("\n\n");
    insertMarkdownAtCursor(markdown);
    markEditorChanged();
  } catch (error) {
    setEditorStatus(error.message || "图片处理失败。", "error");
  } finally {
    state.editor.imageBusy = false;
    const input = document.querySelector("#post-image-input");
    if (input) input.value = "";
    syncEditorBusy();
    document.querySelector("#post-content-input").focus({preventScroll:true});
  }
};

const removeEditorImage = (index) => {
  const textarea = document.querySelector("#post-content-input");
  if (!textarea) return;
  const images = extractMarkdownImages(textarea.value);
  const image = images[index];
  if (!image) return;

  const path = normalizeManagedImagePath(image.source);
  const assetIndex = path ? state.editor.assetUpserts.findIndex((item) => item.path === path) : -1;
  textarea.value = `${textarea.value.slice(0, image.offset)}${textarea.value.slice(image.offset + image.raw.length)}`;
  const stillReferenced = path && extractMarkdownImages(textarea.value).some((item) => normalizeManagedImagePath(item.source) === path);
  if (assetIndex >= 0 && !stillReferenced) {
    const [removed] = state.editor.assetUpserts.splice(assetIndex, 1);
    if (String(removed?.previewUrl || "").startsWith("blob:")) URL.revokeObjectURL(removed.previewUrl);
  } else if (path && !stillReferenced && !state.editor.assetDeletes.some((item) => normalizeAssetDelete(item).path === path)) {
    state.editor.assetDeletes.push({ path, markdown: image.raw, alt: image.alt });
  }
  markEditorChanged();
};

const restoreDeletedImage = (index) => {
  const item = normalizeAssetDelete(state.editor.assetDeletes[index]);
  if (!item.path) return;
  state.editor.assetDeletes.splice(index, 1);
  insertMarkdownAtCursor(item.markdown || `![${item.alt || "图片"}](./content/posts/${item.path})`);
  markEditorChanged();
};

const insertPendingImage = (index) => {
  const asset = state.editor.assetUpserts[index];
  if (!asset) return;
  insertMarkdownAtCursor(`![${asset.alt || "图片"}](./content/posts/${asset.path})`);
  markEditorChanged();
};

const removePendingImage = (index) => {
  if (!state.editor.assetUpserts[index]) return;
  const [removed] = state.editor.assetUpserts.splice(index, 1);
  if (String(removed?.previewUrl || "").startsWith("blob:")) URL.revokeObjectURL(removed.previewUrl);
  markEditorChanged();
};

const setEditorValues = (post) => {
  const fields = {
    title: document.querySelector("#post-title-input"),
    module: document.querySelector("#post-module-input"),
    summary: document.querySelector("#post-summary-input"),
    content: document.querySelector("#post-content-input")
  };
  Object.entries(fields).forEach(([name, field]) => {
    if (field) field.value = String(post[name] || "");
  });
  renderEditorPreview();
  renderEditorImages();
};

const collectEditorPost = () => ({
  title: document.querySelector("#post-title-input")?.value.trim() || "",
  module: document.querySelector("#post-module-input")?.value.trim() || "",
  summary: document.querySelector("#post-summary-input")?.value.trim() || "",
  content: document.querySelector("#post-content-input")?.value || ""
});

const upsertDraftState = (draft) => {
  state.drafts = [draft, ...state.drafts.filter((item) => item.id !== draft.id)].sort((a, b) =>
    String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
  );
  renderDrafts();
  syncEditorBusy();
};

const clearDraftSaveTimer = () => {
  if (!state.draftSaveTimer) return;
  window.clearTimeout(state.draftSaveTimer);
  state.draftSaveTimer = 0;
};

let writingDraft = Promise.resolve();
const saveCurrentDraft = async ({ silent = false, beforeSync = false } = {}) => {
  const editor = state.editor;
  if (!editor.currentDraftId || editor.loading || (editor.saving && !beforeSync)) return false;

  clearDraftSaveTimer();
  const savedVersion = state.editor.draftVersion;
  const now = new Date().toISOString();
  const draft = {
    id: state.editor.currentDraftId,
    mode: state.editor.mode,
    originalFile: state.editor.originalFile,
    createdAt: state.editor.draftCreatedAt || now,
    updatedAt: now,
    base: {
      postSha: editor.postSha,
      indexSha: editor.indexSha,
      needsReview: editor.draftConflict || editor.loadFailed
    },
    metadata: {
      createdAt: state.editor.createdAt,
      updatedAt: state.editor.updatedAt
    },
    post: collectEditorPost(),
    assets: {
      upserts: state.editor.assetUpserts.map(({ path, mimeType, content, size, alt }) => ({ path, mimeType, content, size, alt })),
      deletes: state.editor.assetDeletes
    }
  };

  try {
    // 定时保存、快捷键、退出写作可能相邻触发，按输入顺序提交本地事务。
    const write = writingDraft.then(() => savePostDraft(draft));
    writingDraft = write.catch(() => {});
    await write;
    if (editor !== state.editor || editor.currentDraftId !== draft.id) return false;
    state.editor.draftCreatedAt = draft.createdAt;
    if (state.editor.draftVersion === savedVersion) {
      state.editor.draftPending = false;
    }
    upsertDraftState(draft);
    if (!silent && !editor.saving && !editor.draftPending && state.view === "editor") {
      setEditorStatus(`已存本机 · ${formatDraftTime(now)}`, "success");
    }
    if (state.editor.draftPending) {
      scheduleDraftSave();
    }
    return true;
  } catch {
    if (state.view === "editor" && state.editor === editor) {
      editor.draftPending = true;
      setEditorStatus("草稿保存失败，请暂时不要关闭页面。", "error");
    }
    return false;
  }
};

function scheduleDraftSave() {
  clearDraftSaveTimer();
  state.draftSaveTimer = window.setTimeout(() => {
    state.draftSaveTimer = 0;
    saveCurrentDraft();
  }, 600);
}

const removeDraft = async (id) => {
  await writingDraft;
  await deletePostDraft(id);
  state.drafts = state.drafts.filter((draft) => draft.id !== id);
  renderDrafts();
  syncEditorBusy();
};

const validateEditorPost = (post) => {
  if (!post.title) return "请填写文章标题。";
  if (!post.module) return "请填写文章分类。";
  if (!post.content.trim()) return "请填写 Markdown 正文。";
  const referencedPaths = new Set(extractMarkdownImages(post.content).map((image) => normalizeManagedImagePath(image.source)).filter(Boolean));
  if (state.editor.assetUpserts.some((asset) => !referencedPaths.has(asset.path))) return "有待上传图片尚未插入正文。";
  if (state.editor.assetDeletes.some((item) => referencedPaths.has(normalizeAssetDelete(item).path))) return "待删除图片仍被正文引用。";
  return "";
};

const openEditor = async (mode, { draft = null, returnView = "" } = {}) => {
  if (!canEditPosts()) return;
  const entryView = state.view;

  releaseEditorImageUrls();

  if (!state.draftsLoaded) {
    await refreshDrafts();
  }

  const restoredDraft = draft || (mode === "edit" ? state.drafts.find((item) => item.mode === "edit" && item.originalFile === state.activeFile) : null);
  const originalFile = mode === "edit" ? String(restoredDraft?.originalFile || state.activeFile || "") : "";
  if (mode === "edit" && !originalFile) return;

  const currentPost = mode === "edit" ? state.posts.find((post) => post.file === originalFile) : null;
  let localPost = null;
  if (currentPost && !restoredDraft) {
    let content = state.activeFile === originalFile ? state.activeMarkdown : "";
    if (!content) {
      try {
        const response = await fetch(`./content/posts/${originalFile}`, { cache: "no-cache" });
        if (response.ok) content = await response.text();
      } catch {
        // 远端读取失败时仍可显示文章元数据
      }
    }
    localPost = { ...currentPost, content };
  }

  if (!canEditPosts() || state.view !== entryView) return;
  state.previousView = returnView || (["detail", "drafts"].includes(state.view) ? state.view : "catalog");
  state.editor = {
    mode,
    originalFile,
    createdAt: String(restoredDraft?.metadata?.createdAt || getCreatedAtOf(currentPost)),
    updatedAt: String(restoredDraft?.metadata?.updatedAt || getUpdatedAtOf(currentPost)),
    currentDraftId: restoredDraft?.id || (mode === "edit" ? `edit:${originalFile}` : createDraftId()),
    draftCreatedAt: String(restoredDraft?.createdAt || ""),
    draftPending: false,
    draftVersion: 0,
    returnScroll: scrollY,
    indexSha: restoredDraft?.base?.indexSha || "",
    postSha: restoredDraft?.base?.postSha || "",
    dirty: false,
    loading: true,
    loadFailed: false,
    draftConflict: false,
    saving: false,
    imageBusy: false,
    assetUpserts: Array.isArray(restoredDraft?.assets?.upserts)
      ? restoredDraft.assets.upserts.map(({ path, mimeType, content, size, alt }) => ({ path, mimeType, content, size, alt }))
      : [],
    assetDeletes: Array.isArray(restoredDraft?.assets?.deletes) ? restoredDraft.assets.deletes.map(normalizeAssetDelete) : []
  };
  const editor = state.editor;
  setView("editor");
  instantTop();
  switchPane(false);
  expand("toggle-post-info", mode === "new");
  expand("post-image-summary", false);
  showRecovery();
  for (const selector of ["#post-content-input","#post-preview-content"]) {
    const pane = document.querySelector(selector);
    pane.scrollTop = 0;
    delete pane.dataset.scroll;
  }
  const editorTargetTitle = String(restoredDraft?.post?.title || currentPost?.title || "").trim();
  document.title = `${mode === "edit" && editorTargetTitle ? `编辑：${editorTargetTitle}` : mode === "edit" ? "编辑文章" : "新建文章"} | qihai的世界`;
  document.querySelector("#post-editor-title").textContent = mode === "edit" && editorTargetTitle ? `编辑：${editorTargetTitle}` : mode === "edit" ? "编辑文章" : "新建文章";
  if (restoredDraft?.post) {
    setEditorValues(restoredDraft.post);
  } else if (localPost) {
    setEditorValues(localPost);
  } else {
    setEditorValues({ title: "", module: "杂记", summary: "", content: "" });
  }
  renderEditorVersion();
  setEditorStatus("正在读取 GitHub 最新版本...");
  syncEditorBusy();

  try {
    const remote = await fetchRemotePosts(state.auth.config, mode === "edit" ? originalFile : "");
    if (editor !== state.editor || state.view !== "editor") return;
    state.posts = Array.isArray(remote.posts) ? remote.posts : state.posts;
    state.editor.indexSha = String(remote.indexSha || "");
    const remotePostSha = String(remote.post?.sha || "");
    const draftPostSha = String(restoredDraft?.base?.postSha || "");
    const remoteMetadata = remote.post?.metadata || {};
    const remoteTitle = String(remoteMetadata.title || "").trim();
    if (mode === "edit" && remoteTitle) {
      document.querySelector("#post-editor-title").textContent = `编辑：${remoteTitle}`;
      document.title = `编辑：${remoteTitle} | qihai的世界`;
    }
    state.editor.createdAt = String(restoredDraft?.metadata?.createdAt || getCreatedAtOf(remoteMetadata));
    state.editor.updatedAt = String(restoredDraft?.metadata?.updatedAt || getUpdatedAtOf(remoteMetadata));
    state.editor.postSha = mode === "edit" && draftPostSha ? draftPostSha : remotePostSha;
    state.editor.draftConflict = Boolean(mode === "edit" && restoredDraft && (
      restoredDraft.base?.needsReview || draftPostSha !== remotePostSha ||
      (restoredDraft.base?.indexSha && restoredDraft.base.indexSha !== remote.indexSha)
    ));
    renderCatalog();
    fillModuleOptions();

    if (restoredDraft?.post) {
      setEditorValues(restoredDraft.post);
      state.editor.dirty = true;
      if (state.editor.draftConflict) {
        showRecovery("远端版本需要核对。请先检查差异，再同步到 GitHub。");
        setEditorStatus("已恢复本地草稿");
      } else {
        setEditorStatus("已恢复草稿", "success");
      }
    } else if (mode === "edit") {
      setEditorValues({ ...remote.post, ...remote.post.metadata, content: remote.post.content });
      setEditorStatus("已读取远端最新版本", "success");
    } else {
      setEditorValues({
        title: "",
        module: state.posts[0] ? getModuleOf(state.posts[0]) : "杂记",
        summary: "",
        content: ""
      });
      setEditorStatus("已读取远端最新版本", "success");
    }
    renderEditorVersion();
  } catch (error) {
    if (editor !== state.editor || state.view !== "editor") return;
    editor.loadFailed = true;
    showRecovery("暂时无法读取 GitHub 版本。可以保存到本机，核对远端后再同步。");
    setEditorStatus(restoredDraft ? "已恢复本地草稿" : localPost?.content ? "已打开本站版本" : "正在本地写作");
  } finally {
    editor.loading = false;
    if (editor === state.editor && state.view === "editor") {
      syncEditorBusy();
      document.querySelector(mode === "new" ? "#post-title-input" : "#post-content-input")?.focus({preventScroll:true});
    }
  }
};

async function closeEditor({ force = false, skipDraftSave = false } = {}) {
  if (state.editor.saving || state.editor.imageBusy) return false;
  if (!skipDraftSave && state.editor.draftPending) {
    const saved = await saveCurrentDraft({ silent: force });
    if (!saved || state.editor.draftPending) return false;
  }
  clearDraftSaveTimer();
  state.editor.draftPending = false;
  releaseEditorImageUrls();
  const nextView = state.previousView === "detail" && state.activeFile ? "detail" : state.previousView === "drafts" && canEditPosts() ? "drafts" : "catalog";
  setView(nextView);
  if (nextView === "drafts") {
    renderDrafts();
  }
  if (state.view === "detail") {
    const post = state.posts.find((item) => item.file === state.activeFile);
    document.title = post ? `${post.title} | qihai的世界` : "qihai的世界 | Blog";
  }
  instantTop(state.editor.returnScroll);
  const focusTarget = nextView === "detail" ? "#edit-post-button" : nextView === "drafts" ? "#close-drafts-button" : "#new-post-button";
  document.querySelector(focusTarget).focus({preventScroll:true});
  return true;
}

const deleteCurrentDraft = async () => {
  const id = state.editor.currentDraftId;
  if (!id) return;
  if (!window.confirm("仅删除本地草稿，不会删除 GitHub 中已发布的文章。确定删除吗？")) return;

  clearDraftSaveTimer();
  try {
    await removeDraft(id);
  } catch {
    setEditorStatus("删除本地草稿失败，请稍后重试。", "error");
    if (state.editor.draftPending) scheduleDraftSave();
    return;
  }
  releaseEditorImageUrls();
  state.editor.dirty = false;
  state.editor.draftPending = false;
  await closeEditor({ force: true, skipDraftSave: true });
};

const showSyncToast = (result) => {
  document.querySelector("#blog-sync-toast")?.remove();
  const toast = document.createElement("div");
  toast.id = "blog-sync-toast";
  toast.className = "blog-sync-toast";
  toast.setAttribute("role", "status");
  toast.innerHTML = `
    <strong>已同步到 GitHub${result.keptDraft ? "，请在草稿箱清理旧草稿" : ""}</strong>
    ${result.commitUrl ? `<a href="${escapeText(result.commitUrl)}" target="_blank" rel="noreferrer">查看 commit ↗</a>` : ""}
  `;
  document.body.append(toast);
  window.setTimeout(() => toast.classList.add("is-visible"), 20);
  window.setTimeout(() => {
    toast.classList.remove("is-visible");
    window.setTimeout(() => toast.remove(), 220);
  }, 4800);
};

const saveEditorPost = async () => {
  if (!canEditPosts() || state.editor.loading || state.editor.loadFailed || state.editor.draftConflict || state.editor.saving || state.editor.imageBusy) return;

  const post = collectEditorPost();
  const validationMessage = validateEditorPost(post);
  if (validationMessage) {
    setEditorStatus(validationMessage, "error");
    if (!post.title) document.querySelector("#post-title-input").focus();
    else if (!post.module) {
      expand("toggle-post-info",true);
      document.querySelector("#post-module-input").focus();
    } else if (!post.content.trim()) switchPane(false,true);
    else expand("post-image-summary",true);
    return;
  }

  if (state.editor.assetDeletes.length &&
      !window.confirm(`本次同步将从仓库移除 ${state.editor.assetDeletes.length} 张配图。确定同步吗？`)) return;
  state.editor.saving = true;
  setEditorStatus("正在同步到 GitHub…");
  syncEditorBusy();

  try {
    if (state.editor.draftPending && !await saveCurrentDraft({ silent:true, beforeSync:true })) return;
    await writingDraft;
    const result = await pushRemotePost(state.auth.config, {
      post,
      originalFile: state.editor.originalFile,
      base: {
        indexSha: state.editor.indexSha,
        postSha: state.editor.postSha
      },
      assets: {
        upserts: state.editor.assetUpserts.map(({ path, mimeType, content, size, alt }) => ({ path, mimeType, content, size, alt })),
        deletes: state.editor.assetDeletes.map((item) => normalizeAssetDelete(item).path)
      }
    });

    state.posts = Array.isArray(result.posts) ? result.posts : state.posts;
    state.activeFile = result.post?.file || post.file;
    clearDraftSaveTimer();
    releaseEditorImageUrls();
    let keptDraft = false;
    try {
      await removeDraft(state.editor.currentDraftId);
    } catch {
      keptDraft = true;
    }
    state.editor.dirty = false;
    state.editor.draftPending = false;
    state.editor.currentDraftId = "";
    state.editor.indexSha = String(result.indexSha || "");
    state.editor.postSha = String(result.postSha || "");
    renderCatalog();
    await visitPost(result.post, result.post?.content || post.content);
    showSyncToast({...result,keptDraft});
  } catch (error) {
    if (error.status === 409) {
      state.editor.draftConflict = true;
      showRecovery("远端版本已变化。你的内容没有覆盖远端，可以继续写作。");
      if (await saveCurrentDraft({silent:true,beforeSync:true})) setEditorStatus("本地草稿已保留");
    } else setEditorStatus(`同步失败，${error.message}。可以稍后重试。`, "error");
  } finally {
    state.editor.saving = false;
    syncEditorBusy();
  }
};

const setupInteractions = () => {
  search.addEventListener("input", renderCatalog);
  document.querySelector("#blog-catalog")?.addEventListener("click", async (event) => {
    if (!plainClick(event)) return;
    const target = event.target.closest(".catalog-post-btn");
    const post = target && state.posts.find(item => item.file === target.dataset.file);
    if (!post) return;
    event.preventDefault();
    await visitPost(post);
  });

  window.addEventListener("popstate", async () => {
    if (state.view === "editor" && !await closeEditor()) {
      history.forward();
      return;
    }
    const file = new URL(location.href).searchParams.get("post");
    if (file && state.posts.some(item => item.file === file)) {
      if (state.view === "detail" && state.activeFile === file) locateSection(document.querySelector("#blog-content"));
      else await openPost(file);
    } else showCatalog();
  });
  const navLink = document.querySelector(".site-nav .is-current");
  navLink.href = blogUrl();
  navLink.addEventListener("click", backToCatalog);
  document.querySelector("#back-to-catalog")?.addEventListener("click", backToCatalog);
  document.querySelector("#open-drafts-button")?.addEventListener("click", showDrafts);
  document.querySelector("#close-drafts-button")?.addEventListener("click", backToCatalog);
  document.querySelector("#new-post-button")?.addEventListener("click", () => openEditor("new"));
  document.querySelector("#edit-post-button")?.addEventListener("click", () => openEditor("edit"));
  document.querySelector("#close-post-editor")?.addEventListener("click", () => closeEditor());
  document.querySelector("#delete-current-draft")?.addEventListener("click", deleteCurrentDraft);
  document.querySelector("#save-post-button")?.addEventListener("click", saveEditorPost);
  document.querySelector("#save-local-post").addEventListener("click", () => saveCurrentDraft());
  document.querySelector("#check-remote").addEventListener("click", checkRemote);
  document.querySelector("#accept-remote-base").addEventListener("click", acceptRemoteBase);
  document.querySelector("#show-source").addEventListener("click", () => switchPane(false,true));
  document.querySelector("#show-preview").addEventListener("click", () => switchPane(true,true));
  for (const id of ["post-image-summary","toggle-post-info"]) {
    document.getElementById(id).addEventListener("click",event => {
      expand(id,event.currentTarget.getAttribute("aria-expanded") !== "true");
    });
  }
  document.querySelector("#insert-post-image")?.addEventListener("click", () => {
    document.querySelector("#post-image-input")?.click();
  });
  document.querySelector("#post-image-input")?.addEventListener("change", (event) => {
    handlePostImageSelection(event.target.files);
  });
  document.querySelector("#post-image-list")?.addEventListener("click", (event) => {
    const target = event.target instanceof HTMLElement ? event.target.closest("[data-image-action]") : null;
    if (!target) return;
    if (target.dataset.imageAction === "remove") removeEditorImage(Number(target.closest("[data-image-index]")?.dataset.imageIndex));
    if (target.dataset.imageAction === "restore") restoreDeletedImage(Number(target.dataset.deleteIndex));
    if (target.dataset.imageAction === "insert-pending") insertPendingImage(Number(target.dataset.assetIndex));
    if (target.dataset.imageAction === "remove-pending") removePendingImage(Number(target.dataset.assetIndex));
  });

  document.querySelector("#post-drafts-list")?.addEventListener("click", async (event) => {
    const target = event.target instanceof HTMLElement ? event.target.closest("[data-draft-action]") : null;
    const row = target?.closest(".post-draft-row");
    const draft = state.drafts.find((item) => item.id === row?.dataset.draftId);
    if (!target || !draft) return;

    if (target.dataset.draftAction === "open") {
      await openEditor(draft.mode === "edit" ? "edit" : "new", { draft, returnView: "drafts" });
      return;
    }
    if (target.dataset.draftAction === "delete") {
      const title = String(draft.post?.title || "").trim() || "未命名草稿";
      if (window.confirm(`确定删除草稿“${title}”吗？此操作不会影响 GitHub 中已发布的文章。`)) {
        try {
          await removeDraft(draft.id);
        } catch {
          document.querySelector("#drafts-meta").textContent = "删除失败，请稍后重试。";
        }
      }
    }
  });

  document.querySelector("#toggle-right-rail")?.addEventListener("click", () => {
    setTocCollapsed(!state.tocCollapsed);
    document.querySelector("#toc-bookmark").focus({preventScroll:true});
  });
  document.querySelector("#toc-bookmark")?.addEventListener("click", () => {
    setTocCollapsed(false);
    document.querySelector("#toggle-right-rail").focus({preventScroll:true});
    const current = document.querySelector(".toc-link.is-active");
    if (current) current.parentElement.scrollTop = current.offsetTop-100;
  });
  document.addEventListener("pointerdown",event => {
    if (state.view === "detail" && narrow.matches && !state.tocCollapsed && !event.target.closest(".blog-rail-column")) {
      setTocCollapsed(true);
    }
  });
  narrow.addEventListener("change",() => setTocCollapsed(narrow.matches));
  document.querySelector("#scroll-top-right")?.addEventListener("click", () => {
    const button = document.querySelector("#scroll-top-right");
    button?.classList.remove("is-jumping");
    window.requestAnimationFrame(() => button?.classList.add("is-jumping"));
    history.replaceState(history.state,"",location.pathname+location.search);
    document.querySelector("#blog-meta h1")?.focus({preventScroll:true});
    window.scrollTo({ top: 0, behavior: reduced.matches ? "instant" : "smooth" });
  });

  const form = document.querySelector("#post-editor-form");
  form?.addEventListener("input", (event) => {
    const target = event.target;
    if (target?.id === "post-image-input") return;
    markEditorChanged({ preview: target?.id === "post-content-input" });
  });
  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    saveCurrentDraft();
  });

  window.addEventListener("scroll", syncReadingProgress, { passive: true });
  window.addEventListener("resize", syncReadingProgress);
  window.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.isComposing || document.querySelector("#site-user-trigger[aria-expanded=true]")) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s" && state.view === "editor") {
      event.preventDefault();
      if (!event.repeat) saveCurrentDraft();
      return;
    }
    if (event.key === "Escape") {
      if (state.view === "editor") {
        closeEditor();
      } else if (state.view === "detail" && !state.tocCollapsed) {
        setTocCollapsed(true);
        document.querySelector("#toc-bookmark").focus({preventScroll:true});
      }
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.view === "editor" && state.editor.draftPending) saveCurrentDraft();
  });
  window.addEventListener("beforeunload", (event) => {
    if (!state.editor.draftPending) return;
    event.preventDefault();
    event.returnValue = "";
  });
};

const loadBlogPage = async () => {
  const catalogRoot = document.querySelector("#blog-catalog");
  const contentRoot = document.querySelector("#blog-content");
  const meta = document.querySelector("#blog-meta");

  try {
    const response = await fetch("./content/posts/index.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.posts = await response.json();
    search.disabled = false;
    renderCatalog();
    fillModuleOptions();
    setTocCollapsed(state.tocCollapsed);

    if (state.activeFile && state.posts.some((post) => post.file === state.activeFile)) {
      await openPost(state.activeFile);
    } else {
      showCatalog();
    }
  } catch {
    if (meta) meta.innerHTML = '<p class="empty">无法读取文章信息。</p>';
    if (contentRoot) contentRoot.innerHTML = '<p class="empty">无法展示文章内容。</p>';
    showCatalog();
    if (catalogRoot) {
      catalogRoot.innerHTML = '<p class="empty" role="alert">文章目录加载失败。</p><button type="button" class="btn btn-sub">重新加载</button>';
      catalogRoot.querySelector("button").onclick = loadBlogPage;
      document.querySelector("#blog-catalog-meta").textContent = "暂时无法获取文章";
      search.disabled = true;
    }
  }
};

setView(state.view);
setupInteractions();
loadBlogPage();
initSiteHeaderAuth({
  onSessionChange: ({ config, session }) => {
    state.auth = { config, session };
    syncOwnerActions();
    if (canEditPosts()) refreshDrafts();
  }
}).then(({ config, session }) => {
  state.auth = { config, session };
  syncOwnerActions();
  if (canEditPosts()) refreshDrafts();
});
