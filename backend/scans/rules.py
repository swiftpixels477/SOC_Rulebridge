'''Template-based Suricata rule generation. Detection only: always `alert`.

A rule is built only from fields that validation.py has already cleaned. The message is
reduced to a small safe alphabet, so no quote, semicolon or colon from the input can end
the option or add a new one. A rule that a person edits is checked again by
validate_rule_text before it is stored or shipped.
'''
import re

SID_BASE = 1_000_000  # Suricata's local rule range starts here.
MSG_RE = re.compile(r'[^A-Za-z0-9 .,_/-]+')
CONTROL_RE = re.compile(r'[\x00-\x1f\x7f]')
SID_RE = re.compile(r'(?<![A-Za-z0-9_])sid:\s*(\d+)\s*;')
SURICATA_RE = re.compile(
    r'^alert (tcp|udp|icmp|ip) [^\s()]+ [^\s()]+ (->|<>) [^\s()]+ [^\s()]+ \(.+;\)$'
)
MAX_SURICATA = 2000
CLASSTYPE = {
    'critical': 'attempted-admin',
    'high': 'attempted-admin',
    'medium': 'attempted-recon',
    'low': 'misc-activity',
    'info': 'misc-activity',
}
PRIORITY = {'critical': 1, 'high': 1, 'medium': 2, 'low': 3, 'info': 3}
# The AI picks a category; only this fixed table turns it into rule text.
CATEGORY_CLASSTYPE = {
    'web': 'web-application-attack',
    'remote-code-execution': 'attempted-admin',
    'authentication': 'default-login-attempt',
    'file-sharing': 'misc-attack',
    'privilege-escalation': 'attempted-admin',
    'denial-of-service': 'attempted-dos',
    'information-disclosure': 'attempted-recon',
}


class RuleError(ValueError):
    '''An edited rule is not acceptable. The message is safe to show.'''


def safe_msg(text, limit=90):
    return ' '.join(MSG_RE.sub(' ', text).split())[:limit].strip()


def build_rule(sid, finding, category=''):
    host = f'[{finding.host}]' if ':' in finding.host else finding.host
    port = str(finding.port) if finding.port else 'any'
    options = [f'msg:"RuleBridge {safe_msg(finding.title)}"']
    if finding.protocol == 'tcp':
        options.append('flow:to_server,established')
    classtype = CATEGORY_CLASSTYPE.get(category) or CLASSTYPE[finding.severity]
    options.append(f'classtype:{classtype}')
    options.append(f'priority:{PRIORITY[finding.severity]}')
    for cve in finding.cves:
        options.append(f'reference:cve,{cve[4:]}')
    options.append('threshold:type limit, track by_src, count 1, seconds 60')
    options.append(f'sid:{sid}')
    options.append('rev:1')
    body = '; '.join(options)
    text = f'alert {finding.protocol} any any -> {host} {port} ({body};)'
    assert text.startswith('alert ')
    return text


def validate_rule_text(text, sid):
    '''Return the cleaned rule text, or raise RuleError.'''
    if not isinstance(text, str) or not text.strip():
        raise RuleError('The rule is empty.')
    text = text.strip()
    if len(text) > MAX_SURICATA:
        raise RuleError('The rule is too long.')
    if not text.isascii() or CONTROL_RE.search(text):
        raise RuleError('A Suricata rule is one line of plain text.')
    if not SURICATA_RE.match(text):
        raise RuleError(
            'A rule must look like: alert tcp any any -> 10.0.0.5 80 (msg:"..."; sid:1000001; rev:1;). '
            'Only alert rules are allowed.'
        )
    if SID_RE.findall(text) != [str(sid)]:
        raise RuleError(f'The rule must contain sid:{sid}; exactly once.')
    return text


# ---- rules written by the AI ----------------------------------------------------
#
# The AI writes a rule with placeholders: alert <proto> any any -> $TARGET $PORT (...).
# It never sees the host address. Its text is untrusted: only an allowlist of detection
# keywords is kept, msg / sid / rev / priority / references / threshold are always the
# app's own, and the result passes validate_rule_text like any edited rule.

