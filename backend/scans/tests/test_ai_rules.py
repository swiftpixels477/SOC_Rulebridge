"""Rules written by the AI: accepted only after strict checks, otherwise the template."""
import io
import json

import pytest

from scans import ai, siem
from scans.models import Rule
from scans.rules import SID_BASE, RuleError, rule_from_ai

from .test_scans import GOOD, auth, client, finding, upload  # noqa: F401
from .test_workflow import shipped  # noqa: F401

pytestmark = pytest.mark.django_db
AI_URL = "http://ai.test/v1/chat/completions"
SID = SID_BASE + 3
GOOD_RULE = (
    "alert tcp any any -> $TARGET $PORT (flow:to_server,established; "
    'content:"|03 00|"; depth:2; classtype:attempted-admin;)'
)
GOOD_QUERY = "suricata.eve.alert.signature_id:$SID and destination.ip:$TARGET and destination.port:$PORT"


# ---- the Suricata checks ------------------------------------------------------


def test_a_good_ai_rule_gets_the_apps_host_msg_sid_and_references():
    text = rule_from_ai(GOOD_RULE, SID, finding(cves=("CVE-2019-0708",)))
    assert text.startswith("alert tcp any any -> 10.0.0.5 3389 (")
    assert 'msg:"RuleBridge Open RDP"' in text
    assert 'content:"|03 00|"; depth:2' in text
    assert "reference:cve,2019-0708" in text
    assert text.count("sid:") == 1 and f"sid:{SID};" in text


def test_the_ais_msg_sid_and_threshold_are_replaced():
    rule = GOOD_RULE.replace(
        "classtype", 'msg:"pwned"; sid:1; rev:9; threshold:type both, count 1, seconds 1; classtype'
    )
    text = rule_from_ai(rule, SID, finding())
    assert "pwned" not in text and "sid:1;" not in text and "rev:9" not in text
    assert "track by_src, count 1, seconds 60" in text


@pytest.mark.parametrize(
    "rule, reason",
    [
        (GOOD_RULE.replace("alert", "drop"), "must be"),
        (GOOD_RULE.replace("alert", "pass"), "must be"),
        (GOOD_RULE.replace("$TARGET", "10.9.9.9"), "must be"),
        (GOOD_RULE.replace("$TARGET $PORT", "$TARGET $PORT <> any any"), "must be"),
        (GOOD_RULE.replace("alert tcp", "alert udp"), "finding is tcp"),
        (GOOD_RULE.replace("depth:2;", 'lua:evil.lua;'), "not allowed"),
        (GOOD_RULE.replace("depth:2;", 'dataset:set,bad,type string,save /etc/x;'), "not allowed"),
        (GOOD_RULE.replace("depth:2;", 'pcre:"/(a+)+$/";'), "not allowed"),
        (GOOD_RULE.replace("depth:2;", "filestore;"), "not allowed"),
        (GOOD_RULE.replace('"|03 00|"', '"a\\";'), "unclosed quote|not allowed"),
        (GOOD_RULE.replace('content:"|03 00|"; depth:2; ', ""), "nothing to match"),
        (GOOD_RULE.replace(";)", ")"), "semicolon"),
        (GOOD_RULE + "\nalert ip any any -> any any (sid:5;)", "must be|not allowed"),
        ("", "empty"),
    ],
)
def test_unsafe_ai_rules_are_refused(rule, reason):
    with pytest.raises(RuleError, match=reason):
        rule_from_ai(rule, SID, finding())


def test_the_classtype_is_the_apps_like_a_template_rule():
    rule = GOOD_RULE.replace("classtype:attempted-admin", "classtype:remote-service-exposure")
    text = rule_from_ai(rule, SID, finding())
    assert "remote-service-exposure" not in text
    assert text.count("classtype:") == 1
    assert "classtype:attempted-admin" in text


def test_http_options_are_refused_on_a_port_that_is_not_web():
    rule = GOOD_RULE.replace('depth:2;', 'http.host;')
    with pytest.raises(RuleError, match="not a web port"):
        rule_from_ai(rule, SID, finding())  # port 3389
    text = rule_from_ai(rule, SID, finding(port=8080))
    assert "http.host" in text


def test_a_portless_finding_uses_any():
    text = rule_from_ai(GOOD_RULE.replace("$PORT", "any"), SID, finding(port=None))
    assert "-> 10.0.0.5 any (" in text


# ---- the Elastic checks -------------------------------------------------------


class F:
    host, port, title, severity, cves, ai_summary = "10.0.0.5", 3389, "Open RDP", "high", (), ""


def test_a_good_ai_query_gets_the_real_values():
    rule = json.loads(siem.elastic_from_ai(GOOD_QUERY, SID, F()))
    assert rule["query"] == (
        f'suricata.eve.alert.signature_id:{SID} and destination.ip:"10.0.0.5" '
        "and destination.port:3389"
    )


