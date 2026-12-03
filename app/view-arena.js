import { shuffleArr, sortCards } from "../engine/cards.js";
import { parseCombo, canBeat } from "../engine/combos.js";
import { chooseAiMove } from "../engine/endgame-ai.js";
import { generateMemoryDrill } from "../engine/memory-drill.js";
import { escapeHtml, localDateStr, showToast, playTapSound, renderCardHtml } from "./utils.js";
import { saveState } from "./store.js";
import { BUNDLE_DATA } from "./bundle-data.js";

const SEAT_NAMES = ["我方", "下家（对手）", "对家（队友）", "上家（对手）"];

let arenaSub = "quiz"; // "quiz" | "play" | "roadmap"
let currentStage = 1;
let currentQid = "1-1";
let currentPlayIdx = 0;
let playState = null;
const shuffledOptsCache = {};

// 动态记牌专项训练状态
let memState = null;
let memTimer = null;
let memSpeedMs = 1500;

export function stopMemoryTimer() {
  if (memTimer) {
    clearInterval(memTimer);
    memTimer = null;
  }
}

export function startMemoryDrill(ctx) {
  stopMemoryTimer();
  const drill = generateMemoryDrill();
  memState = {
    drill,
    shownCount: 0,
    paused: false,
    phase: "playing", // "playing" | "quiz"
    answers: {}
  };
  runMemoryTimer(ctx);
  if (ctx) renderArenaTab(ctx);
}

function runMemoryTimer(ctx) {
  stopMemoryTimer();
  if (!memState || memState.phase !== "playing" || memState.paused) return;
  memTimer = setInterval(() => {
    if (!memState || memState.paused || memState.phase !== "playing") {
      stopMemoryTimer();
      return;
    }
    memState.shownCount++;
    if (memState.shownCount >= memState.drill.tricks.length) {
      memState.phase = "quiz";
      stopMemoryTimer();
    }
    if (ctx && ctx.activeTab === "arena" && arenaSub === "memory") {
      renderArenaTab(ctx);
    }
  }, memSpeedMs);
}

export function toggleMemoryPause(ctx) {
  if (!memState || memState.phase !== "playing") return;
  memState.paused = !memState.paused;
  if (memState.paused) stopMemoryTimer();
  else runMemoryTimer(ctx);
  renderArenaTab(ctx);
}

export function setMemorySpeed(ms, ctx) {
  memSpeedMs = Number(ms) || 1500;
  if (memState && memState.phase === "playing" && !memState.paused) {
    runMemoryTimer(ctx);
  }
  renderArenaTab(ctx);
}

export function skipMemoryToQuiz(ctx) {
  if (!memState) return;
  stopMemoryTimer();
  memState.shownCount = memState.drill.tricks.length;
  memState.phase = "quiz";
  renderArenaTab(ctx);
}

export function answerMemoryQuiz(qid, val, ctx) {
  if (!memState || memState.answers[qid]) return;
  const q = memState.drill.questions.find(x => x.id === qid);
  if (!q) return;
  const ok = String(val) === String(q.correct);
  memState.answers[qid] = { chosen: String(val), correct: ok };
  showToast(ok ? "记牌准确！" : "算差了一点，看看下方减法销账", ok ? "ok" : "warn");
  renderArenaTab(ctx);
}

export function setArenaSub(sub, ctx) {
  if (arenaSub === "memory" && sub !== "memory") stopMemoryTimer();
  arenaSub = sub;
  if (sub === "play" && !playState) {
    loadPlayLevel(currentPlayIdx);
  } else if (sub === "memory" && !memState) {
    startMemoryDrill(ctx);
    return;
  }
  renderArenaTab(ctx);
}

export function selectArenaStage(stageId, ctx) {
  currentStage = stageId;
  ctx.state.uiPrefs.lastStage = stageId;
  const st = BUNDLE_DATA.reference.stages.find(s => s.id === stageId);
  if (st && !st.questionIds.includes(currentQid)) {
    currentQid = st.questionIds[0];
    ctx.state.uiPrefs.lastQid = currentQid;
  }
  saveState(ctx.state);
  renderArenaTab(ctx);
}

