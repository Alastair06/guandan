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
    // 逢人配参与对子、三不带与多头炸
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

  // 逢人配自身作为单张或双配对子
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
    // 优先查同花顺（含 0/1/2 配）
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
    // 普通顺子（含 0/1/2 配）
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

/** 残局 AI 决策函数（seat: 0=我方, 1=下家, 2=对家, 3=上家）。 */
export function chooseAiMove(seat, game) {
  const hand = game.hands[seat];
  const prev = game.lastPlay ? game.lastPlay.combo : null;
  const moves = generateMoves(hand, prev, game.levelRank);
  if (moves.length === 0) return null;

  // 一手清光直接出
  const winMove = moves.find(m => m.tokens.length === hand.length);
  if (winMove) return winMove;

  const isPartnerLead = game.lastPlay && ((seat === 2 && game.lastPlay.seat === 0) || ((seat === 1 || seat === 3) && game.lastPlay.seat !== 0 && game.lastPlay.seat !== 2));
  if (isPartnerLead) {
    if (game.hands[game.lastPlay.seat].length <= 2) return null;
    if (prev && prev.power >= 12) return null;
  }

  const normals = moves.filter(m => m.combo.tier === 0);
  const bombs = moves.filter(m => m.combo.tier > 0);

  if (!prev) {
    // 领出时优先走多张整牌或较低牌力单/对
    normals.sort((a, b) => (b.tokens.length - a.tokens.length) || (a.combo.power - b.combo.power));
    return normals[0] || bombs[0];
  }

  if (normals.length > 0) {
    normals.sort((a, b) => a.combo.power - b.combo.power);
    return normals[0];
  }

  if (bombs.length > 0) {
    const threatSeat = game.lastPlay.seat;
    const isOpponent = (seat === 2 && (threatSeat === 1 || threatSeat === 3)) || ((seat === 1 || seat === 3) && (threatSeat === 0 || threatSeat === 2));
    if (isOpponent && game.hands[threatSeat].length <= 6) {
      bombs.sort((a, b) => (a.combo.tier - b.combo.tier) || (a.combo.power - b.combo.power));
      return bombs[0];
    }
  }
  return null;
}
