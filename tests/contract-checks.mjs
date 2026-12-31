// Node 20/22+ automated contract verification suite for PearMind v2.9.0+.
// Covers all P0/P1 reliability, Visio, AI, SVG roundtrip, modal focus isolation, IME guard,
// custom shortcuts, preset parity, and 5000-node O(1) indexing performance gates.
import { pathToFileURL } from "node:url";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const here = dirname(fileURLToPath(import.meta.url));
const base = resolve(here, "..");
const mod = (file) => import(pathToFileURL(resolve(base, "src/www/js", file + ".js")));

const listeners = new Map();
const elements = new Map();
const elem = () => ({
  children: [],
  style: {},
  classList: {
    _set: new Set(),
    add(...xs) { xs.forEach((x) => this._set.add(x)); },
    remove(...xs) { xs.forEach((x) => this._set.delete(x)); },
    toggle(x, f) {
      if (typeof f === "boolean") { if (f) this._set.add(x); else this._set.delete(x); }
      else if (this._set.has(x)) this._set.delete(x);
      else this._set.add(x);
    },
    contains(x) { return this._set.has(x); }
  },
  setAttribute(k, v) { this[k] = v; },
  getAttribute(k) { return this[k]; },
  appendChild(child) { this.children.push(child); },
  getContext: () => ({ measureText(s) { return { width: String(s || "").length * 11 }; } })
});

globalThis.window = {
  addEventListener(k, f) { listeners.set(k, f); },
  removeEventListener(k) { listeners.delete(k); },
  location: { search: "" }
};
globalThis.location = window.location;
globalThis.document = {
  readyState: "loading",
  addEventListener() {},
  getElementById: (id) => elements.get(id),
  createElement: elem,
  activeElement: { tagName: "BODY", getAttribute() {} }
};
globalThis.fetch = () => { throw new Error("Network disabled"); };

await mod("main"); // readyState === "loading" suppresses auto boot()
const { MS } = window;
const { state, hooks, Host, recordUndo, cloneDocLight, createBlankDoc, setSelection, syncSelection, findNodeInDoc } = await mod("state");
const { saveActiveSilent, guardUnsavedAction, openVisioViewer, openDocumentByPath } = await mod("search-io");
const { setupKeyboardAndPaste } = await mod("interactions");
const { renderOutline } = await mod("outline-view");

const sample = (label, dirty = false) => {
  const doc = createBlankDoc();
  doc.root.title = doc.title = label;
  return { doc, path: label + ".mind", dirty, undo: [], redo: [] };
};

const checks = [];
const check = (name, expected, actual) => {
  checks.push({ name, expected, actual, pass: JSON.stringify(expected) === JSON.stringify(actual) });
};
const assertTrue = (name, cond, detail) => {
  checks.push({ name, expected: true, actual: !!cond, detail: detail || "", pass: !!cond });
};

// 1. Background tab A save when B is active
const writes = [];
Host.request = async (kind, p) => {
  if (!["file.saveSilent", "file.save", "file.saveAs"].includes(kind)) throw new Error("Unexpected IPC " + kind);
  writes.push([p.path, JSON.parse(p.content).document.root.title]);
  return { path: p.path };
};
Host.send = () => {};
state.currentFolder = "";

const A = sample("A", true);
const B = sample("B", false);
state.docs = [A, B];
state.activeDocIdx = 1;
for (const id of ["modal-backdrop", "modal-dialog", "modal-title", "modal-body", "modal-footer"]) elements.set(id, elem());
const origSanitize = MS.Sanitize.sanitizeModalHtml;
MS.Sanitize.sanitizeModalHtml = () => "";
const guardP = guardUnsavedAction(A);
elements.get("modal-footer").children.find((b) => b.id === "unsaved-save").onclick();
const allowed = await guardP;
MS.Sanitize.sanitizeModalHtml = origSanitize;
elements.clear();
check("关闭后台 A 时选择保存，活动标签为 B", { allowed: true, writes: [["A.mind", "A"]] }, { allowed, writes: [...writes] });

