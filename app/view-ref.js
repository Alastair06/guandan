import { escapeHtml, localDateStr, showToast } from "./utils.js";
import { saveState } from "./store.js";
import { BUNDLE_DATA } from "./bundle-data.js";

let currentRefSub = "endgame";
let currentEndgameN = 6;
let editingMottoId = null;

export function setRefSub(sub, ctx) {
  currentRefSub = sub;
  editingMottoId = null;
  renderRefTab(ctx);
}

export function setEndgameN(n, ctx) {
  currentEndgameN = n;
  renderRefTab(ctx);
}

export function toggleSopCheck(idx, checked, ctx) {
  ctx.state.sopChecks[String(idx)] = checked;
  saveState(ctx.state);
}

export function resetSopChecks(ctx) {
  ctx.state.sopChecks = {};
  saveState(ctx.state);
  showToast("热身清单已重置");
  renderRefTab(ctx);
}

export function addCustomMotto(ctx) {
  const inp = document.getElementById("new-motto-inp");
  const txt = (inp?.value || "").trim();
  if (!txt) {
    showToast("请先输入口诀内容", "warn");
    return;
  }
  ctx.state.customMottos.unshift({
    id: `cm_${Date.now()}`,
    text: txt,
    createdAt: localDateStr()
  });
  saveState(ctx.state);
  showToast("已添加到个人口诀", "ok");
  renderRefTab(ctx);
}

export function startEditMotto(id, ctx) {
  editingMottoId = id;
  renderRefTab(ctx);
}

export function saveEditMotto(id, ctx) {
  const inp = document.getElementById(`edit-motto-${id}`);
  const txt = (inp?.value || "").trim();
  if (!txt) {
    showToast("口诀内容不能为空", "warn");
    return;
  }
  const target = ctx.state.customMottos.find(m => m.id === id);
  if (target) target.text = txt;
  editingMottoId = null;
  saveState(ctx.state);
  showToast("口诀已更新", "ok");
  renderRefTab(ctx);
}

export function cancelEditMotto(ctx) {
  editingMottoId = null;
  renderRefTab(ctx);
}

export function deleteCustomMotto(id, ctx) {
  ctx.state.customMottos = ctx.state.customMottos.filter(m => m.id !== id);
  saveState(ctx.state);
  showToast("已删除该口诀");
  renderRefTab(ctx);
}

