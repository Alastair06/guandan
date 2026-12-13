import { BASE_TO_RANK, parseCard } from "./cards.js";
import { analyzeHand27 } from "./analyzer.js";
import { generateMoves } from "./endgame-ai.js";

function sameTeam(a, b) {
  return (a % 2) === (b % 2);
}

/**
 * 开局 1 行战略标尺：基于 27 张最优求解器提炼角色定位、逢人配用法与缺门列表。
 */
export function buildOpeningStrategy(hand27, levelRank) {
  const rep = analyzeHand27(hand27, levelRank);
  const opt = rep.optimalPlan;
  const roleShort = rep.estHands <= 7
    ? "偏主攻"
    : (rep.estHands >= 9 ? (opt.fireCount >= 2 ? "强助攻" : "偏助攻") : "灵活看对家");
  const missText = rep.missingRanks.length ? `缺 ${rep.missingRanks.join("、")} 留意藏炸` : "全门无缺";
  const wildTip = rep.wildCount > 0 ? `｜${opt.wildUsage}` : "";

  return {
    rep,
    roleShort,
    missingRanks: rep.missingRanks,
    line: `${roleShort}（${opt.hands} 手 · ${opt.fireCount} 火）${wildTip}｜${missText}`
  };
}

/**
 * 局中报牌公式轻提醒：仅当某位对手余牌为 6/5/2/1 张且轮到我方出牌时触发。
 */
export function buildLiveReportTip(hands, turn, endgameTable = []) {
  if (turn !== 0) return null;
  const watchOrder = [1, 3];
  for (const seat of watchOrder) {
    const n = hands[seat]?.length || 0;
    if ([1, 2, 5, 6].includes(n)) {
      const row = endgameTable.find(r => r.n === n);
      const seatName = seat === 1 ? "下家" : "上家";
      if (row) {
        return {
          seat,
          seatName,
          n,
          text: `${seatName}报 ${n} 张：${row.play}（禁忌：${row.ban}）`
        };
      }
      return {
        seat,
        seatName,
        n,
        text: `${seatName}报 ${n} 张，留意控牌防偷跑！`
      };
    }
  }
  return null;
}

/**
 * 为「提示」推荐招式附加体系招式标签与大白话理由。
 */
export function formatCoachHintReason({ move, hand, hands, lastPlay, levelRank }) {
  if (!move) {
    if (lastPlay && sameTeam(lastPlay.seat, 0)) {
      return "【助攻让权】对家牌权占优或快冲线，顺势过牌护送对家。";
    }
    return "【忍让蓄力】强压代价偏高，先过牌保留大牌或火力等待时机。";
  }
  if (move.tokens.length === hand.length) {
    return "【一手清光】直接打完剩余手牌，稳稳拿下本轮胜利！";
  }
  const usesWild = move.tokens.some(t => parseCard(t, levelRank).isWild);
  if (move.combo.tier > 0 && usesWild) {
    return `【逢人配组火】出 ${move.combo.label}（${move.tokens.join(" ")}）强力夺权。`;
  }
  const rightCnt = hands[1]?.length || 0;
  if (rightCnt <= 5 && lastPlay && lastPlay.seat === 3) {
    return `【截断传牌】下家仅剩 ${rightCnt} 张，用 ${move.tokens.join(" ")} 顶大截断上家喂牌。`;
  }
  if (!lastPlay && move.combo.type === "single" && hand.length <= 4) {
    const sortedSingles = hand.map(t => parseCard(t, levelRank)).sort((a, b) => b.power - a.power);
    const chosenP = parseCard(move.tokens[0], levelRank).power;
    if (sortedSingles.length >= 2 && chosenP === sortedSingles[1].power && sortedSingles[0].power > sortedSingles[1].power) {
      return `【倒数第二大收官】先出 ${move.tokens[0]} 逼出外张大牌，留最大牌回手带走尾牌。`;
    }
  }
  if (move.combo.tier > 0) {
    return `【控炸拦阻】打出 ${move.combo.label}（${move.tokens.join(" ")}）夺回先手！`;
  }
  if (!lastPlay) {
    return `【紧凑消牌】自由领出 ${move.combo.label}（${move.tokens.join(" ")}），顺畅压缩手数。`;
  }
  return `【顺势压制】用 ${move.tokens.join(" ")}（${move.combo.label}）跟牌接手。`;
}

