#!/usr/bin/env python3
"""Привежда количествата в продуктите към метрични мерки.

- „1⁄2“ (дробна черта от PDF) -> „1/2“, „11⁄2“ -> „1 1/2“;
- до чашите (ч.ч., чаша, cup) се добавя грамаж в скоби „(≈120 г)“, за течностите в мл
  (1 чаша = 240 мл; грамовете идват от плътностите в nutrition.py);
- унции, паундове и °F -> г и °C.
Лъжиците (с.л., ч.л.) остават, защото са стандартна мярка и в Европа.
Пуска се преди nutrition.py. Употреба: python3 tools/metric.py data/recipes.json
"""
import json, re, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from nutrition import grams_for, parse_qty, UNITS  # noqa: E402

CUP_ML = 240
CUP_RX = UNITS[[g for _, g in UNITS].index('cup')][0]
LIQUID = re.compile(r'\b(вода|водата|прясно мляко|мляко(?! на прах)|бадемово мляко|кокосово мляко|овесено мляко|соево мляко|сок|бульон|олио|зехтин|оцет|сметана|вино|бира|кафе|чай|кефир|айран|ром|коняк|ликьор|растително масло|мътеница)\b', re.I)


# г в 1 чаша за продукти, които липсват в nutrition.py или там са с друга плътност
CUP_G = [(r'магданоз|кориандър|босилек|мента|копър|бери плодове|листа', 25), (r'ананас', 165), (r'нар\b', 175),
         (r'зелка', 90), (r'барбекю сос|песто', 260), (r'пекорино|пармезан', 100), (r'стевиол|стевия', 200),
         (r'овесени ядки', 90), (r'^(сух )?нахут|^(червена |зелена |черна )?леща|^ориз|^киноа|^булгур', 190), (r'сушени плодове|стафиди|сушени боровинки|сушени кайсии', 150), (r'малини|къпини|боровинки', 145), (r'орехи', 110)]


def rnd(v):
    if v >= 30: return int(round(v / 5) * 5)
    if v >= 10: return int(round(v))
    return round(v * 2) / 2


def fmt(v):
    v = rnd(v)
    return str(v).replace('.0', '').replace('.', ',')


def fix_fractions(s):
    s = re.sub(r'(?<![\d/])1([1-9])⁄([2-9])(?!\d)', lambda m: f'1 {m.group(1)}/{m.group(2)}' if int(m.group(1)) < int(m.group(2)) else m.group(0), s)
    s = s.replace('⁄', '/')
    return s


def imperial(s):
    s = re.sub(r'(\d+(?:[.,]\d+)?)\s*°?\s*F\b', lambda m: f"{round((float(m.group(1).replace(',', '.')) - 32) * 5 / 9 / 5) * 5}°C", s)
    s = re.sub(r'(\d+(?:[.,]\d+)?)\s*(oz|унци[яи])\b\.?', lambda m: f"{fmt(float(m.group(1).replace(',', '.')) * 28.35)} г", s)
    s = re.sub(r'(\d+(?:[.,]\d+)?)\s*(lbs?|паунда?)\b\.?', lambda m: f"{fmt(float(m.group(1).replace(',', '.')) * 453.6)} г", s)
    return s


UNIT_POS = re.compile(r'^(\s*(?:около\s+)?(?:\d+(?:[.,]\d+)?(?:\s+\d/\d)?|\d+/\d+|[½¼¾⅓⅔]|половин)(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?\s*(?:чаен\w*\s+чаш\w*|ч\.?\s?ч(?:аша)?\.?|чаш\w*|cups?)(?:\s+чаша)?)', re.I)


def cups(line):
    """'1/2 чаша кокосова сметана' -> '1/2 чаша (≈120 мл) кокосова сметана'. Чашата остава,
    а грамажът се добавя в скоби (приложението може да показва само него). Връща (нов ред, променен?)."""
    if '(≈' in line:
        return line, False
    lead = re.match(r'^[\s•▢*-]*', line).group(0)
    body = line[len(lead):]
    q, rest = parse_qty(body)
    if q is None or not q:
        return line, False
    um = CUP_RX.match(rest)
    if not um:
        return line, False
    pos = UNIT_POS.match(body)
    if not pos:
        return line, False
    name = body[pos.end():].strip()
    if re.search(r'\(\s*(?:≈|~|около)?\s*\d+(?:[.,]\d+)?\s*(г|гр|мл|g|ml)\.?\s*\)', name, re.I):
        return line, False  # грамажът вече е посочен
    name_l = name.lower()
    if re.match(r'и половина\b', name_l):  # „1 чаша и половина“
        q += 0.5; name = name[len('и половина'):].strip(); name_l = name.lower(); half = ' и половина'
    else:
        half = ''
    core = re.split(r'[,(/]| или | за | плюс ', re.sub(r'^\+\s*\d+\s*(супени|чаени|с\.\s?л\.?|ч\.\s?л\.?)\s*(лъжици|лъжица)?\s*', '', name_l))[0]
    head = re.sub(r'\b(неподсладено|подсладено|прясно|пълномаслено|нискомаслено|обезмаслено|органично|консервирано|студено|топло|хладко|хладка|топла|студена|гореща|горещ|топъл|изцеден|охладено|безлактозно|домашно|оризово|соево)\b', '', core)
    head = ' '.join(head.split()[:2])
    liquid = (LIQUID.search(head) or re.match(r'(уиски|шери)', head)) and not re.search(r'на прах|сухо мляко|кисело мляко', name_l)
    extra = next((g for rx, g in CUP_G if re.search(rx, name_l)), None)
    if liquid:
        unit, per = 'мл', CUP_ML
    elif extra:
        unit, per = 'г', extra
    else:
        g, data = grams_for(line)
        if not g or data == 'unknown':
            return line, False
        unit, per = 'г', g / q
    rng = re.match(r'^\s*(\d+(?:[.,]\d+)?)\s*[-–]\s*(\d+(?:[.,]\d+)?)', body)
    if rng:
        x, y = (float(v.replace(',', '.')) for v in rng.groups())
        amount = f'{fmt(x * per)}–{fmt(y * per)}'
    else:
        amount = fmt(q * per)
    return f'{lead}{body[:pos.end()]}{half} (≈{amount} {unit}) {name}'.rstrip(), True


