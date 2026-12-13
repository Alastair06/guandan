import { BASE_TO_RANK, buildDeck108, parseCard, sortCards } from "../engine/cards.js";
import { parseCombo, canBeat } from "../engine/combos.js";
import { generateMoves, chooseAiMove, stepNextTurn } from "../engine/endgame-ai.js";
import { generateMidgameDeal, buildVerticalColumns } from "../engine/midgame-gen.js";
import { escapeHtml, showToast, playTableSound } from "./utils.js";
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

function tableSameTeam(a, b) {
  return (a % 2) === (b % 2);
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
    playedHistory: [...tableState.playedHistory],
    bombsSeen: tableState.bombsSeen,
    finishedOrder: [...tableState.finishedOrder],
    meFinished: tableState.meFinished
  };
}

function recordTableSnapshot() {
  if (!tableState || tableState.turn !== 0 || tableState.finished) return;
  tableState.snapshots.push(cloneTableSnap());
  if (tableState.snapshots.length > 28) tableState.snapshots.shift();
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

  const mode = ctx.state.uiPrefs.tableMode || "midgame";
  const levels = BUNDLE_DATA.endgame20 || BUNDLE_DATA.endgame10 || [];

  if (mode === "classic" && levels.length > 0) {
    if (typeof classicIdxOpt === "number") {
      tableClassicIdx = (classicIdxOpt + levels.length) % levels.length;
    } else {
      tableClassicIdx = tableClassicIdx % levels.length;
    }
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
      playedHistory: played,
      bombsSeen: initLast && initLast.combo?.tier > 0 ? 1 : 0,
      finishedOrder: [],
      meFinished: false,
      selected: new Set(),
      snapshots: [],
      openHands: false,
      finished: false,
      won: false,
      whisper: "",
      classicHint: lv.hint || "",
      classicSolution: lv.solution || ""
    };
  } else {
    const d = generateMidgameDeal();
    tableState = {
      mode: "midgame",
      levelId: null,
      winType: "team_first",
      title: d.title,
      goalText: "",
      levelRank: d.levelRank,
      hands: d.hands,
      turn: 0,
      lastPlay: d.lastPlay,
      seatPlays: d.seatPlays,
      playedHistory: d.playedHistory,
      bombsSeen: d.bombsSeen,
      finishedOrder: [],
      meFinished: false,
      selected: new Set(),
      snapshots: [],
      openHands: false,
      finished: false,
      won: false,
      whisper: "",
      classicHint: "",
      classicSolution: ""
    };
  }

  recordTableSnapshot();
  renderTableView(ctx);
}

export function setTableMode(mode, ctx) {
  ctx.state.uiPrefs.tableMode = mode === "classic" ? "classic" : "midgame";
  saveState(ctx.state);
  startTableDeal(ctx);
}

export function selectTableClassicLevel(idx, ctx) {
  ctx.state.uiPrefs.tableMode = "classic";
  saveState(ctx.state);
  startTableDeal(ctx, Number(idx));
}

export function nextTableDeal(ctx) {
  if ((ctx.state.uiPrefs.tableMode || "midgame") === "classic") {
    startTableDeal(ctx, tableClassicIdx + 1);
  } else {
    startTableDeal(ctx);
  }
}

export function toggleTableCounter(ctx) {
  ctx.state.uiPrefs.counterOpen = !ctx.state.uiPrefs.counterOpen;
  saveState(ctx.state);
  renderTableView(ctx);
}

export function toggleTableSpeed(ctx) {
  ctx.state.uiPrefs.fastSpeed = !ctx.state.uiPrefs.fastSpeed;
  saveState(ctx.state);
  renderTableView(ctx);
}

export function toggleTableFireMode(ctx) {
  ctx.state.uiPrefs.fireMode = !ctx.state.uiPrefs.fireMode;
  saveState(ctx.state);
  renderTableView(ctx);
}

export function toggleTableOpenHands(ctx) {
  if (!tableState) return;
  tableState.openHands = !tableState.openHands;
  renderTableView(ctx);
}

export function clearTableSelection(ctx) {
  if (!tableState) return;
  tableState.selected.clear();
  renderTableView(ctx);
}

export function toggleTableCard(idx, ctx, forceState = null) {
  if (!tableState || tableState.turn !== 0 || tableState.finished) return;
  const has = tableState.selected.has(idx);
  const nextSel = forceState === null ? !has : Boolean(forceState);
  if (nextSel === has) return;
  if (nextSel) tableState.selected.add(idx);
  else tableState.selected.delete(idx);
  playTableSound(ctx.state.uiPrefs.soundOn, "select");
  renderTableView(ctx);
}

