import { icon } from "../lib/icons.js";

export const tasksPage = () => `
  <main id="top" class="tasks-page-main">
    <section class="tasks-workspace" aria-labelledby="board-title">
      <div class="tasks-shell">
        <header class="tasks-shell-head">
          <div class="tasks-shell-copy">
            <p class="section-tag">TASK BOARD</p>
            <h1 id="board-title" class="tasks-page-title" tabindex="-1">任务板</h1>
          </div>
          <div class="tasks-shell-actions">
            <div id="tasks-board-meta" class="tasks-board-meta"></div>
            <button id="task-sync-button" class="btn btn-main" type="button" hidden>同步到 GitHub</button>
            <button id="task-reload-button" class="btn btn-sub" type="button" hidden>重新获取</button>
          </div>
        </header>
        <div id="tasks-alert" class="task-notice" role="status">正在读取任务板…</div>
        <div id="tasks-storage-error" class="task-notice" role="alert" hidden></div>
        <div id="task-review" hidden></div>
        <details id="task-local" hidden>
          <summary>核对本机修改</summary>
          <div id="task-local-items"></div>
          <button id="task-discard-button" type="button" class="task-text-btn">放弃全部本机修改</button>
        </details>
        <div id="tasks-board-columns" class="tasks-board-columns"></div>
      </div>
    </section>
  </main>
`;

