"""Serve only the in-memory FigureLab preview, from the repository or the ZIP."""

import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
import webbrowser

HERE = Path(__file__).resolve().parent
HOST = '127.0.0.1'
PORT = 47831


def app_files():
    html = HERE / 'figure-editor.html'
    if not html.exists():
        html = HERE.parent / 'figure-editor.html'
    tags = b'''</title>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icon-192.png">
<meta name="theme-color" content="#1f2126">
<script defer src="/install.js"></script>'''
    page = html.read_bytes().replace(b'</title>', tags, 1)
    files = {'/': ('text/html; charset=utf-8', page)}
    for name, mime in (('manifest.webmanifest', 'application/manifest+json'),
                       ('icon-192.png', 'image/png'), ('icon-512.png', 'image/png'),
                       ('install.js', 'text/javascript; charset=utf-8')):
        files['/' + name] = mime, (HERE / name).read_bytes()
    worker = (HERE / 'worker.js').read_bytes()
    digest = hashlib.sha256(worker)
    for _, content in files.values():
        digest.update(content)
    config = f"const version = '{digest.hexdigest()}', resources = {json.dumps(list(files))};\n"
    files['/worker.js'] = 'text/javascript; charset=utf-8', config.encode() + worker
    return files


class Preview(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get('Host') != f'{HOST}:{self.server.server_port}':
            return self.send_error(403)
        item = self.server.files.get(self.path.partition('?')[0])
        if item is None:
            return self.send_error(404)
        mime, data = item
        self.send_response(200)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


def create_server(port=PORT):
    files = app_files()
    server = ThreadingHTTPServer((HOST, port), Preview)
    server.files = files
    return server


if __name__ == '__main__':
    with create_server() as server:
        url = f'http://{HOST}:{PORT}/'
        print(f'Open {url} in Chrome or Edge. Press Ctrl+C to stop.', flush=True)
        if '--no-browser' not in sys.argv:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