TIME_RX = re.compile(r'^(време за приготвяне|време за готвене|време за печене|подготовка|готвене|печене|общо време|замразяване|охлаждане)\s*:?\s*(\d.*(?:mins?|hrs?|hours?|minutes?))\s*$', re.I)
DROP_RX = re.compile(r'^(recipe rating|\d(\.\d)? stars|view (fullsize|larger image)|categories\s*:|tags\s*:|top of form|bottom of form|pin)\b|^calories\s*:|^by \w+ \w+ \d|verdețurile', re.I)


WORDS = [(r'сос Worcestershire', 'сос Уорчестър'), (r'^За Tangzhong$', 'За тангжонга (запарка)'), (r'Tangzhong', 'тангжонг')]


def tidy_time(line):
    for a, b in WORDS:
        line = re.sub(a, b, line)
    m = TIME_RX.match(line.strip())
    if not m:
        return line
    t = m.group(2)
    t = re.sub(r'(\d+)\s*(?:hours?\s*)?hrs?\b|(\d+)\s*hours?\b', lambda x: f'{x.group(1) or x.group(2)} ч', t)
    t = re.sub(r'(\d+)\s*(?:minutes?\s*)?mins?\b|(\d+)\s*minutes?\b', lambda x: f'{x.group(1) or x.group(2)} мин', t)
    label = m.group(1).capitalize()
    return f'{label}: {t.strip()}'


NUTRI_BG = [('Saturated Fat', 'Наситени мазнини'), ('Polyunsaturated Fat', 'Полиненаситени мазнини'), ('Calories', 'Калории'),
            ('Carbohydrates', 'Въглехидрати'), ('Protein', 'Белтъчини'), ('Fat', 'Мазнини'), ('Fiber', 'Фибри'), ('Sugar', 'Захари'),
            ('Sodium', 'Натрий'), ('Cholesterol', 'Холестерол'), ('Serving', 'Порция'), ('Nutrition', 'Хранителна информация')]


def nutri_bg(t):
    for a, b in NUTRI_BG:
        t = re.sub(r'\b' + a + r'\b', b, t)
    t = re.sub(r'(\d)\s?mg\b', r'\1 мг', t)
    t = re.sub(r'(\d)\s?g\b', r'\1 г', t)
    t = re.sub(r'(\d)\s?cal\b', r'\1 kcal', t)
    return t


def normalize_recipe(r):
    changed = 0
    for key in ('ingredients', 'steps'):
        for g in r.get(key, []):
            if g.get('group'):
                g['group'] = tidy_time(g['group'])
            out = []
            for line in g['items']:
                if DROP_RX.search(line.strip()):
                    changed += 1; continue
                new = tidy_time(imperial(fix_fractions(line)))
                if key == 'ingredients':
                    new, _ = cups(new)
                changed += new != line
                out.append(new)
            g['items'] = out
    if isinstance(r.get('notes'), str):
        n = nutri_bg(imperial(fix_fractions(r['notes'])))
        changed += n != r['notes']; r['notes'] = n
    return changed


def main(path, dry=False):
    recipes = json.load(open(path, encoding='utf-8'))
    total = left = 0
    for r in recipes:
        total += normalize_recipe(r)
        for v in r.get('variants', []):
            total += normalize_recipe(v)
        for g in r.get('ingredients', []):
            for l in g['items']:
                q, rest = parse_qty(l.lstrip('•▢*- '))
                if q and CUP_RX.match(rest) and not re.search(r'\d\s*(г|гр|мл)\b', l):
                    left += 1
                    if dry: print('  остава:', r['id'], '|', l)
    if not dry:
        json.dump(recipes, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'метрични мерки: променени {total} реда, чаши без грамаж {left}')


if __name__ == '__main__':
    main(sys.argv[1], '--dry' in sys.argv)
