import { SUITS, RANKS, BASE_TO_RANK, buildDeck108, shuffleArr, parseCard } from "./cards.js";

const SEAT_LABELS = ["上家（对手）", "对家（队友）", "下家（对手）"];

/**
 * 生成一轮「动态记牌」专项快问快答训练：
 * 1. 从标准 108 张两副牌中随机发出你的 27 张起手牌；
 * 2. 从剩余 81 张中模拟 7 轮真实桌面出牌（含单张、对子、三张、炸弹、级牌与大小王）；
 * 3. 精确计算“外面还剩几张大王、几张级牌/红桃配、场上响过几个炸弹、手牌缺门预警”，产出 3 道实时快问快答。
 */
export function generateMemoryDrill(levelRankOpt) {
  const levelRank = levelRankOpt || (Math.floor(Math.random() * 13) + 2);
  const lvName = BASE_TO_RANK[levelRank];
  const deck = shuffleArr(buildDeck108());
  const myHand = deck.slice(0, 27);
  const outside = deck.slice(27);

  const myObjs = myHand.map(t => parseCard(t, levelRank));
  const myBig = myObjs.filter(o => o.token === "大王").length;
  const mySmall = myObjs.filter(o => o.token === "小王").length;
  const myWild = myObjs.filter(o => o.isWild).length;
  const myLevelTotal = myObjs.filter(o => o.base === levelRank).length;

  // 按点数统计外面牌，用来拼装真实感较强的出牌动作（单、对、三、炸）
  const outPool = [...outside];
  const byRank = {};
  outPool.forEach(tok => {
    const o = parseCard(tok, levelRank);
    const key = o.base >= 16 ? tok : String(o.base);
    (byRank[key] = byRank[key] || []).push(tok);
  });

  const tricks = [];
  const usedCounts = {};
  const takeTokens = (arr) => {
    for (const t of arr) usedCounts[t] = (usedCounts[t] || 0) + 1;
    return arr;
  };

  // 1. 优先抽取 1~2 个炸弹（若外面存在 4 张同点）
  const bombKeys = shuffleArr(Object.keys(byRank).filter(k => !k.includes("王") && byRank[k].length >= 4));
  const bombsToPlay = Math.min(bombKeys.length, Math.random() < 0.65 ? 2 : 1);
  let bombsSeen = 0;
  for (let i = 0; i < bombsToPlay; i++) {
    const k = bombKeys[i];
    const takeN = byRank[k].length >= 5 && Math.random() < 0.35 ? 5 : 4;
    const cards = takeTokens(byRank[k].splice(0, takeN));
    bombsSeen++;
    tricks.push({
      seat: SEAT_LABELS[tricks.length % 3],
      label: `${takeN}头炸`,
      cards,
      isBomb: true
    });
  }

  // 2. 穿插大小王与级牌出牌（模拟中局抢权）
  const keySingles = [];
  if (byRank["大王"]?.length) keySingles.push(byRank["大王"].pop());
  if (byRank["小王"]?.length && Math.random() < 0.75) keySingles.push(byRank["小王"].pop());
  const lvKey = String(levelRank);
  if (byRank[lvKey]?.length) {
    const lvTake = Math.min(byRank[lvKey].length, Math.random() < 0.5 ? 2 : 1);
    const lvCards = takeTokens(byRank[lvKey].splice(0, lvTake));
    tricks.push({
      seat: SEAT_LABELS[tricks.length % 3],
      label: lvTake === 2 ? "级牌对" : "单张级牌",
      cards: lvCards,
      isBomb: false
    });
  }
  for (const ks of keySingles) {
    tricks.push({
      seat: SEAT_LABELS[tricks.length % 3],
      label: ks,
      cards: takeTokens([ks]),
      isBomb: false
    });
  }

  // 3. 补足普通对子/三张/单张到 7~8 轮
  const restKeys = shuffleArr(Object.keys(byRank).filter(k => byRank[k].length > 0 && k !== "大王" && k !== "小王"));
  for (const k of restKeys) {
    if (tricks.length >= 8) break;
    const arr = byRank[k];
    const n = arr.length >= 2 && Math.random() < 0.6 ? 2 : 1;
    const cards = takeTokens(arr.splice(0, n));
    tricks.push({
      seat: SEAT_LABELS[tricks.length % 3],
      label: n === 2 ? "对子" : "单张",
      cards,
      isBomb: false
    });
  }

  // 打乱轮次顺序，让牌桌节奏更自然
  const orderedTricks = shuffleArr(tricks).map((tr, i) => ({
    ...tr,
    round: i + 1,
    seat: SEAT_LABELS[i % 3]
  }));

  // 统计桌面已亮出的所有关键牌
  const playedTokens = orderedTricks.flatMap(t => t.cards);
  const playedObjs = playedTokens.map(t => parseCard(t, levelRank));
  const seenBig = playedObjs.filter(o => o.token === "大王").length;
  const seenSmall = playedObjs.filter(o => o.token === "小王").length;
  const seenWild = playedObjs.filter(o => o.isWild).length;
  const seenLevelTotal = playedObjs.filter(o => o.base === levelRank).length;

  const remBigOut = Math.max(0, 2 - myBig - seenBig);
  const remSmallOut = Math.max(0, 2 - mySmall - seenSmall);
  const remLevelOut = Math.max(0, 8 - myLevelTotal - seenLevelTotal);
  const remWildOut = Math.max(0, 2 - myWild - seenWild);

  const missingRanks = [];
  for (let b = 2; b <= 14; b++) {
    if (!myObjs.some(o => o.base === b)) missingRanks.push(BASE_TO_RANK[b]);
  }

  const makeNumOpts = (correctVal, maxVal) => {
    const set = new Set([correctVal]);
    const candidates = [correctVal - 1, correctVal + 1, correctVal + 2, correctVal - 2, 0, 1, 2, 3, 4];
    for (const c of candidates) {
      if (set.size >= 4) break;
      if (c >= 0 && c <= maxVal) set.add(c);
    }
    return shuffleArr(Array.from(set)).map(v => ({ value: String(v), label: `${v} 张` }));
  };

  const questions = [
    {
      id: "mq1",
      prompt: "【挡位法减法】此时其他三家手里，一共还剩几张「大王」？",
      options: makeNumOpts(remBigOut, 2),
      correct: String(remBigOut),
      explain: `两副牌共 2 张大王：你手里 ${myBig} 张，刚才桌面出了 ${seenBig} 张，所以外面还剩 2 - ${myBig} - ${seenBig} = ${remBigOut} 张大王。`
    },
    {
      id: "mq2",
      prompt: `【级牌销账】打 ${lvName} 时共 8 张级牌（含 2 张红桃配），此时外面还剩几张级牌？`,
      options: makeNumOpts(remLevelOut, 8),
      correct: String(remLevelOut),
      explain: `共 8 张 ${lvName}：你手里 ${myLevelTotal} 张（含红桃配 ${myWild} 张），桌面已亮出 ${seenLevelTotal} 张（含红桃配 ${seenWild} 张），外面还剩 8 - ${myLevelTotal} - ${seenLevelTotal} = ${remLevelOut} 张（其中红桃配剩 ${remWildOut} 张）。`
    },
    {
      id: "mq3",
      prompt: "【炸弹计数】刚才这几轮牌桌上，一共响过几个炸弹（4 头及以上）？",
      options: makeNumOpts(bombsSeen, 4).map(o => ({ value: o.value, label: `${o.value} 个` })),
      correct: String(bombsSeen),
      explain: `刚才桌面共打出 ${bombsSeen} 个炸弹（一局平均 7 至 8 个火，可据此估算外面剩余火力）。${missingRanks.length ? `另：你手里缺 ${missingRanks.slice(0, 3).join("、")}，实战需提防这些点数藏炸。` : ""}`
    }
  ];

  return {
    levelRank,
    lvName,
    mySummary: {
      myBig,
      mySmall,
      myWild,
      myLevelTotal,
      missingRanks: missingRanks.slice(0, 4)
    },
    tricks: orderedTricks,
    questions
  };
}
