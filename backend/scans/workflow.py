'''Edit a rule, then ship it. Every step is written to the rule history.

Creating the rules happens by itself when a scan is started (services.py). The person only
reviews, optionally edits, and approves. Approving a Suricata rule ships it: the rule is
copied to the Suricata server, which checks it before installing it. Approving an Elastic rule
only marks it approved, for the export: the SIEM is not connected to this app.
'''
import logging

from django.db import transaction
from django.utils import timezone

from . import server
from .dedupe import rule_signature
from .models import Rule, RuleEvent, ServerSettings
from .rules import RuleError, validate_rule_text
from .server import ServerError
from .siem import ElasticError, validate_elastic_text

logger = logging.getLogger(__name__)


class WorkflowError(Exception):
    '''The step is not allowed right now. The message is safe to show.'''


def log_event(rule, action, user, ok=True, detail=''):
    RuleEvent.objects.create(rule=rule, action=action, ok=ok, detail=detail[:2000], user=user)


def _log_events(rules, action, user, ok=True, detail=''):
    """One event per rule, written in bulk: an Approve all can cover 20,000 rules."""
    RuleEvent.objects.bulk_create(
        [RuleEvent(rule=rule, action=action, ok=ok, detail=detail[:2000], user=user) for rule in rules],
        batch_size=1000,
    )


def validate(rule, text):
    '''The cleaned text for this rule's kind. Raises RuleError with a message to show.'''
    if rule.kind == Rule.Kind.ELASTIC:
        sid = rule.anchor_sid
        if not sid:
            raise RuleError('This Elastic rule has no Suricata rule to match.')
        try:
            return validate_elastic_text(text, sid)
        except ElasticError as exc:
            raise RuleError(str(exc)) from None
    return validate_rule_text(text, rule.sid)


def edit_rule(rule, text, user):
    if rule.status == Rule.Status.DUPLICATE:
        raise WorkflowError('This rule already exists in an earlier scan. Edit the original.')
    clean = validate(rule, text)  # raises RuleError
    if clean == rule.text:
        return
    rule.text = clean
    if rule.kind == Rule.Kind.SURICATA:
        rule.signature = rule_signature(clean)
    rule.edited = True
    rule.status = Rule.Status.DRAFT
    rule.saved_by, rule.saved_at = None, None
    rule.save(
        update_fields=['text', 'signature', 'edited', 'status', 'saved_by', 'saved_at']
    )
    detail = 'Rule text changed. It needs a new review before it is shipped.'
    if rule.deploy_status == Rule.Deploy.DEPLOYED:
        detail += ' The server keeps the shipped version until then.'
    log_event(rule, 'edited', user, detail=detail)


def ship_rules(rules, user):
    """Approve these rules. Suricata rules are shipped to the server; Elastic rules are
    approved for the export once their Suricata rules are accepted. Returns (ok, output).

    The server file holds every rule that is live, so the rules already shipped are sent
    again in the version that was reviewed, never in a later unreviewed edit.
    """
    rules = list(rules)
    if not rules:
        raise WorkflowError('There is nothing to ship.')
    if any(rule.status == Rule.Status.DUPLICATE for rule in rules):
        raise WorkflowError('A rule that already exists in an earlier scan is not used again.')
    for rule in rules:
        validate(rule, rule.text)  # raises RuleError
    suricata = [rule for rule in rules if rule.kind == Rule.Kind.SURICATA]
    elastic = [rule for rule in rules if rule.kind == Rule.Kind.ELASTIC]
    ok, output = (_ship_suricata(suricata, user) if suricata else (True, ''))
    if ok and elastic:
        _approve_elastic(elastic, user)
    logger.info(
        'rules approved suricata=%s elastic=%s ok=%s user_id=%s',
        len(suricata),
        len(elastic),
        ok,
        user.pk,
    )
    return ok, output


def _approve_elastic(rules, user):
    now = timezone.now()
    for rule in rules:
        rule.status = Rule.Status.SAVED
        rule.saved_by, rule.saved_at = user, now
    with transaction.atomic():
        Rule.objects.bulk_update(rules, ['status', 'saved_by', 'saved_at'], batch_size=1000)
        _log_events(rules, 'approved', user, detail='Approved for the SIEM export.')


def _ship_suricata(rules, user):
    cfg = ServerSettings.objects.filter(user=user).first()
    if not (cfg and cfg.server_host and cfg.ssh_username):
        raise WorkflowError(
            'Add the Suricata server address and SSH login on the Environment page first.'
        )
    shipping = {rule.pk for rule in rules}
    live = Rule.objects.filter(
        kind=Rule.Kind.SURICATA, deploy_status=Rule.Deploy.DEPLOYED
    ).exclude(pk__in=shipping)
    entries = [(rule.sid, rule.text) for rule in rules]
    entries += [(rule.sid, rule.deployed_text or rule.text) for rule in live]
    texts = [text for _, text in sorted(entries)]

    try:
        ok, output = server.deploy_suricata(cfg, texts)
    except ServerError as exc:
        _log_events(rules, 'shipped', user, ok=False, detail=str(exc))
        raise

    now = timezone.now()
    for rule in rules:
        rule.deploy_output = output[:2000]
        if ok:
            rule.status = Rule.Status.SAVED
            rule.saved_by, rule.saved_at = user, now
            rule.deploy_status = Rule.Deploy.DEPLOYED
            rule.deployed_at, rule.deployed_text = now, rule.text
        elif rule.deploy_status != Rule.Deploy.DEPLOYED:
            rule.deploy_status = Rule.Deploy.FAILED
    fields = [
        'deploy_output', 'status', 'saved_by', 'saved_at', 'deploy_status', 'deployed_at',
        'deployed_text',
    ]
    with transaction.atomic():
        Rule.objects.bulk_update(rules, fields, batch_size=1000)
        _log_events(rules, 'shipped', user, ok=ok, detail=output)
    return ok, output
