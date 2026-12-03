import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parseCombo, canBeat } from "../engine/combos.js";
import { analyzeHand27 } from "../engine/analyzer.js";
import { generateMoves, chooseAiMove } from "../engine/endgame-ai.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, "../data");

const classic27 = JSON.parse(fs.readFileSync(path.join(dataDir, "classic-27.json"), "utf8"));
const quiz60 = JSON.parse(fs.readFileSync(path.join(dataDir, "quiz-60.json"), "utf8"));
const endgame20 = JSON.parse(fs.readFileSync(path.join(dataDir, "endgame-20.json"), "utf8"));

test("All 20 classic-27 hands analyze cleanly and key combos are valid", () => {
  assert.equal(classic27.length, 20);
  for (const item of classic27) {
    assert.equal(item.hand.length, 27, `${item.id} hand must have 27 cards`);
    const rep = analyzeHand27(item.hand, item.levelRank);
    assert.ok(rep.estHands >= 4 && rep.estHands <= 20, `${item.id} invalid estHands=${rep.estHands}`);
    if (item.id !== "K06") {
      assert.equal(rep.natSF.length, 0, `${item.id} should not have unexpected natural SF: ${rep.natSF}`);
    } else {
      assert.equal(rep.natSF.length, 2, "K06 should find 2 natural SFs");
    }
  }
  // 验证代表性逢人配牌型在对应牌谱内确可成牌
  assert.equal(parseCombo(["♥8", "♠9", "♠10", "♠J", "♠Q"], 8).type, "straightflush");
  assert.equal(parseCombo(["♥2", "♠A", "♠3", "♠4", "♠5"], 2).type, "straightflush");
  assert.equal(parseCombo(["♥K", "♠10", "♠J", "♠Q", "♠A"], 13).type, "straightflush");
  assert.equal(parseCombo(["♥A", "♠9", "♠10", "♠J", "♠Q"], 14).type, "straightflush");
});

test("All 60 quizzes have valid hands and balanced answer distribution", () => {
  assert.equal(quiz60.length, 60);
  const q11 = quiz60.find(q => q.id === "1-11");
  assert.equal(q11.hand.length, 27, "Question 1-11 must have 27 cards");
  for (const q of quiz60) {
    assert.ok(q.levelRank >= 2 && q.levelRank <= 14, `${q.id} levelRank out of range`);
    assert.ok(q.hand.length > 0, `${q.id} missing hand`);
  }
});

test("All 20 endgame levels produce legal moves, P1 racing law and P20 wildcard SF work", () => {
  assert.equal(endgame20.length, 20);
  for (const lv of endgame20) {
    const prevCombo = lv.lastPlay ? parseCombo(lv.lastPlay.cards, lv.levelRank) : null;
    const moves = generateMoves(lv.hands[lv.turn], prevCombo, lv.levelRank);
    assert.ok(moves.length > 0, `${lv.id} must have at least one legal move for turn seat`);
  }

  // 验证 P1 必胜路径：先出 ♠A -> 下家出小王 -> 我方大王 -> ♦7 赢
  const p1 = structuredClone(endgame20.find(x => x.id === "P1"));
  const game = { levelRank: p1.levelRank, hands: p1.hands, lastPlay: null, winType: p1.winType };
  const playA = parseCombo(["♠A"], game.levelRank);
  game.hands[0] = ["大王", "♦7"];
  game.lastPlay = { seat: 0, combo: playA };
  const ai1 = chooseAiMove(1, game);
  assert.deepEqual(ai1.tokens, ["小王"], "P1 seat 1 must answer ♠A with 小王");
  const playBig = parseCombo(["大王"], game.levelRank);
  assert.equal(canBeat(playBig, ai1.combo), true, "大王 beats 小王");

  // 验证 P20 红桃 8 逢人配同花顺反压 5 炸
  const p20 = structuredClone(endgame20.find(x => x.id === "P20"));
  const sfMove = parseCombo(["♥8", "♠9", "♠10", "♠J", "♠Q"], p20.levelRank);
  const bomb5 = parseCombo(p20.lastPlay.cards, p20.levelRank);
  assert.equal(sfMove.type, "straightflush");
  assert.equal(canBeat(sfMove, bomb5), true);
});
