"""Elastic rules: template, validation, approval, export and pairing with Suricata."""
import json

import pytest

from scans import siem
from scans.models import Rule
from scans.rules import SID_BASE

from .test_scans import GOOD, OTHER, SCANS_URL, auth, client, finding, upload  # noqa: F401
from .test_workflow import set_environment, shipped, url  # noqa: F401

pytestmark = pytest.mark.django_db
SID = SID_BASE + 7


class FakeFinding:
    def __init__(self, **kw):
        base = finding(**kw)
        for key in ("title", "severity", "host", "port", "protocol", "cves"):
            setattr(self, key, getattr(base, key))
        self.ai_summary = ""


def template(**kw):
    return siem.build_elastic(SID, FakeFinding(**kw), "authentication")


def changed(**fields):
    rule = json.loads(template())
    rule.update(fields)
    return json.dumps(rule)


# ---- template and validator ---------------------------------------------------


def test_the_template_is_valid_and_matches_its_suricata_rule():
    text = template(cves=("CVE-2019-0708",))
    rule = json.loads(siem.validate_elastic_text(text, SID))
    assert rule["rule_id"] == f"rulebridge-{SID}"
    assert rule["type"] == "query" and rule["language"] == "kuery"
    assert f"suricata.eve.alert.signature_id:{SID}" in rule["query"]
    assert 'destination.ip:"10.0.0.5"' in rule["query"]
    assert "destination.port:3389" in rule["query"]
    assert rule["severity"] == "high" and rule["risk_score"] == 73
    assert rule["references"] == ["https://nvd.nist.gov/vuln/detail/CVE-2019-0708"]


def test_networks_and_portless_findings_still_validate():
    text = template(host="10.0.0.0/24", port=None, protocol="ip")
    assert "destination.port" not in json.loads(siem.validate_elastic_text(text, SID))["query"]


def test_a_title_cannot_break_out_of_the_json():
    text = template(title='x", "type": "eql')
    assert json.loads(siem.validate_elastic_text(text, SID))["type"] == "query"


@pytest.mark.parametrize(
    "text, message",
    [
        ("", "empty"),
        ("not json", "not valid JSON"),
        ("[1]", "JSON object"),
        (changed(actions=[{"id": "webhook"}]), "Unknown keys: actions"),
        (changed(rule_id="rulebridge-1"), "rule_id"),
        (changed(language="eql"), "custom query"),
        (changed(type="threshold"), "custom query"),
        (changed(severity="extreme"), "severity"),
        (changed(risk_score=500), "risk_score"),
        (changed(risk_score=True), "wrong type"),
        (changed(index=["../etc"]), "index"),
        (changed(references=["javascript:alert(1)"]), "https"),
        (changed(query="process.name:cmd.exe"), "not allowed: process.name"),
        (changed(query=f"suricata.eve.alert.signature_id:{SID} and x.y:1"), "not allowed: x.y"),
        (changed(query='destination.ip:"10.0.0.5'), "unclosed quote"),
        (changed(query="destination.port:3389"), "must match the Suricata rule"),
        (changed(query=f"suricata.eve.alert.signature_id:{SID}1"), "must match the Suricata rule"),
        (changed(description="a\nb"), "one line"),
    ],
)
def test_the_validator_refuses_unsafe_or_wrong_rules(text, message):
    with pytest.raises(siem.ElasticError, match=message):
        siem.validate_elastic_text(text, SID)


def test_field_names_inside_quotes_are_values_not_fields():
    text = changed(query=f'suricata.eve.alert.signature_id:{SID} and url.path:"/x:y z:"')
    siem.validate_elastic_text(text, SID)


def test_retarget_points_the_rule_at_another_sid():
    moved = json.loads(siem.retarget(template(), SID, SID + 5))
    assert moved["rule_id"] == f"rulebridge-{SID + 5}"
    assert f"signature_id:{SID + 5}" in moved["query"]


# ---- workflow -----------------------------------------------------------------


def elastic_rule():
    return Rule.objects.get(kind="elastic")


def test_an_elastic_rule_is_approved_without_a_server(client, auth):  # noqa: F811
    upload(client, auth, [GOOD])
    rule = elastic_rule()
    body = client.post(url(rule, "ship/"), format="json", **auth).json()
    assert body == {"ok": True, "output": "", "shipped": 0, "approved": 1}
    rule.refresh_from_db()
    assert rule.status == "saved" and rule.deploy_status == "not_deployed"
    assert rule.events.last().action == "approved"