export function renderRefTab(ctx) {
  const ref = BUNDLE_DATA.reference;
  const seg = `
    <div class="seg-bar">
      <button type="button" class="seg-btn ${currentRefSub === "endgame" ? "active" : ""}" onclick="App.setRefSub('endgame')">残局 1 至 10 张</button>
      <button type="button" class="seg-btn ${currentRefSub === "sop" ? "active" : ""}" onclick="App.setRefSub('sop')">赛前热身清单</button>
      <button type="button" class="seg-btn ${currentRefSub === "wild" ? "active" : ""}" onclick="App.setRefSub('wild')">逢人配及记牌</button>
      <button type="button" class="seg-btn ${currentRefSub === "digest" ? "active" : ""}" onclick="App.setRefSub('digest')">四阶段要点</button>
    </div>
  `;

  if (currentRefSub === "endgame") {
    const btns = ref.endgameTable.map(row => {
      const danger = row.n === 1 || row.n === 2 || row.n === 5 || row.n === 6;
      return `<button type="button" class="num-btn ${danger ? "danger" : ""} ${currentEndgameN === row.n ? "active" : ""}" onclick="App.setEndgameN(${row.n})">${row.n} 张</button>`;
    }).join("");
    const cur = ref.endgameTable.find(r => r.n === currentEndgameN) || ref.endgameTable[0];

    document.getElementById("tab-ref").innerHTML = `
      <div class="page-head">
        <div><h2>赛前速查卡</h2><p class="page-sub">5 秒查询对手剩余 1 至 10 张牌的推荐攻防与例外边界</p></div>
        ${seg}
      </div>
      <div class="split-grid">
        <div class="card">
          <div class="card-title">选择对手剩余张数</div>
          <p class="page-sub" style="margin-bottom:12px;">红色标注 1、2、5、6 张为全游戏高危生死线。</p>
          <div class="num-grid">${btns}</div>
        </div>
        <div class="card">
          <div class="card-title">
            <span>对手 ${escapeHtml(cur.name)}</span>
            <span class="tag ${cur.risk.includes("危") ? "tag-red" : "tag-amber"}">${escapeHtml(cur.risk)}</span>
          </div>
          <p style="margin:0 0 12px;font-size:15px;"><strong>常见牌型：</strong>${escapeHtml(cur.shapes)}</p>
          <div class="callout callout-blue" style="margin-bottom:10px;"><strong>推荐出法：</strong>${escapeHtml(cur.play)}</div>
          <div class="callout callout-red" style="margin-bottom:10px;"><strong>尽量别出：</strong>${escapeHtml(cur.ban)}</div>
          <p style="margin:0;font-size:14px;color:var(--paper-9);"><strong>例外情况：</strong>${escapeHtml(cur.exception)}</p>
        </div>
      </div>
    `;
    return;
  }

  if (currentRefSub === "sop") {
    const sopItems = [
      "花 5 分钟扫一遍下方核心口诀，重点看自己容易犯错的几条",
      "看一眼残局速查里的 1、2、5、6 张防法与例外边界",
      "在「理牌」连续发 3 副 27 张牌，60 秒内完成理牌定角色",
      "打 2 把单机或实战热身：全程只专心盯死 4 张王、8 张级牌和已出炸弹数"
    ];
    const sopHtml = sopItems.map((t, i) => `
      <label class="check-row">
        <input type="checkbox" ${ctx.state.sopChecks[String(i)] ? "checked" : ""} onchange="App.toggleSopCheck(${i}, this.checked)">
        <span>${escapeHtml(t)}</span>
      </label>
    `).join("");

    const customHtml = ctx.state.customMottos.map(m => {
      if (editingMottoId === m.id) {
        return `<div class="motto-item" style="flex-direction:column;gap:8px;">
          <input id="edit-motto-${escapeHtml(m.id)}" type="text" value="${escapeHtml(m.text)}" style="width:100%;border:1px solid var(--blue-8);border-radius:8px;padding:8px 10px;">
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-primary btn-sm" onclick="App.saveEditMotto('${escapeHtml(m.id)}')">保存</button>
            <button type="button" class="btn btn-soft btn-sm" onclick="App.cancelEditMotto()">取消</button>
          </div>
        </div>`;
      }
      return `<div class="motto-item">
        <span class="motto-idx" style="background:var(--blue-3);color:var(--blue-11);">自</span>
        <span style="flex:1;">${escapeHtml(m.text)}</span>
        <div style="display:flex;gap:6px;flex-shrink:0;">
          <button type="button" class="btn btn-soft btn-sm" onclick="App.startEditMotto('${escapeHtml(m.id)}')">改</button>
          <button type="button" class="btn btn-danger-soft btn-sm" onclick="App.deleteCustomMotto('${escapeHtml(m.id)}')">删</button>
        </div>
      </div>`;
    }).join("");

    const defHtml = ref.defaultMottos.map((m, i) => `
      <div class="motto-item"><span class="motto-idx">${i + 1}</span><span>${escapeHtml(m)}</span></div>
    `).join("");

    document.getElementById("tab-ref").innerHTML = `
      <div class="page-head">
        <div><h2>赛前热身清单</h2><p class="page-sub">支持一键连贯热身流与个人口诀增删改</p></div>
        ${seg}
      </div>
      <div class="card" style="margin-bottom:14px;">
        <div class="flex-between" style="flex-wrap:wrap;gap:10px;">
          <div>
            <strong style="font-size:16px;">一键赛前 15 分钟热身流</strong>
            <p class="page-sub" style="margin-top:2px;">自动串联：2 副 60 秒理牌 ➔ 1 副受贡还贡 ➔ 3 道错题巩固 ➔ 热身清单</p>
          </div>
          <button type="button" class="btn btn-primary" onclick="App.startWarmupFlow()">立即开始热身流</button>
        </div>
      </div>
      <div class="split-grid">
        <div class="card">
          <div class="card-title"><span>上桌前 15 分钟热身</span><button type="button" class="btn btn-soft btn-sm" onclick="App.resetSopChecks()">重置</button></div>
          ${sopHtml}
          <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--paper-5);">
            <div class="field">
              <label for="new-motto-inp">新增一条个人牌桌笔记</label>
              <div style="display:flex;gap:8px;">
                <input id="new-motto-inp" type="text" placeholder="添加一条自己的牌桌笔记">
                <button type="button" class="btn btn-primary" style="flex-shrink:0;" onclick="App.addCustomMotto()">添加</button>
              </div>
            </div>
            ${customHtml}
          </div>
        </div>
        <div class="card">
          <div class="card-title">Top 10 核心口诀基准</div>
          ${defHtml}
        </div>
      </div>
    `;
    return;
  }

  if (currentRefSub === "wild") {
    document.getElementById("tab-ref").innerHTML = `
      <div class="page-head">
        <div><h2>逢人配及记牌四层</h2><p class="page-sub">以最小脑力成本抓住决定胜负的 20% 核心信息</p></div>
        ${seg}
      </div>
      <div class="split-grid">
        <div class="card">
          <div class="card-title">逢人配 P1 至 P4 使用顺序</div>
          <ol style="margin:0;padding-left:20px;font-size:16px;">
            <li style="margin-bottom:8px;"><strong>第一优先（组同花顺）：</strong>压过 5 炸且一次消掉 4 张散牌，理牌先按五十定律扫 5 和 10。</li>
            <li style="margin-bottom:8px;"><strong>第二优先（配中小 4 炸）：</strong>宜配中小不配大，把小三张盘活成炸，大三张留着控场。</li>
            <li style="margin-bottom:8px;"><strong>第三优先（补关键断张）：</strong>火力够用时补“23_56”或“33_55”，直接减少 2 至 3 手。</li>
            <li><strong>最后考虑（叠 5 炸）：</strong>多数时候浪费百搭，只在升 6 炸压同花顺或硬拼时考虑。</li>
          </ol>
        </div>
        <div class="card">
          <div class="card-title">极简记牌四层阶梯</div>
          <ol style="margin:0;padding-left:20px;font-size:16px;">
            <li style="margin-bottom:8px;"><strong>第一层：</strong>只记 4 张王和 2 张红桃逢人配，全程用减法销账。</li>
            <li style="margin-bottom:8px;"><strong>第二层：</strong>加记 8 张级牌和已出炸弹数（一局平均 7 至 8 个火）。</li>
            <li style="margin-bottom:8px;"><strong>第三层：</strong>留意 5 和 10 的出牌量，开局扫自己缺门防外面炸弹。</li>
            <li><strong>第四层：</strong>给三家贴牌路画像标签（例如“夯多无顺”或“单强缺中对”）。</li>
          </ol>
        </div>
      </div>
    `;
    return;
  }

  document.getElementById("tab-ref").innerHTML = `
    <div class="page-head">
      <div><h2>四阶段精简要点</h2><p class="page-sub">提炼自 11 篇完整战术及深度专题的核心速览</p></div>
      ${seg}
    </div>
    <div class="split-grid">
      ${ref.digests.map(d => `
        <div class="card">
          <div class="card-title"><span>${escapeHtml(d.title)}</span><span class="tag tag-blue">第 ${d.stage} 阶段</span></div>
          ${d.items.map(it => `
            <div style="margin-bottom:10px;">
              <div style="font-size:16px;font-weight:700;color:var(--paper-12);">${escapeHtml(it.h)}</div>
              <div style="font-size:14px;color:var(--paper-9);margin-top:2px;">${escapeHtml(it.p)}</div>
            </div>
          `).join("")}
        </div>
      `).join("")}
    </div>
  `;
}
