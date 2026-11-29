"""Tests fuer die deterministische Analyse-Engine und den Demo-Generator."""
from __future__ import annotations

from datetime import date, timedelta

from backend.app.logic import (
    analyze_lag_correlations,
    analyze_pacing_patterns,
    calculate_cycle_stats,
    determine_cycle_phase,
    evaluate_experiment,
    filter_and_annotate_recipes,
    get_annual_heatmap_data,
    recommend_phase_training,
    select_contextual_knowledge_cards,
    suggest_neutral_alternatives,
    summarize_measure_effectiveness,
)
from scripts.appointment_watcher import is_safe_public_url
from scripts.build_initial_data import generate_initial_data
from scripts.study_radar import merge_and_deduplicate_studies


def test_lag_correlation_computation() -> None:
    """Validiert die deterministische 24h/48h/72h-Erkennung bekannter Testmuster."""
    start = date(2026, 9, 1)
    logs = []
    for idx in range(25):
        current = start + timedelta(days=idx)
        logs.append(
            {
                "id": f"log_{current.isoformat()}",
                "date": current.isoformat(),
                "cycle_day": (idx % 28) + 1,
                "pain_score": 2,
                "inflammation_score": 2,
                "energy_score": 7,
                "nutrition_tags": ["hafer"],
                "digestion_tags": [],
                "activity_type": "Spaziergang",
            }
        )

    # +24h Muster nach "glutenhaltig" (n=4)
    for trigger_idx in (1, 6, 11, 16):
        logs[trigger_idx]["nutrition_tags"].append("glutenhaltig")
        logs[trigger_idx + 1]["pain_score"] = 8

    # +48h Muster nach "stress" (n=3)
    for trigger_idx in (2, 8, 14):
        logs[trigger_idx]["nutrition_tags"].append("stress")
        logs[trigger_idx + 2]["inflammation_score"] = 9

    # +72h Muster nach "hartes_training" (n=3)
    for trigger_idx in (3, 9, 15):
        logs[trigger_idx]["nutrition_tags"].append("hartes_training")
        logs[trigger_idx + 3]["pain_score"] = 7

    # Seltenes Tag (n=2 < 3) muss herausgefiltert werden
    for trigger_idx in (0, 20):
        logs[trigger_idx]["nutrition_tags"].append("einzeltest")

    correlations = analyze_lag_correlations(logs, min_occurrences=3)
    by_pair = {(row["tag"], row["offset_hours"]): row for row in correlations}

    assert ("glutenhaltig", 24) in by_pair
    assert by_pair[("glutenhaltig", 24)]["n"] == 4
    assert by_pair[("glutenhaltig", 24)]["pain_delta"] > 4.0

    assert ("stress", 48) in by_pair
    assert by_pair[("stress", 48)]["n"] == 3
    assert by_pair[("stress", 48)]["inflammation_delta"] > 5.0

    assert ("hartes_training", 72) in by_pair
    assert by_pair[("hartes_training", 72)]["n"] == 3
    assert by_pair[("hartes_training", 72)]["pain_delta"] > 3.0

    assert all(row["tag"] != "einzeltest" for row in correlations)

    # Compliance-Check: keine Gedankenstriche in generierten Hinweistexten
    for row in correlations:
        assert "\u2013" not in row["neutral_hint"]
        assert "\u2014" not in row["neutral_hint"]

    # Gegenprobe mit 90-Tage Demo-Datensatz
    demo = generate_initial_data(reference_date=date(2026, 11, 23))
    assert len(demo["daily_logs"]) == 90
    demo_corr = analyze_lag_correlations(demo["daily_logs"], min_occurrences=3)
    demo_pairs = {(row["tag"], row["offset_hours"]): row for row in demo_corr}
    assert ("glutenhaltig", 24) in demo_pairs
    assert demo_pairs[("glutenhaltig", 24)]["pain_delta"] > 1.5
    assert ("stress", 48) in demo_pairs
    assert demo_pairs[("stress", 48)]["inflammation_delta"] > 1.5


