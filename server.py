"""Local-only server. Generated exports remain in this project's exports directory."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from datetime import datetime
import json
ROOT = Path(__file__).resolve().parent
class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)
    def do_POST(self):
        if self.path != '/api/save':
            self.send_error(404); return
        if self.headers.get('Origin') not in (None, 'http://127.0.0.1:8765', 'http://localhost:8765'):
            self.send_error(403); return
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= 512 * 1024 * 1024:
                self.send_error(413); return
            data = self.rfile.read(size)
            if len(data) != size or not data.startswith(b'PK\x03\x04'):
                self.send_error(400); return
            folder = ROOT / 'exports'; folder.mkdir(exist_ok=True)
            name = 'lapidarium-' + datetime.now().strftime('%Y%m%d-%H%M%S-%f') + '.zip'
            (folder / name).write_bytes(data)
            result = json.dumps({'name': name, 'url': '/exports/' + name}).encode()
            self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(result))); self.end_headers(); self.wfile.write(result)
        except (ValueError, OSError):
            self.send_error(500)
if __name__ == '__main__':
    print('Lapidarium : http://127.0.0.1:8765', flush=True)
    ThreadingHTTPServer(('127.0.0.1',8765),Handler).serve_forever()