export function selectQuizQuestion(qid, ctx) {
  currentQid = qid;
  const q = BUNDLE_DATA.quiz60.find(x => x.id === qid);
  if (q) currentStage = q.stage;
  ctx.state.uiPrefs.lastQid = qid;
  ctx.state.uiPrefs.lastStage = currentStage;
  saveState(ctx.state);
  renderArenaTab(ctx);
}

export function openStageQuiz(stageId, ctx) {
  arenaSub = "quiz";
  selectArenaStage(stageId, ctx);
}

export function practiceWrongQuiz(qid, ctx) {
  arenaSub = "quiz";
  delete ctx.state.quizAnswers[qid];
  delete shuffledOptsCache[qid];
  selectQuizQuestion(qid, ctx);
}

function getShuffledOpts(q) {
  if (shuffledOptsCache[q.id]) return shuffledOptsCache[q.id];
  const keys = ["A", "B", "C", "D"];
  const mapped = shuffleArr(q.options.map(o => ({ text: o.text, origKey: o.key })));
  const res = mapped.map((item, i) => ({ key: keys[i], text: item.text, origKey: item.origKey }));
  shuffledOptsCache[q.id] = res;
  return res;
}

export function answerQuiz(qid, origKey, ctx) {
  if (ctx.state.quizAnswers[qid]) return;
  const q = BUNDLE_DATA.quiz60.find(x => x.id === qid);
  if (!q) return;
  const isOk = origKey === q.correct;
  const today = localDateStr();
  ctx.state.quizAnswers[qid] = { chosenOrig: origKey, correct: isOk, updatedAt: today };
  ctx.state.wrongStreaks = ctx.state.wrongStreaks || {};
  ctx.state.wrongDates = ctx.state.wrongDates || {};

  let msg = isOk ? "回答正确" : "有隐患，已自动收入复盘错题本";
  if (!isOk) {
    if (!ctx.state.wrongBook.includes(qid)) ctx.state.wrongBook.unshift(qid);
    ctx.state.wrongStreaks[qid] = 0;
    ctx.state.wrongDates[qid] = today;
  } else if (ctx.state.wrongBook.includes(qid)) {
    const nextStreak = (ctx.state.wrongStreaks[qid] || 0) + 1;
    ctx.state.wrongStreaks[qid] = nextStreak;
    if (nextStreak >= 2) {
      ctx.state.wrongBook = ctx.state.wrongBook.filter(id => id !== qid);
      delete ctx.state.wrongStreaks[qid];
      delete ctx.state.wrongDates[qid];
      msg = "已连续答对 2 次，自动移出错题本！";
    } else {
      msg = "回答正确（错题巩固 1/2，再答对 1 次自动销号）";
    }
  }
  saveState(ctx.state);
  ctx.updateHeader();
  showToast(msg, isOk ? "ok" : "warn");
  renderArenaTab(ctx);
}

export function retryQuiz(qid, ctx) {
  delete ctx.state.quizAnswers[qid];
  delete shuffledOptsCache[qid];
  saveState(ctx.state);
  ctx.updateHeader();
  renderArenaTab(ctx);
}

export function nextStageQuiz(ctx) {
  const st = BUNDLE_DATA.reference.stages.find(s => s.id === currentStage);
  if (!st) return;
  const idx = st.questionIds.indexOf(currentQid);
  const nextId = st.questionIds[(idx + 1) % st.questionIds.length];
  selectQuizQuestion(nextId, ctx);
}

export function addQuizMotto(qid, ctx) {
  const q = BUNDLE_DATA.quiz60.find(x => x.id === qid);
  if (!q) return;
  if (!ctx.state.customMottos.some(m => m.text === q.motto)) {
    ctx.state.customMottos.unshift({
      id: `cm_${Date.now()}`,
      text: q.motto,
      createdAt: localDateStr()
    });
    saveState(ctx.state);
  }
  showToast("已收入速查个人口诀", "ok");
}

