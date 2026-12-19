import json
import secrets

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from scans import ai
from scans.models import Rule, Scan
from scans.rules import SID_BASE, build_rule
from scans.validation import CleanFinding, ResultsError, parse_results

pytestmark = pytest.mark.django_db
User = get_user_model()
CSRF_URL = "/accounts/api/csrf/"
SCANS_URL = "/scans/api/scans/"
RULES_URL = "/scans/api/rules/"

GOOD = {
    "id": "F-1",
    "title": "Open RDP",
    "severity": "High",
    "host": "10.0.0.5",
    "port": 3389,
    "cve": ["cve-2019-0708"],
}
OTHER = {"id": "F-2", "title": "Old SMB", "host": "10.0.0.6", "port": "445"}


def finding(**overrides):
    values = dict(
        ref="F-1",
        title="Open RDP",
        severity="high",
        host="10.0.0.5",
        port=3389,
        protocol="tcp",
        cves=(),
        description="",
    )
    values.update(overrides)
    return CleanFinding(**values)


# ---- validation -------------------------------------------------------------


def test_parse_accepts_a_list_or_a_findings_key():
    for data in ([GOOD], {"findings": [GOOD]}):
        clean, skipped = parse_results(data)
        assert skipped == []
        assert clean[0].host == "10.0.0.5"
        assert clean[0].severity == "high"
        assert clean[0].cves == ("CVE-2019-0708",)


def test_parse_skips_unusable_findings_with_a_reason():
    bad = [
        {"title": "x", "host": "example.com"},
        {"title": "x", "host": "10.0.0.5", "port": 70000},
        {"title": "x", "host": "10.0.0.0/8"},
        {"host": "10.0.0.5"},
        "text",
        {"title": "x", "host": "10.0.0.5", "protocol": "gre"},
    ]
    clean, skipped = parse_results([GOOD] + bad)
    assert len(clean) == 1
    assert [s["index"] for s in skipped] == [2, 3, 4, 5, 6, 7]
    assert all(s["reason"] for s in skipped)


@pytest.mark.parametrize(
    "data", [{}, [], "x", {"findings": "x"}, {"findings": []}]
)
def test_parse_rejects_files_that_cannot_be_used(data):
    with pytest.raises(ResultsError):
        parse_results(data)


def test_a_file_over_the_finding_limit_is_refused(settings):
    settings.MAX_FINDINGS = 20000
    assert len(parse_results([GOOD] * 20000)[0]) == 20000
    with pytest.raises(ResultsError, match="20,001"):
        parse_results([GOOD] * 20001)


def test_icmp_findings_drop_the_port():
    clean, _ = parse_results(
        [{"title": "Ping", "host": "10.0.0.5", "protocol": "icmp", "port": 80}]
    )
    assert clean[0].port is None


# ---- rule generation --------------------------------------------------------


def test_rule_is_an_alert_with_a_sid_and_references():
    text = build_rule(SID_BASE + 7, finding(cves=("CVE-2019-0708",)))
    assert text.startswith("alert tcp any any -> 10.0.0.5 3389 (")
    assert "sid:1000007;" in text
    assert "reference:cve,2019-0708;" in text
    assert text.endswith(";)")


def test_rule_message_cannot_inject_options():
    title = 'x"; drop tcp any any -> any any (sid:1; y'
    text = build_rule(SID_BASE + 1, finding(title=title))
    assert text.startswith("alert ")
    assert text.count('"') == 2
    assert text.count("sid:") == 1


def test_rule_handles_networks_and_ipv6():
    net = build_rule(SID_BASE + 2, finding(host="10.0.0.0/24", port=None, protocol="ip"))
    assert net.startswith("alert ip any any -> 10.0.0.0/24 any (")
    v6 = build_rule(SID_BASE + 3, finding(host="2001:db8::1"))
    assert "-> [2001:db8::1] 3389 (" in v6


# ---- API --------------------------------------------------------------------


