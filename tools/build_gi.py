#!/usr/bin/env python3
"""Създава data/gi.json от GI.xlsx: проверка срещу международните таблици, поправки и допълнения.

Източници за поправките:
  [A08] Atkinson, Foster-Powell, Brand-Miller. International Tables of Glycemic Index and Glycemic Load: 2008. Diabetes Care 31(12).
  [A21] Atkinson, Brand-Miller, Foster-Powell и др. International tables of glycemic index and glycemic load values 2021. Am J Clin Nutr 114(5).
  [SYD] The University of Sydney, GI Database (glycemicindex.com).
Употреба: python3 tools/build_gi.py GI.xlsx data/gi.json
"""
import json, re, sys
import openpyxl

SRC_A = 'Международни таблици (Atkinson 2008/2021)'
SRC_S = 'Sydney GI Database'

# име (както е в GI.xlsx) -> поправки
FIX = {
    'Бял ориз': dict(gi=73, range='50–89', note='зависи силно от сорта; средна стойност за варен бял ориз', src=SRC_A),
    'Кафяв ориз': dict(gi=68, note='варен', src=SRC_A),
    'Ориз жасмин': dict(gi=89, range='68–109', src=SRC_S),
    'Див ориз': dict(gi=57, src=SRC_S),
    'Мед (1 ч.л.)': dict(gi=61, range='35–87', note='зависи от вида мед; акациевият е по-нисък', src=SRC_A),
    'Пчелен мед': dict(gi=61, range='35–87', note='зависи от вида мед; акациевият е по-нисък', src=SRC_A),
    'Кокосова захар': dict(gi=54, src=SRC_S),
    'Кленов сироп': dict(gi=54, src=SRC_S),
    'Агаве (сироп от кактус) високо съдържание на фруктоза': dict(gi=15, range='11–19', src=SRC_A),
    'Бира *': dict(gi=66, note='съдържа малко въглехидрати, затова гликемичният товар е нисък; често цитираното 110 не е потвърдено', src=SRC_S),
    'Франзела': dict(gi=95, src=SRC_A),
    'Бял хляб, обикновен': dict(gi=75, src=SRC_A),
    'Хляб пълнозърнест': dict(gi=74, note='от фино смляно пълнозърнесто брашно; с цели зърна ≈ 50', src=SRC_A),
    'Картоф, варен': dict(gi=78, src=SRC_A),
    'Картоф, пържен': dict(gi=63, note='пържени картофки', src=SRC_A),
    'Картофи Сладки картофи, печени': dict(gi=82, range='82–94', note='печени; варените са ≈ 63', src=SRC_S),
    'Оранжев картоф, батат': dict(gi=63, note='варен', src=SRC_A),
    'Банани': dict(gi=51, src=SRC_A),
    'Грозде бяло и  червено (пресни плодове)': dict(gi=59, range='46–59', src=SRC_A),
    'Ананас (пресни плодове)': dict(gi=59, range='51–66', src=SRC_A),
    'Сушени фурми': dict(gi=42, range='36–70', note='зависи от сорта', src=SRC_A),
    'Пуканки': dict(gi=65, src=SRC_A),
    'Сладолед': dict(gi=51, src=SRC_A),
    'Прясно мляко, 3,6% масленост **': dict(gi=39, src=SRC_A),
    'Пълномаслено мляко': dict(gi=39, src=SRC_A),
    'Обезмаслено прясно мляко (250 мл) **': dict(gi=37, src=SRC_A),
    'Кисело мляко (120 гр.)': dict(gi=35, note='натурално, без захар; плодовото ≈ 41', src=SRC_A),
    'Соево мляко': dict(gi=34, src=SRC_A),
    'Черен шоколад (над 70% съдържание на какао) макс 10%-15% въглехидрати': dict(gi=23, range='23–40', src=SRC_S),
    'Фруктоза, плодова захар': dict(gi=15, src=SRC_A),
    'Ксилитол - брезова захар (Е967)': dict(gi=7, range='7–13', src=SRC_S),
    'Еритрол 1.3 пъти спрямо Ксилитола (по малък ефект от Ксилитола в/у КЗ)': dict(name='Еритритол (Е968)', gi=0, note='не се усвоява и не повишава кръвната захар; заместител 1:1,3 спрямо захарта', src=SRC_S),
    'Малтитол - заместител на захарта': dict(gi=36, range='35–52', src=SRC_S),
    'Малтитол (Е965)': dict(skip=True),
    'Сорбитол (E420)': dict(gi=9, src=SRC_S),
    'Кафява захар': dict(gi=64, src=SRC_S),
    'Хумус': dict(gi=6, src=SRC_A),
    'Спагети от бяло брашно, варени 10-15 минути': dict(gi=49, src=SRC_A),
    'Оризови спагети/нудъли, сварени': dict(gi=53, src=SRC_A),
    'Царевична тортиля': dict(gi=46, src=SRC_A),
    'Желирани бонбони': dict(gi=78, src=SRC_A),
    'Чипс': dict(gi=56, note='картофен чипс', src=SRC_A),
    'Картофен чипс': dict(gi=56, src=SRC_A),
    'Грах замразен': dict(gi=51, src=SRC_A),
    'Грах, замразен, сварен': dict(gi=51, src=SRC_A),
    'Перлен ечемик': dict(gi=28, src=SRC_A),
    'Маргарин (7 гр.)': dict(gi=0, note='не съдържа въглехидрати', src=SRC_A),
    'Масло (7 гр.)': dict(gi=0, note='не съдържа въглехидрати', src=SRC_A),
    'Сирене': dict(gi=0, note='почти не съдържа въглехидрати'),
    'Сирене (моцарела, чедър и др.) **': dict(skip=True),
    'Царевица Сладка царевица, сварена на кочан': dict(gi=52, src=SRC_A),
    'Ябълки (пресни плодове)': dict(gi=36, src=SRC_A),
    'Манго': dict(gi=51, src=SRC_A),
    'Картофено пюре': dict(gi=87, note='от картофи на люспи; домашното ≈ 83', src=SRC_A),
    'Бял хляб, добруджа': dict(gi=75, note='бял пшеничен хляб', src=SRC_A),
    'Бяло пшеницено брашно': dict(note='ГИ на брашното не се измерва директно; стойността е за изделия от него (бял хляб ≈ 75)'),
    'Кокосово брашно': dict(note='малко изследвания; високо съдържание на фибри'),
    'Лимон': dict(gl=None),
    'Черен хляб': dict(gi=65, note='тъмен/ръжен смесен хляб, ориентировъчно', src=SRC_S),
}

