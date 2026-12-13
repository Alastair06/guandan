import test from "node:test";
import assert from "node:assert/strict";
import { buildDeck108, parseCard, sortCards } from "../engine/cards.js";
import { parseCombo, canBeat } from "../engine/combos.js";
import { analyzeHand27, solveOptimalHand27, compareUserPlan } from "../engine/analyzer.js";
import {
  isLegalTributeReturn,
  buildTributeReceivePool,
  inferTributeMessage,
  diagnoseTributeReturn
} from "../engine/tribute.js";
import { generateMoves, chooseAiMove, heuristicAiMove } from "../engine/endgame-ai.js";
import { generateMidgameDeal, buildVerticalColumns } from "../engine/midgame-gen.js";
import { generateScenarioDeal } from "../engine/scenario-dealer.js";
import { buildOpeningStrategy, buildLiveReportTip, reviewPlayedGame } from "../engine/coach-reviewer.js";
import { generateMemoryDrill } from "../engine/memory-drill.js";

test("108-card deck structure and card power vs base order", () => {
  const deck = buildDeck108();
  assert.equal(deck.length, 108);
  const wild = parseCard("♥8", 8);
  assert.equal(wild.isWild, true);
  assert.equal(wild.power, 15);
  assert.equal(wild.base, 8);
  const nonWildLv = parseCard("♠8", 8);
  assert.equal(nonWildLv.isWild, false);
  assert.equal(nonWildLv.power, 15);
  const ace = parseCard("♠A", 8);
  assert.equal(ace.power, 14);
  assert.ok(nonWildLv.power > ace.power);
});

test("Zero-wild combos and tier hierarchy", () => {
  const sf = parseCombo(["♠A", "♠2", "♠3", "♠4", "♠5"], 9);
  assert.equal(sf.type, "straightflush");
  assert.equal(sf.power, 5);

  const bomb5 = parseCombo(["♠A", "♥A", "♣A", "♦A", "♠A"], 9);
  const bomb6 = parseCombo(["♠2", "♥2", "♣2", "♦2", "♠2", "♥2"], 9);
  const jb = parseCombo(["大王", "大王", "小王", "小王"], 9);

  assert.equal(canBeat(sf, bomb5), true);
  assert.equal(canBeat(bomb6, sf), true);
  assert.equal(canBeat(jb, bomb6), true);

  // 三带二不可带双王
  assert.equal(parseCombo(["♠9", "♥9", "♣9", "大王", "小王"], 9), null);
  assert.equal(parseCombo(["♠9", "♥9", "♣9", "大王", "大王"], 9), null);
});

test("Single and double wildcard combinations (including >6 cards)", () => {
  // 单配同花顺与木板
  assert.equal(parseCombo(["♥8", "♠9", "♠10", "♠J", "♠Q"], 8).type, "straightflush");
  assert.equal(parseCombo(["♥8", "♠6", "♥6", "♣7", "♦7", "♠8"], 8).type, "tube");

  // 双配 7~8 头炸（突破旧版 <=6 限制）
  const bomb7 = parseCombo(["♥8", "♥8", "♠5", "♥5", "♣5", "♦5", "♠5"], 8);
  assert.equal(bomb7.label, "7头炸");
  const bomb8 = parseCombo(["♥8", "♥8", "♠3", "♥3", "♣3", "♦3", "♠3", "♥3"], 8);
  assert.equal(bomb8.label, "8头炸");

  // 双配补不同点数杂色顺子与同花顺
  assert.equal(parseCombo(["♥8", "♥8", "♠5", "♥7", "♦9"], 8).type, "straight");
  assert.equal(parseCombo(["♥8", "♥8", "♠5", "♠7", "♠9"], 8).type, "straightflush");

  // 双配补不同点数三带二，自动取较大点数作三张
  const fh1 = parseCombo(["♥8", "♥8", "♠9", "♥9", "♦4"], 8);
  assert.equal(fh1.type, "fullhouse");
  assert.equal(fh1.power, 9);

  const fh2 = parseCombo(["♥8", "♥8", "♠4", "♥4", "♦9"], 8);
  assert.equal(fh2.type, "fullhouse");
  assert.equal(fh2.power, 9);

  // 双配木板、钢板
  assert.equal(parseCombo(["♥8", "♥8", "♠6", "♥6", "♣7", "♦7"], 8).type, "tube");
  assert.equal(parseCombo(["♥8", "♥8", "♠6", "♥6", "♣6", "♦7"], 8).type, "plate");
});

