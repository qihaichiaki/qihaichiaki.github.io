import { icon } from "../lib/icons.js";
import { normalizeBoard } from "../lib/tasksModel.js";

const escapeText = value => String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");

function heading(label, title, link, text, external = false) {
  return `<header class="spread-head">
    <div><p class="section-tag" lang="en">${label}</p><h2>${title}</h2></div>
    <a href="${link}" ${external ? 'target="_blank" rel="noreferrer"' : ""}>${text} ${icon(external ? "external" : "arrowRight")}</a>
  </header>`;
}

export function homeFeed() {
  return `<div class="journal">
    <canvas aria-hidden="true" class="journal-sky"></canvas>
    <section id="task-board-preview-section" class="spread reveal">
      ${heading("CURRENT","近况","./tasks.html","全部任务")}
      <div id="home-task-board-preview" class="task-digest"><p>正在读取近况…</p></div>
    </section>
    <section id="works" class="spread reveal">
      ${heading("GITHUB","代码与收藏","https://github.com/qihaichiaki","GitHub 主页",true)}
      <div class="activity">
        <section id="commits"><h3>${icon("branch")}最近提交</h3><div id="recent-works"></div></section>
        <section id="stars"><h3>${icon("star")}最近收藏</h3><div id="recent-stars"></div></section>
        <div id="activity-notice" hidden></div>
      </div>
    </section>
    <section id="posts" class="spread reveal">
      ${heading("WRITING","最近的文章","./blog.html","全部文章")}
      <div id="recent-posts"><p>正在读取文章…</p></div>
    </section>
    <footer id="contact"><a class="brand" href="#top">qihai</a>
      <a href="https://github.com/qihaichiaki" target="_blank" rel="noreferrer">GitHub ${icon("external")}</a>
      <a href="#top">回到顶部 ${icon("up")}</a>
    </footer>
  </div>`;
}

export function renderTaskPreview(board) {
  const {tasks,columns} = normalizeBoard(board);
  const lookup = new Map(tasks.map(task=>[task.id,task]));
  const [backlog,active,done] = columns;
  const current = lookup.get(active.taskIds[0]);
  const focus = current || lookup.get(backlog.taskIds[0]) || lookup.get(done.taskIds[0]);
  const status = current ? active : backlog.taskIds.length ? backlog : done;
  document.querySelector(".current-title").textContent = focus
    ? (current ? "" : status.title+" · ") + focus.title : "任务板";
  const root = document.querySelector("#home-task-board-preview");
  if (!focus) {
    root.textContent = "暂时没有任务。";
    return;
  }
  const description = focus.description.split("\n").filter(Boolean)
    .map(line => line.replace(/^\s*[-*]\s+/,"")).join(" · ");
  const completed = done.taskIds.filter(id => id !== focus.id).slice(0,2);
  root.innerHTML = `<div class="in-focus">
    <div class="phase" data-phase="${status.id}">${status.title}</div>
    <h3>${escapeText(focus.title)}</h3>
    ${description ? `<p>${escapeText(description)}</p>` : ""}
  </div>
  <div class="summary">
    <dl>${columns.map(col=>`<div data-phase="${col.id}"><dt>${col.title}</dt><dd>${col.taskIds.length}</dd></div>`).join("")}</dl>
    ${completed.map(id=>`<p>${icon("check")}${escapeText(lookup.get(id).title)}</p>`).join("")}
  </div>`;
}

export function renderRecentPosts(posts) {
  const root = document.querySelector("#recent-posts");
  const url = post => "./blog.html?post="+encodeURIComponent(post.file);
  const note = posts.find(p => p.title === "随记") || posts.find(p=>p.module === "杂记");
  if (note) document.querySelector("#read-notes").href = url(note);
  else document.querySelector("#read-notes").textContent = "读博客";
  if (!posts.length) {
    root.textContent = "暂时没有文章。";
    return;
  }
  root.innerHTML = posts.slice(0,3).map(post => {
    const date = String(post.updatedAt || post.createdAt || post.date || "").slice(0,10);
    return `<a class="writing-row" href="${url(post)}">
      <time>${escapeText(date.replaceAll("-","."))}</time>
      <div><strong>${escapeText(post.title)}</strong>${post.summary ? `<p>${escapeText(post.summary)}</p>` : ""}</div>
      <span>${escapeText(post.module || "杂记")}</span>${icon("arrowRight")}
    </a>`;
  }).join("");
}

export function renderRepositories(target,items,note) {
  const rows = items.map(item => {
    const [owner,repo] = String(item.name).split("/");
    const href = "https://github.com/"+encodeURIComponent(owner)+"/"+encodeURIComponent(repo);
    return `<a class="activity-row" href="${href}" target="_blank" rel="noreferrer">
        <div><strong><span>${escapeText(owner)} / </span>${escapeText(repo)}</strong>
          <p>${escapeText(item.text)}</p></div>${icon("external")}
      </a>`;
  });
  target.innerHTML = rows.join("") + (note ? `<p class="source-time">${escapeText(note)}</p>` : "");
}
