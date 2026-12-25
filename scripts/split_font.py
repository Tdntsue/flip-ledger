#!/usr/bin/env python3
"""把 scripts/font-src/chenyuluoyan.woff2 依 unicode-range 切成 fonts/*.woff2，並產生 src/css/fonts.css。

用法（虛擬環境請放在 repo 外面）：
  python3 -m venv /tmp/fontenv && /tmp/fontenv/bin/pip install -r scripts/requirements.txt
  /tmp/fontenv/bin/python scripts/split_font.py

第 0 片：拉丁字母、數字、標點、注音假名，加上 src/ 裡出現過的每個字。
其餘的片：先放常用字（順序見 font-order.txt），再放剩下的字。
檔名帶內容雜湊，內容沒變檔名就不變，使用者不必重新下載。
字型授權有保留字型名稱，切片屬於修改版，所以內部名稱改成中性的 FAMILY。
"""
import hashlib
import io
from concurrent.futures import ProcessPoolExecutor
from itertools import repeat
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'scripts/font-src/chenyuluoyan.woff2'
OUT = ROOT / 'fonts'
CSS = ROOT / 'src/css/fonts.css'
FAMILY = 'FlipLedger Hand'          # 檔案內部的字型名稱
ALIAS = 'ChenYuLuoYan'              # 網頁 CSS 用的代稱
COMMON, COMMON_SIZE, REST_SIZE = 2400, 100, 300

# 會互相組合或調整間距的字（拉丁、組合符號、標點、注音、假名、全形）放同一片，排版才不會變
BASE = [(0x20, 0x24F), (0x250, 0x36F), (0x1E00, 0x1EFF), (0x2000, 0x206F), (0x3000, 0x30FF), (0x31A0, 0x31BF), (0xFF00, 0xFFEF)]


def source_chars():
    out = set()
    for f in sorted((ROOT / 'src').rglob('*')):
        if f.is_file() and f != CSS:
            out |= set(map(ord, f.read_text('utf8')))
    return out


def ranges(cps):
    cps, out, i = sorted(cps), [], 0
    while i < len(cps):
        j = i
        while j + 1 < len(cps) and cps[j + 1] == cps[j] + 1:
            j += 1
        out.append(f'U+{cps[i]:X}' + (f'-{cps[j]:X}' if j > i else ''))
        i = j + 1
    return ','.join(out)


def make(ttf, cps):
    o = subset.Options()
    o.layout_features = ['*']
    o.name_IDs = ['*']
    o.name_languages = ['*']
    o.notdef_outline = True
    o.recalc_timestamp = False
    font = TTFont(io.BytesIO(ttf), recalcTimestamp=False)
    s = subset.Subsetter(o)
    s.populate(unicodes=cps)
    s.subset(font)
    name = font['name']
    # 只留版權(0)、版本(5)、作者(9)、授權(13、14)，其餘名稱換掉
    name.names = [n for n in name.names if n.nameID in (0, 5, 9, 13, 14)]
    for i, v in {1: FAMILY, 2: 'Regular', 3: FAMILY + ' subset', 4: FAMILY, 6: FAMILY.replace(' ', '')}.items():
        name.setName(v, i, 3, 1, 0x409)
    font.flavor = 'woff2'
    b = io.BytesIO()
    font.save(b)
    return b.getvalue()


def linked_chars(font):
    """GSUB 合字與 GPOS（字距、組合符號）牽涉到的字。"""
    rev = {}
    for c, g in font.getBestCmap().items():
        rev.setdefault(g, set()).add(c)
    glyphs = set()

    def walk(t):
        t = getattr(t, 'ExtSubTable', t)
        for a in ('Coverage', 'MarkCoverage', 'BaseCoverage', 'Mark1Coverage', 'Mark2Coverage'):
            if getattr(t, a, None):
                glyphs.update(getattr(t, a).glyphs)
        if getattr(t, 'ClassDef2', None):
            glyphs.update(t.ClassDef2.classDefs)
        for p in getattr(t, 'PairSet', []):
            glyphs.update(r.SecondGlyph for r in p.PairValueRecord)
    for lk in font['GPOS'].table.LookupList.Lookup:
        for t in lk.SubTable:
            walk(t)
    for lk in font['GSUB'].table.LookupList.Lookup:
        for t in lk.SubTable:
            t = getattr(t, 'ExtSubTable', t)
            for first, ligs in getattr(t, 'ligatures', {}).items():
                for lig in ligs:
                    if len(lig.Component) > 1:
                        glyphs.update([first, *lig.Component])
    return {c for g in glyphs for c in rev.get(g, ())}


def main():
    font = TTFont(SRC, recalcTimestamp=False)
    have = set(font.getBestCmap())
    order = [ord(c) for line in (ROOT / 'scripts/font-order.txt').read_text('utf8').splitlines() if not line.startswith('#') for c in line]
    first = have & (source_chars() | {c for a, b in BASE for c in range(a, b + 1)} | linked_chars(font))
    common = [c for c in dict.fromkeys(order) if c in have][:COMMON]
    rest = sorted(have - set(common))
    # 先切片再扣掉第 0 片的字，這樣 src/ 多一個字只會動到一片
    parts = [[c for c in p if c not in first] for src, n in ((common, COMMON_SIZE), (rest, REST_SIZE))
             for p in (src[i:i + n] for i in range(0, len(src), n))]
    slices = [sorted(first)] + [p for p in parts if p]
    assert sum(map(len, slices)) == len(have) and set().union(*slices) == have, '有字漏掉或重複'

    plain = io.BytesIO()  # 先解成 TTF，每片就不必重解一次 WOFF2
    font.flavor = None
    font.save(plain)
    with ProcessPoolExecutor() as ex:
        data = list(ex.map(make, repeat(plain.getvalue()), slices))
    OUT.mkdir(exist_ok=True)
    for f in OUT.glob('*.woff2'):
        f.unlink()
    css = ['/* 由 scripts/split_font.py 產生，不要手改。瀏覽器只下載畫面上用到的那幾片。 */']
    for i, (cps, d) in enumerate(zip(slices, data)):
        fn = f'hand-{i:02d}.{hashlib.sha256(d).hexdigest()[:8]}.woff2'
        (OUT / fn).write_bytes(d)
        css.append(f'@font-face{{font-family:"{ALIAS}";src:url(fonts/{fn}) format("woff2");font-display:swap;unicode-range:{ranges(cps)}}}')
    CSS.write_text('\n'.join(css) + '\n', 'utf8')
    total = sum(map(len, data))
    print(f'{len(slices)} 片，第 0 片 {len(first)} 字 {len(data[0]) / 1024:.0f} KB，合計 {total / 1024:.0f} KB，共 {len(have)} 字')


if __name__ == '__main__':
    main()
