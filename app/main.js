import { showToast, playTapSound, escapeHtml } from "./utils.js";
import { loadState, saveState } from "./store.js";
import { BUNDLE_DATA } from "./bundle-data.js";
import {
  stopDealTimer,
  resumeDealTimerIfActive,
  initDealClassic,
  initDealRandom,
  getDealState,
  getClassicIdx,
  openCustomHand,
  toggleDealTimer,
  toggleDealSort,
  toggleDealCard,
  clearDealSelection,
  groupSelectedCards,
  undoDealGroup,
  removeDealGroup,
  resetDealGroups,
  toggleDealAnalysis,
  confirmTributeReturn,
  toggleClassicDone,
  renderDealTab
} from "./view-deal.js";
import {
  setArenaSub,
  selectArenaStage,
  selectQuizQuestion,
  openStageQuiz,
  practiceWrongQuiz,
  answerQuiz,
  retryQuiz,
  nextStageQuiz,
  addQuizMotto,
  loadPlayLevel,
  togglePlayCard,
  showPlayHint,
  playSelectedEndgame,
  passPlayEndgame,
  undoPlayEndgame,
  togglePlayOpenHands,
  stopMemoryTimer,
  startMemoryDrill,
  toggleMemoryPause,
  setMemorySpeed,
  skipMemoryToQuiz,
  answerMemoryQuiz,
  renderArenaTab
} from "./view-arena.js";
import { setActiveGuide, setGuideSearch, toggleGuideRead, renderGuideTab } from "./view-guide.js";
import {
  setRefSub,
  setEndgameN,
  toggleSopCheck,
  resetSopChecks,
  addCustomMotto,
  startEditMotto,
  saveEditMotto,
  cancelEditMotto,
  deleteCustomMotto,
  renderRefTab
} from "./view-ref.js";
import {
  saveReviewEntry,
  deleteReviewEntry,
  dismissWrongQuestion,
  turnReviewIntoMotto,
  copyAiReviewPrompt,
  copyReviewsTableMd,
  downloadReviewsMd,
  saveCustomHand,
  deleteCustomHand,
  setKeypadSuit,
  syncKeypadCount,
  tapKeypadCard,
  backspaceKeypad,
  clearKeypad,
  saveSyncConfig,
  runGistSync,
  exportJsonBackup,
  restoreJsonBackup,
  startHoldReset,
  cancelHoldReset,
  renderReviewTab
} from "./view-review.js";
import {
  startTableDeal,
  setTableMode,
  selectTableClassicLevel,
  nextTableDeal,
  toggleTableCounter,
  toggleTableCounterExpand,
  toggleTableCoach,
  toggleTableSpeed,
  toggleTableFireMode,
  toggleTableOpenHands,
  toggleInspectSeat,
  dismissTableStrategy,
  toggleTableSolverGroups,
  clearTableSelection,
  toggleTableCard,
  toggleTableColumn,
  confirmTableTribute,
  hintTableMove,
  playTableSelected,
  passTableTurn,
  undoTableTurn,
  replayTableKeyTurn,
  replayTableSnapshot,
  saveBlunderMotto,
  inspectTableOpenHands,
  renderTableView
} from "./view-table.js";

let appState = loadState();
let waitingWorker = null;
let toolkitOpen = false;

// 一键「赛前 15 分钟热身流」状态（内存态）
const WARMUP_STEPS = [
  { label: "第 1/5 步：第 1 副 60 秒起手理牌", action: () => { appState.uiPrefs.dealMode = "sort"; initDealRandom(8, ctx); switchTab("deal"); } },
  { label: "第 2/5 步：第 2 副 60 秒起手理牌", action: () => { appState.uiPrefs.dealMode = "sort"; initDealRandom(null, ctx); switchTab("deal"); } },
  { label: "第 3/5 步：1 副受贡还贡练习", action: () => { appState.uiPrefs.dealMode = "tribute"; initDealRandom(null, ctx); switchTab("deal"); } },
  { label: "第 4/5 步：巩固 1 道错题或高频题", action: () => {
    const qid = appState.wrongBook[0] || BUNDLE_DATA.quiz60[Math.floor(Math.random() * BUNDLE_DATA.quiz60.length)].id;
    switchTab("arena");
    practiceWrongQuiz(qid, ctx);
  } },
  { label: "第 5/5 步：速览赛前清单与核心口诀", action: () => { switchTab("ref"); setRefSub("sop", ctx); } }
];
let warmupIdx = -1;