@pytest.fixture
def client():
    return APIClient(enforce_csrf_checks=True)


@pytest.fixture
def auth(client):
    user = User.objects.create_user("analyst@example.com", secrets.token_urlsafe(16))
    client.force_login(user)
    token = client.get(CSRF_URL).json()["csrfToken"]
    return {"HTTP_X_CSRFTOKEN": token}


def upload(client, auth, findings, filename="results.json"):
    payload = {"filename": filename, "results": {"findings": findings}}
    return client.post(SCANS_URL, payload, format="json", **auth)


def test_endpoints_require_login(client):
    assert client.get(SCANS_URL).status_code == 403
    assert client.get(RULES_URL).status_code == 403


def test_upload_creates_a_scan_with_one_draft_rule_per_finding(client, auth):
    bad = {"title": "Bad", "host": "example.com"}
    response = upload(client, auth, [GOOD, bad], filename="C:\\labs\\results.json")
    assert response.status_code == 201
    body = response.json()
    assert body["scan"]["filename"] == "results.json"
    assert body["scan"]["finding_count"] == 1
    assert body["scan"]["rule_count"] == 2
    assert body["scan"]["skipped_count"] == 1
    assert [s["index"] for s in body["skipped"]] == [2]
    assert Rule.objects.get(kind="elastic").status == Rule.Status.DRAFT
    rule = Rule.objects.get(kind="suricata")
    assert rule.status == Rule.Status.DRAFT
    assert rule.sid == SID_BASE + rule.pk
    assert f"sid:{rule.sid};" in rule.text


def test_upload_without_csrf_token_is_rejected(client, auth):
    payload = {"filename": "results.json", "results": [GOOD]}
    assert client.post(SCANS_URL, payload, format="json").status_code == 403


def test_upload_with_no_usable_findings_is_rejected(client, auth):
    response = upload(client, auth, [{"title": "x", "host": "example.com"}])
    assert response.status_code == 400
    assert "Finding 1" in response.json()["detail"]
    assert Scan.objects.count() == 0


def test_upload_of_garbage_is_rejected(client, auth):
    payload = {"filename": "results.json", "results": "nope"}
    response = client.post(SCANS_URL, payload, format="json", **auth)
    assert response.status_code == 400


def test_scan_list_shows_counts(client, auth):
    upload(client, auth, [GOOD, OTHER])
    scans = client.get(SCANS_URL).json()
    assert len(scans) == 1
    assert scans[0]["finding_count"] == 2
    assert scans[0]["rule_count"] == 4
    assert scans[0]["saved_count"] == 0


def test_rule_filters_validate_their_input(client, auth):
    assert client.get(RULES_URL, {"status": "bogus"}).status_code == 400
    assert client.get(RULES_URL, {"scan": "abc"}).status_code == 400


def test_findings_inherit_the_scan_level_host():
    data = {
        "scan_id": "LAB-1",
        "target_ip": "192.168.56.20",
        "findings": [
            {
                "id": "F1",
                "port": 80,
                "protocol": "tcp",
                "title": "Apache path traversal",
                "cve": "CVE-2021-41773",
                "severity": "high",
                "evidence": "Server banner matched",
            },
            {"id": "F2", "title": "Other host", "host": "10.0.0.9", "port": 21},
        ],
    }
    clean, skipped = parse_results(data)
    assert skipped == []
    assert clean[0].host == "192.168.56.20"
    assert clean[0].description == "Server banner matched"
    assert clean[1].host == "10.0.0.9"


def test_finding_without_any_host_is_still_skipped():
    clean, skipped = parse_results({"findings": [{"title": "x", "port": 80}]})
    assert clean == [] and "missing host" in skipped[0]["reason"]


# ---- AI review --------------------------------------------------------------

AI_URL = "http://proxy.invalid/complete"


def ai_reply(*items):
    return "Here you go: " + json.dumps(list(items))


