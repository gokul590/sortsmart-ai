"""SortSmart image-classification API.

The service never stores uploaded image bytes. Supply a trained Keras model and
its matching class_names.json to enable real predictions.
"""

from __future__ import annotations

import io
import json
import logging
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import numpy as np
from dotenv import load_dotenv
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool

load_dotenv()
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("sortsmart")

ROOT = Path(__file__).resolve().parent
MODEL_PATH = Path(os.getenv("MODEL_PATH", ROOT / "models" / "sortsmart.keras"))
CLASS_NAMES_PATH = Path(os.getenv("CLASS_NAMES_PATH", ROOT / "models" / "class_names.json"))
EVALUATION_PATH = Path(os.getenv("EVALUATION_PATH", ROOT / "models" / "evaluation.json"))
IMAGE_SIZE = int(os.getenv("MODEL_INPUT_SIZE", "224"))
MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_MB", "8")) * 1024 * 1024
CONFIDENCE_THRESHOLD = float(os.getenv("CONFIDENCE_THRESHOLD", "0.60"))
ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp"}
VALID_CLASSES = {"recyclable", "organic", "general"}
DEFAULT_CLASS_NAMES = ["general", "organic", "recyclable"]
MONGODB_URI = os.getenv("MONGODB_URI", "").strip()
MONGODB_DATABASE = os.getenv("MONGODB_DATABASE", "sortsmart")
MONGODB_COLLECTION = os.getenv("MONGODB_COLLECTION", "predictions")

DISPOSAL_GUIDANCE = {
    "recyclable": "Empty and rinse containers, keep paper dry, and use your local recycling stream. Accepted materials vary by area.",
    "organic": "Separate food and garden scraps for a home or community compost program where available. Keep packaging out of the compost bin.",
    "general": "Place this item in residual waste. Check local guidance for special drop-off options before disposal.",
}

model: Optional[Any] = None
class_names: list[str] = DEFAULT_CLASS_NAMES
model_error: Optional[str] = None
mongo_client: Optional[Any] = None


def load_model() -> None:
    global model, class_names, model_error
    if not MODEL_PATH.is_file():
        model_error = f"Model file not found: {MODEL_PATH}"
        logger.info("Model is not configured; inference endpoint will return 503.")
        return

    try:
        if CLASS_NAMES_PATH.is_file():
            loaded = json.loads(CLASS_NAMES_PATH.read_text(encoding="utf-8"))
            if not isinstance(loaded, list) or not all(isinstance(label, str) for label in loaded):
                raise ValueError("class_names.json must contain a JSON array of class names")
            class_names = [label.strip().lower() for label in loaded]
        else:
            class_names = DEFAULT_CLASS_NAMES
            logger.warning("class_names.json is missing; using the documented default order: %s", class_names)

        if len(class_names) != 3 or set(class_names) != VALID_CLASSES:
            raise ValueError("Model classes must be exactly recyclable, organic, and general")

        # Keras 3 uses safe deserialization by default. The model is loaded
        # without its training configuration because this API only predicts.
        from tensorflow import keras

        model = keras.models.load_model(MODEL_PATH, compile=False)
        model_error = None
        logger.info("Loaded classifier model from %s", MODEL_PATH)
    except Exception as exc:  # Keep health/status routes available for setup help.
        model = None
        model_error = str(exc)
        logger.exception("Could not load SortSmart model")


def get_mongo_collection() -> Optional[Any]:
    global mongo_client
    if not MONGODB_URI:
        return None
    try:
        if mongo_client is None:
            from pymongo import MongoClient

            mongo_client = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=1800)
        return mongo_client[MONGODB_DATABASE][MONGODB_COLLECTION]
    except Exception:
        logger.exception("MongoDB is unavailable")
        return None


def save_prediction(client_id: str, record: dict[str, Any]) -> bool:
    collection = get_mongo_collection()
    if collection is None:
        return False
    try:
        collection.insert_one({"client_id": client_id, **record})
        return True
    except Exception:
        logger.exception("Could not save prediction metadata")
        return False


def read_analytics(client_id: str) -> dict[str, Any]:
    collection = get_mongo_collection()
    if collection is None:
        return {"storage_enabled": False, "total": 0, "categories": {key: 0 for key in VALID_CLASSES}, "days": []}
    try:
        rows = list(collection.find({"client_id": client_id}, {"_id": 0, "predicted_class": 1, "confidence": 1, "created_at": 1}).sort("created_at", -1).limit(1000))
        counts = {key: 0 for key in VALID_CLASSES}
        by_day: dict[str, int] = {}
        for row in rows:
            category = row.get("predicted_class")
            if category in counts:
                counts[category] += 1
            stamp = row.get("created_at")
            if isinstance(stamp, datetime):
                # PyMongo returns naïve UTC datetimes unless tz_aware is set.
                normalized = stamp.replace(tzinfo=timezone.utc) if stamp.tzinfo is None else stamp.astimezone(timezone.utc)
                day = normalized.date().isoformat()
                by_day[day] = by_day.get(day, 0) + 1
        return {"storage_enabled": True, "total": len(rows), "categories": counts, "days": [{"date": date, "scans": count} for date, count in sorted(by_day.items())]}
    except Exception:
        logger.exception("Could not load analytics metadata")
        return {"storage_enabled": False, "total": 0, "categories": {key: 0 for key in VALID_CLASSES}, "days": []}


