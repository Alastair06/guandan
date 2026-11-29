import { SUITS, RANKS, STRAIGHT_SEQS, TUBE_SEQS, PLATE_SEQS, parseCard } from "./cards.js";

/** 判定不带逢人配的纯牌型。 */
export function parseComboNoWild(objs) {
  const n = objs.length;
  if (n === 0) return null;
  const powers = objs.map(o => o.power).sort((a, b) => a - b);
  const counts = {};
  powers.forEach(p => { counts[p] = (counts[p] || 0) + 1; });
  const uniq = Object.keys(counts).map(Number).sort((a, b) => a - b);
  const vals = Object.values(counts).sort((a, b) => b - a);

  if (n === 4 && counts[17] === 2 && counts[16] === 2) {
    return { type: "jokerbomb", tier: 9, power: 99, label: "天王炸" };
  }
  if (n === 1) return { type: "single", tier: 0, power: powers[0], label: "单张" };
  if (n === 2 && uniq.length === 1) return { type: "pair", tier: 0, power: powers[0], label: "对子" };
  if (n === 3 && uniq.length === 1 && powers[0] < 16) return { type: "triple", tier: 0, power: powers[0], label: "三不带" };
  if (n >= 4 && uniq.length === 1 && powers[0] < 16) {
    const tierMap = { 4: 1, 5: 2, 6: 4, 7: 5, 8: 6, 9: 7, 10: 8 };
    return { type: "bomb" + n, tier: tierMap[n] || 8, power: powers[0], label: `${n}头炸` };
  }
  if (n === 5 && vals[0] === 3 && vals[1] === 2) {
    const triP = Number(Object.keys(counts).find(k => counts[k] === 3));
    const pairP = Number(Object.keys(counts).find(k => counts[k] === 2));
    // 竞技规则：三带二不可带双王
    if (triP < 16 && pairP < 16) return { type: "fullhouse", tier: 0, power: triP, label: "三带二" };
  }
  if (n === 5 && objs.every(o => o.base <= 14)) {
    const bases = objs.map(o => o.base).sort((a, b) => a - b);
    const sameSuit = objs.every(o => o.suit === objs[0].suit);
    let high = 0;
    if (bases.join(",") === "2,3,4,5,14") high = 5;
    else if (new Set(bases).size === 5 && bases[4] - bases[0] === 4) high = bases[4];
    if (high > 0) {
      return sameSuit
        ? { type: "straightflush", tier: 3, power: high, label: "同花顺" }
        : { type: "straight", tier: 0, power: high, label: "顺子" };
    }
  }
  if (n === 6 && objs.every(o => o.base <= 14)) {
    const bCnt = {};
    objs.forEach(o => { bCnt[o.base] = (bCnt[o.base] || 0) + 1; });
    const bKeys = Object.keys(bCnt).map(Number).sort((a, b) => a - b);
    if (bKeys.length === 3 && bKeys.every(k => bCnt[k] === 2)) {
      if (bKeys.join(",") === "2,3,14") return { type: "tube", tier: 0, power: 3, label: "三连对" };
      if (bKeys[2] - bKeys[0] === 2) return { type: "tube", tier: 0, power: bKeys[2], label: "三连对" };
    }
    if (bKeys.length === 2 && bKeys.every(k => bCnt[k] === 3)) {
      if (bKeys.join(",") === "2,14") return { type: "plate", tier: 0, power: 2, label: "钢板" };
      if (bKeys[1] - bKeys[0] === 1) return { type: "plate", tier: 0, power: bKeys[1], label: "钢板" };
    }
  }
  return null;
}

export function betterCombo(a, b) {
  if (!b) return true;
  if (a.tier !== b.tier) return a.tier > b.tier;
  return a.power > b.power;
}

/**
 * 识别任意 0/1/2 张逢人配组合；
 * 双配支持不同点数补足 4~10 头炸、杂色/同花顺、三带二、木板与钢板。
 */
