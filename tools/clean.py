#!/usr/bin/env python3
"""Подрежда рецептите: в „Продукти“ остават само продукти, в „Приготвяне“ само стъпки.

- „Блат“, „Крем“, „Сухи съставки“… като отделен ред стават подзаглавие на групата след тях;
- времето, порциите и калориите отиват в полетата time, servings и notes;
- латински букви в български думи стават кирилски;
- остатъците от сайтове („Принтирай рецепта“, „Размер на порцията“…) се махат.
Правилата са предпазливи и повторното пускане не променя нищо.
Употреба: clean.py data/recipes.json [--dry]
"""
import json, re, sys

DUR = r'(?:над\s+|около\s+)?\d+(?:[.,]\d+)?(?:\s*[-–+]\s*\d+)?\s*(?:часа?|ч|минути|мин|min|h)\.?(?:\s*(?:и\s*)?\d+\s*(?:минути|мин|min)\.?)?'
TIME = re.compile(r'^\W*(подготовка|готвене|печене|охлаждане|замразяване|общо време(?: за приготвяне)?|време за (?:приготвяне|готвене|печене|мариноване))\s*:?\s*(' + DUR + r')\W*$', re.I)
SERV = re.compile(r'^\W*(?:порции\s*:?\s*(\d.*)|рецепта(?:та)? (?:е )?за (?:около )?(\d[^:]*?)|\W*за (\d+ порци[ия])\W*|(\d+ порци[ия]))\s*:?\W*$', re.I)
NUTR = re.compile(r'^\W*(хранителен състав|хранителна стойност|(?:нетни )?въглехидрати (?:в|за) |калории:?\s*\d|(?:въглехидрати|фибри|мазнини|протеини?|белтъчини):\s*\d)', re.I)
JUNK = re.compile(r'^\W*(?:принтирай рецепта.*|готвене\s*включете.*|вид ястие.*|очаква се|бърз преглед|поръчай|налични са само \d+|добавете в списъка за пазаруване|рецепта|описание|изпитана рецепта'
                  r'|ккал|размер на порцията|общо време\*?|време за (?:приготвяне|мариноване|зреене|изчакване|отцеждане|овкусяване)|врема за мариноване|време след печене|грама|hours|приятен апетит|\d{1,2} [а-я]+ 20\d\d)?\W*$', re.I)
HEAD = re.compile(r'^\W*(?:блат(?:ове)?|крем|глазура|основа|топинг|декорация|украса|плънка|пълнеж|тесто|заливка|марината|сироп|гарнитура|сглобяване|сос(?: (?:дзадзики|маринара|чимичури|айоли|бешамел))?'
                  r'|(?:сухи|мокри|течни) съставки|добавки(?: след печене| \(по избор\))?|(?:добави|допълнително|добавки) по желание|по желание допълнително|след изпичането|закваска с мая|предварителна закваска'
                  r'|част \d+ [–-] .{3,40}|сглобяване (?:на|и) [а-я ]{3,30}|приготвяне на [а-я ]{3,30}|(?:първи|втори|трети) етап|вариант \d)\s*[:\-–]?\s*$', re.I)
FOR = re.compile(r'^\W*за (?:[а-я„“\'" -]{3,32})(?:\s*[–-]?\s*\(?\d+\s*(?:[-–]\s*\d+)?\s*бр\.?\)?)?\s*:\s*$', re.I)
GENERIC = re.compile(r'^\W*(?:(?:е?необходи+ми(?:те)?|необходми|нужни(?:те)?) (?:продукти|съставки)(?:.*)?|продкути|продукти|съставки|състав|какво ни (?:е нужно|трябва)|ще са ти необходими|нагласи порциите|за приготвянето са ви необходими'
                     r'|стъпките по приготвянето.*|начин на приг\w+|инст?р?ук\w+|приготвяне(?:то)?|какво правим|как да приготвим|следвайте следните инструкции)\W*$', re.I)
FULL = ('общо време', 'време за приготвяне')


LOOK = str.maketrans('aeopcxyKMHTBAEOPCX', 'аеорсхуКМНТВАЕОРСХ')


def fix_letters(t):
    """Латински букви, вмъкнати в българска дума („чeсън“), стават кирилски."""
    def word(m):
        w = m.group(0)
        latin = re.findall(r'[A-Za-z]', w)
        if (len(w) < 3 and 'e' not in w) or len(latin) > len(w) / 2 or not all(ord(c) in LOOK for c in latin): return w
        return w.translate(LOOK)
    t = re.sub(r'[A-Za-zА-Яа-я]*[А-Яа-я][A-Za-zА-Яа-я]*', word, t or '')
    return re.sub(r'(?<=[а-я] )e(?= [а-я])', 'е', t)