function renderWarmupBar() {
  let bar = document.getElementById("warmup-flow-bar");
  const mainEl = document.querySelector("main") || document.body;
  if (warmupIdx < 0) {
    if (bar) bar.remove();
    return;
  }
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "warmup-flow-bar";
    bar.style.cssText = "background:var(--blue-2);border:1px solid var(--blue-6);border-radius:10px;padding:10px 14px;margin:0 auto 12px;max-width:1280px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;";
    mainEl.prepend(bar);
  }
  const cur = WARMUP_STEPS[warmupIdx];
  const isLast = warmupIdx === WARMUP_STEPS.length - 1;
  bar.innerHTML = `
    <div style="font-size:14px;font-weight:700;color:var(--blue-11);">赛前 15 分钟热身流 · ${escapeHtml(cur.label)}</div>
    <div style="display:flex;gap:8px;">
      <button type="button" class="btn btn-primary btn-sm" onclick="App.nextWarmupStep()">${isLast ? "完成热身" : "下一步"}</button>
      <button type="button" class="btn btn-soft btn-sm" onclick="App.exitWarmupFlow()">结束</button>
    </div>
  `;
}

const ctx = {
  get state() { return appState; },
  replaceState(nextState) { appState = nextState; },
  get activeTab() { return appState.uiPrefs.activeTab || "deal"; },
  get dealMode() { return appState.uiPrefs.dealMode || "sort"; },
  updateHeader() {
    const solved = Object.values(appState.quizAnswers).filter(a => a && a.correct).length;
    const cleared = appState.clearedLevels.length;
    const totalLevels = (BUNDLE_DATA.endgame20 || BUNDLE_DATA.endgame10 || []).length;
    const el = document.getElementById("hdr-progress-txt");
    if (el) el.textContent = `${solved}/60 题 · ${cleared}/${totalLevels} 关`;
  }
};

function switchTab(tab) {
  if (ctx.activeTab === "deal" && tab !== "deal") {
    stopDealTimer();
  }
  if (ctx.activeTab === "arena" && tab !== "arena") {
    stopMemoryTimer();
  }
  appState.uiPrefs.activeTab = tab;
  saveState(appState);

  document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
  document.querySelectorAll(".top-tab, .bnav-item").forEach(b => b.classList.remove("active"));
  document.getElementById(`tab-${tab}`)?.classList.add("active");
  document.querySelectorAll(`[data-tab="${tab}"]`).forEach(b => b.classList.add("active"));

  if (tab === "deal") {
    resumeDealTimerIfActive(tab, ctx.dealMode);
    renderDealTab(ctx);
  } else if (tab === "arena") renderArenaTab(ctx);
  else if (tab === "guide") renderGuideTab(ctx);
  else if (tab === "ref") renderRefTab(ctx);
  else if (tab === "review") renderReviewTab(ctx);

  renderWarmupBar();
  ctx.updateHeader();
  const overlay = document.getElementById("toolkit-overlay");
  if (overlay) overlay.scrollTo({ top: 0, behavior: "instant" });
}

function openToolkit(tabOpt) {
  toolkitOpen = true;
  document.getElementById("toolkit-overlay")?.classList.add("show");
  switchTab(tabOpt || ctx.activeTab || "deal");
}

function closeToolkit() {
  toolkitOpen = false;
  stopDealTimer();
  stopMemoryTimer();
  document.getElementById("toolkit-overlay")?.classList.remove("show");
  renderTableView(ctx);
}

