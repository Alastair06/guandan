import { RANKS, RANK_BASE, BASE_TO_RANK, buildDeck108, shuffleArr, parseCard, sortCards } from "../engine/cards.js";
import { parseCombo } from "../engine/combos.js";
import { analyzeHand27, compareUserPlan } from "../engine/analyzer.js";
import { isLegalTributeReturn, buildTributeReceivePool, inferTributeMessage, diagnoseTributeReturn } from "../engine/tribute.js";
import { escapeHtml, showToast, playTapSound, renderCardHtml } from "./utils.js";
import { saveState } from "./store.js";
import { BUNDLE_DATA } from "./bundle-data.js";

function getAllClassicPuzzles(ctx) {
  const custom = (ctx?.state?.customHands || []).map(h => ({
    ...h,
    targetHands: "个人录入实战牌谱（对照下方求解器拆法）",
    solution: ["这是你从线下实战录入的 27 张真实牌面，先限时 60 秒自行分组，再对照下方求解器方案。"],
    motto: "把线下纠结的真实起手牌反复理两遍，下次上桌就能瞬间定型。",
    isCustom: true
  }));
  return [...custom, ...BUNDLE_DATA.classic27];
}

let dealState = null;
let dealUndoStack = [];
let dealTimer = null;
let dealTimeLeft = 60;
let dealTimerPaused = false;
let dealUserPaused = false;
let classicIdx = 0;

export function stopDealTimer() {
  if (dealTimer) {
    clearInterval(dealTimer);
    dealTimer = null;
  }
}

export function resumeDealTimerIfActive(activeTab, dealMode) {
  if (activeTab !== "deal" || dealMode === "tribute") return;
  if (!dealUserPaused && dealTimeLeft > 0) {
    dealTimerPaused = false;
    startDealTimer(activeTab, dealMode);
  }
}

function startDealTimer(activeTab, dealMode) {
  stopDealTimer();
  if (activeTab !== "deal" || dealMode === "tribute") return;
  if (dealTimerPaused || dealTimeLeft <= 0) return;
  dealTimer = setInterval(() => {
    if (dealTimerPaused) return;
    dealTimeLeft--;
    const chip = document.getElementById("deal-timer-chip");
    if (chip) {
      chip.textContent = dealTimeLeft > 0 ? `${dealTimeLeft}s` : "重新计时";
      if (dealTimeLeft <= 15) chip.classList.add("warn");
    }
    if (dealTimeLeft <= 0) {
      stopDealTimer();
      showToast("60 秒理牌时间到", "warn");
    }
  }, 1000);
}

export function initDealClassic(idx, ctx) {
  stopDealTimer();
  const pool = getAllClassicPuzzles(ctx);
  classicIdx = (idx + pool.length) % pool.length;
  const p = pool[classicIdx];
  dealUndoStack = [];
  dealState = {
    levelRank: p.levelRank,
    sortBy: "rank",
    origHand: [...p.hand],
    remaining: sortCards(p.hand, p.levelRank, "rank"),
    selectedIdx: new Set(),
    groups: [],
    showAnalysis: false,
    classicPuzzle: p
  };
  dealTimeLeft = 60;
  dealUserPaused = false;
  dealTimerPaused = false;
  if (ctx) startDealTimer(ctx.activeTab, ctx.dealMode);
}

export function initDealRandom(levelRankOpt, ctx) {
  stopDealTimer();
  const levelRank = levelRankOpt || (Math.floor(Math.random() * 13) + 2);
  const deck = shuffleArr(buildDeck108());
  const hand27 = deck.slice(0, 27);
  let tributeReceived = null;

  if (ctx && ctx.dealMode === "tribute") {
    const pool = buildTributeReceivePool(levelRank);
    const trib = pool[Math.floor(Math.random() * pool.length)];
    if (!hand27.includes(trib)) hand27[0] = trib;
    tributeReceived = trib;
  }

  dealUndoStack = [];
  dealState = {
    levelRank,
    sortBy: "rank",
    origHand: [...hand27],
    remaining: sortCards(hand27, levelRank, "rank"),
    selectedIdx: new Set(),
    groups: [],
    showAnalysis: false,
    tributeReceived,
    tributePicked: null,
    tributeFeedback: null
  };
  dealTimeLeft = 60;
  dealUserPaused = false;
  dealTimerPaused = false;
  if (ctx) {
    ctx.state.dealCount = (ctx.state.dealCount || 0) + 1;
    saveState(ctx.state);
    startDealTimer(ctx.activeTab, ctx.dealMode);
  }
}

