import { renderRepositories } from "../components/homeFeed.js";

const api = "https://api.github.com/users/qihaichiaki";
const date = iso => iso ? new Date(iso).toLocaleDateString("zh-CN") : "";
const sources = [
  {key:"qihai_cache_commits_v1", ttl:3600000, selector:"#recent-works", load:loadRecentCommits},
  {key:"qihai_cache_stars_v1", ttl:7200000, selector:"#recent-stars", load:loadRecentStars}
];

async function request(path) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),7500);
  try {
    const response = await fetch(api+path,{signal:controller.signal});
    if (!response.ok) {
      const limited = response.status === 429 || (response.status === 403 &&
        (response.headers.get("x-ratelimit-remaining") === "0" || /rate limit/i.test(await response.text())));
      throw new Error(limited ? "limited" : "unavailable");
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function loadRecentCommits() {
  const repos = new Map();
  try {
    const events = await request("/events/public?per_page=100");
    for (const event of events) {
      const name = event.repo?.name;
      if (event.type !== "PushEvent" || !name || repos.has(name)) continue;
      const count = event.payload?.commits?.length || event.payload?.size;
      repos.set(name,{name,text:date(event.created_at)+(count ? " · "+count+" 次提交" : "")});
      if (repos.size === 3) break;
    }
  } catch (error) {
    if (error.message === "limited") throw error;
  }
  if (repos.size < 3) {
    try {
      const list = await request("/repos?sort=pushed&per_page=6");
      for (const repo of list) {
        const name = repo.full_name;
        if (!name || repos.has(name)) continue;
        repos.set(name,{name,text:date(repo.pushed_at)+" · 最近推送"});
        if (repos.size === 3) break;
      }
    } catch (error) {
      if (!repos.size) throw error;
    }
  }
  return [...repos.values()];
}

async function loadRecentStars() {
  const list = await request("/starred?per_page=3&sort=created&direction=desc");
  return list.map(repo => ({
    name:repo.full_name,
    text:repo.stargazers_count.toLocaleString("zh-CN")+" 星"+(repo.description ? " · "+repo.description : "")
  }));
}

function cached(key) {
  try {
    const {items,savedAt} = JSON.parse(localStorage.getItem(key) || "{}");
    if (Array.isArray(items) && items.every(row=>typeof row?.name === "string") && Date.parse(savedAt))
      return {items,savedAt};
  } catch { /* 允许浏览器禁用存储 */ }
}

const messages = {
  limited:"GitHub 暂时限制了访问频率，请稍后再试。",
  unavailable:"暂时无法连接 GitHub。"
};

export function showActivity() {
  const notice = document.querySelector("#activity-notice");
  const failure = new Map();
  const pending = new Set();
  function message(root,error) {
    root.textContent = messages[error];
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "重试";
    retry.addEventListener("click", () => {
      const retrySources = root === notice ? sources : sources.filter(s=>s.target===root);
      for (const source of retrySources) load(source);
    });
    root.append(retry);
  }
  function update() {
    const both = failure.size === 2;
    notice.hidden = !both;
    for (const src of sources) src.target.parentElement.hidden = both;
    if (both) message(notice,[...failure.values()].includes("limited") ? "limited" : "unavailable");
  }
  async function load(source) {
    if (pending.has(source)) return;
    pending.add(source);
    const {key,target,ttl} = source;
    failure.delete(source);
    update();
    const data = cached(key);
    const time = data && new Date(data.savedAt).toLocaleString("zh-CN",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});
    try {
      if (data?.items.length) {
        renderRepositories(target,data.items,"更新于 "+time);
        const age = Date.now()-Date.parse(data.savedAt);
        if (age>=0 && age<ttl) return;
      } else target.textContent = "读取中…";
      const items = await source.load();
      renderRepositories(target,items,items.length ? "" : "还没有公开记录。");
      try {
        localStorage.setItem(key,JSON.stringify({savedAt:new Date().toISOString(),items}));
      } catch { /* 未缓存不影响显示 */ }
    } catch (error) {
      if (data?.items.length) renderRepositories(target,data.items,"未能更新，显示 "+time+" 的记录");
      else {
        const reason = error.message === "limited" ? "limited" : "unavailable";
        failure.set(source,reason);
        message(target,reason);
        update();
      }
    } finally {
      pending.delete(source);
    }
  }
  for (const source of sources) source.target = document.querySelector(source.selector);
  sources.forEach(load);
}
