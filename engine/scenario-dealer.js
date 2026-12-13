import { BASE_TO_RANK, buildDeck108, shuffleArr, parseCard, sortCards } from "./cards.js";
import { analyzeHand27 } from "./analyzer.js";
import { buildTributeReceivePool, inferTributeMessage } from "./tribute.js";

export const SCENARIO_DEFS = [
  { key: "random", label: "标准随机（27 张）" },
  { key: "tribute", label: "进还贡开局（27 张）" },
  { key: "wild", label: "逢人配专场（27 张）" },
  { key: "assist", label: "弱牌助攻（27 张）" },
  { key: "ace", label: "打 A 冲关（27 张）" },
  { key: "classic", label: "精选残局（20 关）" }
];

const COMMON_LEVELS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

function dealFour27(levelRank) {
  const deck = shuffleArr(buildDeck108());
  return [
    sortCards(deck.slice(0, 27), levelRank, "rank"),
    sortCards(deck.slice(27, 54), levelRank, "rank"),
    sortCards(deck.slice(54, 81), levelRank, "rank"),
    sortCards(deck.slice(81, 108), levelRank, "rank")
  ];
}

function swapCardBetweenSeats(hands, fromSeat, fromIdx, toSeat, toIdx) {
  const tmp = hands[fromSeat][fromIdx];
  hands[fromSeat][fromIdx] = hands[toSeat][toIdx];
  hands[toSeat][toIdx] = tmp;
}

/**
 * 生成五大 27 张实战发牌场景（均严格基于标准 108 张真实洗牌守恒）：
 * - random: 标准随机 4x27
 * - ace: 锁定打 A，双上过 A 口径
 * - wild: 保证我方起手持有 1~2 张红桃逢人配
 * - assist: 我方偏散、对家偏强，演练助攻护航
 * - tribute: 我方受下家进贡后需先点选还贡牌（<=10），还贡后手持 27 张真打到底
 */
export function generateScenarioDeal(scenarioKey = "random", levelRankOpt = null) {
  const key = ["random", "tribute", "wild", "assist", "ace"].includes(scenarioKey) ? scenarioKey : "random";
  const levelRank = key === "ace"
    ? 14
    : (levelRankOpt || COMMON_LEVELS[Math.floor(Math.random() * COMMON_LEVELS.length)]);
  const lvName = BASE_TO_RANK[levelRank] || String(levelRank);
  const winType = key === "ace" ? "team_double" : "team_first";

  if (key === "wild") {
    const hands = dealFour27(levelRank);
    const wildToken = "♥" + lvName;
    let myWilds = hands[0].filter(t => t === wildToken).length;
    if (myWilds === 0) {
      // 从其他家精确置换 1 张红桃逢人配到我方手里（保持 108 张严格守恒）
      for (let s = 1; s < 4; s++) {
        const wIdx = hands[s].indexOf(wildToken);
        if (wIdx >= 0) {
          const giveIdx = hands[0].findIndex(t => {
            const o = parseCard(t, levelRank);
            return !o.isWild && o.power <= 10;
          });
          swapCardBetweenSeats(hands, s, wIdx, 0, giveIdx >= 0 ? giveIdx : 0);
          break;
        }
      }
    }
    return {
      scenarioKey: key,
      title: `逢人配专场 · 打 ${lvName}`,
      levelRank,
      winType,
      hands: hands.map(h => sortCards(h, levelRank, "rank")),
      tributePending: false,
      tributeReceived: null,
      tributeInfer: ""
    };
  }

  if (key === "assist") {
    let bestHands = null;
    let bestGap = -Infinity;
    for (let i = 0; i < 18; i++) {
      const hands = dealFour27(levelRank);
      const r0 = analyzeHand27(hands[0], levelRank);
      const r2 = analyzeHand27(hands[2], levelRank);
      const gap = (r0.estHands - r2.estHands) + (r2.optimalPlan.fireCount - r0.optimalPlan.fireCount) * 2.2;
      if (gap > bestGap) {
        bestGap = gap;
        bestHands = hands;
      }
      if (r0.estHands >= 9 && r2.estHands <= 7 && r2.optimalPlan.fireCount >= 1) break;
    }
    return {
      scenarioKey: key,
      title: `弱牌助攻专场 · 打 ${lvName}`,
      levelRank,
      winType,
      hands: bestHands.map(h => sortCards(h, levelRank, "rank")),
      tributePending: false,
      tributeReceived: null,
      tributeInfer: ""
    };
  }

  if (key === "tribute") {
    const hands = dealFour27(levelRank);
    const pool = buildTributeReceivePool(levelRank);
    // 确保下家（seat 1）手中确有一张典型大牌进贡给 seat 0；若无则从 seat 3 置换
    let tribIdx = -1;
    for (const candidate of pool) {
      tribIdx = hands[1].indexOf(candidate);
      if (tribIdx >= 0) break;
    }
    if (tribIdx < 0) {
      for (const candidate of pool) {
        const s3Idx = hands[3].indexOf(candidate);
        if (s3Idx >= 0) {
          const giveIdx = hands[1].findIndex(t => parseCard(t, levelRank).power <= 10);
          swapCardBetweenSeats(hands, 3, s3Idx, 1, giveIdx >= 0 ? giveIdx : 0);
          tribIdx = giveIdx >= 0 ? giveIdx : 0;
          break;
        }
      }
    }
    // 若两张大王等全在 seat 0/2，则取 seat 1 当前最大非逢人配牌作为进贡牌
    if (tribIdx < 0) {
      let maxP = -1;
      hands[1].forEach((t, idx) => {
        const o = parseCard(t, levelRank);
        if (!o.isWild && o.power > maxP) {
          maxP = o.power;
          tribIdx = idx;
        }
      });
    }

    const tributeReceived = hands[1].splice(tribIdx, 1)[0];
    hands[0].push(tributeReceived);
    return {
      scenarioKey: key,
      title: `进还贡开局 · 打 ${lvName}`,
      levelRank,
      winType,
      hands: hands.map(h => sortCards(h, levelRank, "rank")),
      tributePending: true,
      tributeReceived,
      tributeInfer: inferTributeMessage(tributeReceived, levelRank)
    };
  }

  const hands = dealFour27(levelRank);
  return {
    scenarioKey: key,
    title: key === "ace" ? "打 A 冲关 · 双上过 A" : `标准随机 · 打 ${lvName}`,
    levelRank,
    winType,
    hands,
    tributePending: false,
    tributeReceived: null,
    tributeInfer: ""
  };
}
