#!/usr/bin/env python3
"""MusicGen 로컬 서버. 사용법: python3 serve.py [포트] [--open]"""
import http.server
import os
import sys
import webbrowser

args = [a for a in sys.argv[1:] if not a.startswith("--")]
PORT = int(args[0]) if args else 8765
os.chdir(os.path.dirname(os.path.abspath(__file__)))


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mid": "audio/midi",
    }

    def end_headers(self):
        # 파일을 고치면 새로고침만으로 바로 반영되도록 캐시를 끈다
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *_):
        pass


class Server(http.server.ThreadingHTTPServer):
    # 처음 화면을 열 때 브라우저가 여러 모듈을 동시에 요청한다.
    request_queue_size = 64


with Server(("127.0.0.1", PORT), Handler) as httpd:
    url = f"http://localhost:{PORT}"
    print(f"MusicGen 실행 중: {url}  (끄려면 Ctrl+C)")
    if "--open" in sys.argv:
        webbrowser.open(url)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
