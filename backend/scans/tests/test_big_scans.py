"""Big scans: thousands of findings in one file, the same issues on many hosts."""
import json
import re
import time

import pytest

from scans import ai
from scans.models import Finding, Rule, RuleEvent

from .test_scans import auth, client, upload  # noqa: F401

pytestmark = pytest.mark.django_db
AI_URL = "http://ai.test/v1/chat/completions"
ISSUES = [
    {"title": f"Issue {n}", "port": 1000 + n, "severity": "high", "cve": f"CVE-2024-{1000 + n}"}
    for n in range(10)
]


def big_file(hosts, issues=ISSUES):
    return [
        dict(issue, id=f"{h}-{n}", host=f"10.{h // 250}.{h % 250}.1")
        for h in range(hosts)
        for n, issue in enumerate(issues)
    ]


def test_ten_thousand_findings_make_twenty_thousand_rules_in_few_queries(
    client, auth, django_assert_max_num_queries  # noqa: F811
):
    started = time.monotonic()
    with django_assert_max_num_queries(150):
        response = upload(client, auth, big_file(1000))
    assert response.status_code == 201, response.json()
    body = response.json()
    assert (body["new_rules"], body["merged_rules"]) == (10000, 0)
    assert body["scan"]["finding_count"] == 10000
    assert Rule.objects.filter(kind="suricata").count() == 10000
    assert Rule.objects.filter(kind="elastic").count() == 10000
    assert RuleEvent.objects.filter(action="created").count() == 20000
    sids = set(Rule.objects.filter(kind="suricata").values_list("sid", flat=True))
    assert len(sids) == 10000 and None not in sids
    assert time.monotonic() - started < 120


def test_a_big_rescan_with_one_new_host_only_adds_that_host(client, auth):  # noqa: F811
    upload(client, auth, big_file(300))
    body = upload(client, auth, big_file(301)).json()
    assert (body["new_rules"], body["merged_rules"]) == (10, 3000)
    assert body["already_scanned"] is None
    copies = Rule.objects.filter(status=Rule.Status.DUPLICATE)
    assert copies.count() == 6000
    assert not copies.filter(duplicate_of__status=Rule.Status.DUPLICATE).exists()


def test_every_rule_points_at_its_own_finding(client, auth):  # noqa: F811
    upload(client, auth, big_file(50))
    for rule in Rule.objects.filter(kind="suricata").select_related("finding")[:500:37]:
        assert f"-> {rule.finding.host} {rule.finding.port} (" in rule.text
        assert f"sid:{rule.sid};" in rule.text
    for rule in Rule.objects.filter(kind="elastic").select_related("finding")[:500:41]:
        pair = Rule.objects.get(finding=rule.finding, kind="suricata")
        assert f"signature_id:{pair.sid}" in json.loads(rule.text)["query"]


def test_the_ai_sees_each_issue_once_not_each_host(client, auth, settings, monkeypatch):  # noqa: F811
    settings.AI_API_URL = AI_URL
    prompts = {"review": 0, "draft": 0}

    def fake(system_prompt, user_prompt, timeout=None):
        count = int(re.search(r"exactly (\d+) entries", user_prompt).group(1))
        assert "10.0." not in user_prompt  # never a host address
        if system_prompt == ai.SYSTEM_PROMPT:
            prompts["review"] += 1
            return json.dumps(
                [{"index": i, "category": "web", "summary": "s"} for i in range(1, count + 1)]
            )
        prompts["draft"] += 1
        return "[]"

    monkeypatch.setattr(ai, "_call_proxy", fake)
    body = upload(client, auth, big_file(200)).json()
    assert body["new_rules"] == 2000
    # 10 distinct issues: one review batch (20 a call), two draft batches (8 a call).
    assert prompts == {"review": 1, "draft": 2}
    assert set(Finding.objects.values_list("category", flat=True)) == {"web"}


# ---- the scan page in pages ----------------------------------------------------

from .test_scans import SCANS_URL  # noqa: E402
from .test_workflow import set_environment, shipped  # noqa: E402,F401


def test_the_scan_page_comes_in_pages_with_totals_for_the_whole_scan(client, auth):  # noqa: F811
    scan = upload(client, auth, big_file(30)).json()["scan"]["id"]  # 300 findings
    body = client.get(f"{SCANS_URL}{scan}/").json()
    assert (body["page"], body["pages"], body["page_size"], body["total"]) == (1, 6, 50, 300)
    assert len(body["findings"]) == 50
    assert body["summary"]["waiting"] == 600
    assert body["summary"]["missing"] == 0
    assert body["summary"]["severities"] == {"high": 300}
    last = client.get(f"{SCANS_URL}{scan}/", {"page": 6, "page_size": 50}).json()
    assert len(last["findings"]) == 50 and last["page"] == 6
    ids = {f["id"] for f in body["findings"]} | {f["id"] for f in last["findings"]}
    assert len(ids) == 100
    past_the_end = client.get(f"{SCANS_URL}{scan}/", {"page": 99}).json()
    assert past_the_end["page"] == 6


def test_the_scan_page_can_be_filtered_and_searched(client, auth):  # noqa: F811
    findings = big_file(5) + [dict(ISSUES[0], id="x", host="10.9.9.9", severity="critical")]
    scan = upload(client, auth, findings).json()["scan"]["id"]
    get = lambda **q: client.get(f"{SCANS_URL}{scan}/", q).json()  # noqa: E731
    assert get(severity="critical")["total"] == 1
    assert get(q="10.9.9")["total"] == 1
    assert get(q="issue 3")["total"] == 5
    assert get(q="cve-2024-1003")["total"] == 5
    assert get(show="waiting")["total"] == 51
    assert get(show="duplicate")["total"] == 0
    assert client.get(f"{SCANS_URL}{scan}/", {"severity": "nope"}).status_code == 400
    assert client.get(f"{SCANS_URL}{scan}/", {"page": "-1"}).status_code == 400


def test_approve_all_covers_more_than_a_thousand_rules(client, auth, shipped):  # noqa: F811
    set_environment(client, auth)
    scan = upload(client, auth, big_file(60)).json()["scan"]["id"]  # 600 findings, 1,200 rules
    body = client.post(f"{SCANS_URL}{scan}/ship/", format="json", **auth).json()
    assert body["ok"] is True and body["shipped"] == 600 and body["approved"] == 600
    assert not Rule.objects.filter(status="draft").exists()
    assert len(shipped[0]) == 600
    assert RuleEvent.objects.filter(action__in=["shipped", "approved"]).count() == 1200
    upload(client, auth, big_file(61))
    body = client.post("/scans/api/rules/ship/", format="json", **auth).json()
    assert body["shipped"] == 10
