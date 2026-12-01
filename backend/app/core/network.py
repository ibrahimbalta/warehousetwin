"""Network security helpers including SSRF protection for outbound connectors and webhooks."""

from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlparse


class SSRFError(ValueError):
    """Raised when an outbound URL targets a blocked scheme or private/internal IP address."""


_ALLOWED_SCHEMES = {"http", "https"}


def _is_blocked_ip(ip_str: str) -> bool:
    ip = ipaddress.ip_address(ip_str)
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_outbound_url(url: str, *, resolve_dns: bool = True) -> str:
    """Validate that an outbound URL uses HTTP(S) and does not point to private/internal/metadata IPs."""
    if not url or not isinstance(url, str):
        raise SSRFError("URL must be a non-empty string")

    parsed = urlparse(url.strip())
    if parsed.scheme.lower() not in _ALLOWED_SCHEMES:
        raise SSRFError(f"Unsupported URL scheme '{parsed.scheme}'. Only http and https are allowed.")

    host = (parsed.hostname or "").strip().lower()
    if not host:
        raise SSRFError("URL must include a valid hostname")

    if host in {"localhost", "localhost.localdomain", "metadata.google.internal", "metadata"}:
        raise SSRFError(f"Blocked internal hostname '{host}'")

    # Direct IP literal check
    ip_obj = None
    try:
        ip_obj = ipaddress.ip_address(host)
    except ValueError:
        ip_obj = None

    if ip_obj is not None:
        if _is_blocked_ip(host):
            raise SSRFError(f"Blocked private or internal IP address '{host}'")
        return url.strip()

    if resolve_dns:
        try:
            infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
            for info in infos:
                addr = info[4][0]
                if _is_blocked_ip(addr):
                    raise SSRFError(f"Hostname '{host}' resolves to blocked internal IP '{addr}'")
        except socket.gaierror:
            # DNS resolution failure is handled by caller at request time; do not bypass literal checks
            pass

    return url.strip()