export const escapeText = value => String(value ?? "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

const dateFormat = new Intl.DateTimeFormat("zh-CN", {year:"numeric", month:"2-digit", day:"2-digit"});
export function formatDate(iso) {
  const date = new Date(iso);
  return isNaN(date.getTime()) ? "" : dateFormat.format(date);
}

const tool = (action, symbol, label, options = "") => `
  <button type="button" class="task-card-icon" data-action="${action}" ${options}
    title="${escapeText(label)}" aria-label="${escapeText(label)}">${icon(symbol)}</button>`;

function cardEditor(task, applied, dirty) {
  return `
    <div class="task-card-head">
      <span class="task-draft-label">${dirty ? "未应用" : "编辑任务"}</span>
      ${tool("close-task-editor", "close", "取消编辑")}
    </div>
    <input class="task-title-input" data-field="title" type="text" value="${escapeText(task.title)}"
      aria-label="任务标题" placeholder="任务标题" maxlength="120" required />
    <textarea class="task-desc-input" data-field="description" rows="4"
      placeholder="补充任务说明" aria-label="任务说明">${escapeText(task.description)}</textarea>
    <input class="task-tags-input" data-field="tags" type="text" value="${escapeText(task.tags.join(", "))}"
      aria-label="任务标签，用逗号分隔" placeholder="标签，用逗号分隔" />
    <div class="task-editor-footer">
      ${applied ? tool("delete-task", "trash", "删除任务") : ""}
      <button type="button" data-action="apply-task" class="btn btn-main" aria-label="应用任务">${icon("check")}应用</button>
    </div>`;
}

function description(text) {
  if (!text) return "";
  const lines = text.split("\n");
  if (lines.every(line => /^\s*[-*]\s+/.test(line))) {
    return `<ul class="task-notes">${lines.map(line => `<li>${escapeText(line.replace(/^\s*[-*]\s+/, ""))}</li>`).join("")}</ul>`;
  }
  return `<p>${escapeText(text)}</p>`;
}

function cardTools(label) {
  return `
    <div class="task-card-tools">
      ${tool("edit-task", "edit", "编辑任务 " + label)}
      <button type="button" class="task-drag-handle" data-action="move-task" aria-expanded="false"
        title="拖动或用方向键移动，点击选择方向" aria-label="移动任务 ${escapeText(label)}，可用方向键"
        draggable="true">${icon("grip")}</button>
    </div>`;
}

function taskTags(tags) {
  return tags.length ? `<span class="task-tags">${tags.map(tag =>
    `<span class="task-chip">${escapeText(tag)}</span>`).join("")}</span>` : "";
}

function cardContent(task, editable) {
  return `
    <div class="task-card-head">
      <time class="task-card-date" datetime="${escapeText(task.updatedAt)}">${formatDate(task.updatedAt)}</time>
      ${editable ? cardTools(task.title) : ""}
    </div>
    <h3>${escapeText(task.title)}</h3>
    ${description(task.description)}
    ${taskTags(task.tags)}`;
}

function completedTask(task, editable, expanded) {
  const date = formatDate(task.updatedAt);
  const updated = date ? `<time class="task-card-date" datetime="${escapeText(task.updatedAt)}">更新于 ${date}</time>` : "";
  const heading = `<h3 class="done-heading">
    <span class="done-mark">${icon("check")}</span>
    <span class="done-label"><span>${escapeText(task.title)}</span>${taskTags(task.tags)}</span>
    ${task.description ? icon("down") : ""}
  </h3>`;
  const content = task.description ? `
    <details class="done-details"${expanded ? " open" : ""}>
      <summary>${heading}</summary>
      <div class="done-note">${description(task.description)}${updated}</div>
    </details>` : heading + updated;
  return content + (editable ? cardTools(task.title) : "");
}

// 触屏不依赖原生 HTML 拖放，移动按钮也支持点选方向。
export function moveControls(column, columns, id) {
  const index = column.taskIds.indexOf(id);
  const actions = [
    ["ArrowLeft", "arrowLeft", "移至左栏", column === columns[0]],
    ["ArrowUp", "up", "上移一位", index === 0],
    ["ArrowDown", "down", "下移一位", index === column.taskIds.length-1],
    ["ArrowRight", "arrowRight", "移至右栏", column === columns.at(-1)]
  ];
  return `<div class="task-directions" role="group" aria-label="移动任务">
    ${actions.map(([action, symbol, label, disabled]) => tool(action, symbol, label, disabled ? "disabled" : "")).join("")}
  </div>`;
}

export function taskColumns(board, {editable, editing, applied, dirty, expandedDone}) {
  const tasks = new Map(board.tasks.map(task => [task.id, task]));
  return board.columns.map(column => {
    const done = column.id === "done";
    let notes = 0;
    const cards = column.taskIds.map(id => {
      const task = tasks.get(id);
      const open = editable && (editing.has(id) || dirty.has(id));
      if (done && !open && task.description) notes++;
      const content = open ? cardEditor(task, applied.has(id), dirty.has(id))
        : done ? completedTask(task, editable, expandedDone.has(id)) : cardContent(task, editable);
      return `
        <article class="task-card${open ? " is-editing" : done ? " is-done" : ""}" data-task-id="${escapeText(id)}"
          data-applied="${applied.has(id)}" data-column-id="${column.id}">
          ${content}
        </article>`;
    }).join("");
    return `
      <section class="task-column${!cards && !editable ? " is-vacant" : ""}" data-column-id="${column.id}">
        <header class="task-column-head">
          <h2>${column.title}</h2><span class="task-column-count">${column.taskIds.length}</span>
          ${notes > 1 ? `<button type="button" class="done-toggle-all">
            <span>展开全部</span><span>收起全部</span>
          </button>` : ""}
          ${editable ? `<button class="task-add-btn task-card-icon" type="button" data-column-id="${column.id}"
            aria-label="新增任务到${column.title}" title="新增任务到${column.title}">${icon("plus")}</button>`
            : notes > 1 ? "" : `<span class="task-column-caption" aria-hidden="true">${column.id.toUpperCase()}</span>`}
        </header>
        <div class="task-column-body" data-column-id="${column.id}">
          ${cards || '<p class="task-column-empty">暂无任务</p>'}
        </div>
      </section>`;
  }).join("");
}

export function localChanges(changes, dirtyCount) {
  const intro = dirtyCount ? `<p>${dirtyCount} 张卡片的草稿尚未应用。</p>` : "";
  return intro + changes.map(({id, type, task}) => `
    <div class="task-diff">
      <span>${type}</span><strong>${escapeText(task.title)}</strong>
      <button type="button" class="task-text-btn" data-undo="${escapeText(id)}"
        aria-label="撤销${type} ${escapeText(task.title)}">${icon("undo")}撤销${type === "删除" ? "删除" : ""}</button>
    </div>`).join("");
}

function version(board, id, source) {
  const task = board.tasks.find(t => t.id === id);
  if (!task) return `<strong>${source}</strong><p>无此任务</p>`;
  const col = board.columns.find(c => c.id === task.columnId);
  return `<strong>${source} · ${col.title} 第 ${col.taskIds.indexOf(id)+1} 项</strong>
    <div>${escapeText(task.title)}</div>${description(task.description)}
    ${task.tags.length ? `<small>${escapeText(task.tags.join(" · "))}</small>` : ""}`;
}

export function reviewChanges(local, incoming, changes, drafts) {
  const reviewIds = new Set(changes.map(c => c.id));
  const rows = changes.map(({id, type}, index) => `
    <fieldset class="task-review-choice" data-task-id="${escapeText(id)}">
      <legend>${type} · 选择要保留的版本</legend>
      <label><input type="radio" value="local" name="side-${index}" checked>
        <div>${version(local, id, "保留本机修改")}</div></label>
      <label><input type="radio" value="remote" name="side-${index}">
        <div>${version(incoming, id, "GitHub")}</div></label>
    </fieldset>`).join("");
  const notes = drafts.filter(c => !reviewIds.has(c.id)).map(({id}) =>
    `<div class="task-review-draft">${version(incoming,id,"草稿对应的 GitHub 版本")}</div>`).join("");
  return `<form id="task-merge">
    <h2 role="status">GitHub 任务板已更新，请核对差异</h2>
    <p>未修改的内容采用 GitHub 最新版本。草稿仍留在本机。${changes.length ? "确认后还需手动同步。" : ""}</p>
    ${rows}${notes}
    <button class="btn btn-main" type="submit">确认并更新本机任务板</button>
  </form>`;
}
