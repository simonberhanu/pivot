"""Import a job posting from its URL.

Most job pages (Greenhouse, Lever, Ashby, Workday, many career sites) embed a schema.org
`JobPosting` as JSON-LD for search engines. We read that first and fall back to OpenGraph tags.
Fetching is guarded against SSRF: only http(s), public addresses, few redirects, capped size.
"""

from __future__ import annotations

import asyncio
import datetime as dt
import html
import ipaddress
import json
import re
import socket
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

import httpx

from ..config import get_settings
from ..schemas import JobDraft

MAX_REDIRECTS = 4
USER_AGENT = "PivotJobImporter/0.1 (+job posting import)"


class FetchError(Exception):
    pass


# ---------- fetching ----------


async def _assert_public(url: str) -> None:
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise FetchError("Only http(s) links can be imported")
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(parts.hostname, parts.port or None)
    except socket.gaierror as exc:
        raise FetchError(f"Could not resolve {parts.hostname}") from exc
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global:
            raise FetchError("That link points to a private address")


async def fetch_page(url: str, client: httpx.AsyncClient | None = None) -> tuple[str, str]:
    """Return (final_url, html)."""
    settings = get_settings()
    own = client is None
    client = client or httpx.AsyncClient(
        timeout=settings.fetch_timeout_seconds, follow_redirects=False, headers={"User-Agent": USER_AGENT}
    )
    try:
        current = url
        for _ in range(MAX_REDIRECTS + 1):
            await _assert_public(current)
            async with client.stream("GET", current) as resp:
                if resp.is_redirect:
                    location = resp.headers.get("location")
                    if not location:
                        raise FetchError("Redirect without a location")
                    current = urljoin(current, location)
                    continue
                if resp.status_code >= 400:
                    raise FetchError(f"The page answered {resp.status_code}")
                body = bytearray()
                async for chunk in resp.aiter_bytes():
                    body.extend(chunk)
                    if len(body) > settings.fetch_max_bytes:
                        raise FetchError("The page is too large to import")
                return current, body.decode(resp.encoding or "utf-8", errors="replace")
        raise FetchError("Too many redirects")
    except httpx.HTTPError as exc:
        raise FetchError(f"Could not fetch the page: {exc.__class__.__name__}") from exc
    finally:
        if own:
            await client.aclose()


# ---------- parsing ----------


class _HeadParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.ld_blocks: list[str] = []
        self.meta: dict[str, str] = {}
        self.title = ""
        self._in_ld = False
        self._in_title = False
        self._buf: list[str] = []

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "script" and a.get("type", "").lower() == "application/ld+json":
            self._in_ld, self._buf = True, []
        elif tag == "meta":
            key = (a.get("property") or a.get("name") or "").lower()
            if key and "content" in a:
                self.meta.setdefault(key, a["content"])
        elif tag == "title":
            self._in_title = True

    def handle_endtag(self, tag):
        if tag == "script" and self._in_ld:
            self.ld_blocks.append("".join(self._buf))
            self._in_ld = False
        elif tag == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_ld:
            self._buf.append(data)
        elif self._in_title:
            self.title += data


def _iter_nodes(data):
    if isinstance(data, list):
        for item in data:
            yield from _iter_nodes(item)
    elif isinstance(data, dict):
        yield data
        for key in ("@graph", "mainEntity", "itemListElement"):
            if key in data:
                yield from _iter_nodes(data[key])


def _is_job(node: dict) -> bool:
    t = node.get("@type")
    types = t if isinstance(t, list) else [t]
    return "JobPosting" in types


_TAG = re.compile(r"<[^>]+>")
_BLOCK_END = re.compile(r"</(p|div|h[1-6]|ul|ol)>|<br\s*/?>", re.I)
_LI = re.compile(r"<li[^>]*>", re.I)
_HEADING = re.compile(r"<h[1-6][^>]*>", re.I)


def html_to_markdown(fragment: str) -> str:
    """Good-enough HTML → Markdown for job descriptions (headings, bullets, paragraphs)."""
    text = html.unescape(fragment)
    text = _HEADING.sub("\n## ", text)
    text = _LI.sub("\n- ", text)
    text = _BLOCK_END.sub("\n", text)
    text = _TAG.sub("", text)
    lines = [" ".join(line.split()) for line in text.splitlines()]
    out: list[str] = []
    for line in lines:
        if not line:
            if out and out[-1] != "":
                out.append("")
            continue
        out.append(line)
    return "\n".join(out).strip()


