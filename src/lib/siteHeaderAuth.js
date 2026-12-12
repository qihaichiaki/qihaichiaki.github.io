import { buildAuthStartUrl, fetchSession, hasRemoteApi, logoutRemoteSession } from "./tasksApi.js";
import { getDefaultSiteConfig, loadSiteConfig } from "./siteConfig.js";
import { setupThemeToggle } from "./theme.js";

const SESSION_CACHE_KEY = "qihai_site_header_session_v1";

const createAnonymousSession = (mode = "local") => ({
  authenticated: false,
  canEdit: false,
  login: "",
  avatarUrl: "",
  mode
});

const getSessionLogin = (session) => String(session?.login || session?.username || "").trim();

const getSessionAvatarUrl = (session, login = getSessionLogin(session)) => {
  const explicit = String(session?.avatarUrl || session?.avatar_url || "").trim();
  return explicit || avatarUrlOf(login);
};

const normalizeSession = (session, fallbackMode = "local") => {
  const source = session && typeof session === "object" ? session : {};
  const mode = String(source.mode || fallbackMode || "local").trim() === "remote" ? "remote" : "local";
  const login = getSessionLogin(source);
  const avatarUrl = getSessionAvatarUrl(source, login);
  const authenticated = Boolean(source.authenticated) && Boolean(login || avatarUrl);

  return {
    ...createAnonymousSession(mode),
    ...source,
    login,
    avatarUrl,
    authenticated,
    canEdit: authenticated && Boolean(source.canEdit),
    verified: Boolean(source.verified),
    mode
  };
};

const readCachedSession = (fallbackMode = "local") => {
  try {
    const raw = localStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) {
      return createAnonymousSession(fallbackMode);
    }

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return createAnonymousSession(fallbackMode);
    }

    return normalizeSession({ ...parsed, verified: false }, fallbackMode);
  } catch {
    return createAnonymousSession(fallbackMode);
  }
};

