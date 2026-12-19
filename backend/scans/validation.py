"""Validate an uploaded results.json. Every value in it is untrusted.

Only values that pass these checks ever reach the database or a rule.
Accepted shapes: a list of findings, or an object with a "findings" list.
A finding needs a title and a host (IP address or CIDR network). Findings that
fail are skipped with a reason; the rest are kept.
"""
import ipaddress
import re

from django.conf import settings
from dataclasses import dataclass, field

MAX_SKIPPED_REPORTED = 20
SEVERITIES = ("critical", "high", "medium", "low", "info")
PROTOCOLS = ("tcp", "udp", "icmp", "ip")
# dst_ip / dst_port / attack: attack-simulation event files, where the target is the destination.
HOST_KEYS = ("host", "ip", "target", "address", "target_ip", "host_ip", "dst_ip", "destination_ip")
CVE_RE = re.compile(r"^CVE-\d{4}-\d{4,7}$", re.IGNORECASE)
CONTROL_RE = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")


class ResultsError(ValueError):
    """The file as a whole cannot be used."""


@dataclass(frozen=True)
class CleanFinding:
    ref: str
    title: str
    severity: str
    host: str
    port: int | None
    protocol: str
    cves: tuple = field(default_factory=tuple)
    description: str = ""


def _text(value, limit):
    if not isinstance(value, str):
        return None
    return CONTROL_RE.sub("", value).strip()[:limit].strip()


FINDINGS_KEYS = (
    "findings", "vulnerabilities", "results", "issues", "data", "hosts", "items", "events",
)


def _items(data):
    if isinstance(data, list):
        items = data
    elif isinstance(data, dict):
        items = next(
            (data[k] for k in FINDINGS_KEYS if isinstance(data.get(k), list)),
            None,
        )
        if items is None:
            raise ResultsError(
                'Expected a list of findings at the top level or under one of these keys: '
                + ', '.join(f'"{k}"' for k in FINDINGS_KEYS)
            )
    else:
        raise ResultsError(
            'Expected a list of findings at the top level or under one of these keys: '
            + ', '.join(f'"{k}"' for k in FINDINGS_KEYS)
        )
    if not items:
        raise ResultsError("The file contains no findings.")
    if len(items) > settings.MAX_FINDINGS:
        raise ResultsError(
            f"Too many findings ({len(items):,}). The limit is {settings.MAX_FINDINGS:,} per file."
        )
    return items


def _host(raw, default=None):
    value = next((raw[key] for key in HOST_KEYS if raw.get(key)), default)
    if not isinstance(value, str):
        raise ValueError("missing host (an IP address or CIDR network is required)")
    try:
        network = ipaddress.ip_network(value.strip(), strict=False)
    except ValueError:
        raise ValueError("host is not an IP address or CIDR network") from None
    if network.num_addresses > 65536:
        raise ValueError("network is too broad (the largest allowed is a /16)")
    if network.num_addresses == 1:
        return str(network.network_address)
    return str(network)


def _port(value):
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        raise ValueError("invalid port")
    if isinstance(value, str) and value.isascii() and value.isdigit():
        value = int(value)
    if not isinstance(value, int) or not 1 <= value <= 65535:
        raise ValueError("invalid port (must be 1 to 65535)")
    return value


def _protocol(value, port):
    if value is None or value == "":
        return "tcp" if port else "ip"
    if isinstance(value, str) and value.strip().lower() in PROTOCOLS:
        return value.strip().lower()
    raise ValueError("unsupported protocol (use tcp, udp, icmp or ip)")


def _severity(value):
    if isinstance(value, str) and value.strip().lower() in SEVERITIES:
        return value.strip().lower()
    return "info"


def _ref(value):
    if isinstance(value, int) and not isinstance(value, bool):
        return str(value)[:64]
    return _text(value, 64) or ""


def _cves(value):
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, list):
        return ()
    found = []
    for item in value:
        if isinstance(item, str) and CVE_RE.match(item.strip()):
            cve = item.strip().upper()
            if cve not in found:
                found.append(cve)
    return tuple(found[:10])


def _signal(value):
    return value.get("description") if isinstance(value, dict) else None


def _clean_finding(raw, default_host=None):
    if not isinstance(raw, dict):
        raise ValueError("not an object")
    title = _text(raw.get("title") or raw.get("name") or raw.get("attack"), 200)
    if not title:
        raise ValueError("missing title")
    host = _host(raw, default_host)
    port = _port(raw.get("port", raw.get("dst_port")))
    protocol = _protocol(raw.get("protocol"), port)
    if protocol in ("icmp", "ip"):
        port = None
    return CleanFinding(
        ref=_ref(raw.get("id")),
        title=title,
        severity=_severity(raw.get("severity")),
        host=host,
        port=port,
        protocol=protocol,
        cves=_cves(raw.get("cve", raw.get("cves"))),
        description=_text(
            raw.get("description") or raw.get("evidence") or _signal(raw.get("simulated_signal")),
            2000,
        ) or "",
    )


def parse_results(data):
    """Return (clean findings, skipped). Raises ResultsError for an unusable file."""
    clean, skipped = [], []
    # A scan-level host (for example "target_ip") applies to findings that carry none.
    default_host = None
    if isinstance(data, dict):
        default_host = next(
            (data[key] for key in HOST_KEYS if isinstance(data.get(key), str)), None
        )
    for number, raw in enumerate(_items(data), start=1):
        try:
            clean.append(_clean_finding(raw, default_host))
        except ValueError as exc:
            skipped.append({"index": number, "reason": str(exc)})
    return clean, skipped