// 2. Edit A then immediately switch to B within debounce
writes.length = 0;
state.activeDocIdx = 0;
hooks.onSaveState = () => {};
hooks.onSaveSilent = saveActiveSilent;
recordUndo("edit A");
A.doc.root.title = "A1";
state.activeDocIdx = 1;
await new Promise((r) => setTimeout(r, 1150));
check("编辑 A 后立即切到 B，等待自动保存", [["A.mind", "A1"]], [...writes]);

// 3. Revision safety when A2 edit happens while A1 write is in flight
state.activeDocIdx = 0;
A.dirty = true;
let finishWrite;
Host.request = () => new Promise((r) => { finishWrite = r; });
const savingP = saveActiveSilent();
recordUndo("edit while saving");
A.doc.root.title = "A2";
finishWrite({ path: A.path });
await savingP;
clearTimeout(hooks.autoSaveTimer);
clearTimeout(hooks.stateSyncTimer);
check("A1 的写入回执到达时 A2 仍待保存", true, A.dirty);

// 4. Visio XML export & no-arg toolbar preview
const layout = MS.LayoutEngine.computeLayout(A.doc, [], []);
hooks.lastLayout = layout;
const pack = MS.Visio.buildVsdxEntries(A.doc, layout);
check("导出包含 Visio 页面 XML", true, typeof pack["visio/pages/page1.xml"] === "string");
const origParser = MS.Visio.parseVisioPackage;
const reached = new Error("stop at parser boundary");
let preview = "未到达解析器";
MS.Visio.parseVisioPackage = (data) => {
  preview = data.entries?.["visio/pages/page1.xml"] ? "传入 entries" : "缺少 entries";
  throw reached;
};
try { openVisioViewer(); } catch (e) { if (e !== reached) preview = e.message; }
MS.Visio.parseVisioPackage = origParser;
check("工具栏无参数预览到达解析器且有页面", "传入 entries", preview);

// 5. Visio graph-to-tree with isolated node + mutual cycle
const page = { name: "环与独立主题", shapes: ["1", "2", "3"].map((id) => ({ id, text: "主题" + id })), connects: [] };
for (const [edge, from, to] of [["4", "2", "3"], ["5", "3", "2"]]) {
  page.connects.push({ fromSheet: edge, fromCell: "BeginX", toSheet: from }, { fromSheet: edge, fromCell: "EndX", toSheet: to });
}
const converted = MS.Visio.toMindMapDoc({ pages: [page] }, 0);
const countNodes = (n) => 1 + (n.children || []).reduce((a, ch) => a + countNodes(ch), 0);
check("Visio 转导图，孤立主题加两节点互连，能访问全部主题", 3, countNodes(converted.root));

// 6. AI settings field mapping (aiApiKey/aiEndpoint/aiModel)
const aiCalls = [];
Host.request = async (kind) => {
  if (kind !== "ai.request") throw new Error(kind);
  aiCalls.push(kind);
  const content = ['[{"title":"远程分支"}]', "远程润色", '{"title":"远程导图"}'][aiCalls.length - 1];
  return { body: JSON.stringify({ choices: [{ message: { content } }] }) };
};
const cfg = { ...state.settings, aiEnabled: true, aiApiKey: "mock-only", aiEndpoint: "https://example.invalid/v1", aiModel: "mock-model" };
await MS.AI.expandNode("计划", "swot", cfg);
await MS.AI.rewriteText("计划", "concise", cfg);
await MS.AI.textToMindMap("计划。季度。", cfg);
check("使用设置面板字段调用三种 AI 操作，模拟 IPC 次数", 3, aiCalls.length);

