import { escapeHtml, showToast } from "./utils.js";
import { saveState } from "./store.js";
import { BUNDLE_DATA } from "./bundle-data.js";

let activeGuideId = BUNDLE_DATA.guides[0]?.id || "t1";

export function setActiveGuide(id, ctx) {
  activeGuideId = id;
  renderGuideTab(ctx);
}

export function toggleGuideRead(id, ctx) {
  const arr = ctx.state.readGuides;
  const idx = arr.indexOf(id);
  if (idx >= 0) {
    arr.splice(idx, 1);
    showToast("已取消已读标记");
  } else {
    arr.push(id);
    showToast("已标记本篇已读", "ok");
  }
  saveState(ctx.state);
  renderGuideTab(ctx);
}

export function renderGuideTab(ctx) {
  const guides = BUNDLE_DATA.guides;
  const g = guides.find(x => x.id === activeGuideId) || guides[0];
  const idx = guides.findIndex(x => x.id === g.id);
  const nextG = guides[(idx + 1) % guides.length];
  const isRead = ctx.state.readGuides.includes(g.id);

  let lastStage = "";
  const tocHtml = guides.map(item => {
    let head = "";
    if (item.stage !== lastStage) {
      lastStage = item.stage;
      head = `<div class="guide-stage-label">${escapeHtml(item.stage)}</div>`;
    }
    const readDone = ctx.state.readGuides.includes(item.id);
    return head + `<button type="button" class="guide-nav-item ${item.id === g.id ? "active" : ""}" onclick="App.setActiveGuide('${item.id}')">
      <span>${escapeHtml(item.title)}</span>
      ${readDone ? '<span class="tag tag-green">已读</span>' : ""}
    </button>`;
  }).join("");

  document.getElementById("tab-guide").innerHTML = `
    <div class="page-head">
      <div>
        <h2>体系教程精读</h2>
        <p class="page-sub">严格按四阶学习路径编排：第 1 至 2 阶先读战术研究打底，第 3 阶再进拆炸深度研究</p>
      </div>
      <span class="tag tag-blue">${ctx.state.readGuides.length}/${guides.length} 篇已读</span>
    </div>
    <div class="guide-layout">
      <div class="card guide-toc-sticky">
        <div class="card-title">四阶学习目录</div>
        ${tocHtml}
      </div>
      <div class="card">
        <div class="flex-between" style="margin-bottom:12px;">
          <span class="tag tag-blue">${escapeHtml(g.stage)}</span>
          <button type="button" class="btn btn-sm ${isRead ? "btn-soft" : "btn-primary"}" onclick="App.toggleGuideRead('${g.id}')">${isRead ? "已标记已读" : "标记本篇已读"}</button>
        </div>
        <div class="guide-article">
          <h2 style="margin:0 0 14px;font-size:22px;color:var(--paper-12);">${escapeHtml(g.title)}</h2>
          ${g.html}
        </div>
        <div class="flex-between" style="margin-top:20px;padding-top:14px;border-top:1px solid var(--paper-5);">
          <button type="button" class="btn btn-outline btn-sm" onclick="App.switchTab('deal')">去理牌工作台实操</button>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-soft btn-sm" onclick="App.openStageQuiz(${g.quizStage || 1})">去练本阶习题</button>
            <button type="button" class="btn btn-primary btn-sm" onclick="App.setActiveGuide('${nextG.id}')">下一篇</button>
          </div>
        </div>
      </div>
    </div>
  `;
}