// ============================================================================
// 残局真打实战模块（支持 0/1/2 配及打 A 接风双上）
// ============================================================================
export function loadPlayLevel(idx, ctx) {
  const levels = BUNDLE_DATA.endgame20 || BUNDLE_DATA.endgame10;
  currentPlayIdx = (idx + levels.length) % levels.length;
  const lv = levels[currentPlayIdx];
  const initLast = lv.lastPlay
    ? { seat: lv.lastPlay.seat, tokens: [...lv.lastPlay.cards], combo: parseCombo(lv.lastPlay.cards, lv.levelRank) }
    : null;

  playState = {
    level: lv,
    hands: lv.hands.map(h => sortCards(h, lv.levelRank, "rank")),
    turn: lv.turn,
    lastPlay: initLast,
    selected: new Set(),
    log: [lv.goalText],
    finished: false,
    won: false,
    meFinished: false,
    lastActionBySeat: lv.lastPlay ? { [lv.lastPlay.seat]: lv.lastPlay.cards.join(" ") } : {},
    history: [],
    openHands: false
  };
  if (ctx) renderArenaTab(ctx);
}

export function togglePlayCard(idx, ctx, forceState = null) {
  if (!playState || playState.turn !== 0 || playState.finished) return;
  const has = playState.selected.has(idx);
  const nextSel = forceState === null ? !has : Boolean(forceState);
  if (nextSel === has) return;
  if (nextSel) playState.selected.add(idx);
  else playState.selected.delete(idx);
  playTapSound(ctx.state.uiPrefs?.soundOn, nextSel ? 560 : 420);
  renderArenaTab(ctx);
}

function pushPlaySnapshot() {
  if (!playState) return;
  playState.history.push({
    hands: playState.hands.map(h => [...h]),
    turn: playState.turn,
    lastPlay: playState.lastPlay ? { seat: playState.lastPlay.seat, tokens: [...playState.lastPlay.tokens], combo: { ...playState.lastPlay.combo } } : null,
    log: [...playState.log],
    finished: playState.finished,
    won: playState.won,
    meFinished: playState.meFinished,
    lastActionBySeat: { ...playState.lastActionBySeat }
  });
}

export function undoPlayEndgame(ctx) {
  if (!playState || !playState.history.length) {
    showToast("当前已在开局第一步，无可悔棋步数");
    return;
  }
  const snap = playState.history.pop();
  playState.hands = snap.hands;
  playState.turn = snap.turn;
  playState.lastPlay = snap.lastPlay;
  playState.log = snap.log;
  playState.finished = snap.finished;
  playState.won = snap.won;
  playState.meFinished = snap.meFinished;
  playState.lastActionBySeat = snap.lastActionBySeat;
  playState.selected.clear();
  showToast("已悔棋回到上一步", "ok");
  renderArenaTab(ctx);
}

export function togglePlayOpenHands(ctx) {
  if (!playState) return;
  playState.openHands = !playState.openHands;
  showToast(playState.openHands ? "已开启四家明牌学习模式" : "已关闭明牌模式");
  renderArenaTab(ctx);
}

export function showPlayHint() {
  if (!playState) return;
  showToast(playState.level.hint);
}

function finishPlayLevel(won, msg, ctx) {
  playState.finished = true;
  playState.won = won;
  playState.log.push(msg);
  if (won) {
    const lid = playState.level.id;
    if (!ctx.state.clearedLevels.includes(lid)) {
      ctx.state.clearedLevels.push(lid);
      saveState(ctx.state);
      ctx.updateHeader();
    }
    showToast("本关通关成功", "ok");
  } else {
    showToast("未达成过关条件，可点重开本关再试", "warn");
  }
}

export function playSelectedEndgame(ctx) {
  if (!playState || playState.turn !== 0 || playState.finished) return;
  const idxs = Array.from(playState.selected).sort((a, b) => a - b);
  if (!idxs.length) {
    showToast("请先点选要出的牌", "warn");
    return;
  }
  const tokens = idxs.map(i => playState.hands[0][i]);
  const combo = parseCombo(tokens, playState.level.levelRank);
  if (!combo || !canBeat(combo, playState.lastPlay ? playState.lastPlay.combo : null)) {
    showToast("出牌不合法或牌力未压过桌面", "warn");
    return;
  }

  pushPlaySnapshot();
  playState.hands[0] = playState.hands[0].filter((_, i) => !idxs.includes(i));
  playState.selected.clear();
  playState.lastPlay = { seat: 0, tokens, combo };
  playState.lastActionBySeat[0] = `${tokens.join(" ")}（${combo.label}）`;
  playState.log.push(`我方出牌：${tokens.join(" ")}（${combo.label}）`);

  if (playState.hands[0].length === 0) {
    if (playState.level.winType !== "team_double") {
      finishPlayLevel(true, "我方顺利清空手牌，达成目标！", ctx);
      renderArenaTab(ctx);
      return;
    }
    playState.meFinished = true;
    playState.log.push("我方已抢先出完，正在观察对家能否接风达成双上...");
  }

  runAiLoop(1, ctx);
  renderArenaTab(ctx);
}

