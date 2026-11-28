#!/usr/bin/env python3
"""Превръща текста от PDF книжките/курсовете (pdf-text/*.pdf.txt) в blocks.json за import_blocks.py.
Всеки източник има различно оформление, затова има отделен разборник за всеки.
Употреба: python3 tools/pdf_courses.py <pdf-text dir> <blocks dir>
"""
import json, os, re, sys

QTY = re.compile(r'^([\d½¼¾⅓⅔⅛]|≈|\(≈|—$|щипка|на вкус|по вкус|по желание|няколко|малко|1–2|\d)', re.I)
STEP = re.compile(r'^(\d{1,2})\.\s*(.*)$')


def pages(text):
    return [p.split('\n') for p in re.split(r'^=+ page \d+ =+$', text, flags=re.M)[1:]]


def clean(lines):
    return [l.strip() for l in lines if l.strip()]


def blocks_for(recipes):
    out = []
    for r in recipes:
        out.append({'t': 'p', 's': 'Heading2', 'x': r['title']})
        for l in r.get('intro', []): out.append({'t': 'p', 's': '', 'x': l})
        out.append({'t': 'p', 's': '', 'x': 'Продукти:'})
        for l in r['ing']: out.append({'t': 'p', 's': '', 'x': l})
        out.append({'t': 'p', 's': '', 'x': 'Начин на приготвяне:'})
        for l in r['steps']: out.append({'t': 'p', 's': '', 'x': l})
        if r.get('notes'):
            out.append({'t': 'p', 's': '', 'x': 'Бележки:'})
            for l in r['notes']: out.append({'t': 'p', 's': '', 'x': l})
    return out


def join_steps(lines):
    """Номерирани стъпки с пренесени редове -> списък стъпки; ненoмерираните след тях -> бележки."""
    steps, notes, cur = [], [], None
    for l in lines:
        m = STEP.match(l)
        if m:
            cur = [m.group(2)] if m.group(2) else []
            steps.append(cur)
        elif l in ('•', '*'):
            cur = None
        elif cur is not None and not re.match(r'^[•*]', l) and not (cur and re.search(r'[.!]$', cur[-1]) and l[:1].isupper() and len(steps) and False):
            cur.append(l)
        else:
            notes.append(l.lstrip('•* '))
    out = [re.sub(r'\s*YouTube\s+Instagram\s+Facebook\s*$', '', ' '.join(s)).strip() for s in steps if s]
    merged = []
    for n in notes:
        if merged and not re.search(r'[.!?]$', merged[-1]): merged[-1] += ' ' + n
        else: merged.append(n)
    return out, merged


# ---------- курсовете (burgers, pasta, френски десерти): "Продукти / обем / тегло", двойки име-количество ----------
COURSE_HDR = re.compile(r'^(youtube|instagram|facebook|burgers|кулинарен курс.*|pasta ?vol\.?1|италиански кулинарен курс|френски десерти|www\..*|класически рецепти.*)$', re.I)


def parse_course(text):
    recipes = []
    for pg in pages(text):
        L = [l for l in clean(pg) if not COURSE_HDR.match(l)]
        i = 0
        while i < len(L):
            # заглавие: редът точно преди "Продукти"
            if i + 1 < len(L) and L[i + 1].lower() == 'продукти':
                title = re.sub(r'-\d+$', '', L[i]); i += 2
                while i < len(L) and L[i].lower() in ('обем', 'тегло', 'бр', '[ ]', 'бр.'): i += 1
                ing, name = [], None
                while i < len(L) and not STEP.match(L[i]):
                    l = L[i]
                    if l.endswith(':') and len(l) < 40:
                        if name: ing.append(name); name = None
                        ing.append(l[0].upper() + l[1:])
                    elif name is not None and QTY.match(l):
                        q = '' if l == '—' else l
                        ing.append(f'{q} {name}'.strip()); name = None
                    elif l.startswith('(') and ing:
                        ing[-1] = ing[-1].replace(' ', f' {l} ', 1) if False else f'{ing[-1]} {l}'
                    else:
                        if name: ing.append(name)
                        name = l
                    i += 1
                if name: ing.append(name)
                lead = []
                while ing and ing[-1].endswith(':'): lead.insert(0, ing.pop())
                body = lead
                while i < len(L):
                    if i + 1 < len(L) and L[i + 1].lower() == 'продукти': break
                    body.append(L[i]); i += 1
                # подзаглавия като "Как да сварим пастата:" -> отделни групи стъпки
                steps, notes = [], []
                part, extra = [], []
                for l in body:
                    if l.endswith(':') and not STEP.match(l) and len(l) < 60:
                        s, n = join_steps(part); steps += s; notes += n; part = []
                        steps.append('## ' + l.rstrip(':'))
                    else:
                        part.append(l)
                s, n = join_steps(part); steps += s; notes += n
                recipes.append({'title': fix_title(title), 'ing': ing, 'steps': steps, 'notes': notes})
            else:
                i += 1
    return recipes


HOMO = str.maketrans('ABCEHKMOPTXaceopxy', 'АВСЕНКМОРТХасеорху')


