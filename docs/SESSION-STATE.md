# Session-State: Endo-App

Letzte Aktualisierung: 2026-11-29
Aktueller Status: Qualitaets-, Security- und Feature-Upgrade durch das Agenten- und Skill-Team abgeschlossen (`12 passed` in `pytest`, noch lokal vor einem optionalen GitHub-Sync).

## Durchgefuehrte Team-Pruefungen
- **Goldfish Code & UX Review (`goldfish-spec-review` / `canvas-engineering-workflow`):** Pruefte A11y, Dual-Mode-Sync, Python/JS-Paritaet und Doku-Drift.
- **Adversarial Security Audit (`adversarial-security-audit`):** 100 % Coverage-Ledger ueber Backend, Client-DOM, PIN-Schutz, Importer und Skripte.

## Umgesetzte Security-Haertungen & Bugfixes
1. **DOM-XSS / URL-Allowlist:** `sanitizeExternalUrl()` in `docs/js/components/charts.js` sowie `@field_validator("booking_url")` in `backend/app/main.py` lassen ausschliesslich `http://` und `https://` zu.
2. **PIN-Gate & PBKDF2-Hashing:** `init()` in `docs/js/app.js` sperrt `<main>` und `<nav>` (`inert`) und leert `#print-dossier-root` bereits vor dem Rendern; `window.endoApp` wird nicht mehr exponiert. `docs/js/db.js` nutzt PBKDF2-SHA-256 (`100.000` Iterationen, zufaelliger 16-Byte Salt) mit progressivem Fehlversuchs-Backoff. `GET /api/export` und `exportAsJsonFile()` geben keinen `pin_hash` aus.
3. **Import- & Settings-Haertung:** `SettingsUpdatePayload` (`extra="forbid"`), strikte Objekt-Pruefung in `StorageEngine.normalize_state()` und `EndoDB.normalizeClientState()`, 5-MB-Dateilimit und Reset des File-Inputs.
4. **Dual-Mode-Sync & 409-Schutz:** `EndoDB.saveState()` nutzt eine serielle Schreib-Queue, sendet `?if_revision=` an `/api/import` und meldet 409-Konflikte. `EndoDB.init()` ueberschreibt neuere lokale Offline-Daten nicht mehr still mit aelteren Serverdaten.
5. **SSRF-Schutz:** `is_safe_public_url()` in `scripts/appointment_watcher.py` blockiert Loopback-, Link-Local- und private IP-Ziele sowie automatische Redirects bei `--verify-http`.
6. **Tages-Log & Zeitzonen-Fixes:** Lokales Datum (`getLocalIsoDate()`), automatisches Nachladen bei Datumswechsel (`loadDateIntoForm()`), Erhalt von `nutrition_note`/`wellbeing_note`, erweiterte `digestion_score`-Erkennung, Loesch-/Abschliessen-Buttons fuer Flare-Ups und Experimente, sowie A11y (`role="tablist"`, `:focus-visible`, `Escape`-Schliessen, >= 44px Touch-Targets, WCAG-Kontrast).

## Neue Features (MDR-konform & im Beige-Farbsystem)
1. **Wirkungs-Check fuer Akut-Helfer:** 1-Tap Entlastungs-Bewertung (`Gar nicht` / `Etwas` / `Deutlich`) im Akut-Modal und rein beschreibende Auswertung in Tab "Muster" (`summarize_measure_effectiveness` / `summarizeMeasureEffectiveness`) sowie im Arzt-Dossier.
2. **Interaktiver 7-Tage-Streifen, klickbare Heatmap & Zyklustag-Kurve:** Direktes Springen und Nachtragen einzelner Tage im Tab "Heute" und ueber Heatmap-Zellen, plus HTML5-Canvas-Verlaufskurve fuer Schmerz & Energie pro Zyklustag (`renderCycleCompassCanvas`).
3. **Energie- & Pacing-Spiegel + 5-Minuten-Schub-Kueche:** Rein korrelative `t+24h`-Auswertung nach belastungsreichen Tagen mit niedriger Energie (`analyze_pacing_patterns` / `analyzePacingPatterns`) sowie eine persoenliche Merkliste fuer schnelle Gerichte (`/api/recipes`, Tab "Muster" und ausklappbar im Akut-Modal).

## Live-URLs (vor aktuellem lokalen Upgrade)
- **GitHub Pages App-URL (PWA):** https://robboddenberg.github.io/endo-app/
- **Repository:** https://github.com/robboddenberg/endo-app
- **Hinweis:** Alle Aenderungen wurden lokal in `docs/` und im Root (`scripts/build_github_pages.py`) aktualisiert und mit `pytest` (`12 passed`) verifiziert. Fuer die Live-Schaltung auf GitHub Pages steht als naechster Schritt ein Sync ueber `D:\G-Drive\Canvas\sync-github.ps1` an.
