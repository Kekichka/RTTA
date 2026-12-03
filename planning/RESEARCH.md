# RTTA — Research Notes

## 1. Official university template (inspected)
Source: `docs/university-template/Шаблон курсової роботи.docx` (unzipped and parsed `word/document.xml`, `styles.xml`,
headers/footers).

### Title page (exact order)
1. Міністерство освіти і науки України (Title style, centered)
2. IT СТЕП Університет (Subtitle, centered)
3. Кафедра комп’ютерних наук (Subtitle, centered)
4. Курсова робота (Title, centered)
5. з дисципліни «Агентна інженерія ПЗ» (Subtitle)
6. на тему: (Subtitle)
7. «<тема>» (Title, centered)
8. Right-aligned block: `Студент(ка) гр. XX-YY` / `Прізвище Ім’я По батькові` / `Керівник: к.е.н., доцент` /
   `Колдовський В’ячеслав Васильович`
9. Bottom, centered: `м. Львів – 2025`

### Structure — 9 chapters (exact names, order)
- **Зміст**
1. **Вступ** — 1.1 Актуальність теми; 1.2 Мета і завдання курсової роботи; 1.3 Об’єкт і предмет дослідження;
   1.4 Стислий опис використаних технологій
2. **Огляд предметної області та аналіз аналогів** — 2.1 Опис задачі, яку розв’язує система;
   2.2 Огляд існуючих сервісів / рішень
3. **Теоретичні засади** (LLM, embeddings, semantic search, RAG, function calling, AI agents — "можна додати підзаголовки")
4. **Проєктування системи** (постановка задачі, архітектура, компоненти, структура БД, формати даних, UML)
5. **Реалізація програмного забезпечення** (стек, структура репозиторію, ключові фрагменти коду, prompt engineering,
   **використання генеративного ШІ під час розробки**)
6. **Тестування та оцінка якості** (тестові сценарії, результати, обмеження та типові помилки моделі, налаштування якості)
7. **Висновки** (підсумок, досягнення мети, перспективи)
8. **Список використаних джерел** ("Оформіть згідно стандарту" — standard not named in template)
9. **Додатки** (повні листинги коду, приклади промптів, додаткові скріншоти)

The example text in the template is for a different topic (RAG chat-bot) — only the structure is reused.
Task list in 1.2 of the template includes "Описати використання генеративного ШІ під час розробки проєкту".

### Formatting found in the DOCX
- Body (Normal): Times New Roman, 14 pt; default spacing after 8 pt, line 1.16 (278/240).
- Heading 1: bold, 14 pt (inherits Normal size), colour accent1-dark; Heading 2: theme major font, 16 pt.
- Page: Letter 8.5×11 in (12240×15840 twips), all margins 1 in (2.54 cm).
- Page numbers: PAGE field in the default footer; title page has a different first page (no number).
- Each chapter starts on a new page (page breaks before every Heading 1).
- Lists: List Bullet, List Number styles. Captions: Caption style exists (italic 9 pt) — no explicit caption rule.

### Not specified in the template (marked for clarification, not invented)
- Citation standard (only "згідно стандарту"; ДСТУ 8302:2015 is the usual Ukrainian choice — **confirm with supervisor**).
- Table/figure numbering and caption format.
- Required length, appendix lettering, abstract (реферат) — absent from template.
- Template says "Курсова робота"; the user calls it a "qualification work" — template wording used on the title page.
- Group, city/year, supervisor's academic title (template shows "к.е.н., доцент") — **confirm**.

## 2. Reference website
https://rtta-neon.vercel.app/ — identical to repo `app/page.tsx`: dark background `#020502`, emerald-500 accents,
heavy (font-black) headings, rounded-2xl/3xl cards, grid backdrop, lucide icons. Content was mock-only (hardcoded counts).

## 3. Analogues (to be verified with sources in docs/REFERENCES.md)
Jira (issue tracking), TestRail, Xray, Zephyr (test management); AI-assisted test-generation features.
