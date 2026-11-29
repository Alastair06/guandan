import { parseCard } from "../engine/cards.js";

/** HTML 严格转义，防止用户输入尖括号、引号导致破版或 XSS 注入。 */
export function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** 按本地时区拼接 YYYY-MM-DD，杜绝 UTC 跨日偏移。 */
export function localDateStr(dateObj) {
  const dt = dateObj || new Date();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function showToast(msg, tone = "") {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.className = "show" + (tone ? " " + tone : "");
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.className = ""; }, 2100);
}

export function copyText(txt, btnEl, okLabel = "已复制") {
  const markDone = () => {
    showToast("已复制到剪贴板", "ok");
    if (btnEl) {
      const old = btnEl.textContent;
      btnEl.textContent = okLabel;
      setTimeout(() => { btnEl.textContent = old; }, 1600);
    }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(markDone).catch(() => fallbackCopyText(txt, markDone));
  } else {
    fallbackCopyText(txt, markDone);
  }
}

function fallbackCopyText(txt, onDone) {
  const ta = document.createElement("textarea");
  ta.value = txt;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand("copy"); } catch (e) {}
  document.body.removeChild(ta);
  onDone();
}

export function renderCardHtml(tok, idx, levelRank, selected, disabled, clickExpr) {
  const o = parseCard(tok, levelRank);
  const isRed = o.suit === "♥" || o.suit === "♦";
  const cls = ["pcard"];
  if (tok === "大王") cls.push("joker-big");
  else if (tok === "小王") cls.push("joker-small");
  else {
    if (isRed) cls.push("red");
    if (o.isWild) cls.push("wild");
  }
  if (selected) cls.push("selected");
  if (disabled) cls.push("disabled");

  const safeClick = clickExpr || `App.toggleDealCard(${idx})`;
  if (tok === "大王") {
    return `<button type="button" class="${cls.join(" ")}" onclick="${safeClick}"><span class="rank">大</span><span class="suit">王</span></button>`;
  }
  if (tok === "小王") {
    return `<button type="button" class="${cls.join(" ")}" onclick="${safeClick}"><span class="rank">小</span><span class="suit">王</span></button>`;
  }
  return `<button type="button" class="${cls.join(" ")}" onclick="${safeClick}">
    ${o.isWild ? '<span class="wild-tag">配</span>' : ""}
    <span class="rank">${escapeHtml(o.rankStr)}</span><span class="suit">${escapeHtml(o.suit)}</span>
  </button>`;
}