export function getDealState() {
  return dealState;
}

export function getClassicIdx() {
  return classicIdx;
}

export function openCustomHand(hid, ctx) {
  const pool = getAllClassicPuzzles(ctx);
  const idx = pool.findIndex(x => x.id === hid);
  initDealClassic(idx >= 0 ? idx : 0, ctx);
}

export function toggleDealTimer(ctx) {
  if (dealTimeLeft <= 0) {
    dealTimeLeft = 60;
    dealUserPaused = false;
    dealTimerPaused = false;
    startDealTimer(ctx.activeTab, ctx.dealMode);
    renderDealTab(ctx);
    return;
  }
  dealUserPaused = !dealUserPaused;
  dealTimerPaused = dealUserPaused;
  if (dealTimerPaused) stopDealTimer();
  else startDealTimer(ctx.activeTab, ctx.dealMode);
  showToast(dealTimerPaused ? "计时已暂停" : "继续计时");
  renderDealTab(ctx);
}

export function toggleDealSort(ctx) {
  if (!dealState) return;
  dealState.sortBy = dealState.sortBy === "rank" ? "suit" : "rank";
  dealState.selectedIdx.clear();
  dealState.remaining = sortCards(dealState.remaining, dealState.levelRank, dealState.sortBy);
  renderDealTab(ctx);
}

export function toggleDealCard(idx, ctx, forceState = null) {
  if (!dealState) return;
  if (ctx.dealMode === "tribute") {
    const tok = dealState.remaining[idx];
    if (!isLegalTributeReturn(tok, dealState.levelRank)) {
      showToast("还贡牌牌力不可大于 10，且严禁还级牌及逢人配", "warn");
      return;
    }
    dealState.selectedIdx.clear();
    dealState.selectedIdx.add(idx);
    playTapSound(ctx.state.uiPrefs?.soundOn, 540);
    renderDealTab(ctx);
    return;
  }
  const has = dealState.selectedIdx.has(idx);
  const nextSel = forceState === null ? !has : Boolean(forceState);
  if (nextSel === has) return;
  if (nextSel) dealState.selectedIdx.add(idx);
  else dealState.selectedIdx.delete(idx);
  playTapSound(ctx.state.uiPrefs?.soundOn, nextSel ? 560 : 420);
  renderDealTab(ctx);
}

export function clearDealSelection(ctx) {
  if (!dealState) return;
  dealState.selectedIdx.clear();
  renderDealTab(ctx);
}

export function groupSelectedCards(ctx) {
  if (!dealState || dealState.selectedIdx.size === 0) {
    showToast("请先点选要归组的牌", "warn");
    return;
  }
  const idxs = Array.from(dealState.selectedIdx).sort((a, b) => a - b);
  const tokens = idxs.map(i => dealState.remaining[i]);
  const combo = parseCombo(tokens, dealState.levelRank);
  if (!combo) {
    showToast("所选牌不是合法掼蛋牌型", "warn");
    return;
  }

  dealUndoStack.push({
    remaining: [...dealState.remaining],
    groups: dealState.groups.map(g => ({ ...g, tokens: [...g.tokens] }))
  });
  dealState.groups.push({ tokens, label: combo.label, tier: combo.tier });
  const idxSet = new Set(idxs);
  dealState.remaining = dealState.remaining.filter((_, i) => !idxSet.has(i));
  dealState.selectedIdx.clear();

  if (dealState.remaining.length === 0) {
    stopDealTimer();
    dealState.showAnalysis = true;
    showToast(`理牌完成，共 ${dealState.groups.length} 手`, "ok");
  }
  renderDealTab(ctx);
}