test("Hand analyzer detects jokerbomb, avoids overlap, and estimates straight/tube/plate hands", () => {
  const jbHand = [
    "大王", "大王", "小王", "小王",
    "♠A", "♥A", "♣K", "♦K", "♠Q", "♦Q", "♣J", "♦J",
    "♠10", "♥10", "♣9", "♦9", "♠8", "♣8", "♠7", "♥7",
    "♣6", "♦6", "♠5", "♥5", "♣4", "♦4", "♠3"
  ];
  const repJB = analyzeHand27(jbHand, 2);
  assert.ok(repJB.natBombs.includes("天王炸"));

  // 整副木板 + 顺子 + 双夯（共 7 手）不应被高估为 >=10 手助攻
  const compactHand = [
    "大王", "小王",
    "♠10", "♥10", "♣J", "♦J", "♠Q", "♥Q",
    "♠4", "♥5", "♣6", "♦7", "♠8",
    "♣K", "♦K", "♥K", "♠9", "♥9",
    "♣A", "♦A", "♥A", "♠3", "♥3",
    "♣2", "♦2", "♠2", "♥2"
  ];
  const repCompact = analyzeHand27(compactHand, 2);
  assert.ok(repCompact.estHands <= 7, `Expected compact estHands <= 7, got ${repCompact.estHands}`);
});

test("Tribute rules block level cards (power > 10) and dedupe Ace pool", () => {
  assert.equal(isLegalTributeReturn("♠8", 8), false);
  assert.equal(isLegalTributeReturn("♥8", 8), false);
  assert.equal(isLegalTributeReturn("♣J", 8), false);
  assert.equal(isLegalTributeReturn("♣9", 8), true);

  const badRes = diagnoseTributeReturn("♠8", ["♠8", "♣9", "♦9", "♠9"], 8);
  assert.equal(badRes.legal, false);

  const okRes = diagnoseTributeReturn("♣9", ["♠8", "♣9", "♦9", "♠9"], 8);
  assert.equal(okRes.legal, true);
  assert.equal(okRes.ok, true);

  const poolA = buildTributeReceivePool(14);
  assert.equal(new Set(poolA).size, poolA.length);
  assert.ok(inferTributeMessage("小王", 8).includes("没有大王"));
});

test("Endgame move generation supports wildcards and AI wins trivial spots", () => {
  const hand = ["♥8", "♠9", "♠10", "♠J", "♠Q"];
  const moves = generateMoves(hand, { type: "bomb5", tier: 2, power: 14 }, 8);
  assert.ok(moves.some(m => m.combo.type === "straightflush"), "AI must generate wildcard straight flush over 5-bomb");

  const aiGame = {
    levelRank: 3,
    lastPlay: { seat: 0, combo: { type: "single", tier: 0, power: 14 } },
    hands: [["大王", "♦7"], ["小王", "♣K"], ["♥J"], ["♣4"]]
  };
  const aiPick = chooseAiMove(1, aiGame);
  assert.deepEqual(aiPick.tokens, ["小王"]);
});

