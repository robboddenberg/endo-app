"""Deterministischer Demo-Daten-Generator (90 Tage) fuer die Endo-App."""
from __future__ import annotations

import argparse
import json
import random
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional


DEFAULT_STUDY_RADAR_CONFIG: Dict[str, Any] = {
    "max_results_per_cluster": 8,
    "clusters": {
        "endometriosis": {
            "label": "Endometriose & Zyklusbezug",
            "queries": [
                "endometriosis",
                "deep infiltrating endometriosis",
                "pelvic pain luteal phase",
            ],
        },
        "inflammation": {
            "label": "Entzuendung, Immun- & Darmfaktoren",
            "queries": [
                "chronic inflammation endometriosis",
                "neuroinflammation pelvic pain",
                "visceral hypersensitivity",
                "mast cell gut microbiome",
            ],
        },
        "peritoneal_abdominal": {
            "label": "Bauchfell & abdominale Entzuendungen",
            "queries": [
                "peritonitis endometriosis",
                "peritoneal inflammation abdominal pain",
                "pelvic congestion syndrome",
            ],
        },
        "diagnostic_gap": {
            "label": "Diagnostik-Luecke & unklare Befunde",
            "queries": [
                "unexplained chronic pelvic pain",
                "negative imaging endometriosis",
                "diagnostic delay endometriosis",
                "postoperative pelvic pain",
            ],
        },
    },
}


CURATED_STUDIES: List[Dict[str, Any]] = [
    {
        "id": "pub_3459102",
        "pmid": "3459102",
        "pub_date": "2023-08-15",
        "title": "Anti-inflammatory dietary interventions in endometriosis management",
        "summary_de": "Beobachtungsstudie zu Omega-3-Fettsaeuren und Polyphenolen im Zusammenhang mit dokumentierten Schmerz- und Entzuendungswerten bei Endometriose.",
        "url": "https://pubmed.ncbi.nlm.nih.gov/3459102/",
        "is_bookmarked": True,
        "matched_keywords": ["endometriosis", "chronic inflammation endometriosis"],
        "topic_cluster": "inflammation",
    },
    {
        "id": "pub_36874219",
        "pmid": "36874219",
        "pub_date": "2024-02-10",
        "title": "Peritoneal immune environment and visceral pain mechanisms in chronic pelvic pain",
        "summary_de": "Uebersichtsarbeit ueber peritoneale Entzuendungsprozesse, Bauchfellreizungen und viszerale Schmerzweiterleitung im kleinen Becken.",
        "url": "https://pubmed.ncbi.nlm.nih.gov/36874219/",
        "is_bookmarked": True,
        "matched_keywords": ["peritoneal inflammation abdominal pain", "visceral hypersensitivity"],
        "topic_cluster": "peritoneal_abdominal",
    },
    {
        "id": "pub_35124890",
        "pmid": "35124890",
        "pub_date": "2023-11-03",
        "title": "Diagnostic delay and negative routine imaging in superficial and deep pelvic pain",
        "summary_de": "Analyse zur Diagnostik-Luecke bei chronischem Beckenschmerz trotz unauffaelliger Standardbildgebung und zur Rolle strukturierter Symptomtagebuecher.",
        "url": "https://pubmed.ncbi.nlm.nih.gov/35124890/",
        "is_bookmarked": False,
        "matched_keywords": ["diagnostic delay endometriosis", "negative imaging endometriosis"],
        "topic_cluster": "diagnostic_gap",
    },
    {
        "id": "pub_37219045",
        "pmid": "37219045",
        "pub_date": "2024-05-19",
        "title": "Gut microbiome patterns, mast cell activity, and abdominal bloating",
        "summary_de": "Explorative Untersuchung zu Zusammenhaengen zwischen Darmmikrobiom, Mastzell-Aktivierung und zyklusabhaengigem Blaehbauch.",
        "url": "https://pubmed.ncbi.nlm.nih.gov/37219045/",
        "is_bookmarked": False,
        "matched_keywords": ["mast cell gut microbiome", "chronic inflammation endometriosis"],
        "topic_cluster": "inflammation",
    },
    {
        "id": "pub_33981452",
        "pmid": "33981452",
        "pub_date": "2023-06-28",
        "title": "Cycle-adapted movement and autonomic stress regulation in pelvic pain",
        "summary_de": "Vergleichsbeobachtung zu moderater Bewegung, Entspannungsroutinen und zyklusabhaengigem Belastungsempfinden.",
        "url": "https://pubmed.ncbi.nlm.nih.gov/33981452/",
        "is_bookmarked": True,
        "matched_keywords": ["endometriosis", "pelvic pain luteal phase"],
        "topic_cluster": "endometriosis",
    },
]


def _clamp_score(value: float, low: int = 0, high: int = 10) -> int:
    return max(low, min(high, int(round(value))))


def _cycle_phase_for_day(cycle_day: int) -> str:
    if cycle_day <= 5:
        return "menstruation"
    if cycle_day <= 12:
        return "follicular"
    if cycle_day <= 15:
        return "ovulation"
    return "luteal"


def _compute_window_averages(logs: List[Dict[str, Any]]) -> Dict[str, float]:
    if not logs:
        return {"avg_pain": 0.0, "avg_inflammation": 0.0, "avg_energy": 0.0}
    count = len(logs)
    return {
        "avg_pain": round(sum(float(item["pain_score"]) for item in logs) / count, 2),
        "avg_inflammation": round(sum(float(item["inflammation_score"]) for item in logs) / count, 2),
        "avg_energy": round(sum(float(item["energy_score"]) for item in logs) / count, 2),
    }


