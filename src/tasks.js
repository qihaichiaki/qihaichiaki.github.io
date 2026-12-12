import { siteHeader } from "./components/siteHeader.js";
import {
  tasksPage, taskColumns, localChanges, reviewChanges, moveControls, formatDate
} from "./components/tasksPage.js";
import { initNebulaBackground } from "./lib/nebulaBackground.js";
import { initSiteHeaderAuth } from "./lib/siteHeaderAuth.js";
import { fetchRemoteBoard, hasRemoteApi, pushRemoteBoard } from "./lib/tasksApi.js";
import {
  createInitialBoard, createTask, deleteTask, moveTaskToPosition, normalizeBoard
} from "./lib/tasksModel.js";
import { loadTaskState, saveTaskState } from "./lib/tasksStore.js";
import { changesBetween, overlay, restoreBoards, applyCard, rebaseRemoval } from "./lib/tasksChanges.js";

const $ = id => document.getElementById(id);
$("app").innerHTML = siteHeader({homeHref:"./index.html#top", currentPage:"tasks"}) + tasksPage();
document.body.classList.add("tasks-page");
initNebulaBackground();

const root = $("tasks-board-columns");
const local = $("task-local");
const sync = $("task-sync-button");
const reload = $("task-reload-button");
const review = $("task-review");
const initial = createInitialBoard();
const state = {
  config:null, session:{}, ready:false,
  synced:initial, board:initial, draft:initial, baseSha:"",
  editing:new Set(), removed:new Map(), expandedDone:new Set(),
  pending:[], dirty:[], incoming:null, needsReview:false,
  busy:false, message:"", error:"", storageError:false, saving:false, locked:false,
  dragTaskId:"", dropPlaceholder:null
};
const remote = () => hasRemoteApi(state.config);
const editable = () => state.ready && !state.locked && (!remote() || (state.session.canEdit && state.session.verified));
const canDragTask = id => editable() && !state.busy && !state.editing.has(id) &&
  !state.dirty.some(c => c.id === id) && state.board.tasks.some(t => t.id === id);
const visible = () => editable() ? state.draft : state.incoming?.board || state.synced;
const cardFor = id => Array.from(root.querySelectorAll(".task-card")).find(card => card.dataset.taskId === id);
const findTask = (board,id) => board.tasks.find(task => task.id === id);
const focusCard = (id, selector = "[data-action=edit-task]") => {
  (cardFor(id)?.querySelector(selector) || $("board-title")).focus();
};

function refresh() {
  state.dirty = changesBetween(state.board, state.draft);
  state.pending = changesBetween(state.synced, state.board);
}

let lastSave = null;
let releaseLock;
// 一个 API 源只允许一个标签页写本机副本。不支持 Web Locks 时，存储事务会检查版本。
function acquireLock(base) {
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise(resolve => {
    navigator.locks.request("qihai-tasks:"+base, {ifAvailable:true}, lock => {
      resolve(!!lock);
      if (lock) return new Promise(release => { releaseLock = release; });
    }).catch(() => resolve(true));
  });
}

function unlock() {
  releaseLock?.();
  releaseLock = null;
}

async function persist() {
  if (!editable()) return;
  state.saving = true;
  const saving = saveTaskState({
    board:state.draft,
    meta:{
      schema:2, appliedBoard:state.board, syncedBoard:state.synced, baseSha:state.baseSha,
      needsReview:state.needsReview, removed:Array.from(state.removed.values()),
      hasDraft:!!state.dirty.length, pendingSync:!!state.pending.length && remote(),
      configApiBase:state.config.apiBaseUrl || ""
    }
  });
  lastSave = saving;
  let issue = "";
  try {
    await saving;
  } catch (error) {
    issue = error?.message === "TASK_BOARD_CHANGED"
      ? "另一标签页更新了本机任务板。为避免覆盖，本页修改尚未保存。请复制本页修改后刷新。"
      : "无法在本机保存。请先复制修改内容，再检查浏览器的存储空间。";
  }
  if (lastSave !== saving) return;
  state.saving = false;
  state.storageError = !!issue;
  $("tasks-storage-error").hidden = !issue;
  $("tasks-storage-error").textContent = issue;
  renderTopBar();
}

