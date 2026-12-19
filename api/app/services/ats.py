"""Public job-board APIs for companies the user follows.

- Greenhouse: https://boards-api.greenhouse.io/v1/boards/{slug}/jobs
- Lever:      https://api.lever.co/v0/postings/{slug}?mode=json
- Ashby:      https://api.ashbyhq.com/posting-api/job-board/{slug}

The parse_* functions are pure so they can be tested without the network.
"""

from __future__ import annotations

import datetime as dt
from dataclasses import dataclass

import httpx

from ..config import get_settings


@dataclass
class LeadDraft:
    external_id: str
    title: str
    location: str | None
    work_mode: str | None
    url: str | None
    posted_at: dt.datetime | None
    pay_min: int | None = None
    pay_max: int | None = None
    currency: str | None = None


def _iso(v) -> dt.datetime | None:
    if not isinstance(v, str):
        return None
    try:
        d = dt.datetime.fromisoformat(v.replace("Z", "+00:00"))
    except ValueError:
        return None
    return d if d.tzinfo else d.replace(tzinfo=dt.UTC)


def _mode(location: str | None, hint: str | None = None) -> str | None:
    text = f"{hint or ''} {location or ''}".lower()
    if "remote" in text:
        return "remote"
    if "hybrid" in text:
        return "hybrid"
    if "onsite" in text or "on-site" in text or "in office" in text:
        return "onsite"
    return None


def parse_greenhouse(data: dict) -> list[LeadDraft]:
    leads = []
    for job in data.get("jobs", []):
        loc = (job.get("location") or {}).get("name")
        leads.append(
            LeadDraft(
                external_id=str(job["id"]),
                title=job.get("title", "").strip(),
                location=loc,
                work_mode=_mode(loc),
                url=job.get("absolute_url"),
                posted_at=_iso(job.get("first_published") or job.get("updated_at")),
            )
        )
    return leads


def parse_lever(data: list) -> list[LeadDraft]:
    leads = []
    for job in data:
        cats = job.get("categories") or {}
        loc = cats.get("location")
        created = job.get("createdAt")
        salary = job.get("salaryRange") or {}
        leads.append(
            LeadDraft(
                external_id=str(job["id"]),
                title=(job.get("text") or "").strip(),
                location=loc,
                work_mode=_mode(loc, job.get("workplaceType")),
                url=job.get("hostedUrl"),
                posted_at=dt.datetime.fromtimestamp(created / 1000, dt.UTC)
                if isinstance(created, int)
                else None,
                pay_min=salary.get("min"),
                pay_max=salary.get("max"),
                currency=salary.get("currency"),
            )
        )
    return leads


def parse_ashby(data: dict) -> list[LeadDraft]:
    leads = []
    for job in data.get("jobs", []):
        if job.get("isListed") is False:
            continue
        loc = job.get("location")
        hint = "remote" if job.get("isRemote") else job.get("workplaceType")
        leads.append(
            LeadDraft(
                external_id=str(job.get("id") or job.get("jobUrl")),
                title=(job.get("title") or "").strip(),
                location=loc,
                work_mode=_mode(loc, hint),
                url=job.get("jobUrl"),
                posted_at=_iso(job.get("publishedAt")),
            )
        )
    return leads


ENDPOINTS = {
    "greenhouse": ("https://boards-api.greenhouse.io/v1/boards/{slug}/jobs", parse_greenhouse),
    "lever": ("https://api.lever.co/v0/postings/{slug}?mode=json", parse_lever),
    "ashby": ("https://api.ashbyhq.com/posting-api/job-board/{slug}", parse_ashby),
}


async def fetch_board(provider: str, slug: str, client: httpx.AsyncClient | None = None) -> list[LeadDraft]:
    url_tpl, parse = ENDPOINTS[provider]
    own = client is None
    client = client or httpx.AsyncClient(timeout=get_settings().fetch_timeout_seconds)
    try:
        resp = await client.get(url_tpl.format(slug=slug))
        resp.raise_for_status()
        return [lead for lead in parse(resp.json()) if lead.title]
    finally:
        if own:
            await client.aclose()
