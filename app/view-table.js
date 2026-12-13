import { BASE_TO_RANK, buildDeck108, parseCard, sortCards } from "../engine/cards.js";
import { parseCombo, canBeat } from "../engine/combos.js";
import { generateMoves, chooseAiMove, stepNextTurn } from "../engine/endgame-ai.js";
import { buildVerticalColumns } from "../engine/midgame-gen.js";
import { generateScenarioDeal } from "../engine/scenario-dealer.js";
import { isLegalTributeReturn, diagnoseTributeReturn } from "../engine/tribute.js";
import { buildOpeningStrategy, buildLiveReportTip, formatCoachHintReason, reviewPlayedGame } from "../engine/coach-reviewer.js";
import { escapeHtml, localDateStr, showToast, playTableSound } from "./utils.js";
import { saveState } from "./store.js";
import { BUNDLE_DATA } from "./bundle-data.js";

let tableState = null;
let tableClassicIdx = 0;
let tableEpoch = 0;
let tableHintCycleIdx = 0;

function tableRemoveTokens(hand, tokens) {
  const rem = [...hand];
  for (const t of tokens) {
    const idx = rem.indexOf(t);
    if (idx >= 0) rem.splice(idx, 1);
  }
  return rem;
}

function tableBombBanner(label) {
  const el = document.getElementById("t-bomb-banner");
  const shell = document.getElementById("table-shell");
  if (!el || !shell) return;
  el.textContent = `💥 ${label}！`;
  el.classList.add("show");
  shell.classList.remove("shake");
  void shell.offsetWidth;
  shell.classList.add("shake");
  setTimeout(() => el.classList.remove("show"), 780);
}

function cloneTableSnap() {
  return {
    hands: tableState.hands.map(h => [...h]),
    turn: tableState.turn,
    lastPlay: tableState.lastPlay
      ? { seat: tableState.lastPlay.seat, tokens: [...tableState.lastPlay.tokens], combo: { ...tableState.lastPlay.combo } }
      : null,
    seatPlays: JSON.parse(JSON.stringify(tableState.seatPlays)),
    seatHistory: JSON.parse(JSON.stringify(tableState.seatHistory)),
    playedHistory: [...tableState.playedHistory],
    bombsSeen: tableState.bombsSeen,
    finishedOrder: [...tableState.finishedOrder],
    meFinished: tableState.meFinished,
    playerRound: tableState.playerRound,
    decisionCount: tableState.decisionLog.length
  };
}

function recordTableSnapshot() {
  if (!tableState || tableState.turn !== 0 || tableState.finished || tableState.tributePending) return;
  tableState.snapshots.push(cloneTableSnap());
  if (tableState.snapshots.length > 48) tableState.snapshots.shift();
}

export function getTableState() {
  return tableState;
}

export function cancelTableAiTimers() {
  tableEpoch++;
}

export function startTableDeal(ctx, classicIdxOpt = null) {
  tableEpoch++;
  tableHintCycleIdx = 0;
  document.getElementById("table-result-modal")?.classList.remove("show");

  const mode = ctx.state.uiPrefs.tableMode || "random";
  const levels = BUNDLE_DATA.endgame20 || BUNDLE_DATA.endgame10 || [];

  if (mode === "classic" && levels.length > 0) {
    tableClassicIdx = typeof classicIdxOpt === "number"
      ? (classicIdxOpt + levels.length) % levels.length
      : (tableClassicIdx % levels.length);
    const lv = levels[tableClassicIdx];
    const initLast = lv.lastPlay
      ? { seat: lv.lastPlay.seat, tokens: [...lv.lastPlay.cards], combo: parseCombo(lv.lastPlay.cards, lv.levelRank) }
      : null;
    const seatPlays = { 0: null, 1: null, 2: null, 3: null };
    if (initLast) seatPlays[initLast.seat] = { tokens: initLast.tokens, combo: initLast.combo, pass: false };

    const deck = buildDeck108();
    const played = [...deck];
    for (const t of lv.hands.flat()) {
      const idx = played.indexOf(t);
      if (idx >= 0) played.splice(idx, 1);
    }

    tableState = {
      mode: "classic",
      levelId: lv.id,
      winType: lv.winType || "team_first",
      title: lv.title,
      goalText: lv.goalText || "",
      levelRank: lv.levelRank,
      hands: lv.hands.map(h => sortCards(h, lv.levelRank, "rank")),
      turn: lv.turn || 0,
      lastPlay: initLast,
      seatPlays,
      seatHistory: { 0: [], 1: [], 2: [], 3: [] },
      inspectSeat: null,
      playedHistory: played,
      bombsSeen: initLast && initLast.combo?.tier > 0 ? 1 : 0,
      finishedOrder: [],
      meFinished: false,
      tributePending: false,
      tributeReceived: null,
      tributeInfer: "",
      tributeFeedback: null,
      selected: new Set(),
      snapshots: [],
      decisionLog: [],
      playerRound: 1,
      openHands: false,
      finished: false,
      won: false,
      strategy: null,
      strategyDismissed: false,
      showOptimalGroups: false,
      reportTip: null,
      whisper: "",
      whisperTone: "",
      classicHint: lv.hint || "",
      classicSolution: lv.solution || "",
      reviewFindings: []
    };
  } else {
    const deal = generateScenarioDeal(mode);
    const strategy = deal.tributePending ? null : buildOpeningStrategy(deal.hands[0], deal.levelRank);
    tableState = {
      mode: deal.scenarioKey,
      levelId: null,
      winType: deal.winType,
      title: deal.title,
      goalText: "",
      levelRank: deal.levelRank,
      hands: deal.hands,
      turn: 0,
      lastPlay: null,
      seatPlays: { 0: null, 1: null, 2: null, 3: null },
      seatHistory: { 0: [], 1: [], 2: [], 3: [] },
      inspectSeat: null,
      playedHistory: [],
      bombsSeen: 0,
      finishedOrder: [],
      meFinished: false,
      tributePending: deal.tributePending,
      tributeReceived: deal.tributeReceived,
      tributeInfer: deal.tributeInfer,
      tributeFeedback: null,
      selected: new Set(),
      snapshots: [],
      decisionLog: [],
      playerRound: 1,
      openHands: false,
      finished: false,
      won: false,
      strategy,
      strategyDismissed: false,
      showOptimalGroups: false,
      reportTip: null,
      whisper: "",
      whisperTone: "",
      classicHint: "",
      classicSolution: "",
      reviewFindings: []
    };
  }

  recordTableSnapshot();
  renderTableView(ctx);
}

