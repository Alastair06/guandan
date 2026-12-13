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

/** 极轻 Web Audio 选牌点击音效（零外部音频文件，默认静音由开关控制）。 */
let audioCtx = null;
export function playTapSound(enabled, freq = 520) {
  if (!enabled || typeof window === "undefined") return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.04, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.032);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.035);
  } catch (e) {}
}

/** 沉浸式牌桌多类型轻量音效（零外部音频依赖）。 */
export function playTableSound(enabled, kind = "select") {
  if (!enabled || typeof window === "undefined") return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const now = audioCtx.currentTime;
    if (kind === "win") {
      [523, 659, 784].forEach((freq, i) => {
        const o2 = audioCtx.createOscillator();
        const g2 = audioCtx.createGain();
        o2.connect(g2);
        g2.connect(audioCtx.destination);
        o2.type = "triangle";
        o2.frequency.setValueAtTime(freq, now + i * 0.09);
        g2.gain.setValueAtTime(0.08, now + i * 0.09);
        g2.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.22);
        o2.start(now + i * 0.09);
        o2.stop(now + i * 0.09 + 0.24);
      });
      return;
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    if (kind === "bomb") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.28);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.31);
    } else if (kind === "play") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.09);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.11);
    } else if (kind === "pass") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(310, now);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.start(now);
      osc.stop(now + 0.07);
    } else {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
      osc.start(now);
      osc.stop(now + 0.046);
    }
  } catch (e) {}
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

export function renderCardHtml(tok, idx, levelRank, selected, disabled, clickExpr, swipeScope = "deal") {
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
  const dataAttrs = disabled ? "" : ` data-card-idx="${idx}" data-card-scope="${escapeHtml(swipeScope)}"`;
  if (tok === "大王") {
    return `<button type="button" class="${cls.join(" ")}"${dataAttrs} onclick="${safeClick}"><span class="rank">大</span><span class="suit">王</span></button>`;
  }
  if (tok === "小王") {
    return `<button type="button" class="${cls.join(" ")}"${dataAttrs} onclick="${safeClick}"><span class="rank">小</span><span class="suit">王</span></button>`;
  }
  return `<button type="button" class="${cls.join(" ")}"${dataAttrs} onclick="${safeClick}">
    ${o.isWild ? '<span class="wild-tag">配</span>' : ""}
    <span class="rank">${escapeHtml(o.rankStr)}</span><span class="suit">${escapeHtml(o.suit)}</span>
  </button>`;
}
