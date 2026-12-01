# Projekt-Gerüst

So ist ein Projekt-Repo aufgebaut. Vorlage: `cad/` im DragonFist-Repo
(github.com/thomashacker/dragonfist).

```
cad/
  parameter.py     alle Maße und Mengen, ungeprüfte mit "# MESSEN"
  modell.py        Geometrie (build123d), liest nur parameter.py
  elektronik.py    Platinen, Klemmen, Adern mit Wegen
  build.py         erzeugt alles unten, schreibt Bericht.txt mit OK/!!
  pruefen.py       Kollisionsprüfung aller festen Teile, ERLAUBT-Liste
  pruefteile.py    Prüfstücke, aus echten Teilen herausgeschnitten
  stufen.py        Baustufen für Blender/Viewer
  viewer/          Browser-Viewer (glb), Druckphasen filterbar
  wokwi.py         Wokwi-Simulation aus derselben Pinbelegung
  schaltplan.py    KiCad-Schaltplan aus denselben Daten
  bestellt.json    privat (gitignore): Bestellungen, Status, Haken
  ausgabe/         erzeugt (gitignore): druck/, pruefdruck/, Bilder, glb, step
  LIESMICH.md      "Nach jeder Änderung": Schritte zum Neubauen
  Messliste.md     erzeugt: Modell- gegen Messwerte
  Pruefdruck.md    erzeugt: Prüfstücke, Prüffragen, Reihenfolge
  Einkaufsliste.md privat, erzeugt aus bestellt.json
  Verkabelung.md   erzeugt: jede Ader von → nach, Brücken, Pins
pico/  app/  monitor/  tests/   Firmware, Oberfläche, Live-Monitor, pytest
```

## Bausteine, die sich bewährt haben

- `quader(x0, x1, y0, y1, z0, z1)` und `zyl_z(x, y, z0, z1, d)` statt verschachtelter
  Locations: Koordinaten bleiben lesbar.
- `zerteilen(form)` an Trennfugen, wenn ein Teil größer als das Druckbett ist, mit
  Schwalbenschwänzen (Spiel als Parameter) zum Verkleben.
- `gramm(form, schale=0.9, fuellung=0.2)`: `min(volumen, fläche × schale)` voll, Rest mit
  Füllgrad, Dichte PLA 1,24.
- Prüfungen im Build, jede schreibt eine Zeile `OK` oder `!!`:
  Druckbett-Maß, Kollisionen, Kabellänge, Klemmen-Einlässe, Filament gegen Rollen,
  physikalische Grenzen des Projekts.
- Eine Pinbelegung (`pins.json`) für Firmware, Simulation, Schaltplan und Anleitung.
- Gleiche Druckteile zusammenfassen und mit Kennung gravieren (siehe `lehren.md`, CAD).

## Robuste Geometrie (build123d)

- Nach jeder Boolean-Operation Volumen prüfen: Ändert es sich nicht, ist sie still gescheitert.
- Nichts bündig vereinigen: Anbauten 1–2 mm einbetten, tangentiale Kontakte um ca. 0,3 mm
  versetzen. Lässt sich ein Merkmal anbauen oder wegschneiden, lieber wegschneiden.
- Kanten für Fillets nach Lage und Richtung wählen, nie nach Index; die Reihenfolge ändert sich
  mit jedem Umbau. Schlägt ein Fillet fehl: Radius kleiner, weniger Kanten, später im Ablauf.
- Erst messen, dann rendern. Das Bild prüft nur die Optik und wird mit der Haltung angeschaut, dass
  mindestens ein Fehler drin ist: richtig herum? alle Merkmale da (zählen)? symmetrisch, wo es
  symmetrisch sein soll? nichts schwebt oder steckt ineinander?

## Werkzeuge

- Python-Umgebung für build123d unter kurzem Pfad (z. B. `%USERPROFILE%\b123d`).
- Ausgabe mit `PYTHONIOENCODING=utf-8`, sonst brechen Umlaute auf Windows.
- Blender headless zum Rendern von Vorschaubildern; `blender_laden.py` ersetzt Collections.
- Bambu Studio als Slicer; Gramm und Zeit von dort zurück ins Modell.
- Fertige Bausteine anderer, vor dem Eigenbau ansehen: `build123d-mcp` (Agent rendert und misst
  build123d im laufenden Modell), `text-to-cad` und `cadsmith` (Skills für Code-CAD), MCP-Server
  für Bambu (LAN-Modus) und für FreeCAD/Fusion/Onshape. Installieren nur nach Zustimmung.