export function setTableMode(mode, ctx) {
  const valid = ["random", "tribute", "wild", "assist", "ace", "classic"];
  ctx.state.uiPrefs.tableMode = valid.includes(mode) ? mode : "random";
  saveState(ctx.state);
  startTableDeal(ctx);
}

export function selectTableClassicLevel(idx, ctx) {
  ctx.state.uiPrefs.tableMode = "classic";
  saveState(ctx.state);
  startTableDeal(ctx, Number(idx));
}

export function nextTableDeal(ctx) {
  if ((ctx.state.uiPrefs.tableMode || "random") === "classic") {
    startTableDeal(ctx, tableClassicIdx + 1);
  } else {
    startTableDeal(ctx);
  }
}

export function toggleTableCounter(ctx) {
  ctx.state.uiPrefs.counterOpen = !ctx.state.uiPrefs.counterOpen;
  if (!ctx.state.uiPrefs.counterOpen) ctx.state.uiPrefs.counterExpanded = false;
  saveState(ctx.state);
  renderTableView(ctx);
}

export function toggleTableCounterExpand(ctx) {
  if (ctx.state.uiPrefs.counterOpen === false) ctx.state.uiPrefs.counterOpen = true;
  ctx.state.uiPrefs.counterExpanded = !ctx.state.uiPrefs.counterExpanded;
  saveState(ctx.state);
  renderTableView(ctx);
}

export function toggleTableCoach(ctx) {
  ctx.state.uiPrefs.coachOn = !(ctx.state.uiPrefs.coachOn !== false);
  saveState(ctx.state);
  if (tableState && ctx.state.uiPrefs.coachOn) {
    tableState.strategyDismissed = false;
  }
  renderTableView(ctx);
}

export function toggleTableSpeed(ctx) {
  ctx.state.uiPrefs.fastSpeed = !ctx.state.uiPrefs.fastSpeed;
  saveState(ctx.state);
  renderTableView(ctx);
}

export function toggleTableFireMode(ctx) {
  ctx.state.uiPrefs.fireMode = !(ctx.state.uiPrefs.fireMode !== false);
  saveState(ctx.state);
  renderTableView(ctx);
}

export function toggleTableOpenHands(ctx) {
  if (!tableState) return;
  tableState.openHands = !tableState.openHands;
  renderTableView(ctx);
}

export function toggleInspectSeat(seat, ctx) {
  if (!tableState) return;
  tableState.inspectSeat = tableState.inspectSeat === seat ? null : seat;
  renderTableView(ctx);
}

export function dismissTableStrategy(ctx) {
  if (!tableState) return;
  tableState.strategyDismissed = true;
  tableState.showOptimalGroups = false;
  renderTableView(ctx);
}

export function toggleTableSolverGroups(ctx) {
  if (!tableState) return;
  tableState.showOptimalGroups = !tableState.showOptimalGroups;
  renderTableView(ctx);
}

export function clearTableSelection(ctx) {
  if (!tableState) return;
  tableState.selected.clear();
  renderTableView(ctx);
}

export function toggleTableCard(idx, ctx, forceState = null) {
  if (!tableState || tableState.turn !== 0 || tableState.finished) return;
  const tok = tableState.hands[0][idx];
  if (!tok) return;

  if (tableState.tributePending) {
    if (!isLegalTributeReturn(tok, tableState.levelRank)) {
      showToast("还贡牌点数不可大于 10 且不可还级牌/逢人配", "warn");
      return;
    }
    const already = tableState.selected.has(idx);
    tableState.selected.clear();
    if (!already || forceState === true) tableState.selected.add(idx);
    playTableSound(ctx.state.uiPrefs.soundOn, "select");
    renderTableView(ctx);
    return;
  }

  const has = tableState.selected.has(idx);
  const nextSel = forceState === null ? !has : Boolean(forceState);
  if (nextSel === has) return;
  if (nextSel) tableState.selected.add(idx);
  else tableState.selected.delete(idx);
  playTableSound(ctx.state.uiPrefs.soundOn, "select");
  renderTableView(ctx);
}

export function toggleTableColumn(idxCsv, ctx) {
  if (!tableState || tableState.turn !== 0 || tableState.finished || tableState.tributePending) return;
  const idxs = String(idxCsv).split(",").map(Number).filter(n => !Number.isNaN(n));
  const allSel = idxs.every(i => tableState.selected.has(i));
  idxs.forEach(i => {
    if (allSel) tableState.selected.delete(i);
    else tableState.selected.add(i);
  });
  playTableSound(ctx.state.uiPrefs.soundOn, "select");
  renderTableView(ctx);
}

