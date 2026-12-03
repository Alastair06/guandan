import { RANKS, RANK_BASE, SUITS } from "../engine/cards.js";
import { escapeHtml, localDateStr, showToast, copyText } from "./utils.js";
import { saveState, clearAllStorage, importBackupJson, stripSecretsForExport } from "./store.js";
import { syncWithGithubGist } from "./sync.js";
import { BUNDLE_DATA } from "./bundle-data.js";

let holdTimer = null;
let holdStart = 0;
let syncingNow = false;
let keypadSuit = "♠";

function renderKeypadInnerHtml(suit) {
  const isRedSuit = suit === "♥" || suit === "♦";
  const suitBtns = ["♠", "♥", "♣", "♦"].map(s => {
    const active = suit === s;
    const redStyle = (s === "♥" || s === "♦") && !active ? "color:var(--red-fg);" : "";
    return `<button type="button" class="btn btn-sm ${active ? "btn-primary" : "btn-soft"}" style="${redStyle}" onclick="App.setKeypadSuit('${s}')">${s}</button>`;
  }).join("");
  const rankBtns = ["A","K","Q","J","10","9","8","7","6","5","4","3","2"].map(r => (
    `<button type="button" class="kp-btn ${isRedSuit ? "red" : ""}" onclick="App.tapKeypadCard('${suit}${r}')">${suit}${r}</button>`
  )).join("");
  return `
    <div class="flex-between" style="gap:6px;flex-wrap:wrap;">
      <div style="display:flex;gap:4px;">${suitBtns}</div>
      <div style="display:flex;gap:4px;">
        <button type="button" class="btn btn-sm btn-soft" style="color:var(--red-fg);" onclick="App.tapKeypadCard('大王')">大王</button>
        <button type="button" class="btn btn-sm btn-soft" onclick="App.tapKeypadCard('小王')">小王</button>
        <button type="button" class="btn btn-sm btn-outline" onclick="App.backspaceKeypad()">退格</button>
        <button type="button" class="btn btn-sm btn-danger-soft" onclick="App.clearKeypad()">清空</button>
      </div>
    </div>
    <div class="keypad-grid">${rankBtns}</div>
  `;
}

export function setKeypadSuit(suit) {
  keypadSuit = suit;
  const box = document.getElementById("ch-keypad-box");
  if (box) {
    box.innerHTML = renderKeypadInnerHtml(keypadSuit);
  }
}

export function syncKeypadCount() {
  const ta = document.getElementById("ch-cards");
  const badge = document.getElementById("ch-count-badge");
  if (!ta || !badge) return;
  const cur = ta.value.trim() ? ta.value.trim().split(/[\s,，、；;|]+/).filter(Boolean) : [];
  badge.textContent = `已录 ${cur.length}/27 张`;
}

export function tapKeypadCard(tok) {
  const ta = document.getElementById("ch-cards");
  if (!ta) return;
  const cur = ta.value.trim() ? ta.value.trim().split(/\s+/) : [];
  if (cur.length >= 27) {
    showToast("已满 27 张牌，请先退格或直接保存", "warn");
    return;
  }
  const sameCnt = cur.filter(x => x === tok).length;
  if (sameCnt >= 2) {
    showToast(`「${tok}」最多只能录入 2 张`, "warn");
    return;
  }
  cur.push(tok);
  ta.value = cur.join(" ");
  const badge = document.getElementById("ch-count-badge");
  if (badge) badge.textContent = `已录 ${cur.length}/27 张`;
}

export function backspaceKeypad() {
  const ta = document.getElementById("ch-cards");
  if (!ta) return;
  const cur = ta.value.trim() ? ta.value.trim().split(/\s+/) : [];
  cur.pop();
  ta.value = cur.join(" ");
  const badge = document.getElementById("ch-count-badge");
  if (badge) badge.textContent = `已录 ${cur.length}/27 张`;
}

export function clearKeypad() {
  const ta = document.getElementById("ch-cards");
  if (ta) ta.value = "";
  const badge = document.getElementById("ch-count-badge");
  if (badge) badge.textContent = "已录 0/27 张";
}

