/* MindSpace Typography & Font Registry (Built-in Open-Source + Windows Local Fonts) */
const MS = (window.MS = window.MS || {});

export const DEFAULT_STACK = '"Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", "PingFang SC", sans-serif';

  const builtinFonts = [
    {
      id: "default",
      name: "系统默认界面字体",
      family: "",
      css: DEFAULT_STACK,
      category: "系统默认",
      license: "Windows UI",
      sample: "思维导图 PearMind 123"
    },
    {
      id: "smiley-sans",
      name: "得意黑 Smiley Sans（中英双语）",
      family: "Smiley Sans",
      css: '"Smiley Sans", "Microsoft YaHei UI", sans-serif',
      category: "内置开源字体",
      license: "SIL OFL 1.1",
      sample: "创意灵感 · 得意黑字体"
    },
    {
      id: "microsoft-yahei",
      name: "微软雅黑 Microsoft YaHei",
      family: "Microsoft YaHei",
      css: '"Microsoft YaHei", "微软雅黑", "Microsoft YaHei UI", sans-serif',
      category: "常用中文字体",
      license: "Windows System",
      sample: "清晰稳重 · 微软雅黑 2026"
    },
    {
      id: "kaiti",
      name: "楷体 KaiTi",
      family: "KaiTi",
      css: '"KaiTi", "楷体", "STKaiti", "BiauKai", cursive',
      category: "常用中文字体",
      license: "Windows System",
      sample: "温润书卷 · 楷体手写感"
    },
    {
      id: "simsun",
      name: "宋体 SimSun",
      family: "SimSun",
      css: '"SimSun", "宋体", "NSimSun", "STSong", serif',
      category: "常用中文字体",
      license: "Windows System",
      sample: "典雅正式 · 宋体正文排版"
    },
    {
      id: "simhei",
      name: "黑体 SimHei",
      family: "SimHei",
      css: '"SimHei", "黑体", "STHeiti", sans-serif',
      category: "常用中文字体",
      license: "Windows System",
      sample: "醒目有力 · 传统黑体标题"
    },
    {
      id: "fangsong",
      name: "仿宋 FangSong",
      family: "FangSong",
      css: '"FangSong", "仿宋", "STFangsong", serif',
      category: "常用中文字体",
      license: "Windows System",
      sample: "清秀工整 · 仿宋体注释"
    },
    {
      id: "dengxian",
      name: "等线 DengXian",
      family: "DengXian",
      css: '"DengXian", "等线", "Microsoft YaHei UI", sans-serif',
      category: "常用中文字体",
      license: "Windows System",
      sample: "现代简洁 · 等线阅读体验"
    },
    {
      id: "inter",
      name: "Inter（英文无衬线）",
      family: "Inter",
      css: '"Inter", "Microsoft YaHei UI", sans-serif',
      category: "内置开源字体",
      license: "SIL OFL 1.1",
      sample: "Clean UI & Thinking 2026"
    },
    {
      id: "jetbrains-mono",
      name: "JetBrains Mono（英文等宽）",
      family: "JetBrains Mono",
      css: '"JetBrains Mono", "Microsoft YaHei UI", monospace',
      category: "内置开源字体",
      license: "SIL OFL 1.1",
      sample: "fn layout() -> Node {}"
    },
    {
      id: "lora",
      name: "Lora（英文衬线+宋体）",
      family: "Lora",
      css: '"Lora", "SimSun", "Noto Serif CJK SC", serif',
      category: "内置开源字体",
      license: "SIL OFL 1.1",
      sample: "Editorial Note & Knowledge"
    },
    {
      id: "caveat",
      name: "Caveat（英文手写+楷体）",
      family: "Caveat",
      css: '"Caveat", "KaiTi", "Microsoft YaHei UI", cursive',
      category: "内置开源字体",
      license: "SIL OFL 1.1",
      sample: "Brainstorm Sketch Notes"
    }
  ];

  const byIdMap = {};
  const byFamilyMap = {};
  const CJK_FONT_RE = /[\u4e00-\u9fff]|YaHei|SimSun|SimHei|KaiTi|FangSong|DengXian|YouYuan|LiSu|Noto|Source Han|PingFang|STSong|STKaiti|STXingkai|STXinwei|STZhongsong|FZ|Alibaba|HarmonyOS|MiSans|LXGW/i;
  const RESERVED_ALIASES = new Set([
    "微软雅黑", "楷体", "宋体", "新宋体", "黑体", "仿宋", "等线",
    "microsoft yahei", "kaiti", "simsun", "nsimsun", "simhei", "fangsong", "dengxian",
    "smiley sans", "inter", "jetbrains mono", "lora", "caveat"
  ]);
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
        if (seen[key] || byFamilyMap[key] || RESERVED_ALIASES.has(key)) return;
        seen[key] = true;
        cleaned.push(name);
      });
      cleaned.sort(function (a, b) {
        const aCjk = CJK_FONT_RE.test(a) ? 0 : 1;
        const bCjk = CJK_FONT_RE.test(b) ? 0 : 1;
        if (aCjk !== bCjk) return aCjk - bCjk;
        return a.localeCompare(b, "zh-Hans-CN");
      });
      Fonts.systemFonts = cleaned;
      return cleaned;
    },

    getAllChoices: function () {
      return builtinFonts.concat(
        Fonts.systemFonts.map(function (fn) {
          return { id: fn, name: fn, family: fn, category: "Windows 本地字体" };
        })
      );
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

export { builtinFonts, Fonts };
MS.Fonts = Fonts;