export function confirmTableTribute(ctx) {
  if (!tableState || !tableState.tributePending) return;
  if (tableState.selected.size !== 1) {
    showToast("请先点选 1 张 ≤10 的牌还贡", "warn");
    return;
  }
  const idx = Array.from(tableState.selected)[0];
  const tok = tableState.hands[0][idx];
  const fb = diagnoseTributeReturn(tok, tableState.hands[0], tableState.levelRank);
  if (!fb.legal) {
    showToast(fb.verdict, "warn");
    return;
  }

  // 把还贡牌真正还给下家（seat 1），双方回到严格 27 张（总数保持 108）
  tableState.hands[0].splice(idx, 1);
  tableState.hands[0] = sortCards(tableState.hands[0], tableState.levelRank, "rank");
  tableState.hands[1] = sortCards([...tableState.hands[1], tok], tableState.levelRank, "rank");
  tableState.selected.clear();
  tableState.tributePending = false;
  tableState.tributeFeedback = { tok, ...fb };
  tableState.strategy = buildOpeningStrategy(tableState.hands[0], tableState.levelRank);
  tableState.whisper = fb.ok
    ? `还贡 ${tok} 稳健！现在拿这副 27 张正式开打。`
    : `还贡 ${tok}：${fb.issues[0]}`;
  tableState.whisperTone = fb.ok ? "" : "warn";

  tableState.snapshots = [];
  recordTableSnapshot();
  playTableSound(ctx.state.uiPrefs.soundOn, "play");
  renderTableView(ctx);
}

export function hintTableMove(ctx) {
  if (!tableState || tableState.turn !== 0 || tableState.finished || tableState.tributePending) return;
  const prev = tableState.lastPlay && tableState.lastPlay.seat !== 0 ? tableState.lastPlay.combo : null;
  const allMoves = generateMoves(tableState.hands[0], prev, tableState.levelRank);
  let picked = null;

  if (tableHintCycleIdx === 0) {
    picked = chooseAiMove(0, {
      levelRank: tableState.levelRank,
      hands: tableState.hands,
      lastPlay: prev ? tableState.lastPlay : null,
      winType: tableState.winType,
      meFinished: tableState.meFinished
    });
    tableState.whisper = tableState.classicHint && tableState.snapshots.length <= 1
      ? tableState.classicHint
      : formatCoachHintReason({
          move: picked,
          hand: tableState.hands[0],
          hands: tableState.hands,
          lastPlay: prev ? tableState.lastPlay : null,
          levelRank: tableState.levelRank
        });
    tableState.whisperTone = "";
  } else if (allMoves.length > 0) {
    picked = allMoves[(tableHintCycleIdx - 1) % allMoves.length];
    tableState.whisper = `备选走法：${picked.tokens.join(" ")}（${picked.combo.label}）`;
    tableState.whisperTone = "";
  }
  tableHintCycleIdx++;

  tableState.selected.clear();
  if (picked) {
    const usedIdx = new Set();
    for (const tok of picked.tokens) {
      const idx = tableState.hands[0].findIndex((t, i) => t === tok && !usedIdx.has(i));
      if (idx >= 0) {
        usedIdx.add(idx);
        tableState.selected.add(idx);
      }
    }
    playTableSound(ctx.state.uiPrefs.soundOn, "select");
  }
  renderTableView(ctx);
}

function finishTableGame(won, title, desc, ctx) {
  tableState.finished = true;
  tableState.won = won;
  if (won) {
    playTableSound(ctx.state.uiPrefs.soundOn, "win");
    if (tableState.mode === "classic" && tableState.levelId && !ctx.state.clearedLevels.includes(tableState.levelId)) {
      ctx.state.clearedLevels.push(tableState.levelId);
      saveState(ctx.state);
      ctx.updateHeader();
    }
  }
  tableState.reviewFindings = reviewPlayedGame(tableState.decisionLog, tableState.levelRank, won);
  renderTableView(ctx);

  const badge = document.getElementById("t-res-badge");
  const titleEl = document.getElementById("t-res-title");
  const descEl = document.getElementById("t-res-desc");
  const blunderEl = document.getElementById("t-blunder-zone");
  const nextBtn = document.getElementById("t-res-next");
  const replayBtn = document.getElementById("t-res-replay");
  const modal = document.getElementById("table-result-modal");

  if (badge) {
    badge.textContent = won ? "本局胜利" : "本局惜败";
    badge.className = `t-res-badge ${won ? "win" : "lose"}`;
  }
  if (titleEl) titleEl.textContent = title;
  if (descEl) {
    descEl.textContent = tableState.classicSolution ? `${desc} ${tableState.classicSolution}` : desc;
  }

  if (blunderEl) {
    const list = tableState.reviewFindings || [];
    if (tableState.decisionLog.length === 0) {
      blunderEl.innerHTML = "";
    } else if (list.length === 0) {
      blunderEl.innerHTML = `<div class="t-blunder-ok">本局共出牌 ${tableState.decisionLog.length} 轮，未触发 6 类高频硬伤，牌路整体稳健。</div>`;
    } else {
      blunderEl.innerHTML = `<div class="t-blunder-list">${list.map((f, idx) => `
        <div class="t-blunder-card">
          <h4>${escapeHtml(f.title)}</h4>
          <p>${escapeHtml(f.detail)}</p>
          <div class="t-blunder-acts">
            <button type="button" class="t-mini-btn primary" onclick="App.replayTableSnapshot(${f.snapIdx})">回第 ${f.round} 轮重打</button>
            <button type="button" class="t-mini-btn" onclick="App.openToolkitForRef('${escapeHtml(f.ref.kind)}', '${escapeHtml(String(f.ref.kind === "guide" ? f.ref.id : f.ref.n))}')">${escapeHtml(f.ref.label)}</button>
            <button type="button" class="t-mini-btn" onclick="App.saveBlunderMotto(${idx})">存避坑口诀</button>
          </div>
        </div>
      `).join("")}</div>`;
    }
  }

  if (nextBtn) nextBtn.textContent = tableState.mode === "classic" ? "下一关" : "再来一局";
  if (replayBtn) replayBtn.style.display = tableState.snapshots.length >= 1 ? "inline-flex" : "none";
  if (modal) modal.classList.add("show");
}