export function saveReviewEntry(ctx) {
  const level = (document.getElementById("rv-level")?.value || "").trim();
  const slice = (document.getElementById("rv-slice")?.value || "实战复盘").trim();
  const spot = (document.getElementById("rv-spot")?.value || "").trim();
  const action = (document.getElementById("rv-action")?.value || "").trim();
  const lesson = (document.getElementById("rv-lesson")?.value || "").trim();

  if (!spot) {
    showToast("请先写下最纠结的那一手局面", "warn");
    return;
  }
  ctx.state.reviews.unshift({
    id: `rv_${Date.now()}`,
    date: localDateStr(),
    slice,
    level: level || "实战局",
    spot,
    action: action || "未填写",
    lesson
  });
  saveState(ctx.state);
  showToast("已保存复盘记录", "ok");
  renderReviewTab(ctx);
}

export function deleteReviewEntry(id, ctx) {
  ctx.state.reviews = ctx.state.reviews.filter(r => r.id !== id);
  saveState(ctx.state);
  showToast("已删除该条复盘");
  renderReviewTab(ctx);
}

export function dismissWrongQuestion(qid, ctx) {
  ctx.state.wrongBook = ctx.state.wrongBook.filter(id => id !== qid);
  if (ctx.state.wrongStreaks) delete ctx.state.wrongStreaks[qid];
  if (ctx.state.wrongDates) delete ctx.state.wrongDates[qid];
  saveState(ctx.state);
  showToast("已从错题本移除");
  renderReviewTab(ctx);
}

export function turnReviewIntoMotto(id, ctx) {
  const r = ctx.state.reviews.find(x => x.id === id);
  const txt = (r?.lesson || "").trim();
  if (!txt) {
    showToast("请先补充复盘结论再转存口诀", "warn");
    return;
  }
  if (!ctx.state.customMottos.some(m => m.text === txt)) {
    ctx.state.customMottos.unshift({
      id: `cm_${Date.now()}`,
      text: txt,
      createdAt: localDateStr()
    });
    saveState(ctx.state);
  }
  showToast("已收入速查个人口诀", "ok");
}

export function copyAiReviewPrompt(id, btnEl, ctx) {
  const r = ctx.state.reviews.find(x => x.id === id);
  if (!r) return;
  const txt = `帮我复盘一局刚打完的实战纠结牌：\n- 打几与场合：${r.level}\n- 所属切片：${r.slice}\n- 当时局面：${r.spot}\n- 我当时的处理与结果：${r.action}\n请直接告诉我：当时有没有更好的打法？错在哪个判断环节？最后提炼一行可直接放入 5 列避坑表格的 Markdown 记录（日期 | 关键牌局简述 | 我的误判 | 高手解法 | 一句话口诀）。`;
  copyText(txt, btnEl, "已复制");
}

export function copyReviewsTableMd(btnEl, ctx) {
  if (!ctx.state.reviews.length) {
    showToast("暂无复盘记录");
    return;
  }
  const rows = ctx.state.reviews.map(r => {
    const clean = (v) => String(v || "").replace(/\|/g, "／").replace(/\n/g, " ");
    return `| ${clean(r.date)} | ${clean(r.spot)} | ${clean(r.action)} | ${clean(r.lesson || "待补充")} | ${clean(r.lesson || "待提炼")} |`;
  }).join("\n");
  const md = `| 日期 | 关键牌局简述 | 我的误判 | 高手解法 | 一句话口诀 |\n| :--- | :--- | :--- | :--- | :--- |\n${rows}\n`;
  copyText(md, btnEl, "已复制表格");
}

export function downloadReviewsMd(ctx) {
  if (!ctx.state.reviews.length) {
    showToast("暂无复盘记录");
    return;
  }
  const md = ctx.state.reviews.map(r => (
    `### ${r.date}｜${r.level}（${r.slice}）\n- **局面**：${r.spot}\n- **处理及结果**：${r.action}\n- **复盘结论**：${r.lesson || "待补充"}\n`
  )).join("\n");
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `guandan-reviews-${localDateStr()}.md`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast("已开始下载 Markdown 文件", "ok");
}

