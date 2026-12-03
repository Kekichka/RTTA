"""Builds the coursework .docx from docs/COURSEWORK.md on top of the department template.

The template is opened read-only (python-docx loads it into memory) and the result is saved under a new name,
so the template file is never modified. Title page, styles, page setup, footer page numbering and the
"Зміст" heading come from the template; the body is regenerated from the Markdown.
"""
import datetime
import re
import sys
from pathlib import Path

import docx
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt
from PIL import Image

sys.stdout.reconfigure(encoding="utf-8")
ROOT = Path(sys.argv[1])
DOCS = ROOT / "docs"
TEMPLATE = DOCS / "university-template" / "Шаблон курсової роботи.docx"
OUT = Path(sys.argv[2])
MD = (DOCS / "COURSEWORK.md").read_text(encoding="utf-8")
REFS = (DOCS / "REFERENCES.md").read_text(encoding="utf-8")

TEXT_W_CM = 21.59 - 2 * 2.54          # Letter, 2.54 cm margins (from the template)
MAX_IMG_H_CM = 11.0                    # figures take at most ~half a page (keeps the note near 20 pages)
CLARIFY = re.compile(r"\s*\[УТОЧНИТИ[^\]]*\]")
report = {"removed_clarify": [], "kept_clarify": [], "figures": [], "tables": [], "warnings": []}

doc = docx.Document(str(TEMPLATE))
body = doc.element.body
P = doc.paragraphs

# ---------------------------------------------------------------- run helpers (template run formatting)
def rpr(run, size=None, font=None, bold=None, italic=None, highlight=None, color="000000"):
    r = run._r.get_or_add_rPr()
    fonts = r.find(qn("w:rFonts"))
    if fonts is None:
        fonts = OxmlElement("w:rFonts"); r.insert(0, fonts)
    fonts.set(qn("w:cs"), "Times New Roman")
    if font:
        for a in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
            fonts.set(qn(a), font)
    if bold: run.bold = True
    if italic: run.italic = True
    if color:
        c = OxmlElement("w:color"); c.set(qn("w:val"), color); r.append(c)
    if size:
        run.font.size = Pt(size)
    szcs = OxmlElement("w:szCs"); szcs.set(qn("w:val"), str(int((size or 14) * 2))); r.append(szcs)
    if highlight:
        h = OxmlElement("w:highlight"); h.set(qn("w:val"), highlight); r.append(h)
    return run

INLINE = re.compile(r"(\*\*.+?\*\*|`[^`]+`|!?\[[^\]]+\]\([^)]+\)|(?<![\*\w])\*(?!\s)[^*]+?\*(?![\*\w]))")

def add_inline(p, text, size=None, bold=False, italic=False):
    """Markdown inline -> runs. [УТОЧНИТИ …] stays visible but highlighted so it is easy to find in Word."""
    pos = 0
    for m in CLARIFY.finditer(text):
        _inline(p, text[pos:m.start()], size, bold, italic)
        note = m.group(0).strip()
        report["kept_clarify"].append(note[:110])
        _inline(p, " " + note, size, bold, italic, highlight="yellow")
        pos = m.end()
    _inline(p, text[pos:], size, bold, italic)

def _inline(p, text, size, bold, italic, highlight=None):
    for part in INLINE.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**") and len(part) > 4:
            _inline(p, part[2:-2], size, True, italic, highlight)
        elif part.startswith("`") and part.endswith("`") and len(part) > 2:
            rpr(p.add_run(part[1:-1]), size=(size or 14) - 2, font="Courier New", bold=bold, italic=italic, highlight=highlight)
        elif re.fullmatch(r"\[[^\]]+\]\([^)]+\)", part):
            label, url = re.fullmatch(r"\[([^\]]+)\]\(([^)]+)\)", part).groups()
            _inline(p, label, size, bold, italic, highlight)
            if url.startswith("http") and url != label:
                rpr(p.add_run(f" ({url})"), size=size, bold=bold, italic=italic, highlight=highlight)
        elif part.startswith("*") and part.endswith("*") and len(part) > 2:
            _inline(p, part[1:-1], size, bold, True, highlight)
        else:
            rpr(p.add_run(part), size=size, bold=bold, italic=italic, highlight=highlight)

