#!/usr/bin/env python3
"""
数据质量与红线规范自动化门禁（SPEC-002）。
任何牌谱缺陷、非法牌面、选项失衡、思考草稿外泄或违禁排版符号均会直接阻断构建。
"""
import json
import sys
import re
from collections import Counter
from pathlib import Path

SRC_DIR = Path(__file__).resolve().parent.parent
PROJECT_DIR = SRC_DIR.parent
DATA_DIR = SRC_DIR / "data"

VALID_SUITS = {"♠", "♥", "♣", "♦"}
VALID_RANKS = {"2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"}
RANK_BASE = {
    "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7,
    "8": 8, "9": 9, "10": 10, "J": 11, "Q": 12, "K": 13, "A": 14
}
SEQS = [[14, 2, 3, 4, 5]] + [[s, s + 1, s + 2, s + 3, s + 4] for s in range(2, 11)]
FORBIDDEN_WORDS = ["咬合", "透视仪", "精密检测仪", "硬核底线", "探针"]


def validate_tokens(tokens, label, errors):
    cnt = Counter(tokens)
    for tok, n in cnt.items():
        if n > 2:
            errors.append(f"[{label}] 非法重复牌超过 2 张: {tok} x{n}")
        if tok not in ("大王", "小王"):
            if len(tok) < 2 or tok[0] not in VALID_SUITS or tok[1:] not in VALID_RANKS:
                errors.append(f"[{label}] 非法牌面字符: {tok!r}")


def check_text_hygiene(text, label, errors):
    if "—" in text or "–" in text:
        errors.append(f"[{label}] 出现长破折号: {text[:60]}")
    if "**" in text:
        errors.append(f"[{label}] 出现未渲染 Markdown 星号: {text[:60]}")
    for pat in ("？不", "？看实际", "？看清", "？按", "？错", "？万一", "？等等"):
        if pat in text:
            errors.append(f"[{label}] 疑似残留草稿问句 ({pat}): {text[:60]}")
    for fw in FORBIDDEN_WORDS:
        if fw in text:
            errors.append(f"[{label}] 命中禁用词 {fw}: {text[:60]}")


def find_natural_sfs(hand, exclude_bases=None):
    exclude_bases = exclude_bases or set()
    sfs = []
    for s in VALID_SUITS:
        sb = {
            RANK_BASE[t[1:]]
            for t in hand
            if t not in ("大王", "小王") and t[0] == s and RANK_BASE[t[1:]] not in exclude_bases
        }
        for seq in SEQS:
            if all(b in sb for b in seq):
                sfs.append((s, seq))
    return sfs