export function undoDealGroup(ctx) {
  if (!dealUndoStack.length || !dealState) {
    showToast("暂无可撤销操作");
    return;
  }
  const prev = dealUndoStack.pop();
  dealState.remaining = prev.remaining;
  dealState.groups = prev.groups;
  dealState.selectedIdx.clear();
  showToast("已撤销上一步分组");
  renderDealTab(ctx);
}

export function removeDealGroup(gi, ctx) {
  if (!dealState) return;
  dealUndoStack.push({
    remaining: [...dealState.remaining],
    groups: dealState.groups.map(g => ({ ...g, tokens: [...g.tokens] }))
  });
  const g = dealState.groups.splice(gi, 1)[0];
  dealState.remaining = sortCards([...dealState.remaining, ...g.tokens], dealState.levelRank, dealState.sortBy);
  dealState.selectedIdx.clear();
  renderDealTab(ctx);
}

export function resetDealGroups(ctx) {
  if (!dealState || dealState.groups.length === 0) return;
  dealUndoStack.push({
    remaining: [...dealState.remaining],
    groups: dealState.groups.map(g => ({ ...g, tokens: [...g.tokens] }))
  });
  dealState.groups = [];
  dealState.selectedIdx.clear();
  dealState.remaining = sortCards(dealState.origHand, dealState.levelRank, dealState.sortBy);
  dealState.showAnalysis = false;
  renderDealTab(ctx);
}

export function toggleDealAnalysis(ctx) {
  if (!dealState) return;
  stopDealTimer();
  dealState.showAnalysis = !dealState.showAnalysis;
  renderDealTab(ctx);
}

export function confirmTributeReturn(ctx) {
  if (!dealState || dealState.selectedIdx.size !== 1) {
    showToast("请先在手牌中点选 1 张合法还贡牌", "warn");
    return;
  }
  const idx = Array.from(dealState.selectedIdx)[0];
  const tok = dealState.remaining[idx];
  const fb = diagnoseTributeReturn(tok, dealState.origHand, dealState.levelRank);
  if (!fb.legal) {
    showToast(fb.verdict, "warn");
    return;
  }
  dealState.tributePicked = tok;
  dealState.tributeFeedback = fb;
  showToast("已完成还贡牌理诊断", fb.ok ? "ok" : "warn");
  renderDealTab(ctx);
}

export function toggleClassicDone(pid, ctx) {
  const arr = ctx.state.classicDone;
  const idx = arr.indexOf(pid);
  if (idx >= 0) {
    arr.splice(idx, 1);
    showToast("已取消掌握标记");
  } else {
    arr.push(pid);
    showToast("已标记本副牌谱掌握", "ok");
  }
  saveState(ctx.state);
  renderDealTab(ctx);
}

