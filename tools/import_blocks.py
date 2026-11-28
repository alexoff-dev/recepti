#!/usr/bin/env python3
"""Импорт на рецепти от извлечените Word блокове (клон `import`) към data/recipes.json.

Стъпки: сегментиране по заглавия -> разпознаване на продукти/стъпки/бележки ->
категории и етикети -> обединяване на повторенията (дубликати и варианти) ->
предложение за Ninja Foodi MAX.

Употреба: python3 tools/import_blocks.py <папка_с_blocks> <изход.json>
"""
import json, re, sys, unicodedata, collections, hashlib
from pathlib import Path

SRC_NAMES = {
    'zdravoslovni': 'Здравословни рецепти A4 new.docx', 'deserti': 'Нисковъглехидратни десерти new.docx',
    'temp': 'Recepti temp.docx', 'zakuska': '00 Закуска.docx', 'template': '_Template.docx',
    'barcheta': 'Барчета с Овесени Ядки.docx', 'bbq': 'BBQ.doc', 'burgeri-bbq': 'Сочни бургери на барбекю.docx',
    'insanity-burger': 'Insanity burger.docx', 'palachinki': 'Любимата ми рецепта за палачинки.docx',
    'sodena-pitka': 'Постна содена питка за Коледа с брашно от лимец.docx', 'sos-domati': 'Сос с Домати и люти чушки.docx',
    'tahanovi-biskviti': 'Таханови бисквити с орехи и канела.docx',
    'teleshki-kyuftenca': 'Телешки кюфтенца с пармезан и сушени домати плюс Ризото от Киноа.docx',
    'zonata-esen': 'Зоната-есен.docx',
    'deserti-pdf': 'Десерти.pdf',
    'keto-deserta-10': 'Кето десерти (vilistime.com)',
    'balans': 'Кулинарен курс „Балансирано хранене“ (Atelier Nemigenchev)',
    'burgers': 'Кулинарен курс BURGERS',
    'pasta-vol1': 'Кулинарен курс Pasta Vol.1',
    'french-desserts': 'Френски десерти (amusebouche-bg.com)',
    'sladki-izkusheniya-toni': '„Сладки изкушения“, Антония Запрянова (kulinarenblog.bg)',
    'pink-yellow-desserts': 'Тефтерът с детски коледни рецепти',
}
# Ред на обработка = приоритет при дубликати (по-подредените файлове първо)
ORDER = ['zakuska', 'zdravoslovni', 'deserti', 'teleshki-kyuftenca', 'sos-domati', 'palachinki', 'insanity-burger',
         'burgeri-bbq', 'sodena-pitka', 'barcheta', 'tahanovi-biskviti', 'bbq', 'zonata-esen', 'temp', 'deserti-pdf',
         'keto-deserta-10', 'balans', 'burgers', 'pasta-vol1', 'french-desserts', 'sladki-izkusheniya-toni', 'pink-yellow-desserts']

ZDR_SECTIONS = {'предястия': 'Предястия и разядки', 'салати': 'Салати', 'супи': 'Супи', 'основни': 'Основни ястия',
                'тестени': 'Тестени и хляб', 'десерти': 'Десерти', 'статии': 'Статии'}

ING_MARK = re.compile(r'^(необходими\s+)?(продукти|съставки|нужни продукти|ingredients)\b.*$|^необходими\s+продукти|^продукти\s*\(', re.I)
STEP_MARK = re.compile(r'^(начин на приготвяне|приготвяне|приготовление|инструкции|изпълнение|метод|how to|directions|instructions|стъпки)\b', re.I)
NOTE_MARK = re.compile(r'^(бележки|бележка|съвет|съвети|полезни съвети|забележка|notes?|хранителни стойности|хранителна стойност)\b', re.I)
JUNK = re.compile(r'(^оценено на|^поръчайбърз|^в наличност$|^\d+[.,]\d\dлв|^количество за |^categories\s*:|^tags\s*:|^top of form$|^bottom of form$|^view (fullsize|larger image)$|stars \(\d+ reviews\)|wordpress recipe plugin|^pin$|^обновена:|^(january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2}, \d{4}|^recipe by|\bcourse:|difficulty:|^minutes?$|^servings?$|^prep time|^cook time|^total time|https?://|www\.|©|прочетете още|виж още|абонирай|сподели|харесай|коментар|print|pin it|jump to recipe|rate this|оцени|видео рецепта|реклама|cookie|бисквитки на сайта|instagram|facebook|youtube|pinterest|снимка:|източник:|автор:|^\d+(\.\d+)? от \d+ гласа|^ястие:|^кухня:|^трудност:|^ключови думи|^категория:|^tags?:|^etiketi)', re.I)
DETAIL_LABELS = {'порции', 'калории', 'протеини', 'мазнини', 'фибри', 'нетни въглехидрати', 'въглехидрати',
                 'време за подготовка', 'време за готвене', 'време за печене', 'време за охлаждане', 'време за втасване', 'общо време', 'време за почивка', 'подготовка', 'готвене', 'печене', 'kcal', 'г', 'минути', 'минута',
                 'час', 'часа', 'порция', 'бр.', 'бр', 'парчета', 'парче'}
QTY = re.compile(r'^(\d|½|¼|¾|⅓|⅔|\d+/\d+|около|по |щипка|на вкус|няколко|половин|една|един|две|три|четири|пет|1/2|сол|черен пипер|зехтин)', re.I)
UNIT = re.compile(r'\b\d+([.,]\d+)?\s*(г|гр|кг|мл|л|с\.?л|ч\.?л|ч\.?ч|бр|скилидк|щипк|к\.?л|чаен|супен|чаша|чаши|опаковк|пакетче|стрък|глав|филия)\b', re.I)
GENERIC_SUB = re.compile(r'^(за |на |продукти|приготвяне|начин|съвет|бележк|инструкции|необходими|съставки|украса|сервиране|поднасяне|вариант|забележка|хранителн|порции|време|калории|още |допълнително|пълнеж|крем|глазура|тесто|блат|плънка|сос)\b', re.I)
HEAD_STYLES = re.compile(r'^(Heading[1-6]|Heading11|01Caption|Title)$')


def norm(s):
    s = unicodedata.normalize('NFKC', s or '').replace('\u00a0', ' ').replace('\t', ' ').replace('\r', '\n').replace('\v', '\n')
    s = re.sub(r'[ \u2000-\u200b]+', ' ', s)
    return '\n'.join(l.strip() for l in s.split('\n') if l.strip())


