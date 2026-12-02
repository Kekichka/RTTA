"""Hand-drawn SVG equivalents of the five Mermaid diagrams in docs/COURSEWORK.md (no external code).
Writes diagrams.html with one <svg id="fig-X-Y"> per diagram; a Playwright script screenshots them."""
import sys
from html import escape

OUT = sys.argv[1]
FONT = "Times New Roman, serif"
INK, FILL, LINE = "#111", "#f3f4f6", "#333"

def text(x, y, s, size=16, anchor="middle", weight="normal", italic=False, bg=False):
    lines = s.split("\n")
    y0 = y - (len(lines) - 1) * size * 0.6
    extra = 'paint-order="stroke" stroke="#fff" stroke-width="5" stroke-linejoin="round"' if bg else ""
    out = []
    for i, ln in enumerate(lines):
        out.append(f'<text x="{x}" y="{y0 + i * size * 1.2:.1f}" font-size="{size}" text-anchor="{anchor}" dominant-baseline="middle" '
                   f'font-weight="{weight}" {"font-style=\"italic\"" if italic else ""} {extra}>{escape(ln)}</text>')
    return "".join(out)

def box(cx, cy, w, h, label, size=16, rx=8, fill=FILL):
    return f'<rect x="{cx-w/2}" y="{cy-h/2}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{LINE}" stroke-width="1.6"/>' + text(cx, cy, label, size)

def circle(cx, cy, r, label, size=16):
    return f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{FILL}" stroke="{LINE}" stroke-width="1.6"/>' + text(cx, cy, label, size)

def diamond(cx, cy, hw, hh, label, size=16):
    pts = f"{cx},{cy-hh} {cx+hw},{cy} {cx},{cy+hh} {cx-hw},{cy}"
    return f'<polygon points="{pts}" fill="{FILL}" stroke="{LINE}" stroke-width="1.6"/>' + text(cx, cy, label, size)

def path(pts, arrow=True, dashed=False, width=1.6):
    d = "M" + " L".join(f"{x},{y}" for x, y in pts)
    return (f'<path d="{d}" fill="none" stroke="{LINE}" stroke-width="{width}" '
            f'{"stroke-dasharray=\"6 5\"" if dashed else ""} {"marker-end=\"url(#arr)\"" if arrow else ""}/>')

DEFS = f'<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="{LINE}"/></marker></defs>'

def svg(id_, w, h, body):
    return (f'<svg id="{id_}" xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" '
            f'font-family="{FONT}" fill="{INK}" style="background:#fff;display:block;margin:0 0 40px 0">{DEFS}'
            f'<rect width="{w}" height="{h}" fill="#fff"/>{body}</svg>')

figs = []

# 4.1 Use cases (flowchart LR)
b = []
ucs = ["Керувати проєктами", "Додати / редагувати вимогу", "Проаналізувати вимогу", "Згенерувати тест-кейси",
       "Рецензувати тест-кейси:\nредагувати, схвалити, відхилити, видалити", "Переглянути трасованість і покриття",
       "Експортувати CSV / JSON"]
ax, ay, bx, bw = 100, 280, 490, 450
ys = [36, 110, 184, 258, 342, 426, 500]
for i, (u, y) in enumerate(zip(ucs, ys)):
    h = 66 if "\n" in u else 50
    b.append(path([(ax + 80, ay), (bx - bw / 2, y)], arrow=False))
    b.append(box(bx, y, bw, h, u, size=21))
b.append(circle(ax, ay, 80, "Користувач\nQA-інженер", size=20))
lx, ly = 905, 221
for y in (184, 258):
    b.append(path([(bx + bw / 2, y), (lx - 82, ly + (y - 221) * 0.6)], dashed=True))
b.append(circle(lx, ly, 82, "LLM-\nпостачальник", size=20))
figs.append(svg("fig-4-1", 1000, 540, "".join(b)))

