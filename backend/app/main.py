"""FastAPI REST-API und Static-File-Auslieferung fuer die Endo-App."""
from __future__ import annotations

import os
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

from fastapi import Body, FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, field_validator

from .logic import (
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
from .storage import RevisionConflictError, StorageCorruptedError, StorageEngine

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
DOCS_DIR = ROOT_DIR / "docs"

app = FastAPI(
    title="Endo-App API",
    description="Single-User Selbsthilfe- und Tracking-API (kein Medizinprodukt).",
    version="1.0.0",
)


def get_storage(request: Optional[Request] = None) -> StorageEngine:
    """Liefert die konfigurierte StorageEngine (Test-Override oder DATA_FILE Env)."""
    if request is not None:
        state_storage = getattr(request.app.state, "storage", None)
        if state_storage is not None:
            return state_storage
    state_storage = getattr(app.state, "storage", None)
    if state_storage is not None:
        return state_storage
    return StorageEngine(os.environ.get("DATA_FILE", str(ROOT_DIR / "data" / "data.json")))


@app.exception_handler(RevisionConflictError)
async def revision_conflict_handler(_: Request, exc: RevisionConflictError) -> JSONResponse:
    return JSONResponse(
        status_code=409,
        content={
            "detail": str(exc),
            "expected_revision": exc.expected_revision,
            "current_revision": exc.current_revision,
        },
    )


@app.exception_handler(StorageCorruptedError)
async def storage_corrupted_handler(_: Request, exc: StorageCorruptedError) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={
            "detail": exc.message,
            "latest_backup": exc.latest_backup,
        },
    )


class DailyLogPayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: Optional[str] = None
    date: str
    cycle_day: int = Field(default=1, ge=1, le=60)
    cycle_phase: Optional[str] = None
    pain_score: int = Field(default=0, ge=0, le=10)
    inflammation_score: int = Field(default=0, ge=0, le=10)
    energy_score: int = Field(default=5, ge=0, le=10)
    nutrition_tags: List[str] = Field(default_factory=list)
    nutrition_note: str = ""
    activity_type: str = ""
    activity_intensity: str = "none"
    digestion_score: str = "normal"
    digestion_tags: List[str] = Field(default_factory=list)
    wellbeing_note: str = ""
    general_note: str = ""
    mood_score: Optional[int] = Field(default=None, ge=0, le=10)
    mood_tags: List[str] = Field(default_factory=list)
    sleep_score: Optional[int] = Field(default=None, ge=0, le=10)
    sleep_hours: Optional[float] = Field(default=None, ge=0, le=24)
    digestion_intensity: Optional[int] = Field(default=None, ge=0, le=10)
    food_items: List[str] = Field(default_factory=list)
    food_reaction: str = ""
    custom_values: Dict[str, Any] = Field(default_factory=dict)


class FlareUpPayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: Optional[str] = None
    start_timestamp: str
    end_timestamp: Optional[str] = None
    initial_pain_score: int = Field(default=5, ge=0, le=10)
    peak_pain_score: int = Field(default=5, ge=0, le=10)
    body_locations: List[str] = Field(default_factory=list)
    applied_measures: List[str] = Field(default_factory=list)
    notes: str = ""


class ExperimentPayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: Optional[str] = None
    title: str
    target_hypothesis: str = ""
    start_date: str
    end_date: Optional[str] = None
    status: str = "active"
    baseline_metrics: Dict[str, float] = Field(default_factory=dict)
    experiment_metrics: Dict[str, float] = Field(default_factory=dict)


class LabEntryPayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: Optional[str] = None
    date: str
    parameter: str
    value: float
    unit: str = ""
    reference_range: str = ""
    notes: str = ""


class AmpelItemPayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: Optional[str] = None
    category: str = "nutrition"
    name: str
    status: str = Field(default="green", pattern="^(green|yellow|red)$")
    notes: str = ""


class MedicalNotePayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: Optional[str] = None
    date: str
    doctor_type: str
    summary: str
    file_ref: Optional[str] = None


def _validate_http_url(value: str, field_name: str, allow_empty: bool = True) -> str:
    cleaned = (value or "").strip()
    if not cleaned:
        if allow_empty:
            return ""
        raise ValueError(f"{field_name} darf nicht leer sein.")
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        raise ValueError(f"{field_name} muss eine gueltige http- oder https-URL sein.")
    return cleaned


class QuestionPayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: Optional[str] = None
    created_date: str
    question: str
    is_resolved: bool = False
    source_card_id: Optional[str] = None
    category: Optional[str] = None


class AppointmentProfilePayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: Optional[str] = None
    service_name: str
    zip_code: str
    radius_km: int = Field(default=15, ge=1, le=200)
    booking_url: str = ""
    active: bool = True

    @field_validator("booking_url")
    @classmethod
    def validate_booking_url(cls, value: str) -> str:
        return _validate_http_url(value, "booking_url", allow_empty=True)


class FlareRecipePayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: Optional[str] = None
    title: str = Field(min_length=1, max_length=140)
    prep_minutes: int = Field(default=5, ge=1, le=120)
    cycle_phase_hint: str = Field(default="alle", max_length=40)
    notes: str = Field(default="", max_length=500)
    protein_g: Optional[int] = Field(default=None, ge=0, le=200)
    ingredients: List[str] = Field(default_factory=list)
    trigger_tags: List[str] = Field(default_factory=list)
    cycle_phases: List[str] = Field(default_factory=list)
    gut_friendly: bool = True
    i18n: Dict[str, Any] = Field(default_factory=dict)


class KnowledgeCardPayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: Optional[str] = None
    category: str = Field(
        pattern="^(cycle|gut|nutrition|movement|labs|pain|mind|doctor_visit)$"
    )
    title: str = Field(min_length=1, max_length=200)
    summary: str = Field(min_length=1, max_length=1500)
    doctor_question_prompt: str = Field(default="", max_length=400)
    source_label: str = Field(min_length=1, max_length=240)
    source_url: str = Field(min_length=8, max_length=500)
    version: str = Field(default="1.0", max_length=30)
    last_reviewed_at: str = Field(default="", max_length=30)
    context_triggers: Dict[str, Any] = Field(default_factory=dict)
    i18n: Dict[str, Any] = Field(default_factory=dict)
    is_archived: bool = False

    @field_validator("source_url")
    @classmethod
    def validate_source_url(cls, value: str) -> str:
        return _validate_http_url(value, "source_url", allow_empty=False)


class KnowledgeBatchImportPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cards: List[KnowledgeCardPayload]


class TrainingSessionPayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: Optional[str] = None
    title: str = Field(min_length=1, max_length=160)
    phase: str = Field(
        default="follicular",
        pattern="^(menstruation|follicular|ovulation|luteal|flare_restorative)$",
    )
    style: str = Field(default="lagree_low_impact", max_length=80)
    intensity: str = Field(default="mild", pattern="^(restorative|mild|moderat)$")
    duration_min: int = Field(default=20, ge=5, le=120)
    focus_area: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=600)
    max_pain_threshold: int = Field(default=6, ge=0, le=10)
    min_energy_threshold: int = Field(default=4, ge=0, le=10)
    i18n: Dict[str, Any] = Field(default_factory=dict)


class SettingsUpdatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cycle_average_length: Optional[int] = Field(default=None, ge=15, le=60)
    theme_mode: Optional[str] = Field(default=None, pattern="^(light|dark)$")
    language: Optional[str] = Field(default=None, pattern="^(en|de|it)$")
    pin_enabled: Optional[bool] = None
    pin_hash: Optional[str] = Field(default=None, max_length=256)
    custom_fields: Optional[List[Dict[str, Any]]] = None
    study_radar: Optional[Dict[str, Any]] = None


def _upsert_by_id(items: List[Dict[str, Any]], new_item: Dict[str, Any], prefix: str) -> Dict[str, Any]:
    item = dict(new_item)
    if not item.get("id"):
        item["id"] = f"{prefix}_{uuid.uuid4().hex[:10]}"
    for idx, existing in enumerate(items):
        if existing.get("id") == item["id"]:
            items[idx] = item
            return item
    items.append(item)
    return item


def _delete_by_id(items: List[Dict[str, Any]], item_id: str) -> bool:
    for idx, existing in enumerate(items):
        if existing.get("id") == item_id:
            items.pop(idx)
            return True
    return False


@app.get("/api/health")
def health_check(request: Request) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    has_data = any(
        bool(state.get(col))
        for col in ("daily_logs", "flare_ups", "self_experiments", "lab_entries")
    )
    return {
        "status": "ok",
        "version": state.get("version", "1.0.0"),
        "revision": state.get("revision", 0),
        "has_data": has_data,
        "data_file": str(storage.data_path),
        "backups": storage.list_backups(),
    }


