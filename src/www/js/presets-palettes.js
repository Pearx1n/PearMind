/* MindSpace for Windows 11 - 64 Built-in Color Schemes */
const MS = (window.MS = window.MS || {});

function p(id, name, category, isDark, bg, grid, rootFill, rootText, branchColors, nodeFill, nodeText, nodeBorder, assocColor, extra) {
    return Object.assign({
      id: id,
      name: name,
      category: category,
      isDark: isDark,
      bg: bg,
      grid: grid,
      rootFill: rootFill,
      rootText: rootText,
      branchColors: branchColors,
      nodeFill: nodeFill,
      nodeText: nodeText,
      nodeBorder: nodeBorder,
      assocColor: assocColor || branchColors[0]
    }, extra || {});
  }

  const PALETTES = [
    // 清新明亮 (19) — Default: PearMind · Liquid Glass
    p("fresh-pear", "梨想 · 液态玻璃", "清新明亮", false, "#F8F9FB", "rgba(29,29,31,0.15)", "#FFFFFF", "#1D1D1F", ["#3987F9", "#9A60ED", "#13B480", "#F78C37", "#ED597B", "#35AECB"], "#FFFFFF", "#1D1D1F", "rgba(29,29,31,0.10)", "#007AFF", { isLiquidGlass: true }),
    p("azure-breeze", "晴空蔚蓝", "清新明亮", false, "#F8FAFC", "#E2E8F0", "#2563EB", "#FFFFFF", ["#2563EB", "#0EA5E9", "#10B981", "#8B5CF6", "#F59E0B", "#EC4899"], "#FFFFFF", "#0F172A", "#CBD5E1"),
    p("mint-spring", "薄荷新绿", "清新明亮", false, "#F4FBF8", "#D1FAE5", "#059669", "#FFFFFF", ["#059669", "#0D9488", "#3B82F6", "#84CC16", "#F59E0B", "#06B6D4"], "#FFFFFF", "#064E3B", "#A7F3D0"),
    p("sakura-mist", "樱花浅粉", "清新明亮", false, "#FFF8FA", "#FCE7F3", "#DB2777", "#FFFFFF", ["#DB2777", "#F43F5E", "#A855F7", "#F59E0B", "#0EA5E9", "#10B981"], "#FFFFFF", "#4C0519", "#FBCFE8"),
    p("lavender-cloud", "薰衣柔紫", "清新明亮", false, "#FAF8FF", "#EDE9FE", "#7C3AED", "#FFFFFF", ["#7C3AED", "#6366F1", "#EC4899", "#06B6D4", "#10B981", "#F59E0B"], "#FFFFFF", "#2E1065", "#DDD6FE"),
    p("sunny-citrus", "晨曦柑橘", "清新明亮", false, "#FFFBF2", "#FEF3C7", "#EA580C", "#FFFFFF", ["#EA580C", "#F59E0B", "#10B981", "#0EA5E9", "#E11D48", "#8B5CF6"], "#FFFFFF", "#431407", "#FDE68A"),
    p("nordic-snow", "北欧极简白", "清新明亮", false, "#FFFFFF", "#F1F5F9", "#0F172A", "#FFFFFF", ["#334155", "#2563EB", "#0D9488", "#D97706", "#7C3AED", "#E11D48"], "#F8FAFC", "#0F172A", "#CBD5E1"),
    p("glacier-ice", "冰川清泉", "清新明亮", false, "#F0F9FF", "#E0F2FE", "#0284C7", "#FFFFFF", ["#0284C7", "#06B6D4", "#2563EB", "#14B8A6", "#6366F1", "#38BDF8"], "#FFFFFF", "#0C4A6E", "#BAE6FD"),
    p("matcha-latte", "抹茶拿铁", "清新明亮", false, "#F7FAF2", "#E2ECD5", "#4D7C0F", "#FFFFFF", ["#4D7C0F", "#65A30D", "#0D9488", "#D97706", "#059669", "#78716C"], "#FFFFFF", "#1A2E05", "#BEF264"),
    p("peach-soda", "蜜桃气泡", "清新明亮", false, "#FFF7F5", "#FFE4DF", "#F97316", "#FFFFFF", ["#F97316", "#FB7185", "#F59E0B", "#EC4899", "#14B8A6", "#8B5CF6"], "#FFFFFF", "#450A0A", "#FED7AA"),
    p("seafoam-breeze", "海盐苏打", "清新明亮", false, "#F2FCFC", "#CCFBF1", "#0D9488", "#FFFFFF", ["#0D9488", "#06B6D4", "#3B82F6", "#10B981", "#6366F1", "#F43F5E"], "#FFFFFF", "#134E4A", "#99F6E4"),
    p("lemon-verbena", "柠檬马鞭草", "清新明亮", false, "#FEFCE8", "#FEF08A", "#CA8A04", "#FFFFFF", ["#CA8A04", "#65A30D", "#0284C7", "#EA580C", "#0D9488", "#9333EA"], "#FFFFFF", "#422006", "#FDE047"),
    p("lilac-morning", "丁香晨雾", "清新明亮", false, "#FDF7FF", "#F3E8FF", "#9333EA", "#FFFFFF", ["#9333EA", "#C026D3", "#4F46E5", "#EC4899", "#0891B2", "#16A34A"], "#FFFFFF", "#3B0764", "#E9D5FF"),
    p("coral-reef", "珊瑚海岸", "清新明亮", false, "#FFF6F6", "#FFE4E6", "#E11D48", "#FFFFFF", ["#E11D48", "#F97316", "#0EA5E9", "#10B981", "#8B5CF6", "#F59E0B"], "#FFFFFF", "#4C0519", "#FECDD3"),
    p("sky-paper", "云端信笺", "清新明亮", false, "#F6F8FC", "#E5EBF5", "#3B82F6", "#FFFFFF", ["#3B82F6", "#6366F1", "#14B8A6", "#F59E0B", "#EC4899", "#64748B"], "#FFFFFF", "#1E293B", "#CBD5E1"),
    p("bamboo-dew", "青竹晨露", "清新明亮", false, "#F3FAF6", "#DCFCE7", "#16A34A", "#FFFFFF", ["#16A34A", "#059669", "#0284C7", "#84CC16", "#0D9488", "#EA580C"], "#FFFFFF", "#052E16", "#BBF7D0"),
    p("apricot-milk", "杏仁奶昔", "清新明亮", false, "#FDF9F3", "#F3E8D8", "#B45309", "#FFFFFF", ["#B45309", "#D97706", "#059669", "#2563EB", "#DC2626", "#7C3AED"], "#FFFFFF", "#451A03", "#FDE68A"),
    p("rainbow-pop", "彩虹糖果", "清新明亮", false, "#FAFAFA", "#EAEAEA", "#4F46E5", "#FFFFFF", ["#EF4444", "#F59E0B", "#10B981", "#06B6D4", "#3B82F6", "#A855F7", "#EC4899"], "#FFFFFF", "#18181B", "#D4D4D8"),
    p("macaron-pastel", "马卡龙甜点", "清新明亮", false, "#FFF9FB", "#F3E8EE", "#6366F1", "#FFFFFF", ["#F472B6", "#38BDF8", "#34D399", "#FBBF24", "#A78BFA", "#FB7185"], "#FFFFFF", "#334155", "#E2E8F0"),

    // 商务专业 (16)
    p("executive-navy", "深蓝高管", "商务专业", false, "#F5F7FA", "#E2E8F0", "#1E3A8A", "#FFFFFF", ["#1E40AF", "#0369A1", "#0F766E", "#4338CA", "#B45309", "#475569"], "#FFFFFF", "#0F172A", "#94A3B8"),
    p("slate-mono", "极简黑白灰", "商务专业", false, "#FAFAFA", "#E4E4E7", "#18181B", "#FFFFFF", ["#27272A", "#3F3F46", "#52525B", "#71717A", "#18181B", "#4B5563"], "#FFFFFF", "#09090B", "#D4D4D8"),
    p("mckinsey-blue", "麦肯锡咨询", "商务专业", false, "#F8FAFC", "#E2E8F0", "#0C4A6E", "#FFFFFF", ["#0284C7", "#0369A1", "#0F766E", "#334155", "#1D4ED8", "#0EA5E9"], "#FFFFFF", "#0F172A", "#CBD5E1"),
    p("wallstreet-steel", "华尔街钢铁", "商务专业", false, "#F3F4F6", "#E5E7EB", "#1F2937", "#FFFFFF", ["#1E40AF", "#047857", "#B91C1C", "#4B5563", "#6D28D9", "#B45309"], "#FFFFFF", "#111827", "#9CA3AF"),
    p("harvard-crimson", "哈佛深红", "商务专业", false, "#FAF7F7", "#EDE4E4", "#881337", "#FFFFFF", ["#9F1239", "#1E3A8A", "#374151", "#0F766E", "#B45309", "#4338CA"], "#FFFFFF", "#1F2937", "#D6D3D1"),
    p("emerald-finance", "金融翠绿", "商务专业", false, "#F6FAF8", "#E1ECE6", "#065F46", "#FFFFFF", ["#047857", "#0F766E", "#1D4ED8", "#334155", "#B45309", "#0369A1"], "#FFFFFF", "#064E3B", "#A7F3D0"),
    p("indigo-product", "产品架构蓝", "商务专业", false, "#F7F8FC", "#E0E7FF", "#3730A3", "#FFFFFF", ["#4338CA", "#2563EB", "#0891B2", "#059669", "#7C3AED", "#D97706"], "#FFFFFF", "#1E1B4B", "#C7D2FE"),
    p("graphite-pro", "石墨工程灰", "商务专业", false, "#F4F5F7", "#DFE1E6", "#172B4D", "#FFFFFF", ["#0052CC", "#00875A", "#FF991F", "#DE350B", "#6554C0", "#00B8D9"], "#FFFFFF", "#172B4D", "#C1C7D0"),
    p("cobalt-legal", "法务钴蓝", "商务专业", false, "#F6F8FB", "#E2E8F0", "#1D4ED8", "#FFFFFF", ["#1E40AF", "#3B82F6", "#475569", "#0D9488", "#6366F1", "#9333EA"], "#FFFFFF", "#0F172A", "#BFDBFE"),
    p("sandstone-consult", "砂岩商业报告", "商务专业", false, "#FAF8F5", "#EAE5DC", "#334155", "#FFFFFF", ["#0F766E", "#B45309", "#1E40AF", "#9F1239", "#475569", "#65A30D"], "#FFFFFF", "#1E293B", "#D6D3D1"),
    p("teal-bi", "商业智能青", "商务专业", false, "#F4FAFA", "#DCF0F0", "#115E59", "#FFFFFF", ["#0F766E", "#0284C7", "#2563EB", "#4F46E5", "#059669", "#D97706"], "#FFFFFF", "#134E4A", "#99F6E4"),
    p("amber-okr", "目标管理金", "商务专业", false, "#FAF9F5", "#ECE7D8", "#92400E", "#FFFFFF", ["#B45309", "#1E40AF", "#047857", "#6D28D9", "#334155", "#DC2626"], "#FFFFFF", "#292524", "#E7E5E4"),
    p("plum-strategy", "战略规划紫", "商务专业", false, "#F9F7FA", "#EAE2EE", "#581C87", "#FFFFFF", ["#6B21A8", "#1E40AF", "#0F766E", "#BE185D", "#B45309", "#334155"], "#FFFFFF", "#1E1B4B", "#D8B4FE"),
    p("swiss-grid", "瑞士网格", "商务专业", false, "#FFFFFF", "#E5E7EB", "#DC2626", "#FFFFFF", ["#111827", "#DC2626", "#2563EB", "#4B5563", "#059669", "#D97706"], "#F9FAFB", "#111827", "#D1D5DB"),
    p("royal-oxford", "牛津学术蓝", "商务专业", false, "#F7F9FC", "#DDE5F2", "#002147", "#FFFFFF", ["#002147", "#1D4ED8", "#0F766E", "#7C2D12", "#4C1D95", "#334155"], "#FFFFFF", "#0F172A", "#CBD5E1"),
    p("carbon-white", "极净白纸", "商务专业", false, "#FFFFFF", "#F4F4F5", "#2563EB", "#FFFFFF", ["#2563EB", "#10B981", "#F59E0B", "#8B5CF6", "#EC4899", "#0EA5E9"], "#FFFFFF", "#18181B", "#E4E4E7"),

    // 暗夜深邃 (16)
    p("midnight-obsidian", "午夜黑曜石", "暗夜深邃", true, "#0B1120", "#1E293B", "#3B82F6", "#FFFFFF", ["#60A5FA", "#34D399", "#A78BFA", "#FBBF24", "#F472B6", "#38BDF8"], "#1E293B", "#F1F5F9", "#334155"),
    p("cyber-neon", "赛博霓虹", "暗夜深邃", true, "#090912", "#1E1B4B", "#EC4899", "#FFFFFF", ["#22D3EE", "#F472B6", "#A78BFA", "#4ADE80", "#FACC15", "#38BDF8"], "#151528", "#F8FAFC", "#312E81"),
    p("nord-dark", "北欧极夜", "暗夜深邃", true, "#2E3440", "#3B4252", "#5E81AC", "#ECEFF4", ["#88C0D0", "#81A1C1", "#A3BE8C", "#EBCB8B", "#B48EAD", "#D08770"], "#3B4252", "#ECEFF4", "#4C566A"),
    p("dracula-night", "德古拉暗紫", "暗夜深邃", true, "#21222C", "#282A36", "#BD93F9", "#21222C", ["#FF79C6", "#8BE9FD", "#50FA7B", "#FFB86C", "#BD93F9", "#F1FA8C"], "#282A36", "#F8F8F2", "#44475A"),
    p("tokyo-night", "东京夜色", "暗夜深邃", true, "#1A1B26", "#24283B", "#7AA2F7", "#1A1B26", ["#7AA2F7", "#BB9AF7", "#7DCFFF", "#9ECE6A", "#E0AF68", "#F7768E"], "#24283B", "#C0CAF5", "#414868"),
    p("aurora-borealis", "极光森林", "暗夜深邃", true, "#06141B", "#11212D", "#10B981", "#FFFFFF", ["#34D399", "#2DD4BF", "#38BDF8", "#A78BFA", "#6EE7B7", "#FBBF24"], "#11212D", "#E2F1F8", "#253745"),
    p("monokai-pro", "莫奈代码夜", "暗夜深邃", true, "#1E1E1E", "#2D2D2D", "#FFD866", "#1E1E1E", ["#FF6188", "#FC9867", "#FFD866", "#A9DC76", "#78DCE8", "#AB9DF2"], "#2A2A2A", "#FCFCFA", "#404040"),
    p("catppuccin-mocha", "摩卡可可夜", "暗夜深邃", true, "#1E1E2E", "#313244", "#89B4FA", "#11111B", ["#F38BA8", "#FAB387", "#F9E2AF", "#A6E3A1", "#89DCEB", "#CBA6F7"], "#313244", "#CDD6F4", "#45475A"),
    p("deep-space", "深空星云", "暗夜深邃", true, "#0A0A14", "#17172B", "#6366F1", "#FFFFFF", ["#818CF8", "#38BDF8", "#C084FC", "#F472B6", "#34D399", "#FB923C"], "#141428", "#EEF2FF", "#2E2E54"),
    p("obsidian-gold", "黑金奢华", "暗夜深邃", true, "#121212", "#242424", "#D97706", "#FFFFFF", ["#F59E0B", "#FBBF24", "#E5E7EB", "#34D399", "#60A5FA", "#F87171"], "#1E1E1E", "#F5F5F4", "#3F3F46"),
    p("emerald-abyss", "深海翡翠", "暗夜深邃", true, "#071715", "#102A26", "#059669", "#FFFFFF", ["#34D399", "#14B8A6", "#38BDF8", "#FBBF24", "#A78BFA", "#FB7185"], "#0F2925", "#ECFDF5", "#1E4B43"),
    p("crimson-noir", "暗夜绯红", "暗夜深邃", true, "#140A0D", "#261419", "#E11D48", "#FFFFFF", ["#FB7185", "#F97316", "#FBBF24", "#38BDF8", "#A78BFA", "#34D399"], "#221116", "#FFF1F2", "#4C1D29"),
    p("matrix-terminal", "黑客终端", "暗夜深邃", true, "#050B06", "#0D2010", "#16A34A", "#FFFFFF", ["#22C55E", "#4ADE80", "#86EFAC", "#10B981", "#38BDF8", "#FACC15"], "#0B1A0D", "#DCFCE7", "#166534"),
    p("slate-night", "深邃石板", "暗夜深邃", true, "#0F172A", "#1E293B", "#0EA5E9", "#FFFFFF", ["#38BDF8", "#818CF8", "#2DD4BF", "#FBBF24", "#FB7185", "#A78BFA"], "#1E293B", "#E2E8F0", "#334155"),
    p("violet-eclipse", "紫罗兰日蚀", "暗夜深邃", true, "#130D21", "#23193D", "#8B5CF6", "#FFFFFF", ["#A78BFA", "#F472B6", "#38BDF8", "#34D399", "#FBBF24", "#C084FC"], "#1F1638", "#F5F3FF", "#4C1D95"),
    p("espresso-dark", "浓缩咖啡", "暗夜深邃", true, "#1B1613", "#2E2520", "#D97706", "#FFFFFF", ["#F59E0B", "#FB923C", "#FACC15", "#A3E635", "#38BDF8", "#F472B6"], "#29211C", "#FAF5F0", "#4A3C33"),

    // 艺术复古 (14)
    p("morandi-sage", "莫兰迪灰绿", "艺术复古", false, "#F3F4F0", "#E4E6DF", "#6B7F75", "#FFFFFF", ["#6B7F75", "#8B9A92", "#9D8476", "#7E8FA6", "#B39283", "#8E8294"], "#FAFAF7", "#3D4440", "#C8CCC4"),
    p("morandi-rose", "莫兰迪烟粉", "艺术复古", false, "#F7F2F2", "#EADCDC", "#A87C7C", "#FFFFFF", ["#A87C7C", "#8E7A8E", "#7B9095", "#B59B82", "#7C907D", "#9B7B86"], "#FCF9F9", "#4A3B3B", "#D8C6C6"),
    p("ukiyo-wave", "浮世绘浪潮", "艺术复古", false, "#F7F3E9", "#E9E0CE", "#1D3557", "#F7F3E9", ["#1D3557", "#457B9D", "#E63946", "#2A9D8F", "#E9C46A", "#6D597A"], "#FFFDF7", "#1D3557", "#CBD5E1"),
    p("terracotta-warm", "陶土暖阳", "艺术复古", false, "#FBF6F0", "#F0E2D2", "#C2410C", "#FFFFFF", ["#C2410C", "#D97706", "#0F766E", "#9F1239", "#65A30D", "#78350F"], "#FFFDF9", "#431407", "#E7CBAF"),
    p("bauhaus-art", "包豪斯几何", "艺术复古", false, "#F4F1EA", "#E5DFD3", "#D92B2B", "#FFFFFF", ["#D92B2B", "#1F4E9E", "#E6A817", "#1D1D1B", "#2B7A78", "#6B4C3B"], "#FFFDF7", "#1D1D1B", "#D1C9BA"),
    p("vintage-parchment", "羊皮卷笔记", "艺术复古", false, "#F6EFE2", "#E6DAC3", "#78350F", "#FEF3C7", ["#78350F", "#92400E", "#166534", "#1E3A8A", "#991B1B", "#581C87"], "#FCF8EE", "#451A03", "#D6C5A3"),
    p("monet-garden", "莫奈花园", "艺术复古", false, "#F4F8F7", "#E0ECEA", "#4A7C7E", "#FFFFFF", ["#4A7C7E", "#88A09E", "#B68F9F", "#729B79", "#94A8D0", "#D1A38A"], "#FFFFFF", "#2C3E40", "#CBDAD8"),
    p("van-gogh-starry", "梵高星夜", "艺术复古", true, "#0E1A35", "#1B2E59", "#EAB308", "#0E1A35", ["#FACC15", "#60A5FA", "#38BDF8", "#F59E0B", "#34D399", "#818CF8"], "#17274D", "#FEF9C3", "#3B5998"),
    p("kyoto-autumn", "京都枫叶", "艺术复古", false, "#FBF6F2", "#EFE2D8", "#9A3412", "#FFFFFF", ["#B91C1C", "#C2410C", "#D97706", "#4D7C0F", "#78350F", "#334155"], "#FFFDFB", "#451A03", "#E5CFC0"),
    p("celadon-porcelain", "青瓷宋韵", "艺术复古", false, "#F1F6F4", "#DCE7E3", "#3B6E68", "#FFFFFF", ["#3B6E68", "#5B8C85", "#4E6E8E", "#8A7B63", "#6B7C59", "#7C677F"], "#FAFDFC", "#243F3C", "#BFD3CD"),
    p("ink-wash", "水墨丹青", "艺术复古", false, "#F5F5F3", "#E5E5E0", "#1C1917", "#FFFFFF", ["#292524", "#57534E", "#0F766E", "#991B1B", "#1E40AF", "#78716C"], "#FFFFFF", "#1C1917", "#D6D3D1"),
    p("desert-dusk", "大漠余晖", "艺术复古", false, "#F9F3EC", "#EBDDD0", "#9A3412", "#FFFFFF", ["#C2410C", "#E11D48", "#7C3AED", "#D97706", "#0D9488", "#64748B"], "#FFFBF7", "#431407", "#DFC8B4"),
    p("retro-vapor", "复古蒸汽波", "艺术复古", true, "#1A102B", "#2D1B4E", "#FF6AD5", "#1A102B", ["#FF6AD5", "#C774E8", "#AD8CFF", "#8795E8", "#94D0FF", "#5CE1E6"], "#271742", "#FCE7F3", "#5B21B6"),
    p("olive-grove", "橄榄庄园", "艺术复古", false, "#F6F7F2", "#E6E9DC", "#3F6212", "#FFFFFF", ["#4D7C0F", "#3F6212", "#854D0E", "#0F766E", "#78716C", "#B45309"], "#FCFDF9", "#1A2E05", "#CFD6BD")
  ];

export { PALETTES as list };

export function getPaletteById(id, customList) {
  const all = customList ? PALETTES.concat(customList) : PALETTES;
  return all.find((item) => item.id === id) || PALETTES[0];
}

MS.PalettePresets = {
  list: PALETTES,
  getById: getPaletteById
};
