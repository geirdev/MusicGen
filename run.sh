#!/bin/sh
# MusicGen을 브라우저로 연다
cd "$(dirname "$0")" && exec python3 serve.py 8765 --open