/** US-013：解析并严格校验用户录入的 27 张真实牌面。 */
export function parseCustomHand27(rawText) {
  const cleaned = String(rawText || "")
    .replace(/[，,、；;|\n\t]+/g, " ")
    .trim();
  if (!cleaned) return { ok: false, error: "请粘贴 27 张手牌（空格分隔）" };
  const rawTokens = cleaned.split(/\s+/);
  const tokens = [];
  const counts = {};

  for (const raw of rawTokens) {
    let tok = raw.trim();
    if (tok === "大王" || tok === "小王") {
      tokens.push(tok);
    } else {
      tok = tok.replace(/^黑桃|^S/i, "♠").replace(/^红桃|^红心|^H/i, "♥").replace(/^梅花|^草花|^C/i, "♣").replace(/^方片|^方块|^D/i, "♦");
      const suit = tok.slice(0, 1);
      const rank = tok.slice(1).toUpperCase().replace(/^T$/, "10");
      if (!SUITS.includes(suit) || !RANKS.includes(rank)) {
        return { ok: false, error: `无法识别牌面「${raw}」（格式示例：大王 小王 ♥8 ♠A ♣10）` };
      }
      tok = suit + rank;
      tokens.push(tok);
    }
    counts[tok] = (counts[tok] || 0) + 1;
    if (counts[tok] > 2) {
      return { ok: false, error: `牌面「${tok}」出现超过 2 张，不符合两副扑克规则` };
    }
  }

  if (tokens.length !== 27) {
    return { ok: false, error: `当前识别出 ${tokens.length} 张牌，必须为完整 27 张` };
  }
  return { ok: true, tokens };
}

export function saveCustomHand(ctx) {
  const title = (document.getElementById("ch-title")?.value || "").trim();
  const levelRank = Number(document.getElementById("ch-level")?.value || 8);
  const context = (document.getElementById("ch-context")?.value || "").trim();
  const rawCards = document.getElementById("ch-cards")?.value || "";

  const parsed = parseCustomHand27(rawCards);
  if (!parsed.ok) {
    showToast(parsed.error, "warn");
    return;
  }
  const item = {
    id: `U_${Date.now()}`,
    title: title || `我的牌谱 #${(ctx.state.customHands?.length || 0) + 1}`,
    tag: "个人牌谱",
    levelRank,
    context: context || "线下实战录入的 27 张真实牌面",
    hand: parsed.tokens,
    createdAt: localDateStr()
  };
  ctx.state.customHands = ctx.state.customHands || [];
  ctx.state.customHands.unshift(item);
  saveState(ctx.state);
  showToast("已保存个人 27 张牌谱，可直接调起理牌", "ok");
  renderReviewTab(ctx);
}

export function deleteCustomHand(id, ctx) {
  ctx.state.customHands = (ctx.state.customHands || []).filter(x => x.id !== id);
  saveState(ctx.state);
  showToast("已删除该个人牌谱");
  renderReviewTab(ctx);
}

export function saveSyncConfig(ctx) {
  const token = (document.getElementById("sync-token")?.value || "").trim();
  const gistId = (document.getElementById("sync-gist-id")?.value || "").trim();
  ctx.state.syncConfig = {
    token,
    gistId,
    lastSyncAt: ctx.state.syncConfig?.lastSyncAt || ""
  };
  saveState(ctx.state);
  showToast(token ? "已保存同步配置（仅存于本机浏览器）" : "已清空云同步 Token", "ok");
  renderReviewTab(ctx);
}

export async function runGistSync(ctx) {
  if (syncingNow) return;
  const tokenInp = document.getElementById("sync-token");
  const gistInp = document.getElementById("sync-gist-id");
  if (tokenInp && gistInp) {
    ctx.state.syncConfig = {
      token: tokenInp.value.trim(),
      gistId: gistInp.value.trim(),
      lastSyncAt: ctx.state.syncConfig?.lastSyncAt || ""
    };
  }
  if (!ctx.state.syncConfig?.token) {
    showToast("请先填写 GitHub Personal Access Token（需勾选 gist 权限）", "warn");
    return;
  }
  syncingNow = true;
  renderReviewTab(ctx);
  try {
    const merged = await syncWithGithubGist(ctx.state);
    ctx.replaceState(merged);
    saveState(merged);
    ctx.updateHeader();
    showToast("GitHub 私有 Gist 双向同步成功", "ok");
  } catch (err) {
    showToast(err?.message || "云同步失败，请检查网络或 Token", "warn");
  } finally {
    syncingNow = false;
    renderReviewTab(ctx);
  }
}

export function exportJsonBackup(btnEl, ctx) {
  copyText(JSON.stringify(stripSecretsForExport(ctx.state)), btnEl, "已复制 JSON");
}