def generate_initial_data(reference_date: Optional[date] = None) -> Dict[str, Any]:
    """Erzeugt deterministisch 90 Tage lueckenlose Demo-Daten fuer die Endo-App."""
    ref_date = reference_date or date.today()
    start_date = ref_date - timedelta(days=89)
    rng = random.Random(42)
    rng_extra = random.Random(43)

    nutrition_pool = ["antientzündlich", "warmes Frühstück", "hafer", "beeren", "gemüsesuppe", "fencheltee"]
    activity_pool = [
        ("Spaziergang", "mild"),
        ("Yoga", "mild"),
        ("Dehnen", "mild"),
        ("Pilates", "moderat"),
        ("Ruhetag", "none"),
    ]
    wellbeing_notes = {
        "menstruation": "Ruhiger Tag mit Wärmflasche und viel Ruhe.",
        "follicular": "Leichteres Körpergefühl und spürbar mehr Fokus.",
        "ovulation": "Mittleres Energielevel, leichtes Ziehen im Unterbauch.",
        "luteal": "Höheres Wärmebedürfnis, bewusstes Pacing eingeplant.",
    }

    daily_logs: List[Dict[str, Any]] = []
    gluten_trigger_days = {idx for idx in range(85) if idx % 8 == 2}
    stress_trigger_days = {idx for idx in range(85) if idx % 9 == 4}

    for idx in range(90):
        current_date = start_date + timedelta(days=idx)
        cycle_day = (idx % 28) + 1
        cycle_phase = _cycle_phase_for_day(cycle_day)

        if cycle_phase == "menstruation":
            base_pain = 5.5 + rng.uniform(-0.6, 0.9)
            base_infl = 5.0 + rng.uniform(-0.5, 0.8)
            base_energy = 4.0 + rng.uniform(-0.6, 0.8)
        elif cycle_phase == "follicular":
            base_pain = 2.0 + rng.uniform(-0.5, 0.7)
            base_infl = 2.2 + rng.uniform(-0.4, 0.7)
            base_energy = 7.4 + rng.uniform(-0.6, 0.7)
        elif cycle_phase == "ovulation":
            base_pain = 3.2 + rng.uniform(-0.4, 0.7)
            base_infl = 3.3 + rng.uniform(-0.4, 0.7)
            base_energy = 7.0 + rng.uniform(-0.5, 0.6)
        else:
            # Lutealphase steigt gegen Zyklusende leicht an
            luteal_progress = (cycle_day - 16) / 12.0
            base_pain = 3.1 + luteal_progress * 1.6 + rng.uniform(-0.4, 0.6)
            base_infl = 3.3 + luteal_progress * 1.5 + rng.uniform(-0.4, 0.6)
            base_energy = 5.6 - luteal_progress * 1.1 + rng.uniform(-0.5, 0.5)

        nutrition_tags = [nutrition_pool[idx % len(nutrition_pool)], nutrition_pool[(idx + 2) % len(nutrition_pool)]]
        digestion_tags = ["regelmäßig"]
        digestion_score = "normal"

        if idx in gluten_trigger_days:
            nutrition_tags.append("glutenhaltig")
            nutrition_note = "Unterwegs Weizenbrötchen gegessen."
        else:
            nutrition_note = "Bekömmliche, warme Mahlzeiten über den Tag verteilt."

        if idx in stress_trigger_days:
            nutrition_tags.append("stress")
            digestion_tags.append("stress")

        # Selbst-Experiment 1: 3 Wochen Omega-3 (Tag 45 bis 65)
        in_omega3_window = 45 <= idx <= 65
        if in_omega3_window:
            if "omega3" not in nutrition_tags:
                nutrition_tags.append("omega3")
            if "antientzündlich" not in nutrition_tags:
                nutrition_tags.append("antientzündlich")
            base_pain -= 1.4
            base_infl -= 1.5
            base_energy += 1.3

        # Aktives Experiment: Abendliche Waerme- und Magnesium-Routine (ab Tag 76)
        in_active_window = idx >= 76
        magnesium_taken = in_active_window or (idx % 3 == 0)
        if in_active_window:
            base_pain -= 0.7
            base_infl -= 0.6
            base_energy += 0.6

        # Verzoegerte Effekte aus +24h (Gluten) und +48h (Stress)
        bloating_level = _clamp_score(base_infl * 0.8 + rng.uniform(-0.5, 0.8), 0, 10)
        if (idx - 1) in gluten_trigger_days:
            base_pain += 3.2
            bloating_level = rng.randint(7, 9)
            digestion_score = "unruhig"
            digestion_tags = ["blähbauch", "träge"]

        if (idx - 2) in stress_trigger_days:
            base_infl += 3.3
            digestion_tags.append("verspannt")

        activity_type, activity_intensity = activity_pool[(idx + cycle_day) % len(activity_pool)]
        if cycle_phase == "menstruation" and activity_intensity == "moderat":
            activity_type, activity_intensity = ("Ruhetag", "none")

        pain_score = _clamp_score(base_pain, 0, 10)
        inflammation_score = _clamp_score(base_infl, 0, 10)
        energy_score = _clamp_score(base_energy, 1, 10)

        # Separater RNG (Seed 43) fuer Stimmung, Schlaf, Verdauungs-Intensitaet & Kaffee-Muster
        mood_base = energy_score * 0.75 + (10 - pain_score) * 0.25 + rng_extra.uniform(-0.8, 0.8)
        mood_score = _clamp_score(mood_base, 1, 10)
        sleep_base = 7.2 - pain_score * 0.22 + rng_extra.uniform(-0.9, 0.9)
        sleep_score = _clamp_score(sleep_base, 1, 10)
        sleep_hours = round(max(4.5, min(9.5, 5.2 + sleep_score * 0.35 + rng_extra.uniform(-0.3, 0.3))), 1)

        mood_tags: List[str] = []
        if mood_score >= 7:
            mood_tags.append("ausgeglichen")
        elif mood_score >= 5:
            mood_tags.append("ruhig")
        else:
            mood_tags.append("angespannt")
        if cycle_phase == "menstruation" and mood_score <= 5:
            mood_tags.append("ruhesuchend")

        food_items = ["warmes frühstück"]
        food_reaction = ""
        if idx % 12 == 5:
            food_items.append("kaffee")
            nutrition_tags.append("kaffee")
            digestion_score = "unruhig"
            if "blähbauch" not in digestion_tags:
                digestion_tags.append("blähbauch")
            food_reaction = "Nach Kaffee am Morgen leichtes Völlegefühl und Blähungen bemerkt."

        digestion_intensity = bloating_level
        if digestion_score == "unruhig" and digestion_intensity < 6:
            digestion_intensity = 6

        daily_logs.append(
            {
                "id": f"log_{current_date.isoformat()}",
                "date": current_date.isoformat(),
                "cycle_day": cycle_day,
                "cycle_phase": cycle_phase,
                "pain_score": pain_score,
                "inflammation_score": inflammation_score,
                "energy_score": energy_score,
                "mood_score": mood_score,
                "mood_tags": mood_tags,
                "sleep_score": sleep_score,
                "sleep_hours": sleep_hours,
                "digestion_intensity": digestion_intensity,
                "food_items": food_items,
                "food_reaction": food_reaction,
                "nutrition_tags": list(dict.fromkeys(nutrition_tags)),
                "nutrition_note": nutrition_note,
                "activity_type": activity_type,
                "activity_intensity": activity_intensity,
                "digestion_score": digestion_score,
                "digestion_tags": list(dict.fromkeys(digestion_tags)),
                "wellbeing_note": wellbeing_notes[cycle_phase],
                "general_note": f"Zyklustag {cycle_day}: Schmerz {pain_score}/10, Entzündung {inflammation_score}/10.",
                "custom_values": {
                    "cf_bloating_level": bloating_level,
                    "cf_magnesium": magnesium_taken,
                },
            }
        )

    # 3 protokollierte Flare-Up-Episoden innerhalb der 90 Tage
    flare_indices = [15, 41, 78]
    flare_ups: List[Dict[str, Any]] = []
    flare_details = [
        (
            "07:45:00Z",
            "13:15:00Z",
            8,
            9,
            ["Unterleib zentriert", "Rücken lendenübergreifend"],
            ["Wärmflasche", "Kamillentee", "Flachlegen"],
            {"Wärmflasche": "strong", "Kamillentee": "some", "Flachlegen": "strong"},
            "Starker Schub am Morgen während der späten Lutealphase.",
        ),
        (
            "14:20:00Z",
            "19:00:00Z",
            7,
            8,
            ["Unterleib rechts", "Beckenboden"],
            ["Wärmepflaster", "Atemübung", "Kurzer Spaziergang danach"],
            {"Wärmepflaster": "strong", "Atemübung": "some", "Kurzer Spaziergang danach": "none"},
            "Deutliches Ziehen am Nachmittag, mit Wärme gut begleitet.",
        ),
        (
            "09:10:00Z",
            "15:30:00Z",
            7,
            9,
            ["Unterleib komplett", "Unterer Rücken", "Oberschenkel"],
            ["Wärmflasche", "Fencheltee", "Beine hochlagern"],
            {"Wärmflasche": "strong", "Fencheltee": "some", "Beine hochlagern": "strong"},
            "Stärkeres Druckgefühl am ersten Zyklustag.",
        ),
    ]
    for flare_num, (day_idx, details) in enumerate(zip(flare_indices, flare_details), start=1):
        d_iso = (start_date + timedelta(days=day_idx)).isoformat()
        start_t, end_t, init_p, peak_p, locs, measures, ratings, note = details
        flare_ups.append(
            {
                "id": f"flare_{d_iso}_{flare_num:02d}",
                "start_timestamp": f"{d_iso}T{start_t}",
                "end_timestamp": f"{d_iso}T{end_t}",
                "initial_pain_score": init_p,
                "peak_pain_score": peak_p,
                "body_locations": locs,
                "applied_measures": measures,
                "measure_ratings": ratings,
                "notes": note,
            }
        )

    # Selbst-Experimente passend zu den Datenfenstern
    omega_baseline_logs = daily_logs[24:45]
    omega_exp_logs = daily_logs[45:66]
    active_baseline_logs = daily_logs[62:76]
    active_exp_logs = daily_logs[76:90]

    self_experiments: List[Dict[str, Any]] = [
        {
            "id": "exp_omega3_01",
            "title": "3 Wochen Omega-3 (Algenöl)",
            "target_hypothesis": "Beobachtung der Schmerz- und Entzündungswerte während 21 Tagen Omega-3-Betonung",
            "start_date": daily_logs[45]["date"],
            "end_date": daily_logs[65]["date"],
            "status": "completed",
            "baseline_metrics": _compute_window_averages(omega_baseline_logs),
            "experiment_metrics": _compute_window_averages(omega_exp_logs),
        },
        {
            "id": "exp_waerme_02",
            "title": "Abendliche Wärme- und Magnesium-Routine",
            "target_hypothesis": "Beobachtung von Abendspannung und Energieverlauf über 14 Tage",
            "start_date": daily_logs[76]["date"],
            "end_date": None,
            "status": "active",
            "baseline_metrics": _compute_window_averages(active_baseline_logs),
            "experiment_metrics": _compute_window_averages(active_exp_logs),
        },
    ]

    ampel_items: List[Dict[str, Any]] = [
        {
            "id": "amp_1",
            "category": "nutrition",
            "name": "Glutenhaltiges Brot",
            "status": "red",
            "notes": "In eigenen Notizen häufig 24h danach mit Blähbauch und erhöhtem Schmerzscore dokumentiert.",
        },
        {
            "id": "amp_2",
            "category": "nutrition",
            "name": "Gekochtes Gemüse & Kurkuma-Suppe",
            "status": "green",
            "notes": "Im Alltag durchgehend gut verträglich dokumentiert.",
        },
        {
            "id": "amp_3",
            "category": "activity",
            "name": "Intensives HIIT-Training",
            "status": "yellow",
            "notes": "In der Follikelphase gut verträglich, in der späten Lutealphase oft anstrengender.",
        },
        {
            "id": "amp_4",
            "category": "activity",
            "name": "Sanftes Yin-Yoga & Spaziergang",
            "status": "green",
            "notes": "Über alle Zyklusphasen hinweg angenehm und ausgleichend.",
        },
        {
            "id": "amp_5",
            "category": "nutrition",
            "name": "Stark verarbeitete Fertigsnacks",
            "status": "red",
            "notes": "Häufig mit unruhiger Verdauung am Folgetag vermerkt.",
        },
    ]

    lab_entries: List[Dict[str, Any]] = [
        {
            "id": "lab_1",
            "date": (start_date + timedelta(days=12)).isoformat(),
            "parameter": "CRP",
            "value": 6.8,
            "unit": "mg/l",
            "reference_range": "< 5.0",
            "notes": "Leicht über Referenzbereich während einer akuten Phase.",
        },
        {
            "id": "lab_2",
            "date": (start_date + timedelta(days=72)).isoformat(),
            "parameter": "CRP",
            "value": 2.4,
            "unit": "mg/l",
            "reference_range": "< 5.0",
            "notes": "Im Referenzbereich.",
        },
        {
            "id": "lab_3",
            "date": (start_date + timedelta(days=12)).isoformat(),
            "parameter": "Ferritin",
            "value": 18.0,
            "unit": "µg/l",
            "reference_range": "30 - 200",
            "notes": "Erniedrigt dokumentiert, beim nächsten Termin ansprechen.",
        },
        {
            "id": "lab_4",
            "date": (start_date + timedelta(days=72)).isoformat(),
            "parameter": "Ferritin",
            "value": 29.0,
            "unit": "µg/l",
            "reference_range": "30 - 200",
            "notes": "Anstieg gegenüber Vorwert sichtbar.",
        },
        {
            "id": "lab_5",
            "date": (start_date + timedelta(days=12)).isoformat(),
            "parameter": "Vitamin D",
            "value": 22.0,
            "unit": "ng/ml",
            "reference_range": "30 - 60",
            "notes": "Niedriger Ausgangswert im Spätherbst.",
        },
        {
            "id": "lab_6",
            "date": (start_date + timedelta(days=72)).isoformat(),
            "parameter": "Vitamin D",
            "value": 36.0,
            "unit": "ng/ml",
            "reference_range": "30 - 60",
            "notes": "Innerhalb des Referenzbereichs.",
        },
    ]

    medical_notes: List[Dict[str, Any]] = [
        {
            "id": "doc_1",
            "date": (start_date + timedelta(days=20)).isoformat(),
            "doctor_type": "Gynäkologie",
            "summary": "Ultraschallkontrolle unauffällig. Hinweis erhalten, zyklische Beschwerdespitzen strukturiert zu dokumentieren und Beckenbodentherapie zu prüfen.",
            "file_ref": None,
        },
        {
            "id": "doc_2",
            "date": (start_date + timedelta(days=68)).isoformat(),
            "doctor_type": "Endometriose-Sprechstunde",
            "summary": "Ausführliches Anamnesegespräch anhand des eigenen Symptomverlaufs. Verlaufskontrolle in 3 Monaten vereinbart.",
            "file_ref": None,
        },
    ]

    doctor_questions: List[Dict[str, Any]] = [
        {
            "id": "q_1",
            "created_date": (start_date + timedelta(days=75)).isoformat(),
            "question": "Ist ein Rezept für spezialisierte Beckenboden-Physiotherapie sinnvoll?",
            "is_resolved": False,
        },
        {
            "id": "q_2",
            "created_date": (start_date + timedelta(days=80)).isoformat(),
            "question": "Wann sollte der Ferritin-Wert zur Verlaufskontrolle erneut bestimmt werden?",
            "is_resolved": False,
        },
        {
            "id": "q_3",
            "created_date": (start_date + timedelta(days=84)).isoformat(),
            "question": "Welche diagnostischen Schritte sind bei wiederkehrenden Schüben trotz unauffälligem Ultraschall üblich?",
            "is_resolved": False,
        },
    ]

    appointment_profiles: List[Dict[str, Any]] = [
        {
            "id": "app_prof_1",
            "service_name": "Osteopathie / Lymphdrainage",
            "zip_code": "10115",
            "radius_km": 15,
            "booking_url": "https://beispiel-praxis.de/termin",
            "active": True,
        },
        {
            "id": "app_prof_2",
            "service_name": "Spezialsprechstunde Endometriose & Beckenboden",
            "zip_code": "10115",
            "radius_km": 25,
            "booking_url": "https://beispiel-zentrum.de/sprechstunde",
            "active": True,
        },
    ]

    flare_recipes: List[Dict[str, Any]] = [
        {
            "id": "rec_1",
            "title": "Warmes Hafer-Kurkuma-Porridge",
            "prep_minutes": 5,
            "protein_g": 18,
            "cycle_phase_hint": "Menstruation & Schubtage",
            "cycle_phases": ["menstruation", "luteal"],
            "ingredients": ["glutenfreie Haferflocken", "Haferdrink", "Hanfsamen", "Kurkuma", "Zimt"],
            "trigger_tags": ["hafer", "kurkuma"],
            "gut_friendly": True,
            "notes": "Zarte Haferflocken mit warmem Haferdrink, 2 EL Hanfsamen, Prise Kurkuma und Zimt.",
            "i18n": {
                "en": {
                    "title": "Warm Oat Turmeric Porridge",
                    "cycle_phase_hint": "Menstruation & flare days",
                    "notes": "Rolled gluten-free oats simmered with oat drink, 2 tbsp hemp seeds, turmeric and cinnamon.",
                },
                "it": {
                    "title": "Porridge caldo d'avena e curcuma",
                    "cycle_phase_hint": "Mestruazioni e giorni sensibili",
                    "notes": "Fiocchi d'avena senza glutine con bevanda d'avena, semi di canapa, curcuma e cannella.",
                },
            },
        },
        {
            "id": "rec_2",
            "title": "Milde Fenchel-Gemüsesuppe mit roten Linsen",
            "prep_minutes": 10,
            "protein_g": 19,
            "cycle_phase_hint": "Lutealphase",
            "cycle_phases": ["luteal", "menstruation"],
            "ingredients": ["Fenchel", "Karotten", "rote Linsen", "Olivenöl"],
            "trigger_tags": ["fenchel", "linsen"],
            "gut_friendly": True,
            "notes": "Pürierte Fenchel-Karotten-Suppe mit feinen roten Linsen und Olivenöl, leicht verdaulich.",
            "i18n": {
                "en": {
                    "title": "Mild Fennel & Red Lentil Soup",
                    "cycle_phase_hint": "Luteal phase",
                    "notes": "Blended fennel and carrot soup with soft red lentils and olive oil, gentle on digestion.",
                },
                "it": {
                    "title": "Vellutata delicata di finocchi e lenticchie rosse",
                    "cycle_phase_hint": "Fase luteale",
                    "notes": "Crema di finocchi e carote con lenticchie rosse e olio d'oliva, leggera per l'intestino.",
                },
            },
        },
        {
            "id": "rec_3",
            "title": "Basmatireis mit gedünsteter Zucchini & Tofu",
            "prep_minutes": 10,
            "protein_g": 24,
            "cycle_phase_hint": "Alle Phasen",
            "cycle_phases": ["all"],
            "ingredients": ["Basmatireis", "Zucchini", "Naturtofu", "Sesamöl"],
            "trigger_tags": ["reis", "tofu"],
            "gut_friendly": True,
            "notes": "Wenig gewürzt, warm serviert für entscheidungsfreie Tage mit solider Proteinbasis.",
            "i18n": {
                "en": {
                    "title": "Basmati Rice with Steamed Zucchini & Tofu",
                    "cycle_phase_hint": "All phases",
                    "notes": "Lightly seasoned, served warm for low-decision days with a gentle protein base.",
                },
                "it": {
                    "title": "Riso basmati con zucchine al vapore e tofu",
                    "cycle_phase_hint": "Tutte le fasi",
                    "notes": "Poco condito, servito caldo per giorni semplici con un buon apporto proteico.",
                },
            },
        },
        {
            "id": "rec_4",
            "title": "Quinoa-Bowl mit Ofenlachs oder Tempeh",
            "prep_minutes": 15,
            "protein_g": 32,
            "cycle_phase_hint": "Follikelphase & Ovulation",
            "cycle_phases": ["follicular", "ovulation"],
            "ingredients": ["Quinoa", "Lachs oder Tempeh", "gedünsteter Brokkoli", "Tahini"],
            "trigger_tags": ["quinoa", "omega3"],
            "gut_friendly": True,
            "notes": "Proteinreiche Erholungs-Bowl fuer Kraftaufbau nach Low-Impact-Training.",
            "i18n": {
                "en": {
                    "title": "Quinoa Bowl with Baked Salmon or Tempeh",
                    "cycle_phase_hint": "Follicular & Ovulation",
                    "notes": "High-protein recovery bowl supporting muscle maintenance after low-impact sessions.",
                },
                "it": {
                    "title": "Bowl di quinoa con salmone al forno o tempeh",
                    "cycle_phase_hint": "Fase follicolare e ovulazione",
                    "notes": "Bowl ricca di proteine per il recupero muscolare dopo allenamento low-impact.",
                },
            },
        },
        {
            "id": "rec_5",
            "title": "Buchweizen-Beeren-Protein-Bowl",
            "prep_minutes": 7,
            "protein_g": 26,
            "cycle_phase_hint": "Follikelphase",
            "cycle_phases": ["follicular", "ovulation"],
            "ingredients": ["Buchweizenflocken", "Kürbiskernprotein", "Heidelbeeren", "Mandelmus"],
            "trigger_tags": ["buchweizen", "beeren"],
            "gut_friendly": True,
            "notes": "Sattmachendes Frühstück mit pflanzlichem Protein, ohne Weizen.",
            "i18n": {
                "en": {
                    "title": "Buckwheat Berry Protein Bowl",
                    "cycle_phase_hint": "Follicular phase",
                    "notes": "Satiating morning bowl with pumpkin seed protein, blueberries and almond butter.",
                },
                "it": {
                    "title": "Bowl proteica di grano saraceno e mirtilli",
                    "cycle_phase_hint": "Fase follicolare",
                    "notes": "Colazione saziante con proteine di semi di zucca, mirtilli e crema di mandorle.",
                },
            },
        },
        {
            "id": "rec_6",
            "title": "Vollkorn-Weizenpasta mit Erbsen & Ricotta",
            "prep_minutes": 12,
            "protein_g": 27,
            "cycle_phase_hint": "Follikelphase",
            "cycle_phases": ["follicular"],
            "ingredients": ["Vollkorn-Weizenpasta", "Erbsen", "Ricotta", "Zitrone"],
            "trigger_tags": ["gluten", "weizen"],
            "gut_friendly": False,
            "notes": "Schnelles Protein-Gericht; prueft automatisch deine persoenliche Ampel auf Gluten/Weizen.",
            "i18n": {
                "en": {
                    "title": "Whole Wheat Pasta with Peas & Ricotta",
                    "cycle_phase_hint": "Follicular phase",
                    "notes": "Quick high-protein dish; automatically checked against your red traffic light list.",
                },
                "it": {
                    "title": "Pasta integrale di grano con piselli e ricotta",
                    "cycle_phase_hint": "Fase follicolare",
                    "notes": "Piatto proteico veloce; confrontato automaticamente con la tua lista rossa.",
                },
            },
        },
    ]

    knowledge_cards: List[Dict[str, Any]] = [
        {
            "id": "kc_ferritin_inflammation",
            "category": "labs",
            "title": "Ferritin bei Entzündungen gemeinsam mit CRP betrachten",
            "summary": "Ferritin zeigt die Eisenspeicher an, verhält sich aber gleichzeitig als Akute-Phase-Protein. Bei Entzündungen im Körper können Ferritin-Werte höher erscheinen, als es die tatsächlichen Eisenspeicher sind. Ein scheinbar normaler Wert kann dann einen niedrigen Eisenstatus überdecken.",
            "doctor_question_prompt": "Kann man meinen Ferritinwert zusammen mit einem Entzündungswert (z. B. CRP) ansehen?",
            "source_label": "WHO Guideline: Use of ferritin concentrations to assess iron status (2020, ISBN 978-92-4-000012-4)",
            "source_url": "https://www.who.int/publications/i/item/9789240000124",
            "version": "1.0",
            "last_reviewed_at": "2026-11-29",
            "context_triggers": {
                "cycle_phases": ["menstruation"],
                "tags": ["müde", "erschöpfung"],
                "lab_conditions": [
                    {"parameter": "Ferritin", "op": "lt", "value": 70},
                    {"parameter": "CRP", "op": "gt", "value": 3},
                ],
                "metric_conditions": [{"metric": "energy_score", "op": "lte", "value": 5}],
            },
            "is_archived": False,
            "i18n": {
                "en": {
                    "title": "Reading ferritin alongside inflammation markers like CRP",
                    "summary": "Ferritin reflects iron stores, yet it also rises as an acute-phase protein during inflammation. Because of this overlap, a ferritin value within the standard range can sometimes mask low iron stores when inflammation is active.",
                    "doctor_question_prompt": "Can we interpret my ferritin level together with an inflammation marker such as CRP?",
                },
                "it": {
                    "title": "Leggere la ferritina insieme a un valore infiammatorio (CRP)",
                    "summary": "La ferritina indica le riserve di ferro, ma aumenta anche come proteina di fase acuta durante un'infiammazione. Un valore nella norma puo quindi talvolta mascherare una carenza di ferro.",
                    "doctor_question_prompt": "Possiamo valutare il mio valore di ferritina insieme a un marcatore di infiammazione come la PCR?",
                },
            },
        },
        {
            "id": "kc_gut_fodmap_endo_belly",
            "category": "gut",
            "title": "Warum Bauchbeschwerden und Blähungen zyklisch schwanken können",
            "summary": "Darm und kleines Becken teilen sich übergeordnete Nervenbahnen. Bei anhaltender Reizung kann sich eine erhöhte viszerale Sensibilität zeigen, sodass normale Gasbildung stärker wahrgenommen wird. Studien beschreiben positive Alltagserfahrungen bei vorübergehender FODMAP-Beobachtung.",
            "doctor_question_prompt": "Könnte ein zeitlich begrenztes Ernährungsprotokoll (z. B. angepasste FODMAP-Beobachtung) für meine Verdauung sinnvoll sein?",
            "source_label": "Moore JS et al., Aust N Z J Obstet Gynaecol 2017 (PubMed PMID: 28303579)",
            "source_url": "https://pubmed.ncbi.nlm.nih.gov/28303579/",
            "version": "1.0",
            "last_reviewed_at": "2026-11-29",
            "context_triggers": {
                "cycle_phases": ["luteal", "menstruation"],
                "tags": ["blähbauch", "unruhig", "glutenhaltig", "kaffee"],
                "lab_conditions": [],
                "metric_conditions": [{"metric": "digestion_intensity", "op": "gte", "value": 5}],
            },
            "is_archived": False,
            "i18n": {
                "en": {
                    "title": "Why bloating and gut sensitivity can shift across your cycle",
                    "summary": "The gut and pelvic organs share overlapping nerve pathways. When local sensitivity is heightened, everyday gas or motility changes may feel much stronger. Clinical research reports improved bowel comfort for many participants trialing a structured low-FODMAP approach.",
                    "doctor_question_prompt": "Would a structured, time-limited low-FODMAP observation or gut-focused nutrition consult make sense for my symptoms?",
                },
                "it": {
                    "title": "Perche gonfiore e sensibilita intestinale possono variare nel ciclo",
                    "summary": "Intestino e pelvi condividono vie nervose comuni. Studi clinici riportano un miglioramento del comfort digestivo con un'osservazione strutturata low-FODMAP.",
                    "doctor_question_prompt": "Potrebbe essere utile un diario alimentare mirato o un breve percorso low-FODMAP seguito da uno specialista?",
                },
            },
        },
        {
            "id": "kc_coffee_gut_motility",
            "category": "nutrition",
            "title": "Kaffee und Darmbewegung: Warum die Reaktion sehr individuell ist",
            "summary": "Kaffee (auch entkoffeiniert) regt bei vielen Menschen die Darmmotorik innerhalb kurzer Zeit an. Gleichzeitig beeinflussen Zusätze wie Kuhmilch oder Timing (nüchtern vs. nach dem Essen) stark, ob Blähungen entstehen. Ein kurzes 7-Tage-Protokoll macht persönliche Muster sichtbar.",
            "doctor_question_prompt": "Gibt es aus Ihrer Sicht Punkte zu Koffein oder Begleitstoffen, die bei meinen Bauchsymptomen relevant sind?",
            "source_label": "Systematic GI Motility & IBS Dietary Literature (PubMed PMID: 28303579 / GI Reviews)",
            "source_url": "https://pubmed.ncbi.nlm.nih.gov/28303579/",
            "version": "1.0",
            "last_reviewed_at": "2026-11-29",
            "context_triggers": {
                "cycle_phases": ["luteal"],
                "tags": ["kaffee", "coffee", "blähbauch"],
                "lab_conditions": [],
                "metric_conditions": [],
            },
            "is_archived": False,
            "i18n": {
                "en": {
                    "title": "Coffee and gut motility: why individual tolerance varies",
                    "summary": "Both caffeinated and decaf coffee can stimulate colon motility within minutes. Added dairy, sweeteners, or drinking coffee on an empty stomach often matter just as much as the bean itself. A 7-day log helps clarify your personal pattern.",
                    "doctor_question_prompt": "Is it worth noting caffeine timing or dairy additives in relation to my digestive flares?",
                },
                "it": {
                    "title": "Caffe e motilita intestinale: perche la tolleranza e personale",
                    "summary": "Sia il caffe normale sia il decaffeinato stimolano la motilita intestinale. Anche latte o assunzione a digiuno influiscono molto sul gonfiore.",
                    "doctor_question_prompt": "Vale la pena monitorare l'orario del caffe o eventuali aggiunte in relazione ai miei sintomi intestinali?",
                },
            },
        },
        {
            "id": "kc_cycle_phases_overview",
            "category": "cycle",
            "title": "Mit dem eigenen Zyklus statt gegen ihn planen",
            "summary": "Hormonelle Schwankungen zwischen Follikel-, Ovulations-, Luteal- und Menstruationsphase können Belastbarkeit, Regeneration und Bauchgefühl verändern. Eigene Aufzeichnungen über zwei bis drei Zyklen liefern verlässlichere Anhaltspunkte als pauschale Kalender-Regeln.",
            "doctor_question_prompt": "Welche zyklusabhängigen Muster aus meinem Tagebuch finden Sie für die weitere Begleitung am aussagekräftigsten?",
            "source_label": "ESHRE Guideline: Endometriosis (Becker CM et al., Hum Reprod Open 2022)",
            "source_url": "https://doi.org/10.1093/hropen/hoac009",
            "version": "1.0",
            "last_reviewed_at": "2026-11-29",
            "context_triggers": {
                "cycle_phases": ["follicular", "ovulation", "luteal", "menstruation"],
                "tags": [],
                "lab_conditions": [],
                "metric_conditions": [],
            },
            "is_archived": False,
            "i18n": {
                "en": {
                    "title": "Working with your cycle rather than against it",
                    "summary": "Shifts across follicular, ovulatory, luteal and menstrual days can influence energy, recovery and digestive comfort. Tracking two to three full cycles reveals personal patterns far more accurately than generic calendar assumptions.",
                    "doctor_question_prompt": "Which cyclical patterns in my log stand out most for our next steps?",
                },
                "it": {
                    "title": "Pianificare con il proprio ciclo invece che contro di esso",
                    "summary": "Le variazioni ormonali tra le fasi del ciclo possono influenzare energia e comfort addominale. Osservare due o tre cicli aiuta a riconoscere i propri schemi.",
                    "doctor_question_prompt": "Quali andamenti ciclici del mio diario ritiene piu utili da considerare?",
                },
            },
        },
        {
            "id": "kc_low_impact_pelvic_floor",
            "category": "movement",
            "title": "Sanftes Low-Impact-Training & Beckenboden-Entspannung",
            "summary": "Aktuelle systematische Reviews zeigen, dass angepasste Low-Impact-Bewegung und gezielte Beckenboden-Physiotherapie alltägliche Grundschmerzen und Muskelanspannung positiv begleiten können. Besonders an sensiblen Tagen stehen Kontrolle und Entspannung vor maximaler Intensität.",
            "doctor_question_prompt": "Wäre eine spezialisierte Beckenboden-Physiotherapie zur Entlastung der Beckenmuskulatur für mich passend?",
            "source_label": "Pelvic Floor & Low-Impact Exercise Trials (PubMed PMID: 41006088, 40705433)",
            "source_url": "https://pubmed.ncbi.nlm.nih.gov/41006088/",
            "version": "1.0",
            "last_reviewed_at": "2026-11-29",
            "context_triggers": {
                "cycle_phases": ["follicular", "ovulation", "luteal"],
                "tags": ["verspannt", "pilates", "yoga"],
                "lab_conditions": [],
                "metric_conditions": [{"metric": "pain_score", "op": "gte", "value": 4}],
            },
            "is_archived": False,
            "i18n": {
                "en": {
                    "title": "Low-impact movement and pelvic floor relaxation",
                    "summary": "Recent systematic reviews suggest tailored low-impact training and pelvic floor physiotherapy can support baseline pelvic comfort and reduce muscle guarding. Controlled tempo and breathing matter more than high impact on sensitive days.",
                    "doctor_question_prompt": "Would a referral for specialized pelvic floor physiotherapy be helpful alongside my current routine?",
                },
                "it": {
                    "title": "Movimento low-impact e rilassamento del pavimento pelvico",
                    "summary": "Recenti revisioni indicano che l'esercizio low-impact e la fisioterapia del pavimento pelvico possono accompagnare positivamente il comfort quotidiano.",
                    "doctor_question_prompt": "Una fisioterapia mirata del pavimento pelvico potrebbe essere utile nel mio percorso?",
                },
            },
        },
        {
            "id": "kc_pain_stage_non_linear",
            "category": "pain",
            "title": "Warum Schmerzstärke nicht direkt mit Bildgebungs-Stadien zusammenhängt",
            "summary": "Die ESHRE-Leitlinie weist ausdrücklich darauf hin, dass die wahrgenommene Schmerzintensität nicht linear mit sichtbaren Befunden in Ultraschall oder OP-Stadien übereinstimmen muss. Auch bei unauffälliger Routine-Bildgebung verdienen deine dokumentierten Beschwerden Aufmerksamkeit.",
            "doctor_question_prompt": "Welche weiteren Abklärungsschritte sind sinnvoll, wenn Beschwerden trotz unauffälliger Standardbildgebung anhalten?",
            "source_label": "ESHRE Guideline: Endometriosis (2022), Diagnostic Framework",
            "source_url": "https://doi.org/10.1093/hropen/hoac009",
            "version": "1.0",
            "last_reviewed_at": "2026-11-29",
            "context_triggers": {
                "cycle_phases": ["menstruation", "luteal"],
                "tags": ["schmerz", "krämpfe"],
                "lab_conditions": [],
                "metric_conditions": [{"metric": "pain_score", "op": "gte", "value": 6}],
            },
            "is_archived": False,
            "i18n": {
                "en": {
                    "title": "Why pain intensity does not always mirror imaging results",
                    "summary": "The 2022 ESHRE guideline emphasizes that symptom severity does not correlate linearly with visible lesion stage. Even when routine ultrasound looks unremarkable, your documented pain patterns remain clinically valid.",
                    "doctor_question_prompt": "What diagnostic follow-ups make sense if cyclical symptoms persist despite unremarkable routine imaging?",
                },
                "it": {
                    "title": "Perche l'intensita del dolore non riflette sempre gli esami standard",
                    "summary": "Le linee guida ESHRE sottolineano che la gravita dei sintomi non corrisponde sempre allo stadio visibile. Anche con ecografia nella norma, i sintomi documentati restano rilevanti.",
                    "doctor_question_prompt": "Quali approfondimenti sono consigliabili se i sintomi ciclici persistono nonostante esami standard nella norma?",
                },
            },
        },
        {
            "id": "kc_sleep_mind_pain_loop",
            "category": "mind",
            "title": "Schlaf, Nervensystem und Schmerzverarbeitung im Zusammenspiel",
            "summary": "Studien beobachten eine enge Wechselwirkung zwischen unruhigem Schlaf, psychischer Anspannung und herabgesetzter Schmerzschwelle am Folgetag. Kleine abendliche Entlastungsroutinen und das gemeinsame Erfassen von Schlaf und Stimmung machen diesen Kreislauf erkennbar.",
            "doctor_question_prompt": "Gibt es unterstützende Angebote für Schlafqualität und Schmerzverarbeitung im Rahmen einer multimodalen Begleitung?",
            "source_label": "de Souza et al. 2023 (PMID: 37209169) & Allaire et al. 2020 (PMID: 32176592)",
            "source_url": "https://pubmed.ncbi.nlm.nih.gov/37209169/",
            "version": "1.0",
            "last_reviewed_at": "2026-11-29",
            "context_triggers": {
                "cycle_phases": ["luteal"],
                "tags": ["stress", "angespannt"],
                "lab_conditions": [],
                "metric_conditions": [
                    {"metric": "sleep_score", "op": "lte", "value": 5},
                    {"metric": "mood_score", "op": "lte", "value": 5},
                ],
            },
            "is_archived": False,
            "i18n": {
                "en": {
                    "title": "How sleep quality and nervous system tension interact with pain",
                    "summary": "Clinical studies describe a bidirectional loop between poor sleep, emotional strain and heightened pain sensitivity the next day. Tracking sleep and mood alongside pain helps spot when recovery needs priority.",
                    "doctor_question_prompt": "Are there supportive multimodal options for sleep and nervous-system recovery you recommend?",
                },
                "it": {
                    "title": "Sonno, sistema nervoso e percezione del dolore",
                    "summary": "Diversi studi evidenziano un legame bidirezionale tra sonno disturbato, tensione emotiva e sensibilita al dolore il giorno seguente.",
                    "doctor_question_prompt": "Esistono percorsi di supporto per migliorare la qualita del sonno e la gestione del dolore?",
                },
            },
        },
        {
            "id": "kc_doctor_prep_structured",
            "category": "doctor_visit",
            "title": "Strukturiert ins Arztgespräch: 3 Kernbeobachtungen statt Zettelchaos",
            "summary": "Die diagnostische Verzögerung bei Endometriose beträgt laut Leitlinien oft mehrere Jahre. Eine sachliche 1-bis-2-Seiten-Übersicht mit Zyklustagen, wiederkehrenden Darm- oder Schmerzmustern und bis zu drei klaren Fragen spart Zeit in der Sprechstunde.",
            "doctor_question_prompt": "Können wir diese drei Hauptpunkte aus meinem Verlaufsbericht heute gemeinsam priorisieren?",
            "source_label": "ESHRE Guideline: Endometriosis (2022), Diagnostic Delay & History Taking",
            "source_url": "https://doi.org/10.1093/hropen/hoac009",
            "version": "1.0",
            "last_reviewed_at": "2026-11-29",
            "context_triggers": {
                "cycle_phases": ["menstruation", "follicular", "ovulation", "luteal"],
                "tags": [],
                "lab_conditions": [],
                "metric_conditions": [],
            },
            "is_archived": False,
            "i18n": {
                "en": {
                    "title": "Preparing for appointments with three clear observations",
                    "summary": "Guidelines note that diagnostic delays often span years. Bringing a calm 1 to 2 page summary of cyclical symptoms, gut patterns, lab values and three focused questions helps make short appointments far more productive.",
                    "doctor_question_prompt": "Could we review and prioritize these top three observations from my summary today?",
                },
                "it": {
                    "title": "Prepararsi alla visita con tre osservazioni chiare",
                    "summary": "Portare un riepilogo sintetico di 1 o 2 pagine con andamento del ciclo, sintomi digestivi e tre domande mirate rende il colloquio medico piu efficace.",
                    "doctor_question_prompt": "Possiamo dare priorita a questi tre punti principali dal mio diario di monitoraggio?",
                },
            },
        },
    ]

    training_sessions: List[Dict[str, Any]] = [
        {
            "id": "tr_menstruation_restore",
            "title": "Sanftes Beckenboden-Release & Atemfluss",
            "phase": "menstruation",
            "style": "restorative_mobility",
            "intensity": "restorative",
            "duration_min": 15,
            "focus_area": "Beckenboden & unterer Rücken",
            "description": "Langsame Zwerchfell-Atmung, sanfte Hüftöffnung und Entlastungshaltungen im Liegen.",
            "max_pain_threshold": 8,
            "min_energy_threshold": 2,
            "i18n": {
                "en": {
                    "title": "Gentle Pelvic Floor Release & Breath Flow",
                    "focus_area": "Pelvic floor & lower back",
                    "description": "Slow diaphragmatic breathing, supported hip opening and floor-based release poses.",
                },
                "it": {
                    "title": "Rilascio dolce del pavimento pelvico e respiro",
                    "focus_area": "Pavimento pelvico e zona lombare",
                    "description": "Respirazione diaframmatica lenta e posizioni di scarico a terra.",
                },
            },
        },
        {
            "id": "tr_follicular_lagree_core",
            "title": "Slow-Burn Lagree Core & Glutes (Low-Impact)",
            "phase": "follicular",
            "style": "lagree_low_impact",
            "intensity": "moderat",
            "duration_min": 30,
            "focus_area": "Tiefer Rumpf & Gesäßmuskulatur",
            "description": "Langsame, gelenkschonende Muskelspannung unter konstanter Kontrolle ohne Sprünge.",
            "max_pain_threshold": 5,
            "min_energy_threshold": 5,
            "i18n": {
                "en": {
                    "title": "Slow-Burn Lagree Core & Glutes (Low-Impact)",
                    "focus_area": "Deep core & glutes",
                    "description": "Slow, joint-friendly time-under-tension control without high-impact jumping.",
                },
                "it": {
                    "title": "Lagree lento Core & Glutei (Low-Impact)",
                    "focus_area": "Core profondo e glutei",
                    "description": "Controllo lento e senza impatti articolari con attenzione alla respirazione.",
                },
            },
        },
        {
            "id": "tr_ovulation_lagree_strength",
            "title": "Controlled Full-Body Stability (Lagree-Stil)",
            "phase": "ovulation",
            "style": "lagree_low_impact",
            "intensity": "moderat",
            "duration_min": 35,
            "focus_area": "Ganzkörper-Stabilität & Haltung",
            "description": "Fließende, kontrollierte Ganzkörper-Übungen mit ruhigen Übergängen und Bauchraum-Achtsamkeit.",
            "max_pain_threshold": 5,
            "min_energy_threshold": 5,
            "i18n": {
                "en": {
                    "title": "Controlled Full-Body Stability (Lagree-Inspired)",
                    "focus_area": "Full-body stability & posture",
                    "description": "Controlled, low-impact full-body strength with smooth transitions and core awareness.",
                },
                "it": {
                    "title": "Stabilita controllata total body (stile Lagree)",
                    "focus_area": "Stabilita generale e postura",
                    "description": "Esercizi controllati a basso impatto con transizioni fluide.",
                },
            },
        },
        {
            "id": "tr_luteal_low_impact",
            "title": "Achtsames Pacing-Pilates & sanfte Dehnung",
            "phase": "luteal",
            "style": "low_impact_pacing",
            "intensity": "mild",
            "duration_min": 25,
            "focus_area": "Wirbelsäule, Hüfte & leichte Kraft",
            "description": "Ruhige Kraft-Ausdauer im mittleren Tempo ohne Pressatmung oder starke Bauchkompression.",
            "max_pain_threshold": 6,
            "min_energy_threshold": 4,
            "i18n": {
                "en": {
                    "title": "Mindful Pacing Pilates & Soft Mobility",
                    "focus_area": "Spine, hips & light strength",
                    "description": "Steady, gentle strength work avoiding breath-holding or heavy abdominal pressure.",
                },
                "it": {
                    "title": "Pilates dolce di pacing e mobilita",
                    "focus_area": "Colonna, anche e forza leggera",
                    "description": "Lavoro muscolare dolce senza apnee o eccessiva pressione addominale.",
                },
            },
        },
        {
            "id": "tr_flare_calm_reset",
            "title": "10-Minuten Akut-Pause: Liegen, Wärme & Vagus-Atmung",
            "phase": "flare_restorative",
            "style": "restorative",
            "intensity": "restorative",
            "duration_min": 10,
            "focus_area": "Nervensystem & Bauchraum-Entlastung",
            "description": "Beine hochgelagert, Hände auf den Bauchraum, langes Ausatmen zur ruhigen Entspannung.",
            "max_pain_threshold": 10,
            "min_energy_threshold": 0,
            "i18n": {
                "en": {
                    "title": "10-Minute Flare Reset: Legs Up, Warmth & Breath",
                    "focus_area": "Nervous system & abdominal ease",
                    "description": "Supported legs-up rest, warmth and extended exhales to help settle tension.",
                },
                "it": {
                    "title": "Pausa calma 10 minuti: gambe sollevate e respiro",
                    "focus_area": "Sistema nervoso e distensione addominale",
                    "description": "Riposo con gambe sollevate, calore e respirazione lenta.",
                },
            },
        },
    ]

    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")

    return {
        "version": "1.0.0",
        "revision": 1,
        "last_updated": now_iso,
        "settings": {
            "pin_hash": None,
            "pin_enabled": False,
            "cycle_average_length": 28,
            "theme_mode": "light",
            "language": "en",
            "custom_fields": [
                {
                    "id": "cf_bloating_level",
                    "label": "Blähbauch-Intensität",
                    "type": "scale_10",
                    "enabled": True,
                },
                {
                    "id": "cf_magnesium",
                    "label": "Magnesium genommen",
                    "type": "boolean",
                    "enabled": True,
                },
            ],
            "study_radar": {
                "topic_clusters": [
                    "endometriosis",
                    "inflammation",
                    "peritoneal_abdominal",
                    "diagnostic_gap",
                ],
                "custom_queries": [],
            },
        },
        "daily_logs": daily_logs,
        "flare_ups": flare_ups,
        "self_experiments": self_experiments,
        "ampel_items": ampel_items,
        "lab_entries": lab_entries,
        "medical_notes": medical_notes,
        "doctor_questions": doctor_questions,
        "studies": [dict(item) for item in CURATED_STUDIES],
        "appointment_profiles": appointment_profiles,
        "flare_recipes": flare_recipes,
        "knowledge_cards": knowledge_cards,
        "training_sessions": training_sessions,
    }