export function toggleTableColumn(idxCsv, ctx) {
  if (!tableState || tableState.turn !== 0 || tableState.finished) return;
  const idxs = String(idxCsv).split(",").map(Number).filter(n => !Number.isNaN(n));
  const allSel = idxs.every(i => tableState.selected.has(i));
  idxs.forEach(i => {
    if (allSel) tableState.selected.delete(i);
    else tableState.selected.add(i);
  });
  playTableSound(ctx.state.uiPrefs.soundOn, "select");
  renderTableView(ctx);
}

function buildTableCoachReason(mv) {
  if (!mv) {
    if (tableState.lastPlay && tableSameTeam(tableState.lastPlay.seat, 0)) {
      return "对家手里牌权占优或快冲线，顺势过牌别抢队友牌权。";
    }
    return "此时强压代价偏高，先过牌保留大牌和火力等待机会。";
  }
  if (mv.tokens.length === tableState.hands[0].length) return "一手清光手牌，直接拿下胜利！";
  if (mv.combo.tier > 0) return `打出 ${mv.combo.label} 强行夺回牌权，打断对手冲线节奏！`;
  const rightCnt = tableState.hands[1].length;
  if (rightCnt <= 5 && tableState.lastPlay && tableState.lastPlay.seat === 3) {
    return `下家只剩 ${rightCnt} 张，用 ${mv.tokens.join(" ")} 顶住截断上家传牌。`;
  }
  if (!tableState.lastPlay) {
    return `自由领出优先走 ${mv.combo.label}（${mv.tokens.join(" ")}），稳步压缩剩余手数。`;
  }
  return `用 ${mv.tokens.join(" ")}（${mv.combo.label}）顺手压制，保持主动权。`;
}

export function hintTableMove(ctx) {
  if (!tableState || tableState.turn !== 0 || tableState.finished) return;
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
      : buildTableCoachReason(picked);
  } else if (allMoves.length > 0) {
    picked = allMoves[(tableHintCycleIdx - 1) % allMoves.length];
    tableState.whisper = `备选走法：${picked.tokens.join(" ")}（${picked.combo.label}）`;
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
  renderTableView(ctx);

  const badge = document.getElementById("t-res-badge");
  const titleEl = document.getElementById("t-res-title");
  const descEl = document.getElementById("t-res-desc");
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
  if (nextBtn) nextBtn.textContent = tableState.mode === "classic" ? "下一关" : "再来一局";
  if (replayBtn) replayBtn.style.display = tableState.snapshots.length >= 1 ? "inline-flex" : "none";
  if (modal) modal.classList.add("show");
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
    recordTableSnapshot();
    renderTableView(ctx);
    return;
  }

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
          finishTableGame(false, "对家抢先出完", "本关目标要求由我方亲自拿头游，可点下方重打关键手。", ctx);
        } else if (tableState.meFinished) {
          finishTableGame(true, "完美接风 · 双上胜利！", "你先跑光且对家顺利接风清牌，漂亮拿下双上！", ctx);
        } else {
          finishTableGame(true, "对家率先拿头游！", "队友顺利冲线，我方拿下本局。", ctx);
        }
        return;
      } else {
        const who = seat === 1 ? "下家" : "上家";
        finishTableGame(false, `${who}抢先拿头游`, "点「重打关键手」可直接退回刚才关键回合，换种出法试试翻盘。", ctx);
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
  const idxs = Array.from(tableState.selected).sort((a, b) => a - b);
  const tokens = idxs.map(i => tableState.hands[0][i]).filter(Boolean);
  const combo = parseCombo(tokens, tableState.levelRank);
  const prev = tableState.lastPlay && tableState.lastPlay.seat !== 0 ? tableState.lastPlay.combo : null;
  if (!combo || !canBeat(combo, prev)) {
    showToast("所选牌型不合法或压不过当前桌面", "warn");
    return;
  }

  tableState.hands[0] = tableState.hands[0].filter((_, i) => !tableState.selected.has(i));
  tableState.selected.clear();
  tableState.whisper = "";
  tableState.playedHistory.push(...tokens);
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
      finishTableGame(true, "漂亮！我方率先拿头游！", "手牌干净清光，趁热再来一把中残局快打。", ctx);
      return;
    }
    tableState.meFinished = true;
    showToast("你已跑光，观察对家能否接风双上！", "ok");
  }

  advanceTableTurn(0, tableState.lastPlay, ctx);
}