export function restoreJsonBackup(ctx) {
  const raw = prompt("粘贴之前导出的 JSON 备份：");
  if (!raw) return;
  const imported = importBackupJson(raw, ctx.state.syncConfig);
  if (!imported) {
    showToast("备份格式无效，未改动现有数据", "warn");
    return;
  }
  ctx.replaceState(imported);
  saveState(ctx.state);
  showToast("已安全恢复本地备份", "ok");
  renderReviewTab(ctx);
}

export function startHoldReset(ctx) {
  cancelHoldReset();
  holdStart = Date.now();
  const fill = document.getElementById("hold-reset-fill");
  holdTimer = setInterval(() => {
    const pct = Math.min(100, ((Date.now() - holdStart) / 1000) * 100);
    if (fill) fill.style.width = `${pct}%`;
    if (pct >= 100) {
      cancelHoldReset();
      const fresh = clearAllStorage();
      ctx.replaceState(fresh);
      showToast("已彻底清空全部学习与复盘记录", "ok");
      ctx.updateHeader();
      renderReviewTab(ctx);
    }
  }, 40);
}

export function cancelHoldReset() {
  if (holdTimer) {
    clearInterval(holdTimer);
    holdTimer = null;
  }
  const fill = document.getElementById("hold-reset-fill");
  if (fill) fill.style.width = "0%";
}

function daysSince(dateStr) {
  if (!dateStr) return 0;
  const t = Date.parse(dateStr);
  if (Number.isNaN(t)) return 0;
  return Math.floor((Date.now() - t) / 86400000);
}

