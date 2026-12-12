// 在样式表之前同步执行，四个入口共用首帧主题。
(() => {
  const root = document.documentElement;
  const query = new URLSearchParams(location.search);
  let saved, clouds;
  try {
    saved = localStorage.getItem("qihai_theme_mode");
    clouds = localStorage.getItem("qihai_clouds");
  } catch { /* 无存储时跟随系统 */ }
  root.dataset.theme = [query.get("theme"), saved].find(v => v === "day" || v === "night") ||
    (matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day");
  root.dataset.clouds = (query.get("clouds") || clouds) === "off" ? "off" : "on";
})();
