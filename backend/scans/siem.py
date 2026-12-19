'''Elastic detection rules (Kibana "custom query" rules in KQL), one per Suricata rule.

The Elastic rule finds the alerts of its Suricata rule in the SIEM: same signature id, same
target. It is reviewed and exported here, never pushed to the SIEM.

The rule is stored as JSON text, in the shape Kibana's rule import reads. Every rule, written
by the template, the AI or a person, passes validate_elastic_text before it is stored. The
checks are an allowlist: known keys only, known field names only in the query, fixed values
for the type and language, and length caps.
'''
import json
import re

from .rules import CONTROL_RE, safe_msg

MAX_ELASTIC = 6000
MAX_QUERY = 1500
INDEX = ['logs-suricata.*', 'filebeat-*']
SEVERITY = {'critical': 'critical', 'high': 'high', 'medium': 'medium', 'low': 'low', 'info': 'low'}
RISK = {'critical': 99, 'high': 73, 'medium': 47, 'low': 21, 'info': 21}
SIGNATURE_FIELD = 'suricata.eve.alert.signature_id'
# ECS and Suricata fields a query may test. Anything else is refused.
QUERY_FIELDS = {
    'event.module',
    'event.dataset',
    'event.kind',
    'event.category',
    'source.ip',
    'source.port',
    'destination.ip',
    'destination.port',
    'network.transport',
    'network.protocol',
    'rule.id',
    'rule.name',
    'rule.category',
    SIGNATURE_FIELD,
    'suricata.eve.alert.signature',
    'suricata.eve.alert.category',
    'suricata.eve.alert.severity',
    'suricata.eve.event_type',
    'suricata.eve.proto',
    'suricata.eve.app_proto',
    'url.original',
    'url.path',
    'http.request.method',
    'http.response.status_code',
    'user_agent.original',
    'dns.question.name',
    'tls.server.sni',
}
FIELD_RE = re.compile(r'([A-Za-z_][A-Za-z0-9_.]*)\s*:')
STRING_RE = re.compile(r'"(?:[^"\\]|\\.)*"')
URL_RE = re.compile(r'^https://[A-Za-z0-9.-]+/[A-Za-z0-9._~/?=&%#:-]*$')
TAG_RE = re.compile(r'^[A-Za-z0-9 ._-]{1,40}$')
INDEX_RE = re.compile(r'[a-z0-9._*-]{1,64}')
FROM_RE = re.compile(r'now-\d{1,3}[smhd]')
INTERVAL_RE = re.compile(r'\d{1,3}[smhd]')
REQUIRED = {
    'rule_id': str,
    'name': str,
    'description': str,
    'type': str,
    'language': str,
    'index': list,
    'query': str,
    'severity': str,
    'risk_score': int,
}
OPTIONAL = {
    'references': list,
    'tags': list,
    'from': str,
    'interval': str,
    'enabled': bool,
    'version': int,
}


class ElasticError(ValueError):
    '''The Elastic rule is not acceptable. The message is safe to show.'''


def rule_id(sid):
    return f'rulebridge-{sid}'


def _kql_value(value):
    return '"' + value.replace('\\', '\\\\').replace('"', '\\"') + '"'


def default_query(sid, finding):
    parts = [f'{SIGNATURE_FIELD}:{sid}', f'destination.ip:{_kql_value(finding.host)}']
    if finding.port:
        parts.append(f'destination.port:{finding.port}')
    return ' and '.join(parts)


def build_elastic(sid, finding, category='', query=None, description=None):
    '''The Elastic rule for the Suricata rule `sid`, as JSON text.'''
    references = [f'https://nvd.nist.gov/vuln/detail/{cve}' for cve in finding.cves]
    tags = ['RuleBridge', 'Suricata'] + ([category] if category else [])
    rule = {
        'rule_id': rule_id(sid),
        'name': f'RuleBridge {safe_msg(finding.title)}',
        'description': (description or finding.ai_summary or finding.title)[:500],
        'type': 'query',
        'language': 'kuery',
        'index': INDEX,
        'query': query or default_query(sid, finding),
        'severity': SEVERITY[finding.severity],
        'risk_score': RISK[finding.severity],
        'references': references,
        'tags': tags,
        'from': 'now-6m',
        'interval': '5m',
        'enabled': True,
        'version': 1,
    }
    return json.dumps(rule, indent=2)


def _check_query(query, sid):
    if not query.strip() or len(query) > MAX_QUERY:
        raise ElasticError(f'The query must be 1 to {MAX_QUERY} characters.')
    if query.count('"') % 2:
        raise ElasticError('The query has an unclosed quote.')
    bare = STRING_RE.sub('""', query)
    if '"' in bare.replace('""', ''):
        raise ElasticError('The query has an unclosed quote.')
    fields = FIELD_RE.findall(bare)
    unknown = sorted({name for name in fields if name not in QUERY_FIELDS})
    if unknown:
        raise ElasticError('The query uses fields that are not allowed: ' + ', '.join(unknown))
    if not re.search(rf'(?<![\w.]){re.escape(SIGNATURE_FIELD)}\s*:\s*{sid}(?!\d)', bare):
        raise ElasticError(f'The query must match the Suricata rule: {SIGNATURE_FIELD}:{sid}')


