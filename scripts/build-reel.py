#!/usr/bin/env python3
"""トップのショーリールを作品の完成動画から組む。
使い方: python3 scripts/build-reel.py <作業フォルダ> [--final] [--mobile-only]
出力: 作業フォルダ/reel-{d,m}.mov（中間）と、--final のとき assets/reel/ へ mp4・ポスター・shots.json
元動画は SSD（/Volumes/wada_ssd）を読むだけで、書き換えない。"""
import json, subprocess, sys, os
from concurrent.futures import ThreadPoolExecutor
A = '/Volumes/wada_ssd/データ_一時保管用/'
P = A + '30日投稿/'
K = '/Volumes/wada_ssd/株式会社亀田/本部/'
T = '/Users/junya/Documents/T3/sousakuai_teaser_2026-12-12/'
SRC = dict(
    oka=A + 'Sousaku _ハロウィン/99/完成_おかしなともだち.mp4',
    noise=T + '01_蛍光灯ノイズ/exports/蛍光灯ノイズ_teaser_16x9.mp4',
    houkago='/Volumes/wada_ssd/BNI/予備/放課後に残された僕らへ_99.mp4',
    getsu=P + '20_MV/月曜日をぶっとばせ_MV_完成_1080p.mp4',
    wan=P + '17_Wan3.0用/17_1080p_30fps.mp4',
    beat=P + '08/99/ビート配達人_99.mp4',
    imo=P + '11/1_妹.mp4',
    khp=K + '訴求_ver1/99/HP版_99.mp4',
    k83=K + '8ヶ月目/8-3_AI用/99/8-3_プロが教える夏に絶対掃除するべきポイント3選.mp4',
    k81=K + '8ヶ月目/8-1/97.mp4',
)
FPS = 30
# wide: (素材, 開始秒, コマ数, 拡大, PCの横位置0-1, スマホの横位置0-1[, スマホだけの開始秒])
#   スマホは横幅の約4割しか映らない。顔が入る位置を選び、動く・画が切り替わるときは n（コマ番号）の式で書く
# tall: (素材, コマ数, [左・中・右の開始秒], スマホで使う開始秒 または [(開始秒, コマ数), ...])
SHOTS = [
    dict(id='kameda-recruit', title='株式会社亀田', kind='採用・求人', url='https://www.tiktok.com/@kameda_7777',
         cuts=[('tall', 'khp', 51, [2.32, 9.05, 4.5], 9.05)]),
    dict(id='ai-okashina-tomodachi', title='おかしなともだち', kind='AIアニメ・優秀賞', url='https://youtu.be/dXMUJbRWLv0',
         cuts=[('wide', 'oka', 12.8, 34, 1.34, 0.0, .5), ('wide', 'oka', 105.85, 28, 1.34, 0.0, .5)]),
    dict(id='fluorescent-noise', title='蛍光灯ノイズ', kind='AI映像・Sousaku 特別賞', url='https://youtu.be/IrjjmpI-zqk',
         cuts=[('wide', 'noise', 5.52, 26, 1.12, 0.0, .46), ('wide', 'noise', 0.1, 24, 1.1, 0.0, .5, 1.3)]),
    dict(id='kameda-tips', title='掃除の豆知識（株式会社亀田）', kind='企業アカウント運用', url='https://www.tiktok.com/@kameda_7777',
         cuts=[('tall', 'k83', 58, [13.6, 22.4, 36.2], 22.4)]),
    dict(id='ai-beat-delivery', title='ビート配達人', kind='縦型ショート', url='https://youtu.be/CXVjPOJr_ac',
         cuts=[('tall', 'beat', 58, [6.6, 0.15, 25.4], [(0.15, 42), (10.1, 16)])]),
    dict(id='ai-wan3-battle', title='紅蓮の魔術師 VS 氷晶の魔導士', kind='AI戦闘アニメ', url='https://youtu.be/pbDD7CZktT0',
         cuts=[('wide', 'wan', 2.6, 24, 1.12, 0.0, .5), ('wide', 'wan', 21.3, 34, 1.0, .5, .53, 16.95)]),
    dict(id='ai-monday-dance', title='月曜の憂鬱、踊って飛ばそう', kind='文字アニメ・MV', url='https://youtu.be/ui0d18JvLrM',
         cuts=[('wide', 'getsu', 59.6, 44, 1.3, 0.0, .56)]),
    dict(id='wide-01', title='放課後に残された僕らへ', kind='AIアニメ予告編', url='https://youtu.be/_PX9zNt_RBM',
         cuts=[('wide', 'houkago', 78.68, 30, 1.14, 0.0, 'if(lt(n,15),.22,.64)'), ('wide', 'houkago', 96.88, 17, 1.1, 0.0, 'if(lt(n,14),.16+n*.014,.2)')]),
    dict(id='ai-sibling-vlog', title='妹×兄Vlog', kind='縦型ショート', url='https://youtube.com/shorts/X8FRQRTve-U',
         cuts=[('tall', 'imo', 54, [1.7, 0.1, 7.0], 0.1)]),
]
W, H, MW, MH = 1600, 900, 720, 960

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode: sys.exit(r.stderr[-1500:])

# どの素材も同じ色の形式（BT.709・TVレンジ）にそろえる。混ざると途中で映像が切り替え扱いになる
TAG = 'format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709'
INTER = ['-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '8', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv']

