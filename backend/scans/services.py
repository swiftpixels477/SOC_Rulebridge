import json

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from .ai import Draft, Enrichment
from .dedupe import finding_fingerprint, rule_signature, scan_fingerprint
from .models import Finding, Rule, RuleEvent, Scan, ServerSettings
from .rules import SID_BASE, SID_RE, RuleError, build_rule, rule_from_ai
from .siem import ElasticError, build_elastic, elastic_from_ai, retarget


def fingerprints(findings):
    return [
        finding_fingerprint(item.host, item.port, item.protocol, item.cves, item.title)
        for item in findings
    ]


def already_scanned(findings):
    """The scan that already holds every one of these findings, or None.

    The same file again, renamed or reordered, matches. So does a file whose findings were all
    seen before across earlier scans: then the newest of those scans is returned.
    """
    prints = set(fingerprints(findings))
    # The first upload of this file is the original, not a later copy.
    same = Scan.objects.filter(content_hash=scan_fingerprint(prints)).order_by('id').first()
    if same:
        return same
    known = set(
        Finding.objects.filter(fingerprint__in=prints).values_list('fingerprint', flat=True)
    )
    if prints and prints <= known:
        return (
            Scan.objects.filter(findings__fingerprint__in=prints).order_by('-id').distinct().first()
        )
    return None


@transaction.atomic
def create_scan(user, filename, findings, skipped_count, enrichment=None, state=Scan.State.READY):
    '''Store a scan and its findings.

    enrichment is the AI review (one entry per finding) or None when it is off.
    '''
    reviews = enrichment or [Enrichment(category='') for _ in findings]
    scan = Scan.objects.create(
        filename=filename,
        uploaded_by=user,
        finding_count=len(findings),
        skipped_count=skipped_count,
        content_hash=scan_fingerprint(fingerprints(findings)),
        state=state,
        progress_total=len(findings),
    )
    rows = [
        Finding(
            scan=scan,
            ref=item.ref,
            title=item.title,
            severity=item.severity,
            host=item.host,
            port=item.port,
            protocol=item.protocol,
            cves=list(item.cves),
            description=item.description,
            category=review.category,
            ai_summary=review.summary,
            fingerprint=finding_fingerprint(
                item.host, item.port, item.protocol, item.cves, item.title
            ),
        )
        for item, review in zip(findings, reviews)
    ]
    Finding.objects.bulk_create(rows, batch_size=BATCH)
    return scan


BATCH = 1000
TEMPLATE_NOTE = 'Rule generated automatically from the template.'
AI_NOTE = 'Rule written by the AI and passed the safety checks. Review it before approving.'


def _suricata_text(finding, sid, draft):
    """(text, source, note) for a new Suricata rule: the AI's if it passes, else the template."""
    text = build_rule(sid, finding, finding.category)
    if not draft.suricata:
        return text, 'template', TEMPLATE_NOTE
    try:
        return rule_from_ai(draft.suricata, sid, finding), 'ai', AI_NOTE
    except RuleError as exc:
        return text, 'template', f'The AI rule was refused ({exc}), so the template was used.'


def _elastic_text(finding, sid, draft):
    text = build_elastic(sid, finding, finding.category)
    if not draft.elastic_query:
        return text, 'template', TEMPLATE_NOTE
    try:
        return elastic_from_ai(draft.elastic_query, sid, finding, finding.category), 'ai', AI_NOTE
    except ElasticError as exc:
        return text, 'template', f'The AI query was refused ({exc}), so the template was used.'


def _known_originals(findings, signatures):
    """Maps fingerprint -> rule and signature -> rule of the earliest stored Suricata rules
    (not duplicates, not of these findings) that the findings could repeat."""
    by_print, by_signature = {}, {}
    rules = (
        Rule.objects.filter(kind=Rule.Kind.SURICATA)
        .exclude(status=Rule.Status.DUPLICATE)
        .exclude(finding__in=[finding.pk for finding in findings])
        .filter(
            Q(finding__fingerprint__in={finding.fingerprint for finding in findings})
            | Q(signature__in=set(signatures))
        )
        .select_related('finding__scan')
        .order_by('id')
    )
    for rule in rules.iterator(chunk_size=BATCH):
        by_print.setdefault(rule.finding.fingerprint, rule)
        by_signature.setdefault(rule.signature, rule)
    return by_print, by_signature


