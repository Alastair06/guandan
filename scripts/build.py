#!/usr/bin/env python3
"""
双产物同源构建脚本（SPEC-003）：
1. 编译 16 篇教程 Markdown（严格修复嵌套列表 <ol> 编号重置缺陷）及 src/data/*.json -> src/app/bundle-data.js；
2. 构建 GitHub Pages 多文件 PWA 包 -> src/dist/pages/（带内容指纹 Service Worker）；
3. 构建本地双击即用单文件离线 HTML -> 08-掼蛋/掼蛋练习册.html（支持 file:// 协议直接打开）。
"""
import argparse
import base64
import hashlib
import html as html_lib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

SRC_DIR = Path(__file__).resolve().parent.parent
PROJECT_DIR = SRC_DIR.parent
DATA_DIR = SRC_DIR / "data"
DIST_PAGES = SRC_DIR / "dist" / "pages"
SINGLE_OUT = PROJECT_DIR / "掼蛋练习册.html"

GUIDE_SOURCES = [
    ("t1", "第 1 阶：入门立下限", 1, "战术研究/01-起手理牌、逢人配与角色定位.md"),
    ("t2", "第 1 阶：入门立下限", 1, "战术研究/02-中局配合、信号传递与牌权切换.md"),
    ("t4", "第 1 阶：入门立下限", 1, "战术研究/04-残局卡位、报牌算牌与防守公式.md"),
    ("t5", "第 1 阶：入门立下限", 1, "战术研究/05-极简记牌、进还贡博弈与打A过A.md"),
    ("d2", "第 2 阶：配合及炸弹", 2, "深度研究/02-主攻战法与助攻战法双体系深度拆解.md"),
    ("t3", "第 2 阶：配合及炸弹", 2, "战术研究/03-炸弹博弈、时机判断与骗炸战术.md"),
    ("d1", "第 3 阶：拆炸算残局", 3, "深度研究/01-牌力量化、组牌七要素与头牌掩护机制.md"),
    ("d3", "第 3 阶：拆炸算残局", 3, "深度研究/03-组合牌型灵活性与中局“变牌易容术”.md"),
    ("d4", "第 3 阶：拆炸算残局", 3, "深度研究/04-残局十一口诀底层逻辑、尾牌原理与赛马模型.md"),
    ("d5", "第 4 阶：记牌控默契", 4, "深度研究/05-零负担记牌八法与动态算牌三步骤.md"),
    ("d6", "第 4 阶：记牌控默契", 4, "深度研究/06-高阶双打合法牌语、反向留风与职场应酬局策略.md"),
    ("d7", "第 4 阶：实战专题", 4, "深度研究/07-万副牌蒙特卡洛概率验证与口诀真相.md"),
    ("d8", "第 4 阶：实战专题", 4, "深度研究/08-三局四家明牌全盘逐手复盘.md"),
    ("d9", "第 4 阶：实战专题", 4, "深度研究/09-出差局规则口径速对与领跑逆风专项.md"),
    ("d10", "第 4 阶：实战专题", 4, "深度研究/10-牌桌心理博弈与前三圈三家画像法.md"),
    ("g0", "延伸权威资料清单", 1, "00-A-权威资料与资深高手教程搜集清单.md"),
]

# 严格按拓扑依赖顺序串联，用于生成单文件离线版
BUNDLE_JS_ORDER = [
    "engine/cards.js",
    "engine/combos.js",
    "engine/analyzer.js",
    "engine/tribute.js",
    "engine/endgame-ai.js",
    "engine/midgame-gen.js",
    "engine/scenario-dealer.js",
    "engine/coach-reviewer.js",
    "engine/memory-drill.js",
    "app/utils.js",
    "app/store.js",
    "app/sync.js",
    "app/bundle-data.js",
    "app/view-deal.js",
    "app/view-arena.js",
    "app/view-guide.js",
    "app/view-ref.js",
    "app/view-review.js",
    "app/view-table.js",
    "app/main.js",
]