def wide(cut, out, mob):
    _, s, t, n, z, xd, xm = cut[:7]
    if mob and len(cut) > 7: t = cut[7]
    w, h, x = (MW, MH, xm) if mob else (W, H, xd)
    if mob: z = 1.02
    vf = (f"fps={FPS},scale=w='trunc(max({w}*{z},{h}*{z}*iw/ih)/2)*2':h=-2:flags=lanczos:out_range=tv,"
          f"crop={w}:{h}:x='(iw-{w})*({x})':y=(ih-{h})*0.35,setsar=1,setpts=PTS-STARTPTS,{TAG}")
    run(['ffmpeg', '-v', 'error', '-y', '-ss', str(t), '-i', SRC[s], '-vf', vf, '-frames:v', str(n), *INTER, out])

def tall(cut, out, mob):
    _, s, n, ts, tm = cut
    if mob:
        parts = tm if isinstance(tm, list) else [(tm, n)]
        assert sum(k for _, k in parts) == n
        inp = []
        for t, _ in parts: inp += ['-ss', str(t), '-i', SRC[s]]
        f = ''.join(f"[{i}:v]fps={FPS},scale={MW}:-2:flags=lanczos:out_range=tv,crop={MW}:{MH}:0:(ih-{MH})*0.42,setsar=1,trim=end_frame={k},setpts=PTS-STARTPTS,{TAG}[p{i}];" for i, (_, k) in enumerate(parts))
        f += ''.join(f'[p{i}]' for i in range(len(parts))) + f"concat=n={len(parts)}[out]"
        run(['ffmpeg', '-v', 'error', '-y', *inp, '-filter_complex', f, '-map', '[out]', '-frames:v', str(n), *INTER, out]); return
    cw, ch = 404, 718
    ts = ts[1:]   # 左の1枚は見出しの下になるので使わない
    inp = []
    for t in ts: inp += ['-ss', str(t), '-i', SRC[s]]
    d = n / FPS
    # 見出しの右側に2枚。上下にすれ違わせる
    xs, y0, dy = [772, 1192], [20, 172], [64, -72]
    f = ''.join(f"[{i}:v]fps={FPS},scale={cw}:{ch}:flags=lanczos:out_range=tv,setsar=1,setpts=PTS-STARTPTS[v{i}];" for i in range(2))
    f += f"color=c=0x050507:s={W}x{H}:r={FPS}:d={d}[bg];"
    last = 'bg'
    for i in range(2):
        e = f"(1-pow(1-t/{d},2))"   # 頭が速く、終わりが緩い
        f += f"[{last}][v{i}]overlay=x={xs[i]}:y='{y0[i]}+{dy[i]}*{e}':eval=frame:shortest=0[o{i}];"; last = f'o{i}'
    f += f"[{last}]{TAG}[out]"
    run(['ffmpeg', '-v', 'error', '-y', *inp, '-filter_complex', f, '-map', '[out]', '-frames:v', str(n), *INTER, out])

def main():
    sizes = 'm' if '--mobile-only' in sys.argv else 'dm'
    work = sys.argv[1]; os.makedirs(work, exist_ok=True)
    jobs, meta, f = [], [], 0
    lists = {'d': [], 'm': []}
    for i, sh in enumerate(SHOTS):
        n0 = f
        for j, c in enumerate(sh['cuts']):
            for k in sizes:
                o = f'{work}/{i:02d}{j}{k}.mp4'; lists[k].append(o)
                jobs.append((wide if c[0] == 'wide' else tall, c, o, k == 'm'))
            f += c[3] if c[0] == 'wide' else c[2]
        meta.append(dict(id=sh['id'], title=sh['title'], kind=sh['kind'], url=sh['url'], start=round(n0 / FPS, 4), end=round(f / FPS, 4)))
    with ThreadPoolExecutor(4) as ex: list(ex.map(lambda a: a[0](*a[1:]), jobs))
    for k in sizes:
        open(f'{work}/{k}.txt', 'w').write(''.join(f"file '{o}'\n" for o in lists[k]))
        run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', f'{work}/{k}.txt', '-c', 'copy', f'{work}/reel-{k}.mp4'])
    json.dump(meta, open(f'{work}/shots.json', 'w'), ensure_ascii=False, indent=1)
    print('長さ', round(f / FPS, 2), '秒', f, 'コマ')
    if '--final' in sys.argv:
        out = os.path.join(os.path.dirname(__file__), '..', 'assets', 'reel'); os.makedirs(out, exist_ok=True)
        col = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an']
        for k, crf264, crfav1 in (('d', 30, 48), ('m', 30, 48)):
            if k not in sizes: continue
            run(['ffmpeg', '-v', 'error', '-y', '-i', f'{work}/reel-{k}.mp4', '-c:v', 'libx264', '-preset', 'slow', '-crf', str(crf264), '-profile:v', 'high', '-g', '30', *col, f'{out}/reel-{k}.mp4'])
            run(['ffmpeg', '-v', 'error', '-y', '-i', f'{work}/reel-{k}.mp4', '-c:v', 'libsvtav1', '-preset', '4', '-crf', str(crfav1), '-g', '30', *col, f'{out}/reel-{k}-av1.mp4'])
        print({x: os.path.getsize(f'{out}/{x}') // 1024 for x in sorted(os.listdir(out))})
main()
