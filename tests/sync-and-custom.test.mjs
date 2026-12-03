import test from "node:test";
import assert from "node:assert/strict";
import { createDefaultState, stripSecretsForExport, importBackupJson } from "../app/store.js";
import { mergeStates } from "../app/sync.js";

test("stripSecretsForExport redacts GitHub token and preserves gistId", () => {
  const st = createDefaultState();
  st.syncConfig = { token: "ghp_super_secret_token", gistId: "abc123", lastSyncAt: "2026-12-03" };
  const safe = stripSecretsForExport(st);
  assert.equal(safe.syncConfig.token, "");
  assert.equal(safe.syncConfig.gistId, "abc123");
  assert.equal(st.syncConfig.token, "ghp_super_secret_token", "Original state must remain intact");
});

test("mergeStates merges local and remote progress losslessly without overwriting token", () => {
  const local = createDefaultState();
  local.dealCount = 5;
  local.classicDone = ["K01"];
  local.clearedLevels = ["P1", "P2"];
  local.customHands = [{
    id: "U_1", title: "本地牌谱", levelRank: 8, context: "测试",
    hand: Array(27).fill("♠A"), createdAt: "2026-12-03"
  }];
  local.syncConfig = { token: "ghp_local_only", gistId: "g1", lastSyncAt: "" };

  const remote = createDefaultState();
  remote.dealCount = 12;
  remote.classicDone = ["K01", "K02"];
  remote.clearedLevels = ["P2", "P11", "P20"];
  remote.reviews = [{ id: "rv_remote", date: "2026-12-02", slice: "残局卡位", level: "打8", spot: "报5", action: "出对", lesson: "稳" }];
  remote.quizAnswers = { "1-1": { chosenOrig: "A", correct: true, updatedAt: "2026-12-03" } };

  const merged = mergeStates(local, remote);
  assert.equal(merged.dealCount, 12);
  assert.deepEqual(merged.classicDone.sort(), ["K01", "K02"]);
  assert.deepEqual(merged.clearedLevels.sort(), ["P1", "P11", "P2", "P20"]);
  assert.equal(merged.customHands.length, 1);
  assert.equal(merged.reviews.length, 1);
  assert.equal(merged.quizAnswers["1-1"].correct, true);
  assert.equal(merged.syncConfig.token, "ghp_local_only");
});

test("importBackupJson preserves customHands, wrongStreaks and existing local syncConfig", () => {
  const raw = JSON.stringify({
    dealCount: 7,
    wrongBook: ["1-1"],
    wrongStreaks: { "1-1": 1 },
    wrongDates: { "1-1": "2026-11-28" },
    customHands: [{
      id: "U_99", title: "测试牌谱", levelRank: 5, context: "备注",
      hand: Array(27).fill("♥8")
    }]
  });
  const imported = importBackupJson(raw, { token: "ghp_keep", gistId: "g9", lastSyncAt: "" });
  assert.equal(imported.dealCount, 7);
  assert.equal(imported.wrongStreaks["1-1"], 1);
  assert.equal(imported.customHands.length, 1);
  assert.equal(imported.syncConfig.token, "ghp_keep");
});