def fix_title(t):
    t = re.sub(r'\s+', ' ', t).strip()
    t = ' '.join(w.translate(HOMO) if re.search('[а-яА-Я]', w) else w for w in t.split(' '))
    if t.isupper(): t = t.capitalize()
    return t


# ---------- "Сладки изкушения" (Тони): Съставки: ... Начин на приготвяне: 1. ... ----------
def parse_toni(text):
    L = [l for l in clean(text.split('\n')) if not re.match(r'^(=+ page|кулинарен блог|www\.kulinarenblog|\d{1,3}$)', l, re.I)]
    recipes, i = [], 0
    while i < len(L):
        if i + 1 < len(L) and any(L[j].startswith('Съставки') for j in range(i + 1, min(i + 8, len(L)))) and not L[i].startswith(('Без ', 'Нужна', 'Съставки')) and L[i][0].isupper() and i > 0 and 'Съдържание' not in L[i] and '…' not in L[i]:
            title = L[i]; i += 1
            while L[i][:1].islower(): title += ' ' + L[i]; i += 1
            intro = []
            while not L[i].startswith('Съставки'):
                intro.append(L[i]); i += 1
            i += 1
            ing = []
            while i < len(L) and not L[i].startswith('Начин на приготвяне'):
                l = L[i]
                if ing and not l.endswith(':') and not QTY.match(l) and l[:1].islower() and ((len(ing[-1]) > 55 and ' ' in l) or ing[-1].endswith((',', ' и', ' или'))):
                    ing[-1] += ' ' + l
                else:
                    ing.append(l)
                i += 1
            i += 1
            body = []
            while i < len(L):
                if i + 1 < len(L) and any(L[j].startswith('Съставки') for j in range(i + 1, min(i + 8, len(L)))) and L[i][0].isupper() and not STEP.match(L[i]) and not L[i].startswith(('Без ', 'Нужна')) and (i == 0 or re.search(r'[.!:)]$', L[i - 1]) or True) and len(L[i]) < 60 and not re.search(r'[.,]$', L[i]):
                    break
                body.append(L[i]); i += 1
            # "1." на отделен ред
            merged = []
            for l in body:
                if re.fullmatch(r'\d{1,2}\.', l): merged.append(l + ' '); continue
                if merged and merged[-1].endswith('. ') and re.fullmatch(r'\d{1,2}\. ', merged[-1]): merged[-1] += l
                else: merged.append(l)
            steps, notes = join_steps(merged)
            tags = [x for x in intro if x.startswith('Без ')]
            intro = [x for x in intro if not x.startswith('Без ')]
            if tags: notes = notes + ['Етикети: ' + ', '.join(t.lower() for t in tags)]
            recipes.append({'title': title, 'intro': intro, 'ing': ing, 'steps': steps, 'notes': notes})
        else:
            i += 1
    return recipes


# ---------- "Тефтерът с детски коледни рецепти": заглавна страница + страница с текст ----------
def parse_kids(text):
    P = [clean(p) for p in pages(text)]
    recipes = []
    for k in range(2, len(P) - 1):
        pg = P[k]
        if 1 <= len(pg) <= 6 and re.match(r'^(\w ){3,}', pg[-1]):  # заглавие + разредено име на автора
            title = fix_title(' '.join(pg[:-1]))
            author = re.sub(r'(?<=\S) (?=\S)', '', pg[-1]).replace('  ', ' ').title()
            body = P[k + 1]
            try:
                a = next(j for j, l in enumerate(body) if l.upper().startswith(('НЕОБХОДИМИ ПРОДУКТИ', 'ПРОДУКТИ')))
            except StopIteration:
                a = None
            steps, ing = [], []
            if a is not None:
                # стъпките са преди разредения ник, продуктите между ника и "НЕОБХОДИМИ ПРОДУКТИ"
                nick = next((j for j, l in enumerate(body) if re.match(r'^([\w.] ){3,}', l) and j < a), None)
                stepl = body[:nick] if nick is not None else []
                ing = body[nick + 1:a] if nick is not None else body[:a]
                rest = [l for l in body[a + 1:] if not l.upper().startswith('НАЧИН НА ПРИГОТВЯНЕ')]
                if not stepl: stepl = rest
            else:
                stepl = body
            for l in stepl:
                if steps and (l[:1].islower() or not re.search(r'[.!]$', steps[-1])):
                    steps[-1] += ' ' + l
                else:
                    steps.append(l)
            ing2, last = [], ''
            for l in ing:
                prev_raw, last = last, l
                if l.endswith(':'):
                    ing2.append(l[0].upper() + l[1:])
                elif ing2 and (ing2[-1].endswith(('/', ',', '-')) or l.startswith('(') or ing2[-1].count('(') > ing2[-1].count(')')
                               or (len(prev_raw) >= 28 and l[:1].islower() and not QTY.match(l) and not ing2[-1].endswith(':'))):
                    ing2[-1] += ' ' + l
                else:
                    ing2.append(l)
            recipes.append({'title': title, 'ing': ing2, 'steps': steps, 'notes': [f'Автор: {author}']})
    return recipes