def clean_prose(text: str) -> str:
    text = text.replace("02-个人注意清单", "02-个人避坑清单与核心口诀")
    text = text.replace("—", "：").replace("–", "至")
    return text


def render_inline_md(text: str) -> str:
    text = clean_prose(text)
    # 转换 Obsidian [[link|label]] 或 [[link]]
    text = re.sub(
        r"\[\[([^\]|]+)\|([^\]]+)\]\]",
        lambda m: f"<code>{html_lib.escape(m.group(2).strip())}</code>",
        text,
    )
    text = re.sub(
        r"\[\[([^\]]+)\]\]",
        lambda m: f"<code>{html_lib.escape(m.group(1).strip())}</code>",
        text,
    )
    parts = re.split(r"(`[^`]+`)", text)
    out = []
    for part in parts:
        if part.startswith("`") and part.endswith("`") and len(part) >= 2:
            out.append(f"<code>{html_lib.escape(part[1:-1])}</code>")
        else:
            s = html_lib.escape(part)
            s = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", s)
            out.append(s)
    return "".join(out)


def md_to_html(md_text: str) -> tuple[str, str]:
    """
    健壮的 Markdown 转 HTML 解析器：
    显式维护嵌套列表栈（list_stack: [(tag, indent, li_open)]），
    彻底杜绝 <ol> 嵌套 <ul> 后外层编号重置为 1 的问题。
    """
    lines = md_text.splitlines()
    title = ""
    if lines and lines[0].startswith("# "):
        title = clean_prose(lines[0][2:].strip())
        lines = lines[1:]

    out = []
    # stack items: [tag ("ol"|"ul"), indent_spaces, has_open_li]
    list_stack: list[list] = []
    in_quote = []
    in_table = []

    def close_quote():
        nonlocal in_quote
        if in_quote:
            joined = "<br>".join(render_inline_md(x) for x in in_quote if x.strip())
            if joined:
                out.append(f"<blockquote>{joined}</blockquote>")
            in_quote = []

    def close_table():
        nonlocal in_table
        if not in_table:
            return
        rows = [
            [c.strip() for c in r.strip().strip("|").split("|")]
            for r in in_table
            if r.strip()
        ]
        if len(rows) >= 2 and all(re.match(r"^:?-{2,}:?$", c) for c in rows[1]):
            headers = rows[0]
            body = rows[2:]
            ths = "".join(f"<th>{render_inline_md(h)}</th>" for h in headers)
            trs = "".join(
                "<tr>" + "".join(f"<td>{render_inline_md(c)}</td>" for c in row) + "</tr>"
                for row in body
            )
            out.append(f'<div class="tbl-wrap"><table class="data-tbl"><thead><tr>{ths}</tr></thead><tbody>{trs}</tbody></table></div>')
        in_table = []

    def close_lists_to(target_indent: int):
        while list_stack and list_stack[-1][1] > target_indent:
            tag, _, li_open = list_stack.pop()
            if li_open:
                out.append("</li>")
            out.append(f"</{tag}>")

    def close_all_lists():
        while list_stack:
            tag, _, li_open = list_stack.pop()
            if li_open:
                out.append("</li>")
            out.append(f"</{tag}>")

    for raw in lines:
        s = raw.rstrip()
        stripped = s.strip()

        if stripped.startswith("---"):
            close_quote()
            close_table()
            close_all_lists()
            continue

        # 跳过文末导航链接区，应用内底部已有交互跳转按钮
        if stripped in ("## 关联练习", "## 关联与下一步", "## 下一步实战"):
            break

        if stripped.startswith("|") and stripped.endswith("|"):
            close_quote()
            close_all_lists()
            in_table.append(stripped)
            continue
        close_table()

        if stripped.startswith(">"):
            close_all_lists()
            in_quote.append(stripped.lstrip(">").strip())
            continue
        close_quote()

        if not stripped:
            continue

        m_h = re.match(r"^(#{2,4})\s+(.+)$", stripped)
        if m_h:
            close_all_lists()
            lvl = len(m_h.group(1))
            tag_lvl = min(lvl + 1, 4)  # ## -> h3, ### -> h4
            out.append(f"<h{tag_lvl}>{render_inline_md(m_h.group(2))}</h{tag_lvl}>")
            continue

        m_ul = re.match(r"^(\s*)[-*]\s+(.+)$", s)
        m_ol = re.match(r"^(\s*)\d+\.\s+(.+)$", s)
        if m_ul or m_ol:
            tag = "ul" if m_ul else "ol"
            indent = len((m_ul or m_ol).group(1).replace("\t", "  "))
            body = (m_ul or m_ol).group(2)

            if not list_stack or indent > list_stack[-1][1]:
                out.append(f"<{tag}>")
                list_stack.append([tag, indent, False])
            else:
                close_lists_to(indent)
                if not list_stack or list_stack[-1][0] != tag:
                    if list_stack:
                        old_tag, _, old_li = list_stack.pop()
                        if old_li:
                            out.append("</li>")
                        out.append(f"</{old_tag}>")
                    out.append(f"<{tag}>")
                    list_stack.append([tag, indent, False])
                elif list_stack[-1][2]:
                    out.append("</li>")
                    list_stack[-1][2] = False

            out.append(f"<li>{render_inline_md(body)}")
            list_stack[-1][2] = True
            continue

        close_all_lists()
        out.append(f"<p>{render_inline_md(stripped)}</p>")

    close_quote()
    close_table()
    close_all_lists()
    return title, "\n".join(out)


