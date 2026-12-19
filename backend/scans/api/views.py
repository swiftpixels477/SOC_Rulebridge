import json
import logging
from pathlib import PurePosixPath

from django.conf import settings
from django.db.models import Count, Prefetch, Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from .. import server, vault, workflow
from ..models import Rule, Scan, ServerSettings
from ..rules import RuleError
from ..services import (
    already_scanned,
    build_export,
    create_rules_for_scan,
    create_scan,
    delete_scan,
)
from ..processing import process_scan
from ..validation import MAX_SKIPPED_REPORTED, SEVERITIES, ResultsError, parse_results
from .serializers import (
    EditSerializer,
    EnvironmentSerializer,
    ExistingScanSerializer,
    FindingDetailSerializer,
    RuleCoreSerializer,
    RuleSerializer,
    ScanSerializer,
    UploadSerializer,
)

logger = logging.getLogger(__name__)
MAX_RULES_RETURNED = 1000
MAX_SCANS_RETURNED = 100


def scans_with_counts():
    return Scan.objects.annotate(
        rule_count=Count(
            'findings__rules',
            filter=~Q(findings__rules__status=Rule.Status.DUPLICATE),
            distinct=True,
        ),
        duplicate_count=Count(
            'findings__rules',
            filter=Q(findings__rules__status=Rule.Status.DUPLICATE),
            distinct=True,
        ),
        saved_count=Count(
            'findings__rules',
            filter=Q(findings__rules__status=Rule.Status.SAVED),
            distinct=True,
        ),
    )


def rule_queryset():
    return Rule.objects.select_related(
        'finding__scan', 'saved_by', 'duplicate_of__finding__scan'
    ).prefetch_related(
        'finding__rules',
        'duplicate_of__finding__rules',
        'events__user'
    )


def findings_for(scan):
    rules = Prefetch(
        'rules',
        queryset=Rule.objects.order_by('id')
        .select_related('saved_by', 'duplicate_of__finding__scan')
        .prefetch_related('duplicate_of__finding__rules')
        .prefetch_related('events__user'),
    )
    return scan.findings.order_by('id').prefetch_related(rules)


def error(detail, code=status.HTTP_400_BAD_REQUEST):
    return Response({'detail': detail}, status=code)


def _counts(rules, ok):
    '''How many Suricata rules were shipped and Elastic rules approved.'''
    if not ok:
        return {'shipped': 0, 'approved': 0}
    shipped = sum(1 for rule in rules if rule.kind == Rule.Kind.SURICATA)
    return {'shipped': shipped, 'approved': len(rules) - shipped}


class ScanListCreateView(APIView):
    def get(self, request):
        scans = scans_with_counts()[:MAX_SCANS_RETURNED]
        return Response(ScanSerializer(scans, many=True).data)

    def post(self, request):
        serializer = UploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            findings, skipped = parse_results(serializer.validated_data['results'])
        except ResultsError as exc:
            return error(str(exc))
        if not findings:
            reasons = '; '.join(
                f"Finding {s['index']}: {s['reason']}" for s in skipped[:3]
            )
            return error(f'No usable findings in this file. {reasons}')
        # Looked up before this scan is stored, so it cannot match itself. The scan still goes
        # ahead: its repeated rules are merged, and the reply says it was already scanned.
        existing = already_scanned(findings)
        name = serializer.validated_data['filename'].replace('\\', '/')
        filename = PurePosixPath(name).name or 'results.json'
        # Start: the findings are stored and the scan is queued. The worker runs the AI and
        # writes the rules; the scan page shows its progress. Every rule waits for review.
        scan = create_scan(
            request.user, filename, findings, len(skipped), state=Scan.State.QUEUED
        )
        if settings.SCANS_INLINE:
            process_scan(scan.pk)
        scan = scans_with_counts().get(pk=scan.pk)
        logger.info(
            'scan started id=%s user_id=%s findings=%s skipped=%s',
            scan.pk,
            request.user.pk,
            len(findings),
            len(skipped),
        )
        body = {
            'scan': ScanSerializer(scan).data,
            'skipped': skipped[:MAX_SKIPPED_REPORTED],
            'new_rules': scan.new_count,
            'merged_rules': scan.merged_count,
            'already_scanned': ExistingScanSerializer(existing).data if existing else None,
        }
        return Response(body, status=status.HTTP_201_CREATED)


PAGE_SIZE = 50
MAX_PAGE_SIZE = 200
FINDING_FILTERS = {
    # A finding is waiting while any of its rules is a draft, approved when none is.
    'waiting': Q(rules__status=Rule.Status.DRAFT),
    'approved': Q(rules__status=Rule.Status.SAVED),
    'duplicate': Q(rules__status=Rule.Status.DUPLICATE),
}


def _number(value, default, low, high):
    if value is None or value == '':
        return default
    if not (value.isascii() and value.isdigit()):
        raise ValueError
    return max(low, min(high, int(value)))