function scheduleAutoPassIfNeeded(myEpoch, ctx) {
  if (!tableState || tableState.finished || tableState.turn !== 0 || tableState.tributePending) return;
  const prevCombo = tableState.lastPlay && tableState.lastPlay.seat !== 0 ? tableState.lastPlay.combo : null;
  if (!prevCombo) return;
  const legal = generateMoves(tableState.hands[0], prevCombo, tableState.levelRank);
  if (legal.length > 0) return;

  tableState.whisper = "手牌要不起，自动过牌...";
  tableState.whisperTone = "";
  renderTableView(ctx);

  setTimeout(() => {
    if (myEpoch !== tableEpoch || !tableState || tableState.finished || tableState.turn !== 0) return;
    passTableTurn(ctx, true);
  }, 450);
}

function advanceTableTurn(actorSeat, nextLastPlay, ctx) {
  const nxt = stepNextTurn(tableState.hands, actorSeat, nextLastPlay);
  tableState.turn = nxt.turn;
  if (!nxt.lastPlay) {
    tableState.lastPlay = null;
    tableState.seatPlays = { 0: null, 1: null, 2: null, 3: null };
    if (nxt.jiefeng !== undefined) {
      showToast(`${nxt.jiefeng === 2 ? "对家" : "我方"}获得接风权！`, "ok");
    }
  } else {
    tableState.lastPlay = nxt.lastPlay;
  }

  if (tableState.turn === 0) {
    tableHintCycleIdx = 0;
    const prevCombo = tableState.lastPlay && tableState.lastPlay.seat !== 0 ? tableState.lastPlay.combo : null;
    const canAct = !prevCombo || generateMoves(tableState.hands[0], prevCombo, tableState.levelRank).length > 0;
    if (canAct) {
      recordTableSnapshot();
      const egTable = BUNDLE_DATA.reference?.endgameTable || [];
      tableState.reportTip = ctx.state.uiPrefs.coachOn !== false
        ? buildLiveReportTip(tableState.hands, 0, egTable)
        : null;
      renderTableView(ctx);
    } else {
      scheduleAutoPassIfNeeded(tableEpoch, ctx);
    }
    return;
  }

  tableState.reportTip = null;
  renderTableView(ctx);
  const myEpoch = tableEpoch;
  const delay = ctx.state.uiPrefs.fastSpeed ? 250 : 600;
  setTimeout(() => runSingleTableAiStep(myEpoch, ctx), delay);
}

function runSingleTableAiStep(myEpoch, ctx) {
  if (myEpoch !== tableEpoch || !tableState || tableState.finished || tableState.turn <= 0) return;
  const seat = tableState.turn;
  const mv = chooseAiMove(seat, {
    levelRank: tableState.levelRank,
    hands: tableState.hands,
    lastPlay: tableState.lastPlay,
    winType: tableState.winType,
    meFinished: tableState.meFinished
  });

  if (mv) {
    tableState.hands[seat] = tableRemoveTokens(tableState.hands[seat], mv.tokens);
    tableState.playedHistory.push(...mv.tokens);
    tableState.seatHistory[seat].push(`${mv.combo.label}(${mv.tokens.join("")})`);
    if (mv.combo.tier > 0) {
      tableState.bombsSeen++;
      playTableSound(ctx.state.uiPrefs.soundOn, "bomb");
      tableBombBanner(mv.combo.label);
    } else {
      playTableSound(ctx.state.uiPrefs.soundOn, "play");
    }
    tableState.lastPlay = { seat, tokens: mv.tokens, combo: mv.combo };
    tableState.seatPlays[seat] = { tokens: mv.tokens, combo: mv.combo, pass: false };

    if (tableState.hands[seat].length === 0) {
      tableState.finishedOrder.push(seat);
      if (seat === 2) {
        if (tableState.winType === "me_first") {
          finishTableGame(false, "对家抢先出完", "本关目标要求由我方亲自拿头游，可点下方回退关键轮重打。", ctx);
        } else if (tableState.meFinished) {
          finishTableGame(true, "完美接风 · 双上过关！", "你先跑光且对家顺利接风清牌，漂亮拿下双上！", ctx);
        } else {
          finishTableGame(true, "对家率先拿头游！", "队友顺利冲线，我方拿下本局。", ctx);
        }
        return;
      } else {
        const who = seat === 1 ? "下家" : "上家";
        finishTableGame(false, `${who}抢先拿头游`, "下方已为你定位本局关键决策轮，可一键回到那一轮换种打法。", ctx);
        return;
      }
    }
  } else {
    playTableSound(ctx.state.uiPrefs.soundOn, "pass");
    tableState.seatPlays[seat] = { pass: true };
  }

  advanceTableTurn(seat, tableState.lastPlay, ctx);
}