# 4.2 Activity (flowchart TD)
b = []
cx = 400
b += [box(cx, 40, 240, 46, "Створити проєкт"), path([(cx, 63), (cx, 103)]),
      box(cx, 126, 240, 46, "Додати вимогу"), path([(cx, 149), (cx, 178)]),
      diamond(cx, 223, 110, 45, "Аналізувати?"), path([(cx, 268), (cx, 304)]), text(cx + 26, 286, "так", 15, bg=True),
      box(cx, 344, 340, 80, "LLM-аналіз:\nпроблеми, питання, припущення,\nкритерії приймання"), path([(cx, 384), (cx, 420)]),
      path([(cx + 110, 223), (680, 223), (680, 450), (cx + 160, 450)]), text(700, 330, "ні", 15, anchor="start"),
      box(cx, 450, 320, 60, "Генерація тест-кейсів\nз урахуванням аналізу"), path([(cx, 480), (cx, 520)]),
      box(cx, 552, 320, 60, "Кейси зі статусом\n«потребує перевірки»"), path([(cx, 582), (cx, 616)]),
      diamond(cx, 660, 110, 44, "Рецензія"),
      path([(cx - 110, 660), (130, 660), (130, 552), (cx - 160, 552)]), text(140, 610, "редагувати", 15, anchor="start"),
      path([(cx, 704), (cx, 728), (230, 728), (230, 770)], ), text(300, 716, "схвалити", 15, bg=True),
      path([(cx, 728), (570, 728), (570, 770)]), text(500, 716, "відхилити", 15, bg=True),
      box(230, 793, 180, 46, "Approved"), box(570, 793, 180, 46, "Rejected"),
      path([(230, 816), (230, 850), (cx - 40, 850), (cx - 40, 872)]), path([(570, 816), (570, 850), (cx + 40, 850), (cx + 40, 872)]),
      box(cx, 895, 240, 46, "RTM: покриття"), path([(cx, 918), (cx, 952)]),
      box(cx, 975, 240, 46, "Експорт CSV / JSON")]
figs.append(svg("fig-4-2", 800, 1010, "".join(b)))

# 4.3 Architecture (flowchart LR with subgraphs)
b = []
grp = lambda x, y, w, h, label: (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="#fff" stroke="#777" stroke-width="1.4" stroke-dasharray="7 5"/>'
                                 + text(x + 14, y + 20, label, 16, anchor="start", weight="bold"))
b.append(grp(20, 150, 200, 130, "Браузер"))
b.append(grp(270, 20, 630, 460, "Сервер Next.js"))
b.append(box(120, 225, 160, 50, "React-сторінки"))
b.append(box(380, 215, 170, 60, "Обробники маршрутів\napp/api"))
b.append(box(380, 360, 170, 50, "Покриття, експорт"))
b.append(box(565, 235, 160, 60, "Сервіси\nlib/services.ts"))
b.append(box(565, 105, 170, 80, "Агент lib/agent\nцикл, інструменти,\nверифікатор", 15))
b.append(box(800, 105, 150, 66, "Шар ШІ lib/ai\nчат, трасування", 15))
b.append(box(800, 300, 150, 56, "Репозиторій\nlib/repo.ts"))
# DB cylinder
b.append(f'<path d="M745,395 v45 a55,12 0 0 0 110,0 v-45" fill="{FILL}" stroke="{LINE}" stroke-width="1.6"/>'
         f'<ellipse cx="800" cy="395" rx="55" ry="12" fill="{FILL}" stroke="{LINE}" stroke-width="1.6"/>' + text(800, 427, "SQLite"))
