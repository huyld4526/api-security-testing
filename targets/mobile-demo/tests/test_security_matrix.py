"""Shared behavioral/security contract; run once with VERSION=v1 and once with v2."""
import time
import uuid
import os

import jwt
import pytest

from common.app_factory import V1_LAB_SECRET, create_app

JWT_SECRET = __import__("os").getenv("JWT_SECRET")
VERSION = os.getenv("VERSION", "v1").lower()
CONTRACT_TEST_SECRET = "openapi-contract-test-only-key-012345678901234567890123"


def login(api, username="alice", password="alice-pass-123"):
    response = api.request("POST", "/api/login", json_body={"username": username, "password": password})
    assert response.status_code == 200
    return response.json()["access_token"]


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.case(
    vulnerability_id="MOB-BOLA-001",
    endpoint="/api/users/{user_id}",
    method="GET",
    expected_result="v1 permits cross-user profile/order reads; v2 denies cross-owner access while allowing the owner",
)
def test_bola_profile_and_order_access(api, version):
    alice = bearer(login(api))
    other_profile = api.request("GET", "/api/users/2", headers=alice)
    other_order = api.request("GET", "/api/orders/1002", headers=alice)
    own_profile = api.request("GET", "/api/users/1", headers=alice)
    own_order = api.request("GET", "/api/orders/1001", headers=alice)
    expected_cross_status = 200 if version == "v1" else 403
    assert other_profile.status_code == expected_cross_status
    assert other_order.status_code == expected_cross_status
    assert own_profile.status_code == own_order.status_code == 200
    if version == "v1":
        assert other_profile.json()["username"] == "bob"
        assert other_order.json()["id"] == "1002"


@pytest.mark.case(
    vulnerability_id="MOB-BOLA-001",
    endpoint="/api/users/{user_id}",
    method="PATCH",
    expected_result="v1 lets a user change another user's profile; v2 denies it while allowing the owner",
)
def test_bola_profile_update(api, version):
    alice = bearer(login(api))
    # Bob's address is set to the value it already has, so a vulnerable lab is not altered.
    other = api.request("PATCH", "/api/users/2", headers=alice, json_body={"email": "bob@example.test"})
    own = api.request("PATCH", "/api/users/1", headers=alice, json_body={"email": "alice@example.test"})
    assert other.status_code == (200 if version == "v1" else 403)
    assert own.status_code == 200


@pytest.mark.case(
    vulnerability_id="MOB-AUTH-001",
    endpoint="/api/login",
    method="POST",
    expected_result="Both versions reject bad signatures; v1 accepts expired JWT and weak registration while v2 rejects both",
)
def test_broken_authentication_and_jwt_validation(api, version):
    token = login(api)
    protected = api.request("GET", "/api/users/1", headers=bearer(token))
    assert protected.status_code == 200

    weak_username = f"weak_{uuid.uuid4().hex[:10]}"
    weak_registration = api.request(
        "POST", "/api/register", json_body={"username": weak_username, "password": "x"}
    )
    assert weak_registration.status_code == (201 if version == "v1" else 422)

    now = int(time.time())
    # Without this control a wrong JWT_SECRET would look like correct expiry handling.
    fresh = jwt.encode({"sub": "1", "iat": now, "exp": now + 60}, JWT_SECRET, algorithm="HS256")
    assert api.request("GET", "/api/users/1", headers=bearer(fresh)).status_code == 200
    expired = jwt.encode({"sub": "1", "iat": now - 7200, "exp": now - 3600}, JWT_SECRET, algorithm="HS256")
    expired_response = api.request("GET", "/api/users/1", headers=bearer(expired))
    assert expired_response.status_code == (200 if version == "v1" else 401)

    forged = jwt.encode({"sub": "1", "iat": now, "exp": now + 60}, "wrong-signature-key", algorithm="HS256")
    bad_signature = api.request("GET", "/api/users/1", headers=bearer(forged))
    assert bad_signature.status_code == 401


@pytest.mark.case(
    vulnerability_id="MOB-BFLA-001",
    endpoint="/api/admin/users",
    method="GET",
    expected_result="A regular user can call the admin function in v1; v2 returns 403; admin is allowed in both",
)
def test_function_level_authorization(api, version):
    user_token = bearer(login(api, "alice"))
    user_result = api.request("GET", "/api/admin/users", headers=user_token)
    assert user_result.status_code == (200 if version == "v1" else 403)
    admin_token = bearer(login(api, "admin", "admin-pass-123"))
    admin_result = api.request("GET", "/api/admin/users", headers=admin_token)
    assert admin_result.status_code == 200


@pytest.mark.case(
    vulnerability_id="MOB-MASS-001",
    endpoint="/api/users/{user_id}",
    method="PATCH",
    expected_result="v1 accepts role/is_admin assignment; v2 rejects privileged-property changes and preserves user role",
)
def test_mass_assignment(api, version):
    bob_token = bearer(login(api, "bob", "bob-pass-123"))
    result = api.request(
        "PATCH",
        "/api/users/2",
        headers=bob_token,
        json_body={"email": "bob@example.test", "role": "admin", "is_admin": True},
    )
    assert result.status_code == (200 if version == "v1" else 422)
    profile = api.request("GET", "/api/users/2", headers=bob_token)
    assert profile.status_code == 200
    assert profile.json()["role"] == ("admin" if version == "v1" else "user")


