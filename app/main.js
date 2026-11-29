import { showToast } from "./utils.js";
import { loadState, saveState } from "./store.js";
import {
  stopDealTimer,
  resumeDealTimerIfActive,
  initDealClassic,
  initDealRandom,
  getDealState,
  getClassicIdx,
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
  renderArenaTab
} from "./view-arena.js";
import { setActiveGuide, toggleGuideRead, renderGuideTab } from "./view-guide.js";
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
  exportJsonBackup,
  restoreJsonBackup,
  startHoldReset,
  cancelHoldReset,
  renderReviewTab
} from "./view-review.js";

let appState = loadState();
let waitingWorker = null;

const ctx = {
  get state() { return appState; },
  replaceState(nextState) { appState = nextState; },
  get activeTab() { return appState.uiPrefs.activeTab || "deal"; },
  get dealMode() { return appState.uiPrefs.dealMode || "sort"; },
  updateHeader() {
    const solved = Object.values(appState.quizAnswers).filter(a => a && a.correct).length;
    const cleared = appState.clearedLevels.length;
    const el = document.getElementById("hdr-progress-txt");
    if (el) el.textContent = `${solved}/60 题 · ${cleared}/10 关`;
  }
};

function switchTab(tab) {
  if (ctx.activeTab === "deal" && tab !== "deal") {
    stopDealTimer();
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

  ctx.updateHeader();
  window.scrollTo({ top: 0, behavior: "instant" });
}

const App = {
  switchTab,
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

  setActiveGuide: (id) => setActiveGuide(id, ctx),
  toggleGuideRead: (id) => toggleGuideRead(id, ctx),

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

// 桌面快捷键绑定（理牌页专属，输入框聚焦时自动让路）
document.addEventListener("keydown", (e) => {
  if (ctx.activeTab !== "deal") return;
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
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

// 初始启动
initDealRandom(8, ctx);
switchTab(ctx.activeTab);