def test_ship_all_ships_suricata_and_approves_elastic(client, auth, shipped):  # noqa: F811
    set_environment(client, auth)
    scan = upload(client, auth, [GOOD, OTHER]).json()["scan"]["id"]
    body = client.post(f"{SCANS_URL}{scan}/ship/", format="json", **auth).json()
    assert (body["shipped"], body["approved"]) == (2, 2)
    assert all("alert " in text for text in shipped[-1])
    assert set(Rule.objects.values_list("status", flat=True)) == {"saved"}


def test_elastic_rules_are_not_approved_when_suricata_refuses(client, auth, monkeypatch):  # noqa: F811
    from scans import server

    monkeypatch.setattr(server, "deploy_suricata", lambda cfg, texts: (False, "bad rule"))
    set_environment(client, auth)
    scan = upload(client, auth, [GOOD]).json()["scan"]["id"]
    body = client.post(f"{SCANS_URL}{scan}/ship/", format="json", **auth).json()
    assert body["ok"] is False and body["approved"] == 0
    assert elastic_rule().status == "draft"


def test_editing_an_elastic_rule_is_validated(client, auth):  # noqa: F811
    upload(client, auth, [GOOD])
    rule = elastic_rule()
    good = json.loads(rule.text)
    good["query"] += " and network.transport:tcp"
    response = client.patch(url(rule), {"text": json.dumps(good)}, format="json", **auth)
    assert response.status_code == 200 and response.json()["edited"] is True
    good["query"] = "process.name:x"
    response = client.patch(url(rule), {"text": json.dumps(good)}, format="json", **auth)
    assert response.status_code == 400
    assert "not allowed" in response.json()["detail"]


def test_ndjson_download_has_only_approved_elastic_rules(client, auth):  # noqa: F811
    scan = upload(client, auth, [GOOD, OTHER]).json()["scan"]["id"]
    download = f"{SCANS_URL}{scan}/elastic/"
    assert client.get(download).status_code == 400
    first = Rule.objects.filter(kind="elastic").order_by("id").first()
    client.post(url(first, "ship/"), format="json", **auth)
    response = client.get(download)
    assert response.status_code == 200
    assert response["Content-Type"] == "application/x-ndjson"
    lines = response.content.decode().splitlines()
    assert len(lines) == 1 and json.loads(lines[0])["rule_id"] == json.loads(first.text)["rule_id"]


def test_export_lists_the_approved_elastic_rule(client, auth):  # noqa: F811
    scan = upload(client, auth, [GOOD]).json()["scan"]["id"]
    client.post(url(elastic_rule(), "ship/"), format="json", **auth)
    body = client.get(f"{SCANS_URL}{scan}/export/").json()
    detection = body["findings"][0]["detections"][0]
    suricata = Rule.objects.get(kind="suricata")
    assert detection["type"] == "elastic" and detection["deployment"] is None
    assert detection["sid"] == suricata.sid
    assert detection["rule"]["rule_id"] == f"rulebridge-{suricata.sid}"


def test_missing_elastic_rules_are_written_for_older_scans(client, auth):  # noqa: F811
    scan = upload(client, auth, [GOOD, OTHER]).json()["scan"]["id"]
    Rule.objects.filter(kind="elastic").delete()
    body = client.post(f"{SCANS_URL}{scan}/rules/", format="json", **auth).json()
    assert body == {"new_rules": 0, "merged_rules": 0}
    assert Rule.objects.filter(kind="elastic").count() == 2


def test_deleting_the_original_promotes_the_elastic_pair_too(client, auth):  # noqa: F811
    first = upload(client, auth, [GOOD]).json()["scan"]["id"]
    upload(client, auth, [GOOD, dict(OTHER, port=4451)])
    client.delete(f"{SCANS_URL}{first}/", **auth)
    suricata = Rule.objects.get(kind="suricata", finding__title=GOOD["title"])
    elastic = Rule.objects.get(kind="elastic", finding__title=GOOD["title"])
    assert suricata.status == elastic.status == "draft"
    assert elastic.duplicate_of is None
    siem.validate_elastic_text(elastic.text, suricata.sid)


def test_rules_can_be_filtered_by_kind(client, auth):  # noqa: F811
    upload(client, auth, [GOOD])
    body = client.get("/scans/api/rules/", {"kind": "elastic"}).json()
    assert [r["kind"] for r in body["results"]] == ["elastic"]
    assert client.get("/scans/api/rules/", {"kind": "splunk"}).status_code == 400


def test_the_rule_list_does_not_query_once_per_rule(client, auth, django_assert_max_num_queries):  # noqa: F811
    upload(client, auth, [GOOD, OTHER, dict(GOOD, port=1), dict(GOOD, port=2)])
    with django_assert_max_num_queries(12):
        body = client.get("/scans/api/rules/").json()
    elastic = [r for r in body["results"] if r["kind"] == "elastic"]
    assert len(elastic) == 4 and all(r["anchor_sid"] for r in elastic)