function renderTopBar() {
  const meta = $("tasks-board-meta"), alert = $("tasks-alert");
  const pending = remote() && editable() && state.pending.length > 0;
  const unavailable = remote() && (state.needsReview || navigator.onLine === false);
  const update = formatDate(visible().updatedAt);
  const saved = !remote() ? "仅保存在本机" : !editable() && state.session.authenticated
    ? "只读" : update ? "更新于 " + update : "";
  meta.textContent = pending ? (state.dirty.length && !state.incoming ? "仅同步已应用的修改" : "") : saved;
  meta.hidden = !meta.textContent;
  sync.hidden = !pending || !!state.incoming;
  sync.disabled = state.busy || unavailable || state.storageError;
  sync.textContent = "同步 " + state.pending.length + " 项到 GitHub";
  reload.hidden = !state.locked && (!state.needsReview || !!state.incoming);
  reload.textContent = state.locked ? "重新打开" : "重新获取";
  reload.disabled = state.busy || (!state.locked && navigator.onLine === false);
  alert.textContent = state.locked ? "另一标签页正在使用任务板。本页只读，请关闭另一页后重新打开以继续编辑。"
    : state.error || (unavailable && !state.incoming ? "暂时离线，可联网后继续。" : state.message);
  alert.hidden = !alert.textContent;
  alert.classList.toggle("has-error", !!state.error);
  for (const element of [root, local, review]) {
    element.inert = !!state.busy;
    element.setAttribute("aria-busy", String(!!state.busy));
  }
}

function renderLocal(expand = false) {
  local.hidden = !editable() || !remote() || !(state.pending.length || state.dirty.length);
  $("task-local-items").innerHTML = local.hidden ? "" : localChanges(state.pending, state.dirty.length);
  local.querySelector("summary").textContent = state.pending.length ? "核对本机修改" : "管理本机草稿";
  if (expand) local.open = true;
  if (local.hidden) local.open = false;
}

function renderReview() {
  // 编辑其他卡片时，记住已选的远端版本。
  const choices = new Set(Array.from(review.querySelectorAll('input[value="remote"]:checked'),
    radio => radio.closest("fieldset").dataset.taskId));
  review.hidden = !state.incoming || !editable();
  if (review.hidden) {
    review.replaceChildren();
    return;
  }
  const latest = state.incoming.board;
  const candidate = overlay(latest, state.board, state.pending);
  const remoteChanges = new Set(changesBetween(state.synced, latest).map(c => c.id));
  const affected = state.dirty.filter(c => remoteChanges.has(c.id));
  review.innerHTML = reviewChanges(candidate, latest, state.pending, affected);
  for (const row of review.querySelectorAll("fieldset")) {
    if (choices.has(row.dataset.taskId)) row.querySelector('input[value="remote"]').checked = true;
  }
}

function renderBoard(expand = false) {
  clearDragArtifacts();
  refresh();
  renderTopBar();
  renderLocal(expand);
  renderReview();
  const scroll = Array.from(root.querySelectorAll(".task-column-body"), el => el.scrollTop);
  root.innerHTML = taskColumns(visible(), {
    editable:editable(), editing:state.editing, expandedDone:state.expandedDone,
    applied:new Set(state.board.tasks.map(t => t.id)), dirty:new Set(state.dirty.map(c => c.id))
  });
  root.querySelectorAll(".task-column-body").forEach((el,i) => el.scrollTop = scroll[i] || 0);
}

// 仅把未应用的卡片叠在新版本上，更新另一张卡时不触碰这些草稿。
function replaceApplied(board, omitId) {
  state.draft = overlay(board, state.draft, state.dirty.filter(c => c.id !== omitId));
  state.board = board;
}