def test_cycle_phase_calculator() -> None:
    """Validiert Phasenberechnung bei regulaeren (28T) und irregulaeren (21T, 34T) Zyklen."""
    # Regulaerer 28-Tage Zyklus
    assert determine_cycle_phase(1, 28) == "menstruation"
    assert determine_cycle_phase(5, 28) == "menstruation"
    assert determine_cycle_phase(9, 28) == "follicular"
    assert determine_cycle_phase(14, 28) == "ovulation"
    assert determine_cycle_phase(22, 28) == "luteal"

    # Kurzer / irregulaerer 21-Tage Zyklus (Ovulation um Tag 7)
    assert determine_cycle_phase(3, 21) == "menstruation"
    assert determine_cycle_phase(7, 21) == "ovulation"
    assert determine_cycle_phase(16, 21) == "luteal"

    # Langer / irregulaerer 34-Tage Zyklus (Ovulation um Tag 20)
    assert determine_cycle_phase(12, 34) == "follicular"
    assert determine_cycle_phase(20, 34) == "ovulation"
    assert determine_cycle_phase(29, 34) == "luteal"

    # Leere Logs sicher abfangen
    empty_stats = calculate_cycle_stats([], cycle_average_length=28)
    assert empty_stats["current_cycle_day"] is None
    assert empty_stats["current_phase"] is None

    # Berechnung mit Demo-Logs
    demo = generate_initial_data(reference_date=date(2026, 11, 23))
    stats = calculate_cycle_stats(demo["daily_logs"], cycle_average_length=28)
    assert stats["current_cycle_day"] == demo["daily_logs"][-1]["cycle_day"]
    assert stats["current_phase"] in ("menstruation", "follicular", "ovulation", "luteal")
    assert 1 in stats["per_cycle_day_averages"]
    assert "menstruation" in stats["phase_averages"]
    assert "\u2013" not in stats["daily_impulse"]
    assert "\u2014" not in stats["daily_impulse"]


def test_evaluate_experiment_and_heatmap() -> None:
    """Prueft Experiment-Auswertung, Heatmap-Buckets und PMID-Deduplizierung."""
    demo = generate_initial_data(reference_date=date(2026, 11, 23))
    omega_exp = demo["self_experiments"][0]
    evaluated = evaluate_experiment(omega_exp, demo["daily_logs"])

    assert evaluated["duration_days"] == 21
    assert evaluated["deltas"]["pain_delta"] < 0
    assert evaluated["deltas"]["inflammation_delta"] < 0
    assert evaluated["deltas"]["energy_delta"] > 0
    assert "\u2013" not in evaluated["neutral_summary"]
    assert "\u2014" not in evaluated["neutral_summary"]

    # Heatmap-Buckets (0: none, 1: mild, 2: moderate, 3: severe)
    bucket_logs = [
        {"date": "2026-10-01", "pain_score": 0, "inflammation_score": 0, "energy_score": 8},
        {"date": "2026-10-02", "pain_score": 2, "inflammation_score": 3, "energy_score": 7},
        {"date": "2026-10-03", "pain_score": 5, "inflammation_score": 4, "energy_score": 5},
        {"date": "2026-10-04", "pain_score": 8, "inflammation_score": 6, "energy_score": 3},
    ]
    heatmap = get_annual_heatmap_data(bucket_logs, year=2026)
    assert [row["bucket"] for row in heatmap] == [0, 1, 2, 3]
    assert [row["severity"] for row in heatmap] == ["none", "mild", "moderate", "severe"]
    assert get_annual_heatmap_data(bucket_logs, year=2025) == []

    # Studien-Radar PMID-Deduplizierung mit Bewahrung von Lesezeichen
    existing = [
        {
            "id": "pub_123",
            "pmid": "123",
            "pub_date": "2026-01-01",
            "title": "Studie A",
            "is_bookmarked": True,
            "matched_keywords": ["endometriosis"],
            "topic_cluster": "endometriosis",
        }
    ]
    incoming = [
        {
            "id": "pub_123",
            "pmid": "123",
            "pub_date": "2026-01-01",
            "title": "Studie A",
            "is_bookmarked": False,
            "matched_keywords": ["peritonitis"],
            "topic_cluster": "peritoneal_abdominal",
        },
        {
            "id": "pub_456",
            "pmid": "456",
            "pub_date": "2026-02-01",
            "title": "Studie B",
            "is_bookmarked": False,
            "matched_keywords": ["diagnostic delay"],
            "topic_cluster": "diagnostic_gap",
        },
    ]
    merged = merge_and_deduplicate_studies(existing, incoming)
    assert len(merged) == 2
    study_123 = next(item for item in merged if item["pmid"] == "123")
    assert study_123["is_bookmarked"] is True
    assert study_123["matched_keywords"] == ["endometriosis", "peritonitis"]


