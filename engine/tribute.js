import { BASE_TO_RANK, parseCard } from "./cards.js";

/**
 * 校验单张牌是否满足进还贡规则的“还贡合法条件”：
 * 牌力 power 必须 <= 10 且非红桃逢人配（自动屏蔽所有级牌、J/Q/K/A 与大小王）。
 */
export function isLegalTributeReturn(token, levelRank) {
  const obj = parseCard(token, levelRank);
  return obj.power <= 10 && !obj.isWild;
}

/** 构造去重后的典型进贡牌池（避免打 A 时重复出现两张黑桃 A）。 */
export function buildTributeReceivePool(levelRank) {
  const lvStr = BASE_TO_RANK[levelRank];
  return Array.from(new Set(["大王", "小王", "♠" + lvStr, "♠A"]));
}

/** 明牌反推受贡信息结论。 */
export function inferTributeMessage(tributeReceived, levelRank) {
  const lvName = BASE_TO_RANK[levelRank];
  const tObj = parseCard(tributeReceived, levelRank);
  if (tributeReceived === "大王") {
    return "对手进贡大王：对手没有双大王抗贡，且此大王已落入你手。";
  }
  if (tributeReceived === "小王") {
    return "对手进贡小王：说明对手手里绝对没有大王。";
  }
  if (tObj.base === levelRank) {
    return `对手进贡级牌 ${lvName}：说明对手手里既无大王也无小王。`;
  }
  if (tObj.base === 14) {
    return `对手进贡 A：说明对手手里无大王、无小王、也无非红桃级牌 ${lvName}。`;
  }
  return "对手手里没有比这张更大的牌（红桃逢人配除外）。";
}

/** 还贡决策牌理诊断。 */
export function diagnoseTributeReturn(token, origHand, levelRank) {
  const obj = parseCard(token, levelRank);
  if (obj.power > 10 || obj.isWild) {
    return {
      legal: false,
      ok: false,
      verdict: "违规还贡：还贡牌牌力不可大于 10（且严禁还级牌及逢人配）。",
      goods: [],
      issues: [`${token} 属于级牌或高于 10 的大牌，按竞赛规则禁止还贡。`],
      better: []
    };
  }

  const objs = origHand.map(c => parseCard(c, levelRank));
  const sameRankCount = objs.filter(o => o.base === obj.base && !o.isWild).length;

  const issues = [];
  const goods = [];

  if (obj.base === 5 || obj.base === 10) {
    issues.push(`你还了 ${obj.rankStr}，5 和 10 是顺子核心枢纽，给对手容易帮对手凑顺子或同花顺。`);
  } else {
    goods.push("避开了 5 和 10 这两个顺子核心枢纽点。");
  }

  if (sameRankCount === 1) {
    issues.push(`你手里只有 1 张 ${obj.rankStr}（孤张），外面有 7 张，还出去易帮对手凑成 4 头炸。`);
  } else if (sameRankCount === 3) {
    goods.push(`拆了 3 张 ${obj.rankStr} 还出 1 张：外面成炸概率极低，且自己保留完整对子不伤结构。`);
  } else if (sameRankCount === 2) {
    goods.push(`你手里有 2 张 ${obj.rankStr}，相对孤单更安全，留意余下的单张能否进顺子。`);
  } else if (sameRankCount >= 4) {
    issues.push(`你手里原本有 ${sameRankCount} 张 ${obj.rankStr} 现成炸弹，拆炸还贡血亏。`);
  }

  if (obj.base <= 4 && sameRankCount === 1) {
    issues.push("新手常见误区是随手扔最小孤单 2/3/4，其实宁可拆多张中间牌（6 至 9）也尽量不扔孤单小牌。");
  }

  const better = [];
  for (let b = 6; b <= 9; b++) {
    if (b === levelRank) continue;
    if (objs.filter(o => o.base === b && !o.isWild).length === 3) {
      better.push(`拆 3 张 ${BASE_TO_RANK[b]} 还 1 张`);
    }
  }

  return {
    legal: true,
    ok: issues.length === 0,
    verdict: issues.length === 0 ? "合理：这是一张很稳健且不资敌的还贡牌。" : "有改进空间：建议留意以下牌理隐患。",
    goods,
    issues,
    better
  };
}
