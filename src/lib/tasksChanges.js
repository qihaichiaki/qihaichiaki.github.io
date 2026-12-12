// 同步基线、已应用版本、卡片草稿分别保存。移动和删除只改变已应用版本，
// 草稿按任务 ID 叠加，避免把另一张正在输入的卡片或新增项一并提交。
import { normalizeBoard } from "./tasksModel.js";

const byId = (board) => new Map(board.tasks.map(task => [task.id, task]));
const cardFields = ["title", "description", "tags"];
const changedFields = (old, next) => cardFields.filter(key =>
  !old || JSON.stringify(old[key]) !== JSON.stringify(next[key]));

// 提取同列中仍保持相对顺序的最长子序列。新增/删除一张卡，不算后续所有卡移动。
function stationary(oldIds, nextIds) {
  const position = new Map(oldIds.map((id, index) => [id, index]));
  const tails = [], previous = new Map();
  for (const id of nextIds) {
    if (!position.has(id)) continue;
    let lo = 0, hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (position.get(tails[mid]) < position.get(id)) lo = mid + 1;
      else hi = mid;
    }
    previous.set(id, tails[lo - 1]);
    tails[lo] = id;
  }
  const stable = new Set();
  for (let id = tails.at(-1); id; id = previous.get(id)) stable.add(id);
  return stable;
}

export function changesBetween(base, next) {
  const before = byId(base), after = byId(next);
  const changes = [];
  for (const task of base.tasks) {
    if (!after.has(task.id)) changes.push({id:task.id, task, type:"删除"});
  }
  for (const column of next.columns) {
    const oldIds = base.columns.find(c => c.id === column.id).taskIds;
    const stable = stationary(oldIds, column.taskIds);
    for (const id of column.taskIds) {
      const task = after.get(id), old = before.get(id);
      const fields = changedFields(old, task);
      const moved = !stable.has(id), edited = fields.length > 0;
      if (moved || edited) {
        const type = !old ? "新增" : !moved ? "编辑" : edited ? "移动并编辑" : "移动";
        changes.push({id, task, type, moved, fields});
      }
    }
  }
  return changes;
}

// 将选定卡片应用到另一版本。以相邻卡片定位，保留目标板上的独有项与其相对顺序。
// 草稿用原始值，允许输入尚未完成的空标题、换行与空格。
export function overlay(target, source, changes) {
  const tasks = byId(target), from = byId(source), place = new Set();
  for (const change of changes) {
    const {id, moved, fields = cardFields} = change;
    const task = from.get(id), existing = tasks.get(id);
    if (!task || !existing || moved) place.add(id);
    if (!task) {
      tasks.delete(id);
      continue;
    }
    const value = {...(existing || task), updatedAt:task.updatedAt};
    for (const field of fields) value[field] = task[field];
    if (place.has(id)) value.columnId = task.columnId;
    tasks.set(id,value);
  }
  const columns = target.columns.map(column => {
    const taskIds = column.taskIds.filter(id => !place.has(id));
    const sourceIds = source.columns.find(c => c.id === column.id).taskIds;
    // 从后往前插入，优先放在下一张仍存在的卡前。
    let anchor = taskIds.length;
    for (let i = sourceIds.length-1; i >= 0; i--) {
      const id = sourceIds[i];
      if (place.has(id)) taskIds.splice(anchor, 0, id);
      else {
        const index = taskIds.indexOf(id);
        if (index !== -1) anchor = index;
      }
    }
    return {...column, taskIds};
  });
  return {...target, columns, tasks:Array.from(tasks.values())};
}

export function restoreBoards(saved, fallback) {
  const {board, meta} = saved;
  const synced = normalizeBoard(meta?.syncedBoard || fallback);
  let applied = normalizeBoard(meta?.appliedBoard || synced);
  let draft = normalizeBoard(board || applied);
  if (meta?.schema === 2) {
    // normalizeBoard 会去掉前后空格并将空标题改成「未命名任务」。
    const raw = byId(board);
    for (const task of draft.tasks) {
      const input = raw.get(task.id);
      if (typeof input?.title === "string") task.title = input.title;
      if (typeof input?.description === "string") task.description = input.description;
    }
  } else {
    // 旧版刷新后曾把已确认删除和排序误放到草稿中。它们没有对应的应用按钮。
    const existing = byId(applied);
    const lost = changesBetween(applied, draft)
      .filter(c => c.type === "删除" || (c.moved && existing.has(c.id)))
      .map(c => ({...c, fields:[]}));
    applied = overlay(applied, draft, lost);
  }
  return {synced, applied, draft};
}

export function applyCard(applied, draft, id) {
  const next = overlay(applied, draft, [{id}]);
  const task = next.tasks.find(item => item.id === id);
  task.updatedAt = new Date().toISOString();
  return normalizeBoard({...next, updatedAt:task.updatedAt});
}

// 解决冲突时，撤销删除的快照也必须跟进新基线。否则先保留删除，再撤销，
// 会把别人刚更新的字段和位置当作自己的旧编辑重新提交。
export function rebaseRemoval(saved, previous, latest) {
  const old = previous.tasks.find(t => t.id === saved.id);
  const next = latest.tasks.find(t => t.id === saved.id);
  if (!next || !old) return null;
  const fields = changedFields(old, saved.applied);
  const applied = {...next};
  for (const key of fields) applied[key] = saved.applied[key];
  if (fields.length || saved.moved) applied.updatedAt = saved.applied.updatedAt;
  if (saved.moved) applied.columnId = saved.applied.columnId;
  const draft = {...applied};
  for (const key of changedFields(saved.applied, saved.draft)) draft[key] = saved.draft[key];
  const previousOrder = previous.columns.find(c => c.id === old.columnId).taskIds;
  const newOrder = latest.columns.find(c => c.id === next.columnId).taskIds;
  const relocated = old.columnId !== next.columnId || JSON.stringify(previousOrder) !== JSON.stringify(newOrder);
  const order = relocated && !saved.moved ? newOrder : saved.order;
  return {...saved, applied, draft, order};
}
