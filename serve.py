"""Serve the game on this computer: py serve.py, then open http://localhost:8000

Python's built-in server only lets a few connections wait at a time, so a browser
that loads many files at once can be refused and the game doesn't start. It also
lets browsers keep old copies of files.
"""

import functools
import os
import socket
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
        super().end_headers()


if __name__ == '__main__':
    folder = os.path.dirname(os.path.abspath(__file__))
    handler = functools.partial(Handler, directory=folder)
    # Browsers try "localhost" as an IPv6 address first, and wait if nothing answers.
    try:
        ipv6 = Server6(('::1', 8000), handler)
        threading.Thread(target=ipv6.serve_forever, daemon=True).start()
    except OSError:
        pass  # this computer has no IPv6
    print('Open http://localhost:8000')
    Server(('127.0.0.1', 8000), handler).serve_forever()