def _earliest(*rules):
    found = [rule for rule in rules if rule is not None]
    return min(found, key=lambda rule: rule.pk) if found else None


def _plan(need, draft_of):
    """(findings that get their own rules, [(finding, original)], {finding pk: planned text})."""
    preview = {
        finding.pk: rule_signature(build_rule(0, finding, finding.category)) for finding in need
    }
    old_print, old_signature = _known_originals(need, preview.values())
    new_print, new_signature = {}, {}  # first finding of this call per fingerprint / signature
    planned = {}  # finding pk -> (text, source, note) with sid 0, for new rules
    repeats = []  # (finding, stored original rule or the earlier finding of this call)
    fresh = []
    for finding in need:
        stored = _earliest(old_print.get(finding.fingerprint), old_signature.get(preview[finding.pk]))
        earlier = new_print.get(finding.fingerprint) or new_signature.get(preview[finding.pk])
        if stored or earlier:
            repeats.append((finding, stored or earlier))
            continue
        planned[finding.pk] = _suricata_text(finding, 0, draft_of[finding.pk])
        new_print.setdefault(finding.fingerprint, finding)
        new_signature.setdefault(rule_signature(planned[finding.pk][0]), finding)
        fresh.append(finding)
    return fresh, repeats, planned


def _copy_repeats(scan, user, findings, have, planned, repeats, suricata_of, elastic_of):
    """Crossed-out copies for repeated findings, with their events (not saved yet)."""
    # Older findings whose Suricata rule is a duplicate but which lack the Elastic copy.
    late = [
        (finding, have[finding.pk][Rule.Kind.SURICATA].duplicate_of)
        for finding in findings
        if finding.pk not in planned
        and Rule.Kind.SURICATA in have[finding.pk]
        and Rule.Kind.ELASTIC not in have[finding.pk]
        and have[finding.pk][Rule.Kind.SURICATA].status == Rule.Status.DUPLICATE
        and have[finding.pk][Rule.Kind.SURICATA].duplicate_of_id
    ]
    originals = [
        original if isinstance(original, Rule) else suricata_of[original.pk]
        for _, original in repeats
    ]
    outside = {o.finding_id for o in originals if o.finding_id not in elastic_of}
    outside |= {o.finding_id for _, o in late}
    pairs = Rule.objects.filter(kind=Rule.Kind.ELASTIC, finding__in=outside)
    for rule in pairs.select_related('finding__scan'):
        elastic_of.setdefault(rule.finding_id, rule)
    copies, notes, seen = [], [], []

    def copy(finding, kind, original, sid):
        where = f'scan {original.finding.scan_id} ({original.finding.scan.filename})'
        copies.append(
            Rule(
                finding=finding,
                kind=kind,
                text=original.text,
                status=Rule.Status.DUPLICATE,
                duplicate_of=original,
                signature=original.signature,
            )
        )
        notes.append(f'Already exists in {where}, for sid {sid}. Not used again.')
        seen.append(original)

    for (finding, _), original in zip(repeats, originals):
        copy(finding, Rule.Kind.SURICATA, original, original.sid)
        pair = elastic_of.get(original.finding_id)
        if pair:
            copy(finding, Rule.Kind.ELASTIC, pair, original.sid)
    for finding, original in late:
        pair = elastic_of.get(original.finding_id)
        if pair:
            copy(finding, Rule.Kind.ELASTIC, pair, original.sid)
    copies = Rule.objects.bulk_create(copies, batch_size=BATCH)
    events = [
        RuleEvent(rule=rule, action='merged', user=user, detail=note)
        for rule, note in zip(copies, notes)
    ]
    again = f'The same finding came back in scan {scan.pk} ({scan.filename}).'
    events += [RuleEvent(rule=rule, action='seen again', user=user, detail=again) for rule in seen]
    return events