// 7. SVG image roundtrip + XSS script stripping inside embedded SVG
const roundtrip = (mime, innerSvg) => {
  const d = sample("插图").doc;
  const raw = mime === "svg+xml" ? (innerSvg || '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>') : "png-placeholder";
  d.root.image = { dataUrl: "data:image/" + mime + ";base64," + Buffer.from(raw).toString("base64") };
  return MS.IO.importByExtension(".mind", MS.IO.toMindSpaceJson(d), "image.mind");
};
check("PNG 前缀对照组，测试字段保留而非图像解码", true, Boolean(roundtrip("png").root.image.dataUrl));
check("插入 SVG 后 .mind 保存再读，图片字段保留", true, Boolean(roundtrip("svg+xml").root.image.dataUrl));
const dirtySvgDoc = roundtrip("svg+xml", '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script><rect width="10" height="10"/></svg>');
const decodedSafeSvg = Buffer.from(dirtySvgDoc.root.image.dataUrl.split(",")[1], "base64").toString("utf8");
assertTrue("内嵌 SVG 保留图形同时剥离 script 与 onload",
  decodedSafeSvg.includes("<rect") && !/<script/i.test(decodedSafeSvg) && !/onload=/i.test(decodedSafeSvg),
  decodedSafeSvg);

// 8. Custom shortcut rebind releases old Ctrl+S and activates Ctrl+K
let saves = 0;
state.settings.shortcuts = { ...state.settings.shortcuts, save: "Ctrl+K" };
setupKeyboardAndPaste({ saveActiveDocument() { saves++; } });
const keydown = listeners.get("keydown");
keydown({ key: "k", ctrlKey: true, preventDefault() {} });
check("自定义保存改成 Ctrl+K，触发新键位", 1, saves);
saves = 0;
keydown({ key: "s", ctrlKey: true, preventDefault() {} });
check("自定义保存改成 Ctrl+K，释放旧键位", 0, saves);

// 9. Modal keyboard isolation (Tab does not mutate background doc)
const mDoc = createBlankDoc();
state.docs = [{ doc: mDoc, path: null, dirty: false, undo: [], redo: [] }];
state.activeDocIdx = 0;
state.settings.preventNodeOverlap = false;
const modal = elem();
modal.classList.add("open");
elements.set("modal-backdrop", modal);
document.activeElement = { tagName: "BUTTON", getAttribute() {} };
const beforeTabCount = mDoc.root.children.length;
keydown({ key: "Tab", target: document.activeElement, preventDefault() {} });
check("模态框打开时按 Tab，后台新增节点数", 0, mDoc.root.children.length - beforeTabCount);
elements.clear();

// 10. Outline IME composing guard
const outline = elem();
let actions = 0;
renderOutline(outline, mDoc, mDoc.root.id, MS.PalettePresets.getById(mDoc.paletteId), { addChild() { actions++; } }, [mDoc.root.id]);
const outlineField = outline.children[0].children.find((el) => el.className === "outline-input");
outlineField.onkeydown({ key: "Enter", isComposing: true, keyCode: 229, preventDefault() {} });
check("模拟大纲输入法选词时的 Enter，结构操作数", 0, actions);
actions = 0;
outlineField.onkeydown({ key: "Enter", isComposing: false, keyCode: 13, preventDefault() {} });
check("对照组，普通 Enter 在根节点添加子项", 1, actions);

// 11. .mind sample serialization/deserialization + preset parity
const sampleDoc = createBlankDoc();
sampleDoc.root.title = "PearMind Demo";
sampleDoc.root.children = [
  MS.IO.makeBasicNode("梨想春季发布"),
  MS.IO.makeBasicNode("规划"),
  MS.IO.makeBasicNode("交付")
];
const reparsed = MS.IO.importByExtension(".mind", MS.IO.toMindSpaceJson(sampleDoc), "春季发布.mind");
check("本机保存样本的子节点数", 3, reparsed.root.children.length);
check("本机保存样本的中文文本", "梨想春季发布", reparsed.root.children[0].title);

const html = readFileSync(resolve(base, "src/www/index.html"), "utf8");
const hasKeynoteTabs = ['data-insp="style"', 'data-insp="text"', 'data-insp="layout"'].every((s) => html.includes(s));
check("Keynote 三标签格式检查器完整存在", true, hasKeynoteTabs);
check("预设配色库包含全部 65 款方案", 65, MS.PalettePresets.list.length);
const tourCount = Number(JSON.stringify(MS.Templates[0].build()).match(/(\d+) 款清新配色/)?.[1]);
check("导览中的配色数与预设数组一致", MS.PalettePresets.list.length, tourCount);
const trueBlankTpl = MS.DocLibrary && MS.DocLibrary.CURATED_TEMPLATES && MS.DocLibrary.CURATED_TEMPLATES.find((t) => t.id === "true-blank");
check("文稿库内置真正空白单节点模板", 0, trueBlankTpl ? trueBlankTpl.build().root.children.length : -1);

