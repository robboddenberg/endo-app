"""Deterministische Analyse- und Auswertungs-Engine fuer die Endo-App."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

LAG_OFFSETS: Tuple[Tuple[int, int, str], ...] = (
    (0, 0, "t+0h"),
    (24, 1, "t+24h"),
    (48, 2, "t+48h"),
    (72, 3, "t+72h"),
)

PHASE_LABELS_DE: Dict[str, str] = {
    "menstruation": "Menstruation",
    "follicular": "Follikelphase",
    "ovulation": "Ovulation",
    "luteal": "Lutealphase",
}

PHASE_IMPULSES: Dict[str, str] = {
    "menstruation": (
        "Zyklusphase Menstruation: In den ersten Zyklustagen zeigen sich häufiger höhere "
        "Schmerz- und Entzündungsscores. Plane wenn möglich ruhige Phasen und Wärme ein."
    ),
    "follicular": (
        "Zyklusphase Follikelphase: Erfahrungsgemäß steigen die Energiewerte in diesem "
        "Abschnitt häufig wieder an. Gut geeignet für gleichmäßige, moderate Bewegung."
    ),
    "ovulation": (
        "Zyklusphase Ovulation: Rund um die Zyklusmitte treten teilweise punktuelle "
        "Unterbauch-Signale auf. Beobachte dein eigenes Belastungsgefühl aufmerksam."
    ),
    "luteal": (
        "Zyklusphase Lutealphase: In der zweiten Zyklushälfte nehmen Spannung und "
        "Wärmebedürfnis oft zu. Pacing und regelmäßige Pausen können entlastend wirken."
    ),
}


def _parse_iso_date(value: Any) -> Optional[date]:
    if not value or not isinstance(value, str):
        return None
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        return None


def _extract_tags(log: Dict[str, Any]) -> List[str]:
    raw_tags: List[str] = []
    for field in ("nutrition_tags", "digestion_tags", "food_items", "mood_tags", "tags"):
        items = log.get(field)
        if isinstance(items, list):
            for item in items:
                if isinstance(item, str) and item.strip():
                    raw_tags.append(item.strip().lower())

    activity = log.get("activity_type")
    if isinstance(activity, str) and activity.strip():
        raw_tags.append(activity.strip().lower())

    # Dedupliziert unter Beibehaltung der Reihenfolge
    return list(dict.fromkeys(raw_tags))


def _safe_float(value: Any, default: float = 0.0) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _safe_int(value: Any, default: int = 1) -> int:
    if isinstance(value, bool):
        return default
    try:
        return int(round(float(value)))
    except (TypeError, ValueError):
        return default


def _mean(values: List[float]) -> float:
    if not values:
        return 0.0
    return sum(values) / len(values)


def analyze_lag_correlations(
    daily_logs: List[Dict[str, Any]],
    min_occurrences: int = 3,
) -> List[Dict[str, Any]]:
    """Berechnet zeitversetzte Mittelwert-Differenzen fuer Tags bei +0h, +24h, +48h und +72h."""
    if not daily_logs:
        return []

    logs_by_date: Dict[date, Dict[str, Any]] = {}
    for entry in daily_logs:
        parsed_date = _parse_iso_date(entry.get("date"))
        if parsed_date is not None:
            logs_by_date[parsed_date] = entry

    if not logs_by_date:
        return []

    sorted_dates = sorted(logs_by_date.keys())
    all_logs = [logs_by_date[d] for d in sorted_dates]

    # Pro Datum vorkommende Tags einmalig ermitteln
    tags_by_date: Dict[date, List[str]] = {
        d: _extract_tags(logs_by_date[d]) for d in sorted_dates
    }

    # Alle bekannten Tags sammeln
    unique_tags = sorted({tag for tags in tags_by_date.values() for tag in tags})

    results: List[Dict[str, Any]] = []
    for tag in unique_tags:
        trigger_dates = [d for d in sorted_dates if tag in tags_by_date[d]]
        for offset_hours, offset_days, offset_label in LAG_OFFSETS:
            exposed_dates = set()
            exposed_logs: List[Dict[str, Any]] = []
            for trigger_d in trigger_dates:
                target_d = trigger_d + timedelta(days=offset_days)
                target_log = logs_by_date.get(target_d)
                if target_log is not None and target_d not in exposed_dates:
                    exposed_dates.add(target_d)
                    exposed_logs.append(target_log)

            n_count = len(exposed_logs)
            if n_count < min_occurrences:
                continue

            baseline_logs = [
                logs_by_date[d] for d in sorted_dates if d not in exposed_dates
            ]
            if not baseline_logs:
                baseline_logs = all_logs

            avg_pain = round(_mean([_safe_float(x.get("pain_score")) for x in exposed_logs]), 2)
            avg_infl = round(
                _mean([_safe_float(x.get("inflammation_score")) for x in exposed_logs]), 2
            )
            avg_energy = round(
                _mean([_safe_float(x.get("energy_score")) for x in exposed_logs]), 2
            )

            base_pain = round(
                _mean([_safe_float(x.get("pain_score")) for x in baseline_logs]), 2
            )
            base_infl = round(
                _mean([_safe_float(x.get("inflammation_score")) for x in baseline_logs]), 2
            )
            base_energy = round(
                _mean([_safe_float(x.get("energy_score")) for x in baseline_logs]), 2
            )

            pain_delta = round(avg_pain - base_pain, 2)
            infl_delta = round(avg_infl - base_infl, 2)
            energy_delta = round(avg_energy - base_energy, 2)
            max_abs_delta = round(max(abs(pain_delta), abs(infl_delta)), 2)

            exp_mood_vals = [
                float(x["mood_score"])
                for x in exposed_logs
                if x.get("mood_score") is not None and not isinstance(x.get("mood_score"), bool)
            ]
            base_mood_vals = [
                float(x["mood_score"])
                for x in baseline_logs
                if x.get("mood_score") is not None and not isinstance(x.get("mood_score"), bool)
            ]
            avg_mood = round(_mean(exp_mood_vals), 2) if exp_mood_vals else None
            mood_delta = (
                round(avg_mood - _mean(base_mood_vals), 2)
                if exp_mood_vals and base_mood_vals
                else None
            )

            exp_sleep_vals = [
                float(x["sleep_score"])
                for x in exposed_logs
                if x.get("sleep_score") is not None and not isinstance(x.get("sleep_score"), bool)
            ]
            base_sleep_vals = [
                float(x["sleep_score"])
                for x in baseline_logs
                if x.get("sleep_score") is not None and not isinstance(x.get("sleep_score"), bool)
            ]
            avg_sleep = round(_mean(exp_sleep_vals), 2) if exp_sleep_vals else None
            sleep_delta = (
                round(avg_sleep - _mean(base_sleep_vals), 2)
                if exp_sleep_vals and base_sleep_vals
                else None
            )

            gut_unruhig_count = sum(
                1
                for x in exposed_logs
                if str(x.get("digestion_score") or "").strip().lower() == "unruhig"
            )
            gut_unruhig_rate = round(gut_unruhig_count / n_count, 2) if n_count > 0 else 0.0

            neutral_hint = (
                f"Verzögerungs-Detektiv: An Tagen ({offset_label}) nach '{tag}' lag dein "
                f"Schmerzscore im Schnitt {pain_delta:+.1f} Punkte und dein Entzündungsscore "
                f"{infl_delta:+.1f} Punkte im Vergleich zur Baseline (n={n_count} Einträge). "
                "Beobachte dies weiter."
            )

            results.append(
                {
                    "tag": tag,
                    "offset_hours": offset_hours,
                    "offset_days": offset_days,
                    "offset_label": offset_label,
                    "n": n_count,
                    "avg_pain": avg_pain,
                    "baseline_pain": base_pain,
                    "pain_delta": pain_delta,
                    "avg_inflammation": avg_infl,
                    "baseline_inflammation": base_infl,
                    "inflammation_delta": infl_delta,
                    "avg_energy": avg_energy,
                    "baseline_energy": base_energy,
                    "energy_delta": energy_delta,
                    "avg_mood": avg_mood,
                    "mood_delta": mood_delta,
                    "avg_sleep": avg_sleep,
                    "sleep_delta": sleep_delta,
                    "gut_unruhig_rate": gut_unruhig_rate,
                    "max_abs_delta": max_abs_delta,
                    "neutral_hint": neutral_hint,
                }
            )

    results.sort(
        key=lambda item: (-item["max_abs_delta"], -item["n"], item["tag"], item["offset_hours"])
    )
    return results


def determine_cycle_phase(cycle_day: int, cycle_length: int = 28) -> str:
    """Ordnet einen Zyklustag deterministisch einer Phase zu (auch fuer irregulaere Zyklen)."""
    normalized_length = max(15, min(60, _safe_int(cycle_length, 28)))
    day = max(1, _safe_int(cycle_day, 1))

    if day <= 5:
        return "menstruation"

    ovulation_center = max(7, normalized_length - 14)
    if (ovulation_center - 1) <= day <= (ovulation_center + 1):
        return "ovulation"
    if day < (ovulation_center - 1):
        return "follicular"
    return "luteal"


def calculate_cycle_stats(
    daily_logs: List[Dict[str, Any]],
    cycle_average_length: int = 28,
    lang: str = "de",
) -> Dict[str, Any]:
    """Berechnet Zyklus-Kompass Kennzahlen, Tagesdurchschnitte und neutralen Tagesimpuls."""
    cycle_length = max(15, min(60, _safe_int(cycle_average_length, 28)))
    valid_logs: List[Tuple[date, Dict[str, Any]]] = []
    for entry in daily_logs:
        parsed = _parse_iso_date(entry.get("date"))
        if parsed is not None:
            valid_logs.append((parsed, entry))

    valid_logs.sort(key=lambda pair: pair[0])

    if not valid_logs:
        return {
            "cycle_average_length": cycle_length,
            "current_cycle_day": None,
            "current_phase": None,
            "current_phase_label": "Keine Daten",
            "latest_date": None,
            "per_cycle_day_averages": {},
            "phase_averages": {},
            "daily_impulse": (
                "Noch keine täglichen Einträge vorhanden. Erfasse deinen ersten Tag, "
                "um persönliche Zyklusmuster sichtbar zu machen."
            ),
        }

    latest_date, latest_log = valid_logs[-1]
    raw_day = latest_log.get("cycle_day")
    current_cycle_day = max(1, _safe_int(raw_day, 1)) if raw_day is not None else 1
    current_phase = determine_cycle_phase(current_cycle_day, cycle_length)

    by_day: Dict[int, List[Dict[str, Any]]] = defaultdict(list)
    by_phase: Dict[str, List[Dict[str, Any]]] = defaultdict(list)

    for _, log in valid_logs:
        c_day = log.get("cycle_day")
        day_int = max(1, _safe_int(c_day, 1)) if c_day is not None else 1
        phase = determine_cycle_phase(day_int, cycle_length)
        by_day[day_int].append(log)
        by_phase[phase].append(log)

    per_cycle_day_averages: Dict[int, Dict[str, Any]] = {}
    for day_int in sorted(by_day.keys()):
        bucket = by_day[day_int]
        per_cycle_day_averages[day_int] = {
            "cycle_day": day_int,
            "phase": determine_cycle_phase(day_int, cycle_length),
            "count": len(bucket),
            "avg_pain": round(_mean([_safe_float(x.get("pain_score")) for x in bucket]), 2),
            "avg_inflammation": round(
                _mean([_safe_float(x.get("inflammation_score")) for x in bucket]), 2
            ),
            "avg_energy": round(_mean([_safe_float(x.get("energy_score")) for x in bucket]), 2),
        }

    phase_averages: Dict[str, Dict[str, Any]] = {}
    for phase_name in ("menstruation", "follicular", "ovulation", "luteal"):
        bucket = by_phase.get(phase_name, [])
        if bucket:
            mood_vals = [
                float(x["mood_score"])
                for x in bucket
                if x.get("mood_score") is not None and not isinstance(x.get("mood_score"), bool)
            ]
            sleep_vals = [
                float(x["sleep_score"])
                for x in bucket
                if x.get("sleep_score") is not None and not isinstance(x.get("sleep_score"), bool)
            ]
            unruhig_count = sum(
                1
                for x in bucket
                if str(x.get("digestion_score") or "").strip().lower() == "unruhig"
            )
            phase_averages[phase_name] = {
                "count": len(bucket),
                "avg_pain": round(_mean([_safe_float(x.get("pain_score")) for x in bucket]), 2),
                "avg_inflammation": round(
                    _mean([_safe_float(x.get("inflammation_score")) for x in bucket]), 2
                ),
                "avg_energy": round(
                    _mean([_safe_float(x.get("energy_score")) for x in bucket]), 2
                ),
                "avg_mood": round(_mean(mood_vals), 2) if mood_vals else None,
                "avg_sleep": round(_mean(sleep_vals), 2) if sleep_vals else None,
                "gut_unruhig_pct": round((unruhig_count / len(bucket)) * 100.0, 1),
            }

    phase_stat = phase_averages.get(current_phase)
    impulse_base = PHASE_IMPULSES.get(current_phase, "")
    if phase_stat:
        daily_impulse = (
            f"{impulse_base} Bisheriger Schnitt in dieser Phase (n={phase_stat['count']}): "
            f"Schmerz {phase_stat['avg_pain']:.1f}/10, Entzündung {phase_stat['avg_inflammation']:.1f}/10, "
            f"Energie {phase_stat['avg_energy']:.1f}/10."
        )
    else:
        daily_impulse = impulse_base

    return {
        "cycle_average_length": cycle_length,
        "current_cycle_day": current_cycle_day,
        "current_phase": current_phase,
        "current_phase_label": PHASE_LABELS_DE.get(current_phase, current_phase),
        "latest_date": latest_date.isoformat(),
        "per_cycle_day_averages": per_cycle_day_averages,
        "phase_averages": phase_averages,
        "daily_impulse": daily_impulse,
    }


def evaluate_experiment(
    experiment: Dict[str, Any],
    daily_logs: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Vergleicht Baseline- und Experimentzeitraum gleicher Dauer anhand von Daily-Logs."""
    start_dt = _parse_iso_date(experiment.get("start_date"))
    end_dt = _parse_iso_date(experiment.get("end_date"))

    dated_logs: List[Tuple[date, Dict[str, Any]]] = []
    for entry in daily_logs:
        parsed = _parse_iso_date(entry.get("date"))
        if parsed is not None:
            dated_logs.append((parsed, entry))
    dated_logs.sort(key=lambda pair: pair[0])

    if start_dt is None:
        return dict(experiment)

    latest_log_date = dated_logs[-1][0] if dated_logs else date.today()
    effective_end_dt = end_dt if (end_dt is not None and end_dt >= start_dt) else latest_log_date
    if effective_end_dt < start_dt:
        effective_end_dt = start_dt

    duration_days = max(1, (effective_end_dt - start_dt).days + 1)
    baseline_end = start_dt - timedelta(days=1)
    baseline_start = start_dt - timedelta(days=duration_days)

    baseline_logs = [
        log for log_dt, log in dated_logs if baseline_start <= log_dt <= baseline_end
    ]
    experiment_logs = [
        log for log_dt, log in dated_logs if start_dt <= log_dt <= effective_end_dt
    ]

    fallback_base = experiment.get("baseline_metrics") or {}
    fallback_exp = experiment.get("experiment_metrics") or {}

    if baseline_logs:
        baseline_metrics = {
            "avg_pain": round(_mean([_safe_float(x.get("pain_score")) for x in baseline_logs]), 2),
            "avg_inflammation": round(
                _mean([_safe_float(x.get("inflammation_score")) for x in baseline_logs]), 2
            ),
            "avg_energy": round(
                _mean([_safe_float(x.get("energy_score")) for x in baseline_logs]), 2
            ),
        }
    else:
        baseline_metrics = {
            "avg_pain": round(_safe_float(fallback_base.get("avg_pain")), 2),
            "avg_inflammation": round(_safe_float(fallback_base.get("avg_inflammation")), 2),
            "avg_energy": round(_safe_float(fallback_base.get("avg_energy")), 2),
        }

    if experiment_logs:
        experiment_metrics = {
            "avg_pain": round(
                _mean([_safe_float(x.get("pain_score")) for x in experiment_logs]), 2
            ),
            "avg_inflammation": round(
                _mean([_safe_float(x.get("inflammation_score")) for x in experiment_logs]), 2
            ),
            "avg_energy": round(
                _mean([_safe_float(x.get("energy_score")) for x in experiment_logs]), 2
            ),
        }
    else:
        experiment_metrics = {
            "avg_pain": round(_safe_float(fallback_exp.get("avg_pain")), 2),
            "avg_inflammation": round(_safe_float(fallback_exp.get("avg_inflammation")), 2),
            "avg_energy": round(_safe_float(fallback_exp.get("avg_energy")), 2),
        }

    pain_delta = round(experiment_metrics["avg_pain"] - baseline_metrics["avg_pain"], 2)
    infl_delta = round(
        experiment_metrics["avg_inflammation"] - baseline_metrics["avg_inflammation"], 2
    )
    energy_delta = round(experiment_metrics["avg_energy"] - baseline_metrics["avg_energy"], 2)

    title = str(experiment.get("title") or "Experiment")
    neutral_summary = (
        f"Experiment '{title}' ({duration_days} Tage): Schmerz {pain_delta:+.2f}, "
        f"Entzündung {infl_delta:+.2f}, Energie {energy_delta:+.2f} gegenüber dem "
        f"Vergleichszeitraum davor."
    )

    enriched = dict(experiment)
    enriched.update(
        {
            "duration_days": duration_days,
            "baseline_window": {
                "start_date": baseline_start.isoformat(),
                "end_date": baseline_end.isoformat(),
                "count": len(baseline_logs),
            },
            "experiment_window": {
                "start_date": start_dt.isoformat(),
                "end_date": effective_end_dt.isoformat(),
                "count": len(experiment_logs),
            },
            "baseline_metrics": baseline_metrics,
            "experiment_metrics": experiment_metrics,
            "deltas": {
                "pain_delta": pain_delta,
                "inflammation_delta": infl_delta,
                "energy_delta": energy_delta,
            },
            "neutral_summary": neutral_summary,
        }
    )
    return enriched


