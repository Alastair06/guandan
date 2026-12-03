import { escapeHtml, showToast } from "./utils.js";
import { saveState } from "./store.js";
import { BUNDLE_DATA } from "./bundle-data.js";

let activeGuideId = BUNDLE_DATA.guides[0]?.id || "t1";
let guideSearchQuery = "";

export function setActiveGuide(id, ctx) {
  activeGuideId = id;
  renderGuideTab(ctx);
}

export function setGuideSearch(q, ctx) {
  guideSearchQuery = String(q || "").trim();
  renderGuideTab(ctx);
  const inp = document.getElementById("guide-search-inp");
  if (inp) {
    inp.focus();
    inp.setSelectionRange(inp.value.length, inp.value.length);
  }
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

function stripTags(html) {
  return String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function searchAllContent(query) {
  const q = query.toLowerCase();
  const hits = [];

  for (const g of BUNDLE_DATA.guides) {
    const plain = stripTags(g.html);
    const titleHit = g.title.toLowerCase().includes(q);
    const bodyIdx = plain.toLowerCase().indexOf(q);
    if (titleHit || bodyIdx >= 0) {
      const start = Math.max(0, bodyIdx - 32);
      const snippet = bodyIdx >= 0 ? plain.slice(start, start + 110) : plain.slice(0, 110);
      hits.push({ kind: "guide", id: g.id, badge: g.stage, title: g.title, snippet });
    }
  }

  for (const row of BUNDLE_DATA.reference.endgameTable) {
    const blob = `${row.name} ${row.shapes} ${row.play} ${row.ban} ${row.exception}`;
    if (blob.toLowerCase().includes(q)) {
      hits.push({
        kind: "endgame",
        n: row.n,
        badge: "残局速查",
        title: `对手${row.name}（${row.risk}）`,
        snippet: `推荐：${row.play} 禁忌：${row.ban}`
      });
    }
  }

  BUNDLE_DATA.reference.defaultMottos.forEach((m, i) => {
    if (m.toLowerCase().includes(q)) {
      hits.push({ kind: "sop", badge: "核心口诀", title: `Top 10 口诀 #${i + 1}`, snippet: m });
    }
  });

  return hits.slice(0, 14);
}

export function renderGuideTab(ctx) {
  const guides = BUNDLE_DATA.guides;
  const g = guides.find(x => x.id === activeGuideId) || guides[0];
  const idx = guides.findIndex(x => x.id === g.id);
  const nextG = guides[(idx + 1) % guides.length];
  const isRead = ctx.state.readGuides.includes(g.id);

  let searchPanelHtml = "";
  if (guideSearchQuery) {
    const hits = searchAllContent(guideSearchQuery);
    searchPanelHtml = `
      <div class="card" style="margin-bottom:14px;">
        <div class="card-title">
          <span>全局搜索结果（${hits.length} 条）</span>
          <button type="button" class="btn btn-soft btn-sm" onclick="App.setGuideSearch('')">清除搜索</button>
        </div>
        ${hits.length === 0
          ? `<p class="page-sub">未找到包含「${escapeHtml(guideSearchQuery)}」的教程或速查内容，可换个关键词（如：同花顺、报五、反向留风、还贡）。</p>`
          : hits.map(h => {
              const act = h.kind === "guide"
                ? `App.setActiveGuide('${h.id}')`
                : (h.kind === "endgame" ? `App.jumpToEndgameRef(${h.n})` : `App.jumpToRefSub('sop')`);
              return `<div style="padding:10px 0;border-bottom:1px solid var(--paper-3);cursor:pointer;" onclick="${act}">
                <div class="flex-between" style="margin-bottom:4px;">
                  <strong style="font-size:15px;">${escapeHtml(h.title)}</strong>
                  <span class="tag tag-blue">${escapeHtml(h.badge)}</span>
                </div>
                <div style="font-size:13.5px;color:var(--paper-9);">${escapeHtml(h.snippet)}...</div>
              </div>`;
            }).join("")}
      </div>
    `;
  }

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
        <p class="page-sub">按四阶学习路径编排，支持全局关键词直达教程与速查段落</p>
      </div>
      <span class="tag tag-blue">${ctx.state.readGuides.length}/${guides.length} 篇已读</span>
    </div>
    <div class="card" style="padding:12px 14px;margin-bottom:14px;">
      <div style="display:flex;gap:8px;align-items:center;">
        <input id="guide-search-inp" type="search" value="${escapeHtml(guideSearchQuery)}"
          placeholder="全局搜索教程及速查（如：同花顺、报五、反向留风、还贡、打 A）"
          style="flex:1;border:1px solid var(--paper-6);border-radius:9px;padding:9px 12px;font-size:15px;background:var(--paper-1);"
          oninput="App.setGuideSearch(this.value)">
        ${guideSearchQuery ? `<button type="button" class="btn btn-soft btn-sm" onclick="App.setGuideSearch('')">清空</button>` : ""}
      </div>
    </div>
    ${searchPanelHtml}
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