def main():
    errors = []

    # 1. 校验 classic-27.json
    classic = json.loads((DATA_DIR / "classic-27.json").read_text(encoding="utf-8"))
    if len(classic) != 20:
        errors.append(f"classic-27.json 数量应为 20，当前为 {len(classic)}")

    seen_cids = set()
    for item in classic:
        cid = item["id"]
        if cid in seen_cids:
            errors.append(f"classic-27.json ID 重复: {cid}")
        seen_cids.add(cid)

        hand = item["hand"]
        if len(hand) != 27:
            errors.append(f"[{cid}] 手牌数量 {len(hand)} != 27")
        validate_tokens(hand, cid, errors)

        if not (2 <= int(item["levelRank"]) <= 14):
            errors.append(f"[{cid}] 非法 levelRank: {item['levelRank']}")
        if cid == "K07" and item["levelRank"] != 14:
            errors.append(f"[K07] 守 A 局 levelRank 必须为 14，当前为 {item['levelRank']}")

        # 仅 K06 允许天然无配同花顺（K01 的 K 在 4K 中且 8-9-10-J-Q 需配牌）
        rc = Counter(t if t in ("大王", "小王") else t[1:] for t in hand)
        bomb_bases = {RANK_BASE[k] for k, v in rc.items() if k not in ("大王", "小王") and v >= 4}
        if cid != "K06":
            nat_sfs = find_natural_sfs(hand, exclude_bases=bomb_bases)
            if nat_sfs:
                errors.append(f"[{cid}] 存在非预期天然同花顺（忽略炸弹基点后）: {nat_sfs}")

        for field in ("title", "context", "targetHands", "motto"):
            check_text_hygiene(item[field], f"{cid}.{field}", errors)
        for idx, s in enumerate(item["solution"]):
            check_text_hygiene(s, f"{cid}.solution[{idx}]", errors)

    # 2. 校验 reference.json 与 stages
    ref = json.loads((DATA_DIR / "reference.json").read_text(encoding="utf-8"))
    stages = ref["stages"]
    stage_qids = []
    for st in stages:
        stage_qids.extend(st["questionIds"])
        for k in ("name", "subtitle", "goal", "avoid"):
            check_text_hygiene(st[k], f"stage.{st['id']}.{k}", errors)

    if len(ref["endgameTable"]) != 10:
        errors.append("endgameTable 必须包含 1 至 10 张共 10 行")
    if len(ref["defaultMottos"]) != 10:
        errors.append("defaultMottos 必须包含 10 条核心口诀")
    check_text_hygiene(json.dumps(ref, ensure_ascii=False), "reference.json", errors)

    # 3. 校验 quiz-60.json
    quizzes = json.loads((DATA_DIR / "quiz-60.json").read_text(encoding="utf-8"))
    if len(quizzes) != 60:
        errors.append(f"quiz-60.json 数量应为 60，当前为 {len(quizzes)}")

    qids = [q["id"] for q in quizzes]
    if len(set(qids)) != len(qids):
        errors.append("quiz-60.json 存在重复题号")
    if set(qids) != set(stage_qids):
        errors.append(f"stages.questionIds 与 quiz-60.json 未完全对齐: diff={set(qids) ^ set(stage_qids)}")

    ans_dist = Counter(q["correct"] for q in quizzes)
    for k, cnt in ans_dist.items():
        if cnt > 24:
            errors.append(f"quiz-60.json 正确答案 {k} 占比过高 ({cnt}/60 > 40%)")

    for q in quizzes:
        qid = q["id"]
        validate_tokens(q["hand"], f"quiz.{qid}", errors)
        if q["slice"] == "起手理牌" and len(q["hand"]) != 27:
            errors.append(f"[quiz.{qid}] 起手理牌题必须包含完整 27 张牌，当前 {len(q['hand'])}")
        opt_keys = [o["key"] for o in q["options"]]
        if q["correct"] not in opt_keys:
            errors.append(f"[quiz.{qid}] correct={q['correct']} 不在 options 中")
        check_text_hygiene(json.dumps(q, ensure_ascii=False), f"quiz.{qid}", errors)

    # 4. 校验 endgame-20.json（同时兼容旧文件名）
    eg_path = DATA_DIR / "endgame-20.json"
    if not eg_path.exists():
        eg_path = DATA_DIR / "endgame-10.json"
    endgames = json.loads(eg_path.read_text(encoding="utf-8"))
    if len(endgames) != 20:
        errors.append(f"{eg_path.name} 数量应为 20，当前为 {len(endgames)}")

    for lv in endgames:
        lid = lv["id"]
        all_cards = [c for h in lv["hands"] for c in h]
        if lv.get("lastPlay") and lv["lastPlay"].get("cards"):
            all_cards.extend(lv["lastPlay"]["cards"])
        validate_tokens(all_cards, f"endgame.{lid}", errors)
        check_text_hygiene(json.dumps(lv, ensure_ascii=False), f"endgame.{lid}", errors)

    if errors:
        print(f"VALIDATE_FAILED ({len(errors)} errors):")
        for e in errors:
            print(" -", e)
        sys.exit(1)

    print(
        f"VALIDATE_OK: classic={len(classic)}, quiz={len(quizzes)} "
        f"(ans={dict(sorted(ans_dist.items()))}), endgames={len(endgames)}"
    )


if __name__ == "__main__":
    main()
