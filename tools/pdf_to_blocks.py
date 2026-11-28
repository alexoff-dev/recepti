#!/usr/bin/env python3
"""Превръща текст, извлечен от PDF (pdf-text/*.pdf.txt), в blocks.json, който разбира import_blocks.py.

Заглавията на рецептите се взимат от съдържанието (редове "Заглавие ....... 12"),
а пренесените редове се слепват обратно в параграфи.
Употреба: python3 tools/pdf_to_blocks.py вход.pdf.txt изход.blocks.json
"""
import json, re, sys


def key(s):
    return re.sub(r'\s+', ' ', re.sub(r'[^\w\s]', ' ', s.lower())).strip()


def main(src, out):
    text = open(src, encoding='utf-8').read()
    toc = [m.group(1).strip() for m in re.finditer(r'^(.+?)\s*\.{4,}\s*\d+\s*$', text, re.M)]
    # заглавия, пренесени на два реда в съдържанието
    for m in re.finditer(r'^(.+)\n\s*\.{4,}\s*\d+\s*$', text, re.M):
        toc.append(m.group(1).strip())
    titles = {key(t) for t in toc if len(t) > 3}
    lines = []
    for raw in text.split('\n'):
        l = raw.strip()
        if not l or re.match(r'^=+ page \d+ =+$', l) or re.fullmatch(r'\d{1,3}', l) or re.search(r'\.{4,}\s*\d+$', l):
            continue
        lines.append(l)
    blocks, buf = [], []

    def flush():
        if buf:
            blocks.append({'t': 'p', 's': '', 'x': ' '.join(buf)})
            buf.clear()

    seen_titles = set()
    for l in lines:
        k = key(l)
        if k in titles and k not in seen_titles:
            flush(); seen_titles.add(k)
            blocks.append({'t': 'p', 's': 'Heading2', 'x': l})
            continue
        is_item = re.match(r'^(\d|½|¼|¾|•|-|–|\*)', l) or l.endswith(':') or len(l) < 25
        if buf and not is_item and not re.search(r'[.!?:]$', buf[-1]) and (l[:1].islower() or len(buf[-1]) > 60):
            buf.append(l)  # пренесен ред от същия параграф
            continue
        flush(); buf.append(l)
    flush()
    json.dump(blocks, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print(f'{len(blocks)} блока, {len(seen_titles)} заглавия от {len(titles)} в съдържанието')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