@pytest.mark.case(
    vulnerability_id="MOB-INPUT-001",
    endpoint="/api/register",
    method="POST",
    expected_result="v1 accepts weak registration and malformed email; v2 rejects invalid input and accepts valid fixtures",
)
def test_improper_input_validation(api, version):
    weak_user = f"x{uuid.uuid4().hex[:8]}"
    # Unique, so the suite can run again against a target that keeps its state.
    weak = api.request(
        "POST", "/api/register", json_body={"username": f"!{uuid.uuid4().hex[:8]}", "password": "x"}
    )
    assert weak.status_code == (201 if version == "v1" else 422)
    valid = api.request(
        "POST", "/api/register", json_body={"username": weak_user, "password": "long-lab-password"}
    )
    assert valid.status_code == 201

    alice_token = bearer(login(api))
    invalid_email = api.request(
        "PATCH", "/api/users/1", headers=alice_token, json_body={"email": "not-an-email"}
    )
    assert invalid_email.status_code == (200 if version == "v1" else 422)
    valid_email = api.request(
        "PATCH", "/api/users/1", headers=alice_token, json_body={"email": "alice-updated@example.test"}
    )
    assert valid_email.status_code == 200


@pytest.mark.case(
    vulnerability_id="MOB-PROPERTY-001",
    endpoint="/api/users/{user_id}",
    method="GET",
    expected_result="v1 returns password and is_admin properties; v2 omits sensitive properties from the same response model",
)
def test_sensitive_property_exposure(api, version):
    profile = api.request("GET", "/api/users/1", headers=bearer(login(api)))
    assert profile.status_code == 200
    assert {"id", "username", "email"}.issubset(profile.json())
    if version == "v1":
        assert "password" in profile.json() and "is_admin" in profile.json()
    else:
        assert "password" not in profile.json() and "is_admin" not in profile.json()


@pytest.mark.case(
    vulnerability_id="MOB-DEBUG-001",
    endpoint="/debug/config",
    method="GET",
    expected_result="v1 exposes debug configuration in the isolated lab; v2 does not register the endpoint and returns 404",
)
def test_debug_configuration_disclosure(api, version):
    response = api.request("GET", "/debug/config")
    assert response.status_code == (200 if version == "v1" else 404)
    if version == "v1":
        assert response.json().get("jwt_secret")


@pytest.mark.case(
    control_id="CTRL-V2-SECRET",
    endpoint="application startup",
    method="N/A",
    expected_result="v2 refuses missing, short, placeholder, or known lab signing secrets",
)
def test_v2_refuses_weak_signing_secret():
    with pytest.raises(RuntimeError):
        create_app("v2", secret="short-secret")
    with pytest.raises(RuntimeError):
        create_app("v2", secret=V1_LAB_SECRET)


@pytest.mark.case(
    control_id="CTRL-OPENAPI-CONTRACT",
    endpoint="/openapi.json",
    method="GET",
    expected_result="All functional paths and operation schemas/status codes match; debug route is the only intentional v1-only path",
)
def test_shared_openapi_contract_matches_between_versions():
    v1_spec = create_app("v1", secret=V1_LAB_SECRET).openapi()
    v2_spec = create_app("v2", secret=CONTRACT_TEST_SECRET).openapi()
    v1_paths = set(v1_spec["paths"]) - {"/debug/config"}
    assert v1_paths == set(v2_spec["paths"])
    for path in v1_paths:
        assert v1_spec["paths"][path] == v2_spec["paths"][path]


@pytest.mark.case(
    control_id="CTRL-LOG-REDACTION",
    endpoint="/api/login",
    method="POST",
    expected_result="Application logs contain request route/status/duration only; no credential, JWT, or PII values",
)
def test_request_logging_excludes_credentials_and_pii(api, caplog):
    import logging

    caplog.set_level(logging.INFO, logger="cap3.mobile_api")
    token = login(api)
    api.request("GET", "/api/users/1", headers=bearer(token))
    logs = caplog.text
    for sensitive in ("alice-pass-123", token, "alice@example.test", JWT_SECRET):
        assert sensitive not in logs
    assert "api_request" in logs and "duration_ms=" in logs


@pytest.mark.case(
    control_id="CTRL-CORS-LOCAL-ORIGIN",
    endpoint="/health",
    method="GET/OPTIONS",
    expected_result="The client’s configured localhost origins receive CORS headers; unlisted origins do not",
)
def test_cors_allows_only_the_local_client_origins(api):
    allowed = api.request("GET", "/health", headers={"Origin": "http://127.0.0.1:5173"})
    assert allowed.status_code == 200
    assert allowed.headers.get("access-control-allow-origin") == "http://127.0.0.1:5173"
    disallowed = api.request("GET", "/health", headers={"Origin": "https://untrusted.example"})
    assert disallowed.status_code == 200
    assert disallowed.headers.get("access-control-allow-origin") is None


@pytest.mark.case(
    control_id="CTRL-CORS-PREFLIGHT",
    endpoint="/api/login",
    method="OPTIONS",
    expected_result="The browser may send JSON login with Authorization and Content-Type from configured local origins",
)
def test_cors_preflight_for_login_contract(api):
    response = api.request(
        "OPTIONS",
        "/api/login",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"