def test_ai_review_sets_category_summary_and_classtype(client, auth, settings, monkeypatch):
    settings.AI_API_URL = AI_URL
    seen = {}

    def fake(system_prompt, user_prompt, timeout=None):
        seen["prompt"] = user_prompt
        return ai_reply({"index": 1, "category": "authentication", "summary": "Brute force."})

    monkeypatch.setattr(ai, "_call_proxy", fake)
    assert upload(client, auth, [GOOD]).status_code == 201
    rule = Rule.objects.get(kind="suricata")
    assert rule.finding.category == "authentication"
    assert rule.finding.ai_summary == "Brute force."
    assert "classtype:default-login-attempt;" in rule.text
    assert "10.0.0.5" not in seen["prompt"]


def test_ai_output_cannot_change_the_rule_text(client, auth, settings, monkeypatch):
    settings.AI_API_URL = AI_URL
    evil = {"index": 1, "category": 'x"; drop tcp any any -> any any (sid:1;', "summary": "ok"}
    monkeypatch.setattr(ai, "_call_proxy", lambda s, u, t=None: ai_reply(evil))
    assert upload(client, auth, [GOOD]).status_code == 201
    rule = Rule.objects.get(kind="suricata")
    assert rule.finding.category == "other"
    assert rule.text.count("sid:") == 1
    assert "drop" not in rule.text


def test_an_unreachable_ai_still_gives_template_rules_and_says_why(client, auth, settings, monkeypatch):
    settings.AI_API_URL = AI_URL

    def broken(system_prompt, user_prompt, timeout=None):
        raise ai.AIError("The AI review step is unavailable.")

    monkeypatch.setattr(ai, "_call_proxy", broken)
    response = upload(client, auth, [GOOD])
    assert response.status_code == 201
    scan = response.json()["scan"]
    assert scan["state"] == "ready"
    assert "unavailable" in scan["notice"] and "Template rules" in scan["notice"]
    assert set(Rule.objects.values_list("source", flat=True)) == {"template"}
    assert Rule.objects.count() == 2


def test_ai_reply_that_is_not_a_list_gives_templates_and_a_notice(client, auth, settings, monkeypatch):
    settings.AI_API_URL = AI_URL
    monkeypatch.setattr(ai, "_call_proxy", lambda s, u, t=None: "Sorry, I cannot help.")
    scan = upload(client, auth, [GOOD]).json()["scan"]
    assert "did not return a usable review" in scan["notice"]
    assert Rule.objects.filter(source="template").count() == 2


def test_ai_reply_shapes_are_all_understood():
    one = '{"index": 1, "category": "web", "summary": "a"}'
    two = '{"index": 2, "category": "authentication", "summary": "b"}'
    replies = [
        f"[{one}, {two}]",
        f"```json\n[{one}, {two}]\n```",
        f'{{"reviews": [{one}, {two}]}}',
        f"Here is the review:\n{one}\n{two}\nNote [1]: done.",
    ]
    for reply in replies:
        result = ai._parse(reply, 2)
        assert result[0].category == "web", reply
        assert result[1].category == "authentication", reply


def test_ai_reply_without_any_review_is_an_error():
    with pytest.raises(ai.AIError):
        ai._parse("I cannot help with that.", 2)


# ---- delete a scan ----------------------------------------------------------


def test_delete_removes_the_scan_its_findings_and_rules(client, auth):
    keep = upload(client, auth, [OTHER]).json()["scan"]["id"]
    gone = upload(client, auth, [GOOD]).json()["scan"]["id"]
    response = client.delete(f"{SCANS_URL}{gone}/", **auth)
    assert response.status_code == 204
    assert list(Scan.objects.values_list("id", flat=True)) == [keep]
    assert Rule.objects.count() == 2
    assert [s["id"] for s in client.get(SCANS_URL).json()] == [keep]
    assert client.get(f"{SCANS_URL}{gone}/").status_code == 404


def test_delete_of_a_missing_scan_is_404(client, auth):
    assert client.delete(f"{SCANS_URL}999/", **auth).status_code == 404