def para(style=None, align=None, keep_next=False):
    p = doc.add_paragraph(style=style)
    if align is not None: p.alignment = align
    if keep_next: p.paragraph_format.keep_with_next = True
    return p

def page_break():
    p = para()
    rpr(p.add_run()).add_break(WD_BREAK.PAGE)

def heading(text, level):
    p = para(f"Heading {level}")
    rpr(p.add_run(text), size=14, font="Times New Roman" if level > 1 else None)

def set_runs(p, *texts):
    """Replace a template paragraph's text run by run, keeping the template's run formatting."""
    runs = p.runs
    for r, t in zip(runs, texts):
        r.text = t
    for r in runs[len(texts):]:
        r._r.getparent().remove(r._r)

# ---------------------------------------------------------------- title page (template paragraphs 0–19)
def md_value(pattern):
    m = re.search(pattern, MD)
    if not m: raise SystemExit(f"title page value not found: {pattern}")
    return m.group(1)

topic = md_value(r"\*\*«(.+?)»\*\*")
group = md_value(r"Студентка гр\. ([^<\n]+)<br/>")
student = md_value(r"\n([^\n<]+)<br/>\nКерівник")
sup_title = CLARIFY.sub("", md_value(r"\n(Керівник:[^<\n]+)<br/>")).strip()
sup_name = md_value(r"Керівник:[^\n]*\n([^\n<]+)\n")
city_year = CLARIFY.sub("", md_value(r"\n(м\. [^\n]+)\n")).strip()
city, year = re.fullmatch(r"м\. (.+?) – (\d{4})", city_year).groups()
for pat in (r"Керівник:[^\n]*(\[УТОЧНИТИ[^\]]*\])", r"м\. [^\n]*(\[УТОЧНИТИ[^\]]*\])"):
    report["removed_clarify"].append("title page: " + re.search(pat, MD).group(1)[:120])
report["removed_clarify"].append("title page notes block (> Примітки до титульної сторінки …) — not included")

assert P[8].runs[1].text.startswith("Чат-бот") and P[11].text.startswith("Студент(ка)"), "template layout changed"
set_runs(P[8], "«", topic, "»")
set_runs(P[11], "Студентка гр. ", group)
set_runs(P[12], student)
set_runs(P[13], sup_title)
set_runs(P[14], sup_name)
r19 = P[19].runs
r19[1].text, r19[2].text = city, f" – {year}"
for r in r19[3:]: r._r.getparent().remove(r._r)

# ---------------------------------------------------------------- remove template body after the "Зміст" heading
toc_heading = P[20]
assert toc_heading.text.strip() == "Зміст"
# Same look as the template's Heading 1, but the template's "TOC Heading" style (outline level 9) keeps
# "Зміст" itself out of the generated table of contents, as in the template's manual contents list.
toc_heading.style = doc.styles["TOC Heading"]
toc_heading.paragraph_format.space_before, toc_heading.paragraph_format.space_after = Pt(18), Pt(4)
for r in toc_heading.runs:
    r.font.size = Pt(14)
sectPr = body.find(qn("w:sectPr"))
started = False
for el in list(body):
    if el is toc_heading._p:
        started = True; continue
    if started and el is not sectPr:
        body.remove(el)

# TOC field (headings 1–2); Word fills in the entries and page numbers when fields are updated
p = para()
def fld(p, kind, instr=None):
    r = rpr(p.add_run())
    if instr:
        it = OxmlElement("w:instrText"); it.set(qn("xml:space"), "preserve"); it.text = instr; r._r.append(it)
    else:
        fc = OxmlElement("w:fldChar"); fc.set(qn("w:fldCharType"), kind); r._r.append(fc)
fld(p, "begin"); fld(p, None, ' TOC \\o "1-2" \\h \\z \\u '); fld(p, "separate")
rpr(p.add_run("Зміст буде сформовано після оновлення полів (F9)."))
fld(p, "end")

