"""The scan worker: uploads are queued and written in the background."""
import pytest
from django.core.management import call_command

from scans import processing
from scans.models import Rule, Scan

from .test_scans import GOOD, OTHER, SCANS_URL, auth, client, upload  # noqa: F401

pytestmark = pytest.mark.django_db


@pytest.fixture
def queued(settings):
    settings.SCANS_INLINE = False


def test_an_upload_is_queued_and_returns_at_once(client, auth, queued):  # noqa: F811
    body = upload(client, auth, [GOOD, OTHER]).json()
    assert body["scan"]["state"] == "queued"
    assert body["scan"]["progress_total"] == 2
    assert body["scan"]["finding_count"] == 2
    assert Rule.objects.count() == 0


def test_the_worker_writes_the_rules_of_every_queued_scan(client, auth, queued):  # noqa: F811
    first = upload(client, auth, [GOOD]).json()["scan"]["id"]
    second = upload(client, auth, [GOOD, OTHER]).json()["scan"]["id"]
    call_command("process_scans", "--once")
    a, b = Scan.objects.get(pk=first), Scan.objects.get(pk=second)
    assert a.state == b.state == "ready"
    assert (a.new_count, a.merged_count) == (1, 0)
    assert (b.new_count, b.merged_count) == (1, 1)
    assert b.progress_done == b.progress_total == 2
    assert b.started_at <= b.finished_at
    detail = client.get(f"{SCANS_URL}{second}/").json()
    assert detail["scan"]["merged_count"] == 1


def test_a_stopped_worker_picks_its_scan_up_again(client, auth, queued):  # noqa: F811
    scan = upload(client, auth, [GOOD]).json()["scan"]["id"]
    Scan.objects.filter(pk=scan).update(state="processing")
    call_command("process_scans", "--once")
    assert Scan.objects.get(pk=scan).state == "ready"
    assert Rule.objects.filter(finding__scan_id=scan).count() == 2


def test_only_one_worker_gets_a_scan(client, auth, queued):  # noqa: F811
    upload(client, auth, [GOOD])
    assert processing.claim_next() is not None
    assert processing.claim_next() is None


def test_a_failure_is_shown_and_can_be_tried_again(client, auth, queued, monkeypatch):  # noqa: F811
    scan = upload(client, auth, [GOOD]).json()["scan"]["id"]

    def boom(*args):
        raise RuntimeError("disk full")

    monkeypatch.setattr(processing, "create_rules_for_scan", boom)
    call_command("process_scans", "--once")
    failed = client.get(f"{SCANS_URL}{scan}/").json()["scan"]
    assert failed["state"] == "failed" and "Try again" in failed["notice"]
    assert "disk full" not in failed["notice"]
    monkeypatch.undo()
    assert client.post(f"{SCANS_URL}{scan}/retry/", **auth).json()["state"] == "queued"
    call_command("process_scans", "--once")
    assert Scan.objects.get(pk=scan).state == "ready"


def test_retry_is_refused_unless_the_scan_failed(client, auth):  # noqa: F811
    scan = upload(client, auth, [GOOD]).json()["scan"]["id"]
    assert client.post(f"{SCANS_URL}{scan}/retry/", **auth).status_code == 409


def test_missing_rules_wait_until_the_scan_is_written(client, auth, queued):  # noqa: F811
    scan = upload(client, auth, [GOOD]).json()["scan"]["id"]
    assert client.post(f"{SCANS_URL}{scan}/rules/", **auth).status_code == 409


def test_a_scan_deleted_while_queued_is_skipped(client, auth, queued):  # noqa: F811
    scan = upload(client, auth, [GOOD]).json()["scan"]["id"]
    assert client.delete(f"{SCANS_URL}{scan}/", **auth).status_code == 204
    call_command("process_scans", "--once")
    assert not Scan.objects.exists()


def test_ai_progress_is_saved_while_it_works(client, auth, queued, settings, monkeypatch):  # noqa: F811
    from scans import ai

    settings.AI_API_URL = "http://ai.test/v1/chat/completions"
    seen = []
    real = processing._report

    def spy(scan_id, stage, done=0, total=0):
        seen.append((stage, done, total))
        real(scan_id, stage, done, total)

    monkeypatch.setattr(processing, "_report", spy)
    monkeypatch.setattr(
        ai, "_call_proxy", lambda s, u, t=None: '[{"index": 1, "category": "web", "summary": "x"}]'
    )
    upload(client, auth, [GOOD])
    call_command("process_scans", "--once")
    stages = list(dict.fromkeys(stage for stage, _, _ in seen))
    assert stages == ["AI review", "AI rule drafts", "Writing rules"]
    # Each step shows as soon as it starts, then as it moves on.
    assert seen[0] == ("AI review", 0, 1)
    assert ("AI review", 1, 1) in seen