def client_id_is_valid(value: Optional[str]) -> bool:
    return bool(value and len(value) <= 100 and re.fullmatch(r"[A-Za-z0-9._-]+", value))


def run_inference(pixels: np.ndarray) -> np.ndarray:
    if model is None:
        raise RuntimeError("Model is not configured")
    return np.asarray(model.predict(pixels, verbose=0), dtype=np.float64).reshape(-1)


app = FastAPI(
    title="SortSmart AI API",
    description="Educational waste image classification API. Predictions require a configured trained model.",
    version="1.0.0",
    docs_url="/docs",
)

default_origins = "http://localhost:3000,http://127.0.0.1:3000"
origins = [item.strip() for item in os.getenv("CORS_ORIGINS", default_origins).split(",") if item.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Content-Type", "X-Client-ID", "Authorization", "X-IOT-Token"],
)


@app.on_event("startup")
def startup() -> None:
    load_model()


@app.on_event("shutdown")
def shutdown() -> None:
    if mongo_client is not None:
        mongo_client.close()


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "model_configured": model is not None,
        "model_error": model_error if model is None else None,
        "database_configured": bool(MONGODB_URI),
    }


@app.get("/api/model-info")
def model_info() -> dict[str, Any]:
    evaluation: Optional[dict[str, Any]] = None
    if EVALUATION_PATH.is_file():
        try:
            evaluation = json.loads(EVALUATION_PATH.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            logger.exception("Could not read model evaluation report")
    return {
        "model_configured": model is not None,
        "class_names": class_names if model is not None else [],
        "evaluation": evaluation,
    }


@app.post("/api/predict")
async def predict(
    file: UploadFile = File(...),
    x_client_id: Optional[str] = Header(default=None, alias="X-Client-ID"),
) -> dict[str, Any]:
    if model is None:
        raise HTTPException(
            status_code=503,
            detail={"code": "model_not_configured", "message": "Add the trained .keras model and class_names.json, then restart the API."},
        )
    if file.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(status_code=415, detail={"code": "unsupported_image", "message": "Upload a JPG, PNG, or WEBP image."})

    image_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(image_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail={"code": "image_too_large", "message": f"Image must be no larger than {MAX_UPLOAD_BYTES // (1024 * 1024)} MB."})
    if not image_bytes:
        raise HTTPException(status_code=400, detail={"code": "empty_image", "message": "The uploaded image is empty."})

    try:
        with Image.open(io.BytesIO(image_bytes)) as source:
            source.verify()
        with Image.open(io.BytesIO(image_bytes)) as source:
            rgb = source.convert("RGB").resize((IMAGE_SIZE, IMAGE_SIZE), Image.Resampling.BILINEAR)
            pixels = np.asarray(rgb, dtype=np.float32)[None, ...]
    except (UnidentifiedImageError, OSError, ValueError):
        raise HTTPException(status_code=400, detail={"code": "invalid_image", "message": "The uploaded file could not be decoded as an image."}) from None

    try:
        output = await run_in_threadpool(run_inference, pixels)
        if output.size != len(class_names):
            raise ValueError("Model output count does not match class_names.json")
        if np.any(output < 0) or np.any(output > 1) or not np.isclose(output.sum(), 1.0, atol=0.03):
            shifted = output - np.max(output)
            exp = np.exp(shifted)
            output = exp / exp.sum()
        winner = int(np.argmax(output))
        category = class_names[winner]
        confidence = float(output[winner])
        probabilities = {name: round(float(probability), 6) for name, probability in zip(class_names, output)}
    except Exception as exc:
        logger.exception("Model inference failed")
        raise HTTPException(status_code=500, detail={"code": "inference_failed", "message": "The model could not analyze this image. Check the backend model settings."}) from exc

    created_at = datetime.now(timezone.utc)
    filename = Path(file.filename or "uploaded-item").name[:120]
    guidance = DISPOSAL_GUIDANCE[category]
    stored = False
    if client_id_is_valid(x_client_id):
        stored = await run_in_threadpool(save_prediction, x_client_id, {
            "predicted_class": category,
            "confidence": confidence,
            "created_at": created_at,
            "filename": filename,
            "disposal_recommendation": guidance,
        })

    return {
        "predicted_class": category,
        "confidence": confidence,
        "uncertain": confidence < CONFIDENCE_THRESHOLD,
        "probabilities": probabilities,
        "disposal_recommendation": guidance,
        "created_at": created_at.isoformat(),
        "metadata_saved_to_database": stored,
    }


@app.get("/api/analytics")
async def analytics(client_id: str) -> dict[str, Any]:
    if not client_id_is_valid(client_id):
        raise HTTPException(status_code=400, detail={"code": "invalid_client_id", "message": "A valid client_id is required."})
    return await run_in_threadpool(read_analytics, client_id)


from collection_planner import router as collection_router
from modules import router as modules_router

app.include_router(collection_router)
app.include_router(modules_router)
