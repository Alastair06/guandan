import { SUITS, BASE_TO_RANK, STRAIGHT_SEQS, TUBE_SEQS, PLATE_SEQS, parseCard } from "./cards.js";

/**
 * 对 27 张起手手牌开展客观牌理诊断：
 * 1. 识别天王炸及所有天然炸弹；
 * 2. 不重叠提取天然同花顺，且禁止同一张牌在炸弹与同花顺间重复计火；
 * 3. 手数估算包含顺子、木板、钢板消元，并给出主/助攻定位与逢人配建议。
 */
export function analyzeHand27(cards, levelRank) {
  const objs = cards.map(c => parseCard(c, levelRank));
  const wilds = objs.filter(o => o.isWild);
  const bigJokers = objs.filter(o => o.token === "大王").length;
  const smallJokers = objs.filter(o => o.token === "小王").length;
  const nonWildLevels = objs.filter(o => !o.isWild && o.base === levelRank).length;

  const natBombs = [];
  const bombBases = new Set();
  if (bigJokers === 2 && smallJokers === 2) {
    natBombs.push("天王炸");
  }

  const byBase = {};
  objs.filter(o => o.base <= 14 && !o.isWild).forEach(o => {
    (byBase[o.base] = byBase[o.base] || []).push(o);
  });

  const triples = [];
  Object.entries(byBase).forEach(([b, arr]) => {
    const r = BASE_TO_RANK[Number(b)];
    if (arr.length >= 4) {
      natBombs.push(`${arr.length}个${r}`);
      bombBases.add(Number(b));
    } else if (arr.length === 3) {
      triples.push({ base: Number(b), rank: r, power: arr[0].power });
    }
  });

  // 不重叠提取天然同花顺，且优先保留已成炸的点数不重复拆计
  const natSF = [];
  const wildSF = [];
  const usedSfTokens = new Set();
  for (const suit of SUITS) {
    const avail = new Set(
      objs.filter(o => !o.isWild && o.suit === suit && o.base <= 14 && !bombBases.has(o.base)).map(o => o.base)
    );
    for (const seq of STRAIGHT_SEQS) {
      if (seq.every(b => avail.has(b) && !usedSfTokens.has(suit + b))) {
        natSF.push(suit + seq.map(b => BASE_TO_RANK[b]).join("-"));
        seq.forEach(b => usedSfTokens.add(suit + b));
      }
    }
  }

  if (wilds.length >= 1) {
    for (const suit of SUITS) {
      const avail = new Set(
        objs.filter(o => !o.isWild && o.suit === suit && o.base <= 14).map(o => o.base)
      );
      for (const seq of STRAIGHT_SEQS) {
        const hit = seq.filter(b => avail.has(b)).length;
        if (hit === 4 || (hit === 3 && wilds.length >= 2)) {
          wildSF.push(suit + seq.map(b => BASE_TO_RANK[b]).join("-"));
        }
      }
    }
  }

  // 含顺子、木板、钢板的贪心手数估算（取钢板整打与拆夯两种方案最小值）
  function estimateFromCounts(usePlates) {
    const rem = {};
    for (let b = 2; b <= 14; b++) rem[b] = 0;
    objs.filter(o => o.base <= 14 && !o.isWild).forEach(o => { rem[o.base]++; });

    let hands = 0;
    if (bigJokers === 2 && smallJokers === 2) {
      hands += 1;
    } else {
      hands += (bigJokers > 0 ? 1 : 0) + (smallJokers > 0 ? 1 : 0);
    }

    for (let b = 2; b <= 14; b++) {
      if (rem[b] >= 4) {
        hands += 1;
        rem[b] = 0;
      }
    }
    if (usePlates) {
      for (const seq of PLATE_SEQS) {
        if (seq.every(b => rem[b] === 3)) {
          hands += 1;
          seq.forEach(b => { rem[b] -= 3; });
        }
      }
    }
    for (const seq of TUBE_SEQS) {
      if (seq.every(b => rem[b] === 2)) {
        hands += 1;
        seq.forEach(b => { rem[b] -= 2; });
      }
    }
    for (const seq of STRAIGHT_SEQS) {
      if (seq.every(b => rem[b] >= 1) && seq.filter(b => rem[b] === 1).length >= 3) {
        hands += 1;
        seq.forEach(b => { rem[b] -= 1; });
      }
    }

    let triplesL = 0;
    let pairsL = 0;
    let singlesL = 0;
    for (let b = 2; b <= 14; b++) {
      if (rem[b] === 3) triplesL++;
      else if (rem[b] === 2) pairsL++;
      else if (rem[b] === 1) singlesL++;
    }
    const fh = Math.min(triplesL, pairsL);
    hands += fh + (triplesL - fh) + (pairsL - fh) + singlesL;
    if (wilds.length > 0) hands = Math.max(4, hands - wilds.length);
    return hands;
  }
  const estHands = Math.min(estimateFromCounts(true), estimateFromCounts(false));

  const missingRanks = [];
  for (let b = 2; b <= 14; b++) {
    if (!objs.some(o => o.base === b)) missingRanks.push(BASE_TO_RANK[b]);
  }

  const fireCount = natBombs.length + natSF.length + (wilds.length > 0 && (wildSF.length > 0 || triples.length > 0) ? 1 : 0);
  let role = "灵活定位（约 8 手，看前两圈对家动向定攻守）";
  if (estHands <= 7 && (fireCount >= 1 || bigJokers + nonWildLevels >= 2)) {
    role = "偏向主攻（手数较紧凑且控张较足，可主动抢权争头游）";
  } else if (estHands >= 9) {
    role = fireCount >= 2
      ? "偏向强助攻（手数偏多但火力足，适合控场、顶下家、保对家）"
      : "偏向助攻（手数偏多，优先顶下家、不抢对家牌权）";
  }

  let wildAdvice = "本手无红桃逢人配。";
  if (wilds.length > 0) {
    if (wildSF.length > 0) {
      wildAdvice = `手握 ${wilds.length} 张逢人配，优先配同花顺：${wildSF.slice(0, 2).join(" 或 ")}（压 5 炸且高效消散牌）。`;
    } else if (triples.length > 0) {
      triples.sort((a, b) => a.power - b.power);
      wildAdvice = `手握 ${wilds.length} 张逢人配，无现成同花底子，遵循“配中小不配大”，优先配 3 个 ${triples[0].rank} 成 4 头炸。`;
    } else {
      wildAdvice = `手握 ${wilds.length} 张逢人配，建议补顺子或木板断张，切忌把两张配牌浪费在“破二炸”。`;
    }
  }

  return {
    wildCount: wilds.length,
    bigJokers,
    smallJokers,
    nonWildLevels,
    natBombs,
    natSF,
    wildSF,
    missingRanks,
    estHands,
    role,
    wildAdvice
  };
}
