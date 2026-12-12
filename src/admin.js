import { adminPage } from "./components/adminPage.js";
import { siteHeader } from "./components/siteHeader.js";
import { initNebulaBackground } from "./lib/nebulaBackground.js";
import { icon } from "./lib/icons.js";
import { initSiteHeaderAuth } from "./lib/siteHeaderAuth.js";
import { fetchRemoteSiteImages, updateRemoteSiteImages } from "./lib/siteImagesApi.js";
import { hasRemoteApi } from "./lib/tasksApi.js";

document.querySelector("#app").innerHTML = `${siteHeader({ currentPage: "admin" })}${adminPage()}`;
document.body.classList.add("admin-page");
initNebulaBackground();

const SUPPORTED_IMAGE_TYPES = new Map([
  ["image/avif", ["avif"]],
  ["image/gif", ["gif"]],
  ["image/jpeg", ["jpg", "jpeg"]],
  ["image/png", ["png"]],
  ["image/webp", ["webp"]]
]);

const getFileMimeType = (file) => {
  const explicit = String(file?.type || "").toLowerCase();
  if (SUPPORTED_IMAGE_TYPES.has(explicit)) return explicit;
  const extension = String(file?.name || "").split(".").pop()?.toLowerCase() || "";
  return (
    Array.from(SUPPORTED_IMAGE_TYPES.entries()).find(([, extensions]) => extensions.includes(extension))?.[0] || ""
  );
};

const state = {
  config: null,
  session: null,
  images: [],
  headSha: "",
  busy: false,
  selected: null
};

const isOwnerSession = () => {
  const login = String(state.session?.login || "").trim();
  const allowedLogin = String(state.config?.allowedLogin || "").trim();
  return (
    hasRemoteApi(state.config) &&
    Boolean(state.session?.verified) &&
    Boolean(state.session?.authenticated) &&
    Boolean(state.session?.canEdit) &&
    Boolean(login) &&
    login === allowedLogin
  );
};

const formatFileSize = (value) => {
  const bytes = Number(value || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return "未知大小";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};


const element = (key) => document.getElementById("admin-" + key);
const list = element("image-list");
const dialog = element("detail");
const picker = element("image-input");
const upload = element("upload-button");
const retry = element("retry");
const remove = element("remove");
const preview = element("full-image");

function notify(message = "", action = "", callback = null) {
  element("message").textContent = message;
  element("message").classList.toggle("is-error", !!action);
  retry.hidden = !action;
  retry.textContent = action;
  retry.onclick = callback;
}

function setBusy(busy) {
  state.busy = busy;
  list.setAttribute("aria-busy", String(busy));
  upload.disabled = picker.disabled = busy || !state.headSha;
  remove.disabled = busy || !state.headSha || state.images.length < 2;
}

function renderImages() {
  element("image-summary").textContent = state.images.length + " 张";
  list.replaceChildren();
  if (!state.images.length) {
    const empty = document.createElement("p");
    empty.textContent = "仓库中还没有首页插画。";
    list.append(empty);
    return;
  }
  for (const image of state.images) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "admin-image-item";
    card.setAttribute("aria-label", "查看 " + image.name + "，" + formatFileSize(image.size));
    card.setAttribute("aria-haspopup", "dialog");
    card.title = image.name;
    card.innerHTML = `
      <span class="admin-thumbnail">
        <img alt="" loading="lazy" decoding="async" />
        <span hidden>${icon("image")}预览不可用</span>
      </span>
      <strong><span></span><span></span></strong>
      <small></small>`;
    const thumbnail = card.querySelector("img");
    thumbnail.onerror = () => {
      thumbnail.hidden = true;
      thumbnail.nextElementSibling.hidden = false;
    };
    thumbnail.src = image.url;
    // 窄屏省略中间的字符，保留文件名首尾和扩展名。
    const [name, suffix] = card.querySelectorAll("strong span");
    name.textContent = image.name.slice(0, -9);
    suffix.textContent = image.name.slice(-9);
    card.querySelector("small").textContent = formatFileSize(image.size);
    card.onclick = () => showImage(image);
    list.append(card);
  }
}

function showImage(image) {
  if (state.busy) return;
  state.selected = image;
  element("image-name").textContent = image.name;
  element("image-size").textContent = formatFileSize(image.size);
  loadPreview();
  element("detail-status").textContent = !state.headSha
    ? "请先刷新图库，再核对图片。"
    : state.images.length === 1 ? "首页至少需要保留一张插画。" : "";
  element("detail-refresh").hidden = !!state.headSha;
  remove.hidden = !state.headSha || state.images.length === 1;
  dialog.showModal();
}

function loadPreview() {
  if (!state.selected) return;
  element("image-failure").hidden = true;
  preview.hidden = false;
  preview.src = state.selected.url;
}

preview.onerror = () => {
  preview.hidden = true;
  element("image-failure").hidden = false;
};
element("preview-retry").onclick = loadPreview;

function present(data) {
  state.images = data.images;
  state.headSha = data.headSha;
  renderImages();
}

function accessChanged({ config, session, previousSession }) {
  state.config = config;
  state.session = session;
  state.images = [];
  state.headSha = "";
  state.selected = null;
  dialog.close();
  preview.removeAttribute("src");
  element("image-name").textContent = "";
  element("image-size").textContent = "";
  element("detail-status").textContent = "";
  notify();
  setBusy(false);
  list.replaceChildren();
  element("image-summary").textContent = "";
  const owner = isOwnerSession();
  for (const id of ["image-manager", "upload", "write-note"]) element(id).hidden = !owner;
  element("access").hidden = owner;
  if (owner) return loadImages();

  const connect = element("connect");
  const verify = element("verify");
  const status = element("access-status");
  connect.hidden = verify.hidden = true;
  if (!hasRemoteApi(config)) {
    status.textContent = "站点尚未启用 GitHub 图片管理服务。";
  } else if (!session.verified && !previousSession) {
    status.textContent = "暂时无法确认登录状态，请重新验证管理权限。";
    verify.hidden = false;
  } else if (!session.authenticated) {
    status.textContent = "连接维护者的 GitHub 账号后即可管理插画。";
    connect.href = document.getElementById("site-connect-button").href;
    connect.hidden = false;
  } else {
    status.textContent = "当前账号没有图片管理权限。请从头像菜单退出后换用维护者账号。";
  }
}

