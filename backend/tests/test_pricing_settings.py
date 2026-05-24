"""Backend tests for Pricing Settings (Settings page)"""
import os
import time
import requests
import pytest

BASE_URL = os.environ['REACT_APP_BACKEND_URL'].rstrip('/')
ADMIN_EMAIL = "admin@precisionauto.com"
ADMIN_PASSWORD = "admin123"


@pytest.fixture(scope="module")
def admin_session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, f"Admin login failed: {r.text}"
    return s


@pytest.fixture(scope="module")
def user_session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    email = f"TEST_user_{int(time.time())}@test.com"
    r = s.post(f"{BASE_URL}/api/auth/register", json={"email": email, "password": "pass1234", "name": "Test User"})
    assert r.status_code == 200, f"Register failed: {r.text}"
    return s


class TestPricingSettings:
    def test_get_pricing_requires_auth(self):
        r = requests.get(f"{BASE_URL}/api/settings/pricing")
        assert r.status_code == 401

    def test_admin_get_pricing_defaults(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/settings/pricing")
        assert r.status_code == 200
        data = r.json()
        assert "diagnostic_rate" in data
        assert "labor_tiers" in data
        assert "standard_part_tiers" in data
        assert "high_visibility_gp_percentage" in data
        assert isinstance(data["labor_tiers"], list) and len(data["labor_tiers"]) >= 1
        assert isinstance(data["standard_part_tiers"], list) and len(data["standard_part_tiers"]) >= 1

    def test_admin_reset_pricing(self, admin_session):
        r = admin_session.post(f"{BASE_URL}/api/settings/pricing/reset")
        assert r.status_code == 200
        data = r.json()
        assert data["diagnostic_rate"] == 300.0
        assert data["high_visibility_gp_percentage"] == 12.0

    def test_admin_update_pricing(self, admin_session):
        new_settings = {
            "diagnostic_rate": 350.0,
            "high_visibility_gp_percentage": 15.0,
            "labor_tiers": [
                {"min_hours": 0.0, "max_hours": 5.0, "rate": 210.0},
                {"min_hours": 5.1, "max_hours": None, "rate": 160.0},
            ],
            "standard_part_tiers": [
                {"min_cost": 0.0, "max_cost": 100.0, "multiplier": 2.5},
                {"min_cost": 101.0, "max_cost": None, "multiplier": 1.5},
            ],
        }
        r = admin_session.put(f"{BASE_URL}/api/settings/pricing", json=new_settings)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["diagnostic_rate"] == 350.0
        assert data["high_visibility_gp_percentage"] == 15.0
        assert len(data["labor_tiers"]) == 2

        # Verify persistence via GET
        r = admin_session.get(f"{BASE_URL}/api/settings/pricing")
        assert r.status_code == 200
        got = r.json()
        assert got["diagnostic_rate"] == 350.0
        assert len(got["labor_tiers"]) == 2

        # Reset
        admin_session.post(f"{BASE_URL}/api/settings/pricing/reset")

    def test_non_admin_cannot_update(self, user_session):
        payload = {
            "diagnostic_rate": 999.0,
            "high_visibility_gp_percentage": 50.0,
            "labor_tiers": [{"min_hours": 0.0, "max_hours": None, "rate": 1.0}],
            "standard_part_tiers": [{"min_cost": 0.0, "max_cost": None, "multiplier": 1.0}],
        }
        r = user_session.put(f"{BASE_URL}/api/settings/pricing", json=payload)
        assert r.status_code == 403

    def test_non_admin_cannot_reset(self, user_session):
        r = user_session.post(f"{BASE_URL}/api/settings/pricing/reset")
        assert r.status_code == 403

    def test_non_admin_can_read(self, user_session):
        r = user_session.get(f"{BASE_URL}/api/settings/pricing")
        assert r.status_code == 200