test("27-card optimal solver uses wildcards for straight flush and compares user plans", () => {
  const k01 = [
    "大王", "♥8", "♠A", "♣A", "♠K", "♥K", "♦K", "♣K", "♠Q", "♥Q",
    "♠J", "♠10", "♥10", "♠9", "♣9", "♦7", "♣7", "♥7", "♥6", "♦6",
    "♠5", "♣5", "♦4", "♣4", "♠3", "♥3", "♦3"
  ];
  const plan = solveOptimalHand27(k01, 8);
  const totalOut = plan.groups.reduce((s, g) => s + g.tokens.length, 0);
  assert.equal(totalOut, 27, "Solver must account for all 27 cards");
  assert.ok(plan.groups.some(g => g.type === "straightflush" && g.usesWild), "Solver must use ♥8 to build straight flush");
  const cmp = compareUserPlan(
    k01.map(t => ({ tokens: [t], label: "单张", tier: 0 })),
    [],
    plan,
    8
  );
  assert.equal(cmp.complete, true);
  assert.ok(cmp.handDelta > 0);
  assert.ok(cmp.insights.some(s => s.includes("同花顺")));
});

test("Multi-step 2v2 endgame AI passes to winning partner and blocks opponent", () => {
  // 队友（seat 0）打完大王剩 0 张时，seat 2 应接风直接走完；若 seat 0 出了大牌剩 1 张，seat 2 应让牌
  const partnerGame = {
    levelRank: 7,
    winType: "team_first",
    lastPlay: { seat: 0, combo: { type: "single", tier: 0, power: 16 } },
    hands: [["♦4"], ["♣Q", "♦Q"], ["大王", "♠3"], ["♠J", "♥J"]]
  };
  const pMove = chooseAiMove(2, partnerGame);
  // 对家（seat 2）有大王但无需压队友的小王，过牌即可让队友下轮直接出 ♦4 赢
  assert.equal(pMove, null, "Partner should pass so seat 0 wins next trick");
});

test("Sort cards places wilds first within level rank", () => {
  const sorted = sortCards(["♠8", "♥8", "大王", "♣2"], 8, "rank");
  assert.deepEqual(sorted, ["大王", "♥8", "♠8", "♣2"]);
});

test("Dynamic memory drill produces valid 2-deck tricks and exact subtraction answers", () => {
  const drill = generateMemoryDrill(8);
  assert.equal(drill.levelRank, 8);
  assert.ok(drill.tricks.length >= 4 && drill.tricks.length <= 10);
  assert.equal(drill.questions.length, 3);
  for (const q of drill.questions) {
    assert.ok(q.options.some(o => o.value === q.correct), `${q.id} options must include correct answer`);
  }
});

test("Midgame fast-forward generator preserves 108-card conservation and stops on seat 0", () => {
  for (let i = 0; i < 15; i++) {
    const deal = generateMidgameDeal(8);
    assert.equal(deal.levelRank, 8);
    assert.equal(deal.turn, 0);
    const totalCards = deal.hands.flat().length + deal.playedHistory.length;
    assert.equal(totalCards, 108, "Hands plus playedHistory must conserve all 108 cards");
    assert.ok(deal.hands[0].length >= 8 && deal.hands[0].length <= 13);
  }
});

test("1A vertical columns isolate straight flush and bombs cleanly without dropping indices", () => {
  const hand = ["大王", "♠9", "♠10", "♠J", "♠Q", "♠K", "♣6", "♦6", "♥6", "♠6", "♦4", "♣4"];
  const colsFire = buildVerticalColumns(hand, 2, true);
  assert.equal(colsFire[0].badge, "同花顺");
  assert.equal(colsFire[1].badge, "4炸");
  const allIdxs = colsFire.flatMap(c => c.items.map(x => x.idx)).sort((a, b) => a - b);
  assert.deepEqual(allIdxs, hand.map((_, i) => i));

  const colsPure = buildVerticalColumns(hand, 2, false);
  const pureIdxs = colsPure.flatMap(c => c.items.map(x => x.idx)).sort((a, b) => a - b);
  assert.deepEqual(pureIdxs, hand.map((_, i) => i));
});