def test_measure_effectiveness_and_pacing_logic() -> None:
    """Prueft Wirkungs-Check Aggregation, Pacing-Spiegel, current_phase_label und Typ-Sicherheit."""
    demo = generate_initial_data(reference_date=date(2026, 11, 23))
    cycle_stats = calculate_cycle_stats(demo["daily_logs"], cycle_average_length=28)
    assert cycle_stats["current_phase_label"] in (
        "Menstruation",
        "Follikelphase",
        "Ovulation",
        "Lutealphase",
    )
    # Nicht-numerisches cycle_day wird sicher abgefangen
    assert determine_cycle_phase("ungueltig", 28) == "menstruation"

    # Wirkungs-Check Aggregation
    measures = summarize_measure_effectiveness(demo["flare_ups"])
    assert len(measures) >= 2
    waerme = next(m for m in measures if m["measure"] == "Wärmflasche")
    assert waerme["strong_count"] == 2
    assert waerme["helpful_rate"] == 1.0
    assert "\u2013" not in waerme["summary_text"]
    assert "\u2014" not in waerme["summary_text"]

    # Pacing-Spiegel auf synthetischen Logs (n=3 Tage mit Energie <= 4 und intensiver Belastung)
    start = date(2026, 10, 1)
    pacing_logs = []
    for idx in range(12):
        d = start + timedelta(days=idx)
        pacing_logs.append(
            {
                "date": d.isoformat(),
                "pain_score": 2,
                "inflammation_score": 2,
                "energy_score": 7,
                "activity_intensity": "mild",
            }
        )
    for trigger_idx in (1, 4, 7):
        pacing_logs[trigger_idx]["energy_score"] = 3
        pacing_logs[trigger_idx]["activity_intensity"] = "intensiv"
        pacing_logs[trigger_idx + 1]["pain_score"] = 7
        pacing_logs[trigger_idx + 1]["inflammation_score"] = 6

    pacing = analyze_pacing_patterns(pacing_logs, min_occurrences=3)
    assert pacing["has_pattern"] is True
    assert pacing["n"] == 3
    assert pacing["pain_delta"] > 3.0
    assert "\u2013" not in pacing["neutral_hint"]
    assert "\u2014" not in pacing["neutral_hint"]


def test_appointment_watcher_ssrf_protection() -> None:
    """Prueft den SSRF-Schutz gegen lokale und private IP-Ziele."""
    assert is_safe_public_url("http://127.0.0.1:8000/api/health") is False
    assert is_safe_public_url("http://localhost:8000") is False
    assert is_safe_public_url("http://169.254.169.254/latest/meta-data/") is False
    assert is_safe_public_url("http://192.168.1.10/admin") is False
    assert is_safe_public_url("javascript:alert(1)") is False
    assert is_safe_public_url("https://8.8.8.8/termin") is True


def test_contextual_knowledge_selection() -> None:
    """Prueft Kontext-Matching von Wissenskarten anhand von Logs, Ferritin-Laborwert und Phase."""
    demo = generate_initial_data(reference_date=date(2026, 11, 23))
    cycle_stats = calculate_cycle_stats(demo["daily_logs"], 28)
    correlations = analyze_lag_correlations(demo["daily_logs"], min_occurrences=3)
    labs = [{"date": "2026-11-20", "parameter": "Ferritin", "value": 18.0, "unit": "ug/l"}]
    logs = list(demo["daily_logs"]) + [
        {
            "date": "2026-11-24",
            "cycle_day": 14,
            "pain_score": 4,
            "inflammation_score": 4,
            "energy_score": 6,
            "digestion_intensity": 8,
            "digestion_tags": ["blähbauch"],
            "nutrition_tags": ["kaffee"],
            "food_items": ["kaffee"],
        }
    ]
    cards = list(demo["knowledge_cards"]) + [
        {
            "id": "kc_archived_test",
            "category": "labs",
            "title": "Archivierte Karte",
            "summary": "Sollte nicht erscheinen",
            "source_url": "https://www.who.int/",
            "context_triggers": ["ferritin", "blähbauch"],
            "is_archived": True,
        }
    ]
    top = select_contextual_knowledge_cards(cards, logs, labs, cycle_stats, correlations=correlations, limit=3)
    assert len(top) == 3
    assert all(c["id"] != "kc_archived_test" for c in top)
    assert all(isinstance(c["match_reasons"], list) and len(c["match_reasons"]) >= 1 for c in top)
    assert any(c["category"] in ("labs", "gut", "nutrition") for c in top)