function changed(expand = false) {
  state.message = "";
  renderBoard(expand);
  persist();
}

function openEditor(id, select = false) {
  state.editing.add(id);
  renderBoard();
  focusCard(id, ".task-title-input");
  if (select) cardFor(id).querySelector(".task-title-input").select();
}

function addCard(columnId) {
  const created = createTask(state.board, columnId);
  const id = created.tasks.at(-1).id;
  state.draft = overlay(state.draft, created, [{id}]);
  openEditor(id, true);
  persist();
}

function onInput(element) {
  state.message = "";
  const id = element.closest(".task-card").dataset.taskId;
  const field = element.dataset.field;
  const value = field === "tags" ? element.value.split(/[,，]/).map(item => item.trim()).filter(Boolean) : element.value;
  if (field === "title") element.setCustomValidity("");
  state.draft = {...state.draft, tasks:state.draft.tasks.map(task => task.id === id ? {...task, [field]:value} : task)};
  refresh();
  cardFor(id).querySelector(".task-draft-label").textContent = state.dirty.some(c => c.id === id) ? "未应用" : "编辑任务";
  renderTopBar();
  renderLocal();
  persist();
}

function applyTask(id) {
  const input = cardFor(id).querySelector(".task-title-input");
  if (!input.value.trim()) {
    input.setCustomValidity("请填写任务标题");
    input.reportValidity();
    return;
  }
  if (state.dirty.some(c => c.id === id)) replaceApplied(applyCard(state.board, state.draft, id), id);
  state.editing.delete(id);
  changed();
  focusCard(id);
}

function discardDraft(id) {
  const task = findTask(state.draft,id);
  if (state.dirty.some(c => c.id === id) && !confirm("放弃「" + (task.title || "新任务") + "」未应用的草稿吗？")) return;
  state.editing.delete(id);
  replaceApplied(state.board, id);
  changed();
  if (cardFor(id)) focusCard(id);
  else root.querySelector('.task-add-btn[data-column-id="' + task.columnId + '"]').focus();
}

function removeCard(id) {
  const task = findTask(state.draft,id);
  const applied = findTask(state.board,id);
  if (!applied) return;
  const note = remote() ? "同步后，GitHub 上的这张卡片也会删除。" : "删除后无法恢复。";
  if (!confirm("删除「" + (task.title || applied.title) + "」及其草稿吗？" + note)) return;
  if (remote() && findTask(state.synced,id)) {
    // 撤销删除时，恢复删除前的已应用值、位置以及这张卡自身尚未应用的输入。
    const column = state.board.columns.find(c => c.id === applied.columnId);
    const order = column.taskIds.slice();
    // 同一列连续删除时，把前面被移走的锚点补回，允许按任意顺序撤销。
    for (const old of state.removed.values()) {
      if (old.applied.columnId !== applied.columnId) continue;
      const after = old.order.slice(old.order.indexOf(old.id)+1).find(key => order.includes(key));
      order.splice(after ? order.indexOf(after) : order.length,0,old.id);
    }
    const moved = state.pending.some(change => change.id === id && change.moved);
    state.removed.set(id, {id, applied, draft:task, order, moved});
  }
  state.editing.delete(id);
  replaceApplied(deleteTask(state.board,id), id);
  changed(true);
  const undo = Array.from(local.querySelectorAll("[data-undo]")).find(btn => btn.dataset.undo === id);
  (undo || root.querySelector('.task-add-btn[data-column-id="' + task.columnId + '"]')).focus();
}

