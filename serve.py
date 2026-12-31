"""Serve the game on this computer: py serve.py, then open http://localhost:8000

Python's built-in server only lets a few connections wait at a time, so a browser
that loads many files at once can be refused and the game doesn't start. It also
lets browsers keep old copies of files.

To play on a phone on the same Wi-Fi: py serve.py --phone, then open the address
it prints. Other devices only get the files the game needs.
"""

import functools
import os
import socket
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class Server(ThreadingHTTPServer):
    request_queue_size = 128


class Server6(Server):
    address_family = socket.AF_INET6


class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'  # one connection carries many files

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        # Browsers only let threads share memory with these two. For Cloudflare they are in _headers.
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        super().end_headers()


GAME_FILES = {('src', '.js'), ('icons', '.svg'), ('fonts', '.woff2')}


class PhoneHandler(Handler):
    def send_head(self):
        path = os.path.relpath(self.translate_path(self.path), self.directory)
        top = path.split(os.sep)[0]
        if path not in ('.', 'index.html', 'style.css') and (top, os.path.splitext(path)[1]) not in GAME_FILES:
            self.send_error(404)
            return None
        return super().send_head()


def wifi_address():
    # Choosing a route to an outside address shows which one this computer uses. Nothing is sent.
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.connect(('192.0.2.1', 80))
        return s.getsockname()[0]


if __name__ == '__main__':
    folder = os.path.dirname(os.path.abspath(__file__))
    handler = functools.partial(Handler, directory=folder)
    # Browsers try "localhost" as an IPv6 address first, and wait if nothing answers.
    try:
        ipv6 = Server6(('::1', 8000), handler)
        threading.Thread(target=ipv6.serve_forever, daemon=True).start()
    except OSError:
        pass  # this computer has no IPv6
    if '--phone' in sys.argv:
        address = wifi_address()
        phone = Server((address, 8000), functools.partial(PhoneHandler, directory=folder))
        threading.Thread(target=phone.serve_forever, daemon=True).start()
        print(f'On your phone, open http://{address}:8000', flush=True)
    print('Open http://localhost:8000', flush=True)
    Server(('127.0.0.1', 8000), handler).serve_forever()
