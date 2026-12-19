"""Automatic rule creation, review, edit, shipping, export and the server settings."""
import secrets

import pytest

from scans import server
from scans.models import Rule, ServerSettings

from .test_scans import GOOD, OTHER, auth, client, upload  # noqa: F401

pytestmark = pytest.mark.django_db
ENV_URL = "/scans/api/environment/"


def set_environment(client, auth, **extra):  # noqa: F811
    body = {"server_host": "192.168.56.10", "ssh_username": "analyst", **extra}
    return client.put(ENV_URL, body, format="json", **auth)


def url(rule, action=""):
    return f"/scans/api/rules/{rule.pk}/{action}"


@pytest.fixture
def rule(client, auth):  # noqa: F811
    upload(client, auth, [GOOD])
    return Rule.objects.get(kind="suricata")


@pytest.fixture
def shipped(monkeypatch):
    """Replaces the SSH step. Records every list of rules sent to the server."""
    calls = []

    def fake(cfg, texts):
        calls.append(list(texts))
        return True, "Installed."

    monkeypatch.setattr(server, "deploy_suricata", fake)
    return calls


# ---- Start creates the rules --------------------------------------------------


def test_starting_a_scan_creates_a_suricata_and_an_elastic_rule_per_finding(
    client, auth  # noqa: F811
):
    upload(client, auth, [GOOD, OTHER])
    rules = list(Rule.objects.order_by("id"))
    assert sorted(r.kind for r in rules) == ["elastic", "elastic", "suricata", "suricata"]
    for finding in {r.finding for r in rules}:
        assert {r.kind for r in finding.rules.all()} == {"suricata", "elastic"}
    assert {r.status for r in rules} == {"draft"}
    assert {r.deploy_status for r in rules} == {"not_deployed"}
    assert all(r.events.get().action == "created" for r in rules)


# ---- edit ---------------------------------------------------------------------


def test_edit_changes_the_text_and_needs_a_new_review(client, auth, rule):  # noqa: F811
    new_text = rule.text.replace("rev:1;", "rev:2;")
    response = client.patch(url(rule), {"text": new_text}, format="json", **auth)
    assert response.status_code == 200
    body = response.json()
    assert body["edited"] is True and "rev:2;" in body["text"]
    assert body["status"] == "draft"
    assert body["events"][-1]["action"] == "edited"


@pytest.mark.parametrize(
    "change",
    [
        lambda text, sid: f"drop tcp any any -> any any (msg:\"x\"; sid:{sid}; rev:1;)",
        lambda text, sid: text.replace(f"sid:{sid};", "sid:1;"),
        lambda text, sid: text + "\nalert ip any any -> any any (sid:5;)",
        lambda text, sid: "",
    ],
)
def test_edit_rejects_unsafe_rules(client, auth, rule, change):  # noqa: F811
    response = client.patch(
        url(rule), {"text": change(rule.text, rule.sid)}, format="json", **auth
    )
    assert response.status_code == 400
    rule.refresh_from_db()
    assert rule.edited is False


def test_edit_needs_a_csrf_token(client, auth, rule):  # noqa: F811
    assert client.patch(url(rule), {"text": "x"}, format="json").status_code == 403


# ---- approve and ship ---------------------------------------------------------


def test_shipping_needs_the_environment(client, auth, rule):  # noqa: F811
    response = client.post(url(rule, "ship/"), format="json", **auth)
    assert response.status_code == 400
    assert "Environment" in response.json()["detail"]
    rule.refresh_from_db()
    assert rule.status == "draft"


def test_approve_and_ship_installs_the_rule(client, auth, rule, shipped):  # noqa: F811
    set_environment(client, auth)
    response = client.post(url(rule, "ship/"), format="json", **auth)
    assert response.status_code == 200
    assert response.json()["ok"] is True
    rule.refresh_from_db()
    assert rule.status == "saved" and rule.deploy_status == "deployed"
    assert rule.deployed_text == rule.text
    assert rule.saved_by.email == "analyst@example.com"
    assert shipped == [[rule.text]]
    assert client.post(url(rule, "ship/"), format="json", **auth).status_code == 400


def test_a_rule_that_suricata_refuses_stays_a_draft(client, auth, rule, monkeypatch):  # noqa: F811
    set_environment(client, auth)
    monkeypatch.setattr(
        server, "deploy_suricata", lambda cfg, texts: (False, "Suricata rejected the rules")
    )
    body = client.post(url(rule, "ship/"), format="json", **auth).json()
    assert body["ok"] is False and "rejected" in body["output"]
    rule.refresh_from_db()
    assert rule.status == "draft" and rule.deploy_status == "failed"


def test_server_errors_are_reported_not_raised(client, auth, rule, monkeypatch):  # noqa: F811
    set_environment(client, auth)

    def down(cfg, texts):
        raise server.ServerError("Could not connect to the Suricata server over SSH.")

    monkeypatch.setattr(server, "deploy_suricata", down)
    response = client.post(url(rule, "ship/"), format="json", **auth)
    assert response.status_code == 502
    assert "Suricata server" in response.json()["detail"]
    rule.refresh_from_db()
    assert rule.status == "draft"


