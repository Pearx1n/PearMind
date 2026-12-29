/* MindSpace AI Assistant (Configurable Remote OpenAI-Compatible + Built-in Offline Smart Engine) */
const MS = (window.MS = window.MS || {});

  function parseJsonBlock(text) {
    const m = String(text || "").match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (!m) return null;
    try { return JSON.parse(m[0]); } catch (e) { return null; }
  }

  // Offline intelligent engines when no API key is configured
  function offlineExpand(topicTitle, mode) {
    const t = String(topicTitle || "核心主题").trim();
    if (mode === "swot") {
      return [
        { title: "优势 Strengths", children: [{ title: t + " 的核心差异化能力" }, { title: "已有资源与执行优势" }] },
        { title: "劣势 Weaknesses", children: [{ title: "当前短板与资源瓶颈" }, { title: "潜在实施复杂度" }] },
        { title: "机会 Opportunities", children: [{ title: "行业增长与新场景机会" }, { title: "效率提升与协同红利" }] },
        { title: "威胁 Threats", children: [{ title: "外部竞争与替代方案" }, { title: "合规、成本或周期风险" }] }
      ];
    }
    if (mode === "5w2h") {
      return [
        { title: "Why（为什么做）", children: [{ title: "解决的核心痛点与预期价值" }] },
        { title: "What（目标是什么）", children: [{ title: t + " 的关键交付物" }] },
        { title: "Who（谁参与）", children: [{ title: "核心负责人与目标受众" }] },
        { title: "When & Where（时间与场景）", children: [{ title: "关键里程碑与落地场景" }] },
        { title: "How & How Much（做法与成本）", children: [{ title: "执行步骤、工具与预算评估" }] }
      ];
    }
    return [
      { title: "核心定义与背景", children: [{ title: t + " 的本质与关键问题" }, { title: "前置条件与约束边界" }] },
      { title: "关键构成要素", children: [{ title: "核心模块拆解" }, { title: "支撑机制与协作流" }] },
      { title: "行动步骤与落地", children: [{ title: "近期快速验证动作" }, { title: "中长期迭代规划" }] },
      { title: "风险评估与度量", children: [{ title: "核心成功指标 (KPI)" }, { title: "潜在风险与预案" }] }
    ];
  }

  function offlineRewrite(text, style) {
    const clean = String(text || "").trim().replace(/\s+/g, " ");
    if (!clean) return "未命名主题";
    if (style === "concise") {
      return clean
        .replace(/^(关于|进行|实现|我们需要|可以尝试|进一步优化)\s*/g, "")
        .replace(/(的方面|的问题|的相关内容|工作)$/g, "")
        .slice(0, 24);
    }
    if (style === "action") {
      if (/^(完成|推进|优化|构建|设计|实现|整理|制定)/.test(clean)) return clean + "（按期交付）";
      return "推进并落地：" + clean;
    }
    if (style === "professional") {
      return "【关键事项】" + clean.replace(/。$/, "") + "（结构化推进）";
    }
    return clean;
  }

  function offlineTextToMap(rawText) {
    const text = String(rawText || "").trim();
    if (!text) return null;

    // Check if text already has markdown or indent structure
    const lines = text.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (lines.length >= 3 && (lines.some(function (l) { return /^#{1,4}\s+|^[-*•]\s+|^\d+[.、]\s+/.test(l); }))) {
      const mdLines = lines.map(function (l) {
        if (/^#\s+/.test(l)) return l;
        if (/^#{2,6}\s+/.test(l)) return l;
        if (/^[一二三四五六七八九十]+[、.]\s*/.test(l)) return "## " + l.replace(/^[一二三四五六七八九十]+[、.]\s*/, "");
        if (/^\d+[.、]\s*/.test(l)) return "### " + l.replace(/^\d+[.、]\s*/, "");
        if (/^[-*•]\s+/.test(l)) return "  - " + l.replace(/^[-*•]\s+/, "");
        return "- " + l;
      });
      return MS.IO.importByExtension(".md", mdLines.join("\n"), "长文转换导图").root;
    }

    // Sentence/paragraph clustering
    const sentences = text.split(/[。！？；\n]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    const rootTitle = sentences.length > 0 ? sentences[0].slice(0, 24) : "文本转换思维导图";
    const root = MS.IO.makeBasicNode(rootTitle);
    const body = sentences.length > 1 ? sentences.slice(1) : sentences;

    const groupSize = Math.max(2, Math.ceil(body.length / 4));
    for (let i = 0; i < body.length; i += groupSize) {
      const chunk = body.slice(i, i + groupSize);
      const branchTitle = "要点 " + (Math.floor(i / groupSize) + 1) + "：" + chunk[0].slice(0, 14);
      const branch = MS.IO.makeBasicNode(branchTitle);
      chunk.forEach(function (sent) {
        const sub = MS.IO.makeBasicNode(sent.length > 42 ? sent.slice(0, 40) + "…" : sent);
        if (sent.length > 42) sub.note = sent;
        branch.children.push(sub);
      });
      root.children.push(branch);
    }
    return root;
  }

  function normalizeAiConfig(aiCfg) {
    const c = aiCfg || {};
    return {
      enabled: c.aiEnabled !== false && c.enabled !== false,
      apiKey: String(c.apiKey || c.aiApiKey || "").trim(),
      endpoint: String(c.endpoint || c.aiEndpoint || "").trim(),
      model: String(c.model || c.aiModel || "gpt-4o-mini").trim() || "gpt-4o-mini"
    };
  }

  async function callRemoteLlm(aiCfg, systemPrompt, userContent) {
    const cfg = normalizeAiConfig(aiCfg);
    const endpoint = cfg.endpoint.replace(/\/+$/, "");
    const url = endpoint.endsWith("/chat/completions") ? endpoint : endpoint + "/chat/completions";
    const body = JSON.stringify({
      model: cfg.model,
      temperature: 0.5,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent }
      ]
    });
    const res = await MS.Host.request("ai.request", {
      url: url,
      apiKey: cfg.apiKey,
      body: body
    });
    const parsed = JSON.parse(res.body);
    const content = parsed.choices && parsed.choices[0] && parsed.choices[0].message && parsed.choices[0].message.content;
    if (!content) throw new Error("AI 返回内容为空");
    return content;
  }

  function convertTreePayload(arrOrObj) {
    if (Array.isArray(arrOrObj)) {
      return arrOrObj.map(function (item) {
        const n = MS.IO.makeBasicNode(typeof item === "string" ? item : item.title || "分支");
        if (item && Array.isArray(item.children)) {
          n.children = convertTreePayload(item.children);
        }
        return n;
      });
    }
    const root = MS.IO.makeBasicNode((arrOrObj && arrOrObj.title) || "中心主题");
    if (arrOrObj && Array.isArray(arrOrObj.children)) {
      root.children = convertTreePayload(arrOrObj.children);
    }
    return root;
  }

export const AI = {
  expandNode: async function (topic, mode, aiCfg) {
    const cfg = normalizeAiConfig(aiCfg);
    if (cfg.enabled && cfg.apiKey && cfg.endpoint) {
      const sys = "你是思维导图专家。请针对用户主题生成多维度分支，严格返回 JSON 数组：[{\"title\":\"...\",\"children\":[{\"title\":\"...\"}]}]，不要多余解释。";
      const reply = await callRemoteLlm(cfg, sys, "主题：" + topic + "\n拆解视角：" + (mode || "comprehensive"));
      const parsed = parseJsonBlock(reply);
      if (Array.isArray(parsed) && parsed.length) return convertTreePayload(parsed);
    }
    return convertTreePayload(offlineExpand(topic, mode));
  },

  rewriteText: async function (text, style, aiCfg) {
    const cfg = normalizeAiConfig(aiCfg);
    if (cfg.enabled && cfg.apiKey && cfg.endpoint) {
      const sys = "你是文案润色专家。将输入的思维导图节点文本按要求重写得更简洁有力，只输出重写后的单行文本。";
      const reply = await callRemoteLlm(cfg, sys, "风格：" + style + "\n原文：" + text);
      return reply.trim().replace(/^["「]|["」]$/g, "");
    }
    return offlineRewrite(text, style);
  },

  textToMindMap: async function (text, aiCfg) {
    const cfg = normalizeAiConfig(aiCfg);
    if (cfg.enabled && cfg.apiKey && cfg.endpoint) {
      const sys = "将用户输入的长文或图片识别文本提炼为层级清晰的思维导图，严格返回 JSON 对象：{\"title\":\"中心主题\",\"children\":[{\"title\":\"一级分支\",\"children\":[{\"title\":\"二级要点\"}]}]}";
      const reply = await callRemoteLlm(cfg, sys, text);
      const parsed = parseJsonBlock(reply);
      if (parsed && parsed.title) return convertTreePayload(parsed);
    }
    return offlineTextToMap(text);
  }
};

MS.AI = AI;
