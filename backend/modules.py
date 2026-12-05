"""Shared APIs for community reports, recycler listings, and impact summaries."""

from __future__ import annotations

import io
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field

from collection_planner import CollectionStore, _read_access, get_store, optional_user, require_admin, require_dispatcher


ROOT = Path(__file__).resolve().parent
EVIDENCE_DIR = Path(os.getenv("COMMUNITY_EVIDENCE_DIR", str(ROOT / "var" / "community-evidence")))
MAX_EVIDENCE_BYTES = 4 * 1024 * 1024
ALLOWED_EVIDENCE_TYPES = {"image/jpeg", "image/png", "image/webp"}
router = APIRouter(prefix="/api/modules", tags=["SortSmart project modules"])


class EnquiryCreate(BaseModel):
    facility_id: str = Field(min_length=1, max_length=64)
    message: str = Field(min_length=10, max_length=2000)
    contact_email: Optional[str] = Field(default=None, max_length=254)


class RecyclerCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    location: str = Field(min_length=2, max_length=160)
    accepted_materials: List[str] = Field(min_length=1, max_length=20)
    services: str = Field(min_length=2, max_length=600)
    contact_email: Optional[str] = Field(default=None, max_length=254)
    website: Optional[str] = Field(default=None, max_length=300)


class RecyclerReview(BaseModel):
    status: str


class ReportReview(BaseModel):
    status: str


def rounded_location(latitude: Optional[float], longitude: Optional[float], consent: bool) -> Optional[Dict[str, float]]:
    """Keep location optional and coarsen browser coordinates to roughly 100 m."""
    if latitude is None and longitude is None:
        return None
    if not consent or latitude is None or longitude is None:
        raise ValueError("Approximate coordinates require explicit location permission.")
    if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
        raise ValueError("Coordinates are outside valid latitude/longitude bounds.")
    return {"latitude": round(latitude, 3), "longitude": round(longitude, 3)}