def build_bundle_js() -> str:
    classic = json.loads((DATA_DIR / "classic-27.json").read_text(encoding="utf-8"))
    quiz = json.loads((DATA_DIR / "quiz-60.json").read_text(encoding="utf-8"))
    eg_file = DATA_DIR / "endgame-20.json" if (DATA_DIR / "endgame-20.json").exists() else DATA_DIR / "endgame-10.json"
    endgame = json.loads(eg_file.read_text(encoding="utf-8"))
    ref = json.loads((DATA_DIR / "reference.json").read_text(encoding="utf-8"))

    guides_cache_path = DATA_DIR / "guides.json"
    all_md_present = all((PROJECT_DIR / rel).exists() for _, _, _, rel in GUIDE_SOURCES)

    if all_md_present:
        guides = []
        for gid, stage_label, quiz_stage, rel_path in GUIDE_SOURCES:
            md_path = PROJECT_DIR / rel_path
            md_txt = md_path.read_text(encoding="utf-8")
            title, html = md_to_html(md_txt)
            guides.append({
                "id": gid,
                "stage": stage_label,
                "quizStage": quiz_stage,
                "title": title or Path(rel_path).stem,
                "html": html,
            })
        guides_cache_path.write_text(json.dumps(guides, ensure_ascii=False, indent=2), encoding="utf-8")
    elif guides_cache_path.exists():
        guides = json.loads(guides_cache_path.read_text(encoding="utf-8"))
    else:
        raise FileNotFoundError("Missing both local Markdown sources and src/data/guides.json")

    payload = {
        "classic27": classic,
        "quiz60": quiz,
        "endgame10": endgame,
        "endgame20": endgame,
        "reference": ref,
        "guides": guides,
    }
    js_txt = "export const BUNDLE_DATA = " + json.dumps(payload, ensure_ascii=False) + ";\n"
    (SRC_DIR / "app" / "bundle-data.js").write_text(js_txt, encoding="utf-8")
    return js_txt


