import { SUITS, STRAIGHT_SEQS, TUBE_SEQS, PLATE_SEQS, parseCard } from "./cards.js";
import { parseCombo, canBeat } from "./combos.js";

/**
 * 为残局对战生成全部合法可出走法（已支持 0、1、2 张红桃逢人配参与组牌）。
 */
export function generateMoves(handTokens, prevCombo, levelRank) {
  const objs = handTokens.map(t => parseCard(t, levelRank));
  const wilds = objs.filter(o => o.isWild);
  const regs = objs.filter(o => !o.isWild);
  const moves = [];

  const addMove = (tokens) => {
    const combo = parseCombo(tokens, levelRank);
    if (combo && canBeat(combo, prevCombo)) {
      moves.push({ tokens, combo });
    }
  };

  // 按 power 分组（单、对、三、炸）
  const byPower = {};
  regs.forEach(o => { (byPower[o.power] = byPower[o.power] || []).push(o); });
  const powKeys = Object.keys(byPower).map(Number).sort((a, b) => a - b);

  for (const p of powKeys) {
    const grp = byPower[p];
    addMove([grp[0].token]);
    if (grp.length >= 2) addMove(grp.slice(0, 2).map(x => x.token));
    if (grp.length >= 3 && grp[0].power < 16) addMove(grp.slice(0, 3).map(x => x.token));
    for (let k = 4; k <= grp.length; k++) {
      if (grp[0].power < 16) addMove(grp.slice(0, k).map(x => x.token));
    }
    if (wilds.length >= 1 && grp[0].power < 16) {
      addMove([grp[0].token, wilds[0].token]);
      if (grp.length >= 2) addMove([...grp.slice(0, 2).map(x => x.token), wilds[0].token]);
      for (let k = 3; k <= grp.length; k++) {
        addMove([...grp.slice(0, k).map(x => x.token), wilds[0].token]);
      }
      if (wilds.length >= 2) {
        addMove([grp[0].token, wilds[0].token, wilds[1].token]);
        for (let k = 2; k <= grp.length; k++) {
          addMove([...grp.slice(0, k).map(x => x.token), wilds[0].token, wilds[1].token]);
        }
      }
    }
  }

  if (wilds.length >= 1) addMove([wilds[0].token]);
  if (wilds.length >= 2) addMove([wilds[0].token, wilds[1].token]);

  // 天王炸
  if ((byPower[17]?.length || 0) === 2 && (byPower[16]?.length || 0) === 2) {
    addMove([...byPower[17].map(x => x.token), ...byPower[16].map(x => x.token)]);
  }

  // 三带二（含逢人配）
  const triples = powKeys.filter(p => p < 16 && byPower[p].length >= 3).map(p => byPower[p].slice(0, 3));
  const pairs = powKeys.filter(p => p < 16 && byPower[p].length >= 2).map(p => byPower[p].slice(0, 2));
  for (const tr of triples) {
    for (const pr of pairs) {
      if (pr[0].power !== tr[0].power) {
        addMove([...tr.map(x => x.token), ...pr.map(x => x.token)]);
      }
    }
    if (wilds.length >= 1) {
      for (const p of powKeys) {
        if (p < 16 && p !== tr[0].power) {
          addMove([...tr.map(x => x.token), byPower[p][0].token, wilds[0].token]);
        }
      }
    }
  }
  if (wilds.length >= 1) {
    for (const pA of powKeys) {
      if (pA >= 16 || byPower[pA].length < 2) continue;
      for (const pB of powKeys) {
        if (pB >= 16 || pB === pA) continue;
        if (byPower[pB].length >= 2) {
          addMove([...byPower[pA].slice(0, 2).map(x => x.token), wilds[0].token, ...byPower[pB].slice(0, 2).map(x => x.token)]);
        }
        if (wilds.length >= 2) {
          addMove([...byPower[pA].slice(0, 2).map(x => x.token), byPower[pB][0].token, wilds[0].token, wilds[1].token]);
        }
      }
    }
  }

  // 按点数分组（顺子、同花顺、木板、钢板）
  const byBase = {};
  regs.filter(o => o.base <= 14).forEach(o => { (byBase[o.base] = byBase[o.base] || []).push(o); });

  for (const seq of STRAIGHT_SEQS) {
    for (const suit of SUITS) {
      const sf = [];
      let miss = 0;
      for (const b of seq) {
        const hit = (byBase[b] || []).find(o => o.suit === suit);
        if (hit) sf.push(hit.token);
        else miss++;
      }
      if (miss === 0) addMove(sf);
      else if (miss <= wilds.length) addMove([...sf, ...wilds.slice(0, miss).map(w => w.token)]);
    }
    const st = [];
    let miss = 0;
    for (const b of seq) {
      const hit = (byBase[b] || [])[0];
      if (hit) st.push(hit.token);
      else miss++;
    }
    if (miss === 0) addMove(st);
    else if (miss <= wilds.length) addMove([...st, ...wilds.slice(0, miss).map(w => w.token)]);
  }

  for (const seq of TUBE_SEQS) {
    const tb = [];
    let miss = 0;
    for (const b of seq) {
      const arr = byBase[b] || [];
      const take = Math.min(2, arr.length);
      for (let i = 0; i < take; i++) tb.push(arr[i].token);
      miss += (2 - take);
    }
    if (miss <= wilds.length) addMove([...tb, ...wilds.slice(0, miss).map(w => w.token)]);
  }

  for (const seq of PLATE_SEQS) {
    const pl = [];
    let miss = 0;
    for (const b of seq) {
      const arr = byBase[b] || [];
      const take = Math.min(3, arr.length);
      for (let i = 0; i < take; i++) pl.push(arr[i].token);
      miss += (3 - take);
    }
    if (miss <= wilds.length) addMove([...pl, ...wilds.slice(0, miss).map(w => w.token)]);
  }

  const seen = new Set();
  return moves.filter(m => {
    const k = [...m.tokens].sort().join("|");
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function removeTokensFromHand(hand, tokens) {
  const rem = [...hand];
  for (const t of tokens) {
    const idx = rem.indexOf(t);
    if (idx >= 0) rem.splice(idx, 1);
  }
  return rem;
}

function isSameTeam(a, b) {
  return (a % 2) === (b % 2);
}

/** 快速评估一手牌的近似剩余轮次与控场强度（用于搜索叶节点估值）。 */
function evalHandStrength(hand, levelRank) {
  if (hand.length === 0) return { turns: 0, control: 0 };
  const objs = hand.map(t => parseCard(t, levelRank));
  const counts = {};
  let control = 0;
  for (const o of objs) {
    counts[o.power] = (counts[o.power] || 0) + 1;
    if (o.power === 17) control += 3.5;
    else if (o.power === 16) control += 2.5;
    else if (o.power === 15) control += o.isWild ? 3.2 : 1.8;
    else if (o.power === 14) control += 0.9;
  }
  let bombs = 0;
  let triples = 0;
  let pairs = 0;
  let singles = 0;
  for (const [pStr, c] of Object.entries(counts)) {
    const p = Number(pStr);
    if (c >= 4 && p < 16) {
      bombs++;
      control += c >= 5 ? 6.5 : 4.5;
    } else if (c === 3) triples++;
    else if (c === 2) pairs++;
    else singles++;
  }
  const fh = Math.min(triples, pairs);
  const turns = bombs + fh + (triples - fh) + (pairs - fh) + singles;
  return { turns, control };
}

/** 静态局面估值：正分偏向 0&2 阵营（我方），负分偏向 1&3 阵营（对手）。 */
function evaluateState(hands, turn, lastPlay, levelRank) {
  const h0 = evalHandStrength(hands[0], levelRank);
  const h1 = evalHandStrength(hands[1], levelRank);
  const h2 = evalHandStrength(hands[2], levelRank);
  const h3 = evalHandStrength(hands[3], levelRank);

  // 最小手数代表冲头游潜力，总张数代表团队厚度
  const teamMinTurns = Math.min(
    hands[0].length > 0 ? h0.turns : 99,
    hands[2].length > 0 ? h2.turns : 99
  );
  const oppMinTurns = Math.min(
    hands[1].length > 0 ? h1.turns : 99,
    hands[3].length > 0 ? h3.turns : 99
  );

  let score = (oppMinTurns - teamMinTurns) * 14;
  score += ((hands[1].length + hands[3].length) - (hands[0].length + hands[2].length)) * 2.2;
  score += ((h0.control + h2.control) - (h1.control + h3.control)) * 1.8;

  // 牌权优势加分
  const leader = lastPlay ? lastPlay.seat : turn;
  score += isSameTeam(leader, 0) ? 4.5 : -4.5;
  return score;
}

/** 搜索中的候选走法排序与剪枝（保留最具战术价值的走法）。 */
function orderCandidateMoves(moves, hand, lastPlay, seat) {
  const winMv = moves.find(m => m.tokens.length === hand.length);
  if (winMv) return [winMv];

  const isLead = !lastPlay;
  const sorted = [...moves].sort((a, b) => {
    if (isLead) {
      // 领出时优先多张牌、非炸弹、适中牌力
      if ((a.combo.tier > 0) !== (b.combo.tier > 0)) return a.combo.tier - b.combo.tier;
      if (b.tokens.length !== a.tokens.length) return b.tokens.length - a.tokens.length;
      return a.combo.power - b.combo.power;
    }
    // 跟牌时优先用最小非炸弹压制，其次小炸弹
    if (a.combo.tier !== b.combo.tier) return a.combo.tier - b.combo.tier;
    return a.combo.power - b.combo.power;
  });

  // 限制单节点分支上限，保证手机端毫秒级响应
  const maxBranch = isLead ? 9 : 7;
  if (sorted.length <= maxBranch) return sorted;

  // 保留最小、最大与炸弹代表，避免漏掉“顶大牌”或“开炸”路线
  const picked = sorted.slice(0, maxBranch - 2);
  const biggestNormal = [...sorted].reverse().find(m => m.combo.tier === 0);
  const smallestBomb = sorted.find(m => m.combo.tier > 0);
  if (biggestNormal && !picked.includes(biggestNormal)) picked.push(biggestNormal);
  if (smallestBomb && !picked.includes(smallestBomb)) picked.push(smallestBomb);
  return picked;
}

/** 模拟一步落牌/过牌后推进到下一行动座位（支持清台重置与队友接风）。 */
export function stepNextTurn(hands, actorSeat, nextLastPlay) {
  let seat = (actorSeat + 1) % 4;
  for (let i = 0; i < 4; i++) {
    if (nextLastPlay && nextLastPlay.seat === seat) {
      if (hands[seat].length > 0) {
        return { turn: seat, lastPlay: null };
      }
      // 原领出者已出完手牌，全桌无人压过 -> 触发队友接风！
      const partner = (seat + 2) % 4;
      if (hands[partner].length > 0) {
        return { turn: partner, lastPlay: null, jiefeng: partner };
      }
      // 队友也已出完则顺延到下一个有牌座位
      seat = (seat + 1) % 4;
      continue;
    }
    if (hands[seat].length > 0) {
      return { turn: seat, lastPlay: nextLastPlay };
    }
    seat = (seat + 1) % 4;
  }
  return { turn: -1, lastPlay: null };
}

/** 统计手牌中的天然炸弹点位与逢人配数量，避免开中局盲目拆炸或单出百搭。 */
function inspectAiStructure(hand, levelRank) {
  const powCnt = {};
  let wildCount = 0;
  for (const t of hand) {
    const o = parseCard(t, levelRank);
    if (o.isWild) wildCount++;
    else powCnt[o.power] = (powCnt[o.power] || 0) + 1;
  }
  const bombPowers = new Set();
  for (const [pStr, c] of Object.entries(powCnt)) {
    const p = Number(pStr);
    if (c >= 4 && p < 16) bombPowers.add(p);
  }
  return { bombPowers, wildCount };
}

function scoreNormalAiMove(move, hand, structure, levelRank, isLead) {
  const objs = move.tokens.map(t => parseCard(t, levelRank));
  const breaksBomb = objs.some(o => !o.isWild && structure.bombPowers.has(o.power));
  const usesWild = objs.some(o => o.isWild);
  const wasteWildSmall = usesWild && move.tokens.length <= 2 && hand.length > 4;
  const wasteWildNormal = usesWild && hand.length > 8;

  let penalty = 0;
  if (breaksBomb) penalty += 100;
  if (wasteWildSmall) penalty += 120;
  else if (wasteWildNormal) penalty += 35;

  if (isLead) {
    // 领出时优先走顺子/木板/钢板/三带二等成组牌型，其次低中对或低单
    const lenBonus = move.tokens.length >= 5 ? -24 : (move.tokens.length === 3 ? -12 : (move.tokens.length === 2 ? -6 : 0));
    const earlyHighPenalty = (hand.length > 10 && move.combo.power >= 15) ? 28 : 0;
    return penalty + lenBonus + earlyHighPenalty + move.combo.power * 0.9;
  }
  // 跟牌时优先保炸保配、用最低可压牌接手
  const followHighPenalty = (hand.length > 10 && move.combo.power >= 16) ? 18 : 0;
  return penalty + followHighPenalty + move.combo.power;
}

/** 增强 27 张开中局与残局启发式（牌数 > 28 或搜索预算耗尽时执行）。 */
export function heuristicAiMove(seat, game, moves) {
  const hand = game.hands[seat];
  const prev = game.lastPlay ? game.lastPlay.combo : null;

  const winMove = moves.find(m => m.tokens.length === hand.length);
  if (winMove) return winMove;

  const isPartnerLead = game.lastPlay && isSameTeam(seat, game.lastPlay.seat);
  if (isPartnerLead) {
    if (game.hands[game.lastPlay.seat].length <= 4) return null;
    if (prev && (prev.tier > 0 || prev.power >= 11)) return null;
  }

  const structure = inspectAiStructure(hand, game.levelRank);
  const normals = moves.filter(m => m.combo.tier === 0);
  const bombs = moves.filter(m => m.combo.tier > 0);

  if (!prev) {
    if (normals.length > 0) {
      normals.sort((a, b) => scoreNormalAiMove(a, hand, structure, game.levelRank, true) - scoreNormalAiMove(b, hand, structure, game.levelRank, true));
      return normals[0];
    }
    bombs.sort((a, b) => (a.combo.tier - b.combo.tier) || (a.combo.power - b.combo.power));
    return bombs[0] || null;
  }

  if (normals.length > 0) {
    const nextSeat = (seat + 1) % 4;
    // 若下家是对手且报 1 张，跟单时优先顶大单截断（避免拆炸）
    if (!isSameTeam(seat, nextSeat) && game.hands[nextSeat].length === 1 && prev.type === "single") {
      const safeHigh = normals.filter(m => !m.tokens.some(t => structure.bombPowers.has(parseCard(t, game.levelRank).power)));
      const pool = safeHigh.length ? safeHigh : normals;
      pool.sort((a, b) => b.combo.power - a.combo.power);
      return pool[0];
    }
    // 对手报 5 或 6 且出单/对想偷跑时，不吝啬中高正常牌压制
    normals.sort((a, b) => scoreNormalAiMove(a, hand, structure, game.levelRank, false) - scoreNormalAiMove(b, hand, structure, game.levelRank, false));
    // 若对家领牌且我方只剩拆炸或浪费逢人配才能接，宁可过牌让路
    if (isPartnerLead) {
      const topScore = scoreNormalAiMove(normals[0], hand, structure, game.levelRank, false);
      if (topScore >= 90) return null;
    }
    return normals[0];
  }

  if (bombs.length > 0) {
    const threatSeat = game.lastPlay.seat;
    const oppCards = game.hands[threatSeat].length;
    const isOpp = !isSameTeam(seat, threatSeat);
    const shouldBombLong = isOpp && ["straight", "tube", "plate"].includes(prev.type) && oppCards <= 11 && (bombs.length >= 2 || prev.power >= 10);
    if (isOpp && (oppCards <= 6 || shouldBombLong || (prev.tier > 0 && oppCards <= 9 && hand.length <= 10))) {
      bombs.sort((a, b) => (a.combo.tier - b.combo.tier) || (a.combo.power - b.combo.power));
      return bombs[0];
    }
  }
  return null;
}

/**
 * 残局 AI 决策函数（seat: 0=我方, 1=下家, 2=对家, 3=上家）。
 * 当场上总余牌 <= 28 张时，运行带剪枝的 2v2 多步 Alpha-Beta 博弈搜索，
 * 自动推演卡下家、保对家、反逼炸与队友接风路线。
 */
export function chooseAiMove(seat, game) {
  const hand = game.hands[seat];
  if (!hand || hand.length === 0) return null;
  const prev = game.lastPlay ? game.lastPlay.combo : null;
  const moves = generateMoves(hand, prev, game.levelRank);
  if (moves.length === 0) return null;

  // 一手清光直接出
  const winMove = moves.find(m => m.tokens.length === hand.length);
  if (winMove) return winMove;

  const totalCards = game.hands.reduce((acc, h) => acc + h.length, 0);
  if (totalCards > 28) {
    return heuristicAiMove(seat, game, moves);
  }

  const levelRank = game.levelRank;
  const winType = game.winType || "team_first";
  const maxDepth = totalCards <= 14 ? 8 : 6;
  let nodesLeft = 1800;

  // 2v2 Alpha-Beta 搜索：最大化 0&2 阵营（maximizing=true），最小化 1&3 阵营（maximizing=false）
  function alphabeta(hands, curSeat, lastPlay, depth, alpha, beta, firstFinisher) {
    if (curSeat < 0 || depth <= 0 || --nodesLeft <= 0) {
      return evaluateState(hands, curSeat < 0 ? 0 : curSeat, lastPlay, levelRank);
    }

    const maximizing = isSameTeam(curSeat, 0);
    const curHand = hands[curSeat];
    const prevCombo = lastPlay ? lastPlay.combo : null;
    const rawMoves = generateMoves(curHand, prevCombo, levelRank);
    const cands = orderCandidateMoves(rawMoves, curHand, lastPlay, curSeat);

    // 动作集合：所有候选出牌 + （非领出时的过牌）
    const actions = cands.map(m => ({ pass: false, move: m }));
    if (lastPlay) {
      // 如果队友领出，优先尝试“过牌”以加快 Alpha-Beta 剪枝
      if (isSameTeam(curSeat, lastPlay.seat)) actions.unshift({ pass: true, move: null });
      else actions.push({ pass: true, move: null });
    }

    let bestVal = maximizing ? -Infinity : Infinity;

    for (const act of actions) {
      let val;
      if (act.pass) {
        const nxt = stepNextTurn(hands, curSeat, lastPlay);
        val = alphabeta(hands, nxt.turn, nxt.lastPlay, depth - 1, alpha, beta, firstFinisher);
      } else {
        const nextHand = removeTokensFromHand(curHand, act.move.tokens);
        const nextHands = hands.map((h, idx) => (idx === curSeat ? nextHand : h));
        const nextLP = { seat: curSeat, tokens: act.move.tokens, combo: act.move.combo };

        if (nextHand.length === 0) {
          if (firstFinisher === null) {
            if (winType === "team_double" && isSameTeam(curSeat, 0)) {
              // 继续搜索看队友能否接风拿二游实现双上
              const nxt = stepNextTurn(nextHands, curSeat, nextLP);
              val = alphabeta(nextHands, nxt.turn, nxt.lastPlay, depth - 1, alpha, beta, curSeat);
            } else if (winType === "me_first") {
              val = curSeat === 0 ? (1000 + depth * 10) : (-1000 - depth * 10);
            } else {
              val = isSameTeam(curSeat, 0) ? (1000 + depth * 10) : (-1000 - depth * 10);
            }
          } else {
            // 已有头游（team_double 模式下看二游归属）
            val = isSameTeam(curSeat, 0) ? (1200 + depth * 10) : (-800 - depth * 10);
          }
        } else {
          const nxt = stepNextTurn(nextHands, curSeat, nextLP);
          val = alphabeta(nextHands, nxt.turn, nxt.lastPlay, depth - 1, alpha, beta, firstFinisher);
        }
      }

      if (maximizing) {
        if (val > bestVal) bestVal = val;
        if (bestVal > alpha) alpha = bestVal;
        if (beta <= alpha) break;
      } else {
        if (val < bestVal) bestVal = val;
        if (bestVal < beta) beta = bestVal;
        if (beta <= alpha) break;
      }
    }
    return bestVal;
  }

  const maximizingRoot = isSameTeam(seat, 0);
  const rootCands = orderCandidateMoves(moves, hand, game.lastPlay, seat);
  const rootActions = rootCands.map(m => ({ pass: false, move: m }));
  if (game.lastPlay) {
    if (isSameTeam(seat, game.lastPlay.seat)) rootActions.unshift({ pass: true, move: null });
    else rootActions.push({ pass: true, move: null });
  }

  const firstFinisher = game.meFinished ? 0 : null;
  let bestAction = rootActions[0];
  let bestScore = maximizingRoot ? -Infinity : Infinity;
  let alpha = -Infinity;
  let beta = Infinity;

  for (const act of rootActions) {
    let score;
    if (act.pass) {
      const nxt = stepNextTurn(game.hands, seat, game.lastPlay);
      score = alphabeta(game.hands, nxt.turn, nxt.lastPlay, maxDepth - 1, alpha, beta, firstFinisher);
    } else {
      const nextHand = removeTokensFromHand(hand, act.move.tokens);
      const nextHands = game.hands.map((h, idx) => (idx === seat ? nextHand : h));
      const nextLP = { seat, tokens: act.move.tokens, combo: act.move.combo };
      const nxt = stepNextTurn(nextHands, seat, nextLP);
      score = alphabeta(nextHands, nxt.turn, nxt.lastPlay, maxDepth - 1, alpha, beta, firstFinisher);
    }

    // 平分时略微偏好保留炸弹、少拆大牌
    if (maximizingRoot) {
      if (score > bestScore + 0.01) {
        bestScore = score;
        bestAction = act;
      }
      if (bestScore > alpha) alpha = bestScore;
    } else {
      if (score < bestScore - 0.01) {
        bestScore = score;
        bestAction = act;
      }
      if (bestScore < beta) beta = bestScore;
    }
  }

  return bestAction.pass ? null : bestAction.move;
}