/**
 * 局末 6 类高频失误自动侦测（最多提炼 2 条最值钱复盘点），直通对应教程/速查条与原地重打。
 */
export function reviewPlayedGame(decisionLog, levelRank, won) {
  if (!Array.isArray(decisionLog) || decisionLog.length === 0) return [];
  const findings = [];
  const seenKind = new Set();

  const pushFinding = (item) => {
    if (seenKind.has(item.kind)) return;
    seenKind.add(item.kind);
    findings.push(item);
  };

  for (const d of decisionLog) {
    const { round, snapIdx, handBefore, handsBefore, lastPlayBefore, chosenTokens, chosenCombo, passed } = d;

    // 1. 逢人配单走或配成小对子浪费
    if (!passed && chosenCombo && chosenCombo.tier === 0 && chosenTokens.length <= 2 && handBefore.length > 4) {
      const hasWild = chosenTokens.some(t => parseCard(t, levelRank).isWild);
      if (hasWild) {
        pushFinding({
          kind: "wild_waste",
          severity: 95,
          round,
          snapIdx,
          title: `第 ${round} 轮 · 逢人配未组火浪费`,
          detail: `你直接将红桃逢人配作为 ${chosenTokens.join(" ")}（${chosenCombo.label}）打出，损失了一张可配同花顺或补炸的百搭关键牌。`,
          ref: { kind: "guide", id: "t1", label: "看逢人配原则" },
          motto: "逢人配优先配同花顺或中小 4 炸，切忌当普通单张、小对打出。"
        });
      }
    }

    // 2. 抢对家牌权（对家领先且余牌<=4，或出>=Q大牌/炸弹时却强压）
    if (!passed && lastPlayBefore && lastPlayBefore.seat === 2 && chosenTokens.length < handBefore.length) {
      const partnerLeft = handsBefore[2]?.length || 0;
      const pHigh = lastPlayBefore.combo.tier > 0 || lastPlayBefore.combo.power >= 12;
      if (partnerLeft <= 4 || pHigh) {
        pushFinding({
          kind: "rob_partner",
          severity: partnerLeft <= 4 ? 92 : 76,
          round,
          snapIdx,
          title: `第 ${round} 轮 · 误抢对家牌权`,
          detail: `对家刚打出 ${lastPlayBefore.tokens.join(" ")}（且对家仅余 ${partnerLeft} 张），此时可顺势过牌护送对家，不必自己压牌抢权。`,
          ref: { kind: "guide", id: "t2", label: "看配合让权教程" },
          motto: "轻易不接对门大牌，对家余牌少且占优时顺势过牌护航。"
        });
      }
    }

    // 3. 下家报 1 放小单
    const rightLeft = handsBefore[1]?.length || 0;
    if (!passed && rightLeft === 1 && chosenCombo && chosenCombo.type === "single" && chosenCombo.power <= 12) {
      const singles = handBefore.map(t => parseCard(t, levelRank)).sort((a, b) => b.power - a.power);
      const hasBiggerSingle = singles.length > 0 && singles[0].power > chosenCombo.power;
      const hasMulti = !lastPlayBefore && generateMoves(handBefore, null, levelRank).some(m => m.tokens.length >= 2);
      if (hasBiggerSingle || hasMulti) {
        pushFinding({
          kind: "feed_one",
          severity: 98,
          round,
          snapIdx,
          title: `第 ${round} 轮 · 下家报 1 放小单`,
          detail: `下家已报 1 张，你却打出小单 ${chosenTokens.join(" ")}；此时应优先出非单牌，或必须从大往小顶高单堵门！`,
          ref: { kind: "endgameRef", n: 1, label: "看报 1 速查" },
          motto: "下家报 1 张绝不放小单，有整牌打整牌，出单必从大往小顶。"
        });
      }
    }

    // 4. 下家报 5/6 送顺风牌
    if (!passed && !lastPlayBefore && (rightLeft === 5 || rightLeft === 6) && chosenCombo) {
      if (rightLeft === 5 && ["straight", "fullhouse"].includes(chosenCombo.type) && chosenCombo.power <= 10) {
        pushFinding({
          kind: "feed_five_six",
          severity: 90,
          round,
          snapIdx,
          title: `第 ${round} 轮 · 下家报 5 慎放 5 张牌`,
          detail: `下家报 5 张极易一手出完顺子或三带二，此时先打 ${chosenTokens.join(" ")}（${chosenCombo.label}）风险较高，宜打对子或光三逼拆。`,
          ref: { kind: "endgameRef", n: 5, label: "看报 5 速查" },
          motto: "对手报 5 慎放顺子与三带二，先出对子或三不带破其整牌。"
        });
      } else if (rightLeft === 6 && chosenCombo.type === "pair" && chosenCombo.power <= 10) {
        pushFinding({
          kind: "feed_five_six",
          severity: 94,
          round,
          snapIdx,
          title: `第 ${round} 轮 · 下家报 6 误出小对`,
          detail: `下家报 6 张大概率藏 4 炸带 1 对或三连对，出小对 ${chosenTokens.join(" ")} 极易被顺走！逢六宜出三不带或控场。`,
          ref: { kind: "endgameRef", n: 6, label: "看报 6 速查" },
          motto: "对手报 6 打死不出小对子，逢六出三不带或坚决拦截。"
        });
      }
    }

    // 5. 残局单牌收官未走倒数第二大
    if (!passed && !lastPlayBefore && chosenCombo && chosenCombo.type === "single" && handBefore.length >= 2 && handBefore.length <= 4) {
      const objs = handBefore.map(t => parseCard(t, levelRank)).sort((a, b) => b.power - a.power);
      const isAllSingles = new Set(objs.map(o => o.power)).size === objs.length;
      if (isAllSingles && objs[0].power > objs[1].power && parseCard(chosenTokens[0], levelRank).power === objs[0].power) {
        const oppMid = [1, 3].some(s => (handsBefore[s] || []).some(t => {
          const p = parseCard(t, levelRank).power;
          return p < objs[0].power && p > objs[1].power;
        }));
        if (oppMid) {
          pushFinding({
            kind: "miss_second_max",
            severity: 88,
            round,
            snapIdx,
            title: `第 ${round} 轮 · 收官未走倒数第二大`,
            detail: `你手握最大单牌 ${objs[0].token} 与次大 ${objs[1].token}，外面仍有中间大牌，先甩天牌后中小单会被反压！应先打 ${objs[1].token} 逼牌。`,
            ref: { kind: "guide", id: "d4", label: "看赛马尾牌模型" },
            motto: "尾牌剩单先出倒数第二大逼出阻张，留天牌稳收最后一手。"
          });
        }
      }
    }

    // 6. 败局中手里有炸弹却放任低余牌对手过关
    if (!won && passed && lastPlayBefore && !sameTeam(lastPlayBefore.seat, 0)) {
      const threatLeft = handsBefore[lastPlayBefore.seat]?.length || 0;
      if (threatLeft <= 6) {
        const availBombs = generateMoves(handBefore, lastPlayBefore.combo, levelRank).filter(m => m.combo.tier > 0);
        if (availBombs.length > 0) {
          const who = lastPlayBefore.seat === 1 ? "下家" : "上家";
          pushFinding({
            kind: "hold_bomb_lose",
            severity: 86,
            round,
            snapIdx,
            title: `第 ${round} 轮 · ${who}报 ${threatLeft} 张未开炸拦截`,
            detail: `${who}打出 ${lastPlayBefore.tokens.join(" ")} 后仅余 ${threatLeft} 张，你手里握有 ${availBombs[0].tokens.join(" ")}（${availBombs[0].combo.label}）却选择了放过，结果被对手冲线。`,
            ref: { kind: "guide", id: "t3", label: "看炸弹时机教程" },
            motto: "对手报 6 张以内且自己手握可压炸弹时果断亮火，切忌把炸烂在手里。"
          });
        }
      }
    }
  }

  const lvDesc = BASE_TO_RANK[levelRank] || "";
  void lvDesc;
  return findings.sort((a, b) => b.severity - a.severity).slice(0, 2);
}