def test_delete_needs_login_and_csrf(client, auth):
    scan = upload(client, auth, [GOOD]).json()["scan"]["id"]
    assert client.delete(f"{SCANS_URL}{scan}/").status_code == 403
    client.logout()
    assert client.delete(f"{SCANS_URL}{scan}/", **auth).status_code == 403
    assert Scan.objects.count() == 1


# ---- repeat findings are merged, not shipped twice ----------------------------


def test_the_same_file_again_is_scanned_then_flagged_as_already_scanned(client, auth):
    first = upload(client, auth, [GOOD, OTHER]).json()
    assert first["already_scanned"] is None
    for again in ([GOOD, OTHER], [OTHER, dict(GOOD, title="OPEN rdp", id="X")]):
        response = upload(client, auth, again, filename="renamed.json")
        assert response.status_code == 201
        body = response.json()
        assert body["already_scanned"]["id"] == first["scan"]["id"]
        assert body["already_scanned"]["filename"] == "results.json"
        assert (body["new_rules"], body["merged_rules"]) == (0, 2)
        assert body["scan"]["rule_count"] == 0 and body["scan"]["duplicate_count"] == 4


def test_a_file_whose_findings_were_all_seen_across_scans_is_flagged(client, auth):
    upload(client, auth, [GOOD])
    latest = upload(client, auth, [OTHER]).json()["scan"]["id"]
    body = upload(client, auth, [GOOD, OTHER]).json()
    assert body["already_scanned"]["id"] == latest


def test_a_file_with_something_new_is_not_flagged(client, auth):
    upload(client, auth, [GOOD])
    body = upload(client, auth, [GOOD, OTHER]).json()
    assert body["already_scanned"] is None
    assert (body["new_rules"], body["merged_rules"]) == (1, 1)


def test_the_ai_still_runs_on_a_repeat(client, auth, settings, monkeypatch):
    upload(client, auth, [GOOD])
    settings.AI_API_URL = AI_URL
    calls = []
    monkeypatch.setattr(ai, "enrich", lambda findings, *a: calls.append(1) or None)
    monkeypatch.setattr(ai, "draft_rules", lambda findings, *a: None)
    body = upload(client, auth, [GOOD]).json()
    assert calls == [1] and body["already_scanned"] is not None


def test_a_deleted_scan_is_not_reported_as_already_scanned(client, auth):
    first = upload(client, auth, [GOOD]).json()["scan"]["id"]
    client.delete(f"{SCANS_URL}{first}/", **auth)
    body = upload(client, auth, [GOOD]).json()
    assert body["already_scanned"] is None and body["new_rules"] == 1


def test_a_file_with_some_new_findings_merges_the_repeats(client, auth):
    first = upload(client, auth, [GOOD, OTHER]).json()
    second = upload(client, auth, [GOOD, OTHER, dict(OTHER, id="N-1", port=4451)]).json()
    assert (first["new_rules"], first["merged_rules"]) == (2, 0)
    assert (second["new_rules"], second["merged_rules"]) == (1, 2)
    assert second["scan"]["rule_count"] == 2
    assert second["scan"]["duplicate_count"] == 4
    copies = Rule.objects.filter(status=Rule.Status.DUPLICATE)
    assert sorted(copies.values_list("kind", flat=True)) == ["elastic"] * 2 + ["suricata"] * 2
    for copy in copies:
        assert copy.sid is None
        assert copy.duplicate_of.kind == copy.kind
        assert copy.duplicate_of.finding.scan_id == first["scan"]["id"]
        assert copy.events.get().action == "merged"
        assert copy.duplicate_of.events.last().action == "seen again"


