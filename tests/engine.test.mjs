import test from "node:test";
import assert from "node:assert/strict";
import { buildDeck108, parseCard, sortCards } from "../engine/cards.js";
import { parseCombo, canBeat } from "../engine/combos.js";
import { analyzeHand27 } from "../engine/analyzer.js";
import {
  isLegalTributeReturn,
  buildTributeReceivePool,
  inferTributeMessage,
  diagnoseTributeReturn
} from "../engine/tribute.js";
import { generateMoves, chooseAiMove } from "../engine/endgame-ai.js";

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

test("Sort cards places wilds first within level rank", () => {
  const sorted = sortCards(["♠8", "♥8", "大王", "♣2"], 8, "rank");
  assert.deepEqual(sorted, ["大王", "♥8", "♠8", "♣2"]);
});
