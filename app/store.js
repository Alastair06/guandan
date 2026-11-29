import { localDateStr } from "./utils.js";

export const STORAGE_KEY = "guandan_trainer_v5";
const LEGACY_KEYS = ["guandan_workbook_v4", "guandan_workbook_v3", "guandan_coach_v2", "guandan_coach_v1"];

export function createDefaultState() {
  return {
    version: 5,
    dealCount: 0,
    classicDone: [],
    readGuides: [],
    sopChecks: {},
    customMottos: [],
    quizAnswers: {},
    wrongBook: [],
    clearedLevels: [],
    reviews: [],
    uiPrefs: {
      activeTab: "deal",
      dealMode: "sort",
      lastStage: 1,
      lastQid: "1-1"
    }
  };
}

function normalizeCustomMottos(raw) {
  if (!Array.isArray(raw)) return [];
  const today = localDateStr();
  return raw.map((item, idx) => {
    if (typeof item === "string") {
      return { id: `m_mig_${idx}_${Date.now()}`, text: item, createdAt: today };
    }
    if (item && typeof item === "object" && typeof item.text === "string") {
      return {
        id: String(item.id || `m_${idx}_${Date.now()}`),
        text: item.text,
        createdAt: String(item.createdAt || today)
      };
    }
    return null;
  }).filter(x => x && x.text.trim());
}

function normalizeReviews(raw) {
  if (!Array.isArray(raw)) return [];
  const today = localDateStr();
  return raw.map((r, idx) => {
    if (!r || typeof r !== "object" || typeof r.spot !== "string") return null;
    return {
      id: String(r.id || `rv_${idx}_${Date.now()}`),
      date: String(r.date || today),
      slice: String(r.slice || "实战复盘"),
      level: String(r.level || "实战局"),
      spot: r.spot,
      action: String(r.action || "未填写"),
      lesson: String(r.lesson || "")
    };
  }).filter(Boolean);
}

function safeJsonParse(raw) {
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw);
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : null;
  } catch (e) {
    return null;
  }
}

export function loadState() {
  const base = createDefaultState();
  try {
    const v5Raw = safeJsonParse(localStorage.getItem(STORAGE_KEY));
    if (v5Raw) {
      return sanitizeStateObject(v5Raw, base);
    }

    // 首次升级自动迁移练习册 v4/v3 与随身教练 v2/v1 资产
    const wbRaw = safeJsonParse(localStorage.getItem("guandan_workbook_v4")) || safeJsonParse(localStorage.getItem("guandan_workbook_v3"));
    const coachRaw = safeJsonParse(localStorage.getItem("guandan_coach_v2")) || safeJsonParse(localStorage.getItem("guandan_coach_v1"));

    if (wbRaw) {
      if (typeof wbRaw.dealCount === "number") base.dealCount = wbRaw.dealCount;
      if (Array.isArray(wbRaw.classicDone)) base.classicDone = wbRaw.classicDone.map(String);
      if (Array.isArray(wbRaw.readGuides)) {
        const legacyMap = { g1: "d1", g2: "d2", g3: "d3", g4: "d4", g5: "d5", g6: "d6", g7: "g0" };
        base.readGuides = Array.from(new Set(wbRaw.readGuides.map(id => legacyMap[String(id)] || String(id))));
      }
      if (wbRaw.sopChecks && typeof wbRaw.sopChecks === "object") base.sopChecks = wbRaw.sopChecks;
      base.customMottos = normalizeCustomMottos(wbRaw.customMottos);
      base.reviews = normalizeReviews(wbRaw.reviews);
    }

    if (coachRaw) {
      if (coachRaw.answers && typeof coachRaw.answers === "object") {
        Object.entries(coachRaw.answers).forEach(([qid, ans]) => {
          if (ans && typeof ans === "object") {
            base.quizAnswers[qid] = {
              chosenOrig: String(ans.chosenOrig || "A"),
              correct: Boolean(ans.correct),
              updatedAt: localDateStr()
            };
            if (!ans.correct && !base.wrongBook.includes(qid)) {
              base.wrongBook.push(qid);
            }
          }
        });
      }
      if (Array.isArray(coachRaw.clearedLevels)) {
        base.clearedLevels = coachRaw.clearedLevels.map(String);
      }
      if (typeof coachRaw.currentStage === "number") base.uiPrefs.lastStage = coachRaw.currentStage;
      if (typeof coachRaw.currentQid === "string") base.uiPrefs.lastQid = coachRaw.currentQid;
    }

    if (wbRaw || coachRaw) {
      saveState(base);
    }
  } catch (e) {}
  return base;
}

export function sanitizeStateObject(parsed, fallbackBase = createDefaultState()) {
  const next = structuredClone(fallbackBase);
  if (typeof parsed.dealCount === "number" && Number.isFinite(parsed.dealCount)) {
    next.dealCount = Math.max(0, Math.floor(parsed.dealCount));
  }
  if (Array.isArray(parsed.classicDone)) next.classicDone = Array.from(new Set(parsed.classicDone.map(String)));
  if (Array.isArray(parsed.readGuides)) next.readGuides = Array.from(new Set(parsed.readGuides.map(String)));
  if (parsed.sopChecks && typeof parsed.sopChecks === "object" && !Array.isArray(parsed.sopChecks)) {
    next.sopChecks = Object.fromEntries(Object.entries(parsed.sopChecks).map(([k, v]) => [String(k), Boolean(v)]));
  }
  next.customMottos = normalizeCustomMottos(parsed.customMottos);
  next.reviews = normalizeReviews(parsed.reviews);

  if (parsed.quizAnswers && typeof parsed.quizAnswers === "object" && !Array.isArray(parsed.quizAnswers)) {
    Object.entries(parsed.quizAnswers).forEach(([qid, ans]) => {
      if (ans && typeof ans === "object") {
        next.quizAnswers[String(qid)] = {
          chosenOrig: String(ans.chosenOrig || "A"),
          correct: Boolean(ans.correct),
          updatedAt: String(ans.updatedAt || localDateStr())
        };
      }
    });
  }
  if (Array.isArray(parsed.wrongBook)) next.wrongBook = Array.from(new Set(parsed.wrongBook.map(String)));
  if (Array.isArray(parsed.clearedLevels)) next.clearedLevels = Array.from(new Set(parsed.clearedLevels.map(String)));

  if (parsed.uiPrefs && typeof parsed.uiPrefs === "object") {
    if (typeof parsed.uiPrefs.activeTab === "string") next.uiPrefs.activeTab = parsed.uiPrefs.activeTab;
    if (typeof parsed.uiPrefs.dealMode === "string") next.uiPrefs.dealMode = parsed.uiPrefs.dealMode;
    if (typeof parsed.uiPrefs.lastStage === "number") next.uiPrefs.lastStage = parsed.uiPrefs.lastStage;
    if (typeof parsed.uiPrefs.lastQid === "string") next.uiPrefs.lastQid = parsed.uiPrefs.lastQid;
  }
  return next;
}

export function saveState(stateObj) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stateObj));
  } catch (e) {}
}

/** 彻底清空新版及全部历史版本存储键，避免旧版缓存回退复活。 */
export function clearAllStorage() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    LEGACY_KEYS.forEach(k => localStorage.removeItem(k));
  } catch (e) {}
  return createDefaultState();
}

export function importBackupJson(rawText) {
  const parsed = safeJsonParse(rawText);
  if (!parsed) return null;
  return sanitizeStateObject(parsed, createDefaultState());
}
