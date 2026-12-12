const DB_NAME = "qihai-task-board";
const STORE_NAME = "state";
const FALLBACK_BOARD_KEY = "qihai_task_board_fallback";
const FALLBACK_META_KEY = "qihai_task_meta_fallback";
const versions = new Map();

function verifyVersion(key, current) {
  if (versions.get(key) !== current?.revision) throw new Error("TASK_BOARD_CHANGED");
}

// 一个事务读取或替换整组快照。只有事务完成才向页面报告已保存。
function transaction(key, value) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(STORE_NAME, value ? "readwrite" : "readonly");
      const store = tx.objectStore(STORE_NAME);
      const item = store.get(key);
      let collision;
      if (value) item.onsuccess = () => {
        try {
          verifyVersion(key, item.result);
          store.put(value, key);
        } catch (error) {
          collision = error;
          tx.abort();
        }
      };
      const board = !value && store.get("board");
      const meta = !value && store.get("meta");
      tx.oncomplete = () => {
        db.close();
        resolve(value || item.result || {board:board.result, meta:meta.result});
      };
      tx.onabort = () => {
        db.close();
        reject(collision || tx.error);
      };
    };
  });
}

// 不同 API 的本机副本互不替换。第一次读取兼容之前的 board / meta 双键。
const keyFor = base => "qihai_tasks_v2:" + base;
export async function loadTaskState(base = "") {
  const key = keyFor(base);
  let cached, backup;
  try {
    cached = await transaction(key);
  } catch {
    // 部分私密浏览窗口只允许 localStorage。
  }
  try {
    backup = JSON.parse(localStorage.getItem(key) || "null") || {
      board:JSON.parse(localStorage.getItem(FALLBACK_BOARD_KEY) || "null"),
      meta:JSON.parse(localStorage.getItem(FALLBACK_META_KEY) || "null")
    };
  } catch {
    // IndexedDB 正常时，禁用 localStorage 不影响恢复。
  }
  const belongs = item => item?.board && (!item.meta || item.meta.configApiBase === base);
  versions.set(key, cached?.revision);
  versions.set("backup:" + key, backup?.revision);
  if (belongs(backup) && (!belongs(cached) || backup.savedAt > (cached.savedAt || 0))) return backup;
  return belongs(cached) ? cached : {};
}

let queue = Promise.resolve();
export function saveTaskState({board, meta}) {
  const key = keyFor(meta.configApiBase);
  const savedAt = Date.now();
  const snapshot = {board, meta, savedAt, revision:savedAt + "-" + Math.random()};
  // 防止每次按键触发的异步写入乱序覆盖较新的文字。
  queue = queue.catch(() => {}).then(async () => {
    try {
      await transaction(key, snapshot);
      versions.set(key, snapshot.revision);
    } catch (error) {
      if (error?.message === "TASK_BOARD_CHANGED") throw error;
      verifyVersion("backup:" + key, JSON.parse(localStorage.getItem(key) || "null"));
      localStorage.setItem(key, JSON.stringify(snapshot));
      versions.set("backup:" + key, snapshot.revision);
    }
  });
  return queue;
}
