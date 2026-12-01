# Schmuhlsche Fabrik

Werkzeug und Handbuch für Hardware-Projekte mit Claude:

| Teil | Was |
|---|---|
| [`skills/`](skills/README.md) | Die schmuhlschen Skills: wie wir planen, konstruieren, drucken, verkabeln, prüfen |
| `app/`, `server.py` | Gemeinsame 3D-Ansicht: Mensch und Claude schauen auf dasselbe Modell |
| `projekte/` | Ein JSON je Projekt (DragonFist ist das erste) |

```
python server.py dragonfist      ->  http://localhost:8765
```

Jede Auswahl, jedes Ausblenden, Explosion und Schnitt erscheinen in allen offenen Fenstern.

Ein Projekt ist eine JSON-Datei in `projekte/` mit dem Ordner der Modelldateien (`wurzel`, relativ
zu `projekte/`) und den `.glb`-Gruppen. Baut das Projekt neu, lädt die App von selbst neu.

## Namen

Ein Teil heißt, was es ist, nicht wo es sitzt: Kaufteile mit Typ und Größe („Halbrund 4 × 16“,
„Wago 221-415“), Druckteile wie ihre Druckdatei ohne Lage („Sensormodul 1“). Lage, Nummer und
interner CAD-Name stehen im Menü „⋯“, die Lage sieht man im Modell. Die Regeln dafür stehen je
Projekt unter `namen`, die Zuordnung zur Druckdatei unter `druckdateien` (beides: Muster auf den
CAD-Namen → Ersatz, `$1` übernimmt eine Gruppe).

## Bedienung

Ziehen dreht, rechte Maustaste verschiebt, Mausrad zoomt. Klick wählt ein Teil, Shift+Klick
mehrere, Doppelklick zoomt heran. Über der Auswahl erscheint eine Werkzeugleiste. Tasten:
G bewegen (Pfeile schieben, Ringe drehen), H ausblenden, I isolieren (alles andere glasig),
F heranzoomen, A alles zeigen,
M messen, Esc beenden/abwählen. Verschieben rastet auf 1 mm, Drehen auf 5° ein. Stößt ein
bewegtes Teil neu an ein anderes, werden beide rot (was schon im CAD aneinanderliegt, zählt nicht).

## Steuern

Im Browser: `window.werkbank` mit `teile(suche)`, `info(id)`, `abstand(a, b)`, `zustand()`,
`auswahl()`, `waehle(ids, dazu)`, `fokus`, `verstecke`, `zeige`, `nur`, `stufe`, `deckkraft(ids, 0–1)`,
`explosion`, `schnitt`, `roentgen`, `verschiebe(ids, [dx, dy, dz])`, `drehe(ids, achse, grad)`,
`lage(id)`, `zuruecksetzen(ids)`, `stoesse()`, `blick`, `kamera(pos, ziel)`, `markiere`,
`entmarkiere`, `neu`, `bild(name)`, `leistung()`.
Maße und Koordinaten in Millimetern, CAD-Achsen (X rechts, Y hinten, Z oben).

Über den Server:

```
GET  /api/zustand
POST /api/zustand  {"patch": {"auswahl": "…", "explosion": 0.5}}
POST /api/befehl   {"aufruf": "fokus", "args": ["7_Seitenkonsole/Jetson"]}
```

`bild(name)` speichert die aktuelle Ansicht als `bilder/<name>.png`, auch wenn das Fenster
verdeckt ist.
