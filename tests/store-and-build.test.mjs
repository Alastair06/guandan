import test from "node:test";
import assert from "node:assert/strict";
import { STORAGE_KEY, loadState, clearAllStorage, importBackupJson } from "../app/store.js";

test("Store migrates legacy workbook v4 and coach v2 and wipes all keys on clear", () => {
  const mem = {
    guandan_workbook_v4: JSON.stringify({
      dealCount: 5,
      classicDone: ["K02"],
      readGuides: ["g2", "g7"],
      customMottos: ["老口诀"]
    }),
    guandan_coach_v2: JSON.stringify({
      answers: { "2-1": { chosenOrig: "B", correct: false } },
      clearedLevels: ["P3"]
    })
  };
  globalThis.localStorage = {
    getItem: (k) => mem[k] ?? null,
    setItem: (k, v) => { mem[k] = String(v); },
    removeItem: (k) => { delete mem[k]; }
  };

  const state = loadState();
  assert.equal(state.dealCount, 5);
  assert.deepEqual(state.readGuides, ["d2", "g0"]);
  assert.equal(state.customMottos[0].text, "老口诀");
  assert.ok(state.wrongBook.includes("2-1"));
  assert.ok(state.clearedLevels.includes("P3"));
  assert.ok(mem[STORAGE_KEY]);

  const imported = importBackupJson('{"dealCount": 12, "customMottos": ["<script>alert(1)</script>"]}');
  assert.equal(imported.dealCount, 12);
  assert.equal(imported.customMottos[0].text, "<script>alert(1)</script>");
  assert.equal(importBackupJson("not-json"), null);

  clearAllStorage();
  assert.equal(mem[STORAGE_KEY], undefined);
  assert.equal(mem.guandan_workbook_v4, undefined);
  assert.equal(mem.guandan_coach_v2, undefined);
});

test("Store persists and sanitizes table uiPrefs (counterExpanded, coachOn, scenario modes, legacy migration)", () => {
  const imp = importBackupJson(JSON.stringify({
    uiPrefs: {
      counterOpen: false,
      counterExpanded: true,
      coachOn: false,
      fastSpeed: true,
      fireMode: false,
      tableMode: "assist"
    }
  }));
  assert.equal(imp.uiPrefs.counterOpen, false);
  assert.equal(imp.uiPrefs.counterExpanded, true);
  assert.equal(imp.uiPrefs.coachOn, false);
  assert.equal(imp.uiPrefs.fastSpeed, true);
  assert.equal(imp.uiPrefs.fireMode, false);
  assert.equal(imp.uiPrefs.tableMode, "assist");

  const migrated = importBackupJson(JSON.stringify({ uiPrefs: { tableMode: "midgame" } }));
  assert.equal(migrated.uiPrefs.tableMode, "random");
});