export function parseCombo(tokens, levelRank) {
  const objs = tokens.map(t => parseCard(t, levelRank));
  const wilds = objs.filter(o => o.isWild);
  if (wilds.length === 0) return parseComboNoWild(objs);

  const regs = objs.filter(o => !o.isWild);
  let best = parseComboNoWild(objs);
  const n = tokens.length;

  if (wilds.length === 1) {
    for (const s of SUITS) {
      for (const r of RANKS) {
        const c = parseComboNoWild([...regs, parseCard(s + r, levelRank)]);
        if (c && betterCombo(c, best)) best = c;
      }
    }
    return best;
  }

  if (wilds.length === 2) {
    if (regs.length === 0) return { type: "pair", tier: 0, power: 15, label: "对子" };
    if (regs.every(o => o.power < 16 && o.power === regs[0].power)) {
      if (n === 3) {
        const cand = { type: "triple", tier: 0, power: regs[0].power, label: "三不带" };
        if (betterCombo(cand, best)) best = cand;
      } else if (n >= 4) {
        const tierMap = { 4: 1, 5: 2, 6: 4, 7: 5, 8: 6, 9: 7, 10: 8 };
        const cand = { type: "bomb" + n, tier: tierMap[n] || 8, power: regs[0].power, label: `${n}头炸` };
        if (betterCombo(cand, best)) best = cand;
      }
    }

    if (n === 5 && regs.every(o => o.base <= 14)) {
      const bases = regs.map(o => o.base);
      const sameSuit = regs.every(o => o.suit === regs[0].suit);
      if (new Set(bases).size === 3) {
        for (const seq of STRAIGHT_SEQS) {
          if (bases.every(b => seq.includes(b))) {
            const high = seq[0] === 14 ? 5 : seq[4];
            const cand = sameSuit
              ? { type: "straightflush", tier: 3, power: high, label: "同花顺" }
              : { type: "straight", tier: 0, power: high, label: "顺子" };
            if (betterCombo(cand, best)) best = cand;
          }
        }
      }
      const pCnt = {};
      regs.forEach(o => { pCnt[o.power] = (pCnt[o.power] || 0) + 1; });
      const pKeys = Object.keys(pCnt).map(Number).sort((a, b) => b - a);
      if (pKeys.length === 2 && pKeys.every(k => k < 16)) {
        // 两张逢人配可将较小对子或大单直接补成较大点数的三张
        const triPower = pKeys[0];
        const cand = { type: "fullhouse", tier: 0, power: triPower, label: "三带二" };
        if (betterCombo(cand, best)) best = cand;
      }
    }

    if (n === 6 && regs.every(o => o.base <= 14)) {
      const bCnt = {};
      regs.forEach(o => { bCnt[o.base] = (bCnt[o.base] || 0) + 1; });
      for (const seq of TUBE_SEQS) {
        if (Object.keys(bCnt).every(b => seq.includes(Number(b)) && bCnt[b] <= 2)) {
          const high = seq[0] === 14 ? 3 : seq[2];
          const cand = { type: "tube", tier: 0, power: high, label: "三连对" };
          if (betterCombo(cand, best)) best = cand;
        }
      }
      for (const seq of PLATE_SEQS) {
        if (Object.keys(bCnt).every(b => seq.includes(Number(b)) && bCnt[b] <= 3)) {
          const high = seq[0] === 14 ? 2 : seq[1];
          const cand = { type: "plate", tier: 0, power: high, label: "钢板" };
          if (betterCombo(cand, best)) best = cand;
        }
      }
    }
  }
  return best;
}

/** 判断新出牌型是否能压过场上前一手牌。 */
export function canBeat(playCombo, prevCombo) {
  if (!playCombo) return false;
  if (!prevCombo) return true;
  if (playCombo.tier > 0) {
    if (prevCombo.tier === 0) return true;
    if (playCombo.tier !== prevCombo.tier) return playCombo.tier > prevCombo.tier;
    return playCombo.power > prevCombo.power;
  }
  if (prevCombo.tier > 0) return false;
  return playCombo.type === prevCombo.type && playCombo.power > prevCombo.power;
}