# ---------------------------------------------------------------- blocks
def add_image(path, alt):
    img = Image.open(path)
    w_px, h_px = img.size
    w_cm = TEXT_W_CM
    if w_cm * h_px / w_px > MAX_IMG_H_CM:
        w_cm = MAX_IMG_H_CM * w_px / h_px
    p = para(align=WD_ALIGN_PARAGRAPH.CENTER, keep_next=True)
    p.paragraph_format.space_after = Pt(4)
    p.add_run().add_picture(str(path), width=Cm(w_cm))
    report["figures"].append(f"{alt}: {path.relative_to(ROOT).as_posix()} ({w_px}×{h_px}px → {w_cm:.1f} cm)")

def caption(text, kind):
    clean = CLARIFY.sub("", text).strip()
    for m in CLARIFY.finditer(text):
        report["removed_clarify"].append(f"caption '{clean[:40]}…': {m.group(0).strip()[:110]}")
    clean = re.sub(r"^\*(.*)\*$", r"\1", clean)
    p = para("Caption", align=WD_ALIGN_PARAGRAPH.CENTER if kind == "fig" else WD_ALIGN_PARAGRAPH.LEFT, keep_next=(kind == "tab"))
    p.paragraph_format.space_after = Pt(10 if kind == "fig" else 4)
    _inline(p, clean, 12, False, False)
    if kind == "tab": report["tables"].append(clean)
    return clean

def shade(p, fill="F2F2F2"):
    pPr = p._p.get_or_add_pPr()
    shd = OxmlElement("w:shd"); shd.set(qn("w:val"), "clear"); shd.set(qn("w:color"), "auto"); shd.set(qn("w:fill"), fill)
    pPr.append(shd)

def code_block(lines):
    for i, ln in enumerate(lines or [""]):
        p = para()
        f = p.paragraph_format
        f.space_before, f.space_after, f.line_spacing = Pt(6 if i == 0 else 0), Pt(6 if i == len(lines) - 1 else 0), 1.0
        f.left_indent = Cm(0.3)
        shade(p)
        rpr(p.add_run(ln.replace("\t", "    ") or " "), size=8, font="Courier New")

def table(rows):
    cells = [[c.strip() for c in re.split(r"(?<!\\)\|", r.strip().strip("|"))] for r in rows]
    cells = [r for r in cells if not all(re.fullmatch(r":?-{3,}:?", c) for c in r)]
    ncols = max(len(r) for r in cells)
    t = doc.add_table(rows=len(cells), cols=ncols)
    t.style = doc.styles["Table Grid"]
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    tblPr = t._tbl.tblPr
    w = OxmlElement("w:tblW"); w.set(qn("w:w"), "5000"); w.set(qn("w:type"), "pct")
    for old in tblPr.findall(qn("w:tblW")): tblPr.remove(old)
    tblPr.append(w)
    for i, row in enumerate(cells):
        for j in range(ncols):
            c = t.cell(i, j)
            cp = c.paragraphs[0]
            cp.paragraph_format.space_after = Pt(0)
            add_inline(cp, row[j] if j < len(row) else "", size=12, bold=(i == 0))
        if i == 0:
            trPr = t.rows[0]._tr.get_or_add_trPr()
            h = OxmlElement("w:tblHeader"); h.set(qn("w:val"), "true"); trPr.append(h)
    para().paragraph_format.space_after = Pt(4)   # spacing after the table

def references():
    entries = re.findall(r"^(\d+)\. (.+)$", REFS, re.M)
    nums = [int(n) for n, _ in entries]
    assert nums == list(range(1, len(nums) + 1)), "reference numbering is not continuous"
    for n, text in entries:
        p = para("List Number")
        numPr = OxmlElement("w:numPr")
        for tag, val in (("w:ilvl", "0"), ("w:numId", "0")):   # template: manual numbers, list numbering off
            e = OxmlElement(tag); e.set(qn("w:val"), val); numPr.append(e)
        p._p.get_or_add_pPr().insert(1, numPr)
        p.paragraph_format.left_indent, p.paragraph_format.first_line_indent = Cm(0.9), Cm(-0.9)
        add_inline(p, f"{n}. {text}")
    return len(entries)