@transaction.atomic
def create_rules_for_scan(scan, user, drafts=None):
    """Make the Suricata and the Elastic rule of every finding that lacks them. Safe to call
    again: it only adds what is missing.

    A finding that an earlier finding already covers (in this scan or an older one) gets
    copies of that finding's rules marked as duplicates: shown crossed out, never shipped.
    drafts are the AI's rule texts, one per finding in upload order, or None for templates.
    Returns (made, merged), counted in findings. Writes in bulk: fit for 20,000 findings.
    """
    findings = list(scan.findings.order_by('id').prefetch_related('rules'))
    drafts = drafts if drafts and len(drafts) == len(findings) else [Draft()] * len(findings)
    draft_of = {finding.pk: draft for finding, draft in zip(findings, drafts)}
    have = {finding.pk: {rule.kind: rule for rule in finding.rules.all()} for finding in findings}
    need = [finding for finding in findings if Rule.Kind.SURICATA not in have[finding.pk]]

    # 1. Decide, in upload order, which findings repeat a rule and which get their own.
    fresh, repeats, planned = _plan(need, draft_of)

    # 2. New Suricata rules. The sid comes from the primary key, so the text is written after.
    events = []
    rules = Rule.objects.bulk_create(
        [Rule(finding=finding, kind=Rule.Kind.SURICATA) for finding in fresh], batch_size=BATCH
    )
    suricata_of = {}
    for finding, rule in zip(fresh, rules):
        rule.sid = SID_BASE + rule.pk
        rule.text, rule.source, note = _suricata_text(finding, rule.sid, draft_of[finding.pk])
        rule.signature = rule_signature(rule.text)
        suricata_of[finding.pk] = rule
        events.append(RuleEvent(rule=rule, action='created', user=user, detail=note))
    Rule.objects.bulk_update(rules, ['sid', 'text', 'source', 'signature'], batch_size=BATCH)

    # 3. Elastic rules: for the new Suricata rules, and for older findings that lack one.
    elastic_for = list(fresh) + [
        finding
        for finding in findings
        if finding.pk not in planned
        and Rule.Kind.ELASTIC not in have[finding.pk]
        and Rule.Kind.SURICATA in have[finding.pk]
        and have[finding.pk][Rule.Kind.SURICATA].status != Rule.Status.DUPLICATE
        and have[finding.pk][Rule.Kind.SURICATA].sid
    ]
    elastic_rules, elastic_notes = [], []
    for finding in elastic_for:
        suricata = suricata_of.get(finding.pk) or have[finding.pk][Rule.Kind.SURICATA]
        text, source, note = _elastic_text(finding, suricata.sid, draft_of[finding.pk])
        elastic_rules.append(Rule(finding=finding, kind=Rule.Kind.ELASTIC, text=text, source=source))
        elastic_notes.append(note)
    elastic_rules = Rule.objects.bulk_create(elastic_rules, batch_size=BATCH)
    events += [
        RuleEvent(rule=rule, action='created', user=user, detail=note)
        for rule, note in zip(elastic_rules, elastic_notes)
    ]
    elastic_of = {rule.finding_id: rule for rule in elastic_rules}

    # 4. Repeats: crossed-out copies of the original's two rules.
    events += _copy_repeats(scan, user, findings, have, planned, repeats, suricata_of, elastic_of)
    RuleEvent.objects.bulk_create(events, batch_size=BATCH)
    return len(fresh), len(repeats)


def _promote(duplicate, user, reason):
    """Turn a duplicate Suricata rule back into a draft of its own, with its own sid."""
    duplicate.status = Rule.Status.DRAFT
    duplicate.duplicate_of = None
    duplicate.sid = SID_BASE + duplicate.pk
    duplicate.text = SID_RE.sub(f'sid:{duplicate.sid};', duplicate.text, count=1)
    duplicate.signature = rule_signature(duplicate.text)
    duplicate.save(update_fields=['status', 'duplicate_of', 'sid', 'text', 'signature'])
    RuleEvent.objects.create(rule=duplicate, action='promoted', user=user, detail=reason)
    return duplicate