def key(s):
    s = norm(s).lower().replace('ѝ', 'и')
    s = re.sub(r'[«»"“”„\'’`*()\[\]{}!?.:;,–—\-/|]+', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


CORE_DROP = re.compile(r'\b(кето|keto|нисковъглехидратн\w*|ниско въглехидратн\w*|нв|здравословн\w*|безглутенов\w*|без глутен|без захар|без брашно|без печене|лесн\w*|бърз\w*|домашн\w*|вкусн\w*|любим\w*|най|перфектн\w*|класическ\w*|рецепта за|рецепта|неустоим\w*|сочн\w*|пухкав\w*|ароматн\w*|постн\w*|веган|vegan|протеинов\w*|високопротеинов\w*|мини|и|с|със|от|на|в|за|вариант|моята|моите|моят|ми)\b')


def core_title(t):
    k = CORE_DROP.sub(' ', key(t))
    words = [w[:-1] if len(w) > 4 and w[-1] in 'аиеоу' else w for w in k.split()]  # грубо уеднаквяване на окончания
    return ' '.join(sorted(words))


COURSE_CATS = [  # категории за рецептите от курсовете/книжките, където общите правила грешат
    (r'^(милфьой|тарт татен)', 'Десерти', 'Пайове, рула и сладкиши'),
    (r'^мадлени|^мини понички|^веган скалички|^лебкухен', 'Десерти', 'Бисквити и сладки'),
    (r'^лаваш с пуешки', 'Основни ястия', 'Пилешко и пуешко'),
    (r'^бутер тесто|^тесто за паста|^хляб за бургери|^лаваш', 'Тестени и хляб', 'Хляб и хлебчета'),
    (r'^мини-палачинки|^палачинки с лимон|^овесени американски палачинки', 'Закуски', 'Палачинки'),
    (r'^фалшиви овесени|^чиа пудинг', 'Закуски', 'Гранола и каши'),
    (r'^квасен хляб', 'Закуски', 'Баници и питки'),
    (r'^лаврак', 'Основни ястия', 'Риба и морски дарове'),
    (r'^лаваш с пуешки', 'Основни ястия', 'Пилешко и пуешко'),
    (r'^бърза туршия|^карамелизиран лук|^чеснова майонеза|^чеснова mайонеза|^bbq сос|^сос путанеска', 'Сосове, дресинги и подправки', ''),
    (r'^фламбиран', 'Десерти', 'Пайове, рула и сладкиши'),
    (r'^шоколадови пралини', 'Десерти', 'Бонбони, трюфели и барчета'),
    (r'^овесени американски палачинки', 'Закуски', 'Палачинки'),
]
FIX_CATS = [  # рецепти, отделени от слети блокове, чиято секция в документа е грешна
    (r'чия пудинг', 'Десерти', 'Кремове, пудинги и панакота'),
    (r'сладко$|^сладко от', 'Десерти', 'Сладка, конфитюри и мармалади'),
    (r'баунти', 'Десерти', 'Бонбони, трюфели и барчета'),
    (r'сурови тарталети|сладкиш с мандарини', 'Десерти', 'Пайове, рула и сладкиши'),
    (r'червено цвекло', 'Предястия и разядки', 'Зеленчукови предястия'),
    (r'^beef and guinness|ирландска яхния', 'Основни ястия', 'Телешко и говеждо'),
    (r'^марината', 'Сосове, дресинги и подправки', 'Маринати'),
    (r'^амарети', 'Десерти', 'Бисквити и сладки'),
    (r'^блокчета с овесени', 'Закуски', 'Гранола и каши'),
    (r'ледени близалки', 'Десерти', 'Сладолед'),
    (r'лимонада', 'Напитки', None),
    (r'сладко кето руло', 'Десерти', 'Пайове, рула и сладкиши'),
    (r'^таратор', 'Супи', None),
    (r'^сос болонезе', 'Сосове, дресинги и подправки', None),
]
# снимки, които при проверката се оказаха от съседна рецепта
IMG_DROP = {'temp/temp_0003.jpg', 'temp/temp_0004.jpg', 'temp/temp_0005.jpg', 'temp/temp_0006.jpg', 'temp/temp_0007.jpg',
            'temp/temp_0008.jpg', 'temp/temp_0009.jpg', 'temp/temp_0010.jpg', 'tahanovi-biskviti/tahanovi-biskviti_0004.jpg',
            'temp/temp_0064.jpg'}
COURSE_DOCS = {'keto-deserta-10', 'balans', 'burgers', 'pasta-vol1', 'french-desserts', 'sladki-izkusheniya-toni', 'pink-yellow-desserts'}


def is_title_candidate(b, doc):
    s, x = b.get('s') or '', b['x']
    if not HEAD_STYLES.match(s):
        return False
    if doc in COURSE_DOCS:  # pdf_courses.py слага Heading2 само на истински заглавия
        return s == 'Heading2'
    if len(x) > 110 or len(x) < 3 or x.endswith(':') or (GENERIC_SUB.match(x.lower()) and (len(x.split()) <= 3 or re.match(r'^(за|на)\s', x.lower()))) or JUNK.search(x):
        return False
    if doc == 'zakuska' and s == 'Heading2':
        return False
    if doc == 'zdravoslovni' and s == 'Heading1':
        return False
    if doc == 'deserti' and s in ('Heading3', 'Heading4'):
        return False
    if doc == 'zakuska' and s != '01Caption':
        return False
    if re.fullmatch(r'(\dx)+', x.lower()) or re.match(r'^(ingredients|instructions|print recipe)', x.lower()):
        return False
    if x.lower() in ('инструкции', 'бележки', 'рецепта', 'продукти', 'съставки', 'instructions', 'ingredients', 'notes', 'nutrition', 'описание'):
        return False
    return True


def looks_ingredient(x):
    return len(x) < 140 and (UNIT.search(x) or QTY.match(x)) and not re.search(r'\b(загрейте|сложете|смесете|разбъркай|печете|изпечете|добавете|оставете)\b', x.lower())


def parse_segment(title, blocks):
    ing, steps, notes, intro, imgs, nutr = [], [], [], [], [], {}
    mode = None
    cur_group = {'ing': None, 'steps': None}
    pending_label = None

    def add(kind, text):
        target = ing if kind == 'ing' else steps
        g = cur_group[kind] or ''
        if not target or target[-1]['group'] != g:
            target.append({'group': g, 'items': []})
        target[-1]['items'].append(text)

    for b in blocks:
        if b['t'] == 'img':
            if not b.get('skip') and b['f'] not in IMG_DROP:
                imgs.append('images/' + b['f'])
            continue
        x = norm(b['x'])
        if not x or key(x) == key(title):
            continue
        low = x.lower().rstrip(':').strip()
        st = b.get('s') or ''
        # карти от сайтове: "Порции" / "4"
        if low in DETAIL_LABELS:
            pending_label = low
            continue
        if st == 'detail-item-value' and pending_label:
            if pending_label == 'порции': nutr['servings'] = x
            elif pending_label == 'калории': nutr['kcal'] = x
            elif pending_label == 'нетни въглехидрати': nutr['net_carbs'] = x
            elif pending_label in ('време за подготовка', 'време за готвене', 'общо време'): nutr.setdefault('time', []).append(x)
            pending_label = None
            continue
        pending_label = None
        if TOC_RE.match(st):
            continue
        for line in [l.strip() for l in x.split('\n') if l.strip()]:
            if JUNK.search(line) or key(line) == key(title) or re.fullmatch(r'\d{1,2}', line) or key(line).startswith(key(title)[:25]) and len(line) < len(title) + 4:
                continue
            low = line.lower().rstrip(':').strip()
            if ING_MARK.match(low) and len(line) < 60:
                mode = 'ing'; cur_group['ing'] = None
                m = re.search(r'\((.*?)\)', line)
                if m and re.search(r'\d', m.group(1)): nutr.setdefault('servings', m.group(1))
                continue
            if STEP_MARK.match(low) and len(line) < 60:
                mode = 'steps'; cur_group['steps'] = None; continue
            if NOTE_MARK.match(low) and len(line) < 60:
                mode = 'notes'; continue
            is_list = b.get('l') or st in ('ingredient-item-name', 'direction-step', 'ListParagraph')
            # подзаглавие на група: кратък ред, завършващ на ":" или "За ...", без количества
            if (line.endswith(':') or re.match(r'^(за|на)\s', low)) and len(line) < 50 and not UNIT.search(line):
                g = line.rstrip(':').strip()
                g = g[0].upper() + g[1:]
                if mode in (None, 'ing') and not steps:
                    mode = 'ing'; cur_group['ing'] = g
                elif mode == 'steps' or steps:
                    mode = 'steps'; cur_group['steps'] = g
                continue
            m = re.match(r'^порции[:\s]+(.+)$', low)
            if m and len(line) < 40:
                nutr['servings'] = m.group(1); continue
            if st == 'ingredient-item-name':
                add('ing', re.sub(r'^(\d+\s*\S+)\s+\1\s+', r'\1 ', line)); continue
            if mode == 'notes':
                notes.append(line); continue
            if mode == 'steps':
                add('steps', re.sub(r'^(\d+[.)]|стъпка\s*\d+[.:]?)\s*', '', line, flags=re.I)); continue
            if mode == 'ing':
                if looks_ingredient(line) or (is_list and len(line) < 90):
                    add('ing', line.lstrip('-•* ').strip()); continue
                if len(line) > 60:  # започнали са стъпките без маркер
                    mode = 'steps'; add('steps', re.sub(r'^\d+[.)]\s*', '', line)); continue
                add('ing', line); continue
            # преди маркер
            if looks_ingredient(line):
                mode = 'ing'; add('ing', line.lstrip('-•* ').strip()); continue
            if re.match(r'^\d+[.)]\s', line) and ing:
                mode = 'steps'; add('steps', re.sub(r'^\d+[.)]\s*', '', line)); continue
            if ing and len(line) > 40:
                mode = 'steps'; add('steps', line); continue
            intro.append(line)
    # пропуснати маркери: ако няма стъпки, но има дълги "продукти" -> преместваме
    for g in ing:
        long_items = [i for i in g['items'] if len(i) > 110]
        if long_items:
            g['items'] = [i for i in g['items'] if len(i) <= 110]
            steps.append({'group': g['group'], 'items': long_items})
    clean = lambda t: re.sub(r'[;,]+\s*$', '', t).strip()
    for coll in (ing, steps):
        for g in coll:
            g['items'] = [clean(i) for i in g['items'] if clean(i) and clean(i) not in (';', '.')]
    # кратки редове преди продуктите без маркер (напр. "Пармезан, настърган") -> продукти
    if ing and intro and all(len(l) < 45 and not l.endswith(('.', '!', '?')) for l in intro):
        ing[0]['items'] = intro + ing[0]['items']; intro = []
    ing = [g for g in ing if g['items']]
    steps = [g for g in steps if g['items']]
    return dict(ingredients=ing, steps=steps, notes='\n'.join(notes[:12]), intro=clean_intro(intro), images=imgs, nutr=nutr)


# в тези файлове (копирани от сайтове) снимката стои преди заглавието
CARRY_DOCS = {'temp', 'tahanovi-biskviti', 'burgeri-bbq', 'bbq'}
META_LINE = re.compile(r'^(принтирай|pin recipe|време за|подготовка|общо време|вид ястие|порции|размер на порцията|нетни въглехидрати|калории|ккал|kcal|грама?|hours?|hrs?|minutes?|mins?|бонбона?|крекера|сарми|бисквити|\* с голямото кръгче|\w+, \d\d\.\d\d\.\d{4}|време за четене)', re.I)


def clean_intro(lines):
    keep = []
    for l in lines:
        if META_LINE.match(l) and (len(l) < 70 or 'кръгче' in l or 'принтирай' in l.lower()):
            continue
        if re.match(r'^\*\s*с голямото кръгче', l, re.I):
            continue
        keep.append(l)
    t = ' '.join(keep)
    t = re.sub(r'\s*(Време за (приготвяне|готвене|печене|мариноване|сушене)|Нетни въглехидрати|Подготовка\d).*$', '', t)
    return t.strip()[:600]


TOC_RE = re.compile(r'^(TOC\d|TOCHeading)$')


BUTTON_RE = re.compile(r'^(pin|print|принтирай|отпечатай|jump to recipe|към рецептата|save|запази|share|сподели|rate|оцени|\d+(\.\d+)?|★+|☆+)$', re.I)


def is_button(b):
    return b['t'] == 'p' and (BUTTON_RE.match(norm(b['x'])) is not None or JUNK.search(norm(b['x'])) is not None and len(b['x']) < 60)


def segment(doc, blocks):
    """Връща [(section, title, [blocks])]."""
    out, section = [], None
    cur_title, cur = None, []
    for i, b in enumerate(blocks):
        if b['t'] == 'p':
            x = norm(b['x'])
            st = b.get('s') or ''
            if doc == 'zdravoslovni' and st == 'Heading1':
                k = key(x)
                for kk, v in ZDR_SECTIONS.items():
                    if k.startswith(kk):
                        section = v
                if cur_title: out.append((cur_sec, cur_title, cur))
                cur_title, cur = None, []
                continue
            nxt_t = next((norm(nb['x']) for nb in blocks[i + 1:i + 4] if nb['t'] == 'p' and norm(nb['x'])), '')
            if re.match(r'^(оценено на|\d+[.,]\d\d\s?лв)', nxt_t.lower()):
                continue  # продукт от онлайн магазин, а не заглавие на рецепта
            if b['t'] == 'p' and is_title_candidate({**b, 'x': x}, doc):
                # снимките точно преди заглавието (без текст между тях) отиват към новата рецепта,
                # ако предишната вече има снимка
                # снимките точно преди заглавието отиват към новата рецепта, освен ако
                # новата рецепта има свои снимки веднага след заглавието
                carry = []
                img_after = any(nb['t'] == 'img' and not nb.get('skip') for nb in blocks[i + 1:i + 4])
                if not img_after:
                    # прескачаме бутони от сайтове ("Pin", "Print"...) между снимката и заглавието
                    tail = len(cur)
                    while tail and (cur[tail - 1]['t'] == 'img' or is_button(cur[tail - 1])):
                        tail -= 1
                    carry = [c for c in cur[tail:] if c['t'] == 'img']
                    if carry:
                        del cur[tail:]
                if cur_title is not None:
                    out.append((cur_sec, cur_title, cur))
                cur_title, cur_sec, cur = x, section, carry
                continue
        if cur_title is not None:
            cur.append(b)
    if cur_title: out.append((cur_sec, cur_title, cur))
    return out


HIDDEN_EXTRA = re.compile(r'^(prep time|cook time|total time|course|cuisine|keyword|servings|calories|author|време за|порции|подготовка|готвене|общо време|recipe video)', re.I)


def subsplit(doc, item):
    """Разделя сегмент, в който след края на една рецепта (продукти + стъпки) започва друга
    без заглавен стил: кратък ред-заглавие, последван скоро от „Продукти“/„Ingredients“
    или от поредица продукти. Снимките точно преди скритото заглавие отиват към новата рецепта."""
    section, title, blocks = item
    if doc in COURSE_DOCS:
        return [item]
    out, cur_title, cur = [], title, []
    n_ing = n_steps = 0
    texts = [(i, norm(b['x'])) for i, b in enumerate(blocks) if b['t'] == 'p']
    pos = {i: k for k, (i, _) in enumerate(texts)}
    for i, b in enumerate(blocks):
        if b['t'] == 'p':
            x = norm(b['x']); low = x.lower().rstrip(':').strip()
            cand = (n_ing >= 2 and n_steps >= 1 and 3 <= len(x) <= 70 and '\n' not in x
                    and not x.endswith(('.', ':', ';', '!', ',')) and not looks_ingredient(x)
                    and not ING_MARK.match(low) and not STEP_MARK.match(low) and not NOTE_MARK.match(low)
                    and not (GENERIC_SUB.match(low) and (len(x.split()) <= 3 or re.match(r'^(за|на)\s', low))) and not JUNK.search(x) and not HIDDEN_EXTRA.match(low)
                    and not re.match(r'^(за|на|с|със|и)\s', low) and not re.match(r'^\d', x)
                    and not re.match(r'^(хранителна информация|какво ни трябва|top of form|bottom of form|tags|categories|обновена|стъпка|малко преди|под |след |преди |разпреде)', low) and (', който' not in low or 'кекс' in low) and not re.search(r'рецепти$', low)
                    and not re.match(r'^\S+(ете|айте|ийте|ам|ям|ай|ей)\b', low)
                    and not (pos[i] + 1 < len(texts) and texts[pos[i] + 1][1][:1].islower())
                    and x[0].isupper() and len(x.split()) >= 2 and 'продукти' not in low and not x.endswith('?')
                    and (pos[i] == 0 or len(texts[pos[i] - 1][1]) > 50 or any(c['t'] == 'img' for c in cur[-3:])))
            if cand:
                k = pos[i]; nxt = [t for _, t in texts[k + 1:k + 16]]
                mark = any(ING_MARK.match(t.lower().rstrip(':')) and len(t) < 60 for t in nxt)
                run, intro = 0, 0
                for t in nxt[:12]:
                    if HIDDEN_EXTRA.match(t.lower()) or JUNK.search(t): continue
                    if looks_ingredient(t): run += 1
                    elif run == 0 and len(t) > 100 and intro < 4: intro += 1
                    else: break
                if mark or run >= 3:
                    tail = len(cur)
                    while tail and (cur[tail - 1]['t'] == 'img' or is_button(cur[tail - 1])):
                        tail -= 1
                    carry = [c for c in cur[tail:] if c['t'] == 'img']
                    del cur[tail:]
                    out.append((section, cur_title, cur))
                    print('  ↳ скрита рецепта:', repr(title[:50]), '->', repr(x), file=sys.stderr)
                    cur_title, cur, n_ing, n_steps = x, carry, 0, 0
                    continue
            if looks_ingredient(x) or ING_MARK.match(low): n_ing += 1
            elif n_ing >= 2 and len(x) > 60: n_steps += 1
        cur.append(b)
    out.append((section, cur_title, cur))
    return out


TITLE_FIX = {'кекс, който комбинира перфектния вкус на лимон и шамфъстък': 'Кекс с лимон и шамфъстък'}


def tidy_title(t):
    if norm(t).lower() in TITLE_FIX: return TITLE_FIX[norm(t).lower()]
    t = norm(t).replace('\n', ' ').strip(' .-–*')
    t = re.sub(r'^\d{1,2}\s*[.)]\s*', '', t)
    t = re.sub(r'\s*[|–-]\s*(рецепта|recipe).*$', '', t, flags=re.I)
    if t.isupper() and len(t) > 4:
        t = t.capitalize()
    t = re.sub(r'^ФИТНЕС РЕЦЕПТА:\s*', '', t, flags=re.I)
    return t[0].upper() + t[1:] if t else t


# ---------- категории ----------
SUBCATS = {
    'Десерти': [('Торти', r'торт|павлова|медовик|гараш|шварцвалд|страчатела'), ('Чийзкейкове', r'чийзкейк|cheesecake'),
                ('Тирамису', r'тирамису'), ('Брауни и блондита', r'брауни|блонди'),
                ('Козунаци и празнични', r'козунак|щолен|кифлич|крафин|меденк|курабии|коледн'),
                ('Кексове и хлебчета', r'кекс|кейк|хляб|тиквеник|бабка'), ('Мъфини и къпкейкове', r'мъфин|къпкейк|маделен|мадлен'),
                ('Бисквити и сладки', r'бисквит|сладки|ореховк|макарон|амарет|целувк|кокоск|джинджифилов'),
                ('Бонбони, трюфели и барчета', r'бонбон|трюфел|хапк|барчет|барове|блокчет|халва|рафаело|топчици|енергийн'),
                ('Сладолед', r'сладолед|семифредо|фунийк|конуси'),
                ('Кремове, пудинги и панакота', r'крем|пудинг|панакота|трайфъл|брюле|мус|суфле|десерт в чаш'),
                ('Шоколад и спредове', r'шоколад$|шоколад |нутела|спред|течен шоколад|бял шоколад'),
                ('Пайове, рула и сладкиши', r'пай|руло|рулц|сладкиш|щрудел|баклава|коблер|галет|еклер|профитерол|канол|пасти|агнес|лазаня')],
    'Основни ястия': [('Пилешко и пуешко', r'пил|пуйк|пуеш|кокош'), ('Риба и морски дарове', r'риб|сьомг|пъстърв|ципур|лаврак|скумри|тон\b|миди|паеля|скариди|бяла риба'),
                      ('Агнешко', r'агн'), ('Телешко и говеждо', r'телеш|говеж|бьоф|стек'), ('Свинско', r'свин|ребр|бекон|плешк'),
                      ('Заешко и патешко', r'заек|заеш|пат(е|и)ш|магре'),
                      ('Кюфтета, бургери и кайма', r'кюфт|бургер|кайма|мусака|сарм|кебап|дюнер'),
                      ('Вегетариански', r'нахут|леща|булгур|киноа|тиквич|патладжан|карфиол|броколи|зеленчу|гъби|фалафел|яйц|шакшука|омлет|фритата|киш|суфле')],
    'Тестени и хляб': [('Хляб и хлебчета', r'хляб|хлеб|багет|франзел|бейгъл|питк|лаваш|тортил'), ('Баници', r'баниц|кори|милинк|тутманик'),
                       ('Пици и фокача', r'пиц|фокач|калцоне|fathead'), ('Солени печива', r'солен|солет|гризин|крекер|пърленк|мъфин')],
    'Закуски': [('Палачинки', r'палачин'), ('Гофрети', r'гофрет'), ('Баници и питки', r'баниц|питк|сиренк|милинк|тутманик|мекиц|опалянк|колац'),
                ('Гранола и каши', r'гранола|овесени|каша|пудинг'), ('Солени мъфини и хлебчета', r'мъфин|хляб|хлеб|кекс')],
    'Супи': [('Крем супи', r'крем[- ]супа|крем супа'), ('Яхнии и чорби', r'яхни|чорба|гулаш|боб|фасул')],
    'Предястия и разядки': [('Хумус, пастети и дипове', r'хумус|пастет|гуакамоле|кьопоолу|разядк|лютениц|майонез|дип|песто|тапенад'),
                            ('Солени хапки', r'солен|солет|гризин|крекер|хапк|топчет|бонбон|рулц')],
}

CAT_RULES = [  # за файлове без раздели
    ('Сосове, дресинги и подправки', r'^((домашн\w*|кето|класическ\w*|апетитен|ароматн\w*|лют\w*|пикантен|покантен|меден|бял|грил|италиански|гръцка|рецепта за|бърз\w*|лесн\w*|здравословн\w*|пикантн\w*|барбекю|bbq)\s+)*(сос|марината|песто|дресинг|кетчуп|горчица|майонеза|гхи|краве масло гхи|кърд|лимонов кърд|поръска|мармалад|сладко от|лабне|сирене от кашу|веган моцарела|билково сирене|подправка|маслиново песто)\b|^(авокадово|босилеково) песто'),
    ('Напитки', r'^((домашн\w*|лесн\w*|супер|здравословн\w*)\s+)*(смути|лимонада|шейк|напитка|джинджифилова вода|кафе|чай)\b'),
    ('Супи', r'\b(супа|супичка|чорба|гаспачо|бульон)\b'),
    ('Салати', r'\b(салата|салатка|табуле|колсло|касър)\b'),
    ('Десерти', r'(торт|чийзкейк|тирамису|брауни|блонди|козунак|кекс|кейк|мъфин|къпкейк|бисквит|сладки|ореховк|бонбон|трюфел|сладолед|крем карамел|крем брюле|пудинг|панакота|сладкиш|пай|щрудел|баклава|меденк|курабии|шоколад|халва|еклер|профитерол|каноли|макарон|десерт|целувк|коблер|галет|тиквеник|щолен|кифлич|пасти|нутела|барчета|барове|хапки|бананов хляб|руло с|сладко руло|фунийки|баварски крем|спред)'),
    ('Закуски', r'(палачин|гофрет|гранола|овесена каша|мекиц|закуска|омлет|яйца по|яйца с|шакшука|бейгъл)'),
    ('Тестени и хляб', r'(хляб|хлебч|питк|багет|франзел|пиц|фокач|баниц|милинк|тутманик|пърленк|гризин|солет|соленк|крекер|тортил|лаваш|бургер питки|калцоне)'),
    ('Предястия и разядки', r'(хумус|пастет|гуакамоле|кьопоолу|разядк|мелидзаносалата|дип|бонбони от моркови|солени кето бонбони|брускет|аранчини|кашкавал на фурна|печено сирене|запечено сирене|бри)'),
    ('Основни ястия', r'.'),
]


def categorize(doc, section, title, text):
    t = key(title)
    if doc == 'zakuska':
        cat = 'Закуски'
    elif doc in ('deserti', 'deserti-pdf', 'keto-deserta-10', 'french-desserts', 'sladki-izkusheniya-toni', 'pink-yellow-desserts'):
        cat = 'Десерти'
        if not re.search(CAT_RULES[4][1], t) and not re.search(r'сладк|кейк|пасти|рул|фунийк|ябълк|круш|боровинк|малин|ягод|шоколад|какао|кокос|канел|ванил|карамел|мед', t):
            cat = next(c for c, rx in CAT_RULES if re.search(rx, t))
        if re.search(r'макарони на фурна|тортила чипс', t): cat = 'Основни ястия' if 'макарони' in t else 'Предястия и разядки'
        if re.search(r'^сладко от', t): cat = 'Сосове, дресинги и подправки'
    elif doc == 'zdravoslovni' and section:
        cat = section
        if section != 'Статии':
            for c, rx in CAT_RULES[:2]:
                if re.search(rx, t): cat = c; break
    else:
        cat = next(c for c, rx in CAT_RULES if re.search(rx, t))
    sub = ''
    for name, rx in SUBCATS.get(cat, []):
        if re.search(rx, t):
            sub = name; break
    if not sub and cat in ('Основни ястия',):
        for name, rx in SUBCATS[cat]:
            if re.search(rx, key(text)[:400]):
                sub = name; break
    return cat, sub


def tags_for(title, text):
    t, x = key(title), key(text)
    tags = []
    if re.search(r'кето|keto|нисковъглехидрат|ниско въглехидрат|\bнв\b|високомазнин', t) or re.search(r'ксилитол|еритритол|стевия|бадемово брашно|кокосово брашно|хуск|псилиум', x) and not re.search(r'\b(захар|брашно от лимец|пшенично|ориз|картоф|мед)\b|кленов сироп|фурми|стафид|меласа|агаве|сушени плод|банан|нахут|леща|овесен|овесени', x):
        tags.append('кето')
    if re.search(r'без глутен|безглутен|глутен', t) or (not re.search(r'брашно(?! от (бадем|кокос|лен|нахут|елда|киноа|ориз|овес|тиква|сусам|слънчоглед))|спелта|лимец|ръж|булгур|кускус|хляб|галет|корнфлейкс|макарон|паста|спагети|нудъл|кори за|бира|овесени ядки', x) and re.search(r'.', x)):
        tags.append('без глутен')
    if re.search(r'постн|веган|vegan', t) or not re.search(r'месо|пиле|пилеш|пуйк|пуеш|телеш|свин|агн|риба|сьомг|тон|бекон|кайма|яйц|белтъ|жълтък|мляко|млечн|сирене|кашкавал|масло(?! (от|кокос|зехтин))|сметана|извара|скир|кисело мляко|маскарпоне|моцарела|пармезан|пекорино|рикота|крема сирене|мед\b|желатин|гхи|котидж|чедър|халуми|бри\b|фета|йогурт|кефир|майонеза|наденич|шунка|мас\b|лабне|горгонзола|грана|грюер|ементал|бульон|миди|скариди|заек|пате', x + ' ' + t):
        tags.append('постно')
    sweet_free = re.search(r'ксилитол|еритритол|стевия|стевиола', x) and not re.search(r'\bзахар\b(?! без)|\bмед\b|сироп(?! без)|фурми|меласа|агаве|стафид', x.replace('без захар', ''))
    if re.search(r'без захар', t) or sweet_free or ('кето' in tags and not re.search(r'\bзахар\b(?! без)', x.replace('кокосова захар', '').replace('без захар', ''))):
        tags.append('без захар')
    return tags


# ---------- Ninja Foodi MAX ----------
TEMP_RE = re.compile(r'(\d{3})\s*(°|градус|гр\.?\s*с|º|c\b|с\b)', re.I)
MIN_RE = re.compile(r'(\d{1,3})\s*(?:[-–]\s*(\d{1,3}))?\s*(мин|минути|минута)', re.I)
HOUR_RE = re.compile(r'(\d)\s*(час|часа)', re.I)


def ninja_for(r):
    title, cat = key(r['title']), r['category']
    steps_txt = ' '.join(i for g in r['steps'] for i in g['items'])
    s = key(steps_txt)
    if cat in ('Салати', 'Напитки', 'Статии'):
        return None
    if re.search(r'без печене|суров|сурови|raw|сладолед|трюфел|бонбон|смути|панакота|семифредо|мус\b|хумус|гуакамоле|майонез|дресинг|песто|тирамису|трайфъл|чия|пудинг|желе|глазура|айсинг|крем\b|ганаш|шоколад$|течен шоколад|бял шоколад|нутела|спред|халва|сладко от|мармалад|кърд|марината|сос\b', title) and not re.search(r'печен|запечен', title):
        return None
    if not steps_txt:
        return None
    oven = re.search(r'фурна|изпечете|изпичаме|печете|пече|печем|запечете|запичаме|airfryer|еър фрайър', s)
    temps = [int(m.group(1)) for m in TEMP_RE.finditer(steps_txt) if 120 <= int(m.group(1)) <= 260]
    mins = [int(m.group(2) or m.group(1)) for m in MIN_RE.finditer(steps_txt)]
    hours = [int(m.group(1)) for m in HOUR_RE.finditer(steps_txt)]
    tmp = max(temps) if temps else None
    if not oven and re.search(r'\bпещ|черепн|подница', s):
        oven = True
    if oven and not tmp:
        if re.search(r'умерен', s): tmp = 180
        elif re.search(r'силн\w* фурна|горещ\w* фурна|силно загрят|добре загрят|горещ\w* пещ|\bпещ', s): tmp = 200
        elif re.search(r'слаб\w* фурна|ниска температура', s): tmp = 150
    note = 'Адаптация за Ninja Foodi MAX (предложение, не е от оригиналната рецепта). Проверете готовността няколко минути по-рано, уредът пече по-интензивно от фурна.'
    crisp_rx = r'кюфт|кюфтенц|фалафел|крилц|бутч|филенц|хапки|пръчиц|шницел|бургер|картоф|тиквичк|карфиол|броколи|зеленчу|чипс|кебап|шиш|пържол|флейк|аранчини|топчет|рибн|риба|сьомг|пъстърв|ципур|лаврак|скумри|гърди|ребр|бекон|сладки картоф|батат|алабаш|нахут'
    # 1) печене във фурна
    if oven and (tmp or mins or (re.search(r'фурна|\bпещ|пече се|пекат се|изпича|запича|черепн', s) and 'микровълнов' not in s)):
        t_oven = tmp or 180
        dur = [m for m in mins if 5 <= m <= 150]
        base = max(dur) if dur else (min(150, max(hours) * 60) if hours else 30)
        if re.search(crisp_rx, title) and cat not in ('Десерти', 'Тестени и хляб') and not re.search(r'мъфин|кекс|хляб|питк|баниц|пиц|киш|суфле|мусака|лазаня|запеканка|огретен|флан|руло|пай|гювеч|мадлен|фокач|тарт', title):
            t_n = min(200, max(160, t_oven - 10))
            time_n = max(8, round(base * 0.75))
            return dict(program='Air Crisp', temp=f'{t_n} °C', time=f'≈ {time_n} мин', accessory='кошницата Cook & Crisp',
                        steps=['Загрейте уреда на Air Crisp, ' + f'{t_n} °C, 3–5 минути.',
                               'Подгответе продуктите както в основната рецепта и ги наредете в намаслената кошница в един слой (на порции, ако е нужно).',
                               f'Гответе около {time_n} минути, като по средата разклатете или обърнете.',
                               'Проверете готовността (месото трябва да е с прозрачен сок) и при нужда добавете 2–4 минути.'],
                        notes=note)
        if re.search(r'агнешки бут|цяло пиле|пълнено пиле|печен заек|печено пиле|пуйка|плешк|свински врат|бут\b|ребр|печено агнешко|печена агнешка', title):
            p_min = 25 if re.search(r'пиле|пуйк', title) else 45 if re.search(r'агн|плешк|врат|бут', title) else 30
            return dict(program='TenderCrisp (Pressure + Air Crisp)', temp='200 °C', time=f'{p_min} мин под налягане + 10–15 мин Air Crisp',
                        pressure='High, естествено освобождаване 10 мин', accessory='решетката (Reversible Rack) в долна позиция',
                        steps=['Овкусете месото както в основната рецепта.', 'Налейте 250 мл вода или бульон в съда, сложете месото върху решетката.',
                               f'Затворете с капака за налягане, вентил SEAL, Pressure High {p_min} минути.',
                               'Оставете налягането да спадне естествено 10 минути, после освободете остатъка.',
                               'Сменете с капака за Air Crisp и запечете на 200 °C 10–15 минути до хрупкава коричка.'],
                        notes=note)
        t_n = max(140, t_oven - 20) if t_oven else 160
        time_n = max(10, round(base * 0.85))
        acc = 'подходяща форма (до Ø 20 см) върху решетката в долна позиция' if cat in ('Десерти', 'Тестени и хляб', 'Закуски') else 'тавичка/форма в кошницата или директно в съда'
        return dict(program='Bake/Roast', temp=f'{t_n} °C', time=f'≈ {time_n} мин', accessory=acc,
                    steps=[f'Загрейте уреда на Bake/Roast, {t_n} °C, 5 минути.',
                           'Подгответе сместа/тестото както в основната рецепта и я сложете в намаслена форма, която влиза свободно в съда.',
                           f'Печете около {time_n} минути с капака за Air Crisp. Ако горната част потъмнява бързо, покрийте с фолио.',
                           'Проверете с клечка/нож и оставете да се охлади в уреда при отворен капак 5–10 минути.'],
                    notes=note)
    # 2) супи, яхнии, варива
    if cat == 'Супи' or re.search(r'яхни|чорба|гулаш|фасул|боб|леща|нахут|задуш|гювеч|ризото|пилаф|киноа|булгур|ориз|сарми|къкри|сармички|пълнени чушки|пълнени камби|кисело зеле|руло от|бьоф|строганов|къри|чили|болонезе', title + ' ' + (s[:300] if cat == 'Основни ястия' else '')) and not oven:
        if re.search(r'фасул|\bбоб\b|бял боб', title): pm, rel = 25, 'естествено освобождаване 15 мин (за накиснат боб; ненакиснат 40 мин)'
        elif re.search(r'нахут', title): pm, rel = 20, 'естествено освобождаване 10 мин (накиснат нахут)'
        elif re.search(r'червена леща|крем супа|крем-супа|зеленчуков|тиквич|броколи|карфиол|тиква|домат|праз|спанак|аспержи|грах', title): pm, rel = 5, 'естествено освобождаване 10 мин'
        elif re.search(r'леща', title): pm, rel = 12, 'естествено освобождаване 10 мин'
        elif re.search(r'телеш|говеж|гулаш|агн|свин|бьоф|заек|заеш', title): pm, rel = 30, 'естествено освобождаване 10–15 мин'
        elif re.search(r'пил|пуеш|пуйк|кюфт|топчета', title): pm, rel = 10, 'бързо освобождаване (Quick Release)'
        elif re.search(r'ризото|ориз|киноа|булгур|пилаф', title): pm, rel = 4 if 'булгур' in title or 'киноа' in title else 6, 'естествено освобождаване 10 мин'
        elif re.search(r'сарм|пълнени', title): pm, rel = 15, 'естествено освобождаване 10 мин'
        else: pm, rel = 10, 'естествено освобождаване 10 мин'
        crem = re.search(r'крем', title)
        return dict(program='Pressure', temp='', time=f'{pm} мин', pressure=f'High, {rel}', accessory='',
                    steps=['На Sear/Sauté (Hi) запържете лука, зеленчуците и/или месото в малко мазнина, както в основната рецепта.',
                           'Добавете останалите продукти и течността. При нужда намалете течността с около 1/4, защото под налягане почти не се изпарява.',
                           f'Затворете с капака за налягане, вентил SEAL, Pressure High {pm} минути.',
                           f'Освобождаване: {rel}.' + (' Пасирайте с пасатор директно в съда.' if crem else ''),
                           'Добавете млечните продукти, яйцата (застройката) и пресните подправки накрая, на Sear/Sauté (Lo), без да кипва.'],
                    notes='Адаптация за Ninja Foodi MAX (предложение, не е от оригиналната рецепта). Не пълнете над маркировката MAX за налягане.')
    # 3) пържене/тиган -> Air Crisp за подходящи
    if re.search(r'тиган|пърж|запържете|запържваме|олио за пържене', s) and re.search(crisp_rx + r'|мекиц|понички|сирник|сиренк|кашкавал|пане|панир', title) and cat not in ('Десерти',):
        return dict(program='Air Crisp', temp='190 °C', time='≈ 12–15 мин', accessory='кошницата Cook & Crisp, леко намаслена',
                    steps=['Загрейте уреда на Air Crisp, 190 °C, 3–5 минути.', 'Подгответе продуктите както в основната рецепта и ги напръскайте/намажете леко с мазнина.',
                           'Наредете в един слой в кошницата и гответе 12–15 минути, като обърнете по средата.', 'Проверете готовността и при нужда добавете 2–3 минути.'],
                    notes=note.replace('уредът пече по-интензивно от фурна', 'вместо пържене в тиган с много мазнина'))
    # 4) на пара
    if re.search(r'на пара|на водна баня', s + ' ' + title) and re.search(r'крем карамел|пудинг|чийзкейк|яйц|риба|пъстърв|сьомг|зеленчу', title + s[:200]):
        return dict(program='Pressure' if re.search(r'крем карамел|чийзкейк|пудинг', title) else 'Steam',
                    temp='', time='8–10 мин (крем карамел) / 25 мин (чийзкейк)' if re.search(r'крем карамел|чийзкейк|пудинг', title) else '8–12 мин',
                    pressure='High, естествено освобождаване 10 мин' if re.search(r'крем карамел|чийзкейк|пудинг', title) else '', accessory='решетката + 250 мл вода в съда',
                    steps=['Налейте 250 мл вода в съда и сложете решетката.', 'Подгответе сместа както в основната рецепта, разпределете във форма/купички и ги покрийте с фолио.',
                           'Затворете капака за налягане (вентил SEAL) и гответе за посоченото време.', 'Оставете да изстине, после в хладилник поне 4 часа.'],
                    notes='Адаптация за Ninja Foodi MAX (предложение, не е от оригиналната рецепта).')
    return None


# ---------- обединяване ----------
def ing_set(r):
    words = set()
    for g in r['ingredients']:
        for i in g['items']:
            k = re.sub(r'[\d½¼¾/.,%-]+|\b(г|гр|кг|мл|л|с\.?л|ч\.?л|ч\.?ч|бр|щипка|на вкус|около|по|за|и|или|от|с)\b', ' ', key(i))
            ws = [w for w in k.split() if len(w) > 2]
            if ws: words.add(ws[0][:6])
    return words


def jacc(a, b):
    return len(a & b) / max(1, len(a | b))


def completeness(r):
    return sum(len(g['items']) for g in r['ingredients']) * 2 + sum(len(g['items']) for g in r['steps']) * 3 + len(r['images']) * 4 + (5 if r.get('ninja') else 0)


def slug(s):
    tr = dict(zip('абвгдежзийклмнопрстуфхцчшщъьюя', ['a','b','v','g','d','e','zh','z','i','y','k','l','m','n','o','p','r','s','t','u','f','h','ts','ch','sh','sht','a','y','yu','ya']))
    s = ''.join(tr.get(c, c) for c in key(s))
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')[:60] or 'recepta'


SHOP_RX = re.compile(r'(\d+[.,]\d\d\s?лв|^оценено на|^top of form|^bottom of form|^количество за|^поръчай|^в наличност|^добави в количката|^изчерпан)', re.I)


def mark_shop_images(blocks):
    """Снимки на продукти от онлайн магазини (до цена, оценка, бутон за поръчка) не са снимки на рецептата."""
    for i, b in enumerate(blocks):
        if b['t'] != 'img' or b.get('skip'):
            continue
        near = [norm(x['x']) for x in blocks[max(0, i - 3):i + 4] if x['t'] == 'p']
        if any(SHOP_RX.search(t) for t in near if t):
            b['skip'] = True


def main(blocks_dir, out_path):
    blocks_dir = Path(blocks_dir)
    recs, stats = [], collections.Counter()
    for doc in ORDER:
        p = blocks_dir / f'{doc}.blocks.json'
        if not p.exists():
            continue
        blocks = json.load(open(p, encoding='utf-8'))
        mark_shop_images(blocks)
        for section, title, seg in [p for it in segment(doc, blocks) for p in subsplit(doc, it)]:
            parsed = parse_segment(title, seg)
            n_ing = sum(len(g['items']) for g in parsed['ingredients'])
            n_st = sum(len(g['items']) for g in parsed['steps'])
            if section == 'Статии' or (doc == 'zdravoslovni' and section is None):
                stats['article'] += 1
                if n_ing < 2: continue
            if n_ing < 2 or n_st < 1:
                stats['skipped_' + doc] += 1
                continue
            t = tidy_title(title)
            if re.search(r'^пекат се|\b\d+\s?(l|л|мл|ml)$|^етеричн|трябва да е|^гръцки студено пресован', t.lower()):
                stats['junk_title'] += 1; continue
            text = ' '.join(i for g in parsed['ingredients'] for i in g['items'])
            cat, sub = categorize(doc, section, t, text + ' ' + t)
            if doc in COURSE_DOCS:
                cat, sub = next(((c, sb) for rx, c, sb in COURSE_CATS if re.search(rx, t.lower())), (cat, sub))
            if cat == 'Статии': cat = 'Напитки' if re.search(r'вода|чай|напитк', t.lower()) else 'Основни ястия'
            r = dict(title=t, category=cat, subcategory=sub, tags=tags_for(t, text),
                     servings=norm(parsed['nutr'].get('servings', ''))[:40], time='',
                     intro=parsed['intro'], ingredients=parsed['ingredients'], steps=parsed['steps'],
                     notes=parsed['notes'], images=list(dict.fromkeys(parsed['images']))[:8], source=SRC_NAMES.get(doc, doc))
            if parsed['nutr'].get('kcal'): r['kcal'] = parsed['nutr']['kcal']
            if parsed['nutr'].get('net_carbs'): r['net_carbs'] = parsed['nutr']['net_carbs']
            recs.append(r)
            stats['parsed_' + doc] += 1
    # дубликати: еднакви продукти (>0.75) и сходно заглавие -> пазим по-пълната
    groups = collections.defaultdict(list)
    for r in recs:
        groups[core_title(r['title'])].append(r)
    final = []
    for k, rs in groups.items():
        course_src = {SRC_NAMES[d] for d in COURSE_DOCS}
        rs.sort(key=lambda x: (0 if x['source'] == 'Десерти.pdf' else 1 if x['source'] in course_src else 2, completeness(x)), reverse=True)
        uniq = []
        for r in rs:
            dup = next((u for u in uniq if jacc(ing_set(u), ing_set(r)) > 0.75), None)
            # Десерти.pdf е по-стар експорт на същата книга: съвпадащо заглавие = дубликат
            if not dup and r['source'] == 'Десерти.pdf' and uniq:
                dup = uniq[0]
            if dup:
                stats['duplicates_removed'] += 1
                for im in r['images']:
                    if im not in dup['images'] and len(dup['images']) < 8: dup['images'].append(im)
                continue
            uniq.append(r)
        main_r = uniq[0]
        if len(uniq) > 1:
            main_r['variants'] = []
            for v in uniq[1:]:
                main_r['variants'].append({x: v[x] for x in ('title', 'ingredients', 'steps', 'notes', 'images', 'source', 'servings', 'tags')})
                stats['variants'] += 1
            for v in uniq[1:]:
                for t in v['tags']:
                    if t not in main_r['tags'] and t == 'кето': pass
        final.append(main_r)
    # id, Ninja
    ids = set()
    for r in final:
        base = slug(r['title']); i, sid = 2, base
        while sid in ids: sid = f'{base}-{i}'; i += 1
        ids.add(sid); r['id'] = sid
        n = ninja_for(r)
        if n:
            r['ninja'] = {k: v for k, v in n.items() if v}
            r['tags'].append('ninja foodi'); stats['ninja'] += 1
        for v in r.get('variants', []):
            pass
    # рецептите, добавени или редактирани в приложението (полета added/edited), се пазят от стария файл
    try:
        old = json.load(open(out_path, encoding='utf-8'))
    except (OSError, ValueError):
        old = []
    # стабилни id: ако стара рецепта сега е вариант на нова, новата наследява старото id
    old_ids = {r['id'] for r in old}
    new_ids = {r['id'] for r in final}
    for o in old:
        if o['id'] in new_ids: continue
        for r in final:
            if r['id'] not in old_ids and any(v['title'] == o['title'] for v in r.get('variants', [])):
                r['id'] = o['id']; new_ids.add(o['id']); break
    for r in final:
        for rx, c, sb in FIX_CATS:
            if re.search(rx, r['title'].lower()):
                r['category'], r['subcategory'] = c, sb; break
    keep = {r['id']: r for r in old if r.get('added') or r.get('edited')}
    final = [r for r in final if r['id'] not in keep]
    stats['kept_from_app'] = len(keep)
    final.sort(key=lambda r: (r['category'], r['title'].lower()))
    ordered = [{k: r[k] for k in ['id', 'title', 'category', 'subcategory', 'tags', 'servings', 'time', 'intro', 'ingredients', 'steps', 'notes', 'images', 'ninja', 'variants', 'kcal', 'net_carbs', 'source'] if k in r and r[k] not in ('', [], None)} for r in final]
    ordered += sorted(keep.values(), key=lambda r: (r['category'], r['title'].lower()))
    json.dump(ordered, open(out_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    stats['final'] = len(final)
    print(json.dumps(stats, ensure_ascii=False, indent=1))
    print(collections.Counter(r['category'] for r in final).most_common())


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