def _parse(text):
    if not isinstance(text, str) or not text.strip():
        raise ElasticError('The rule is empty.')
    if len(text) > MAX_ELASTIC:
        raise ElasticError('The rule is too long.')
    try:
        rule = json.loads(text)
    except ValueError:
        raise ElasticError('An Elastic rule is a JSON object. This is not valid JSON.') from None
    if not isinstance(rule, dict):
        raise ElasticError('An Elastic rule is a JSON object.')
    return rule


def _check_shape(rule):
    allowed = {**REQUIRED, **OPTIONAL}
    unknown = sorted(set(rule) - set(allowed))
    if unknown:
        raise ElasticError('Unknown keys: ' + ', '.join(unknown))
    missing = sorted(set(REQUIRED) - set(rule))
    if missing:
        raise ElasticError('Missing keys: ' + ', '.join(missing))
    for key, kind in allowed.items():
        value = rule.get(key, kind())
        if not isinstance(value, kind) or (kind is int and isinstance(value, bool)):
            raise ElasticError(f'"{key}" has the wrong type.')
    for key in ('name', 'description', 'query'):
        if CONTROL_RE.search(rule[key]):
            raise ElasticError(f'"{key}" must be plain text on one line.')


def _require(ok, message):
    if not ok:
        raise ElasticError(message)


def _check_values(rule, sid):
    _require(rule['rule_id'] == rule_id(sid), f'"rule_id" must be {rule_id(sid)}.')
    _require(1 <= len(rule['name'].strip()) <= 200, '"name" must be 1 to 200 characters.')
    _require(len(rule['description']) <= 1000, '"description" must be at most 1000 characters.')
    _require(
        rule['type'] == 'query' and rule['language'] == 'kuery',
        'Only custom query rules in KQL are allowed (type "query", language "kuery").',
    )
    _require(
        rule['severity'] in ('low', 'medium', 'high', 'critical'),
        '"severity" must be low, medium, high or critical.',
    )
    _require(0 <= rule['risk_score'] <= 100, '"risk_score" must be from 0 to 100.')
    _require(
        0 < len(rule['index']) <= 5
        and all(isinstance(i, str) and INDEX_RE.fullmatch(i) for i in rule['index']),
        '"index" must list 1 to 5 index patterns such as logs-suricata.*',
    )
    references = rule.get('references', [])
    _require(len(references) <= 20, 'At most 20 references.')
    _require(
        all(isinstance(u, str) and len(u) <= 300 and URL_RE.match(u) for u in references),
        'Each reference must be an https URL.',
    )
    tags = rule.get('tags', [])
    _require(
        len(tags) <= 10 and all(isinstance(t, str) and TAG_RE.match(t) for t in tags),
        'Tags are short words: letters, digits, space, dot, dash, underscore.',
    )
    for key, pattern in (('from', FROM_RE), ('interval', INTERVAL_RE)):
        _require(key not in rule or pattern.fullmatch(rule[key]), f'"{key}" has the wrong format.')
    _require(1 <= rule.get('version', 1) <= 1000, '"version" must be from 1 to 1000.')


def validate_elastic_text(text, sid):
    '''Return the cleaned rule as JSON text, or raise ElasticError.

    sid is the Suricata rule this Elastic rule belongs to.
    '''
    rule = _parse(text)
    _check_shape(rule)
    _check_values(rule, sid)
    _check_query(rule['query'], sid)
    return json.dumps(rule, indent=2)


def retarget(text, old_sid, new_sid):
    '''The same Elastic rule, pointed at another Suricata rule.'''
    rule = json.loads(text)
    rule['rule_id'] = rule_id(new_sid)
    rule['query'] = re.sub(
        rf'({re.escape(SIGNATURE_FIELD)}\s*:\s*){old_sid}(?!\d)', rf'\g<1>{new_sid}', rule['query']
    )
    return json.dumps(rule, indent=2)


def elastic_from_ai(query, sid, finding, category=''):
    '''The Elastic rule for the AI's KQL query, or raise ElasticError.

    The AI writes $SID, $TARGET and $PORT; the app puts in the real values.
    '''
    if not isinstance(query, str) or not query.strip() or len(query) > MAX_QUERY:
        raise ElasticError('The AI query is empty or too long.')
    if '$PORT' in query and not finding.port:
        raise ElasticError('The AI query uses $PORT but the finding has no port.')
    query = ' '.join(query.split())
    query = query.replace('$SID', str(sid)).replace('$TARGET', _kql_value(finding.host))
    query = query.replace('$PORT', str(finding.port or ''))
    if '$' in query:
        raise ElasticError('The AI query has an unknown placeholder.')
    return validate_elastic_text(build_elastic(sid, finding, category, query=query), sid)