def short_time(t):
    t = re.sub(r'\s*час(?:а)?\b', ' ч', t.strip(' .'))
    t = re.sub(r'\s*(?:минути|min)\b|\s*мин\b\.?', ' мин', t)
    return re.sub(r'\s+', ' ', t.replace(' и ', ' ')).strip()


def group_name(g):
    g = re.sub(r'^[\s•*#]+', '', g or '')
    g = re.sub(r"''(.+?)''", r'„\1“', g)
    g = re.sub(r'[\s:;,\-–]+$', '', g)
    if len(g) > 3 and g == g.upper(): g = g.capitalize()
    if re.match(r'[а-я]', g): g = g[0].upper() + g[1:]
    return '' if GENERIC.match(g) else g


def add_note(r, line):
    line = line.strip()
    if line not in (r.get('notes') or ''):
        r['notes'] = ((r.get('notes') or '').rstrip() + '\n' + line).strip()


def split_groups(r, key, times):
    """Взима информацията от редовете и прави подзаглавията групи. Празните групи отпадат."""
    out = []
    for g in r.get(key) or []:
        cur = {'group': group_name(g.get('group')), 'items': []}
        base = cur['group']
        items = [fix_letters(i).strip() for i in g['items']]
        for n, line in enumerate(items):
            m = TIME.match(line)
            if m:
                times.append((m.group(1).lower(), short_time(m.group(2)))); continue
            if JUNK.match(line): continue
            if key == 'ingredients':
                m = SERV.match(line)
                if m:
                    if not r.get('servings'): r['servings'] = next(x for x in m.groups() if x).strip(' .:')
                    continue
                if NUTR.match(line):
                    add_note(r, 'Калории на порция (по източника): ' + re.sub(r'\D', '', line) if re.match(r'калории\D*\d+$', line, re.I) else line); continue
            has_next = any(not JUNK.match(x) and not HEAD.match(x) for x in items[n + 1:])
            if has_next and (HEAD.match(line) or FOR.match(line)):
                out.append(cur)
                name = group_name(line)
                if base and re.match(r'част \d', name, re.I): name = f'{base}: {name[0].lower()}{name[1:]}'
                cur = {'group': name, 'items': []}; continue
            line = re.sub(r'^[▢◾➤🔹•]\s*|^[-*]\s+(?=\S)', '', line).strip()
            if key == 'ingredients': line = re.sub(r'(?<=\d) и (?=\d/\d)', ' ', line)  # „1 и 1/2 чаша“
            if key == 'steps': line = re.sub(r'^\d{1,2}[.)]\s*(?=[А-Я])', '', line)
            if line: cur['items'].append(line)
        out.append(cur)
    res = []
    for g in out:
        if not g['items']: continue
        # последователни части без име са една и съща част
        if res and not g['group'] and not res[-1]['group']: res[-1]['items'] += g['items']
        else: res.append(g)
    return res


def clean_recipe(r):
    times = []
    for key in ('ingredients', 'steps'):
        new = split_groups(r, key, times)
        r[key] = new or [{'group': '', 'items': []}]
    if times and not r.get('time'):
        total = next((t for l, t in times if l.startswith('общо')), None)
        parts = [(('печене' if l.endswith('печене') else 'готвене' if 'готвене' in l else 'приготвяне' if 'приготвяне' in l else 'мариноване' if 'мариноване' in l else l), t)
                 for l, t in times if not l.startswith('общо')]
        if total: r['time'] = total + (f" ({', '.join(f'{l} {t}' for l, t in parts)})" if parts else '')
        elif len(parts) == 1 and parts[0][0] == 'приготвяне': r['time'] = parts[0][1]
        else: r['time'] = ', '.join(f'{l} {t}' for l, t in dict(parts).items())
    return r


def main(path, dry=False):
    recipes = json.load(open(path, encoding='utf-8'))
    n = 0
    for r in recipes:
        for x in [r, *(r.get('variants') or [])]:
            before = json.dumps(x, ensure_ascii=False)
            clean_recipe(x)
            if json.dumps(x, ensure_ascii=False) != before:
                n += 1
                if dry: print('променена:', r['id'])
    if n and not dry:
        json.dump(recipes, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'подредени рецепти: {n}')


if __name__ == '__main__':
    main(sys.argv[1], '--dry' in sys.argv)