def scan_summary(scan):
    """Totals for the whole scan, whatever page or filter is shown."""
    rules = Rule.objects.filter(finding__scan=scan).aggregate(
        waiting=Count('id', filter=Q(status=Rule.Status.DRAFT)),
        approved_elastic=Count('id', filter=Q(kind=Rule.Kind.ELASTIC, status=Rule.Status.SAVED)),
    )
    findings = scan.findings.annotate(
        suricata=Count('rules', filter=Q(rules__kind=Rule.Kind.SURICATA)),
        elastic=Count('rules', filter=Q(rules__kind=Rule.Kind.ELASTIC)),
        copies=Count('rules', filter=Q(rules__status=Rule.Status.DUPLICATE)),
    )
    # Older scans were made before Elastic rules existed.
    missing = findings.filter(Q(suricata=0) | Q(elastic=0, copies=0)).count()
    severities = dict(
        scan.findings.values_list('severity').annotate(n=Count('id')).values_list('severity', 'n')
    )
    return {**rules, 'missing': missing, 'severities': severities}


class ScanDetailView(APIView):
    """The scan, its totals, and one page of its findings with their rules.

    Query: page (from 1), page_size (up to 200), severity, show (waiting, approved or
    duplicate) and q (text in the title, host or a CVE)."""

    def get(self, request, pk):
        scan = get_object_or_404(scans_with_counts(), pk=pk)
        params = request.query_params
        try:
            page = _number(params.get('page'), 1, 1, 10**6)
            size = _number(params.get('page_size'), PAGE_SIZE, 1, MAX_PAGE_SIZE)
        except ValueError:
            return error('Invalid page.')
        findings = scan.findings.all()
        severity = params.get('severity')
        if severity:
            if severity not in SEVERITIES:
                return error('Invalid severity.')
            findings = findings.filter(severity=severity)
        show = params.get('show')
        if show:
            if show not in FINDING_FILTERS:
                return error('Invalid filter.')
            findings = findings.filter(FINDING_FILTERS[show])
            if show == 'approved':
                findings = findings.exclude(rules__status=Rule.Status.DRAFT)
        text = (params.get('q') or '').strip()[:100]
        if text:
            findings = findings.filter(
                Q(title__icontains=text) | Q(host__icontains=text) | Q(cves__icontains=text.upper())
            )
        ids = findings.order_by('id').values_list('id', flat=True).distinct()
        total = ids.count()
        pages = max(1, -(-total // size))
        page = min(page, pages)
        chosen = list(ids[(page - 1) * size : page * size])
        rows = findings_for(scan).filter(id__in=chosen)
        return Response(
            {
                'scan': ScanSerializer(scan).data,
                'summary': scan_summary(scan),
                'findings': FindingDetailSerializer(rows, many=True).data,
                'page': page,
                'pages': pages,
                'page_size': size,
                'total': total,
            }
        )

    def delete(self, request, pk):
        """Remove a scan with its findings and rules. Shipped rules leave the server file
        the next time any rule is shipped, because that file is rebuilt from the app."""
        scan = get_object_or_404(Scan, pk=pk)
        shipped = delete_scan(scan, request.user)
        logger.info(
            'scan deleted id=%s user_id=%s shipped_rules=%s', pk, request.user.pk, shipped
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class ScanExportView(APIView):
    def get(self, request, pk):
        scan = get_object_or_404(Scan, pk=pk)
        saved, data = build_export(scan, findings_for(scan), request.user)
        if not saved:
            return error('Approve and ship at least one rule before exporting.')
        logger.info('scan export id=%s user_id=%s rules=%s', scan.pk, request.user.pk, saved)
        return Response(data)


def _ship(request, rules):
    try:
        ok, output = workflow.ship_rules(rules, request.user)
    except (workflow.WorkflowError, RuleError) as exc:
        return error(str(exc))
    except server.ServerError as exc:
        return error(str(exc), status.HTTP_502_BAD_GATEWAY)
    return Response({'ok': ok, 'output': output, **_counts(rules, ok)})


class ScanRulesView(APIView):
    '''Write the rules a finding is missing, such as the Elastic rules of an older scan.'''

    def post(self, request, pk):
        scan = get_object_or_404(Scan, pk=pk)
        if scan.state != Scan.State.READY:
            return error('The rules of this scan are still being written.', status.HTTP_409_CONFLICT)
        made, merged = create_rules_for_scan(scan, request.user)
        return Response({'new_rules': made, 'merged_rules': merged})


class ScanRetryView(APIView):
    '''Queue a failed scan again.'''

    def post(self, request, pk):
        scan = get_object_or_404(Scan, pk=pk)
        if scan.state != Scan.State.FAILED:
            return error('Only a scan that failed can be tried again.', status.HTTP_409_CONFLICT)
        Scan.objects.filter(pk=pk).update(state=Scan.State.QUEUED, notice='', stage='')
        if settings.SCANS_INLINE:
            process_scan(scan.pk)
        return Response(ScanSerializer(scans_with_counts().get(pk=pk)).data)


class ScanElasticView(APIView):
    '''The approved Elastic rules of a scan as NDJSON, the format Kibana's rule import reads.'''

    def get(self, request, pk):
        scan = get_object_or_404(Scan, pk=pk)
        rules = Rule.objects.filter(
            finding__scan=scan, kind=Rule.Kind.ELASTIC, status=Rule.Status.SAVED
        ).order_by('id')
        lines = [json.dumps(json.loads(rule.text), separators=(',', ':')) for rule in rules]
        if not lines:
            return error('Approve at least one Elastic rule before downloading.')
        logger.info('elastic export id=%s user_id=%s rules=%s', pk, request.user.pk, len(lines))
        response = HttpResponse('\n'.join(lines) + '\n', content_type='application/x-ndjson')
        response['Content-Disposition'] = (
            f'attachment; filename="rulebridge-scan-{scan.pk}-elastic.ndjson"'
        )
        return response


class ScanShipView(APIView):
    '''Approve and ship every rule of the scan that is still waiting for review.'''

    def post(self, request, pk):
        scan = get_object_or_404(Scan, pk=pk)
        rules = rule_queryset().filter(finding__scan=scan, status=Rule.Status.DRAFT)
        return _ship(request, list(rules.order_by('id')))


class RuleShipAllView(APIView):
    '''Approve and ship every rule, in every scan, that is still waiting for review.'''

    def post(self, request):
        rules = rule_queryset().filter(status=Rule.Status.DRAFT).order_by('id')
        return _ship(request, list(rules))


class RuleListView(APIView):
    def get(self, request):
        rules = rule_queryset()
        scan = request.query_params.get('scan')
        if scan:
            if not (scan.isascii() and scan.isdigit()):
                return error('Invalid scan.')
            rules = rules.filter(finding__scan_id=int(scan))
        kind = request.query_params.get('kind')
        if kind:
            if kind not in Rule.Kind.values:
                return error('Invalid kind.')
            rules = rules.filter(kind=kind)
        counts = rules.aggregate(
            total=Count('id'),
            draft=Count('id', filter=Q(status=Rule.Status.DRAFT)),
            saved=Count('id', filter=Q(status=Rule.Status.SAVED)),
            duplicate=Count('id', filter=Q(status=Rule.Status.DUPLICATE)),
            deployed=Count('id', filter=Q(deploy_status=Rule.Deploy.DEPLOYED)),
        )
        wanted = request.query_params.get('status')
        if wanted:
            if wanted not in Rule.Status.values:
                return error('Invalid status.')
            rules = rules.filter(status=wanted)
        rules = rules.order_by('-id')[:MAX_RULES_RETURNED]
        return Response({'counts': counts, 'results': RuleSerializer(rules, many=True).data})


class RuleDetailView(APIView):
    def patch(self, request, pk):
        serializer = EditSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        rule = get_object_or_404(rule_queryset(), pk=pk)
        try:
            workflow.edit_rule(rule, serializer.validated_data['text'], request.user)
        except (workflow.WorkflowError, RuleError) as exc:
            return error(str(exc))
        return Response(RuleCoreSerializer(get_object_or_404(rule_queryset(), pk=pk)).data)


class RuleShipView(APIView):
    def post(self, request, pk):
        rule = get_object_or_404(rule_queryset(), pk=pk)
        if rule.status == Rule.Status.SAVED:
            return error('This rule is already approved and shipped.')
        if rule.status == Rule.Status.DUPLICATE:
            return error('This rule already exists in an earlier scan and is not shipped again.')
        return _ship(request, [rule])


def environment_data(cfg):
    if cfg is None:
        cfg = ServerSettings()
    return {
        'target_host': cfg.target_host,
        'server_host': cfg.server_host,
        'ssh_port': cfg.ssh_port,
        'ssh_username': cfg.ssh_username,
        'has_password': bool(cfg.ssh_password_encrypted),
        'rules_path': cfg.rules_path,
        'host_key': cfg.host_key,
    }


class EnvironmentView(APIView):
    def get(self, request):
        return Response(environment_data(ServerSettings.objects.filter(user=request.user).first()))

    def put(self, request):
        serializer = EnvironmentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        cfg, _ = ServerSettings.objects.get_or_create(user=request.user)
        moved = (cfg.server_host, cfg.ssh_port) != (data['server_host'], data['ssh_port'])
        for key in ('target_host', 'server_host', 'ssh_port', 'ssh_username', 'rules_path'):
            setattr(cfg, key, data[key])
        if data.get('ssh_password'):
            cfg.ssh_password_encrypted = vault.seal(data['ssh_password'])
        elif moved or data['clear_password']:
            # A saved password is never sent to a different machine than the one it was set for.
            cfg.ssh_password_encrypted = ''
        if moved or data['forget_host_key']:
            cfg.host_key = ''
        cfg.save()
        logger.info('environment saved user_id=%s', request.user.pk)
        return Response(environment_data(cfg))


class EnvironmentCheckView(APIView):
    def post(self, request):
        cfg = ServerSettings.objects.filter(user=request.user).first()
        if not (cfg and cfg.server_host and cfg.ssh_username):
            return error('Save the Suricata server address and SSH username first.')
        try:
            result = server.check_connection(cfg)
        except server.ServerError as exc:
            return error(str(exc), status.HTTP_502_BAD_GATEWAY)
        cfg.refresh_from_db()
        return Response({**result, 'host_key': cfg.host_key})