def get_annual_heatmap_data(
    daily_logs: List[Dict[str, Any]],
    year: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """Mappt Daily-Logs auf Heatmap-Severity-Buckets (0: none, 1: mild, 2: moderate, 3: severe)."""
    items: List[Dict[str, Any]] = []
    for entry in daily_logs:
        parsed_dt = _parse_iso_date(entry.get("date"))
        if parsed_dt is None:
            continue
        if year is not None and parsed_dt.year != year:
            continue

        pain = _safe_float(entry.get("pain_score"))
        infl = _safe_float(entry.get("inflammation_score"))
        energy = _safe_float(entry.get("energy_score"))
        combined_score = max(pain, infl)

        if combined_score <= 0:
            bucket = 0
            severity = "none"
        elif combined_score <= 3:
            bucket = 1
            severity = "mild"
        elif combined_score <= 6:
            bucket = 2
            severity = "moderate"
        else:
            bucket = 3
            severity = "severe"

        items.append(
            {
                "date": parsed_dt.isoformat(),
                "pain_score": int(round(pain)),
                "inflammation_score": int(round(infl)),
                "energy_score": int(round(energy)),
                "score": int(round(combined_score)),
                "bucket": bucket,
                "severity": severity,
                "cycle_phase": entry.get("cycle_phase"),
            }
        )

    items.sort(key=lambda row: row["date"])
    return items


def summarize_measure_effectiveness(flare_ups: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Aggregiert rein beschreibend, wie haeufig Akut-Helfer als entlastend markiert wurden."""
    stats: Dict[str, Dict[str, int]] = {}
    for flare in flare_ups or []:
        if not isinstance(flare, dict):
            continue
        ratings = flare.get("measure_ratings")
        if not isinstance(ratings, dict):
            continue
        for raw_name, raw_rating in ratings.items():
            name = str(raw_name).strip()
            rating = str(raw_rating).strip().lower()
            if not name or rating not in ("strong", "some", "none"):
                continue
            bucket = stats.setdefault(
                name, {"total": 0, "strong": 0, "some": 0, "none": 0}
            )
            bucket["total"] += 1
            bucket[rating] += 1

    results: List[Dict[str, Any]] = []
    for measure, counts in stats.items():
        total = counts["total"]
        helpful = counts["strong"] + counts["some"]
        helpful_rate = round(helpful / total, 2) if total > 0 else 0.0
        summary_text = (
            f"Bei {counts['strong']} von {total} bewerteten Schüben als deutlich entlastend "
            f"und bei {counts['some']} als etwas entlastend dokumentiert."
        )
        results.append(
            {
                "measure": measure,
                "total_rated": total,
                "strong_count": counts["strong"],
                "some_count": counts["some"],
                "none_count": counts["none"],
                "helpful_rate": helpful_rate,
                "summary_text": summary_text,
            }
        )

    results.sort(
        key=lambda row: (-row["strong_count"], -row["helpful_rate"], -row["total_rated"], row["measure"])
    )
    return results


def analyze_pacing_patterns(
    daily_logs: List[Dict[str, Any]],
    min_occurrences: int = 3,
) -> Dict[str, Any]:
    """Prueft korrelativ den Folgetag (t+24h) nach niedriger Energie und moderater/intensiver Belastung."""
    logs_by_date: Dict[date, Dict[str, Any]] = {}
    for entry in daily_logs or []:
        parsed = _parse_iso_date(entry.get("date"))
        if parsed is not None:
            logs_by_date[parsed] = entry

    sorted_dates = sorted(logs_by_date.keys())
    exposed_dates = set()
    exposed_next_logs: List[Dict[str, Any]] = []

    for cur_dt in sorted_dates:
        log = logs_by_date[cur_dt]
        energy = _safe_float(log.get("energy_score"), 5.0)
        intensity = str(log.get("activity_intensity") or "").strip().lower()
        if energy <= 4.0 and intensity in ("moderat", "intensiv"):
            next_dt = cur_dt + timedelta(days=1)
            next_log = logs_by_date.get(next_dt)
            if next_log is not None and next_dt not in exposed_dates:
                exposed_dates.add(next_dt)
                exposed_next_logs.append(next_log)

    n_count = len(exposed_next_logs)
    if n_count < min_occurrences:
        return {
            "has_pattern": False,
            "n": n_count,
            "min_occurrences": min_occurrences,
            "next_day_avg_pain": None,
            "baseline_avg_pain": None,
            "pain_delta": None,
            "next_day_avg_inflammation": None,
            "baseline_avg_inflammation": None,
            "inflammation_delta": None,
            "neutral_hint": (
                f"Pacing-Spiegel: Bisher {n_count} dokumentierte Tage mit niedriger Energie (<=4) "
                f"und höherer Aktivität inklusive Folgetag (Auswertung ab n={min_occurrences})."
            ),
        }

    baseline_logs = [logs_by_date[d] for d in sorted_dates if d not in exposed_dates]
    if not baseline_logs:
        baseline_logs = [logs_by_date[d] for d in sorted_dates]

    next_pain = round(_mean([_safe_float(x.get("pain_score")) for x in exposed_next_logs]), 2)
    base_pain = round(_mean([_safe_float(x.get("pain_score")) for x in baseline_logs]), 2)
    next_infl = round(
        _mean([_safe_float(x.get("inflammation_score")) for x in exposed_next_logs]), 2
    )
    base_infl = round(_mean([_safe_float(x.get("inflammation_score")) for x in baseline_logs]), 2)

    pain_delta = round(next_pain - base_pain, 2)
    infl_delta = round(next_infl - base_infl, 2)
    neutral_hint = (
        f"Pacing-Spiegel (t+24h): Nach Tagen mit niedriger Energie (<=4/10) und moderater/intensiver "
        f"Aktivität lag am Folgetag dein Schmerzscore im Schnitt {pain_delta:+.1f} Punkte und dein "
        f"Entzündungsscore {infl_delta:+.1f} Punkte im Vergleich zur übrigen Baseline (n={n_count} Tage)."
    )

    return {
        "has_pattern": True,
        "n": n_count,
        "min_occurrences": min_occurrences,
        "next_day_avg_pain": next_pain,
        "baseline_avg_pain": base_pain,
        "pain_delta": pain_delta,
        "next_day_avg_inflammation": next_infl,
        "baseline_avg_inflammation": base_infl,
        "inflammation_delta": infl_delta,
        "neutral_hint": neutral_hint,
    }


ALTERNATIVE_CATALOG: Dict[str, Dict[str, Any]] = {
    "kaffee": {
        "keywords": ("kaffee", "coffee", "espresso", "koffein"),
        "alternatives": {
            "de": ["Lupinenkaffee", "Mild gebrühter Matcha mit Haferdrink", "Zichorien- oder Kräuteraufguss"],
            "en": ["Lupin coffee", "Mild matcha with oat drink", "Roasted chicory or herbal infusion"],
            "it": ["Caffe di lupini", "Matcha leggero con bevanda d'avena", "Infuso di cicoria o tisana"],
        },
        "experiment": {
            "de": "7-Tage-Beobachtung: Kaffee nach dem Frühstück testen oder vorübergehend durch Lupinenkaffee ersetzen.",
            "en": "7-day observation: Try coffee after breakfast or swap temporarily for lupin coffee.",
            "it": "Osservazione 7 giorni: prova il caffe dopo colazione o sostituiscilo con caffe di lupini.",
        },
    },
    "gluten": {
        "keywords": ("glutenhaltig", "gluten", "weizen", "brot", "wheat", "pasta"),
        "alternatives": {
            "de": ["Haferflocken (glutenfrei)", "Buchweizen- oder Quinoa-Porridge", "Reis- oder Hirsegerichte"],
            "en": ["Gluten-free rolled oats", "Buckwheat or quinoa porridge", "Warm rice or millet bowls"],
            "it": ["Fiocchi d'avena senza glutine", "Porridge di grano saraceno o quinoa", "Piatti caldi di riso o miglio"],
        },
        "experiment": {
            "de": "14-Tage-Selbst-Experiment: Weizen- und Gluten-Pausen im Tagebuch mit deinem Bauchgefühl vergleichen.",
            "en": "14-day self-experiment: Compare wheat-free days with your digestive notes.",
            "it": "Esperimento 14 giorni: confronta i giorni senza grano con i tuoi appunti digestivi.",
        },
    },
    "zucker": {
        "keywords": ("zuckerreich", "zucker", "süß", "fertigsnacks", "sugar"),
        "alternatives": {
            "de": ["Warme Beeren mit Nussmus", "Datteln mit Mandelmus", "Ungesüßter Kräutertee mit Zimt"],
            "en": ["Warm berries with nut butter", "Dates with almond butter", "Cinnamon herbal tea"],
            "it": ["Frutti di bosco caldi con crema di mandorle", "Datteri con crema di noci", "Tisana alla cannella"],
        },
        "experiment": {
            "de": "7-Tage-Beobachtung: Nachmittags-Snacks auf komplexe Kohlenhydrate und Protein umstellen.",
            "en": "7-day observation: Pair afternoon snacks with protein and slow-release carbs.",
            "it": "Osservazione 7 giorni: abbina gli spuntini pomeridiani a proteine e fibre.",
        },
    },
    "milch": {
        "keywords": ("milch", "laktose", "sahne", "käse", "dairy"),
        "alternatives": {
            "de": ["Ungerösteter Haferdrink", "Kokos- oder Mandeljoghurt", "Gekochte, milde Suppen ohne Sahne"],
            "en": ["Plain oat drink", "Coconut or almond yogurt", "Mild broth-based warm soups"],
            "it": ["Bevanda d'avena semplice", "Yogurt di cocco o mandorla", "Zuppe calde leggere con brodo"],
        },
        "experiment": {
            "de": "7-Tage-Beobachtung: Pflanzliche Alternativen im Morgengetränk testen und Verdauung notieren.",
            "en": "7-day observation: Try plant-based milk alternatives and log digestive comfort.",
            "it": "Osservazione 7 giorni: prova alternative vegetali e annota la digestione.",
        },
    },
    "hiit": {
        "keywords": ("hiit", "intensiv", "sprint"),
        "alternatives": {
            "de": ["Langsames Lagree / Controlled Low-Impact", "Sanftes Yin-Yoga", "Spaziergang mit Zwerchfell-Atmung"],
            "en": ["Slow-burn Lagree / low-impact core", "Restorative yoga", "Gentle walk with diaphragmatic breathing"],
            "it": ["Lagree lento / low-impact controllato", "Yoga ristorativo", "Passeggiata con respirazione diaframmatica"],
        },
        "experiment": {
            "de": "Zyklus-Check: Intensives Training eher in Follikel-/Ovulationsphase legen und in der Lutealphase auf Low-Impact wechseln.",
            "en": "Cycle check: Schedule higher effort in follicular days and switch to low-impact in the luteal phase.",
            "it": "Verifica ciclo: sposta gli sforzi intensi nella fase follicolare e scegli low-impact in fase luteale.",
        },
    },
}


def suggest_neutral_alternatives(
    correlations: List[Dict[str, Any]],
    ampel_items: List[Dict[str, Any]],
    lang: str = "de",
) -> List[Dict[str, Any]]:
    """Erstellt rein beschreibende Beobachtungshinweise mit unverbindlichen Alternativen-Ideen."""
    norm_lang = lang if lang in ("en", "de", "it") else "de"
    suggestions: List[Dict[str, Any]] = []
    seen_groups = set()

    def match_group(text: str) -> Optional[str]:
        low = text.lower()
        for group_key, meta in ALTERNATIVE_CATALOG.items():
            if any(kw in low for kw in meta["keywords"]):
                return group_key
        return None

    for corr in correlations or []:
        tag = str(corr.get("tag") or "").strip()
        if not tag:
            continue
        p_delta = _safe_float(corr.get("pain_delta"))
        i_delta = _safe_float(corr.get("inflammation_delta"))
        gut_rate = _safe_float(corr.get("gut_unruhig_rate"))
        if p_delta < 1.0 and i_delta < 1.0 and gut_rate < 0.5:
            continue

        group_key = match_group(tag)
        if not group_key or group_key in seen_groups:
            continue
        seen_groups.add(group_key)
        meta = ALTERNATIVE_CATALOG[group_key]
        n_val = int(corr.get("n") or 0)
        offset_label = str(corr.get("offset_label") or "t+24h")

        if norm_lang == "en":
            obs = (
                f"Observation: After '{tag}' ({offset_label}), pain averaged {p_delta:+.1f} and "
                f"inflammation {i_delta:+.1f} vs. baseline (n={n_val})."
            )
        elif norm_lang == "it":
            obs = (
                f"Osservazione: Dopo '{tag}' ({offset_label}), dolore {p_delta:+.1f} e "
                f"infiammazione {i_delta:+.1f} rispetto alla base (n={n_val})."
            )
        else:
            obs = (
                f"Beobachtung: Nach '{tag}' ({offset_label}) lagen Schmerz {p_delta:+.1f} und "
                f"Entzündung {i_delta:+.1f} gegenüber deiner Baseline (n={n_val} Einträge)."
            )

        suggestions.append(
            {
                "trigger": tag,
                "group": group_key,
                "observation": obs,
                "alternatives": list(meta["alternatives"][norm_lang]),
                "experiment_idea": meta["experiment"][norm_lang],
            }
        )

    for item in ampel_items or []:
        if str(item.get("status") or "").lower() != "red":
            continue
        name = str(item.get("name") or "").strip()
        if not name:
            continue
        group_key = match_group(name)
        if not group_key or group_key in seen_groups:
            continue
        seen_groups.add(group_key)
        meta = ALTERNATIVE_CATALOG[group_key]
        if norm_lang == "en":
            obs = f"Marked on your red traffic light list: '{name}'."
        elif norm_lang == "it":
            obs = f"Segnalato nella tua lista rossa personale: '{name}'."
        else:
            obs = f"Auf deiner roten Ampel-Liste notiert: '{name}'."
        suggestions.append(
            {
                "trigger": name,
                "group": group_key,
                "observation": obs,
                "alternatives": list(meta["alternatives"][norm_lang]),
                "experiment_idea": meta["experiment"][norm_lang],
            }
        )

    return suggestions


def select_contextual_knowledge_cards(
    cards: List[Dict[str, Any]],
    daily_logs: List[Dict[str, Any]],
    lab_entries: List[Dict[str, Any]],
    cycle_stats: Dict[str, Any],
    correlations: Optional[List[Dict[str, Any]]] = None,
    limit: int = 3,
) -> List[Dict[str, Any]]:
    """Waehlt kontextbezogen die passendsten Wissenskarten anhand von Zyklus, Logs und Laborwerten aus."""
    active_cards = [c for c in (cards or []) if isinstance(c, dict) and not c.get("is_archived")]
    if not active_cards:
        return []

    current_phase = str((cycle_stats or {}).get("current_phase") or "").strip().lower()

    sorted_logs = sorted(
        [x for x in (daily_logs or []) if _parse_iso_date(x.get("date")) is not None],
        key=lambda x: str(x.get("date")),
    )
    recent_7 = sorted_logs[-7:]
    recent_3 = sorted_logs[-3:]

    recent_tags = set()
    for log in recent_7:
        for t in _extract_tags(log):
            recent_tags.add(t)
        if str(log.get("digestion_score") or "").strip().lower() == "unruhig":
            recent_tags.add("unruhig")

    for corr in (correlations or [])[:5]:
        if _safe_float(corr.get("pain_delta")) >= 1.0 or _safe_float(corr.get("inflammation_delta")) >= 1.0:
            recent_tags.add(str(corr.get("tag") or "").lower())

    recent_metrics: Dict[str, float] = {}
    if recent_3:
        for key in ("pain_score", "inflammation_score", "energy_score", "sleep_score", "mood_score", "digestion_intensity"):
            vals = [
                float(x[key])
                for x in recent_3
                if x.get(key) is not None and not isinstance(x.get(key), bool)
            ]
            if vals:
                recent_metrics[key] = _mean(vals)

    # Juengster Laborwert pro Parameter (kleingeschrieben)
    latest_labs: Dict[str, float] = {}
    sorted_labs = sorted(
        [l for l in (lab_entries or []) if isinstance(l, dict) and l.get("parameter")],
        key=lambda l: str(l.get("date") or ""),
    )
    for lab in sorted_labs:
        param = str(lab.get("parameter") or "").strip().lower()
        try:
            latest_labs[param] = float(lab.get("value"))
        except (TypeError, ValueError):
            continue

    scored: List[Tuple[int, Dict[str, Any]]] = []
    for card in active_cards:
        triggers = card.get("context_triggers") or {}
        if not isinstance(triggers, dict):
            triggers = {}
        score = 0
        reasons: List[str] = []

        # 1. Zyklusphase (+3)
        trig_phases = [str(p).strip().lower() for p in (triggers.get("cycle_phases") or [])]
        if current_phase and current_phase in trig_phases:
            score += 3
            reasons.append(PHASE_LABELS_DE.get(current_phase, current_phase))

        # 2. Laborbedingungen (+3)
        for cond in triggers.get("lab_conditions") or []:
            if not isinstance(cond, dict):
                continue
            param = str(cond.get("parameter") or "").strip().lower()
            op = str(cond.get("op") or "").strip().lower()
            threshold = _safe_float(cond.get("value"), 0.0)
            if param in latest_labs:
                val = latest_labs[param]
                matched = (
                    (op == "lt" and val < threshold)
                    or (op == "lte" and val <= threshold)
                    or (op == "gt" and val > threshold)
                    or (op == "gte" and val >= threshold)
                )
                if matched:
                    score += 3
                    reasons.append(f"Labor: {cond.get('parameter')} ({val:g})")

        # 3. Tags aus den letzten 7 Tagen (+2 pro Treffer, max +4)
        trig_tags = [str(t).strip().lower() for t in (triggers.get("tags") or [])]
        matched_tags = [t for t in trig_tags if t in recent_tags]
        if matched_tags:
            score += min(4, 2 * len(matched_tags))
            reasons.append(f"Tagebuch: {', '.join(matched_tags[:2])}")

        # 4. Metrik-Schwellen aus den letzten 3 Tagen (+2)
        for cond in triggers.get("metric_conditions") or []:
            if not isinstance(cond, dict):
                continue
            metric = str(cond.get("metric") or "").strip()
            op = str(cond.get("op") or "").strip().lower()
            threshold = _safe_float(cond.get("value"), 0.0)
            if metric in recent_metrics:
                val = recent_metrics[metric]
                matched = (
                    (op == "lt" and val < threshold)
                    or (op == "lte" and val <= threshold)
                    or (op == "gt" and val > threshold)
                    or (op == "gte" and val >= threshold)
                )
                if matched:
                    score += 2
                    reasons.append(f"Verlauf: {metric.replace('_score', '')}")

        enriched = dict(card)
        enriched["relevance_score"] = score
        enriched["match_reasons"] = reasons
        scored.append((score, enriched))

    scored.sort(key=lambda pair: (-pair[0], str(pair[1].get("id") or "")))
    return [pair[1] for pair in scored[: max(1, int(limit))]]


def _extract_red_ampel_keywords(ampel_items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    red_entries: List[Dict[str, Any]] = []
    for item in ampel_items or []:
        if not isinstance(item, dict) or str(item.get("status") or "").lower() != "red":
            continue
        name = str(item.get("name") or "").strip()
        if not name:
            continue
        tokens = [
            tok.strip(".,;:()").lower()
            for tok in name.replace("-", " ").split()
            if len(tok.strip(".,;:()")) >= 4
        ]
        # Typische Stammwoerter fuer bessere Erkennung (z. B. glutenhaltig <-> gluten/weizen)
        extra_tokens = []
        low_name = name.lower()
        if "gluten" in low_name or "brot" in low_name or "weizen" in low_name:
            extra_tokens.extend(["gluten", "glutenhaltig", "weizen", "dinkel"])
        if "kaffee" in low_name:
            extra_tokens.extend(["kaffee", "coffee", "koffein"])
        if "fertig" in low_name or "zucker" in low_name:
            extra_tokens.extend(["zucker", "fertig", "zuckerreich"])
        red_entries.append(
            {
                "name": name,
                "keywords": list(dict.fromkeys([low_name] + tokens + extra_tokens)),
            }
        )
    return red_entries


def filter_and_annotate_recipes(
    recipes: List[Dict[str, Any]],
    ampel_items: List[Dict[str, Any]],
    current_phase: Optional[str] = None,
    hide_red_conflicts: bool = False,
) -> List[Dict[str, Any]]:
    """Gleicht Rezepte gegen rote Ampel-Eintraege ab und markiert passende Zyklusphasen."""
    red_entries = _extract_red_ampel_keywords(ampel_items)
    norm_phase = str(current_phase or "").strip().lower()
    annotated: List[Dict[str, Any]] = []

    for recipe in recipes or []:
        if not isinstance(recipe, dict):
            continue
        searchable_parts = [
            str(recipe.get("title") or "").lower(),
            str(recipe.get("notes") or "").lower(),
            " ".join(str(x).lower() for x in (recipe.get("ingredients") or [])),
            " ".join(str(x).lower() for x in (recipe.get("trigger_tags") or [])),
        ]
        haystack = " ".join(searchable_parts)

        conflicts: List[str] = []
        for red in red_entries:
            if any(kw in haystack for kw in red["keywords"]):
                conflicts.append(red["name"])

        ampel_status = "red_conflict" if conflicts else "compatible"
        if hide_red_conflicts and ampel_status == "red_conflict":
            continue

        phases = [str(p).strip().lower() for p in (recipe.get("cycle_phases") or [])]
        phase_match = (not norm_phase) or ("all" in phases) or (norm_phase in phases)

        row = dict(recipe)
        row["ampel_status"] = ampel_status
        row["conflicting_ampel_items"] = conflicts
        row["phase_match"] = phase_match
        annotated.append(row)

    annotated.sort(
        key=lambda r: (
            0 if r["ampel_status"] == "compatible" else 1,
            0 if r["phase_match"] else 1,
            -(_safe_int(r.get("protein_g"), 0) if r.get("protein_g") is not None else 0),
            str(r.get("title") or ""),
        )
    )
    return annotated


def recommend_phase_training(
    sessions: List[Dict[str, Any]],
    cycle_stats: Dict[str, Any],
    latest_log: Optional[Dict[str, Any]] = None,
    pacing_summary: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Waehlt Low-Impact/Lagree-Sessions passend zur Zyklusphase inkl. automatischem Pacing-Schutz."""
    current_phase = str((cycle_stats or {}).get("current_phase") or "follicular").strip().lower()
    pain = _safe_float((latest_log or {}).get("pain_score"), 0.0)
    infl = _safe_float((latest_log or {}).get("inflammation_score"), 0.0)
    energy = _safe_float((latest_log or {}).get("energy_score"), 6.0) if latest_log else 6.0

    safety_downgrade = pain >= 7.0 or infl >= 7.0 or energy <= 4.0
    target_phase = "flare_restorative" if safety_downgrade else current_phase

    all_sessions = [dict(s) for s in (sessions or []) if isinstance(s, dict)]
    primary = [
        s
        for s in all_sessions
        if str(s.get("phase") or "").strip().lower() == target_phase
    ]
    if not primary and safety_downgrade:
        primary = [
            s
            for s in all_sessions
            if str(s.get("intensity") or "").strip().lower() == "restorative"
        ]
    if not primary:
        primary = all_sessions[:2]

    if safety_downgrade:
        reason = (
            "Sanfter Pacing-Modus aktiv: Auf Basis deiner aktuellen Schmerz-, Entzündungs- "
            "oder Energiewerte stehen heute ruhige, entlastende Restorative-Einheiten im Vordergrund."
        )
    elif pacing_summary and pacing_summary.get("has_pattern") and _safe_float(pacing_summary.get("pain_delta")) >= 1.5:
        reason = (
            f"Angepasst an {PHASE_LABELS_DE.get(current_phase, current_phase)}: "
            "Dein Pacing-Spiegel zeigt sensiblere Folgetage nach hoher Belastung. Fokus auf kontrolliertes Low-Impact."
        )
    else:
        reason = (
            f"Passend zur aktuellen Phase ({PHASE_LABELS_DE.get(current_phase, current_phase)}): "
            "Gelenkschonende Low-Impact- und Lagree-inspirierte Bewegung im eigenen Tempo."
        )

    return {
        "current_phase": current_phase,
        "target_phase": target_phase,
        "safety_downgrade": safety_downgrade,
        "reason": reason,
        "recommended_sessions": primary,
        "all_sessions": all_sessions,
    }
