import ipaddress
import re

from rest_framework import serializers

from ..models import DEFAULT_RULES_PATH, Finding, Rule, RuleEvent, Scan

USERNAME_RE = re.compile(r'^[A-Za-z_][A-Za-z0-9_.-]{0,31}$')
PATH_RE = re.compile(r'^/[A-Za-z0-9._/-]{1,200}$')


class UploadSerializer(serializers.Serializer):
    filename = serializers.CharField(max_length=255)
    results = serializers.JSONField()


class EditSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=20000, trim_whitespace=False)


class ScanSerializer(serializers.ModelSerializer):
    rule_count = serializers.IntegerField(read_only=True)
    saved_count = serializers.IntegerField(read_only=True)
    duplicate_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Scan
        fields = (
            'id',
            'filename',
            'created_at',
            'finding_count',
            'skipped_count',
            'rule_count',
            'saved_count',
            'duplicate_count',
            'state',
            'stage',
            'progress_done',
            'progress_total',
            'notice',
            'new_count',
            'merged_count',
            'started_at',
            'stage_started_at',
            'finished_at',
        )
        read_only_fields = fields


class ExistingScanSerializer(serializers.ModelSerializer):
    class Meta:
        model = Scan
        fields = ('id', 'filename', 'created_at', 'finding_count')
        read_only_fields = fields


class FindingSerializer(serializers.ModelSerializer):
    class Meta:
        model = Finding
        fields = (
            'id',
            'ref',
            'title',
            'severity',
            'host',
            'port',
            'protocol',
            'cves',
            'description',
            'category',
            'ai_summary',
        )
        read_only_fields = fields


class EventSerializer(serializers.ModelSerializer):
    user = serializers.SerializerMethodField()

    class Meta:
        model = RuleEvent
        fields = ('action', 'ok', 'detail', 'user', 'created_at')
        read_only_fields = fields

    def get_user(self, event):
        return event.user.email if event.user else None


RULE_FIELDS = (
    'id',
    'kind',
    'source',
    'sid',
    'anchor_sid',
    'text',
    'status',
    'edited',
    'deploy_status',
    'deploy_output',
    'deployed_at',
    'changed_since_shipped',
    'duplicate_of',
    'created_at',
    'saved_at',
    'saved_by',
    'events',
)


class RuleCoreSerializer(serializers.ModelSerializer):
    saved_by = serializers.SerializerMethodField()
    changed_since_shipped = serializers.SerializerMethodField()
    duplicate_of = serializers.SerializerMethodField()
    anchor_sid = serializers.IntegerField(read_only=True)
    events = EventSerializer(many=True, read_only=True)

    class Meta:
        model = Rule
        fields = RULE_FIELDS
        read_only_fields = fields

    def get_saved_by(self, rule):
        return rule.saved_by.email if rule.saved_by else None

    def get_duplicate_of(self, rule):
        original = rule.duplicate_of
        if original is None:
            return None
        return {
            'id': original.pk,
            'sid': original.anchor_sid,
            'scan_id': original.finding.scan_id,
            'scan_filename': original.finding.scan.filename,
        }

    def get_changed_since_shipped(self, rule):
        return bool(rule.deployed_text) and rule.deployed_text != rule.text


class RuleSerializer(RuleCoreSerializer):
    finding = FindingSerializer(read_only=True)
    scan_id = serializers.IntegerField(source='finding.scan_id', read_only=True)
    scan_filename = serializers.CharField(source='finding.scan.filename', read_only=True)

    class Meta:
        model = Rule
        fields = RULE_FIELDS + ('scan_id', 'scan_filename', 'finding')
        read_only_fields = fields


class FindingDetailSerializer(FindingSerializer):
    rules = RuleCoreSerializer(many=True, read_only=True)

    class Meta(FindingSerializer.Meta):
        fields = FindingSerializer.Meta.fields + ('rules',)
        read_only_fields = fields


def _ip(value, label):
    value = value.strip()
    if not value:
        return ''
    try:
        ip = ipaddress.ip_address(value)
    except ValueError:
        raise serializers.ValidationError(
            f'{label} must be an IP address, for example 192.168.56.10.'
        ) from None
    if ip.is_loopback or ip.is_unspecified or ip.is_multicast or ip.is_link_local or ip.is_reserved:
        raise serializers.ValidationError(
            f'{label} must be the address other machines use to reach it.'
        )
    return str(ip)


class EnvironmentSerializer(serializers.Serializer):
    target_host = serializers.CharField(max_length=64, allow_blank=True, default='')
    server_host = serializers.CharField(max_length=64, allow_blank=True, default='')
    ssh_port = serializers.IntegerField(min_value=1, max_value=65535, default=22)
    ssh_username = serializers.CharField(max_length=32, allow_blank=True, default='')
    ssh_password = serializers.CharField(
        max_length=256, allow_blank=True, required=False, trim_whitespace=False, write_only=True
    )
    clear_password = serializers.BooleanField(default=False)
    forget_host_key = serializers.BooleanField(default=False)
    rules_path = serializers.CharField(max_length=255, default=DEFAULT_RULES_PATH)

    def validate_target_host(self, value):
        return _ip(value, 'The target address')

    def validate_server_host(self, value):
        return _ip(value, 'The Suricata server address')

    def validate_ssh_username(self, value):
        value = value.strip()
        if value and not USERNAME_RE.match(value):
            raise serializers.ValidationError(
                'Use letters, digits, dot, dash or underscore, up to 32 characters.'
            )
        return value

    def validate_rules_path(self, value):
        value = value.strip()
        if not PATH_RE.match(value) or '..' in value or not value.endswith('.rules'):
            raise serializers.ValidationError(
                'Use an absolute path that ends in .rules, for example ' + DEFAULT_RULES_PATH
            )
        return value
