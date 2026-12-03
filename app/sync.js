import { sanitizeStateObject, createDefaultState, stripSecretsForExport } from "./store.js";

const GIST_FILENAME = "guandan-trainer-state.json";

/**
 * 双向无损合并本地与云端状态：
 * - 进度集合取并集（classicDone / readGuides / clearedLevels）
 * - 列表按 ID 去重合并（customMottos / customHands / reviews）
 * - quizAnswers 按 updatedAt 取最新；dealCount 取较大值
 * - 保留本地 syncConfig（避免覆盖 Token）
 */
export function mergeStates(localState, remoteRaw) {
  const remote = sanitizeStateObject(remoteRaw || {}, createDefaultState());
  const merged = structuredClone(localState);

  merged.dealCount = Math.max(localState.dealCount || 0, remote.dealCount || 0);
  merged.classicDone = Array.from(new Set([...(localState.classicDone || []), ...(remote.classicDone || [])]));
  merged.readGuides = Array.from(new Set([...(localState.readGuides || []), ...(remote.readGuides || [])]));
  merged.clearedLevels = Array.from(new Set([...(localState.clearedLevels || []), ...(remote.clearedLevels || [])]));
  merged.sopChecks = { ...(remote.sopChecks || {}), ...(localState.sopChecks || {}) };

  const mergeById = (arrA, arrB) => {
    const map = new Map();
    for (const item of [...(arrB || []), ...(arrA || [])]) {
      if (item && item.id) map.set(item.id, item);
    }
    return Array.from(map.values());
  };
  merged.customMottos = mergeById(localState.customMottos, remote.customMottos);
  merged.customHands = mergeById(localState.customHands, remote.customHands);
  merged.reviews = mergeById(localState.reviews, remote.reviews);

  const answers = { ...(remote.quizAnswers || {}) };
  for (const [qid, localAns] of Object.entries(localState.quizAnswers || {})) {
    const remAns = answers[qid];
    if (!remAns || String(localAns.updatedAt || "") >= String(remAns.updatedAt || "")) {
      answers[qid] = localAns;
    }
  }
  merged.quizAnswers = answers;
  merged.wrongBook = Array.from(new Set([...(localState.wrongBook || []), ...(remote.wrongBook || [])]));
  merged.wrongStreaks = { ...(remote.wrongStreaks || {}), ...(localState.wrongStreaks || {}) };
  merged.wrongDates = { ...(remote.wrongDates || {}), ...(localState.wrongDates || {}) };
  merged.syncConfig = { ...(localState.syncConfig || {}) };

  return merged;
}

/**
 * 与 GitHub 私有 Gist 执行零后端双向同步（仅在用户主动填写 Token 并触发时发起请求）。
 */
export async function syncWithGithubGist(localState) {
  const token = (localState.syncConfig?.token || "").trim();
  const gistId = (localState.syncConfig?.gistId || "").trim();
  if (!token) {
    throw new Error("请先填写带 gist 权限的 GitHub Personal Access Token");
  }

  const headers = {
    "Accept": "application/vnd.github+json",
    "Authorization": `Bearer ${token}`,
    "Content-Type": "application/json"
  };

  let merged = structuredClone(localState);
  let targetGistId = gistId;

  if (targetGistId) {
    const getRes = await fetch(`https://api.github.com/gists/${encodeURIComponent(targetGistId)}`, { headers });
    if (!getRes.ok) {
      throw new Error(`拉取 Gist 失败（HTTP ${getRes.status}），请检查 Token 或 Gist ID`);
    }
    const gistData = await getRes.json();
    const fileObj = gistData.files && gistData.files[GIST_FILENAME];
    if (fileObj && fileObj.content) {
      try {
        const remoteObj = JSON.parse(fileObj.content);
        merged = mergeStates(localState, remoteObj);
      } catch (e) {}
    }

    const payload = stripSecretsForExport(merged);
    const patchRes = await fetch(`https://api.github.com/gists/${encodeURIComponent(targetGistId)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        files: { [GIST_FILENAME]: { content: JSON.stringify(payload, null, 2) } }
      })
    });
    if (!patchRes.ok) {
      throw new Error(`写入 Gist 失败（HTTP ${patchRes.status}）`);
    }
  } else {
    const payload = stripSecretsForExport(merged);
    const createRes = await fetch("https://api.github.com/gists", {
      method: "POST",
      headers,
      body: JSON.stringify({
        description: "Guandan Trainer Private Sync Backup",
        public: false,
        files: { [GIST_FILENAME]: { content: JSON.stringify(payload, null, 2) } }
      })
    });
    if (!createRes.ok) {
      throw new Error(`创建私有 Gist 失败（HTTP ${createRes.status}），请确认 Token 具备 gist 权限`);
    }
    const created = await createRes.json();
    targetGistId = created.id;
  }

  merged.syncConfig = {
    token,
    gistId: targetGistId,
    lastSyncAt: new Date().toLocaleString("zh-CN", { hour12: false })
  };
  return merged;
}
