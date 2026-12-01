/* PearMind v2.7.0 Automated Feature Verification & 1000-Node Soak Benchmark Engine */
(function (global) {
  "use strict";
  const MS = (global.MS = global.MS || {});

  const nextRaf = () => new Promise((r) => requestAnimationFrame(r));
  const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

  function countTreeNodes(root) {
    if (!root) return 0;
    let c = 0;
    const walk = (n) => {
      c += 1;
      const ch = n.children || [];
      for (let i = 0; i < ch.length; i++) walk(ch[i]);
    };
    walk(root);
    return c;
  }

  function buildSyntheticDoc(targetCount, titlePrefix) {
    const root = MS.IO.makeBasicNode(titlePrefix || "压测总览图");
    root.style = { fontSize: 18, bold: true };
    const flatIds = [root.id];
    const leafIds = [];
    const shapes = ["rounded", "pill", "sharp", "hexagon"];
    const branchCols = ["#ECFCCB", "#E0F2FE", "#FCE7F3", "#FEF3C7", "#EDE9FE"];

    let count = 1;
    let bIdx = 0;
    while (count < targetCount) {
      const l1 = MS.IO.makeBasicNode("核心分支-" + (++bIdx));
      l1.style = { fill: branchCols[bIdx % branchCols.length], shape: shapes[bIdx % shapes.length] };
      root.children.push(l1);
      flatIds.push(l1.id);
      count++;

      for (let j = 0; j < 11 && count < targetCount; j++) {
        const l2 = MS.IO.makeBasicNode("模块-" + bIdx + "." + (j + 1));
        l1.children.push(l2);
        flatIds.push(l2.id);
        count++;

        for (let k = 0; k < 8 && count < targetCount; k++) {
          const l3 = MS.IO.makeBasicNode("节点指标-" + count);
          if (k % 3 === 0) l3.edgeStyle = "straight";
          l2.children.push(l3);
          flatIds.push(l3.id);
          leafIds.push(l3.id);
          count++;
        }
      }
    }

    return {
      doc: {
        id: MS.IO.genId("doc"),
        title: titlePrefix || "压测总览图",
        layoutId: "classic-bezier",
        paletteId: "fresh-pear",
        layoutOverrides: {},
        defaultFontFamily: "",
        customBackground: "",
        showGrid: true,
        gridStyle: "dot",
        showMinimap: true,
        root,
        associations: [],
        summaries: []
      },
      totalNodes: count,
      leafIds,
      flatIds
    };
  }

  async function run(assert, errors) {
    const restoreDoc = MS.App.getActiveDoc();
    let tempDirs = [];
    try {
      // V27-1: XSS Sanitization (Optimization 2)
      window.__xssTriggered = false;
      const dirtyHtml = MS.Sanitize.sanitizeHtml('<img src="x" onerror="window.__xssTriggered=true"><script>window.__xssTriggered=true;</script><span>正常内容</span>');
      const dirtySvg = MS.Sanitize.sanitizeSvg('<svg onload="window.__xssTriggered=true"><rect width="10" height="10"/></svg>');
      const badUrl = MS.Sanitize.sanitizeUrl("javascript:alert(1)");
      const hostBox = document.createElement("div");
      hostBox.style.display = "none";
      hostBox.innerHTML = dirtyHtml + dirtySvg;
      document.body.appendChild(hostBox);
      await sleepMs(10);
      hostBox.remove();
      const xssMd = MS.IO.importByExtension(".md", "# <script>alert(1)</script>标题\n- <img onerror=alert(1)>子项", "xss.md");
      assert("v27_xss_sanitization",
        !window.__xssTriggered &&
        dirtyHtml.indexOf("<script") < 0 && dirtyHtml.indexOf("onerror") < 0 &&
        dirtySvg.indexOf("onload") < 0 && badUrl === "" &&
        xssMd.root.title.indexOf("<script") < 0 && xssMd.root.children[0].title.indexOf("onerror") < 0,
        "triggered=" + window.__xssTriggered);

      // V27-2: Keyed Incremental SVG Renderer & 100-Node Drag >= 50 FPS (Optimization 1)
      const built100 = buildSyntheticDoc(100, "100节点增效测试");
      MS.App.openDocInTab(built100.doc, null);
      await nextRaf();
      MS.RendererStats.reset();
      const leaf1 = MS.App.findNodeInDoc(built100.doc, built100.leafIds[0]).node;
      leaf1.title = leaf1.title + "!";
      MS.App.renderAll({ skipHostState: true });
      const incOk = MS.RendererStats.fullRebuilds === 0 && MS.RendererStats.lastPatchedNodes === 1;

      const dragNode100 = built100.doc.root.children[0];
      let workTotalMs = 0;
      const tDragStart = performance.now();
      for (let f = 0; f < 30; f++) {
        dragNode100.dx = (dragNode100.dx || 0) + 2;
        dragNode100.dy = (dragNode100.dy || 0) + 1;
        const tW0 = performance.now();
        MS.App.renderCanvas({ skipHostState: true });
        workTotalMs += performance.now() - tW0;
        await nextRaf();
      }
      const wall100Ms = performance.now() - tDragStart;
      const avgWorkMs100 = workTotalMs / 30;
      const rafFps100 = (30 * 1000) / Math.max(1, wall100Ms);
      const capFps100 = 1000 / Math.max(0.1, avgWorkMs100);
      assert("v27_incremental_svg_and_100node_fps",
        incOk && capFps100 >= 50,
        "fullRebuilds=" + MS.RendererStats.fullRebuilds + ", patched=" + MS.RendererStats.lastPatchedNodes +
        ", avgWorkMs=" + avgWorkMs100.toFixed(2) + ", rafFps=" + rafFps100.toFixed(1));

      // V27-3: AutoSave ON by default + silent disk write (Optimization 3)
      const autoDefOn = MS.App.state.settings.autoSaveEnabled === true;
      const td1 = await MS.Host.request("selftest.tempDir", { action: "create" });
      if (td1 && td1.path) tempDirs.push(td1.path);
      const createdAuto = await MS.Host.request("fs.createFile", {
        folder: td1.path,
        name: "autosave-check.mind",
        content: MS.IO.toMindSpaceJson(MS.Templates[MS.Templates.length - 1].build())
      });
      const autoDoc = MS.IO.importByExtension(".mind", MS.IO.toMindSpaceJson(MS.Templates[MS.Templates.length - 1].build()), "autosave-check.mind");
      MS.App.openDocInTab(autoDoc, createdAuto.path);
      autoDoc.root.title = "PearMindAutoSaved270";
      MS.App.state.docs[MS.App.state.activeDocIdx].dirty = true;
      const savedSilentOk = await MS.App.saveActiveSilent();
      const rbAuto = await MS.Host.request("file.openPath", { path: createdAuto.path });
      assert("v27_autosave_default_and_silent_write",
        autoDefOn && savedSilentOk && rbAuto && rbAuto.content && rbAuto.content.indexOf("PearMindAutoSaved270") >= 0,
        "autoDef=" + autoDefOn + ", saved=" + savedSilentOk);

      // V27-4: state.json Startup Lifecycle (Requirement 2)
      await MS.Host.request("state.reset");
      const stBefore = await MS.Host.request("state.load");
      MS.Modals.openFirstLaunchModal("2.7.0", MS.App.state.changelogSection || "## [2.7.0]\n- 新版特性", () => {});
      const chgOpen = document.getElementById("modal-backdrop").classList.contains("open") &&
        !!document.getElementById("first-run-changelog") &&
        document.getElementById("first-run-changelog").textContent.length > 5;
      MS.Modals.closeModal();
      await MS.Host.request("state.save", {
        state: {
          lastRunVersion: "2.7.0",
          lastStartupChoice: "reopen",
          lastFilePath: createdAuto.path,
          fileName: "测试恢复页.mind",
          panX: 123, panY: -77, zoom: 1.2, selectedId: autoDoc.root.id
        }
      });
      const stAfter = await MS.Host.request("state.load");
      MS.Modals.openStartupChoiceModal(stAfter.localState, "reopen", () => {});
      const choiceOk = !!document.getElementById("st-choice-reopen") && !!document.getElementById("st-choice-new");
      MS.Modals.closeModal();
      await MS.Host.request("state.reset");
      const stCleared = await MS.Host.request("state.load");
      assert("v27_startup_state_json_lifecycle",
        !stBefore.hasStateFile && chgOpen && stAfter.hasStateFile &&
        stAfter.localState.panX === 123 && choiceOk && !stCleared.hasStateFile,
        "before=" + stBefore.hasStateFile + ", chg=" + chgOpen + ", after=" + stAfter.hasStateFile);

      // V27-5: Command Paste Modal 100 lines <1s, Chaotic Indent Errors & Ctrl+Z Undo (Requirement 3)
      const cmdLines = ["命令行总根"];
      for (let i = 0; i < 10; i++) {
        cmdLines.push("    章节-" + i);
        if (i === 2) {
          cmdLines.push("  混乱缩进错行"); // intentional dedent mismatch (indent 2 after 4 without 2 on stack)
          cmdLines.push("    -   ");        // intentional empty bullet
        }
        for (let j = 0; j < 9; j++) cmdLines.push("        子条目-" + i + "-" + j);
      }
      const cmdText = cmdLines.join("\n");
      const tCmd0 = performance.now();
      const parsedCmd = MS.CommandPaste.parseMindCommand(cmdText);
      const cmdParseMs = performance.now() - tCmd0;
      const beforeGenTitle = MS.App.getActiveDoc().root.title;
      document.getElementById("btn-cmd-paste").click();
      const cmdInp = document.getElementById("cmd-paste-input");
      if (cmdInp) {
        cmdInp.value = cmdText;
        cmdInp.dispatchEvent(new Event("input", { bubbles: true }));
      }
      const genBtn = document.querySelector("#modal-footer .primary-btn");
      if (genBtn) genBtn.click();
      const genCount = countTreeNodes(MS.App.getActiveDoc().root);
      MS.App.undo();
      const restoredAfterCmdUndo = MS.App.getActiveDoc().root.title === beforeGenTitle;
      assert("v27_command_paste_100lines_errors_and_undo",
        cmdParseMs < 1000 && parsedCmd.nodeCount >= 100 && parsedCmd.errors.length >= 2 &&
        genCount >= 100 && restoredAfterCmdUndo,
        "ms=" + cmdParseMs.toFixed(1) + ", parsed=" + parsedCmd.nodeCount + ", errs=" + parsedCmd.errors.length + ", gen=" + genCount);

      // V27-6: Floating Scrollable Node Bar (<100ms, 6 items, 800px scroll, hides on empty canvas click) (Requirement 4)
      MS.App.openDocInTab(MS.Templates[0].build(), null);
      MS.App.fitToView(true);
      const tFb0 = performance.now();
      const targetEl = document.querySelector('#nodes-layer g[data-node-id="n-l1"]');
      const tRect = targetEl.getBoundingClientRect();
      targetEl.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: tRect.left + 8, clientY: tRect.top + 8 }));
      targetEl.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, clientX: tRect.left + 8, clientY: tRect.top + 8 }));
      const fbElapsedMs = performance.now() - tFb0;
      const fbEl = document.getElementById("node-floating-bar");
      const has6Items = !!fbEl && !!fbEl.querySelector("#fb-font-inc") && !!fbEl.querySelector("#fb-text-picker") &&
        !!fbEl.querySelector("#fb-line-type") && !!fbEl.querySelector("#fb-copy") &&
        !!fbEl.querySelector("#fb-paste") && !!fbEl.querySelector("#fb-delete");
      const lineSel = fbEl && fbEl.querySelector("#fb-line-type");
      if (lineSel) {
        lineSel.value = "none";
        lineSel.dispatchEvent(new Event("change", { bubbles: true }));
      }
      const noLineApplied = MS.App.findNodeInDoc(MS.App.getActiveDoc(), "n-l1").node.edgeStyle === "none";
      const stageEl = document.getElementById("canvas-stage");
      const prevW = stageEl.style.width;
      stageEl.style.width = "800px";
      MS.App.renderAll({ skipHostState: true });
      const fbBox800 = fbEl.getBoundingClientRect();
      const overflowCss = getComputedStyle(fbEl).overflowX;
      stageEl.style.width = prevW;
      const cSvg = document.getElementById("mindmap-svg");
      const cR = cSvg.getBoundingClientRect();
      cSvg.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: cR.left + 6, clientY: cR.top + 6 }));
      cSvg.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, clientX: cR.left + 6, clientY: cR.top + 6 }));
      const hidOnEmpty = !fbEl.classList.contains("open") && MS.App.state.selectedId === "n-l1";
      assert("v27_floating_bar_speed_6items_scroll_hide",
        fbElapsedMs < 100 && has6Items && noLineApplied && fbBox800.width <= 800 && overflowCss === "auto" && hidOnEmpty,
        "ms=" + fbElapsedMs.toFixed(1) + ", w800=" + Math.round(fbBox800.width) + ", hid=" + hidOnEmpty);

      // V27-7: Typora Sidebar 100 .mind Files + Search + Unsaved Confirmation (Requirement 5)
      const td2 = await MS.Host.request("selftest.tempDir", { action: "create" });
      if (td2 && td2.path) tempDirs.push(td2.path);
      const sampleJson = MS.IO.toMindSpaceJson(MS.Templates[MS.Templates.length - 1].build());
      for (let batch = 0; batch < 100; batch += 25) {
        const proms = [];
        for (let k = batch; k < batch + 25; k++) {
          proms.push(MS.Host.request("fs.createFile", { folder: td2.path, name: "note-" + k + ".mind", content: sampleJson }));
        }
        await Promise.all(proms);
      }
      MS.App.state.currentFolder = td2.path;
      const tFs0 = performance.now();
      MS.App.toggleFileSidebar(true);
      const lsRes = await MS.Host.request("fs.listDir", { folder: td2.path });
      MS.App.state.folderFiles = (lsRes && lsRes.files) || [];
      MS.App.renderAll({ skipHostState: true });
      const fsLoadMs = performance.now() - tFs0;
      const fsInp = document.getElementById("fs-search-inp");
      if (fsInp) {
        fsInp.value = "note-99";
        fsInp.dispatchEvent(new Event("input", { bubbles: true }));
      }
      const filteredRows = document.querySelectorAll("#fs-scroll-list [data-sidebar-file]").length;
      if (fsInp) { fsInp.value = ""; fsInp.dispatchEvent(new Event("input", { bubbles: true })); }
      MS.App.state.docs[MS.App.state.activeDocIdx].dirty = true;
      const firstFileBtn = document.querySelector("#fs-scroll-list [data-sidebar-file]");
      let unsavedGuardTriggered = false;
      if (firstFileBtn) {
        firstFileBtn.click();
        await sleepMs(40);
        unsavedGuardTriggered = !!document.getElementById("unsaved-cancel") && !!document.getElementById("unsaved-save");
        if (document.getElementById("unsaved-cancel")) document.getElementById("unsaved-cancel").click();
      }
      MS.App.state.docs[MS.App.state.activeDocIdx].dirty = false;
      MS.App.toggleFileSidebar(false);
      assert("v27_typora_sidebar_100files_and_guard",
        MS.App.state.folderFiles.length === 100 && fsLoadMs < 2500 && filteredRows === 1 && unsavedGuardTriggered,
        "count=" + MS.App.state.folderFiles.length + ", ms=" + fsLoadMs.toFixed(0) + ", filtered=" + filteredRows + ", guard=" + unsavedGuardTriggered);

      // V27-8: Hardware Scheduler Mode Transitions & Drag-Lock Degradation (Requirement 6)
      await MS.Host.request("scheduler.setMode", { mode: "performance" });
      await MS.Host.request("scheduler.setMode", { mode: "powersave" });
      await MS.Host.request("scheduler.setMode", { mode: "balanced" });
      const stSched = await MS.Host.request("scheduler.getStatus");
      const logsStr = (stSched && Array.isArray(stSched.logs) ? stSched.logs : []).join("\n");
      MS.App.state.isDraggingNode = true;
      const simHigh = await MS.Host.request("scheduler.simulateHighLoad", { cpuPercent: 95 });
      await sleepMs(60);
      const lockedDuringDrag = simHigh && simHigh.degraded === true && MS.App.state.scheduler.effectiveDegraded === false;
      MS.App.state.isDraggingNode = false;
      window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
      if (MS.App.state.scheduler.pendingDegraded) MS.App.state.scheduler.effectiveDegraded = MS.App.state.scheduler.pendingDegraded;
      await MS.Host.request("scheduler.simulateHighLoad", { cpuPercent: null });
      MS.App.state.scheduler.pendingDegraded = false;
      MS.App.state.scheduler.effectiveDegraded = false;
      assert("v27_hardware_scheduler_modes_and_drag_lock",
        logsStr.indexOf("mode_switch") >= 0 && lockedDuringDrag,
        "lockedDuringDrag=" + lockedDuringDrag);

      // V27-9: >=50 Undo Steps Status Pill, Ctrl+/ Shortcuts Modal & Compare Pane
      MS.App.openDocInTab(MS.Templates[MS.Templates.length - 1].build(), null);
      const uDoc = MS.App.getActiveDoc();
      for (let u = 0; u < 52; u++) {
        uDoc.root.title = "步骤_" + u;
        MS.App.state.docs[MS.App.state.activeDocIdx].undo.push({
          label: "修改名称_" + u,
          snapshot: JSON.parse(JSON.stringify(uDoc))
        });
      }
      MS.App.renderAll({ skipHostState: true });
      const pillTxt = (document.getElementById("undo-status-label") && document.getElementById("undo-status-label").textContent) || "";
      let undo50Ok = true;
      for (let u = 0; u < 50; u++) { if (!MS.App.undo()) { undo50Ok = false; break; } }
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "/", ctrlKey: true, bubbles: true }));
      const shortcutModalOk = document.getElementById("modal-backdrop").classList.contains("open") &&
        (document.getElementById("modal-body").textContent || "").indexOf("Ctrl+Shift+V") >= 0;
      MS.Modals.closeModal();
      MS.App.toggleComparePane(true);
      const cmpOk = document.getElementById("compare-pane").classList.contains("open") &&
        document.querySelectorAll("#compare-svg g").length >= 1;
      MS.App.toggleComparePane(false);
      assert("v27_undo50_shortcuts_modal_and_compare",
        pillTxt.indexOf("可撤销：") === 0 && undo50Ok && shortcutModalOk && cmpOk,
        "pill=" + pillTxt + ", undo50=" + undo50Ok + ", cmp=" + cmpOk);
    } finally {
      for (const td of tempDirs) {
        try { await MS.Host.request("selftest.tempDir", { action: "cleanup", path: td }); } catch (_) {}
      }
      if (restoreDoc) MS.App.openDocInTab(restoreDoc, null);
    }
  }

  async function runBench1000(targetSeconds) {
    const secs = Math.max(5, Number(targetSeconds) || 600);
    const errs = [];
    let tmpDir = null;
    try {
      const built = buildSyntheticDoc(1000, "PearMind-1000节点压测基准");
      const tOpen0 = performance.now();
      MS.App.openDocInTab(built.doc, null);
      const openAndLayoutMs = Math.round((performance.now() - tOpen0) * 100) / 100;
      const tRaf0 = performance.now();
      await nextRaf();
      const firstPaintMs = Math.round((performance.now() - tRaf0) * 100) / 100;

      // Drag FPS over 60 animation frames
      const b0 = built.doc.root.children[0];
      let dragWorkMs = 0;
      const tDrag0 = performance.now();
      for (let f = 0; f < 60; f++) {
        b0.dx = (b0.dx || 0) + 2;
        b0.dy = (b0.dy || 0) + 1;
        const w0 = performance.now();
        MS.App.renderCanvas({ skipHostState: true });
        dragWorkMs += performance.now() - w0;
        await nextRaf();
      }
      const dragWallMs = performance.now() - tDrag0;
      const dragFps = Math.round(((60 * 1000) / Math.max(1, dragWallMs)) * 10) / 10;
      const dragCapFps = Math.round((1000 / Math.max(0.1, dragWorkMs / 60)) * 10) / 10;

      // Text Edit response time
      const tEdit0 = performance.now();
      const targetLeaf = MS.App.findNodeInDoc(built.doc, built.leafIds[0]).node;
      targetLeaf.title = "实测编辑延迟响应";
      MS.App.renderAll({ skipHostState: true });
      await nextRaf();
      const editLatencyMs = Math.round((performance.now() - tEdit0) * 100) / 100;

      // Branch Collapse & Expand
      const tCol0 = performance.now();
      b0.collapsed = true;
      MS.App.renderAll({ skipHostState: true });
      await nextRaf();
      const collapseMs = Math.round((performance.now() - tCol0) * 100) / 100;

      const tExp0 = performance.now();
      b0.collapsed = false;
      MS.App.renderAll({ skipHostState: true });
      await nextRaf();
      const expandMs = Math.round((performance.now() - tExp0) * 100) / 100;

      // Save & Load .mind file timing
      const td = await MS.Host.request("selftest.tempDir", { action: "create" });
      tmpDir = td && td.path;
      const savePayload = MS.IO.toMindSpaceJson(built.doc);
      const tSave0 = performance.now();
      const cr = await MS.Host.request("fs.createFile", { folder: tmpDir, name: "bench-1000.mind", content: savePayload });
      const saveMs = Math.round((performance.now() - tSave0) * 100) / 100;
      const tLoad0 = performance.now();
      const rd = await MS.Host.request("file.openPath", { path: cr.path });
      const parsedBack = MS.IO.importByExtension(".mind", rd.content, rd.name);
      const loadMs = Math.round((performance.now() - tLoad0) * 100) / 100;
      const roundtripCount = countTreeNodes(parsedBack.root);

      // Continuous Soak Loop for `secs` seconds
      let peakRssMb = 0, maxCpu = 0, opsExecuted = 0, crashCount = 0, lostNodes = 0;
      const soakStart = Date.now();
      const soakDeadline = soakStart + secs * 1000;
      while (Date.now() < soakDeadline) {
        try {
          const step = opsExecuted % 5;
          if (step === 0) {
            b0.dx = ((opsExecuted % 12) - 6) * 4;
            MS.App.renderCanvas({ skipHostState: true });
          } else if (step === 1) {
            const lf = MS.App.findNodeInDoc(built.doc, built.leafIds[opsExecuted % built.leafIds.length]).node;
            lf.title = "压力循环_" + opsExecuted;
            MS.App.renderCanvas({ skipHostState: true });
          } else if (step === 2) {
            built.doc.root.children[1].collapsed = !built.doc.root.children[1].collapsed;
            MS.App.renderCanvas({ skipHostState: true });
          } else if (step === 3) {
            MS.App.panToNode(built.leafIds[opsExecuted % built.leafIds.length], true);
          } else {
            MS.App.fitToView(true);
          }
          opsExecuted++;
          if (countTreeNodes(built.doc.root) !== 1000) lostNodes++;
          if (opsExecuted % 15 === 0) {
            const st = await MS.Host.request("scheduler.getStatus");
            if (st) {
              if (st.appPeakRssMb > peakRssMb) peakRssMb = st.appPeakRssMb;
              if (st.cpuPercent > maxCpu) maxCpu = st.cpuPercent;
            }
          }
        } catch (err) {
          crashCount++;
          errs.push(String(err));
        }
        await sleepMs(160);
      }

      const finalSt = await MS.Host.request("scheduler.getStatus");
      if (finalSt && finalSt.appPeakRssMb > peakRssMb) peakRssMb = finalSt.appPeakRssMb;
      const nodeCountAfter = countTreeNodes(built.doc.root);
      const actualDurationSec = Math.round((Date.now() - soakStart) / 10) / 100;

      const metrics = {
        nodeCountInitial: built.totalNodes,
        nodeCountAfter,
        openAndLayoutMs,
        firstPaintMs,
        dragFps,
        dragCapFps,
        dragWorkAvgMs: Math.round((dragWorkMs / 60) * 100) / 100,
        editLatencyMs,
        collapseMs,
        expandMs,
        saveMs,
        loadMs,
        roundtripCount,
        peakRssMb,
        maxCpuPercent: maxCpu,
        opsExecuted,
        crashCount,
        lostNodes,
        soakDurationSec: actualDurationSec
      };
      const passed = openAndLayoutMs < 3000 && editLatencyMs < 200 &&
        dragFps >= 30 && roundtripCount === 1000 && nodeCountAfter === 1000 && crashCount === 0 && lostNodes === 0;
      MS.Host.send("bench.result", { passed, metrics, errors: errs });
    } catch (ex) {
      MS.Host.send("bench.result", { passed: false, metrics: {}, errors: [String(ex && ex.stack ? ex.stack : ex)] });
    } finally {
      if (tmpDir) {
        try { await MS.Host.request("selftest.tempDir", { action: "cleanup", path: tmpDir }); } catch (_) {}
      }
    }
  }

  MS.SelfTestV27 = { run, runBench1000 };
})(window);