export function renderReviewTab(ctx) {
  const quizzes = BUNDLE_DATA.quiz60;
  const wrongDates = ctx.state.wrongDates || {};
  const wrongStreaks = ctx.state.wrongStreaks || {};

  // 3 天以上老错题优先置顶提醒
  const wrongItems = ctx.state.wrongBook
    .map(qid => quizzes.find(x => x.id === qid))
    .filter(Boolean)
    .sort((a, b) => daysSince(wrongDates[b.id]) - daysSince(wrongDates[a.id]));

  const wrongHtml = wrongItems.length === 0
    ? `<div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m9 12 2 2 4-4"/></svg>
        <div>当前暂无待消灭错题，继续保持稳健手感。</div>
        <button type="button" class="btn btn-outline btn-sm" style="margin-top:10px;" onclick="App.switchTab('arena')">去闯关刷题</button>
      </div>`
    : wrongItems.map(q => {
        const ageDays = daysSince(wrongDates[q.id]);
        const streak = wrongStreaks[q.id] || 0;
        return `
      <div style="padding:12px 0;border-bottom:1px solid var(--paper-3);">
        <div class="flex-between" style="margin-bottom:5px;flex-wrap:wrap;gap:6px;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong style="font-size:16px;">${escapeHtml(q.id)} · ${escapeHtml(q.title)}</strong>
            ${ageDays >= 3 ? `<span class="tag tag-red">${ageDays} 天前老错题 · 优先巩固</span>` : ""}
            ${streak === 1 ? `<span class="tag tag-amber">已答对 1/2 次</span>` : ""}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" onclick="App.practiceWrongQuiz('${escapeHtml(q.id)}')">重练本题</button>
            <button type="button" class="btn btn-soft btn-sm" onclick="App.dismissWrongQuestion('${escapeHtml(q.id)}')">移出</button>
          </div>
        </div>
        <div style="font-size:14px;color:var(--paper-9);">${escapeHtml(q.motto)}</div>
      </div>
    `;
      }).join("");

  const customHands = ctx.state.customHands || [];
  const levelOpts = RANKS.map(r => `<option value="${RANK_BASE[r]}" ${r === "8" ? "selected" : ""}>打 ${r}</option>`).join("");
  const customHandsHtml = customHands.length === 0
    ? `<p class="page-sub" style="margin-top:10px;">暂无录入的个人牌谱。录入后将自动出现在「理牌 ➔ 精选牌谱」顶部，支持最优求解器对照。</p>`
    : customHands.map(h => `
      <div style="padding:10px 0;border-bottom:1px solid var(--paper-3);">
        <div class="flex-between" style="gap:8px;flex-wrap:wrap;">
          <div>
            <strong style="font-size:15px;">${escapeHtml(h.title)}</strong>
            <span class="tag tag-amber" style="margin-left:6px;">打 ${escapeHtml(RANKS[h.levelRank - 2] || String(h.levelRank))}</span>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-primary btn-sm" onclick="App.openCustomHand('${escapeHtml(h.id)}')">去理牌重练</button>
            <button type="button" class="btn btn-danger-soft btn-sm" onclick="App.deleteCustomHand('${escapeHtml(h.id)}')">删</button>
          </div>
        </div>
        <div style="font-size:13px;color:var(--paper-9);margin-top:4px;">${escapeHtml(h.context)}</div>
      </div>
    `).join("");

  const reviewsHtml = ctx.state.reviews.length === 0
    ? `<div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
        <div>打完线下局后，花 1 分钟记下最纠结的那一手牌。</div>
      </div>`
    : ctx.state.reviews.map(r => `
      <div style="padding:12px 0;border-bottom:1px solid var(--paper-3);">
        <div class="flex-between" style="margin-bottom:6px;">
          <strong style="font-size:16px;">${escapeHtml(r.date)} · ${escapeHtml(r.level)}</strong>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-soft btn-sm" onclick="App.copyAiReviewPrompt('${escapeHtml(r.id)}', this)">发给 AI 复盘</button>
            ${r.lesson ? `<button type="button" class="btn btn-outline btn-sm" onclick="App.turnReviewIntoMotto('${escapeHtml(r.id)}')">存为口诀</button>` : ""}
            <button type="button" class="btn btn-danger-soft btn-sm" onclick="App.deleteReviewEntry('${escapeHtml(r.id)}')">删</button>
          </div>
        </div>
        <div style="font-size:15px;margin-bottom:4px;"><strong>局面：</strong>${escapeHtml(r.spot)}</div>
        <div style="font-size:15px;margin-bottom:4px;"><strong>处理：</strong>${escapeHtml(r.action)}</div>
        ${r.lesson ? `<div style="font-size:15px;color:var(--blue-11);font-weight:600;">结论：${escapeHtml(r.lesson)}</div>` : ""}
      </div>
    `).join("");

  const sc = ctx.state.syncConfig || {};

  document.getElementById("tab-review").innerHTML = `
    <div class="page-head">
      <div><h2>错题归档、个人牌谱及云同步</h2><p class="page-sub">连续答对 2 次自动销号错题，支持录入真实 27 张牌谱与 GitHub 私有 Gist 双端同步</p></div>
    </div>
    <div class="split-grid review-grid">
      <div class="split-side">
        <div class="card">
          <div class="card-title">实战 1 分钟复盘本</div>
          <div class="field">
            <label for="rv-level">打几及场合</label>
            <input id="rv-level" type="text" placeholder="例：出差牌局 · 打 8">
          </div>
          <div class="field">
            <label for="rv-slice">所属决策切片</label>
            <select id="rv-slice">
              <option value="起手理牌">起手理牌</option>
              <option value="中局配合" selected>中局配合</option>
              <option value="炸弹时机">炸弹时机</option>
              <option value="残局卡位">残局卡位</option>
              <option value="记牌还贡">记牌还贡</option>
            </select>
          </div>
          <div class="field">
            <label for="rv-spot">最纠结的一手局面（四家余牌、关键明牌与手牌）</label>
            <textarea id="rv-spot" placeholder="例：打 8，已出 1 大王 3 个炸，下家报 5 张，上家出单 3，我手里有级牌和单 4"></textarea>
          </div>
          <div class="field">
            <label for="rv-action">当时怎么打的 / 结果</label>
            <input id="rv-action" type="text" placeholder="例：顺手过了单 4，结果下家过小单甩炸冲头游">
          </div>
          <div class="field">
            <label for="rv-lesson">复盘结论（可留空，先保存再点发给 AI 复盘）</label>
            <input id="rv-lesson" type="text" placeholder="例：上家传单必顶大截断">
          </div>
          <button type="button" class="btn btn-primary btn-block" onclick="App.saveReviewEntry()">保存这条复盘</button>
        </div>

        <div class="card">
          <div class="card-title"><span>录入个人 27 张牌谱（US-013）</span><span class="tag tag-blue">${customHands.length} 副</span></div>
          <div style="display:grid;grid-template-columns:1.5fr 1fr;gap:8px;">
            <div class="field"><label for="ch-title">牌谱名称</label><input id="ch-title" type="text" placeholder="例：周五出差局双配起手"></div>
            <div class="field"><label for="ch-level">本局打几</label><select id="ch-level">${levelOpts}</select></div>
          </div>
          <div class="field"><label for="ch-context">局势备注（可选）</label><input id="ch-context" type="text" placeholder="例：我方落后，首出权"></div>
          <div class="field">
            <div class="flex-between" style="margin-bottom:4px;">
              <label for="ch-cards" style="margin:0;">27 张手牌（可点下方键盘快速点录，或直接粘贴）</label>
              <span id="ch-count-badge" class="tag tag-blue">已录 0/27 张</span>
            </div>
            <textarea id="ch-cards" oninput="App.syncKeypadCount()" placeholder="点击下方扑克键盘 20 秒点满 27 张，或空格分隔粘贴"></textarea>
          </div>
          <div id="ch-keypad-box" class="keypad-box">
            ${renderKeypadInnerHtml(keypadSuit)}
          </div>
          <button type="button" class="btn btn-outline btn-block" onclick="App.saveCustomHand()">校验并存入我的牌谱</button>
          <div style="margin-top:8px;">${customHandsHtml}</div>
        </div>

        <div class="card">
          <div class="card-title"><span>GitHub 私有 Gist 双端云同步</span><span class="tag ${sc.token ? "tag-green" : ""}">${sc.token ? "已配置" : "纯离线"}</span></div>
          <p class="page-sub" style="margin-bottom:10px;">仅填写带 <code>gist</code> 权限的 Personal Access Token 即可跨设备合并进度与复盘；留空则零网络请求。</p>
          <div class="field"><label for="sync-token">GitHub Token（仅存本机，导出备份自动脱敏）</label><input id="sync-token" type="password" value="${escapeHtml(sc.token || "")}" placeholder="ghp_xxxxxxxxxxxx"></div>
          <div class="field"><label for="sync-gist-id">私有 Gist ID（首次留空自动创建，换设备时填入同一 ID）</label><input id="sync-gist-id" type="text" value="${escapeHtml(sc.gistId || "")}" placeholder="首次同步自动生成"></div>
          ${sc.lastSyncAt ? `<p class="page-sub" style="margin-bottom:10px;">上次同步：${escapeHtml(sc.lastSyncAt)}</p>` : ""}
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" ${syncingNow ? "disabled" : ""} onclick="App.runGistSync()">${syncingNow ? "同步中..." : "立即双向同步"}</button>
            <button type="button" class="btn btn-soft btn-sm" onclick="App.saveSyncConfig()">仅保存配置</button>
          </div>
        </div>

        <div class="card">
          <div class="card-title">本地数据备份</div>
          <p class="page-sub" style="margin-bottom:12px;">支持随时导出 5 列表格、Markdown 笔记或 JSON 备份（自动剔除 Token）。</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" onclick="App.copyReviewsTableMd(this)">复制 5 列 Markdown 表</button>
            <button type="button" class="btn btn-soft btn-sm" onclick="App.downloadReviewsMd()">下载 .md 文件</button>
            <button type="button" class="btn btn-soft btn-sm" onclick="App.exportJsonBackup(this)">复制 JSON 备份</button>
            <button type="button" class="btn btn-soft btn-sm" onclick="App.restoreJsonBackup()">恢复备份</button>
            <button type="button" class="btn btn-danger-soft btn-sm hold-btn"
              onpointerdown="App.startHoldReset()" onpointerup="App.cancelHoldReset()"
              onpointerleave="App.cancelHoldReset()" onpointercancel="App.cancelHoldReset()">
              <span id="hold-reset-fill" class="hold-fill"></span>
              <span class="hold-label">长按 1 秒清空全部数据</span>
            </button>
          </div>
        </div>
      </div>

      <div class="split-side">
        <div class="card">
          <div class="card-title"><span>待巩固错题本（连续答对 2 次销号）</span><span class="tag ${wrongItems.length ? "tag-red" : "tag-green"}">${wrongItems.length} 题</span></div>
          ${wrongHtml}
        </div>
        <div class="card">
          <div class="card-title"><span>我的实战复盘流水</span><span class="tag">${ctx.state.reviews.length} 条</span></div>
          ${reviewsHtml}
        </div>
      </div>
    </div>
  `;
}
