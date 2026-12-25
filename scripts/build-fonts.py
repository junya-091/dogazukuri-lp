#!/usr/bin/env python3
"""サイトで使っている文字だけの軽い書体を作る（fonts/sub と css/fonts-core.css）。
文章を変えたら実行し直す。忘れても、足りない文字は css/fonts.css の分割書体が自動で補うので表示は崩れない。
使い方: <fonttools と brotli の入った python> scripts/build-fonts.py <元の ttf があるフォルダ>
元の ttf: Google Fonts（SIL OFL 1.1）の zenkakugothicnew / shipporiminchob1 / zenkurenaido"""
import re, sys, glob, os, html
from fontTools import subset
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); src = sys.argv[1]
read = lambda p: open(os.path.join(R, p), encoding='utf8').read()
strip = lambda s: html.unescape(re.sub(r'<[^>]+>', '', re.sub(r'<(script|style)\b.*?</\1>', '', s, flags=re.S)))
pages = [read(p) for p in ('index.html', 'ai-ad-media.html', 'contact.html', '404.html', 'space-demo.html')]
js = [re.sub(r'/\*.*?\*/|^\s*//.*$', '', open(p, encoding='utf8').read(), flags=re.S | re.M) for p in glob.glob(R + '/js/**/*.js', recursive=True)]
base = set(map(chr, range(0x20, 0x7f))) | set('　、。・「」『』（）［］【】〜ー…―！？：／％＋－＝＊→←↑↓↗●○▶■□※©×—–“”‘’￥¥＆＃')
common = base | set(''.join(map(strip, pages))) | set(''.join(js))
common = {c for c in common if ord(c) >= 0x20 and c.isprintable()}
hand = set(''.join(strip(m) for m in re.findall(r't-hand">(.*?)</p>', pages[0], re.S))) | set('。、')
foot = set(''.join(strip(m) for p in pages for m in re.findall(r'<footer.*?</footer>', p, re.S))) | set(''.join(strip(m) for p in pages for m in re.findall(r't-mincho[^>]*>(.*?)</', p, re.S))) | base
FACES = [('Zen Kaku Gothic New', 'zk', 'zk-Regular', 400, common), ('Zen Kaku Gothic New', 'zk', 'zk-Medium', 500, common), ('Zen Kaku Gothic New', 'zk', 'zk-Bold', 700, common), ('Zen Kaku Gothic New', 'zk', 'zk-Black', 900, common),
         ('Shippori Mincho B1', 'sm', 'sm-Bold', 700, foot), ('Shippori Mincho B1', 'sm', 'sm-ExtraBold', 800, foot), ('Zen Kurenaido', 'kr', 'kr', 400, hand)]
os.makedirs(R + '/fonts/sub', exist_ok=True)
css = ['/* 使う文字だけの書体（scripts/build-fonts.py が作る）。足りない文字は fonts.css の分割書体が補う。SIL OFL 1.1 */']
for fam, key, f, w, chars in FACES:
    o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['palt', 'kern', 'ccmp', 'locl', 'mark', 'mkmk']; o.name_IDs = [0, 1, 2, 13, 14]; o.hinting = False; o.notdef_outline = True
    font = subset.load_font(f'{src}/{f}.ttf', o); s = subset.Subsetter(o); s.populate(text=''.join(chars)); s.subset(font)
    out = f'{R}/fonts/sub/{key}-{w}.woff2'; subset.save_font(font, out, o)
    print(f'{key}-{w}', len(chars), '字', os.path.getsize(out) // 1024, 'KB')
    css.append(f"@font-face {{ font-family: '{fam} S'; font-style: normal; font-display: swap; font-weight: {w}; src: url(../fonts/sub/{key}-{w}.woff2) format('woff2'); }}")
latin = re.findall(r"@font-face \{[^}]*?(?:Martian Mono|Big Shoulders Display)[^}]*?-latin-\d+-normal\.woff2[^}]*\}", read('css/fonts.css'))
css += latin; assert len(latin) == 4, len(latin)
open(R + '/css/fonts-core.css', 'w', encoding='utf8').write('\n'.join(css) + '\n')
