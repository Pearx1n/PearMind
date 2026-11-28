/* MindSpace Offline LaTeX Math Renderer */
(function (global) {
  "use strict";
  const MS = (global.MS = global.MS || {});

  const SYMBOLS = {
    alpha: "\u03B1", beta: "\u03B2", gamma: "\u03B3", delta: "\u03B4", epsilon: "\u03B5",
    varepsilon: "\u03B5", zeta: "\u03B6", eta: "\u03B7", theta: "\u03B8", iota: "\u03B9",
    kappa: "\u03BA", lambda: "\u03BB", mu: "\u03BC", nu: "\u03BD", xi: "\u03BE",
    pi: "\u03C0", rho: "\u03C1", sigma: "\u03C3", tau: "\u03C4", upsilon: "\u03C5",
    phi: "\u03C6", varphi: "\u03C6", chi: "\u03C7", psi: "\u03C8", omega: "\u03C9",
    Alpha: "\u0391", Beta: "\u0392", Gamma: "\u0393", Delta: "\u0394", Theta: "\u0398",
    Lambda: "\u039B", Xi: "\u039E", Pi: "\u03A0", Sigma: "\u03A3", Phi: "\u03A6",
    Psi: "\u03A8", Omega: "\u03A9",
    times: "\u00D7", div: "\u00F7", pm: "\u00B1", mp: "\u2213", cdot: "\u00B7",
    leq: "\u2264", le: "\u2264", geq: "\u2265", ge: "\u2265", neq: "\u2260", ne: "\u2260",
    approx: "\u2248", equiv: "\u2261", sim: "\u223C", infty: "\u221E", partial: "\u2202",
    nabla: "\u2207", forall: "\u2200", exists: "\u2203", in: "\u2208", notin: "\u2209",
    subset: "\u2282", subseteq: "\u2286", supset: "\u2283", cup: "\u222A", cap: "\u2229",
    emptyset: "\u2205", to: "\u2192", rightarrow: "\u2192", leftarrow: "\u2190",
    Rightarrow: "\u21D2", Leftarrow: "\u21D0", Leftrightarrow: "\u21D4",
    sum: "\u2211", prod: "\u220F", int: "\u222B", iint: "\u222C", oint: "\u222E",
    angle: "\u2220", degree: "\u00B0", prime: "\u2032", ldots: "\u2026", cdots: "\u22EF",
    therefore: "\u2234", because: "\u2235", land: "\u2227", lor: "\u2228", neg: "\u00AC",
    hbar: "\u210F", ell: "\u2113", Re: "\u211C", Im: "\u2111"
  };

  const LARGE_OPS = { sum: true, prod: true, int: true, iint: true, oint: true, lim: true };

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function readGroup(str, pos) {
    while (pos < str.length && /\s/.test(str[pos])) pos++;
    if (pos >= str.length) return { content: "", next: pos };
    if (str[pos] === "{") {
      let depth = 1;
      let i = pos + 1;
      while (i < str.length && depth > 0) {
        if (str[i] === "\\") { i += 2; continue; }
        if (str[i] === "{") depth++;
        else if (str[i] === "}") depth--;
        i++;
      }
      return { content: str.slice(pos + 1, Math.max(pos + 1, i - 1)), next: i };
    }
    if (str[pos] === "\\") {
      const m = str.slice(pos).match(/^\\([a-zA-Z]+|.)/);
      if (m) return { content: m[0], next: pos + m[0].length };
    }
    return { content: str[pos], next: pos + 1 };
  }

  function parseToHtml(tex) {
    if (!tex) return "";
    let i = 0;
    const out = [];
    const n = tex.length;

    while (i < n) {
      const ch = tex[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      if (ch === "{") {
        const g = readGroup(tex, i);
        out.push('<span class="mx-grp">' + parseToHtml(g.content) + "</span>");
        i = g.next;
        continue;
      }
      if (ch === "^" || ch === "_") {
        let sup = null;
        let sub = null;
        while (i < n && (tex[i] === "^" || tex[i] === "_")) {
          const op = tex[i++];
          const g = readGroup(tex, i);
          i = g.next;
          if (op === "^") sup = parseToHtml(g.content);
          else sub = parseToHtml(g.content);
        }
        const prev = out.length ? out.pop() : "";
        if (sup !== null && sub !== null) {
          out.push(prev + '<span class="mx-subsup"><span class="mx-sup">' + sup + '</span><span class="mx-sub">' + sub + "</span></span>");
        } else if (sup !== null) {
          out.push(prev + '<sup class="mx-sup-only">' + sup + "</sup>");
        } else {
          out.push(prev + '<sub class="mx-sub-only">' + sub + "</sub>");
        }
        continue;
      }
      if (ch === "\\") {
        const m = tex.slice(i + 1).match(/^([a-zA-Z]+|[^a-zA-Z])/);
        if (!m) { i++; continue; }
        const cmd = m[1];
        i += 1 + cmd.length;

        if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac") {
          const num = readGroup(tex, i);
          const den = readGroup(tex, num.next);
          i = den.next;
          out.push('<span class="mx-frac"><span class="mx-num">' + parseToHtml(num.content) + '</span><span class="mx-den">' + parseToHtml(den.content) + "</span></span>");
          continue;
        }
        if (cmd === "sqrt") {
          let rootIdx = "";
          while (i < n && /\s/.test(tex[i])) i++;
          if (tex[i] === "[") {
            const closeIdx = tex.indexOf("]", i + 1);
            if (closeIdx > i) {
              rootIdx = '<sup class="mx-root-idx">' + parseToHtml(tex.slice(i + 1, closeIdx)) + "</sup>";
              i = closeIdx + 1;
            }
          }
          const body = readGroup(tex, i);
          i = body.next;
          out.push('<span class="mx-sqrt">' + rootIdx + '<span class="mx-radic">&radic;</span><span class="mx-radicand">' + parseToHtml(body.content) + "</span></span>");
          continue;
        }
        if (cmd === "text" || cmd === "mathrm" || cmd === "mathbf") {
          const g = readGroup(tex, i);
          i = g.next;
          const cls = cmd === "mathbf" ? "mx-bold" : "mx-text";
          out.push('<span class="' + cls + '">' + escapeHtml(g.content) + "</span>");
          continue;
        }
        if (cmd === "vec" || cmd === "hat" || cmd === "bar" || cmd === "overline") {
          const g = readGroup(tex, i);
          i = g.next;
          const cls = cmd === "vec" ? "mx-vec" : cmd === "hat" ? "mx-hat" : "mx-bar";
          out.push('<span class="' + cls + '">' + parseToHtml(g.content) + "</span>");
          continue;
        }
        if (cmd === "left" || cmd === "right") {
          continue;
        }
        if (cmd === "{" || cmd === "}" || cmd === "%" || cmd === "$") {
          out.push(escapeHtml(cmd));
          continue;
        }
        if (cmd === "," || cmd === ";" || cmd === "quad") {
          out.push('<span class="mx-sp"></span>');
          continue;
        }
        if (cmd === "lim" || cmd === "sin" || cmd === "cos" || cmd === "tan" || cmd === "log" || cmd === "ln" || cmd === "exp" || cmd === "max" || cmd === "min") {
          out.push('<span class="' + (LARGE_OPS[cmd] ? "mx-op-lg" : "mx-fn") + '">' + cmd + "</span>");
          continue;
        }
        if (cmd === "begin") {
          const env = readGroup(tex, i);
          i = env.next;
          const endToken = "\\end{" + env.content + "}";
          const endIdx = tex.indexOf(endToken, i);
          if (endIdx >= 0) {
            const inner = tex.slice(i, endIdx);
            i = endIdx + endToken.length;
            const rows = inner.split(/\\\\/).map(function (row) {
              const cols = row.split("&").map(function (cell) {
                return '<td class="mx-cell">' + parseToHtml(cell.trim()) + "</td>";
              }).join("");
              return "<tr>" + cols + "</tr>";
            }).join("");
            const isParen = env.content === "pmatrix";
            const isBrk = env.content === "bmatrix";
            const l = isParen ? "(" : isBrk ? "[" : "";
            const r = isParen ? ")" : isBrk ? "]" : "";
            out.push('<span class="mx-mat-wrap">' + (l ? '<span class="mx-delim">' + l + "</span>" : "") + '<table class="mx-mat"><tbody>' + rows + "</tbody></table>" + (r ? '<span class="mx-delim">' + r + "</span>" : "") + "</span>");
            continue;
          }
        }
        if (SYMBOLS[cmd]) {
          const cls = LARGE_OPS[cmd] ? "mx-op-lg" : "mx-sym";
          out.push('<span class="' + cls + '">' + SYMBOLS[cmd] + "</span>");
          continue;
        }
        out.push('<span class="mx-fn">' + escapeHtml(cmd) + "</span>");
        continue;
      }

      if (/[a-zA-Z]/.test(ch)) {
        out.push('<span class="mx-var">' + escapeHtml(ch) + "</span>");
      } else if (/[0-9]/.test(ch)) {
        let num = ch;
        while (i + 1 < n && /[0-9.]/.test(tex[i + 1])) {
          num += tex[++i];
        }
        out.push('<span class="mx-num-lit">' + escapeHtml(num) + "</span>");
      } else if ("+-=<>/*(),[]|!".indexOf(ch) >= 0) {
        out.push('<span class="mx-op">' + escapeHtml(ch === "-" ? "\u2212" : ch) + "</span>");
      } else {
        out.push(escapeHtml(ch));
      }
      i++;
    }
    return out.join("");
  }

  function renderHtml(tex) {
    const cleaned = String(tex || "").trim().replace(/^\$\$?|\$\$?$/g, "");
    return '<span class="mx-math">' + parseToHtml(cleaned) + "</span>";
  }

  function measureApproxSize(tex) {
    const s = String(tex || "").trim();
    if (!s) return { width: 0, height: 0 };
    const hasFrac = /\\frac|\\dfrac|\\sum|\\int|\\begin/.test(s);
    const stripped = s.replace(/\\[a-zA-Z]+/g, "X").replace(/[{}\s]/g, "");
    const w = Math.min(260, Math.max(46, stripped.length * 10 + 20));
    const h = hasFrac ? 42 : 26;
    return { width: w, height: h };
  }

  MS.Latex = {
    renderHtml: renderHtml,
    measureApproxSize: measureApproxSize
  };
})(window);
