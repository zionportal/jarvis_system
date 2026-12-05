from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse
import shutil

PACKAGE = Path(__file__).resolve().parent.parent / "App" / "DOT-Setup.exe"

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/health":
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"DOT-Jupiter/1")
        elif self.path in ("/DOT-Setup.exe", "/Ava.exe", "/Ava.sig", "/version.txt") and (PACKAGE.parent / self.path[1:]).is_file():
            artifact = PACKAGE.parent / self.path[1:]
            with artifact.open("rb") as source:
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Length", str(artifact.stat().st_size))
                self.send_header("Content-Disposition", f'attachment; filename="{artifact.name}"')
                self.end_headers()
                shutil.copyfileobj(source, self.wfile)
        else:
            self.send_error(404)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--bind", default="127.0.0.1")
    args = parser.parse_args()
    ThreadingHTTPServer((args.bind, 48761), Handler).serve_forever()

