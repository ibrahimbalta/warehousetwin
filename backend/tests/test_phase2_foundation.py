"""Phase 2 Core Foundation Tests: RFC 6238 TOTP MFA Login Enforcement & SSRF Outbound Protection."""

import pytest

from app.core.network import SSRFError, validate_outbound_url
from app.core.security import compute_totp, generate_totp_secret, verify_totp


class TestTotpAndMfaLogin:
    def test_totp_rfc6238_roundtrip(self):
        secret = generate_totp_secret()
        assert len(secret) >= 32
        code = compute_totp(secret, for_time=1_700_000_000)
        assert len(code) == 6 and code.isdigit()
        assert verify_totp(secret, code, for_time=1_700_000_000) is True
        assert verify_totp(secret, "000000", for_time=1_700_000_000) is False

    def test_mfa_enforced_on_login_and_disable(self, client):
        # Register dedicated user so we don't mutate shared fixtures
        reg = client.post(
            "/api/v1/auth/register",
            json={
                "email": "mfa.user@baytwin.com",
                "full_name": "MFA Tester",
                "password": "StrongPassword123!",
                "organization_name": "MFA Test Org",
            },
        )
        assert reg.status_code == 201
        token = reg.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # Enable MFA
        setup = client.post("/api/v1/auth/mfa/setup", headers=headers)
        assert setup.status_code == 200
        secret = setup.json()["secret"]
        assert setup.json()["mfa_enabled"] is True
        assert "otpauth://totp/BayTwin:" in setup.json()["provisioning_uri"]

        # Login WITHOUT totp_code -> 401 MFA_REQUIRED
        r_no_code = client.post(
            "/api/v1/auth/login",
            json={"email": "mfa.user@baytwin.com", "password": "StrongPassword123!"},
        )
        assert r_no_code.status_code == 401
        assert r_no_code.json()["detail"] == "MFA_REQUIRED"

        # Login WITH wrong totp_code -> 401 Invalid MFA code
        r_bad = client.post(
            "/api/v1/auth/login",
            json={"email": "mfa.user@baytwin.com", "password": "StrongPassword123!", "totp_code": "111111"},
        )
        assert r_bad.status_code == 401
        assert r_bad.json()["detail"] == "Invalid MFA code"

        # Login WITH valid TOTP code -> 200 OK
        valid_code = compute_totp(secret)
        r_ok = client.post(
            "/api/v1/auth/login",
            json={"email": "mfa.user@baytwin.com", "password": "StrongPassword123!", "totp_code": valid_code},
        )
        assert r_ok.status_code == 200
        assert "access_token" in r_ok.json()

        # Disable MFA with valid TOTP code
        dis = client.post(
            "/api/v1/auth/mfa/disable",
            headers=headers,
            json={"totp_code": compute_totp(secret)},
        )
        assert dis.status_code == 200
        assert dis.json()["mfa_enabled"] is False


class TestSsrfProtection:
    @pytest.mark.parametrize(
        "bad_url",
        [
            "http://169.254.169.254/latest/meta-data/",
            "http://127.0.0.1:8000/api/v1/auth/me",
            "http://10.0.0.1/internal",
            "http://192.168.1.10/admin",
            "http://localhost:5432/",
            "file:///etc/passwd",
            "ftp://example.com/data.csv",
        ],
    )
    def test_ssrf_blocks_internal_and_invalid_urls(self, bad_url):
        with pytest.raises(SSRFError):
            validate_outbound_url(bad_url, resolve_dns=False)

    def test_ssrf_allows_public_https_url(self):
        assert validate_outbound_url("https://api.example.com/v1/sync", resolve_dns=False) == "https://api.example.com/v1/sync"

    def test_integration_api_rejects_ssrf_url(self, client, headers):
        res = client.post(
            "/api/v1/integrations",
            headers=headers,
            json={
                "name": "Malicious SSRF Connector",
                "connector_type": "generic",
                "mode": "live",
                "config": {"base_url": "http://169.254.169.254/latest/meta-data/"},
            },
        )
        assert res.status_code == 400
        assert "Invalid base_url" in res.json()["detail"]