export function passTableTurn(ctx) {
  if (!tableState || tableState.turn !== 0 || tableState.finished) return;
  if (!tableState.lastPlay || tableState.lastPlay.seat === 0) {
    showToast("当前为你自由领出，请出牌", "warn");
    return;
  }
  tableState.selected.clear();
  tableState.whisper = "";
  playTableSound(ctx.state.uiPrefs.soundOn, "pass");
  tableState.seatPlays[0] = { pass: true };
  advanceTableTurn(0, tableState.lastPlay, ctx);
}

export function undoTableTurn(ctx) {
  if (!tableState || tableState.snapshots.length <= 1) {
    showToast("已经退回到开局第一手");
    return;
  }
  tableEpoch++;
  document.getElementById("table-result-modal")?.classList.remove("show");
  tableState.snapshots.pop();
  const snap = tableState.snapshots[tableState.snapshots.length - 1];
  Object.assign(tableState, {
    hands: snap.hands.map(h => [...h]),
    turn: 0,
    lastPlay: snap.lastPlay ? { seat: snap.lastPlay.seat, tokens: [...snap.lastPlay.tokens], combo: { ...snap.lastPlay.combo } } : null,
    seatPlays: JSON.parse(JSON.stringify(snap.seatPlays)),
    playedHistory: [...snap.playedHistory],
    bombsSeen: snap.bombsSeen,
    finishedOrder: [...snap.finishedOrder],
    meFinished: Boolean(snap.meFinished),
    selected: new Set(),
    finished: false,
    whisper: ""
  });
  showToast("已退回上一手");
  renderTableView(ctx);
}

