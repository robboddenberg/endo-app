# CONSTRAINTS: Endo-App

Verbindlicher Qualitaets-, Compliance- und Sicherheitsvertrag fuer die Endo-App.
Ein Agent darf keinen dieser Punkte aufweichen, um Tests gruen zu bekommen.

## 1. Medizinprodukt-Abgrenzung & Wording-Compliance (Harter Blocker)
- Die App ist ausschliesslich ein persoenliches Selbstbeobachtungs- und
  Dokumentationswerkzeug ("Hilfe zur Selbsthilfe"), kein Medizinprodukt.
- **Streng verboten** in UI-Texten, Auswertungen, Impulsen und Seed-Daten:
  - Diagnosen oder medizinische Bewertungen
  - Heilversprechen oder Kausalbehauptungen
  - Therapie- oder rezeptpflichtige Medikationsempfehlungen
- Erlaubt sind ausschliesslich beschreibende, hypothetische und korrelative
  Formulierungen mit Stichprobenhinweis.

## 2. Single-User-Fokus & Datenschutz
- Strikte Single-User-Anwendung: keine Multi-User-Kontenverwaltung, kein
  Remote-Datenbank-Zwang und keine externen Telemetrie-Tracker.
- Alle Nutzerdaten bleiben lokal in der `IndexedDB` des Endgeraets bzw. in
  der lokalen Server-Instanz (`data/data.json`).
- Optionale clientseitige 4-stellige PIN-Sperre speichert nur gehashte
  Pruefwerte im Browser; niemals Klartext-PINs loggen oder committen.
- `.gitignore` schliesst `data/`, `data/*.json*`, `secrets/`, `.env`,
  `credentials.json` und `token.json` zwingend aus.

## 3. Dual-Storage & Test-Gate
- Lokales Backend (`backend/app/storage.py`) speichert atomar; GitHub-Pages-PWA
  unter `docs/` bleibt funktionsfaehig (ohne Server-Abhaengigkeit im Offline-Modus).
- Pflicht-Testlauf vor Abschluss jeder Code-Aenderung:
  `pytest` ueber `tests/test_api.py`, `tests/test_logic.py`,
  `tests/test_storage.py` (`0` Fehler, `0` stille Skips).
- Weakened-Bar-Verbot: keine geloeschten Tests, keine Skips, keine
  entfernten Assertions.

## 4. Gestaltung & Sprache
- Ruhiges, reizarmes Design passend zur App; keine Gedankenstriche
  (En-Dash oder Em-Dash) in deutschen Texten oder UI-Labels.