function handleDenied(error) {
  if (error.status !== 401 && error.status !== 403) return false;
  accessChanged({config:state.config, session:{...state.session, verified:false, canEdit:false}});
  element("access-status").textContent = "图片管理权限已失效，请重新验证。";
  return true;
}

async function loadImages() {
  if (!isOwnerSession() || state.busy) return;
  const session = state.session;
  const previous = dialog.open ? state.selected : null;
  dialog.close();
  notify("正在读取图库…");
  setBusy(true);
  try {
    const data = await fetchRemoteSiteImages(state.config);
    if (session !== state.session) return;
    present(data);
    notify();
    if (previous) {
      const index = data.images.findIndex(image => image.name === previous.name);
      list.children[Math.max(index, 0)]?.focus();
    }
  } catch (error) {
    if (session === state.session && !handleDenied(error)) {
      notify("暂时无法读取图库。" + error.message, "重新读取", loadImages);
    }
  } finally {
    if (session === state.session) setBusy(false);
  }
}

const fileToBase64 = async (file) => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chunkSize = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
};

const validateSelectedFiles = (files) => {
  const existingNames = new Set(state.images.map((image) => image.name.toLowerCase()));
  const selectedNames = new Set();
  files.forEach((file) => {
    const extension = String(file.name || "").split(".").pop()?.toLowerCase() || "";
    const validExtensions = SUPPORTED_IMAGE_TYPES.get(getFileMimeType(file));
    const normalizedName = String(file.name || "").toLowerCase();
    if (!validExtensions?.includes(extension) || !file.size) {
      throw new Error(`不支持的图片格式：${file.name}`);
    }
    // 与 Worker 的 isValidSiteImageName 规则一致。
    if (!/^[a-z0-9][a-z0-9._-]{0,179}\.[a-z0-9]+$/i.test(file.name)) {
      throw new Error(`请重命名 ${file.name}。文件名需以英文字母或数字开头，最多 180 个字符，可含点、短横线和下划线。`);
    }
    if (existingNames.has(normalizedName)) {
      throw new Error(`仓库中已存在同名图片：${file.name}`);
    }
    if (selectedNames.has(normalizedName)) {
      throw new Error(`本次选择包含同名图片：${file.name}`);
    }
    selectedNames.add(normalizedName);
  });
};

// 提交只使用读到的仓库版本。冲突时允许查看旧缩略图，但必须刷新后重新核对。
async function commit({ files, image }) {
  if (!isOwnerSession() || state.busy || !state.headSha) return;
  const { session, headSha } = state;
  const position = state.images.indexOf(image);
  if (image) {
    if (position < 0 || state.images.length < 2) return;
    if (!window.confirm(`确定将「${image.name}」从首页图库移除吗？此操作将直接提交到 GitHub 仓库。`)) return;
    element("detail-status").textContent = "正在移除…";
  } else {
    try {
      validateSelectedFiles(files);
    } catch (error) {
      notify(error.message, "重新选择", () => picker.click());
      return;
    }
  }

  notify(image ? "正在移除图片…" : `正在上传 ${files.length} 张图片…`);
  setBusy(true);
  try {
    const changes = image ? { deletes:[image.name] } : {
      upserts: await Promise.all(files.map(async file => ({
        name: file.name, mimeType: getFileMimeType(file), content: await fileToBase64(file)
      })))
    };
    // 在文件编码期间退出登录时，不再发送请求。
    if (session !== state.session) return;
    const data = await updateRemoteSiteImages(state.config, changes, headSha);
    if (session !== state.session) return;
    dialog.close();
    present(data);
    const summary = image ? `已移除 ${image.name}` : `已上传 ${files.length} 张图片`;
    notify(`${summary}。GitHub Pages 更新后首页生效。`);
    if (image) list.children[Math.min(position, state.images.length-1)]?.focus({preventScroll:true});
  } catch (error) {
    if (session !== state.session || handleDenied(error)) return;
    if (error.status === 409 || error.status === 412) {
      state.headSha = "";
      const message = "仓库已有更新，请刷新图库后重新核对。";
      notify(message, "刷新图库", loadImages);
      if (image) {
        element("detail-status").textContent = message;
        remove.hidden = true;
        element("detail-refresh").hidden = false;
        element("detail-refresh").focus();
      }
    } else if (image) {
      const message = "移除失败。" + error.message;
      element("detail-status").textContent = message;
      notify(message, "重新查看", () => showImage(image));
    } else {
      notify("上传失败。" + error.message, "重新上传", () => commit({ files }));
    }
  } finally {
    if (session === state.session) {
      setBusy(false);
      if (!image) upload.focus({preventScroll:true});
    }
  }
}

element("verify").onclick = () => location.reload();
element("close").onclick = () => dialog.close();
element("detail-refresh").onclick = loadImages;
remove.onclick = () => commit({ image:state.selected });
upload.onclick = () => picker.click();
picker.onchange = () => {
  const files = [...picker.files];
  picker.value = "";
  if (files.length) commit({ files });
};

initSiteHeaderAuth({ onSessionChange:accessChanged }).then(accessChanged);
