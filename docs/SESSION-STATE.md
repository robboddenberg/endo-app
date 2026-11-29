# Session-State: Gutsy Circle (Endo-App)

Letzte Aktualisierung: 2026-11-29
Aktueller Status: Gutsy Circle Upgrade (PWA + FastAPI + Community-Website & Brand-Konzept) lokal mit `21 passed` verifiziert und fuer den Live-Push auf GitHub Pages (`main`) ueber `D:\G-Drive\Canvas\sync-github.ps1` vorbereitet.

## Umgesetzte Gutsy Circle Module (PWA & FastAPI)

1. **Brand-System, Feige-Logo & Mehrsprachigkeit (EN | DE | IT):**
   - Creme-Basis (`#F5F1E8`) beibehalten und um Feigen-Pflaumenbraun (`#4A1F33`), Feigenblattgruen (`#3B5842`), warmes Honiggold (`#D49535` / `#84550C`), Feigenrose (`#E2B2B7` / `#F7EAEB`) und rein funktionales Dunkelrot (`#8F262E`) erweitert (`docs/css/style.css`, Warm Plum Nachtmodus kontrastgeprueft).
   - Stilisiertes halbiertes Feige-Logo als SVG (`docs/icon.svg`) sowie PNG-Icons (`180`, `192`, `512` px) ueber `scripts/build_github_pages.py`.
   - Mehrsprachige Oberflaeche via `docs/js/i18n.js` (`en` Standard, `de` und `it` per 1-Tap umschaltbar in Topbar & Tab "More / Mehr", persistiert in `settings.language`).

2. **5 vernetzte App-Module (`docs/index.html`, `docs/js/app.js`, `docs/js/components/charts.js`):**
   - **Tab `heute`:** *Today For You* Kacheln im Zyklus-Kompass, Darm-/Blaehbauch-Fokus (0 bis 10 + Tags) zuerst im Daily-Log, dazu Mood, Schlafqualitaet/Stunden, Mahlzeiten/Kaffee-Reaktion und neutrale Beobachtungs-Alternativen inline.
   - **Tab `muster`:** 3 Sub-Views (*Patterns* inkl. 52-Wochen-Heatmap, +0h bis +72h Detektiv, Neutrale Alternativen & Experimente; *Training* Low-Impact & Lagree inkl. automatischem Restorative-Schutz; *Kitchen & Traffic Light* Protein-Kueche + roter Ampel-Abgleich).
   - **Tab `tresor`:** Erweitertes Arzttermin-Dossier (PDF) mit Mood, Schlaf & Verdauung ueber 30/90 Tage sowie Knowledge-Hub-Kennzeichnung bei Arztfragen; Terminlinks aufklappbar im Tresor.
   - **Tab `radar`:** 3 Sub-Views (*Knowledge Hub* in 8 Kategorien mit geprueften Quellen und idempotentem "Ask your doctor" 1-Tap Button; *Study Radar*; *Editor / CMS* mit Einzelkarte & JSON Batch-Import).
   - **Tab `mehr`:** Sprachschalter (`EN/DE/IT`), Zykluslaenge, eigene Felder, 4-stellige PBKDF2-PIN, JSON-Export/Import und Links zur Live-Website & zum Handbuch (`docs/sw.js` auf `gutsy-circle-pwa-v4`).

## Website- & Community-Konzept ("The Circle")

- **Konzeptdokument:** `docs/GUTSY-CIRCLE-WEBSITE-KONZEPT.md` (Web + Print/CMYK Brand Tokens, EN/DE/IT Sitemap, Anti-Fear Community Design mit 5 Raeumen, 4-Silo DSGVO Art. 9 / CH-nDSG / MDR / HCVO Architektur, 3-Phasen-Roadmap).
- **Interaktiver Live-Prototyp & Druck-Ansicht:** `docs/community.html` (Live `EN | DE | IT` Umschalter, Calm Mode, "Save PDF" Praesentationsdruck, 4 Zielgruppen-Pfade, Knowledge-Hub-Quellen aufklappbar, 5 interaktive Circle-Raeume inkl. Anti-Diagnose-Pre-Post-Nudge-Demo, CSS Gutsy Journal Mockup, 4-Silo-DSGVO-Karten, klickbares Brand Board mit Hex/CMYK-Swatches, Sitemap & 3-Phasen-Roadmap).

## Live-URLs (GitHub Pages)

- **Interaktive Website & Community-Konzept:** https://robboddenberg.github.io/endo-app/community.html
- **Gutsy Circle Live-App (PWA):** https://robboddenberg.github.io/endo-app/
- **Nutzerhandbuch:** https://robboddenberg.github.io/endo-app/handbuch.html
- **Repository:** https://github.com/robboddenberg/endo-app