def build_pages_dist():
    if DIST_PAGES.exists():
        shutil.rmtree(DIST_PAGES)
    DIST_PAGES.mkdir(parents=True, exist_ok=True)

    for folder in ("styles", "icons", "engine", "app"):
        shutil.copytree(SRC_DIR / folder, DIST_PAGES / folder)

    for fname in ("index.html", "manifest.json"):
        shutil.copy2(SRC_DIR / fname, DIST_PAGES / fname)

    # 清理页面 HTML 标记注释
    idx_html = (DIST_PAGES / "index.html").read_text(encoding="utf-8")
    for marker in ("<!--PWA_HEAD_START-->", "<!--PWA_HEAD_END-->", "<!--STYLE_TAG-->", "<!--/STYLE_TAG-->", "<!--APP_SCRIPTS-->", "<!--/APP_SCRIPTS-->"):
        idx_html = idx_html.replace(marker + "\n", "").replace(marker, "")
    (DIST_PAGES / "index.html").write_text(idx_html, encoding="utf-8")

    # 按输出目录全部资源计算 SHA-256 前 8 位生成缓存版本号
    h = hashlib.sha256()
    for fpath in sorted(DIST_PAGES.rglob("*")):
        if fpath.is_file():
            h.update(str(fpath.relative_to(DIST_PAGES)).encode("utf-8"))
            h.update(fpath.read_bytes())
    short_hash = h.hexdigest()[:8]

    sw_tpl = (SRC_DIR / "sw.template.js").read_text(encoding="utf-8")
    (DIST_PAGES / "sw.js").write_text(sw_tpl.replace("__HASH__", short_hash), encoding="utf-8")
    return short_hash


def strip_es_module_syntax(js_code: str) -> str:
    cleaned = re.sub(r"^\s*import\b[\s\S]*?\bfrom\s+['\"][^'\"]+['\"];?\s*\n?", "", js_code, flags=re.M)
    lines = []
    for line in cleaned.splitlines():
        line = re.sub(r"^\s*export\s+(?=(const|let|var|function|async\s+function|class)\b)", "", line)
        lines.append(line)
    return "\n".join(lines)


def build_single_offline_html():
    html_tpl = (SRC_DIR / "index.html").read_text(encoding="utf-8")
    css_txt = (
        (SRC_DIR / "styles" / "app.css").read_text(encoding="utf-8")
        + "\n\n"
        + (SRC_DIR / "styles" / "table.css").read_text(encoding="utf-8")
    )

    bundled_js_parts = []
    for rel in BUNDLE_JS_ORDER:
        raw = (SRC_DIR / rel).read_text(encoding="utf-8")
        bundled_js_parts.append(f"// --- {rel} ---\n" + strip_es_module_syntax(raw))
    full_js = "(function(){\n" + "\n\n".join(bundled_js_parts) + "\n})();"

    # 移除仅用于在线 PWA 的 manifest 与 apple-touch-icon 外链
    out = re.sub(r"<!--PWA_HEAD_START-->.*?<!--PWA_HEAD_END-->\s*", "", html_tpl, flags=re.S)
    out = re.sub(r"<!--STYLE_TAG-->.*?<!--/STYLE_TAG-->", f"<style>\n{css_txt}\n</style>", out, flags=re.S)
    out = re.sub(r"<!--APP_SCRIPTS-->.*?<!--/APP_SCRIPTS-->", lambda _: f"<script>\n{full_js}\n</script>", out, flags=re.S)

    token_webp = SRC_DIR / "icons" / "dealer-token.webp"
    if token_webp.is_file():
        b64_token = base64.b64encode(token_webp.read_bytes()).decode("ascii")
        out = out.replace("./icons/dealer-token.webp", f"data:image/webp;base64,{b64_token}")

    SINGLE_OUT.write_text(out, encoding="utf-8")
    return len(out)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--target", choices=("pages", "single", "all"), default="all")
    args = parser.parse_args()

    # 构建前先强制跑数据门禁
    subprocess.run([sys.executable, str(SRC_DIR / "scripts" / "validate_data.py")], check=True)
    build_bundle_js()

    if args.target in ("pages", "all"):
        sw_hash = build_pages_dist()
        print(f"BUILT_PAGES: {DIST_PAGES} (sw_hash={sw_hash})")

    if args.target in ("single", "all"):
        sz = build_single_offline_html()
        print(f"BUILT_SINGLE: {SINGLE_OUT} ({sz} bytes)")


if __name__ == "__main__":
    main()
