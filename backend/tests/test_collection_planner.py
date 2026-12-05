from datetime import datetime, timedelta, timezone

import pytest

import collection_planner as planner


def sample_bin(bin_id="BIN-1", fill=50, capacity=1000, history=None):
    return {
        "id": bin_id,
        "label": bin_id,
        "category": "recyclable",
        "latitude": 52.52,
        "longitude": 13.4,
        "capacity_liters": capacity,
        "fill_pct": fill,
        "history": history or [],
        "simulated": False,
    }


def test_priority_calculation_uses_fill_and_explains_result():
    critical = planner.calculate_priority(sample_bin(fill=97))
    medium = planner.calculate_priority(sample_bin(fill=55))

    assert critical["level"] == "Critical"
    assert any("97%" in reason for reason in critical["reasons"])
    assert medium["level"] == "Medium"


def test_fill_prediction_requires_history_and_reports_its_basis():
    now = datetime(2026, 12, 5, tzinfo=timezone.utc)
    history = [
        {"timestamp": (now - timedelta(days=days)).isoformat(), "fill_pct": fill, "source": "iot"}
        for days, fill in [(4, 20), (3, 30), (2, 40), (1, 50), (0, 60)]
    ]

    prediction = planner.predict_fill_level(sample_bin(fill=60, history=history), threshold_pct=80, now=now)

    assert prediction["hours_until_threshold"] == pytest.approx(48.0)
    assert prediction["basis"]["reading_count"] == 5
    assert prediction["basis"]["sources"] == ["iot"]
    assert prediction["simulated"] is False
    assert "not a trained AI model" in prediction["method"]


def test_vehicle_capacity_enforces_safety_margin():
    bins = [sample_bin("A", fill=60, capacity=1000), sample_bin("B", fill=20, capacity=1000)]
    vehicle = {"id": "TRUCK", "capacity_liters": 1000}

    result = planner.validate_vehicle_capacity(bins, vehicle)

    assert result["required_liters"] == 800
    assert result["safe_limit_liters"] == 900
    with pytest.raises(ValueError, match="safe limit"):
        planner.validate_vehicle_capacity(bins + [sample_bin("C", fill=20, capacity=1000)], vehicle)


def test_road_route_optimizer_uses_returned_road_cost_matrix(monkeypatch):
    table = {
        "code": "Ok",
        "durations": [
            [0, 1, 8, 9],
            [1, 0, 2, 4],
            [8, 2, 0, 1],
            [9, 4, 1, 0],
        ],
    }
    route = {
        "code": "Ok",
        "routes": [{
            "distance": 1250,
            "duration": 480,
            "geometry": {"type": "LineString", "coordinates": [[13.4, 52.5], [13.41, 52.51]]},
        }],
    }
    calls = []

    def fake_request(base_url, path):
        calls.append(path)
        return table if path.startswith("table/") else route

    monkeypatch.setattr(planner, "_road_request", fake_request)
    points = [
        {"kind": "start", "id": "V", "latitude": 52.5, "longitude": 13.4},
        {"kind": "bin", "id": "A", "latitude": 52.51, "longitude": 13.41},
        {"kind": "bin", "id": "B", "latitude": 52.52, "longitude": 13.42},
        {"kind": "destination", "id": "D", "latitude": 52.53, "longitude": 13.43},
    ]

    result = planner.calculate_road_route(points, base_url="https://router.example")

    assert [item["id"] for item in result["ordered_input_points"]] == ["V", "A", "B", "D"]
    assert result["distance_meters"] == 1250
    assert result["duration_seconds"] == 480
    assert len(calls) == 2


def test_optimizer_rejects_unconnected_road_matrix():
    with pytest.raises(ValueError, match="connected route"):
        planner.optimize_waypoint_order([[0, None, None], [None, 0, None], [None, None, 0]])


def test_scheduling_cadences_sort_by_priority_and_filter_daily_work():
    bins = [
        sample_bin("LOW", fill=20),
        sample_bin("MEDIUM", fill=55),
        sample_bin("HIGH", fill=82),
        sample_bin("CRITICAL", fill=97),
    ]

    daily = planner.recommend_schedule(bins, "daily", start_date=datetime(2026, 12, 5).date())
    weekly = planner.recommend_schedule(bins, "weekly", start_date=datetime(2026, 12, 5).date())
    priority = planner.recommend_schedule(bins, "priority", start_date=datetime(2026, 12, 5).date())

    assert [item["bin_id"] for item in daily] == ["CRITICAL", "HIGH"]
    assert {item["bin_id"] for item in weekly} == {"CRITICAL", "HIGH", "MEDIUM"}
    assert len(priority) == 3
    assert priority[0]["priority"] == "Critical"


def test_password_hash_and_expiring_role_token():
    encoded = planner.hash_password("a-long-example-password")
    assert planner.verify_password("a-long-example-password", encoded)
    assert not planner.verify_password("incorrect", encoded)

    token = planner.issue_token("ops-admin", "admin", "secret", now=1000)
    assert planner.decode_token(token, "secret", now=1001)["role"] == "admin"
    with pytest.raises(Exception):
        planner.decode_token(token, "wrong-secret", now=1001)