export function replayTableKeyTurn(ctx) {
  if (!tableState || tableState.snapshots.length === 0) return;
  tableEpoch++;
  document.getElementById("table-result-modal")?.classList.remove("show");
  const targetIdx = Math.max(0, tableState.snapshots.length - 2);
  const snap = tableState.snapshots[targetIdx];
  tableState.snapshots = tableState.snapshots.slice(0, targetIdx + 1);
  Object.assign(tableState, {
    hands: snap.hands.map(h => [...h]),
    turn: 0,
    lastPlay: snap.lastPlay ? { seat: snap.lastPlay.seat, tokens: [...snap.lastPlay.tokens], combo: { ...snap.lastPlay.combo } } : null,
    seatPlays: JSON.parse(JSON.stringify(snap.seatPlays)),
    playedHistory: [...snap.playedHistory],
    bombsSeen: snap.bombsSeen,
    finishedOrder: [...snap.finishedOrder],
    meFinished: Boolean(snap.meFinished),
    selected: new Set(),
    finished: false,
    whisper: "已回到本局关键一手，试着换一种出法再打一遍！"
  });
  renderTableView(ctx);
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

function computeTableCounter() {
  const allSeen = [...tableState.hands[0], ...tableState.playedHistory].map(t => parseCard(t, tableState.levelRank));
  const big = Math.max(0, 2 - allSeen.filter(o => o.base === 17).length);
  const small = Math.max(0, 2 - allSeen.filter(o => o.base === 16).length);
  const wild = Math.max(0, 2 - allSeen.filter(o => o.isWild).length);
  const nonWildLv = Math.max(0, 6 - allSeen.filter(o => o.base === tableState.levelRank && !o.isWild).length);
  return { big, small, wild, nonWildLv, bombs: tableState.bombsSeen };
}

export function renderTableView(ctx) {
  if (!tableState) return;
  const prefs = ctx.state.uiPrefs;
  const lvName = BASE_TO_RANK[tableState.levelRank] || String(tableState.levelRank);

  const lvPill = document.getElementById("t-level-pill");
  if (lvPill) lvPill.textContent = `打 ${lvName} · ♥${lvName}配`;

  document.getElementById("t-mode-midgame")?.classList.toggle("active", tableState.mode === "midgame");
  document.getElementById("t-mode-classic")?.classList.toggle("active", tableState.mode === "classic");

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

  const spdBtn = document.getElementById("t-speed-btn");
  if (spdBtn) spdBtn.textContent = prefs.fastSpeed ? "快速 0.25s" : "正常 0.6s";
  const sndBtn = document.getElementById("t-sound-btn");
  if (sndBtn) sndBtn.textContent = prefs.soundOn ? "音效开" : "静音";
  document.getElementById("t-open-btn")?.classList.toggle("active", tableState.openHands);
  const colBtn = document.getElementById("t-col-mode-btn");
  if (colBtn) colBtn.textContent = prefs.fireMode !== false ? "按火力列" : "纯按点数";
  const undoBtn = document.getElementById("t-undo-btn");
  if (undoBtn) undoBtn.disabled = tableState.snapshots.length <= 1;

  // 顶部记牌器
  const cnt = computeTableCounter();
  const cItems = document.getElementById("t-counter-items");
  const cToggle = document.getElementById("t-counter-toggle");
  if (cItems && cToggle) {
    if (prefs.counterOpen !== false) {
      cItems.style.display = "inline-flex";
      cItems.innerHTML = `
        <span class="tc-item ${cnt.big ? "hot" : "zero"}">大王<strong>${cnt.big}</strong></span>
        <span class="tc-item ${cnt.small ? "" : "zero"}">小王<strong>${cnt.small}</strong></span>
        <span class="tc-item ${cnt.wild ? "hot" : "zero"}">♥配<strong>${cnt.wild}</strong></span>
        <span class="tc-item ${cnt.nonWildLv ? "" : "zero"}">级牌<strong>${cnt.nonWildLv}</strong></span>
        <span class="tc-item">已炸<strong>${cnt.bombs}</strong></span>
      `;
      cToggle.textContent = "隐藏";
    } else {
      cItems.style.display = "none";
      cToggle.textContent = "👁 记牌器";
    }
  }

  // 三家座位状态及出牌区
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
        cntEl.textContent = n <= 6 ? `报 ${n} 张` : `余 ${n} 张`;
        cntEl.className = `t-seat-cnt ${n <= 6 ? "danger" : ""}`;
      }
    }
    if (strip) {
      if (tableState.openHands && n > 0) {
        strip.style.display = "block";
        strip.textContent = tableState.hands[s].join(" ");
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

  const whisperEl = document.getElementById("t-whisper");
  if (whisperEl) {
    if (tableState.whisper) {
      whisperEl.textContent = `💡 ${tableState.whisper}`;
      whisperEl.classList.add("show");
    } else {
      whisperEl.classList.remove("show");
    }
  }

  // 1A 竖列手牌渲染
  const colsEl = document.getElementById("t-hand-columns");
  if (colsEl) {
    const cols = buildVerticalColumns(tableState.hands[0], tableState.levelRank, prefs.fireMode !== false);
    colsEl.innerHTML = cols.map(col => {
      const idxList = col.items.map(x => x.idx).join(",");
      const badgeHtml = col.badge
        ? `<button type="button" class="t-col-badge ${col.kind === "fire" ? "fire" : "multi"}" onclick="App.toggleTableColumn('${idxList}')">${escapeHtml(col.badge)}</button>`
        : "";
      const cardsHtml = col.items.map(item => {
        const c = item.card;
        const sel = tableState.selected.has(item.idx);
        const isRed = c.suit === "♥" || c.suit === "♦" || c.token === "大王";
        const cls = [
          "tcard",
          isRed ? "red" : "",
          c.base >= 16 ? "joker" : "",
          c.isWild ? "wild" : (c.power === 15 ? "level-nonwild" : ""),
          sel ? "selected" : ""
        ].join(" ");
        const tagHtml = c.isWild
          ? `<span class="tcard-tag wild-tag">配</span>`
          : (c.power === 15 ? `<span class="tcard-tag lv-tag">主</span>` : "");
        const headRs = c.base >= 16
          ? `<span class="tcard-rs">${escapeHtml(c.token)}</span>`
          : `<span class="tcard-rs">${escapeHtml(c.rankStr)}<span class="suit-sm">${escapeHtml(c.suit)}</span></span>`;
        const mid = c.base >= 16 ? escapeHtml(c.token) : escapeHtml(c.suit);
        return `<div class="${cls}" data-card-idx="${item.idx}" data-card-scope="table" onclick="App.toggleTableCard(${item.idx})">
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
  const canPlay = isMyTurn && selCombo && canBeat(selCombo, prevCombo);
  const canPass = isMyTurn && Boolean(prevCombo);

  const btnPass = document.getElementById("t-btn-pass");
  const btnHint = document.getElementById("t-btn-hint");
  const btnPlay = document.getElementById("t-btn-play");
  if (btnPass) btnPass.disabled = !canPass;
  if (btnHint) btnHint.disabled = !isMyTurn;
  if (btnPlay) {
    btnPlay.disabled = !canPlay;
    btnPlay.textContent = canPlay ? `出牌 · ${selCombo.label}` : "出牌";
  }
}