b.append(box(1060, 60, 170, 56, "LLM-генератор,\nаналітик", 15))
b.append(box(1060, 165, 170, 56, "LLM-верифікатор\n(інша модель)", 15))
b += [path([(200, 225), (295, 225)]), text(248, 208, "HTTP JSON", 14, bg=True),
      path([(465, 230), (485, 230)]), path([(380, 245), (380, 335)]),
      path([(565, 205), (565, 145)]), path([(645, 225), (725, 130)]), text(738, 172, "аналіз", 14, italic=True, bg=True),
      path([(645, 250), (725, 290)]), path([(650, 105), (725, 105)]),
      path([(620, 145), (740, 272)]), text(790, 222, "збереження\nпісля перевірки", 13, italic=True, bg=True),
      path([(800, 328), (800, 381)]),
      path([(875, 90), (975, 65)]), path([(875, 120), (975, 160)]), text(1060, 235, "HTTPS,\nключ на сервері", 14, bg=True)]
figs.append(svg("fig-4-3", 1160, 500, "".join(b)))

# 4.4 ER diagram
b = []
def entity(x, y, name, rows, w=270):
    rh, hh = 24, 30
    h = hh + rh * len(rows)
    s = f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#fff" stroke="{LINE}" stroke-width="1.6"/>'
    s += f'<rect x="{x}" y="{y}" width="{w}" height="{hh}" fill="#e5e7eb" stroke="{LINE}" stroke-width="1.6"/>' + text(x + w / 2, y + hh / 2, name, 16, weight="bold")
    for i, (t, n, k) in enumerate(rows):
        yy = y + hh + rh * i + rh / 2
        s += text(x + 10, yy, t, 14, anchor="start", italic=True) + text(x + 52, yy, n, 14, anchor="start") + (text(x + w - 10, yy, k, 13, anchor="end", weight="bold") if k else "")
    return s, h
P, hp = entity(20, 230, "PROJECTS", [("text", "id", "PK"), ("text", "name", ""), ("int", "next_req_no", ""), ("int", "next_tc_no", "")])
R, hr = entity(400, 20, "REQUIREMENTS", [("text", "id", "PK"), ("text", "project_id", "FK"), ("text", "code", ""), ("text", "title", ""), ("text", "description", ""), ("text", "flag", "")])
A, ha = entity(790, 20, "ANALYSES", [("text", "id", "PK"), ("text", "requirement_id", "FK"), ("text", "provider", ""), ("text", "model", ""), ("int", "is_demo", ""), ("text", "requirement_snapshot", ""), ("text", "result", "")])
T, ht = entity(400, 290, "TEST_CASES", [("text", "id", "PK"), ("text", "requirement_id", "FK"), ("text", "code", ""), ("text", "type", ""), ("text", "priority", ""), ("text", "steps", ""), ("text", "status", ""), ("text", "source", ""), ("int", "edited", ""), ("text", "verification", "")])
G, hg = entity(790, 290, "AGENT_RUNS", [("text", "id", "PK"), ("text", "requirement_id", "FK"), ("text", "result", ""), ("text", "created_at", "")])
b += [P, R, A, T, G]
b += [path([(670, 150), (730, 150), (730, 330), (790, 330)], arrow=False), text(680, 136, "1", 14, anchor="start", weight="bold", bg=True),
      text(782, 316, "0..*", 14, anchor="end", weight="bold", bg=True), text(738, 245, "має запуски", 14, anchor="start", italic=True, bg=True)]
card = lambda x, y, s, a="middle": text(x, y, s, 14, anchor=a, weight="bold", bg=True)
b += [path([(290, 260), (340, 260), (340, 80), (400, 80)], arrow=False), card(300, 248, "1", "start"), card(392, 66, "0..*", "end"), text(345, 165, "містить", 14, anchor="start", italic=True, bg=True),
      path([(290, 320), (400, 360)], arrow=False), card(300, 334, "1", "start"), card(392, 376, "0..*", "end"), text(330, 316, "містить", 14, anchor="start", italic=True, bg=True),
      path([(670, 80), (790, 80)], arrow=False), card(680, 66, "1", "start"), card(782, 66, "0..*", "end"), text(730, 96, "має аналізи", 14, italic=True, bg=True),
      path([(535, 20 + hr), (535, 290)], arrow=False), card(545, 20 + hr + 14, "1", "start"), card(545, 276, "0..*", "start"), text(545, (20 + hr + 290) / 2, "трасується до", 14, anchor="start", italic=True, bg=True)]