AI_HEADER_RE = re.compile(
    r'^alert (tcp|udp|icmp|ip) (?:any|\$EXTERNAL_NET) any -> \$TARGET (\$PORT|any) \((.*)\)$'
)
# Keywords that take a value, with the pattern the value must match.
VALUE_KEYWORDS = {
    'content': re.compile(r'^!?"[^"\\;]{1,200}"$'),
    'flow': re.compile(r'^[a-z_,]{1,60}$'),
    'depth': re.compile(r'^\d{1,5}$'),
    'offset': re.compile(r'^\d{1,5}$'),
    'distance': re.compile(r'^-?\d{1,5}$'),
    'within': re.compile(r'^\d{1,5}$'),
    'dsize': re.compile(r'^[<>!]?\d{1,5}(?:<>\d{1,5})?$'),
    'urilen': re.compile(r'^[<>]?\d{1,5}(?:<>\d{1,5})?$'),
    'bsize': re.compile(r'^[<>]?\d{1,5}(?:<>\d{1,5})?$'),
    'isdataat': re.compile(r'^!?\d{1,5}(?:,relative)?$'),
    'flags': re.compile(r'^[SAFRPUCE0!+*,]{1,12}$'),
    'app-layer-protocol': re.compile(r'^!?[a-z0-9-]{1,20}$'),
}
# Keywords without a value: content modifiers and sticky buffers.
BARE_KEYWORDS = {
    'nocase',
    'fast_pattern',
    'startswith',
    'endswith',
    'http.method',
    'http.uri',
    'http.uri.raw',
    'http.header',
    'http.host',
    'http.user_agent',
    'http.cookie',
    'http.request_body',
    'http.request_line',
    'http.stat_code',
    'http.response_body',
    'tls.sni',
    'tls.cert_subject',
    'dns.query',
    'ssh.software',
    'ssh.proto',
    'file.name',
}
# Always replaced by the app's own values, whatever the AI wrote.
# Set by the app, never by the AI, so AI and template rules share one style.
APP_KEYWORDS = {
    'msg', 'sid', 'rev', 'priority', 'classtype', 'reference', 'threshold', 'metadata', 'gid',
}


def _split_options(body):
    '''Split "a; b:"x;y"; c" into options, honouring quotes. Raises RuleError.'''
    options, current, quoted = [], [], False
    for char in body:
        if char == '"':
            quoted = not quoted
        if char == ';' and not quoted:
            options.append(''.join(current).strip())
            current = []
            continue
        current.append(char)
    if quoted:
        raise RuleError('The rule has an unclosed quote.')
    if ''.join(current).strip():
        raise RuleError('Every rule option must end with a semicolon.')
    return [option for option in options if option]


def _keep_options(body):
    '''The AI's detection options that are allowed. App-owned options are dropped.'''
    kept = []
    for option in _split_options(body):
        key, _, value = option.partition(':')
        key, value = key.strip(), value.strip()
        if key in APP_KEYWORDS:
            continue
        if key in BARE_KEYWORDS and not value:
            kept.append(key)
        elif key in VALUE_KEYWORDS and VALUE_KEYWORDS[key].match(value):
            kept.append(f'{key}:{value}')
        else:
            raise RuleError(f'The AI rule uses an option that is not allowed: {option[:60]}')
    return kept


MATCHERS = ('content:', 'dsize:', 'flags:', 'app-layer-protocol:', 'urilen:', 'bsize:')


# Ports where HTTP options can match. Elsewhere (RDP, SMB, Redis...) they never fire.
WEB_PORTS = {80, 81, 443, 591, 3000, 5000, 8000, 8008, 8080, 8081, 8088, 8443, 8888, 9000, 9443}


def _check_http(kept, finding):
    uses_http = any(option.startswith('http.') for option in kept)
    if uses_http and finding.port is not None and finding.port not in WEB_PORTS:
        raise RuleError(f'The AI rule uses HTTP options on port {finding.port}, which is not a web port.')


def rule_from_ai(text, sid, finding):
    '''Turn the AI's rule into a safe rule for this finding, or raise RuleError.'''
    if not isinstance(text, str) or not text.strip() or len(text) > MAX_SURICATA:
        raise RuleError('The AI rule is empty or too long.')
    text = ' '.join(text.split())
    if not text.isascii() or CONTROL_RE.search(text):
        raise RuleError('The AI rule is not plain one-line text.')
    match = AI_HEADER_RE.match(text)
    if not match:
        raise RuleError('The AI rule must be: alert <proto> any any -> $TARGET $PORT (...).')
    proto, _, body = match.groups()
    if proto != finding.protocol:
        raise RuleError(f'The AI rule is for {proto}, the finding is {finding.protocol}.')
    kept = _keep_options(body)
    _check_http(kept, finding)
    if not any(option.startswith(MATCHERS) for option in kept):
        raise RuleError('The AI rule has nothing to match on (no content or other condition).')
    host = f'[{finding.host}]' if ':' in finding.host else finding.host
    port = str(finding.port) if finding.port else 'any'
    options = [f'msg:"RuleBridge {safe_msg(finding.title)}"', *kept]
    category = getattr(finding, 'category', '')
    options.append(f'classtype:{CATEGORY_CLASSTYPE.get(category) or CLASSTYPE[finding.severity]}')
    options.append(f'priority:{PRIORITY[finding.severity]}')
    for cve in finding.cves:
        options.append(f'reference:cve,{cve[4:]}')
    options.append('threshold:type limit, track by_src, count 1, seconds 60')
    options += [f'sid:{sid}', 'rev:1']
    rule = f'alert {proto} any any -> {host} {port} ({"; ".join(options)};)'
    return validate_rule_text(rule, sid)
