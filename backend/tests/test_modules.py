import pytest

from fastapi.testclient import TestClient
from PIL import Image
from io import BytesIO

import collection_planner as planner
import main
import modules
from modules import carbon_summary, completed_collection_summary, rounded_location


@pytest.fixture
def api_client(tmp_path, monkeypatch):
    store = planner.CollectionStore(mongodb_uri="", sqlite_path=tmp_path / "modules.sqlite3")
    app = main.app
    app.dependency_overrides[planner.get_store] = lambda: store
    app.dependency_overrides[planner.require_admin] = lambda: {"sub": "test-admin", "role": "admin"}
    app.dependency_overrides[planner.require_dispatcher] = lambda: {"sub": "test-dispatcher", "role": "dispatcher"}
    monkeypatch.setattr(modules, "EVIDENCE_DIR", tmp_path / "evidence")
    client = TestClient(app)
    yield client
    app.dependency_overrides.clear()


def test_location_requires_consent_and_is_coarsened():
    with pytest.raises(ValueError, match="explicit location permission"):
        rounded_location(52.52044, 13.40521, False)

    assert rounded_location(52.52044, 13.40521, True) == {"latitude": 52.52, "longitude": 13.405}


def test_collection_volume_is_not_mislabeled_as_material_recovery():
    summary = completed_collection_summary([
        {"status": "completed", "category": "recyclable", "volume_liters": 120},
        {"status": "pending", "category": "organic", "volume_liters": 30},
        {"status": "completed", "category": "organic", "volume_liters": 45},
    ])

    assert summary["completed_collection_volume_liters"] == 165
    assert summary["volume_by_category_liters"] == {"recyclable": 120, "organic": 45, "general": 0}
    assert summary["estimated_recovered_kg"] is None
    assert summary["material_value"] is None


def test_carbon_summary_requires_factors_instead_of_inventing_savings():
    summary = carbon_summary([{"status": "completed", "category": "recyclable", "volume_liters": 60, "completed_at": "2026-11-08T10:00:00+00:00"}])

    assert summary["completed_collection_volume_liters"] == 60
    assert summary["estimated_avoided_emissions_kg_co2e"] is None
    assert summary["emission_factor_source"] is None
    assert "not configured" in summary["method"]
    assert summary["monthly_report"] == [{"period": "2026-11", "completed_collections": 1, "volume_liters": 60}]
    assert summary["yearly_report"] == [{"period": "2026", "completed_collections": 1, "volume_liters": 60}]


def test_public_reports_require_review_and_keep_approximate_location(api_client):
    image = BytesIO()
    Image.new("RGB", (12, 12), color=(20, 120, 80)).save(image, format="PNG")
    response = api_client.post(
        "/api/modules/community/reports",
        data={"category": "litter", "description": "Litter beside the public park entrance.", "location_consent": "true", "latitude": "52.52044", "longitude": "13.40521"},
        files={"image": ("evidence.png", image.getvalue(), "image/png")},
    )
    assert response.status_code == 201
    report_id = response.json()["id"]
    assert api_client.get("/api/modules/community/reports").json()["count"] == 0

    admin_rows = api_client.get("/api/modules/community/reports/admin").json()["reports"]
    assert admin_rows[0]["evidence_available"] is True
    approved = api_client.patch(f"/api/modules/community/reports/{report_id}", json={"status": "approved"})
    assert approved.status_code == 200
    public = api_client.get("/api/modules/community/reports").json()
    assert public["count"] == 1
    assert public["reports"][0]["location"] == {"latitude": 52.52, "longitude": 13.405}
    evidence = api_client.get(f"/api/modules/community/reports/{report_id}/evidence")
    assert evidence.status_code == 200
    assert evidence.headers["content-type"] == "image/png"


def test_recycler_listings_are_private_until_admin_approval_and_enquiries_are_saved(api_client):
    payload = {
        "name": "Community Materials Centre",
        "location": "North district service area",
        "accepted_materials": ["paper", "glass"],
        "services": "Public drop-off by appointment.",
        "contact_email": "recycler@example.org",
        "website": "https://example.org",
    }
    created = api_client.post("/api/modules/recyclers", json=payload)
    assert created.status_code == 201
    facility_id = created.json()["facility"]["id"]
    assert api_client.get("/api/modules/recyclers").json()["facilities"] == []

    approved = api_client.patch(f"/api/modules/recyclers/{facility_id}", json={"status": "approved"})
    assert approved.status_code == 200
    listed = api_client.get("/api/modules/recyclers?material=paper").json()["facilities"]
    assert len(listed) == 1
    assert listed[0]["id"] == facility_id

    enquiry = api_client.post("/api/modules/recyclers/enquiries", json={"facility_id": facility_id, "message": "Do you accept clean glass jars?"})
    assert enquiry.status_code == 201
    assert enquiry.json()["accepted"] is True
    admin_enquiries = api_client.get("/api/modules/recyclers/enquiries/admin").json()["enquiries"]
    assert admin_enquiries[0]["facility_id"] == facility_id


def test_admin_review_endpoints_reject_anonymous_access(api_client):
    main.app.dependency_overrides.pop(planner.require_admin)
    try:
        response = api_client.get("/api/modules/community/reports/admin")
        assert response.status_code == 401
    finally:
        main.app.dependency_overrides[planner.require_admin] = lambda: {"sub": "test-admin", "role": "admin"}


def test_admin_certificate_issue_verify_and_audit(api_client):
    response = api_client.post("/api/modules/certificates/issue", json={
        "recipient_name": "Sample Participant",
        "activity_title": "Approved community recycling activity",
        "evidence_reference": "ACTIVITY-REVIEW-2026-01",
    })
    assert response.status_code == 201
    certificate = response.json()["certificate"]
    assert certificate["status"] == "admin_approved"

    verified = api_client.get(f"/api/modules/certificates/verify/{certificate['id']}")
    assert verified.status_code == 200
    assert verified.json()["valid"] is True
    assert verified.json()["certificate"]["recipient_name"] == "Sample Participant"

    audit = api_client.get("/api/modules/security/audit")
    assert audit.status_code == 200
    assert audit.json()["events"][0]["action"] == "certificate.issued"


def test_municipality_portal_returns_store_records_for_dispatcher(api_client):
    response = api_client.get("/api/modules/municipality/overview")
    assert response.status_code == 200
    payload = response.json()
    assert payload["data_mode"] == "simulated"
    assert "bins" in payload and "collections" in payload and "community_reports" in payload
    assert payload["summary"]["total_bins"] == len(payload["bins"])