export function passPlayEndgame(ctx) {
  if (!playState || playState.turn !== 0 || playState.finished) return;
  if (!playState.lastPlay || playState.lastPlay.seat === 0) {
    showToast("当前为你自由领出，必须出牌", "warn");
    return;
  }
  pushPlaySnapshot();
  playState.selected.clear();
  playState.lastActionBySeat[0] = "过";
  playState.log.push("我方选择：过牌");
  runAiLoop(1, ctx);
  renderArenaTab(ctx);
}

function runAiLoop(startSeat, ctx) {
  let seat = startSeat;
  for (let step = 0; step < 24; step++) {
    if (playState.finished) break;

    // 我方已在 team_double 模式下走完，检查其余座位是否全过并触发接风
    if (seat === 0 && playState.meFinished) {
      if (playState.lastPlay && playState.lastPlay.seat === 0) {
        playState.lastPlay = null;
        playState.log.push("无人压过我方尾牌，对家获得接风权！");
        seat = 2;
        continue;
      }
      seat = 1;
      continue;
    }

    if (playState.lastPlay && playState.lastPlay.seat === seat) {
      playState.lastPlay = null;
      playState.log.push(`${SEAT_NAMES[seat]} 接管新一轮领出权`);
      if (seat === 0) {
        playState.turn = 0;
        break;
      }
    }

    if (seat === 0) {
      playState.turn = 0;
      break;
    }

    const mv = chooseAiMove(seat, {
      levelRank: playState.level.levelRank,
      hands: playState.hands,
      lastPlay: playState.lastPlay,
      winType: playState.level.winType,
      meFinished: playState.meFinished
    });

    if (mv) {
      const rem = [...playState.hands[seat]];
      for (const tok of mv.tokens) {
        const idx = rem.indexOf(tok);
        if (idx >= 0) rem.splice(idx, 1);
      }
      playState.hands[seat] = rem;
      playState.lastPlay = { seat, tokens: mv.tokens, combo: mv.combo };
      playState.lastActionBySeat[seat] = `${mv.tokens.join(" ")}（${mv.combo.label}）`;
      playState.log.push(`${SEAT_NAMES[seat]} 出牌：${mv.tokens.join(" ")}（${mv.combo.label}）`);

      if (playState.hands[seat].length === 0) {
        if (seat === 2) {
          if (playState.level.winType === "me_first") {
            finishPlayLevel(false, "对家先跑（本关要求由我方亲自拿头游）。", ctx);
          } else {
            finishPlayLevel(true, playState.meFinished ? "完美接风！我方达成双上过 A！" : "对家顺利冲线，我方达成胜利！", ctx);
          }
        } else {
          finishPlayLevel(false, `${SEAT_NAMES[seat]} 抢先出完手牌，防守或冲线失败。`, ctx);
        }
        break;
      }
    } else {
      playState.lastActionBySeat[seat] = "过";
      playState.log.push(`${SEAT_NAMES[seat]}：过`);
    }

    seat = (seat + 1) % 4;
  }
}