lines = MD.splitlines()
i = lines.index("## 1. Вступ")
buf, kind = [], None

def flush():
    global buf, kind
    if not buf:
        return
    text = " ".join(s.strip() for s in buf)
    if kind == "bullet":
        add_inline(para("List Bullet"), text)
    elif kind == "quote":
        p = para(); p.paragraph_format.left_indent = Cm(1); add_inline(p, text, italic=True)
    elif re.match(r"^\*(Рисунок|Таблиця) ", text):
        caption(text, "fig" if text.startswith("*Рисунок") else "tab")
    elif text.startswith("Повний список — у файлі"):
        n = references()
        report["warnings"].append(f"§8: {n} references inserted from docs/REFERENCES.md (sentence pointing to the file replaced)")
        for m in CLARIFY.finditer(text):
            p = para(); add_inline(p, m.group(0).strip())
    else:
        add_inline(para(), text)
    buf, kind = [], None

while i < len(lines):
    ln = lines[i]
    s = ln.strip()
    if s.startswith("```"):
        flush()
        lang = s[3:].strip()
        j = i + 1
        while not lines[j].startswith("```"): j += 1
        block = lines[i + 1:j]
        if lang == "mermaid":
            k = j + 1
            while not lines[k].strip(): k += 1
            m = re.match(r"\*Рисунок (\d+)\.(\d+)", lines[k])
            assert m, f"mermaid block at line {i+1} has no figure caption"
            # optional "<!-- diagram: fig-X-Y -->" right above the block picks the rendered file explicitly
            src = re.match(r"<!-- diagram: (fig-\d+-\d+) -->", lines[i - 1].strip())
            name = src.group(1) if src else f"fig-{m.group(1)}-{m.group(2)}"
            add_image(DOCS / "diagrams" / f"{name}.png", f"Рисунок {m.group(1)}.{m.group(2)} (діаграма)")
        else:
            code_block(block)
        i = j + 1; continue
    if s.startswith("<!--") and s.endswith("-->"):
        flush(); i += 1; continue
    if not s or s == "---":
        flush(); i += 1; continue
    if s.startswith("#"):
        flush()
        level = len(s) - len(s.lstrip("#"))
        text = s[level:].strip()
        if level == 2:
            page_break(); heading(text, 1)
        else:
            heading(text, min(level - 1, 3))
        i += 1; continue
    m = re.fullmatch(r"!\[([^\]]*)\]\(([^)]+)\)", s)
    if m:
        flush(); add_image(DOCS / m.group(2), m.group(1)); i += 1; continue
    if s.startswith("|"):
        flush()
        j = i
        while j < len(lines) and lines[j].strip().startswith("|"): j += 1
        table(lines[i:j]); i = j; continue
    if s.startswith("- "):
        flush(); buf, kind = [s[2:]], "bullet"; i += 1; continue
    if s.startswith(">"):
        if kind != "quote": flush(); kind = "quote"
        buf.append(s.lstrip("> ")); i += 1; continue
    if kind == "bullet" and ln.startswith("  "):
        buf.append(s); i += 1; continue
    if kind == "bullet":
        flush()
    buf.append(s); i += 1
flush()

# ---------------------------------------------------------------- document properties
cp = doc.core_properties
cp.title = topic
cp.author = student
cp.last_modified_by = student
cp.subject = "Курсова робота з дисципліни «Агентна інженерія ПЗ»"
cp.keywords = "LLM, аналіз вимог, тест-кейси, трасованість"
cp.comments = ""
cp.revision = 1
cp.created = cp.modified = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)

assert OUT.resolve() != TEMPLATE.resolve()
doc.save(str(OUT))
print("saved", OUT)
for k, v in report.items():
    print(f"\n## {k} ({len(v)})")
    for x in v: print(" -", x)
