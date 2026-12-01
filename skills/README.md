# schmuhlsche skills

Claude-Code-Skills aus eigenen Projekten. Jeder Skill wächst mit jedem Projekt. Teil der
[Schmuhlschen Fabrik](../README.md): das Werkzeug dazu (3D-Ansicht für Mensch und Claude) liegt im
selben Repo.

| Skill | Wofür |
|---|---|
| [schmuhlsche-skills](schmuhlsche-skills/SKILL.md) | Maker-Projekte mit 3D-Druck, build123d-CAD, Elektronik und Einkauf |

## Einbinden

Ordner nach `~/.claude/skills/` verlinken, z. B. unter Windows aus dem Repo-Ordner:

```powershell
New-Item -ItemType Junction -Path "$env:USERPROFILE\.claude\skills\schmuhlsche-skills" -Target "$PWD\skills\schmuhlsche-skills"
```

## Pflege

Nach jedem Projekt eine Rückschau nach [schmuhlsche-skills/rueckschau.md](schmuhlsche-skills/rueckschau.md). Nach größeren Änderungen die Szenarien in [evals.md](evals.md) in einer frischen Sitzung durchspielen.