const App = {
  switchTab,
  openToolkit,
  closeToolkit,
  setTableMode: (m) => setTableMode(m, ctx),
  selectTableClassicLevel: (i) => selectTableClassicLevel(i, ctx),
  nextTableDeal: () => nextTableDeal(ctx),
  toggleTableCounter: () => toggleTableCounter(ctx),
  toggleTableCounterExpand: () => toggleTableCounterExpand(ctx),
  toggleTableCoach: () => toggleTableCoach(ctx),
  toggleTableSpeed: () => toggleTableSpeed(ctx),
  toggleTableFireMode: () => toggleTableFireMode(ctx),
  toggleTableOpenHands: () => toggleTableOpenHands(ctx),
  toggleInspectSeat: (s) => toggleInspectSeat(s, ctx),
  dismissTableStrategy: () => dismissTableStrategy(ctx),
  toggleTableSolverGroups: () => toggleTableSolverGroups(ctx),
  clearTableSelection: () => clearTableSelection(ctx),
  toggleTableCard: (i) => toggleTableCard(i, ctx),
  toggleTableColumn: (csv) => toggleTableColumn(csv, ctx),
  confirmTableTribute: () => confirmTableTribute(ctx),
  hintTableMove: () => hintTableMove(ctx),
  playTableSelected: () => playTableSelected(ctx),
  passTableTurn: () => passTableTurn(ctx),
  undoTableTurn: () => undoTableTurn(ctx),
  replayTableKeyTurn: () => replayTableKeyTurn(ctx),
  replayTableSnapshot: (idx) => replayTableSnapshot(idx, ctx),
  saveBlunderMotto: (idx) => saveBlunderMotto(idx, ctx),
  inspectTableOpenHands: () => inspectTableOpenHands(ctx),
  openToolkitForRef(kind, val) {
    document.getElementById("table-result-modal")?.classList.remove("show");
    if (kind === "guide") {
      openToolkit("guide");
      setActiveGuide(val, ctx);
    } else if (kind === "endgameRef") {
      openToolkit("ref");
      setRefSub("endgame", ctx);
      setEndgameN(Number(val), ctx);
    } else {
      openToolkit("ref");
    }
  },

  toggleSound() {
    appState.uiPrefs.soundOn = !appState.uiPrefs.soundOn;
    saveState(appState);
    playTapSound(appState.uiPrefs.soundOn, 600);
    showToast(appState.uiPrefs.soundOn ? "已开启牌桌音效" : "已静音");
    renderTableView(ctx);
    if (toolkitOpen && ctx.activeTab === "deal") renderDealTab(ctx);
  },
  startWarmupFlow() {
    warmupIdx = 0;
    WARMUP_STEPS[0].action();
    renderWarmupBar();
    showToast("已开启赛前 15 分钟热身流", "ok");
  },
  nextWarmupStep() {
    if (warmupIdx < 0) return;
    if (warmupIdx >= WARMUP_STEPS.length - 1) {
      warmupIdx = -1;
      renderWarmupBar();
      showToast("15 分钟赛前热身已完成，祝牌运顺手！", "ok");
      return;
    }
    warmupIdx++;
    WARMUP_STEPS[warmupIdx].action();
    renderWarmupBar();
  },
  exitWarmupFlow() {
    warmupIdx = -1;
    renderWarmupBar();
  },
  setDealMode(m) {
    appState.uiPrefs.dealMode = m;
    saveState(appState);
    if (m === "classic") initDealClassic(getClassicIdx(), ctx);
    else initDealRandom(getDealState()?.levelRank || 8, ctx);
    renderDealTab(ctx);
  },
  changeLevelRank(val) {
    if (ctx.dealMode === "classic") {
      showToast("经典牌谱已锁定指定级牌", "warn");
      return;
    }
    initDealRandom(Number(val), ctx);
    renderDealTab(ctx);
  },
  newDeal() {
    initDealRandom(getDealState()?.levelRank || 8, ctx);
    renderDealTab(ctx);
  },
  loadClassicPuzzle(idx) {
    initDealClassic(idx, ctx);
    renderDealTab(ctx);
  },
  openCustomHand(hid) {
    appState.uiPrefs.dealMode = "classic";
    saveState(appState);
    openCustomHand(hid, ctx);
    switchTab("deal");
  },
  toggleDealTimer: () => toggleDealTimer(ctx),
  toggleDealSort: () => toggleDealSort(ctx),
  toggleDealCard: (i) => toggleDealCard(i, ctx),
  groupSelectedCards: () => groupSelectedCards(ctx),
  undoDealGroup: () => undoDealGroup(ctx),
  removeDealGroup: (gi) => removeDealGroup(gi, ctx),
  resetDealGroups: () => resetDealGroups(ctx),
  toggleDealAnalysis: () => toggleDealAnalysis(ctx),
  confirmTributeReturn: () => confirmTributeReturn(ctx),
  toggleClassicDone: (pid) => toggleClassicDone(pid, ctx),

  setArenaSub: (sub) => setArenaSub(sub, ctx),
  selectArenaStage: (sid) => selectArenaStage(sid, ctx),
  selectQuizQuestion: (qid) => selectQuizQuestion(qid, ctx),
  openStageQuiz: (sid) => {
    switchTab("arena");
    openStageQuiz(sid, ctx);
  },
  practiceWrongQuiz: (qid) => {
    switchTab("arena");
    practiceWrongQuiz(qid, ctx);
  },
  answerQuiz: (qid, origKey) => answerQuiz(qid, origKey, ctx),
  retryQuiz: (qid) => retryQuiz(qid, ctx),
  nextStageQuiz: () => nextStageQuiz(ctx),
  addQuizMotto: (qid) => addQuizMotto(qid, ctx),
  loadPlayLevel: (i) => loadPlayLevel(i, ctx),
  togglePlayCard: (i) => togglePlayCard(i, ctx),
  showPlayHint: () => showPlayHint(),
  playSelectedEndgame: () => playSelectedEndgame(ctx),
  passPlayEndgame: () => passPlayEndgame(ctx),
  undoPlayEndgame: () => undoPlayEndgame(ctx),
  togglePlayOpenHands: () => togglePlayOpenHands(ctx),
  startMemoryDrill: () => startMemoryDrill(ctx),
  toggleMemoryPause: () => toggleMemoryPause(ctx),
  setMemorySpeed: (ms) => setMemorySpeed(ms, ctx),
  skipMemoryToQuiz: () => skipMemoryToQuiz(ctx),
  answerMemoryQuiz: (qid, val) => answerMemoryQuiz(qid, val, ctx),

  setActiveGuide: (id) => setActiveGuide(id, ctx),
  setGuideSearch: (q) => setGuideSearch(q, ctx),
  toggleGuideRead: (id) => toggleGuideRead(id, ctx),
  jumpToEndgameRef: (n) => {
    switchTab("ref");
    setRefSub("endgame", ctx);
    setEndgameN(n, ctx);
  },
  jumpToRefSub: (sub) => {
    switchTab("ref");
    setRefSub(sub, ctx);
  },

  setRefSub: (sub) => setRefSub(sub, ctx),
  setEndgameN: (n) => setEndgameN(n, ctx),
  toggleSopCheck: (i, checked) => toggleSopCheck(i, checked, ctx),
  resetSopChecks: () => resetSopChecks(ctx),
  addCustomMotto: () => addCustomMotto(ctx),
  startEditMotto: (id) => startEditMotto(id, ctx),
  saveEditMotto: (id) => saveEditMotto(id, ctx),
  cancelEditMotto: () => cancelEditMotto(ctx),
  deleteCustomMotto: (id) => deleteCustomMotto(id, ctx),

  saveReviewEntry: () => saveReviewEntry(ctx),
  deleteReviewEntry: (id) => deleteReviewEntry(id, ctx),
  dismissWrongQuestion: (qid) => dismissWrongQuestion(qid, ctx),
  turnReviewIntoMotto: (id) => turnReviewIntoMotto(id, ctx),
  copyAiReviewPrompt: (id, btn) => copyAiReviewPrompt(id, btn, ctx),
  copyReviewsTableMd: (btn) => copyReviewsTableMd(btn, ctx),
  downloadReviewsMd: () => downloadReviewsMd(ctx),
  saveCustomHand: () => saveCustomHand(ctx),
  deleteCustomHand: (id) => deleteCustomHand(id, ctx),
  setKeypadSuit: (s) => setKeypadSuit(s),
  syncKeypadCount: () => syncKeypadCount(),
  tapKeypadCard: (tok) => tapKeypadCard(tok),
  backspaceKeypad: () => backspaceKeypad(),
  clearKeypad: () => clearKeypad(),
  saveSyncConfig: () => saveSyncConfig(ctx),
  runGistSync: () => runGistSync(ctx),
  exportJsonBackup: (btn) => exportJsonBackup(btn, ctx),
  restoreJsonBackup: () => restoreJsonBackup(ctx),
  startHoldReset: () => startHoldReset(ctx),
  cancelHoldReset: () => cancelHoldReset(),

  applySwUpdate() {
    if (waitingWorker) {
      waitingWorker.postMessage({ type: "SKIP_WAITING" });
    } else {
      window.location.reload();
    }
  }
};