export function renderArenaTab(ctx) {
  const quizzes = BUNDLE_DATA.quiz60;
  const stages = BUNDLE_DATA.reference.stages;
  const levels = BUNDLE_DATA.endgame20 || BUNDLE_DATA.endgame10;

  if (!quizzes.some(x => x.id === currentQid)) {
    currentQid = ctx.state.uiPrefs.lastQid || quizzes[0].id;
    const found = quizzes.find(x => x.id === currentQid);
    if (found) currentStage = found.stage;
  }

  const seg = `
    <div class="seg-bar" role="tablist">
      <button type="button" class="seg-btn ${arenaSub === "quiz" ? "active" : ""}" onclick="App.setArenaSub('quiz')">场景决策 (60 题)</button>
      <button type="button" class="seg-btn ${arenaSub === "play" ? "active" : ""}" onclick="App.setArenaSub('play')">残局真打 (${levels.length} 关)</button>
      <button type="button" class="seg-btn ${arenaSub === "memory" ? "active" : ""}" onclick="App.setArenaSub('memory')">动态记牌</button>
      <button type="button" class="seg-btn ${arenaSub === "roadmap" ? "active" : ""}" onclick="App.setArenaSub('roadmap')">四阶路线</button>
    </div>
  `;

  if (arenaSub === "memory") {
    if (!memState) startMemoryDrill(ctx);
    const d = memState.drill;
    const ms = d.mySummary;
    const visibleTricks = d.tricks.slice(0, memState.shownCount);
    const latest = visibleTricks[visibleTricks.length - 1];

    const tricksLogHtml = visibleTricks.length === 0
      ? `<p class="page-sub">准备发牌出牌：请先记住你手里的大牌基数（大王 ${ms.myBig}、小王 ${ms.mySmall}、级牌 ${d.lvName} 共 ${ms.myLevelTotal} 张），然后开始减法销账...</p>`
      : visibleTricks.slice().reverse().map(tr => `
          <div style="padding:8px 0;border-bottom:1px solid var(--paper-3);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span><strong>第 ${tr.round} 轮 · ${escapeHtml(tr.seat)}</strong>：${escapeHtml(tr.cards.join(" "))}</span>
            <span class="tag ${tr.isBomb ? "tag-red" : ""}">${escapeHtml(tr.label)}</span>
          </div>
        `).join("");

    const quizHtml = memState.phase !== "quiz"
      ? `<div class="card">
          <div class="card-title"><span>当前节奏（${memState.shownCount}/${d.tricks.length} 轮）</span><span class="tag tag-amber">打 ${escapeHtml(d.lvName)}</span></div>
          <div class="callout callout-blue" style="margin-bottom:12px;">
            ${latest ? `<strong>最新出牌：</strong>${escapeHtml(latest.seat)} 打出 ${escapeHtml(latest.cards.join(" "))}（${escapeHtml(latest.label)}）` : "即将开始轮流出牌，请用减法默算剩余大王、级牌与炸弹数..."}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" onclick="App.toggleMemoryPause()">${memState.paused ? "继续播放" : "暂停"}</button>
            <button type="button" class="btn btn-soft btn-sm" onclick="App.skipMemoryToQuiz()">直接进入快问快答</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="App.startMemoryDrill()">换一局</button>
          </div>
        </div>`
      : `<div class="card">
          <div class="card-title"><span>记牌快问快答（3 题）</span><button type="button" class="btn btn-primary btn-sm" onclick="App.startMemoryDrill()">再来一轮</button></div>
          ${d.questions.map((q, qi) => {
            const ans = memState.answers[q.id];
            return `<div style="padding:10px 0;border-bottom:1px solid var(--paper-3);">
              <div style="font-size:15px;font-weight:700;margin-bottom:8px;">${qi + 1}. ${escapeHtml(q.prompt)}</div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${q.options.map(o => {
                  let cls = "btn-outline";
                  if (ans) {
                    if (o.value === q.correct) cls = "btn-primary";
                    else if (o.value === ans.chosen) cls = "btn-danger-soft";
                  }
                  return `<button type="button" class="btn btn-sm ${cls}" ${ans ? "disabled" : ""} onclick="App.answerMemoryQuiz('${q.id}', '${o.value}')">${escapeHtml(o.label)}</button>`;
                }).join("")}
              </div>
              ${ans ? `<div class="callout ${ans.correct ? "callout-green" : "callout-red"}" style="margin-top:8px;margin-bottom:0;">${escapeHtml(q.explain)}</div>` : ""}
            </div>`;
          }).join("")}
        </div>`;

    document.getElementById("tab-arena").innerHTML = `
      <div class="page-head">
        <div><h2>动态记牌专项训练</h2><p class="page-sub">练《记牌八法》减法销账：盯死 4 王、8 级牌、已出炸弹与缺门防炸</p></div>
        ${seg}
      </div>
      <div class="split-grid">
        <div class="board-panel">
          <div class="ctrl-row">
            <span class="tag tag-amber">本局打 ${escapeHtml(d.lvName)}（♥${escapeHtml(d.lvName)} 为配）</span>
            <div style="display:flex;gap:6px;align-items:center;">
              <span style="font-size:13px;color:var(--paper-9);">节奏：</span>
              <button type="button" class="btn btn-sm ${memSpeedMs === 2200 ? "btn-primary" : "btn-soft"}" onclick="App.setMemorySpeed(2200)">慢</button>
              <button type="button" class="btn btn-sm ${memSpeedMs === 1500 ? "btn-primary" : "btn-soft"}" onclick="App.setMemorySpeed(1500)">中</button>
              <button type="button" class="btn btn-sm ${memSpeedMs === 900 ? "btn-primary" : "btn-soft"}" onclick="App.setMemorySpeed(900)">快</button>
            </div>
          </div>
          <div class="callout callout-amber">
            <strong>你的 27 张起手基数：</strong>大王 ${ms.myBig} 张 · 小王 ${ms.mySmall} 张 · 级牌 ${escapeHtml(d.lvName)} 共 ${ms.myLevelTotal} 张（含红桃配 ${ms.myWild} 张）${ms.missingRanks.length ? ` · 手里缺门：${escapeHtml(ms.missingRanks.join("、"))}` : ""}
          </div>
          <div class="card" style="margin-bottom:0;">
            <div class="card-title">桌面出牌流（最新在顶部）</div>
            ${tricksLogHtml}
          </div>
        </div>
        <div class="split-side">${quizHtml}</div>
      </div>
    `;
    return;
  }

  if (arenaSub === "roadmap") {
    const cards = stages.map(s => {
      const doneCnt = s.questionIds.filter(id => ctx.state.quizAnswers[id]?.correct).length;
      return `
        <div class="card">
          <div class="card-title">
            <span>${escapeHtml(s.name)}</span>
            <span class="tag ${doneCnt === s.questionIds.length ? "tag-green" : "tag-blue"}">${doneCnt}/${s.questionIds.length} 题已掌握</span>
          </div>
          <p style="margin:0 0 8px;font-size:15px;"><strong>本阶目标：</strong>${escapeHtml(s.goal)}</p>
          <div class="callout callout-amber" style="margin-bottom:10px;"><strong>防超前边界：</strong>${escapeHtml(s.avoid)}</div>
          <ul style="margin:0 0 12px;padding-left:20px;font-size:14px;color:var(--paper-10);">
            ${s.mustRead.map(m => `<li style="margin-bottom:4px;">${escapeHtml(m)}</li>`).join("")}
          </ul>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" onclick="App.openStageQuiz(${s.id})">开始第 ${s.id} 阶答题</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="App.switchTab('guide')">看配套教程</button>
          </div>
        </div>
      `;
    }).join("");

    document.getElementById("tab-arena").innerHTML = `
      <div class="page-head">
        <div><h2>四阶进阶路线</h2><p class="page-sub">按由浅入深梯度闯关，先立住不坑队友下限，再练高阶拆炸与合法牌语</p></div>
        ${seg}
      </div>
      <div class="split-grid">${cards}</div>
    `;
    return;
  }

  if (arenaSub === "play") {
    if (!playState) loadPlayLevel(currentPlayIdx);
    const lv = playState.level;
    const lvOpts = levels.map((x, i) => `<option value="${i}" ${i === currentPlayIdx ? "selected" : ""}>${ctx.state.clearedLevels.includes(x.id) ? "✓ " : ""}${escapeHtml(x.title)}（${escapeHtml(x.difficulty)}）</option>`).join("");

    const seatsHtml = [3, 2, 1, 0].map(idx => `
      <div class="seat-box ${idx === 2 || idx === 0 ? "partner" : ""} ${playState.turn === idx && !playState.finished ? "turn-now" : ""}">
        <div class="seat-head">
          <span>${SEAT_NAMES[idx]}</span>
          <span class="tag ${playState.hands[idx].length <= 2 ? "tag-red" : ""}">余 ${playState.hands[idx].length} 张</span>
        </div>
        <div class="seat-act">${escapeHtml(playState.lastActionBySeat[idx] || (idx === 0 ? "等待出牌" : "待动作"))}</div>
        ${playState.openHands && idx !== 0 ? `<div class="open-hand-strip">明牌：${escapeHtml(playState.hands[idx].join(" ") || "已出完")}</div>` : ""}
      </div>
    `).join("");

    const handHtml = playState.hands[0].map((tok, i) => (
      renderCardHtml(tok, i, lv.levelRank, playState.selected.has(i), false, `App.togglePlayCard(${i})`, "arena")
    )).join("");
    const canPass = Boolean(playState.lastPlay && playState.lastPlay.seat !== 0 && !playState.finished);

    document.getElementById("tab-arena").innerHTML = `
      <div class="page-head">
        <div><h2>残局真打桌面</h2><p class="page-sub">已通关 ${ctx.state.clearedLevels.length}/${levels.length} 关（残局 AI 已升级 2v2 多步博弈搜索，支持逢人配与接风）</p></div>
        ${seg}
      </div>
      <div class="split-grid">
        <div class="board-panel">
          <div class="ctrl-row">
            <select class="select-ctrl" style="max-width:74%;" onchange="App.loadPlayLevel(Number(this.value))">${lvOpts}</select>
            <span class="tag tag-amber">${escapeHtml(lv.levelLabel)}</span>
          </div>
          <div class="table-seats">${seatsHtml}</div>
          <div class="callout callout-blue"><strong>目标：</strong>${escapeHtml(lv.goalText)}</div>
          <div style="background:var(--paper-1);border:1px solid var(--paper-5);border-radius:10px;padding:12px;margin-bottom:12px;font-size:15px;">
            <strong>当前桌面最大牌：</strong>
            ${playState.lastPlay ? `${SEAT_NAMES[playState.lastPlay.seat]} 打出 ${escapeHtml(playState.lastPlay.tokens.join(" "))}（${escapeHtml(playState.lastPlay.combo?.label || "")}）` : "新一轮由当前领出方自由出牌"}
          </div>
          <div class="hand-wrap">${handHtml || '<span style="font-size:16px;color:var(--green-fg);font-weight:700;">我方手牌已全部打出</span>'}</div>
          <div class="action-row">
            <button type="button" class="btn btn-primary" ${playState.finished ? "disabled" : ""} onclick="App.playSelectedEndgame()">出牌</button>
            <button type="button" class="btn btn-soft" ${!canPass ? "disabled" : ""} onclick="App.passPlayEndgame()">过牌</button>
            <button type="button" class="btn btn-soft" ${playState.history.length === 0 ? "disabled" : ""} onclick="App.undoPlayEndgame()">悔棋一步</button>
            <button type="button" class="btn btn-outline" onclick="App.loadPlayLevel(${currentPlayIdx})">重开</button>
          </div>
        </div>
        <div class="split-side">
          <div class="card">
            <div class="card-title">
              <span>对局战报及复盘</span>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-soft btn-sm" onclick="App.togglePlayOpenHands()">${playState.openHands ? "关闭明牌" : "看四家明牌"}</button>
                <button type="button" class="btn btn-soft btn-sm" onclick="App.showPlayHint()">提示一招</button>
                <button type="button" class="btn btn-primary btn-sm" onclick="App.loadPlayLevel(${currentPlayIdx + 1})">下一关</button>
              </div>
            </div>
            <ul style="margin:0;padding-left:20px;font-size:15px;">
              ${playState.log.map(l => `<li style="margin-bottom:6px;">${escapeHtml(l)}</li>`).join("")}
            </ul>
            ${playState.finished ? `<div class="callout ${playState.won ? "callout-green" : "callout-red"}" style="margin-top:12px;margin-bottom:0;"><strong>大师解法：</strong>${escapeHtml(lv.solution)}</div>` : ""}
          </div>
        </div>
      </div>
    `;
    return;
  }

  // 60 题决策闯关
  const st = stages.find(s => s.id === currentStage) || stages[0];
  const stageBar = stages.map(s => {
    const done = s.questionIds.filter(id => ctx.state.quizAnswers[id]?.correct).length;
    return `<button type="button" class="btn btn-sm ${s.id === currentStage ? "btn-primary" : "btn-outline"}" onclick="App.selectArenaStage(${s.id})">第 ${s.id} 阶 (${done}/${s.questionIds.length})</button>`;
  }).join("");

  const chipBar = st.questionIds.map(qid => {
    const a = ctx.state.quizAnswers[qid];
    let cls = qid === currentQid ? "active" : "";
    if (a) cls += a.correct ? " done" : " wrong";
    return `<button type="button" class="q-chip ${cls}" onclick="App.selectQuizQuestion('${qid}')">${escapeHtml(qid)}</button>`;
  }).join("");

  const q = quizzes.find(x => x.id === currentQid) || quizzes[0];
  const ans = ctx.state.quizAnswers[q.id];
  const opts = getShuffledOpts(q);

  const optsHtml = opts.map(o => {
    let cls = "";
    if (ans) {
      if (o.origKey === q.correct) cls = "is-correct";
      else if (o.origKey === ans.chosenOrig) cls = "is-wrong";
    }
    return `<button type="button" class="quiz-opt ${cls}" ${ans ? "disabled" : ""} onclick="App.answerQuiz('${q.id}', '${o.origKey}')">
      <span class="opt-key">${o.key}</span>
      <span>${escapeHtml(o.text)}</span>
    </button>`;
  }).join("");

  document.getElementById("tab-arena").innerHTML = `
    <div class="page-head">
      <div><h2>四阶决策闯关</h2><p class="page-sub">四家牌桌场景决策测验，答错题目自动汇入复盘错题本</p></div>
      ${seg}
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">${stageBar}</div>
    <div class="q-chip-grid">${chipBar}</div>
    <div class="split-grid">
      <div class="board-panel">
        <div class="ctrl-row">
          <strong style="font-size:17px;color:var(--paper-12);">${escapeHtml(q.id)} · ${escapeHtml(q.title)}</strong>
          <span class="tag tag-amber">${escapeHtml(q.level)}</span>
        </div>
        <p style="margin:0 0 10px;font-size:15px;color:var(--paper-10);">${escapeHtml(q.situation)}</p>
        ${q.memory ? `<div class="callout callout-blue">${escapeHtml(q.memory)}</div>` : ""}
        <div class="table-seats">
          <div class="seat-box"><div class="seat-head"><span>上家</span><span class="tag">余 ${q.seats.left.count}</span></div><div class="seat-act">${escapeHtml(q.seats.left.action)}</div></div>
          <div class="seat-box partner"><div class="seat-head"><span>对家</span><span class="tag tag-blue">余 ${q.seats.top.count}</span></div><div class="seat-act">${escapeHtml(q.seats.top.action)}</div></div>
          <div class="seat-box"><div class="seat-head"><span>下家</span><span class="tag">余 ${q.seats.right.count}</span></div><div class="seat-act">${escapeHtml(q.seats.right.action)}</div></div>
          <div class="seat-box partner"><div class="seat-head"><span>我方</span><span class="tag tag-blue">余 ${q.hand.length}</span></div><div class="seat-act">当前决策位</div></div>
        </div>
        <div style="font-size:14px;color:var(--paper-9);margin-bottom:8px;">当前手牌：</div>
        <div class="hand-wrap">${q.hand.map((t, i) => renderCardHtml(t, i, q.levelRank, false, false, "void(0)")).join("")}</div>
      </div>
      <div class="split-side">
        <div class="card">
          <div class="card-title">
            <span>请作答：${escapeHtml(q.slice)}</span>
            ${ans ? `<button type="button" class="btn btn-soft btn-sm" onclick="App.retryQuiz('${q.id}')">重做本题</button>` : '<span class="tag tag-blue">选项已随机洗牌</span>'}
          </div>
          <p style="margin:0 0 12px;font-size:16px;font-weight:600;color:var(--paper-12);">${escapeHtml(q.prompt)}</p>
          <div>${optsHtml}</div>
          ${ans ? `
            <div class="callout ${ans.correct ? "callout-green" : "callout-red"}" style="margin-top:12px;">
              <strong>${ans.correct ? "高手最优解" : "此手存在隐患"}：</strong>${escapeHtml(q.verdict)}
            </div>
            <ul style="margin:0 0 12px;padding-left:20px;font-size:15px;">
              ${q.analysis.map(a => `<li style="margin-bottom:6px;">${escapeHtml(a)}</li>`).join("")}
            </ul>
            <div class="callout callout-amber" style="margin-bottom:10px;"><strong>口诀：</strong>${escapeHtml(q.motto)}</div>
            <div class="flex-between">
              <button type="button" class="btn btn-soft btn-sm" onclick="App.addQuizMotto('${q.id}')">收入速查口诀</button>
              <button type="button" class="btn btn-primary btn-sm" onclick="App.nextStageQuiz()">下一题</button>
            </div>
          ` : ""}
        </div>
      </div>
    </div>
  `;
}
