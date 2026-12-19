import secrets

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

pytestmark = pytest.mark.django_db
User = get_user_model()

# Random per run, so no credential-like literal is ever committed.
GOOD_PW = secrets.token_urlsafe(16)
BAD_PW = secrets.token_urlsafe(16)
EMAIL = "analyst@example.com"
CSRF_URL = "/accounts/api/csrf/"
LOGIN_URL = "/accounts/api/login/"
LOGOUT_URL = "/accounts/api/logout/"
ME_URL = "/accounts/api/me/"
HEALTH_URL = "/system/api/health/"


@pytest.fixture
def client():
    # CSRF enforced, like a real browser.
    return APIClient(enforce_csrf_checks=True)


@pytest.fixture
def analyst():
    return User.objects.create_user(EMAIL, GOOD_PW)


def csrf_token(client):
    response = client.get(CSRF_URL)
    assert response.status_code == 200
    return response.json()["csrfToken"]


def post_login(client, token, email=EMAIL, secret=GOOD_PW):
    body = {"email": email}
    body["password"] = secret
    return client.post(LOGIN_URL, body, format="json", HTTP_X_CSRFTOKEN=token)


def login(client, **kwargs):
    return post_login(client, csrf_token(client), **kwargs)


def test_health_reports_ok(client):
    response = client.get(HEALTH_URL)
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_csrf_endpoint_returns_token_and_is_not_cacheable(client):
    response = client.get(CSRF_URL)
    assert response.json()["csrfToken"]
    assert response["Cache-Control"] == "no-store"


def test_login_succeeds_and_session_works(client, analyst):
    response = login(client)
    assert response.status_code == 200
    assert response.json()["email"] == EMAIL
    assert "password" not in response.json()
    assert client.get(ME_URL).json()["email"] == EMAIL


def test_login_email_is_case_insensitive(client, analyst):
    assert login(client, email="Analyst@EXAMPLE.com").status_code == 200


def test_login_without_csrf_token_is_rejected(client, analyst):
    body = {"email": EMAIL}
    body["password"] = GOOD_PW
    response = client.post(LOGIN_URL, body, format="json")
    assert response.status_code == 403


def test_wrong_secret_and_unknown_email_give_the_same_error(client, analyst):
    wrong = login(client, secret=BAD_PW)
    unknown = login(client, email="nobody@example.com")
    assert wrong.status_code == unknown.status_code == 400
    assert wrong.json() == unknown.json()
    assert wrong.json()["non_field_errors"] == ["Invalid email or password."]


def test_inactive_user_cannot_log_in(client, analyst):
    analyst.is_active = False
    analyst.save()
    assert login(client).status_code == 400


def test_me_requires_login(client):
    assert client.get(ME_URL).status_code == 403


def test_logout_needs_csrf_and_ends_the_session(client, analyst):
    login(client)
    assert client.post(LOGOUT_URL).status_code == 403
    token = csrf_token(client)
    assert client.post(LOGOUT_URL, HTTP_X_CSRFTOKEN=token).status_code == 204
    assert client.get(ME_URL).status_code == 403


def test_login_is_throttled(client, analyst):
    token = csrf_token(client)
    for _ in range(10):
        assert post_login(client, token, secret=BAD_PW).status_code == 400
    assert post_login(client, token, secret=BAD_PW).status_code == 429
