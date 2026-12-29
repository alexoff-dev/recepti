#!/usr/bin/env python3
"""Страници за споделяне: r/<id>.html за всяка рецепта.

Приложението използва адреси с „#“, а Viber, WhatsApp и Facebook не ги различават и биха
показали една и съща картичка за всички рецепти. Затова всяка рецепта има малка страница
със заглавие, описание и снимка, която веднага отваря рецептата в приложението.

Употреба: python3 tools/share_pages.py   (пуска се и автоматично след всяка промяна на рецептите)
"""
import html
import json
import re
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'r'
DESC_MAX = 180

PAGE = '''<!doctype html>
<html lang="bg">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Книга с рецепти">
<meta property="og:locale" content="bg_BG">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{image}">
<meta name="twitter:card" content="{card}">
<script>location.replace('../#/r/{id}');</script>
</head>
<body><p><a href="../#/r/{id}">{title}</a></p></body>
</html>
'''


def describe(r):
    if r.get('intro'):
        text = r['intro']
    else:
        items = [i for g in r.get('ingredients') or [] for i in g.get('items') or []]
        text = ('Продукти: ' + ', '.join(items)) if items else r.get('category', '')
        if r.get('time'):
            text = f"{r['time']} · {text}"
    text = re.sub(r'\s+', ' ', text).strip()
    if len(text) > DESC_MAX:
        text = text[:DESC_MAX].rsplit(' ', 1)[0].rstrip(' ,;:') + '…'
    return text


def main():
    cfg = json.loads((ROOT / 'data/config.json').read_text(encoding='utf-8'))
    base = f"https://{cfg['owner']}.github.io/{cfg['repo']}/"
    recipes = json.loads((ROOT / 'data/recipes.json').read_text(encoding='utf-8'))
    OUT.mkdir(exist_ok=True)
    keep, changed = set(), 0
    for r in recipes:
        rid = r['id']
        if not re.fullmatch(r'[a-z0-9-]+', rid):
            print(f'Пропусната (неочакван адрес): {rid!r}')
            continue
        images = r.get('images') or []
        page = PAGE.format(
            id=rid, title=html.escape(r['title']), desc=html.escape(describe(r)),
            url=f'{base}r/{rid}', image=html.escape(base + quote(images[0] if images else 'images/icon-512.png')),
            card='summary_large_image' if images else 'summary')
        path = OUT / f'{rid}.html'
        keep.add(path.name)
        if not path.exists() or path.read_text(encoding='utf-8') != page:
            path.write_text(page, encoding='utf-8')
            changed += 1
    stale = [p for p in OUT.glob('*.html') if p.name not in keep]
    for p in stale:
        p.unlink()
    print(f'Страници за споделяне: {len(keep)} общо, {changed} обновени, {len(stale)} изтрити')


if __name__ == '__main__':
    main()
