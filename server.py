"""
Schmuhlsche Fabrik – Server: liefert die App, die Modelldateien eines Projekts und einen gemeinsamen Zustand.

    python server.py dragonfist            -> http://localhost:8765

Alle Fenster (Browser des Nutzers, Browser-Pane von Claude) teilen den Zustand über
Server-Sent Events. Steuern von außen:

    GET  /api/zustand                       aktueller Zustand
    POST /api/zustand   {"patch": {...}}    Zustand ändern (alle Fenster folgen)
    POST /api/befehl    {"aufruf": "fokus", "args": ["…"]}   Funktion in allen Fenstern ausführen
"""
import base64
import json
import mimetypes
import queue
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

HIER = Path(__file__).parent
APP = HIER / "app"
BILDER = HIER / "bilder"
PORT = 8765
LEER = {"auswahl": [], "versteckt": [], "stufen_aus": [], "explosion": 0, "schnitt": None, "kamera": None,
        "roentgen": False, "deckkraft": {}, "lage": {}}

projekt_name = sys.argv[1] if len(sys.argv) > 1 else "dragonfist"
PROJEKT_DATEI = HIER / "projekte" / f"{projekt_name}.json"


def lade_projekt():
    return json.loads(PROJEKT_DATEI.read_text(encoding="utf-8"))   # frisch je Anfrage: Änderungen ohne Neustart


projekt = lade_projekt()
WURZEL = (HIER / "projekte" / projekt["wurzel"]).resolve()
ZUSTAND_DATEI = HIER / "zustand" / f"{projekt_name}.json"
ZUSTAND_DATEI.parent.mkdir(exist_ok=True)
zustand = {**LEER, **(json.loads(ZUSTAND_DATEI.read_text(encoding="utf-8")) if ZUSTAND_DATEI.exists() else {})}
hoerer: list[queue.Queue] = []
sperre = threading.Lock()


def senden(nachricht):
    daten = json.dumps(nachricht, ensure_ascii=False)
    with sperre:
        for q in hoerer:
            q.put(daten)


def speichern():
    ZUSTAND_DATEI.write_text(json.dumps(zustand, ensure_ascii=False, indent=1), encoding="utf-8")


def dateien():
    return [WURZEL / g["datei"] for g in lade_projekt()["gruppen"]]


def wache():
    """Meldet neu gebaute Modelldateien, damit alle Fenster neu laden."""
    stand = lambda: [p.stat().st_mtime if p.exists() else 0 for p in dateien()]
    alt = stand()
    while True:
        time.sleep(1.5)
        neu = stand()
        if neu != alt:
            time.sleep(2)          # Build schreibt mehrere Dateien nacheinander
            alt = stand()
            if all(alt):           # fehlt eine Datei, ist der Build noch nicht fertig
                senden({"typ": "neu"})


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def antwort(self, code, inhalt=b"", typ="application/json; charset=utf-8", cache=False):
        self.send_response(code)
        self.send_header("Content-Type", typ)
        self.send_header("Content-Length", str(len(inhalt)))
        if not cache:
            self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(inhalt)

    def json(self, obj, code=200):
        self.antwort(code, json.dumps(obj, ensure_ascii=False).encode())

    def datei(self, pfad: Path, basis: Path):
        pfad = pfad.resolve()
        if not pfad.is_relative_to(basis) or not pfad.is_file():
            return self.antwort(404, b"nicht gefunden", "text/plain")
        typ = mimetypes.guess_type(pfad.name)[0] or "application/octet-stream"
        if pfad.suffix == ".js":
            typ = "text/javascript"
        self.antwort(200, pfad.read_bytes(), typ)

    def do_GET(self):
        weg = unquote(urlparse(self.path).path)
        if weg == "/":
            return self.datei(APP / "index.html", APP)
        if weg.startswith("/app/"):
            return self.datei(APP / weg[5:], APP)
        if weg == "/api/projekt":
            stand = max((p.stat().st_mtime for p in dateien() if p.exists()), default=0)
            return self.json({"name": projekt_name, "stand": stand, **lade_projekt()})
        if weg.startswith("/modell/"):
            return self.datei(WURZEL / weg[8:], WURZEL)
        if weg == "/api/zustand":
            return self.json(zustand)
        if weg == "/api/events":
            return self.events()
        self.antwort(404, b"nicht gefunden", "text/plain")

    def do_POST(self):
        weg = urlparse(self.path).path
        laenge = int(self.headers.get("Content-Length", 0))
        try:
            daten = json.loads(self.rfile.read(laenge) or b"{}")
        except json.JSONDecodeError:
            return self.json({"fehler": "kein JSON"}, 400)
        if weg == "/api/zustand":
            patch = {k: v for k, v in daten.get("patch", {}).items() if k in LEER}
            zustand.update(patch)
            speichern()
            senden({"typ": "zustand", "quelle": daten.get("quelle"), "patch": patch})
            return self.json(zustand)
        if weg == "/api/bild":
            BILDER.mkdir(exist_ok=True)
            ziel = BILDER / f"{daten.get('name', 'ansicht')}.png"
            ziel.write_bytes(base64.b64decode(daten["daten"].split(",", 1)[1]))
            return self.json({"datei": str(ziel)})
        if weg == "/api/befehl":
            senden({"typ": "befehl", "aufruf": daten.get("aufruf"), "args": daten.get("args", [])})
            return self.json({"ok": True, "fenster": len(hoerer)})
        self.json({"fehler": "unbekannt"}, 404)

    def events(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        q = queue.Queue()
        with sperre:
            hoerer.append(q)
        try:
            self.wfile.write(b": verbunden\n\n")
            self.wfile.flush()
            while True:
                try:
                    daten = q.get(timeout=15)
                    self.wfile.write(f"data: {daten}\n\n".encode())
                except queue.Empty:
                    self.wfile.write(b": ping\n\n")
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass
        finally:
            with sperre:
                hoerer.remove(q)


if __name__ == "__main__":
    threading.Thread(target=wache, daemon=True).start()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), H)
    server.daemon_threads = True
    print(f"Schmuhlsche Fabrik: {projekt.get('titel', projekt_name)} -> http://localhost:{PORT}")
    server.serve_forever()