function undo(id) {
  const change = state.pending.find(c => c.id === id);
  if (!change) return;
  const saved = state.removed.get(id);
  if (saved) {
    const {applied, draft, order} = saved;
    const source = {tasks:[applied], columns:state.board.columns.map(c =>
      c.id === applied.columnId ? {...c, taskIds:order} : c)};
    const entry = [{id, moved:true}];
    replaceApplied(overlay(state.board, source, entry));
    state.draft = overlay(state.draft, {tasks:[draft], columns:source.columns}, [{id}]);
    state.removed.delete(id);
  } else {
    if (change.type !== "删除" && !confirm("撤销「" + change.task.title + "」已应用的修改吗？未应用的草稿会保留。")) return;
    const entry = [{id, moved:!!change.moved}];
    replaceApplied(overlay(state.board, state.synced, entry));
  }
  // 撤销删除后直接展示恢复的内容，便于核对同步期间更新过的说明。
  if (change.type === "删除" && findTask(state.board,id)?.columnId === "done") state.expandedDone.add(id);
  changed();
  if (cardFor(id)) focusCard(id, ".task-title-input,[data-action=edit-task]");
  else $("board-title").focus();
}

function moveAppliedTask(id,columnId,index) {
  if (!canDragTask(id)) return;
  replaceApplied(moveTaskToPosition(state.board,id,columnId,index));
  changed();
  focusCard(id, ".task-drag-handle");
}

function moveByKey(id, key) {
  if (!canDragTask(id)) return;
  const columns = state.board.columns;
  const col = columns.findIndex(c => c.taskIds.includes(id));
  const row = columns[col].taskIds.indexOf(id);
  const next = columns[col + (key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0)];
  if (!next) return;
  const pos = row + (key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0);
  if (pos < 0 || (next === columns[col] && pos >= next.taskIds.length)) return;
  moveAppliedTask(id, next.id, Math.min(pos,next.taskIds.length));
}

function toggleMove(id) {
  const card = cardFor(id);
  const open = !!card.querySelector(".task-directions");
  root.querySelectorAll(".task-directions").forEach(el => el.remove());
  root.querySelectorAll(".task-drag-handle").forEach(el => el.setAttribute("aria-expanded","false"));
  if (!open) {
    const col = state.board.columns.find(c => c.taskIds.includes(id));
    card.insertAdjacentHTML("beforeend", moveControls(col, state.board.columns, id));
    card.querySelector(".task-drag-handle").setAttribute("aria-expanded","true");
    card.querySelector(".task-directions button:enabled").focus();
  } else focusCard(id, ".task-drag-handle");
}
const clearDragArtifacts = () => {
  document.querySelectorAll(".task-column-body.is-drop-target").forEach((node) => {
    node.classList.remove("is-drop-target");
  });

  document.querySelectorAll(".task-card.is-dragging").forEach((node) => {
    node.classList.remove("is-dragging");
  });

  if (state.dropPlaceholder?.parentNode) {
    state.dropPlaceholder.parentNode.removeChild(state.dropPlaceholder);
  }

  state.dropPlaceholder = null;
  state.dragTaskId = "";
};

const ensureDropPlaceholder = () => {
  if (state.dropPlaceholder) return state.dropPlaceholder;

  const placeholder = document.createElement("div");
  placeholder.className = "task-drop-placeholder";
  placeholder.innerHTML = "<span>拖到这里</span>";
  state.dropPlaceholder = placeholder;
  return placeholder;
};

const getRenderableDropCards = (body, taskId) =>
  Array.from(body.querySelectorAll('.task-card[data-applied="true"]')).filter((card) => card.dataset.taskId !== taskId);

const getDropIndex = (body, taskId) => {
  const placeholder = state.dropPlaceholder;
  if (!placeholder || placeholder.parentElement !== body) {
    return getRenderableDropCards(body, taskId).length;
  }

  let index = 0;
  for (const child of Array.from(body.children)) {
    if (child === placeholder) break;
    if (child instanceof HTMLElement && child.matches('.task-card[data-applied="true"]') && child.dataset.taskId !== taskId) {
      index += 1;
    }
  }

  return index;
};

