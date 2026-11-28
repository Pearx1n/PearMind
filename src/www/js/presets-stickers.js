/* MindSpace 122 Built-in Vector Stickers & 8 Starter Templates */
(function (global) {
  "use strict";
  const MS = (global.MS = global.MS || {});

  function badge(id, name, cat, text, bg, fg) {
    return {
      id: id,
      name: name,
      category: cat,
      svg: '<svg viewBox="0 0 24 24" width="20" height="20"><rect x="2" y="3" width="20" height="18" rx="5" fill="' + bg + '"/><text x="12" y="16" text-anchor="middle" font-family="Segoe UI,sans-serif" font-weight="700" font-size="' + (text.length > 2 ? 8 : 10) + '" fill="' + (fg || "#fff") + '">' + text + "</text></svg>"
    };
  }

  function circleProg(id, name, pct, color) {
    const r = 8;
    const c = 2 * Math.PI * r;
    const dash = ((pct / 100) * c).toFixed(1);
    const check = pct === 100 ? '<path d="M8.5 12.2l2.3 2.3 4.7-4.8" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' : "";
    const fill = pct === 100 ? color : "none";
    return {
      id: id,
      name: name,
      category: "任务进度",
      svg: '<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="9" fill="' + (pct === 100 ? color : "#f1f5f9") + '" stroke="' + color + '" stroke-width="2"/><circle cx="12" cy="12" r="8" fill="' + fill + '" stroke="' + color + '" stroke-width="3" stroke-dasharray="' + dash + ' ' + c.toFixed(1) + '" transform="rotate(-90 12 12)"/>' + check + "</svg>"
    };
  }

  function flag(id, name, color) {
    return {
      id: id,
      name: name,
      category: "标记旗帜",
      svg: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 3v18" stroke="#475569" stroke-width="2" stroke-linecap="round"/><path d="M6 4h11l-2.2 4 2.2 4H6z" fill="' + color + '"/></svg>'
    };
  }

  function icon(id, name, cat, color, inner) {
    return {
      id: id,
      name: name,
      category: cat,
      svg: '<svg viewBox="0 0 24 24" width="20" height="20">' + inner.replace(/\{c\}/g, color) + "</svg>"
    };
  }

  const STICKERS = [
    // 优先级与编号 (12)
    badge("p1", "高优 P1", "优先级", "P1", "#EF4444"),
    badge("p2", "次高 P2", "优先级", "P2", "#F97316"),
    badge("p3", "常规 P3", "优先级", "P3", "#EAB308", "#1E293B"),
    badge("p4", "低优 P4", "优先级", "P4", "#3B82F6"),
    badge("p5", "待定 P5", "优先级", "P5", "#64748B"),
    badge("n1", "第 1 步", "优先级", "1", "#2563EB"),
    badge("n2", "第 2 步", "优先级", "2", "#0D9488"),
    badge("n3", "第 3 步", "优先级", "3", "#7C3AED"),
    badge("n4", "第 4 步", "优先级", "4", "#DB2777"),
    badge("n5", "第 5 步", "优先级", "5", "#EA580C"),
    badge("top", "置顶", "优先级", "TOP", "#DC2626"),
    badge("new", "新增", "优先级", "NEW", "#10B981"),

    // 任务进度 (12)
    circleProg("prog-0", "未开始 0%", 0, "#94A3B8"),
    circleProg("prog-25", "推进 25%", 25, "#3B82F6"),
    circleProg("prog-50", "进行 50%", 50, "#F59E0B"),
    circleProg("prog-75", "冲刺 75%", 75, "#8B5CF6"),
    circleProg("prog-100", "完成 100%", 100, "#10B981"),
    icon("task-todo", "待办事项", "任务进度", "#64748B", '<rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="{c}" stroke-width="2"/>'),
    icon("task-doing", "执行中", "任务进度", "#2563EB", '<circle cx="12" cy="12" r="9" fill="#DBEAFE" stroke="{c}" stroke-width="2"/><path d="M10 8l6 4-6 4z" fill="{c}"/>'),
    icon("task-pause", "已暂停", "任务进度", "#F59E0B", '<circle cx="12" cy="12" r="9" fill="#FEF3C7" stroke="{c}" stroke-width="2"/><path d="M10 8v8M14 8v8" stroke="{c}" stroke-width="2.2" stroke-linecap="round"/>'),
    icon("task-cancel", "已取消", "任务进度", "#94A3B8", '<circle cx="12" cy="12" r="9" fill="#F1F5F9" stroke="{c}" stroke-width="2"/><path d="M9 9l6 6M15 9l-6 6" stroke="{c}" stroke-width="2" stroke-linecap="round"/>'),
    icon("task-block", "阻塞警告", "任务进度", "#EF4444", '<circle cx="12" cy="12" r="9" fill="#FEE2E2" stroke="{c}" stroke-width="2"/><path d="M7.5 12h9" stroke="{c}" stroke-width="2.4" stroke-linecap="round"/>'),
    icon("task-milestone", "里程碑", "任务进度", "#7C3AED", '<path d="M12 3l8 9-8 9-8-9z" fill="{c}"/>'),
    icon("task-deadline", "截止日期", "任务进度", "#DC2626", '<circle cx="12" cy="13" r="8" fill="#FEE2E2" stroke="{c}" stroke-width="2"/><path d="M12 9v4l3 2M9 3h6" stroke="{c}" stroke-width="2" stroke-linecap="round"/>'),

    // 标记旗帜 (18)
    flag("flag-red", "红旗", "#EF4444"),
    flag("flag-orange", "橙旗", "#F97316"),
    flag("flag-yellow", "黄旗", "#EAB308"),
    flag("flag-green", "绿旗", "#10B981"),
    flag("flag-cyan", "青旗", "#06B6D4"),
    flag("flag-blue", "蓝旗", "#3B82F6"),
    flag("flag-purple", "紫旗", "#8B5CF6"),
    flag("flag-pink", "粉旗", "#EC4899"),
    icon("star-gold", "金星标", "标记旗帜", "#F59E0B", '<path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9z" fill="{c}"/>'),
    icon("star-blue", "蓝星标", "标记旗帜", "#3B82F6", '<path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9z" fill="{c}"/>'),
    icon("star-green", "绿星标", "标记旗帜", "#10B981", '<path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9z" fill="{c}"/>'),
    icon("star-red", "红星标", "标记旗帜", "#EF4444", '<path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9z" fill="{c}"/>'),
    icon("star-purple", "紫星标", "标记旗帜", "#8B5CF6", '<path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9z" fill="{c}"/>'),
    icon("heart", "喜欢收藏", "标记旗帜", "#F43F5E", '<path d="M12 20.5s-7.5-4.8-9-9.5C2 7.5 4.6 4.5 8 4.5c1.8 0 3.2 1 4 2.2.8-1.2 2.2-2.2 4-2.2 3.4 0 6 3 5 6.5-1.5 4.7-9 9.5-9 9.5z" fill="{c}"/>'),
    icon("bookmark", "书签", "标记旗帜", "#0EA5E9", '<path d="M6 3h12v18l-6-4-6 4z" fill="{c}"/>'),
    icon("pin", "图钉", "标记旗帜", "#EA580C", '<circle cx="12" cy="8" r="5" fill="{c}"/><path d="M12 13v8" stroke="#475569" stroke-width="2.2" stroke-linecap="round"/>'),
    icon("warn", "注意警示", "标记旗帜", "#F59E0B", '<path d="M12 3L2 20h20z" fill="{c}"/><path d="M12 9v5M12 17h.01" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>'),
    icon("verified", "已认证", "标记旗帜", "#10B981", '<circle cx="12" cy="12" r="9.5" fill="{c}"/><path d="M8 12.2l2.7 2.8 5.3-5.5" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),

    // 情绪与沟通 (18)
    icon("smile", "愉快", "情绪沟通", "#F59E0B", '<circle cx="12" cy="12" r="9.5" fill="#FEF08A" stroke="{c}" stroke-width="1.8"/><circle cx="9" cy="10" r="1.2" fill="#451A03"/><circle cx="15" cy="10" r="1.2" fill="#451A03"/><path d="M8.5 14.5c1 1.6 6 1.6 7 0" stroke="#451A03" stroke-width="1.8" fill="none" stroke-linecap="round"/>'),
    icon("laugh", "超赞大笑", "情绪沟通", "#EA580C", '<circle cx="12" cy="12" r="9.5" fill="#FDE047" stroke="{c}" stroke-width="1.8"/><path d="M8 10l2-1M16 10l-2-1" stroke="#451A03" stroke-width="1.6" stroke-linecap="round"/><path d="M8 13.5c1.2 3 6.8 3 8 0z" fill="#EF4444"/>'),
    icon("think", "思考中", "情绪沟通", "#6366F1", '<circle cx="12" cy="12" r="9.5" fill="#E0E7FF" stroke="{c}" stroke-width="1.8"/><circle cx="9" cy="10" r="1.2" fill="#1E1B4B"/><circle cx="15" cy="10" r="1.2" fill="#1E1B4B"/><path d="M9 15h6" stroke="#1E1B4B" stroke-width="1.8" stroke-linecap="round"/>'),
    icon("wow", "惊喜", "情绪沟通", "#EC4899", '<circle cx="12" cy="12" r="9.5" fill="#FCE7F3" stroke="{c}" stroke-width="1.8"/><circle cx="9" cy="9.5" r="1.2" fill="#831843"/><circle cx="15" cy="9.5" r="1.2" fill="#831843"/><ellipse cx="12" cy="15.5" rx="2" ry="2.6" fill="#831843"/>'),
    icon("thumb-up", "点赞认可", "情绪沟通", "#2563EB", '<path d="M7 11v9H4v-9h3zm2 9h8.2c.9 0 1.7-.6 1.9-1.5l1.3-5.5c.3-1.1-.6-2-1.7-2H14l.8-4.2c.2-1-.6-1.8-1.6-1.8L9 10.5V20z" fill="{c}"/>'),
    icon("clap", "鼓掌", "情绪沟通", "#F59E0B", '<path d="M6 15l5-9 3 2-3 5 4-4 3 2-5 9z" fill="{c}"/><path d="M4 7l2 1M8 4l1 2M15 3l-1 2" stroke="{c}" stroke-width="1.8" stroke-linecap="round"/>'),
    icon("muscle", "加油冲刺", "情绪沟通", "#EF4444", '<path d="M6 17c0-4 3-7 7-7 2 0 4 1.5 4 4s-2 4-5 4H7z" fill="{c}"/><circle cx="14" cy="8" r="3" fill="#FCA5A5"/>'),
    icon("question", "待解答疑问", "情绪沟通", "#8B5CF6", '<circle cx="12" cy="12" r="9.5" fill="{c}"/><path d="M9.5 9.2a2.5 2.5 0 014.8 1c0 1.8-2.3 2-2.3 3.5" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="12" cy="17.2" r="1.2" fill="#fff"/>'),
    icon("bulb", "灵感创意", "情绪沟通", "#EAB308", '<path d="M9 17h6v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" fill="#64748B"/><path d="M12 3a6 6 0 00-4 10.5c.6.6 1 1.4 1 2.5h6c0-1.1.4-1.9 1-2.5A6 6 0 0012 3z" fill="{c}"/>'),
    icon("chat", "沟通讨论", "情绪沟通", "#0EA5E9", '<path d="M4 5h16a2 2 0 012 2v8a2 2 0 01-2 2H9l-5 4V7a2 2 0 012-2z" fill="{c}"/>'),
    icon("mail", "邮件", "情绪沟通", "#3B82F6", '<rect x="3" y="5" width="18" height="14" rx="2.5" fill="{c}"/><path d="M4 7l8 6 8-6" stroke="#fff" stroke-width="1.8" fill="none"/>'),
    icon("phone", "电话联系", "情绪沟通", "#10B981", '<path d="M6.6 3h3l1.5 4-2 1.5a12 12 0 005.4 5.4l1.5-2 4 1.5v3a2 2 0 01-2.2 2A16 16 0 014.6 5.2 2 2 0 016.6 3z" fill="{c}"/>'),
    icon("meeting", "会议", "情绪沟通", "#6366F1", '<rect x="3" y="5" width="18" height="12" rx="2" fill="{c}"/><path d="M8 20h8M12 17v3" stroke="#475569" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="11" r="2.5" fill="#fff"/>'),
    icon("team", "团队协作", "情绪沟通", "#0D9488", '<circle cx="9" cy="8" r="3" fill="{c}"/><circle cx="16" cy="9" r="2.5" fill="#14B8A6"/><path d="M4 19c0-3 2.2-5 5-5s5 2 5 5z" fill="{c}"/><path d="M14 19c0-2.2 1.5-4 3.5-4s2.5 1.8 2.5 4z" fill="#14B8A6"/>'),
    icon("user", "负责人", "情绪沟通", "#2563EB", '<circle cx="12" cy="8" r="4" fill="{c}"/><path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6z" fill="{c}"/>'),
    icon("target-user", "目标用户", "情绪沟通", "#EC4899", '<circle cx="12" cy="12" r="9" fill="none" stroke="{c}" stroke-width="2"/><circle cx="12" cy="9.5" r="2.5" fill="{c}"/><path d="M8 17c0-2 1.8-3.5 4-3.5s4 1.5 4 3.5" fill="{c}"/>'),
    icon("feedback", "用户反馈", "情绪沟通", "#F97316", '<rect x="3" y="4" width="18" height="14" rx="3" fill="{c}"/><path d="M7 9h10M7 13h6" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'),
    icon("megaphone", "通知公告", "情绪沟通", "#EF4444", '<path d="M4 10v4h4l8 4V6l-8 4H4z" fill="{c}"/><path d="M18 9a4 4 0 010 6" stroke="{c}" stroke-width="2" fill="none" stroke-linecap="round"/>'),

    // 商务与效率 (24)
    icon("target", "核心目标", "商务效率", "#EF4444", '<circle cx="12" cy="12" r="9" fill="#FEE2E2" stroke="{c}" stroke-width="2"/><circle cx="12" cy="12" r="5" fill="#fff" stroke="{c}" stroke-width="2"/><circle cx="12" cy="12" r="2" fill="{c}"/>'),
    icon("rocket", "项目发布", "商务效率", "#6366F1", '<path d="M12 2c4 3 6 7 6 12l-3 2-3-2-3 2-3-2c0-5 2-9 6-12z" fill="{c}"/><circle cx="12" cy="9" r="2" fill="#fff"/><path d="M10 18l2 4 2-4z" fill="#F97316"/>'),
    icon("trophy", "成果奖杯", "商务效率", "#F59E0B", '<path d="M6 4h12v5a6 6 0 01-12 0V4z" fill="{c}"/><path d="M12 15v4M8 20h8" stroke="{c}" stroke-width="2.2" stroke-linecap="round"/>'),
    icon("crown", "VIP 关键", "商务效率", "#EAB308", '<path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4z" fill="{c}"/>'),
    icon("calendar", "日程排期", "商务效率", "#2563EB", '<rect x="3" y="5" width="18" height="16" rx="2.5" fill="#EFF6FF" stroke="{c}" stroke-width="2"/><path d="M3 10h18M8 3v4M16 3v4" stroke="{c}" stroke-width="2" stroke-linecap="round"/>'),
    icon("clock", "时间节点", "商务效率", "#0EA5E9", '<circle cx="12" cy="12" r="9" fill="#E0F2FE" stroke="{c}" stroke-width="2"/><path d="M12 7v5l3.5 2" stroke="{c}" stroke-width="2" fill="none" stroke-linecap="round"/>'),
    icon("hourglass", "倒计时", "商务效率", "#D97706", '<path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9h10c0-5-5-6-5-9s5-4 5-9z" fill="#FEF3C7" stroke="{c}" stroke-width="1.8"/>'),
    icon("folder", "资料文件夹", "商务效率", "#F59E0B", '<path d="M3 6a2 2 0 012-2h5l2 2h7a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z" fill="{c}"/>'),
    icon("doc", "核心文档", "商务效率", "#3B82F6", '<path d="M6 3h8l4 4v14H6z" fill="#DBEAFE" stroke="{c}" stroke-width="1.8"/><path d="M9 11h6M9 15h6" stroke="{c}" stroke-width="1.8" stroke-linecap="round"/>'),
    icon("notebook", "读书笔记", "商务效率", "#8B5CF6", '<rect x="5" y="3" width="14" height="18" rx="2" fill="{c}"/><path d="M9 7h6M9 11h6M9 15h4" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>'),
    icon("link-ic", "引用关联", "商务效率", "#0284C7", '<path d="M10 14l4-4M8.5 16.5l-2 2a3 3 0 01-4.2-4.2l2-2M15.5 7.5l2-2a3 3 0 014.2 4.2l-2 2" stroke="{c}" stroke-width="2.2" fill="none" stroke-linecap="round"/>'),
    icon("lock", "保密权限", "商务效率", "#475569", '<rect x="5" y="10" width="14" height="11" rx="2.5" fill="{c}"/><path d="M8 10V7a4 4 0 018 0v3" stroke="{c}" stroke-width="2.2" fill="none"/>'),
    icon("key", "核心破局", "商务效率", "#EAB308", '<circle cx="8" cy="12" r="4" fill="none" stroke="{c}" stroke-width="2.4"/><path d="M12 12h9M18 12v3M21 12v3" stroke="{c}" stroke-width="2.4" stroke-linecap="round"/>'),
    icon("money", "预算营收", "商务效率", "#10B981", '<circle cx="12" cy="12" r="9.5" fill="{c}"/><text x="12" y="16" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">$</text>'),
    icon("trend-up", "增长指标", "商务效率", "#10B981", '<path d="M3 17l6-6 4 4 8-8M16 7h5v5" stroke="{c}" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
    icon("trend-down", "风险下滑", "商务效率", "#EF4444", '<path d="M3 7l6 6 4-4 8 8M16 17h5v-5" stroke="{c}" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
    icon("pie", "占比分析", "商务效率", "#6366F1", '<circle cx="12" cy="12" r="9" fill="#E0E7FF"/><path d="M12 12V3a9 9 0 019 9z" fill="{c}"/>'),
    icon("gauge", "绩效度量", "商务效率", "#0EA5E9", '<path d="M4 16a8 8 0 1116 0" stroke="{c}" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M12 15l4-5" stroke="#EF4444" stroke-width="2.2" stroke-linecap="round"/>'),
    icon("search-ic", "调研检索", "商务效率", "#475569", '<circle cx="10.5" cy="10.5" r="6" fill="none" stroke="{c}" stroke-width="2.4"/><path d="M15 15l5 5" stroke="{c}" stroke-width="2.6" stroke-linecap="round"/>'),
    icon("filter", "筛选漏斗", "商务效率", "#8B5CF6", '<path d="M3 5h18l-7 8v6l-4 2v-8z" fill="{c}"/>'),
    icon("gear", "系统设置", "商务效率", "#64748B", '<circle cx="12" cy="12" r="4" fill="none" stroke="{c}" stroke-width="3"/><circle cx="12" cy="12" r="8" fill="none" stroke="{c}" stroke-width="2.5" stroke-dasharray="3 3"/>'),
    icon("bolt", "快捷高能", "商务效率", "#F59E0B", '<path d="M13 2L4 14h7l-1 8 10-12h-7z" fill="{c}"/>'),
    icon("compass", "方向策略", "商务效率", "#0D9488", '<circle cx="12" cy="12" r="9" fill="#CCFBF1" stroke="{c}" stroke-width="2"/><path d="M15 9l-2 5-5 2 2-5z" fill="{c}"/>'),
    icon("location", "地点坐标", "商务效率", "#EF4444", '<path d="M12 21s-6-5.7-6-11a6 6 0 1112 0c0 5.3-6 11-6 11z" fill="{c}"/><circle cx="12" cy="10" r="2.2" fill="#fff"/>'),

    // 研发与设计 (20)
    icon("code", "代码实现", "研发设计", "#2563EB", '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 5l-4 14" stroke="{c}" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
    icon("terminal", "命令行", "研发设计", "#18181B", '<rect x="3" y="4" width="18" height="16" rx="3" fill="{c}"/><path d="M7 9l3 3-3 3M12 15h5" stroke="#22C55E" stroke-width="2" fill="none" stroke-linecap="round"/>'),
    icon("bug", "缺陷 Bug", "研发设计", "#EF4444", '<ellipse cx="12" cy="13" rx="5" ry="6" fill="{c}"/><path d="M9 7l-2-3M15 7l2-3M4 11h3M17 11h3M4 15h3M17 15h3" stroke="#475569" stroke-width="1.8" stroke-linecap="round"/>'),
    icon("db", "数据库", "研发设计", "#0D9488", '<ellipse cx="12" cy="6" rx="7" ry="3" fill="{c}"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6" fill="{c}" opacity="0.82"/>'),
    icon("cloud", "云服务", "研发设计", "#38BDF8", '<path d="M7 18h10a4 4 0 00.5-8 5.5 5.5 0 00-10.7-1A4.2 4.2 0 007 18z" fill="{c}"/>'),
    icon("api", "API 接口", "研发设计", "#7C3AED", '<circle cx="6" cy="12" r="3" fill="{c}"/><circle cx="18" cy="6" r="3" fill="{c}"/><circle cx="18" cy="18" r="3" fill="{c}"/><path d="M8.5 11l7-4M8.5 13l7 4" stroke="{c}" stroke-width="2"/>'),
    icon("chip", "AI 算力", "研发设计", "#6366F1", '<rect x="6" y="6" width="12" height="12" rx="2" fill="{c}"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" stroke="{c}" stroke-width="2" stroke-linecap="round"/>'),
    icon("mobile", "移动端", "研发设计", "#334155", '<rect x="7" y="2" width="10" height="20" rx="2.5" fill="{c}"/><rect x="8.8" y="4.5" width="6.4" height="13.5" fill="#93C5FD"/>'),
    icon("desktop", "桌面端", "研发设计", "#1E40AF", '<rect x="3" y="4" width="18" height="12" rx="2" fill="{c}"/><path d="M8 20h8M12 16v4" stroke="#475569" stroke-width="2" stroke-linecap="round"/>'),
    icon("palette", "视觉设计", "研发设计", "#EC4899", '<circle cx="12" cy="12" r="9" fill="#FCE7F3" stroke="{c}" stroke-width="1.8"/><circle cx="9" cy="9" r="1.5" fill="#EF4444"/><circle cx="15" cy="9" r="1.5" fill="#3B82F6"/><circle cx="9" cy="14" r="1.5" fill="#10B981"/>'),
    icon("brush", "交互绘制", "研发设计", "#F97316", '<path d="M18 4l2 2-9 9-2-2z" fill="{c}"/><path d="M9 13c-2 0-4 2-4 5 2.5 0 4-1.5 4-3.5z" fill="#EF4444"/>'),
    icon("layers", "架构分层", "研发设计", "#0284C7", '<path d="M12 3l9 4.5-9 4.5-9-4.5z" fill="{c}"/><path d="M3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5" stroke="{c}" stroke-width="2" fill="none"/>'),
    icon("wand", "AI 魔法", "研发设计", "#8B5CF6", '<path d="M4 20L16 8" stroke="{c}" stroke-width="2.6" stroke-linecap="round"/><path d="M18 3l.8 2.2L21 6l-2.2.8L18 9l-.8-2.2L15 6l2.2-.8z" fill="#F59E0B"/>'),
    icon("camera", "摄影图像", "研发设计", "#475569", '<rect x="3" y="6" width="18" height="14" rx="2.5" fill="{c}"/><circle cx="12" cy="13" r="3.5" fill="#93C5FD"/>'),
    icon("video", "视频媒体", "研发设计", "#EF4444", '<rect x="3" y="5" width="18" height="14" rx="3" fill="{c}"/><path d="M10 9l5 3-5 3z" fill="#fff"/>'),
    icon("mic", "语音播客", "研发设计", "#0D9488", '<rect x="9" y="3" width="6" height="11" rx="3" fill="{c}"/><path d="M6 11a6 6 0 0012 0M12 17v4" stroke="{c}" stroke-width="2" fill="none" stroke-linecap="round"/>'),
    icon("music", "音乐灵感", "研发设计", "#DB2777", '<path d="M9 17V6l10-2v11" stroke="{c}" stroke-width="2.2" fill="none"/><circle cx="7" cy="17" r="2.5" fill="{c}"/><circle cx="17" cy="15" r="2.5" fill="{c}"/>'),
    icon("scale", "权衡对比", "研发设计", "#D97706", '<path d="M12 4v16M6 8h12M4 14l2-6 2 6a2.5 2.5 0 01-4 0zM16 14l2-6 2 6a2.5 2.5 0 01-4 0z" stroke="{c}" stroke-width="1.8" fill="none"/>'),
    icon("lab", "实验验证", "研发设计", "#10B981", '<path d="M9 3h6M10 3v6l-5 9a2 2 0 001.7 3h10.6a2 2 0 001.7-3l-5-9V3" stroke="{c}" stroke-width="2" fill="#D1FAE5" stroke-linejoin="round"/>'),
    icon("book", "知识学习", "研发设计", "#2563EB", '<path d="M3 5c3-1 6 0 9 2 3-2 6-3 9-2v13c-3-1-6 0-9 2-3-2-6-3-9-2z" fill="{c}"/>'),

    // 生活与自然 (19)
    icon("pear", "梨想歪梨", "生活自然", "#A3E635", '<g transform="rotate(14 12 13)"><path d="M12 5.5c-2 0-3.2 1.8-3.8 3.8-.7 2.2-2.2 3.3-2.2 6.2a6 6 0 0012 0c0-2.9-1.5-4-2.2-6.2-.6-2-1.8-3.8-3.8-3.8z" fill="{c}" stroke="#14532D" stroke-width="1.5"/><path d="M12 5.5c0-1.5-.4-2.6-1-3.2" stroke="#78350F" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="14.5" cy="4.2" rx="2.4" ry="1.2" transform="rotate(-24 14.5 4.2)" fill="#22C55E" stroke="#14532D" stroke-width="1"/><circle cx="10.2" cy="14.5" r="0.9" fill="#14532D"/><circle cx="13.8" cy="14.5" r="0.9" fill="#14532D"/><path d="M11 16.3q1 1 2 0" stroke="#14532D" stroke-width="1.1" fill="none" stroke-linecap="round"/></g>'),
    icon("sun", "阳光晴好", "生活自然", "#F59E0B", '<circle cx="12" cy="12" r="5" fill="{c}"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" stroke="{c}" stroke-width="2" stroke-linecap="round"/>'),
    icon("moon", "夜间模式", "生活自然", "#6366F1", '<path d="M15 3a9 9 0 106 14.5A7.5 7.5 0 0115 3z" fill="{c}"/>'),
    icon("sparkle", "亮点闪烁", "生活自然", "#EAB308", '<path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" fill="{c}"/>'),
    icon("cloud-w", "云端随想", "生活自然", "#94A3B8", '<path d="M7 18h10a4 4 0 00.5-8 5.5 5.5 0 00-10.7-1A4.2 4.2 0 007 18z" fill="{c}"/>'),
    icon("drop", "精华提炼", "生活自然", "#0EA5E9", '<path d="M12 3s6 6.8 6 11a6 6 0 11-12 0c0-4.2 6-11 6-11z" fill="{c}"/>'),
    icon("snow", "冷静思考", "生活自然", "#38BDF8", '<path d="M12 2v20M2 12h20M5 5l14 14M19 5L5 19" stroke="{c}" stroke-width="2" stroke-linecap="round"/>'),
    icon("fire", "热门高燃", "生活自然", "#F97316", '<path d="M12 2c2 4 6 6 6 11a6 6 0 11-12 0c0-3 2-5.5 3.5-7-.2 2.2 1 3.5 2.5 3.5C11 6.5 11.5 4 12 2z" fill="{c}"/>'),
    icon("leaf", "绿色生态", "生活自然", "#16A34A", '<path d="M19 4C10 4 5 9 5 18c9 0 14-5 14-14z" fill="{c}"/><path d="M5 19c4-4 7-7 11-10" stroke="#DCFCE7" stroke-width="1.6" stroke-linecap="round"/>'),
    icon("flower", "创意绽放", "生活自然", "#EC4899", '<circle cx="12" cy="7" r="3" fill="{c}"/><circle cx="17" cy="12" r="3" fill="{c}"/><circle cx="12" cy="17" r="3" fill="{c}"/><circle cx="7" cy="12" r="3" fill="{c}"/><circle cx="12" cy="12" r="2.5" fill="#FACC15"/>'),
    icon("mountain", "登顶远景", "生活自然", "#0F766E", '<path d="M2 19L9.5 6l4.5 7 3-4.5L22 19z" fill="{c}"/>'),
    icon("coffee", "轻松一刻", "生活自然", "#92400E", '<path d="M4 9h12v6a4 4 0 01-4 4H8a4 4 0 01-4-4V9z" fill="{c}"/><path d="M16 10h2a2 2 0 010 4h-2" stroke="{c}" stroke-width="2" fill="none"/>'),
    icon("gift", "惊喜福利", "生活自然", "#E11D48", '<rect x="4" y="9" width="16" height="11" rx="2" fill="{c}"/><path d="M3 7h18v3H3z" fill="#FB7185"/><path d="M12 7v13" stroke="#FEF08A" stroke-width="2"/>'),
    icon("plane", "出行差旅", "生活自然", "#0284C7", '<path d="M21 12l-18-7 4 7-4 7z" fill="{c}"/>'),
    icon("car", "交通出行", "生活自然", "#2563EB", '<path d="M5 11l2-5h10l2 5v6H5z" fill="{c}"/><circle cx="8" cy="17" r="2" fill="#1E293B"/><circle cx="16" cy="17" r="2" fill="#1E293B"/>'),
    icon("bike", "健康运动", "生活自然", "#10B981", '<circle cx="6.5" cy="16" r="3.5" fill="none" stroke="{c}" stroke-width="2"/><circle cx="17.5" cy="16" r="3.5" fill="none" stroke="{c}" stroke-width="2"/><path d="M6.5 16l4.5-7h4l2.5 7M10 9l2 7" stroke="{c}" stroke-width="1.8" fill="none"/>'),
    icon("home", "家庭日常", "生活自然", "#EA580C", '<path d="M3 11l9-8 9 8v9H3z" fill="{c}"/><rect x="10" y="14" width="4" height="6" fill="#fff"/>'),
    icon("globe", "全球视野", "生活自然", "#2563EB", '<circle cx="12" cy="12" r="9" fill="#DBEAFE" stroke="{c}" stroke-width="2"/><ellipse cx="12" cy="12" rx="4.5" ry="9" fill="none" stroke="{c}" stroke-width="1.5"/><path d="M3 12h18" stroke="{c}" stroke-width="1.5"/>'),
    icon("battery", "能量满格", "生活自然", "#22C55E", '<rect x="3" y="7" width="16" height="10" rx="2" fill="none" stroke="{c}" stroke-width="2"/><rect x="5" y="9" width="12" height="6" rx="1" fill="{c}"/><path d="M21 10v4" stroke="{c}" stroke-width="2.4" stroke-linecap="round"/>')
  ];

  // 8 curated MindSpace starter templates showcasing layouts, mixed structures, tasks, LaTeX, links, summaries & associations
  function makeNode(id, title, extra) {
    return Object.assign({
      id: id,
      title: title,
      note: "",
      link: "",
      stickers: [],
      task: null,
      image: null,
      drawing: null,
      latex: "",
      collapsed: false,
      layoutOverride: null,
      colorOverride: null,
      style: {},
      children: []
    }, extra || {});
  }

  const TEMPLATES = [
    {
      id: "welcome-showcase",
      name: "PearMind 全功能导览图",
      desc: "展示混合分支结构、任务进度、公式、关联线、概括与贴纸的完整示例。",
      build: function () {
        const root = makeNode("root", "PearMind 思维导图", {
          stickers: ["pear"],
          children: [
            makeNode("n-layout", "独立布局与混合结构", {
              stickers: ["layers"],
              note: "将传统“主题”拆分为 54 款布局与 65 款清新配色方案。\n选中任意分支节点可在右侧面板设置「局部布局」，实现同一导图多种结构混排。",
              children: [
                makeNode("n-l1", "54 款内置布局", { stickers: ["p1"] }),
                makeNode("n-l2", "65 款清新配色", { stickers: ["palette"] }),
                makeNode("n-l3", "支持框选与自由拖拽", { stickers: ["wand"] })
              ]
            }),
            makeNode("n-rich", "丰富的内容表达", {
              stickers: ["bulb"],
              layoutOverride: "logic-right",
              children: [
                makeNode("n-r1", "任务与自动进度汇总", { task: { enabled: true, done: true }, stickers: ["prog-100"] }),
                makeNode("n-r2", "支持 LaTeX 数学方程", { latex: "E = mc^2, \\quad x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}", task: { enabled: true, done: false } }),
                makeNode("n-r3", "文档内节点精确跳转", { link: "node://n-ai", note: "点击节点右上角链接角标即可跳转到 AI 智能助手分支！" })
              ]
            }),
            makeNode("n-ai", "AI 智能助手（可选）", {
              stickers: ["chip"],
              children: [
                makeNode("n-a1", "多维灵感分支扩展", { stickers: ["rocket"] }),
                makeNode("n-a2", "长文 / 图片转脑图", { stickers: ["doc"] }),
                makeNode("n-a3", "节点文案智能润色", { stickers: ["brush"] })
              ]
            }),
            makeNode("n-io", "大纲与全格式导入导出", {
              stickers: ["folder"],
              children: [
                makeNode("n-i1", "脑图 / 大纲 / 分屏联动", { stickers: ["notebook"] }),
                makeNode("n-i2", "PDF / PNG / SVG / MD / OPML", { stickers: ["verified"] })
              ]
            })
          ]
        });
        return {
          id: "doc-" + Date.now(),
          title: "PearMind 导览",
          layoutId: "classic-bezier",
          paletteId: "fresh-pear",
          layoutOverrides: {},
          customBackground: "",
          showGrid: true,
          root: root,
          associations: [
            { id: "assoc-1", fromId: "n-l1", toId: "n-r2", label: "自由组合", c1: { dx: 0, dy: -55 }, c2: { dx: 0, dy: -55 } }
          ],
          summaries: [
            { id: "sum-1", parentId: "n-layout", startIdx: 0, endIdx: 2, style: "curly", summaryNode: makeNode("sum-n-1", "核心设计哲学") }
          ]
        };
      }
    },
    {
      id: "project-roadmap",
      name: "产品研发与上线路线图",
      desc: "经典向右逻辑图搭配任务进度追踪，适合项目排期与迭代规划。",
      build: function () {
        return {
          id: "doc-" + Date.now(),
          title: "产品研发路线图",
          layoutId: "logic-right-round",
          paletteId: "indigo-product",
          layoutOverrides: {},
          showGrid: true,
          root: makeNode("root", "Q4 新版本发布计划", {
            stickers: ["rocket"],
            children: [
              makeNode("p1", "需求调研与立项", {
                children: [
                  makeNode("p1a", "用户访谈与痛点回收", { task: { enabled: true, done: true } }),
                  makeNode("p1b", "竞品功能矩阵分析", { task: { enabled: true, done: true } })
                ]
              }),
              makeNode("p2", "设计与架构评审", {
                children: [
                  makeNode("p2a", "核心交互原型定稿", { task: { enabled: true, done: true } }),
                  makeNode("p2b", "技术方案与接口契约", { task: { enabled: true, done: false } })
                ]
              }),
              makeNode("p3", "开发、测试与灰度发布", {
                layoutOverride: "timeline-h",
                children: [
                  makeNode("p3a", "Alpha 内测", { stickers: ["n1"], task: { enabled: true, done: false } }),
                  makeNode("p3b", "Beta 公测", { stickers: ["n2"], task: { enabled: true, done: false } }),
                  makeNode("p3c", "全量正式上线", { stickers: ["flag-green"], task: { enabled: true, done: false } })
                ]
              })
            ]
          }),
          associations: [],
          summaries: []
        };
      }
    },
    {
      id: "book-notes",
      name: "深度读书笔记模板",
      desc: "自然树枝布局与温润配色，梳理书籍核心观点、金句与行动清单。",
      build: function () {
        return {
          id: "doc-" + Date.now(),
          title: "深度读书笔记",
          layoutId: "organic-tapered",
          paletteId: "morandi-sage",
          layoutOverrides: {},
          showGrid: true,
          root: makeNode("root", "《高效能人士的七个习惯》", {
            stickers: ["book"],
            children: [
              makeNode("b1", "个人领域：从依赖到独立", {
                children: [
                  makeNode("b1a", "习惯一：积极主动", { note: "关注影响圈而非仅停留在关注圈。" }),
                  makeNode("b1b", "习惯二：以终为始"),
                  makeNode("b1c", "习惯三：要事第一", { stickers: ["p1"] })
                ]
              }),
              makeNode("b2", "公众领域：从独立到互赖", {
                children: [
                  makeNode("b2a", "习惯四：双赢思维"),
                  makeNode("b2b", "习惯五：知彼解己"),
                  makeNode("b2c", "习惯六：统合综效")
                ]
              }),
              makeNode("b3", "自我提升：不断更新", {
                children: [
                  makeNode("b3a", "习惯七：不断更新（身体/心智/情感/精神）", { stickers: ["leaf"] })
                ]
              })
            ]
          }),
          associations: [],
          summaries: []
        };
      }
    },
    {
      id: "org-chart",
      name: "企业团队组织架构",
      desc: "自上而下组织图结构，清晰呈现部门职责与汇报关系。",
      build: function () {
        return {
          id: "doc-" + Date.now(),
          title: "团队组织架构图",
          layoutId: "org-down-round",
          paletteId: "executive-navy",
          layoutOverrides: {},
          showGrid: true,
          root: makeNode("root", "产品研发中心", {
            stickers: ["team"],
            children: [
              makeNode("o1", "产品设计部", { children: [makeNode("o1a", "产品规划"), makeNode("o1b", "UI/UX 体验")] }),
              makeNode("o2", "核心工程部", { children: [makeNode("o2a", "客户端架构"), makeNode("o2b", "云原生后端")] }),
              makeNode("o3", "质量与运营", { children: [makeNode("o3a", "自动化测试"), makeNode("o3b", "用户增长")] })
            ]
          }),
          associations: [],
          summaries: []
        };
      }
    },
    {
      id: "fishbone-rca",
      name: "鱼骨图根因分析",
      desc: "经典人机料法环因果鱼骨图，用于复盘故障与问题定位。",
      build: function () {
        return {
          id: "doc-" + Date.now(),
          title: "问题根因分析（鱼骨图）",
          layoutId: "fishbone-classic",
          paletteId: "mckinsey-blue",
          layoutOverrides: {},
          showGrid: true,
          root: makeNode("root", "页面首屏加载偏慢", {
            stickers: ["warn"],
            children: [
              makeNode("f1", "人员与流程", { children: [makeNode("f1a", "缺少性能预算卡点")] }),
              makeNode("f2", "前端资源", { children: [makeNode("f2a", "首屏包体积过大"), makeNode("f2b", "未开启按需懒加载")] }),
              makeNode("f3", "网络链路", { children: [makeNode("f3a", "静态资源未启用 CDN")] }),
              makeNode("f4", "后端接口", { children: [makeNode("f4a", "串联请求未合并")] })
            ]
          }),
          associations: [],
          summaries: []
        };
      }
    },
    {
      id: "okr-weekly",
      name: "OKR 目标与周报复盘",
      desc: "目标关键结果拆解结合完成状态标识，高效对齐目标。",
      build: function () {
        return {
          id: "doc-" + Date.now(),
          title: "季度 OKR 规划",
          layoutId: "logic-right-brace",
          paletteId: "amber-okr",
          layoutOverrides: {},
          showGrid: true,
          root: makeNode("root", "2026 Q4 核心目标 (OKR)", {
            stickers: ["target"],
            children: [
              makeNode("k1", "O1: 打造极致的跨端导图体验", {
                children: [
                  makeNode("k1a", "KR1: 启动耗时控制在 500ms 内", { task: { enabled: true, done: true } }),
                  makeNode("k1b", "KR2: 全格式导入零丢失率 > 99%", { task: { enabled: true, done: false } })
                ]
              }),
              makeNode("k2", "O2: 提升 AI 辅助创作转化率", {
                children: [
                  makeNode("k2a", "KR1: 长文一键转导图平均 < 3 秒", { task: { enabled: true, done: false } }),
                  makeNode("k2b", "KR2: 用户满意度提升至 4.8+", { stickers: ["star-gold"] })
                ]
              })
            ]
          }),
          associations: [],
          summaries: []
        };
      }
    },
    {
      id: "knowledge-math",
      name: "理工科知识与公式笔记",
      desc: "结合深邃暗夜配色与内置 LaTeX 数学方程，适合理工复习与论文梳理。",
      build: function () {
        return {
          id: "doc-" + Date.now(),
          title: "机器学习核心公式梳理",
          layoutId: "right-classic",
          paletteId: "tokyo-night",
          layoutOverrides: {},
          showGrid: true,
          root: makeNode("root", "深度学习核心原理", {
            stickers: ["chip"],
            children: [
              makeNode("m1", "梯度下降优化", { latex: "\\theta_{t+1} = \\theta_t - \\eta \\nabla_\\theta J(\\theta_t)" }),
              makeNode("m2", "Softmax 概率分布", { latex: "P(y=i) = \\frac{e^{z_i}}{\\sum_{j=1}^{K} e^{z_j}}" }),
              makeNode("m3", "Attention 注意力机制", { latex: "\\text{Attention}(Q,K,V) = \\text{softmax}(\\frac{QK^T}{\\sqrt{d_k}})V" })
            ]
          }),
          associations: [],
          summaries: []
        };
      }
    },
    {
      id: "blank-canvas",
      name: "空白思维导图",
      desc: "从零开始的纯净画布，快速记录此刻的灵感。",
      build: function () {
        return {
          id: "doc-" + Date.now(),
          title: "中心主题",
          layoutId: "classic-bezier",
          paletteId: "fresh-pear",
          layoutOverrides: {},
          showGrid: true,
          root: makeNode("root", "中心主题", {
            children: [
              makeNode("c1", "分支主题 1"),
              makeNode("c2", "分支主题 2"),
              makeNode("c3", "分支主题 3")
            ]
          }),
          associations: [],
          summaries: []
        };
      }
    }
  ];

  MS.Stickers = {
    list: STICKERS,
    byId: function (id) {
      return STICKERS.find(function (s) { return s.id === id; }) || null;
    }
  };
  MS.Templates = TEMPLATES;
})(window);