export function playTableSelected(ctx) {
  if (!tableState || tableState.turn !== 0 || tableState.finished) return;
  if (tableState.tributePending) {
    confirmTableTribute(ctx);
    return;
  }
  const idxs = Array.from(tableState.selected).sort((a, b) => a - b);
  const tokens = idxs.map(i => tableState.hands[0][i]).filter(Boolean);
  const combo = parseCombo(tokens, tableState.levelRank);
  const prev = tableState.lastPlay && tableState.lastPlay.seat !== 0 ? tableState.lastPlay.combo : null;
  if (!combo || !canBeat(combo, prev)) {
    showToast("所选牌型不合法或压不过当前桌面", "warn");
    return;
  }

  // 记录本手决策用于局末 6 类失误诊断与定点重打
  const snapIdx = Math.max(0, tableState.snapshots.length - 1);
  tableState.decisionLog.push({
    round: tableState.playerRound,
    snapIdx,
    handBefore: [...tableState.hands[0]],
    handsBefore: tableState.hands.map(h => [...h]),
    lastPlayBefore: prev ? { seat: tableState.lastPlay.seat, tokens: [...tableState.lastPlay.tokens], combo: { ...tableState.lastPlay.combo } } : null,
    chosenTokens: [...tokens],
    chosenCombo: { ...combo },
    passed: false
  });
  tableState.playerRound++;

  tableState.hands[0] = tableState.hands[0].filter((_, i) => !tableState.selected.has(i));
  tableState.selected.clear();
  tableState.whisper = "";
  tableState.whisperTone = "";
  tableState.reportTip = null;
  tableState.showOptimalGroups = false;
  tableState.playedHistory.push(...tokens);
  tableState.seatHistory[0].push(`${combo.label}(${tokens.join("")})`);
  if (combo.tier > 0) {
    tableState.bombsSeen++;
    playTableSound(ctx.state.uiPrefs.soundOn, "bomb");
    tableBombBanner(combo.label);
  } else {
    playTableSound(ctx.state.uiPrefs.soundOn, "play");
  }
  tableState.lastPlay = { seat: 0, tokens, combo };
  tableState.seatPlays[0] = { tokens, combo, pass: false };

  if (tableState.hands[0].length === 0) {
    tableState.finishedOrder.push(0);
    if (tableState.winType !== "team_double") {
      finishTableGame(true, "漂亮！我方率先拿头游！", "手牌干净清光，来看看本局整体决策复盘吧。", ctx);
      return;
    }
    tableState.meFinished = true;
    showToast("你已跑光，观察对家能否接风双上！", "ok");
  }

  advanceTableTurn(0, tableState.lastPlay, ctx);
}

export function passTableTurn(ctx, isAuto = false) {
  if (!tableState || tableState.turn !== 0 || tableState.finished || tableState.tributePending) return;
  if (!tableState.lastPlay || tableState.lastPlay.seat === 0) {
    showToast("当前为你自由领出，请出牌", "warn");
    return;
  }

  if (!isAuto) {
    const snapIdx = Math.max(0, tableState.snapshots.length - 1);
    tableState.decisionLog.push({
      round: tableState.playerRound,
      snapIdx,
      handBefore: [...tableState.hands[0]],
      handsBefore: tableState.hands.map(h => [...h]),
      lastPlayBefore: { seat: tableState.lastPlay.seat, tokens: [...tableState.lastPlay.tokens], combo: { ...tableState.lastPlay.combo } },
      chosenTokens: [],
      chosenCombo: null,
      passed: true
    });
    tableState.playerRound++;
  }

  tableState.selected.clear();
  tableState.whisper = "";
  tableState.whisperTone = "";
  tableState.reportTip = null;
  playTableSound(ctx.state.uiPrefs.soundOn, "pass");
  tableState.seatPlays[0] = { pass: true };
  advanceTableTurn(0, tableState.lastPlay, ctx);
}

function restoreFromSnapshotIndex(targetIdx, noticeText, ctx) {
  if (!tableState || !tableState.snapshots.length) return;
  const clamped = Math.max(0, Math.min(targetIdx, tableState.snapshots.length - 1));
  tableEpoch++;
  document.getElementById("table-result-modal")?.classList.remove("show");
  const snap = tableState.snapshots[clamped];
  tableState.snapshots = tableState.snapshots.slice(0, clamped + 1);
  tableState.decisionLog = tableState.decisionLog.slice(0, snap.decisionCount || 0);
  Object.assign(tableState, {
    hands: snap.hands.map(h => [...h]),
    turn: 0,
    lastPlay: snap.lastPlay ? { seat: snap.lastPlay.seat, tokens: [...snap.lastPlay.tokens], combo: { ...snap.lastPlay.combo } } : null,
    seatPlays: JSON.parse(JSON.stringify(snap.seatPlays)),
    seatHistory: JSON.parse(JSON.stringify(snap.seatHistory)),
    playedHistory: [...snap.playedHistory],
    bombsSeen: snap.bombsSeen,
    finishedOrder: [...snap.finishedOrder],
    meFinished: Boolean(snap.meFinished),
    playerRound: snap.playerRound || 1,
    selected: new Set(),
    finished: false,
    whisper: noticeText || "",
    whisperTone: ""
  });
  const egTable = BUNDLE_DATA.reference?.endgameTable || [];
  tableState.reportTip = ctx.state.uiPrefs.coachOn !== false
    ? buildLiveReportTip(tableState.hands, 0, egTable)
    : null;
  renderTableView(ctx);
}

export function undoTableTurn(ctx) {
  if (!tableState || tableState.snapshots.length <= 1) {
    showToast("已经退回到开局第一手");
    return;
  }
  restoreFromSnapshotIndex(tableState.snapshots.length - 2, "已退回上一手可操作回合", ctx);
}

export function replayTableKeyTurn(ctx) {
  if (!tableState || tableState.snapshots.length === 0) return;
  const firstBlunder = tableState.reviewFindings?.[0];
  const targetIdx = firstBlunder ? firstBlunder.snapIdx : Math.max(0, tableState.snapshots.length - 2);
  const label = firstBlunder ? `已回到第 ${firstBlunder.round} 轮关键手，试着换种出法再打一遍！` : "已回到关键一手，试着换种出法再打一遍！";
  restoreFromSnapshotIndex(targetIdx, label, ctx);
}

export function replayTableSnapshot(snapIdx, ctx) {
  restoreFromSnapshotIndex(Number(snapIdx), "已定位到该轮实战瞬间，试试另一种处理方式！", ctx);
}

export function saveBlunderMotto(idx, ctx) {
  const f = tableState?.reviewFindings?.[idx];
  if (!f || !f.motto) return;
  if (!ctx.state.customMottos.some(m => m.text === f.motto)) {
    ctx.state.customMottos.unshift({
      id: `cm_${Date.now()}`,
      text: f.motto,
      createdAt: localDateStr()
    });
    saveState(ctx.state);
  }
  showToast("已收入「速查」个人避坑口诀", "ok");
}

