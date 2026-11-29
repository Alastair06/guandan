import { escapeHtml, localDateStr, showToast, copyText } from "./utils.js";
import { saveState, clearAllStorage, importBackupJson } from "./store.js";
import { BUNDLE_DATA } from "./bundle-data.js";

let holdTimer = null;
let holdStart = 0;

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

export function exportJsonBackup(btnEl, ctx) {
  copyText(JSON.stringify(ctx.state), btnEl, "已复制 JSON");
}

export function restoreJsonBackup(ctx) {
  const raw = prompt("粘贴之前导出的 JSON 备份：");
  if (!raw) return;
  const imported = importBackupJson(raw);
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

export function renderReviewTab(ctx) {
  const quizzes = BUNDLE_DATA.quiz60;
  const wrongItems = ctx.state.wrongBook
    .map(qid => quizzes.find(x => x.id === qid))
    .filter(Boolean);

  const wrongHtml = wrongItems.length === 0
    ? `<div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m9 12 2 2 4-4"/></svg>
        <div>当前暂无待消灭错题，继续保持稳健手感。</div>
        <button type="button" class="btn btn-outline btn-sm" style="margin-top:10px;" onclick="App.switchTab('arena')">去闯关刷题</button>
      </div>`
    : wrongItems.map(q => `
      <div style="padding:12px 0;border-bottom:1px solid var(--paper-3);">
        <div class="flex-between" style="margin-bottom:5px;">
          <strong style="font-size:16px;">${escapeHtml(q.id)} · ${escapeHtml(q.title)}</strong>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" onclick="App.practiceWrongQuiz('${escapeHtml(q.id)}')">重练本题</button>
            <button type="button" class="btn btn-soft btn-sm" onclick="App.dismissWrongQuestion('${escapeHtml(q.id)}')">移出</button>
          </div>
        </div>
        <div style="font-size:14px;color:var(--paper-9);">${escapeHtml(q.motto)}</div>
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

  document.getElementById("tab-review").innerHTML = `
    <div class="page-head">
      <div><h2>错题归档及实战复盘</h2><p class="page-sub">自动汇集闯关错题与线下 1 分钟复盘流水，支持导出 5 列避坑表格</p></div>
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
          <div class="card-title">本地数据备份</div>
          <p class="page-sub" style="margin-bottom:12px;">全部进度、错题与复盘仅存于本地浏览器，支持随时迁移备份。</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" onclick="App.copyReviewsTableMd(this)">复制 5 列 Markdown 表</button>
            <button type="button" class="btn btn-soft btn-sm" onclick="App.downloadReviewsMd()">下载 .md 文件</button>
            <button type="button" class="btn btn-soft btn-sm" onclick="App.exportJsonBackup(this)">复制 JSON 备份</button>
            <button type="button" class="btn btn-soft btn-sm" onclick="App.restoreJsonBackup()">恢复备份</button>
            <button type="button" class="btn btn-danger-soft btn-sm hold-btn"
              onpointerdown="App.startHoldReset()" onpointerup="App.cancelHoldReset()"
              onpointerleave="App.cancelHoldReset()" onpointercancel="App.cancelHoldReset()">
              <span class="hold-fill" id="hold-reset-fill"></span>
              <span style="position:relative;z-index:1;">长按 1 秒清空记录</span>
            </button>
          </div>
        </div>
      </div>

      <div class="split-side">
        <div class="card">
          <div class="card-title"><span>刷题错题本</span><span class="tag tag-red">${wrongItems.length} 题待消灭</span></div>
          ${wrongHtml}
        </div>
        <div class="card">
          <div class="card-title"><span>个人复盘流水</span><span class="tag">${ctx.state.reviews.length} 条</span></div>
          ${reviewsHtml}
        </div>
      </div>
    </div>
  `;
}