const writeCachedSession = (session) => {
  try {
    localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
};

const avatarUrlOf = (login) => {
  const value = String(login || "").trim();
  return value ? `https://github.com/${encodeURIComponent(value)}.png?size=96` : "";
};

const syncHeaderAuthUi = (config, session) => {
  const connectButton = document.querySelector("#site-connect-button");
  const trigger = document.querySelector("#site-user-trigger");
  const fallback = document.querySelector("#site-user-fallback");
  const status = document.querySelector("#site-user-status");
  const userAvatar = document.querySelector("#site-user-avatar");
  const userName = document.querySelector("#site-user-name");
  const userHint = document.querySelector("#site-user-hint");
  const adminLink = document.querySelector("#site-admin-link");
  const logoutButton = document.querySelector("#site-logout-button");

  const remoteEnabled = hasRemoteApi(config);
  const login = getSessionLogin(session);
  const avatarUrl = getSessionAvatarUrl(session, login);
  const authenticated = Boolean(session?.authenticated);
  const editable = authenticated && Boolean(session?.canEdit);
  const ownerVerified =
    remoteEnabled &&
    Boolean(session?.verified) &&
    editable &&
    Boolean(login) &&
    login === String(config?.allowedLogin || "").trim();
  const triggerLabel = authenticated
    ? editable
      ? "GitHub 已连接，打开站点菜单"
      : "GitHub 只读状态，打开站点菜单"
    : remoteEnabled
      ? "访客模式，打开站点菜单"
      : "本地模式，打开站点菜单";

  if (connectButton) {
    connectButton.classList.toggle("is-hidden", !remoteEnabled || authenticated);
    if (!connectButton.classList.contains("is-hidden")) {
      connectButton.href = buildAuthStartUrl(config, window.location.href);
    }
  }

  if (logoutButton) {
    logoutButton.classList.toggle("is-hidden", !authenticated);
  }

  if (adminLink) {
    adminLink.classList.toggle("is-hidden", !ownerVerified);
  }

  if (trigger) {
    trigger.classList.toggle("is-authenticated", authenticated);
    trigger.classList.toggle("is-readonly", authenticated && !editable);
    trigger.setAttribute("aria-label", triggerLabel);
    trigger.title = triggerLabel;
  }

  if (status) {
    status.className = `site-user-status${authenticated ? " is-authenticated" : ""}${authenticated && !editable ? " is-readonly" : ""}`;
  }

  if (userAvatar) {
    if (authenticated && avatarUrl) {
      userAvatar.src = avatarUrl;
      userAvatar.alt = "";
      userAvatar.classList.remove("is-hidden");
    } else {
      userAvatar.removeAttribute("src");
      userAvatar.alt = "";
      userAvatar.classList.add("is-hidden");
    }
  }

  if (fallback) {
    fallback.classList.toggle("is-hidden", authenticated && Boolean(avatarUrl));
  }

  if (userName) {
    if (authenticated) {
      userName.textContent = editable ? "GitHub 已连接" : "GitHub 只读模式";
    } else {
      userName.textContent = remoteEnabled ? "访客模式" : "本地模式";
    }
  }

  if (userHint) {
    userHint.textContent = authenticated
      ? (session.verified ? '@' + login : '暂时无法验证账号，请稍后刷新')
      : remoteEnabled ? '无需登录即可浏览' : '当前未启用 GitHub 同步';
  }
};

function bindHeaderInteractions(getConfig, getSession, setSession, onSessionChange) {
  const menu = document.querySelector("#site-user-menu");
  const trigger = document.querySelector("#site-user-trigger");
  const panel = document.querySelector("#site-user-dropdown");
  if (!menu || !panel || !trigger || menu.dataset.bound) return;
  menu.dataset.bound = "true";
  const items = () => [...panel.querySelectorAll('[role^="menuitem"]:not(.is-hidden):not(:disabled)')];
  const open = () => trigger.getAttribute("aria-expanded") === "true";
  const close = (returnFocus = false) => {
    if (!open()) return;
    trigger.setAttribute("aria-expanded","false");
    panel.classList.add("is-hidden");
    if (returnFocus) trigger.focus({preventScroll:true});
  };
  const show = (last = false) => {
    panel.classList.remove("is-hidden");
    trigger.setAttribute("aria-expanded","true");
    items().at(last ? -1 : 0)?.focus();
  };
  for (const item of panel.querySelectorAll('[role^="menuitem"]')) item.tabIndex = -1;
  trigger.addEventListener("click", () => open() ? close() : show());
  trigger.addEventListener("keydown", event => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    show(event.key === "ArrowUp");
  });
  panel.addEventListener("keydown", event => {
    const rows = items(), current = rows.indexOf(document.activeElement);
    const index = {Home:0, End:rows.length-1, ArrowDown:current+1, ArrowUp:current-1}[event.key];
    if (index !== undefined) {
      event.preventDefault();
      rows[(index+rows.length)%rows.length]?.focus();
    } else if (event.key === " " && event.target.matches("a")) {
      event.preventDefault();
      event.target.click();
    } else if (event.key === "Tab") {
      // 把 Tab 起点放回触发器，再交由浏览器寻找前一个或后一个可聚焦控件。
      close(true);
    }
  });
  menu.addEventListener("keydown", event => {
    if (event.key === "Escape" && open()) {
      event.stopPropagation();
      event.preventDefault();
      close(true);
    }
  });
  menu.addEventListener("focusout", e => {
    if (e.relatedTarget && !menu.contains(e.relatedTarget)) close();
  });
  document.addEventListener("pointerdown", e => {
    if (!menu.contains(e.target)) close();
  });
  panel.addEventListener("click", event => {
    if (event.target.closest("a")) close();
  });

  const clouds = panel.querySelector("#cloud-toggle");
  const root = document.documentElement;
  const describe = () => clouds.setAttribute("aria-checked", String(root.dataset.clouds !== "off"));
  describe();
  clouds.addEventListener("click", () => {
    root.dataset.clouds = root.dataset.clouds === "off" ? "on" : "off";
    try { localStorage.setItem("qihai_clouds",root.dataset.clouds); } catch {}
    describe();
  });
  // 单键快捷操作只用于首页，写作和任务输入不触发。
  if (document.querySelector(".hero")) {
    clouds.setAttribute("aria-keyshortcuts","C");
    document.addEventListener("keydown", e => {
      if (e.code === "KeyC" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && !e.isComposing &&
          !e.target.closest("input,textarea,select,[contenteditable]")) clouds.click();
    });
  }
  const logout = panel.querySelector("#site-logout-button");
  logout.addEventListener("click", async () => {
    const config = getConfig();
    if (logout.disabled) return;
    logout.disabled = true;
    try {
      await logoutRemoteSession(config);
    } catch {
      document.querySelector("#site-user-hint").textContent = "退出失败，请重试";
      return;
    } finally {
      logout.disabled = false;
    }
    close(true);
    const previousSession = getSession();
    const session = createAnonymousSession(hasRemoteApi(config) ? "remote" : "local");
    setSession(session);
    onSessionChange?.({config, session, previousSession});
  });
}

export const initSiteHeaderAuth = async ({ onSessionChange } = {}) => {
  setupThemeToggle("#theme-toggle");

  let config = getDefaultSiteConfig();
  let session = readCachedSession(hasRemoteApi(config) ? "remote" : "local");

  const getConfig = () => config;
  const getSession = () => session;
  const setSession = (nextSession) => {
    session = normalizeSession(nextSession, hasRemoteApi(getConfig()) ? "remote" : "local");
    writeCachedSession(session);
    syncHeaderAuthUi(getConfig(), session);
  };

  syncHeaderAuthUi(config, session);
  bindHeaderInteractions(getConfig, getSession, setSession, onSessionChange);

  config = await loadSiteConfig();
  setSession(session);

  if (hasRemoteApi(config)) {
    try {
      setSession({ ...(await fetchSession(config)), verified: true });
    } catch {
      setSession(
        session.authenticated
          ? { ...session, verified: false, mode: "remote" }
          : { ...createAnonymousSession("remote"), verified: false }
      );
    }
  } else {
    setSession({ ...createAnonymousSession("local"), verified: true });
  }

  return {
    config,
    session: getSession()
  };
};
