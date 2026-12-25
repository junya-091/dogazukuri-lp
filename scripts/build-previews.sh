#!/bin/zsh
# 制作実績の「乗せると動く」短い動画を、作品の完成動画から切り出す（音なし・約3秒）
# 使い方: zsh scripts/build-previews.sh   出力: assets/works/preview/<id>.mp4
D="/Volumes/wada_ssd/データ_一時保管用"; P="$D/30日投稿"; T=/Users/junya/Documents/T3/sousakuai_teaser_2026-12-12
OUT="${0:A:h}/../assets/works/preview"; mkdir -p "$OUT"
c(){ # id 元 開始秒 長さ 幅
  ffmpeg -v error -y -ss $3 -t $4 -i "$2" -an -vf "fps=24,scale=$5:-2:flags=lanczos:out_range=tv,format=yuv420p" -c:v libx264 -preset slow -crf 30 -profile:v high -movflags +faststart -color_primaries bt709 -color_trc bt709 -colorspace bt709 "$OUT/$1.mp4"; }
c ai-okashina-tomodachi "$D/Sousaku _ハロウィン/99/完成_おかしなともだち.mp4" 105.85 3.2 640 &
c fluorescent-noise "$T/01_蛍光灯ノイズ/exports/蛍光灯ノイズ_teaser_16x9.mp4" 3.9 3.6 640 &
c ai-laundromat "$P/05_/乾燥機が止まるまで_01_完成.mp4" 12 3 640 &
c ai-monday-dance "$P/20_MV/月曜日をぶっとばせ_MV_完成_1080p.mp4" 40.2 3 640 &
c kameda-recruit "${KAMEDA:?KAMEDA=亀田の案件フォルダを指定}/訴求_ver1/99/HP版_99.mp4" 9.02 2.3 540 &
wait
c ai-wan3-battle "$P/17_Wan3.0用/17_1080p_30fps.mp4" 20.3 2.9 640 &
c ai-contact-error "$P/06/99/99_CONTACT_ERROR_MASTER.mp4" 26 3 640 &
c ai-whiteboard "$P/04/99/04.mp4" 0.4 3.4 640 &
c ai-beat-delivery "$P/08/99/ビート配達人_99.mp4" 0 3.4 360 &
wait
c ai-sibling-vlog "$P/11/1_妹.mp4" 0 3.5 360 &
c ai-kidoku "$P/24/既読つけない主義_v5.mp4" 21 3 640 &
c ai-kannai "$P/12_/99/館内では走らないで.mp4" 20 3 640 &
c wide-01 "/Volumes/wada_ssd/BNI/予備/放課後に残された僕らへ_99.mp4" 78.7 3 640 &
wait
