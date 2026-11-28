#!/usr/bin/env python3
"""Добавя ръчно преписани/преведени рецепти от tools/manual/new/*.txt в data/recipes.json.

Формат на файла (UTF-8):
    SOURCE: <източник по подразбиране за целия файл>
    # Заглавие
    cat: Категория / Подкатегория      (по желание; иначе се познава от заглавието)
    ninja: no                           (без автоматичен вариант за Ninja Foodi)
    tags: кето, без глутен              (по желание; добавят се към автоматичните)
    serv: 4 порции
    time: 45 мин
    src: <друг източник само за тази рецепта>
    intro: <кратко въведение>
    img: images/added/x.jpg
    I: За блата                         (група продукти; „I:“ без име = без група)
    - 200 г брашно
    S:                                  (група стъпки)
    - Смесете ...
    N: бележка (може няколко реда N:)

Рецепти с id, който вече съществува от друг източник, получават суфикс -2, -3...
Повторно пускане заменя рецептите, добавени от същия файл (поле added_from).
Употреба: python3 tools/add_manual.py data/recipes.json [дата]
"""
import json, re, sys, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from import_blocks import slug, tags_for, categorize, ninja_for, SUBCATS  # noqa: E402

KEYS = ('cat', 'tags', 'serv', 'time', 'src', 'intro', 'img', 'ninja')
GLUTEN = re.compile(r'бисквит|petit|тесто|кори\b|корите|кроасан|пандишпан|савоярди|грис|соев сос|сухар|бейгъл|тортил|питка|питки|хлеб|франзел|багет|ечемик|пшениц|мюсли', re.I)


def parse(path):
    text = path.read_text(encoding='utf-8')
    source, out, r, sec = '', [], None, None
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith('//'):
            continue
        if line.startswith('SOURCE:'):
            source = line[7:].strip(); continue
        if line.startswith('# '):
            r = dict(title=line[2:].strip(), meta={}, ingredients=[], steps=[], notes=[], images=[], source=source)
            out.append(r); sec = None; continue
        m = re.match(r'^(I|S):\s*(.*)$', line)
        if m:
            g = {'group': m.group(2).strip(), 'items': []}
            (r['ingredients'] if m.group(1) == 'I' else r['steps']).append(g); sec = g; continue
        if line.startswith('N:'):
            r['notes'].append(line[2:].strip()); sec = 'N'; continue
        m = re.match(r'^(%s):\s*(.*)$' % '|'.join(KEYS), line)
        if m and sec is None:
            k, v = m.groups()
            if k == 'img': r['images'].append(v)
            else: r['meta'][k] = v
            continue
        if sec == 'N':
            r['notes'][-1] += ' ' + line; continue
        if sec is None:
            raise SystemExit(f'{path.name}: ред извън раздел в „{r and r["title"]}“: {line}')
        sec['items'].append(re.sub(r'^[-•]\s*', '', line))
    return out


def tidy(t):
    t = re.sub(r'(\d)\s*(℃|°\s*C|\*\s*С|\*\s*C|С\b|C\b|º\s*С?)(?=[\s.,;)]|$)', r'\1 °C', t)
    t = re.sub(r'(\d)\s*гр\.?(?=\s|$|,)', r'\1 г', t)
    t = re.sub(r'(\d)(с\.л\.|ч\.л\.|ч\.ч\.)', r'\1 \2', t)
    t = re.sub(r'(\d)\.(\d)', r'\1,\2', t) if not re.search(r'\d\.\d\.', t) else t
    t = re.sub(r'(\d)-(\d)', r'\1–\2', t)
    return re.sub(r'\s+', ' ', t).strip()


def groups(gs):
    out = []
    for g in gs:
        g['items'] = [tidy(i) for i in g['items'] if i.strip()]
        if not g['items'] and not g['group']:
            continue
        if out and not g['group'] and out[-1]['items'] is not None and not out[-1].get('_named', True):
            out[-1]['items'] += g['items']; continue
        g['_named'] = bool(g['group'])
        out.append(g)
    for g in out:
        g.pop('_named', None)
    return [g for g in out if g['items']]


def fix_title(t):
    if t.upper() == t and re.search(r'[А-Я]{4}', t):
        t = t[:1] + t[1:].lower()
    return t.strip()


def build(p, fname, date):
    meta = p['meta']
    p['title'] = fix_title(p['title'])
    p['ingredients'] = groups(p['ingredients'])
    p['steps'] = groups(p['steps'])
    p['notes'] = [tidy(n) for n in p['notes']]
    text = ' '.join(i for g in p['ingredients'] for i in g['items'])
    if 'cat' in meta:
        cat, _, sub = (x.strip() for x in meta['cat'].partition('/'))
        if not sub:
            for name, rx in SUBCATS.get(cat, []):
                if re.search(rx, p['title'].lower()): sub = name; break
    else:
        cat, sub = categorize('', '', p['title'], text)
    tags = tags_for(p['title'], text)
    if 'без глутен' in tags and GLUTEN.search(text) and not re.search(r'без глутен|безглутен', text + p['title'], re.I):
        tags.remove('без глутен')
    for t in (meta.get('tags') or '').split(','):
        t = t.strip()
        if t.startswith('-'):
            tags = [x for x in tags if x != t[1:]]
        elif t and t not in tags:
            tags.append(t)
    r = {'id': slug(p['title']), 'title': p['title'], 'category': cat, 'subcategory': sub, 'tags': tags,
         'servings': meta.get('serv', ''), 'time': meta.get('time', ''), 'intro': meta.get('intro', ''),
         'ingredients': p['ingredients'], 'steps': p['steps'] or [{'group': '', 'items': []}],
         'notes': '\n'.join(p['notes']), 'images': p['images'], 'variants': [],
         'source': meta.get('src') or p['source'], 'added': date, 'added_from': fname}
    n = None if meta.get('ninja') == 'no' or re.search(r'без печене', p['title'], re.I) else ninja_for(r)
    if n:
        r['ninja'] = {k: v for k, v in n.items() if v}
        r['tags'].append('ninja foodi')
    return {k: v for k, v in r.items() if v not in ('', None) or k in ('subcategory', 'servings', 'time', 'notes', 'source')}


def main():
    path = Path(sys.argv[1])
    date = sys.argv[2] if len(sys.argv) > 2 else datetime.date.today().isoformat()
    recipes = json.loads(path.read_text(encoding='utf-8'))
    files = sorted((Path(__file__).parent / 'manual' / 'new').glob('*.txt'))
    names = {f.stem for f in files}
    recipes = [r for r in recipes if r.get('added_from') not in names]
    ids = {r['id'] for r in recipes}
    added = 0
    for f in files:
        for p in parse(f):
            r = build(p, f.stem, date)
            base, i = r['id'], 2
            while r['id'] in ids:
                r['id'] = f'{base}-{i}'; i += 1
            ids.add(r['id']); recipes.append(r); added += 1
    path.write_text(json.dumps(recipes, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'Добавени {added} рецепти от {len(files)} файла; общо {len(recipes)}')


if __name__ == '__main__':
    main()