const positionDropPlaceholder = (body, taskId, clientY) => {
  document.querySelectorAll(".task-column-body.is-drop-target").forEach((node) => {
    if (node !== body) {
      node.classList.remove("is-drop-target");
    }
  });

  const placeholder = ensureDropPlaceholder();
  const cards = getRenderableDropCards(body, taskId);
  body.classList.add("is-drop-target");

  const target = cards.find((card) => {
    const rect = card.getBoundingClientRect();
    return clientY < rect.top + rect.height / 2;
  });

  if (target) {
    body.insertBefore(placeholder, target);
  } else {
    body.appendChild(placeholder);
  }
};



// 旧副本不能直接套用远端的新 SHA。仅在没有冲突或明确核对后才接纳新基线。
function accept(result, applied = result.board) {
  for (const [id, saved] of state.removed) {
    const next = rebaseRemoval(saved, state.synced, result.board);
    if (!next || findTask(applied,id)) state.removed.delete(id);
    else state.removed.set(id,next);
  }
  replaceApplied(applied);
  state.synced = result.board;
  state.baseSha = result.sha;
  state.incoming = null;
  state.needsReview = false;
  state.error = "";
  refresh();
}

function receive(result) {
  const updates = changesBetween(state.synced, result.board);
  const overlapsDraft = state.dirty.some(draft => updates.some(change => change.id === draft.id));
  if (!editable() || (!state.pending.length && !overlapsDraft) || !changesBetween(state.board, result.board).length) {
    accept(result);
  } else if (!updates.length) {
    accept(result, state.board);
  } else {
    state.incoming = result;
    state.needsReview = true;
    state.error = "";
  }
}

async function latest() {
  const data = await fetchRemoteBoard(state.config);
  if (!Array.isArray(data?.board?.tasks) || !Array.isArray(data.board.columns) || typeof data.sha !== "string") {
    throw new Error("未获取到有效的任务板版本");
  }
  return {board:normalizeBoard(data.board), sha:data.sha};
}

async function readRemote(discard = false) {
  if (state.busy || !remote()) return;
  if (discard && (!editable() || !confirm("放弃所有未同步修改和卡片草稿，恢复 GitHub 任务板吗？"))) return;
  state.busy = true;
  state.message = "正在读取 GitHub 任务板…";
  state.error = "";
  renderTopBar();
  const previousSha = state.baseSha;
  const previousReview = state.needsReview;
  try {
    const result = await latest();
    if (discard && editable()) {
      state.dirty = [];
      state.editing.clear();
      state.removed.clear();
      accept(result);
    } else receive(result);
    state.message = "";
  } catch {
    state.needsReview = true;
    state.error = editable() ? "暂时无法核对 GitHub 版本。本机修改仍保留，请稍后重试。" : "暂时无法连接 GitHub，正在显示仓库快照。";
  } finally {
    state.busy = false;
    renderBoard(state.pending.some(c => c.type === "删除"));
    // 没有新基线时无需重写存储，避免只打开一页就使其他标签的版本失效。
    if (discard || previousSha !== state.baseSha || previousReview !== state.needsReview) persist();
  }
}

function resolveConflict() {
  if (!editable() || !state.incoming || state.busy) return;
  const chosen = new Set(Array.from(review.querySelectorAll('input[value="local"]:checked'),
    radio => radio.closest("fieldset").dataset.taskId));
  const keep = state.pending.filter(change => chosen.has(change.id));
  if (keep.length < state.pending.length && !confirm("采用所选的 GitHub 版本？对应卡片的本机已应用修改将被替换。未应用的草稿仍会保留。")) return;
  // 仅重放用户选择的修改。GitHub 端独有的卡片、字段及顺序不会被旧板整体覆盖。
  const merged = overlay(state.incoming.board, state.board, keep);
  accept(state.incoming, merged);
  changed(state.pending.some(c => c.type === "删除"));
  (sync.hidden ? $("board-title") : sync).focus();
}