# --- Daily Logs ---
@app.get("/api/logs")
def list_logs(request: Request) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    logs = sorted(state.get("daily_logs", []), key=lambda item: item.get("date", ""))
    return {"items": logs, "revision": state.get("revision", 0)}


@app.post("/api/logs")
def upsert_log(
    request: Request,
    payload: DailyLogPayload,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    avg_len = int(state.get("settings", {}).get("cycle_average_length", 28))

    item = payload.model_dump()
    if not item.get("id"):
        item["id"] = f"log_{item['date']}"
    if not item.get("cycle_phase"):
        item["cycle_phase"] = determine_cycle_phase(item["cycle_day"], avg_len)

    logs = state.setdefault("daily_logs", [])
    # Auch nach Datum deduplizieren, falls das gleiche Datum ohne ID gepostet wird
    replaced = False
    for idx, existing in enumerate(logs):
        if existing.get("id") == item["id"] or existing.get("date") == item["date"]:
            logs[idx] = item
            replaced = True
            break
    if not replaced:
        logs.append(item)

    saved = storage.save(state, if_revision=if_revision)
    return {"item": item, "revision": saved["revision"]}


@app.delete("/api/logs/{log_id}")
def delete_log(
    request: Request,
    log_id: str,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    if not _delete_by_id(state.setdefault("daily_logs", []), log_id):
        raise HTTPException(status_code=404, detail=f"Log '{log_id}' nicht gefunden.")
    saved = storage.save(state, if_revision=if_revision)
    return {"deleted_id": log_id, "revision": saved["revision"]}


# --- Flare-Ups ---
@app.get("/api/flares")
def list_flares(request: Request) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    flares = sorted(
        state.get("flare_ups", []),
        key=lambda item: item.get("start_timestamp", ""),
        reverse=True,
    )
    return {"items": flares, "revision": state.get("revision", 0)}


@app.post("/api/flares")
def upsert_flare(
    request: Request,
    payload: FlareUpPayload,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    item = _upsert_by_id(state.setdefault("flare_ups", []), payload.model_dump(), "flare")
    saved = storage.save(state, if_revision=if_revision)
    return {"item": item, "revision": saved["revision"]}


@app.delete("/api/flares/{flare_id}")
def delete_flare(
    request: Request,
    flare_id: str,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    if not _delete_by_id(state.setdefault("flare_ups", []), flare_id):
        raise HTTPException(status_code=404, detail=f"Flare-Up '{flare_id}' nicht gefunden.")
    saved = storage.save(state, if_revision=if_revision)
    return {"deleted_id": flare_id, "revision": saved["revision"]}


# --- Selbst-Experimente ---
@app.get("/api/experiments")
def list_experiments(request: Request) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    logs = state.get("daily_logs", [])
    evaluated = [evaluate_experiment(exp, logs) for exp in state.get("self_experiments", [])]
    return {"items": evaluated, "revision": state.get("revision", 0)}


@app.post("/api/experiments")
def upsert_experiment(
    request: Request,
    payload: ExperimentPayload,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    raw_item = _upsert_by_id(state.setdefault("self_experiments", []), payload.model_dump(), "exp")
    evaluated = evaluate_experiment(raw_item, state.get("daily_logs", []))
    raw_item["baseline_metrics"] = evaluated.get("baseline_metrics", {})
    raw_item["experiment_metrics"] = evaluated.get("experiment_metrics", {})
    saved = storage.save(state, if_revision=if_revision)
    return {"item": evaluated, "revision": saved["revision"]}


@app.delete("/api/experiments/{exp_id}")
def delete_experiment(
    request: Request,
    exp_id: str,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    if not _delete_by_id(state.setdefault("self_experiments", []), exp_id):
        raise HTTPException(status_code=404, detail=f"Experiment '{exp_id}' nicht gefunden.")
    saved = storage.save(state, if_revision=if_revision)
    return {"deleted_id": exp_id, "revision": saved["revision"]}


# --- Laborwerte ---
@app.get("/api/labs")
def list_labs(request: Request) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    labs = sorted(state.get("lab_entries", []), key=lambda item: item.get("date", ""))
    return {"items": labs, "revision": state.get("revision", 0)}


@app.post("/api/labs")
def upsert_lab(
    request: Request,
    payload: LabEntryPayload,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    item = _upsert_by_id(state.setdefault("lab_entries", []), payload.model_dump(), "lab")
    saved = storage.save(state, if_revision=if_revision)
    return {"item": item, "revision": saved["revision"]}


@app.delete("/api/labs/{lab_id}")
def delete_lab(
    request: Request,
    lab_id: str,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    if not _delete_by_id(state.setdefault("lab_entries", []), lab_id):
        raise HTTPException(status_code=404, detail=f"Laborwert '{lab_id}' nicht gefunden.")
    saved = storage.save(state, if_revision=if_revision)
    return {"deleted_id": lab_id, "revision": saved["revision"]}


# --- Ampel-Liste ---
@app.get("/api/ampel")
def list_ampel(request: Request) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    return {"items": state.get("ampel_items", []), "revision": state.get("revision", 0)}


@app.post("/api/ampel")
def upsert_ampel(
    request: Request,
    payload: AmpelItemPayload,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    item = _upsert_by_id(state.setdefault("ampel_items", []), payload.model_dump(), "amp")
    saved = storage.save(state, if_revision=if_revision)
    return {"item": item, "revision": saved["revision"]}


@app.delete("/api/ampel/{item_id}")
def delete_ampel(
    request: Request,
    item_id: str,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    if not _delete_by_id(state.setdefault("ampel_items", []), item_id):
        raise HTTPException(status_code=404, detail=f"Ampel-Eintrag '{item_id}' nicht gefunden.")
    saved = storage.save(state, if_revision=if_revision)
    return {"deleted_id": item_id, "revision": saved["revision"]}


# --- Befunde & Arztbriefe ---
@app.get("/api/medical-notes")
def list_medical_notes(request: Request) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    notes = sorted(
        state.get("medical_notes", []),
        key=lambda item: item.get("date", ""),
        reverse=True,
    )
    return {"items": notes, "revision": state.get("revision", 0)}


@app.post("/api/medical-notes")
def upsert_medical_note(
    request: Request,
    payload: MedicalNotePayload,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    item = _upsert_by_id(state.setdefault("medical_notes", []), payload.model_dump(), "doc")
    saved = storage.save(state, if_revision=if_revision)
    return {"item": item, "revision": saved["revision"]}


@app.delete("/api/medical-notes/{note_id}")
def delete_medical_note(
    request: Request,
    note_id: str,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    if not _delete_by_id(state.setdefault("medical_notes", []), note_id):
        raise HTTPException(status_code=404, detail=f"Befund '{note_id}' nicht gefunden.")
    saved = storage.save(state, if_revision=if_revision)
    return {"deleted_id": note_id, "revision": saved["revision"]}


# --- Offene Fragen fuer Arztbesuche ---
@app.get("/api/questions")
def list_questions(request: Request) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    return {"items": state.get("doctor_questions", []), "revision": state.get("revision", 0)}


@app.post("/api/questions")
def upsert_question(
    request: Request,
    payload: QuestionPayload,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    item = _upsert_by_id(state.setdefault("doctor_questions", []), payload.model_dump(), "q")
    saved = storage.save(state, if_revision=if_revision)
    return {"item": item, "revision": saved["revision"]}


@app.delete("/api/questions/{question_id}")
def delete_question(
    request: Request,
    question_id: str,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    if not _delete_by_id(state.setdefault("doctor_questions", []), question_id):
        raise HTTPException(status_code=404, detail=f"Frage '{question_id}' nicht gefunden.")
    saved = storage.save(state, if_revision=if_revision)
    return {"deleted_id": question_id, "revision": saved["revision"]}


# --- Studien-Radar ---
@app.get("/api/studies")
def list_studies(request: Request, cluster: Optional[str] = Query(default=None)) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    studies = state.get("studies", [])
    if cluster:
        studies = [s for s in studies if s.get("topic_cluster") == cluster]
    return {"items": studies, "revision": state.get("revision", 0)}


@app.post("/api/studies/{study_id}/bookmark")
def toggle_study_bookmark(
    request: Request,
    study_id: str,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    for study in state.setdefault("studies", []):
        if study.get("id") == study_id or study.get("pmid") == study_id:
            study["is_bookmarked"] = not bool(study.get("is_bookmarked"))
            saved = storage.save(state, if_revision=if_revision)
            return {"item": study, "revision": saved["revision"]}
    raise HTTPException(status_code=404, detail=f"Studie '{study_id}' nicht gefunden.")


# --- Termin-Suchprofile ---
@app.get("/api/appointments")
def list_appointments(request: Request) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    return {"items": state.get("appointment_profiles", []), "revision": state.get("revision", 0)}


@app.post("/api/appointments")
def upsert_appointment(
    request: Request,
    payload: AppointmentProfilePayload,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    item = _upsert_by_id(state.setdefault("appointment_profiles", []), payload.model_dump(), "app_prof")
    saved = storage.save(state, if_revision=if_revision)
    return {"item": item, "revision": saved["revision"]}


@app.delete("/api/appointments/{profile_id}")
def delete_appointment(
    request: Request,
    profile_id: str,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    if not _delete_by_id(state.setdefault("appointment_profiles", []), profile_id):
        raise HTTPException(status_code=404, detail=f"Terminprofil '{profile_id}' nicht gefunden.")
    saved = storage.save(state, if_revision=if_revision)
    return {"deleted_id": profile_id, "revision": saved["revision"]}


# --- Einstellungen ---
@app.get("/api/settings")
def get_settings(request: Request) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    return {"settings": state.get("settings", {}), "revision": state.get("revision", 0)}


@app.put("/api/settings")
def update_settings(
    request: Request,
    payload: SettingsUpdatePayload,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    current_settings = state.setdefault("settings", {})
    patch = payload.model_dump(exclude_none=True)
    current_settings.update(patch)
    saved = storage.save(state, if_revision=if_revision)
    return {"settings": saved["settings"], "revision": saved["revision"]}


# --- 5-Minuten-Schub-Kueche & Adaptive Rezepte ---
@app.get("/api/recipes")
def list_recipes(
    request: Request,
    adaptive: bool = Query(default=False),
    hide_red_conflicts: bool = Query(default=False),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    recipes = state.get("flare_recipes", [])
    if not adaptive and not hide_red_conflicts:
        return {"items": recipes, "revision": state.get("revision", 0)}

    avg_len = int(state.get("settings", {}).get("cycle_average_length", 28))
    cycle_stats = calculate_cycle_stats(state.get("daily_logs", []), cycle_average_length=avg_len)
    annotated = filter_and_annotate_recipes(
        recipes,
        state.get("ampel_items", []),
        current_phase=cycle_stats.get("current_phase"),
        hide_red_conflicts=hide_red_conflicts,
    )
    return {
        "items": annotated,
        "annotated_items": annotated,
        "current_phase": cycle_stats.get("current_phase"),
        "revision": state.get("revision", 0),
    }


@app.post("/api/recipes")
def upsert_recipe(
    request: Request,
    payload: FlareRecipePayload,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    item = _upsert_by_id(state.setdefault("flare_recipes", []), payload.model_dump(), "rec")
    saved = storage.save(state, if_revision=if_revision)
    return {"item": item, "revision": saved["revision"]}


@app.delete("/api/recipes/{recipe_id}")
def delete_recipe(
    request: Request,
    recipe_id: str,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    if not _delete_by_id(state.setdefault("flare_recipes", []), recipe_id):
        raise HTTPException(status_code=404, detail=f"Rezept '{recipe_id}' nicht gefunden.")
    saved = storage.save(state, if_revision=if_revision)
    return {"deleted_id": recipe_id, "revision": saved["revision"]}


# --- Wissens-Hub & Redaktions-CMS ---
@app.get("/api/knowledge")
def list_knowledge_cards(
    request: Request,
    category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    include_archived: bool = Query(default=False),
    contextual: bool = Query(default=False),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    cards = state.get("knowledge_cards", [])

    if not include_archived:
        cards = [c for c in cards if not c.get("is_archived")]
    if category:
        cards = [c for c in cards if c.get("category") == category]
    if search:
        q = search.strip().lower()
        cards = [
            c
            for c in cards
            if q in str(c.get("title") or "").lower()
            or q in str(c.get("summary") or "").lower()
            or q in str(c.get("source_label") or "").lower()
        ]

    payload: Dict[str, Any] = {"items": cards, "revision": state.get("revision", 0)}
    if contextual:
        logs = state.get("daily_logs", [])
        avg_len = int(state.get("settings", {}).get("cycle_average_length", 28))
        cycle_stats = calculate_cycle_stats(logs, cycle_average_length=avg_len)
        correlations = analyze_lag_correlations(logs, min_occurrences=3)
        payload["contextual_items"] = select_contextual_knowledge_cards(
            state.get("knowledge_cards", []),
            logs,
            state.get("lab_entries", []),
            cycle_stats,
            correlations=correlations,
            limit=3,
        )
    return payload


@app.post("/api/knowledge")
def upsert_knowledge_card(
    request: Request,
    payload: KnowledgeCardPayload,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    raw = payload.model_dump()
    if not raw.get("last_reviewed_at"):
        from datetime import date as _date

        raw["last_reviewed_at"] = _date.today().isoformat()
    item = _upsert_by_id(state.setdefault("knowledge_cards", []), raw, "kc")
    saved = storage.save(state, if_revision=if_revision)
    return {"item": item, "revision": saved["revision"]}


@app.post("/api/knowledge/import")
def import_knowledge_cards(
    request: Request,
    payload: KnowledgeBatchImportPayload,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    cards = state.setdefault("knowledge_cards", [])
    imported_count = 0
    for card_model in payload.cards:
        _upsert_by_id(cards, card_model.model_dump(), "kc")
        imported_count += 1
    saved = storage.save(state, if_revision=if_revision)
    return {"imported": imported_count, "total": len(cards), "revision": saved["revision"]}


@app.delete("/api/knowledge/{card_id}")
def delete_knowledge_card(
    request: Request,
    card_id: str,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    if not _delete_by_id(state.setdefault("knowledge_cards", []), card_id):
        raise HTTPException(status_code=404, detail=f"Wissenskarte '{card_id}' nicht gefunden.")
    saved = storage.save(state, if_revision=if_revision)
    return {"deleted_id": card_id, "revision": saved["revision"]}


@app.post("/api/knowledge/{card_id}/adopt-question")
def adopt_card_question(
    request: Request,
    card_id: str,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    card = next((c for c in state.get("knowledge_cards", []) if c.get("id") == card_id), None)
    if card is None:
        raise HTTPException(status_code=404, detail=f"Wissenskarte '{card_id}' nicht gefunden.")

    prompt = str(card.get("doctor_question_prompt") or "").strip()
    if not prompt:
        raise HTTPException(status_code=422, detail="Wissenskarte enthaelt keinen Arztgespraechs-Hinweis.")

    questions = state.setdefault("doctor_questions", [])
    existing = next((q for q in questions if q.get("source_card_id") == card_id), None)
    if existing is not None:
        return {"item": existing, "already_exists": True, "revision": state.get("revision", 0)}

    from datetime import date as _date

    new_question = {
        "id": f"q_kc_{card_id}_{uuid.uuid4().hex[:6]}",
        "created_date": _date.today().isoformat(),
        "question": prompt,
        "is_resolved": False,
        "source_card_id": card_id,
        "category": card.get("category"),
    }
    questions.append(new_question)
    saved = storage.save(state, if_revision=if_revision)
    return {"item": new_question, "already_exists": False, "revision": saved["revision"]}


# --- Phasenbasiertes Training (Low-Impact / Lagree) ---
@app.get("/api/training")
def list_training_sessions(request: Request) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    logs = sorted(state.get("daily_logs", []), key=lambda x: str(x.get("date") or ""))
    avg_len = int(state.get("settings", {}).get("cycle_average_length", 28))
    cycle_stats = calculate_cycle_stats(logs, cycle_average_length=avg_len)
    latest_log = logs[-1] if logs else None
    pacing = analyze_pacing_patterns(logs, min_occurrences=3)
    rec = recommend_phase_training(
        state.get("training_sessions", []),
        cycle_stats,
        latest_log=latest_log,
        pacing_summary=pacing,
    )
    return {
        "items": state.get("training_sessions", []),
        "recommendation": rec,
        "revision": state.get("revision", 0),
    }


@app.post("/api/training")
def upsert_training_session(
    request: Request,
    payload: TrainingSessionPayload,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    item = _upsert_by_id(state.setdefault("training_sessions", []), payload.model_dump(), "tr")
    saved = storage.save(state, if_revision=if_revision)
    return {"item": item, "revision": saved["revision"]}


@app.delete("/api/training/{session_id}")
def delete_training_session(
    request: Request,
    session_id: str,
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    if not _delete_by_id(state.setdefault("training_sessions", []), session_id):
        raise HTTPException(status_code=404, detail=f"Trainings-Session '{session_id}' nicht gefunden.")
    saved = storage.save(state, if_revision=if_revision)
    return {"deleted_id": session_id, "revision": saved["revision"]}


# --- Analyse-Endpunkte ---
@app.get("/api/analysis/correlations")
def analysis_correlations(
    request: Request,
    min_occurrences: int = Query(default=3, ge=1, le=50),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    logs = sorted(state.get("daily_logs", []), key=lambda x: str(x.get("date") or ""))
    flares = state.get("flare_ups", [])
    settings = state.get("settings", {})
    avg_len = int(settings.get("cycle_average_length", 28))
    lang = str(settings.get("language") or "de")
    correlations = analyze_lag_correlations(logs, min_occurrences=min_occurrences)
    cycle_stats = calculate_cycle_stats(logs, cycle_average_length=avg_len)
    pacing_summary = analyze_pacing_patterns(logs, min_occurrences=min_occurrences)
    latest_log = logs[-1] if logs else None
    return {
        "correlations": correlations,
        "cycle_stats": cycle_stats,
        "measure_effectiveness": summarize_measure_effectiveness(flares),
        "pacing_summary": pacing_summary,
        "neutral_alternatives": suggest_neutral_alternatives(
            correlations, state.get("ampel_items", []), lang=lang
        ),
        "contextual_knowledge": select_contextual_knowledge_cards(
            state.get("knowledge_cards", []),
            logs,
            state.get("lab_entries", []),
            cycle_stats,
            correlations=correlations,
            limit=3,
        ),
        "training_recommendation": recommend_phase_training(
            state.get("training_sessions", []),
            cycle_stats,
            latest_log=latest_log,
            pacing_summary=pacing_summary,
        ),
        "disclaimer": "Hinweis: Alle Auswertungen sind rein beschreibende Beobachtungen ohne medizinische Diagnosefunktion.",
    }


@app.get("/api/analysis/heatmap")
def analysis_heatmap(
    request: Request,
    year: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    return {
        "heatmap": get_annual_heatmap_data(state.get("daily_logs", []), year=year),
        "revision": state.get("revision", 0),
    }


@app.get("/api/analysis/cycle")
def analysis_cycle(request: Request) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    avg_len = int(state.get("settings", {}).get("cycle_average_length", 28))
    return calculate_cycle_stats(state.get("daily_logs", []), cycle_average_length=avg_len)


# --- Export & Import ---
@app.get("/api/export")
def export_data(request: Request) -> Dict[str, Any]:
    storage = get_storage(request)
    state = storage.load()
    # PIN-Hash niemals ueber JSON-Exporte ausgeben
    if isinstance(state.get("settings"), dict):
        state["settings"]["pin_hash"] = None
        state["settings"]["pin_enabled"] = False
    return state


@app.post("/api/import")
def import_data(
    request: Request,
    payload: Dict[str, Any] = Body(...),
    if_revision: Optional[int] = Query(default=None),
) -> Dict[str, Any]:
    storage = get_storage(request)
    effective_revision = if_revision
    data_body = payload

    if "data" in payload and isinstance(payload["data"], dict) and "daily_logs" not in payload:
        data_body = payload["data"]
        if effective_revision is None and "if_revision" in payload:
            raw_rev = payload.get("if_revision")
            if raw_rev is not None:
                if isinstance(raw_rev, bool):
                    raise HTTPException(status_code=422, detail="if_revision muss eine Ganzzahl sein.")
                try:
                    effective_revision = int(raw_rev)
                except (TypeError, ValueError) as exc:
                    raise HTTPException(status_code=422, detail="if_revision muss eine Ganzzahl sein.") from exc

    try:
        normalized = StorageEngine.normalize_state(data_body)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    saved = storage.save(normalized, if_revision=effective_revision)
    return {
        "status": "imported",
        "revision": saved["revision"],
        "last_updated": saved["last_updated"],
        "counts": {
            "daily_logs": len(saved.get("daily_logs", [])),
            "flare_ups": len(saved.get("flare_ups", [])),
            "self_experiments": len(saved.get("self_experiments", [])),
            "lab_entries": len(saved.get("lab_entries", [])),
            "knowledge_cards": len(saved.get("knowledge_cards", [])),
            "training_sessions": len(saved.get("training_sessions", [])),
        },
    }


if (DOCS_DIR / "index.html").exists():
    app.mount("/", StaticFiles(directory=str(DOCS_DIR), html=True), name="frontend")
