"""Turns a stored scan into rules: AI review, AI rule drafts, then the rules.

The worker (manage.py process_scans) runs process_scan for each queued scan, so an upload
returns at once and a file of 20,000 findings takes as long as it needs. With
SCANS_INLINE (tests) the upload runs it straight away instead.
"""
import logging
import time

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from . import ai
from .models import Finding, Scan
from .services import create_rules_for_scan

logger = logging.getLogger(__name__)
FAILED_NOTICE = 'Writing the rules stopped with an error. Press Try again. If it fails again, see the worker log.'


def _report(scan_id, stage, done=0, total=0):
    Scan.objects.filter(pk=scan_id).update(stage=stage, progress_done=done, progress_total=total)


def _start_stage(scan_id, stage, total):
    """A new step: its clock starts now, for the time-left estimate."""
    _report(scan_id, stage, 0, total)
    Scan.objects.filter(pk=scan_id).update(stage_started_at=timezone.now())


def _reporter(scan_id, stage):
    return lambda done, total: _report(scan_id, stage, done, total)


def process_scan(scan_id):
    """Write the rules of one scan. Returns (made, merged). Raises Scan.DoesNotExist if the
    scan was deleted; any other error leaves it failed with a notice."""
    scan = Scan.objects.get(pk=scan_id)
    try:
        return _process(scan)
    except Scan.DoesNotExist:
        raise
    except Exception:
        logger.exception('scan processing failed id=%s', scan_id)
        Scan.objects.filter(pk=scan_id).update(
            state=Scan.State.FAILED, stage='', notice=FAILED_NOTICE
        )
        return 0, 0


def _process(scan):
    Scan.objects.filter(pk=scan.pk).update(
        state=Scan.State.PROCESSING, notice='', started_at=timezone.now(), finished_at=None
    )
    findings = list(scan.findings.order_by('id'))
    notice, drafts = '', None
    if ai.is_enabled():
        deadline = time.monotonic() + settings.AI_SCAN_BUDGET
        issues = len(ai.distinct_issues(findings)[0])
        _start_stage(scan.pk, 'AI review', issues)
        try:
            reviews = ai.enrich(findings, deadline, _reporter(scan.pk, 'AI review'))
        except ai.AIError as exc:
            logger.warning('scan id=%s: ai review failed, templates used: %s', scan.pk, exc)
            reviews = None
            notice = f'{exc} Template rules were written instead. Review them as usual.'
        if reviews:
            for finding, review in zip(findings, reviews):
                finding.category, finding.ai_summary = review.category, review.summary
            Finding.objects.bulk_update(findings, ['category', 'ai_summary'], batch_size=1000)
            _start_stage(scan.pk, 'AI rule drafts', issues)
            drafts = ai.draft_rules(
                findings, reviews, deadline, _reporter(scan.pk, 'AI rule drafts')
            )
    _start_stage(scan.pk, 'Writing rules', len(findings))
    with transaction.atomic():
        # Locks the scan, so a delete waits for the rules instead of racing them.
        Scan.objects.select_for_update().get(pk=scan.pk)
        made, merged = create_rules_for_scan(scan, scan.uploaded_by, drafts)
        Scan.objects.filter(pk=scan.pk).update(
            state=Scan.State.READY,
            stage='',
            progress_done=len(findings),
            progress_total=len(findings),
            notice=notice,
            new_count=made,
            merged_count=merged,
            finished_at=timezone.now(),
        )
    logger.info('scan ready id=%s new=%s merged=%s', scan.pk, made, merged)
    return made, merged


def claim_next():
    """The oldest queued scan, marked processing, or None. Safe with several workers."""
    with transaction.atomic():
        scan = (
            Scan.objects.select_for_update(skip_locked=True)
            .filter(state=Scan.State.QUEUED)
            .order_by('id')
            .first()
        )
        if scan is None:
            return None
        Scan.objects.filter(pk=scan.pk).update(state=Scan.State.PROCESSING, stage='Starting')
        return scan.pk
