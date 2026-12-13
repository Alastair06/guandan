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
    customHands: [],
    quizAnswers: {},
    wrongBook: [],
    wrongStreaks: {},
    wrongDates: {},
    clearedLevels: [],
    reviews: [],
    syncConfig: {
      token: "",
      gistId: "",
      lastSyncAt: ""
    },
    uiPrefs: {
      activeTab: "deal",
      dealMode: "sort",
      lastStage: 1,
      lastQid: "1-1",
      soundOn: true,
      counterOpen: true,
      counterExpanded: false,
      coachOn: true,
      fireMode: true,
      fastSpeed: false,
      tableMode: "random"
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

function normalizeCustomHands(raw) {
  if (!Array.isArray(raw)) return [];
  const today = localDateStr();
  return raw.map((item, idx) => {
    if (!item || typeof item !== "object" || !Array.isArray(item.hand) || item.hand.length !== 27) return null;
    const lv = Number(item.levelRank);
    return {
      id: String(item.id || `U${idx + 1}_${Date.now()}`),
      title: String(item.title || `我的牌谱 ${idx + 1}`).trim(),
      tag: "个人牌谱",
      levelRank: lv >= 2 && lv <= 14 ? lv : 8,
      context: String(item.context || "线下实战录入的 27 张真实牌面").trim(),
      hand: item.hand.map(String),
      createdAt: String(item.createdAt || today)
    };
  }).filter(Boolean);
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
        const today = localDateStr();
        Object.entries(coachRaw.answers).forEach(([qid, ans]) => {
          if (ans && typeof ans === "object") {
            base.quizAnswers[qid] = {
              chosenOrig: String(ans.chosenOrig || "A"),
              correct: Boolean(ans.correct),
              updatedAt: today
            };
            if (!ans.correct && !base.wrongBook.includes(qid)) {
              base.wrongBook.push(qid);
              base.wrongDates[qid] = today;
              base.wrongStreaks[qid] = 0;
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
  next.customHands = normalizeCustomHands(parsed.customHands);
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
  if (parsed.wrongStreaks && typeof parsed.wrongStreaks === "object" && !Array.isArray(parsed.wrongStreaks)) {
    Object.entries(parsed.wrongStreaks).forEach(([k, v]) => {
      next.wrongStreaks[String(k)] = Math.max(0, Math.floor(Number(v) || 0));
    });
  }
  if (parsed.wrongDates && typeof parsed.wrongDates === "object" && !Array.isArray(parsed.wrongDates)) {
    Object.entries(parsed.wrongDates).forEach(([k, v]) => {
      next.wrongDates[String(k)] = String(v || localDateStr());
    });
  }
  if (Array.isArray(parsed.clearedLevels)) next.clearedLevels = Array.from(new Set(parsed.clearedLevels.map(String)));

  if (parsed.syncConfig && typeof parsed.syncConfig === "object") {
    if (typeof parsed.syncConfig.token === "string") next.syncConfig.token = parsed.syncConfig.token.trim();
    if (typeof parsed.syncConfig.gistId === "string") next.syncConfig.gistId = parsed.syncConfig.gistId.trim();
    if (typeof parsed.syncConfig.lastSyncAt === "string") next.syncConfig.lastSyncAt = parsed.syncConfig.lastSyncAt;
  }

  if (parsed.uiPrefs && typeof parsed.uiPrefs === "object") {
    if (typeof parsed.uiPrefs.activeTab === "string") next.uiPrefs.activeTab = parsed.uiPrefs.activeTab;
    if (typeof parsed.uiPrefs.dealMode === "string") next.uiPrefs.dealMode = parsed.uiPrefs.dealMode;
    if (typeof parsed.uiPrefs.lastStage === "number") next.uiPrefs.lastStage = parsed.uiPrefs.lastStage;
    if (typeof parsed.uiPrefs.lastQid === "string") next.uiPrefs.lastQid = parsed.uiPrefs.lastQid;
    if (typeof parsed.uiPrefs.soundOn === "boolean") next.uiPrefs.soundOn = parsed.uiPrefs.soundOn;
    if (typeof parsed.uiPrefs.counterOpen === "boolean") next.uiPrefs.counterOpen = parsed.uiPrefs.counterOpen;
    if (typeof parsed.uiPrefs.counterExpanded === "boolean") next.uiPrefs.counterExpanded = parsed.uiPrefs.counterExpanded;
    if (typeof parsed.uiPrefs.coachOn === "boolean") next.uiPrefs.coachOn = parsed.uiPrefs.coachOn;
    if (typeof parsed.uiPrefs.fastSpeed === "boolean") next.uiPrefs.fastSpeed = parsed.uiPrefs.fastSpeed;
    if (typeof parsed.uiPrefs.fireMode === "boolean") next.uiPrefs.fireMode = parsed.uiPrefs.fireMode;
    if (["random", "tribute", "wild", "assist", "ace", "classic"].includes(parsed.uiPrefs.tableMode)) {
      next.uiPrefs.tableMode = parsed.uiPrefs.tableMode;
    } else if (parsed.uiPrefs.tableMode === "midgame") {
      next.uiPrefs.tableMode = "random";
    }
  }
  return next;
}

export function saveState(stateObj) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stateObj));
  } catch (e) {}
}

/** 导出脱敏后的状态对象（绝不泄露 GitHub Token）。 */
export function stripSecretsForExport(stateObj) {
  const clone = structuredClone(stateObj);
  if (clone.syncConfig) {
    clone.syncConfig = { token: "", gistId: clone.syncConfig.gistId || "", lastSyncAt: clone.syncConfig.lastSyncAt || "" };
  }
  return clone;
}

/** 彻底清空新版及全部历史版本存储键，避免旧版缓存回退复活。 */
export function clearAllStorage() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    LEGACY_KEYS.forEach(k => localStorage.removeItem(k));
  } catch (e) {}
  return createDefaultState();
}

export function importBackupJson(rawText, preserveSyncConfig = null) {
  const parsed = safeJsonParse(rawText);
  if (!parsed) return null;
  const clean = sanitizeStateObject(parsed, createDefaultState());
  if (preserveSyncConfig && !clean.syncConfig.token) {
    clean.syncConfig = { ...preserveSyncConfig };
  }
  return clean;
}