def completed_collection_summary(collections: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Summarize recorded collection volume without treating it as verified recovery."""
    categories = {"recyclable": 0.0, "organic": 0.0, "general": 0.0}
    completed = [row for row in collections if row.get("status") == "completed"]
    for row in completed:
        category = row.get("category")
        volume = row.get("volume_liters")
        if category in categories and isinstance(volume, (int, float)) and volume >= 0:
            categories[category] += float(volume)
    categories = {key: round(value, 1) for key, value in categories.items()}
    return {
        "completed_collection_count": len(completed),
        "completed_collection_volume_liters": round(sum(categories.values()), 1),
        "volume_by_category_liters": categories,
        "estimated_recovered_kg": None,
        "material_value": None,
        "market_price_source": None,
        "note": "Collection records show collected volume, not verified material recovery. Configure weighed material records and verified local market prices before estimating kilograms or value.",
    }


def carbon_summary(collections: List[Dict[str, Any]]) -> Dict[str, Any]:
    base = completed_collection_summary(collections)
    by_month: Dict[str, Dict[str, float]] = {}
    by_year: Dict[str, Dict[str, float]] = {}
    unattributed = 0
    for row in collections:
        if row.get("status") != "completed":
            continue
        timestamp = row.get("completed_at")
        if not isinstance(timestamp, str):
            unattributed += 1
            continue
        try:
            stamp = datetime.fromisoformat(timestamp.replace("Z", "+00:00"))
        except ValueError:
            unattributed += 1
            continue
        month = stamp.strftime("%Y-%m")
        year = stamp.strftime("%Y")
        volume = row.get("volume_liters")
        if not isinstance(volume, (int, float)) or volume < 0:
            volume = 0
        for period, collection in ((month, by_month), (year, by_year)):
            totals = collection.setdefault(period, {"completed_collections": 0, "volume_liters": 0.0})
            totals["completed_collections"] += 1
            totals["volume_liters"] += float(volume)
    monthly_report = [{"period": period, "completed_collections": int(totals["completed_collections"]), "volume_liters": round(totals["volume_liters"], 1)} for period, totals in sorted(by_month.items())]
    yearly_report = [{"period": period, "completed_collections": int(totals["completed_collections"]), "volume_liters": round(totals["volume_liters"], 1)} for period, totals in sorted(by_year.items())]
    return {
        "completed_collection_count": base["completed_collection_count"],
        "completed_collection_volume_liters": base["completed_collection_volume_liters"],
        "unattributed_completed_count": unattributed,
        "monthly_report": monthly_report,
        "yearly_report": yearly_report,
        "estimated_avoided_emissions_kg_co2e": None,
        "emission_factor_source": None,
        "method": "No carbon conversion is calculated because weighed recovered materials and a verified regional emission-factor source are not configured.",
    }


def _public_facility(row: Dict[str, Any]) -> Dict[str, Any]:
    fields = ("id", "name", "location", "accepted_materials", "services", "contact_email", "website", "verified_at")
    return {key: row.get(key) for key in fields}


@router.get("/recovery-summary")
def recovery_summary(
    user: Optional[Dict[str, Any]] = Depends(optional_user),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    _read_access(user, store)
    return {"data_mode": "simulated" if store.simulated else "connected", **completed_collection_summary(store.list("collections"))}


@router.get("/carbon-summary")
def carbon_impact_summary(
    user: Optional[Dict[str, Any]] = Depends(optional_user),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    _read_access(user, store)
    return {"data_mode": "simulated" if store.simulated else "connected", **carbon_summary(store.list("collections"))}


@router.get("/forecast-readiness")
def forecast_readiness(
    user: Optional[Dict[str, Any]] = Depends(optional_user),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    _read_access(user, store)
    collections = store.list("collections")
    completed = [row for row in collections if row.get("status") == "completed" and row.get("completed_at")]
    return {
        "data_mode": "simulated" if store.simulated else "connected",
        "trained_forecast_model_available": False,
        "available_completed_records": len(completed),
        "forecast": None,
        "message": "No trained waste forecasting model is configured. The available collection history is shown for review; no forecast is generated.",
    }


@router.get("/recyclers")
def list_recyclers(
    q: str = "",
    material: str = "",
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    if len(q) > 120 or len(material) > 60:
        raise HTTPException(status_code=422, detail={"code": "search_too_long", "message": "Search text is too long."})
    rows = [row for row in store.list("recyclers") if row.get("status") == "approved" and row.get("verified") is True]
    if q.strip():
        needle = q.strip().casefold()
        rows = [row for row in rows if needle in " ".join([str(row.get("name", "")), str(row.get("location", "")), str(row.get("services", ""))]).casefold()]
    if material.strip():
        needle = material.strip().casefold()
        rows = [row for row in rows if any(needle == str(value).casefold() for value in row.get("accepted_materials", []))]
    return {"data_mode": "local directory" if store.simulated else "connected directory", "verified_only": True, "facilities": [_public_facility(row) for row in rows]}


@router.post("/recyclers", status_code=201)
def create_recycler(
    body: RecyclerCreate,
    user: Dict[str, Any] = Depends(require_admin),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    materials = [item.strip().lower() for item in body.accepted_materials]
    if any(not re.fullmatch(r"[a-z0-9 -]{2,40}", item) for item in materials):
        raise HTTPException(status_code=422, detail={"code": "invalid_material", "message": "Use plain material names."})
    if body.contact_email and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", body.contact_email):
        raise HTTPException(status_code=422, detail={"code": "invalid_email", "message": "Enter a valid facility email address."})
    if body.website and not body.website.startswith(("https://", "http://")):
        raise HTTPException(status_code=422, detail={"code": "invalid_website", "message": "Facility links must begin with http:// or https://."})
    now = datetime.now(timezone.utc).isoformat()
    fields = body.model_dump() if hasattr(body, "model_dump") else body.dict()
    row = {**fields, "id": str(uuid4()), "accepted_materials": sorted(set(materials)), "status": "pending", "verified": False, "created_at": now, "created_by": user["sub"], "simulated": False}
    store.save("recyclers", row)
    return {"facility": _public_facility(row), "status": row["status"]}


@router.patch("/recyclers/{facility_id}")
def review_recycler(
    facility_id: str,
    body: RecyclerReview,
    user: Dict[str, Any] = Depends(require_admin),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    if body.status not in {"approved", "rejected", "pending"}:
        raise HTTPException(status_code=422, detail={"code": "invalid_status", "message": "Choose pending, approved, or rejected."})
    row = store.get("recyclers", facility_id)
    if row is None:
        raise HTTPException(status_code=404, detail={"code": "facility_not_found", "message": "Facility not found."})
    reviewed_at = datetime.now(timezone.utc).isoformat()
    row.update({"status": body.status, "verified": body.status == "approved", "reviewed_by": user["sub"], "reviewed_at": reviewed_at, "verified_at": reviewed_at if body.status == "approved" else None})
    store.save("recyclers", row)
    return {"facility": _public_facility(row), "status": row["status"]}


@router.get("/recyclers/admin")
def list_recyclers_admin(
    user: Dict[str, Any] = Depends(require_admin),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    return {"facilities": store.list("recyclers")}


@router.post("/recyclers/enquiries", status_code=201)
def create_recycler_enquiry(body: EnquiryCreate, store: CollectionStore = Depends(get_store)) -> Dict[str, Any]:
    facility = store.get("recyclers", body.facility_id)
    if not facility or facility.get("status") != "approved" or facility.get("verified") is not True:
        raise HTTPException(status_code=404, detail={"code": "facility_not_available", "message": "That verified facility is not available."})
    if body.contact_email and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", body.contact_email):
        raise HTTPException(status_code=422, detail={"code": "invalid_email", "message": "Enter a valid email address or leave it blank."})
    record = {"id": str(uuid4()), "facility_id": body.facility_id, "message": body.message.strip(), "contact_email": body.contact_email, "status": "submitted", "created_at": datetime.now(timezone.utc).isoformat(), "simulated": False}
    store.save("recycler_enquiries", record)
    return {"accepted": True, "id": record["id"], "message": "Your enquiry was recorded."}


@router.get("/recyclers/enquiries/admin")
def list_recycler_enquiries(
    user: Dict[str, Any] = Depends(require_admin),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    return {"enquiries": store.list("recycler_enquiries")}


@router.post("/community/reports", status_code=201)
async def submit_community_report(
    category: str = Form(..., min_length=3, max_length=40),
    description: str = Form(..., min_length=10, max_length=1000),
    location_consent: bool = Form(False),
    latitude: Optional[float] = Form(None, ge=-90, le=90),
    longitude: Optional[float] = Form(None, ge=-180, le=180),
    image: Optional[UploadFile] = File(None),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    allowed = {"overflowing_bin", "litter", "missed_collection"}
    if category not in allowed:
        raise HTTPException(status_code=422, detail={"code": "invalid_report_type", "message": "Choose overflowing bin, litter, or missed collection."})
    if (latitude is not None or longitude is not None) and not location_consent:
        raise HTTPException(status_code=422, detail={"code": "location_consent_required", "message": "Confirm before attaching approximate location."})
    if (latitude is None) != (longitude is None):
        raise HTTPException(status_code=422, detail={"code": "incomplete_location", "message": "Both latitude and longitude are required."})
    location = None
    if latitude is not None and longitude is not None:
        location = {"latitude": round(latitude, 3), "longitude": round(longitude, 3)}
    evidence_path = None
    evidence_type = None
    if image is not None and image.filename:
        if image.content_type not in ALLOWED_EVIDENCE_TYPES:
            raise HTTPException(status_code=415, detail={"code": "unsupported_evidence", "message": "Attach a JPG, PNG, or WEBP photo."})
        data = await image.read(MAX_EVIDENCE_BYTES + 1)
        if len(data) > MAX_EVIDENCE_BYTES:
            raise HTTPException(status_code=413, detail={"code": "evidence_too_large", "message": "Evidence photos must be 4 MB or smaller."})
        try:
            with Image.open(io.BytesIO(data)) as opened:
                opened.verify()
        except (UnidentifiedImageError, OSError, ValueError):
            raise HTTPException(status_code=400, detail={"code": "invalid_evidence", "message": "The evidence file is not a readable image."}) from None
        EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)
        suffix = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}[image.content_type]
        path = EVIDENCE_DIR / (str(uuid4()) + suffix)
        path.write_bytes(data)
        evidence_path = str(path)
        evidence_type = image.content_type
    record = {
        "id": str(uuid4()), "category": category, "description": description.strip(), "location": location,
        "location_precision": "rounded to 0.001 degrees" if location else None,
        "evidence_path": evidence_path, "evidence_type": evidence_type,
        "status": "pending_review", "source": "community_submission", "simulated": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    store.save("community_reports", record)
    return {"accepted": True, "id": record["id"], "status": record["status"], "message": "Report submitted for administrator review."}


def _public_report(row: Dict[str, Any]) -> Dict[str, Any]:
    return {key: row.get(key) for key in ("id", "category", "description", "location", "created_at", "status")}


@router.get("/community/reports")
def list_public_reports(store: CollectionStore = Depends(get_store)) -> Dict[str, Any]:
    rows = [row for row in store.list("community_reports") if row.get("status") == "approved" and row.get("location")]
    return {"reports": [_public_report(row) for row in rows], "count": len(rows), "location_precision": "rounded to 0.001 degrees"}


@router.get("/community/reports/admin")
def list_reports_admin(
    user: Dict[str, Any] = Depends(require_admin),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    rows = sorted(store.list("community_reports"), key=lambda row: row.get("created_at", ""), reverse=True)
    return {"reports": [{**row, "evidence_available": bool(row.get("evidence_path")), "evidence_path": None} for row in rows]}


@router.patch("/community/reports/{report_id}")
def review_community_report(
    report_id: str,
    body: ReportReview,
    user: Dict[str, Any] = Depends(require_admin),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    if body.status not in {"approved", "rejected", "pending_review"}:
        raise HTTPException(status_code=422, detail={"code": "invalid_status", "message": "Choose pending_review, approved, or rejected."})
    row = store.get("community_reports", report_id)
    if row is None:
        raise HTTPException(status_code=404, detail={"code": "report_not_found", "message": "Report not found."})
    row.update({"status": body.status, "reviewed_by": user["sub"], "reviewed_at": datetime.now(timezone.utc).isoformat()})
    store.save("community_reports", row)
    return {"report": _public_report(row)}


@router.get("/community/reports/{report_id}/evidence")
def get_report_evidence(
    report_id: str,
    user: Dict[str, Any] = Depends(require_admin),
    store: CollectionStore = Depends(get_store),
) -> FileResponse:
    row = store.get("community_reports", report_id)
    if row is None or not row.get("evidence_path"):
        raise HTTPException(status_code=404, detail={"code": "evidence_not_found", "message": "No evidence photo is available for this report."})
    path = Path(row["evidence_path"]).resolve()
    if not path.is_relative_to(EVIDENCE_DIR.resolve()) or not path.is_file():
        raise HTTPException(status_code=404, detail={"code": "evidence_not_found", "message": "Evidence photo is unavailable."})
    return FileResponse(path, media_type=row.get("evidence_type") or "application/octet-stream", filename=path.name)


# Modules 26–30: voice assistant is client-side; these routes back the
# municipality portal, administrator-approved certificates, and audit center.
class CertificateIssue(BaseModel):
    recipient_name: str = Field(min_length=2, max_length=120)
    activity_title: str = Field(min_length=4, max_length=160)
    evidence_reference: str = Field(min_length=4, max_length=300)


def _record_audit(store: CollectionStore, actor: str, action: str, target: str, details: str = "") -> None:
    row = {
        "id": str(uuid4()),
        "actor": actor[:100],
        "action": action[:80],
        "target": target[:120],
        "details": details[:500],
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    store.save("security_audit_logs", row)


@router.get("/municipality/overview")
def municipality_overview(
    user: Dict[str, Any] = Depends(require_dispatcher),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    bins = store.list("bins")
    tasks = store.list("collections")
    reports = store.list("community_reports")
    return {
        "data_mode": "simulated" if store.simulated else "connected",
        "simulated": store.simulated,
        "bins": bins,
        "collections": sorted(tasks, key=lambda row: str(row.get("created_at", "")), reverse=True)[:100],
        "community_reports": sorted(reports, key=lambda row: str(row.get("created_at", "")), reverse=True)[:100],
        "summary": {
            "total_bins": len(bins),
            "high_fill_bins": sum(1 for row in bins if float(row.get("fill_pct", 0) or 0) >= 80),
            "open_collections": sum(1 for row in tasks if row.get("status") in {"pending", "assigned", "in_progress"}),
            "completed_collections": sum(1 for row in tasks if row.get("status") == "completed"),
            "reports_pending_review": sum(1 for row in reports if row.get("status", "pending_review") == "pending_review"),
        },
    }


@router.post("/certificates/issue", status_code=201)
def issue_sustainability_certificate(
    body: CertificateIssue,
    user: Dict[str, Any] = Depends(require_admin),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    # Issuance is restricted to an authenticated administrator. The submitted
    # evidence reference is retained for audit; it is not independently verified.
    certificate_id = f"SSAI-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{uuid4().hex[:8].upper()}"
    row = {
        "id": certificate_id,
        "recipient_name": body.recipient_name.strip(),
        "activity_title": body.activity_title.strip(),
        "evidence_reference": body.evidence_reference.strip(),
        "status": "admin_approved",
        "issued_by": user["sub"],
        "issued_at": datetime.now(timezone.utc).isoformat(),
    }
    store.save("sustainability_certificates", row)
    _record_audit(store, user["sub"], "certificate.issued", certificate_id, "Administrator approved certificate issuance.")
    return {"certificate": row, "verification_url": f"/certificate-generator?verify={certificate_id}"}


@router.get("/certificates/verify/{certificate_id}")
def verify_sustainability_certificate(
    certificate_id: str,
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    row = store.get("sustainability_certificates", certificate_id)
    if row is None:
        raise HTTPException(status_code=404, detail={"code": "certificate_not_found", "message": "No certificate matches this verification ID."})
    return {
        "valid": row.get("status") == "admin_approved",
        "certificate": {key: row.get(key) for key in ("id", "recipient_name", "activity_title", "status", "issued_at", "issued_by")},
    }


@router.get("/security/audit")
def security_audit_log(
    user: Dict[str, Any] = Depends(require_admin),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    rows = sorted(store.list("security_audit_logs"), key=lambda row: str(row.get("created_at", "")), reverse=True)
    return {"events": rows[:250], "count": len(rows), "data_mode": "simulated" if store.simulated else "connected"}