// 12. Non-destructive reopen-same-path + Markdown import opens as unsaved copy
const origEntry = sample("OpenOne", true);
origEntry.path = "D:\\Notes\\OpenOne.mind";
origEntry.undo = [{ label: "step1", snapshot: cloneDocLight(origEntry.doc) }];
state.docs = [origEntry, sample("Other", false)];
state.activeDocIdx = 1;
let switchedToIdx = -1;
hooks.switchDocTab = (idx) => { switchedToIdx = idx; };
let openedPathInTab = "__unset__";
let openedExtraMeta = null;
hooks.openDocInTab = (_doc, p, meta) => { openedPathInTab = p; openedExtraMeta = meta; };
await openDocumentByPath("D:\\Notes\\OpenOne.mind");
check("重开已打开文件仅激活页签且保留未保存状态与撤销栈", { switchedToIdx: 0, dirty: true, undoLen: 1 }, {
  switchedToIdx,
  dirty: origEntry.dirty,
  undoLen: origEntry.undo.length
});

Host.request = async (kind, p) => {
  if (kind === "file.openPath") {
    return { path: p.path, name: "outline.md", ext: ".md", content: "# Root\n- Child" };
  }
  return {};
};
state.docs[state.activeDocIdx].dirty = false;
await openDocumentByPath("D:\\Notes\\outline.md");
check("导入非原生 .md 格式默认以未绑定原路径的导入副本打开", { path: null, format: ".md" }, {
  path: openedPathInTab,
  format: openedExtraMeta && openedExtraMeta.importedFormat
});

// 13. 5,000-node O(1) index benchmark & lookup parity
const nodes = Array.from({ length: 5000 }, (_, i) => MS.IO.makeBasicNode("主题" + i));
for (let i = 1; i < 5000; i++) nodes[Math.floor((i - 1) / 5)].children.push(nodes[i]);
mDoc.root = nodes[0];
state.docs = [{ doc: mDoc, path: null, dirty: false, undo: [], redo: [] }];
state.activeDocIdx = 0;
const allIds = nodes.map((x) => x.id);
const t0 = performance.now();
setSelection(allIds, allIds[0]);
syncSelection(mDoc);
const sel5kMs = performance.now() - t0;
check("5000 个节点全选后仍保留全部 ID", 5000, state.selectedIds.length);
assertTrue("5000 节点全选与校验耗时 < 25ms", sel5kMs < 25, "sel5kMs=" + sel5kMs.toFixed(2));
assertTrue("O(1) findNodeInDoc 可命中深层末节点", findNodeInDoc(mDoc, nodes[4999].id)?.node === nodes[4999]);

// 14. Auto-Updater SemVer & Size Formatting
check("更新版本比较：2.9.0 -> 3.0.0 识别为新版", 1, MS.Updater.compareVersions("2.9.0", "3.0.0"));
check("更新版本比较：3.0.0 -> 3.0.0 识别为相同", 0, MS.Updater.compareVersions("3.0.0", "3.0.0"));
check("更新版本比较：3.1.0 -> 3.0.0 识别为旧版", -1, MS.Updater.compareVersions("3.1.0", "3.0.0"));
check("安装包体积格式化：2964541 bytes", "2.83 MiB", MS.Updater.formatBytes(2964541));

for (const key of ["justCreatedTimer", "autoSaveTimer", "stateSyncTimer", "toastTimer"]) clearTimeout(hooks[key]);

const report = {
  version: readFileSync(resolve(base, "VERSION"), "utf8").trim(),
  node: process.version,
  summary: {
    pass: checks.filter((c) => c.pass).length,
    fail: checks.filter((c) => !c.pass).length
  },
  sel5kMs: Number(sel5kMs.toFixed(3)),
  checks
};
console.log(JSON.stringify(report, null, 2));
if (process.argv.includes("--strict") && report.summary.fail > 0) {
  process.exitCode = 1;
}
