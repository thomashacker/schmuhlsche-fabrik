# 3D-Druck (FDM, Bambu Lab A1)

## Drucker

- Bauraum 256 × 256 × 256 mm. Größere Teile teilen (Schwalbenschwanz, verkleben).
- Kein AMS: Farbwechsel per Pause. Die Höhe am Schieberegler ist die **Oberkante** der Schicht, die
  Pause greift vor ihr. Pausenhöhe = Wechselhöhe + eine Schicht: Gravur 0,8 mm → 1,0 mm, Schrift auf
  2-mm-Boden → 2,2 mm. Vor dem Druck in der Vorschau prüfen, welche Schicht die erste neue Farbe ist.
- Textured PEI Plate. Rechner kann aus, sobald der Druck gestartet ist.
- Zeitraffer erzwingt eine Pause pro Schicht und die Kamera ist schwach: für Produktion aus.

## Standard-Einstellungen

| Was | Wert |
|---|---|
| Profil | 0.20mm Standard @BBL A1 |
| Wandlinien | 3 |
| Füllung | 20 % |
| Stützen | keine (Teile so konstruieren) |
| Material | PLA, 1,75 mm; IR-dichte Teile schwarz |

## Konstruktionsregeln

- **Druckbare Decken:** Überbrückte Decken über Taschen bekommen gestufte Löcher: Schlitz,
  dann Quadrat, dann rund. Deckenhöhe auf ganze Schichten runden.
- **Drucklage zuerst denken:** Sichtfläche aufs Bett (Deckel kopfüber), Türmchen nach oben,
  keine Überhänge über 45°.
- **Passungen:** Schiebesitz ca. +0,1 mm, Halbzeug gemessen +0,05–0,1 mm, Schwalbenschwanz mit
  eigenem Spiel-Parameter. Immer per Prüfstück-Reihe bestätigen.
- **Schrauben ins Druckteil:** Holzschrauben 2,5 mm in 2,2-mm-Löcher schneiden selbst Gewinde.
- **Kleine Löcher** unter 3 mm werden unsauber; optische Kanäle lieber an die Grenze legen.
- **Gravur:** 0,8 mm tief, Teil kopfüber, Farbwechsel per Pause. Ergibt saubere Zweifarbigkeit.
- **Bewegliche Teile:** Rastungen über eine federnde Zunge (Länge ≥ 15 × Dicke, 1–1,5 mm
  Überdeckung) am Teil, über das der Gegenpart gleitet; Nocken gerundet, damit es in beide
  Richtungen geht. Weg im Schnitt prüfen.
- **Hitze:** PLA wird ab ca. 50–60 °C weich. Wärmequellen (Netzteile, Spannungsregler) prüfen;
  ein Pico bleibt deutlich darunter.

## Ablauf pro Druck

0. Filamentmenge und Spule prüfen (Refill braucht eine Spule; Rest wiegen).
1. Datei laden, Teileliste und Höhe prüfen.
2. Einstellungen wie oben, Pausen setzen.
3. Slicen, Gramm und Zeit notieren, mit der Schätzung vergleichen.
4. Nach dem Druck: sofort gegen Gegenstück probieren, Ergebnis zurückmelden.

Slict ein Agent selbst (Slicer-CLI), dann nur mit Projekt oder Presets, die der Nutzer gespeichert
hat, nie mit erfundenen: falsche Bettgröße oder Temperatur kann den Drucker beschädigen. Starten
am Drucker bleibt beim Nutzer.
