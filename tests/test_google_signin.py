from urllib.parse import parse_qs, urlsplit
from unittest.mock import patch
import time

import pytest
from fastapi.testclient import TestClient

import app
import google_signin as auth


@pytest.fixture
def configured(monkeypatch, tmp_path):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "local-test-client")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "test-only-secret")
    monkeypatch.setenv("SESSION_SECRET", "fixture-not-a-secret-" + "x" * 32)
    monkeypatch.setenv("ALLOWED_EMAILS", "alice@example.test,bob@example.test")
    monkeypatch.setenv("MULTI_USER", "1")
    monkeypatch.setenv("ACCOUNT_DIR", str(tmp_path))
    monkeypatch.delenv("OANOR_API_KEY", raising=False)
    return tmp_path


def client():
    return TestClient(app.app, base_url=auth.ORIGIN, follow_redirects=False)


def login(c, default_email, default_sub, **extra):
    start = c.get("/auth/login")
    assert start.status_code == 307
    params = parse_qs(urlsplit(start.headers["location"]).query)
    assert params["scope"] == ["openid email"]
    assert params["redirect_uri"] == [auth.CALLBACK]
    assert params["code_challenge_method"] == ["S256"]
    claims = {"iss": "https://accounts.google.com", "aud": "local-test-client",
              "sub": default_sub, "email": default_email, "email_verified": True,
              "nonce": params["nonce"][0], "exp": time.time()+3600, **extra}
    with patch("google_signin.requests.post") as token, patch("google_signin.verify_oauth2_token", return_value=claims) as verify:
        token.return_value.json.return_value = {"id_token": "fixture-token"}
        response = c.get("/auth/callback", params={"code": "fixture-code", "state": params["state"][0]})
        verify.assert_called_once()
        assert token.call_args.kwargs["data"]["code_verifier"]
        return response


def test_google_login_and_tenant_isolation(configured):
    a, b = client(), client()
    assert a.get("/").status_code == 303
    assert a.get("/api/projects").status_code == 401
    assert a.get("/login").status_code == 200
    assert a.get("/health").status_code == 200
    assert a.get("/api/market").status_code == 401
    r = login(a, "alice@example.test", "stable-alice")
    assert r.status_code == 303 and r.headers["location"] == "/"
    cookie = r.headers.get_list("set-cookie")[-1].lower()
    assert "httponly" in cookie and "secure" in cookie and "samesite=lax" in cookie
    assert login(b, "bob@example.test", "stable-bob").status_code == 303
    assert a.get("/").status_code == 200
    assert a.get("/deep").status_code == 200
    headers = {"Origin": auth.ORIGIN}
    assert a.put("/api/holdings", headers=headers, json={"ticker":"SCOM","shares":2,"cost":10}).status_code == 200
    with patch("app.quotes", return_value=[{"ticker":"SCOM","price":30}]):
        assert len(a.get("/api/portfolio").json()) == 1
        assert b.get("/api/portfolio").json() == []
    flow={"project":"test only", "day":"2025-01-01", "kind":"sowing", "amount":100}
    assert a.post("/api/flows", headers=headers, json=flow).status_code == 200
    assert b.get("/api/projects").json() == []
    assert b.delete("/api/flows/1", headers=headers).status_code == 200
    assert len(a.get("/api/projects").json()) == 1
    assert a.post("/api/flows", headers={"Origin":"https://evil.example.test"}, json=flow).status_code == 403
    assert a.post("/api/flows", json=flow).status_code == 403
    assert a.get("/auth/status").json() == {"google": True}
    assert a.post("/auth/logout", headers=headers).status_code == 303
    assert a.get("/api/projects").status_code == 401
    assert a.get("/").headers["location"] == "/login"
    assert len(list(configured.glob("google-*.db"))) == 2


@pytest.mark.parametrize("extra,expected", [
    ({"email_verified": False},401),
    ({"email_verified":"true"},401),
    ({"nonce":"wrong"},401),
    ({"aud":"other-client"},401),
    ({"azp":"other-client"},401),
    ({"iss":"https://example.test"},401),
    ({"exp":1},401),
    ({"sub":""},401),
    ({"email":"not-allowed@example.test"},403),
])
def test_invalid_google_claims(configured, extra, expected):
    assert login(client(), "alice@example.test", "stable-alice", **extra).status_code == expected


