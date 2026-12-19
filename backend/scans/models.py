'''Scans, their findings, and the rules generated from them.

results.json itself is never stored. Only the validated, cleaned fields are.
'''
from django.conf import settings
from django.db import models

DEFAULT_RULES_PATH = '/etc/suricata/rules/rulebridge.rules'


class Scan(models.Model):
    class State(models.TextChoices):
        # Stored, waiting for the worker (manage.py process_scans).
        QUEUED = 'queued', 'Queued'
        # AI review, AI rule drafts, then the rules are written.
        PROCESSING = 'processing', 'Processing'
        READY = 'ready', 'Ready'
        FAILED = 'failed', 'Failed'

    filename = models.CharField(max_length=255)
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='+',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    finding_count = models.PositiveIntegerField(default=0)
    skipped_count = models.PositiveIntegerField(default=0)
    # The set of findings in the file (dedupe.scan_fingerprint), to spot a file scanned before.
    content_hash = models.CharField(max_length=64, blank=True, default='', db_index=True)
    state = models.CharField(max_length=10, choices=State.choices, default=State.READY)
    # What the worker is doing now, and how far it is, for the progress bar.
    stage = models.CharField(max_length=40, blank=True, default='')
    progress_done = models.PositiveIntegerField(default=0)
    progress_total = models.PositiveIntegerField(default=0)
    # Shown on the scan page, for example when the AI was unreachable and templates were used.
    notice = models.TextField(blank=True, default='')
    new_count = models.PositiveIntegerField(default=0)
    merged_count = models.PositiveIntegerField(default=0)
    # For the timer on the scan page: when the worker started, the current step started,
    # and the rules were done.
    started_at = models.DateTimeField(null=True, blank=True)
    stage_started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self):
        return f'{self.filename} ({self.created_at:%Y-%m-%d %H:%M})'


class Finding(models.Model):
    class Severity(models.TextChoices):
        CRITICAL = 'critical'
        HIGH = 'high'
        MEDIUM = 'medium'
        LOW = 'low'
        INFO = 'info'

    scan = models.ForeignKey(Scan, on_delete=models.CASCADE, related_name='findings')
    ref = models.CharField(max_length=64, blank=True)
    title = models.CharField(max_length=200)
    severity = models.CharField(
        max_length=8, choices=Severity.choices, default=Severity.INFO
    )
    host = models.CharField(max_length=64)
    port = models.PositiveIntegerField(null=True, blank=True)
    protocol = models.CharField(max_length=8, default='tcp')
    cves = models.JSONField(default=list, blank=True)
    description = models.TextField(blank=True)
    # Same vulnerability on the same service, whatever scan it came from (dedupe.py).
    fingerprint = models.CharField(max_length=64, blank=True, default='', db_index=True)
    # Set by the AI review step (ai.py). The category is always one of ai.CATEGORIES.
    category = models.CharField(max_length=32, blank=True, default='')
    ai_summary = models.TextField(blank=True, default='')

    def __str__(self):
        return self.title


class Rule(models.Model):
    '''A rule made from one finding: its Suricata rule, and the Elastic rule that finds that
    Suricata rule's alerts in the SIEM. Nothing leaves this app until it is approved.

    Suricata rules are shipped to the server. Elastic rules are approved and exported only.

    draft = waiting for review. saved = reviewed, approved and shipped to the server.
    duplicate = an earlier scan already has this rule (duplicate_of). It is shown crossed
    out and is never edited or shipped.
    deployed_text is the version that is live on the server, so an edit that nobody has
    reviewed yet is never sent along with another rule.
    '''

    class Status(models.TextChoices):
        DRAFT = 'draft'
        SAVED = 'saved'
        DUPLICATE = 'duplicate'

    class Kind(models.TextChoices):
        SURICATA = 'suricata'
        ELASTIC = 'elastic'

    class Deploy(models.TextChoices):
        NOT_DEPLOYED = 'not_deployed'
        DEPLOYED = 'deployed'
        FAILED = 'failed'

    finding = models.ForeignKey(Finding, on_delete=models.CASCADE, related_name='rules')
    kind = models.CharField(max_length=8, choices=Kind.choices, default=Kind.SURICATA)
    # Who wrote the first draft: the fixed template, or the AI (checked, then reviewed).
    source = models.CharField(max_length=8, default='template')
    # Suricata rules only. An Elastic rule matches its finding's Suricata sid.
    sid = models.PositiveIntegerField(null=True, blank=True)
    text = models.TextField(blank=True)
    edited = models.BooleanField(default=False)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT)
    duplicate_of = models.ForeignKey(
        'self', null=True, blank=True, on_delete=models.SET_NULL, related_name='duplicates'
    )
    # The rule's meaning without its name and numbers (dedupe.py), to spot the same rule.
    signature = models.CharField(max_length=64, blank=True, default='', db_index=True)
    deploy_status = models.CharField(
        max_length=12, choices=Deploy.choices, default=Deploy.NOT_DEPLOYED
    )
    deploy_output = models.TextField(blank=True, default='')
    deployed_at = models.DateTimeField(null=True, blank=True)
    deployed_text = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    saved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='+',
    )
    saved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['sid'], name='rule_unique_sid'),
            models.UniqueConstraint(fields=['finding', 'kind'], name='rule_one_per_finding_kind'),
        ]

    def __str__(self):
        return f'{self.kind} sid {self.sid} ({self.status})'

    @property
    def anchor_sid(self):
        '''The Suricata sid this rule belongs to: its own, or for an Elastic rule its pair's.'''
        if self.kind == self.Kind.SURICATA:
            return self.sid
        # all() rather than filter(), so a prefetch of the finding's rules is used.
        pair = [r for r in self.finding.rules.all() if r.kind == self.Kind.SURICATA]
        return pair[0].sid if pair else None


class RuleEvent(models.Model):
    '''What happened to a rule: created, edited, shipped. Goes in the export.'''

    rule = models.ForeignKey(Rule, on_delete=models.CASCADE, related_name='events')
    action = models.CharField(max_length=16)
    ok = models.BooleanField(default=True)
    detail = models.TextField(blank=True, default='')
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='+',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['id']


class ServerSettings(models.Model):
    '''Where rules are shipped: the SSH login of the machine that runs Suricata.

    The SIEM reads Suricata's alerts by itself, so the SIEM is not configured here.
    The SSH password is stored encrypted (vault.py) and never returned.
    '''

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='server_settings'
    )
    target_host = models.CharField(max_length=64, blank=True, default='')
    server_host = models.CharField(max_length=64, blank=True, default='')
    ssh_port = models.PositiveIntegerField(default=22)
    ssh_username = models.CharField(max_length=32, blank=True, default='')
    ssh_password_encrypted = models.TextField(blank=True, default='')
    rules_path = models.CharField(max_length=255, default=DEFAULT_RULES_PATH)
    host_key = models.CharField(max_length=128, blank=True, default='')
    updated_at = models.DateTimeField(auto_now=True)