def test_an_unreviewed_edit_is_never_shipped_with_another_rule(client, auth, shipped):  # noqa: F811
    set_environment(client, auth)
    upload(client, auth, [GOOD])
    first = Rule.objects.get(kind="suricata")
    client.post(url(first, "ship/"), format="json", **auth)
    reviewed_text = first.text
    edited = reviewed_text.replace("rev:1;", "rev:2;")
    body = client.patch(url(first), {"text": edited}, format="json", **auth).json()
    assert body["changed_since_shipped"] is True and body["status"] == "draft"

    upload(client, auth, [OTHER])
    second = Rule.objects.get(finding__title="Old SMB", kind="suricata")
    client.post(url(second, "ship/"), format="json", **auth)
    assert shipped[-1] == [reviewed_text, second.text]
    assert edited not in shipped[-1]


def test_ship_all_ships_every_rule_waiting_for_review(client, auth, shipped):  # noqa: F811
    set_environment(client, auth)
    upload(client, auth, [GOOD, OTHER])
    scan_id = Rule.objects.first().finding.scan_id
    ship = f"/scans/api/scans/{scan_id}/ship/"
    body = client.post(ship, format="json", **auth).json()
    assert body["ok"] is True and body["shipped"] == 2
    assert set(Rule.objects.values_list("status", flat=True)) == {"saved"}
    assert len(shipped[0]) == 2
    assert client.post(ship, format="json", **auth).status_code == 400


def test_an_upload_never_ships_or_approves_anything(client, auth, shipped):  # noqa: F811
    set_environment(client, auth)
    payload = {"filename": "r.json", "results": {"findings": [GOOD, OTHER]}, "auto_ship": True}
    response = client.post("/scans/api/scans/", payload, format="json", **auth)
    assert response.status_code == 201
    assert "ship" not in response.json()
    assert set(Rule.objects.values_list("status", flat=True)) == {"draft"}
    assert shipped == []


def test_ship_all_covers_every_scan(client, auth, shipped):  # noqa: F811
    set_environment(client, auth)
    upload(client, auth, [GOOD])
    upload(client, auth, [OTHER])
    body = client.post("/scans/api/rules/ship/", format="json", **auth).json()
    assert body["ok"] is True and body["shipped"] == 2
    assert set(Rule.objects.values_list("status", flat=True)) == {"saved"}
    assert len(shipped) == 1


def test_ship_all_with_nothing_waiting_is_refused(client, auth, shipped):  # noqa: F811
    set_environment(client, auth)
    assert client.post("/scans/api/rules/ship/", format="json", **auth).status_code == 400
    assert shipped == []


def test_ship_all_needs_a_csrf_token(client, auth):  # noqa: F811
    assert client.post("/scans/api/rules/ship/", format="json").status_code == 403


# ---- export -------------------------------------------------------------------


def test_export_lists_findings_detections_and_history(client, auth, rule, shipped):  # noqa: F811
    export = f"/scans/api/scans/{rule.finding.scan_id}/export/"
    assert client.get(export).status_code == 400
    set_environment(client, auth, target_host="192.168.56.20")
    client.post(url(rule, "ship/"), format="json", **auth)
    body = client.get(export).json()
    assert body["summary"]["approved_and_shipped_rules"] == 1
    assert body["environment"]["suricata_server"] == "192.168.56.10"
    finding = body["findings"][0]
    assert finding["title"] == "Open RDP"
    detection = finding["detections"][0]
    assert detection["approved_at"] and detection["approved_by"] == "analyst@example.com"
    assert detection["type"] == "suricata"
    assert detection["deployment"]["status"] == "deployed"
    assert [e["action"] for e in detection["history"]] == ["created", "shipped"]
    assert body["exported_at"] and body["scan"]["uploaded_at"]


# ---- environment --------------------------------------------------------------


def test_the_ssh_password_is_stored_encrypted_and_never_returned(client, auth):  # noqa: F811
    secret = "pw-" + secrets.token_urlsafe(12)
    response = set_environment(client, auth, ssh_password=secret)
    assert response.status_code == 200
    assert response.json()["has_password"] is True
    assert secret not in response.content.decode()
    assert secret not in client.get(ENV_URL).content.decode()
    stored = ServerSettings.objects.get().ssh_password_encrypted
    assert stored and secret not in stored
    # Saving again without a password keeps the one already stored.
    set_environment(client, auth, ssh_username="analyst")
    assert ServerSettings.objects.get().ssh_password_encrypted == stored


def test_changing_the_server_address_drops_the_saved_password(client, auth):  # noqa: F811
    set_environment(client, auth, ssh_password="pw-" + secrets.token_urlsafe(8))
    response = set_environment(client, auth, server_host="192.168.56.11")
    assert response.json()["has_password"] is False


@pytest.mark.parametrize(
    "values",
    [
        {"server_host": "127.0.0.1"},
        {"server_host": "suricata.local"},
        {"target_host": "0.0.0.0"},
        {"ssh_username": "root; reboot"},
        {"ssh_port": 70000},
        {"rules_path": "/etc/../passwd"},
        {"rules_path": "/etc/suricata/rules/x.txt"},
    ],
)
def test_environment_rejects_bad_values(client, auth, values):  # noqa: F811
    assert set_environment(client, auth, **values).status_code == 400


def test_environment_has_no_siem_login(client, auth):  # noqa: F811
    set_environment(client, auth)
    body = client.get(ENV_URL).json()
    assert body["server_host"] == "192.168.56.10"
    assert not [key for key in body if "siem" in key]