def test_state_and_bad_tokens(configured):
    c=client()
    start=c.get("/auth/login")
    state=parse_qs(urlsplit(start.headers["location"]).query)["state"][0]
    with patch("google_signin.requests.post") as token:
        assert c.get("/auth/callback",params={"code":"fake","state":"bad"}).status_code == 401
        token.assert_not_called()
        assert c.get("/auth/callback",params={"code":"fake","state":state}).status_code == 401
        token.assert_not_called()
    start=c.get("/auth/login")
    state=parse_qs(urlsplit(start.headers["location"]).query)["state"][0]
    with patch("google_signin.requests.post") as token, patch("google_signin.verify_oauth2_token", side_effect=ValueError("invalid signature")):
        token.return_value.json.return_value={"id_token":"bad"}
        assert c.get("/auth/callback",params={"code":"fake","state":state}).status_code == 401


def test_partial_config_and_allowlist_revocation(configured, monkeypatch):
    c=client()
    assert login(c, "alice@example.test", "stable-alice").status_code == 303
    monkeypatch.setenv("ALLOWED_EMAILS", "bob@example.test")
    assert c.get("/api/projects").status_code == 401
    monkeypatch.delenv("GOOGLE_CLIENT_SECRET")
    assert c.get("/").status_code == 503
    assert c.get("/health").status_code == 200


def test_real_signature_verified_with_local_google_cert_fixture(configured):
    """Exercise the actual Google verification library with a synthetic RSA key;
    network is mocked, and no Google identity or market data is contacted.
    """
    import json
    from datetime import datetime, timedelta, timezone
    from unittest.mock import Mock
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from google.auth import crypt, jwt
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    now = datetime.now(timezone.utc)
    name = x509.Name([x509.NameAttribute(x509.oid.NameOID.COMMON_NAME, "Synthetic test fixture")])
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
            .public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(now-timedelta(minutes=1)).not_valid_after(now+timedelta(hours=1))
            .sign(key,hashes.SHA256()).public_bytes(serialization.Encoding.PEM).decode())
    signer = crypt.RSASigner.from_string(key.private_bytes(serialization.Encoding.PEM,
                                       serialization.PrivateFormat.PKCS8, serialization.NoEncryption()),key_id="test-cert")
    c = client()
    query = parse_qs(urlsplit(c.get("/auth/login").headers["location"]).query)
    claims = {"iss":"https://accounts.google.com","aud":"local-test-client","iat":int(time.time()),
              "exp":int(time.time())+600,"sub":"signed-sub","email":"alice@example.test",
              "email_verified":True,"nonce":query["nonce"][0]}
    encoded=jwt.encode(signer,claims).decode()
    fake_response=Mock(status=200,data=json.dumps({"test-cert":cert}).encode())
    with patch("google_signin.GoogleRequest",return_value=Mock(return_value=fake_response)), patch("google_signin.requests.post") as token:
        token.return_value.json.return_value={"id_token":encoded}
        assert c.get("/auth/callback",params={"code":"fake","state":query["state"][0]}).status_code == 303
    c=client()
    query=parse_qs(urlsplit(c.get("/auth/login").headers["location"]).query)
    claims["nonce"]=query["nonce"][0]
    encoded=jwt.encode(signer,claims).decode()
    # Keep the JWT header and signed payload but replace signature bytes.
    from base64 import urlsafe_b64encode
    encoded=encoded.rsplit(".",1)[0]+"."+urlsafe_b64encode(b"x"*256).rstrip(b"=").decode()
    with patch("google_signin.GoogleRequest",return_value=Mock(return_value=fake_response)), patch("google_signin.requests.post") as token:
        token.return_value.json.return_value={"id_token":encoded}
        assert c.get("/auth/callback",params={"code":"fake","state":query["state"][0]}).status_code == 401
