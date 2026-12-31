/* Liquid Glass Auto-Updater UI & GitHub Releases Flow */
import {
  isWebViewHost, el, state, Host, persistSettings, showToast
} from "./state.js";
import { guardUnsavedAction } from "./doc-session.js";
import { openModal, closeModal, escHtml } from "./modals-core.js";
import { svgIcon, brandPearSvg } from "./icons-svg.js";

const MS = (window.MS = window.MS || {});
const RELEASES_PAGE = "https://github.com/Pearx1n/PearMind/releases/latest";
let progressListenerBound = false;
let activeProgressUi = null;

function parseVerParts(raw) {
  const clean = String(raw || "").trim().replace(/^[vV]/, "").split(/[-+]/)[0];
  if (!clean || !/^\d+(?:\.\d+){0,2}$/.test(clean)) return null;
  const nums = clean.split(".").map((n) => Number(n));
  return [nums[0] || 0, nums[1] || 0, nums[2] || 0];
}

export function compareVersions(currentVer, nextVer) {
  const a = parseVerParts(currentVer);
  const b = parseVerParts(nextVer);
  if (!a || !b) return 0;
  for (let i = 0; i < 3; i++) {
    if (b[i] > a[i]) return 1;
    if (b[i] < a[i]) return -1;
  }
  return 0;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return "未知大小";
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(2) + " MiB";
  if (n >= 1024) return Math.round(n / 1024) + " KiB";
  return n + " B";
}

function setUpdateDotVisible(visible) {
  const mDot = el("menu-update-dot");
  if (mDot) mDot.classList.toggle("show", !!visible);
  const nDot = el("nav-update-dot");
  if (nDot) nDot.classList.toggle("show", !!visible);
}

function ensureProgressListener() {
  if (progressListenerBound || !isWebViewHost) return;
  progressListenerBound = true;
  Host.on("updater:progress", (p) => {
    if (!p || !activeProgressUi) return;
    const { bar, txt } = activeProgressUi;
    const pct = Number(p.percent) || 0;
    const dlStr = formatBytes(p.downloaded || 0);
    const totStr = p.total ? (" / " + formatBytes(p.total)) : "";
    if (bar) bar.style.width = (p.total ? Math.max(4, pct) : 45) + "%";
    if (txt) txt.textContent = p.total ? ("正在下载：" + dlStr + totStr + " (" + pct + "%)") : ("正在下载：" + dlStr + "...");
  });
}

export async function checkForUpdates(opts) {
  const res = await Host.request("update.check", opts || {});
  if (res && res.ok) {
    state.updateInfo = res;
    if (location.search.indexOf("selftest=1") < 0 && !(opts && opts.skipPersist)) {
      state.settings.lastUpdateCheckTs = Date.now();
      persistSettings();
    }
    const notify = !!(res.hasUpdate && res.latestVersion !== state.settings.skippedUpdateVersion);
    setUpdateDotVisible(notify);
  }
  return res;
}

function renderUpdateError(errMsg) {
  openModal("软件更新 · PearMind",
    '<div class="upd-hero">' +
      '<div class="upd-status-ico is-err">' + svgIcon("alert", 26) + '</div>' +
      '<div>' +
        '<div style="font-size:16px;font-weight:700;margin-bottom:3px;">暂时无法连接到 GitHub Releases</div>' +
        '<div style="font-size:12.5px;color:var(--ms-text-muted);">' + escHtml(errMsg || "请检查网络连接或稍后重试") + '</div>' +
      '</div>' +
    '</div>',
    [
      { label: "关闭" },
      { label: "打开 GitHub Releases", autoClose: false, onClick: () => Host.send("shell.openExternal", { url: RELEASES_PAGE }) },
      { label: "重试", primary: true, autoClose: false, onClick: () => openUpdateModal() }
    ]
  );
}

