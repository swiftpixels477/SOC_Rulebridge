'''Spot a finding or a rule that an earlier scan already has.

A finding's fingerprint is the service and the vulnerability: host, port, protocol, CVEs and
the title in a normalised form. A rule's signature is its text without the parts that always
differ between two copies (msg, sid, rev). Both are SHA-256 hex digests.
'''
import hashlib
import json
import re

TITLE_RE = re.compile(r'[^a-z0-9]+')
VOLATILE_RE = re.compile(r'(?<![A-Za-z0-9_])(?:msg:\s*"[^"]*"|sid:\s*\d+|rev:\s*\d+)\s*;')
SPACE_RE = re.compile(r'\s+')


def _digest(value):
    return hashlib.sha256(json.dumps(value, separators=(',', ':')).encode()).hexdigest()


def finding_fingerprint(host, port, protocol, cves, title):
    clean_title = ' '.join(TITLE_RE.sub(' ', title.lower()).split())
    return _digest(
        [host.lower(), port or 0, protocol.lower(), sorted(c.upper() for c in cves), clean_title]
    )


def rule_signature(text):
    body = VOLATILE_RE.sub('', text)
    return _digest(SPACE_RE.sub(' ', body).strip())


def scan_fingerprint(fingerprints):
    """One digest for the set of findings in a file: order, names and layout do not count."""
    return _digest(sorted(set(fingerprints)))