def _num(v) -> int | None:
    try:
        return int(float(str(v).replace(",", "")))
    except (TypeError, ValueError):
        return None


def _salary(node: dict) -> tuple[int | None, int | None, str | None]:
    base = node.get("baseSalary") or node.get("estimatedSalary")
    if isinstance(base, list):
        base = base[0] if base else None
    if not isinstance(base, dict):
        return None, None, None
    currency = base.get("currency")
    value = base.get("value", base)
    unit = ""
    if isinstance(value, dict):
        unit = str(value.get("unitText", "")).upper()
        lo = _num(value.get("minValue", value.get("value")))
        hi = _num(value.get("maxValue", value.get("value")))
    else:
        lo = hi = _num(value)
    factor = {"HOUR": 2080, "MONTH": 12, "WEEK": 52}.get(unit, 1)
    lo = lo * factor if lo is not None else None
    hi = hi * factor if hi is not None else None
    return lo, hi, currency


def _location(node: dict) -> str | None:
    loc = node.get("jobLocation")
    if isinstance(loc, list):
        loc = loc[0] if loc else None
    if isinstance(loc, dict):
        addr = loc.get("address", loc)
        if isinstance(addr, dict):
            parts = [addr.get("addressLocality"), addr.get("addressRegion")]
            text = ", ".join(p for p in parts if isinstance(p, str) and p)
            return text or (
                addr.get("addressCountry") if isinstance(addr.get("addressCountry"), str) else None
            )
        if isinstance(addr, str):
            return addr
    return None


_EMPLOYMENT = {
    "FULL_TIME": "full_time",
    "PART_TIME": "part_time",
    "CONTRACTOR": "contract",
    "TEMPORARY": "contract",
    "INTERN": "internship",
}


def _company(node: dict) -> str | None:
    org = node.get("hiringOrganization")
    if isinstance(org, dict):
        return org.get("name")
    return org if isinstance(org, str) else None


def _date(v) -> dt.datetime | None:
    if not isinstance(v, str):
        return None
    try:
        d = dt.datetime.fromisoformat(v.replace("Z", "+00:00"))
    except ValueError:
        return None
    return d if d.tzinfo else d.replace(tzinfo=dt.UTC)


def parse_job_posting(page_html: str, url: str) -> JobDraft:
    parser = _HeadParser()
    parser.feed(page_html)
    for block in parser.ld_blocks:
        try:
            data = json.loads(block)
        except json.JSONDecodeError:
            continue
        for node in _iter_nodes(data):
            if not _is_job(node):
                continue
            lo, hi, cur = _salary(node)
            et = node.get("employmentType")
            et = et[0] if isinstance(et, list) and et else et
            remote = str(node.get("jobLocationType", "")).upper() == "TELECOMMUTE"
            description = node.get("description")
            return JobDraft(
                title=(node.get("title") or "").strip() or None,
                company_name=_company(node),
                location=_location(node) or ("Remote" if remote else None),
                work_mode="remote" if remote else None,
                employment_type=_EMPLOYMENT.get(str(et).upper()) if et else None,  # type: ignore[arg-type]
                pay_min=lo,
                pay_max=hi,
                currency=cur,
                description_md=html_to_markdown(description) if isinstance(description, str) else None,
                job_url=url,
                posted_at=_date(node.get("datePosted")),
            )

    # Fallback: OpenGraph / <title>.
    title = parser.meta.get("og:title") or parser.title.strip() or None
    company = parser.meta.get("og:site_name")
    description = parser.meta.get("og:description") or parser.meta.get("description")
    return JobDraft(
        title=" ".join(title.split()) if title else None,
        company_name=company,
        description_md=description,
        job_url=url,
    )


async def import_from_url(url: str) -> JobDraft:
    final_url, page = await fetch_page(url)
    draft = parse_job_posting(page, final_url)
    if not draft.company_name:
        host = urlsplit(final_url).hostname or ""
        draft.company_name = host.removeprefix("www.").split(".")[0].capitalize() or None
    return draft
