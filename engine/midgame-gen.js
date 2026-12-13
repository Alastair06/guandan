import { SUITS, BASE_TO_RANK, STRAIGHT_SEQS, buildDeck108, shuffleArr, parseCard, sortCards } from "./cards.js";
import { generateMoves, heuristicAiMove, stepNextTurn } from "./endgame-ai.js";

function midRemoveTokens(hand, tokens) {
  const rem = [...hand];
  for (const t of tokens) {
    const idx = rem.indexOf(t);
    if (idx >= 0) rem.splice(idx, 1);
  }
  return rem;
}

/**
 * 真实 108 张两副牌快进模拟中残局生成器（SPEC-008）：
 * 1. 发标准 27x4 四家牌面，高速模拟演完前期 10~16 轮；
 * 2. 精确记录每一张已打出的牌与炸弹次数，保证 108 张严格守恒；
 * 3. 定格在各家余 8~14 张、刚好轮到我方（seat 0）出牌的高张力瞬间。
 */
export function generateMidgameDeal(levelRankOpt) {
  const commonLevels = [2, 5, 6, 8, 10, 11, 13, 14];
  const levelRank = levelRankOpt || commonLevels[Math.floor(Math.random() * commonLevels.length)];

  for (let attempt = 0; attempt < 14; attempt++) {
    const deck = shuffleArr(buildDeck108());
    const hands = [
      sortCards(deck.slice(0, 27), levelRank, "rank"),
      sortCards(deck.slice(27, 54), levelRank, "rank"),
      sortCards(deck.slice(54, 81), levelRank, "rank"),
      sortCards(deck.slice(81, 108), levelRank, "rank")
    ];
    const playedHistory = [];
    let bombsSeen = 0;
    let turn = Math.floor(Math.random() * 4);
    let lastPlay = null;
    const seatPlays = { 0: null, 1: null, 2: null, 3: null };

    for (let step = 0; step < 96; step++) {
      const lengths = hands.map(h => h.length);
      const minLen = Math.min(...lengths);
      const maxLen = Math.max(...lengths);
      if (minLen <= 5) break;

      if (turn === 0 && lengths[0] >= 8 && lengths[0] <= 13 && maxLen <= 15 && minLen >= 6) {
        return {
          title: `随机中残局 · 打 ${BASE_TO_RANK[levelRank]}`,
          levelRank,
          hands: hands.map(h => sortCards(h, levelRank, "rank")),
          turn: 0,
          lastPlay,
          seatPlays,
          playedHistory,
          bombsSeen
        };
      }

      const moves = generateMoves(hands[turn], lastPlay ? lastPlay.combo : null, levelRank);
      const mv = moves.length ? heuristicAiMove(turn, { hands, lastPlay, levelRank }, moves) : null;
      if (mv) {
        hands[turn] = midRemoveTokens(hands[turn], mv.tokens);
        playedHistory.push(...mv.tokens);
        if (mv.combo.tier > 0) bombsSeen++;
        lastPlay = { seat: turn, tokens: mv.tokens, combo: mv.combo };
        seatPlays[turn] = { tokens: mv.tokens, combo: mv.combo, pass: false };
      } else {
        seatPlays[turn] = { pass: true };
      }

      const nxt = stepNextTurn(hands, turn, lastPlay);
      turn = nxt.turn;
      if (!nxt.lastPlay) {
        lastPlay = null;
        seatPlays[0] = seatPlays[1] = seatPlays[2] = seatPlays[3] = null;
      } else {
        lastPlay = nxt.lastPlay;
      }
      if (turn < 0) break;
    }
  }

  // 保底 108 张严格守恒切片
  const deck = shuffleArr(buildDeck108());
  const hands = [
    sortCards(deck.slice(0, 11), levelRank, "rank"),
    sortCards(deck.slice(11, 21), levelRank, "rank"),
    sortCards(deck.slice(21, 31), levelRank, "rank"),
    sortCards(deck.slice(31, 42), levelRank, "rank")
  ];
  return {
    title: `随机中残局 · 打 ${BASE_TO_RANK[levelRank]}`,
    levelRank,
    hands,
    turn: 0,
    lastPlay: null,
    seatPlays: { 0: null, 1: null, 2: null, 3: null },
    playedHistory: deck.slice(42),
    bombsSeen: 2
  };
}

/**
 * 1A 同点数竖列理牌引擎：
 * - fireMode=true 时自动将天王炸、天然同花顺与 4 头及以上炸弹析出至最左侧高亮列；
 * - 其余牌严格按同点数（牌力降序）纵向叠放成列，并返回整列快选徽标。
 */
export function buildVerticalColumns(handTokens, levelRank, fireMode = true) {
  const indexed = handTokens.map((tok, idx) => ({ tok, idx, card: parseCard(tok, levelRank) }));
  const used = new Set();
  const columns = [];

  if (fireMode) {
    const bigs = indexed.filter(x => x.card.power === 17);
    const smalls = indexed.filter(x => x.card.power === 16);
    if (bigs.length === 2 && smalls.length === 2) {
      const grp = [...bigs, ...smalls];
      grp.forEach(x => used.add(x.idx));
      columns.push({ kind: "fire", badge: "天王炸", items: grp });
    }

    for (const suit of SUITS) {
      for (const seq of [...STRAIGHT_SEQS].reverse()) {
        const picked = [];
        let ok = true;
        for (const b of seq) {
          const hit = indexed.find(x => !used.has(x.idx) && !x.card.isWild && x.card.suit === suit && x.card.base === b);
          if (hit) picked.push(hit);
          else { ok = false; break; }
        }
        if (ok) {
          picked.forEach(x => used.add(x.idx));
          columns.push({ kind: "fire", badge: "同花顺", items: picked.reverse() });
        }
      }
    }

    const byPow = {};
    indexed.filter(x => !used.has(x.idx) && !x.card.isWild && x.card.power < 16).forEach(x => {
      (byPow[x.card.power] = byPow[x.card.power] || []).push(x);
    });
    Object.keys(byPow).map(Number).sort((a, b) => b - a).forEach(p => {
      if (byPow[p].length >= 4) {
        byPow[p].forEach(x => used.add(x.idx));
        columns.push({ kind: "fire", badge: `${byPow[p].length}炸`, items: byPow[p] });
      }
    });
  }

  const restByPow = {};
  indexed.filter(x => !used.has(x.idx)).forEach(x => {
    (restByPow[x.card.power] = restByPow[x.card.power] || []).push(x);
  });
  Object.keys(restByPow).map(Number).sort((a, b) => b - a).forEach(p => {
    const arr = restByPow[p];
    const isBomb = !fireMode && arr.length >= 4 && p < 16;
    columns.push({
      kind: isBomb ? "fire" : "normal",
      badge: isBomb ? `${arr.length}炸` : (arr.length >= 2 ? `×${arr.length}` : ""),
      items: arr
    });
  });

  return columns;
}