export function inspectTableOpenHands(ctx) {
  document.getElementById("table-result-modal")?.classList.remove("show");
  if (!tableState) return;
  tableState.openHands = true;
  renderTableView(ctx);
}

function renderMiniTableCard(tok, levelRank) {
  const c = parseCard(tok, levelRank);
  const isRed = c.suit === "♥" || c.suit === "♦" || c.token === "大王";
  const cls = [
    "t-mini-card",
    isRed ? "red" : "",
    c.isWild ? "wild" : (c.power === 15 ? "level-nonwild" : "")
  ].join(" ");
  if (c.base >= 16) {
    return `<div class="${cls}"><div class="tm-top">${escapeHtml(c.token)}</div><div class="tm-mid">${c.base === 17 ? "★" : "☆"}</div></div>`;
  }
  return `<div class="${cls}"><div class="tm-top">${escapeHtml(c.rankStr)}${escapeHtml(c.suit)}</div><div class="tm-mid">${escapeHtml(c.suit)}</div></div>`;
}

function renderTableCluster(seatIdx) {
  const el = document.getElementById(`t-cluster-${seatIdx}`);
  if (!el) return;
  const p = tableState.seatPlays[seatIdx];
  if (!p) {
    el.innerHTML = "";
    return;
  }
  if (p.pass) {
    el.innerHTML = `<span class="t-pass-tag">不出</span>`;
    return;
  }
  const cardsHtml = p.tokens.map(t => renderMiniTableCard(t, tableState.levelRank)).join("");
  const isFire = p.combo && p.combo.tier > 0;
  el.innerHTML = `
    <div class="t-cards-fan">${cardsHtml}</div>
    ${p.combo ? `<span class="t-combo-pill ${isFire ? "fire" : ""}">${escapeHtml(p.combo.label)}</span>` : ""}
  `;
}

export function computeTableCounter(ts = tableState) {
  if (!ts) return null;
  const allSeen = [...ts.hands[0], ...ts.playedHistory].map(t => parseCard(t, ts.levelRank));
  const big = Math.max(0, 2 - allSeen.filter(o => o.base === 17).length);
  const small = Math.max(0, 2 - allSeen.filter(o => o.base === 16).length);
  const wild = Math.max(0, 2 - allSeen.filter(o => o.isWild).length);
  const nonWildLv = Math.max(0, 6 - allSeen.filter(o => o.base === ts.levelRank && !o.isWild).length);

  const countPlayedByBase = {};
  const countSeenByBase = {};
  ts.playedHistory.map(t => parseCard(t, ts.levelRank)).forEach(o => {
    countPlayedByBase[o.base] = (countPlayedByBase[o.base] || 0) + 1;
  });
  allSeen.forEach(o => {
    countSeenByBase[o.base] = (countSeenByBase[o.base] || 0) + 1;
  });

  // 开局缺门：只展示自己手里没有且外面还没出满 5 张的点数（防藏炸提醒）
  const initMissing = ts.strategy?.missingRanks || [];
  const activeMissing = initMissing.filter(rk => {
    const base = parseCard("♠" + rk, ts.levelRank).base;
    return (countPlayedByBase[base] || 0) < 5;
  });

  const order = [
    { label: "大", base: 17, total: 2 },
    { label: "小", base: 16, total: 2 },
    { label: "A", base: 14, total: 8 },
    { label: "K", base: 13, total: 8 },
    { label: "Q", base: 12, total: 8 },
    { label: "J", base: 11, total: 8 },
    { label: "10", base: 10, total: 8 },
    { label: "9", base: 9, total: 8 },
    { label: "8", base: 8, total: 8 },
    { label: "7", base: 7, total: 8 },
    { label: "6", base: 6, total: 8 },
    { label: "5", base: 5, total: 8 },
    { label: "4", base: 4, total: 8 },
    { label: "3", base: 3, total: 8 },
    { label: "2", base: 2, total: 8 }
  ];
  const perRank = order.map(it => ({
    label: it.label,
    count: Math.max(0, it.total - (countSeenByBase[it.base] || 0)),
    isLevel: it.base === ts.levelRank
  }));

  return { big, small, wild, nonWildLv, bombs: ts.bombsSeen, missing: activeMissing, perRank };
}

