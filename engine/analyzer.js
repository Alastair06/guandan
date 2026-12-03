import { SUITS, BASE_TO_RANK, STRAIGHT_SEQS, TUBE_SEQS, PLATE_SEQS, parseCard } from "./cards.js";

/**
 * 27 张最优理牌求解器（带剪枝回溯）：
 * 1. 先提取天王炸（如有）；
 * 2. 穷举 0/1/2 张红桃逢人配的高价值用法（同花顺、补多头炸、补顺子/木板/钢板、单走）；
 * 3. 在剩余普通牌上做剪枝回溯，搜索“最少手数 + 保留优质火力 + 减少低点孤单”的参考分组方案。
 */
export function solveOptimalHand27(cards, levelRank) {
  const objs = cards.map((c, idx) => ({ ...parseCard(c, levelRank), _id: idx }));
  const wilds = objs.filter(o => o.isWild);
  const bigJokers = objs.filter(o => o.token === "大王");
  const smallJokers = objs.filter(o => o.token === "小王");
  const regs = objs.filter(o => !o.isWild && o.base <= 14);

  // 王牌固定分组（天王炸优先，否则按大小王成对/单张）
  const jokerGroups = [];
  if (bigJokers.length === 2 && smallJokers.length === 2) {
    jokerGroups.push({
      tokens: [...bigJokers, ...smallJokers].map(x => x.token),
      label: "天王炸",
      type: "jokerbomb",
      tier: 9,
      usesWild: false
    });
  } else {
    if (bigJokers.length === 2) {
      jokerGroups.push({ tokens: bigJokers.map(x => x.token), label: "对子", type: "pair", tier: 0, usesWild: false });
    } else if (bigJokers.length === 1) {
      jokerGroups.push({ tokens: [bigJokers[0].token], label: "单张", type: "single", tier: 0, usesWild: false });
    }
    if (smallJokers.length === 2) {
      jokerGroups.push({ tokens: smallJokers.map(x => x.token), label: "对子", type: "pair", tier: 0, usesWild: false });
    } else if (smallJokers.length === 1) {
      jokerGroups.push({ tokens: [smallJokers[0].token], label: "单张", type: "single", tier: 0, usesWild: false });
    }
  }

  // 在给定剩余普通牌数组上，求解最优组合分组（先拆选顺子/木板/钢板，再对余牌打包炸弹与三带二）
  function solveRegulars(regPool, fixedGroups) {
    const counts = new Array(15).fill(0);
    const buckets = Array.from({ length: 15 }, () => []);
    for (const o of regPool) {
      counts[o.base]++;
      buckets[o.base].push(o);
    }

    // 预筛有价值的顺子/木板/钢板候选，控制回溯分支
    const plateCands = [];
    for (const seq of PLATE_SEQS) {
      if (seq.every(b => counts[b] >= 3 && counts[b] < 4)) plateCands.push(seq);
    }
    const tubeCands = [];
    for (const seq of TUBE_SEQS) {
      if (seq.every(b => counts[b] >= 2 && counts[b] < 4)) tubeCands.push(seq);
    }
    const straightCands = [];
    for (const seq of STRAIGHT_SEQS) {
      if (seq.every(b => counts[b] >= 1)) {
        const singleHits = seq.filter(b => counts[b] === 1).length;
        const bombHits = seq.filter(b => counts[b] >= 4).length;
        // 至少能消 2 张单牌，或拆 1 个炸弹换消 3 张以上单牌（一火保两单边界）
        if ((bombHits === 0 && singleHits >= 2) || (bombHits === 1 && singleHits >= 3)) {
          straightCands.push(seq);
        }
      }
    }

    let bestScore = Infinity;
    let bestLayout = null;
    let nodeBudget = 320;

    function evalLeaf(remCounts, chosen) {
      let hands = fixedGroups.length + chosen.length;
      let fireScore = 0;
      let fireCount = 0;
      let singleCount = 0;
      let lowSinglePenalty = 0;

      for (const fg of fixedGroups) {
        if (fg.tier > 0) {
          fireCount++;
          fireScore += fg.tier >= 4 ? 3.8 : (fg.tier === 3 ? 3.4 : (fg.tier === 2 ? 1.8 : 1.2));
        }
        if (fg.type === "single") {
          singleCount++;
          const p = parseCard(fg.tokens[0], levelRank).power;
          if (p < 13) lowSinglePenalty += 0.25;
        }
      }

      let triples = 0;
      let pairs = 0;
      for (let b = 2; b <= 14; b++) {
        const c = remCounts[b];
        if (c >= 4) {
          hands += 1;
          fireCount += 1;
          fireScore += c >= 6 ? 3.8 : (c === 5 ? 1.8 : 1.2);
        } else if (c === 3) {
          triples++;
        } else if (c === 2) {
          pairs++;
        } else if (c === 1) {
          singleCount++;
          const pow = b === levelRank ? 15 : b;
          if (pow < 12) lowSinglePenalty += 0.28;
        }
      }
      const fh = Math.min(triples, pairs);
      hands += fh + (triples - fh) + (pairs - fh) + singleCount - fixedGroups.filter(g => g.type === "single").length;

      // 综合目标：主指标为最少手数，次指标奖励高阶火力（同花顺/大炸）并惩罚小孤单
      const score = hands * 10 - fireScore * 5.0 + lowSinglePenalty * 2.5;
      if (score < bestScore) {
        bestScore = score;
        bestLayout = {
          remCounts: [...remCounts],
          chosen: chosen.map(x => ({ ...x })),
          hands,
          fireCount,
          singleCount
        };
      }
    }

    function dfs(remCounts, chosen, pIdx, tIdx, sIdx) {
      if (--nodeBudget <= 0) return;
      evalLeaf(remCounts, chosen);

      // 尝试提取钢板
      for (let i = pIdx; i < plateCands.length; i++) {
        const seq = plateCands[i];
        if (seq.every(b => remCounts[b] >= 3 && remCounts[b] < 4)) {
          seq.forEach(b => { remCounts[b] -= 3; });
          chosen.push({ type: "plate", label: "钢板", seq });
          dfs(remCounts, chosen, i + 1, tIdx, sIdx);
          chosen.pop();
          seq.forEach(b => { remCounts[b] += 3; });
        }
      }
      // 尝试提取木板
      for (let i = tIdx; i < tubeCands.length; i++) {
        const seq = tubeCands[i];
        if (seq.every(b => remCounts[b] >= 2 && remCounts[b] < 4)) {
          seq.forEach(b => { remCounts[b] -= 2; });
          chosen.push({ type: "tube", label: "三连对", seq });
          dfs(remCounts, chosen, plateCands.length, i + 1, sIdx);
          chosen.pop();
          seq.forEach(b => { remCounts[b] += 2; });
        }
      }
      // 尝试提取顺子（最多取 3 手顺子防过度拆散）
      if (chosen.filter(x => x.type === "straight").length < 3) {
        for (let i = sIdx; i < straightCands.length; i++) {
          const seq = straightCands[i];
          if (seq.every(b => remCounts[b] >= 1)) {
            seq.forEach(b => { remCounts[b] -= 1; });
            chosen.push({ type: "straight", label: "顺子", seq });
            dfs(remCounts, chosen, plateCands.length, tubeCands.length, i);
            chosen.pop();
            seq.forEach(b => { remCounts[b] += 1; });
          }
        }
      }
    }

    dfs([...counts], [], 0, 0, 0);

    // 将最优布局还原为具体 token 牌组
    const workBuckets = buckets.map(arr => [...arr]);
    const takeN = (b, n) => workBuckets[b].splice(0, n).map(x => x.token);
    const outGroups = [...fixedGroups];

    for (const ch of bestLayout.chosen) {
      if (ch.type === "plate") {
        outGroups.push({ tokens: ch.seq.flatMap(b => takeN(b, 3)), label: "钢板", type: "plate", tier: 0, usesWild: false });
      } else if (ch.type === "tube") {
        outGroups.push({ tokens: ch.seq.flatMap(b => takeN(b, 2)), label: "三连对", type: "tube", tier: 0, usesWild: false });
      } else if (ch.type === "straight") {
        outGroups.push({ tokens: ch.seq.flatMap(b => takeN(b, 1)), label: "顺子", type: "straight", tier: 0, usesWild: false });
      }
    }

    const triList = [];
    const pairList = [];
    const singleList = [];
    for (let b = 2; b <= 14; b++) {
      const n = workBuckets[b].length;
      if (n >= 4) {
        const tierMap = { 4: 1, 5: 2, 6: 4, 7: 5, 8: 6 };
        outGroups.push({
          tokens: takeN(b, n),
          label: `${n}头炸`,
          type: `bomb${n}`,
          tier: tierMap[n] || 7,
          usesWild: false
        });
      } else if (n === 3) {
        triList.push({ b, power: b === levelRank ? 15 : b, tokens: takeN(b, 3) });
      } else if (n === 2) {
        pairList.push({ b, power: b === levelRank ? 15 : b, tokens: takeN(b, 2) });
      } else if (n === 1) {
        singleList.push({ b, power: b === levelRank ? 15 : b, tokens: takeN(b, 1) });
      }
    }

    // 三张优先带最小对子凑三带二
    triList.sort((a, b) => a.power - b.power);
    pairList.sort((a, b) => a.power - b.power);
    while (triList.length > 0 && pairList.length > 0) {
      const tr = triList.shift();
      const pr = pairList.shift();
      outGroups.push({
        tokens: [...tr.tokens, ...pr.tokens],
        label: "三带二",
        type: "fullhouse",
        tier: 0,
        usesWild: false
      });
    }
    for (const tr of triList) {
      outGroups.push({ tokens: tr.tokens, label: "三不带", type: "triple", tier: 0, usesWild: false });
    }
    for (const pr of pairList) {
      outGroups.push({ tokens: pr.tokens, label: "对子", type: "pair", tier: 0, usesWild: false });
    }
    for (const sg of singleList) {
      outGroups.push({ tokens: sg.tokens, label: "单张", type: "single", tier: 0, usesWild: false });
    }

    // 按火力降序、牌数降序排列，方便用户阅读对照
    outGroups.sort((a, b) => (b.tier - a.tier) || (b.tokens.length - a.tokens.length));
    const singleCount = outGroups.filter(g => g.type === "single").length;
    const fireCount = outGroups.filter(g => g.tier > 0).length;
    return { score: bestScore, hands: outGroups.length, fireCount, singleCount, groups: outGroups };
  }

  // 生成天然同花顺与逢人配分配分支
  function buildWildBranches(remRegs, remWilds, accGroups) {
    const results = [];

    if (remWilds.length === 0) {
      // 无剩余配牌：对比“直接求解”与“先抽不重叠天然同花顺再求解”
      results.push(solveRegulars(remRegs, accGroups));

      const bombBases = new Set();
      const cnts = {};
      remRegs.forEach(o => { cnts[o.base] = (cnts[o.base] || 0) + 1; });
      Object.entries(cnts).forEach(([b, c]) => { if (c >= 4) bombBases.add(Number(b)); });

      let pool = [...remRegs];
      const sfGroups = [];
      for (const suit of SUITS) {
        for (const seq of STRAIGHT_SEQS) {
          const picked = [];
          for (const b of seq) {
            const hit = pool.find(o => o.suit === suit && o.base === b && !bombBases.has(o.base) && !picked.includes(o));
            if (hit) picked.push(hit);
          }
          if (picked.length === 5) {
            const pickedSet = new Set(picked);
            pool = pool.filter(o => !pickedSet.has(o));
            sfGroups.push({
              tokens: picked.map(x => x.token),
              label: "同花顺",
              type: "straightflush",
              tier: 3,
              usesWild: false
            });
          }
        }
      }
      if (sfGroups.length > 0) {
        results.push(solveRegulars(pool, [...accGroups, ...sfGroups]));
      }
      return results;
    }

    const w0 = remWilds[0];
    const nextWilds = remWilds.slice(1);
    const triedKeys = new Set();

    const tryBranch = (usedObjs, group) => {
      const usedIds = new Set(usedObjs.map(x => x._id));
      const key = group.type + ":" + [...group.tokens].sort().join(",");
      if (triedKeys.has(key)) return;
      triedKeys.add(key);
      const nextRegs = remRegs.filter(o => !usedIds.has(o._id));
      results.push(...buildWildBranches(nextRegs, nextWilds, [...accGroups, group]));
    };

    // 1. 配同花顺（4 张同花 + 1 配）
    const sfMatches = [];
    for (const suit of SUITS) {
      for (const seq of STRAIGHT_SEQS) {
        const picked = [];
        for (const b of seq) {
          const hit = remRegs.find(o => o.suit === suit && o.base === b && !picked.includes(o));
          if (hit) picked.push(hit);
        }
        if (picked.length === 4) {
          sfMatches.push({ picked, high: seq[0] === 14 ? 5 : seq[4] });
        }
      }
    }
    sfMatches.sort((a, b) => b.high - a.high);
    for (const m of sfMatches.slice(0, 4)) {
      tryBranch(m.picked, {
        tokens: [...m.picked.map(x => x.token), w0.token],
        label: "同花顺",
        type: "straightflush",
        tier: 3,
        usesWild: true
      });
    }

    // 2. 配多头炸（3 张升 4 炸、4 张升 5 炸、5 张升 6 炸）
    const byBase = {};
    remRegs.forEach(o => { (byBase[o.base] = byBase[o.base] || []).push(o); });
    const bombCands = Object.entries(byBase)
      .filter(([, arr]) => arr.length >= 3)
      .sort((a, b) => {
        const pa = Number(a[0]) === levelRank ? 15 : Number(a[0]);
        const pb = Number(b[0]) === levelRank ? 15 : Number(b[0]);
        return (b[1].length === 5 ? 1 : 0) - (a[1].length === 5 ? 1 : 0) || pa - pb;
      });
    for (const [, arr] of bombCands.slice(0, 4)) {
      const n = arr.length + 1;
      const tierMap = { 4: 1, 5: 2, 6: 4, 7: 5, 8: 6 };
      tryBranch(arr, {
        tokens: [...arr.map(x => x.token), w0.token],
        label: `${n}头炸`,
        type: `bomb${n}`,
        tier: tierMap[n] || 7,
        usesWild: true
      });
    }

    // 3. 配杂色顺子补缺（消至少 3 张孤单时极有价值）
    const stMatches = [];
    for (const seq of STRAIGHT_SEQS) {
      const picked = [];
      let singleSaved = 0;
      for (const b of seq) {
        const arr = byBase[b];
        if (arr && arr.length > 0) {
          picked.push(arr[0]);
          if (arr.length === 1) singleSaved++;
        }
      }
      if (picked.length === 4 && singleSaved >= 3) {
        stMatches.push({ picked, singleSaved });
      }
    }
    stMatches.sort((a, b) => b.singleSaved - a.singleSaved);
    for (const m of stMatches.slice(0, 3)) {
      tryBranch(m.picked, {
        tokens: [...m.picked.map(x => x.token), w0.token],
        label: "顺子",
        type: "straight",
        tier: 0,
        usesWild: true
      });
    }

    // 4. 双配同花顺（3 张同花 + 2 配）
    if (remWilds.length >= 2) {
      for (const suit of SUITS) {
        for (const seq of STRAIGHT_SEQS) {
          const picked = [];
          for (const b of seq) {
            const hit = remRegs.find(o => o.suit === suit && o.base === b && !picked.includes(o));
            if (hit) picked.push(hit);
          }
          if (picked.length === 3) {
            const usedIds = new Set(picked.map(x => x._id));
            const grp = {
              tokens: [...picked.map(x => x.token), remWilds[0].token, remWilds[1].token],
              label: "同花顺",
              type: "straightflush",
              tier: 3,
              usesWild: true
            };
            results.push(...buildWildBranches(remRegs.filter(o => !usedIds.has(o._id)), [], [...accGroups, grp]));
            break;
          }
        }
      }
    }

    // 5. 逢人配单走/成对（兜底）
    if (remWilds.length === 2) {
      results.push(...buildWildBranches(remRegs, [], [...accGroups, {
        tokens: [remWilds[0].token, remWilds[1].token],
        label: "对子",
        type: "pair",
        tier: 0,
        usesWild: true
      }]));
    }
    results.push(...buildWildBranches(remRegs, nextWilds, [...accGroups, {
      tokens: [w0.token],
      label: "单张",
      type: "single",
      tier: 0,
      usesWild: true
    }]));

    return results;
  }

  const allPlans = buildWildBranches(regs, wilds, jokerGroups);
  allPlans.sort((a, b) => a.score - b.score);
  const best = allPlans[0];

  const wildGroups = best.groups.filter(g => g.usesWild);
  const wildUsage = wildGroups.length === 0
    ? "本手无红桃逢人配。"
    : wildGroups.map(g => `${g.label}（${g.tokens.join(" ")}）`).join(" + ");

  return {
    hands: best.hands,
    fireCount: best.fireCount,
    singleCount: best.singleCount,
    groups: best.groups,
    wildUsage
  };
}