ADD = [
    ('10 Сладки неща, ядки и снаксове', 'Бяла захар (захароза)', 65, None, None, 'еталон за сравнение със заместителите', SRC_A),
    ('10 Сладки неща, ядки и снаксове', 'Глюкоза (декстроза)', 100, None, None, 'референтна стойност', SRC_A),
    ('10 Сладки неща, ядки и снаксове', 'Малтодекстрин', 110, '105–136', None, 'често скрит в "подсладители на прах"', SRC_S),
    ('10 Сладки неща, ядки и снаксове', 'Алулоза', 0, None, None, 'не повишава кръвната захар', 'Проучвания върху алулоза (рядка захар)'),
    ('10 Сладки неща, ядки и снаксове', 'Монк фрут (архат)', 0, None, None, 'чистият екстракт; внимавайте за смеси с декстроза', 'Производители / проучвания'),
    ('10 Сладки неща, ядки и снаксове', 'Инулин', 0, None, None, 'разтворими фибри', 'Проучвания върху инулин'),
    ('10 Сладки неща, ядки и снаксове', 'Тагатоза', 3, None, None, None, SRC_S),
    ('10 Сладки неща, ядки и снаксове', 'Царевично нишесте', 85, None, None, 'ориентировъчно', SRC_S),
    ('06 Хляб и зърнени храни', 'Бадемово брашно', None, '<15', None, 'много малко въглехидрати (≈ 10 г/100 г, от тях половината фибри); ГИ не е измерван официално', 'Ориентировъчно'),
    ('06 Хляб и зърнени храни', 'Псилиум (хуск)', 0, None, None, 'почти само фибри', 'Ориентировъчно'),
    ('06 Хляб и зърнени храни', 'Хляб от спелта', 63, None, None, 'бял спелтов хляб; пълнозърнестият е по-нисък', SRC_S),
    ('06 Хляб и зърнени храни', 'Чиа семена', 1, None, None, 'почти без смилаеми въглехидрати', 'Ориентировъчно'),
    ('01 Зеленчуци', 'Сладки картофи, варени', 63, '44–78', None, None, SRC_A),
    ('01 Зеленчуци', 'Цвекло, варено', 64, None, None, None, SRC_A),
    ('08 Мляко и млечни продукти', 'Крема сирене, маскарпоне, рикота', 0, None, None, 'много малко въглехидрати', 'Ориентировъчно'),
    ('08 Мляко и млечни продукти', 'Сметана (течна, заквасена)', 0, None, None, 'много малко въглехидрати', 'Ориентировъчно'),
    ('11 Други', 'Зехтин, кокосово масло, мазнини', 0, None, None, 'не съдържат въглехидрати', SRC_A),
    ('11 Други', 'Ябълков оцет', 0, None, None, 'приет с храна понижава гликемичния отговор', 'Ориентировъчно'),
]