async function syncBoard() {
  while (state.saving) await lastSave.catch(() => {});
  if (state.storageError) return;
  if (!editable() || !remote() || state.busy || state.needsReview || !state.pending.length || !navigator.onLine) return;
  state.busy = true;
  state.error = "";
  state.message = "正在同步到 GitHub…";
  renderTopBar();
  try {
    // 永远不发送 draft。写入成功后，只叠加没有应用的卡片。
    const sent = state.board;
    const result = await pushRemoteBoard(state.config, sent, state.baseSha);
    if (typeof result?.sha !== "string" || !result.sha) throw new Error("未能确认 GitHub 的最新版本");
    accept({board:normalizeBoard(result.board || sent), sha:result.sha});
    state.message = "已同步到 GitHub。";
  } catch (error) {
    if (error.status === 409) {
      state.needsReview = true;
      state.error = "GitHub 任务板已更新，暂时无法读取最新版本。";
      await persist();
      try {
        receive(await latest());
      } catch {
        // 保留旧基线与修改，待下一次成功读取后再允许同步。
      }
    } else if (error.status === 401 || error.status === 403) {
      await persist();
      state.session = {...state.session, verified:false};
      unlock();
      state.error = "写入权限已失效。本机修改已保留，请重新连接 GitHub。";
    } else {
      state.error = "同步失败，本机修改仍保留。请检查网络后重试。";
    }
    state.message = "";
  } finally {
    state.busy = false;
    renderBoard();
    persist();
    if (editable()) (review.querySelector("input") || (sync.hidden ? $("board-title") : sync)).focus();
  }
}

async function bootstrapBoard() {
  const header = initSiteHeaderAuth({
    onSessionChange: ({session}) => {
      state.session = session;
      state.message = "";
      state.error = "";
      if (!editable()) {
        state.editing.clear();
        state.locked = false;
        unlock();
      }
      renderBoard();
    }
  });
  const snapshot = fetch("./content/tasks/board.json", {cache:"no-cache"})
    .then(res => res.ok ? res.json() : null).catch(() => null);
  const fallback = await snapshot;
  if (fallback) {
    state.synced = normalizeBoard(fallback);
    state.board = state.draft = state.synced;
    renderBoard();
  }
  const {config, session} = await header;
  state.config = config;
  state.session = session;
  if (!remote() || (session.canEdit && session.verified)) {
    state.locked = !await acquireLock(config.apiBaseUrl || "");
  }
  if (!state.locked && (!remote() || (state.session.canEdit && state.session.verified))) {
    const saved = await loadTaskState(config.apiBaseUrl || "");
    const local = restoreBoards(saved, fallback);
    state.synced = local.synced;
    state.board = local.applied;
    state.draft = local.draft;
    state.baseSha = saved.meta?.baseSha || "";
    state.removed = new Map((saved.meta?.removed || []).map(item => [item.id,item]));
    state.needsReview = !!saved.meta?.needsReview;
  }
  state.ready = true;
  refresh();
  if (remote()) {
    await readRemote();
  } else {
    renderBoard();
  }
}

