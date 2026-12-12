import { hero, initHeroCharacterGallery, initNebulaBackground } from "./illustration/Experience.js";
import { siteHeader } from "./components/siteHeader.js";
import { homeFeed, renderRecentPosts, renderTaskPreview } from "./components/homeFeed.js";
import { initSiteHeaderAuth } from "./lib/siteHeaderAuth.js";
import { fetchRemoteBoard, hasRemoteApi } from "./lib/tasksApi.js";
import { showActivity } from "./lib/githubActivity.js";

document.querySelector("#app").innerHTML = `${siteHeader({homeHref:"#top"})}
  <main id="top">${hero()}${homeFeed()}</main>`;

const headerState = initSiteHeaderAuth();
const sky = {};
initNebulaBackground(sky);
initHeroCharacterGallery(sky);

const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.add("in");
    observer.unobserve(entry.target);
  }
}, {rootMargin:"0px 0px 60px"});
for (const node of document.querySelectorAll(".reveal")) observer.observe(node);

const motion = matchMedia("(prefers-reduced-motion: reduce)");
function updateScroll() {
  const shift = motion.matches ? 0 : Math.min(scrollY*.12,40);
  document.documentElement.style.setProperty("--sky-shift",shift+"px");
  document.querySelector(".site-header").classList.toggle("scrolled",scrollY>32);
}
window.addEventListener("scroll",updateScroll,{passive:true});
motion.addEventListener("change",updateScroll);
updateScroll();

async function localJSON(path) {
  const response = await fetch("./content/"+path,{cache:"no-cache"});
  if (!response.ok) throw new Error("HTTP "+response.status);
  return response.json();
}

async function showCurrentTask() {
  // 先读随站发布的内容，不让会话校验和网络等待挡住首屏。
  try {
    renderTaskPreview(await localJSON("tasks/board.json"));
  } catch {
    document.querySelector("#home-task-board-preview").textContent = "暂时无法读取近况。";
  }
  try {
    const {config} = await headerState;
    if (hasRemoteApi(config)) {
      const {board} = await fetchRemoteBoard(config);
      if (board) renderTaskPreview(board);
    }
  } catch { /* 远端不可用时保留随站快照 */ }
}

showCurrentTask();
showActivity();
localJSON("posts/index.json").then(renderRecentPosts).catch(() => {
  document.querySelector("#recent-posts").textContent = "暂时无法读取文章目录。";
  document.querySelector("#read-notes").textContent = "读博客";
});