@transaction.atomic
def delete_scan(scan, user):
    """Delete a scan. A finding that a later scan merged into one of its rules keeps its
    rules: the oldest such finding gets drafts of its own, the others point at them."""
    for original in Rule.objects.filter(finding__scan=scan, kind=Rule.Kind.SURICATA).order_by(
        'id'
    ):
        rest = list(original.duplicates.exclude(finding__scan=scan).order_by('id'))
        if not rest:
            continue
        reason = (
            f'Its original (sid {original.sid}) was deleted with scan {scan.pk} '
            f'({scan.filename}). It needs a review before it is used.'
        )
        heir = _promote(rest[0], user, reason)
        Rule.objects.filter(pk__in=[r.pk for r in rest[1:]]).update(duplicate_of=heir)
        pair = heir.finding.rules.filter(kind=Rule.Kind.ELASTIC).first()
        if pair and pair.status == Rule.Status.DUPLICATE:
            old_pair = pair.duplicate_of
            pair.status, pair.duplicate_of = Rule.Status.DRAFT, None
            pair.text = retarget(pair.text, original.sid, heir.sid)
            pair.save(update_fields=['status', 'duplicate_of', 'text'])
            RuleEvent.objects.create(rule=pair, action='promoted', user=user, detail=reason)
            if old_pair:
                old_pair.duplicates.exclude(finding__scan=scan).update(duplicate_of=pair)
    shipped = Rule.objects.filter(
        finding__scan=scan, deploy_status=Rule.Deploy.DEPLOYED
    ).count()
    scan.delete()
    return shipped


def _iso(value):
    return value.isoformat() if value else None


def build_export(scan, findings, user):
    '''The approved and shipped work for one scan as plain data.'''
    cfg = ServerSettings.objects.filter(user=user).first()
    saved_total = 0
    out = []
    for finding in findings:
        detections = []
        for rule in finding.rules.all():
            if rule.status != Rule.Status.SAVED:
                continue
            saved_total += 1
            detections.append(
                {
                    'type': rule.kind,
                    'sid': rule.anchor_sid,
                    'rule': json.loads(rule.text) if rule.kind == Rule.Kind.ELASTIC else rule.text,
                    'edited_by_analyst': rule.edited,
                    'deployment': None
                    if rule.kind == Rule.Kind.ELASTIC
                    else {
                        'status': rule.deploy_status,
                        'output': rule.deploy_output,
                        'at': _iso(rule.deployed_at),
                    },
                    'created_at': _iso(rule.created_at),
                    'approved_at': _iso(rule.saved_at),
                    'approved_by': rule.saved_by.email if rule.saved_by else None,
                    'history': [
                        {
                            'action': event.action,
                            'ok': event.ok,
                            'detail': event.detail,
                            'by': event.user.email if event.user else None,
                            'at': _iso(event.created_at),
                        }
                        for event in rule.events.all()
                    ],
                }
            )
        out.append(
            {
                'ref': finding.ref,
                'title': finding.title,
                'severity': finding.severity,
                'host': finding.host,
                'port': finding.port,
                'protocol': finding.protocol,
                'cves': finding.cves,
                'description': finding.description,
                'ai_review': {'category': finding.category, 'summary': finding.ai_summary},
                'detections': detections,
            }
        )
    return saved_total, {
        'exported_at': _iso(timezone.now()),
        'exported_by': user.email,
        'scan': {
            'id': scan.pk,
            'filename': scan.filename,
            'uploaded_at': _iso(scan.created_at),
            'findings': scan.finding_count,
            'skipped': scan.skipped_count,
        },
        'environment': {
            'target_host': cfg.target_host if cfg else '',
            'suricata_server': cfg.server_host if cfg else '',
            'rules_path': cfg.rules_path if cfg else '',
        },
        'summary': {'approved_and_shipped_rules': saved_total},
        'findings': out,
    }
