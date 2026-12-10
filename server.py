#!/usr/bin/env python3
"""全球天气站本地服务：静态文件 + Photon 地名代理（强制中文）。

浏览器不允许网页覆盖 Accept-Language，所以地名请求交给本地服务转发，
服务端固定带 zh-CN，OSM 就会返回「山东省」「泰安市」这类中文名。
"""
import json
import os
import sys
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
PHOTON = "https://photon.komoot.io/api/"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_GET(self):
        path = urllib.parse.urlsplit(self.path).path
        if path == "/api/photon":
            self.proxy_photon()
        else:
            super().do_GET()

    def proxy_photon(self):
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
        q = (query.get("q") or [""])[0].strip()
        if not q:
            self.send_json(400, {"error": "missing q"})
            return
        url = PHOTON + "?q=" + urllib.parse.quote(q) + "&limit=10"
        req = urllib.request.Request(url, headers={
            "Accept-Language": "zh-CN,zh;q=0.9",
            "User-Agent": "global-weather-site/1.0 (local preview)",
        })
        try:
            with urllib.request.urlopen(req, timeout=8) as resp:
                body = resp.read()
        except Exception as exc:  # 代理失败时让前端回退直连
            self.send_json(502, {"error": str(exc)})
            return
        try:
            data = json.loads(body.decode("utf-8"))
        except Exception:
            self.send_json(502, {"error": "invalid upstream json"})
            return
        self.send_json(200, data)

    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"全球天气站: http://127.0.0.1:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