function renderUpdateResult(info) {
  const curVer = info.currentVersion || state.appVersion || "3.0.0";
  const latestVer = info.latestVersion || curVer;
  const relUrl = info.releaseUrl || RELEASES_PAGE;

  if (!info.hasUpdate) {
    setUpdateDotVisible(false);
    openModal("软件更新 · PearMind",
      '<div class="upd-hero">' +
        '<div class="upd-status-ico is-ok">' + svgIcon("check", 26) + '</div>' +
        '<div>' +
          '<div style="font-size:16px;font-weight:700;margin-bottom:4px;">当前已是最新版本</div>' +
          '<div class="upd-version-row">' +
            '<span class="upd-version-pill">PearMind v' + escHtml(curVer) + '</span>' +
            '<span style="font-size:12px;color:var(--ms-text-muted);">GitHub 最新版本：v' + escHtml(latestVer) + '</span>' +
          '</div>' +
        '</div>' +
      '</div>',
      [
        { label: "查看发行说明", autoClose: false, onClick: () => Host.send("shell.openExternal", { url: relUrl }) },
        { label: "完成", primary: true }
      ]
    );
    return;
  }

  const hasDirectDl = !!(info.downloadUrl && info.assetName);
  const metaText = hasDirectDl
    ? (escHtml(info.assetName) + " · " + escHtml(formatBytes(info.assetSize)))
    : "请前往 GitHub Releases 页面下载对应平台安装包";

  const buttons = [
    { label: "稍后提醒" },
    {
      label: "跳过此版本",
      onClick: () => {
        state.settings.skippedUpdateVersion = latestVer;
        persistSettings();
        setUpdateDotVisible(false);
        showToast("已跳过 v" + latestVer + " 更新提醒");
      }
    },
    {
      label: "在浏览器下载",
      autoClose: false,
      onClick: () => Host.send("shell.openExternal", { url: info.downloadUrl || relUrl })
    }
  ];
  if (hasDirectDl) {
    buttons.push({
      id: "upd-download-btn",
      label: "立即下载并安装",
      primary: true,
      autoClose: false,
      onClick: (bodyEl) => startDownloadAndInstall(bodyEl, info)
    });
  }

  const body = openModal("发现 PearMind 新版本",
    '<div class="upd-hero">' +
      brandPearSvg(44, "upd-pear") +
      '<div style="min-width:0;flex:1;">' +
        '<div style="font-size:16.5px;font-weight:700;margin-bottom:4px;">' + escHtml(info.releaseName || ("PearMind v" + latestVer)) + '</div>' +
        '<div class="upd-version-row">' +
          '<span class="upd-version-pill">v' + escHtml(curVer) + ' → v' + escHtml(latestVer) + '</span>' +
          '<span style="font-size:12px;color:var(--ms-text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + metaText + '</span>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="upd-notes-box" id="upd-notes-box"></div>' +
    '<div class="upd-progress-wrap" id="upd-progress-wrap" style="display:none;">' +
      '<div class="upd-progress-track"><div class="upd-progress-fill" id="upd-progress-bar"></div></div>' +
      '<div class="upd-progress-text" id="upd-progress-text">正在准备下载更新包...</div>' +
    '</div>',
    buttons
  );

  const notesEl = body.querySelector("#upd-notes-box");
  if (notesEl) notesEl.textContent = info.releaseNotes || ("PearMind v" + latestVer + " 已在 GitHub 发布，建议下载安装以体验最新功能与性能优化。");

  const footer = el("modal-footer");
  const dlBtn = footer && Array.from(footer.querySelectorAll("button")).find((b) => b.textContent === "立即下载并安装");
  if (dlBtn) dlBtn.id = "upd-download-btn";
}