figs.append(svg("fig-4-4", 1080, 320 + ht, "".join(b)))

# 4.5 Sequence diagram
b = []
parts = ["Користувач", "Робочий\nпростір, API", "Агентний\nцикл", "LLM-\nгенератор", "Інструменти", "LLM-\nверифікатор", "SQLite"]
X = [85 + i * 190 for i in range(len(parts))]
top, msgs_y0, step = 20, 140, 62
msgs = [(0, 1, "«Generate test cases»", False), (1, 2, "runAgent (бюджети)", False),
        ("frame", "loop", "[до finish / flag / бюджету]", 1, 6),
        (2, 3, "історія + схеми інструментів", False), (3, 2, "tool_calls", True),
        (2, 4, "виклик (zod-валідація)", False),
        ("frame", "alt", "[save_test_cases]", 3, 6),
        (4, 5, "лише вимога + кейси", False), (5, 4, "вердикти pass/fail", True),
        (4, 6, "збереження pass-кейсів (draft)", False), ("end",),
        (4, 2, "результат / помилка інструмента", True), ("end",),
        (2, 6, "запуск: причина зупинки, кроки, токени", False), (2, 1, "підсумок запуску / прапорець", True)]
H = int(msgs_y0 + step * sum(0.55 if m[0] == "frame" else 0.45 if m[0] == "end" else 1 for m in msgs) + 80)
for x, p in zip(X, parts):
    b.append(f'<line x1="{x}" y1="{top+64}" x2="{x}" y2="{H-80}" stroke="#999" stroke-width="1.2" stroke-dasharray="5 5"/>')
    for yy in (top, H - 80):
        if p == "Користувач":
            b.append(f'<g stroke="{LINE}" stroke-width="1.6" fill="none"><circle cx="{x}" cy="{yy+10}" r="8"/><path d="M{x},{yy+18} v18 M{x-14},{yy+25} h28 M{x},{yy+36} l-10,14 M{x},{yy+36} l10,14"/></g>' + text(x, yy + 64, p, 19))
        else:
            b.append(box(x, yy + 32, 162, 62, p, 19, rx=4))
y = msgs_y0
frames = []
for m in msgs:
    if m[0] == "frame":
        frames.append((y - 18, m[1], m[2], m[3], m[4], len(frames))); y += step * 0.55; continue
    if m[0] == "end":
        start, kind, cond, pa, pc, depth = frames.pop()
        x1, x2 = X[pa] + 20 + depth * 12, X[pc] + 85 - depth * 12
        b.append(f'<rect x="{x1}" y="{start}" width="{x2-x1}" height="{y - start - 22}" fill="none" stroke="#555" stroke-width="1.3"/>'
                 f'<path d="M{x1},{start} h56 v18 l-8,8 h-48 z" fill="#e5e7eb" stroke="#555" stroke-width="1.3"/>'
                 + text(x1 + 26, start + 13, kind, 17, weight="bold") + text(x1 + 66, start + 13, cond, 18, anchor="start", italic=True))
        y += step * 0.45; continue
    a, c, label, dashed = m
    if a == c:
        x = X[a]
        b.append(path([(x, y - 6), (x + 50, y - 6), (x + 50, y + 16), (x + 4, y + 16)], dashed=dashed))
        b.append(text(x + 58, y + 5, label, 20, anchor="start", bg=True))
    else:
        sgn = 1 if c > a else -1
        b.append(path([(X[a], y), (X[c] - sgn * 3, y)], dashed=dashed))
        b.append(text((X[a] + X[c]) / 2, y - 16, label, 20, bg=True))
    y += step
figs.append(svg("fig-4-5", X[-1] + 95, H + 14, "".join(b)))

open(OUT, "w", encoding="utf-8").write('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#fff">' + "".join(figs) + "</body></html>")
print("wrote", OUT)
