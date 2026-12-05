"""Collection planning domain logic and API routes.

Local SQLite mode is a clearly-labelled simulator. Configure MongoDB and
collection credentials to use live records. No sensor or GPS values are
invented by the live-data path.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import itertools
import json
import math
import os
import re
import secrets
import sqlite3
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple
from uuid import uuid4

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field


ROOT = Path(__file__).resolve().parent
SQLITE_PATH = Path(os.getenv("COLLECTION_SQLITE_PATH", str(ROOT / "var" / "collection.sqlite3")))
MONGODB_URI = os.getenv("MONGODB_URI", "").strip()
MONGODB_DATABASE = os.getenv("COLLECTION_MONGODB_DATABASE", os.getenv("MONGODB_DATABASE", "sortsmart"))
JWT_SECRET = os.getenv("COLLECTION_JWT_SECRET", "").strip()
JWT_TTL_SECONDS = min(max(int(os.getenv("COLLECTION_TOKEN_TTL_SECONDS", "3600")), 300), 86400)
IOT_INGEST_TOKEN = os.getenv("COLLECTION_IOT_INGEST_TOKEN", "").strip()
OSRM_BASE_URL = os.getenv("OSRM_BASE_URL", "https://router.project-osrm.org").strip().rstrip("/")
OSRM_PROFILE = os.getenv("OSRM_PROFILE", "driving").strip().lower()
router = APIRouter(prefix="/api/collection", tags=["smart collection planner"])

BIN_CATEGORIES = {"recyclable", "organic", "general"}
PRIORITY_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3}
TASK_STATUSES = {"pending", "assigned", "in_progress", "completed"}
ACTIVE_TASK_STATUSES = {"assigned", "in_progress"}


def _iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat()


def _history(values: Sequence[Tuple[int, float]]) -> List[Dict[str, Any]]:
    now = datetime.now(timezone.utc)
    return [
        {"timestamp": _iso(now - timedelta(hours=hours_ago)), "fill_pct": fill, "source": "simulated"}
        for hours_ago, fill in sorted(values, reverse=True)
    ]


def demo_records() -> Dict[str, List[Dict[str, Any]]]:
    """Return reproducible-looking examples whose simulated status is explicit."""
    now = datetime.now(timezone.utc)
    depot = {"latitude": 52.517037, "longitude": 13.388860}
    bins = [
        {
            "id": "SIM-BIN-01", "label": "Demo bin · Riverside", "category": "recyclable",
            "latitude": 52.529407, "longitude": 13.397634, "capacity_liters": 660,
            "fill_pct": 92, "status": "needs_collection", "source": "simulated",
            "last_reading_at": _iso(now - timedelta(minutes=18)), "last_collected_at": _iso(now - timedelta(days=5)),
            "history": _history([(120, 39), (96, 48), (72, 59), (48, 70), (24, 82), (0, 92)]),
            "simulated": True,
        },
        {
            "id": "SIM-BIN-02", "label": "Demo bin · Market lane", "category": "organic",
            "latitude": 52.523219, "longitude": 13.428555, "capacity_liters": 660,
            "fill_pct": 78, "status": "needs_collection", "source": "simulated",
            "last_reading_at": _iso(now - timedelta(minutes=34)), "last_collected_at": _iso(now - timedelta(days=3)),
            "history": _history([(120, 28), (96, 37), (72, 46), (48, 57), (24, 68), (0, 78)]),
            "simulated": True,
        },
        {
            "id": "SIM-BIN-03", "label": "Demo bin · Garden walk", "category": "general",
            "latitude": 52.510000, "longitude": 13.418555, "capacity_liters": 1100,
            "fill_pct": 53, "status": "available", "source": "simulated",
            "last_reading_at": _iso(now - timedelta(hours=2)), "last_collected_at": _iso(now - timedelta(days=2)),
            "history": _history([(120, 24), (96, 30), (72, 35), (48, 42), (24, 48), (0, 53)]),
            "simulated": True,
        },
        {
            "id": "SIM-BIN-04", "label": "Demo bin · Station square", "category": "recyclable",
            "latitude": 52.512000, "longitude": 13.404000, "capacity_liters": 660,
            "fill_pct": 31, "status": "available", "source": "simulated",
            "last_reading_at": _iso(now - timedelta(hours=1)), "last_collected_at": _iso(now - timedelta(days=1)),
            "history": _history([(120, 16), (96, 18), (72, 21), (48, 24), (24, 28), (0, 31)]),
            "simulated": True,
        },
    ]
    vehicles = [
        {
            "id": "SIM-VEHICLE-01", "label": "Demo electric compactor", "vehicle_type": "electric_compactor",
            "capacity_liters": 4000, "available": True, "latitude": depot["latitude"], "longitude": depot["longitude"],
            "location_label": "Demo depot", "source": "simulated", "simulated": True,
        },
        {
            "id": "SIM-VEHICLE-02", "label": "Demo collection van", "vehicle_type": "collection_van",
            "capacity_liters": 1600, "available": True, "latitude": 52.518100, "longitude": 13.410000,
            "location_label": "Demo depot", "source": "simulated", "simulated": True,
        },
    ]
    centres = [
        {
            "id": "SIM-CENTRE-01", "label": "Demo sorting centre", "latitude": 52.517500,
            "longitude": 13.410500, "source": "simulated", "simulated": True,
        }
    ]
    tasks = [
        {
            "id": "SIM-COL-001", "bin_id": "SIM-BIN-01", "category": "recyclable", "volume_liters": 607.2,
            "status": "pending", "scheduled_for": date.today().isoformat(), "created_at": _iso(now - timedelta(hours=5)),
            "assigned_to": None, "vehicle_id": None, "route_id": None, "source": "simulated", "simulated": True,
        },
        {
            "id": "SIM-COL-002", "bin_id": "SIM-BIN-02", "category": "organic", "volume_liters": 514.8,
            "status": "assigned", "scheduled_for": date.today().isoformat(), "created_at": _iso(now - timedelta(hours=8)),
            "assigned_to": "SIM-STAFF-01", "vehicle_id": "SIM-VEHICLE-01", "route_id": None,
            "source": "simulated", "simulated": True,
        },
        {
            "id": "SIM-COL-003", "bin_id": "SIM-BIN-03", "category": "general", "volume_liters": 583,
            "status": "completed", "scheduled_for": (date.today() - timedelta(days=1)).isoformat(),
            "created_at": _iso(now - timedelta(days=1)), "completed_at": _iso(now - timedelta(hours=18)),
            "assigned_to": "SIM-STAFF-02", "vehicle_id": "SIM-VEHICLE-01", "route_id": None,
            "source": "simulated", "simulated": True,
        },
    ]
    staff = [
        {"id": "SIM-STAFF-01", "username": "SIM-STAFF-01", "label": "Demo crew A", "role": "dispatcher", "simulated": True},
        {"id": "SIM-STAFF-02", "username": "SIM-STAFF-02", "label": "Demo crew B", "role": "dispatcher", "simulated": True},
    ]
    return {"bins": bins, "vehicles": vehicles, "centres": centres, "collections": tasks, "routes": [], "staff": staff}


class CollectionStore:
    """Small document store with MongoDB in configured deployments and SQLite demo mode."""

    def __init__(self, mongodb_uri: Optional[str] = None, database: Optional[str] = None, sqlite_path: Optional[Path] = None):
        self.mongodb_uri = (mongodb_uri if mongodb_uri is not None else MONGODB_URI).strip()
        self.database = database or MONGODB_DATABASE
        self.sqlite_path = sqlite_path or SQLITE_PATH
        self._mongo_client: Any = None
        if not self.mongodb_uri:
            self._ensure_sqlite()
            self._seed_demo_data()

    @property
    def simulated(self) -> bool:
        return not bool(self.mongodb_uri)

    def _ensure_sqlite(self) -> None:
        self.sqlite_path.parent.mkdir(parents=True, exist_ok=True)
        with sqlite3.connect(self.sqlite_path) as connection:
            connection.execute(
                "CREATE TABLE IF NOT EXISTS collection_docs (collection TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (collection, id))"
            )

    def _mongo_collection(self, name: str) -> Any:
        try:
            if self._mongo_client is None:
                from pymongo import MongoClient

                self._mongo_client = MongoClient(self.mongodb_uri, serverSelectionTimeoutMS=2500)
                self._mongo_client.admin.command("ping")
            return self._mongo_client[self.database]["collection_" + name]
        except Exception as exc:
            raise HTTPException(status_code=503, detail={"code": "storage_unavailable", "message": "The configured collection database is unavailable."}) from exc

    def list(self, name: str) -> List[Dict[str, Any]]:
        if self.mongodb_uri:
            rows = self._mongo_collection(name).find({}, {"_id": 0})
            return list(rows)
        with sqlite3.connect(self.sqlite_path) as connection:
            rows = connection.execute("SELECT payload FROM collection_docs WHERE collection = ? ORDER BY rowid", (name,)).fetchall()
        return [json.loads(row[0]) for row in rows]

    def get(self, name: str, identifier: str) -> Optional[Dict[str, Any]]:
        if self.mongodb_uri:
            row = self._mongo_collection(name).find_one({"id": identifier}, {"_id": 0})
            return dict(row) if row else None
        with sqlite3.connect(self.sqlite_path) as connection:
            row = connection.execute("SELECT payload FROM collection_docs WHERE collection = ? AND id = ?", (name, identifier)).fetchone()
        return json.loads(row[0]) if row else None

    def save(self, name: str, document: Dict[str, Any]) -> Dict[str, Any]:
        if not document.get("id"):
            document["id"] = str(uuid4())
        if self.mongodb_uri:
            try:
                self._mongo_collection(name).replace_one({"id": document["id"]}, document, upsert=True)
            except HTTPException:
                raise
            except Exception as exc:
                raise HTTPException(status_code=503, detail={"code": "storage_unavailable", "message": "The collection record could not be saved."}) from exc
        else:
            with sqlite3.connect(self.sqlite_path) as connection:
                connection.execute(
                    "INSERT INTO collection_docs (collection, id, payload) VALUES (?, ?, ?) ON CONFLICT(collection, id) DO UPDATE SET payload=excluded.payload",
                    (name, document["id"], json.dumps(document, separators=(",", ":"))),
                )
        return document

    def delete(self, name: str, identifier: str) -> bool:
        if self.mongodb_uri:
            return self._mongo_collection(name).delete_one({"id": identifier}).deleted_count > 0
        with sqlite3.connect(self.sqlite_path) as connection:
            cursor = connection.execute("DELETE FROM collection_docs WHERE collection = ? AND id = ?", (name, identifier))
        return cursor.rowcount > 0

    def _seed_demo_data(self) -> None:
        if self.list("bins"):
            return
        for collection, documents in demo_records().items():
            for document in documents:
                self.save(collection, document)


_store: Optional[CollectionStore] = None


def get_store() -> CollectionStore:
    global _store
    if _store is None:
        _store = CollectionStore()
    return _store


def hash_password(password: str, iterations: int = 310000) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), iterations).hex()
    return "pbkdf2_sha256${}${}${}".format(iterations, salt, digest)


def verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, iteration_text, salt, expected = encoded.split("$", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        iterations = int(iteration_text)
        if iterations < 100000 or iterations > 2000000:
            return False
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), iterations).hex()
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def issue_token(username: str, role: str, secret: str, now: Optional[int] = None) -> str:
    issued = int(time.time() if now is None else now)
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    payload = _b64url(json.dumps({"sub": username, "role": role, "iat": issued, "exp": issued + JWT_TTL_SECONDS}, separators=(",", ":")).encode())
    body = header + "." + payload
    signature = _b64url(hmac.new(secret.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest())
    return body + "." + signature


def decode_token(token: str, secret: str, now: Optional[int] = None) -> Dict[str, Any]:
    try:
        header_text, payload_text, signature = token.split(".", 2)
        body = header_text + "." + payload_text
        expected = _b64url(hmac.new(secret.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(expected, signature):
            raise ValueError("bad signature")
        padded = payload_text + "=" * (-len(payload_text) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")))
        current = int(time.time() if now is None else now)
        if not isinstance(payload.get("exp"), int) or payload["exp"] <= current:
            raise ValueError("expired token")
        if payload.get("role") not in {"admin", "dispatcher"} or not payload.get("sub"):
            raise ValueError("invalid claims")
        return payload
    except Exception as exc:
        raise HTTPException(status_code=401, detail={"code": "invalid_token", "message": "Sign in again to continue."}) from exc


def _account(role: str) -> Tuple[str, str]:
    if role == "admin":
        return os.getenv("COLLECTION_ADMIN_USERNAME", "").strip(), os.getenv("COLLECTION_ADMIN_PASSWORD_HASH", "").strip()
    return os.getenv("COLLECTION_DISPATCHER_USERNAME", "").strip(), os.getenv("COLLECTION_DISPATCHER_PASSWORD_HASH", "").strip()


def auth_is_configured() -> bool:
    return bool(JWT_SECRET and any(all(_account(role)) for role in ("admin", "dispatcher")))


def optional_user(authorization: Optional[str] = Header(default=None, alias="Authorization")) -> Optional[Dict[str, Any]]:
    if not authorization:
        return None
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token or not JWT_SECRET:
        raise HTTPException(status_code=401, detail={"code": "invalid_token", "message": "Sign in again to continue."})
    return decode_token(token, JWT_SECRET)


def require_user(user: Optional[Dict[str, Any]] = Depends(optional_user)) -> Dict[str, Any]:
    if user is None:
        raise HTTPException(status_code=401, detail={"code": "authentication_required", "message": "Sign in with an authorized collection account."})
    return user


def require_dispatcher(user: Dict[str, Any] = Depends(require_user)) -> Dict[str, Any]:
    if user.get("role") not in {"admin", "dispatcher"}:
        raise HTTPException(status_code=403, detail={"code": "role_required", "message": "Dispatcher access is required."})
    return user


def require_admin(user: Dict[str, Any] = Depends(require_user)) -> Dict[str, Any]:
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail={"code": "admin_required", "message": "Administrator access is required."})
    return user


def _read_access(user: Optional[Dict[str, Any]], store: CollectionStore) -> None:
    if not store.simulated and user is None:
        raise HTTPException(status_code=401, detail={"code": "authentication_required", "message": "Sign in to view live collection records."})


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=256)


class BinCreate(BaseModel):
    id: str = Field(min_length=2, max_length=48)
    label: str = Field(min_length=2, max_length=100)
    category: str
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    capacity_liters: float = Field(gt=0, le=100000)
    fill_pct: float = Field(ge=0, le=100)


class VehicleCreate(BaseModel):
    id: str = Field(min_length=2, max_length=48)
    label: str = Field(min_length=2, max_length=100)
    vehicle_type: str = Field(min_length=2, max_length=50)
    capacity_liters: float = Field(gt=0, le=1000000)
    available: bool = True
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    location_label: str = Field(min_length=2, max_length=100)


class VehicleUpdate(BaseModel):
    available: Optional[bool] = None
    capacity_liters: Optional[float] = Field(default=None, gt=0, le=1000000)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    location_label: Optional[str] = Field(default=None, min_length=2, max_length=100)


class CentreCreate(BaseModel):
    id: str = Field(min_length=2, max_length=48)
    label: str = Field(min_length=2, max_length=100)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class ScheduleRequest(BaseModel):
    cadence: str
    start_date: Optional[date] = None


class CollectionUpdate(BaseModel):
    status: Optional[str] = None
    assigned_to: Optional[str] = Field(default=None, max_length=100)
    vehicle_id: Optional[str] = Field(default=None, max_length=48)


class RoutePlanRequest(BaseModel):
    bin_ids: List[str] = Field(min_length=1, max_length=10)
    vehicle_id: str = Field(min_length=2, max_length=48)
    destination_id: str = Field(min_length=2, max_length=48)
    optimize_by: str = "duration"
    consent_to_send_coordinates: bool = False


class TelemetryReading(BaseModel):
    fill_pct: float = Field(ge=0, le=100)
    sensor_id: str = Field(min_length=2, max_length=100)
    timestamp: Optional[datetime] = None


def _parse_timestamp(value: Any) -> Optional[datetime]:
    if isinstance(value, datetime):
        parsed = value
    elif isinstance(value, str):
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    else:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _history_points(bin_record: Dict[str, Any]) -> List[Tuple[float, float, str]]:
    points = []
    history = bin_record.get("history") or []
    for reading in history:
        stamp = _parse_timestamp(reading.get("timestamp"))
        fill = reading.get("fill_pct")
        if stamp is not None and isinstance(fill, (int, float)) and math.isfinite(float(fill)):
            points.append((stamp.timestamp(), min(100.0, max(0.0, float(fill))), str(reading.get("source", "unknown"))))
    points.sort(key=lambda row: row[0])
    return points


def predict_fill_level(bin_record: Dict[str, Any], threshold_pct: float = 80.0, now: Optional[datetime] = None) -> Dict[str, Any]:
    """Project a threshold crossing from recorded readings; no history means no forecast."""
    points = _history_points(bin_record)
    current = float(bin_record.get("fill_pct", 0.0))
    simulated = bool(bin_record.get("simulated")) or any(source == "simulated" for _, _, source in points)
    basis = {
        "reading_count": len(points),
        "history_span_hours": round((points[-1][0] - points[0][0]) / 3600, 1) if len(points) >= 2 else 0,
        "sources": sorted({source for _, _, source in points}),
        "current_fill_pct": round(current, 1),
    }
    unavailable = {
        "threshold_pct": threshold_pct,
        "hours_until_threshold": None,
        "estimated_at": None,
        "fill_rate_pct_per_day": None,
        "confidence_pct": 0,
        "basis": basis,
        "simulated": simulated,
        "method": "linear trend from recorded readings; not a trained AI model",
        "message": "At least three timestamped fill readings are needed for a projection.",
    }
    if len(points) < 3:
        return unavailable

    origin = points[0][0]
    xs = [(stamp - origin) / 86400.0 for stamp, _, _ in points]
    ys = [fill for _, fill, _ in points]
    x_mean = sum(xs) / len(xs)
    y_mean = sum(ys) / len(ys)
    denominator = sum((x - x_mean) ** 2 for x in xs)
    if denominator <= 1e-12:
        return unavailable
    slope = sum((x - x_mean) * (y - y_mean) for x, y in zip(xs, ys)) / denominator
    intercept = y_mean - slope * x_mean
    predictions = [intercept + slope * x for x in xs]
    residual_sum = sum((y - predicted) ** 2 for y, predicted in zip(ys, predictions))
    total_sum = sum((y - y_mean) ** 2 for y in ys)
    r_squared = max(0.0, min(1.0, 1.0 - residual_sum / total_sum)) if total_sum > 1e-9 else 0.0
    basis["trend_fit_r2"] = round(r_squared, 3)
    basis["trend_window_hours"] = round((xs[-1] - xs[0]) * 24, 1)
    if slope <= 0 or current >= threshold_pct:
        return {
            **unavailable,
            "basis": basis,
            "fill_rate_pct_per_day": round(slope, 2),
            "message": "The recorded trend is flat/downward or the threshold is already reached.",
        }

    hours = (threshold_pct - current) / slope * 24.0
    current_time = now or datetime.now(timezone.utc)
    if current_time.tzinfo is None:
        current_time = current_time.replace(tzinfo=timezone.utc)
    confidence = int(round(min(0.95, max(0.15, 0.25 + 0.08 * min(len(points), 6) + 0.45 * r_squared)) * 100))
    return {
        "threshold_pct": threshold_pct,
        "hours_until_threshold": round(hours, 1),
        "estimated_at": _iso(current_time.astimezone(timezone.utc) + timedelta(hours=hours)),
        "fill_rate_pct_per_day": round(slope, 2),
        "confidence_pct": confidence,
        "basis": basis,
        "simulated": simulated,
        "method": "linear trend from recorded readings; not a trained AI model",
        "message": "Projection assumes the recent fill trend continues; confidence reflects sample count and trend fit.",
    }


def calculate_priority(bin_record: Dict[str, Any], now: Optional[datetime] = None) -> Dict[str, Any]:
    fill = float(bin_record.get("fill_pct", 0.0))
    prediction = predict_fill_level(bin_record, threshold_pct=100.0, now=now)
    overflow_hours = prediction.get("hours_until_threshold")
    fill_score = min(65.0, max(0.0, fill * 0.65))
    trend_score = 0.0
    if isinstance(overflow_hours, (int, float)):
        trend_score = max(0.0, min(25.0, 25.0 * (1.0 - float(overflow_hours) / 72.0)))
    overdue_score = 0.0
    reasons = ["Current fill is {:.0f}% of capacity.".format(fill)]
    if fill >= 85:
        reasons.append("Fill is at or above the 85% collection trigger.")
    if isinstance(overflow_hours, (int, float)):
        reasons.append("Recent readings project possible overflow in about {:.0f} hours.".format(overflow_hours))
    else:
        reasons.append("No reliable overflow-time estimate is available from the recorded history.")
    collection_dates = []
    for value in bin_record.get("collection_history") or []:
        stamp = _parse_timestamp(value)
        if stamp is not None:
            collection_dates.append(stamp)
    last_collected = _parse_timestamp(bin_record.get("last_collected_at"))
    if last_collected is not None and last_collected not in collection_dates:
        collection_dates.append(last_collected)
    collection_dates.sort()
    current_time = now or datetime.now(timezone.utc)
    if current_time.tzinfo is None:
        current_time = current_time.replace(tzinfo=timezone.utc)
    if last_collected is not None:
        days_since = (current_time.astimezone(timezone.utc) - last_collected).total_seconds() / 86400.0
        intervals = [(right - left).total_seconds() / 86400.0 for left, right in zip(collection_dates, collection_dates[1:])]
        intervals = sorted(value for value in intervals if value > 0)
        if intervals:
            expected_days = intervals[len(intervals) // 2]
            overdue_ratio = days_since / expected_days if expected_days > 0 else 0.0
            overdue_score = max(0.0, min(10.0, (overdue_ratio - 0.8) * 8.0))
            reasons.append("Recorded collection interval is about {:.1f} days; {:.1f} days have passed since collection.".format(expected_days, days_since))
        elif days_since >= 7:
            overdue_score = min(10.0, (days_since - 6.0) * 2.0)
            reasons.append("No collection is recorded for {:.0f} days.".format(days_since))
    score = min(100.0, fill_score + trend_score + overdue_score)
    if fill >= 95 or (isinstance(overflow_hours, (int, float)) and overflow_hours <= 6):
        level = "Critical"
    elif score >= 70 or fill >= 80:
        level = "High"
    elif score >= 42 or fill >= 45:
        level = "Medium"
    else:
        level = "Low"
    return {
        "level": level,
        "score": round(score, 1),
        "reasons": reasons,
        "simulated": bool(bin_record.get("simulated")),
        "method": "transparent fill, trend-risk, and collection-recency score; not a trained AI model",
    }


def bin_volume_liters(bin_record: Dict[str, Any]) -> float:
    return max(0.0, float(bin_record["capacity_liters"]) * float(bin_record["fill_pct"]) / 100.0)


def validate_vehicle_capacity(bins: Sequence[Dict[str, Any]], vehicle: Dict[str, Any], safety_fraction: float = 0.9) -> Dict[str, float]:
    if not 0 < safety_fraction <= 1:
        raise ValueError("Safety fraction must be between 0 and 1.")
    capacity = float(vehicle.get("capacity_liters", 0.0))
    if capacity <= 0:
        raise ValueError("Vehicle capacity must be greater than zero.")
    required = sum(bin_volume_liters(item) for item in bins)
    safe_limit = capacity * safety_fraction
    if required > safe_limit + 1e-9:
        raise ValueError("Selected bins need {:.0f} L; this vehicle's safe limit is {:.0f} L ({}% of {:.0f} L).".format(required, safe_limit, round(safety_fraction * 100), capacity))
    return {"required_liters": round(required, 1), "vehicle_capacity_liters": capacity, "safe_limit_liters": round(safe_limit, 1), "remaining_safe_liters": round(safe_limit - required, 1)}


def optimize_waypoint_order(costs: Sequence[Sequence[Optional[float]]]) -> List[int]:
    """Find the minimum-cost open route from index 0 to the last index.

    Intermediate indices are collection stops. Dynamic programming is exact
    for the planner's capped set of ten bins.
    """
    size = len(costs)
    if size < 2 or any(len(row) != size for row in costs):
        raise ValueError("A square cost matrix with a start and destination is required.")
    if size == 2:
        if costs[0][1] is None or not math.isfinite(float(costs[0][1])):
            raise ValueError("No road-network path connects the start and destination.")
        return [0, 1]
    stops = list(range(1, size - 1))
    # (visited mask, last stop) -> (cost, ordered stop indices)
    states: Dict[Tuple[int, int], Tuple[float, Tuple[int, ...]]] = {}
    for stop in stops:
        cost = costs[0][stop]
        if cost is not None and math.isfinite(float(cost)):
            states[(1 << (stop - 1), stop)] = (float(cost), (stop,))
    for visited_count in range(1, len(stops)):
        current = [(key, value) for key, value in states.items() if bin(key[0]).count("1") == visited_count]
        for (mask, last), (cost_so_far, path) in current:
            for stop in stops:
                bit = 1 << (stop - 1)
                leg = costs[last][stop]
                if mask & bit or leg is None or not math.isfinite(float(leg)):
                    continue
                next_key = (mask | bit, stop)
                candidate = (cost_so_far + float(leg), path + (stop,))
                existing = states.get(next_key)
                if existing is None or (candidate[0], candidate[1]) < (existing[0], existing[1]):
                    states[next_key] = candidate
    full_mask = (1 << len(stops)) - 1
    destination = size - 1
    candidates = []
    for last in stops:
        result = states.get((full_mask, last))
        leg = costs[last][destination]
        if result is not None and leg is not None and math.isfinite(float(leg)):
            candidates.append((result[0] + float(leg), result[1]))
    if not candidates:
        raise ValueError("The road network did not return a connected route for every selected stop.")
    _, path = min(candidates, key=lambda item: (item[0], item[1]))
    return [0, *path, destination]


def recommend_schedule(bins: Sequence[Dict[str, Any]], cadence: str, start_date: Optional[date] = None) -> List[Dict[str, Any]]:
    cadence = cadence.strip().lower()
    if cadence not in {"daily", "weekly", "priority"}:
        raise ValueError("Cadence must be daily, weekly, or priority.")
    start = start_date or date.today()
    ranked = []
    for bin_record in bins:
        priority = calculate_priority(bin_record)
        fill = float(bin_record.get("fill_pct", 0.0))
        include = (
            priority["level"] in {"Critical", "High"} if cadence == "daily"
            else priority["level"] != "Low" if cadence == "weekly"
            else fill >= 30.0
        )
        if include:
            ranked.append((PRIORITY_ORDER[priority["level"].lower()], -fill, bin_record, priority))
    ranked.sort(key=lambda item: (item[0], item[1], str(item[2].get("id", ""))))
    results = []
    for index, (_, _, bin_record, priority) in enumerate(ranked):
        day_offset = 0 if cadence == "priority" or priority["level"] in {"Critical", "High"} else min(6, 1 + index % 6)
        results.append({
            "bin_id": bin_record["id"],
            "category": bin_record.get("category"),
            "priority": priority["level"],
            "priority_score": priority["score"],
            "scheduled_for": (start + timedelta(days=day_offset)).isoformat(),
            "volume_liters": round(bin_volume_liters(bin_record), 1),
            "simulated": bool(bin_record.get("simulated")),
        })
    return results


def _road_request(base_url: str, service_path: str) -> Dict[str, Any]:
    url = base_url.rstrip("/") + "/" + service_path.lstrip("/")
    request = urllib.request.Request(url, headers={"User-Agent": "SortSmartAI-CollectionPlanner/1.0", "Accept": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            if response.status != 200:
                raise ValueError("Routing service returned HTTP {}.".format(response.status))
            payload = json.loads(response.read(2_000_000).decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise ValueError("The routing service did not return a road route.") from exc
    if payload.get("code") != "Ok":
        raise ValueError(payload.get("message") or "The routing service could not connect the selected stops.")
    return payload


def calculate_road_route(points: Sequence[Dict[str, Any]], optimize_by: str = "duration", base_url: Optional[str] = None, profile: Optional[str] = None) -> Dict[str, Any]:
    service_url = (base_url if base_url is not None else OSRM_BASE_URL).rstrip("/")
    profile_name = (profile or OSRM_PROFILE).strip().lower()
    if not service_url:
        raise ValueError("Routing is not configured. Set OSRM_BASE_URL to a compatible OSRM service.")
    if optimize_by not in {"duration", "distance"}:
        raise ValueError("Optimize by duration or distance.")
    if len(points) < 2 or len(points) > 12:
        raise ValueError("A route needs a start, up to ten bin stops, and a destination.")
    coordinates = ";".join("{:.6f},{:.6f}".format(float(point["longitude"]), float(point["latitude"])) for point in points)
    query = urllib.parse.urlencode({"annotations": "duration,distance"})
    table = _road_request(service_url, "table/v1/{}/{}?{}".format(profile_name, coordinates, query))
    matrix_key = "durations" if optimize_by == "duration" else "distances"
    matrix = table.get(matrix_key)
    if not isinstance(matrix, list):
        raise ValueError("The routing service did not return a {} matrix.".format(optimize_by))
    order = optimize_waypoint_order(matrix)
    ordered_coordinates = ";".join(
        "{:.6f},{:.6f}".format(float(points[index]["longitude"]), float(points[index]["latitude"])) for index in order
    )
    route_query = urllib.parse.urlencode({"overview": "full", "geometries": "geojson", "steps": "false"})
    route = _road_request(service_url, "route/v1/{}/{}?{}".format(profile_name, ordered_coordinates, route_query))
    route_data = (route.get("routes") or [None])[0]
    if not route_data or not isinstance(route_data.get("distance"), (int, float)) or not isinstance(route_data.get("duration"), (int, float)):
        raise ValueError("The routing service did not return measured distance and travel-time estimates.")
    geometry = route_data.get("geometry") or {}
    route_coordinates = geometry.get("coordinates")
    if not isinstance(route_coordinates, list) or len(route_coordinates) < 2:
        raise ValueError("The routing service did not return route geometry.")
    return {
        "order": order,
        "ordered_input_points": [points[index] for index in order],
        "distance_meters": round(float(route_data["distance"]), 1),
        "duration_seconds": round(float(route_data["duration"]), 1),
        "geometry": route_coordinates,
        "provider": service_url,
        "profile": profile_name,
        "optimized_by": optimize_by,
    }


def _enriched_bin(bin_record: Dict[str, Any]) -> Dict[str, Any]:
    result = dict(bin_record)
    result["priority"] = calculate_priority(bin_record)
    result["prediction"] = predict_fill_level(bin_record)
    result["estimated_volume_liters"] = round(bin_volume_liters(bin_record), 1)
    return result


def _unique_record(store: CollectionStore, collection: str, identifier: str) -> Dict[str, Any]:
    record = store.get(collection, identifier)
    if record is None:
        raise HTTPException(status_code=404, detail={"code": "record_not_found", "message": "That collection record was not found."})
    return record


def _configured_staff() -> List[Dict[str, str]]:
    staff = []
    for role in ("admin", "dispatcher"):
        username, password_hash = _account(role)
        if username and password_hash:
            staff.append({"id": username, "username": username, "role": role})
    return staff


def _reserves_vehicle_capacity(task: Dict[str, Any]) -> bool:
    return task.get("status") in ACTIVE_TASK_STATUSES or (
        task.get("status") == "pending" and bool(task.get("vehicle_id")) and bool(task.get("route_id"))
    )


@router.get("/config")
def planner_config(store: CollectionStore = Depends(get_store)) -> Dict[str, Any]:
    host = urllib.parse.urlparse(OSRM_BASE_URL).netloc if OSRM_BASE_URL else None
    return {
        "data_mode": "simulated" if store.simulated else "connected",
        "simulated": store.simulated,
        "auth_enabled": auth_is_configured(),
        "routing_configured": bool(OSRM_BASE_URL),
        "routing_host": host,
        "routing_profile": OSRM_PROFILE,
        "map_tile_url": "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        "map_tile_attribution": "© OpenStreetMap contributors",
        "database_backend": "SQLite local simulator" if store.simulated else "MongoDB",
        "iot_ingestion_enabled": bool(IOT_INGEST_TOKEN and not store.simulated),
        "message": "SQLite sample records are simulated." if store.simulated else "Live collection records require an authorized session.",
    }


@router.post("/auth/login")
def login(body: LoginRequest) -> Dict[str, Any]:
    if not JWT_SECRET:
        raise HTTPException(status_code=503, detail={"code": "auth_not_configured", "message": "Set COLLECTION_JWT_SECRET and authorized account settings in backend/.env."})
    for role in ("admin", "dispatcher"):
        username, password_hash = _account(role)
        if username and password_hash and hmac.compare_digest(body.username, username) and verify_password(body.password, password_hash):
            return {"access_token": issue_token(username, role, JWT_SECRET), "token_type": "bearer", "expires_in": JWT_TTL_SECONDS, "user": {"username": username, "role": role}}
    raise HTTPException(status_code=401, detail={"code": "invalid_credentials", "message": "The username or password is incorrect."})


@router.get("/auth/session")
def session(user: Dict[str, Any] = Depends(require_user)) -> Dict[str, Any]:
    return {"username": user["sub"], "role": user["role"]}


@router.get("/staff")
def list_staff(user: Dict[str, Any] = Depends(require_dispatcher)) -> Dict[str, Any]:
    return {"staff": _configured_staff()}


@router.get("/bins")
def list_bins(
    user: Optional[Dict[str, Any]] = Depends(optional_user),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    _read_access(user, store)
    rows = store.list("bins")
    collection_history: Dict[str, List[str]] = {}
    for task in store.list("collections"):
        collection_time = task.get("completed_at")
        if collection_time:
            collection_history.setdefault(task.get("bin_id", ""), []).append(str(collection_time))
    for row in rows:
        row["collection_history"] = collection_history.get(row["id"], [])
    rows.sort(key=lambda row: (PRIORITY_ORDER[calculate_priority(row)["level"].lower()], -float(row.get("fill_pct", 0))))
    return {"data_mode": "simulated" if store.simulated else "connected", "simulated": store.simulated, "bins": [_enriched_bin(row) for row in rows]}


@router.post("/bins", status_code=201)
def create_bin(
    body: BinCreate,
    user: Dict[str, Any] = Depends(require_admin),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    if body.category not in BIN_CATEGORIES:
        raise HTTPException(status_code=422, detail={"code": "invalid_category", "message": "Choose recyclable, organic, or general."})
    if not re.fullmatch(r"[A-Za-z0-9_-]+", body.id):
        raise HTTPException(status_code=422, detail={"code": "invalid_bin_id", "message": "Use letters, digits, hyphens, and underscores for the bin ID."})
    if store.get("bins", body.id):
        raise HTTPException(status_code=409, detail={"code": "duplicate_bin", "message": "That bin ID is already registered."})
    now = _iso(datetime.now(timezone.utc))
    record = body.dict()
    record.update({"status": "needs_collection" if body.fill_pct >= 80 else "available", "source": "simulated" if store.simulated else "manual", "simulated": store.simulated, "last_reading_at": now, "last_collected_at": None, "history": [{"timestamp": now, "fill_pct": body.fill_pct, "source": "simulated" if store.simulated else "manual"}]})
    store.save("bins", record)
    return _enriched_bin(record)


@router.post("/bins/{bin_id}/readings", status_code=201)
def ingest_sensor_reading(
    bin_id: str,
    body: TelemetryReading,
    x_iot_token: Optional[str] = Header(default=None, alias="X-IOT-Token"),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    if not IOT_INGEST_TOKEN:
        raise HTTPException(status_code=503, detail={"code": "iot_not_configured", "message": "IoT ingestion is disabled until COLLECTION_IOT_INGEST_TOKEN is configured."})
    if not x_iot_token or not hmac.compare_digest(x_iot_token, IOT_INGEST_TOKEN):
        raise HTTPException(status_code=401, detail={"code": "invalid_iot_token", "message": "The sensor token is invalid."})
    if store.simulated:
        raise HTTPException(status_code=409, detail={"code": "simulation_mode", "message": "Real sensor readings cannot be written to the simulated SQLite workspace. Configure MongoDB for live mode."})
    record = _unique_record(store, "bins", bin_id)
    reading_time = body.timestamp or datetime.now(timezone.utc)
    if reading_time.tzinfo is None:
        reading_time = reading_time.replace(tzinfo=timezone.utc)
    reading_time = reading_time.astimezone(timezone.utc)
    if reading_time > datetime.now(timezone.utc) + timedelta(minutes=2):
        raise HTTPException(status_code=422, detail={"code": "future_reading", "message": "Sensor timestamp cannot be in the future."})
    reading = {"timestamp": _iso(reading_time), "fill_pct": body.fill_pct, "source": "iot", "sensor_id": body.sensor_id}
    history = list(record.get("history") or [])
    history.append(reading)
    record.update({"fill_pct": body.fill_pct, "last_reading_at": reading["timestamp"], "source": "iot", "sensor_id": body.sensor_id, "history": history[-500:], "status": "needs_collection" if body.fill_pct >= 80 else "available"})
    store.save("bins", record)
    return {"accepted": True, "reading_source": "iot", "bin": _enriched_bin(record)}


@router.get("/vehicles")
def list_vehicles(
    user: Optional[Dict[str, Any]] = Depends(optional_user),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    _read_access(user, store)
    vehicles = store.list("vehicles")
    active = [task for task in store.list("collections") if _reserves_vehicle_capacity(task) and task.get("vehicle_id")]
    assigned_by_vehicle: Dict[str, float] = {}
    for task in active:
        assigned_by_vehicle[task["vehicle_id"]] = assigned_by_vehicle.get(task["vehicle_id"], 0.0) + float(task.get("volume_liters", 0.0))
    for vehicle in vehicles:
        vehicle["assigned_volume_liters"] = round(assigned_by_vehicle.get(vehicle["id"], 0.0), 1)
        vehicle["safe_capacity_liters"] = round(float(vehicle.get("capacity_liters", 0.0)) * 0.9, 1)
        vehicle["availability_status"] = "offline" if not vehicle.get("available", True) else "busy" if vehicle["assigned_volume_liters"] >= vehicle["safe_capacity_liters"] else "available"
        vehicle["available"] = vehicle["availability_status"] == "available"
        vehicle["assigned_routes"] = len({task.get("route_id") for task in active if task.get("vehicle_id") == vehicle["id"] and task.get("route_id")})
    return {"data_mode": "simulated" if store.simulated else "connected", "simulated": store.simulated, "vehicles": vehicles}


@router.post("/vehicles", status_code=201)
def create_vehicle(
    body: VehicleCreate,
    user: Dict[str, Any] = Depends(require_admin),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    if not re.fullmatch(r"[A-Za-z0-9_-]+", body.id):
        raise HTTPException(status_code=422, detail={"code": "invalid_vehicle_id", "message": "Use letters, digits, hyphens, and underscores for the vehicle ID."})
    if store.get("vehicles", body.id):
        raise HTTPException(status_code=409, detail={"code": "duplicate_vehicle", "message": "That vehicle ID is already registered."})
    record = body.dict()
    record.update({"source": "simulated" if store.simulated else "manual", "simulated": store.simulated, "created_at": _iso(datetime.now(timezone.utc))})
    store.save("vehicles", record)
    return record


@router.patch("/vehicles/{vehicle_id}")
def update_vehicle(
    vehicle_id: str,
    body: VehicleUpdate,
    user: Dict[str, Any] = Depends(require_admin),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    vehicle = _unique_record(store, "vehicles", vehicle_id)
    changes = body.dict(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail={"code": "empty_update", "message": "Choose an availability, capacity, or base-location field to update."})
    assigned = [task for task in store.list("collections") if task.get("vehicle_id") == vehicle_id and _reserves_vehicle_capacity(task)]
    if changes.get("available") is False and assigned:
        raise HTTPException(status_code=409, detail={"code": "vehicle_has_assignments", "message": "Move active route assignments before taking this vehicle offline."})
    if "capacity_liters" in changes:
        assigned_bins = [store.get("bins", task.get("bin_id", "")) for task in assigned]
        assigned_bins = [row for row in assigned_bins if row]
        try:
            validate_vehicle_capacity(assigned_bins, {**vehicle, **changes})
        except ValueError as exc:
            raise HTTPException(status_code=422, detail={"code": "vehicle_capacity_exceeded", "message": str(exc)}) from exc
    vehicle.update(changes)
    vehicle["updated_at"] = _iso(datetime.now(timezone.utc))
    vehicle["updated_by"] = user["sub"]
    store.save("vehicles", vehicle)
    return vehicle


@router.get("/centres")
def list_centres(
    user: Optional[Dict[str, Any]] = Depends(optional_user),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    _read_access(user, store)
    return {"data_mode": "simulated" if store.simulated else "connected", "simulated": store.simulated, "centres": store.list("centres")}


@router.post("/centres", status_code=201)
def create_centre(
    body: CentreCreate,
    user: Dict[str, Any] = Depends(require_admin),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    if not re.fullmatch(r"[A-Za-z0-9_-]+", body.id):
        raise HTTPException(status_code=422, detail={"code": "invalid_centre_id", "message": "Use letters, digits, hyphens, and underscores for the centre ID."})
    if store.get("centres", body.id):
        raise HTTPException(status_code=409, detail={"code": "duplicate_centre", "message": "That collection centre ID is already registered."})
    record = {**body.dict(), "source": "simulated" if store.simulated else "manual", "simulated": store.simulated, "created_at": _iso(datetime.now(timezone.utc))}
    store.save("centres", record)
    return record


@router.get("/routing-status")
def routing_status() -> Dict[str, Any]:
    host = urllib.parse.urlparse(OSRM_BASE_URL).netloc if OSRM_BASE_URL else None
    return {"configured": bool(OSRM_BASE_URL), "host": host, "profile": OSRM_PROFILE, "consent_required": True}


@router.post("/routes/plan", status_code=201)
def plan_route(
    body: RoutePlanRequest,
    user: Dict[str, Any] = Depends(require_dispatcher),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    if not body.consent_to_send_coordinates:
        raise HTTPException(status_code=400, detail={"code": "route_consent_required", "message": "Confirm that the selected coordinates may be sent to the configured routing service."})
    if body.optimize_by not in {"duration", "distance"}:
        raise HTTPException(status_code=422, detail={"code": "invalid_optimization", "message": "Optimize by duration or distance."})
    if len(set(body.bin_ids)) != len(body.bin_ids):
        raise HTTPException(status_code=422, detail={"code": "duplicate_bin", "message": "Choose each bin only once."})
    vehicle = _unique_record(store, "vehicles", body.vehicle_id)
    if not vehicle.get("available", True):
        raise HTTPException(status_code=409, detail={"code": "vehicle_unavailable", "message": "Select an available vehicle."})
    centre = _unique_record(store, "centres", body.destination_id)
    bins = [_unique_record(store, "bins", identifier) for identifier in body.bin_ids]
    collection_records = store.list("collections")
    active_bin_ids = {task.get("bin_id") for task in collection_records if _reserves_vehicle_capacity(task)}
    if active_bin_ids.intersection(body.bin_ids):
        raise HTTPException(status_code=409, detail={"code": "bin_already_assigned", "message": "A selected bin already has an active collection assignment."})
    active_vehicle_bins = []
    for task in collection_records:
        if task.get("vehicle_id") == vehicle["id"] and _reserves_vehicle_capacity(task):
            assigned_bin = store.get("bins", task.get("bin_id", ""))
            if assigned_bin:
                active_vehicle_bins.append(assigned_bin)
    try:
        capacity = validate_vehicle_capacity(active_vehicle_bins + bins, vehicle)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail={"code": "vehicle_capacity_exceeded", "message": str(exc)}) from exc
    points = [{"kind": "vehicle_start", "id": vehicle["id"], "label": vehicle.get("location_label", "Vehicle start"), "latitude": vehicle["latitude"], "longitude": vehicle["longitude"]}]
    points.extend({"kind": "bin", "id": item["id"], "label": item["label"], "latitude": item["latitude"], "longitude": item["longitude"]} for item in bins)
    points.append({"kind": "destination", "id": centre["id"], "label": centre["label"], "latitude": centre["latitude"], "longitude": centre["longitude"]})
    try:
        road_route = calculate_road_route(points, body.optimize_by)
    except ValueError as exc:
        raise HTTPException(status_code=503, detail={"code": "routing_unavailable", "message": str(exc) or "Routing is unavailable. No distance or time estimate was created."}) from exc
    route_points = road_route.pop("ordered_input_points")
    identifier = "ROUTE-" + uuid4().hex[:10].upper()
    source_simulated = store.simulated or any(row.get("simulated") for row in bins) or bool(vehicle.get("simulated")) or bool(centre.get("simulated"))
    record = {
        "id": identifier, "bin_ids": [row["id"] for row in route_points if row["kind"] == "bin"],
        "vehicle_id": vehicle["id"], "destination_id": centre["id"], "route_points": route_points,
        "distance_meters": road_route["distance_meters"], "duration_seconds": road_route["duration_seconds"],
        "geometry": road_route["geometry"], "provider": road_route["provider"], "profile": road_route["profile"],
        "optimized_by": road_route["optimized_by"], "capacity": capacity, "status": "planned",
        "created_at": _iso(datetime.now(timezone.utc)), "created_by": user["sub"], "source": "simulated" if source_simulated else "road_network",
        "simulated": source_simulated,
    }
    store.save("routes", record)
    existing_tasks = store.list("collections")
    for bin_record in bins:
        task = next((row for row in existing_tasks if row.get("bin_id") == bin_record["id"] and row.get("status") == "pending" and not row.get("route_id")), None)
        if task is None:
            task = {"id": "COL-" + uuid4().hex[:10].upper(), "created_at": _iso(datetime.now(timezone.utc)), "assigned_to": None}
        task.update({
            "bin_id": bin_record["id"], "category": bin_record.get("category"), "volume_liters": round(bin_volume_liters(bin_record), 1),
            "status": "pending", "scheduled_for": date.today().isoformat(), "vehicle_id": vehicle["id"], "route_id": identifier,
            "source": "simulated" if source_simulated else "manual", "simulated": source_simulated,
        })
        store.save("collections", task)
    return record


@router.get("/routes")
def list_routes(
    user: Optional[Dict[str, Any]] = Depends(optional_user),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    _read_access(user, store)
    routes = sorted(store.list("routes"), key=lambda row: row.get("created_at", ""), reverse=True)
    return {"data_mode": "simulated" if store.simulated else "connected", "simulated": store.simulated, "routes": routes}


@router.get("/schedule/recommendations")
def schedule_recommendations(
    cadence: str = "priority",
    user: Optional[Dict[str, Any]] = Depends(optional_user),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    _read_access(user, store)
    try:
        recommendations = recommend_schedule(store.list("bins"), cadence)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail={"code": "invalid_cadence", "message": str(exc)}) from exc
    open_bin_ids = {task.get("bin_id") for task in store.list("collections") if task.get("status") in {"pending", "assigned", "in_progress"}}
    recommendations = [row for row in recommendations if row["bin_id"] not in open_bin_ids]
    return {"cadence": cadence, "recommendations": recommendations, "simulated": store.simulated or any(row["simulated"] for row in recommendations)}


@router.post("/schedule/generate", status_code=201)
def generate_schedule(
    body: ScheduleRequest,
    user: Dict[str, Any] = Depends(require_dispatcher),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    try:
        recommendations = recommend_schedule(store.list("bins"), body.cadence, body.start_date)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail={"code": "invalid_cadence", "message": str(exc)}) from exc
    open_bin_ids = {task.get("bin_id") for task in store.list("collections") if task.get("status") in {"pending", "assigned", "in_progress"}}
    recommendations = [row for row in recommendations if row["bin_id"] not in open_bin_ids]
    created = []
    for item in recommendations:
        bin_record = _unique_record(store, "bins", item["bin_id"])
        record = {
            "id": "COL-" + uuid4().hex[:10].upper(), **item,
            "status": "pending", "created_at": _iso(datetime.now(timezone.utc)), "assigned_to": None,
            "vehicle_id": None, "route_id": None, "source": "simulated" if store.simulated or item["simulated"] else "schedule",
            "simulated": store.simulated or item["simulated"],
        }
        record["priority_reasons"] = calculate_priority(bin_record)["reasons"]
        store.save("collections", record)
        created.append(record)
    return {"cadence": body.cadence, "created_count": len(created), "collections": created, "simulated": store.simulated}


@router.get("/collections")
def list_collections(
    user: Optional[Dict[str, Any]] = Depends(optional_user),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    _read_access(user, store)
    tasks = sorted(store.list("collections"), key=lambda row: (row.get("scheduled_for", ""), row.get("created_at", "")), reverse=True)
    return {"data_mode": "simulated" if store.simulated else "connected", "simulated": store.simulated, "collections": tasks}


@router.patch("/collections/{collection_id}")
def update_collection(
    collection_id: str,
    body: CollectionUpdate,
    user: Dict[str, Any] = Depends(require_dispatcher),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    task = _unique_record(store, "collections", collection_id)
    changes = body.dict(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail={"code": "empty_update", "message": "Choose a status, staff member, or vehicle to update."})
    next_status = changes.get("status", task.get("status", "pending"))
    if next_status not in TASK_STATUSES:
        raise HTTPException(status_code=422, detail={"code": "invalid_status", "message": "Choose pending, assigned, in_progress, or completed."})
    current = task.get("status", "pending")
    transitions = {"pending": {"pending", "assigned"}, "assigned": {"pending", "assigned", "in_progress"}, "in_progress": {"in_progress", "completed"}, "completed": {"completed"}}
    if next_status not in transitions[current]:
        raise HTTPException(status_code=409, detail={"code": "invalid_transition", "message": "A collection cannot move from {} to {}.".format(current, next_status)})
    assigned_to = changes.get("assigned_to", task.get("assigned_to"))
    vehicle_id = changes.get("vehicle_id", task.get("vehicle_id"))
    if next_status == "assigned" and (not assigned_to or not vehicle_id):
        raise HTTPException(status_code=422, detail={"code": "assignment_incomplete", "message": "Select an authorized staff member and a vehicle before marking a collection assigned."})
    if "assigned_to" in changes and changes["assigned_to"]:
        if changes["assigned_to"] not in {staff["username"] for staff in _configured_staff()}:
            raise HTTPException(status_code=422, detail={"code": "unknown_staff", "message": "Assign only to an authorized account configured for the collection planner."})
    if vehicle_id:
        vehicle = _unique_record(store, "vehicles", vehicle_id)
        if not vehicle.get("available", True):
            raise HTTPException(status_code=409, detail={"code": "vehicle_unavailable", "message": "Select an available vehicle."})
        assigned_tasks = [row for row in store.list("collections") if row.get("vehicle_id") == vehicle_id and row.get("id") != collection_id and _reserves_vehicle_capacity(row)]
        bins = []
        for active_task in assigned_tasks:
            bin_record = store.get("bins", active_task.get("bin_id", ""))
            if bin_record:
                bins.append(bin_record)
        task_bin = store.get("bins", task.get("bin_id", ""))
        if task_bin and _reserves_vehicle_capacity({**task, **changes, "status": next_status, "vehicle_id": vehicle_id}):
            bins.append(task_bin)
        try:
            validate_vehicle_capacity(bins, vehicle)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail={"code": "vehicle_capacity_exceeded", "message": str(exc)}) from exc
    task.update(changes)
    task["status"] = next_status
    if next_status == "completed":
        task["completed_at"] = _iso(datetime.now(timezone.utc))
    elif current == "completed":
        task.pop("completed_at", None)
    task["updated_at"] = _iso(datetime.now(timezone.utc))
    task["updated_by"] = user["sub"]
    store.save("collections", task)
    return task


@router.get("/analytics")
def collection_analytics(
    user: Optional[Dict[str, Any]] = Depends(optional_user),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    _read_access(user, store)
    bins = store.list("bins")
    tasks = store.list("collections")
    routes = store.list("routes")
    enriched = [(item, calculate_priority(item)) for item in bins]
    by_day: Dict[str, Dict[str, int]] = {}
    for task in tasks:
        stamp = str(task.get("completed_at") or task.get("created_at") or "")[:10]
        if not stamp:
            continue
        counts = by_day.setdefault(stamp, {"completed": 0, "pending": 0})
        counts["completed" if task.get("status") == "completed" else "pending"] += 1
    distance = sum(float(route.get("distance_meters", 0.0)) for route in routes if isinstance(route.get("distance_meters"), (int, float))) / 1000.0
    high = sum(1 for _, priority in enriched if priority["level"] in {"High", "Critical"})
    requiring = sum(1 for item, _ in enriched if float(item.get("fill_pct", 0.0)) >= 80)
    completed = sum(1 for item in tasks if item.get("status") == "completed")
    efficiency = round(completed / len(tasks) * 100, 1) if tasks else None
    return {
        "data_mode": "simulated" if store.simulated else "connected", "simulated": store.simulated,
        "total_bins": len(bins), "requiring_collection": requiring, "high_priority_bins": high,
        "completed_collections": completed, "pending_collections": sum(1 for item in tasks if item.get("status") in {"pending", "assigned", "in_progress"}),
        "efficiency_pct": efficiency, "estimated_route_distance_km": round(distance, 2) if routes else None,
        "distance_source": "routed road-network plans" if routes else None,
        "trend": [{"date": day, **counts} for day, counts in sorted(by_day.items())[-14:]],
        "note": "Distance is shown only for saved routes returned by the configured road-network service." if routes else "No routed collection distance is available yet.",
    }


@router.get("/reports")
def collection_report(
    user: Optional[Dict[str, Any]] = Depends(optional_user),
    store: CollectionStore = Depends(get_store),
) -> Dict[str, Any]:
    """Return report rows for the UI to download without server-side file storage."""
    _read_access(user, store)
    return {"simulated": store.simulated, "bins": [_enriched_bin(row) for row in store.list("bins")], "collections": store.list("collections"), "routes": store.list("routes")}