window.App = App;

// 手机/桌面通用滑动连选（Swipe Select）：在手牌区按住横向拖过扑克牌批量选中/取消
let swipeActive = false;
let swipeMoved = false;
let swipeTargetState = true;
let swipeScope = "";
let swipeSeen = new Set();

function applySwipeToCard(cardEl) {
  if (!cardEl || !cardEl.dataset || cardEl.dataset.cardIdx === undefined) return;
  const idx = Number(cardEl.dataset.cardIdx);
  const scope = cardEl.dataset.cardScope || "deal";
  if (scope !== swipeScope || swipeSeen.has(idx)) return;
  swipeSeen.add(idx);
  if (scope === "table") toggleTableCard(idx, ctx, swipeTargetState);
  else if (scope === "deal") toggleDealCard(idx, ctx, swipeTargetState);
  else if (scope === "arena") togglePlayCard(idx, ctx, swipeTargetState);
}

document.addEventListener("pointerdown", (e) => {
  const card = e.target?.closest?.(".tcard[data-card-idx], .pcard[data-card-idx]");
  if (!card) return;
  const scope = card.dataset.cardScope || "deal";
  if (scope === "deal" && ctx.activeTab === "deal" && ctx.dealMode === "tribute") return;
  swipeActive = true;
  swipeMoved = false;
  swipeScope = scope;
  swipeTargetState = !card.classList.contains("selected");
  swipeSeen = new Set([Number(card.dataset.cardIdx)]);
});

