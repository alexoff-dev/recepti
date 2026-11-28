# Raw export (branch `import`)

Read-only export of the Word/PDF recipe files from `G:\My Drive\_Personal Info\Recepti`.

- `blocks/<slug>.blocks.json` – array of blocks in document order:
  - `{"t":"p","s":"<styleId>","x":"<text>","l":true?}` – non-empty paragraph (`l` = list item, w:numPr)
  - `{"t":"img","f":"<slug>/<slug>_0001.jpg","w":..,"h":..}` – picture at this position; `"skip":true` = icon < 150 px (no file written)
  - `"cell":[table, row, col]` – block is inside a table (1-based table index, 0-based row/col)
  - The same media file referenced twice reuses the same file name.
- `images/<slug>/*.jpg` – max 1000 px longest side, JPEG q78, no metadata
- `pdf-text/<slug>.pdf.txt` – text of the PDFs, split by `===== page N =====` (text only)
- `xlsx/GI.xlsx`, `xlsx/Produkti.xlsx` – copies of the glycemic-index/product tables

| slug | source | notes |
|---|---|---|
| zdravoslovni | Здравословни рецепти A4 new.docx | sections Heading1, recipes Heading3 |
| deserti | Нисковъглехидратни десерти new.docx | recipes Heading2 |
| temp | Recepti temp.docx | inconsistent heading levels |
| zakuska | New folder\00 Закуска.docx | recipe titles = style `01Caption`, subsections `02SubCaption` |
| tahanovi-biskviti | Таханови бисквити с орехи и канела.docx | large collection (~4 700 paragraphs, 40 tables) |
| burgeri-bbq | Сочни бургери на барбекю.docx | collection |
| bbq | BBQ.doc | converted to .docx with Word (copy) |
| barcheta | Барчета с Овесени Ядки.docx | |
| palachinki | Любимата ми рецепта за палачинки.docx | |
| sodena-pitka | Постна содена питка за Коледа с брашно от лимец.docx | |
| sos-domati | Сос с Домати и люти чушки🌶.docx | |
| insanity-burger | Insanity burger.docx | |
| teleshki-kyuftenca | 🥩 Телешки кюфтенца с пармезан и сушени домати плюс Ризото от Киноа.docx | |
| zonata-esen | Зоната-есен.docx | |
| template | _Template.docx | template, probably not a recipe |
| deserti-pdf | Десерти.pdf | 445 pages, Bulgarian |
| keto-deserta-10 | 10_keto_deserta-n2buek.pdf | Bulgarian |
| balans | Рецепти – Баланс-1.pdf | Bulgarian |
| sladki-izkusheniya-toni | Сладки изкушения, Кулинарен блог Здравословно в кухнята с Тони.pdf | Bulgarian |
| burgers | Burgers_Recipes.pdf (and identical "(1)" copy) | English |
| french-desserts | French Desserts.pdf | English |
| pasta-vol1 | Pasta_vol1_Recipes.pdf | English |
| pink-yellow-desserts | Pink and Yellow Desserts Food Magazine.pdf | English magazine |
| novi-recepti | Novi Recepti.docx | ~1 760 paragraphs, 14 tables; no paragraph styles (all `s` empty) |
| christmas-cookbook | Christmas-Cookbook-by-Healthylicious.pdf | 84 pages, Bulgarian; photos in `images/christmas-cookbook/p<page>_<n>.jpg` (≥ 300 px, repeated images only once; 818×127 strips = vitamin/mineral infographics) |
| artisan-bread | Artisan Bread.pdf | 10 pages, Bulgarian |
| banitza | Banitza.pdf | 3 pages, Bulgarian |
| bulgarski-kod | Българският код за вкусно.pdf | 179 pages, Bulgarian |
| kw2020-week3 | KW2020_week3.pdf | 8 pages, Bulgarian |