export function renderDealTab(ctx) {
  const mode = ctx.dealMode;
  if (!dealState) {
    if (mode === "classic") initDealClassic(classicIdx, ctx);
    else initDealRandom(8, ctx);
  }
  const d = dealState;
  const lvName = BASE_TO_RANK[d.levelRank];
  const levelOptions = RANKS.map(r => `<option value="${RANK_BASE[r]}" ${RANK_BASE[r] === d.levelRank ? "selected" : ""}>打 ${r}</option>`).join("");

  const allClassics = getAllClassicPuzzles(ctx);
  const segHtml = `
    <div class="seg-bar" role="tablist">
      <button type="button" class="seg-btn ${mode === "sort" ? "active" : ""}" onclick="App.setDealMode('sort')">随机理牌</button>
      <button type="button" class="seg-btn ${mode === "tribute" ? "active" : ""}" onclick="App.setDealMode('tribute')">受贡还贡</button>
      <button type="button" class="seg-btn ${mode === "classic" ? "active" : ""}" onclick="App.setDealMode('classic')">精选牌谱 (${allClassics.length})</button>
    </div>
  `;

  if (mode === "tribute") {
    const inferText = inferTributeMessage(d.tributeReceived, d.levelRank);
    const handHtml = d.remaining.map((tok, i) => {
      const disabled = !isLegalTributeReturn(tok, d.levelRank);
      return renderCardHtml(tok, i, d.levelRank, d.selectedIdx.has(i), disabled);
    }).join("");

    const fbHtml = d.tributeFeedback
      ? `<div class="card">
          <div class="card-title">
            <span>还贡诊断：${escapeHtml(d.tributePicked)}</span>
            <span class="tag ${d.tributeFeedback.ok ? "tag-green" : "tag-red"}">${d.tributeFeedback.ok ? "稳健" : "有隐患"}</span>
          </div>
          <div class="callout ${d.tributeFeedback.ok ? "callout-blue" : "callout-red"}">${escapeHtml(d.tributeFeedback.verdict)}</div>
          <ul style="margin:0;padding-left:20px;font-size:15px;">
            ${d.tributeFeedback.goods.map(g => `<li style="color:var(--green-fg);margin-bottom:6px;">${escapeHtml(g)}</li>`).join("")}
            ${d.tributeFeedback.issues.map(x => `<li style="color:var(--red-fg);margin-bottom:6px;">${escapeHtml(x)}</li>`).join("")}
            ${d.tributeFeedback.better.length ? `<li style="margin-top:6px;"><strong>本手更稳选择参考：</strong>${escapeHtml(d.tributeFeedback.better.join("、"))}</li>` : ""}
          </ul>
        </div>`
      : `<div class="card">
          <div class="card-title">还贡规则校准说明</div>
          <div class="callout callout-amber">受贡还贡要求点数与牌力均不大于 10，系统已自动屏蔽高于 10 的牌、非红桃级牌 ${escapeHtml(lvName)} 与红桃逢人配。</div>
          <p class="page-sub">请在左侧手牌中点选 1 张未置灰的牌，点击「确认还这张牌」查看专家点评。</p>
        </div>`;

    document.getElementById("tab-deal").innerHTML = `
      <div class="page-head">
        <div>
          <h2>受贡还贡工作台</h2>
          <p class="page-sub">演练明牌反推对手控张，并避开孤单小牌及 5/10 顺子枢纽</p>
        </div>
        ${segHtml}
      </div>
      <div class="split-grid">
        <div class="board-panel">
          <div class="ctrl-row">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <select class="select-ctrl" onchange="App.changeLevelRank(this.value)">${levelOptions}</select>
              <span class="tag tag-red">收到进贡：${escapeHtml(d.tributeReceived)}</span>
            </div>
            <button type="button" class="btn btn-soft btn-sm" onclick="App.toggleSound()" title="切换选牌轻音效">${ctx.state.uiPrefs?.soundOn ? "音效开" : "静音"}</button>
            <button type="button" class="btn btn-soft btn-sm" onclick="App.toggleDealSort()">${d.sortBy === "rank" ? "按花色排" : "按点数排"}</button>
          </div>
          <div class="callout callout-blue">${escapeHtml(inferText)}</div>
          <div class="hand-wrap">${handHtml}</div>
          <div class="action-row" style="grid-template-columns:1.3fr 1fr;">
            <button type="button" class="btn btn-primary" ${d.selectedIdx.size !== 1 ? "disabled" : ""} onclick="App.confirmTributeReturn()">确认还这张牌</button>
            <button type="button" class="btn btn-outline" onclick="App.newDeal()">换一副牌</button>
          </div>
        </div>
        <div class="split-side">${fbHtml}</div>
      </div>
    `;
    return;
  }

  const selTokens = Array.from(d.selectedIdx).sort((a, b) => a - b).map(i => d.remaining[i]);
  const selCombo = selTokens.length ? parseCombo(selTokens, d.levelRank) : null;
  let selHint = "点选手牌后点击「归为一组」";
  if (selTokens.length) selHint = selCombo ? `合法牌型：${selCombo.label}` : `已选 ${selTokens.length} 张（非合法牌型）`;

  const groupsHtml = d.groups.length === 0
    ? `<span style="font-size:14px;color:var(--paper-9);">已理好的牌组会展示在这里（支持 0/1/2 张逢人配组成顺子、三带二、木板、钢板、同花顺与多头炸）。</span>`
    : d.groups.map((g, gi) => {
        const txt = g.tokens.map(t => (t.startsWith("♥") || t.startsWith("♦") || t === "大王") ? `<span class="r">${escapeHtml(t)}</span>` : escapeHtml(t)).join(" ");
        return `<span class="group-chip">
          <span class="g-cards">${txt}</span>
          <span class="g-type">${escapeHtml(g.label)}</span>
          <button type="button" class="g-del" onclick="App.removeDealGroup(${gi})" title="拆回手牌" aria-label="拆回手牌">×</button>
        </span>`;
      }).join("");

  const handHtml = d.remaining.length
    ? d.remaining.map((tok, i) => renderCardHtml(tok, i, d.levelRank, d.selectedIdx.has(i), false)).join("")
    : `<div style="font-size:16px;color:var(--green-fg);font-weight:700;padding:12px;">27 张牌已全部理完，共 ${d.groups.length} 手。</div>`;

  let rightSideHtml = "";
  if (mode === "classic" && d.classicPuzzle) {
    const cp = d.classicPuzzle;
    const doneArr = ctx.state.classicDone;
    const isDone = doneArr.includes(cp.id);
    const opts = allClassics.map((x, i) => `<option value="${i}" ${i === classicIdx ? "selected" : ""}>${doneArr.includes(x.id) ? "✓ " : ""}${x.isCustom ? "[个人] " : ""}${escapeHtml(x.title)}</option>`).join("");
    const userTxt = d.remaining.length === 0
      ? `你的理牌：共 <strong>${d.groups.length} 手</strong>（含 ${d.groups.filter(g => g.tier > 0).length} 个火）`
      : `已理 ${d.groups.length} 组，剩余 ${d.remaining.length} 张未分组`;

    const repClassic = d.showAnalysis ? analyzeHand27(d.origHand, d.levelRank) : null;
    const cmpClassic = repClassic ? compareUserPlan(d.groups, d.remaining, repClassic.optimalPlan, d.levelRank) : null;
    const optClassicChips = repClassic
      ? repClassic.optimalPlan.groups.map(g => {
          const txt = g.tokens.map(t => (t.startsWith("♥") || t.startsWith("♦") || t === "大王") ? `<span class="r">${escapeHtml(t)}</span>` : escapeHtml(t)).join(" ");
          return `<span class="group-chip" style="${g.usesWild ? "border-color:var(--amber-bd);background:var(--amber-bg);" : ""}"><span class="g-cards">${txt}</span><span class="g-type">${escapeHtml(g.label)}</span></span>`;
        }).join("")
      : "";

    rightSideHtml = `
      <div class="card">
        <div class="card-title">
          <span>精选牌谱切换</span>
          <span class="tag ${isDone ? "tag-green" : "tag-blue"}">${doneArr.length}/20 已掌握</span>
        </div>
        <select class="select-ctrl" style="width:100%;margin-bottom:10px;" onchange="App.loadClassicPuzzle(Number(this.value))">${opts}</select>
        <p style="margin:0 0 10px;font-size:15px;color:var(--paper-10);">${escapeHtml(cp.context)}</p>
        <button type="button" class="btn btn-soft btn-sm" onclick="App.toggleDealAnalysis()">${d.showAnalysis ? "隐藏高手方案" : "查看高手参考方案"}</button>
      </div>
      ${d.showAnalysis ? `
      <div class="card">
        <div class="card-title"><span>参考理牌方案</span><span class="tag tag-blue">${escapeHtml(cp.tag)}</span></div>
        <div class="callout callout-blue"><strong>参考定位：</strong>${escapeHtml(cp.targetHands)}</div>
        <div style="font-size:15px;margin-bottom:10px;">${userTxt}</div>
        <ul style="margin:0 0 12px;padding-left:20px;font-size:15px;">
          ${cp.solution.map(s => `<li style="margin-bottom:6px;">${escapeHtml(s)}</li>`).join("")}
        </ul>
        <div class="callout callout-amber" style="margin-bottom:12px;"><strong>要点：</strong>${escapeHtml(cp.motto)}</div>
        <div style="border-top:1px solid var(--paper-4);padding-top:10px;margin-bottom:12px;">
          <div style="font-size:14px;font-weight:700;margin-bottom:6px;">求解器参考拆法（${repClassic.optimalPlan.hands} 手 · ${repClassic.optimalPlan.fireCount} 火）</div>
          <ul style="margin:0 0 8px;padding-left:20px;font-size:14px;color:var(--paper-10);">
            ${cmpClassic.insights.map(x => `<li style="margin-bottom:4px;">${escapeHtml(x)}</li>`).join("")}
          </ul>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">${optClassicChips}</div>
        </div>
        <div class="flex-between">
          <button type="button" class="btn btn-soft btn-sm" onclick="App.toggleClassicDone('${cp.id}')">${isDone ? "取消已掌握" : "标记已掌握"}</button>
          <button type="button" class="btn btn-primary btn-sm" onclick="App.loadClassicPuzzle(${classicIdx + 1})">下一副牌谱</button>
        </div>
      </div>` : ""}
    `;
  } else {
    const rep = analyzeHand27(d.origHand, d.levelRank);
    const cmp = compareUserPlan(d.groups, d.remaining, rep.optimalPlan, d.levelRank);
    const userTxt = d.remaining.length === 0
      ? `你理成了 <strong>${d.groups.length} 手</strong>（含 ${d.groups.filter(g => g.tier > 0).length} 个火）`
      : `已理 ${d.groups.length} 组，剩余 ${d.remaining.length} 张未分组`;
    const optChips = rep.optimalPlan.groups.map(g => {
      const txt = g.tokens.map(t => (t.startsWith("♥") || t.startsWith("♦") || t === "大王") ? `<span class="r">${escapeHtml(t)}</span>` : escapeHtml(t)).join(" ");
      return `<span class="group-chip" style="${g.usesWild ? "border-color:var(--amber-bd);background:var(--amber-bg);" : ""}"><span class="g-cards">${txt}</span><span class="g-type">${escapeHtml(g.label)}</span></span>`;
    }).join("");

    rightSideHtml = d.showAnalysis
      ? `<div class="card">
          <div class="card-title"><span>手牌参考分析（打 ${lvName}）</span><span class="tag tag-blue">最优约 ${rep.estHands} 手</span></div>
          <div class="callout callout-blue">${escapeHtml(rep.role)}</div>
          <ul style="margin:0 0 12px;padding-left:20px;font-size:15px;">
            <li style="margin-bottom:7px;">${userTxt}</li>
            <li style="margin-bottom:7px;"><strong>大牌资产：</strong>大王 ${rep.bigJokers} 张、小王 ${rep.smallJokers} 张、非红桃级牌 ${rep.nonWildLevels} 张、红桃逢人配 ${rep.wildCount} 张。</li>
            <li style="margin-bottom:7px;"><strong>天然火力：</strong>炸弹 ${rep.natBombs.length ? escapeHtml(rep.natBombs.join("、")) : "无"}；同花顺 ${rep.natSF.length ? escapeHtml(rep.natSF.join("、")) : "无"}。</li>
            <li style="margin-bottom:7px;"><strong>逢人配建议：</strong>${escapeHtml(rep.wildAdvice)}</li>
            <li><strong>缺门防炸预警：</strong>${rep.missingRanks.length ? "手里缺 " + escapeHtml(rep.missingRanks.join("、")) + "，留意桌面动向。" : "无缺门。"}</li>
          </ul>
        </div>
        <div class="card">
          <div class="card-title">
            <span>参考最优分组对照</span>
            <span class="tag ${cmp.complete && cmp.handDelta <= 0 ? "tag-green" : "tag-amber"}">${rep.optimalPlan.hands} 手 · ${rep.optimalPlan.fireCount} 火</span>
          </div>
          <ul style="margin:0 0 10px;padding-left:20px;font-size:14px;color:var(--paper-10);">
            ${cmp.insights.map(x => `<li style="margin-bottom:5px;">${escapeHtml(x)}</li>`).join("")}
          </ul>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">${optChips}</div>
        </div>`
      : `<div class="card">
          <div class="card-title">60 秒理牌自测指南</div>
          <p class="page-sub" style="margin-bottom:10px;">已累计完成发牌练习 ${ctx.state.dealCount} 副。建议先自己分组或点击「看参考分析」核对最优摆法与角色定位。</p>
          <button type="button" class="btn btn-soft btn-sm" onclick="App.toggleDealAnalysis()">立即查看参考分析</button>
        </div>`;
  }

  document.getElementById("tab-deal").innerHTML = `
    <div class="page-head">
      <div>
        <h2>理牌工作台</h2>
        <p class="page-sub">手机端单手分组理牌，桌面端左右同屏对照诊断</p>
      </div>
      ${segHtml}
    </div>
    <div class="split-grid">
      <div class="board-panel">
        <div class="ctrl-row">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <select class="select-ctrl" ${mode === "classic" ? "disabled" : ""} onchange="App.changeLevelRank(this.value)" title="${mode === "classic" ? "经典牌谱已锁定级牌" : "切换打几"}">${levelOptions}</select>
            <span class="tag tag-amber">♥${lvName} 为配</span>
            ${mode === "classic" ? '<span class="tag">牌谱锁定级牌</span>' : ""}
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <button type="button" id="deal-timer-chip" class="timer-chip ${dealTimeLeft <= 15 ? "warn" : ""}" onclick="App.toggleDealTimer()">
              ${dealTimerPaused ? "已暂停 " + dealTimeLeft + "s" : (dealTimeLeft > 0 ? dealTimeLeft + "s" : "重新计时")}
            </button>
            <button type="button" class="btn btn-soft btn-sm" onclick="App.toggleSound()" title="切换选牌轻音效">${ctx.state.uiPrefs?.soundOn ? "音效开" : "静音"}</button>
            <button type="button" class="btn btn-soft btn-sm" onclick="App.toggleDealSort()">${d.sortBy === "rank" ? "按花色排" : "按点数排"}</button>
          </div>
        </div>

        <div class="flex-between" style="font-size:14px;color:var(--paper-10);margin-bottom:6px;">
          <span>已理好：<strong>${d.groups.length} 手</strong></span>
          <span>未理：<strong>${d.remaining.length} 张</strong></span>
        </div>
        <div class="groups-area">${groupsHtml}</div>

        <div class="flex-between" style="font-size:14px;color:var(--paper-9);margin-bottom:8px;">
          <span>${mode === "classic" ? "经典牌谱手牌区（27 张精选）" : "手牌区（108 张随机发牌）"}</span>
          <span>${escapeHtml(selHint)}</span>
        </div>
        <div class="hand-wrap">${handHtml}</div>

        <div class="action-row">
          <button type="button" class="btn btn-primary" ${!selCombo ? "disabled" : ""} onclick="App.groupSelectedCards()">归为一组</button>
          <button type="button" class="btn btn-soft" ${dealUndoStack.length === 0 ? "disabled" : ""} onclick="App.undoDealGroup()">撤销上一步</button>
          <button type="button" class="btn btn-outline" onclick="${mode === "classic" ? "App.resetDealGroups()" : "App.newDeal()"}">${mode === "classic" ? "全部拆回" : "重新发牌"}</button>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:10px;gap:10px;flex-wrap:wrap;">
          <button type="button" class="btn btn-soft btn-sm" onclick="App.toggleDealAnalysis()">${d.showAnalysis ? "收起分析" : "看参考分析"}</button>
          ${mode === "sort" ? '<button type="button" class="btn btn-soft btn-sm" onclick="App.resetDealGroups()">全部拆回重理</button>' : ""}
          <div class="kbd-hint" style="margin-top:0;">
            <span>快捷键：Enter 归组</span>
            <span>Z 撤销</span>
            <span>Esc 清选</span>
          </div>
        </div>
      </div>
      <div class="split-side">${rightSideHtml}</div>
    </div>
  `;
}