export function renderTableView(ctx) {
  if (!tableState) return;
  const prefs = ctx.state.uiPrefs;
  const lvName = BASE_TO_RANK[tableState.levelRank] || String(tableState.levelRank);

  const lvPill = document.getElementById("t-level-pill");
  if (lvPill) {
    lvPill.textContent = tableState.winType === "team_double"
      ? `打 ${lvName} · 双上过关`
      : `打 ${lvName} · ♥${lvName}配`;
  }

  const scenSel = document.getElementById("t-scenario-select");
  if (scenSel) scenSel.value = tableState.mode;

  const classicSel = document.getElementById("t-classic-select");
  if (classicSel) {
    if (tableState.mode === "classic") {
      const levels = BUNDLE_DATA.endgame20 || BUNDLE_DATA.endgame10 || [];
      classicSel.style.display = "inline-block";
      classicSel.innerHTML = levels.map((lv, i) => {
        const done = ctx.state.clearedLevels.includes(lv.id) ? "✓ " : "";
        return `<option value="${i}" ${i === tableClassicIdx ? "selected" : ""}>${done}${escapeHtml(lv.title)}</option>`;
      }).join("");
    } else {
      classicSel.style.display = "none";
    }
  }

  const coachBtn = document.getElementById("t-coach-btn");
  if (coachBtn) {
    const on = prefs.coachOn !== false;
    coachBtn.textContent = on ? "教练开" : "静默";
    coachBtn.classList.toggle("active", on);
  }
  const spdBtn = document.getElementById("t-speed-btn");
  if (spdBtn) spdBtn.textContent = prefs.fastSpeed ? "0.25s" : "0.6s";
  const sndBtn = document.getElementById("t-sound-btn");
  if (sndBtn) sndBtn.textContent = prefs.soundOn ? "音效开" : "静音";
  document.getElementById("t-open-btn")?.classList.toggle("active", tableState.openHands);
  const colBtn = document.getElementById("t-col-mode-btn");
  if (colBtn) colBtn.textContent = prefs.fireMode !== false ? "按火力列" : "纯按点数";
  const undoBtn = document.getElementById("t-undo-btn");
  if (undoBtn) undoBtn.disabled = tableState.snapshots.length <= 1 || tableState.tributePending;

  // 两层可开关记牌器
  const cnt = computeTableCounter();
  const cItems = document.getElementById("t-counter-items");
  const cExp = document.getElementById("t-counter-expand");
  const cToggle = document.getElementById("t-counter-toggle");
  const cDrawer = document.getElementById("t-counter-drawer");
  if (cItems && cToggle && cExp && cDrawer) {
    const open = prefs.counterOpen !== false;
    const expanded = Boolean(prefs.counterExpanded);
    if (open) {
      cItems.style.display = "inline-flex";
      const missBadge = cnt.missing.length
        ? `<span class="tc-miss" title="开局手里缺门点位，防外面藏炸">缺${escapeHtml(cnt.missing.slice(0, 3).join(""))}</span>`
        : "";
      cItems.innerHTML = `
        <span class="tc-item ${cnt.big ? "hot" : "zero"}">大王<strong>${cnt.big}</strong></span>
        <span class="tc-item ${cnt.small ? "" : "zero"}">小王<strong>${cnt.small}</strong></span>
        <span class="tc-item ${cnt.wild ? "hot" : "zero"}">♥配<strong>${cnt.wild}</strong></span>
        <span class="tc-item ${cnt.nonWildLv ? "" : "zero"}">级牌<strong>${cnt.nonWildLv}</strong></span>
        <span class="tc-item">炸<strong>${cnt.bombs}</strong></span>
        ${missBadge}
      `;
      cExp.style.display = "inline-block";
      cExp.textContent = expanded ? "收起 ▴" : "2~A ▾";
      cToggle.textContent = "隐藏";
      if (expanded) {
        cDrawer.classList.add("show");
        cDrawer.innerHTML = cnt.perRank.map(cell => `
          <div class="tc-cell ${cell.isLevel ? "is-lv" : ""} ${cell.count === 0 ? "is-zero" : ""}">
            <span class="rk">${escapeHtml(cell.label)}</span>
            <span class="ct">${cell.count}</span>
          </div>
        `).join("");
      } else {
        cDrawer.classList.remove("show");
      }
    } else {
      cItems.style.display = "none";
      cExp.style.display = "none";
      cDrawer.classList.remove("show");
      cToggle.textContent = "👁 记牌器";
    }
  }

  // 开局 1 行战略标尺 或 进还贡交互条
  const subEl = document.getElementById("t-sub-strip");
  if (subEl) {
    if (tableState.tributePending) {
      const selCount = tableState.selected.size;
      const selTok = selCount === 1 ? tableState.hands[0][Array.from(tableState.selected)[0]] : "";
      subEl.innerHTML = `
        <div class="t-strategy-bar tribute">
          <span>收到下家进贡 <strong>${escapeHtml(tableState.tributeReceived)}</strong>（${escapeHtml(tableState.tributeInfer)}）请先选 1 张 ≤10 的牌还贡</span>
          <button type="button" class="t-mini-btn primary" ${selCount !== 1 ? "disabled" : ""} onclick="App.confirmTableTribute()">${selTok ? `确认还 ${escapeHtml(selTok)} 并开打` : "确认还贡"}</button>
        </div>
      `;
    } else if (tableState.strategy && !tableState.strategyDismissed && ctx.state.uiPrefs.coachOn !== false && tableState.playerRound <= 2) {
      const optGroups = tableState.strategy.rep.optimalPlan.groups;
      const chipsHtml = optGroups.map(g => (
        `<span class="t-solver-chip ${g.tier > 0 ? "fire" : ""}">${escapeHtml(g.label)}：${escapeHtml(g.tokens.join(" "))}</span>`
      )).join("");
      subEl.innerHTML = `
        <div class="t-strategy-bar">
          <span>🧭 ${escapeHtml(tableState.strategy.line)}</span>
          <button type="button" class="t-mini-btn" onclick="App.toggleTableSolverGroups()">${tableState.showOptimalGroups ? "收起拆法" : "看推荐拆法"}</button>
          <button type="button" class="t-mini-close" title="收起提示" onclick="App.dismissTableStrategy()">×</button>
        </div>
        <div class="t-solver-pop ${tableState.showOptimalGroups ? "show" : ""}">
          <div><strong>27 张求解器参考（${tableState.strategy.rep.optimalPlan.hands} 手 · ${tableState.strategy.rep.optimalPlan.fireCount} 火）：</strong>${escapeHtml(tableState.strategy.rep.wildAdvice)}</div>
          <div class="t-solver-chips">${chipsHtml}</div>
        </div>
      `;
    } else {
      subEl.innerHTML = "";
    }
  }

  // 三家座位与明牌/已出牌轨迹
  [1, 2, 3].forEach(s => {
    const badge = document.getElementById(`t-badge-${s}`);
    const cntEl = document.getElementById(`t-cnt-${s}`);
    const strip = document.getElementById(`t-open-${s}`);
    const n = tableState.hands[s].length;
    if (badge) badge.classList.toggle("active-turn", !tableState.finished && tableState.turn === s);
    if (cntEl) {
      if (n === 0) {
        const pos = tableState.finishedOrder.indexOf(s);
        cntEl.textContent = pos === 0 ? "头游" : "已跑完";
        cntEl.className = "t-seat-cnt done";
      } else {
        cntEl.textContent = n <= 6 ? `报 ${n} 张` : `${n} 张`;
        cntEl.className = `t-seat-cnt ${n <= 6 ? "danger" : ""}`;
      }
    }
    if (strip) {
      if (tableState.openHands && n > 0) {
        strip.style.display = "block";
        strip.textContent = tableState.hands[s].join(" ");
      } else if (tableState.inspectSeat === s) {
        const hist = tableState.seatHistory[s] || [];
        strip.style.display = "block";
        strip.textContent = hist.length ? `已出：${hist.slice(-6).join("、")}` : "本局暂未出牌";
      } else {
        strip.style.display = "none";
      }
    }
    renderTableCluster(s);
  });
  renderTableCluster(0);

  const goalEl = document.getElementById("t-goal-chip");
  if (goalEl) {
    if (tableState.mode === "classic" && tableState.goalText) {
      goalEl.textContent = tableState.goalText;
      goalEl.classList.add("show");
    } else {
      goalEl.classList.remove("show");
    }
  }

  // 教练轻提示优先显示：用户点击「提示」/「自动过」消息 > 报牌公式预警
  const whisperEl = document.getElementById("t-whisper");
  if (whisperEl) {
    const textToShow = tableState.whisper
      ? `💡 ${tableState.whisper}`
      : (tableState.reportTip ? `⚠ ${tableState.reportTip.text}` : "");
    const warnTone = tableState.whisper
      ? tableState.whisperTone === "warn"
      : Boolean(tableState.reportTip);
    if (textToShow) {
      whisperEl.textContent = textToShow;
      whisperEl.className = `t-whisper show ${warnTone ? "warn" : ""}`;
    } else {
      whisperEl.className = "t-whisper";
    }
  }

  // 1A 同点数竖列手牌区（支持 27 张紧凑自适应 & 进还贡合法张过滤）
  const colsEl = document.getElementById("t-hand-columns");
  if (colsEl) {
    const cols = buildVerticalColumns(tableState.hands[0], tableState.levelRank, prefs.fireMode !== false);
    colsEl.classList.toggle("dense", cols.length >= 11);
    colsEl.innerHTML = cols.map(col => {
      const idxList = col.items.map(x => x.idx).join(",");
      const badgeHtml = col.badge && !tableState.tributePending
        ? `<button type="button" class="t-col-badge ${col.kind === "fire" ? "fire" : "multi"}" onclick="App.toggleTableColumn('${idxList}')">${escapeHtml(col.badge)}</button>`
        : "";
      const cardsHtml = col.items.map(item => {
        const c = item.card;
        const sel = tableState.selected.has(item.idx);
        const disabledTrib = tableState.tributePending && !isLegalTributeReturn(item.tok, tableState.levelRank);
        const isRed = c.suit === "♥" || c.suit === "♦" || c.token === "大王";
        const cls = [
          "tcard",
          isRed ? "red" : "",
          c.base >= 16 ? "joker" : "",
          c.isWild ? "wild" : (c.power === 15 ? "level-nonwild" : ""),
          disabledTrib ? "disabled" : "",
          sel ? "selected" : ""
        ].join(" ");
        const tagHtml = c.isWild
          ? `<span class="tcard-tag wild-tag">配</span>`
          : (c.power === 15 ? `<span class="tcard-tag lv-tag">主</span>` : "");
        const headRs = c.base >= 16
          ? `<span class="tcard-rs">${escapeHtml(c.token)}</span>`
          : `<span class="tcard-rs">${escapeHtml(c.rankStr)}<span class="suit-sm">${escapeHtml(c.suit)}</span></span>`;
        const mid = c.base >= 16 ? escapeHtml(c.token) : escapeHtml(c.suit);
        const dataAttrs = disabledTrib ? "" : `data-card-idx="${item.idx}" data-card-scope="table"`;
        return `<div class="${cls}" ${dataAttrs} onclick="App.toggleTableCard(${item.idx})">
          <div class="tcard-head">${headRs}${tagHtml}</div>
          <div class="tcard-center">${mid}</div>
        </div>`;
      }).join("");
      return `<div class="t-rank-col ${col.kind === "fire" ? "fire-col" : ""}">${badgeHtml}<div class="t-col-cards">${cardsHtml}</div></div>`;
    }).join("");
  }

  // 三大主操作按钮
  const isMyTurn = !tableState.finished && tableState.turn === 0;
  const selTokens = Array.from(tableState.selected).sort((a, b) => a - b).map(i => tableState.hands[0][i]).filter(Boolean);
  const selCombo = selTokens.length ? parseCombo(selTokens, tableState.levelRank) : null;
  const prevCombo = tableState.lastPlay && tableState.lastPlay.seat !== 0 ? tableState.lastPlay.combo : null;

  const btnPass = document.getElementById("t-btn-pass");
  const btnHint = document.getElementById("t-btn-hint");
  const btnPlay = document.getElementById("t-btn-play");

  if (tableState.tributePending) {
    if (btnPass) btnPass.disabled = true;
    if (btnHint) btnHint.disabled = true;
    if (btnPlay) {
      btnPlay.disabled = selTokens.length !== 1 || !isLegalTributeReturn(selTokens[0], tableState.levelRank);
      btnPlay.textContent = btnPlay.disabled ? "先选还贡牌" : `还 ${selTokens[0]}`;
    }
  } else {
    const canPlay = isMyTurn && selCombo && canBeat(selCombo, prevCombo);
    const canPass = isMyTurn && Boolean(prevCombo);
    if (btnPass) btnPass.disabled = !canPass;
    if (btnHint) btnHint.disabled = !isMyTurn;
    if (btnPlay) {
      btnPlay.disabled = !canPlay;
      btnPlay.textContent = canPlay ? `出牌 · ${selCombo.label}` : "出牌";
    }
  }
}