async function startDownloadAndInstall(bodyEl, info) {
  ensureProgressListener();
  const dlBtn = el("upd-download-btn");
  if (dlBtn) {
    dlBtn.disabled = true;
    dlBtn.textContent = "正在下载...";
  }
  const wrap = bodyEl && bodyEl.querySelector("#upd-progress-wrap");
  const bar = bodyEl && bodyEl.querySelector("#upd-progress-bar");
  const txt = bodyEl && bodyEl.querySelector("#upd-progress-text");
  if (wrap) wrap.style.display = "block";
  activeProgressUi = { bar, txt };

  try {
    const dl = await Host.request("update.download", {
      downloadUrl: info.downloadUrl,
      assetName: info.assetName
    });
    if (bar) bar.style.width = "100%";
    if (txt) txt.textContent = "下载完成（" + formatBytes(dl.size || info.assetSize) + "），正在检查未保存文档...";

    const dirtyDocs = (state.docs || []).filter((d) => d && d.dirty);
    for (const entry of dirtyDocs) {
      const ok = await guardUnsavedAction(entry);
      if (!ok) {
        if (dlBtn) { dlBtn.disabled = false; dlBtn.textContent = "继续安装"; }
        return;
      }
    }

    const res = await Host.request("update.install", { filePath: dl.filePath });
    closeModal();
    if (res && res.action === "launched-installer") {
      showToast("已启动安装程序，应用即将退出完成升级");
    } else if (res && res.action === "mounted-dmg") {
      showToast("已打开新版本 DMG 磁盘映像，请拖入「应用程序」覆盖更新");
    } else {
      showToast("已下载新版本，请在打开的文件夹中替换运行");
    }
  } catch (err) {
    if (txt) txt.textContent = "下载或安装失败：" + (err && err.message ? err.message : err);
    if (dlBtn) {
      dlBtn.disabled = false;
      dlBtn.textContent = "重试下载";
    }
    showToast("更新失败：" + (err && err.message ? err.message : err));
  } finally {
    activeProgressUi = null;
  }
}

export async function openUpdateModal(prefetchedInfo) {
  if (prefetchedInfo && prefetchedInfo.ok) {
    renderUpdateResult(prefetchedInfo);
    return;
  }
  openModal("软件更新 · PearMind",
    '<div class="upd-hero">' +
      '<div class="export-spinner" style="width:26px;height:26px;border-width:3px;flex-shrink:0;"></div>' +
      '<div>' +
        '<div style="font-size:15.5px;font-weight:600;margin-bottom:3px;">正在检查新版本...</div>' +
        '<div style="font-size:12.5px;color:var(--ms-text-muted);">正在连接 GitHub Releases 获取 PearMind 最新发行版信息</div>' +
      '</div>' +
    '</div>',
    [{ label: "取消" }]
  );
  try {
    const info = await checkForUpdates();
    const mb = el("modal-backdrop");
    if (!mb || !mb.classList.contains("open")) return;
    renderUpdateResult(info);
  } catch (err) {
    const mb = el("modal-backdrop");
    if (!mb || !mb.classList.contains("open")) return;
    renderUpdateError((err && err.message) || String(err));
  }
}

export function maybeAutoCheckUpdates() {
  if (typeof location !== "undefined" && location.search.indexOf("selftest=1") >= 0) return;
  if (!isWebViewHost || (state.settings && state.settings.autoCheckUpdates === false)) return;
  const lastTs = Number((state.settings && state.settings.lastUpdateCheckTs) || 0);
  if (lastTs > 0 && Date.now() - lastTs < 12 * 3600 * 1000) return;
  setTimeout(async () => {
    try {
      const info = await checkForUpdates();
      if (info && info.hasUpdate && info.latestVersion && info.latestVersion !== state.settings.skippedUpdateVersion) {
        showToast("发现 PearMind v" + info.latestVersion + " 新版本，可在文档菜单中查看更新");
      }
    } catch (_) {}
  }, 3500);
}

MS.Updater = {
  compareVersions,
  formatBytes,
  checkForUpdates,
  openUpdateModal,
  maybeAutoCheckUpdates
};