/**
 * 将用户手工理牌分组与求解器参考方案逐项对照，产出实战纠偏建议。
 */
export function compareUserPlan(userGroups, remainingTokens, optimalPlan, levelRank) {
  const insights = [];
  if (remainingTokens.length > 0) {
    insights.push(`当前还有 ${remainingTokens.length} 张牌未归组，可先全部理完再与参考方案（${optimalPlan.hands} 手）完整对照。`);
    return { complete: false, handDelta: null, insights };
  }

  const userHands = userGroups.length;
  const userFire = userGroups.filter(g => g.tier > 0).length;
  const userSingles = userGroups.filter(g => g.tokens.length === 1).length;
  const handDelta = userHands - optimalPlan.hands;

  if (handDelta <= 0) {
    insights.push(`手数控制出色：你理出 ${userHands} 手，达到甚至优于参考方案（${optimalPlan.hands} 手）。`);
  } else {
    insights.push(`手数可再压缩：你理出 ${userHands} 手，参考方案仅需 ${optimalPlan.hands} 手（少 ${handDelta} 轮）。`);
  }

  const singleDelta = userSingles - optimalPlan.singleCount;
  if (singleDelta > 0) {
    insights.push(`你的摆法多出 ${singleDelta} 张孤单（${userSingles} 张 vs 参考 ${optimalPlan.singleCount} 张），建议优先用顺子或三带二消化小单。`);
  }

  const optHasSf = optimalPlan.groups.some(g => g.type === "straightflush");
  const userHasSf = userGroups.some(g => g.label === "同花顺");
  if (optHasSf && !userHasSf) {
    insights.push("漏掉了高价值同花顺：参考方案组出了同花顺（压 5 炸且消散牌），建议复查同花底子。");
  }

  const optWildUses = optimalPlan.groups.filter(g => g.usesWild);
  if (optWildUses.length > 0) {
    const userWildSingle = userGroups.some(g => g.tokens.length === 1 && parseCard(g.tokens[0], levelRank).isWild);
    if (userWildSingle) {
      insights.push("逢人配被单走了（百搭单走算白搭），参考方案将其用于：" + optimalPlan.wildUsage + "。");
    } else if (userFire < optimalPlan.fireCount && handDelta > 0) {
      insights.push(`火力略弱（你 ${userFire} 火 vs 参考 ${optimalPlan.fireCount} 火），可对照参考方案的逢人配用法：${optimalPlan.wildUsage}。`);
    }
  }

  return { complete: true, handDelta, userHands, userFire, userSingles, insights };
}

/**
 * 对 27 张起手手牌开展客观牌理诊断：
 * 1. 识别天王炸及所有天然炸弹；
 * 2. 不重叠提取天然同花顺，且禁止同一张牌在炸弹与同花顺间重复计火；
 * 3. 调用 solveOptimalHand27 给出参考最优分组方案、精确手数、主/助攻定位与逢人配建议。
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

  const optimalPlan = solveOptimalHand27(cards, levelRank);
  const estHands = optimalPlan.hands;

  const missingRanks = [];
  for (let b = 2; b <= 14; b++) {
    if (!objs.some(o => o.base === b)) missingRanks.push(BASE_TO_RANK[b]);
  }

  const fireCount = optimalPlan.fireCount;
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
    wildAdvice = `参考最优配法：${optimalPlan.wildUsage}。`;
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
    wildAdvice,
    optimalPlan
  };
}