document.addEventListener("pointermove", (e) => {
  if (!swipeActive) return;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const card = el?.closest?.(".tcard[data-card-idx], .pcard[data-card-idx]");
  if (!card) return;
  const idx = Number(card.dataset.cardIdx);
  if (!swipeSeen.has(idx)) {
    if (!swipeMoved) {
      swipeMoved = true;
      // 同时应用到起手那张牌
      const firstIdx = Array.from(swipeSeen)[0];
      if (swipeScope === "table") toggleTableCard(firstIdx, ctx, swipeTargetState);
      else if (swipeScope === "deal") toggleDealCard(firstIdx, ctx, swipeTargetState);
      else if (swipeScope === "arena") togglePlayCard(firstIdx, ctx, swipeTargetState);
    }
    applySwipeToCard(card);
  }
});

document.addEventListener("pointerup", () => {
  if (swipeActive && swipeMoved) {
    // 阻断紧随其后的 click，防止把最后一张牌二次翻转
    const blockClick = (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    document.addEventListener("click", blockClick, { capture: true, once: true });
    setTimeout(() => document.removeEventListener("click", blockClick, { capture: true }), 60);
  }
  swipeActive = false;
  swipeMoved = false;
  swipeSeen.clear();
});
document.addEventListener("pointercancel", () => {
  swipeActive = false;
  swipeMoved = false;
  swipeSeen.clear();
});

// 桌面快捷键绑定（牌桌主界面与理牌工作台，输入框聚焦时自动让路）
document.addEventListener("keydown", (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (!toolkitOpen) {
    if (e.key === "Enter") {
      e.preventDefault();
      playTableSelected(ctx);
    } else if (e.key === "Escape") {
      clearTableSelection(ctx);
    } else if (e.key === "h" || e.key === "H") {
      hintTableMove(ctx);
    } else if ((e.key === "z" || e.key === "Z") && !e.metaKey && !e.ctrlKey) {
      undoTableTurn(ctx);
    }
    return;
  }
  if (ctx.activeTab !== "deal") return;
  if (e.key === "Enter") {
    e.preventDefault();
    groupSelectedCards(ctx);
  } else if (e.key === "Escape") {
    clearDealSelection(ctx);
  } else if ((e.key === "z" || e.key === "Z") && !e.metaKey && !e.ctrlKey) {
    undoDealGroup(ctx);
  }
});

// Service Worker 注册与新版本提示（仅 HTTP/HTTPS 下启用）
if (typeof navigator !== "undefined" && "serviceWorker" in navigator && window.location.protocol !== "file:") {
  navigator.serviceWorker.register("./sw.js").then((reg) => {
    if (reg.waiting) {
      waitingWorker = reg.waiting;
      document.getElementById("sw-update-bar")?.classList.add("show");
    }
    reg.addEventListener("updatefound", () => {
      const sw = reg.installing;
      if (!sw) return;
      sw.addEventListener("statechange", () => {
        if (sw.state === "installed" && navigator.serviceWorker.controller) {
          waitingWorker = sw;
          document.getElementById("sw-update-bar")?.classList.add("show");
        }
      });
    });
  }).catch(() => {});

  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });
}

// 初始启动：后台预热理牌并停表，首屏 0 秒直入沉浸式横屏中残局牌桌
initDealRandom(8, ctx);
stopDealTimer();
ctx.updateHeader();
startTableDeal(ctx);
