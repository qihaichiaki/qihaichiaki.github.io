// 标题和摘要只占一行的一部分，按实际文字位置减光，把留白留给星点。
// 文本范围用文档坐标分段缓存。滚动时仅移动取样位置，不重新测量排版。
const band = 72;
const falloff = 30;
const smooth = x => x*x*(3-2*x);

export function readingSpace(main, invalidate) {
  const journal = main.matches(".journal");
  const blog = main.matches(".blog-page-main");
  const lines = new Map(), sticky = [];
  const space = {reading:false, left:0, right:0, scroll:0, start:0, light, refresh, dispose};
  let dirty = true;
  function change() {
    dirty = true;
    invalidate();
  }
  function reserve(r, dim = 1, pad = 4) {
    if (!r.width || !r.height) return;
    const y = space.scroll;
    const rect = {left:r.left-pad, right:r.right+pad, top:r.top+y-pad, bottom:r.bottom+y+pad, dim};
    const first = Math.floor((rect.top-falloff)/band);
    const last = Math.floor((rect.bottom+falloff)/band);
    for (let i=first; i<=last; i++) {
      if (!lines.has(i)) lines.set(i, []);
      lines.get(i).push(rect);
    }
  }
  function measure() {
    dirty = false;
    lines.clear();
    sticky.length = 0;
    const view = main.dataset.view;
    space.reading = blog && (view === "detail" || view === "editor");
    const area = space.reading && main.querySelector(view === "detail" ? ".blog-detail-view" : ".blog-editor-view");
    const rect = (area || main).getBoundingClientRect();
    space.start = journal ? rect.top+space.scroll : 0;
    space.left = rect.left;
    space.right = rect.right;

    const selectors = journal ? ".spread,footer"
      : blog ? (space.reading ? ".blog-detail-toolbar" : ".catalog-head,.catalog-tools,.catalog-module,.drafts-head")
      : ".tasks-shell-head,.task-notice,#task-review,#task-local,.admin-shell-head,#admin-access,.admin-feedback";
    const range = document.createRange();
    for (const block of main.querySelectorAll(selectors)) {
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (!walker.currentNode.nodeValue.trim()) continue;
        range.selectNodeContents(walker.currentNode);
        for (const r of range.getClientRects()) reserve(r);
      }
    }
    for (const item of main.querySelectorAll(".catalog-search,.blog-back-link,.catalog-post-arrow,.spread a > svg")) {
      reserve(item.getBoundingClientRect(), 1, 0);
    }
    for (const column of main.querySelectorAll(".task-column")) reserve(column.getBoundingClientRect(), .74, -14);

    // 分类标题会吸附到页眉下方，沿该分类的整个纵向范围为它留出空间。
    if (view === "catalog") for (const title of main.querySelectorAll(".catalog-module-head")) {
      if (getComputedStyle(title).position !== "sticky") continue;
      const r = title.getBoundingClientRect(), section = title.parentElement.getBoundingClientRect();
      sticky.push({left:r.left, right:r.right, top:section.top+space.scroll, bottom:section.bottom+space.scroll});
    }
    // 页面正文和编辑器按整张纸处理，避免测量长文里的每个段落。
    if (area) {
      const paper = view === "detail" ? area.querySelector(".blog-article-wrap") : area;
      if (paper) reserve(paper.getBoundingClientRect(), .97, -14);
    }
  }
  function refresh() {
    space.scroll = scrollY;
    if (dirty) measure();
  }
  function light(x, y) {
    const dy = y+space.scroll;
    const row = lines.get(Math.floor(dy/band));
    let shade = 0;
    if (row) for (const r of row) {
      const u = Math.max(0, r.left-x, x-r.right), v = Math.max(0, r.top-dy, dy-r.bottom);
      const d = u*u+v*v;
      if (d < falloff*falloff) shade = Math.max(shade, r.dim*(1-smooth(Math.sqrt(d)/falloff)));
    }
    if (y<165) for (const r of sticky) {
      if (dy>=r.top && dy<=r.bottom && x>r.left-6 && x<r.right+6) {
        shade = Math.max(shade, 1-smooth(Math.max(0, (y-129)/36)));
      }
    }
    const edge = journal ? smooth(Math.max(0,Math.min(1,(dy-space.start)/92))) : 1;
    return edge*(1-.981*shade);
  }

  const size = window.ResizeObserver && new ResizeObserver(change);
  size?.observe(main);
  const content = new MutationObserver(change);
  if (blog) {
    content.observe(main, {attributes:true, attributeFilter:["data-view"]});
    const catalog = main.querySelector("#blog-catalog");
    if (catalog) content.observe(catalog, {childList:true});
  } else {
    content.observe(main, {subtree:true, childList:true});
  }
  function entered(e) {
    if (e.target.matches(".reveal") && e.propertyName === "transform") change();
  }
  document.fonts?.addEventListener("loadingdone", change);
  window.addEventListener("resize", change);
  main.addEventListener("transitionend", entered);
  function dispose() {
    size?.disconnect();
    content.disconnect();
    document.fonts?.removeEventListener("loadingdone", change);
    window.removeEventListener("resize", change);
    main.removeEventListener("transitionend", entered);
  }
  return space;
}