@pytest.mark.parametrize(
    "query, reason",
    [
        ("destination.ip:$TARGET", "must match the Suricata rule"),
        (GOOD_QUERY + " and process.name:x", "not allowed"),
        (GOOD_QUERY + " and $HOME", "placeholder"),
        ("", "empty"),
    ],
)
def test_unsafe_ai_queries_are_refused(query, reason):
    with pytest.raises(siem.ElasticError, match=reason):
        siem.elastic_from_ai(query, SID, F())


# ---- end to end through an upload ---------------------------------------------


def fake_ai(review, drafts):
    """Answers the review call and the rule-draft call like a chat completions server."""

    def call(system_prompt, user_prompt, timeout=None):
        items = drafts if system_prompt == ai.DRAFT_PROMPT else review
        return "<think>hmm</think>" + json.dumps(items)

    return call


REVIEW = [{"index": 1, "category": "remote-code-execution", "summary": "RDP exploit."}]


def test_upload_uses_the_ai_rules_when_they_pass(client, auth, settings, monkeypatch):  # noqa: F811
    settings.AI_API_URL = AI_URL
    drafts = [{"index": 1, "suricata": GOOD_RULE, "elastic_query": GOOD_QUERY}]
    monkeypatch.setattr(ai, "_call_proxy", fake_ai(REVIEW, drafts))
    assert upload(client, auth, [GOOD]).status_code == 201
    suricata, elastic = Rule.objects.get(kind="suricata"), Rule.objects.get(kind="elastic")
    assert suricata.source == elastic.source == "ai"
    assert 'content:"|03 00|"' in suricata.text
    assert "destination.port:3389" in json.loads(elastic.text)["query"]
    assert "passed the safety checks" in suricata.events.get().detail


def test_refused_ai_rules_fall_back_to_the_template(client, auth, settings, monkeypatch):  # noqa: F811
    settings.AI_API_URL = AI_URL
    drafts = [{"index": 1, "suricata": GOOD_RULE.replace("alert", "drop"), "elastic_query": "x:1"}]
    monkeypatch.setattr(ai, "_call_proxy", fake_ai(REVIEW, drafts))
    assert upload(client, auth, [GOOD]).status_code == 201
    suricata, elastic = Rule.objects.get(kind="suricata"), Rule.objects.get(kind="elastic")
    assert suricata.source == elastic.source == "template"
    assert suricata.text.startswith("alert ") and "drop" not in suricata.text
    assert "was refused" in suricata.events.get().detail
    assert "was refused" in elastic.events.get().detail


def test_a_failed_draft_call_still_uploads_with_templates(client, auth, settings, monkeypatch):  # noqa: F811
    settings.AI_API_URL = AI_URL

    def call(system_prompt, user_prompt, timeout=None):
        if system_prompt == ai.DRAFT_PROMPT:
            raise ai.AIError("timeout")
        return json.dumps(REVIEW)

    monkeypatch.setattr(ai, "_call_proxy", call)
    assert upload(client, auth, [GOOD]).status_code == 201
    assert set(Rule.objects.values_list("source", flat=True)) == {"template"}


def test_the_draft_prompt_never_holds_the_host(client, auth, settings, monkeypatch):  # noqa: F811
    settings.AI_API_URL = AI_URL
    prompts = []

    def call(system_prompt, user_prompt, timeout=None):
        prompts.append(user_prompt)
        return json.dumps(REVIEW)

    monkeypatch.setattr(ai, "_call_proxy", call)
    upload(client, auth, [GOOD])
    assert len(prompts) == 2
    assert all("10.0.0.5" not in prompt for prompt in prompts)


# ---- the chat completions client -----------------------------------------------


class Reply(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


def test_the_client_speaks_openai_chat_completions(settings, monkeypatch):
    settings.AI_API_URL = AI_URL
    settings.AI_MODEL = "qwen/qwen3.8-27b"
    sent = {}

    def urlopen(request, timeout):
        sent["url"] = request.full_url
        sent["body"] = json.loads(request.data)
        body = {"choices": [{"message": {"content": "<think>x</think>\n[1]"}}]}
        return Reply(json.dumps(body).encode())

    monkeypatch.setattr(ai.urllib.request, "urlopen", urlopen)
    assert ai._call_proxy("sys", "user") == "[1]"
    assert sent["url"] == AI_URL
    assert sent["body"]["model"] == "qwen/qwen3.8-27b"
    assert [m["role"] for m in sent["body"]["messages"]] == ["system", "user"]


def test_the_client_reports_an_unreachable_server(settings, monkeypatch):
    settings.AI_API_URL = AI_URL

    def urlopen(request, timeout):
        raise OSError("refused")

    monkeypatch.setattr(ai.urllib.request, "urlopen", urlopen)
    with pytest.raises(ai.AIError, match="AI_API_URL"):
        ai._call_proxy("sys", "user")


def test_drafts_stop_when_the_time_budget_is_spent(settings, monkeypatch):
    settings.AI_DRAFT_BUDGET = 0
    monkeypatch.setattr(ai, "_call_proxy", lambda *a: pytest.fail("no call expected"))
    assert ai.draft_rules([finding()] * 3) == [ai.Draft()] * 3