def num(v):
    if v is None: return None
    s = str(v).strip().replace(',', '.').rstrip('!')
    if s in ('', '–', '-'): return None
    try: return float(s)
    except ValueError: return None


def clean_name(n):
    n = re.sub(r'\s+', ' ', str(n).replace('\xa0', ' ')).strip()
    return re.sub(r'\s*\*+\s*$', '', n).strip()


def main(xlsx, out):
    ws = openpyxl.load_workbook(xlsx, data_only=True).active
    rows, seen = [], set()
    for r in ws.iter_rows(min_row=2, values_only=True):
        group, name = r[0], r[1]
        if not group or not name or not re.match(r'^\d\d ', str(group)):
            continue
        raw = re.sub(r'\s+', ' ', str(name).replace('\xa0', ' ')).strip()
        fx = FIX.get(raw) or FIX.get(str(name).strip()) or {}
        if fx.get('skip'): continue
        gi_raw = r[4]
        gi = num(gi_raw)
        rng = None
        if gi is None and isinstance(gi_raw, str) and re.match(r'^\d+\s*-\s*\d+$', gi_raw.strip()):
            a, b = map(int, re.findall(r'\d+', gi_raw)); gi, rng = (a + b) / 2, f'{a}–{b}'
        serving, carbs = num(r[2]), num(r[3])
        old = gi
        e = dict(group=str(group)[3:].strip(), name=fx.get('name', clean_name(name)))
        if 'gi' in fx: gi = fx['gi']
        e['gi'] = None if gi is None else (int(gi) if float(gi).is_integer() else gi)
        if fx.get('range') or rng: e['range'] = fx.get('range') or rng
        if serving and carbs is not None:
            e['serving'] = f'{int(serving)} г'
            e['carbs_serving'] = carbs
            if e['gi'] is not None:
                e['gl'] = round(e['gi'] * carbs / 100, 1)
        notes = []
        if fx.get('note'): notes.append(fx['note'])
        if 'gi' in fx and old is not None and old != fx['gi']:
            notes.append(f'поправено (беше {int(old) if float(old).is_integer() else old})')
        if '***' in str(name): notes.append('без въглехидрати, ГИ = 0')
        elif '**' in str(name): notes.append('млечните продукти имат нисък ГИ, но висок инсулинов индекс')
        if notes: e['note'] = '; '.join(notes)
        e['source'] = fx.get('src', 'GI.xlsx (проверено)')
        if e['name'].lower() in seen: continue
        seen.add(e['name'].lower())
        rows.append(e)
    for g, n, gi, rng, gl, note, src in ADD:
        if n.lower() in seen: continue
        e = dict(group=g[3:], name=n, gi=gi, source=src + ' (добавено)')
        if rng: e['range'] = rng
        if note: e['note'] = note
        rows.append(e)
    # месо и др. без въглехидрати
    for e in rows:
        if e['gi'] is None and e['group'].startswith('Месо'):
            e['gi'] = 0; e['note'] = (e.get('note', '') + '; ' if e.get('note') else '') + 'без въглехидрати'
    rows.sort(key=lambda e: (e['group'], e['gi'] if e['gi'] is not None else 999, e['name']))
    json.dump(rows, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    fixed = sum(1 for e in rows if 'поправено' in e.get('note', ''))
    added = sum(1 for e in rows if 'добавено' in e['source'])
    print(f'{len(rows)} продукта, {fixed} поправени, {added} добавени')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
