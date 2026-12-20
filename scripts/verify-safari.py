"""Check the exact revision's rendered guides on GitHub's hosted Mac only."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import socket
import subprocess
from threading import Thread
import time
from urllib.error import HTTPError, URLError
from urllib.request import build_opener, ProxyHandler, Request

README = "README.md"
EN = "docs/GETTING_STARTED.md"
ZH = "docs/GETTING_STARTED.zh-CN.md"
MIGRATION = "docs/UPGRADING_2.md"
INSPECT = """
return {
  text: document.body.innerText,
  links: Array.from(document.links, a => a.getAttribute('href')),
  heading: document.querySelector('h1')?.innerText.trim()
};
"""


def check_guide(path, page, version):
    package = "@zaowu-labs/cli@" + version
    expected = {
        README: (["ZaoWu", "造物", package], [EN, ZH, MIGRATION]),
        EN: (["Getting Started", "npm install -g --allow-remote=all " + package,
              "npx --allow-remote=all --package " + package + " zw --help",
              "--json-types"], ["UPGRADING_2.md"]),
        ZH: (["造物上手指南", "zw --version", "--json-types"],
             ["GETTING_STARTED.md#install", "UPGRADING_2.md"]),
        MIGRATION: (["sha256-v2", "OUTPUT_WRITE_FAILED", "jsonl"], ["GETTING_STARTED.md#install"]),
    }
    phrases, links = expected[path]
    missing = [text for text in phrases if text not in page["text"]]
    missing.extend(link for link in links if link not in page["links"])
    if missing or not page.get("heading"):
        raise RuntimeError(f"{path} has a missing heading, instruction or link: {missing}")
    print(f"Verified {path} — {page['heading']}", flush=True)


def render(sha, path):
    # GitHub's Markdown renderer, pinned to the same SHA as the source under test.
    rendered = subprocess.check_output([
        "gh", "api", "-H", "Accept: application/vnd.github.html+json",
        f"repos/zaowu-labs/zaowu/contents/{path}?ref={sha}"], timeout=30)
    return b'<!doctype html><meta charset="utf-8"><body>' + rendered


def serve(pages):
    class Guides(BaseHTTPRequestHandler):
        def do_GET(self):
            body = pages.get(self.path)
            if body is None:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Security-Policy", "default-src 'none'; base-uri 'none'")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    server = ThreadingHTTPServer(("127.0.0.1", 0), Guides)
    Thread(target=server.serve_forever, daemon=True).start()
    return server


def verify(driver, port, server, version):
    client = build_opener(ProxyHandler({}))

    def call(method, route, body=None):
        req = Request(f"http://127.0.0.1:{port}{route}", method=method,
                      data=None if body is None else json.dumps(body).encode(),
                      headers={"Content-Type": "application/json"})
        try:
            with client.open(req, timeout=40) as response:
                return json.load(response)["value"]
        except HTTPError as error:
            raise RuntimeError(error.read(1500)) from error

    for _ in range(100):
        if driver.poll() is not None:
            raise RuntimeError("safaridriver stopped before the check.")
        try:
            if call("GET", "/status")["ready"]:
                break
        except URLError:
            pass
        time.sleep(0.2)
    else:
        raise RuntimeError("safaridriver did not become ready.")
    session = call("POST", "/session", {"capabilities": {"alwaysMatch": {"browserName": "safari"}}})
    route = "/session/" + session["sessionId"]
    try:
        caps = session["capabilities"]
        if caps["browserName"].lower() != "safari" or not caps.get("browserVersion"):
            raise RuntimeError("Expected a native Safari session with a browser version.")
        print(f"Safari {caps['browserVersion']} · ZaoWu {version}", flush=True)
        for path in [README, EN, ZH, MIGRATION]:
            call("POST", route + "/url", {"url": f"http://127.0.0.1:{server.server_port}/{path}"})
            page = call("POST", route + "/execute/sync", {"script": INSPECT, "args": []})
            check_guide(path, page, version)
    finally:
        call("DELETE", route)


def main():
    if (os.getenv("GITHUB_ACTIONS") != "true" or os.getenv("RUNNER_OS") != "macOS"
            or os.getenv("HOST_KIND") != "github-hosted"
            or os.getenv("GITHUB_REPOSITORY") != "zaowu-labs/zaowu"):
        raise SystemExit("Native Safari checks require the repository's hosted macOS job.")
    sha = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    if sha != os.environ["GITHUB_SHA"]:
        raise SystemExit("Check out the triggering commit before checking the guides.")
    version = json.loads(Path("package.json").read_text())["version"]
    print(f"Checking guides at {sha}", flush=True)
    pages = {"/" + path: render(sha, path) for path in [README, EN, ZH, MIGRATION]}
    os.environ.pop("GH_TOKEN", None)
    executable = "/usr/bin/safaridriver"
    subprocess.run(["sudo", "-n", executable, "--enable"], check=True, timeout=30)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    with serve(pages) as server:
        try:
            with subprocess.Popen([executable, "-p", str(port)]) as driver:
                try:
                    verify(driver, port, server, version)
                finally:
                    driver.terminate()
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