function bindInteractions() {
  // 展开只影响本次浏览。用任务 ID 记住状态，编辑和换序时保留展开的说明。
  root.addEventListener("toggle", event => {
    const details = event.target;
    if (!details.matches(".done-details")) return;
    const id = details.closest(".task-card").dataset.taskId;
    if (details.open) state.expandedDone.add(id);
    else state.expandedDone.delete(id);
  }, true);

  root.addEventListener("click", event => {
    const details = event.target.closest(".done-details > summary")?.parentElement;
    if (details && !details.open) {
      requestAnimationFrame(() => {
        if (details.open && details.isConnected) details.scrollIntoView({block:"nearest", behavior:"instant"});
      });
    }
    const button = event.target.closest("button");
    if (!button) return;
    if (button.classList.contains("done-toggle-all")) {
      const expand = !!root.querySelector(".done-details:not([open])");
      root.querySelectorAll(".done-details").forEach(note => note.open = expand);
      return;
    }
    if (!editable() || state.busy) return;
    if (button.classList.contains("task-add-btn")) return addCard(button.dataset.columnId);
    const id = button.closest(".task-card")?.dataset.taskId;
    if (!id) return;
    const action = button.dataset.action;
    switch (action) {
      case "edit-task": return openEditor(id);
      case "apply-task": return applyTask(id);
      case "delete-task": return removeCard(id);
      case "close-task-editor": return discardDraft(id);
      case "move-task": return toggleMove(id);
      default: if (action?.startsWith("Arrow")) moveByKey(id,action);
    }
  });

  root.addEventListener("input", event => {
    if (editable() && !state.busy && event.target.dataset.field) onInput(event.target);
  });
  root.addEventListener("keydown", event => {
    if (event.isComposing || !editable() || state.busy) return;
    const id = event.target.closest(".task-card")?.dataset.taskId;
    if (!id) return;
    if (event.key === "Escape" && cardFor(id).classList.contains("is-editing")) {
      event.preventDefault();
      discardDraft(id);
    } else if (event.key === "Escape" && cardFor(id).querySelector(".task-directions")) {
      event.preventDefault();
      toggleMove(id);
    } else if (event.target.closest(".task-drag-handle") && event.key.startsWith("Arrow")) {
      event.preventDefault();
      moveByKey(id,event.key);
    }
  });

  local.addEventListener("click", event => {
    const button = event.target.closest("[data-undo]");
    if (button && editable() && !state.busy) undo(button.dataset.undo);
  });
  review.addEventListener("submit", event => {
    event.preventDefault();
    resolveConflict();
  });
  sync.addEventListener("click", syncBoard);
  reload.addEventListener("click", () => state.locked ? location.reload() : readRemote());
  $("task-discard-button").addEventListener("click", () => readRemote(true));
  window.addEventListener("online", renderTopBar);
  window.addEventListener("offline", renderTopBar);
  window.addEventListener("pagehide", unlock);
  window.addEventListener("pageshow", event => {
    if (event.persisted) location.reload();
  });
  window.addEventListener("beforeunload", event => {
    if (state.storageError || state.saving) {
      event.preventDefault();
      event.returnValue = true;
    }
  });

  root.addEventListener("dragstart", (event) => {
    if (!editable()) return;

    const handle = event.target instanceof Element ? event.target.closest(".task-drag-handle") : null;
    if (!(handle instanceof HTMLElement)) {
      event.preventDefault();
      return;
    }

    const card = handle.closest(".task-card");
    if (!(card instanceof HTMLElement)) {
      event.preventDefault();
      return;
    }

    const taskId = card.dataset.taskId || "";
    if (!taskId || !canDragTask(taskId)) {
      event.preventDefault();
      return;
    }

    state.dragTaskId = taskId;
    if (event.dataTransfer) {
      event.dataTransfer.setData("text/plain", taskId);
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.dropEffect = "move";
      event.dataTransfer.setDragImage(card, Math.min(card.clientWidth / 2, 120), 24);
    }

    window.requestAnimationFrame(() => {
      card.classList.add("is-dragging");
    });
  });

  root.addEventListener("dragover", (event) => {
    if (!state.dragTaskId) return;
    const body = event.target instanceof Element ? event.target.closest(".task-column-body") : null;
    if (!(body instanceof HTMLElement)) return;

    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "move";
    }
    positionDropPlaceholder(body, state.dragTaskId, event.clientY);
  });

  root.addEventListener("drop", (event) => {
    if (!state.dragTaskId) return;
    const body = event.target instanceof Element ? event.target.closest(".task-column-body") : null;
    if (!(body instanceof HTMLElement)) return;

    event.preventDefault();
    const taskId = state.dragTaskId;
    const targetColumnId = body.dataset.columnId || "backlog";
    const targetIndex = getDropIndex(body, taskId);
    clearDragArtifacts();
    moveAppliedTask(taskId, targetColumnId, targetIndex);
  });

  root.addEventListener("dragend", () => {
    clearDragArtifacts();
  });
}

bindInteractions();
bootstrapBoard();
