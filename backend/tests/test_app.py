"""Backend tests for Automotive Service Estimation Tool"""
import os
import time
import requests
import pytest

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', 'https://bmw-estimate.preview.emergentagent.com').rstrip('/')
ADMIN_EMAIL = "admin@precisionauto.com"
ADMIN_PASSWORD = "admin123"


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def auth_session(session):
    r = session.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, f"Login failed: {r.status_code} {r.text}"
    return session


# Auth tests
class TestAuth:
    def test_login_success(self, session):
        r = session.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
        assert r.status_code == 200
        data = r.json()
        assert data["email"] == ADMIN_EMAIL
        assert data["role"] == "admin"
        assert "access_token" in r.cookies

    def test_login_invalid(self, session):
        s = requests.Session()
        r = s.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": "wrong"})
        assert r.status_code == 401

    def test_me(self, auth_session):
        r = auth_session.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 200
        assert r.json()["email"] == ADMIN_EMAIL

    def test_register_new_user(self, session):
        s = requests.Session()
        s.headers.update({"Content-Type": "application/json"})
        email = f"TEST_user_{int(time.time())}@test.com"
        r = s.post(f"{BASE_URL}/api/auth/register", json={"email": email, "password": "pass1234", "name": "Test User"})
        assert r.status_code == 200, r.text
        assert r.json()["email"] == email.lower()

    def test_register_duplicate(self, session):
        r = session.post(f"{BASE_URL}/api/auth/register", json={"email": ADMIN_EMAIL, "password": "x", "name": "x"})
        assert r.status_code == 400

    def test_unauthenticated_me(self):
        r = requests.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 401


# Quotation CRUD tests
class TestQuotations:
    def test_create_get_delete(self, auth_session):
        payload = {
            "customer_name": "TEST_John Doe",
            "vehicle_model": "BMW 320i 2020",
            "job_card_number": "JC-TEST-001",
            "line_items": [
                {"item_type": "Labor", "description": "Engine repair", "cost_or_hours": 3, "unit_price": 200, "quantity": 1, "line_total": 600}
            ],
            "totals": {"total_labor": 600, "total_parts": 0, "subtotal": 600, "vat": 30, "grand_total": 630, "gp_percentage": 50},
            "internal_notes": "TEST: Customer prefers OEM parts only"
        }
        r = auth_session.post(f"{BASE_URL}/api/quotations", json=payload)
        assert r.status_code == 200, r.text
        created = r.json()
        assert created["customer_name"] == "TEST_John Doe"
        assert created.get("internal_notes") == "TEST: Customer prefers OEM parts only"
        qid = created["id"]

        # GET list - verify internal_notes returned
        r = auth_session.get(f"{BASE_URL}/api/quotations")
        assert r.status_code == 200
        items = r.json()
        assert isinstance(items, list)
        match = [q for q in items if q.get("id") == qid]
        assert len(match) == 1, "Created quotation missing from list"
        assert match[0].get("internal_notes") == "TEST: Customer prefers OEM parts only"

        # GET by id
        r = auth_session.get(f"{BASE_URL}/api/quotations/{qid}")
        assert r.status_code == 200
        single = r.json()
        assert single["customer_name"] == "TEST_John Doe"
        assert single.get("internal_notes") == "TEST: Customer prefers OEM parts only"

        # PUT update internal_notes only
        r = auth_session.put(f"{BASE_URL}/api/quotations/{qid}", json={"internal_notes": "TEST: Updated note - rush job"})
        assert r.status_code == 200, r.text
        updated = r.json()
        assert updated.get("internal_notes") == "TEST: Updated note - rush job"
        # Verify other fields untouched
        assert updated["customer_name"] == "TEST_John Doe"
        assert updated["job_card_number"] == "JC-TEST-001"

        # Verify persistence after PUT
        r = auth_session.get(f"{BASE_URL}/api/quotations/{qid}")
        assert r.json()["internal_notes"] == "TEST: Updated note - rush job"

        # DELETE
        r = auth_session.delete(f"{BASE_URL}/api/quotations/{qid}")
        assert r.status_code == 200

        # Verify deletion
        r = auth_session.get(f"{BASE_URL}/api/quotations/{qid}")
        assert r.status_code == 404

    def test_create_quotation_without_internal_notes_defaults_empty(self, auth_session):
        payload = {
            "customer_name": "TEST_NoNotes",
            "vehicle_model": "MINI Cooper",
            "job_card_number": "JC-TEST-002",
            "line_items": [
                {"item_type": "Diagnostic", "description": "Scan", "cost_or_hours": 1, "unit_price": 300, "quantity": 1, "line_total": 300}
            ],
            "totals": {"total_labor": 0, "total_parts": 0, "subtotal": 300, "vat": 15, "grand_total": 315, "gp_percentage": 0}
        }
        r = auth_session.post(f"{BASE_URL}/api/quotations", json=payload)
        assert r.status_code == 200, r.text
        created = r.json()
        # internal_notes should default to empty string
        assert created.get("internal_notes") == ""
        # cleanup
        auth_session.delete(f"{BASE_URL}/api/quotations/{created['id']}")

    def test_quotations_require_auth(self):
        r = requests.get(f"{BASE_URL}/api/quotations")
        assert r.status_code == 401
