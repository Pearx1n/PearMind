/* MindSpace Typography & Font Registry (Built-in Open-Source + Windows Local Fonts) */
(function (global) {
  "use strict";
  const MS = (global.MS = global.MS || {});

  const DEFAULT_STACK = '"Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", "PingFang SC", sans-serif';

  const builtinFonts = [
    {
      id: "default",
      name: "系统默认界面字体",
      family: "",
      css: DEFAULT_STACK,
      category: "系统默认",
      license: "Windows UI",
      sample: "思维导图 梨想 PearMind 123"
    },
    {
      id: "smiley-sans",
      name: "得意黑 Smiley Sans",
      family: "Smiley Sans",
      css: '"Smiley Sans", "Microsoft YaHei UI", sans-serif',
      category: "内置开源字体",
      license: "SIL OFL 1.1",
      sample: "创意灵感 · 得意黑字体"
    },
    {
      id: "inter",
      name: "Inter（现代无衬线）",
      family: "Inter",
      css: '"Inter", "Microsoft YaHei UI", sans-serif',
      category: "内置开源字体",
      license: "SIL OFL 1.1",
      sample: "Clean UI & Thinking 2026"
    },
    {
      id: "jetbrains-mono",
      name: "JetBrains Mono（代码等宽）",
      family: "JetBrains Mono",
      css: '"JetBrains Mono", "Microsoft YaHei UI", monospace',
      category: "内置开源字体",
      license: "SIL OFL 1.1",
      sample: "fn layout() -> Node {}"
    },
    {
      id: "lora",
      name: "Lora（典雅衬线体）",
      family: "Lora",
      css: '"Lora", "SimSun", "Noto Serif CJK SC", serif',
      category: "内置开源字体",
      license: "SIL OFL 1.1",
      sample: "Editorial Note & Knowledge"
    },
    {
      id: "caveat",
      name: "Caveat（灵动手写体）",
      family: "Caveat",
      css: '"Caveat", "KaiTi", "Microsoft YaHei UI", cursive',
      category: "内置开源字体",
      license: "SIL OFL 1.1",
      sample: "Brainstorm Sketch Notes"
    }
  ];

  const byIdMap = {};
  const byFamilyMap = {};
  builtinFonts.forEach(function (f) {
    byIdMap[f.id] = f;
    if (f.family) byFamilyMap[f.family.toLowerCase()] = f;
  });

  const Fonts = {
    DEFAULT_STACK: DEFAULT_STACK,
    builtinFonts: builtinFonts,
    systemFonts: [],

    setSystemFonts: function (arr) {
      const seen = {};
      const cleaned = [];
      (Array.isArray(arr) ? arr : []).forEach(function (item) {
        const name = String(item || "").trim();
        if (!name || name.charAt(0) === "@") return;
        const key = name.toLowerCase();
        if (seen[key]) return;
        seen[key] = true;
        cleaned.push(name);
      });
      Fonts.systemFonts = cleaned;
      return cleaned;
    },

    findBuiltin: function (spec) {
      if (!spec) return null;
      const key = String(spec).trim();
      return byIdMap[key] || byFamilyMap[key.toLowerCase()] || null;
    },

    resolveCssFamily: function (fontSpec) {
      const raw = String(fontSpec || "").trim();
      if (!raw || raw === "default") return DEFAULT_STACK;
      const builtin = Fonts.findBuiltin(raw);
      if (builtin) return builtin.css;
      const sanitized = raw.replace(/["'<>]/g, "");
      if (!sanitized) return DEFAULT_STACK;
      return '"' + sanitized + '", "Segoe UI Variable", "Microsoft YaHei UI", sans-serif';
    },

    displayName: function (fontSpec) {
      const raw = String(fontSpec || "").trim();
      if (!raw || raw === "default") return "跟随全局默认";
      const builtin = Fonts.findBuiltin(raw);
      return builtin ? builtin.name : raw;
    }
  };

  MS.Fonts = Fonts;
})(window);