def write_initial_files(data_dir: Optional[Path] = None, reference_date: Optional[date] = None) -> Path:
    """Schreibt data.json, studies.json und study_radar_config.json in data_dir."""
    root_dir = Path(__file__).resolve().parent.parent
    target_dir = Path(data_dir) if data_dir is not None else (root_dir / "data")
    target_dir.mkdir(parents=True, exist_ok=True)

    payload = generate_initial_data(reference_date=reference_date)

    data_file = target_dir / "data.json"
    data_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    studies_file = target_dir / "studies.json"
    studies_file.write_text(json.dumps(payload["studies"], ensure_ascii=False, indent=2), encoding="utf-8")

    config_file = target_dir / "study_radar_config.json"
    if not config_file.exists():
        config_file.write_text(
            json.dumps(DEFAULT_STUDY_RADAR_CONFIG, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    return data_file


def main() -> None:
    parser = argparse.ArgumentParser(description="Erzeugt 90 Tage deterministische Demo-Daten fuer die Endo-App.")
    parser.add_argument("--data-dir", type=Path, default=None, help="Zielverzeichnis fuer JSON-Dateien")
    args = parser.parse_args()

    out_path = write_initial_files(data_dir=args.data_dir)
    print(f"Initiale Endo-App Demo-Daten erfolgreich erzeugt: {out_path}")


if __name__ == "__main__":
    main()