def test_adaptive_recipe_ampel_conflict_detection() -> None:
    """Prueft Erkennung roter Ampel-Konflikte sowie hide_red_conflicts Filterung."""
    recipes = [
        {
            "id": "rec_conflict",
            "title": "Espresso Weizen-Toast",
            "prep_minutes": 5,
            "protein_g": 12,
            "ingredients": ["Weizenbrot", "Kaffee"],
            "trigger_tags": ["glutenhaltig", "kaffee"],
            "cycle_phases": ["luteal"],
        },
        {
            "id": "rec_safe",
            "title": "Warmer Quinoa-Hirse-Topf",
            "prep_minutes": 10,
            "protein_g": 28,
            "ingredients": ["Quinoa", "Kuerbis", "Hanfsamen"],
            "trigger_tags": [],
            "cycle_phases": ["follicular"],
        },
    ]
    ampel = [
        {"id": "a1", "name": "Weizenbrot", "status": "red", "category": "nutrition"},
        {"id": "a2", "name": "Quinoa", "status": "green", "category": "nutrition"},
    ]
    annotated = filter_and_annotate_recipes(recipes, ampel, current_phase="follicular", hide_red_conflicts=False)
    assert len(annotated) == 2
    assert annotated[0]["id"] == "rec_safe"
    assert annotated[0]["phase_match"] is True
    assert annotated[0]["ampel_status"] == "compatible"
    conflict_rec = next(r for r in annotated if r["id"] == "rec_conflict")
    assert conflict_rec["ampel_status"] == "red_conflict"
    assert "Weizenbrot" in conflict_rec["conflicting_ampel_items"]

    filtered = filter_and_annotate_recipes(recipes, ampel, current_phase="follicular", hide_red_conflicts=True)
    assert [r["id"] for r in filtered] == ["rec_safe"]


def test_phase_training_recommendation_and_flare_downgrade() -> None:
    """Prueft phasenbasiertes Training sowie automatischen Restorative-Schutz bei Schub/Energie-Tief."""
    demo = generate_initial_data(reference_date=date(2026, 11, 23))
    sessions = demo["training_sessions"]

    # Normale Follikelphase -> Lagree Core
    stats_fol = {"current_phase": "follicular", "current_phase_label": "Follikelphase"}
    normal_log = {"pain_score": 2, "energy_score": 8}
    rec_norm = recommend_phase_training(sessions, stats_fol, latest_log=normal_log)
    assert rec_norm["safety_downgrade"] is False
    assert rec_norm["target_phase"] == "follicular"
    assert rec_norm["recommended_sessions"][0]["phase"] == "follicular"

    # Akuter Schmerz (>= 7) erzwingt Restorative-Downgrade
    high_pain_log = {"pain_score": 8, "energy_score": 6}
    rec_safe = recommend_phase_training(sessions, stats_fol, latest_log=high_pain_log)
    assert rec_safe["safety_downgrade"] is True
    assert rec_safe["target_phase"] == "flare_restorative"
    assert rec_safe["recommended_sessions"][0]["intensity"] == "restorative"


def test_neutral_alternatives_and_mood_sleep_cycle_stats() -> None:
    """Prueft neutrale Kaffee/Gluten-Alternativen ohne Heilversprechen und erweiterte Phase-Statistiken."""
    demo = generate_initial_data(reference_date=date(2026, 11, 23))
    stats = calculate_cycle_stats(demo["daily_logs"], cycle_average_length=28)
    fol = stats["phase_averages"]["follicular"]
    assert fol["avg_mood"] is not None
    assert fol["avg_sleep"] is not None
    assert fol["gut_unruhig_pct"] is not None

    synthetic_corrs = [
        {"tag": "kaffee", "offset_label": "t+24h", "n": 5, "pain_delta": 1.6, "inflammation_delta": 0.9},
        {"tag": "glutenhaltig", "offset_label": "t+24h", "n": 4, "pain_delta": 2.1, "inflammation_delta": 1.2},
    ]
    for lang in ("en", "de", "it"):
        alts = suggest_neutral_alternatives(synthetic_corrs, demo["ampel_items"], lang=lang)
        assert len(alts) >= 2
        assert "\u2013" not in alts[0]["observation"]
        assert "\u2014" not in alts[0]["observation"]
        assert len(alts[0]["alternatives"]) >= 2


def test_demo_data_gutsy_circle_seeds() -> None:
    """Prueft alle Gutsy Circle Seeds im 90-Tage Demo-Datensatz."""
    demo = generate_initial_data(reference_date=date(2026, 11, 23))
    assert demo["settings"]["language"] == "en"
    assert len(demo["knowledge_cards"]) >= 8
    assert len(demo["training_sessions"]) >= 5
    assert len(demo["flare_recipes"]) >= 6
    assert all(r.get("protein_g") is not None for r in demo["flare_recipes"])
    assert all(str(c.get("source_url", "")).startswith("https://") for c in demo["knowledge_cards"])
    assert all("en" in (c.get("i18n") or {}) and "it" in (c.get("i18n") or {}) for c in demo["knowledge_cards"])
    sample_log = demo["daily_logs"][0]
    for key in ("mood_score", "sleep_score", "sleep_hours", "digestion_intensity", "food_items"):
        assert key in sample_log