# ---------- "Балансирано хранене" (курс): менюта + рецепти с "Необходими продукти:" / "Начин на приготвяне:" ----------
def parse_balans(text):
    L = [l.strip() for l in text.split('\n') if l.strip() and not re.match(r'^=+ page', l.strip())]
    first = next(i for i, l in enumerate(L) if l.startswith('Необходими продукти'))
    L = L[first - 2:]
    recipes, cur, mode, group = [], None, None, ''
    i = 0
    while i < len(L):
        l = L[i]
        nxt = L[i + 1] if i + 1 < len(L) else ''
        nxt2 = L[i + 2] if i + 2 < len(L) else ''
        if l.startswith('•'):
            pass
        elif nxt.startswith('Необходими продукти') and not nxt.startswith('Необходими продукти за') or (nxt2.startswith('Необходими продукти') and nxt[:1].islower()):
            title = l + (' ' + nxt if not nxt.startswith('Необходими') else '')
            i += 1 if nxt.startswith('Необходими') else 2
            title = re.sub(r'\s*/\s*', ' / ', title.strip().rstrip(':').strip()).strip(' /')
            if cur and (title.startswith('За ') or ' ' not in title):  # подрецепта: "Лаваш:", "За крем:"
                group = title
                cur['ing'].append(title + ':'); cur['steps'].append('## ' + title)
            else:
                cur = {'title': title, 'ing': [], 'steps': [], 'notes': []}
                recipes.append(cur); group = ''
            continue
        if l.startswith('Необходими продукти'):
            m = re.match(r'Необходими продукти (за .+?):', l)
            if m: cur['ing'].append(m.group(1)[0].upper() + m.group(1)[1:] + ':'); cur['steps'].append('## ' + m.group(1)[0].upper() + m.group(1)[1:])
            mode = 'ing'; i += 1; continue
        if l.startswith('“Немигенчев') or l.startswith('Немигенчев'):
            i += 1; continue
        if re.match(r'^Начин(а)? на приготвяне', l):
            mode = 'steps'; i += 1; continue
        if l.startswith('Макроси') or re.match(r'^(Жени|Мъже)\s*-', l):
            if mode == 'notes' and cur['notes']: cur['notes'][-1] += (' ' if cur['notes'][-1].endswith(':') else '; ') + l
            else: cur['notes'].append(l)
            mode = 'notes'; i += 1; continue
        if mode == 'notes':
            if re.match(r'^(Жени|Мъже)', l): cur['notes'][-1] += (' ' if cur['notes'][-1].endswith(':') else '; ') + l
            i += 1; continue
        if l == '•':
            i += 1
            if i < len(L): l = '• ' + L[i]
            else: break
        bullet = l.startswith('•')
        x = l.lstrip('• ').strip()
        if mode == 'ing':
            if bullet or not cur['ing'] or cur['ing'][-1].endswith(':'): cur['ing'].append(x)
            else: cur['ing'][-1] += ' ' + x
        elif mode == 'steps':
            x = re.sub(r'^\d{1,2}\.\s*', '', x)
            if bullet or not cur['steps'] or cur['steps'][-1].startswith('## '): cur['steps'].append(x)
            else: cur['steps'][-1] += ' ' + x
        i += 1
    for r in recipes:
        r['steps'] = [re.sub(r'\s*(Немигенчев кулинари скул|Гр\. София).*$', '', x) for x in r['steps']]
        r['ing'] = [re.sub(r'\s+', ' ', re.sub(r'^([^\d•].+?)\s+[–-]\s*(\d.*)$', r'\2 \1', x)).strip() for x in r['ing']]
    return recipes


PARSERS = {
    'balans': ('Кулинарен курс „Балансирано хранене“ (Atelier Nemigenchev)', parse_balans),
    'burgers': ('BURGERS — кулинарен курс', parse_course),
    'pasta-vol1': ('Pasta Vol.1 — италиански кулинарен курс', parse_course),
    'french-desserts': ('Френски десерти (Amuse Bouche)', parse_course),
    'sladki-izkusheniya-toni': ('Сладки изкушения — Антония Запрянова', parse_toni),
    'pink-yellow-desserts': ('Тефтерът с детски коледни рецепти', parse_kids),
}


def main(src, dst):
    manual = os.path.join(os.path.dirname(__file__), 'manual')
    for f in sorted(os.listdir(manual)):  # ръчно подредени (оформлението в PDF-а е разбъркано)
        recs = json.load(open(os.path.join(manual, f), encoding='utf-8'))
        json.dump(blocks_for(recs), open(os.path.join(dst, f.replace('.json', '.blocks.json')), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
        print(f'{f}: {len(recs)} рецепти (ръчно)')
    for slug, (name, fn) in PARSERS.items():
        text = open(os.path.join(src, slug + '.pdf.txt'), encoding='utf-8').read()
        recs = fn(text)
        json.dump(blocks_for(recs), open(os.path.join(dst, slug + '.blocks.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
        json.dump(recs, open(os.path.join(dst, slug + '.recipes.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(f'{slug}: {len(recs)} рецепти: ' + '; '.join(r["title"] for r in recs))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