def test_an_overlapping_file_only_adds_the_new_rules(client, auth):
    upload(client, auth, [GOOD])
    third = {"id": "F-3", "title": "Telnet open", "host": "10.0.0.7", "port": 23}
    body = upload(client, auth, [dict(GOOD, title="  open rdp!! "), third]).json()
    assert (body["new_rules"], body["merged_rules"]) == (1, 1)
    detail = client.get(f"{SCANS_URL}{body['scan']['id']}/").json()
    states = {f["title"]: {r["status"] for r in f["rules"]} for f in detail["findings"]}
    assert states["Telnet open"] == {"draft"}
    rules = [f for f in detail["findings"] if f["title"] != "Telnet open"][0]["rules"]
    assert {r["status"] for r in rules} == {"duplicate"}
    first_sid = Rule.objects.filter(kind="suricata").order_by("id").first().sid
    assert {r["duplicate_of"]["sid"] for r in rules} == {first_sid}


def test_a_repeat_inside_one_file_is_merged(client, auth):
    body = upload(client, auth, [GOOD, dict(GOOD, id="F-9")]).json()
    assert (body["new_rules"], body["merged_rules"]) == (1, 1)


def test_a_different_port_is_a_new_rule(client, auth):
    upload(client, auth, [GOOD])
    body = upload(client, auth, [dict(GOOD, port=3390)]).json()
    assert (body["new_rules"], body["merged_rules"]) == (1, 0)


def test_a_duplicate_cannot_be_edited_or_shipped(client, auth):
    upload(client, auth, [GOOD])
    upload(client, auth, [GOOD, dict(OTHER, id="N-1", port=4451)])
    copy = Rule.objects.get(status=Rule.Status.DUPLICATE, kind="suricata")
    url = f"{RULES_URL}{copy.pk}/"
    assert client.patch(url, {"text": copy.text}, format="json", **auth).status_code == 400
    assert client.post(f"{url}ship/", **auth).status_code == 400
    listed = client.get(RULES_URL, {"status": "duplicate"}).json()
    assert listed["counts"]["duplicate"] == 2
    assert copy.pk in [r["id"] for r in listed["results"]]


def test_deleting_the_original_promotes_the_oldest_duplicate(client, auth):
    first = upload(client, auth, [GOOD]).json()["scan"]["id"]
    upload(client, auth, [GOOD, dict(OTHER, id="N-1", port=4451)])
    upload(client, auth, [GOOD, dict(OTHER, id="N-2", port=4452)])
    copies = list(
        Rule.objects.filter(status=Rule.Status.DUPLICATE, kind="suricata").order_by("id")
    )
    assert client.delete(f"{SCANS_URL}{first}/", **auth).status_code == 204
    heir, other = (Rule.objects.get(pk=r.pk) for r in copies)
    assert heir.status == Rule.Status.DRAFT
    assert heir.sid == SID_BASE + heir.pk
    assert f"sid:{heir.sid};" in heir.text
    assert heir.events.last().action == "promoted"
    assert other.status == Rule.Status.DUPLICATE
    assert other.duplicate_of_id == heir.pk


def test_an_attack_simulation_events_file_is_read(client, auth):
    events = {
        "scenario_id": "lab-1",
        "attacker": "192.168.56.10",
        "events": [
            {
                "id": "A002",
                "attack": "SSH brute force",
                "src_ip": "192.168.56.10",
                "dst_ip": "192.168.56.20",
                "dst_port": 22,
                "protocol": "tcp",
                "severity": "high",
                "simulated_signal": {"description": "50 failed logins in a minute"},
            },
            {"id": "A001", "attack": "TCP SYN port scan", "dst_ip": "192.168.56.20", "dst_port": None},
        ],
    }
    response = client.post(SCANS_URL, {"filename": "attack_simulations.json", "results": events}, format="json", **auth)
    assert response.status_code == 201
    detail = client.get(f"{SCANS_URL}{response.json()['scan']['id']}/").json()
    found = {f["title"]: f for f in detail["findings"]}
    assert found["SSH brute force"]["host"] == "192.168.56.20"
    assert found["SSH brute force"]["port"] == 22
    assert found["TCP SYN port scan"]["port"] is None
