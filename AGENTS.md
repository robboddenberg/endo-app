# AGENTS.md: Endo-App (Persoenlicher Selbsthilfe- und Tracking-Begleiter)

Diese Datei definiert die verbindlichen Architektur-, Compliance- und
Arbeitsregeln fuer die Entwicklung der **Endo-App**.

## 1. Zweck & Compliance-Leitplanken
- **Strikter Single-User-Fokus:** Reine persoenliche Anwendung ohne
  Multi-User-Verwaltung, ohne Remote-Datenbank-Zwang und ohne Telemetrie.
- **Kein Medizinprodukt (Wording-Blocker):** Keine Diagnosen, keine
  Heilversprechen, keine Therapie- oder Medikationsempfehlungen. Alle
  UI-Texte und Auswertungen muessen beschreibend, hypothetisch und
  korrelativ formuliert sein.
- **Dual-Storage & Privatsphaere:** Clientseitige `IndexedDB` plus
  optionales lokales FastAPI-Backend (`data/data.json`, atomar gespeichert).
  Optionale 4-stellige clientseitige PIN-Sperre speichert nur Hashwerte.
- **Datenschutz:** `.gitignore` schliesst `data/`, `data/*.json*`, `secrets/`,
  `.env`, `credentials.json` und `token.json` zwingend aus.

## 2. 3-Rollen-Methodik & Globale Skills
- Lies als zentrale Blaupause: `D:\G-Drive\Canvas\00-app-standard\HANDBUCH.md`.
- Arbeite in den 3 Rollen (1. Produktdenker / PO, 2. Senior Frontend &
  Design, 3. Kritischer Reviewer / QA) und beachte alle Schwellenwerte in
  `docs/CONSTRAINTS.md`.
- Nutze die globalen Skills unter `C:\Users\ro8od\.gemini\config\skills\`:
  `canvas-engineering-workflow`, `goldfish-spec-review`,
  `adversarial-security-audit` und `atomic-knowledge-markdown`.
- Pflicht-Testgate vor Abschluss: `pytest` (`tests/test_api.py`,
  `tests/test_logic.py`, `tests/test_storage.py`).
- Deutsche Sprache (`du`-Form), niemals Gedankenstriche (En-Dash oder
  Em-Dash); Fortschritt nach jedem Meilenstein in `docs/SESSION-STATE.md`
  dokumentieren.

## 3. Weiterfuehrende Dokumentation
- Qualitaets- und Compliance-Vertrag: `./docs/CONSTRAINTS.md`
- Aktueller Projektstand: `./docs/SESSION-STATE.md`
- Projektkonzept & Master-Prompt: `./00_Endo_App_Projektkonzept_und_Roadmap.md`
  und `./01_PROMPT_ANTIGRAVITY_Endo_App.md`