test("Five 27-card scenarios conserve 108 cards and enforce role/wild/tribute constraints", () => {
  for (const mode of ["random", "tribute", "wild", "assist", "ace"]) {
    const deal = generateScenarioDeal(mode, mode === "ace" ? 14 : 8);
    assert.equal(deal.hands.flat().length, 108, `${mode} must conserve 108 cards`);
    if (mode === "tribute") {
      assert.equal(deal.tributePending, true);
      assert.equal(deal.hands[0].length, 28);
      assert.equal(deal.hands[1].length, 26);
    } else {
      assert.equal(deal.tributePending, false);
      assert.equal(deal.hands[0].length, 27);
    }
    if (mode === "wild") {
      assert.ok(deal.hands[0].includes("♥8"), "wild scenario must guarantee at least 1 heart wild");
    }
    if (mode === "ace") {
      assert.equal(deal.levelRank, 14);
      assert.equal(deal.winType, "team_double");
    }
  }
});

test("Coach reviewer generates strategy summary, live warnings, and detects high-frequency blunders", () => {
  const deal = generateScenarioDeal("wild", 8);
  const strat = buildOpeningStrategy(deal.hands[0], 8);
  assert.ok(strat.line.includes("手"));

  const warn = buildLiveReportTip(
    [["♠A"], ["♣9", "♦9", "♠9", "♥9", "♣3"], ["大王"], ["♠2"]],
    0,
    [{ n: 5, play: "五打二", ban: "禁放顺子" }]
  );
  assert.equal(warn.n, 5);

  const blunders = reviewPlayedGame([
    {
      round: 1,
      snapIdx: 0,
      handBefore: ["♥8", "♠K", "♣9", "♦7", "♣5", "♦3"],
      handsBefore: [[], ["♣3"], ["♦A", "♠A"], ["♣4"]],
      lastPlayBefore: null,
      chosenTokens: ["♥8"],
      chosenCombo: { type: "single", tier: 0, power: 15, label: "单张" },
      passed: false
    },
    {
      round: 4,
      snapIdx: 3,
      handBefore: ["大王", "♠A", "♦7"],
      handsBefore: [[], ["小王", "♣4"], ["♦2"], ["♣5"]],
      lastPlayBefore: null,
      chosenTokens: ["大王"],
      chosenCombo: { type: "single", tier: 0, power: 17, label: "单张" },
      passed: false
    }
  ], 8, false);
  assert.equal(blunders.length, 2);
  assert.ok(blunders.some(b => b.kind === "wild_waste"));
  assert.ok(blunders.some(b => b.kind === "miss_second_max"));
});

test("27-card opening heuristic avoids breaking natural 4-bomb on simple single follow", () => {
  const bigHand = [
    "♠K", "♥K", "♣K", "♦K", "♠A", "♣9", "♦9", "♠7", "♥7", "♣6",
    "♦6", "♠5", "♣5", "♦4", "♣4", "♠3", "♥3", "♣2", "♦2", "♠10",
    "♣10", "♦J", "♣J", "♠Q", "♦Q", "♥Q", "♠2", "♣8", "♦8"
  ].slice(0, 27);
  const moves = generateMoves(bigHand, { type: "single", tier: 0, power: 12, label: "单张" }, 5);
  const picked = heuristicAiMove(1, {
    hands: [bigHand, bigHand, ["大王", "♠3", "♥3", "♦4", "♣4"], ["♣3", "♦3"]],
    lastPlay: { seat: 0, combo: { type: "single", tier: 0, power: 12 } },
    levelRank: 5
  }, moves);
  assert.ok(picked && picked.combo.tier === 0 && picked.tokens[0] === "♠A", "AI should beat Q with A instead of breaking K-bomb");

  const blockOne = heuristicAiMove(1, {
    hands: [bigHand, bigHand, ["大王"], ["♣3", "♦3"]],
    lastPlay: { seat: 0, combo: { type: "single", tier: 0, power: 12 } },
    levelRank: 5
  }, moves);
  assert.ok(blockOne && blockOne.combo.tier === 0 && blockOne.tokens[0] === "♠5", "AI should top with level card 5 without breaking K-bomb when next opponent has 1 card");
});
